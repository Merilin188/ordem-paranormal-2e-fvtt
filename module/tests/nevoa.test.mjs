import { test } from "node:test";
import assert from "node:assert/strict";
import { configDaNevoa, deriva } from "../ui/nevoa.mjs";

test("cena sem a imagem não tem névoa; o resto tem padrão e limite", () => {
  assert.equal(configDaNevoa(undefined), null);
  assert.equal(configDaNevoa({ forca: 1 }), null);
  assert.deepEqual(configDaNevoa({ arquivo: "m.webp" }), { arquivo: "m.webp", forca: 0.9, velocidade: 1 });
  const c = configDaNevoa({ arquivo: "m.webp", forca: 9, velocidade: -2 });
  assert.deepEqual([c.forca, c.velocidade], [1, 0]);
});

test("a névoa corre devagar e nunca dá salto", () => {
  const passo = (t) => {
    const [p, q] = [deriva(t), deriva(t + 1)];
    // Distância na textura, que se repete: 0,99 → 0,01 é um passo curto.
    return ["a", "b"].flatMap((k) => [0, 1].map((i) => { const d = Math.abs(p[k][i] - q[k][i]); return Math.min(d, 1 - d); }));
  };
  for (const t of [0, 191.9, 5000, 1e6]) for (const d of passo(t)) assert.ok(d > 0 && d < 0.008, `${t}: ${d}`);
  assert.deepEqual(deriva(50, 0), deriva(0, 0));
});
