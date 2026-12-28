/**
 * Equipar de verdade (Gamma, p. 84): a pessoa escolhe em que mão o item fica, ou veste.
 * Os encaixes vêm dos módulos de "paper doll"; aqui eles valem regra: o que não está na
 * mão pede para ser sacado antes de usar, e trocar no conflito custa a ação (p. 66).
 *
 * O aviso no chat sai dos ganchos do documento, então qualquer caminho avisa: o botão da
 * ficha, a caixa do item, a van, uma macro. Só a janela que mexeu publica.
 */
import { SYSTEM_ID } from "../config.mjs";
import { renderDoPerfil } from "../ui/perfil.mjs";
import {
  FERRAMENTAS_DE_MAO, MAOS, corpoDoAtor, encaixesDe, maoLivre, maosDoAtor, modoDeEquipar, mudancaDeUso, ondeEsta, planejarEquipar,
} from "./equipar-regras.mjs";
import { MAX_VESTIDOS, semBeneficio, valendo } from "./itens-regras.mjs";
import { apagarSeGuardou } from "./lanterna.mjs";

const L = (k, d) => (d ? game.i18n.format(`OP2.Equipar.${k}`, d) : game.i18n.localize(`OP2.Equipar.${k}`));
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));

const umaMao = (ator) => (ator.system.lesoes ?? []).some((l) => l.chave === "semMao");
const emConflito = (ator) => Boolean(game.combat?.started && game.combat.combatants.some((c) => c.actor?.id === ator.id));

/** O que o item faz enquanto está em uso: "+1 Inspecionar", "+2 espaços", "2 PA (Fogo)". */
export function efeitoEmUso(item) {
  const s = item.system;
  const partes = [];
  if (s.bonusPericia?.valor && s.bonusPericia.pericia) {
    partes.push(`${s.bonusPericia.valor > 0 ? "+" : ""}${s.bonusPericia.valor} ${game.i18n.localize(`OP2.Pericia.${s.bonusPericia.pericia}`)}`);
  }
  if (s.cargaExtra) partes.push(game.i18n.format("OP2.Van.MaisEspacos", { n: s.cargaExtra }));
  if (s.armadura) partes.push(`${s.armadura} PA${s.armaduraTipo ? ` (${game.i18n.localize(`OP2.TipoDano.${s.armaduraTipo}`)})` : ""}`);
  return partes.join(" · ");
}

const ICONE = { esquerda: "fa-hand", direita: "fa-hand", ambas: "fa-hands", vestido: "fa-shirt", semMao: "fa-triangle-exclamation" };

/** O botão de equipar de um item: onde ele está, o texto e o ícone. Null se não se equipa. */
export function botaoDeEquipar(item, itens) {
  const modo = modoDeEquipar(item);
  if (!modo) return null;
  const onde = ondeEsta(item, itens);
  const vazio = semBeneficio(item, itens);
  return {
    modo, onde, ativo: Boolean(onde), aviso: vazio || onde === "semMao",
    icone: ICONE[onde] ?? (modo === "vestir" ? "fa-shirt" : encaixesDe(item).length === 1 ? "fa-hands" : "fa-hand"),
    rotulo: L(onde ? `Onde.${onde}` : modo === "vestir" ? "Vestir" : "Equipar"),
    dica: L(vazio ? "DicaSemBeneficio" : onde ? `DicaTirar.${modo}` : `Dica.${modo}`),
  };
}

/** As duas mãos e o corpo, para o quadro do inventário. */
export function quadroDoCorpo(ator) {
  const itens = ator.items;
  const maos = maosDoAtor(itens);
  const corpo = corpoDoAtor(itens);
  const vaga = (rotulo, item, extra = {}) => ({ rotulo, icone: extra.icone, id: item?.id ?? "", nome: item?.name ?? "", img: item?.img ?? "", efeito: item ? efeitoEmUso(item) : "", ...extra });
  const duas = maos.esquerda && maos.esquerda === maos.direita;
  return {
    maos: duas ? [vaga(L("Onde.ambas"), maos.esquerda, { icone: "fa-hands", larga: true })]
      : MAOS.map((m) => vaga(L(`Onde.${m}`), maos[m], { icone: "fa-hand", espelho: m === "direita" })),
    vestidos: Array.from({ length: MAX_VESTIDOS }, (_, i) => vaga(L("VestidoN", { n: i + 1 }), corpo.valem[i], { icone: "fa-shirt" })),
    outras: corpo.outras.map((i) => vaga(L("Onde.vestido"), i, { icone: "fa-shirt" })),
    aviso: [
      corpo.sobra.length ? L("SobraVestido", { itens: corpo.sobra.map((i) => i.name).join(", "), n: MAX_VESTIDOS }) : "",
      maos.sobra.length ? L("SobraMao", { itens: maos.sobra.map((i) => i.name).join(", ") }) : "",
      umaMao(ator) ? L("UmaMao") : "",
    ].filter(Boolean),
  };
}

/* ---- custo no conflito ---- */

/** Sacar e guardar no conflito (p. 66): a ação, livre com −1 passo na rodada, ou a Bandoleira. */
async function cobrar(ator, { saca = true } = {}) {
  if (!emConflito(ator)) return { nota: "" };
  const { chaveDaRodada } = await import("./poderes.mjs");
  const rodada = chaveDaRodada();
  const bandoleira = saca && ator.getFlag(SYSTEM_ID, "bandoleira") !== rodada
    ? ator.items.find((i) => i.type === "equipamento" && i.system.saqueLivre && valendo(i, ator.items)) : null;
  const modo = await foundry.applications.api.DialogV2.wait({
    window: { title: L("CustoTitulo", { nome: ator.name }), icon: "fa-solid fa-hand" },
    classes: ["op2", "op2-dlg", "op2-defesa-janela"], position: { width: 420 }, rejectClose: false, render: renderDoPerfil(ator),
    content: `<p>${esc(L("CustoPergunta"))}</p>`,
    buttons: [
      ...(bandoleira ? [{ action: "bandoleira", label: L("Custo.bandoleira", { item: bandoleira.name }), icon: "fa-solid fa-person-rifle", default: true }] : []),
      { action: "acao", label: L("Custo.acao"), icon: "fa-solid fa-hourglass-end", default: !bandoleira },
      { action: "livre", label: L("Custo.livre"), icon: "fa-solid fa-bolt" },
      ...(game.user.isGM ? [{ action: "nada", label: L("Custo.nada"), icon: "fa-solid fa-user-secret" }] : []),
    ],
  });
  if (!modo) return null;
  if (modo === "livre") {
    const { reduzirNaRodada } = await import("./reducoes.mjs");
    await reduzirNaRodada(ator, { motivo: game.i18n.localize("OP2.AcoesCombate.MotivoSacar") });
  }
  if (modo === "bandoleira") await ator.setFlag(SYSTEM_ID, "bandoleira", rodada);
  return { nota: modo === "nada" ? "" : L(`Nota.${modo}`, { item: bandoleira?.name ?? "" }) };
}

/* ---- equipar ---- */

/** Já há duas peças valendo: troca por uma delas ou veste assim mesmo, sem benefício. */
async function trocarDeRoupa(ator, item) {
  const { valem } = corpoDoAtor(ator.items);
  if (!item.system.vestuario || valem.length < MAX_VESTIDOS) return { tirar: null };
  const escolha = await foundry.applications.api.DialogV2.wait({
    window: { title: item.name, icon: "fa-solid fa-shirt" },
    classes: ["op2", "op2-dlg", "op2-defesa-janela"], position: { width: 420 }, rejectClose: false, render: renderDoPerfil(ator),
    content: `<p>${esc(L("DoisVestidos", { item: item.name, n: MAX_VESTIDOS }))}</p>`,
    buttons: [
      ...valem.map((v, i) => ({ action: v.id, label: L("TrocarPor", { item: v.name }), icon: "fa-solid fa-right-left", default: !i })),
      { action: "mesmo", label: L("VestirMesmoAssim"), icon: "fa-solid fa-shirt" },
    ],
  });
  return escolha ? { tirar: valem.find((v) => v.id === escolha) ?? null } : null;
}

/** Leva o item ao destino e guarda o que estava no lugar. Devolve false se desistiu. */
export async function equipar(ator, item, destino) {
  if (!ator?.isOwner || !item) return false;
  const roupa = destino === "vestir" ? await trocarDeRoupa(ator, item) : { tirar: null };
  if (!roupa) return false;
  const custo = await cobrar(ator, { saca: destino !== "guardar" });
  if (!custo) return false;
  const plano = planejarEquipar(ator.items, item, destino, { umaMao: umaMao(ator) });
  if (roupa.tirar) plano.unshift(...planejarEquipar(ator.items, roupa.tirar, "guardar"));
  await ator.updateEmbeddedDocuments("Item", plano, { op2Custo: custo.nota });
  return true;
}

/** As duas mãos como estão agora: clicar numa delas é escolher. A que não serve fica apagada. */
function quadroDasMaos(ator, destinos) {
  const m = maosDoAtor(ator.items);
  return `<div class="op2-maos">${MAOS.map((k) => `<button type="button" class="op2-maos__mao" data-destino="${k}" ${destinos.includes(k) ? "" : "disabled"}>
    <i class="fa-solid fa-hand${k === "direita" ? " op2-maos__espelho" : ""}" aria-hidden="true"></i><strong>${esc(L(`Onde.${k}`))}</strong>
    <span>${m[k] ? `<img src="${esc(m[k].img)}" alt=""> ${esc(m[k].name)}` : esc(L("Livre"))}</span></button>`).join("")}</div>`;
}

/** Pergunta a mão. `extras`: botões a mais (guardar, usar assim mesmo). */
function perguntarMao(ator, item, { texto = "", extras = [], evento = null } = {}) {
  const onde = ondeEsta(item, ator.items);
  const destinos = encaixesDe(item).filter((d) => d !== onde);
  const perto = evento?.clientX ? { left: Math.max(8, Math.min(window.innerWidth - 400, evento.clientX - 190)), top: Math.max(8, Math.min(window.innerHeight - 320, evento.clientY - 60)) } : {};
  return foundry.applications.api.DialogV2.wait({
    window: { title: item.name, icon: "fa-solid fa-hand" },
    classes: ["op2", "op2-dlg", "op2-equipar"], position: { width: 380, ...perto }, rejectClose: false,
    render: (ev, janela) => {
      renderDoPerfil(ator)(ev, janela);
      const raiz = janela.element ?? janela;
      for (const b of raiz.querySelectorAll("[data-destino]")) b.addEventListener("click", () => raiz.querySelector(`.form-footer [data-action="${b.dataset.destino}"]`)?.click());
    },
    content: `${texto ? `<p>${esc(texto)}</p>` : ""}${quadroDasMaos(ator, destinos)}`,
    buttons: [
      ...destinos.map((d, i) => ({ action: d, label: L(`Destino.${d}`), icon: `fa-solid ${ICONE[d]}`, default: !i })),
      ...(onde ? [{ action: "guardar", label: L("Guardar"), icon: "fa-solid fa-box-archive" }] : []),
      ...extras,
    ],
  });
}

/** O clique no botão de equipar: veste ou tira; na mão, pergunta em qual. */
export async function abrirEquipar(ator, item, evento = null) {
  const modo = modoDeEquipar(item);
  if (!modo || !ator?.isOwner) return false;
  const onde = ondeEsta(item, ator.items);
  if (modo === "vestir") return equipar(ator, item, onde ? "guardar" : "vestir");
  const encaixes = encaixesDe(item);
  if (encaixes.length === 1 && !umaMao(ator)) return equipar(ator, item, onde ? "guardar" : encaixes[0]);
  const destino = await perguntarMao(ator, item, { evento, texto: umaMao(ator) && encaixes.length === 1 ? L("DuasMaosUmaMao") : "" });
  return destino ? equipar(ator, item, destino) : false;
}

/** O item precisa estar na mão para ser usado? */
export const precisaDaMao = (item) => (item?.type === "ferramenta" ? FERRAMENTAS_DE_MAO.has(item.system.subtipo) : modoDeEquipar(item) === "mao");

/**
 * Antes de usar algo que se usa na mão (p. 84): guardado, oferece sacar. Devolve true se
 * pode seguir. A mesa pode usar assim mesmo; `obrigatorio` tira essa saída (a lanterna).
 */
export async function garantirNaMao(ator, item, { obrigatorio = false } = {}) {
  if (ator?.type !== "personagem" || !item || !precisaDaMao(item) || item.system.equipado) return true;
  if (!ator.isOwner) return true;
  const destino = await perguntarMao(ator, item, {
    texto: L("Guardado", { item: item.name }),
    extras: obrigatorio ? [] : [{ action: "mesmo", label: L("UsarMesmoAssim"), icon: "fa-solid fa-forward" }],
  });
  if (!destino) return false;
  return destino === "mesmo" ? true : equipar(ator, item, destino);
}

/** A ação "Sacar ou guardar item": escolhe o item, e o resto é o mesmo caminho da ficha. */
export async function sacarOuGuardar(ator) {
  const itens = ator.items.filter((i) => modoDeEquipar(i));
  if (!itens.length) return null;
  const peso = (b) => (b.modo === "vestir" ? 2 : b.ativo ? 0 : 1);
  const linhas = itens.map((i) => ({ i, b: botaoDeEquipar(i, ator.items) }))
    // Primeiro o que está nas mãos, depois o que dá para sacar, e no fim as roupas.
    .sort((a, b) => peso(a.b) - peso(b.b) || a.i.name.localeCompare(b.i.name, "pt-BR"));
  const id = await foundry.applications.api.DialogV2.wait({
    window: { title: L("QualItem", { nome: ator.name }), icon: "fa-solid fa-hand" },
    classes: ["op2", "op2-dlg", "op2-equipar"], position: { width: 420 }, rejectClose: false, render: renderDoPerfil(ator),
    content: `<ul class="op2-equipar__lista">${linhas.map(({ i, b }, n) => `<li><label><input type="radio" name="item" value="${i.id}" ${n ? "" : "checked"}>
      <img src="${esc(i.img)}" alt=""><span>${esc(i.name)}</span><small>${esc(b.ativo ? b.rotulo : L("NaMochila"))}</small></label></li>`).join("")}</ul>`,
    buttons: [{ action: "ok", label: L("Escolher"), icon: "fa-solid fa-hand", default: true, callback: (_e, botao) => botao.form.elements.item.value }],
  });
  const item = ator.items.get(id);
  return item ? abrirEquipar(ator, item) : false;
}

/* ---- aviso no chat ---- */

/** Mudanças que esta janela pediu: uuid do item → como ele estava. */
const minhas = new Map();
/** O que vai no próximo card de cada personagem (várias mudanças juntas viram um card). */
const aPublicar = new Map();

function antesDeMudar(item, mudancas, opcoes) {
  const ator = item.parent;
  if (ator?.type !== "personagem") return;
  const novo = (k) => foundry.utils.getProperty(mudancas, `system.${k}`);
  const por = (k, v) => foundry.utils.setProperty(mudancas, `system.${k}`, v);
  if (novo("equipado") === undefined && novo("mao") === undefined) return;
  if (novo("equipado") === false && item.system.mao) por("mao", "");
  if (novo("equipado") === true && !item.system.equipado) {
    if (modoDeEquipar(item) === "mao" && !novo("mao")) por("mao", maoLivre(ator.items, item));
    if (item.type === "equipamento" && modoDeEquipar(item) === "vestir" && novo("vestidoEm") === undefined) {
      por("vestidoEm", 1 + Math.max(0, ...ator.items.map((i) => i.system.vestidoEm ?? 0)));
    }
  }
  if (!aPublicar.has(ator.uuid)) aPublicar.set(ator.uuid, { ator, linhas: new Map(), valiam: new Set(ator.items.filter((i) => valendo(i, ator.items)).map((i) => i.id)), custo: "" });
  minhas.set(item.uuid, { equipado: item.system.equipado, mao: item.system.mao, custo: opcoes.op2Custo ?? "" });
}

function depoisDeMudar(item) {
  const antes = minhas.get(item.uuid);
  if (!antes) return;
  minhas.delete(item.uuid);
  const ator = item.parent;
  const lote = aPublicar.get(ator.uuid);
  if (!lote) return;
  const verbo = mudancaDeUso(item, antes, item.system);
  if (verbo) lote.linhas.set(item.id, { item, verbo });
  if (antes.custo) lote.custo = antes.custo;
  if (!item.system.equipado) void apagarSeGuardou(ator, item);
  clearTimeout(lote.timer);
  lote.timer = setTimeout(() => { aPublicar.delete(ator.uuid); if (lote.linhas.size) void publicar(lote); }, 150);
}

async function publicar({ ator, linhas, valiam, custo }) {
  const itens = ator.items;
  const linha = ({ item, verbo }) => {
    const onde = ondeEsta(item, itens);
    const vazio = semBeneficio(item, itens);
    const efeito = item.system.equipado && !vazio ? efeitoEmUso(item) : "";
    return `<li class="op2-equipar-card__${verbo}"><img src="${esc(item.img)}" alt=""><p>${
      L(`Chat.${verbo}`, { nome: `<strong>${esc(ator.name)}</strong>`, item: `<strong>${esc(item.name)}</strong>`, onde: esc(onde ? L(`NaFrase.${onde}`) : "") })}${
      efeito ? `<small>${esc(efeito)}</small>` : ""}${vazio ? `<small class="op2-equipar-card__aviso">${esc(L("ChatSemBeneficio", { n: MAX_VESTIDOS }))}</small>` : ""}</p></li>`;
  };
  // Tirar uma peça faz a terceira passar a valer: isso muda dado, então o card diz.
  const passam = itens.filter((i) => i.system.vestuario && valendo(i, itens) && !valiam.has(i.id) && !linhas.has(i.id));
  const ordem = ["guardou", "tirou", "trocou", "sacou", "vestiu"];
  const lista = [...linhas.values()].sort((a, b) => ordem.indexOf(a.verbo) - ordem.indexOf(b.verbo));
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: ator }),
    content: `<div class="op2 op2-card op2-equipar-card"><header class="op2-card__topo"><span class="op2-tag op2-tag--pequena"><i class="fa-solid fa-hand" aria-hidden="true"></i> ${esc(L("ChatTitulo"))}</span></header>
      <ul>${lista.map(linha).join("")}</ul>
      ${passam.map((i) => `<p class="op2-card__texto">${esc(L("ChatPassaAValer", { item: i.name, efeito: efeitoEmUso(i) || "—" }))}</p>`).join("")}
      ${custo ? `<p class="op2-prontidao-nota">${esc(custo)}</p>` : ""}</div>`,
    flags: { [SYSTEM_ID]: { tipo: "equipar", atorId: ator.id } },
  });
}

export function registrarEquipar() {
  Hooks.on("preUpdateItem", antesDeMudar);
  Hooks.on("updateItem", depoisDeMudar);
  // O que entra na ficha entra guardado: equipar é escolha de quem joga. O remédio
  // injetado (temporário) já nasce valendo.
  Hooks.on("preCreateItem", (item) => {
    if (item.parent?.type !== "personagem" || !item.system?.equipado || item.system.temporario) return;
    item.updateSource({ "system.equipado": false, "system.mao": "" });
  });
  Hooks.on("deleteItem", (item, _opcoes, usuarioId) => {
    if (usuarioId === game.user.id && item.parent?.type === "personagem") void apagarSeGuardou(item.parent, item);
  });
}
