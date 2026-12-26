import test from "node:test";
import assert from "node:assert/strict";
import { ordenarCenas, gruposDeCenas } from "../cena/arquivo-cenas.mjs";

const cena = (nome, extra = {}) => ({ id: nome, nome, ...extra });

test("em jogo, as próximas em ordem e as arquivadas no fim", () => {
  const cenas = [cena("A Caverna", { arquivada: true }), cena("Cena 10"), cena("Cena 2"), cena("Cena 3", { emJogo: true })];
  assert.deepEqual(ordenarCenas(cenas).map((c) => c.nome), ["Cena 3", "Cena 2", "Cena 10", "A Caverna"]);
  assert.deepEqual(gruposDeCenas(cenas).map((g) => [g.chave, g.rotulo, g.cenas.length]), [
    ["emJogo", "OP2.Arquivo.emJogo", 1], ["proximas", "OP2.Arquivo.proximas", 2], ["arquivadas", "OP2.Arquivo.arquivadas", 1],
  ]);
});

test("um grupo só vem sem rótulo, menos o das arquivadas", () => {
  assert.equal(gruposDeCenas([cena("A"), cena("B")])[0].rotulo, "");
  assert.equal(gruposDeCenas([cena("A", { arquivada: true })])[0].rotulo, "OP2.Arquivo.arquivadas");
  assert.deepEqual(gruposDeCenas([]), []);
});
