/**
 * Quanto um gasto de PD custa de verdade — só regra, sem Foundry.
 *
 * Alquebrado (Gamma): sempre que perde pontos de determinação, perde +1 PD. Vale para
 * dano (`aplicarDano`) e também para o que se paga: a habilidade de 2 PD custa 3.
 */
export const estaAlquebrado = (ator) => Boolean(ator?.statuses?.has?.("alquebrado"));

/** O custo com o que as condições acrescentam; custo zero continua zero. */
export function custoReal(ator, custo) {
  const c = Math.max(0, Number(custo) || 0);
  return c > 0 && estaAlquebrado(ator) ? c + 1 : c;
}
