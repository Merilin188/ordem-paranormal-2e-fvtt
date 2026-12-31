/**
 * Ímpeto gasto DEPOIS de rolar: quando um dado a mais ainda pode virar o resultado.
 * Só regra, sem Foundry.
 *
 * O livro diz "+d4 em um teste" por um espaço, como ação livre, sem dizer se antes ou depois da
 * rolagem (docs/LACUNAS.md, Gamma). Gastar depois precisa entrar no mesmo teste: rolado por
 * fora, a falha já tinha cobrado a consequência (o dado de esconderijo perdido).
 */
import { MAX_DADOS_CONTADOS } from "../config.mjs";
import { motivoSemLugar } from "../dice/limites.mjs";
import { faces } from "../dice/escada.mjs";

/** O dado de cada gasto de Ímpeto num teste: 1 espaço = +d4; 2 espaços = +d10 (barra de 5). */
export const DADO_DO_IMPETO = { 1: "d4", 2: "d10" };

/** A maior soma possível com mais um dado no máximo dele (contam os três maiores). */
export function melhorSomaCom(valores, facesDoDado) {
  return [...valores, facesDoDado].sort((a, b) => b - a).slice(0, MAX_DADOS_CONTADOS).reduce((t, v) => t + v, 0);
}

/**
 * Os gastos que ainda podem mudar o resultado: alcançar a DT, ou desfazer a falha crítica
 * (que exige todos os dados em 1).
 * @param {object} t
 * @param {number[]} t.valores       resultados que contam (sem pavor nem anulados)
 * @param {{tipo: string}[]} t.componentes
 * @param {number|null} t.dt
 * @param {boolean} t.sucesso
 * @param {boolean} [t.falhaCritica]
 * @param {number} [t.modificador]
 * @param {number} t.disponivel      espaços preenchidos
 * @param {boolean} [t.temD10]       barra de 5 espaços
 * @returns {{n: number, dado: string}[]}
 */
export function impetoQueMuda({ valores, componentes, dt, sucesso, falhaCritica = false, modificador = 0, disponivel, temD10 = false }) {
  if (dt === null || dt === undefined || sucesso || !valores.length || motivoSemLugar(componentes)) return [];
  return Object.entries(DADO_DO_IMPETO)
    .map(([n, dado]) => ({ n: Number(n), dado }))
    .filter(({ n, dado }) => n <= disponivel && (n === 1 || temD10)
      && (falhaCritica || melhorSomaCom(valores, faces(dado)) + modificador >= dt));
}
