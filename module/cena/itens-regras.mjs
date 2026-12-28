/**
 * O que os itens do inventário mudam sozinhos nos testes (Gamma, Arsenal da Van) — só
 * regra, sem Foundry.
 *
 * O item é reconhecido pelo NOME ("Gazua", "Gazua velha"): assim vale também para o que
 * a mesa cria à mão, sem marcar nada na ficha dele.
 */
const PAPEIS = {
  gazua: /gazua/i,
  decodificador: /decodificador/i,
  estojo: /estojo\s+de\s+disfarce/i,
  maleta: /maleta|kit\s+m[eé]dico/i,
  // A Lanterna de Estouro Ultravioleta também ilumina como uma comum, sem gastar carga.
  lanterna: /^lanterna/i,
  celular: /celular|smartphone/i,
  oculos: /[oó]culos\s+escuros/i,
  jaqueta: /jaqueta\s+de\s+couro/i,
  kit: /kit\s+de\s+primeiros\s+socorros/i,
};

export const temPapel = (item, papel) => Boolean(PAPEIS[papel]?.test(String(item?.name ?? "").trim()));

/** O item do ator que faz este papel (com `vestido`, só se estiver em uso e valendo), ou null. */
export function itemCom(ator, papel, { vestido = false } = {}) {
  const itens = [...(ator?.items ?? [])];
  return itens.find((i) => ["equipamento", "ferramenta"].includes(i.type) && temPapel(i, papel)
    && (!vestido || valendo(i, itens)) && (i.system?.quantidade ?? 1) > 0) ?? null;
}

/** Perícias de teste social (Carisma, Enganação, Intimidar). */
export const SOCIAIS = new Set(["persuasao", "enganacao", "intimidar"]);

/* ---- luz da cena ---- */

export const LUZES = ["clara", "penumbra", "escuridao"];
/** Perícias que dependem de enxergar: a falta de luz já vem marcada nelas. */
const PRECISA_VER = new Set(["percepcao", "pesquisar", "acrobacia", "atletismo", "crime", "medicina", "maquinas", "tecnologia"]);

/** Do escuro do mapa (0 a 1) para o nível de luz, quando o mestre não escolheu um. */
export function luzDoEscuro(escuro = 0) {
  if (escuro >= 0.75) return "escuridao";
  return escuro >= 0.4 ? "penumbra" : "clara";
}

/** A luz que o personagem tem: a lanterna resolve; o celular melhora um nível. */
export function luzComItens(luz, { lanterna = false, celular = false } = {}) {
  if (lanterna || !LUZES.includes(luz)) return "clara";
  return celular ? LUZES[Math.max(0, LUZES.indexOf(luz) - 1)] : luz;
}

/* ---- o que falta ao personagem neste teste ---- */

/** Perícia → o item que ela pede. `uso` = para o que é; sem `uso`, vale sempre. */
const PEDE = [
  { id: "maleta", pericia: "medicina" },
  { id: "gazua", pericia: "crime", uso: "fechadura" },
  { id: "decodificador", pericia: "tecnologia", uso: "dispositivo" },
  { id: "estojo", pericia: "enganacao", uso: "disfarce" },
];

/**
 * As reduções que o inventário e a luz impõem ao teste. `ativa`: já entra (o teste é
 * mesmo daquilo); inativa: o diálogo oferece, porque só a mesa sabe se é o caso
 * ("este Crime é para abrir uma fechadura?").
 * @param {{pericia: string, tem?: (papel: string) => boolean, uso?: string, luz?: string, tipoDeTeste?: string}} teste
 */
export function exigenciasDoTeste({ pericia, tem = () => false, uso = "", luz = "clara", tipoDeTeste = "" }) {
  const lista = [];
  // Primeiros Socorros já faz a própria conta da maleta.
  if (uso !== "primeiros-socorros") {
    for (const p of PEDE) {
      if (p.pericia !== pericia || tem(p.id)) continue;
      lista.push({ id: p.id, passos: -2, ativa: !p.uso || p.uso === uso });
    }
  }
  // No ataque, a falta de luz é a ocultação do alvo (já perguntada na janela do ataque).
  if (tipoDeTeste !== "ataque" && luz !== "clara") {
    lista.push({ id: luz, passos: luz === "escuridao" ? -2 : -1, ativa: PRECISA_VER.has(pericia) });
  }
  return lista;
}

export const somarExigencias = (lista = []) => lista.reduce((t, e) => t + (e.ativa ? e.passos : 0), 0);

/* ---- itens vestidos ---- */

export const MAX_VESTIDOS = 2;
/** O que está vestido e conta no limite (o remédio injetado não conta). */
export const vestidos = (itens) => [...(itens ?? [])].filter((i) => i.type === "equipamento"
  && i.system?.vestuario && i.system.equipado && !i.system.temporario)
  // Na ordem em que foram vestidos: é o terceiro a entrar que fica sem benefício (p. 84).
  .sort((a, b) => (a.system.vestidoEm ?? 0) - (b.system.vestidoEm ?? 0));
/** Os vestidos que valem: os dois primeiros; o terceiro não dá benefício. */
export function semBeneficio(item, itens) {
  if (!item?.system?.vestuario || !item.system.equipado || item.system.temporario) return false;
  return vestidos(itens).findIndex((i) => i.id === item.id) >= MAX_VESTIDOS;
}
/** Equipado e valendo. */
export const valendo = (item, itens) => Boolean(item?.system?.equipado) && !semBeneficio(item, itens);

/** Jaqueta de Couro: a próxima rolagem mais alta que ainda não entrou na pontuação. */
export function rolagemAMais(resultados, jaContados) {
  return [...resultados].sort((a, b) => b - a)[jaContados] ?? 0;
}
