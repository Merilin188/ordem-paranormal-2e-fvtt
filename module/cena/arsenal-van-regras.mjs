/**
 * Arsenal da Van (Gamma) — só regra, sem Foundry.
 *
 * Preço e riqueza: cada faixa de riqueza dá tantos itens de cada preço; a vaga de um
 * preço também serve para um item mais barato. As ferramentas da Ordem não têm preço.
 * Sem tempo, cada agente troca ou pega até dois itens.
 */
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
