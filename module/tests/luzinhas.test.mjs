import { test } from "node:test";
import assert from "node:assert/strict";
import { CORES, ESTILOS, brilho, coberta, escurecer, lampadas } from "../ui/luzinhas.mjs";

const area = { x: 100, y: 50, w: 2000, h: 1000 };
const mapa = { w: 1000, h: 500, p: [[0, 0, 3], [500, 250, 4], [10, 20, 5, 0], [30, 20, 5, 1]] };

test("a lâmpada cai em cima do desenho, em qualquer tamanho de cena", () => {
  const [a, b] = lampadas(mapa, area);
  assert.deepEqual([a.x, a.y], [100, 50]);
  assert.deepEqual([b.x, b.y, b.raio], [1100, 550, 8]);
  assert.deepEqual(lampadas(undefined, area), []);
  assert.deepEqual(lampadas({ w: 0, h: 0, p: [[1, 1, 1]] }, area), []);
});

test("a bola que já tem cor no desenho fica com ela; as outras sorteiam sempre igual", () => {
  const luzes = lampadas(mapa, area);
  assert.deepEqual([luzes[2].cor, luzes[3].cor], [0, 1]);
  assert.deepEqual(luzes, lampadas(mapa, area));
  const muitas = lampadas({ w: 1000, h: 500, p: Array.from({ length: 400 }, (_, i) => [i * 2, (i * 7) % 500, 3]) }, area);
  for (let c = 0; c < CORES.length; c += 1) assert.ok(muitas.filter((l) => l.cor === c).length > 50, `cor ${c}`);
  const suaves = lampadas({ w: 1000, h: 500, p: muitas.map((_, i) => [i * 2, (i * 7) % 500, 3]) }, area, ESTILOS.suaves);
  assert.ok(suaves.filter((l) => l.cor === 2).length > 200);
});

test("pisca devagar: nunca apaga de todo nem passa de um ciclo por segundo", () => {
  for (const estilo of Object.values(ESTILOS)) {
    assert.ok(estilo.ciclo >= 2);
    for (let t = 0; t < 12; t += 0.1) {
      const b = brilho(t, { cor: 1, fase: 0.4 }, estilo);
      assert.ok(b >= estilo.apagada - 1e-9 && b <= 1 + 1e-9);
      assert.ok(Math.abs(brilho(t + 0.05, { cor: 1, fase: 0.4 }, estilo) - b) < 0.35);
    }
  }
  // As cores se revezam: num mesmo instante há acesa e apagada.
  const agora = CORES.map((_, cor) => brilho(0, { cor, fase: 0 }, ESTILOS.coloridas));
  assert.ok(Math.max(...agora) > 0.9 && Math.min(...agora) < 0.2);
});

test("apagada, a lâmpada é o vidro escuro da mesma cor", () => {
  assert.equal(escurecer(0xff8040, 0), 0);
  assert.equal(escurecer(0xff8040, 1), 0xff8040);
  assert.equal(escurecer(0xff8040, 0.5), 0x804020);
});

test("só some a que está embaixo do token ou do nome da zona", () => {
  const circulos = [{ x: 0, y: 0, r: 10 }];
  assert.equal(coberta({ x: 6, y: 6 }, circulos), true);
  assert.equal(coberta({ x: 9, y: 9 }, circulos), false);
  assert.equal(coberta({ x: 0, y: 0 }, []), false);
  const nome = [{ x: 0, y: 0, w: 100, h: 20 }];
  assert.equal(coberta({ x: 48, y: 5, raio: 3 }, nome), true);
  assert.equal(coberta({ x: 48, y: 30, raio: 3 }, nome), false);
});
