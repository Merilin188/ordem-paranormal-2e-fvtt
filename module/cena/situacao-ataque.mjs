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
 * @param {{dt: number}} [s.objeto]  ataque sem alvo, contra um objeto
 * @returns {{dt: number, passos: number, dados: string[], motivos: {chave: string, dados?: object}[]}}
 */
export function situacaoDoAtaque({
  distancia, longe = false, cobertura = false, ocultacao = "nenhuma", vantagem = false, primeiro = false,
  propriedades = [], statusAlvo = null, objeto = null,
}) {
  // Sem alvo: a DT é a do objeto, que já conta movimento e alcance longo (o mestre pode mudar).
  let dt = objeto ? objeto.dt : DT_ATAQUE_BASE;
  let passos = 0;
  const dados = [];
  const motivos = [];
  const passo = (n, chave) => { passos += n; motivos.push({ chave, dados: { passos: n > 0 ? `+${n}` : String(n) } }); };
  if (longe && distancia && !objeto) { dt += 3; motivos.push({ chave: "Longe" }); }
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

/**
 * Atacar um objeto (Gamma, p. 69): a DT vem do tamanho, +3 em movimento e +3 em alcance longo. RD e PV
 * são do objeto comum e do resistente (porta de madeira, porta de ferro).
 */
export const OBJETOS = {
  minusculo: { dt: 10, comum: { rd: 0, pv: 2 }, resistente: { rd: 5, pv: 5 } },
  pequeno: { dt: 10, comum: { rd: 0, pv: 10 }, resistente: { rd: 5, pv: 10 } },
  medio: { dt: 7, comum: { rd: 5, pv: 20 }, resistente: { rd: 10, pv: 20 } },
  grande: { dt: 7, comum: { rd: 5, pv: 50 }, resistente: { rd: 10, pv: 50 } },
  enorme: { dt: 7, comum: { rd: 5, pv: 100 }, resistente: { rd: 10, pv: 100 } },
  colossal: { dt: 7, comum: { rd: 5, pv: 200 }, resistente: { rd: 10, pv: 200 } },
};

/** De perto, o enorme e o colossal são acertados sem teste: a rolagem só diz o dano. */
export const objetoAcertaSozinho = (tamanho, longe = false) => ["enorme", "colossal"].includes(tamanho) && !longe;

/** A DT do objeto (0 = acerta sozinho). */
export function dtDoObjeto(tamanho, { movimento = false, longe = false } = {}) {
  if (objetoAcertaSozinho(tamanho, longe)) return 0;
  const { dt } = OBJETOS[tamanho] ?? OBJETOS.medio;
  // No enorme em alcance longo a tabela já traz a DT 7 (não soma o alcance).
  return dt + (movimento ? 3 : 0) + (longe && !["enorme", "colossal"].includes(tamanho) ? 3 : 0);
}
