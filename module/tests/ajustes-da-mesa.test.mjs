/** O que a mesa pediu depois da primeira sessão: dado à mão, ataque sem alvo, relação invocada, ajuste do esconderijo. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { instalarStubs } from "./stub-foundry.mjs";
import { motivoSemLugar } from "../dice/limites.mjs";
import { OBJETOS, dtDoObjeto, objetoAcertaSozinho, situacaoDoAtaque } from "../cena/situacao-ataque.mjs";
import { DADO_DA_RELACAO, acharPessoa, beneficiosDaRelacao, motivoDeNaoInvocar } from "../cena/relacoes-regras.mjs";
import { dadosAjustados, dadosAtivos, limparPerdidos, perderDado, podeAjustarDados } from "../cena/furtividade-regras.mjs";

instalarStubs();

const base = [{ tipo: "pericia", dado: "d8" }, { tipo: "atributo", dado: "d6" }];
const bonus = (dado = "d4") => ({ tipo: "extra", dado });

test("dado adicional: cabe até dois de bônus e quatro no total, e o motivo diz qual limite foi", () => {
  assert.equal(motivoSemLugar(base), "");
  assert.equal(motivoSemLugar([...base, bonus()]), "");
  assert.equal(motivoSemLugar([...base, bonus(), bonus()]), "bonus");
  assert.equal(motivoSemLugar([base[0], bonus(), bonus()]), "bonus", "teste de um dado só: ainda são dois de bônus");
});

test("Ímpeto só se gasta na janela de teste, antes de rolar", () => {
  const fonte = readFileSync(new URL("../dice/teste.mjs", import.meta.url), "utf8");
  const gastos = [...fonte.matchAll(/gastarImpeto\(/g)].map((m) => m.index);
  assert.equal(gastos.length, 1, "um caminho só");
  assert.ok(gastos[0] < fonte.indexOf("await roll.evaluate()"), "o gasto vem antes da rolagem");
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

test("esconderijo: só o jogador de confiança e o mestre acertam os dados à mão", () => {
  const usuario = (role) => ({ isGM: role >= 3, hasRole: (nome) => role >= { TRUSTED: 2 }[nome] });
  assert.deepEqual([1, 2, 3, 4].map((r) => podeAjustarDados(usuario(r))), [false, true, true, true]);
  assert.equal(podeAjustarDados(null), false, "pedido sem remetente conhecido não passa");
  const fonte = readFileSync(new URL("../cena/furtividade.mjs", import.meta.url), "utf8");
  assert.match(fonte, /op === "ajustar" && !podeAjustarDados\(quem\)/, "a trava vale no mestre, não só no botão");
});

test("teste estendido: o ícone aparece para a mesa enquanto dura, e para o mestre até fechar", async () => {
  const { botaoVisivel } = await import("../cena/teste-estendido.mjs");
  assert.equal(botaoVisivel({ ativo: true, fim: "" }, false), true);
  assert.equal(botaoVisivel({ ativo: true, fim: "sucesso" }, false), false);
  assert.equal(botaoVisivel({ ativo: true, fim: "sucesso" }, true), true);
  assert.equal(botaoVisivel({ ativo: false, fim: "" }, true), false);
});

test("ficha do personagem: a versão estreita tem a aba Perícias, e o limite é o mesmo no CSS e no JS", async () => {
  const ler = (caminho) => readFileSync(new URL(`../../${caminho}`, import.meta.url), "utf8");
  const { PersonagemSheet } = await import("../sheets/actor-personagem-sheet.mjs");
  const { tabs } = PersonagemSheet.TABS.principal;
  assert.equal(tabs[0].id, "pericias");
  assert.ok(tabs.every((t) => t.icon), "sem ícone, a aba some quando o nome não cabe");
  const limite = Number(ler("module/sheets/actor-personagem-sheet.mjs").match(/LARGURA_ESTREITA = (\d+)/)[1]);
  const css = ler("styles/parciais/_ficha-tamanhos.scss");
  assert.ok(css.includes(`@container op2-ficha (min-width: ${limite}px)`));
  assert.ok(css.includes(`@container op2-ficha (max-width: ${limite - 1}.98px)`));
  assert.match(ler("templates/actor/personagem-pericias.hbs"), /data-tab="pericias"/);
});
