/**
 * Ações das ferramentas da Ordo Realitas (spec §9). Só agentes as usam — a spec não
 * dá um gate mecânico além disso, então não bloqueamos por `tipo` do personagem
 * (sobreviventes simplesmente não têm o Item; é uma restrição de conteúdo, não de
 * código, e a mesa pode ter exceções narrativas).
 */
import { podeUsarCarga, conjuntosFalsosRemovidos, conjuntosRestantes } from "./ferramentas.mjs";
import { investigacaoAtiva } from "./investigacao-ativa.mjs";
import { rolarTeste } from "../dice/teste.mjs";
import { pedirAoMestre } from "./ferramenta-mestre.mjs";
import { mostrarFerramenta } from "../ui/efeitos-ferramenta.mjs";

async function carregarPoi(poiUuid) {
  const poi = await fromUuid(poiUuid);
  if (poi?.type !== "ponto-interesse") {
    ui.notifications.warn(game.i18n.localize("OP2.Aviso.POIAusente"));
    return null;
  }
  return poi;
}

/** Ferramenta de mão se usa empunhada (Gamma, p. 84): guardada, oferece sacar. */
async function naMao(ator, item) {
  const { garantirNaMao } = await import("./equipar.mjs");
  return garantirNaMao(ator, item);
}

/**
 * USAR FERRAMENTA (spec §9/§9.3): gasta a carga, se houver, e passa a vez ao mestre, que
 * escolhe o que ela encontra naquele ponto (`ferramenta-mestre.mjs`). "Sem reação" também
 * é informação: o pedido vai igual, com ou sem algo escrito no ponto.
 * @returns {Promise<ChatMessage|null>} o card que aguarda o mestre
 */
export async function usarFerramenta(ator, poiUuid, subtipo) {
  // Rádio Modificado guarda conjuntos estruturados, não texto — tem app e ação
  // próprios (`usarRadio`/`radio-app.mjs`), não o card genérico de texto revelado.
  if (subtipo === "radio") return null;

  const poi = await carregarPoi(poiUuid);
  if (!poi) return null;

  const rotulo = game.i18n.localize(`OP2.Ferramenta.Subtipo.${subtipo}`);
  const ferramentaItem = ator.items.find((i) => i.type === "ferramenta" && i.system.subtipo === subtipo);
  if (!ferramentaItem) {
    ui.notifications.warn(game.i18n.format("OP2.Aviso.SemFerramenta", { ferramenta: rotulo }));
    return null;
  }
  if (!podeUsarCarga(ferramentaItem.system.cargas)) {
    ui.notifications.warn(game.i18n.format("OP2.Ferramenta.SemCargas", { ferramenta: rotulo }));
    return null;
  }
  if (!(await naMao(ator, ferramentaItem))) return null;
  if (ferramentaItem.system.cargas.usa) {
    await ferramentaItem.update({ "system.cargas.value": ferramentaItem.system.cargas.value - 1 });
  }

  mostrarFerramenta(ator, subtipo);

  return pedirAoMestre(ator, { subtipo, poiUuid });
}

/**
 * LASER DE VARREDURA (spec §9): ativado no ambiente, não num POI específico. O mestre
 * confere quais pontos da investigação ele aponta, para economizar tentativas.
 */
export async function usarLaser(ator) {
  const investigacao = investigacaoAtiva();
  if (!investigacao) {
    ui.notifications.warn(game.i18n.localize("OP2.Painel.SemInvestigacao"));
    return null;
  }

  const rotulo = game.i18n.localize("OP2.Ferramenta.Subtipo.laser");
  const temLaser = ator.items.some((i) => i.type === "ferramenta" && i.system.subtipo === "laser");
  if (!temLaser) {
    ui.notifications.warn(game.i18n.format("OP2.Aviso.SemFerramenta", { ferramenta: rotulo }));
    return null;
  }

  mostrarFerramenta(ator, "laser");
  return pedirAoMestre(ator, { subtipo: "laser", investigacaoUuid: investigacao.uuid });
}

/**
 * RÁDIO MODIFICADO (spec §9.2): rola Tecnologia (sem DT — o resultado é lido pela
 * tabela de faixas, não passa/falha) e decide quantos conjuntos falsos saem de jogo
 * antes de abrir o app de ordenação (`radio-app.mjs`). Uso ilimitado — não está em
 * `FERRAMENTAS_COM_CARGA`, então não consome nada.
 * @returns {Promise<{ator: Actor, poi: Item, roll: object, conjuntos: object[],
 *   removidos: number, totalFalsos: number}|null>}
 */
export async function usarRadio(ator, poiUuid, { rapido = false } = {}) {
  const poi = await carregarPoi(poiUuid);
  if (!poi) return null;

  const rotulo = game.i18n.localize("OP2.Ferramenta.Subtipo.radio");
  const radio = ator.items.find((i) => i.type === "ferramenta" && i.system.subtipo === "radio");
  if (!radio) {
    ui.notifications.warn(game.i18n.format("OP2.Aviso.SemFerramenta", { ferramenta: rotulo }));
    return null;
  }

  if (!(await naMao(ator, radio))) return null;
  const conjuntos = poi.system.ferramentas.radio?.conjuntos ?? [];
  if (!conjuntos.length) {
    // Sem enigma (o Ídolo grita, nada para ordenar): vai ao mestre como as outras, sem
    // teste — o de Tecnologia só serve para tirar conjuntos falsos.
    mostrarFerramenta(ator, "radio");
    await pedirAoMestre(ator, { subtipo: "radio", poiUuid });
    return null;
  }

  mostrarFerramenta(ator, "radio");
  const roll = await rolarTeste(ator, {
    chavePericia: "tecnologia",
    semDT: true,
    rapido,
    contexto: `${rotulo} — ${poi.name}`,
  });
  if (!roll) return null;

  const totalFalsos = conjuntos.filter((conjunto) => !conjunto.verdadeiro).length;
  const removidos = conjuntosFalsosRemovidos(roll.total, totalFalsos);

  return { ator, poi, roll, conjuntos: conjuntosRestantes(conjuntos, removidos), removidos, totalFalsos };
}
