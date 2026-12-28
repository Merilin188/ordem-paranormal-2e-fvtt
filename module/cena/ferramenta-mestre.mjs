/**
 * O passo do mestre nas ferramentas da Ordo Realitas, como no Investigar: quem usa a
 * ferramenta manda um card "aguardando", o mestre vê o que o ponto tem para ela (texto,
 * foto, áudio), marca o que vai, acrescenta o que quiser, e só então o card responde.
 *
 * O estado vive na flag `ferramenta` da mensagem. A janela abre em todo mestre conectado e
 * fecha quando um deles responde.
 */
import { FERRAMENTAS_POI, ICONES_FERRAMENTA, SYSTEM_ID } from "../config.mjs";
import { ehPeca, linhaDoPonto, pecasDaFerramenta, pontoReage } from "./ferramentas.mjs";
import { gravarRevelacoes, idsRevelados, sussurroPara } from "./acoes-investigacao.mjs";
import { htmlDaLinha, tocarAqui } from "./leituras.mjs";
import { renderizar } from "../dice/teste.mjs";
import { registrarAcaoDeChat } from "../ui/chat.mjs";
import { janelaPrincipal } from "../ui/janelas.mjs";
import { paraUsuarios, registrarAcaoDeTodos } from "../ui/socket.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const FLAG = "ferramenta";
const RAIZ = `systems/${SYSTEM_ID}/templates`;
const L = (chave, dados) => (dados ? game.i18n.format(`OP2.Ferramenta.Mestre.${chave}`, dados) : game.i18n.localize(`OP2.Ferramenta.Mestre.${chave}`));
const nomeDa = (subtipo) => game.i18n.localize(`OP2.Ferramenta.Subtipo.${subtipo}`);
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const estadoDe = (mensagem) => mensagem?.getFlag(SYSTEM_ID, FLAG) ?? null;

/* -- Card ----------------------------------------------------------------- */

/** Tudo o que o laser mostra num ponto (texto, foto, áudio), em HTML. */
const leituraDoLaser = async (poi) => (await Promise.all(pecasDaFerramenta(poi.system, "laser").map((p) => htmlDaLinha({ [p.tipo]: p.valor }, poi)))).join("");

async function conteudo(estado) {
  const ator = game.actors.get(estado.atorId);
  const poi = estado.poiUuid ? await fromUuid(estado.poiUuid) : null;
  const fim = estado.etapa === "fim";
  const linhas = fim && poi ? (estado.pecas ?? []).map((id) => linhaDoPonto(poi.system, id)).filter(Boolean) : [];
  const pontos = fim ? await Promise.all((estado.pontos ?? []).map((uuid) => fromUuid(uuid))) : [];
  return renderizar(`${RAIZ}/chat/ferramenta.hbs`, {
    titulo: nomeDa(estado.subtipo),
    icone: ICONES_FERRAMENTA[estado.subtipo],
    poiNome: poi?.name ?? "",
    aguardando: !fim,
    aguardandoTexto: game.i18n.format("OP2.Ferramenta.Aguardando", { ator: ator?.name ?? "?" }),
    laser: estado.subtipo === "laser" && !poi,
    marcados: await Promise.all(pontos.filter(Boolean).map(async (p) => ({
      nome: p.name, leitura: await leituraDoLaser(p),
    }))),
    pecas: await Promise.all(linhas.map((l) => htmlDaLinha(l, poi))),
  });
}

/**
 * Manda o uso da ferramenta para o mestre. `poiUuid` nulo: o laser, que varre o ambiente
 * inteiro. `sucesso` falso: o enigma do rádio não fechou, e nada vem marcado.
 */
export async function pedirAoMestre(ator, { subtipo, poiUuid = null, investigacaoUuid = null, sucesso = true }) {
  if (!game.users.some((u) => u.isGM && u.active)) ui.notifications.warn(game.i18n.localize("OP2.Aviso.SemMestreOnline"));
  const estado = { atorId: ator.id, subtipo, poiUuid, investigacaoUuid, sucesso, etapa: "mestre", pecas: [], pontos: [] };
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: ator }),
    content: await conteudo(estado),
    whisper: sussurroPara(ator),
    flags: { [SYSTEM_ID]: { tipo: "ferramenta", atorId: ator.id, [FLAG]: estado } },
  });
}

/** Grava o que o agente passou a saber e, com "grupo", o que todos já podem ler no painel. */
async function entregar(ator, poi, ids, grupo, dados = {}) {
  if (grupo) {
    const contadas = poi.system.toObject().leiturasContadas;
    const ja = new Set(contadas.map((c) => c.id));
    dados["system.leiturasContadas"] = [...contadas, ...ids.filter((id) => !ja.has(id)).map((id) => ({ id, por: ator.id }))];
  }
  if (Object.keys(dados).length) await poi.update(dados);
  const sabe = idsRevelados(ator, poi.uuid);
  const novas = ids.filter((id) => ehPeca(id) && !sabe.has(id));
  if (novas.length) await gravarRevelacoes(ator, poi.uuid, novas);
}

/* -- Janela do mestre ------------------------------------------------------ */

const janelas = new Map();

function abrirJanela(mensagemId) {
  if (!game.user.isGM || estadoDe(game.messages.get(mensagemId))?.etapa !== "mestre") return;
  if (!janelas.has(mensagemId)) janelas.set(mensagemId, new JanelaDaFerramenta(mensagemId));
  const janela = janelas.get(mensagemId);
  // Já aberta: só vem para a frente (redesenhar apagaria o que o mestre está escrevendo).
  if (janela.rendered) janela.bringToFront(); else void janela.render({ force: true });
}

class JanelaDaFerramenta extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["op2", "op2-invm-janela"],
    window: { title: "OP2.Ferramenta.Mestre.Titulo", icon: "fa-solid fa-user-secret", resizable: true },
    position: { width: 560, height: "auto" },
    actions: { enviar: JanelaDaFerramenta.#enviar, abrirPonto: JanelaDaFerramenta.#abrirPonto },
  };

  static PARTS = { corpo: { template: `${RAIZ}/cena/ferramenta-mestre.hbs`, scrollable: [".op2-invm__linhas"] } };

  /** O que vai ser enviado. Nasce do padrão e sobrevive aos redesenhos. */
  #marcadas = null;

  constructor(mensagemId) {
    super({ id: `op2-ferramenta-mestre-${mensagemId}` });
    this.mensagemId = mensagemId;
  }

  get mensagem() { return game.messages.get(this.mensagemId); }

  /** Laser: os pontos da investigação. Vem marcado quem reage e já está à vista dos jogadores. */
  async #pontosDoLaser(estado) {
    const investigacao = await fromUuid(estado.investigacaoUuid);
    const pontos = (await Promise.all((investigacao?.system.pois ?? []).map((uuid) => fromUuid(uuid)))).filter((p) => p?.type === "ponto-interesse");
    // O livro pode dizer de saída quem a varredura identifica: se algum ponto tem leitura
    // própria no laser, é essa lista que vale; senão, quem reage a qualquer ferramenta.
    const explicito = pontos.some((p) => pontoReage(p.system, "laser"));
    return Promise.all(pontos.map(async (p) => {
      const oculta = investigacao.system.poisOcultos.includes(p.uuid);
      const reage = explicito ? pontoReage(p.system, "laser") : FERRAMENTAS_POI.some((f) => pontoReage(p.system, f));
      return { id: p.uuid, html: `<strong>${esc(p.name)}</strong>${await leituraDoLaser(p)}`, padrao: reage && !oculta && !p.system.reveladoPorLaser, oculta, reage, conhecida: p.system.reveladoPorLaser, audio: pecasDaFerramenta(p.system, "laser").some((l) => l.tipo === "audio") };
    }));
  }

  async _prepareContext() {
    const estado = estadoDe(this.mensagem);
    const ator = game.actors.get(estado?.atorId);
    if (!estado || !ator) return { linhas: [] };
    const poi = estado.poiUuid ? await fromUuid(estado.poiUuid) : null;
    const sabe = poi ? idsRevelados(ator, poi.uuid) : new Set();
    const linhas = poi
      ? await Promise.all(pecasDaFerramenta(poi.system, estado.subtipo).map(async (p) => ({
        id: p.id, html: await htmlDaLinha({ [p.tipo]: p.valor }, poi), tipo: game.i18n.localize(`OP2.Ferramenta.Peca.${p.tipo}`),
        icone: { texto: "fa-align-left", imagem: "fa-image", audio: "fa-volume-high" }[p.tipo],
        padrao: estado.sucesso, conhecida: sabe.has(p.id), audio: p.tipo === "audio",
      })))
      : await this.#pontosDoLaser(estado);
    this.#marcadas ??= new Set(linhas.filter((l) => l.padrao).map((l) => l.id));
    const editor = foundry.applications?.ux?.TextEditor?.implementation ?? TextEditor;
    return {
      atorImg: ator.img,
      ferramenta: nomeDa(estado.subtipo),
      icone: ICONES_FERRAMENTA[estado.subtipo],
      cabecalho: poi ? L("Cabecalho", { ator: ator.name, poi: poi.name }) : L("CabecalhoLaser", { ator: ator.name }),
      ajuda: L(poi ? "Ajuda" : "AjudaLaser"),
      falhou: !estado.sucesso,
      vazio: poi ? L("SemReacao") : L("SemPontos"),
      descricaoContextual: poi?.system.descricaoContextual?.trim() ? await editor.enrichHTML(poi.system.descricaoContextual, { relativeTo: poi }) : "",
      linhas: linhas.map((l) => ({ ...l, marcada: this.#marcadas.has(l.id) })),
      temPoi: Boolean(poi),
      atorNome: ator.name,
    };
  }

  _onRender(contexto, opcoes) {
    super._onRender(contexto, opcoes);
    const acertar = () => {
      for (const caixa of this.element.querySelectorAll("[data-enviar]")) caixa.closest(".op2-invm__linha").classList.toggle("marcada", caixa.checked);
      const recado = this.element.querySelector("[name=recado]")?.value.trim();
      const n = this.#marcadas.size + (recado ? 1 : 0);
      this.element.querySelector("[data-contagem]").textContent = L("Marcadas", { n });
      this.element.querySelector("[data-rotulo-enviar]").textContent = !n ? L("EnviarNada")
        : this.element.querySelector("[name=grupo]").checked ? L("EnviarGrupo") : L("Enviar", { ator: contexto.atorNome });
      // "Tocar assim que chegar" só faz sentido com um áudio marcado.
      const tocar = this.element.querySelector("[data-tocar]");
      if (tocar) tocar.hidden = ![...this.element.querySelectorAll("[data-enviar][data-audio]")].some((c) => c.checked);
    };
    for (const caixa of this.element.querySelectorAll("[data-enviar]")) {
      caixa.addEventListener("change", () => {
        if (caixa.checked) this.#marcadas.add(caixa.dataset.enviar); else this.#marcadas.delete(caixa.dataset.enviar);
        acertar();
      });
    }
    this.element.querySelector("[name=recado]")?.addEventListener("input", acertar);
    this.element.querySelector("[name=grupo]")?.addEventListener("change", acertar);
    if (contexto.atorNome) acertar();
  }

  _onClose(opcoes) {
    super._onClose(opcoes);
    janelas.delete(this.mensagemId);
  }

  static async #abrirPonto() {
    const estado = estadoDe(this.mensagem);
    (await fromUuid(estado?.poiUuid ?? estado?.investigacaoUuid))?.sheet?.render(true);
  }

  static async #enviar() {
    const mensagem = this.mensagem;
    const estado = estadoDe(mensagem);
    const ator = game.actors.get(estado?.atorId);
    if (!ator || estado.etapa !== "mestre") return void this.close();
    const campo = (nome) => this.element.querySelector(`[name=${nome}]`);
    const grupo = Boolean(campo("grupo")?.checked);
    const tocar = Boolean(campo("tocar")?.checked);
    const fim = { ...estado, etapa: "fim" };
    let audio = "";
    if (estado.poiUuid) {
      const poi = await fromUuid(estado.poiUuid);
      const recado = campo("recado")?.value.trim();
      const dados = {};
      if (recado) {
        // O que o mestre escreveu agora fica no ponto, como mais uma descoberta da ferramenta.
        const id = foundry.utils.randomID();
        dados["system.leituras"] = [...poi.system.toObject().leituras, { id, ferramenta: estado.subtipo, texto: `<p>${esc(recado).replace(/\n/g, "<br>")}</p>`, imagem: "", audio: "" }];
        this.#marcadas.add(`f-${estado.subtipo}-${id}-texto`);
      }
      const previstas = dados["system.leituras"] ? { ...poi.system, leituras: dados["system.leituras"] } : poi.system;
      const pecas = pecasDaFerramenta(previstas, estado.subtipo).filter((p) => this.#marcadas.has(p.id));
      fim.pecas = pecas.map((p) => p.id);
      audio = pecas.find((p) => p.tipo === "audio")?.valor ?? "";
      await entregar(ator, poi, fim.pecas, grupo, dados);
    } else {
      fim.pontos = [...this.#marcadas];
      for (const uuid of fim.pontos) {
        const poi = await fromUuid(uuid);
        if (!poi) continue;
        const pecas = pecasDaFerramenta(poi.system, "laser");
        audio ||= pecas.find((p) => p.tipo === "audio")?.valor ?? "";
        await entregar(ator, poi, pecas.map((p) => p.id), grupo, poi.system.reveladoPorLaser ? {} : { "system.reveladoPorLaser": true });
      }
    }
    const whisper = grupo ? [] : mensagem.whisper;
    await mensagem.update({ content: await conteudo(fim), whisper, [`flags.${SYSTEM_ID}.${FLAG}`]: fim });
    if (audio && tocar) paraUsuarios(game.users.filter((u) => u.active && !u.isGM && (grupo || whisper.includes(u.id))).map((u) => u.id), "ferramentaTocar", { src: audio });
    await this.close();
  }
}

export function registrarFerramentaMestre() {
  registrarAcaoDeChat("ferramenta-abrir-mestre", async (_ator, dataset) => abrirJanela(dataset.mensagemId), { semAtor: true });
  registrarAcaoDeTodos("ferramentaTocar", ({ src }) => { if (janelaPrincipal()) tocarAqui(src); });
  Hooks.on("createChatMessage", (mensagem) => { if (janelaPrincipal()) abrirJanela(mensagem.id); });
  // Outro mestre respondeu, ou a mensagem foi apagada: esta janela não tem mais o que fazer.
  Hooks.on("updateChatMessage", (mensagem) => { if (estadoDe(mensagem)?.etapa === "fim") void janelas.get(mensagem.id)?.close(); });
  Hooks.on("deleteChatMessage", (mensagem) => void janelas.get(mensagem.id)?.close());
}

