import test from "node:test";
import assert from "node:assert/strict";
import { instalarStubs } from "./stub-foundry.mjs";

instalarStubs();
const { divisas, tracejar, lugarDoNome, pontosDe, zonasAparecem } = await import("../cena/zonas-mapa.mjs");
const compr = (l) => l.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - l[i].x, p.y - l[i].y), 0);
const total = (ls) => Math.round(ls.reduce((s, l) => s + compr(l), 0));

test("as zonas só aparecem com combate iniciado, a não ser que o mestre peça sempre", () => {
  assert.deepEqual(["tudo", "linhas", "sempre", "nao"].map((m) => zonasAparecem(m, false)), [false, false, true, false]);
  assert.deepEqual(["tudo", "linhas", "sempre", "nao"].map((m) => zonasAparecem(m, true)), [true, true, true, false]);
});

test("a divisa de duas zonas é uma linha só, mesmo com um canto no meio do lado da outra", () => {
  const a = pontosDe([0, 0, 100, 0, 100, 100, 0, 100]);
  const b = pontosDe([100, 50, 200, 50, 200, 150, 100, 150]);
  // 400 + 400 menos os 50 que as duas têm em comum.
  assert.equal(total(divisas([a, b])), 750);
  // A beirada da cena não é divisa: sobra a linha entre as duas metades.
  const limites = { x: 0, y: 0, width: 200, height: 100 };
  const meias = divisas([a, pontosDe([100, 0, 200, 0, 200, 100, 100, 100])], { limites });
  assert.deepEqual([meias.length, total(meias)], [1, 100]);
});

test("a zona solta vira uma linha fechada e o tracejado respeita traço e vão", () => {
  const [linha] = divisas([pontosDe([0, 0, 100, 0, 100, 100, 0, 100])]);
  assert.equal(linha.length, 5);
  assert.deepEqual(linha[0], linha.at(-1));
  const tracos = tracejar(linha, 30, 10);
  assert.equal(tracos.length, 10);
  assert.ok(tracos.every((t) => Math.abs(compr(t) - 30) < 0.01));
  // Um traço passa pela quina sem se partir.
  assert.ok(tracos.some((t) => t.length === 3));
});

test("o nome fica deitado se couber, em pé na zona estreita, e fora do buraco", () => {
  assert.equal(lugarDoNome([pontosDe([0, 0, 400, 0, 400, 100, 0, 100])], { largura: 200, altura: 30, passo: 10 }).emPe, false);
  assert.equal(lugarDoNome([pontosDe([0, 0, 100, 0, 100, 400, 0, 400])], { largura: 200, altura: 30, passo: 10 }).emPe, true);
  // Zona pequena: desce do meio, sem encostar na divisa.
  const baixo = lugarDoNome([pontosDe([0, 0, 200, 0, 200, 200, 0, 200])], { largura: 100, altura: 20, passo: 50 });
  assert.ok(baixo.y > 140 && baixo.y < 185, `y = ${baixo.y}`);
  const anel = [pontosDe([0, 0, 400, 0, 400, 400, 0, 400]), pontosDe([100, 100, 300, 100, 300, 300, 100, 300])];
  const p = lugarDoNome(anel, { largura: 200, altura: 30, passo: 10 });
  assert.ok(p.x < 100 || p.x > 300 || p.y < 100 || p.y > 300);
});
