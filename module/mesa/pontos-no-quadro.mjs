/**
 * Quais pontos da cena entram no Quadro Mental: a confirmação do mestre, ponto a ponto.
 *
 * Um ponto no quadro antes da hora entrega o lugar inteiro (nome, imagem, descrição), então
 * nenhum entra sozinho. A janela abre quando o mestre conecta a cena, pelo painel, e sozinha
 * quando o grupo chega a um ponto que ainda não está lá: a primeira descoberta nele, a cena
 * dele levada à mesa, ou o mestre tirando o ponto do oculto.
 */
import { SYSTEM_ID } from "../config.mjs";
import { estaAtiva, investigacoesAtivas } from "../cena/investigacao-ativa.mjs";
import { janelaPrincipal } from "../ui/janelas.mjs";
import { quemVe } from "./dados.mjs";
import { definirLiberados, desconectar, liberadosDe, quadroDe, reporApagados } from "./ligacao.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = (chave, dados) => (dados ? game.i18n.format(`OP2.Mesa.Pontos.${chave}`, dados) : game.i18n.localize(`OP2.Mesa.Pontos.${chave}`));

const pontosDa = (investigacao) => (investigacao?.system.pois ?? []).map((uuid) => fromUuidSync(uuid)).filter((p) => p?.type === "ponto-interesse");

/** Quantas coisas deste ponto o grupo já viu: pistas de alguém, contadas ao grupo, itens recebidos e cenas mostradas. */
export function quantoJaViram(poi, personagens) {
  const prefixo = `${poi.uuid}:`;
  const vistas = new Set(personagens.flatMap((a) => [...(a.system.estado?.infosReveladas ?? [])]).filter((c) => c.startsWith(prefixo)).map((c) => c.slice(prefixo.length)));
  for (const i of poi.system.informacoes ?? []) if (i.contadaPor?.length) vistas.add(i.id);
  for (const c of poi.system.leiturasContadas ?? []) vistas.add(c.id);
  // O item conta pela pista que o guarda: achada e entregue são a mesma descoberta.
  for (const { item } of poi.system.itensEntregues ?? []) vistas.add(poi.system.informacoes?.find((i) => i.itens?.includes(item))?.id ?? item);
  for (const t of poi.system.transicoes ?? []) if (t.mostrada) vistas.add(`cena-${t.id}`);
  return vistas.size;
}
const jaViram = (poi) => quantoJaViram(poi, game.actors.filter((a) => a.type === "personagem"));

/** Os pontos que ainda esperam a confirmação do mestre. */
export function pontosEsperando(investigacao) {
  if (!quadroDe(investigacao)) return [];
  const liberados = liberadosDe(investigacao);
  return pontosDa(investigacao).filter((p) => !liberados.has(p.id));
}

/** O alfinete do card do ponto, no painel. */
export async function alternarNoQuadro(investigacao, uuid) {
  const poi = fromUuidSync(uuid);
  if (!game.user.isGM || !poi || !quadroDe(investigacao)) return;
  const ids = liberadosDe(investigacao);
  if (!ids.delete(poi.id)) ids.add(poi.id);
  await definirLiberados(investigacao, ids);
}

class PontosNoQuadro extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "op2-pontos-no-quadro",
    classes: ["op2", "op2-invm-janela"],
    window: { title: "OP2.Mesa.Pontos.Titulo", icon: "fa-solid fa-thumbtack", resizable: true },
    position: { width: 560, height: "auto" },
    actions: {
      confirmar() { return this.#confirmar(); },
      todos() { this.#marcar(pontosDa(this.investigacao).map((p) => p.id)); },
      nenhum() { this.#marcar([]); },
      async abrirQuadro() { (await import("./mesa-app.mjs")).abrirMesa(quadroDe(this.investigacao)?.id); },
      async repor() { await reporApagados(this.investigacao); ui.notifications.info(L("Repostos")); },
      async desconectar() { await desconectar(this.investigacao); await this.close(); },
    },
  };

  static PARTS = { corpo: { template: `systems/${SYSTEM_ID}/templates/mesa/pontos-no-quadro.hbs`, scrollable: [".op2-invm__linhas"] } };

  investigacao = null;
  #marcados = new Set();
  /** Os que fizeram a janela abrir sozinha: vêm no topo e já marcados. */
  #novos = new Set();

  /** Abre nesta cena, ou junta os `novos` à janela que já está aberta nela. */
  async mostrar(investigacao, novos = []) {
    const mesma = this.rendered && this.investigacao?.id === investigacao.id;
    this.investigacao = investigacao;
    if (!mesma) { this.#marcados = liberadosDe(investigacao); this.#novos = new Set(); }
    for (const id of novos) { this.#novos.add(id); this.#marcados.add(id); }
    await this.render({ force: true });
    this.bringToFront();
  }

  async _prepareContext() {
    const investigacao = this.investigacao;
    const liberados = liberadosDe(investigacao);
    const nomes = quemVe(quadroDe(investigacao)?.id).map((u) => u.character.name);
    const linhas = pontosDa(investigacao).map((p) => ({
      id: p.id, nome: p.name, img: p.img, marcado: this.#marcados.has(p.id), novo: this.#novos.has(p.id), noQuadro: liberados.has(p.id),
      viram: jaViram(p), oculto: investigacao.system.poisOcultos.includes(p.uuid),
    }));
    return {
      cena: investigacao.name, quadro: quadroDe(investigacao)?.nome ?? "", emJogo: estaAtiva(investigacao),
      veem: nomes.length ? L("Veem", { nomes: new Intl.ListFormat(game.i18n.lang, { type: "conjunction" }).format(nomes) }) : "",
      linhas: linhas.sort((a, b) => b.novo - a.novo),
    };
  }

  _onRender(contexto, opcoes) {
    super._onRender(contexto, opcoes);
    for (const caixa of this.#caixas) {
      caixa.addEventListener("change", () => { if (caixa.checked) this.#marcados.add(caixa.dataset.ponto); else this.#marcados.delete(caixa.dataset.ponto); this.#acertar(); });
    }
    this.#acertar();
  }

  get #caixas() { return this.element.querySelectorAll("[data-ponto]"); }

  #marcar(ids) {
    this.#marcados = new Set(ids);
    for (const caixa of this.#caixas) caixa.checked = this.#marcados.has(caixa.dataset.ponto);
    this.#acertar();
  }

  #acertar() {
    for (const caixa of this.#caixas) caixa.closest(".op2-invm__linha").classList.toggle("marcada", caixa.checked);
    this.element.querySelector("[data-contagem]").textContent = L("Contagem", { n: this.#marcados.size, total: this.#caixas.length });
  }

  async #confirmar() {
    await definirLiberados(this.investigacao, this.#marcados);
    await this.close();
  }
}

let janela = null;
export async function abrirPontosNoQuadro(investigacao, novos = []) {
  if (!game.user.isGM || !quadroDe(investigacao)) return;
  janela ??= new PontosNoQuadro();
  await janela.mostrar(investigacao, novos);
}

/* -- O grupo chegou a um ponto -------------------------------------------- */

/** Quanto já se sabia de cada ponto na última olhada: só pergunta quando aparece algo novo. */
const conhecido = new Map();

function conferirChegadas({ perguntar = true } = {}) {
  if (!game.user.isGM) return;
  for (const investigacao of investigacoesAtivas()) {
    const chegaram = pontosEsperando(investigacao).filter((p) => {
      const n = jaViram(p);
      const antes = conhecido.get(p.uuid) ?? 0;
      conhecido.set(p.uuid, n);
      return n > antes;
    });
    if (perguntar && chegaram.length && janelaPrincipal()) void abrirPontosNoQuadro(investigacao, chegaram.map((p) => p.id));
  }
}

export function registrarPontosNoQuadro() {
  const conferir = foundry.utils.debounce(() => conferirChegadas(), 400);
  Hooks.once("ready", () => conferirChegadas({ perguntar: false }));
  Hooks.on("updateActor", (ator, mudou) => {
    if (ator.type === "personagem" && mudou.system?.estado?.infosReveladas) conferir();
    if (ator.type !== "investigacao" || !janela?.rendered || janela.investigacao?.id !== ator.id) return;
    // Outro mestre confirmou, ou a cena mudou de estado: a janela acompanha.
    if (!quadroDe(ator)) void janela.close(); else void janela.render();
  });
  Hooks.on("updateItem", (item) => { if (item.type === "ponto-interesse") conferir(); });
  Hooks.on("op2.emJogo", () => { conferirChegadas({ perguntar: false }); if (janela?.rendered) void janela.render(); });
  Hooks.on("op2.pontoMostrado", (investigacao, uuid) => {
    const poi = pontosEsperando(investigacao).find((p) => p.uuid === uuid);
    if (poi && estaAtiva(investigacao)) void abrirPontosNoQuadro(investigacao, [poi.id]);
  });
}
