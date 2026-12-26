/**
 * Munição (Gamma, Disparo e Munições) — só regra, sem Foundry.
 *
 * Cada ataque gasta uma; vazia, uma ação recarrega (Recarga Livre: ação livre). A munição
 * vem em pacotes de 10. As flechas disparadas voltam pela metade no fim da cena.
 */
export const TIPOS_MUNICAO = ["curta", "longa", "cartucho", "flecha"];

const ARMAS = [
  ["curta", /pistola|rev[oó]lver|submetralhadora/i],
  ["cartucho", /espingarda|escopeta/i],
  ["flecha", /\b(arco|besta|balestra)\b/i],
  ["longa", /fuzil|rifle|carabina|metralhadora/i],
];
const PACOTES = [
  ["curta", /balas?\s+curtas?/i],
  ["longa", /balas?\s+longas?/i],
  ["cartucho", /cartuchos?/i],
  ["flecha", /flechas?|virotes?/i],
];
const peloNome = (lista, nome) => lista.find(([, re]) => re.test(nome ?? ""))?.[0] ?? "";

/** A munição que a arma usa ("" = não é arma de disparo). */
export function municaoDaArma(item) {
  const s = item?.system;
  if (item?.type !== "equipamento" || !s?.arma || !s.cargas?.usa) return "";
  return s.municao || peloNome(ARMAS, item.name);
}

/** A munição que o pacote traz ("" = não é pacote de munição). */
export function municaoDoPacote(item) {
  const s = item?.system;
  if (item?.type !== "equipamento" || s?.arma) return "";
  return s.municao || peloNome(PACOTES, item.name);
}

/** Quantas munições há num item de pacote: os fechados inteiros + o que está aberto. */
export function restamNoPacote(system = {}) {
  const max = system.cargas?.max || 10;
  const q = system.quantidade ?? 1;
  return q <= 0 ? 0 : (q - 1) * max + (system.cargas?.usa ? system.cargas.value ?? 0 : max);
}

export const pacotesDe = (itens, tipo) => [...(itens ?? [])].filter((i) => tipo && municaoDoPacote(i) === tipo);
export const reserva = (itens, tipo) => pacotesDe(itens, tipo).reduce((t, i) => t + restamNoPacote(i.system), 0);

/**
 * Tira `preciso` munições dos pacotes, os mais vazios primeiro.
 * @returns {{pegou: number, mudancas: {id: string, resta: number, quantidade: number, value: number}[]}}
 */
export function tirarDosPacotes(pacotes, preciso) {
  let falta = Math.max(0, preciso);
  const mudancas = [];
  for (const p of [...pacotes].sort((a, b) => restamNoPacote(a.system) - restamNoPacote(b.system))) {
    if (!falta) break;
    const tem = restamNoPacote(p.system);
    const pega = Math.min(tem, falta);
    if (!pega) continue;
    falta -= pega;
    const resta = tem - pega;
    const max = p.system.cargas?.max || 10;
    const quantidade = Math.ceil(resta / max);
    mudancas.push({ id: p.id, resta, quantidade, value: resta ? resta - (quantidade - 1) * max : 0 });
  }
  return { pegou: preciso - falta, mudancas };
}

/** Cheia ou folgada, pouca (até um terço) ou vazia: a cor do número. Pura. */
export const nivelDaMunicao = (value, max) => (value <= 0 ? "vazia" : max > 1 && value <= max / 3 ? "pouca" : "ok");

/** O resumo da cena, por tipo de munição: gastas e, só nas flechas, quantas voltam. Pura. */
export const resumoDosDisparos = (disparos = {}) => TIPOS_MUNICAO.filter((t) => disparos[t] > 0)
  .map((tipo) => ({ tipo, gastas: disparos[tipo], voltam: tipo === "flecha" ? flechasDeVolta(disparos[tipo]) : 0 }));

/** Flechas que se recolhem no fim da cena: metade, para baixo. */
export const flechasDeVolta = (disparadas) => Math.floor(Math.max(0, Number(disparadas) || 0) / 2);
