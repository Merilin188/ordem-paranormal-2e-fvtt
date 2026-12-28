/**
 * Condição que passa sozinha (Taser, Máscara Espelhada…): vale o resto desta rodada e a
 * seguinte inteira. No combate, a virada de rodada a tira; fora dele, o fim do combate
 * ou o mestre.
 */
import { SYSTEM_ID } from "../config.mjs";
import { comoMestre, registrarAcaoDeMestre } from "../ui/socket.mjs";
import { souOMestre } from "../ui/janelas.mjs";

const CHAVE = "condicoesTemporarias";

/** Pura: na virada, o que fica (com uma rodada a menos) e o que acaba. */
export function passarRodada(lista = []) {
  const ficam = [];
  const acabam = [];
  for (const c of lista) (c.restam > 0 ? ficam.push({ ...c, restam: c.restam - 1 }) : acabam.push(c.condicao));
  return { ficam, acabam };
}

export const condicaoPorRodada = (ator, condicao, rodadas = 1) =>
  comoMestre("op2CondicaoTemporaria", { uuid: ator.uuid, condicao, rodadas });

async function gravar(ator, lista) {
  if (lista.length) await ator.setFlag(SYSTEM_ID, CHAVE, lista);
  else await ator.unsetFlag(SYSTEM_ID, CHAVE);
}

/** Chamado pelo combate na virada da rodada (só no cliente do mestre). */
export async function virarRodadaDasCondicoes(combate, { tudo = false } = {}) {
  const { definirCondicao } = await import("./ferimentos.mjs");
  for (const ator of new Set([...(combate?.combatants ?? [])].map((c) => c.actor).filter(Boolean))) {
    const lista = ator.getFlag(SYSTEM_ID, CHAVE);
    if (!Array.isArray(lista) || !lista.length) continue;
    const { ficam, acabam } = tudo ? { ficam: [], acabam: lista.map((c) => c.condicao) } : passarRodada(lista);
    await gravar(ator, ficam);
    for (const c of acabam) await definirCondicao(ator, c, false);
  }
}

export function registrarCondicaoTemporaria() {
  registrarAcaoDeMestre("op2CondicaoTemporaria", async ({ uuid, condicao, rodadas = 1 }) => {
    const ator = await fromUuid(uuid);
    if (!ator) return;
    const { definirCondicao } = await import("./ferimentos.mjs");
    await definirCondicao(ator, condicao, true);
    const outras = (ator.getFlag(SYSTEM_ID, CHAVE) ?? []).filter((c) => c.condicao !== condicao);
    await gravar(ator, [...outras, { condicao, restam: rodadas }]);
  });
  Hooks.on("deleteCombat", (combate) => {
    if (souOMestre()) void virarRodadaDasCondicoes(combate, { tudo: true });
  });
}
