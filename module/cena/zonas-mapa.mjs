/* global PIXI */
/**
 * O contorno das zonas no mapa, como o livro desenha (Gamma, p. 38-39): linha branca
 * tracejada em cada divisa e o nome da zona numa tarja preta. Sai do próprio desenho das
 * regiões, fica embaixo dos tokens e todos veem, mas só com combate iniciado: antes disso o
 * mapa não pode entregar que ali vai ter luta.
 */
import { SYSTEM_ID } from "../config.mjs";
import { nomesNoMapa } from "../ui/luzinhas.mjs";
import { emCombate, zonasDaCena } from "./zonas.mjs";

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Onde `p` cai no segmento a→b: `t` (0 a 1) e a distância até ele. */
function noSegmento(p, a, b) {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return { t, d: dist(p, { x: a.x + dx * t, y: a.y + dy * t }) };
}

/** [x, y, x, y…] → pontos. */
export const pontosDe = (lista) => Array.from({ length: Math.floor(lista.length / 2) }, (_, i) => ({ x: lista[i * 2], y: lista[i * 2 + 1] }));

/**
 * As divisas de vários polígonos, cada trecho uma vez só: duas zonas que se encostam têm a
 * mesma linha, e dois tracejados fora de fase virariam linha cheia. O que corre pela beirada
 * da cena não é divisa. Devolve linhas contínuas (a fechada repete o primeiro ponto). Pura.
 */
export function divisas(poligonos, { limites = null, folga = 2 } = {}) {
  const vertices = [];
  const idDe = (p) => {
    const i = vertices.findIndex((v) => dist(v, p) <= folga);
    return i >= 0 ? i : vertices.push(p) - 1;
  };
  const arestas = poligonos.flatMap((pontos) => {
    const ids = pontos.map(idDe);
    return ids.map((id, i) => [id, ids[(i + 1) % ids.length]]).filter(([a, b]) => a !== b);
  });
  const naBeirada = (a, b) => limites && [["x", limites.x], ["x", limites.x + limites.width], ["y", limites.y], ["y", limites.y + limites.height]]
    .some(([eixo, valor]) => Math.abs(a[eixo] - valor) <= folga && Math.abs(b[eixo] - valor) <= folga);

  const ligados = new Map();
  for (const [a, b] of arestas) {
    // O canto de uma zona no meio da linha de outra parte a linha em duas.
    const cortes = vertices.map((v, id) => ({ id, ...noSegmento(v, vertices[a], vertices[b]) }))
      .filter((c) => c.d <= folga && c.id !== a && c.id !== b).sort((x, y) => x.t - y.t).map((c) => c.id);
    const trilha = [a, ...cortes, b];
    for (let i = 1; i < trilha.length; i++) {
      const [de, para] = [trilha[i - 1], trilha[i]];
      if (naBeirada(vertices[de], vertices[para])) continue;
      ligados.set(de, (ligados.get(de) ?? new Set()).add(para));
      ligados.set(para, (ligados.get(para) ?? new Set()).add(de));
    }
  }

  const linhas = [];
  const seguir = (inicio) => {
    const linha = [inicio];
    for (let atual = inicio; ;) {
      const [proximo] = ligados.get(atual) ?? [];
      if (proximo === undefined) break;
      ligados.get(atual).delete(proximo);
      ligados.get(proximo).delete(atual);
      linha.push(proximo);
      atual = proximo;
      // Encruzilhada: a linha acaba aqui e as outras saem dela.
      if (pontas.has(atual)) break;
    }
    if (linha.length > 1) linhas.push(linha.map((id) => vertices[id]));
  };
  const pontas = new Set([...ligados].filter(([, v]) => v.size !== 2).map(([id]) => id));
  for (const id of pontas) while (ligados.get(id).size) seguir(id);
  for (const id of ligados.keys()) while (ligados.get(id).size) seguir(id);
  return linhas;
}

/** Os traços de uma linha tracejada; um traço dobra junto com a linha. Pura. */
export function tracejar(linha, traco, vao) {
  const tracos = [];
  let atual = [linha[0]];
  let falta = traco;
  let desenhando = true;
  for (let i = 1; i < linha.length; i++) {
    let de = linha[i - 1];
    for (let resto = dist(de, linha[i]); resto > 0;) {
      const anda = Math.min(resto, falta);
      const t = anda / resto;
      de = { x: de.x + (linha[i].x - de.x) * t, y: de.y + (linha[i].y - de.y) * t };
      if (desenhando) atual.push(de);
      resto -= anda;
      falta -= anda;
      if (falta > 1e-6) continue;
      if (desenhando) tracos.push(atual);
      desenhando = !desenhando;
      falta = desenhando ? traco : vao;
      atual = [de];
    }
  }
  if (desenhando && atual.length > 1) tracos.push(atual);
  return tracos;
}

/**
 * Onde o nome cabe inteiro dentro da zona, o mais longe das divisas: deitado, ou em pé se
 * só assim couber (como os telhados no livro). Em zona pequena (o pinheiro) ele desce até
 * perto da divisa, para o token do meio não cobrir. Sem lugar, o ponto mais folgado. Pura.
 */
export function lugarDoNome(poligonos, { largura, altura, passo }) {
  const lados = poligonos.flatMap((pts) => pts.map((p, i) => [p, pts[(i + 1) % pts.length]]));
  const dentro = (p) => lados.filter(([a, b]) => (a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x).length % 2 === 1;
  const folga = (p) => Math.min(...lados.map(([a, b]) => noSegmento(p, a, b).d));
  const xs = poligonos.flat().map((p) => p.x);
  const ys = poligonos.flat().map((p) => p.y);
  const candidatos = [];
  for (let y = Math.min(...ys) + passo / 2; y < Math.max(...ys); y += passo) {
    for (let x = Math.min(...xs) + passo / 2; x < Math.max(...xs); x += passo) if (dentro({ x, y })) candidatos.push({ x, y, folga: folga({ x, y }) });
  }
  candidatos.sort((a, b) => b.folga - a.folga);
  const cabe = (p, w, h) => {
    for (let i = 0; i <= 8; i++) {
      const [x, y] = [p.x - w / 2 + (w * i) / 8, p.y - h / 2 + (h * i) / 8];
      if (![{ x, y: p.y - h / 2 }, { x, y: p.y + h / 2 }, { x: p.x - w / 2, y }, { x: p.x + w / 2, y }].every(dentro)) return false;
    }
    return true;
  };
  let deitado = candidatos.find((p) => cabe(p, largura, altura));
  // `passo` é meio quadrado: menos de 1,8 quadrado do meio até a divisa.
  if (deitado && deitado.folga < passo * 3.6) {
    const { x, y } = deitado;
    for (let baixo = y + altura / 4; cabe({ x, y: baixo }, largura * 1.1, altura * 2.2); baixo += altura / 4) deitado = { x, y: baixo };
  }
  const melhor = deitado ?? candidatos.find((p) => cabe(p, altura, largura)) ?? candidatos[0];
  return melhor ? { x: melhor.x, y: melhor.y, emPe: melhor !== deitado && cabe(melhor, altura, largura) } : null;
}

/** As zonas aparecem agora? Pura. */
export const zonasAparecem = (modo, combate) => modo === "sempre" || (modo !== "nao" && combate);

/* -- desenho no canvas ------------------------------------------------------ */

let camada = null;

function limpar() {
  if (camada && !camada.destroyed) camada.destroy({ children: true });
  camada = null;
  nomesNoMapa([]);
}

/** "ZONA · PRAÇA (ARREDORES)": tarja preta, com a palavra em negrito. */
function etiqueta(nome, tamanho) {
  const Texto = foundry.canvas.containers?.PreciseText ?? PIXI.Text;
  const texto = (t, peso) => new Texto(t, new PIXI.TextStyle({ fontFamily: "Signika", fontSize: tamanho, fontWeight: peso, fill: 0xffffff }));
  const [a, b] = [texto(`${game.i18n.localize("OP2.Zonas.Etiqueta")} · `, "700"), texto(nome, "400")];
  const folga = tamanho * 0.22;
  const [w, h] = [a.width + b.width + folga * 2, Math.max(a.height, b.height)];
  const caixa = new PIXI.Container();
  caixa.addChild(new PIXI.Graphics().beginFill(0x000000, 0.85).drawRect(0, 0, w, h).endFill(), a, b);
  a.position.set(folga, 0);
  b.position.set(folga + a.width, 0);
  caixa.pivot.set(w / 2, h / 2);
  return { caixa, largura: w, altura: h };
}

const aparecemAqui = () => zonasAparecem(game.settings.get(SYSTEM_ID, "zonasNoMapa"), emCombate(canvas?.scene));

export function desenharZonas() {
  limpar();
  if (!canvas?.ready || !aparecemAqui()) return;
  const zonas = zonasDaCena(canvas.scene).filter((z) => game.user.isGM || !z.soMestre)
    .map((z) => ({ ...z, poligonos: (z.regiao.polygons ?? z.regiao.object?.polygons ?? []).map((p) => pontosDe(p.points)) }))
    .filter((z) => z.poligonos.length);
  if (!zonas.length) return;

  const passo = canvas.grid.size;
  camada = new PIXI.Container();
  camada.eventMode = "none";
  // Em cima do mapa e dos ladrilhos, embaixo dos tokens.
  camada.elevation = 0;
  camada.sortLayer = foundry.canvas.groups?.PrimaryCanvasGroup?.SORT_LAYERS?.DRAWINGS ?? 600;

  const linhas = divisas(zonas.flatMap((z) => z.poligonos), { limites: canvas.dimensions.sceneRect })
    .flatMap((linha) => tracejar(linha, passo * 0.15, passo * 0.1));
  const g = new PIXI.Graphics();
  // A sombra escura segura o branco em cima da neve e das luzes.
  for (const [largura, cor, alfa] of [[passo * 0.085, 0x000000, 0.45], [passo * 0.045, 0xffffff, 1]]) {
    g.lineStyle({ width: largura, color: cor, alpha: alfa });
    for (const [inicio, ...resto] of linhas) {
      g.moveTo(inicio.x, inicio.y);
      for (const p of resto) g.lineTo(p.x, p.y);
    }
  }
  camada.addChild(g);

  const tarjas = [];
  if (game.settings.get(SYSTEM_ID, "zonasNoMapa") !== "linhas") {
    for (const zona of zonas) {
      const { caixa, largura, altura } = etiqueta(zona.nome.toLocaleUpperCase(), passo * 0.24);
      const lugar = lugarDoNome(zona.poligonos, { largura, altura, passo: passo / 2 });
      if (!lugar) { caixa.destroy({ children: true }); continue; }
      caixa.position.set(lugar.x, lugar.y);
      if (lugar.emPe) caixa.rotation = -Math.PI / 2;
      camada.addChild(caixa);
      tarjas.push({ x: lugar.x, y: lugar.y, w: lugar.emPe ? altura : largura, h: lugar.emPe ? largura : altura });
    }
  }
  canvas.primary.addChild(camada);
  // As luzinhas do mapa ficam acima de tudo: em cima dos nomes, não.
  nomesNoMapa(tarjas);
}

export function registrarZonasNoMapa() {
  game.settings.register(SYSTEM_ID, "zonasNoMapa", {
    name: "OP2.Zonas.MapaNome", hint: "OP2.Zonas.MapaDica", scope: "world", config: true, type: String, default: "tudo",
    choices: { tudo: "OP2.Zonas.MapaTudo", linhas: "OP2.Zonas.MapaLinhas", sempre: "OP2.Zonas.MapaSempre", nao: "OP2.Zonas.MapaNao" },
    onChange: () => desenharZonas(),
  });
  const redesenhar = foundry.utils.debounce(() => desenharZonas(), 100);
  Hooks.on("canvasReady", desenharZonas);
  Hooks.on("canvasTearDown", limpar);
  for (const hook of ["createRegion", "updateRegion", "deleteRegion"]) {
    Hooks.on(hook, (regiao) => { if (regiao.parent?.id === canvas?.scene?.id) redesenhar(); });
  }
  // Só quando o combate começa ou acaba, não a cada turno.
  for (const hook of ["createCombat", "updateCombat", "deleteCombat"]) {
    Hooks.on(hook, () => { if (canvas?.ready && aparecemAqui() !== Boolean(camada)) redesenhar(); });
  }
}
