/** Desempate de teste oposto na tela: rola o maior dado (com 3D) e escreve o motivo. */
import { mostrarDados3D } from "./teste.mjs";

/** Rola um dado de desempate e devolve o valor. */
export async function desempatar(dado) {
  const roll = await new Roll(`1${dado}`).evaluate();
  await mostrarDados3D(roll);
  return roll.total;
}

/**
 * Por que alguém venceu um empate; vazio quando não houve.
 * @param {{por: string, rolagens: {a: number, b: number}[]}} oposto
 * @param {{a: {nome: string, ra: number}, b: {nome: string, ra: number}}} lados
 */
export function notaDoDesempate(oposto, lados) {
  if (oposto.por === "ra") {
    return game.i18n.format("OP2.Desempate.PorRA", { a: lados.a.nome, ra: lados.a.ra, b: lados.b.nome, rb: lados.b.ra });
  }
  if (oposto.por !== "dado") return "";
  const placares = oposto.rolagens.map((r) => `${r.a} × ${r.b}`).join(", ");
  return game.i18n.format("OP2.Desempate.PorDado", { a: lados.a.nome, b: lados.b.nome, placares });
}
