/**
 * Criatura com fases (Krampus): ao zerar os PV, a próxima fase começa com os PV dela, e o
 * dano que sobrou não passa. Quem estava preso é solto.
 */
import { SYSTEM_ID } from "../config.mjs";
import { faseDaCriatura } from "../data/ataque-criatura.mjs";
import { souOMestre } from "../ui/janelas.mjs";

const L = (k, d) => (d ? game.i18n.format(`OP2.Criatura.${k}`, d) : game.i18n.localize(`OP2.Criatura.${k}`));
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));

const naLista = (nomes) => new Intl.ListFormat(game.i18n.lang, { type: "conjunction" }).format(nomes);

/**
 * Solta quem a criatura segura (Gamma, p. 36: ao chegar a 0 PV em qualquer fase e ao escapar
 * na Fase 2). Só sai o que ela mesma pôs. Devolve a frase para o card, ou "".
 */
export async function soltarPresos(criatura) {
  const atores = new Set([...game.actors, ...(globalThis.canvas?.scene?.tokens ?? []).map((t) => t.actor)].filter(Boolean));
  const soltos = [];
  for (const ator of atores) {
    const presos = ator.effects?.filter((e) => e.getFlag(SYSTEM_ID, "presoPor") === criatura.uuid) ?? [];
    if (!presos.length) continue;
    soltos.push(`${ator.name} (${presos.map((e) => game.i18n.localize(e.name)).join(", ")})`);
    await ator.deleteEmbeddedDocuments("ActiveEffect", presos.map((e) => e.id));
  }
  return soltos.length ? L("Soltou", { nomes: naLista(soltos) }) : "";
}

/** O botão da ficha: ela escapou, ou o mestre decidiu soltar todo mundo. */
export async function soltarComCard(criatura) {
  if (!game.user.isGM) return;
  const texto = await soltarPresos(criatura);
  if (!texto) return void ui.notifications.info(L("NinguemPreso", { nome: criatura.name }));
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: criatura }),
    content: `<div class="op2 op2-card"><header class="op2-card__topo"><span class="op2-tag op2-tag--pequena">${esc(criatura.name)}</span></header>
      <p class="op2-card__texto">${esc(texto)}</p></div>`,
  });
}

const comecarFase = (criatura, n, { pv }) => criatura.update({
  "system.faseAtual": n, "system.recursos.pv.max": pv, "system.recursos.pv.value": pv,
});

/** Volta uma fase, com os PV cheios dela (engano do mestre ou teste). Não solta ninguém. */
export async function faseAnterior(criatura) {
  const fase = faseDaCriatura(criatura?.system);
  if (!game.user.isGM || !fase?.anterior) return;
  await comecarFase(criatura, fase.n - 1, fase.anterior);
  ui.notifications.info(L("FaseVoltou", { nome: criatura.name, n: fase.n - 1, total: fase.total, pv: fase.anterior.pv }));
}

export async function proximaFase(criatura) {
  const fase = faseDaCriatura(criatura?.system);
  if (!game.user.isGM || !fase?.proxima) return;
  const soltos = await soltarPresos(criatura);
  await comecarFase(criatura, fase.n + 1, fase.proxima);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: criatura }), whisper: ChatMessage.getWhisperRecipients("GM"),
    content: `<div class="op2 op2-card"><header class="op2-card__topo"><span class="op2-tag op2-tag--pequena">${esc(criatura.name)}</span></header>
      <p class="op2-card__texto">${esc(L("FaseComecou", { n: fase.n + 1, total: fase.total, pv: fase.proxima.pv }))}${fase.proxima.dado ? ` ${esc(L("DadoDaFase", { n: fase.n + 1, dado: fase.proxima.dado }))}` : ""}${soltos ? ` ${esc(soltos)}` : ""}</p></div>`,
    flags: { [SYSTEM_ID]: { tipo: "fase-criatura" } },
  });
}

/** PV da criatura a zero: o mestre decide se a fase seguinte começa. */
async function aoZerar(criatura) {
  const fase = faseDaCriatura(criatura.system);
  if (!fase) return;
  // Zerou a última fase: acabou, e quem estava preso sai.
  if (!fase.proxima) return void (await soltarPresos(criatura) && ui.notifications.info(L("UltimaFase", { nome: criatura.name })));
  const sim = await foundry.applications.api.DialogV2.confirm({
    window: { title: criatura.name, icon: "fa-solid fa-forward" }, classes: ["op2", "op2-dlg"], rejectClose: false,
    content: `<p>${esc(L("FasePergunta", { n: fase.n, proxima: fase.n + 1, pv: fase.proxima.pv }))}</p>`,
    yes: { label: L("FaseComecar", { n: fase.n + 1 }) }, no: { label: L("FaseAindaNao") },
  });
  if (sim) await proximaFase(criatura);
}

export function registrarFasesDeCriatura() {
  Hooks.on("updateActor", (ator, mudancas) => {
    if (ator.type !== "criatura" || !souOMestre()) return;
    if (foundry.utils.getProperty(mudancas, "system.recursos.pv.value") === 0) void aoZerar(ator);
  });
}
