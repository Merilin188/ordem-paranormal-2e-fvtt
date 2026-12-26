/**
 * A situação de um ataque (Gamma): distância, cobertura, ocultação, vantagem tática,
 * condições do alvo e habilidades da arma viram DT, passos e dados — cada um com o
 * motivo que o card mostra. Só regra, sem Foundry.
 */
import { vantagensPeloAlvo } from "./condicoes-regras.mjs";

export const DT_ATAQUE_BASE = 7;

/**
 * @param {object} s
 * @param {boolean} s.distancia    ataque à distância (Pontaria)
 * @param {boolean} [s.longe]      alvo em outra zona / alcance longo
 * @param {boolean} [s.cobertura]  alvo com cobertura leve
 * @param {"nenhuma"|"leve"|"total"} [s.ocultacao]
 * @param {boolean} [s.vantagem]   vantagem tática
 * @param {boolean} [s.primeiro]   alongada: primeiro ataque contra quem ainda não atacou
 * @param {string[]} [s.propriedades] habilidades da arma
 * @param {Set<string>} [s.statusAlvo]
 * @returns {{dt: number, passos: number, dados: string[], motivos: {chave: string, dados?: object}[]}}
 */
export function situacaoDoAtaque({
  distancia, longe = false, cobertura = false, ocultacao = "nenhuma", vantagem = false, primeiro = false,
  propriedades = [], statusAlvo = null,
}) {
  let dt = DT_ATAQUE_BASE;
  let passos = 0;
  const dados = [];
  const motivos = [];
  const passo = (n, chave) => { passos += n; motivos.push({ chave, dados: { passos: n > 0 ? `+${n}` : String(n) } }); };
  if (longe && distancia) { dt += 3; motivos.push({ chave: "Longe" }); }
  if (cobertura) { dt += 3; motivos.push({ chave: "Cobertura" }); }
  if (ocultacao === "leve") passo(-1, "OcultacaoLeve");
  if (ocultacao === "total") passo(-2, "OcultacaoTotal");
  if (vantagem) passo(1, "Vantagem");
  if (propriedades.includes("desbalanceada")) passo(-1, "Desbalanceada");
  if (propriedades.includes("alongada") && primeiro) passo(1, "Alongada");
  if (propriedades.includes("curtaMelhor") && distancia && !longe) passo(1, "CurtaMelhor");
  const alvo = vantagensPeloAlvo(statusAlvo, { distancia });
  passos += alvo.passos;
  dados.push(...alvo.dados);
  for (const m of alvo.motivos) motivos.push({ chave: m.dado ? "AlvoDado" : "AlvoPasso", dados: { condicao: m.id, dado: m.dado, passos: m.passos > 0 ? `+${m.passos}` : String(m.passos) } });
  return { dt, passos, dados, motivos };
}
