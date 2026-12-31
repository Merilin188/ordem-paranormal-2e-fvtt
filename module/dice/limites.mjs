/**
 * Limites por teste (Gamma): no máximo 2 aumentos de passo, +2 de bônus numérico e
 * 2 dados de bônus. Penalidade não tem limite. Só regra, sem Foundry.
 */
import { MAX_DADOS_BONUS, MAX_DADOS_ROLADOS } from "../config.mjs";

export const MAX_AUMENTOS = 2;
export const MAX_BONUS = 2;

/**
 * Corta os aumentos que passam do limite: sai primeiro do atributo, depois da perícia.
 * Reduções ficam como estão. `daFicha`: aumentos que o dado da ficha já traz (contam no
 * limite, mas não são tirados).
 * @returns {{pericia: number, atributo: number, cortados: number}}
 */
export function limitarPassos(pericia = 0, atributo = 0, daFicha = 0) {
  const pedidos = Math.max(0, pericia) + Math.max(0, atributo);
  let excesso = Math.min(pedidos, pedidos + Math.max(0, daFicha) - MAX_AUMENTOS);
  const cortados = Math.max(0, excesso);
  if (excesso <= 0) return { pericia, atributo, cortados: 0 };
  let p = pericia;
  let a = atributo;
  const doAtributo = Math.min(Math.max(0, a), excesso);
  a -= doAtributo;
  excesso -= doAtributo;
  p -= excesso;
  return { pericia: p, atributo: a, cortados };
}

/**
 * Soma modificadores numéricos: os bônus somam até +2, as penalidades somam todas.
 * @param {number[]} valores
 * @returns {{total: number, cortados: number}}
 */
export function somarBonus(valores) {
  const nums = (valores ?? []).map((v) => Number(v) || 0);
  const bonus = nums.filter((v) => v > 0).reduce((t, v) => t + v, 0);
  const penalidade = nums.filter((v) => v < 0).reduce((t, v) => t + v, 0);
  return { total: Math.min(MAX_BONUS, bonus) + penalidade, cortados: Math.max(0, bonus - MAX_BONUS) };
}

/**
 * Cabe mais um dado neste teste? Devolve "" se cabe, ou o limite atingido: "bonus" (dois
 * dados de bônus por teste) ou "teto" (quatro dados rolados).
 * @param {{tipo: string}[]} componentes
 */
export function motivoSemLugar(componentes = []) {
  if (componentes.filter((c) => c.tipo === "extra").length >= MAX_DADOS_BONUS) return "bonus";
  return componentes.length >= MAX_DADOS_ROLADOS ? "teto" : "";
}
