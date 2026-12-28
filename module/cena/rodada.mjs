/**
 * Rodadas e sobrecarga mental (spec §5.2/§7.6).
 *
 * Não usamos o Combat do core: sem iniciativa rolada, a ordem é decidida pela mesa
 * e os NPCs agem por último. O contador mora no Actor da investigação (não em
 * Scene: uma investigação pode atravessar vários mapas, e o contador precisa
 * sobreviver à troca) e alimenta a sobrecarga — a pressão que faz os jogadores
 * decidirem quando parar de investigar. Nem toda investigação usa: o mestre liga e
 * desliga na ficha.
 */
import { SYSTEM_ID } from "../config.mjs";
import { danoSobrecarga } from "./investigacao.mjs";
import { personagensDaCenaAtiva } from "./encerrar-investigacao.mjs";
import { investigacaoAtiva, eventosDaInvestigacao } from "./investigacao-ativa.mjs";
import { linhaDaRodada } from "./eventos.mjs";
import { renderizar } from "../dice/teste.mjs";
import { aplicarDano } from "../dice/falha-critica.mjs";
import { pedirTesteDeFadiga } from "./acoes-desafio.mjs";
import { comoMestre, registrarAcaoDeMestre } from "../ui/socket.mjs";

export function rodadaAtual(investigacao = investigacaoAtiva()) {
  return investigacao?.system.rodada ?? 0;
}

/** Sobrecarga configurada na investigação — o schema já traz a tabela de referência. */
export function sobrecargaDaCena(investigacao = investigacaoAtiva()) {
  return investigacao?.system.sobrecarga ?? { ativa: false, tabela: [] };
}

export async function definirSobrecarga(sobrecarga, investigacao = investigacaoAtiva()) {
  await investigacao?.update({ "system.sobrecarga": sobrecarga });
}

/* -- rodada desfeita: quem já sofreu o dano dela não sofre de novo ---------- */

/** Guarda quem já sofreu a sobrecarga da rodada desfeita. Pura. */
export function guardarDesfeita(desfeitas, rodada, sofreram) {
  const resto = (desfeitas ?? []).filter((d) => d.rodada !== rodada);
  return Object.keys(sofreram ?? {}).length ? [...resto, { rodada, sofreram }] : resto;
}

/** Ao encerrar a mesma rodada outra vez: quem já sofreu e o que sobra guardado. Pura. */
export function retomarDesfeita(desfeitas, rodada) {
  return {
    sofreram: (desfeitas ?? []).find((d) => d.rodada === rodada)?.sofreram ?? {},
    resto: (desfeitas ?? []).filter((d) => d.rodada !== rodada),
  };
}

/** O card de fim de rodada que ainda vale (o último dela que não foi desfeito). */
function cardDaRodada(investigacao, encerrada) {
  return game.messages.contents.findLast((m) => {
    const f = m.flags?.[SYSTEM_ID];
    return f?.tipo === "rodada" && f.investigacaoUuid === investigacao.uuid && f.encerrada === encerrada && !f.desfeita;
  }) ?? null;
}

/**
 * Volta uma rodada (só o mestre): clique errado, ou a mesa refaz a rodada. Não mexe nos
 * PD. Os botões de dano do card desfeito travam, e quem já sofreu fica marcado para não
 * sofrer duas vezes quando a rodada for encerrada de novo.
 */
export async function voltarRodada(investigacao = investigacaoAtiva()) {
  if (!game.user.isGM || !investigacao) return null;
  const atual = rodadaAtual(investigacao);
  if (atual < 1) return null;
  const nova = atual - 1;

  const card = cardDaRodada(investigacao, nova);
  const sofreram = card?.getFlag(SYSTEM_ID, "sofreram") ?? {};
  const antes = investigacao.getFlag(SYSTEM_ID, "rodadaAnterior");
  await investigacao.update({
    "system.rodada": nova,
    "system.jaAgiram": antes?.rodada === nova ? antes.jaAgiram : [],
    [`flags.${SYSTEM_ID}.desfeitas`]: guardarDesfeita(investigacao.getFlag(SYSTEM_ID, "desfeitas"), nova, sofreram),
  });
  await card?.setFlag(SYSTEM_ID, "desfeita", true);

  const nomes = Object.entries(sofreram).map(([id, total]) => `${game.actors.get(id)?.name ?? "?"} (${total})`);
  await ChatMessage.create({
    content: await renderizar("systems/ordem-paranormal-2e/templates/chat/rodada-desfeita.hbs", { nova, desfeita: atual, sofreram: nomes.join(", ") }),
    flags: { [SYSTEM_ID]: { tipo: "rodada-desfeita", rodada: nova } },
  });
  return nova;
}

/**
 * Encerra a rodada atual e anuncia a próxima. A sobrecarga pega no fim da rodada
 * (spec §7.6): ao encerrar a rodada N, aplica o dano da linha N da tabela — com um
 * botão por personagem, porque cada jogador rola o seu.
 */
export async function avancarRodada(investigacao = investigacaoAtiva()) {
  if (!investigacao) {
    ui.notifications.warn(game.i18n.localize("OP2.Painel.SemInvestigacao"));
    return null;
  }

  const encerrada = rodadaAtual(investigacao);
  const nova = encerrada + 1;
  // "Já agiu" é controle manual por rodada (spec §5.2 não automatiza turnos) —
  // zera a cada rodada nova.
  const { sofreram, resto } = retomarDesfeita(investigacao.getFlag(SYSTEM_ID, "desfeitas"), encerrada);
  await investigacao.update({
    "system.rodada": nova,
    "system.jaAgiram": [],
    [`flags.${SYSTEM_ID}.rodadaAnterior`]: { rodada: encerrada, jaAgiram: [...investigacao.system.jaAgiram] },
    [`flags.${SYSTEM_ID}.desfeitas`]: resto,
  });

  const sobrecarga = sobrecargaDaCena(investigacao);
  const dano = sobrecarga.ativa && encerrada >= 1 ? danoSobrecarga(sobrecarga.tabela, encerrada) : "0";

  // Fim de rodada também é quando quem está Sustentando (spec §7.5) testa de novo,
  // com a fadiga acumulada. Roda para todo mundo na cena, não só o dono do painel.
  if (encerrada >= 1) {
    for (const personagem of personagensDaCenaAtiva(investigacao)) {
      // O dono decide: a caixa mostra a DT e os dados já reduzidos e oferece
      // continuar (rola) ou soltar.
      if (personagem.system.estado.sustentando?.ativo) pedirTesteDeFadiga(personagem);
    }
  }

  // Os eventos disparados: cada um conta as próprias rodadas a partir do gatilho, e o
  // que cair nesta rodada da cena entra no mesmo card (achado em uso real: a maldição
  // do Ato I só começa quando o grupo acha o Ídolo, não na rodada 0 da cena).
  const eventos = [];
  for (const item of eventosDaInvestigacao(investigacao)) {
    const linha = linhaDaRodada(item.system, nova);
    if (!linha || !(linha.narracao?.trim() || linha.efeito?.trim())) continue;
    eventos.push({
      nome: item.name,
      rodadaDoEvento: linha.rodada,
      narracao: await editorDeTexto().enrichHTML(linha.narracao ?? "", { relativeTo: item }),
      efeito: await editorDeTexto().enrichHTML(linha.efeito ?? "", { relativeTo: item }),
    });
  }

  // O botão diz o que vai acontecer ao clicar: "rolar 1d4" ou "1 PD" fixo.
  const danoRola = /d/i.test(dano);
  const conteudo = await renderizar("systems/ordem-paranormal-2e/templates/chat/rodada.hbs", {
    nova,
    encerrada,
    eventos,
    dano,
    danoRola,
    danoRotulo: danoRola
      ? game.i18n.format("OP2.Rodada.RolarDano", { dano })
      : game.i18n.format("OP2.Rodada.DanoFixo", { dano }),
    temDano: dano !== "0",
    personagens: personagensDaCenaAtiva(investigacao).map((a) => ({ id: a.id, nome: a.name })),
  });
  await ChatMessage.create({
    content: conteudo,
    flags: { [SYSTEM_ID]: { tipo: "rodada", rodada: nova, encerrada, investigacaoUuid: investigacao.uuid, sofreram } },
  });
  return nova;
}

/**
 * A linha de um evento fora do avanço de rodada. Serve ao gatilho: a rodada 0 é o
 * momento em que ele é puxado, e ela precisa chegar ao chat na hora — não na rodada
 * seguinte (achado em uso real).
 */
export async function publicarLinhaDoEvento(item, linha) {
  if (!linha || !(linha.narracao?.trim() || linha.efeito?.trim())) return null;
  const conteudo = await renderizar("systems/ordem-paranormal-2e/templates/chat/rodada.hbs", {
    soEvento: true,
    eventos: [{
      nome: item.name,
      rodadaDoEvento: linha.rodada,
      narracao: await editorDeTexto().enrichHTML(linha.narracao ?? "", { relativeTo: item }),
      efeito: await editorDeTexto().enrichHTML(linha.efeito ?? "", { relativeTo: item }),
    }],
  });
  return ChatMessage.create({
    content: conteudo,
    flags: { [SYSTEM_ID]: { tipo: "evento", eventoUuid: item.uuid } },
  });
}

function editorDeTexto() {
  return foundry.applications?.ux?.TextEditor?.implementation ?? TextEditor;
}

/**
 * Cada jogador rola o próprio dano de sobrecarga (spec §7.6); o mestre cobre ausentes.
 * O card é o do sistema, com os dados como ícones e o que foi aplicado — a mensagem
 * crua do core ("1 = 1") não dizia nem de que se tratava (achado em uso real).
 * Uma vez por personagem em cada card: o segundo clique tirava PD de novo.
 */
export async function rolarSobrecarga(ator, expressao, mensagemId = "") {
  const chave = `${mensagemId}.${ator.id}`;
  const card = game.messages.get(mensagemId);
  if (card && (SOFRERAM.has(chave) || motivoDaTrava(card.flags?.[SYSTEM_ID], ator.id))) return;
  if (card) SOFRERAM.add(chave);
  const roll = await new Roll(expressao).evaluate();
  if (card) await comoMestre("op2SobrecargaSofrida", { mensagemId, atorId: ator.id, total: roll.total });
  await cardDeDano(ator, roll, {
    titulo: game.i18n.localize("OP2.Rodada.Sobrecarga"),
    recurso: "pd",
    flags: { tipo: "sobrecarga" },
  });
  if (roll.total > 0) await aplicarDano(ator, roll.total, "pd");
}

/** Os cliques deste navegador: segura o segundo enquanto a marca no card não chega. */
const SOFRERAM = new Set();

/** Por que o botão de dano deste personagem está travado: "desfeita", "sofreu" ou "". Pura. */
export function motivoDaTrava(flags, atorId) {
  if (flags?.desfeita) return "desfeita";
  return flags?.sofreram?.[atorId] === undefined ? "" : "sofreu";
}

/** Trava, no card já desenhado, os botões de quem já sofreu e os da rodada desfeita. */
export function travarSobrecarga(mensagem, html) {
  const flags = mensagem.flags?.[SYSTEM_ID];
  if (flags?.tipo !== "rodada") return;
  for (const botao of html.querySelectorAll("[data-op2-acao='rolar-sobrecarga']")) {
    const { atorId } = botao.dataset;
    const motivo = motivoDaTrava(flags, atorId);
    if (!motivo) continue;
    botao.disabled = true;
    if (flags.sofreram?.[atorId] === undefined) continue;
    botao.innerHTML = `<i class="fa-solid fa-check" aria-hidden="true"></i> ${foundry.utils.escapeHTML(
      game.i18n.format("OP2.Rodada.JaSofreu", { nome: game.actors.get(atorId)?.name ?? "", total: flags.sofreram[atorId] }))}`;
  }
  if (!flags.desfeita) return;
  const aviso = document.createElement("p");
  aviso.className = "op2-ajuda";
  aviso.textContent = game.i18n.localize("OP2.Rodada.CardDesfeito");
  html.querySelector(".op2-card")?.append(aviso);
}

export function registrarRodada() {
  registrarAcaoDeMestre("op2SobrecargaSofrida", async ({ mensagemId, atorId, total }) => {
    await game.messages.get(mensagemId)?.update({ [`flags.${SYSTEM_ID}.sofreram.${atorId}`]: total });
  });
}

/**
 * Card de uma rolagem de dano avulsa (sobrecarga, acidente da falha crítica): os
 * dados rolados, o total e em que recurso cai. `rolls` vai junto, para o Dice So Nice
 * animar e para a mensagem guardar a rolagem de verdade.
 * @param {Actor} ator
 * @param {Roll} roll
 * @param {{titulo: string, recurso: "pv"|"pd", flags?: object}} opcoes
 */
export async function cardDeDano(ator, roll, { titulo, recurso, flags = {} }) {
  const dados = roll.dice.flatMap((termo) => termo.results.map((r) => ({
    dado: `d${termo.faces}`, resultado: r.result, contado: r.active !== false,
  })));
  const conteudo = await renderizar("systems/ordem-paranormal-2e/templates/chat/dano.hbs", {
    titulo,
    formula: roll.formula,
    dados,
    fixo: dados.length === 0,
    total: roll.total,
    recurso: game.i18n.localize(`OP2.Recurso.${recurso}`),
    semDano: roll.total <= 0,
  });
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: ator }),
    content: conteudo,
    rolls: [roll],
    flags: { [SYSTEM_ID]: { atorId: ator.id, ...flags } },
  });
}
