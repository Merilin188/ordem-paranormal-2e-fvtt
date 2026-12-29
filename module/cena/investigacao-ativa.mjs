/**
 * Investigação: quais estão em jogo agora, qual cada usuário está vendo, e as
 * operações de vincular/desvincular participantes, POIs e desafios (spec §5.1).
 *
 * Investigação é Actor, com ficha própria — a ficha e o painel flutuante chamam
 * as mesmas funções daqui, para não duplicar a regra de "não repete UUID" em dois
 * lugares. Nada aqui toca Scene, token ou canvas: uma investigação não depende de
 * qual mapa está em tela.
 *
 * O grupo pode se dividir em mais de uma investigação ao mesmo tempo (achado em
 * uso real) — por isso "em jogo" (`investigacoesAtivasUuids`, setting de mundo, o
 * mestre decide quais existem-mas-não-estão-em-jogo-ainda) é diferente de "o que
 * este usuário está vendo agora" (`investigacaoVisualizandoUuid`, setting de
 * cliente — cada jogador navega entre as suas próprias, o mestre entre todas).
 */
import { SYSTEM_ID } from "../config.mjs";
import { lerConfig } from "../settings/register.mjs";
import { souOMestre } from "../ui/janelas.mjs";
import { ordenarCenas } from "./arquivo-cenas.mjs";

export const estaArquivada = (investigacao) => Boolean(investigacao?.getFlag?.(SYSTEM_ID, "arquivada"));

/** @returns {Actor[]} todas as investigações do mundo: em jogo, as próximas e, no fim, as arquivadas. */
export function todasInvestigacoes() {
  const uuids = lerConfig("investigacoesAtivasUuids") ?? [];
  return ordenarCenas(game.actors.filter((a) => a.type === "investigacao")
    .map((doc) => ({ doc, nome: doc.name, emJogo: uuids.includes(doc.uuid), arquivada: estaArquivada(doc) }))).map((c) => c.doc);
}

/** Arquiva (e tira de jogo) ou traz de volta. Só o mestre. */
export async function alternarArquivada(investigacao) {
  if (!game.user.isGM || !investigacao) return;
  const arquivar = !estaArquivada(investigacao);
  // Arquivou a que estava vendo: o painel passa para a próxima cena.
  if (arquivar) arquivadaAberta = null;
  if (arquivar && estaAtiva(investigacao)) await alternarAtiva(investigacao);
  await investigacao.setFlag(SYSTEM_ID, "arquivada", arquivar);
}

/**
 * Migração pontual: em mundos anteriores ao "em jogo", toda investigação era visível a quem participava. Só roda se a
 * lista NUNCA foi gravada: vazia é escolha do mestre (nada em jogo), e tratá-la como mundo antigo punha todas as cenas
 * em jogo a cada recarga, à vista dos jogadores. Mundo sem investigação grava a lista vazia e fica resolvido.
 */
export async function migrarInvestigacoesAtivas() {
  if (!souOMestre()) return;
  const chave = `${SYSTEM_ID}.investigacoesAtivasUuids`;
  if (game.settings.storage.get("world").some((s) => s.key === chave)) return;
  await game.settings.set(SYSTEM_ID, "investigacoesAtivasUuids", todasInvestigacoes().filter((i) => !estaArquivada(i)).map((i) => i.uuid));
}

/** @returns {Actor[]} as marcadas "em jogo" pelo mestre — todas, ativas ou não, seguem em `todasInvestigacoes()`. */
export function investigacoesAtivas() {
  return lerConfig("investigacoesAtivasUuids")
    .map((uuid) => fromUuidSync(uuid)).filter((a) => a?.type === "investigacao" && !estaArquivada(a));
}

/** Em jogo agora? Arquivada nunca está, mesmo que o uuid dela tenha sobrado na lista. */
export function estaAtiva(investigacao) {
  return lerConfig("investigacoesAtivasUuids").includes(investigacao.uuid) && !estaArquivada(investigacao);
}

/** O personagem deste usuário está na cena, e à vista? A mesma régua do painel e do Quadro Mental. */
export function participaDe(investigacao, usuario = game.user) {
  const uuid = usuario.character?.uuid;
  return Boolean(uuid) && investigacao.system.participantes.includes(uuid) && !investigacao.system.participantesOcultos.includes(uuid);
}

/** Liga/desliga uma investigação como "em jogo" — controla o que os jogadores podem navegar. */
export async function alternarAtiva(investigacao) {
  // Sem os uuids de investigações apagadas: o setting crescia sem parar (achado num
  // mundo de teste com centenas de entradas mortas).
  const uuids = lerConfig("investigacoesAtivasUuids").filter((uuid) => fromUuidSync(uuid)?.type === "investigacao");
  const entrar = !estaAtiva(investigacao);
  const novo = [...uuids.filter((uuid) => uuid !== investigacao.uuid), ...(entrar ? [investigacao.uuid] : [])];
  // Pôr em jogo tira do arquivo.
  if (entrar && estaArquivada(investigacao)) await investigacao.setFlag(SYSTEM_ID, "arquivada", false);
  await game.settings.set(SYSTEM_ID, "investigacoesAtivasUuids", novo);
}

/**
 * O que o usuário atual pode navegar no painel: o mestre prepara e acompanha
 * qualquer uma (`todasInvestigacoes()`), sem precisar que esteja "em jogo" ainda;
 * o jogador só vê as em-jogo onde o personagem dele participa e não está oculto.
 */
export function investigacoesVisiveis() {
  if (game.user.isGM) return todasInvestigacoes();
  return investigacoesAtivas().filter((investigacao) => participaDe(investigacao));
}

/**
 * As investigações das Ações de investigação: só as "em jogo" — também para o mestre,
 * que no painel navega por todas (inclusive as que ainda prepara). Mostrar uma cena
 * fora de jogo nas Ações deixava agir nela (achado em uso real). O jogador já só vê as
 * em jogo em que participa.
 */
export function investigacoesDasAcoes() {
  return game.user.isGM ? investigacoesAtivas() : investigacoesVisiveis();
}

/** A arquivada que o mestre abriu de propósito nesta sessão: só ela pode ser a mostrada. */
let arquivadaAberta = null;

/** @returns {Actor|null} a investigação que o usuário atual está vendo agora no painel. */
export function investigacaoAtiva() {
  const visiveis = investigacoesVisiveis();
  const uuid = lerConfig("investigacaoVisualizandoUuid");
  const escolhida = visiveis.find((investigacao) => investigacao.uuid === uuid);
  if (escolhida && estaArquivada(escolhida) && escolhida.uuid !== arquivadaAberta) return visiveis[0] ?? null;
  return escolhida ?? visiveis[0] ?? null;
}

/** Define qual investigação O USUÁRIO ATUAL está vendo — ponteiro de cliente, não de mundo. */
export async function definirInvestigacaoAtiva(uuid) {
  arquivadaAberta = uuid ?? null;
  await game.settings.set(SYSTEM_ID, "investigacaoVisualizandoUuid", uuid ?? "");
}

/** @returns {Promise<Actor>} a nova investigação, já em jogo e selecionada para quem criou. */
export async function criarInvestigacao(nome) {
  const ator = await Actor.create({
    name: nome || game.i18n.localize("OP2.Investigacao.NovaPadrao"),
    type: "investigacao",
  });
  await alternarAtiva(ator);
  await definirInvestigacaoAtiva(ator.uuid);
  return ator;
}

/** Participar não depende de token em Scene nenhuma — é um roster explícito. */
export async function adicionarParticipante(investigacao, atorUuid) {
  const participantes = investigacao.system.participantes;
  if (participantes.includes(atorUuid)) return;
  await investigacao.update({ "system.participantes": [...participantes, atorUuid] });
}

/**
 * Tira o ator do roster e de tudo que aponta para ele (ordem, ocultos, já agiu). O
 * uuid gravado pode não ser o mesmo que a linha mostra (ator de token gravado por um
 * caminho, resolvido por outro): sai tudo que resolve para o mesmo ator.
 */
export async function removerParticipante(investigacao, atorUuid) {
  const mesmo = (uuid) => uuid === atorUuid || globalThis.fromUuidSync?.(uuid)?.uuid === atorUuid;
  const sem = (lista) => (lista ?? []).filter((uuid) => !mesmo(uuid));
  const s = investigacao.system;
  await investigacao.update({
    "system.participantes": sem(s.participantes),
    "system.ordemParticipantes": sem(s.ordemParticipantes),
    "system.participantesOcultos": sem(s.participantesOcultos),
    "system.jaAgiram": sem(s.jaAgiram),
  });
}

export async function definirOrdemParticipantes(investigacao, ordem) {
  await investigacao.update({ "system.ordemParticipantes": ordem });
}

/**
 * Sobe (`-1`) ou desce (`+1`) um UUID dentro de uma lista — pura, sem Foundry, pra
 * dar pra testar offline. Uma lista só, com personagens e NPCs misturados: a mesa
 * decide a ordem inteira. (A spec §5.2 sugere NPCs por último; prender o grupo de
 * NPCs no fim deixava a linha deles imóvel na prática — decisão de mesa, não do
 * sistema.)
 * @returns {string[]} nova ordem, ou a mesma se o UUID não estiver na lista ou já
 *   estiver na ponta pra onde `direcao` aponta.
 */
export function ordemAposMover(ordemAtual, uuid, direcao) {
  const ordem = [...ordemAtual];
  const indice = ordem.indexOf(uuid);
  const novoIndice = indice + direcao;
  if (indice === -1 || novoIndice < 0 || novoIndice >= ordem.length) return ordem;
  [ordem[indice], ordem[novoIndice]] = [ordem[novoIndice], ordem[indice]];
  return ordem;
}

/**
 * Alternativa ao drag-and-drop, mais fácil de acertar numa lista curta (achado em
 * uso real: mestre errando o alvo do drop). `ordem` é a ordem de EXIBIÇÃO da lista
 * inteira (roster + `ordemParticipantes` gravada, com quem entrou de novo no fim),
 * não o campo cru: esse começa vazio até o primeiro movimento, e aí mover a
 * primeira linha nunca acharia o UUID nele.
 */
export async function moverParticipante(investigacao, ordem, atorUuid, direcao) {
  await definirOrdemParticipantes(investigacao, ordemAposMover(ordem, atorUuid, direcao));
}

/**
 * Preparo antecipado (spec: mestre monta a investigação antes da mesa) não deveria
 * revelar na hora — `campo` é "pois" | "desafios" | "participantes", cada um com sua
 * própria lista `<campo>Ocultos` de UUIDs escondidos dos jogadores.
 */
export async function alternarOculto(investigacao, campo, uuid) {
  const chave = `${campo}Ocultos`;
  const ocultos = investigacao.system[chave];
  const novo = ocultos.includes(uuid)
    ? ocultos.filter((u) => u !== uuid)
    : [...ocultos, uuid];
  await investigacao.update({ [`system.${chave}`]: novo });
  // O mestre acabou de mostrar um ponto ao grupo: o Quadro Mental pergunta se ele entra lá também.
  if (campo === "pois" && !novo.includes(uuid)) Hooks.callAll("op2.pontoMostrado", investigacao, uuid);
}

/**
 * Controle manual de quem já agiu na rodada corrente (spec §5.2 não automatiza
 * turnos). `avancarRodada()` zera a lista a cada rodada nova.
 */
export async function alternarJaAgiu(investigacao, atorUuid) {
  const jaAgiram = investigacao.system.jaAgiram;
  const novo = jaAgiram.includes(atorUuid)
    ? jaAgiram.filter((uuid) => uuid !== atorUuid)
    : [...jaAgiram, atorUuid];
  await investigacao.update({ "system.jaAgiram": novo });
}

/**
 * Vincula um ponto à investigação. Entra OCULTO por padrão: o mestre prepara a cena
 * inteira antes da mesa e revela cada ponto quando o grupo chega nele — vinculado
 * visível, os jogadores viam a lista completa do porão de cara (achado em uso real).
 */
export async function vincularPoi(investigacao, poiUuid, { oculto = true } = {}) {
  const pois = investigacao.system.pois;
  if (pois.includes(poiUuid)) return;
  const ocultos = investigacao.system.poisOcultos;
  await investigacao.update({
    "system.pois": [...pois, poiUuid],
    ...(oculto && !ocultos.includes(poiUuid) ? { "system.poisOcultos": [...ocultos, poiUuid] } : {}),
  });
  // Os desafios do ponto vão junto: a porta do Depósito A entra com o Depósito A.
  const poi = fromUuidSync(poiUuid);
  for (const desafioUuid of poi?.system?.desafios ?? []) {
    await vincularDesafio(investigacao, desafioUuid, { oculto });
  }
}

/** Liga um desafio de acesso a um ponto de interesse (cadastro do ponto). */
export async function vincularDesafioAoPonto(poi, desafioUuid) {
  const atuais = poi.system.desafios;
  if (atuais.includes(desafioUuid)) return;
  await poi.update({ "system.desafios": [...atuais, desafioUuid] });
}

export async function removerDesafioDoPonto(poi, desafioUuid) {
  await poi.update({ "system.desafios": poi.system.desafios.filter((uuid) => uuid !== desafioUuid) });
}

/* -- eventos com roteiro próprio ------------------------------------------- */

export async function vincularEvento(investigacao, eventoUuid) {
  const eventos = investigacao.system.eventos;
  if (eventos.includes(eventoUuid)) return;
  await investigacao.update({ "system.eventos": [...eventos, eventoUuid] });
}

export async function removerEvento(investigacao, eventoUuid) {
  await investigacao.update({ "system.eventos": investigacao.system.eventos.filter((uuid) => uuid !== eventoUuid) });
}

/** Os Itens de evento vinculados, na ordem em que foram vinculados. */
export function eventosDaInvestigacao(investigacao) {
  return (investigacao?.system.eventos ?? []).map((uuid) => fromUuidSync(uuid))
    .filter((evento) => evento?.type === "evento");
}

/**
 * Puxa o gatilho: a rodada da cena de agora vira a rodada 0 DO EVENTO. É o mestre
 * quem decide que aconteceu — o sistema não adivinha que o grupo achou o Ídolo.
 */
export async function dispararEvento(evento, rodadaDaCena) {
  await evento.update({ "system.disparado": true, "system.rodadaInicial": rodadaDaCena });
}

/** Volta o evento para antes do gatilho (o mestre disparou cedo demais). */
export async function reiniciarEvento(evento) {
  await evento.update({ "system.disparado": false, "system.rodadaInicial": -1 });
}

/** O ponto (da investigação) a que um desafio pertence, se houver. */
export function pontoDoDesafio(investigacao, desafioUuid) {
  for (const poiUuid of investigacao?.system.pois ?? []) {
    const poi = fromUuidSync(poiUuid);
    if (poi?.system?.desafios?.includes(desafioUuid)) return poi;
  }
  return null;
}

export async function removerPoi(investigacao, poiUuid) {
  await investigacao.update({ "system.pois": investigacao.system.pois.filter((uuid) => uuid !== poiUuid) });
}

export async function vincularDesafio(investigacao, desafioUuid, { oculto = true } = {}) {
  const desafios = investigacao.system.desafios;
  if (desafios.includes(desafioUuid)) return;
  const ocultos = investigacao.system.desafiosOcultos;
  await investigacao.update({
    "system.desafios": [...desafios, desafioUuid],
    ...(oculto && !ocultos.includes(desafioUuid) ? { "system.desafiosOcultos": [...ocultos, desafioUuid] } : {}),
  });
}

export async function removerDesafio(investigacao, desafioUuid) {
  await investigacao.update({ "system.desafios": investigacao.system.desafios.filter((uuid) => uuid !== desafioUuid) });
}
