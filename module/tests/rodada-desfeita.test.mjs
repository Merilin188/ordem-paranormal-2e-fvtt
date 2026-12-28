import test from "node:test";
import assert from "node:assert/strict";
import { instalarStubs } from "./stub-foundry.mjs";

instalarStubs();
const { guardarDesfeita, retomarDesfeita, motivoDaTrava } = await import("../cena/rodada.mjs");

test("quem já sofreu numa rodada desfeita continua marcado quando ela é encerrada de novo", () => {
  let d = guardarDesfeita([], 3, { amanda: 2 });
  d = guardarDesfeita(d, 2, { val: 1 });
  assert.deepEqual(retomarDesfeita(d, 3).sofreram, { amanda: 2 });
  assert.deepEqual(retomarDesfeita(d, 2), { sofreram: { val: 1 }, resto: [{ rodada: 3, sofreram: { amanda: 2 } }] });
  assert.deepEqual(retomarDesfeita(d, 4).sofreram, {});
  assert.deepEqual(guardarDesfeita(undefined, 1, {}), []);
  // Desfazer a mesma rodada de novo vale a marca mais nova, sem repetir a linha.
  assert.deepEqual(guardarDesfeita(d, 2, { val: 1, amanda: 4 }).filter((x) => x.rodada === 2), [{ rodada: 2, sofreram: { val: 1, amanda: 4 } }]);
});

test("o botão de dano trava depois de usado e na rodada desfeita", () => {
  assert.equal(motivoDaTrava({ sofreram: { a: 3 } }, "a"), "sofreu");
  assert.equal(motivoDaTrava({ sofreram: { a: 0 } }, "a"), "sofreu");
  assert.equal(motivoDaTrava({ sofreram: { a: 3 } }, "b"), "");
  assert.equal(motivoDaTrava({ sofreram: {}, desfeita: true }, "b"), "desfeita");
  assert.equal(motivoDaTrava(undefined, "b"), "");
});
