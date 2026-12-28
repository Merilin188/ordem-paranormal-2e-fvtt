/* global PIXI */
/**
 * A ferramenta da Ordem em uso, na mesa toda: uma animação curta no token e um som.
 *
 * É sempre a mesma, com ou sem reação no ponto: a leitura vai só para quem usou e para o
 * mestre, e a tela não pode entregar o resultado (nem o bipe do EMF, que é pista e está
 * no texto do ponto). Tudo desenhado e tocado na hora, sem arquivo.
 */
import { SYSTEM_ID } from "../config.mjs";
import { paraTodos, registrarAcaoDeTodos } from "./socket.mjs";

const DURACAO = { camera: 900, lanternaUV: 1500, infravermelho: 2000, emf: 2000, poRevelador: 2200, radio: 2200, termometro: 1900, laser: 2600, laboratorio: 2400 };

/** Aparece e some: sobe até `pico` e cai até o fim. Pura, `t` de 0 a 1. */
export const pulso = (t, pico = 0.25) => (t <= 0 || t >= 1 ? 0 : t < pico ? t / pico : 1 - (t - pico) / (1 - pico));

/** Pedaços estáveis para poeira e bolhas: o mesmo sorteio do começo ao fim da animação. */
const sorteio = (n) => Array.from({ length: n }, () => ({ a: Math.random() * Math.PI * 2, d: Math.random(), v: 0.5 + Math.random() / 2, r: 0.4 + Math.random() }));

/** Um setor de círculo a partir do token, na direção `ang` (radianos). */
function setor(g, raio, ang, abertura) {
  g.moveTo(0, 0).arc(0, 0, raio, ang - abertura / 2, ang + abertura / 2).lineTo(0, 0);
}

/**
 * Cada ferramenta: (g, t, s, ctx), com `g` já limpo e centrado no token, `t` de 0 a 1 e
 * `s` o tamanho do quadrado. `calma`: sem clarão (fotossensibilidade).
 */
const DESENHO = {
  camera(g, t, s, { calma }) {
    const clarao = pulso(t, 0.12) * (calma ? 0.2 : 0.75);
    g.beginFill(0xffffff, clarao * 0.5).drawCircle(0, 0, s * 2.6).endFill();
    g.beginFill(0xffffff, clarao).drawCircle(0, 0, s * 1.2).endFill();
    const l = s * (1.5 - 0.35 * Math.min(1, t * 4)), c = s * 0.35;
    g.lineStyle(Math.max(2, s * 0.04), 0xffffff, 1 - t);
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.moveTo(x * l, y * (l - c)).lineTo(x * l, y * l).lineTo(x * (l - c), y * l);
  },
  lanternaUV(g, t, s, { ang, calma }) {
    const f = pulso(t, 0.18) * (calma ? 0.4 : 1);
    for (const [raio, alfa] of [[5, 0.22], [4, 0.24], [2.6, 0.3]]) { g.beginFill(0x8a3dff, alfa * f); setor(g, s * raio, ang, 1.05); g.endFill(); }
    g.beginFill(0xe2c8ff, 0.7 * f).drawCircle(0, 0, s * 0.35).endFill();
  },
  infravermelho(g, t, s, { ang }) {
    const f = pulso(t, 0.15);
    g.beginFill(0xff4a1c, 0.12 * f); setor(g, s * 4, ang, 0.9); g.endFill();
    const linha = ang + Math.sin(t * Math.PI * 4) * 0.42;
    g.lineStyle(Math.max(2, s * 0.05), 0xff7a3c, 0.9 * f).moveTo(0, 0).lineTo(Math.cos(linha) * s * 4, Math.sin(linha) * s * 4);
  },
  emf(g, t, s) {
    for (let i = 0; i < 4; i += 1) {
      const p = (t * 2 + i / 4) % 1;
      g.lineStyle(Math.max(2, s * 0.045), 0x7dffa0, (1 - p) * 0.8 * pulso(t, 0.1));
      g.drawCircle(0, 0, s * (0.5 + p * 1.9));
    }
  },
  poRevelador(g, t, s, { pontos }) {
    for (const p of pontos) {
      const q = Math.min(1, t * 1.6 * p.v), d = s * (0.3 + p.d * 1.7) * (1 - (1 - q) ** 3);
      g.beginFill(0xf4f1ea, 0.85 * pulso(t, 0.2)).drawCircle(Math.cos(p.a) * d, Math.sin(p.a) * d + s * 0.5 * t * t, Math.max(1.2, s * 0.03 * p.r)).endFill();
    }
  },
  radio(g, t, s) {
    for (let i = 0; i < 3; i += 1) {
      const p = (t * 1.6 + i / 3) % 1, raio = s * (0.6 + p * 1.6);
      g.lineStyle(Math.max(2, s * 0.035), 0xe8b53a, (1 - p) * 0.8 * pulso(t, 0.1));
      for (let k = 0; k <= 60; k += 1) {
        const a = (k / 60) * Math.PI * 2, r = raio + Math.sin(k * 2.7 + t * 60) * s * 0.07 * (k % 60 ? 1 : 0);
        if (k) g.lineTo(Math.cos(a) * r, Math.sin(a) * r); else g.moveTo(raio, 0);
      }
    }
  },
  termometro(g, t, s) {
    const f = pulso(t, 0.2), v = t * Math.PI * 2;
    g.lineStyle(Math.max(3, s * 0.07), 0x4db8ff, 0.85 * f).arc(0, 0, s * 0.95, v, v + Math.PI * 0.9);
    g.lineStyle(Math.max(3, s * 0.07), 0xff6a3c, 0.85 * f);
    g.moveTo(Math.cos(v + Math.PI) * s * 0.95, Math.sin(v + Math.PI) * s * 0.95).arc(0, 0, s * 0.95, v + Math.PI, v + Math.PI * 1.9);
  },
  laser(g, t, s) {
    const f = pulso(t, 0.2), n = 9, l = s * 4.5, anda = Math.sin(t * Math.PI * 2) * s * 0.5;
    g.lineStyle(Math.max(1.5, s * 0.02), 0x39ff7a, 0.6 * f);
    for (let i = -n; i <= n; i += 1) {
      const x = (i / n) * l + anda, m = Math.sqrt(Math.max(0, l * l - x * x));
      g.moveTo(x, -m).lineTo(x, m).moveTo(-m, x).lineTo(m, x);
    }
  },
  laboratorio(g, t, s, { pontos }) {
    for (const p of pontos.slice(0, 26)) {
      const q = (t * 1.5 * p.v + p.d) % 1;
      g.lineStyle(Math.max(1.5, s * 0.02), 0x6fe0d0, (1 - q) * pulso(t, 0.15)).beginFill(0x6fe0d0, 0.2 * (1 - q));
      g.drawCircle(Math.cos(p.a) * s * 0.6 + Math.sin(q * 9 + p.a) * s * 0.06, s * 0.4 - q * s * 1.7, s * 0.06 * p.r).endFill();
    }
  },
};

/* ---- som ---- */

/** Clique, chiado e apito sintetizados. [tipo, início, duração, frequência, força] */
const SONS = {
  camera: [["chiado", 0, 0.05, 3200, 0.5], ["chiado", 0.12, 0.08, 1800, 0.4]],
  lanternaUV: [["sobe", 0, 0.28, 900, 0.12], ["chiado", 0.28, 0.12, 2400, 0.4]],
  infravermelho: [["tom", 0, 0.09, 1250, 0.14], ["chiado", 0.15, 0.9, 700, 0.05]],
  emf: [["chiado", 0, 0.04, 2600, 0.35], ["tom", 0.08, 0.3, 190, 0.12]],
  poRevelador: [["chiado", 0, 0.9, 5200, 0.12]],
  radio: [["chiado", 0, 1.5, 1500, 0.22]],
  termometro: [["tom", 0, 0.08, 980, 0.13]],
  laser: [["sobe", 0, 0.6, 320, 0.09], ["tom", 0.6, 1.2, 120, 0.1]],
  laboratorio: [["tom", 0, 0.06, 420, 0.12], ["tom", 0.25, 0.06, 610, 0.1], ["tom", 0.45, 0.06, 500, 0.1], ["tom", 0.8, 0.06, 700, 0.08]],
};

function tocar(subtipo) {
  const Contexto = window.AudioContext ?? window.webkitAudioContext;
  let volume = 0.5;
  try { volume = game.settings.get("core", "globalInterfaceVolume") ?? 0.5; } catch { /* sem o setting */ }
  if (!Contexto || volume <= 0 || !SONS[subtipo]) return;
  try {
    const ctx = new Contexto();
    let fim = 0;
    for (const [tipo, inicio, dura, freq, forca] of SONS[subtipo]) {
      const t = ctx.currentTime + inicio;
      const ganho = ctx.createGain();
      ganho.gain.setValueAtTime(0.0001, t);
      ganho.gain.exponentialRampToValueAtTime(forca * volume, t + 0.01);
      ganho.gain.exponentialRampToValueAtTime(0.0001, t + dura);
      ganho.connect(ctx.destination);
      if (tipo === "chiado") {
        const amostra = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dura), ctx.sampleRate);
        const dados = amostra.getChannelData(0);
        for (let i = 0; i < dados.length; i += 1) dados[i] = Math.random() * 2 - 1;
        const fonte = ctx.createBufferSource(), filtro = ctx.createBiquadFilter();
        fonte.buffer = amostra; filtro.type = "bandpass"; filtro.frequency.value = freq; filtro.Q.value = 0.8;
        fonte.connect(filtro).connect(ganho); fonte.start(t);
      } else {
        const o = ctx.createOscillator();
        o.frequency.setValueAtTime(freq, t);
        if (tipo === "sobe") o.frequency.exponentialRampToValueAtTime(freq * 3, t + dura);
        o.connect(ganho); o.start(t); o.stop(t + dura);
      }
      fim = Math.max(fim, inicio + dura);
    }
    setTimeout(() => void ctx.close(), fim * 1000 + 300);
  } catch (erro) { console.warn("OP2 | som da ferramenta", erro); }
}

/* ---- na cena ---- */

function animar({ atorUuid, subtipo }) {
  if (!DESENHO[subtipo] || !game.settings.get(SYSTEM_ID, "efeitosFerramenta")) return;
  const token = canvas?.ready ? canvas.tokens.placeables.find((t) => t.actor?.uuid === atorUuid && t.visible) : null;
  if (!token) return;
  tocar(subtipo);
  const g = new PIXI.Graphics();
  g.eventMode = "none";
  g.position.set(token.center.x, token.center.y);
  canvas.interface.addChild(g);
  let calma = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  try { calma ||= game.settings.get("core", "photosensitiveMode"); } catch { /* sem o setting */ }
  const ctx = { ang: ((token.document.rotation + 90) * Math.PI) / 180, calma, pontos: sorteio(70) };
  const inicio = performance.now();
  const quadro = () => {
    const t = (performance.now() - inicio) / DURACAO[subtipo];
    if (t >= 1 || g.destroyed || token.destroyed) {
      canvas.app?.ticker.remove(quadro);
      if (!g.destroyed) g.destroy();
      return;
    }
    g.position.set(token.center.x, token.center.y);
    g.clear();
    DESENHO[subtipo](g, t, canvas.dimensions.size, ctx);
  };
  canvas.app.ticker.add(quadro);
}

/** Mostra a ferramenta em uso para a mesa toda. */
export function mostrarFerramenta(ator, subtipo) {
  const dados = { atorUuid: ator.uuid, subtipo };
  paraTodos("op2FerramentaEmUso", dados);
  animar(dados);
}

export function registrarEfeitosDeFerramenta() {
  game.settings.register(SYSTEM_ID, "efeitosFerramenta", {
    name: "OP2.Ferramenta.EfeitosNome", hint: "OP2.Ferramenta.EfeitosDica", scope: "client", config: true, type: Boolean, default: true,
  });
  registrarAcaoDeTodos("op2FerramentaEmUso", animar);
}
