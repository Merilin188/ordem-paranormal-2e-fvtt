/**
 * Zonas de combate (Gamma); a ação de trocar de zona está em `movimentar-se.mjs`. A zona é uma Região da cena do próprio Foundry
 * (Controles da cena → Regiões): qualquer região cujo nome comece com "Zona" conta;
 * "Zona do mestre: …" é lugar aonde os jogadores não podem ir. Só se vai para uma zona
 * adjacente (Gamma, "Movimentar-se"): quem encosta em quem sai do próprio desenho.
 *
 * Movimentar-se é uma ação geral: autorizado pelo mestre, o token anda até a borda da zona
 * e espera. Quando o mestre vira a rodada, uma janela lista quem quer trocar de zona;
 * quem ele confirma entra, e só então a rodada nova começa.
 *
 * No combate, quem arrasta um token para outra zona para na borda e abre o pedido de
 * Movimentar-se. Vale também para o mestre: a janela dele abre direto, com "Mover agora"
 * para reposicionar sem esperar o fim da rodada. Fora do combate, todos andam livres e nada
 * na tela do jogador diz que há zonas: nem o mapa, nem janela, aviso ou card.
 */
import { SYSTEM_ID } from "../config.mjs";
import { registrarAcaoDeMestre, responsavelPor } from "../ui/socket.mjs";
import { souOMestre } from "../ui/janelas.mjs";

const { DialogV2 } = foundry.applications.api;
export const Z = (chave, dados) => (dados ? game.i18n.format(`OP2.Zonas.${chave}`, dados) : game.i18n.localize(`OP2.Zonas.${chave}`));
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));

/** "Zona: Praça" → {nome, soMestre: false}; "Zona do mestre: Telhado" → soMestre. Outro nome → null. */
export function lerNomeDaZona(nome) {
  const m = String(nome ?? "").trim().match(/^zona(\s+do\s+mestre)?\s*[:\-–—]?\s*(.*)$/i);
  return m ? { nome: m[2].trim() || String(nome).trim(), soMestre: Boolean(m[1]) } : null;
}

export function zonasDaCena(cena = globalThis.canvas?.scene) {
  return [...(cena?.regions ?? [])].map((regiao) => ({ regiao, id: regiao.id, ...(lerNomeDaZona(regiao.name) ?? {}) }))
    .filter((z) => z.nome);
}

export const tokenDe = (ator) => {
  const cena = globalThis.canvas?.scene;
  if (!cena || !ator) return null;
  return ator.token ?? cena.tokens?.find((t) => t.actorId === ator.id) ?? null;
};

function centroDe(token) {
  const passo = token.parent?.grid?.size ?? 100;
  return { x: token.x + ((token.width ?? 1) * passo) / 2, y: token.y + ((token.height ?? 1) * passo) / 2, elevation: token.elevation ?? 0 };
}

const contem = (regiao, ponto) => {
  try { return Boolean(regiao.testPoint(ponto)); } catch { /* v13: assinatura antiga */ }
  try { return Boolean(regiao.object?.testPoint(ponto, ponto.elevation)); } catch { return false; }
};

/** A zona onde o ator está agora, ou null (cena sem zonas, token fora delas). */
export function zonaDoAtor(ator) {
  const token = tokenDe(ator);
  if (!token) return null;
  const ponto = centroDe(token);
  return zonasDaCena(token.parent).find((z) => contem(z.regiao, ponto)) ?? null;
}

/**
 * Onde as zonas se encostam: percorre a cena em grade e guarda cada par de amostras seguidas
 * que caem em zonas diferentes. Uma folga de até duas amostras sem zona ainda conta (desenho
 * à mão não encaixa certinho). Pura: `zonaEm(x, y)` devolve o id ou null.
 */
export function fronteiras({ zonaEm, largura, altura, passo }) {
  const colunas = Math.ceil(largura / passo);
  const linhas = Math.ceil(altura / passo);
  const amostra = (l, c) => { const x = (c + 0.5) * passo; const y = (l + 0.5) * passo; return { x, y, zona: zonaEm(x, y) }; };
  const grade = Array.from({ length: linhas }, (_, l) => Array.from({ length: colunas }, (_, c) => amostra(l, c)));
  const pares = [];
  const varrer = (ler, n) => {
    let ultima = null;
    let vazias = 0;
    for (let i = 0; i < n; i++) {
      const p = ler(i);
      if (!p.zona) { vazias++; continue; }
      if (ultima && vazias <= 2 && ultima.zona !== p.zona) pares.push([ultima, p]);
      ultima = p;
      vazias = 0;
    }
  };
  for (let l = 0; l < linhas; l++) varrer((c) => grade[l][c], colunas);
  for (let c = 0; c < colunas; c++) varrer((l) => grade[l][c], linhas);
  return pares;
}

/** Quais zonas são vizinhas de quais. Pura. */
export function mapaDeVizinhas(desenho) {
  const mapa = new Map();
  for (const [a, b] of fronteiras(desenho)) {
    for (const [de, para] of [[a, b], [b, a]]) mapa.set(de.zona, (mapa.get(de.zona) ?? new Set()).add(para.zona));
  }
  return mapa;
}

/**
 * O lugar livre mais perto do token, encostado na borda entre a zona dele e a outra (canto
 * superior esquerdo do token), ou null se as duas não se encostam. Pura.
 */
export function pontoNaBorda({ pares, de, para, token, dentro, ocupados = [] }) {
  const lado = Math.max(token.w, token.h);
  let melhor = null;
  for (const par of pares) {
    const a = par.find((p) => p.zona === de);
    const b = par.find((p) => p.zona === para);
    if (!a || !b) continue;
    const vao = Math.hypot(a.x - b.x, a.y - b.y);
    // Do meio do par para dentro da própria zona, meio token: a beirada dele toca a borda.
    const recuado = { x: (a.x + b.x) / 2 + ((a.x - b.x) / vao) * (lado / 2), y: (a.y + b.y) / 2 + ((a.y - b.y) / vao) * (lado / 2) };
    const c = dentro(recuado) ? recuado : a;
    if (ocupados.some((o) => Math.hypot(o.x - c.x, o.y - c.y) < lado * 0.95)) continue;
    const d = Math.hypot(c.x - token.cx, c.y - token.cy);
    if (!melhor || d < melhor.d) melhor = { x: c.x, y: c.y, d };
  }
  return melhor ? { x: Math.round(melhor.x - token.w / 2), y: Math.round(melhor.y - token.h / 2) } : null;
}

/**
 * Corta um caminho onde ele sai da zona, com `recuo` de folga. `pontos` são os centros por
 * onde o token passa, a começar de onde ele está. Devolve null se o caminho não sai; senão,
 * `{caminho, saida}`: os pontos que sobram (vazio = nem sai do lugar) e onde ele sairia. Pura.
 */
export function cortarNaBorda({ pontos, dentro, recuo = 0, passo = 10 }) {
  let andado = 0;
  const vertices = [{ ...pontos[0], ate: 0 }];
  for (let i = 1; i < pontos.length; i++) {
    const [a, b] = [pontos[i - 1], pontos[i]];
    const trecho = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.max(1, Math.ceil(trecho / passo));
    for (let k = 1; k <= n; k++) {
      const saida = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n };
      if (dentro(saida)) continue;
      const limite = Math.max(0, andado + (trecho * (k - 1)) / n - recuo);
      if (limite < 1) return { caminho: [], saida };
      vertices.push({ ...b, ate: andado + trecho });
      const fim = vertices.findIndex((v) => v.ate >= limite);
      const [antes, depois] = [vertices[fim - 1], vertices[fim]];
      const t = (limite - antes.ate) / (depois.ate - antes.ate || 1);
      const ultimo = { x: antes.x + (depois.x - antes.x) * t, y: antes.y + (depois.y - antes.y) * t };
      return { caminho: [...vertices.slice(1, fim).map(({ x, y }) => ({ x, y })), ultimo], saida };
    }
    andado += trecho;
    vertices.push({ ...b, ate: andado });
  }
  return null;
}

/** Quantas zonas de distância (1 = adjacente); null se não há caminho. Pura. */
export function distanciaEntreZonas(mapa, de, para) {
  let borda = [de];
  const vistas = new Set(borda);
  for (let n = 0; borda.length; n++) {
    if (borda.includes(para)) return n;
    borda = [...new Set(borda.flatMap((z) => [...(mapa.get(z) ?? [])]))].filter((z) => !vistas.has(z));
    borda.forEach((z) => vistas.add(z));
  }
  return null;
}

/** A primeira zona do caminho mais curto entre duas (a própria `para`, se for vizinha); null sem caminho. Pura. */
export function primeiraNoCaminho(mapa, de, para) {
  const total = distanciaEntreZonas(mapa, de, para);
  if (!total) return null;
  return [...(mapa.get(de) ?? [])].find((z) => distanciaEntreZonas(mapa, z, para) === total - 1) ?? null;
}

export function desenhoDaCena(cena, zonas) {
  const { sceneX: x = 0, sceneY: y = 0, sceneWidth: largura = cena.width, sceneHeight: altura = cena.height } = cena.dimensions ?? {};
  return {
    origem: { x, y }, largura, altura, passo: Math.max(30, cena.grid.size / 3),
    zonaEm: (px, py) => zonas.find((z) => contem(z.regiao, { x: x + px, y: y + py, elevation: 0 }))?.id ?? null,
  };
}

/** Há combate rolando nesta cena? É só aí que existe "fim da rodada". */
export const emCombate = (cena) => game.combats.some((c) => c.started && (!c.scene || c.scene.id === cena?.id));

/** Arrastaram o token para fora da zona: ele para na borda e a tela explica. */
function barrarNaBorda(token, movimento) {
  const cena = token.parent;
  const mestre = game.user.isGM;
  if (!game.settings.get(SYSTEM_ID, "travarZonas") || !emCombate(cena)) return true;
  // Do mestre, só o que ele faz com a mão: o sistema (a chegada na zona), a ficha do token e o
  // Ctrl+Z também saem do cliente dele e passam.
  if (mestre && (!token.actor || !["dragging", "keyboard"].includes(movimento.method))) return true;
  const passo = cena.grid.size;
  const meio = (p) => ({ x: p.x + ((p.width ?? token.width) * passo) / 2, y: p.y + ((p.height ?? token.height) * passo) / 2 });
  const zonas = zonasDaCena(cena);
  const naZona = (z, p) => contem(z.regiao, { ...p, elevation: token.elevation ?? 0 });
  const inicio = meio(movimento.origin);
  const atual = zonas.find((z) => naZona(z, inicio));
  if (!atual) return true;
  const w = token.width * passo;
  const h = token.height * passo;
  const corte = cortarNaBorda({
    pontos: [inicio, ...movimento.passed.waypoints.map(meio), ...movimento.pending.waypoints.map(meio)],
    dentro: (p) => naZona(atual, p), recuo: Math.max(w, h) / 2,
  });
  if (!corte) return true;
  const caminho = corte.caminho.map((p) => ({ x: Math.round(p.x - w / 2), y: Math.round(p.y - h / 2), snapped: false }));
  const alvo = meio([...movimento.passed.waypoints, ...movimento.pending.waypoints].at(-1));
  const zonaEm = (p) => zonas.find((z) => naZona(z, p) && (mestre || !z.soMestre))?.id ?? null;
  // O mestre tira o token do mapa quando quiser.
  if (mestre && !zonaEm(alvo)) return true;
  // Depois que o Foundry desfizer o arraste recusado.
  setTimeout(async () => {
    if (caminho.length) await token.move(caminho);
    await pedirPeloArraste(token, { atual, alvo, solto: zonaEm(alvo), saida: zonaEm(corte.saida), zonas });
  }, 0);
  return false;
}

/** Parou na borda: abre o pedido ao mestre, ou lembra que já há um andando. */
async function pedirPeloArraste(token, { atual, alvo, solto, saida, zonas }) {
  const { destinoDoArraste, movimentarSe, movimentoDeclarado, pedidoAberto } = await import("./movimentar-se.mjs");
  const ator = token.actor;
  const declarado = movimentoDeclarado(ator);
  const { zonaId, desvio } = destinoDoArraste({ atual: atual.id, solto, saida, vizinhas: mapaDeVizinhas(desenhoDaCena(token.parent, zonas)) });
  if (pedidoAberto(ator)) return avisarBorda("info", Z("BordaPedido", { nome: ator.name }));
  if (declarado && !game.user.isGM) return avisarBorda("info", Z("BordaEspera", { nome: ator.name, zona: declarado.zona }));
  if (!ator || !zonaId) return avisarBorda("warn", Z("BordaFora"));
  // Soltou longe demais: fica na zona do meio do caminho, e a janela diz por quê.
  await movimentarSe(ator, { zonaId, alvo, soltoId: solto, queria: desvio ? zonas.find((z) => z.id === solto)?.nome ?? "" : "" });
}

let ultimoAviso = 0;
/** Segurar a seta do teclado dispararia um aviso por passo. */
function avisarBorda(tipo, texto) {
  if (Date.now() - ultimoAviso < 2500) return;
  ultimoAviso = Date.now();
  ui.notifications[tipo](texto);
}

/** Os dois estão em zonas diferentes? (sem zonas na cena, ou sem combate: não). */
export function emZonasDiferentes(a, b) {
  if (!emCombate(tokenDe(a)?.parent)) return false;
  const za = zonaDoAtor(a);
  const zb = zonaDoAtor(b);
  return Boolean(za && zb && za.id !== zb.id);
}

/** O movimento declarado nesta rodada, ou null. */
export function movimentoDaRodada(ator, rodada) {
  const m = ator?.getFlag?.(SYSTEM_ID, "movimento");
  return m && m.rodada === rodada ? m : null;
}

export async function card(ator, texto, notas = []) {
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: ator }),
    content: `<div class="op2 op2-card op2-acao-combate-card">
      <header class="op2-card__topo"><span class="op2-tag op2-tag--pequena"><i class="fa-solid fa-person-running"></i> ${esc(Z("Titulo"))}</span></header>
      <p class="op2-card__texto">${texto}</p>${notas.map((n) => `<p class="op2-prontidao-nota">${esc(n)}</p>`).join("")}</div>`,
    flags: { [SYSTEM_ID]: { tipo: "movimentar", atorId: ator.id } },
  });
}

/** O ponto livre mais perto do token dentro da região (canto superior esquerdo do token). */
export function pontoNaZona({ limites, dentro, token, passo, ocupados = [] }) {
  const lado = Math.max(token.w, token.h);
  const salto = Math.max(20, Math.round(passo / 2));
  let melhor = null;
  for (let y = limites.y; y <= limites.y + limites.height - token.h; y += salto) {
    for (let x = limites.x; x <= limites.x + limites.width - token.w; x += salto) {
      const cx = x + token.w / 2;
      const cy = y + token.h / 2;
      if (!dentro({ x: cx, y: cy })) continue;
      if (ocupados.some((o) => Math.hypot(o.x - cx, o.y - cy) < lado * 0.95)) continue;
      const d = Math.hypot(cx - token.cx, cy - token.cy);
      if (!melhor || d < melhor.d) melhor = { x, y, d };
    }
  }
  return melhor ? { x: Math.round(melhor.x), y: Math.round(melhor.y) } : null;
}

/** O token de um movimento declarado, com o que as contas de lugar pedem. */
function lugarDoToken(movimento) {
  const cena = game.scenes.get(movimento.cenaId);
  const token = cena?.tokens.get(movimento.tokenId);
  if (!token) return null;
  const c = centroDe(token);
  return {
    cena, token, medidas: { w: token.width * cena.grid.size, h: token.height * cena.grid.size, cx: c.x, cy: c.y },
    ocupados: cena.tokens.filter((t) => t.id !== token.id).map((t) => centroDe(t)),
  };
}

/** Declarou no combate: o token anda até a borda da zona que quer e espera ali. */
async function irAteABorda(movimento) {
  const lugar = lugarDoToken(movimento);
  if (!lugar || !movimento.deId) return;
  const { cena, token, medidas, ocupados } = lugar;
  const desenho = desenhoDaCena(cena, zonasDaCena(cena));
  const { x, y } = desenho.origem;
  const ponto = pontoNaBorda({
    pares: fronteiras(desenho).map((par) => par.map((p) => ({ ...p, x: p.x + x, y: p.y + y }))),
    de: movimento.deId, para: movimento.zonaId, token: medidas, ocupados,
    dentro: (p) => contem(cena.regions.get(movimento.deId), { ...p, elevation: token.elevation ?? 0 }),
  });
  // Quem arrastou já está encostado: não ajeita.
  const longe = ponto && Math.hypot(ponto.x + medidas.w / 2 - medidas.cx, ponto.y + medidas.h / 2 - medidas.cy) > Math.max(medidas.w, medidas.h) * 0.6;
  if (longe) await token.update(ponto, { animate: true });
}

async function chegar(ator, movimento) {
  const lugar = lugarDoToken(movimento);
  const regiao = lugar?.cena.regions.get(movimento.zonaId);
  if (!regiao) return;
  const { cena, token, medidas, ocupados } = lugar;
  const limites = regiao.bounds ?? regiao.object?.bounds;
  const dentro = (p) => contem(regiao, { ...p, elevation: token.elevation ?? 0 });
  // De preferência com o token inteiro dentro da zona; se não couber, só o centro.
  const folga = Math.max(medidas.w, medidas.h) * 0.48;
  const inteiro = (p) => dentro(p) && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => dentro({ x: p.x + dx * folga, y: p.y + dy * folga }));
  // O ponto onde o jogador soltou o token, ou o livre mais perto dele; sem isso, o mais perto da borda.
  const { alvo } = movimento;
  const livre = alvo && dentro(alvo) && !ocupados.some((o) => Math.hypot(o.x - alvo.x, o.y - alvo.y) < Math.max(medidas.w, medidas.h) * 0.95);
  const perto = alvo ? { ...medidas, cx: alvo.x, cy: alvo.y } : medidas;
  const procurar = (onde) => pontoNaZona({ limites, passo: cena.grid.size, token: perto, dentro: onde, ocupados });
  const ponto = livre ? { x: Math.round(alvo.x - medidas.w / 2), y: Math.round(alvo.y - medidas.h / 2) }
    : limites && (procurar(inteiro) ?? procurar(dentro));
  if (ponto) await token.update(ponto, { animate: true });
  else ui.notifications.warn(Z("SemEspaco", { nome: ator.name, zona: movimento.zona }));
  if (emCombate(cena)) await card(ator, Z("Chegou", { nome: `<strong>${esc(ator.name)}</strong>`, destino: `<strong>${esc(movimento.zona)}</strong>` }));
}

const impedimento = (ator) => ["agarrado", "inconsciente", "morto", "paralisado"].find((s) => ator.statuses?.has(s)) ?? null;

/** Quem declarou movimento e ainda não chegou: combatentes e quem está na cena do combate. */
function pedidosDeTroca(combate) {
  const cena = combate.scene ?? globalThis.canvas?.scene;
  const atores = [...combate.combatants, ...(cena?.tokens ?? [])].map((d) => d.actor).filter(Boolean);
  return [...new Map(atores.map((a) => [a.uuid, a])).values()]
    .map((ator) => ({ ator, movimento: ator.getFlag(SYSTEM_ID, "movimento") })).filter((p) => p.movimento);
}

let aberta = false;

/** A janela do mestre: uma linha por pessoa. Devolve {uuid: entra?} ou null se ele fechou. */
async function perguntarTrocas(pedidos, rodada, ajuda) {
  const linhas = pedidos.map(({ ator, movimento }, i) => {
    const impede = impedimento(ator);
    const jogador = responsavelPor(ator);
    const pergunta = Z("TrocaPergunta", {
      nome: `<strong>${esc(ator.name)}</strong>`, de: `<strong>${esc(movimento.de || "—")}</strong>`, para: `<strong>${esc(movimento.zona)}</strong>`,
    });
    const nota = [jogador && !jogador.isGM ? jogador.name : "", impede ? Z("TrocaImpedido", { condicao: game.i18n.localize(`OP2.Condicao.${impede}`) }) : ""].filter(Boolean).join(" · ");
    return `<li><img src="${esc(ator.img)}" alt=""><span>${pergunta}${nota ? `<small>${esc(nota)}</small>` : ""}</span>
      <select name="troca${i}" aria-label="${esc(ator.name)}"><option value="sim">${esc(Z("TrocaSim"))}</option>
        <option value="nao" ${impede ? "selected" : ""}>${esc(Z("TrocaNao"))}</option></select></li>`;
  }).join("");
  return DialogV2.prompt({
    window: { title: Z("TrocaTitulo", { n: rodada }), icon: "fa-solid fa-person-running" },
    classes: ["op2", "op2-dlg", "op2-trocas"], position: { width: 520 },
    content: `<ul class="op2-trocas__lista">${linhas}</ul>${ajuda ? `<p class="op2-ajuda">${esc(ajuda)}</p>` : ""}`,
    ok: {
      label: Z("TrocaConfirmar"), icon: "fa-solid fa-check",
      callback: (_e, b) => Object.fromEntries(pedidos.map((p, i) => [p.ator.uuid, b.form.elements[`troca${i}`].value === "sim"])),
    },
    rejectClose: false,
  });
}

/**
 * Fim da rodada: o mestre decide quem entra na outra zona. As criaturas, que ele mesmo
 * move, entram direto. Devolve false se ele fechou a janela sem decidir (a rodada não vira).
 */
export async function decidirTrocasDeZona(combate, { jaVirou = false } = {}) {
  if (aberta) return false;
  const pedidos = pedidosDeTroca(combate);
  const trocas = pedidos.filter((p) => p.movimento.zonaId);
  const dosJogadores = trocas.filter((p) => p.ator.hasPlayerOwner);
  let entra = {};
  if (dosJogadores.length) {
    aberta = true;
    try {
      entra = await perguntarTrocas(dosJogadores, jaVirou ? combate.round - 1 : combate.round, jaVirou ? "" : Z("TrocaAjuda"));
    } finally { aberta = false; }
    if (!entra) {
      if (!jaVirou) ui.notifications.warn(Z("TrocaPendente"));
      return false;
    }
  }
  for (const { ator } of pedidos) await ator.unsetFlag(SYSTEM_ID, "movimento");
  for (const { ator, movimento } of trocas) {
    if (entra[ator.uuid] ?? !impedimento(ator)) await chegar(ator, movimento);
    else await card(ator, Z("Impedido", { nome: `<strong>${esc(ator.name)}</strong>`, destino: esc(movimento.zona) }));
  }
  return true;
}

export function registrarZonas() {
  game.settings.register(SYSTEM_ID, "travarZonas", {
    name: "OP2.Zonas.TravaNome", hint: "OP2.Zonas.TravaDica", scope: "world", config: true, type: Boolean, default: true,
  });
  registrarAcaoDeMestre("op2Movimentar", async ({ uuid, movimento, agora = false }) => {
    const ator = await fromUuid(uuid);
    if (!ator) return;
    // Sem combate não há fim de rodada para esperar; "Mover agora" dispensa a espera.
    if (movimento.zonaId && (agora || !emCombate(game.scenes.get(movimento.cenaId)))) {
      await ator.unsetFlag(SYSTEM_ID, "movimento");
      if (agora) await ator.setFlag(SYSTEM_ID, "trocouZona", movimento.rodada);
      return void chegar(ator, movimento);
    }
    await ator.setFlag(SYSTEM_ID, "movimento", movimento);
    if (movimento.zonaId) await irAteABorda(movimento);
  });
  Hooks.on("preMoveToken", barrarNaBorda);
  // O normal é decidir antes de virar (`nextRound`). Aqui, só o que passou: um jogador virou a rodada.
  Hooks.on("updateCombat", (combate, mudancas, opcoes) => {
    if ("round" in mudancas && opcoes.direction !== -1 && souOMestre()) void decidirTrocasDeZona(combate, { jaVirou: true });
  });
  Hooks.on("deleteCombat", (combate) => {
    if (!souOMestre()) return;
    for (const { ator } of pedidosDeTroca(combate)) void ator.unsetFlag(SYSTEM_ID, "movimento");
  });
}
