/** A janela de regras abre colada à direita das Ações, sem cobrir a janela principal. */
import test from "node:test";
import assert from "node:assert/strict";
import { instalarStubs } from "./stub-foundry.mjs";

instalarStubs();

const { ladoALado } = await import("../cena/regras-investigacao.mjs");

test("com espaço à direita, as Ações não saem do lugar", () => {
  assert.deepEqual(ladoALado({ left: 200, width: 640 }, 1920, 360), { acoes: 200, regras: 844 });
});
test("sem espaço, as Ações andam para a esquerda só o que falta", () => {
  assert.deepEqual(ladoALado({ left: 640, width: 640 }, 1366, 360), { acoes: 362, regras: 1006 });
});
test("em tela estreita, as Ações param na borda", () => {
  assert.deepEqual(ladoALado({ left: 100, width: 640 }, 900, 360), { acoes: 0, regras: 644 });
});
