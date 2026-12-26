/**
 * Habilidade de criatura no chat: um card só, com o que a mesa lê (texto para os
 * jogadores, dano rolado, condição ou efeito) e um bloco só do mestre (o texto de
 * bastidor e os botões que aplicam dano e condição nos alvos marcados).
 *
 * Nada se aplica sozinho: o mestre marca os alvos (tecla T) ou seleciona os tokens e
 * clica no botão do card.
 */
import { SYSTEM_ID } from "../config.mjs";
import { CONDICOES } from "./condicoes.mjs";
import { condicaoPorRodada } from "./condicao-temporaria.mjs";
import { receberPavor } from "./pavor.mjs";
import { definirCondicao } from "./ferimentos.mjs";
import { aplicarDano } from "../dice/falha-critica.mjs";
import { mostrarDados3D, rotuloDePericia } from "../dice/teste.mjs";
import { maiorDado } from "../dice/desempate.mjs";
import { botoesDeResistir } from "./resistir-habilidade.mjs";
import { registrarAcaoDeChat } from "../ui/chat.mjs";

const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const L = (chave, dados) => (dados ? game.i18n.format(`OP2.Criatura.${chave}`, dados) : game.i18n.localize(`OP2.Criatura.${chave}`));
const paragrafos = (texto) => esc(texto).replace(/\n/g, "<br>");

/** As condições do sistema, para o seletor da ficha. */
export function opcoesDeCondicao() {
  return CONDICOES.filter((c) => c.id !== "defendendo")
    .map((c) => ({ id: c.id, rotulo: game.i18n.localize(c.name) }));
}

/** A fórmula de dano vale? Vazio = sem dano. Pura o bastante para testar com Roll. */
export function danoValido(formula) {
  const f = String(formula ?? "").trim();
  if (!f) return false;
  try { return Roll.validate(f); } catch { return false; }
}

/**
 * A condição prende o alvo na criatura? Agarrar e tudo que tem um efeito com nome
 * (Acorrentado, Preso na bolsa). Caído não: solto, ele continua no chão. Pura.
 */
export const prendeOAlvo = (h, condicaoId) => condicaoId !== "caido" && (h?.condicao === "agarrado" || Boolean(String(h?.efeito ?? "").trim()));

/** Mostra a habilidade no chat, rolando o dano se houver. */
export async function mostrarHabilidadeNoChat(ator, id, { aplicar = false, em = null } = {}) {
  const h = ator?.system.habilidades?.[id];
  if (!h) return null;
  // Usar a habilidade com alvos marcados já aplica o dano e a condição neles.
  const alvos = em ?? (aplicar && game.user.isGM ? alvosDoMestre(ator) : []);
  const resiste = Boolean(h.resistePericia);

  let roll = null;
  if (danoValido(h.dano)) {
    roll = await new Roll(String(h.dano).trim()).evaluate();
    await mostrarDados3D(roll);
  }
  const recurso = h.danoRecurso === "pd" ? "pd" : "pv";
  const info = { tipo: h.danoTipo ?? "", elemento: h.elemento ?? "" };
  const condicao = CONDICOES.find((c) => c.id === h.condicao);
  const extra = CONDICOES.find((c) => c.id === h.condicaoExtra);
  const condicaoNome = [condicao, extra].filter(Boolean).map((c) => game.i18n.localize(c.name)).join(" + ");
  const efeito = String(h.efeito ?? "").trim();

  const partes = [`<h3>${esc(h.nome)}</h3>`];
  if (h.texto?.trim()) partes.push(`<p>${paragrafos(h.texto)}</p>`);
  if (roll) {
    const dados = roll.dice.flatMap((d) => d.results.map((r) => `<span class="op2-card__dado" data-tooltip="d${d.faces}">${r.result}</span>`)).join("");
    partes.push(`<div class="op2-card__dados op2-criatura-card__dano">${dados}
      <span class="op2-card__igual" aria-hidden="true">=</span><span class="op2-card__total">${roll.total}</span>
      <span class="op2-ajuda">${esc(roll.formula)} · ${game.i18n.localize(`OP2.Recurso.${recurso}`)}</span></div>`);
  }
  if (condicaoNome) partes.push(`<p class="op2-criatura-card__efeito"><i class="fa-solid fa-circle-exclamation"></i> ${L("CondicaoNoCard", { condicao: esc(condicaoNome) })}</p>`);
  if (efeito) partes.push(`<p class="op2-criatura-card__efeito"><i class="fa-solid fa-wand-sparkles"></i> ${L("EfeitoNoCard", { efeito: esc(efeito) })}</p>`);
  // Com teste de resistência, nada se aplica na hora: cada alvo rola no próprio botão.
  // Sem ninguém marcado, vale para todos os personagens da cena.
  if (resiste) {
    const { rolagem, dt, ra = "", dado = "" } = await dtDaResistencia(ator, h);
    const { afetados: quem, imunes } = separarPorNex(alvos.length ? alvos : personagensDaCena(), h.resisteNex);
    const pericia = rotuloDePericia(h.resistePericia);
    partes.push(`<p class="op2-criatura-card__efeito"><i class="fa-solid fa-shield-heart"></i> ${esc(rolagem
      ? L("ResistaOposto", { pericia, contra: rotuloDePericia(h.resisteContra), dt })
      : L("Resista", { pericia, dt }))}${h.metade ? ` ${esc(L("ResistaMetade"))}` : ""}</p>`);
    if (imunes.length) partes.push(`<p class="op2-criatura-card__efeito"><i class="fa-solid fa-shield-halved"></i> ${esc(L("ImunesPeloNex", { nomes: imunes.map((a) => a.name).join(", "), nex: h.resisteNex }))}</p>`);
    partes.push(botoesDeResistir(quem, {
      nome: h.nome, pericia: h.resistePericia, dt, quantidade: roll?.total ?? 0, recurso, tipo: info.tipo, elemento: info.elemento,
      condicao: [condicao?.id, extra?.id].filter(Boolean).join(" "), pavor: h.pavor ? 1 : 0, metade: h.metade ? 1 : 0, visual: h.visual ? 1 : 0, porRodada: h.porRodada ? 1 : 0,
      ...(rolagem ? { contra: 1, contraRa: ra, contraDado: dado } : {}),
    }));
  }
  const aplica = !resiste && alvos.length > 0 && (h.pavor || (roll && roll.total > 0) || condicao);
  if (aplica) {
    const oQue = [roll && roll.total > 0 ? `${roll.total} ${game.i18n.localize(`OP2.Recurso.${recurso}`)}` : "", condicaoNome]
      .filter(Boolean).join(" + ");
    partes.push(`<p class="op2-criatura-card__alvos"><i class="fa-solid fa-crosshairs"></i> ${L("AplicadoEm", {
      alvos: esc(alvos.map((a) => a.name).join(", ")), efeito: esc(oQue),
    })}</p>`);
  }

  // O bloco do mestre: bastidor e os botões de aplicar (removido do DOM do jogador).
  const mestre = [];
  if (h.textoMestre?.trim()) mestre.push(`<p>${paragrafos(h.textoMestre)}</p>`);
  const botoes = [];
  const base = `data-ator-uuid="${esc(ator.uuid)}" data-ator-id="${esc(ator.id)}"`;
  if (roll && roll.total > 0) {
    botoes.push(`<button type="button" class="op2-botao op2-botao--pequeno" data-op2-acao="habilidade-dano" ${base}
      data-quantidade="${roll.total}" data-recurso="${recurso}" data-tipo="${esc(info.tipo)}" data-elemento="${esc(info.elemento)}"><i class="fa-solid fa-heart-crack"></i> ${L("AplicarDanoAlvos", { dano: roll.total })}</button>`);
  }
  if (condicao) {
    botoes.push(`<button type="button" class="op2-botao op2-botao--pequeno" data-op2-acao="habilidade-condicao" ${base}
      data-condicao="${esc([condicao.id, extra?.id].filter(Boolean).join(" "))}" data-habilidade="${esc(id)}"><i class="fa-solid fa-circle-exclamation"></i> ${L("AplicarCondicaoAlvos", { condicao: esc(condicaoNome) })}</button>`);
  }
  // Já aplicado nos alvos: os botões ficam para quem não estava marcado.
  if (botoes.length) {
    mestre.push(`<div class="op2-card__acoes">${botoes.join("")}</div>`);
    mestre.push(`<p class="op2-ajuda">${L("AlvosDica")}</p>`);
  }
  if (mestre.length) {
    partes.push(`<div class="op2-criatura-card__mestre" data-op2-gm>
      <span class="op2-criatura-card__mestre-titulo"><i class="fa-solid fa-user-secret"></i> ${L("SoMestre")}</span>${mestre.join("")}</div>`);
  }

  const mensagem = await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: ator }),
    content: `<div class="op2 op2-card op2-criatura-card">${partes.join("")}</div>`,
    // Sem `rolls`: o dano já rolou em 3D (com ele aqui, rolava duas vezes).
    flags: { [SYSTEM_ID]: { tipo: "criatura-habilidade", atorId: ator.id } },
  });
  // O card sai primeiro (a armadura do alvo pode perguntar algo ao aplicar o dano).
  if (aplica) {
    for (const alvo of alvos) {
      if (roll && roll.total > 0) await aplicarDano(alvo, roll.total, recurso, info);
      for (const c of [condicao, extra].filter(Boolean)) {
        if (h.porRodada) await condicaoPorRodada(alvo, c.id);
        else await definirCondicao(alvo, c.id, true, { presoPor: prendeOAlvo(h, c.id) ? ator.uuid : "" });
      }
      if (h.pavor && alvo.type === "personagem") await receberPavor(alvo);
    }
  }
  return mensagem;
}

/** A DT do teste: fixa ou, com DT 0 e uma perícia da criatura, o que ela rola agora (oposto). */
async function dtDaResistencia(ator, h) {
  if (h.resisteDt || !h.resisteContra) return { rolagem: false, dt: h.resisteDt || 10 };
  const { rolarTeste } = await import("../dice/teste.mjs");
  const roll = await rolarTeste(ator, { chavePericia: h.resisteContra, oposto: true, rapido: true, contexto: h.nome });
  return { rolagem: true, dt: roll?.total ?? 9, ra: roll?.ra ?? 0, dado: maiorDado(roll?.dados) };
}

/** Quem tem NEX para nem sentir (Presença Aterradora: "NEX 45%+ evita"). Pura. */
export function separarPorNex(atores, nex = 0) {
  const imune = (a) => nex > 0 && (a.system?.nex ?? 0) >= nex;
  return { afetados: atores.filter((a) => !imune(a)), imunes: atores.filter(imune) };
}

export const personagensDaCena = () => [...new Set((globalThis.canvas?.scene?.tokens ?? []).map((t) => t.actor).filter((a) => a?.type === "personagem"))];

/** Os alvos do mestre: os marcados (T); sem marca, os tokens selecionados (menos a criatura). */
function alvosDoMestre(criatura) {
  const marcados = [...(game.user.targets ?? [])].map((t) => t.actor).filter(Boolean);
  if (marcados.length) return marcados;
  return (canvas.tokens?.controlled ?? []).map((t) => t.actor).filter((a) => a && a !== criatura);
}

async function aplicarDanoNosAlvos(criatura, dataset) {
  if (!game.user.isGM) return;
  const alvos = alvosDoMestre(criatura);
  if (!alvos.length) return void ui.notifications.warn(L("SemAlvos"));
  for (const alvo of alvos) await aplicarDano(alvo, Number(dataset.quantidade), dataset.recurso ?? "pv", { tipo: dataset.tipo ?? "", elemento: dataset.elemento ?? "" });
  ui.notifications.info(game.i18n.format("OP2.Chat.DanoAplicado", {
    quantidade: dataset.quantidade, alvos: alvos.map((a) => a.name).join(", "),
  }));
}

async function aplicarCondicaoNosAlvos(criatura, dataset) {
  if (!game.user.isGM) return;
  const alvos = alvosDoMestre(criatura);
  if (!alvos.length) return void ui.notifications.warn(L("SemAlvos"));
  const ids = String(dataset.condicao ?? "").split(" ").filter(Boolean);
  const h = criatura?.system.habilidades?.[dataset.habilidade];
  for (const alvo of alvos) {
    for (const id of ids) await definirCondicao(alvo, id, true, { presoPor: prendeOAlvo(h, id) ? criatura.uuid : "" });
  }
  const condicao = CONDICOES.find((c) => c.id === ids[0]);
  ui.notifications.info(L("CondicaoAplicada", {
    condicao: condicao ? game.i18n.localize(condicao.name) : dataset.condicao,
    alvos: alvos.map((a) => a.name).join(", "),
  }));
}

/** Chamado no init. */
export function registrarHabilidadeDeCriatura() {
  registrarAcaoDeChat("habilidade-dano", aplicarDanoNosAlvos);
  // O ataque acertou e traz uma habilidade de graça (Chicotear → Acorrentar).
  registrarAcaoDeChat("habilidade-ao-acertar", async (criatura, dataset) => {
    const alvo = await fromUuid(dataset.alvoUuid);
    if (game.user.isGM && alvo) await mostrarHabilidadeNoChat(criatura, dataset.habilidade, { aplicar: true, em: [alvo] });
  });
  registrarAcaoDeChat("habilidade-condicao", aplicarCondicaoNosAlvos);
}
