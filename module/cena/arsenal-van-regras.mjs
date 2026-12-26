/**
 * Arsenal da Van (Gamma) — só regra, sem Foundry.
 *
 * Preço e riqueza: cada faixa de riqueza dá tantos itens de cada preço; a vaga de um
 * preço também serve para um item mais barato. As ferramentas da Ordem não têm preço.
 * Sem tempo, cada agente troca ou pega até dois itens.
 */
import { TREINOS_ARMA } from "./tipos-dano.mjs";

export const ROMANO = ["", "I", "II", "III", "IV", "V", "VI"];
const TUDO = Infinity;
/** Itens por preço (I, II, III…) em cada faixa de riqueza (p. 82). */
export const RIQUEZAS = {
  peRapado: [2],
  humilde: [4, 2],
  classeMedia: [6, 3, 1],
  confortavel: [8, 3, 2, 1],
  abastado: [10, 3, 3, 2, 1],
  rico: [TUDO, 3, 3, 3, 2, 1],
  magnata: [TUDO, 3, 3, 3, 3, 2],
};
export const TROCAS_SEM_TEMPO = 2;

/** Vagas de preço `p` ou maior, e itens de preço `p` ou maior. */
const vagasDesde = (vagas, p) => vagas.slice(p - 1).reduce((t, v) => t + v, 0);
const itensDesde = (precos, p) => precos.filter((x) => x >= p).length;

/** A lista de preços cabe na riqueza? (preço 0 não conta) */
export function cabeNaRiqueza(precos, riqueza) {
  const vagas = RIQUEZAS[riqueza];
  if (!vagas) return true;
  const contam = precos.filter((p) => p > 0);
  return ROMANO.slice(1).every((_, i) => itensDesde(contam, i + 1) <= vagasDesde(vagas, i + 1));
}

/**
 * Contagem por preço para mostrar: o item ocupa a vaga do próprio preço e, cheia ela, a
 * de um preço maior. `usados` já leva em conta o que transbordou.
 */
export function contagemPorPreco(precos, riqueza) {
  const vagas = RIQUEZAS[riqueza];
  if (!vagas) return [];
  const usados = vagas.map(() => 0);
  for (const p of [...precos].filter((x) => x > 0).sort((a, b) => b - a)) {
    let i = p - 1;
    while (i < vagas.length && usados[i] >= vagas[i]) i += 1;
    if (i < vagas.length) usados[i] += 1;
  }
  return vagas.map((max, i) => ({ preco: i + 1, romano: ROMANO[i + 1], usados: usados[i], max, infinito: max === TUDO, cheio: usados[i] >= max }));
}

/** "folga", "quase" (80% ou mais, ou falta um) ou "cheio" — a cor do medidor. */
export function nivelDoMedidor(usados, max) {
  if (max === TUDO) return "folga";
  if (usados >= max) return "cheio";
  return max > 1 && (usados >= max * 0.8 || max - usados <= 1) ? "quase" : "folga";
}

/**
 * Pode pegar? Devolve o motivo que impede, ou "" (e `lento` se passar do limite de carga).
 * @param {object} p
 */
export function podePegar({ preco = 0, espacos = 0, cargaExtra = 0, precos = [], usados = 0, limite = 0, maximo = limite * 2,
  modo = "calma", trocas = 0, regra = "riqueza", riqueza = "humilde", comOutro = false }) {
  if (comOutro) return { motivo: "ComOutro" };
  if (modo === "semTempo" && trocas >= TROCAS_SEM_TEMPO) return { motivo: "SemTrocas" };
  if (regra === "riqueza" && !cabeNaRiqueza([...precos, preco], riqueza)) return { motivo: "SemVaga" };
  const novo = usados + espacos;
  if (novo > maximo + cargaExtra * 2) return { motivo: "SemEspaco" };
  return { motivo: "", lento: espacos > 0 && novo > limite + cargaExtra };
}

/**
 * As contas do agente com o rascunho dele por cima: o que vai pegar entra, o que vai
 * devolver sai, e devolver algo pego nesta visita devolve também a troca.
 * @param {{usados: number, limite: number, precos: number[], trocas: number}} base
 * @param {{pegar: object[], devolver: object[]}} plano `{ espacos, cargaExtra, preco, n, daVisita }`
 */
export function comRascunho({ usados, limite, precos, trocas }, { pegar = [], devolver = [] }) {
  const lista = [...precos];
  for (const i of devolver) {
    usados -= (i.espacos ?? 0) * i.n;
    limite -= i.cargaExtra ?? 0;
    trocas -= Math.min(i.n, i.daVisita ?? 0);
    for (let v = 0; v < i.n; v += 1) {
      const onde = lista.indexOf(i.preco);
      if (i.preco && onde >= 0) lista.splice(onde, 1);
    }
  }
  for (const i of pegar) {
    usados += (i.espacos ?? 0) * i.n;
    limite += i.cargaExtra ?? 0;
    trocas += i.n;
    if (i.preco) lista.push(...Array(i.n).fill(i.preco));
  }
  return { usados, limite, maximo: limite * 2, acima: usados > limite, precos: lista, trocas: Math.max(0, trocas) };
}

/** O que impede de confirmar o rascunho, ou "". */
export function impedeConfirmar({ usados, maximo, precos, trocas }, { modo = "calma", regra = "carga", riqueza = "humilde" } = {}) {
  if (modo === "semTempo" && trocas > TROCAS_SEM_TEMPO) return "Trocas";
  if (usados > maximo) return "Espaco";
  return regra === "riqueza" && !cabeNaRiqueza(precos, riqueza) ? "Vaga" : "";
}

/** O personagem do jogador primeiro, depois os outros em ordem alfabética. */
export const ordenarAgentes = (agentes, meuId = null) => [...agentes].sort((a, b) => (b.id === meuId) - (a.id === meuId)
  || a.name.localeCompare(b.name, "pt-BR"));

/** Nome sem acento, caixa ou pontuação — para casar o arquivo da imagem com o item. */
export const semAcento = (t) => String(t ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Para cada item, a imagem cujo nome de arquivo bate com o dele. */
export function casarImagens(itens, arquivos) {
  const mapa = new Map(arquivos.map((f) => {
    const nome = decodeURIComponent(String(f)).split("/").pop().replace(/\.[^.]+$/, "");
    return [semAcento(nome), f];
  }));
  return itens.map((i) => ({ id: i.id, img: mapa.get(semAcento(i.name)) })).filter((x) => x.img);
}

/* ---- tabelas do livro e filtros ---- */

/**
 * As armas nas tabelas do Arsenal: por treinamento e, dentro dele, corpo a corpo antes de
 * à distância, uma mão antes de duas. Sem classe informada, vão para o fim (treino "").
 */
export function tabelasDeArmas(itens) {
  return [...TREINOS_ARMA, ""].map((treino) => {
    const daClasse = itens.filter((i) => (i.system.treino ?? "") === treino);
    const tabelas = [false, true].flatMap((distancia) => [1, 2, 0].map((maos) => ({
      distancia, maos, itens: daClasse.filter((i) => Boolean(i.system.distancia) === distancia && (i.system.maos ?? 0) === maos),
    }))).filter((t) => t.itens.length);
    return { treino, tabelas };
  }).filter((c) => c.tabelas.length);
}

export const FILTROS_DA_VAN = () => ({ busca: "", pasta: "", posso: false, leve: false, comigo: false, categorias: [], espacos: [], dano: "", pericia: "" });

/** "ate" (meio espaço ou nada), "um" ou "dois" (dois ou mais). */
export const faixaDeEspaco = (n) => (n < 1 ? "ate" : n < 2 ? "um" : "dois");

/** O item passa nos filtros? `d` é o resumo dele: { busca, pasta, bloqueado, lento, comigo, preco, espacos, danos, pericias }. */
export function passaNosFiltros(d, f) {
  if (f.busca && !semAcento(f.busca).split(" ").every((t) => d.busca.includes(t))) return false;
  if (f.pasta && d.pasta !== f.pasta) return false;
  if (f.posso && d.bloqueado) return false;
  if (f.leve && (d.bloqueado || d.lento)) return false;
  if (f.comigo && !d.comigo) return false;
  if (f.categorias.length && !f.categorias.includes(d.preco)) return false;
  if (f.espacos.length && !f.espacos.includes(faixaDeEspaco(d.espacos))) return false;
  if (f.dano && !d.danos.includes(f.dano)) return false;
  return !f.pericia || d.pericias.includes(f.pericia);
}

/** Quantos filtros estão ligados (a busca conta um; a aba da pasta não conta). */
export const filtrosLigados = (f) => Number(Boolean(f.busca)) + Number(f.posso) + Number(f.leve) + Number(f.comigo)
  + f.categorias.length + f.espacos.length + Number(Boolean(f.dano)) + Number(Boolean(f.pericia));
