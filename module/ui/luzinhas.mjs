/* global PIXI */
/**
 * Luzinhas de Natal do mapa: acende uma luz colorida em cima de cada lâmpada já desenhada
 * na imagem, piscando devagar. Quem diz onde elas estão é um arquivo do mundo, apontado
 * pela flag `luzinhas: { arquivo, estilo }` da cena; o pacote não traz nada do mapa.
 *
 * Ficam acima do escuro da cena, então brilham quando o mestre apaga a luz. A que está
 * embaixo de um token ou do nome de uma zona some, para não riscar o retrato nem o texto. Só conta o token que ESTA tela
 * mostra: um buraco nas luzes entregaria a criatura escondida ao jogador.
 *
 * Com uma criatura em fases na cena, elas seguem o confronto (`luzinhas-clima.mjs`), e as
 * luzes do Foundry marcadas com a flag `luzinha` vão junto. Tudo na tela: nada é gravado.
 */
import { SYSTEM_ID } from "../config.mjs";
import { faseDaCriatura } from "../data/ataque-criatura.mjs";
import { brilhoNoClima, brilhoParado, claraoNoClima, climaDoConfronto, queimou } from "./luzinhas-clima.mjs";

/** Vermelho, verde, dourado e azul. A ordem é a do arquivo (0 = vermelho, 1 = verde). */
export const CORES = Object.freeze([0xff2f2f, 0x2fe25a, 0xffb52e, 0x3f8cff]);

export const ESTILOS = Object.freeze({
  /** Pisca-pisca de rua: as quatro cores se revezam. */
  coloridas: { mistura: [0, 1, 2, 3], ciclo: 3.4, apagada: 0.16, miolo: 0.95, halo: 0.6, alcance: 4.5 },
  /** Quase o desenho original: dourado que respira, com um vermelho ou verde aqui e ali. */
  suaves: { mistura: [2, 2, 2, 2, 2, 0, 2, 1], ciclo: 5.2, apagada: 0.3, miolo: 0, halo: 0.5, alcance: 2.8 },
});

/** Quadros por segundo da animação: pisca-pisca não precisa de mais. */
const QUADROS = 20;
const PASSOS_DE_COR = 24;

const mistura = (x, y) => ((Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0) / 2 ** 32;

/**
 * As lâmpadas do arquivo, prontas para animar: `p` é uma lista de [x, y, raio, cor?] em
 * pixels da imagem de `w` × `h`; `area` é onde a imagem está no canvas.
 */
export function lampadas({ w, h, p } = {}, area, estilo = ESTILOS.coloridas) {
  if (!(w > 0 && h > 0) || !Array.isArray(p)) return [];
  const [ex, ey] = [area.w / w, area.h / h];
  return p.map(([x, y, raio, cor]) => {
    const sorte = mistura(x, y);
    const c = CORES[cor] !== undefined ? cor : estilo.mistura[Math.floor(sorte * estilo.mistura.length)];
    return { x: area.x + x * ex, y: area.y + y * ey, u: x / w, v: y / h, raio: Math.max(2, raio) * ex, cor: c, fase: (sorte * 97) % 1 };
  });
}

/**
 * O brilho (0 a 1) de uma lâmpada. As cores acendem uma depois da outra e cada lâmpada
 * adianta ou atrasa um pouco. Um ciclo leva segundos: longe de qualquer estrobo.
 */
export function brilho(t, { cor, fase }, { ciclo, apagada }) {
  const onda = Math.sin(2 * Math.PI * (t / ciclo + cor / CORES.length + fase * 0.22));
  const x = Math.min(1, Math.max(0, (onda + 0.45) / 0.9));
  return apagada + (1 - apagada) * x * x * (3 - 2 * x);
}

/** A cor mais escura, para o vidro da lâmpada apagada. */
export const escurecer = (cor, k) => [16, 8, 0].reduce((soma, d) => soma | (Math.round(((cor >> d) & 255) * k) << d), 0);

/** A lâmpada está debaixo de algum token (círculo, com `r`) ou nome de zona (retângulo, com `w` e `h`)? */
export const coberta = (l, coisas) => coisas.some((c) => (c.r
  ? (l.x - c.x) ** 2 + (l.y - c.y) ** 2 < c.r ** 2
  : Math.abs(l.x - c.x) < c.w / 2 + l.raio && Math.abs(l.y - c.y) < c.h / 2 + l.raio));

let nomes = [];
/** Onde estão os nomes das zonas agora, pelo centro (`zonas-mapa.mjs` avisa). */
export const nomesNoMapa = (lista) => { nomes = lista; };

let acesas = null;
let pedido = 0;

function textura(lado, paradas) {
  const tela = document.createElement("canvas");
  tela.width = tela.height = lado;
  const g = tela.getContext("2d");
  const grad = g.createRadialGradient(lado / 2, lado / 2, 0, lado / 2, lado / 2, lado / 2);
  for (const [onde, alfa] of paradas) grad.addColorStop(onde, `rgba(255,255,255,${alfa})`);
  g.fillStyle = grad;
  g.fillRect(0, 0, lado, lado);
  return PIXI.Texture.from(tela);
}

const tokensNaTela = () => (canvas.tokens?.placeables ?? [])
  .filter((t) => t.visible)
  .map((t) => ({ x: t.center.x, y: t.center.y, r: Math.max(t.w, t.h) * 0.5 }));

/* ---- o confronto ---- */

/** O clima desta cena agora, pela criatura em fases que está nela. */
function climaDaCena() {
  if (!game.settings.get(SYSTEM_ID, "luzinhasReagem")) return "normal";
  const cena = canvas.scene;
  for (const token of cena?.tokens ?? []) {
    const sistema = token.actor?.type === "criatura" ? token.actor.system : null;
    const fase = sistema && faseDaCriatura(sistema);
    if (!fase || fase.total < 2) continue;
    const luta = game.combats.find((c) => c.started && c.combatants.some((x) => x.tokenId === token.id && (!x.sceneId || x.sceneId === cena.id)));
    return climaDoConfronto({ fase, pv: sistema.recursos?.pv?.value ?? 1, lutando: Boolean(luta), rodada: luta?.round ?? 0 });
  }
  return "normal";
}

/** Escurece (ou devolve) o clarão das luzes do Foundry que são das luzinhas, só nesta tela. */
function ajustarClaroes(forca, clima) {
  for (const luz of canvas.lighting?.placeables ?? []) {
    if (!luz.document.getFlag(SYSTEM_ID, "luzinha")) continue;
    if (forca >= 1 && clima === "normal") delete luz._getLightSourceData;
    else {
      luz._getLightSourceData = function comClima() {
        const dados = Object.getPrototypeOf(this)._getLightSourceData.call(this);
        return Object.assign(dados, {
          alpha: dados.alpha * forca, luminosity: dados.luminosity * forca, dim: dados.dim * (0.6 + 0.4 * forca), bright: dados.bright * forca,
        }, clima === "furia" ? { animation: { ...dados.animation, type: "torch", speed: 4, intensity: 6 } } : {});
      };
    }
    luz.initializeLightSource();
  }
}

const FAISCAS = 180;

/** As faíscas de uma lâmpada que estoura: poucas, pequenas e rápidas. */
function criarFaiscas(container, tex, escala) {
  const camada = new PIXI.ParticleContainer(FAISCAS, { position: true, vertices: true, tint: true });
  camada.blendMode = PIXI.BLEND_MODES.ADD;
  container.addChild(camada);
  const todas = Array.from({ length: FAISCAS }, () => {
    const sprite = new PIXI.Sprite(tex);
    sprite.anchor.set(0.5);
    sprite.alpha = 0;
    camada.addChild(sprite);
    return { sprite, vida: 0 };
  });
  let proxima = 0;
  return {
    estourar(l) {
      for (let i = 0; i < 8; i += 1) {
        const f = todas[proxima];
        proxima = (proxima + 1) % FAISCAS;
        const rumo = Math.random() * Math.PI * 2;
        const forca = (50 + Math.random() * 170) * escala;
        Object.assign(f, { vx: Math.cos(rumo) * forca, vy: Math.sin(rumo) * forca, total: 0.35 + Math.random() * 0.5 });
        f.vida = f.total;
        f.sprite.tint = i % 3 ? 0xffc266 : 0xfff4d8;
        f.sprite.position.set(l.x, l.y);
        f.sprite.scale.set(((3 + Math.random() * 5) * escala * 2) / 64);
      }
    },
    mover(dt) {
      for (const f of todas) {
        if (f.vida <= 0) continue;
        f.vida -= dt;
        f.vx *= 1 - 2.4 * dt;
        f.vy *= 1 - 2.4 * dt;
        f.sprite.x += f.vx * dt;
        f.sprite.y += f.vy * dt;
        f.sprite.alpha = Math.max(0, f.vida / f.total);
      }
    },
  };
}

/** Liga as luzinhas da cena aberta, se ela tiver. `parado`: acesas sem piscar. */
export async function iniciarLuzinhas({ parado = false } = {}) {
  const cena = canvas?.scene;
  const cfg = cena?.getFlag?.(SYSTEM_ID, "luzinhas");
  if (acesas?.cena === cena?.id && acesas.arquivo === cfg?.arquivo && acesas.estilo === cfg?.estilo) return;
  pararLuzinhas();
  if (!cfg?.arquivo || !canvas.interface || !canvas.app?.ticker) return;
  const meu = ++pedido;
  let dados = null;
  try { dados = await (await fetch(foundry.utils.getRoute(cfg.arquivo))).json(); } catch { /* arquivo sumiu: a cena abre sem as luzes */ }
  if (meu !== pedido || canvas.scene?.id !== cena.id) return;

  const estilo = ESTILOS[cfg.estilo] ?? ESTILOS.coloridas;
  const { sceneX: x, sceneY: y, sceneWidth: w, sceneHeight: h } = canvas.dimensions;
  const luzes = lampadas(dados ?? {}, { x, y, w, h }, estilo);
  if (!luzes.length) return;

  const container = new PIXI.Container();
  container.eventMode = "none";
  container.name = "op2-luzinhas";
  const texturas = [textura(32, [[0, 1], [0.55, 1], [1, 0]]), textura(64, [[0, 0.9], [0.18, 0.55], [0.5, 0.14], [1, 0]])];
  const camada = (tex, blend, raioDe) => {
    const c = new PIXI.ParticleContainer(luzes.length, { tint: true });
    c.blendMode = blend;
    for (const l of luzes) {
      const s = new PIXI.Sprite(tex);
      s.anchor.set(0.5);
      s.position.set(l.x, l.y);
      s.scale.set((raioDe(l) * 2) / tex.width);
      c.addChild(s);
    }
    container.addChild(c);
    return c.children;
  };
  const miolos = estilo.miolo ? camada(texturas[0], PIXI.BLEND_MODES.NORMAL, (l) => l.raio * 1.35) : null;
  const halos = camada(texturas[1], PIXI.BLEND_MODES.ADD, (l) => Math.min(l.raio * estilo.alcance, l.raio + 26));
  halos.forEach((s, i) => { s.tint = CORES[luzes[i].cor]; });
  const tons = CORES.map((cor) => Array.from({ length: PASSOS_DE_COR + 1 }, (_, k) => escurecer(cor, k / PASSOS_DE_COR)));

  let t = 0;
  let espera = 0;
  let atrasTokens = 0;
  let tampadas = [];
  // Quem entra (ou dá F5) no meio da luta já encontra o clima dela, sem a transição.
  const momento = { clima: climaDaCena(), ha: Infinity };
  momento.antes = momento.clima;
  // O clarão do chão muda em degraus: refazer as luzes do Foundry a cada quadro pesaria.
  const chao = { forca: 1, clima: "normal" };
  let proximoEstouro = 0;
  const faiscas = parado ? null : criarFaiscas(container, texturas[1], w / 3543);
  const mortas = luzes.map((l) => queimou(l, momento));

  const seguirOConfronto = () => {
    const clima = climaDaCena();
    if (clima !== momento.clima) Object.assign(momento, { antes: momento.clima, clima, ha: 0 });
    const forca = Math.round((parado ? claraoNoClima({ clima }) : claraoNoClima(momento)) * 20) / 20;
    if (forca === chao.forca && clima === chao.clima) return;
    Object.assign(chao, { forca, clima });
    ajustarClaroes(forca, clima);
  };
  const estouros = () => {
    if (!faiscas) return;
    luzes.forEach((l, i) => {
      const morreu = queimou(l, momento);
      if (morreu && !mortas[i] && !tampadas[i] && Math.random() < 0.09) faiscas.estourar(l);
      mortas[i] = morreu;
    });
    if (momento.clima !== "furia" || t < proximoEstouro) return;
    proximoEstouro = t + 0.8 + Math.random() * 2;
    const i = Math.floor(Math.random() * luzes.length);
    if (!tampadas[i]) faiscas.estourar(luzes[i]);
  };
  const pintar = () => {
    luzes.forEach((l, i) => {
      const b = parado ? brilhoParado(l, momento.clima) : brilhoNoClima(l, t, brilho(t, l, estilo), momento);
      const some = tampadas[i] ? 0 : 1;
      halos[i].alpha = some * b * estilo.halo;
      if (!miolos) return;
      miolos[i].alpha = some * estilo.miolo;
      miolos[i].tint = tons[l.cor][Math.round((b ? 0.2 + 0.8 * b : 0.08) * PASSOS_DE_COR)];
    });
  };
  let relogio = performance.now();
  const passo = () => {
    // Relógio de verdade: quem trocou de janela ou tem a tela lenta não fica para trás.
    const agora = performance.now();
    const dt = (agora - relogio) / 1000;
    relogio = agora;
    t += dt;
    momento.ha += dt;
    faiscas?.mover(Math.min(0.1, dt));
    if ((espera += dt) < 1 / QUADROS) return;
    espera = 0;
    if ((atrasTokens -= 1) <= 0) {
      atrasTokens = 4;
      const porCima = [...tokensNaTela(), ...nomes];
      tampadas = luzes.map((l) => coberta(l, porCima));
      seguirOConfronto();
      estouros();
    }
    pintar();
  };
  pintar();
  canvas.interface.addChildAt(container, 0);
  canvas.app.ticker.add(passo);
  acesas = { cena: cena.id, arquivo: cfg.arquivo, estilo: cfg.estilo, container, passo, texturas };
}

export function pararLuzinhas() {
  pedido += 1;
  if (!acesas) return;
  canvas?.app?.ticker?.remove(acesas.passo);
  if (!acesas.container.destroyed) acesas.container.destroy({ children: true });
  for (const tex of acesas.texturas) tex.destroy(true);
  acesas = null;
}

/** O mestre pôs, trocou ou tirou as luzinhas da cena aberta: a tela acompanha. */
export function registrarLuzinhas(atualizar) {
  game.settings.register(SYSTEM_ID, "luzinhasReagem", {
    name: "OP2.EfeitosCena.LuzinhasReagem", hint: "OP2.EfeitosCena.LuzinhasReagemDica", scope: "world", config: true, type: Boolean, default: true,
  });
  Hooks.on("updateScene", (cena, mudou) => {
    if (cena.id === canvas?.scene?.id && foundry.utils.hasProperty(mudou, `flags.${SYSTEM_ID}.luzinhas`)) atualizar();
  });
}
