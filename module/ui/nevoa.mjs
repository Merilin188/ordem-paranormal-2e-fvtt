/* global PIXI */
/**
 * A névoa pintada no mapa, em movimento lento.
 *
 * A cena aponta a imagem na flag `nevoa: { arquivo, forca?, velocidade? }`: só a névoa do
 * mapa, borrada, com o resto transparente. Ela vive no mundo, como o mapa. Aqui ela ondula
 * e muda de claridade conforme duas camadas de nuvens passam. Fica embaixo dos tokens e do nome das zonas, escurece junto com a cena e não
 * aparece no modo fotossensível, em que o mapa pintado basta.
 */
import { SYSTEM_ID } from "../config.mjs";
import { urlDaNevoa } from "./efeitos-perseguicao.mjs";

const entre = (v, min, max, padrao) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : padrao);

/** A flag da cena com os limites; null se ela não tem névoa. Pura. */
export function configDaNevoa(flag) {
  if (!flag?.arquivo) return null;
  return { arquivo: flag.arquivo, forca: entre(flag.forca, 0, 1, 0.9), velocidade: entre(flag.velocidade, 0, 4, 1) };
}

/**
 * Quanto cada camada de nuvens já andou, em voltas da textura (0 a 1). Duas camadas em
 * rumos diferentes: a névoa muda de forma em vez de só deslizar. Pura.
 */
export function deriva(t, velocidade = 1) {
  const volta = (v) => v - Math.floor(v);
  const s = t * velocidade;
  return { a: [volta(-s * 0.0052), volta(s * 0.0011)], b: [volta(s * 0.0034), volta(-s * 0.0027)] };
}

const VERTICE = `
precision mediump float;
attribute vec2 aVertexPosition;
attribute vec2 aTextureCoord;
uniform mat3 translationMatrix;
uniform mat3 projectionMatrix;
varying vec2 vUv;
void main() {
  vUv = aTextureCoord;
  gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0);
}`;

const FRAGMENTO = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D nuvens;
uniform sampler2D pintada;
uniform vec2 a;
uniform vec2 b;
uniform float proporcao;
uniform float forca;
uniform float media;
void main() {
  vec2 p = vec2(vUv.x * proporcao, vUv.y);
  float n1 = texture2D(nuvens, p * 1.2 + a).a;
  float n2 = texture2D(nuvens, p * 1.9 + b).a;
  // As nuvens empurram a névoa pintada, que avança e recua sem sair do lugar dela.
  vec4 nevoa = texture2D(pintada, vUv + (vec2(n1, n2) - media) * vec2(0.16, 0.16 * proporcao));
  float densa = smoothstep(media * 1.4, media * 2.6, n1 + n2);
  // Clareia em direção ao branco: multiplicar estouraria o azul e amarelaria a nuvem.
  gl_FragColor = vec4(mix(nevoa.rgb * 0.66, mix(nevoa.rgb, vec3(nevoa.a), 0.2), densa), nevoa.a) * forca;
}`;

let nevoa = null;
let pedido = 0;

export function pararNevoa() {
  pedido += 1;
  if (!nevoa) return;
  canvas?.app?.ticker?.remove(nevoa.passo);
  if (!nevoa.camada.destroyed) nevoa.camada.destroy({ children: true });
  nevoa = null;
}

/** Liga a névoa da cena aberta, se ela tiver. */
export async function iniciarNevoa({ parado = false } = {}) {
  const cena = canvas?.scene;
  const cfg = parado ? null : configDaNevoa(cena?.getFlag?.(SYSTEM_ID, "nevoa"));
  const chave = cfg && `${cena.id} ${JSON.stringify(cfg)}`;
  if (nevoa && nevoa.chave === chave) return;
  pararNevoa();
  if (!cfg || !canvas.primary || !canvas.app?.ticker) return;
  const meu = pedido;
  const [pintada, nuvens] = await Promise.all([
    foundry.canvas.loadTexture(foundry.utils.getRoute(cfg.arquivo)).catch(() => null),
    PIXI.Texture.fromURL(urlDaNevoa("#ffffff"), { wrapMode: PIXI.WRAP_MODES.REPEAT }).catch(() => null),
  ]);
  if (!pintada || !nuvens || meu !== pedido || canvas.scene?.id !== cena.id) return;
  nuvens.baseTexture.wrapMode = PIXI.WRAP_MODES.REPEAT;

  const { sceneX: x, sceneY: y, sceneWidth: w, sceneHeight: h } = canvas.dimensions;
  // `media`: a densidade típica da textura de nuvens, o ponto em que a névoa fica como foi pintada.
  const uniforms = { nuvens, pintada, a: [0, 0], b: [0, 0], proporcao: w / h, forca: cfg.forca, media: 0.27 };
  const geometria = new PIXI.Geometry()
    .addAttribute("aVertexPosition", [x, y, x + w, y, x + w, y + h, x, y + h], 2)
    .addAttribute("aTextureCoord", [0, 0, 1, 0, 1, 1, 0, 1], 2)
    .addIndex([0, 1, 2, 0, 2, 3]);
  const camada = new PIXI.Container();
  camada.eventMode = "none";
  camada.name = "op2-nevoa";
  // Em cima do mapa e dos ladrilhos, embaixo do contorno das zonas e dos tokens.
  camada.elevation = 0;
  camada.sortLayer = (foundry.canvas.groups?.PrimaryCanvasGroup?.SORT_LAYERS?.DRAWINGS ?? 600) - 1;
  camada.addChild(new PIXI.Mesh(geometria, PIXI.Shader.from(VERTICE, FRAGMENTO, uniforms)));
  const passo = () => Object.assign(uniforms, deriva(performance.now() / 1000, cfg.velocidade));
  passo();
  canvas.primary.addChild(camada);
  canvas.app.ticker.add(passo);
  nevoa = { chave, camada, passo };
}

/** Chamado no init. `atualizar` religa os efeitos quando a névoa da cena muda. */
export function registrarNevoa(atualizar) {
  Hooks.on("updateScene", (cena, mudou) => {
    if (cena.id === canvas?.scene?.id && foundry.utils.hasProperty(mudou, `flags.${SYSTEM_ID}.nevoa`)) atualizar();
  });
}
