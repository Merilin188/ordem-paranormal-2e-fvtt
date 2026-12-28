/**
 * O que está na mão e o que está no corpo (Gamma, p. 84, "Limites de Uso") — só regra,
 * sem Foundry.
 *
 * Um item por mão, a arma de duas mãos ocupa as duas, e de tudo o que se veste só duas
 * peças dão benefício. A Adaptável (p. 85) aceita uma ou duas mãos.
 */
import { MAX_VESTIDOS, vestidos } from "./itens-regras.mjs";
import { municaoDoPacote } from "./municao-regras.mjs";

export const MAOS = ["esquerda", "direita"];

/** Ferramentas da Ordem que se usam na mão (o laser fica em tripés, o laboratório numa maleta). */
export const FERRAMENTAS_DE_MAO = new Set(["camera", "lanternaUV", "infravermelho", "emf", "poRevelador", "radio", "termometro"]);

const DE_VESTIR = /\b(elmo|capacete|m[áa]scara)\b/i;
const DE_DUAS_MAOS = /\b(arco|besta|fuzil|rifle|carabina|espingarda)\b/i;

/** "vestir", "mao" ou "" (munição e remédio injetado não se equipam). */
export function modoDeEquipar(item) {
  if (item?.type === "ferramenta") return "mao";
  const s = item?.system;
  if (item?.type !== "equipamento" || !s || s.temporario || municaoDoPacote(item)) return "";
  if (s.vestuario || (s.armadura > 0 && !s.escudo && !s.arma) || (!s.arma && DE_VESTIR.test(item.name ?? ""))) return "vestir";
  return "mao";
}

/** Quantas mãos o item pede. */
export function maosDoItem(item) {
  if (item?.system?.maos) return item.system.maos;
  return item?.system?.arma && DE_DUAS_MAOS.test(item.name ?? "") ? 2 : 1;
}

/** Uma mão, mas também pode ser usada com as duas. */
export const ehAdaptavel = (item) => maosDoItem(item) === 1 && [...(item?.system?.propriedades ?? [])].includes("adaptavel");

/** Os encaixes possíveis deste item, na ordem em que a janela oferece. */
export function encaixesDe(item) {
  if (modoDeEquipar(item) !== "mao") return [];
  if (maosDoItem(item) === 2) return ["ambas"];
  return ehAdaptavel(item) ? [...MAOS, "ambas"] : [...MAOS];
}

/**
 * O que está em cada mão. O equipado sem mão marcada (ficha antiga) entra na primeira mão
 * livre; o que não couber vai para `sobra`.
 */
export function maosDoAtor(itens) {
  const r = { esquerda: null, direita: null, sobra: [] };
  const naMao = [...(itens ?? [])].filter((i) => i.system?.equipado && modoDeEquipar(i) === "mao");
  const por = (item, maos) => {
    if (maos.some((m) => r[m])) return void r.sobra.push(item);
    for (const m of maos) r[m] = item;
  };
  for (const i of naMao.filter((x) => x.system.mao)) por(i, i.system.mao === "ambas" ? MAOS : [i.system.mao]);
  for (const i of naMao.filter((x) => !x.system.mao)) {
    if (maosDoItem(i) === 2) por(i, MAOS);
    else por(i, [!r.direita ? "direita" : "esquerda"]);
  }
  return r;
}

/** Onde o item está agora: "esquerda", "direita", "ambas", "vestido", "semMao" ou "". */
export function ondeEsta(item, itens) {
  if (!item?.system?.equipado) return "";
  const modo = modoDeEquipar(item);
  if (modo !== "mao") return modo === "vestir" ? "vestido" : "";
  const m = maosDoAtor(itens);
  const em = MAOS.filter((k) => m[k]?.id === item.id);
  return em.length === 2 ? "ambas" : em[0] ?? "semMao";
}

const fora = (item) => ({ _id: item.id, "system.equipado": false, "system.mao": "" });

/**
 * As mudanças para levar o item ao destino ("esquerda", "direita", "ambas", "vestir" ou
 * "guardar"), já guardando o que estava no lugar. Com uma mão só (Mão Comprometida), o
 * que estiver na outra também é guardado.
 */
export function planejarEquipar(itens, item, destino, { umaMao = false } = {}) {
  if (destino === "vestir") {
    const ultimo = Math.max(0, ...[...itens].map((i) => i.system?.vestidoEm ?? 0));
    return [{ _id: item.id, "system.equipado": true, "system.mao": "", "system.vestidoEm": ultimo + 1 }];
  }
  if (destino !== "ambas" && !MAOS.includes(destino)) return [fora(item)];
  const m = maosDoAtor(itens);
  const pede = destino === "ambas" || umaMao ? MAOS : [destino];
  const saem = new Map();
  for (const k of pede) if (m[k] && m[k].id !== item.id) saem.set(m[k].id, m[k]);
  const plano = [...saem.values()].map((i) => {
    // A Adaptável que estava nas duas mãos continua na que sobrou.
    const outra = destino === "esquerda" ? "direita" : "esquerda";
    const fica = !umaMao && destino !== "ambas" && ehAdaptavel(i) && m.esquerda?.id === i.id && m.direita?.id === i.id;
    return fica ? { _id: i.id, "system.equipado": true, "system.mao": outra } : fora(i);
  });
  return [...plano, { _id: item.id, "system.equipado": true, "system.mao": destino }];
}

/** Onde um item equipado sem mão escolhida deve cair (a caixa da ficha do item). */
export function maoLivre(itens, item) {
  if (modoDeEquipar(item) !== "mao") return "";
  const m = maosDoAtor([...itens].filter((i) => i.id !== item.id));
  if (maosDoItem(item) === 2) return m.esquerda || m.direita ? "" : "ambas";
  return !m.direita ? "direita" : !m.esquerda ? "esquerda" : "";
}

/** O verbo da mudança, para o aviso no chat; vazio quando nada mudou de lugar. */
export function mudancaDeUso(item, antes, depois) {
  const vestir = modoDeEquipar(item) === "vestir";
  if (Boolean(antes.equipado) === Boolean(depois.equipado)) {
    return depois.equipado && !vestir && depois.mao && antes.mao !== depois.mao ? "trocou" : "";
  }
  if (depois.equipado) return vestir ? "vestiu" : "sacou";
  return vestir ? "tirou" : "guardou";
}

/* ---- peças de vestir ---- */

/** Quantas peças de vestir a pessoa leva (vestidas ou não), contando as unidades. */
export const pecasDeVestir = (itens) => [...(itens ?? [])].filter((i) => i.type === "equipamento" && i.system?.vestuario && !i.system.temporario)
  .reduce((t, i) => t + (i.system.quantidade ?? 1), 0);

/** Leva mais do que pode aproveitar de uma vez? */
export const vestuarioDemais = (n) => n > MAX_VESTIDOS;

/** As peças vestidas que valem e as que estão no corpo sem dar benefício. */
export function corpoDoAtor(itens) {
  const lista = vestidos(itens);
  const outras = [...(itens ?? [])].filter((i) => i.system?.equipado && modoDeEquipar(i) === "vestir" && !i.system.vestuario);
  return { valem: [...lista.slice(0, MAX_VESTIDOS)], sobra: lista.slice(MAX_VESTIDOS), outras };
}

/* ---- seções do inventário ---- */

export const SECOES = ["armas", "vestuario", "municoes", "medicamentos", "gerais", "paranormais", "ferramentas"];
const DE_REMEDIO = new Set(["curaPV", "curaPD", "protecao", "coagulante"]);

/** Em que seção o item aparece: as mesmas do Arsenal da Van. `pasta` é a de onde ele veio. */
export function secaoDoItem(item, pasta = "") {
  const s = item?.system ?? {};
  if (item?.type === "ferramenta") return "ferramentas";
  if (/paranorma/i.test(pasta)) return "paranormais";
  if (s.arma || s.escudo) return "armas";
  if (municaoDoPacote(item)) return "municoes";
  if (s.temporario || (s.usos ?? []).some((u) => DE_REMEDIO.has(u.tipo))) return "medicamentos";
  return modoDeEquipar(item) === "vestir" ? "vestuario" : "gerais";
}
