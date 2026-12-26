import test from "node:test";
import assert from "node:assert/strict";
import { custoReal } from "../cena/gasto-pd.mjs";
import { semAcao } from "../cena/condicoes-regras.mjs";
import {
  temPapel, itemCom, exigenciasDoTeste, somarExigencias, luzComItens, luzDoEscuro, vestidos, semBeneficio, rolagemAMais,
} from "../cena/itens-regras.mjs";
import { municaoDaArma, municaoDoPacote, restamNoPacote, tirarDosPacotes, reserva, flechasDeVolta, nivelDaMunicao, resumoDosDisparos } from "../cena/municao-regras.mjs";
import { cabeNaRiqueza, contagemPorPreco, nivelDoMedidor, podePegar, casarImagens } from "../cena/arsenal-van-regras.mjs";

const eq = (name, system = {}) => ({ id: name, name, type: "equipamento", system: { quantidade: 1, ...system } });
const pacote = (name, value = 10, quantidade = 1) => eq(name, { quantidade, cargas: { usa: true, value, max: 10 } });

test("Alquebrado: gastar PD custa 1 a mais; de graça continua de graça", () => {
  const com = { statuses: new Set(["alquebrado"]) };
  assert.equal(custoReal(com, 2), 3);
  assert.equal(custoReal(com, 0), 0);
  assert.equal(custoReal({ statuses: new Set() }, 2), 2);
});

test("Moribundo e Paralisado não agem", () => {
  assert.equal(semAcao(new Set(["moribundo"])), "moribundo");
  assert.equal(semAcao(new Set(["paralisado"])), "paralisado");
  assert.equal(semAcao(new Set(["lento"])), null);
});

test("papel do item pelo nome", () => {
  assert.ok(temPapel(eq("Óculos Escuros"), "oculos"));
  assert.ok(temPapel(eq("Lanterna de Estouro Ultravioleta"), "lanterna"));
  assert.ok(!temPapel(eq("Kit de Primeiros Socorros"), "maleta"));
  const ator = { items: [eq("Óculos Escuros", { equipado: false })] };
  assert.equal(itemCom(ator, "oculos", { vestido: true }), null);
  assert.equal(itemCom(ator, "oculos").name, "Óculos Escuros");
});

test("sem o item, −2 passos: Medicina sempre, as outras só quando o teste é daquilo", () => {
  assert.equal(somarExigencias(exigenciasDoTeste({ pericia: "medicina" })), -2);
  assert.equal(somarExigencias(exigenciasDoTeste({ pericia: "medicina", tem: (p) => p === "maleta" })), 0);
  assert.equal(somarExigencias(exigenciasDoTeste({ pericia: "medicina", uso: "primeiros-socorros" })), 0);
  const crime = exigenciasDoTeste({ pericia: "crime" });
  assert.deepEqual(crime, [{ id: "gazua", passos: -2, ativa: false }]);
  assert.equal(somarExigencias(exigenciasDoTeste({ pericia: "tecnologia", uso: "dispositivo" })), -2);
  assert.deepEqual(exigenciasDoTeste({ pericia: "enganacao", tem: () => true }), []);
});

test("luz: escuridão −2, penumbra −1; lanterna resolve e celular melhora um nível", () => {
  assert.equal(luzComItens("escuridao", { celular: true }), "penumbra");
  assert.equal(luzComItens("penumbra", { celular: true }), "clara");
  assert.equal(luzComItens("escuridao", { lanterna: true }), "clara");
  assert.equal(luzDoEscuro(0.25), "clara");
  assert.equal(luzDoEscuro(0.8), "escuridao");
  assert.equal(somarExigencias(exigenciasDoTeste({ pericia: "percepcao", luz: "escuridao" })), -2);
  assert.equal(somarExigencias(exigenciasDoTeste({ pericia: "disciplina", luz: "escuridao" })), 0);
  assert.deepEqual(exigenciasDoTeste({ pericia: "pontaria", luz: "penumbra", tipoDeTeste: "ataque" }), []);
});

test("dois itens vestidos valem; o terceiro não", () => {
  const roupa = (n, x = {}) => eq(n, { vestuario: true, equipado: true, ...x });
  const itens = [roupa("Coturno"), roupa("Betabloqueador", { temporario: true }), roupa("Jaleco"), roupa("Amuleto")];
  assert.equal(vestidos(itens).length, 3);
  assert.deepEqual(itens.map((i) => semBeneficio(i, itens)), [false, false, false, true]);
});

test("Jaqueta: soma a próxima rolagem mais alta", () => {
  assert.equal(rolagemAMais([3, 8, 5], 1), 5);
  assert.equal(rolagemAMais([8], 1), 0);
});

test("munição: arma e pacote do mesmo tipo", () => {
  const arma = (n) => eq(n, { arma: true, cargas: { usa: true, value: 0, max: 6 } });
  assert.equal(municaoDaArma(arma("Submetralhadora")), "curta");
  assert.equal(municaoDaArma(arma("Espingarda")), "cartucho");
  assert.equal(municaoDaArma(arma("Besta")), "flecha");
  assert.equal(municaoDaArma(arma("Fuzil de Assalto")), "longa");
  assert.equal(municaoDaArma(eq("Espada", { arma: true })), "");
  assert.equal(municaoDoPacote(pacote("Balas curtas")), "curta");
  assert.equal(municaoDoPacote(eq("Corda")), "");
});

test("recarregar tira dos pacotes mais vazios e soma os fechados", () => {
  const aberto = pacote("Balas curtas", 4);
  const cheio = { ...pacote("Balas curtas", 10, 2), id: "b" };
  assert.equal(restamNoPacote(cheio.system), 20);
  assert.equal(reserva([aberto, cheio], "curta"), 24);
  const r = tirarDosPacotes([cheio, aberto], 10);
  assert.equal(r.pegou, 10);
  assert.deepEqual(r.mudancas, [
    { id: "Balas curtas", resta: 0, quantidade: 0, value: 0 },
    { id: "b", resta: 14, quantidade: 2, value: 4 },
  ]);
  assert.equal(tirarDosPacotes([aberto], 10).pegou, 4);
  assert.equal(flechasDeVolta(5), 2);
});

test("riqueza Humilde: quatro de preço I e dois de preço II, sem preço III", () => {
  assert.ok(cabeNaRiqueza([1, 1, 1, 1, 2, 2], "humilde"));
  assert.ok(cabeNaRiqueza([1, 1, 1, 1, 1, 1], "humilde"), "vaga de II serve para item de I");
  assert.ok(!cabeNaRiqueza([2, 2, 2], "humilde"));
  assert.ok(!cabeNaRiqueza([3], "humilde"));
  assert.ok(cabeNaRiqueza([0, 0, 0, 0, 0, 0, 0, 0], "humilde"), "ferramenta não tem preço");
  assert.ok(cabeNaRiqueza([3, 2, 2, 2], "classeMedia"));
  assert.ok(!cabeNaRiqueza([3, 2, 2, 2, 2], "classeMedia"));
  const c = contagemPorPreco([1, 1, 1, 1, 1], "humilde");
  assert.deepEqual(c.map((x) => [x.usados, x.max]), [[4, 4], [1, 2]]);
});

test("medidor: folga, quase e cheio", () => {
  assert.equal(nivelDoMedidor(1, 4), "folga");
  assert.equal(nivelDoMedidor(3, 4), "quase");
  assert.equal(nivelDoMedidor(4, 4), "cheio");
  assert.equal(nivelDoMedidor(50, Infinity), "folga");
});

test("pegar da van: vaga, troca, peça única e carga", () => {
  const base = { preco: 1, espacos: 1, precos: [], usados: 0, limite: 6 };
  assert.deepEqual(podePegar(base), { motivo: "", lento: false });
  assert.equal(podePegar({ ...base, preco: 3 }).motivo, "SemVaga");
  assert.equal(podePegar({ ...base, preco: 3, regra: "carga" }).motivo, "");
  assert.equal(podePegar({ ...base, modo: "semTempo", trocas: 2 }).motivo, "SemTrocas");
  assert.equal(podePegar({ ...base, comOutro: true }).motivo, "ComOutro");
  assert.equal(podePegar({ ...base, usados: 6 }).lento, true);
  assert.equal(podePegar({ ...base, usados: 12 }).motivo, "SemEspaco");
  assert.equal(podePegar({ ...base, usados: 12, espacos: 0, cargaExtra: 2 }).motivo, "", "a mochila sempre cabe");
});

test("imagem casa com o item pelo nome do arquivo", () => {
  const r = casarImagens([{ id: "a", name: "Óculos Escuros" }, { id: "b", name: "Taser" }], ["x/oculos-escuros.webp", "x/%C3%93culos.png"]);
  assert.deepEqual(r, [{ id: "a", img: "x/oculos-escuros.webp" }]);
});

test("painel de munição: a cor do número e o resumo da cena", () => {
  assert.deepEqual([6, 3, 2, 0].map((v) => nivelDaMunicao(v, 6)), ["ok", "ok", "pouca", "vazia"]);
  assert.equal(nivelDaMunicao(1, 1), "ok");
  assert.deepEqual(resumoDosDisparos({ curta: 4, flecha: 3, longa: 0 }), [
    { tipo: "curta", gastas: 4, voltam: 0 }, { tipo: "flecha", gastas: 3, voltam: 1 }]);
  assert.deepEqual(resumoDosDisparos(), []);
});
