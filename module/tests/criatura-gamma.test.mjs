import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { instalarStubs } from "./stub-foundry.mjs";

instalarStubs();

const { fasesDaCriatura, faseDaCriatura } = await import("../data/ataque-criatura.mjs");
const { prendeOAlvo } = await import("../cena/habilidade-criatura.mjs");
const { resultadoDaResistencia } = await import("../cena/resistir-habilidade.mjs");
const { passarRodada } = await import("../cena/condicao-temporaria.mjs");
const { melhorArma } = await import("../dice/teste.mjs");

test("fases da criatura: PV e dado de cada uma, e se há outra depois", () => {
  assert.deepEqual(fasesDaCriatura("70+d4, 60 + D6; 50"), [{ pv: 70, dado: "d4" }, { pv: 60, dado: "d6" }, { pv: 50, dado: "" }]);
  assert.deepEqual(fasesDaCriatura("abc"), []);
  const f = faseDaCriatura({ fases: "70+d4, 60+d6", faseAtual: 1 });
  assert.equal(f.dado, "d4");
  assert.equal(f.proxima.pv, 60);
  assert.equal(faseDaCriatura({ fases: "70+d4, 60+d6", faseAtual: 9 }).proxima, null);
  assert.equal(faseDaCriatura({}), null);
});

test("o que prende o alvo na criatura: garras, correntes e bolsa; caído fica no chão", () => {
  assert.equal(prendeOAlvo({ condicao: "agarrado" }, "agarrado"), true);
  assert.equal(prendeOAlvo({ condicao: "lento", condicaoExtra: "caido", efeito: "Acorrentado" }, "lento"), true);
  assert.equal(prendeOAlvo({ condicao: "lento", condicaoExtra: "caido", efeito: "Acorrentado" }, "caido"), false);
  assert.equal(prendeOAlvo({ condicao: "sentenciado", efeito: "" }, "sentenciado"), false);
});

test("resistência: passar dá metade (ou nada) e evita pavor e condição", () => {
  const golpe = { dano: 9, pavor: true, condicao: "sentenciado" };
  assert.deepEqual(resultadoDaResistencia({ ...golpe, passou: true, metade: true }), { dano: 4, pavor: false, condicao: "" });
  assert.equal(resultadoDaResistencia({ ...golpe, passou: true }).dano, 0);
  assert.deepEqual(resultadoDaResistencia({ ...golpe, passou: false, metade: true }), golpe);
});

test("condição por uma rodada: fica nesta virada e acaba na seguinte", () => {
  const um = passarRodada([{ condicao: "atordoado", restam: 1 }]);
  assert.deepEqual(um, { ficam: [{ condicao: "atordoado", restam: 0 }], acabam: [] });
  assert.deepEqual(passarRodada(um.ficam), { ficam: [], acabam: ["atordoado"] });
});

test("arma que só dá condição (Taser) não oferece dano", () => {
  const arma = (name, system) => ({ name, type: "equipamento", system: { arma: true, equipado: true, danoBonus: 0, ...system } });
  const taser = arma("Taser", { danoTipo: "", aoAcertar: { condicao: "atordoado" } });
  assert.equal(melhorArma({ items: [taser] }), null);
  assert.equal(melhorArma({ items: [taser, arma("Espada", { danoTipo: "corte", aoAcertar: { condicao: "" } })] }).name, "Espada");
});

test("fase anterior: existe a partir da segunda", () => {
  const fases = "70+d4, 60+d6, 50+d8";
  assert.equal(faseDaCriatura({ fases, faseAtual: 1 }).anterior, null);
  assert.deepEqual(faseDaCriatura({ fases, faseAtual: 3 }).anterior, { pv: 60, dado: "d6" });
});

test("ficha de NPC e criatura: o seletor de dado recebe o dado atual (senão editar grava d4 em tudo)", async () => {
  const { NpcSheet } = await import("../sheets/actor-npc-sheet.mjs");
  const { NpcData } = await import("../data/actor-npc.mjs");
  const recurso = { value: 1, max: 1 };
  const system = {
    atributoDe: NpcData.prototype.atributoDe,
    schema: { fields: {} }, notas: "", recursos: { pv: recurso, pd: recurso },
    atributos: { fisico: { die: "d8" }, mente: { die: "d10" }, emocao: { die: "d8" } },
    pericias: { luta: { rotulo: "", die: "d10" } },
  };
  class Ficha extends NpcSheet { get actor() { return { system }; } get isEditable() { return true; } }
  const ficha = new Ficha();
  const contexto = await ficha._prepareContext({});
  assert.deepEqual(contexto.atributos.map((a) => a.die), ["d8", "d10", "d8"]);
  assert.deepEqual(contexto.pericias.map((p) => p.die), ["d10"]);
});

test("criatura e NPC: toda perícia que um agente pode pedir está na ficha e nas listas de teste", async () => {
  const { PEDIDAS, periciasSemTreino } = await import("../sheets/actor-npc-sheet.mjs");
  const { NpcData } = await import("../data/actor-npc.mjs");
  const { chavesDoAtor } = await import("../ui/ferramentas-testes.mjs");
  const { OPOSTAS } = await import("../cena/acoes-combate-app.mjs");
  const { PERICIAS } = await import("../config.mjs");
  const dado = (die) => ({ die, dadoEfetivo: die, valor: Number(die.slice(1)) });
  const system = Object.assign(Object.create(NpcData.prototype), {
    atributos: { fisico: dado("d10"), mente: dado("d6"), emocao: dado("d6") },
    pericias: { luta: { rotulo: "", ...dado("d10") }, "aptidao-artes": { rotulo: "", ...dado("d6") } },
  });
  const { pedidas, outras } = periciasSemTreino(system);
  assert.deepEqual(pedidas.map((p) => p.sub).sort(), PEDIDAS.filter((p) => p !== "luta").sort());
  assert.ok(![...pedidas, ...outras].some((p) => ["luta", "aptidao-artes"].includes(p.sub)), "a declarada não repete embaixo");
  // Tudo que a ficha e o "Resistir" do chat oferecem rola: sem treino, d4 com o atributo da perícia.
  for (const { chave } of [...pedidas, ...outras]) assert.equal(system.resolverChave(chave).dado, "d4", chave);
  for (const d of Object.values(OPOSTAS).flatMap((o) => o.defesas)) assert.ok(PEDIDAS.includes(d), d);
  const chaves = chavesDoAtor({ type: "criatura", system });
  for (const c of Object.keys(PERICIAS)) if (c !== "aptidao") assert.ok(chaves.includes(c), c);
  assert.equal(new Set(chaves).size, chaves.length);
  assert.ok(!chaves.includes("aptidao.artes") && chaves.includes("aptidao-artes") && chaves.includes("aptidao.exatas"));
});

test("NEX que evita: quem tem não é afetado; 0 não livra ninguém", async () => {
  const { separarPorNex } = await import("../cena/habilidade-criatura.mjs");
  const a = { name: "A", system: { nex: 45 } };
  const b = { name: "B", system: { nex: 5 } };
  assert.deepEqual(separarPorNex([a, b], 45), { afetados: [b], imunes: [a] });
  assert.deepEqual(separarPorNex([a, b], 0).afetados, [a, b]);
});

test("resistência oposta: maior total; no empate, a maior RA e depois o maior dado", async () => {
  const { desfechoDaResistencia } = await import("../cena/resistir-habilidade.mjs");
  const roll = (total, ra, extra = {}) => ({ total, ra, dados: [{ dado: "d8" }], ...extra });
  const d = { contra: "1", dt: "12", contraRa: "7", contraDado: "d10" };
  assert.equal((await desfechoDaResistencia(roll(13, 7), d)).passou, true);
  assert.equal((await desfechoDaResistencia(roll(11, 9), d)).passou, false);
  assert.equal((await desfechoDaResistencia(roll(12, 8), d)).passou, true);
  assert.equal((await desfechoDaResistencia(roll(12, 6), d)).passou, false);
  assert.equal((await desfechoDaResistencia(roll(12, 7), d, async (x) => (x === "d8" ? 5 : 3))).passou, true);
  assert.equal((await desfechoDaResistencia(roll(3, 2, { critico: true }), d)).passou, true);
  assert.equal((await desfechoDaResistencia(roll(9, 7, { sucesso: false }), { dt: "13" })).passou, false);
});

test("Presença Aterradora: reconhece pelo nome e só com teste na ficha; junta cena e jogadores", async () => {
  const { ehPresenca, presencaDe, quemPodeVer } = await import("../cena/presenca.mjs");
  assert.equal(ehPresenca({ nome: "Presença Aterradora", resistePericia: "disciplina" }), true);
  assert.equal(ehPresenca({ nome: "Presença Aterradora", resistePericia: "" }), false);
  assert.equal(presencaDe({ habilidades: { x: { nome: "Agarrar" } } }), null);
  assert.equal(presencaDe({ habilidades: { h0: { nome: "Presença Aterradora", resistePericia: "disciplina" } } }).id, "h0");
  const ana = { name: "Ana", statuses: new Set(["cego"]) };
  const bia = { name: "Bia", statuses: new Set() };
  const lista = quemPodeVer([bia], [ana, bia]);
  assert.deepEqual(lista.map((p) => [p.ator.name, p.naCena, p.jogador, p.cego]), [["Ana", false, true, true], ["Bia", true, true, false]]);
});

test("a observação do ataque é do mestre: não entra no card, que é público", () => {
  const fonte = readFileSync(new URL("../sheets/actor-criatura-sheet.mjs", import.meta.url), "utf8");
  const rolagem = fonte.slice(fonte.indexOf("export async function rolarAtaqueDeCriatura"));
  assert.match(rolagem, /rotulo: ataque\.nome,/);
  assert.doesNotMatch(rolagem, /ataque\.nota/);
});
