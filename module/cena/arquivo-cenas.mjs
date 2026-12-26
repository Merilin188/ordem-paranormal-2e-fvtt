/**
 * Arquivar cenas: a que já foi jogada sai do topo dos seletores (investigação, perseguição,
 * furtividade) e vai para o grupo "Arquivadas", no fim. Nada se apaga. Só regra, sem Foundry.
 */

const natural = (a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR", { numeric: true });

/** Em jogo primeiro, depois as que vão acontecer (Cena 1, Cena 2…), as arquivadas por último. */
export const ordenarCenas = (cenas) => {
  const peso = (c) => (c.arquivada ? 2 : c.emJogo ? 0 : 1);
  return [...cenas].sort((a, b) => peso(a) - peso(b) || natural(a, b));
};

/** Os grupos do seletor, sem os vazios; com um grupo só, ele vem sem rótulo. */
export function gruposDeCenas(cenas, { ordenar = true } = {}) {
  const lista = ordenar ? ordenarCenas(cenas) : [...cenas];
  const grupos = [
    { chave: "emJogo", cenas: lista.filter((c) => c.emJogo && !c.arquivada) },
    { chave: "proximas", cenas: lista.filter((c) => !c.emJogo && !c.arquivada) },
    { chave: "arquivadas", cenas: lista.filter((c) => c.arquivada) },
  ].filter((g) => g.cenas.length);
  return grupos.map((g) => ({ ...g, rotulo: grupos.length === 1 && g.chave !== "arquivadas" ? "" : `OP2.Arquivo.${g.chave}` }));
}
