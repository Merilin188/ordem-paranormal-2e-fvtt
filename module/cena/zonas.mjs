/**
 * Zonas e Movimentar-se (Gamma). A zona é uma Região da cena do próprio Foundry
 * (Controles da cena → Regiões): qualquer região cujo nome comece com "Zona" conta;
 * "Zona do mestre: …" é lugar aonde os jogadores não podem ir. Só se vai para uma zona
 * adjacente (Gamma, "Movimentar-se"): quem encosta em quem sai do próprio desenho.
 *
 * Movimentar-se é uma ação geral: a pessoa escolhe para onde vai, continua onde está
 * durante a rodada e só chega no fim dela. O token anda sozinho na virada da rodada.
 */
import { SYSTEM_ID } from "../config.mjs";
import { comoMestre, registrarAcaoDeMestre } from "../ui/socket.mjs";

const { DialogV2 } = foundry.applications.api;
const Z = (chave, dados) => (dados ? game.i18n.format(`OP2.Zonas.${chave}`, dados) : game.i18n.localize(`OP2.Zonas.${chave}`));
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

const tokenDe = (ator) => {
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
 * Quais zonas se encostam: percorre a cena em grade e, onde duas amostras seguidas caem em
 * zonas diferentes, elas são vizinhas. Uma folga de até duas amostras sem zona ainda conta
 * (desenho à mão não encaixa certinho). Pura: `zonaEm(x, y)` devolve o id ou null.
 */
export function mapaDeVizinhas({ zonaEm, largura, altura, passo }) {
  const mapa = new Map();
  const ligar = (a, b) => {
    if (!a || !b || a === b) return;
    for (const [de, para] of [[a, b], [b, a]]) mapa.set(de, (mapa.get(de) ?? new Set()).add(para));
  };
  const colunas = Math.ceil(largura / passo);
  const linhas = Math.ceil(altura / passo);
  const grade = Array.from({ length: linhas }, (_, l) => Array.from({ length: colunas }, (_, c) => zonaEm((c + 0.5) * passo, (l + 0.5) * passo)));
  const varrer = (ler, n) => {
    let ultima = null;
    let vazias = 0;
    for (let i = 0; i < n; i++) {
      const z = ler(i);
      if (!z) { vazias++; continue; }
      if (vazias <= 2) ligar(ultima, z);
      ultima = z;
      vazias = 0;
    }
  };
  for (let l = 0; l < linhas; l++) varrer((c) => grade[l][c], colunas);
  for (let c = 0; c < colunas; c++) varrer((l) => grade[l][c], linhas);
  return mapa;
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

function vizinhasDaCena(cena, zonas) {
  const { sceneX: x = 0, sceneY: y = 0, sceneWidth: largura = cena.width, sceneHeight: altura = cena.height } = cena.dimensions ?? {};
  return mapaDeVizinhas({
    largura, altura, passo: Math.max(30, cena.grid.size / 3),
    zonaEm: (px, py) => zonas.find((z) => contem(z.regiao, { x: x + px, y: y + py, elevation: 0 }))?.id ?? null,
  });
}

/** Os dois estão em zonas diferentes? (sem zonas na cena: não). */
export function emZonasDiferentes(a, b) {
  const za = zonaDoAtor(a);
  const zb = zonaDoAtor(b);
  return Boolean(za && zb && za.id !== zb.id);
}

/** O movimento declarado nesta rodada, ou null. */
export function movimentoDaRodada(ator, rodada) {
  const m = ator?.getFlag?.(SYSTEM_ID, "movimento");
  return m && m.rodada === rodada ? m : null;
}

async function card(ator, texto, notas = []) {
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: ator }),
    content: `<div class="op2 op2-card op2-acao-combate-card">
      <header class="op2-card__topo"><span class="op2-tag op2-tag--pequena"><i class="fa-solid fa-person-running"></i> ${esc(Z("Titulo"))}</span></header>
      <p class="op2-card__texto">${texto}</p>${notas.map((n) => `<p class="op2-prontidao-nota">${esc(n)}</p>`).join("")}</div>`,
    flags: { [SYSTEM_ID]: { tipo: "movimentar", atorId: ator.id } },
  });
}

/** A ação Movimentar-se: escolhe o destino e, se for difícil de alcançar, testa. */
export async function movimentarSe(ator) {
  if (ator.statuses?.has?.("agarrado")) return void ui.notifications.warn(Z("Agarrado", { nome: ator.name }));
  const atual = zonaDoAtor(ator);
  const zonas = zonasDaCena();
  const vizinhas = atual ? vizinhasDaCena(globalThis.canvas.scene, zonas) : null;
  // Longe demais: o jogador vê a zona, mas não escolhe; o mestre pode (a criatura voa, salta…).
  const destinos = zonas.filter((z) => z.id !== atual?.id && (game.user.isGM || !z.soMestre))
    .map((z) => ({ ...z, longe: vizinhas ? distanciaEntreZonas(vizinhas, atual.id, z.id) ?? 0 : 0 }))
    .sort((a, b) => a.longe - b.longe || a.nome.localeCompare(b.nome, "pt-BR"));
  const opcoes = [`<option value="">${esc(Z("MesmaZona"))}</option>`,
    ...destinos.map((z) => `<option value="${z.id}" ${z.longe > 1 && !game.user.isGM ? "disabled" : ""}>${esc(z.nome)}${z.longe > 1 ? ` (${esc(Z("Longe", { n: z.longe }))})` : ""}${z.soMestre ? ` (${esc(Z("SoMestre"))})` : ""}</option>`)].join("");
  const resposta = await DialogV2.prompt({
    window: { title: `${Z("Titulo")} — ${ator.name}`, icon: "fa-solid fa-person-running" },
    classes: ["op2", "op2-ferr-dialogo"],
    content: `${atual ? `<p>${Z("OndeEsta", { zona: `<strong>${esc(atual.nome)}</strong>` })}</p>` : ""}
      <div class="form-group"><label>${esc(Z("Destino"))}</label><select name="zona">${opcoes}</select></div>
      <div class="form-group"><label>${esc(Z("Lugar"))}</label><input type="text" name="lugar" placeholder="${esc(Z("LugarExemplo"))}"></div>
      <div class="form-group"><label>${esc(Z("Acesso"))}</label><select name="teste">
        <option value="">${esc(Z("AcessoFacil"))}</option>
        <option value="atletismo">${esc(game.i18n.localize("OP2.Pericia.atletismo"))}</option>
        <option value="acrobacia">${esc(game.i18n.localize("OP2.Pericia.acrobacia"))}</option></select></div>
      <p class="op2-ajuda">${esc(Z("Ajuda"))}</p>`,
    ok: {
      label: Z("Ir"), icon: "fa-solid fa-person-running",
      callback: (_e, b) => ({ zona: b.form.elements.zona.value, lugar: b.form.elements.lugar.value.trim(), teste: b.form.elements.teste.value }),
    },
    rejectClose: false,
  });
  if (!resposta) return null;
  const destino = destinos.find((z) => z.id === resposta.zona) ?? null;
  const onde = destino?.nome ?? (resposta.lugar || Z("OutroLugar"));

  if (resposta.teste) {
    const { rolarTeste } = await import("../dice/teste.mjs");
    // Perna Comprometida: duas reduções de passo nos testes de Movimentar-se.
    const perna = ator.system.lesoes?.some?.((l) => l.chave === "semPe");
    const roll = await rolarTeste(ator, {
      chavePericia: resposta.teste, contexto: Z("Contexto", { destino: onde }),
      passos: perna ? { pericia: -2 } : null, notas: perna ? [Z("Perna")] : [],
    });
    if (!roll) return null;
    if (!roll.sucesso) return card(ator, Z("Falhou", { nome: `<strong>${esc(ator.name)}</strong>`, destino: esc(onde) }));
  }
  const { chaveDaRodada } = await import("./poderes.mjs");
  await comoMestre("op2Movimentar", {
    uuid: ator.uuid,
    movimento: { rodada: chaveDaRodada(), zonaId: destino?.id ?? "", zona: destino?.nome ?? "", lugar: resposta.lugar, tokenId: tokenDe(ator)?.id ?? "", cenaId: globalThis.canvas?.scene?.id ?? "" },
  });
  return card(ator, Z(destino ? "Declarou" : "DeclarouPerto", { nome: `<strong>${esc(ator.name)}</strong>`, destino: `<strong>${esc(onde)}</strong>` }),
    [destino ? Z("SoNoFim") : "", Z("PodeEvitar")].filter(Boolean));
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

async function chegar(ator, movimento) {
  const cena = game.scenes.get(movimento.cenaId);
  const token = cena?.tokens.get(movimento.tokenId);
  const regiao = cena?.regions.get(movimento.zonaId);
  if (!token || !regiao) return;
  const passo = cena.grid.size;
  const w = token.width * passo;
  const h = token.height * passo;
  const c = centroDe(token);
  const limites = regiao.bounds ?? regiao.object?.bounds;
  const ponto = limites && pontoNaZona({
    limites, passo, token: { w, h, cx: c.x, cy: c.y },
    dentro: (p) => contem(regiao, { ...p, elevation: token.elevation ?? 0 }),
    ocupados: cena.tokens.filter((t) => t.id !== token.id).map((t) => centroDe(t)),
  });
  if (ponto) await token.update(ponto, { animate: true });
  else ui.notifications.warn(Z("SemEspaco", { nome: ator.name, zona: movimento.zona }));
  await card(ator, Z("Chegou", { nome: `<strong>${esc(ator.name)}</strong>`, destino: `<strong>${esc(movimento.zona)}</strong>` }));
}

/** Virada da rodada (mestre ativo): quem declarou chega, se nada o impediu. */
async function concluirMovimentos(combate) {
  if (game.users.activeGM?.id !== game.user.id) return;
  for (const c of combate.combatants) {
    const ator = c.actor;
    const m = ator?.getFlag(SYSTEM_ID, "movimento");
    if (!m) continue;
    await ator.unsetFlag(SYSTEM_ID, "movimento");
    if (!m.zonaId) continue;
    if (["agarrado", "inconsciente", "morto", "paralisado"].some((s) => ator.statuses?.has(s))) {
      await card(ator, Z("Impedido", { nome: `<strong>${esc(ator.name)}</strong>`, destino: esc(m.zona) }));
    } else await chegar(ator, m);
  }
}

export function registrarZonas() {
  registrarAcaoDeMestre("op2Movimentar", async ({ uuid, movimento }) => {
    const ator = await fromUuid(uuid);
    await ator?.setFlag(SYSTEM_ID, "movimento", movimento);
  });
  Hooks.on("updateCombat", (combate, mudancas) => { if ("round" in mudancas) void concluirMovimentos(combate); });
  Hooks.on("deleteCombat", (combate) => {
    if (game.users.activeGM?.id !== game.user.id) return;
    for (const c of combate.combatants) if (c.actor?.getFlag(SYSTEM_ID, "movimento")) void c.actor.unsetFlag(SYSTEM_ID, "movimento");
  });
}
