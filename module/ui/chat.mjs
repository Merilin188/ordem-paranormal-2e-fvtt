/**
 * Botões dos cards de chat.
 *
 * Tudo que muda a ficha de alguém passa por aqui e exige clique — nenhum efeito do
 * playtest é aplicado automaticamente.
 *
 * O jogador só clica no que mexe na ficha DELE: nem criatura, nem aliado (`daFichaDeOutro`).
 * O quanto a criatura perdeu, e o que a redução dela segurou, é informação do mestre.
 */
import { SYSTEM_ID, CUSTO_PD_EXAMINAR } from "../config.mjs";
import { rolarFalhaCritica, aplicarFalhaCritica, aplicarDano, avisarDano } from "../dice/falha-critica.mjs";
import { testarCompartilhamento, registrarTravaDeCena, contarAoGrupo, solicitarTesteDoInteragir } from "../cena/acoes-investigacao.mjs";
import { rolarSobrecarga, travarSobrecarga } from "../cena/rodada.mjs";
import { marcarHackSocialResolvido, marcarHackTecnicoResolvido } from "../cena/acoes-desafio.mjs";
import { iniciarHackTecnico, encerrarHackTecnico } from "../cena/timer-hack.mjs";
import { rolarTesteDeQueda } from "../cena/ferimentos.mjs";
import { concederPasso } from "../cena/acoes-recurso.mjs";
import { preencherImpeto } from "../cena/impeto.mjs";

/** O tipo do dano que o botão do card leva (para armadura e redução de dano). */
const infoDoDano = (d) => ({ tipo: d.tipo ?? "", fogo: d.fogo === "1", pungente: d.pungente === "1", elemento: d.elemento ?? "" });

/** @type {Record<string, (ator: Actor, dataset: DOMStringMap) => Promise<void>>} */
const ACOES = {
  async "rolar-falha-critica"(ator) {
    await rolarFalhaCritica(ator);
  },
  async "contar-ao-grupo"(ator, dataset) {
    await contarAoGrupo(ator, dataset.poiUuid, dataset.infoId);
  },
  // Interagir: o mestre pede um teste a partir do próprio card (só ele vê o botão).
  async "interagir-solicitar-teste"(ator, dataset) {
    await solicitarTesteDoInteragir(ator, dataset.poiUuid);
  },
  async "aplicar-falha-critica"(ator, dataset) {
    await aplicarFalhaCritica(ator, Number(dataset.face));
  },
  // Dano de quem o card é: o dano de Alcançar é de quem caiu, o de Arrombar é de quem
  // forçou. Antes isto ia para os tokens selecionados, então cair de um telhado
  // machucava quem o mestre tivesse clicado na cena (achado em uso real).
  async "aplicar-dano"(ator, dataset) {
    avisarDano([await aplicarDano(ator, Number(dataset.quantidade), dataset.recurso ?? "pv")]);
  },
  // Dano improvisado a partir de um teste qualquer: aí sim vale a seleção da cena,
  // porque o card não sabe em quem cai. É julgamento de mestre, e só ele vê o botão.
  async "aplicar-dano-selecionado"(ator, dataset) {
    const alvos = atoresSelecionados(ator);
    for (const alvo of alvos) avisarDano([await aplicarDano(alvo, Number(dataset.quantidade), dataset.recurso ?? "pv", infoDoDano(dataset))]);
  },
  // Examinar é uma aposta (spec §6.3.1): não revelou nada novo, paga 1 PD.
  async "pagar-custo-examinar"(ator) {
    await aplicarDano(ator, CUSTO_PD_EXAMINAR, "pd");
    ui.notifications.info(game.i18n.format("OP2.Investigacao.PDPago", {
      ator: ator.name, custo: CUSTO_PD_EXAMINAR,
    }));
  },
  // Defesa escolhida antes do ataque: o teste oposto do alvo (o botão é a reserva
  // do teste que abre sozinho).
  async "defender-ataque"(ator, dataset) {
    if (!game.user.isGM && !ator.isOwner) {
      ui.notifications.warn(game.i18n.localize("OP2.Aviso.SemPermissao"));
      return;
    }
    const { rolarDefesaDoCard } = await import("../cena/acoes-combate.mjs");
    await rolarDefesaDoCard(ator, dataset);
  },
  // Empate com a defesa: o atacante repete o ataque (v1.2, Testes Opostos).
  async "repetir-ataque-empate"(ator, dataset) {
    const { repetirAtaqueEmpatado } = await import("../cena/acoes-combate.mjs");
    await repetirAtaqueEmpatado(ator, dataset);
  },
  async "ataque-rajada"(ator, dataset) {
    const { rolarRajada } = await import("../cena/acoes-combate.mjs");
    await rolarRajada(ator, dataset);
  },
  // Dano do ataque que acertou: marca o card como respondido (a Guardiã não troca mais).
  async "dano-ataque"(ator, dataset) {
    const { marcarAtaqueRespondido } = await import("../cena/guardia.mjs");
    await marcarAtaqueRespondido(dataset.mensagemId);
    avisarDano([await aplicarDano(ator, Number(dataset.quantidade), "pv", infoDoDano(dataset))]);
  },
  // O dano do combate já sabe em quem cai — não usa a seleção de tokens.
  async "aplicar-dano-alvo"(ator, dataset) {
    avisarDano([await aplicarDano(ator, Number(dataset.quantidade), dataset.recurso ?? "pv", infoDoDano(dataset))]);
  },
  // Habilidade ou item na investigação (spec §6.6): o efeito é decisão do mestre,
  // e o padrão sugerido pelo texto é um aumento de passo.
  async "conceder-passo"(ator, dataset) {
    if (!game.user.isGM) return;
    await concederPasso(ator, { passos: Number(dataset.passos), origem: dataset.origem });
  },
  // Ímpeto: cada falha preenche um espaço (ficha do Ato I).
  async "preencher-impeto"(ator) {
    const estado = await preencherImpeto(ator);
    if (!estado) {
      ui.notifications.info(game.i18n.localize("OP2.Impeto.Cheia"));
      return;
    }
    ui.notifications.info(game.i18n.format("OP2.Impeto.Preenchido", {
      ator: ator.name, preenchidos: estado.preenchidos, espacos: estado.espacos,
    }));
  },
  // Zerou PV ou PD: Vigor ou Disciplina contra a DT que escala (spec §8.2/§8.3).
  // O sistema pede o teste; matar o personagem continua sendo decisão de mesa.
  async "rolar-teste-queda"(ator, dataset) {
    if (!game.user.isGM && !ator.isOwner) {
      ui.notifications.warn(game.i18n.localize("OP2.Aviso.SemPermissao"));
      return;
    }
    await rolarTesteDeQueda(ator, dataset.tipo, { naoLetal: dataset.naoLetal === "1" });
  },
  // O teste do aliado no Compartilhar é ação livre (spec §6.5).
  async "testar-compartilhar"(ator, dataset) {
    await testarCompartilhamento(ator, dataset.compartilhadorId);
  },
  // As travas de 1×-por-cena são registradas pelo mestre, que julga a interpretação.
  async "registrar-recapitular"(ator, dataset) {
    await registrarTravaDeCena("recapitularUsado", ator, await fromUuid(dataset.investigacaoUuid || null) ?? undefined);
  },
  async "registrar-compartilhar"(ator, dataset) {
    await registrarTravaDeCena("compartilharUsado", ator, await fromUuid(dataset.investigacaoUuid || null) ?? undefined);
  },
  // Sobrecarga mental: cada jogador rola o próprio dano; o mestre cobre ausentes.
  async "rolar-sobrecarga"(ator, dataset) {
    if (!game.user.isGM && !ator.isOwner) {
      ui.notifications.warn(game.i18n.localize("OP2.Aviso.SemPermissao"));
      return;
    }
    await rolarSobrecarga(ator, dataset.expressao, dataset.mensagemId);
  },
  // Comparar a resposta falada do jogador com o gabarito é julgamento de mesa —
  // o botão só existe pro mestre (`data-op2-gm`, removido do DOM pro jogador).
  async "marcar-hack-social-resolvido"(_ator, dataset) {
    await marcarHackSocialResolvido(dataset.desafioUuid);
  },

  // O problema do hack técnico na mesa: o mestre revela e inicia o contador em toda
  // tela, depois dá o veredito (spec §7.3).
  async "iniciar-hack-tecnico"(_ator, dataset) {
    await iniciarHackTecnico(dataset.desafioUuid, dataset.atorId || null, Number(dataset.faixa ?? -1));
  },
  async "hack-tecnico-acertou"(_ator, dataset) {
    await encerrarHackTecnico(dataset.desafioUuid, dataset.atorId || null, true);
  },
  async "hack-tecnico-errou"(_ator, dataset) {
    await encerrarHackTecnico(dataset.desafioUuid, dataset.atorId || null, false);
  },
  async "marcar-hack-tecnico-resolvido"(_ator, dataset) {
    await marcarHackTecnicoResolvido(dataset.desafioUuid);
  },

};

/**
 * Alvo do dano: os tokens selecionados, ou o próprio ator do card se nada estiver
 * selecionado. Evita o caso comum de aplicar dano no personagem errado.
 */
function atoresSelecionados(padrao) {
  const selecionados = canvas.tokens?.controlled?.map((t) => t.actor).filter(Boolean) ?? [];
  return selecionados.length ? selecionados : [padrao];
}

/** @param {HTMLElement} elemento */
/** Outros módulos do sistema registram ações de botão de card (ferramentas do mestre). */
export function registrarAcaoDeChat(nome, executar, { semAtor = false } = {}) {
  ACOES[nome] = executar;
  if (semAtor) SEM_ATOR.add(nome);
}

/** Ações de card que não dependem de um ator (o card dos itens de um desafio vencido). */
const SEM_ATOR = new Set();

/** O que qualquer um da mesa clica: a Prontidão usa o poder de quem clica, e as janelas dá para acompanhar. */
const DE_QUALQUER_UM = new Set(["prontidao", "oposto-prontidao", "investigar-prontidao", "ferr-abrir-destrancar", "abrir-equilibrio"]);
/** O que tira PV ou PD de alguém. */
const APLICAM_DANO = new Set(["aplicar-dano", "aplicar-dano-alvo", "aplicar-dano-selecionado", "dano-ataque", "derrubar-aplicar"]);

/** Token sem vínculo (duas Crias do mesmo ator): o uuid aponta o token certo. */
const atorDoBotao = ({ atorId, atorUuid }) => (atorUuid && fromUuidSync(atorUuid)) || game.actors.get(atorId) || null;

/** Este botão mexe na ficha de outra pessoa (ou de uma criatura)? O mestre pode tudo. */
export const daFichaDeOutro = (acao, ator) => !game.user.isGM && Boolean(ator) && !ator.isOwner && !SEM_ATOR.has(acao) && !DE_QUALQUER_UM.has(acao);

/** Para quem não é dono da ficha: o dano vira uma linha que diz quem aplica; o resto fica apagado. */
function travarFichaDeOutro(html) {
  for (const botao of html.querySelectorAll("[data-op2-acao]")) {
    const { op2Acao, quantidade } = botao.dataset;
    const ator = atorDoBotao(botao.dataset);
    if (!daFichaDeOutro(op2Acao, ator)) continue;
    if (!APLICAM_DANO.has(op2Acao)) { botao.disabled = true; continue; }
    const linha = document.createElement("p");
    linha.className = "op2-ajuda op2-card__quem-aplica";
    const quem = game.i18n.localize(ator.hasPlayerOwner ? "OP2.Chat.AplicaDono" : "OP2.Chat.AplicaMestre");
    linha.textContent = Number(quantidade) ? game.i18n.format("OP2.Chat.DanoDe", { dano: quantidade, quem }) : quem;
    botao.replaceWith(linha);
  }
}

function ligar(elemento) {
  for (const botao of elemento.querySelectorAll("[data-op2-acao]")) {
    botao.addEventListener("click", async (evento) => {
      evento.preventDefault();
      // currentTarget zera ao fim do dispatch: guardamos o botão antes do primeiro await.
      const clicado = evento.currentTarget;
      clicado.dataset.mensagemId ??= clicado.closest("[data-message-id]")?.dataset.messageId;
      const { op2Acao } = clicado.dataset;
      const acao = ACOES[op2Acao];
      if (!acao) return;

      const ator = atorDoBotao(clicado.dataset);
      if (!ator && !SEM_ATOR.has(op2Acao)) return void ui.notifications.warn(game.i18n.localize("OP2.Aviso.AtorAusente"));
      if (daFichaDeOutro(op2Acao, ator)) return void ui.notifications.warn(game.i18n.localize("OP2.Aviso.SemPermissao"));

      clicado.disabled = true;
      try {
        await acao(ator, clicado.dataset);
      } finally {
        clicado.disabled = false;
      }
    });
  }
}

/**
 * O core pinta toda mensagem de chat com `--chat-message-background`, uma textura de
 * pergaminho fixa, e `--color-dark-4` no cabeçalho — pensados para um fundo claro,
 * ilegível contra o card escuro do sistema. Marcar o `<li>` com `.op2` dá a ele acesso
 * às mesmas variáveis `--op2-*` do card, e a CSS (`_chat.scss`) assume dali.
 * @param {HTMLElement} html
 */
function teatralizarEnvelope(html) {
  const li = html.classList?.contains("chat-message") ? html : html.closest?.(".chat-message");
  if (li?.querySelector(".op2-card")) li.classList.add("op2");
}

export function registrarChat() {
  // Só `renderChatMessageHTML`: o `renderChatMessage` está depreciado desde o v13 e
  // registrá-lo faz o core avisar a cada mensagem. O sistema exige v13 no mínimo.
  Hooks.on("renderChatMessageHTML", (msg, html) => {
    // Botões de mestre são removidos do DOM, não escondidos por CSS.
    if (msg.getFlag(SYSTEM_ID, "tipo") && !game.user.isGM) {
      for (const botao of html.querySelectorAll("[data-op2-gm]")) botao.remove();
      // O texto das pistas é de quem achou: para os outros, só o aviso (Investigar).
      for (const segredo of html.querySelectorAll("[data-op2-segredo]")) {
        if (game.actors.get(segredo.dataset.atorId)?.isOwner) continue;
        const aviso = document.createElement("p");
        aviso.className = "op2-investigar__provocacao";
        aviso.textContent = segredo.dataset.provocacao ?? "";
        segredo.replaceWith(aviso);
      }
      // Botões de quem age: os outros veem (é a mesa acompanhando), mas não clicam.
      for (const botao of html.querySelectorAll("[data-op2-so-dono]")) {
        if (!game.actors.get(botao.dataset.op2SoDono)?.isOwner) botao.disabled = true;
      }
    }
    // Dados de esconderijo: o mestre não pode ver (ele "adivinha" números na tabela das criaturas).
    if (game.user.isGM && msg.getFlag(SYSTEM_ID, "ocultoDoMestre")) {
      const corpo = html.querySelector(".message-content");
      if (corpo) corpo.innerHTML = `<div class="op2 op2-card op2-furt-card"><p><i class="fa-solid fa-eye-slash"></i> ${game.i18n.localize("OP2.Furtividade.OcultoDoMestre")}</p></div>`;
    }
    travarSobrecarga(msg, html);
    if (!game.user.isGM) travarFichaDeOutro(html);
    teatralizarEnvelope(html);
    ligar(html);
  });
}
