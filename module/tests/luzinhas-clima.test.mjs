import { test } from "node:test";
import assert from "node:assert/strict";
import { CLIMAS, TEMPOS, brilhoNoClima, brilhoParado, claraoNoClima, climaDoConfronto, queimou, sina } from "../ui/luzinhas-clima.mjs";

const luzes = Array.from({ length: 1500 }, (_, i) => ({ u: (i % 50) / 50, v: Math.floor(i / 50) / 30, cor: i % 4, fase: (i * 0.61803) % 1 }));
const media = (lista) => lista.reduce((a, b) => a + b, 0) / lista.length;
const fase = (n) => ({ n, total: 3 });

test("fora do combate a fase 1 não muda nada: as luzes não entregam a luta", () => {
  assert.equal(climaDoConfronto(), "normal");
  assert.equal(climaDoConfronto({ fase: fase(1) }), "normal");
  assert.equal(climaDoConfronto({ fase: { n: 1, total: 1 }, lutando: true }), "normal");
});

test("cada fase tem o seu clima, e a queda dele devolve o normal", () => {
  assert.equal(climaDoConfronto({ fase: fase(1), lutando: true, rodada: 1 }), "chegada");
  assert.equal(climaDoConfronto({ fase: fase(1), lutando: true, rodada: 2 }), "galhos");
  assert.equal(climaDoConfronto({ fase: fase(2) }), "sombras");
  assert.equal(climaDoConfronto({ fase: fase(3), pv: 50 }), "furia");
  assert.equal(climaDoConfronto({ fase: fase(3), pv: 0 }), "normal");
  // Zerou a fase 1, mas o mestre ainda não passou de fase.
  assert.equal(climaDoConfronto({ fase: fase(1), pv: 0, lutando: true, rodada: 3 }), "galhos");
});

test("queima a parte certa das lâmpadas, aos poucos, e nenhuma ressuscita na piora", () => {
  const quantas = (m) => luzes.filter((l) => queimou(l, m)).length / luzes.length;
  for (const clima of Object.keys(CLIMAS)) assert.ok(Math.abs(quantas({ clima }) - CLIMAS[clima].queimadas) < 0.05, clima);
  const furia = (ha) => ({ clima: "furia", antes: "sombras", ha });
  const jaMortas = quantas({ clima: "sombras" });
  assert.equal(quantas(furia(0)), jaMortas);
  assert.ok(quantas(furia(TEMPOS.queima / 2)) > jaMortas && quantas(furia(TEMPOS.queima / 2)) < quantas(furia(TEMPOS.queima)));
  for (const l of luzes) if (queimou(l, { clima: "galhos" })) assert.ok(queimou(l, furia(0)));
});

test("o brilho fica entre 0 e 1 em todo clima e transição", () => {
  for (const clima of Object.keys(CLIMAS)) {
    for (const antes of Object.keys(CLIMAS)) {
      for (const ha of [0, 0.5, 1.1, 3, 6, 12, Infinity]) {
        for (const l of luzes.slice(0, 40)) {
          const b = brilhoNoClima(l, 7.3, 0.8, { clima, antes, ha });
          assert.ok(b >= 0 && b <= 1 + 1e-9, `${antes}→${clima} ${ha}: ${b}`);
        }
        const c = claraoNoClima({ clima, antes, ha });
        assert.ok(c >= 0 && c <= 1 + 1e-9);
      }
    }
  }
});

test("na chegada as luzes falham duas vezes e voltam", () => {
  const em = (ha) => brilhoNoClima(luzes[3], 0, 1, { clima: "chegada", antes: "normal", ha });
  assert.ok(em(0.9) < 0.4 && em(1.9) > 0.9 && em(2.9) < 0.1 && em(5) === 1);
});

test("caiu na fase 3: silêncio, e as luzes voltam uma a uma até o normal", () => {
  const m = (ha) => ({ clima: "normal", antes: "furia", ha });
  const nivel = (ha) => media(luzes.map((l) => brilhoNoClima(l, 0, 0.9, m(ha))));
  assert.ok(nivel(3) < 0.05);
  assert.ok(nivel(7) > 0.2 && nivel(7) < 0.8);
  assert.ok(Math.abs(nivel(20) - 0.9) < 1e-9);
  assert.equal(claraoNoClima(m(20)), 1);
});

test("a fúria não é estrobo: a tela inteira não pisca junto", () => {
  const nivel = (t) => media(luzes.map((l) => brilhoNoClima(l, t, 0.8, { clima: "furia" })));
  const niveis = Array.from({ length: 200 }, (_, i) => nivel(i * 0.05));
  assert.ok(Math.max(...niveis) - Math.min(...niveis) < 0.08);
});

test("modo fotossensível: o nível do clima, sem variar no tempo", () => {
  const viva = luzes.find((l) => sina(l) > 0.6);
  const queimada = luzes.find((l) => sina(l) < 0.05);
  assert.equal(brilhoParado(viva, "furia"), 0.9);
  assert.equal(brilhoParado(viva, "sombras"), 0.45);
  assert.equal(brilhoParado(queimada, "furia"), 0);
});
