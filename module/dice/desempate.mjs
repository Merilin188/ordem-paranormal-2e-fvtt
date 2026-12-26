/**
 * Empate em teste oposto (Gamma): vence quem tem a maior rolagem alta (RA); se também
 * empatar, cada um rola de novo o seu maior dado, até um tirar mais. Sem Foundry: quem
 * chama passa a função que rola.
 */
import { faces } from "./escada.mjs";

/** O maior dado (em faces) que valeu no teste. */
export function maiorDado(dados) {
  const validos = (dados ?? []).filter((d) => d?.dado && !d.pavor && !d.consumido);
  return validos.reduce((m, d) => (faces(d.dado) > faces(m) ? d.dado : m), "d4");
}

/** "a", "b" ou "empate" (total e RA iguais). Cada lado: `{ total, ra }`. */
export function vencedorPorRA(a, b) {
  if (a.total !== b.total) return a.total > b.total ? "a" : "b";
  if ((a.ra ?? 0) !== (b.ra ?? 0)) return (a.ra ?? 0) > (b.ra ?? 0) ? "a" : "b";
  return "empate";
}

/**
 * Resolve o oposto até haver vencedor.
 * @param {{total: number, ra: number, dado: string}} a
 * @param {{total: number, ra: number, dado: string}} b
 * @param {(dado: string) => Promise<number>} rolar
 * @returns {Promise<{vencedor: "a"|"b", por: "total"|"ra"|"dado", rolagens: {a: number, b: number}[]}>}
 */
export async function resolverOposto(a, b, rolar) {
  const v = vencedorPorRA(a, b);
  if (v !== "empate") return { vencedor: v, por: a.total === b.total ? "ra" : "total", rolagens: [] };
  const rolagens = [];
  for (let i = 0; i < 50; i++) {
    const r = { a: await rolar(a.dado), b: await rolar(b.dado) };
    rolagens.push(r);
    if (r.a !== r.b) return { vencedor: r.a > r.b ? "a" : "b", por: "dado", rolagens };
  }
  return { vencedor: "b", por: "dado", rolagens };
}
