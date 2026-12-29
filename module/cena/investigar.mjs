/**
 * INVESTIGAR no playtest Beta (Ações de Investigação) — três passos, um card só.
 *
 * 1. O jogador escolhe o ponto: o card lista as perícias do quadro (sem DT, sem
 *    contagem) com o dado dele em cada uma.
 * 2. Ele escolhe UMA (o Observador, duas: uma de cada vez). Ninguém rola: abre a janela do mestre com as linhas daquela
 *    perícia, já marcado o que o dado alcança. O mestre desmarca, inclui (até linha
 *    oculta), muda o estado das linhas e envia — e o card do jogador mostra.
 * 3. Observar (outra perícia, de novo pela janela do mestre, sem rolar e sem custo)
 *    OU Examinar (rola a perícia do passo 2; linhas com DT até o resultado; nada novo
 *    = perde 1 PD). Escolher um tira os dois botões, e a ação acaba.
 *
 * O estado vive na flag `investigar` da mensagem. Quem escreve é o mestre
 * (`comoMestre`): o card pode ter sido criado por ele ou pelo jogador.
 */
import { SYSTEM_ID, CUSTO_PD_EXAMINAR } from "../config.mjs";
import {
  periciasParaInvestigar, linhasParaOMestre, novasParaOPersonagem, escolherAprofundamento,
  periciasParaObservar, resolverExaminarBeta, infosAlcancaveis, blocoDaPericia, normalizarEstado,
  refazerExaminar, chaveInfo, etapaDepoisDoPassivo, periciasParaExaminar,
} from "./investigacao.mjs";
import {
  carregarPoi, gravarRevelacoes, editorDeTexto, recuperarPdAoDescobrir, idsRevelados,
} from "./acoes-investigacao.mjs";
import { pontoTrancado } from "./acesso-poi.mjs";
import { itensDaLinha } from "./itens-pista.mjs";
import { pistaEmHtml } from "./leituras.mjs";
import { rolarTeste, rotuloDePericia, renderizar } from "../dice/teste.mjs";
import { aplicarDano } from "../dice/falha-critica.mjs";
import { comoMestre, registrarAcaoDeMestre } from "../ui/socket.mjs";
import { registrarAcaoDeChat } from "../ui/chat.mjs";
import { tirarDoQuadro } from "../mesa/ligacao.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const FLAG = "investigar";
const RAIZ = "systems/ordem-paranormal-2e/templates";
const L = (chave, dados) => (dados ? game.i18n.format(`OP2.Investigar.${chave}`, dados) : game.i18n.localize(`OP2.Investigar.${chave}`));

const temPoder = (ator, automacao) => Boolean(ator?.items?.some((i) => i.type === "habilidade" && i.system.automacao === automacao));

const estadoDe = (mensagem) => normalizarEstado(mensagem?.getFlag(SYSTEM_ID, FLAG) ?? null);

/** "Percepção" e o tamanho do dado do personagem nela (o que ele "fala" ao mestre). */
function periciaComDado(ator, chave) {
  return { chave, rotulo: rotuloDePericia(chave), dado: ator.system.resolverChave?.(chave)?.valor ?? 0 };
}

/* ------------------------------------------------------------------ */
/* Card                                                                  */
/* ------------------------------------------------------------------ */

async function conteudo(estado) {
  const poi = await fromUuid(estado.poiUuid);
  const ator = game.actors.get(estado.atorId);
  const porId = new Map((poi?.system.informacoes ?? []).map((info) => [info.id, info]));
  // `novas` (gravado no envio): o que era novo para ele. O resto vem marcado "Já
  // descoberto" — não conta como informação nova. Card antigo, sem `novas`: tudo novo.
  const linhas = (ids, chave, novas = null) => (ids ?? []).map((id) => porId.get(id)).filter(Boolean).map((info) => {
    const itens = itensDaLinha(info);
    return {
      ...info, texto: pistaEmHtml(info), rotuloPericia: rotuloDePericia(chave), itens, itensUuids: itens.map((i) => i.uuid).join(","),
      jaSabia: Array.isArray(novas) && !novas.includes(info.id),
    };
  });
  // Os outros jogadores veem o card inteiro, menos o texto das linhas: no lugar, o aviso.
  const nome = ator?.name ?? "?";
  const provocacao = (novas, infos) => L((Array.isArray(novas) ? novas.length : (infos ?? []).length) ? "Provocacao" : "ProvocacaoNadaNovo", { ator: nome });
  const bloco = (b) => (b ? { ...b, infos: linhas(b.infos, b.pericia, b.novas), provocacao: provocacao(b.novas, b.infos) } : null);
  const etapa = estado.etapa;
  return renderizar(`${RAIZ}/chat/investigar.hbs`, {
    ...estado,
    poiNome: poi?.name ?? "?",
    atorNome: ator?.name ?? "?",
    descricaoBasica: estado.primeiraVez && poi?.system.descricaoBasica?.trim()
      ? await editorDeTexto().enrichHTML(poi.system.descricaoBasica, { relativeTo: poi }) : "",
    trancado: poi ? pontoTrancado(poi) : false,
    // O passo 2, com a segunda perícia de quem é Observador.
    passos: [bloco(estado.passivo), bloco(estado.segunda)].filter(Boolean),
    observar: bloco(estado.observar),
    // Examinar: a perícia do passo 2 — o Observador escolhe entre as duas que analisou.
    opcoesExaminar: periciasParaExaminar(estado).map((b) => ({ chave: b.pericia, rotulo: b.rotulo })),
    rotuloExaminar: rotuloDePericia(estado.examinar?.pericia ?? estado.periciaExaminada ?? estado.passivo?.pericia ?? ""),
    // Olhar Infalível: rolar de novo um dos dados, só no próprio teste de Examinar.
    temOlhar: temPoder(ator, "olharInfalivel"),
    ehSegunda: etapa === "segunda",
    examinar: estado.examinar ? {
      ...estado.examinar,
      infos: linhas(estado.examinar.infos, estado.examinar.pericia ?? estado.passivo?.pericia),
      provocacao: provocacao(null, estado.examinar.infos),
    } : null,
    periciasObservar: periciasParaObservar(estado),
    podeObservar: periciasParaObservar(estado).length > 0,
    ehPericia: etapa === "pericia",
    ehAprofundar: etapa === "aprofundar",
    ehObservar: etapa === "observar",
    ehExaminando: etapa === "examinando",
    ehFim: etapa === "fim" && !estado.semPericias,
    aguardandoMestre: ["mestre", "mestreSegunda", "mestreObservar"].includes(etapa),
    rotuloCusto: game.i18n.format("OP2.Investigacao.PerderPD", { custo: CUSTO_PD_EXAMINAR }),
  });
}

/** Grava o estado e redesenha o card. Só no mestre. */
async function salvar(mensagem, estado) {
  await mensagem.update({ content: await conteudo(estado), [`flags.${SYSTEM_ID}.${FLAG}`]: estado });
}

/**
 * Passo 1: o card com as perícias do ponto. É o botão "Investigar" do ponto na
 * janela de ações. Público: a mesa vê a descrição básica, as perícias e os dados (a
 * Prontidão de um aliado rerrola o Examinar daqui); só o TEXTO das linhas é de quem
 * achou — os outros veem "Parece que… descobriu alguma coisa" (`data-op2-segredo`).
 */
export async function iniciarInvestigacao(ator, poiUuid) {
  const poi = await carregarPoi(poiUuid);
  if (!poi) return null;
  const pericias = periciasParaInvestigar(poi.system.informacoes, pontoTrancado(poi)).map((c) => periciaComDado(ator, c));
  const primeiraVez = !ator.system.estado.poisInvestigados.has(poiUuid);
  if (primeiraVez) await gravarRevelacoes(ator, poiUuid, [], { investigado: true });
  const estado = {
    atorId: ator.id, poiUuid, primeiraVez, pericias,
    semPericias: pericias.length === 0,
    etapa: pericias.length ? "pericia" : "fim",
    observador: temPoder(ator, "observador"),
    passivo: null, segunda: null, observar: null, examinar: null,
  };
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: ator }),
    content: await conteudo(estado),
    flags: { [SYSTEM_ID]: { tipo: "investigacao", atorId: ator.id, [FLAG]: estado } },
  });
}

/* ------------------------------------------------------------------ */
/* Mestre                                                                */
/* ------------------------------------------------------------------ */

/** O jogador escolheu a perícia (passo 2 ou Observar): registra e abre a janela do mestre. */
async function escolherPericia({ mensagemId, pericia }) {
  const mensagem = game.messages.get(mensagemId);
  const estado = estadoDe(mensagem);
  const ator = game.actors.get(estado?.atorId);
  if (!estado || !ator) return;
  const modo = { pericia: "passivo", segunda: "segunda", observar: "observar" }[estado.etapa] ?? null;
  if (!modo) return;
  const validas = modo === "passivo" ? estado.pericias : periciasParaObservar(estado);
  const escolhida = validas.find((p) => p.chave === pericia);
  if (!escolhida) return;
  const novo = {
    ...estado,
    [modo]: blocoDaPericia(periciaComDado(ator, escolhida.chave)),
    etapa: { passivo: "mestre", segunda: "mestreSegunda", observar: "mestreObservar" }[modo],
  };
  await salvar(mensagem, novo);
  abrirJanelaDoMestre(mensagemId);
}

/** Observar ou Examinar (exclusivos); "desfazer" volta a escolha se o teste foi cancelado. */
async function escolherAprofundar({ mensagemId, escolha, pericia = null }) {
  const mensagem = game.messages.get(mensagemId);
  const estado = estadoDe(mensagem);
  if (!estado) return;
  if (escolha === "desfazer") {
    if (estado.etapa === "examinando" && !estado.examinar) await salvar(mensagem, { ...estado, etapa: "aprofundar", escolha: null });
    return;
  }
  // O Observador pode ficar com uma perícia só.
  if (escolha === "pularSegunda") {
    if (estado.etapa === "segunda") await salvar(mensagem, { ...estado, etapa: "aprofundar" });
    return;
  }
  const novo = escolherAprofundamento(estado, escolha);
  if (novo) await salvar(mensagem, { ...novo, periciaExaminada: pericia });
}

/** O resultado do Examinar, rolado no cliente do jogador. */
async function registrarExaminar({ mensagemId, examinar }) {
  const mensagem = game.messages.get(mensagemId);
  const estado = estadoDe(mensagem);
  const ator = game.actors.get(estado?.atorId);
  if (!estado || !ator || estado.etapa !== "examinando") return;
  const novas = novasParaOPersonagem(examinar.infos, idsRevelados(ator, estado.poiUuid));
  await gravarRevelacoes(ator, estado.poiUuid, novas);
  const pd = novas.length ? await recuperarPdAoDescobrir(ator) : null;
  await salvar(mensagem, { ...estado, examinar: { ...examinar, pdRecuperado: pd?.pd ? pd.texto : "" }, etapa: "fim" });
}

/**
 * A Prontidão rerrolou um dado do Examinar: refaz o que o novo total alcança (a partir
 * do que ele sabia antes) e acerta a ficha — grava o que passou a alcançar, desfaz o
 * que deixou de alcançar.
 */
async function prontidaoNoExaminar({ mensagemId, componentes, total, critico, falhaCritica, nota }) {
  const mensagem = game.messages.get(mensagemId);
  const estado = estadoDe(mensagem);
  const ator = game.actors.get(estado?.atorId);
  const ex = estado?.examinar;
  if (!ex || !ator || ex.pdPago) return;
  const poi = await fromUuid(estado.poiUuid);
  const quadro = infosAlcancaveis(poi?.system.informacoes ?? [], poi ? pontoTrancado(poi) : false);
  const { revelaveis, ganhar, perder } = refazerExaminar(quadro, ex.pericia ?? estado.passivo.pericia, total,
    ex.conhecidasAntes ?? [], ex.infos ?? [], { ignorarDT: critico });
  const tirar = new Set(perder.map((id) => chaveInfo(estado.poiUuid, id)));
  const lista = [...ator.system.estado.infosReveladas].filter((c) => !tirar.has(c));
  for (const id of ganhar) if (!lista.includes(chaveInfo(estado.poiUuid, id))) lista.push(chaveInfo(estado.poiUuid, id));
  await ator.update({ "system.estado.infosReveladas": lista });
  if (perder.length) tirarDoQuadro([{ uuid: estado.poiUuid, infos: perder }]);
  await salvar(mensagem, {
    ...estado,
    examinar: { ...ex, componentes, total, critico, falhaCritica, infos: revelaveis, notas: [...(ex.notas ?? []), nota] },
  });
}

async function marcarPdPago({ mensagemId }) {
  const mensagem = game.messages.get(mensagemId);
  const estado = estadoDe(mensagem);
  if (!estado?.examinar || estado.examinar.pdPago) return;
  await salvar(mensagem, { ...estado, examinar: { ...estado.examinar, pdPago: true } });
}

const janelas = new Map();

export function abrirJanelaDoMestre(mensagemId) {
  if (!game.user.isGM) return;
  let janela = janelas.get(mensagemId);
  if (!janela) {
    janela = new JanelaDoMestre(mensagemId);
    janelas.set(mensagemId, janela);
  }
  void janela.render({ force: true });
}

/**
 * A janela do mestre no passo 2 e no Observar: as linhas da perícia escolhida. Vem
 * marcado o que o livro manda narrar (DT até o dado, visível, fora da tranca); o
 * mestre ajusta, inclusive enviando linha oculta, e muda o estado de cada uma.
 */
class JanelaDoMestre extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["op2", "op2-invm-janela"],
    window: { title: "OP2.Investigar.Mestre.Titulo", icon: "fa-solid fa-user-secret", resizable: true },
    position: { width: 560, height: "auto" },
    actions: { alternarOculta: JanelaDoMestre.#alternarOculta, enviar: JanelaDoMestre.#enviar },
  };

  static PARTS = { corpo: { template: `${RAIZ}/cena/investigar-mestre.hbs` } };

  /** O que vai ser enviado. Nasce do padrão e sobrevive aos redesenhos. */
  #marcadas = null;

  constructor(mensagemId) {
    super({ id: `op2-investigar-mestre-${mensagemId}` });
    this.mensagemId = mensagemId;
  }

  get mensagem() { return game.messages.get(this.mensagemId); }

  /** "passivo", "segunda" (Observador) ou "observar", pela etapa do card. */
  get modo() {
    const estado = estadoDe(this.mensagem);
    if (estado?.observar || ["mestreObservar", "observar"].includes(estado?.etapa)) return "observar";
    if (estado?.segunda) return "segunda";
    return "passivo";
  }

  async _prepareContext() {
    const estado = estadoDe(this.mensagem);
    const ator = game.actors.get(estado?.atorId);
    const poi = estado ? await fromUuid(estado.poiUuid) : null;
    const bloco = estado?.[this.modo];
    if (!estado || !ator || !poi || !bloco) return { temLinhas: false, grupos: [], enviado: true, cabecalho: "" };
    const linhas = linhasParaOMestre(poi.system.informacoes, bloco.pericia, bloco.dado, idsRevelados(ator, poi.uuid), pontoTrancado(poi));
    this.#marcadas ??= new Set(linhas.filter((l) => l.marcada).map((l) => l.id));
    const editor = editorDeTexto();
    const comTexto = await Promise.all(linhas.map(async (l) => ({
      ...l, texto: await editor.enrichHTML(pistaEmHtml(l), { relativeTo: poi }), marcada: this.#marcadas.has(l.id),
    })));
    return {
      atorImg: ator.img,
      modoRotulo: L({ passivo: "Mestre.ModoPassivo", segunda: "Mestre.ModoSegunda", observar: "Mestre.ModoObservar" }[this.modo]),
      cabecalho: L("Mestre.Cabecalho", { ator: ator.name, poi: poi.name, pericia: bloco.rotulo, dado: bloco.dado }),
      descricaoContextual: poi.system.descricaoContextual?.trim()
        ? await editor.enrichHTML(poi.system.descricaoContextual, { relativeTo: poi }) : "",
      temLinhas: linhas.length > 0,
      grupos: [
        { titulo: L("Mestre.Alcanca", { dado: bloco.dado }), linhas: comTexto.filter((l) => l.alcanca) },
        { titulo: L("Mestre.Acima", { dado: bloco.dado }), linhas: comTexto.filter((l) => !l.alcanca) },
      ],
      enviado: bloco.enviado,
      contagem: L("Mestre.Marcadas", { n: this.#marcadas.size }),
      rotuloEnviar: L(this.#marcadas.size ? "Mestre.Enviar" : "Mestre.EnviarNada", { ator: ator.name }),
    };
  }

  _onRender(contexto, opcoes) {
    super._onRender(contexto, opcoes);
    for (const caixa of this.element.querySelectorAll("[data-enviar]")) {
      caixa.addEventListener("change", () => {
        if (caixa.checked) this.#marcadas.add(caixa.dataset.enviar);
        else this.#marcadas.delete(caixa.dataset.enviar);
        caixa.closest(".op2-invm__linha")?.classList.toggle("marcada", caixa.checked);
        this.render();
      });
    }
  }

  _onClose(opcoes) {
    super._onClose(opcoes);
    janelas.delete(this.mensagemId);
  }

  /** Oculta ↔ descobrível, direto no ponto. Revelar já marca para enviar. */
  static async #alternarOculta(_evento, alvo) {
    const estado = estadoDe(this.mensagem);
    const poi = await fromUuid(estado?.poiUuid);
    if (!poi) return;
    const id = alvo.dataset.id;
    let agoraOculta = false;
    const informacoes = poi.system.informacoes.map((info) => {
      if (info.id !== id) return info;
      agoraOculta = !info.oculta;
      return { ...info, oculta: agoraOculta, aberta: agoraOculta ? false : info.aberta };
    });
    await poi.update({ "system.informacoes": informacoes });
    if (agoraOculta) this.#marcadas?.delete(id);
    else this.#marcadas?.add(id);
    this.render();
  }

  static async #enviar() {
    const mensagem = this.mensagem;
    const estado = estadoDe(mensagem);
    const ator = game.actors.get(estado?.atorId);
    const bloco = estado?.[this.modo];
    if (!ator || !bloco || bloco.enviado) return;
    const poi = await fromUuid(estado.poiUuid);
    // Na ordem do quadro (DT crescente), como a janela mostra.
    const ordem = linhasParaOMestre(poi?.system.informacoes ?? [], bloco.pericia, bloco.dado).map((l) => l.id);
    const enviadas = ordem.filter((id) => this.#marcadas.has(id));
    const novas = novasParaOPersonagem(enviadas, idsRevelados(ator, estado.poiUuid));
    await gravarRevelacoes(ator, estado.poiUuid, novas, { investigado: true });
    const pd = novas.length ? await recuperarPdAoDescobrir(ator) : null;
    const modo = this.modo;
    await salvar(mensagem, {
      ...estado,
      [modo]: { ...bloco, infos: enviadas, novas, enviado: true, pdRecuperado: pd?.pd ? pd.texto : "" },
      etapa: { passivo: etapaDepoisDoPassivo(estado), segunda: "aprofundar", observar: "fim" }[modo],
    });
    await this.close();
  }
}

/* ------------------------------------------------------------------ */
/* Botões do card                                                        */
/* ------------------------------------------------------------------ */

function podeAgir(ator) {
  if (game.user.isGM || ator.isOwner) return true;
  ui.notifications.warn(game.i18n.localize("OP2.Aviso.SemPermissao"));
  return false;
}

/** Regra de ouro: o que mudou o teste (passo, dado extra, bônus) aparece no card, com o motivo. */
const motivosDoTeste = (roll) => (roll.options.ajustes ?? []).map((a) => a.texto
  ?? (a.tipo === "instinto" ? game.i18n.format("OP2.Poder.InstintoNota", { habilidade: a.habilidade }) : null)
  ?? (a.tipo === "ajuda" ? game.i18n.format("OP2.Poder.AjudaNota", { passos: a.passos, nome: a.de }) : null)).filter(Boolean);

/** Examinar: rola aqui, no cliente de quem investiga, e o mestre registra. */
async function examinarDoCard(ator, mensagemId, pericia = null) {
  const mensagem = game.messages.get(mensagemId);
  const estado = estadoDe(mensagem);
  if (estado?.etapa !== "aprofundar" || !estado.passivo) return;
  const chave = periciasParaExaminar(estado).find((b) => b.pericia === pericia)?.pericia ?? estado.passivo.pericia;
  await comoMestre("op2InvestigarAprofundar", { mensagemId, escolha: "examinar", pericia: chave });
  const roll = await rolarTeste(ator, {
    chavePericia: chave, semDT: true, semCard: true, tipoDeTeste: "examinar",
    contexto: `${game.i18n.localize("OP2.Investigacao.Examinar")} — ${rotuloDePericia(chave)}`,
  });
  if (!roll) return void comoMestre("op2InvestigarAprofundar", { mensagemId, escolha: "desfazer" });
  const poi = await fromUuid(estado.poiUuid);
  const quadro = infosAlcancaveis(poi?.system.informacoes ?? [], poi ? pontoTrancado(poi) : false);
  const conhecidasAntes = [...idsRevelados(ator, estado.poiUuid)];
  const { revelaveis } = resolverExaminarBeta(quadro, chave, roll.total, new Set(conhecidasAntes), { ignorarDT: roll.critico });
  await comoMestre("op2InvestigarExaminado", {
    mensagemId,
    examinar: {
      pericia: chave,
      componentes: JSON.parse(JSON.stringify(roll.dados)), total: roll.total,
      critico: roll.critico, falhaCritica: roll.falhaCritica, infos: revelaveis, pdPago: false,
      conhecidasAntes, notas: [], motivos: motivosDoTeste(roll),
    },
  });
}

export function registrarInvestigar() {
  registrarAcaoDeMestre("op2InvestigarPericia", escolherPericia);
  registrarAcaoDeMestre("op2InvestigarAprofundar", escolherAprofundar);
  registrarAcaoDeMestre("op2InvestigarExaminado", registrarExaminar);
  registrarAcaoDeMestre("op2InvestigarPdPago", marcarPdPago);
  registrarAcaoDeMestre("op2InvestigarProntidao", prontidaoNoExaminar);

  registrarAcaoDeChat("investigar-pericia", async (ator, dataset) => {
    if (!podeAgir(ator)) return;
    await comoMestre("op2InvestigarPericia", { mensagemId: dataset.mensagemId, pericia: dataset.pericia });
  });
  registrarAcaoDeChat("investigar-observar", async (ator, dataset) => {
    if (!podeAgir(ator)) return;
    await comoMestre("op2InvestigarAprofundar", { mensagemId: dataset.mensagemId, escolha: "observar" });
  });
  registrarAcaoDeChat("investigar-examinar", async (ator, dataset) => {
    if (!podeAgir(ator)) return;
    await examinarDoCard(ator, dataset.mensagemId, dataset.pericia ?? null);
  });
  registrarAcaoDeChat("investigar-pular-segunda", async (ator, dataset) => {
    if (!podeAgir(ator)) return;
    await comoMestre("op2InvestigarAprofundar", { mensagemId: dataset.mensagemId, escolha: "pularSegunda" });
  });
  // Rolar de novo um dado do Examinar: a Prontidão (de qualquer um que a tenha) ou o
  // Olhar Infalível (só de quem está examinando).
  const rolarDeNovo = async (ator, dataset, qual) => {
    const estado = estadoDe(game.messages.get(dataset.mensagemId));
    const ex = estado?.examinar;
    if (!ex || ex.pdPago) return;
    const poderes = await import("./poderes.mjs");
    const r = await poderes[qual](ex.componentes, ex.total, ator, dataset.mensagemId);
    if (!r) return;
    await comoMestre("op2InvestigarProntidao", {
      mensagemId: dataset.mensagemId, componentes: r.dados, total: r.total,
      critico: r.critico, falhaCritica: r.falhaCritica, nota: r.nota,
    });
  };
  registrarAcaoDeChat("investigar-prontidao", (ator, dataset) => rolarDeNovo(ator, dataset, "prontidaoNosDados"));
  registrarAcaoDeChat("investigar-olhar", async (ator, dataset) => {
    if (podeAgir(ator)) await rolarDeNovo(ator, dataset, "olharInfalivelNosDados");
  });
  registrarAcaoDeChat("investigar-abrir-mestre", async (_ator, dataset) => abrirJanelaDoMestre(dataset.mensagemId));
  // Nada novo no Examinar: perde 1 PD. Um clique só — o botão some depois de pago.
  registrarAcaoDeChat("investigar-pagar-pd", async (ator, dataset) => {
    if (!podeAgir(ator)) return;
    const estado = estadoDe(game.messages.get(dataset.mensagemId));
    if (!estado?.examinar || estado.examinar.pdPago) return;
    await aplicarDano(ator, CUSTO_PD_EXAMINAR, "pd");
    await comoMestre("op2InvestigarPdPago", { mensagemId: dataset.mensagemId });
    ui.notifications.info(game.i18n.format("OP2.Investigacao.PDPago", { ator: ator.name, custo: CUSTO_PD_EXAMINAR }));
  });
}
