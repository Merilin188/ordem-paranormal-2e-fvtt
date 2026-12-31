/** O que a mesa pediu depois da primeira sessão: dado à mão, ataque sem alvo, relação invocada, ajuste do esconderijo. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { instalarStubs } from "./stub-foundry.mjs";
import { motivoSemLugar } from "../dice/limites.mjs";
import { impetoQueMuda, melhorSomaCom } from "../cena/impeto-regras.mjs";
import { OBJETOS, dtDoObjeto, objetoAcertaSozinho, situacaoDoAtaque } from "../cena/situacao-ataque.mjs";
import { DADO_DA_RELACAO, acharPessoa, beneficiosDaRelacao, motivoDeNaoInvocar } from "../cena/relacoes-regras.mjs";
import { dadosAjustados, dadosAtivos, limparPerdidos, perderDado } from "../cena/furtividade-regras.mjs";

instalarStubs();

const base = [{ tipo: "pericia", dado: "d8" }, { tipo: "atributo", dado: "d6" }];
const bonus = (dado = "d4") => ({ tipo: "extra", dado });

test("dado adicional: cabe até dois de bônus e quatro no total, e o motivo diz qual limite foi", () => {
  assert.equal(motivoSemLugar(base), "");
  assert.equal(motivoSemLugar([...base, bonus()]), "");
  assert.equal(motivoSemLugar([...base, bonus(), bonus()]), "bonus");
  assert.equal(motivoSemLugar([base[0], bonus(), bonus()]), "bonus", "teste de um dado só: ainda são dois de bônus");
});

test("Ímpeto depois da falha: só quando o dado pode mudar o resultado", () => {
  assert.equal(melhorSomaCom([5, 3], 4), 12);
  assert.equal(melhorSomaCom([5, 3, 2], 4), 12, "conta os três maiores");
  const falha = { valores: [5, 3], componentes: base, dt: 10, sucesso: false, disponivel: 2 };
  assert.deepEqual(impetoQueMuda(falha), [{ n: 1, dado: "d4" }]);
  assert.deepEqual(impetoQueMuda({ ...falha, temD10: true }), [{ n: 1, dado: "d4" }, { n: 2, dado: "d10" }]);
  assert.deepEqual(impetoQueMuda({ ...falha, valores: [2, 1] }), [], "nem com 4 no dado chega a 10");
  assert.deepEqual(impetoQueMuda({ ...falha, sucesso: true }), []);
  assert.deepEqual(impetoQueMuda({ ...falha, dt: null }), [], "sem DT não há falha a mudar");
  assert.deepEqual(impetoQueMuda({ ...falha, disponivel: 0 }), []);
  assert.deepEqual(impetoQueMuda({ ...falha, componentes: [...base, bonus(), bonus()] }), [], "não cabe mais dado");
  assert.deepEqual(impetoQueMuda({ ...falha, valores: [1, 1], falhaCritica: true }), [{ n: 1, dado: "d4" }], "na crítica, sair do tudo 1 já muda");
});

test("ataque sem alvo: a DT é a do objeto, sem somar o alcance duas vezes", () => {
  assert.equal(dtDoObjeto("pequeno"), 10);
  assert.equal(dtDoObjeto("medio"), 7);
  assert.equal(dtDoObjeto("medio", { movimento: true, longe: true }), 13);
  assert.equal(dtDoObjeto("enorme"), 0);
  assert.ok(objetoAcertaSozinho("colossal"));
  assert.equal(dtDoObjeto("enorme", { longe: true }), 7);
  const s = situacaoDoAtaque({ objeto: { dt: 13 }, distancia: true, longe: true, vantagem: true });
  assert.equal(s.dt, 13);
  assert.ok(!s.motivos.some((m) => m.chave === "Longe"));
  for (const o of Object.values(OBJETOS)) assert.ok(o.resistente.rd > o.comum.rd || o.resistente.rd === 5);
});

test("relação: benefício por grau, uma vez por missão, e a pessoa pelo nome escrito na ficha", () => {
  assert.deepEqual(DADO_DA_RELACAO, { 1: "d6", 2: "d8", 3: "d12" });
  assert.deepEqual(beneficiosDaRelacao(0), []);
  assert.deepEqual(beneficiosDaRelacao(1), ["teste", "ajudar"]);
  assert.deepEqual(beneficiosDaRelacao(2), ["teste", "ajudar", "motivar"]);
  assert.deepEqual(beneficiosDaRelacao(3), ["teste", "ajudar", "motivar", "acao"]);
  assert.equal(motivoDeNaoInvocar({ nome: "Ana", grau: 1 }), "");
  assert.equal(motivoDeNaoInvocar({ nome: "Ana", grau: 1, invocada: true }), "JaInvocada");
  assert.equal(motivoDeNaoInvocar({ nome: "Ana", grau: 0 }), "SemGrau");
  assert.equal(motivoDeNaoInvocar({ nome: " ", grau: 2 }), "SemNome");
  const gente = [{ name: "Ana Souza" }, { name: "Irmão José" }, { name: "Ana" }];
  assert.equal(acharPessoa("ANA", gente), gente[2], "nome inteiro ganha");
  assert.equal(acharPessoa("jose", gente), gente[1]);
  assert.equal(acharPessoa("souza ", gente), gente[0]);
  assert.equal(acharPessoa("A vila", gente), null, "relação com um lugar não vira pessoa");
});

test("dado de esconderijo ajustado à mão: devolve o descartado e segura o valor nas faces", () => {
  const p = { uuid: "a", testou: true, dados: [{ id: "x", dado: "d6", valor: 5 }, { id: "y", dado: "d8", valor: 2 }] };
  const perdeu = perderDado(p, "y", "ev1");
  assert.deepEqual(dadosAtivos(perdeu).map((d) => d.id), ["x"]);
  const novos = dadosAjustados([{ id: "x", dado: "d6", valor: 5 }, { id: "y", dado: "d8", valor: 2 }, { dado: "d4", valor: 9 }, { dado: "d7", valor: 1 }]);
  assert.deepEqual(novos, [{ id: "x", dado: "d6", valor: 5 }, { id: "y", dado: "d8", valor: 2 }, { id: "", dado: "d4", valor: 4 }]);
  assert.equal(dadosAtivos(limparPerdidos({ ...p, dados: novos }, "ev2")).length, 3, "o devolvido não some no evento seguinte");
  assert.equal(dadosAjustados([{ dado: "d6", valor: "" }])[0].valor, 1);
});

test("teste estendido: o ícone aparece para a mesa enquanto dura, e para o mestre até fechar", async () => {
  const { botaoVisivel } = await import("../cena/teste-estendido.mjs");
  assert.equal(botaoVisivel({ ativo: true, fim: "" }, false), true);
  assert.equal(botaoVisivel({ ativo: true, fim: "sucesso" }, false), false);
  assert.equal(botaoVisivel({ ativo: true, fim: "sucesso" }, true), true);
  assert.equal(botaoVisivel({ ativo: false, fim: "" }, true), false);
});
