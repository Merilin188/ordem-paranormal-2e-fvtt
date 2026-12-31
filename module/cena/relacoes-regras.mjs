/**
 * Relações (Gamma, p. 108-109): o que cada grau dá ao ser invocado. Só regra, sem Foundry.
 */

/** O dado bônus de cada grau: Afinidade, Vínculo e Devoção. */
export const DADO_DA_RELACAO = { 1: "d6", 2: "d8", 3: "d12" };
/** PD que a pessoa recupera ao ser motivada (só Vínculo e Devoção). */
export const PD_DA_MOTIVACAO = { 2: "2d4", 3: "2d8" };

/** Os benefícios à escolha: um por invocação. */
export function beneficiosDaRelacao(grau) {
  if (!DADO_DA_RELACAO[grau]) return [];
  return ["teste", "ajudar", ...(PD_DA_MOTIVACAO[grau] ? ["motivar"] : []), ...(grau === 3 ? ["acao"] : [])];
}

/** Por que a relação não pode ser invocada agora ("" = pode). */
export function motivoDeNaoInvocar(relacao) {
  if (!relacao?.nome?.trim()) return "SemNome";
  if (!DADO_DA_RELACAO[relacao.grau]) return "SemGrau";
  return relacao.invocada ? "JaInvocada" : "";
}

const limpo = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/**
 * Quem é a pessoa da relação, pelo nome escrito na ficha: "RHIONA" acha "Rhiona Mac Tuirenn" e
 * "Cavan" acha "Irmão Cavan". Nome inteiro vale mais que uma palavra dele; na dúvida, vem o
 * primeiro da lista (quem chama já põe os da cena na frente).
 * @param {string} nome
 * @param {{name: string}[]} atores
 */
export function acharPessoa(nome, atores) {
  const procurado = limpo(nome);
  if (!procurado) return null;
  return atores.find((a) => limpo(a.name) === procurado)
    ?? atores.find((a) => limpo(a.name).split(/\s+/).includes(procurado))
    ?? null;
}
