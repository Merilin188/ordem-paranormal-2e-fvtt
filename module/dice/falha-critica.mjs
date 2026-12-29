/**
 * Tabela de falha crítica (spec §4.4).
 *
 * Rola 1d8 e mostra o efeito, mas nunca aplica sozinho: o texto é explícito em deixar a
 * decisão com o mestre, que pode trocar o efeito se não fizer sentido na situação.
 */
import { marcadoresQueProtegem } from "../cena/furtividade-regras.mjs";
import { SYSTEM_ID, TABELA_FALHA_CRITICA } from "../config.mjs";
import { renderizar } from "./teste.mjs";
import { devidoTesteDeQueda } from "../cena/queda.mjs";
import { pedirTesteDeQueda } from "../cena/ferimentos.mjs";
import { ELEMENTOS, excecoesDaReducao, PERFURACAO_SEM_FOGO, protege, ignoraReducao, reduzirDano } from "../cena/tipos-dano.mjs";

/**
 * @param {Actor} ator
 * @returns {Promise<{face: number, entrada: object}>}
 */
export async function rolarFalhaCritica(ator) {
  const roll = await new Roll("1d8").evaluate();
  const { mostrarDados3D } = await import("./teste.mjs");
  await mostrarDados3D(roll);
  return cartaoFalhaCritica(ator, roll.total);
}

/** Card do efeito sorteado (a face já rolada), com o botão de aplicar do mestre. */
export async function cartaoFalhaCritica(ator, face) {
  const entrada = TABELA_FALHA_CRITICA[face];
  const conteudo = await renderizar("systems/ordem-paranormal-2e/templates/chat/falha-critica.hbs", {
    face,
    chave: entrada.chave,
    efeito: entrada.efeito,
    alvo: entrada.alvo,
    formula: entrada.formula,
    aplicavel: entrada.efeito === "reducao" || entrada.efeito === "dano",
    atorId: ator.id,
  });

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: ator }),
    content: conteudo,
    flags: { [SYSTEM_ID]: { tipo: "falha-critica", face, atorId: ator.id } },
  });

  return { face, entrada };
}

/**
 * Aplica o efeito sorteado. Só o mestre chega aqui — o botão do card é dele.
 * @param {Actor} ator
 * @param {number} face
 */
export async function aplicarFalhaCritica(ator, face) {
  const entrada = TABELA_FALHA_CRITICA[face];
  if (!entrada) return;

  if (entrada.efeito === "reducao") {
    // Redução "até o fim da cena": incrementa o contador, que é zerado ao encerrar a cena.
    const caminho = `system.estado.reducoesTemporarias.${entrada.alvo}`;
    await ator.update({ [caminho]: foundry.utils.getProperty(ator, caminho) + 1 });
    ui.notifications.info(game.i18n.format("OP2.FalhaCritica.Aplicada", {
      ator: ator.name,
      efeito: game.i18n.localize(`OP2.FalhaCritica.${entrada.chave}.nome`),
    }));
    return;
  }

  if (entrada.efeito === "dano") {
    const roll = await new Roll(entrada.formula).evaluate();
    const { cardDeDano } = await import("../cena/rodada.mjs");
    await cardDeDano(ator, roll, {
      titulo: game.i18n.localize(`OP2.FalhaCritica.${entrada.chave}.nome`),
      recurso: entrada.alvo,
      flags: { tipo: "falha-critica-dano" },
    });
    await aplicarDano(ator, roll.total, entrada.alvo);
  }
}

/**
 * Pergunta que proteção gastar contra este dano (1 ponto por dano, ação livre): só as
 * que valem para o tipo dele; tipo desconhecido, mostra todas com o aviso.
 * @returns {Promise<boolean>} gastou?
 */
async function gastarArmadura(ator, quantidade, dano) {
  const armadura = ator.system.armadura;
  if (!armadura?.value) return false;
  const itens = (armadura.itens ?? []).filter((i) => i.resta > 0).map((i) => ({ ...i, vale: protege(i.tipo, dano) })).filter((i) => i.vale !== false);
  if (!itens.length) return false;
  const L = (chave, dados) => game.i18n.format(`OP2.Armadura.${chave}`, dados ?? {});
  const tipo = dano.tipo ? game.i18n.localize(`OP2.TipoDano.${dano.tipo}`) : "";
  const escolha = await foundry.applications.api.DialogV2.wait({
    window: { title: L("Titulo"), icon: "fa-solid fa-shield-halved" },
    classes: ["op2", "op2-ferr-dialogo"],
    content: `<p>${L("PerguntaTipo", { nome: foundry.utils.escapeHTML(ator.name), dano: quantidade, tipo: tipo ? ` (${tipo})` : "" })}</p>
      ${dano.tipo ? "" : `<p class="op2-ajuda">${L("SemTipo")}</p>`}`,
    buttons: [
      ...itens.map((i) => ({
        action: i.id, icon: "fa-solid fa-shield-halved",
        label: `${i.nome}: ${i.tipo ? game.i18n.localize(`OP2.TipoDano.${i.tipo}`) : L("Qualquer")} (${i.resta})`,
      })),
      { action: "nao", label: L("NaoGastar"), icon: "fa-solid fa-xmark", default: true },
    ],
    rejectClose: false,
  });
  const item = itens.some((i) => i.id === escolha) ? ator.items.get(escolha) : null;
  if (!item) return false;
  await item.update({ "system.armaduraGastos": (item.system.armaduraGastos ?? 0) + 1 });
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: ator }),
    content: `<div class="op2 op2-card"><p class="op2-card__texto">${L("Gastou", {
      nome: foundry.utils.escapeHTML(ator.name), item: foundry.utils.escapeHTML(item.name), de: quantidade, para: Math.max(0, quantidade - 10),
    })}</p></div>`,
  });
  return true;
}

/** "sangue" → "Sangue"; "perfuracao-sem-fogo" → "Perfuração (menos de arma de fogo)". */
export function rotuloDeExcecao(id) {
  if (id === PERFURACAO_SEM_FOGO) return game.i18n.localize("OP2.Criatura.RdPerfuracaoSemFogo");
  const chave = `OP2.${ELEMENTOS.includes(id) ? "Elemento" : "TipoDano"}.${id}`;
  return game.i18n.has(chave) ? game.i18n.localize(chave) : id;
}

/**
 * A redução de dano da criatura vale para este dano? Com o tipo no card, o sistema já sabe
 * e o aviso do mestre diz o que houve; sem o tipo, quem aplica decide, e cada botão diz
 * quanto vai sair dos PV. null = fechou a janela: não aplica nada.
 */
async function reducaoQueVale(ator, quantidade, dano) {
  const rd = ator.system.reducaoDano ?? 0;
  if (!rd) return 0;
  const ignora = ignoraReducao(ator.system.rdExcecoes, dano);
  if (ignora !== null) return ignora ? 0 : rd;
  const L = (chave, dados) => game.i18n.format(`OP2.Criatura.${chave}`, dados);
  const excecoes = excecoesDaReducao(ator.system.rdExcecoes).map(rotuloDeExcecao).join(", ");
  const escolha = await foundry.applications.api.DialogV2.wait({
    window: { title: "OP2.Criatura.ReducaoDano", icon: "fa-solid fa-shield-halved" }, classes: ["op2", "op2-ferr-dialogo"], position: { width: 440 },
    content: `<p>${L("RdPergunta", { nome: foundry.utils.escapeHTML(ator.name), rd, excecoes: foundry.utils.escapeHTML(excecoes) })}</p>`,
    buttons: [
      { action: "reduzir", icon: "fa-solid fa-shield-halved", default: true, label: L("RdReduzir", { de: quantidade, para: reduzirDano(quantidade, rd, dano) }) },
      { action: "passar", icon: "fa-solid fa-droplet", label: L("RdPassar", { n: quantidade }) },
    ],
    rejectClose: false,
  });
  return { reduzir: rd, passar: 0 }[escolha] ?? null;
}

/**
 * @param {Actor} ator
 * @param {number} quantidade
 * @param {"pv"|"pd"} recurso
 * @param {{tipo?: string, fogo?: boolean, pungente?: boolean, elemento?: string}} [dano]
 * @returns {Promise<{nome: string, dano: number, segurou: number, reducao: number, tipo: string, marcadores?: {n: number, nome: string}}|null>}
 *   o que o alvo perdeu de verdade, quanto a redução de dano segurou, a redução dele, o tipo
 *   do dano por extenso e os marcadores que o deixam imune; null = quem aplicava desistiu
 */
export async function aplicarDano(ator, quantidade, recurso = "pv", dano = {}) {
  if (recurso === "pd") dano = { ...dano, tipo: "emocional" };
  if (recurso === "pd" && quantidade > 0) {
    // Estresse pós-traumático: todo dano emocional aumenta em +1. Alquebrado: perde 1 PD a mais.
    quantidade += (ator.system.modificadores?.danoEmocional ?? 0) + (ator.statuses?.has?.("alquebrado") ? 1 : 0);
  }

  if (quantidade > 0 && ator.type === "personagem" && await gastarArmadura(ator, quantidade, dano)) {
    quantidade = Math.max(0, quantidade - 10);
  }

  const { rotuloDoDano } = await import("../cena/acoes-combate.mjs");
  const tipo = rotuloDoDano(dano);
  if (ator.type === "criatura" && recurso === "pv" && quantidade > 0) {
    const cena = (await import("../cena/furtividade.mjs")).estadoFurtividade();
    const n = marcadoresQueProtegem(cena, ator.uuid);
    if (n) return { nome: ator.name, dano: 0, segurou: quantidade, reducao: 0, tipo, marcadores: { n, nome: cena.config?.marcadores?.nome || game.i18n.localize("OP2.Furtividade.Marcadores") } };
  }

  // Criatura com redução de dano (bloco do bestiário): só no dano físico.
  let segurou = 0;
  if (recurso === "pv" && quantidade > 0) {
    const rd = await reducaoQueVale(ator, quantidade, dano);
    if (rd === null) return null;
    const passa = reduzirDano(quantidade, rd, dano);
    segurou = quantidade - passa;
    quantidade = passa;
  }
  const resultado = { nome: ator.name, dano: quantidade, segurou, reducao: recurso === "pv" ? ator.system.reducaoDano ?? 0 : 0, tipo };
  const atual = ator.system.recursos[recurso].value;
  const novo = Math.max(0, atual - quantidade);
  await ator.update({ [`system.recursos.${recurso}.value`]: novo });
  // Chegar a 0 é tratado pelo gancho de updateActor (vale também para edição manual);
  // aqui só o caso "sofrer dano já estando em 0".
  if (atual > 0) return resultado;

  // Chegar a 0 — ou tomar dano já em 0 — pede teste de Vigor (PV) ou Disciplina
  // (PD), com DT que escala (spec §8.2/§8.3). O card só PEDE: quem rola é a mesa,
  // como em todo o resto do sistema. NPC não tem os contadores da ficha de
  // personagem, então fica de fora.
  if (ator.type === "personagem" && devidoTesteDeQueda(novo, quantidade)) {
    await pedirTesteDeQueda(ator, recurso === "pd" ? "trauma" : "ferimento");
  }
  return resultado;
}

/**
 * Diz o que cada alvo perdeu de verdade e o que a redução de dano fez. Quem aplica na própria
 * ficha lê só o que ele mesmo perdeu.
 */
export function avisarDano(resultados) {
  for (const r of resultados.filter(Boolean)) {
    const chave = !game.user.isGM ? "DanoAplicado" : r.marcadores ? "DanoImune" : !r.reducao ? "DanoAplicado" : r.segurou ? "DanoReduzido" : "DanoPassou";
    ui.notifications.info(game.i18n.format(`OP2.Chat.${chave}`, {
      quantidade: r.dano, alvos: r.nome, segurou: r.segurou, marcadores: r.marcadores?.nome, n: r.marcadores?.n, total: r.dano + r.segurou, rd: r.reducao, tipo: r.tipo || game.i18n.localize("OP2.Chat.TipoNaoDito"),
    }));
  }
}
