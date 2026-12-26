/**
 * Criatura com fases (Krampus): ao zerar os PV, a próxima fase começa com os PV dela, e o
 * dano que sobrou não passa. Quem estava preso é solto.
 */
import { SYSTEM_ID } from "../config.mjs";
import { faseDaCriatura } from "../data/ataque-criatura.mjs";

const L = (k, d) => (d ? game.i18n.format(`OP2.Criatura.${k}`, d) : game.i18n.localize(`OP2.Criatura.${k}`));
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));

export async function proximaFase(criatura) {
  const fase = faseDaCriatura(criatura?.system);
  if (!game.user.isGM || !fase?.proxima) return;
  await criatura.update({
    "system.faseAtual": fase.n + 1,
    "system.recursos.pv.max": fase.proxima.pv, "system.recursos.pv.value": fase.proxima.pv,
  });
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: criatura }), whisper: ChatMessage.getWhisperRecipients("GM"),
    content: `<div class="op2 op2-card"><header class="op2-card__topo"><span class="op2-tag op2-tag--pequena">${esc(criatura.name)}</span></header>
      <p class="op2-card__texto">${esc(L("FaseComecou", { n: fase.n + 1, total: fase.total, pv: fase.proxima.pv }))}${fase.proxima.dado ? ` ${esc(L("DadoDaFase", { n: fase.n + 1, dado: fase.proxima.dado }))}` : ""}</p></div>`,
    flags: { [SYSTEM_ID]: { tipo: "fase-criatura" } },
  });
}

/** PV da criatura a zero: o mestre decide se a fase seguinte começa. */
async function aoZerar(criatura) {
  const fase = faseDaCriatura(criatura.system);
  if (!fase?.proxima) return;
  const sim = await foundry.applications.api.DialogV2.confirm({
    window: { title: criatura.name, icon: "fa-solid fa-forward" }, classes: ["op2", "op2-dlg"], rejectClose: false,
    content: `<p>${esc(L("FasePergunta", { n: fase.n, proxima: fase.n + 1, pv: fase.proxima.pv }))}</p>`,
  });
  if (sim) await proximaFase(criatura);
}

export function registrarFasesDeCriatura() {
  Hooks.on("updateActor", (ator, mudancas) => {
    if (ator.type !== "criatura" || game.users.activeGM?.id !== game.user.id) return;
    if (foundry.utils.getProperty(mudancas, "system.recursos.pv.value") === 0) void aoZerar(ator);
  });
}
