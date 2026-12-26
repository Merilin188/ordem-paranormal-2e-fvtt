import test from "node:test";
import assert from "node:assert/strict";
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
