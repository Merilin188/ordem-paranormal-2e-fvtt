/**
 * Recarregar (Gamma, Disparo): enche a arma com a munição dos pacotes do inventário e
 * declara no chat. Gasta a ação, menos nas armas com Recarga Livre.
 */
import { municaoDaArma, municaoDoPacote, pacotesDe, reserva, tirarDosPacotes } from "./municao-regras.mjs";

const L = (k, d) => (d ? game.i18n.format(`OP2.Municao.${k}`, d) : game.i18n.localize(`OP2.Municao.${k}`));
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
/** Sem o pacote no inventário nem na van, a arte do próprio Foundry. */
const PACOTES = {
  curta: "icons/weapons/ammunition/ammunition-box-shells.webp",
  longa: "icons/containers/ammunition/bullets-belt.webp",
  cartucho: "icons/weapons/ammunition/ammunition-shotgun-shells-red.webp",
  flecha: "icons/containers/ammunition/arrows-quiver-simple-brown.webp",
};
/** A imagem do pacote que o personagem leva; sem ele, a do item da van (as telas mostram a mesma). */
export const iconeDaMunicao = (tipo, ator = null) => pacotesDe(ator?.items, tipo)[0]?.img
  ?? [...(game.items ?? [])].find((i) => municaoDoPacote(i) === tipo)?.img ?? PACOTES[tipo];
export const recargaLivre = (arma) => Boolean(arma?.system.propriedades?.has?.("recargaLivre"));

/** As armas de disparo do ator, as equipadas primeiro. */
export const armasDeDisparo = (ator) => (ator?.items ?? []).filter((i) => municaoDaArma(i))
  .sort((a, b) => Number(b.system.equipado) - Number(a.system.equipado));

/**
 * Recarrega a arma com o que houver nos pacotes. Devolve quantas entraram.
 */
export async function recarregar(ator, arma) {
  const tipo = municaoDaArma(arma);
  if (!tipo) return 0;
  const { value, max } = arma.system.cargas;
  if (value >= max) {
    ui.notifications.info(L("Cheia", { arma: arma.name }));
    return 0;
  }
  const { pegou, mudancas } = tirarDosPacotes(pacotesDe(ator.items, tipo), max - value);
  if (!pegou) {
    ui.notifications.warn(L("SemReserva", { arma: arma.name, municao: L(`Tipo.${tipo}`) }));
    return 0;
  }
  const mexer = mudancas.filter((m) => m.resta > 0)
    .map((m) => ({ _id: m.id, "system.quantidade": m.quantidade, "system.cargas.value": m.value }));
  await ator.updateEmbeddedDocuments("Item", [{ _id: arma.id, "system.cargas.value": value + pegou }, ...mexer]);
  const icone = iconeDaMunicao(tipo, ator);
  const vazios = mudancas.filter((m) => m.resta <= 0).map((m) => m.id);
  if (vazios.length) await ator.deleteEmbeddedDocuments("Item", vazios);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: ator }),
    content: `<div class="op2 op2-card op2-recarga-card"><header class="op2-card__topo"><span class="op2-tag op2-tag--pequena">${esc(L("Titulo"))}</span></header>
      <div class="op2-recarga-card__linha"><img src="${esc(icone)}" alt=""><p class="op2-card__texto">${esc(L("Recarregou", { nome: ator.name, arma: arma.name, n: pegou, atual: value + pegou, max }))}</p></div>
      <p class="op2-ajuda">${esc(L(recargaLivre(arma) ? "CustoLivre" : "CustoAcao"))} ${esc(L("Reserva", { n: reserva(ator.items, tipo) }))}</p></div>`,
  });
  return pegou;
}

/**
 * Corrige na mão os tiros que estão na arma (bug, ação refeita): não gasta ação nem mexe
 * nos pacotes, e não vai ao chat.
 */
export function ajustarTiros(arma, delta) {
  const { value, max } = arma.system.cargas;
  return arma.update({ "system.cargas.value": Math.min(max, Math.max(0, value + Number(delta))) });
}

/** A ação "Recarregar": com mais de uma arma por encher, pergunta qual. */
export async function acaoRecarregar(ator, { tipo = "" } = {}) {
  const armas = armasDeDisparo(ator).filter((a) => a.system.cargas.value < a.system.cargas.max && (!tipo || municaoDaArma(a) === tipo));
  if (!armas.length) return void ui.notifications.info(L("NadaARecarregar", { nome: ator.name }));
  if (armas.length === 1) return recarregar(ator, armas[0]);
  const id = await foundry.applications.api.DialogV2.wait({
    window: { title: L("Titulo"), icon: "fa-solid fa-rotate" },
    classes: ["op2", "op2-dlg", "op2-defesa-janela"],
    position: { width: 400 },
    content: `<p>${esc(L("QualArma"))}</p>`,
    buttons: armas.map((a, i) => ({
      action: a.id, default: i === 0, icon: "fa-solid fa-rotate",
      label: `${a.name} (${a.system.cargas.value}/${a.system.cargas.max})`,
    })),
    rejectClose: false,
  });
  const arma = ator.items.get(id);
  return arma ? recarregar(ator, arma) : null;
}

/**
 * Sem munição na hora do ataque. Recarga Livre: enche e o ataque segue. As outras: a
 * recarga gasta a ação, então o ataque para aqui. Devolve true se dá para atacar.
 */
export async function semMunicaoNoAtaque(ator, arma, quantas) {
  const tipo = municaoDaArma(arma);
  const { value, max } = arma.system.cargas;
  if (!tipo || quantas > max || !reserva(ator.items, tipo)) {
    ui.notifications.warn(game.i18n.format("OP2.Combate.SemMunicao", { arma: arma.name, tem: value, precisa: quantas }));
    return false;
  }
  if (recargaLivre(arma)) {
    await recarregar(ator, arma);
    return arma.system.cargas.value >= quantas;
  }
  const sim = await foundry.applications.api.DialogV2.confirm({
    window: { title: L("Vazia", { arma: arma.name }), icon: "fa-solid fa-rotate" },
    classes: ["op2", "op2-dlg"],
    content: `<p>${esc(L("PerguntaRecarga", { arma: arma.name, tem: value, max, n: reserva(ator.items, tipo) }))}</p>`,
    yes: { label: L("Recarregar"), icon: "fa-solid fa-rotate" },
    no: { label: L("AgoraNao") },
    rejectClose: false,
  });
  if (sim) await recarregar(ator, arma);
  return false;
}
