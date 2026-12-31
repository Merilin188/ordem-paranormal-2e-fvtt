/**
 * Relações dos agentes, do lado do mestre: quem já invocou o quê nesta missão, com o botão que devolve
 * uma invocação perdida num clique errado ou numa falha do sistema (ou marca uma que ficou de fora).
 */
import { SYSTEM_ID } from "../config.mjs";
import { iconeDado } from "../ui/dice-icons.mjs";
import { gastarDadosGuardados, marcarInvocada } from "./relacoes.mjs";
import { DADO_DA_RELACAO } from "./relacoes-regras.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = (chave, dados) => (dados ? game.i18n.format(`OP2.Relacoes.${chave}`, dados) : game.i18n.localize(`OP2.Relacoes.${chave}`));
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));

/** Os agentes com alguma relação que se invoca; os da cena aberta e os de jogador vêm na frente. */
function agentes() {
  const naCena = new Set((canvas?.scene?.tokens ?? []).map((t) => t.actorId));
  const peso = (a) => (naCena.has(a.id) ? 2 : 0) + (a.hasPlayerOwner ? 1 : 0);
  return game.actors.filter((a) => a.type === "personagem").map((a) => ({
    id: a.id, nome: a.name, img: a.img, perfil: a.system.perfil, peso: peso(a),
    relacoes: a.system.relacoes.map((r, indice) => ({
      indice, nome: r.nome.trim(), invocada: r.invocada, conta: Boolean(r.nome.trim() && DADO_DA_RELACAO[r.grau]),
      grau: [L(`NomeDoGrau${r.grau}`), r.rotulo].filter(Boolean).join(" · "),
    })).filter((r) => r.conta || r.invocada),
    guardados: a.system.estado.dadosGuardados.map((g) => ({ id: g.id, rotulo: g.rotulo, icone: iconeDado(g.dado) })),
  })).filter((a) => a.relacoes.length || a.guardados.length)
    .sort((a, b) => b.peso - a.peso || a.nome.localeCompare(b.nome, "pt-BR"));
}

class RelacoesDoMestreApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "op2-relacoes-mestre",
    classes: ["op2", "op2-rel-mestre"],
    window: { title: "OP2.Relacoes.Mestre.Titulo", icon: "fa-solid fa-heart", resizable: true },
    position: { width: 520, height: "auto" },
    actions: {
      devolver: RelacoesDoMestreApp.#devolver,
      marcar: RelacoesDoMestreApp.#marcar,
      tirarGuardado: RelacoesDoMestreApp.#tirarGuardado,
      abrirFicha: RelacoesDoMestreApp.#abrirFicha,
    },
  };

  static PARTS = { main: { template: `systems/${SYSTEM_ID}/templates/ui/relacoes-mestre.hbs`, scrollable: [""] } };

  _canRender(opcoes) {
    return game.user.isGM && super._canRender(opcoes);
  }

  async _prepareContext() {
    return { agentes: agentes() };
  }

  static #relacao(alvo) {
    const ator = game.actors.get(alvo.closest("[data-ator]").dataset.ator);
    return { ator, relacao: ator?.system.relacoes[Number(alvo.dataset.indice)] };
  }

  /** Devolve a invocação, tira o dado que ela guardou e conta à mesa: o jogador sabe que pode usar de novo. */
  static async #devolver(_evento, alvo) {
    const { ator, relacao } = RelacoesDoMestreApp.#relacao(alvo);
    if (!relacao?.invocada) return;
    await marcarInvocada(ator, relacao, false);
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor: ator }),
      content: `<div class="op2 op2-card op2-relacao-card">
        <header class="op2-card__topo"><span class="op2-tag op2-tag--pequena"><i class="fa-solid fa-rotate-left" aria-hidden="true"></i> ${esc(L("Mestre.Devolvida"))}</span></header>
        <p class="op2-card__texto">${L("Mestre.DevolvidaTexto", { agente: `<strong>${esc(ator.name)}</strong>`, nome: `<strong>${esc(relacao.nome.trim())}</strong>` })}</p></div>`,
      flags: { [SYSTEM_ID]: { tipo: "relacao", atorId: ator.id } },
    });
  }

  static async #marcar(_evento, alvo) {
    const { ator, relacao } = RelacoesDoMestreApp.#relacao(alvo);
    if (relacao && !relacao.invocada) await marcarInvocada(ator, relacao, true);
  }

  static async #tirarGuardado(_evento, alvo) {
    const { ator } = RelacoesDoMestreApp.#relacao(alvo);
    if (ator) await gastarDadosGuardados(ator, [alvo.dataset.id]);
  }

  static #abrirFicha(_evento, alvo) {
    game.actors.get(alvo.closest("[data-ator]").dataset.ator)?.sheet.render(true);
  }
}

let app = null;

export function abrirRelacoesDoMestre() {
  if (!game.user.isGM) return;
  app ??= new RelacoesDoMestreApp();
  app.render({ force: true });
}

// A janela acompanha as fichas: o jogador invocou, apareceu aqui.
for (const gancho of ["createActor", "updateActor", "deleteActor"]) {
  Hooks.on(gancho, (ator) => { if (app?.rendered && ator.type === "personagem") app.render(); });
}
