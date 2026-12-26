/**
 * Teste estendido (Gamma, Testes Estendidos) — só regra, sem Foundry.
 *
 * Uma sequência de testes, um por ação: passou, soma a RA; falhou, conta uma falha. Vence
 * quem junta a meta de pontuação (MP) antes do limite de falhas. Aberto: cada perícia só
 * entra uma vez. Por rodada (os sinos do Krampus): cada um testa uma vez por rodada, a
 * perícia repete, a falha não derruba o teste — machuca todos no fim da rodada — e, ao
 * alcançar a meta, a contagem recomeça na rodada seguinte.
 */

/** Modelos prontos; `faixas` = o que a pontuação final vale, da menor para a maior. */
export const MODELOS_ESTENDIDO = {
  curto: { dt: 10, meta: 20, maxFalhas: 3, aberto: false, porRodada: false, danoFalha: "", faixas: [] },
  medio: { dt: 10, meta: 35, maxFalhas: 3, aberto: false, porRodada: false, danoFalha: "", faixas: [] },
  longo: { dt: 10, meta: 50, maxFalhas: 3, aberto: false, porRodada: false, danoFalha: "", faixas: [] },
  cancelemNatal: {
    dt: 7, meta: 50, maxFalhas: 3, aberto: true, porRodada: false, danoFalha: "",
    faixas: [{ min: 0, chave: "civis3", pd: 0 }, { min: 20, chave: "civis2", pd: 1 }, { min: 35, chave: "civis1", pd: 2 }, { min: 50, chave: "civis0", pd: 3 }],
  },
  silencioSinos: { dt: 10, meta: 10, maxFalhas: 0, aberto: false, porRodada: true, danoFalha: "1d4", faixas: [] },
};

export const ESTENDIDO_VAZIO = () => ({
  ativo: false, nome: "", dt: 10, meta: 20, maxFalhas: 3, aberto: false, porRodada: false, danoFalha: "",
  faixas: [], participantes: [], rodada: 1, base: 0, testes: [], fim: null,
});

/** Quanto o teste soma: RA, ou as duas rolagens mais altas no crítico; falha não soma. */
export function ganhoDoTeste({ sucesso, critico = false, ra = 0, duas = [] }) {
  if (critico) return duas.length ? duas.reduce((t, v) => t + v, 0) : ra;
  return sucesso ? ra : 0;
}

export const pontosDo = (e) => (e?.testes ?? []).filter((t) => t.ciclo === (e.ciclo ?? 0)).reduce((t, x) => t + (Number(x.ganho) || 0), 0) + (Number(e?.base) || 0);
export const falhasDo = (e) => (e?.testes ?? []).filter((t) => !t.sucesso).length;
export const falhasDaRodada = (e) => (e?.testes ?? []).filter((t) => !t.sucesso && t.rodada === e.rodada).length;

/** Perícias que ainda não entraram (só limita no aberto). */
export function periciaLivre(e, chave) {
  return !e?.aberto || !(e.testes ?? []).some((t) => t.chave === chave || (t.ajudas ?? []).includes(chave));
}

/** Este personagem pode testar agora? No modo por rodada, uma vez por rodada. */
export function podeTestar(e, uuid) {
  if (!e?.ativo || e.fim) return false;
  return !e.porRodada || !(e.testes ?? []).some((t) => t.uuid === uuid && t.rodada === e.rodada);
}

/** "sucesso", "fracasso" ou null (segue). Por rodada, alcançar a meta não encerra. */
export function situacaoDo(e) {
  if (pontosDo(e) >= e.meta) return "sucesso";
  if (e.maxFalhas > 0 && falhasDo(e) >= e.maxFalhas) return "fracasso";
  return null;
}

/** A faixa de resultado da pontuação final (a maior que ela alcança), ou null. */
export function faixaDo(e) {
  const pontos = pontosDo(e);
  return [...(e.faixas ?? [])].sort((a, b) => b.min - a.min).find((f) => pontos >= f.min) ?? null;
}

/** Fecha a rodada: o próximo estado e se houve falha (dano em todos). */
export function fecharRodada(e) {
  const alcancou = pontosDo(e) >= e.meta;
  return {
    estado: { ...e, rodada: e.rodada + 1, ...(alcancou ? { ciclo: (e.ciclo ?? 0) + 1, base: 0 } : {}) },
    houveFalha: falhasDaRodada(e) > 0,
    recomecou: alcancou,
  };
}
