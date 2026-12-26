/* global PIXI */
/**
 * Home de Natal: neve caindo devagar e luzinhas de pisca-pisca que acendem e apagam no
 * lugar. O tremor, o desfoque e o rastro (mais leves que os da Home) são do FX Bus e
 * ficam em `efeitos-cena.mjs`, que liga e desliga tudo isto.
 */

/** Cena padrão da Home de Natal. */
export const CENAS_DO_NATAL = "Home de Natal";

/** Luzinhas: dourado (a maioria), vermelho e verde. [cor, peso] */
export const CORES_LUZINHAS = Object.freeze([[0xffc65c, 5], [0xff5a3c, 2], [0x5fe08a, 2]]);
/** Neve: branco e um azul frio. [cor, peso] */
export const CORES_NEVE = Object.freeze([[0xffffff, 3], [0xcfe4ff, 2]]);

export const FLOCOS = 90;
export const LUZINHAS = 26;

/** Quanto a neve anda de lado: um vento lento, que vai e volta (px de tela por segundo). */
export const vento = (t) => 5 * Math.sin(t * 0.13) + 3 * Math.sin(t * 0.31 + 1);

/** Pisca-pisca: acende, fica e apaga; nunca some de todo no meio do ciclo (0 a 1). */
export const piscaPisca = (t, freq, fase) => 0.12 + 0.88 * Math.max(0, Math.sin(t * freq * Math.PI * 2 + fase)) ** 1.5;

let natal = null;

function nascerFloco(f, area, emQualquerAltura, cor) {
  f.x = area.x + Math.random() * area.w;
  f.y = emQualquerAltura ? area.y + Math.random() * area.h : area.y - 15 / area.escala;
  // Floco maior está mais perto: cai mais rápido e balança mais.
  f.perto = Math.random();
  f.queda = 14 + f.perto * 30;
  f.raio = 1.2 + f.perto * 2.6;
  f.fase = Math.random() * Math.PI * 2;
  f.sprite.alpha = 0.35 + f.perto * 0.45;
  f.sprite.tint = cor;
}

function nascerLuzinha(l, cor) {
  l.fx = Math.random();
  l.fy = 0.3 + Math.random() * 0.68;
  l.raio = 3 + Math.random() * 6;
  l.freq = 0.05 + Math.random() * 0.12;
  l.fase = Math.random() * Math.PI * 2;
  l.sprite.tint = cor;
}

/** @param {{texturaDoBrilho: Function, areaVisivel: Function, corPorPeso: Function}} apoio de `efeitos-cena.mjs` */
export function iniciarNatal({ texturaDoBrilho, areaVisivel, corPorPeso }) {
  if (natal || !canvas?.stage || !canvas.app?.ticker) return;
  const container = new PIXI.Container();
  container.eventMode = "none";
  container.name = "op2-natal";
  const textura = texturaDoBrilho();
  const novo = (blend) => {
    const sprite = new PIXI.Sprite(textura);
    sprite.anchor.set(0.5);
    sprite.blendMode = blend;
    container.addChild(sprite);
    return { sprite };
  };
  const area0 = areaVisivel();
  const luzes = Array.from({ length: LUZINHAS }, () => {
    const l = novo(PIXI.BLEND_MODES.ADD);
    nascerLuzinha(l, corPorPeso(Math.random(), CORES_LUZINHAS));
    return l;
  });
  const flocos = Array.from({ length: FLOCOS }, () => {
    const f = novo(PIXI.BLEND_MODES.NORMAL);
    nascerFloco(f, area0, true, corPorPeso(Math.random(), CORES_NEVE));
    return f;
  });
  canvas.stage.addChild(container);
  let t = 0;
  const passo = () => {
    const dt = Math.min(0.1, canvas.app.ticker.deltaMS / 1000);
    t += dt;
    const area = areaVisivel();
    const px = 1 / area.escala;
    for (const f of flocos) {
      f.y += f.queda * dt * px;
      f.x += (vento(t) * (0.5 + f.perto) + Math.sin(t * 0.9 + f.fase) * 5) * dt * px;
      if (f.y > area.y + area.h + 20 * px || f.x < area.x - 60 * px || f.x > area.x + area.w + 60 * px) {
        nascerFloco(f, area, false, f.sprite.tint);
      }
      f.sprite.position.set(f.x, f.y);
      f.sprite.scale.set((f.raio * 4 * px) / 64);
    }
    for (const l of luzes) {
      l.sprite.position.set(area.x + l.fx * area.w, area.y + l.fy * area.h);
      l.sprite.scale.set((l.raio * 4 * px) / 64);
      l.sprite.alpha = piscaPisca(t, l.freq, l.fase) * 0.7;
    }
  };
  canvas.app.ticker.add(passo);
  natal = { container, passo, textura };
}

export function pararNatal() {
  if (!natal) return;
  canvas?.app?.ticker?.remove(natal.passo);
  natal.container.destroy({ children: true });
  natal.textura.destroy(true);
  natal = null;
}
