/**
 * O que cada condição do Gamma faz nos dados — só regra, sem Foundry.
 *
 * `passos`: reduções que entram sozinhas na ficha (atributo, perícia ou todos).
 * `contra`: o que muda no ataque de quem mira alguém com a condição.
 * As que não têm número (Atordoado, Dominado, Influenciado…) são só o marcador: o
 * que fazem está no texto do guia.
 */
export const PASSOS_CONDICAO = {
  agarrado: { luta: -1, pontaria: -1 },
  caido: { luta: -1 },
  cego: { luta: -2, pontaria: -2, acrobacia: -2, atletismo: -2, percepcao: -2 },
  distraido: { percepcao: -2 },
  exausto: { fisico: -2 },
  fatigado: { fisico: -1 },
  lento: { acrobacia: -2, atletismo: -2, luta: -2 },
  ofuscado: { luta: -1, pontaria: -1, percepcao: -1 },
  surdo: { percepcao: -2 },
};

const ATRIBUTOS = new Set(["fisico", "mente", "emocao"]);

/** `[{id, alvo, valor}]` das condições ativas que mexem em passo. */
export function passosDasCondicoes(statuses) {
  const lista = [];
  for (const id of statuses ?? []) {
    // Exausto já inclui o que Fatigado faz.
    if (id === "fatigado" && statuses.has?.("exausto")) continue;
    for (const [alvo, valor] of Object.entries(PASSOS_CONDICAO[id] ?? {})) lista.push({ id, alvo, valor });
  }
  return lista;
}

/** Soma as reduções por atributo e perícia. */
export function somarPassos(lista) {
  const r = { atributo: {}, pericia: {} };
  for (const { alvo, valor } of lista) {
    const grupo = ATRIBUTOS.has(alvo) ? r.atributo : r.pericia;
    grupo[alvo] = (grupo[alvo] ?? 0) + valor;
  }
  return r;
}

const INDEFESAS = ["indefeso", "inconsciente", "paralisado"];

/**
 * O que o alvo dá a quem o ataca: passos no teste, dados de bônus e o porquê
 * (id da condição). Corpo a corpo contra caído: +1 passo. Invisível: −2. Indefeso
 * (ou inconsciente/paralisado, que deixam indefeso): +d10.
 */
export function vantagensPeloAlvo(statuses, { distancia = false } = {}) {
  const tem = (id) => Boolean(statuses?.has?.(id));
  const r = { passos: 0, dados: [], motivos: [] };
  if (!distancia && tem("caido")) { r.passos += 1; r.motivos.push({ id: "caido", passos: 1 }); }
  if (tem("invisivel")) { r.passos -= 2; r.motivos.push({ id: "invisivel", passos: -2 }); }
  const indefesa = INDEFESAS.find(tem);
  if (indefesa) { r.dados.push("d10"); r.motivos.push({ id: indefesa, dado: "d10" }); }
  return r;
}

/**
 * Condições que só a habilidade de uma criatura dá (Sentenciar, do Krampus): ficam fora
 * das listas até alguém recebê-las, e só o mestre as tira.
 */
export const SO_DO_MESTRE = new Set(["sentenciado"]);
export const apareceNaFicha = (id, ativa) => Boolean(ativa) || !SO_DO_MESTRE.has(id);

/** Condições que tiram as ações (reações continuam). */
export const SEM_ACAO = ["morto", "inconsciente", "moribundo", "paralisado", "atordoado", "distraido"];
export const semAcao = (statuses) => SEM_ACAO.find((id) => statuses?.has?.(id)) ?? null;
