/**
 * Tipos de dano do Gamma, proteções por tipo e redução de dano com exceções — só
 * regra, sem Foundry. `dano` = `{ tipo, fogo, elemento, pungente }`: `fogo` diz que
 * veio de arma de fogo; `elemento`, que é paranormal. Tipo vazio = ninguém informou.
 */
export const TIPOS_DANO = [
  "absorcao", "corte", "eletricidade", "emocional", "fogo", "frio", "hemorragia",
  "impacto", "perfuracao", "quimico", "radiacao",
];
/** O que um item de proteção cobre: um tipo de dano, ou "balistica" (perfuração de arma de fogo). */
export const PROTECOES = [...TIPOS_DANO, "balistica"];
export const ELEMENTOS = ["conhecimento", "energia", "medo", "morte", "sangue"];

/** Habilidades de arma que o sistema aplica ou mostra. */
export const PROPRIEDADES_ARMA = [
  "adaptavel", "agil", "alongada", "arremessavel", "cruel", "desbalanceada", "disparo", "dupla",
  "fogo", "funcional", "pequena", "pungente", "rajada", "recargaLivre", "certeira", "curtaMelhor",
];

/** A proteção vale para este dano? true, false ou null (tipo não informado). Vazia = qualquer dano físico. */
export function protege(protecao, dano = {}) {
  if (!protecao) return dano.tipo !== "emocional";
  if (!dano.tipo) return null;
  if (protecao === "balistica") return dano.tipo === "perfuracao" && Boolean(dano.fogo);
  if (protecao === "perfuracao") return dano.tipo === "perfuracao" && !dano.fogo;
  return protecao === dano.tipo;
}

/** As exceções da redução: do texto salvo na ficha para a lista de ids. */
export const excecoesDaReducao = (texto) => String(texto ?? "").split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);

/** A perfuração que não veio de arma de fogo (flecha, faca, garra): exceção própria. */
export const PERFURACAO_SEM_FOGO = "perfuracao-sem-fogo";

/**
 * O dano passa por cima da redução? `excecoes`: texto com tipos, elementos ou
 * "perfuracao-sem-fogo", separados por vírgula. null = não dá para saber.
 */
export function ignoraReducao(excecoes, dano = {}) {
  const lista = excecoesDaReducao(excecoes);
  if (!lista.length) return false;
  if (dano.elemento && lista.includes(dano.elemento)) return true;
  if (!dano.tipo) return null;
  if (lista.includes(dano.tipo)) return true;
  return lista.includes(PERFURACAO_SEM_FOGO) && dano.tipo === "perfuracao" && !dano.fogo;
}

/** O dano depois da redução; arma pungente ignora 5 pontos dela. */
export function reduzirDano(quantidade, reducao, { pungente = false } = {}) {
  return Math.max(0, quantidade - Math.max(0, (reducao ?? 0) - (pungente ? 5 : 0)));
}

/** Treinamento da arma, na ordem das tabelas do Arsenal. */
export const TREINOS_ARMA = ["simples", "tatica", "historica", "pesada"];
