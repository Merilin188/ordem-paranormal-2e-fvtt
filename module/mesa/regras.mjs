/**
 * Mesa do Quadro Mental — a parte pura: geometria da mesa, quem vê o quê e o que
 * cada um pode mudar. Nada aqui toca no Foundry, para dar para testar de verdade.
 *
 * O estado de uma investigação é `{nome, aberta, arquivada, tampo, evidencias, fios,
 * tracos, livro}`; as quatro últimas são mapas por id, para duas pessoas mexerem em
 * coisas diferentes ao mesmo tempo sem uma apagar a outra.
 */

/** O tamanho da mesa, em pixels da mesa (o zoom da janela é por cima disto). */
export const MESA = { w: 2400, h: 1500 };
/** Mesa ampliada: quantas vezes o tamanho de sempre. Cresce para a direita e para baixo. */
export const TAMANHOS = [1, 1.35, 1.75, 2.25, 2.9];
export const TIPOS = ["foto", "documento", "recorte", "objeto", "rosto", "postit", "escrito", "pagina", "fita"];
/** O que se lê, em vez de se olhar. */
export const DE_TEXTO = ["postit", "escrito", "recorte"];
export const TAMPOS = ["madeira", "metal"];
export const CORES_POSTIT = ["#f3d85b", "#f29ab8", "#9fd38a", "#8ec7ea", "#f4ad62"];
export const CORES_FIO = ["#b3201a", "#1f5fae", "#2c7a3d", "#d9a514", "#e9e4d8"];
export const CORES_TINTA = ["#15151b", "#2450b8", "#c2201c", "#f1ece0"];
export const COLECOES = ["evidencias", "fios", "tracos", "livro"];
const MAX_PONTOS = 700;
/** O menor e o maior lado de uma evidência. */
const LADO = [40, 1500];

const num = (v, min, max, padrao = min) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : padrao);
const txt = (v, max) => String(v ?? "").slice(0, max);
const cor = (v, padrao) => (/^#[0-9a-f]{6}$/i.test(v ?? "") ? v : padrao);
const ID = /^[A-Za-z0-9_-]{1,40}$/;

/** O tamanho desta mesa, e `k`: quantas vezes o de sempre. */
export function mesaDe(estado) {
  const k = TAMANHOS[estado?.tamanho] ?? 1;
  return { w: Math.round(MESA.w * k), h: Math.round(MESA.h * k), k };
}
/** O menor tamanho em que nada do que está na mesa fica de fora. */
export function menorTamanho(estado) {
  const evs = Object.values(estado?.evidencias ?? {});
  const soltos = Object.values(estado?.tracos ?? {}).filter((t) => !t.em).flatMap((t) => t.pts);
  const x = Math.max(0, ...evs.map((e) => e.x + e.w / 2), ...soltos.filter((_, i) => i % 2 === 0));
  const y = Math.max(0, ...evs.map((e) => e.y + e.h / 2), ...soltos.filter((_, i) => i % 2));
  const n = TAMANHOS.findIndex((k) => x <= MESA.w * k + 60 && y <= MESA.h * k + 60);
  return n < 0 ? TAMANHOS.length - 1 : n;
}
/** O que fica na beira de lá (café, relógio, livro) vai junto com a beira quando a mesa cresce. */
export const naBeira = ({ x, y }, mesa) => ({ x: x > MESA.w / 2 ? x + mesa.w - MESA.w : x, y: y > MESA.h / 2 ? y + mesa.h - MESA.h : y });

/* -- Quem vê --------------------------------------------------------- */

/** `ver`: "todos", "ninguem" (só o mestre) ou a lista de ids de quem vê. */
export function normalizarVer(ver) {
  if (Array.isArray(ver)) return ver.length ? [...new Set(ver.map(String))] : "ninguem";
  return ver === "ninguem" ? "ninguem" : "todos";
}
export const publica = (ev) => normalizarVer(ev?.ver) === "todos";
export function podeVer(ev, usuarioId, mestre = false) {
  if (mestre) return true;
  const ver = normalizarVer(ev?.ver);
  return ver === "todos" || (Array.isArray(ver) && ver.includes(usuarioId));
}

/**
 * Separa o que vai no documento do mundo (que o servidor manda para todo mundo, sem
 * olhar permissão) do que fica no cofre do mestre. Fio e risco de uma evidência
 * escondida vão junto com ela: a etiqueta "matou" num fio já contaria a história.
 * Investigação em preparação vai inteira para o cofre, com nome e tudo. `oculto` num fio ou
 * num risco: o mestre fez com a "Oculta" ligada, e só ele vê.
 */
export function separar(estado) {
  const publico = { aberta: Boolean(estado.aberta), arquivada: Boolean(estado.arquivada), nome: "", tampo: estado.tampo ?? "madeira", tamanho: estado.tamanho ?? 0, evidencias: {}, fios: {}, tracos: {}, livro: {} };
  const cofre = { nome: "", evidencias: {}, fios: {}, tracos: {}, livro: {} };
  (publico.aberta ? publico : cofre).nome = estado.nome ?? "";
  const lado = (visivel) => (publico.aberta && visivel ? publico : cofre);
  const evs = estado.evidencias ?? {};
  const aVista = (id) => !id || !evs[id] || publica(evs[id]);
  for (const [id, ev] of Object.entries(evs)) lado(publica(ev)).evidencias[id] = ev;
  for (const [id, fio] of Object.entries(estado.fios ?? {})) lado(!fio.oculto && aVista(fio.a) && aVista(fio.b)).fios[id] = fio;
  for (const [id, t] of Object.entries(estado.tracos ?? {})) lado(!t.oculto && aVista(t.em)).tracos[id] = t;
  for (const [id, v] of Object.entries(estado.livro ?? {})) lado(true).livro[id] = v;
  return { publico, cofre };
}

/** O contrário de `separar`: o cofre por cima do que é público. */
export function juntar(publico = {}, cofre = {}) {
  const r = { ...publico, nome: cofre?.nome || publico.nome || "" };
  for (const col of COLECOES) r[col] = { ...(publico[col] ?? {}), ...(cofre?.[col] ?? {}) };
  return r;
}

/** O que um jogador recebe do cofre: só as evidências dele, com os fios e riscos que tocam nelas. */
export function privadasDe(estado, usuarioId) {
  const r = { evidencias: {}, fios: {}, tracos: {} };
  if (!estado.aberta) return r;
  const evs = estado.evidencias ?? {};
  const ve = (id) => !id || (evs[id] && podeVer(evs[id], usuarioId));
  for (const [id, ev] of Object.entries(evs)) if (!publica(ev) && podeVer(ev, usuarioId)) r.evidencias[id] = ev;
  for (const [id, f] of Object.entries(estado.fios ?? {})) if (!f.oculto && (r.evidencias[f.a] || r.evidencias[f.b]) && ve(f.a) && ve(f.b)) r.fios[id] = f;
  for (const [id, t] of Object.entries(estado.tracos ?? {})) if (!t.oculto && r.evidencias[t.em]) r.tracos[id] = t;
  return r;
}

/** A atualização do documento (chaves com ponto, `-=` para apagar) que leva `antes` a `depois`. */
export function diferencas(antes, depois, prefixo) {
  const r = {};
  for (const campo of ["nome", "aberta", "arquivada", "tampo", "tamanho"]) if (antes?.[campo] !== depois[campo]) r[`${prefixo}.${campo}`] = depois[campo];
  for (const col of COLECOES) {
    const a = antes?.[col] ?? {};
    const d = depois[col] ?? {};
    for (const id of Object.keys(a)) if (!(id in d)) r[`${prefixo}.${col}.-=${id}`] = null;
    for (const id of Object.keys(d)) if (JSON.stringify(a[id]) !== JSON.stringify(d[id])) r[`${prefixo}.${col}.${id}`] = d[id];
  }
  return r;
}

/* -- O que cada um pode mudar ----------------------------------------- */

function sanearEvidencia(d, { mestre, usuario, novo, mesa }) {
  const r = {};
  const tem = (k) => k in d;
  if (novo) {
    if (!TIPOS.includes(d.tipo)) return null;
    Object.assign(r, { tipo: d.tipo, autor: usuario, assina: txt(d.assina, 60), ver: "todos", travada: false, em: "", img: "", titulo: "", texto: "", cor: "", r: 0, z: 1, x: mesa.w / 2, y: mesa.h / 2, w: 300, h: 220 });
    if (d.tipo === "pagina") Object.assign(r, { livro: txt(d.livro, 60), pagina: txt(d.pagina, 40) });
    if (d.tipo === "rosto") r.rosto = txt(d.rosto, 40);
  }
  if (tem("x")) r.x = Math.round(num(d.x, -60, mesa.w + 60));
  if (tem("y")) r.y = Math.round(num(d.y, -60, mesa.h + 60));
  if (tem("w")) r.w = Math.round(num(d.w, ...LADO, 300));
  if (tem("h")) r.h = Math.round(num(d.h, ...LADO, 220));
  if (tem("r")) r.r = Math.round(((num(d.r, -3600, 3600, 0) % 360) + 540) % 360 - 180);
  if (tem("z")) r.z = Math.round(num(d.z, 0, 1e7));
  if (tem("titulo")) r.titulo = txt(d.titulo, 140);
  if (tem("texto")) r.texto = txt(d.texto, 4000);
  if (tem("cor")) r.cor = cor(d.cor, "");
  if (tem("em")) r.em = ID.test(d.em ?? "") ? d.em : "";
  // Endereço de fora faria cada jogador visitar um site escolhido por outro.
  if (tem("img")) r.img = /^(https?:|\/\/|data:|javascript:)/i.test(d.img ?? "") && !mestre ? "" : txt(d.img, 400);
  if (mestre) {
    if (tem("som")) r.som = txt(d.som, 400);
    if (tem("ver")) r.ver = normalizarVer(d.ver);
    if (tem("assina")) r.assina = txt(d.assina, 60);
    if (tem("autor")) r.autor = txt(d.autor, 40);
    if (tem("travada")) r.travada = Boolean(d.travada);
  }
  return r;
}

/** Quem pode apagar: o mestre, tudo; o jogador, o que ele mesmo pôs (e que não esteja travado). */
export function podeApagar(col, atual, { mestre, usuario }) {
  if (mestre) return true;
  if (!atual || atual.travada) return false;
  return col === "fios" || atual.autor === usuario;
}

/**
 * Passa a limpo uma mudança pedida: `{col, id, dados}` (dados `null` apaga). Volta `null`
 * se quem pediu não pode, ou se o pedido não faz sentido.
 */
export function sanearMudanca(m, estado, quem) {
  if (!COLECOES.includes(m?.col) || !ID.test(m?.id ?? "")) return null;
  const atual = estado[m.col]?.[m.id];
  if (!quem.mestre) {
    if (!estado.aberta || estado.arquivada) return null;
    if (m.col === "evidencias" && atual && !podeVer(atual, quem.usuario)) return null;
  }
  if (m.dados === null) return atual !== undefined && podeApagar(m.col, atual, quem) ? { ...m } : null;
  const d = m.dados;
  const novo = atual === undefined;
  // Fio ou risco numa evidência que a pessoa não vê diria que ela existe.
  const alcanca = (id) => estado.evidencias[id] && (quem.mestre || podeVer(estado.evidencias[id], quem.usuario));
  if (m.col === "livro") return { ...m, dados: typeof d === "boolean" ? d : txt(d, 2000) };
  if (!d || typeof d !== "object") return null;
  if (m.col === "evidencias") {
    if (!novo && atual.travada && !quem.mestre) return null;
    const dados = sanearEvidencia(d, { ...quem, novo, mesa: mesaDe(estado) });
    return dados && Object.keys(dados).length ? { ...m, dados } : null;
  }
  if (m.col === "fios") {
    const dados = {};
    if (novo) {
      if (!ID.test(d.a ?? "") || !ID.test(d.b ?? "") || d.a === d.b || !alcanca(d.a) || !alcanca(d.b)) return null;
      Object.assign(dados, { a: d.a, b: d.b, autor: quem.usuario, cor: CORES_FIO[0], texto: "" });
    }
    if ("cor" in d) dados.cor = cor(d.cor, CORES_FIO[0]);
    if ("texto" in d) dados.texto = txt(d.texto, 80);
    if ("oculto" in d && quem.mestre) dados.oculto = Boolean(d.oculto);
    return Object.keys(dados).length ? { ...m, dados } : null;
  }
  // Risco não se edita (apaga e faz outro); o mestre só mostra o que estava oculto.
  if (!novo) return quem.mestre && "oculto" in d ? { ...m, dados: { oculto: Boolean(d.oculto) } } : null;
  if (!Array.isArray(d.pts)) return null;
  const pts = d.pts.slice(0, MAX_PONTOS * 2).map((n) => Math.round(num(n, -8000, 8000, 0) * 10) / 10);
  if (pts.length < 4 || pts.length % 2) return null;
  return { ...m, dados: { pts, cor: cor(d.cor, CORES_TINTA[0]), esp: num(d.esp, 1, 40, 4), em: alcanca(d.em) ? d.em : "", autor: quem.usuario, ...(quem.mestre && d.oculto ? { oculto: true } : {}), ...(alcanca(d.em) ? { l: Math.round(num(d.l, ...LADO, estado.evidencias[d.em].w)) } : {}) } };
}

/** Aplica mudanças já saneadas. Apagar uma evidência leva os fios e riscos dela. */
export function aplicar(estado, mudancas) {
  const r = { ...estado };
  for (const col of COLECOES) r[col] = { ...(estado[col] ?? {}) };
  for (const { col, id, dados } of mudancas) {
    if (dados === null) {
      delete r[col][id];
      if (col !== "evidencias") continue;
      for (const [k, f] of Object.entries(r.fios)) if (f.a === id || f.b === id) delete r.fios[k];
      for (const [k, t] of Object.entries(r.tracos)) if (t.em === id) delete r.tracos[k];
      for (const [k, e] of Object.entries(r.evidencias)) if (e.em === id) r.evidencias[k] = { ...e, em: "" };
    } else if (col === "livro") r.livro[id] = dados;
    else r[col][id] = { ...(r[col][id] ?? {}), ...dados };
  }
  return r;
}

/* -- Geometria --------------------------------------------------------- */

/** Do ponto da mesa para dentro da evidência (origem no centro dela, sem o giro). */
export function paraDentro(ev, x, y) {
  const a = (-(ev.r ?? 0) * Math.PI) / 180;
  const [dx, dy] = [x - ev.x, y - ev.y];
  return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
}
export function paraFora(ev, x, y) {
  const a = ((ev.r ?? 0) * Math.PI) / 180;
  return { x: ev.x + x * Math.cos(a) - y * Math.sin(a), y: ev.y + x * Math.sin(a) + y * Math.cos(a) };
}

/** O risco guarda a largura do papel em que foi feito (`l`): o papel muda de tamanho e ele acompanha. */
export const escalaDoRisco = (t, ev) => (t.l && ev?.w ? ev.w / t.l : 1);

/** Quanto dá para multiplicar o tamanho sem passar do menor nem do maior lado. */
export function fatorPossivel(ev, f) {
  const min = Math.min(1, Math.max(LADO[0] / ev.w, LADO[0] / ev.h)), max = Math.max(1, Math.min(LADO[1] / ev.w, LADO[1] / ev.h));
  return Math.min(max, Math.max(min, f));
}

/**
 * Puxar um canto (`canto`: [±1, ±1]) até o ponto: o canto oposto fica parado, também no
 * papel girado. Mantém a proporção; `livre` estica cada lado por si.
 */
export function esticar(ev, [sx, sy], x, y, livre = false) {
  const p = paraDentro(ev, x, y);
  let w = sx * p.x + ev.w / 2, h = sy * p.y + ev.h / 2;
  if (livre) [w, h] = [w, h].map((v) => Math.min(LADO[1], Math.max(LADO[0], v)));
  else {
    const f = fatorPossivel(ev, (w * ev.w + h * ev.h) / (ev.w ** 2 + ev.h ** 2));
    [w, h] = [ev.w * f, ev.h * f];
  }
  return { ...paraFora(ev, (sx * (w - ev.w)) / 2, (sy * (h - ev.h)) / 2), w, h };
}

/** O que está pregado no papel continua no mesmo lugar dele quando ele muda de tamanho. */
export function levarPregados(evidencias, id, depois) {
  const antes = evidencias[id];
  return comFilhos(evidencias, id).slice(1).map((k) => {
    const p = paraDentro(antes, evidencias[k].x, evidencias[k].y);
    return [k, paraFora({ ...antes, ...depois }, (p.x * depois.w) / antes.w, (p.y * depois.h) / antes.h)];
  });
}

/** A evidência de cima naquele ponto. `exceto`: ids que não contam; `serve`: filtro extra. */
export function evidenciaEm(evidencias, x, y, { exceto = [], serve = () => true } = {}) {
  let melhor = null;
  for (const [id, ev] of Object.entries(evidencias)) {
    if (exceto.includes(id) || !serve(ev)) continue;
    const p = paraDentro(ev, x, y);
    if (Math.abs(p.x) > ev.w / 2 || Math.abs(p.y) > ev.h / 2) continue;
    if (!melhor || (ev.z ?? 0) >= (evidencias[melhor].z ?? 0)) melhor = id;
  }
  return melhor;
}

/** Tudo que anda junto: os post-its pregados na evidência (e os pregados neles). */
export function comFilhos(evidencias, id) {
  const r = [id];
  for (let i = 0; i < r.length; i += 1) for (const [k, e] of Object.entries(evidencias)) if (e.em === r[i] && !r.includes(k)) r.push(k);
  return r;
}

/** Onde o alfinete entra: perto do topo do papel, no meio. */
export const alfinete = (ev) => paraFora(ev, 0, -ev.h / 2 + Math.min(14, ev.h * 0.12));

/** O cordão entre dois alfinetes: barriga maior quanto mais frouxo (perto = mais frouxo). */
export function curvaDoFio(a, b) {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const barriga = Math.min(70, 14 + d * 0.07);
  const meio = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + barriga };
  const n = (v) => Math.round(v * 10) / 10;
  return { d: `M${n(a.x)} ${n(a.y)}Q${n(meio.x)} ${n(meio.y)} ${n(b.x)} ${n(b.y)}`, meio: { x: n(meio.x), y: n((a.y + b.y) / 2 + barriga / 2) } };
}

/** Tira os pontos que não mudam o desenho (Ramer-Douglas-Peucker). `pts` = [x,y,x,y…]. */
export function simplificar(pts, folga = 0.8) {
  const n = pts.length / 2;
  if (n < 3) return pts;
  const fica = new Set([0, n - 1]);
  const pilha = [[0, n - 1]];
  while (pilha.length) {
    const [i, f] = pilha.pop();
    const [ax, ay, bx, by] = [pts[i * 2], pts[i * 2 + 1], pts[f * 2], pts[f * 2 + 1]];
    const L = Math.hypot(bx - ax, by - ay) || 1;
    let [pior, k] = [folga, -1];
    for (let j = i + 1; j < f; j += 1) {
      const [px, py] = [pts[j * 2], pts[j * 2 + 1]];
      const d = L === 1 ? Math.hypot(px - ax, py - ay) : Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / L;
      if (d > pior) [pior, k] = [d, j];
    }
    if (k > 0) { fica.add(k); pilha.push([i, k], [k, f]); }
  }
  return [...fica].sort((a, b) => a - b).flatMap((i) => [pts[i * 2], pts[i * 2 + 1]]);
}

/** O caminho do risco, com as quinas arredondadas. */
export function caminhoDoTraco(pts) {
  const n = (v) => Math.round(v * 10) / 10;
  let d = `M${n(pts[0])} ${n(pts[1])}`;
  if (pts.length < 6) return `${d}L${n(pts[2])} ${n(pts[3])}`;
  for (let i = 2; i < pts.length - 2; i += 2) d += `Q${n(pts[i])} ${n(pts[i + 1])} ${n((pts[i] + pts[i + 2]) / 2)} ${n((pts[i + 1] + pts[i + 3]) / 2)}`;
  return `${d}L${n(pts.at(-2))} ${n(pts.at(-1))}`;
}

const distancia = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};
/** Os riscos que a borracha toca em (x, y): os do papel que está ali, ou os da mesa nua. */
export function riscosEm({ evidencias = {}, tracos = {} }, x, y, raio) {
  const em = evidenciaEm(evidencias, x, y) ?? "";
  const p = em ? paraDentro(evidencias[em], x, y) : { x, y };
  return Object.entries(tracos).filter(([, t]) => {
    if ((t.em || "") !== em) return false;
    const k = escalaDoRisco(t, evidencias[em]);
    return t.pts.some((_, i) => i % 2 === 0 && i + 3 < t.pts.length
      && distancia(p.x / k, p.y / k, t.pts[i], t.pts[i + 1], t.pts[i + 2], t.pts[i + 3]) <= raio / k + t.esp / 2);
  }).map(([id]) => id);
}

/** O papel em volta da imagem: a polaroid tem borda e legenda; o resto é só a imagem. */
export function caixaDaImagem(tipo, w, proporcao) {
  const p = Math.min(2.2, Math.max(0.3, proporcao || 0.75));
  if (tipo === "foto") return { w, h: Math.round((w * 0.9) * p + w * 0.05 + w * 0.17) };
  if (tipo === "rosto") return { w, h: Math.round(w * 0.88 + w * 0.06 + w * 0.24) };
  return { w, h: Math.round(w * p) };
}

/** O toca-fitas, sempre na mesma proporção. */
export const CAIXA_FITA = { w: 340, h: 238 };
/** "0:07 / 1:23"; sem saber quanto dura, só o que já tocou. */
export function relogioDaFita(agora, total = 0) {
  const m = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  return total > 0 ? `${m(Math.min(agora, total))} / ${m(total)}` : m(Math.max(0, agora || 0));
}

/**
 * Quanto levantar uma gravação baixa: a fala de um recado costuma vir bem abaixo da música da mesa e some
 * embaixo dela. Nunca abaixa, nunca passa de 4x e nunca estoura (o pico fica em 0,9).
 */
export function ganhoDaFita({ pico = 0, media = 0 } = {}) {
  if (!(pico > 0) || !(media > 0)) return 1;
  return Math.max(1, Math.min(4, 0.9 / pico, 0.1 / media));
}

/** O controle de volume (0 a 100) em volume de verdade: a curva dá o mesmo passo ao ouvido embaixo e em cima. */
export const volumeDaFita = (controle) => (Math.min(100, Math.max(0, Number(controle) || 0)) / 100) ** 1.5;

/** O tamanho do papel de uma pista escrita, pelo tanto de texto. */
export function caixaDoTexto(titulo, texto) {
  const linhas = String(texto ?? "").split("\n").reduce((s, l) => s + Math.max(1, Math.ceil(l.length / 26)), 0);
  return { w: 320, h: Math.round(Math.min(560, 40 + (titulo ? 24 * Math.ceil(titulo.length / 24) + 16 : 0) + linhas * 24)) };
}

/** A maior letra com que `n` caracteres cabem num post-it de 190 px (medido na tela, com assinatura). */
const letraQueCabe = (n) => Math.min(28, Math.sqrt(25500 / Math.max(1, n)));
/** A letra do post-it: a que cabe. No papel de sempre (`k` = 1) ela para em 12, e o resto rola. */
export const letraDoPostit = (texto, k = 1) => Math.round(Math.max(12 / k, letraQueCabe(texto.length)) * 10) / 10;
/** O post-it que já nasce com o texto: grande o bastante para ler tudo sem rolar. */
export function caixaDoPostit(texto) {
  const lado = Math.round(Math.min(500, 190 * Math.max(1, 15 / letraQueCabe(String(texto ?? "").length))));
  return { w: lado, h: lado };
}

/** Onde ficam os objetos da mesa (luminária, café, relógio, livro): papel novo desvia deles. */
const DECORADOS = [[190, 120, 260, 260], [2270, 330, 130, 260], [2170, 1240, 230, 230], [200, 1230, 280, 340]];

/**
 * O lugar vazio mais perto de um ponto, para o que chega não cair em cima do que já está
 * lá. Mesa cheia: o lugar que cobre menos (e volta `cheia`).
 */
export function vaga(evidencias, { w, h }, perto = null, mesa = mesaDe()) {
  perto ??= { x: mesa.w / 2, y: mesa.h / 2 };
  const beira = DECORADOS.map(([x, y, dw, dh]) => { const p = naBeira({ x, y }, mesa); return [p.x, p.y, dw, dh]; });
  const ocupado = [...beira, ...Object.values(evidencias ?? {}).map((e) => [e.x, e.y, e.w, e.h])];
  const cobre = (x, y) => ocupado.reduce((s, [ox, oy, ow, oh]) => {
    const a = (w + ow) / 2 + 16 - Math.abs(x - ox), b = (h + oh) / 2 + 16 - Math.abs(y - oy);
    return a > 0 && b > 0 ? s + a * b : s;
  }, 0);
  const caber = (v, meio, total) => Math.round(Math.min(total - meio - 24, Math.max(meio + 24, v)));
  let melhor = null;
  for (let raio = 0; raio <= mesa.w * 0.625; raio += 60) {
    const voltas = raio ? Math.ceil(raio / 20) : 1;
    for (let i = 0; i < voltas; i++) {
      const ang = (i / voltas) * Math.PI * 2;
      const x = caber(perto.x + Math.cos(ang) * raio, w / 2, mesa.w), y = caber(perto.y + Math.sin(ang) * raio, h / 2, mesa.h);
      const area = cobre(x, y);
      if (!area) return { x, y };
      if (!melhor || area < melhor.area) melhor = { x, y, area };
    }
  }
  return { x: melhor.x, y: melhor.y, cheia: true };
}

/** O `z` de quem chega por cima de tudo. */
export const topo = (evidencias) => Math.max(0, ...Object.values(evidencias ?? {}).map((e) => e.z ?? 0)) + 1;

/* -- Rostos e livro ----------------------------------------------------- */

/** Chave de um rosto: o mesmo ator com a mesma imagem é a mesma pessoa em qualquer cena. */
export function chaveDoRosto(atorId, src) {
  let h = 5381;
  for (const c of `${atorId ?? ""}|${String(src ?? "").split("?")[0]}`) h = ((h * 33) ^ c.codePointAt(0)) >>> 0;
  return `r${h.toString(36)}`;
}

/**
 * Onde se clica para marcar uma caixinha da página: ela é minúscula, então a área passa dela e
 * pega o começo da frase, sem invadir a de cima, a de baixo ou a do lado. `campos`: os da
 * página, `[id, "m"|"t", x, y, w, h]`, em fração dela. Volta `{x, y, w, h}`, também em fração.
 */
export function areaDaCaixinha(campos, [id, , x, y, w, h]) {
  const cy = y + h / 2;
  let [cima, baixo, direita] = [cy - 0.015, cy + 0.015, x + w + 0.035];
  for (const [outro, tipo, ox, oy, , oh] of campos) {
    if (outro === id || tipo !== "m") continue;
    const oc = oy + oh / 2;
    if (Math.abs(ox - x) < 0.06) {
      if (oc < cy) cima = Math.max(cima, (oc + cy) / 2); else baixo = Math.min(baixo, (oc + cy) / 2);
    } else if (ox > x && Math.abs(oc - cy) < 0.012) direita = Math.min(direita, ox - 0.012);
  }
  const esquerda = x - 0.012;
  return { x: esquerda, y: cima, w: direita - esquerda, h: baixo - cima };
}

/** Os passos do zoom de leitura (livro e "ver de perto"): 1 é o papel inteiro. */
export const ZOOMS = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5];
/** O passo seguinte (`1`) ou o anterior (`-1`); na ponta, fica onde está. */
export function proximoZoom(atual, passo) {
  return (passo > 0 ? ZOOMS.find((z) => z > atual + 0.001) : ZOOMS.findLast((z) => z < atual - 0.001)) ?? atual;
}

/** As aberturas de um livro: a capa sozinha, depois de duas em duas. Páginas a partir de 0. */
export function aberturas(total) {
  if (total < 1) return [];
  const r = [[null, 0]];
  for (let i = 1; i < total; i += 2) r.push([i, i + 1 < total ? i + 1 : null]);
  return r;
}
export const aberturaDaPagina = (pagina) => Math.ceil(pagina / 2);
