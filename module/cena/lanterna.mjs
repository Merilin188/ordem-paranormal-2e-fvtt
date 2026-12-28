/**
 * A lanterna na mão: um facho para onde o token aponta (Ctrl + roda do mouse gira).
 *
 * O Foundry já sabe fazer o cone: a luz do token segue a rotação dele. Aqui a luz é um
 * efeito no ator que troca `token.light.*`, então vale em qualquer cena, some ao apagar e
 * não estraga a luz que o token já tinha. O retrato não gira junto (`tokens-lado.mjs`). Quem acende é o dono
 * do personagem. Sem a lanterna na mão e acesa, a escuridão pesa no teste (p. 84).
 */
import { SYSTEM_ID } from "../config.mjs";
import { temPapel } from "./itens-regras.mjs";

const MARCA = "lanterna";
const L = (k, d) => (d ? game.i18n.format(`OP2.Lanterna.${k}`, d) : game.i18n.localize(`OP2.Lanterna.${k}`));

/** "lanterna", "celular" (fraca) ou "". */
export const papelDeLuz = (item) => (temPapel(item, "lanterna") ? "lanterna" : temPapel(item, "celular") ? "celular" : "");

const marcaDe = (efeito) => efeito?.flags?.[SYSTEM_ID]?.[MARCA] ?? "";
const efeitoDeLuz = (ator) => [...(ator?.effects ?? [])].find((e) => marcaDe(e) && !e.disabled) ?? null;

/** O item que está iluminando agora, ou null. */
export const luzAcesa = (ator) => ator?.items?.get?.(marcaDe(efeitoDeLuz(ator))) ?? null;

/** Alcance e abertura do facho, em unidades da cena (metros). Pura. */
export function facho(papel, { alcance = 12, abertura = 60 } = {}) {
  return papel === "celular"
    ? { dim: Math.round(alcance * 4) / 10, bright: Math.round(alcance * 1.5) / 10, angle: Math.min(360, abertura + 10), color: "#dfe9ff", alpha: 0.25 }
    : { dim: alcance, bright: Math.round(alcance * 5.5) / 10, angle: abertura, color: "#ffe2b0", alpha: 0.4 };
}

const mudancas = (luz) => Object.entries({ ...luz, luminosity: 0.5, attenuation: 0.45 })
  .map(([k, value]) => ({ key: `token.light.${k}`, value, type: "override", phase: "initial", priority: 50 }));

/** Os retratos ficam em pé (viram de lado)? Então a rotação do token é só a direção da luz. */
const retratoEmPe = () => game.settings.get(SYSTEM_ID, "ladoDosTokens") !== "girar";

async function apagar(ator) {
  const ids = ator.effects.filter((e) => marcaDe(e)).map((e) => e.id);
  if (!ids.length) return;
  // Sem o facho a rotação não aponta mais nada: volta a zero, para o retrato não ficar deitado.
  if (retratoEmPe()) for (const t of ator.getActiveTokens(false, true)) if (t.rotation) await t.update({ rotation: 0 }, { animate: false });
  await ator.deleteEmbeddedDocuments("ActiveEffect", ids);
}

/** Guardou (ou perdeu) o item que iluminava: a luz apaga. */
export async function apagarSeGuardou(ator, item) {
  if (ator?.isOwner && ator.effects.some((e) => marcaDe(e) === item.id)) await apagar(ator);
}

/** Acende ou apaga. Para acender, o item precisa estar na mão. */
export async function alternarLuz(ator, item) {
  if (!ator?.isOwner || !papelDeLuz(item)) return;
  if (luzAcesa(ator)?.id === item.id) return void await apagar(ator);
  const { garantirNaMao } = await import("./equipar.mjs");
  if (!(await garantirNaMao(ator, item, { obrigatorio: true }))) return;
  await apagar(ator);
  const luz = facho(papelDeLuz(item), { alcance: game.settings.get(SYSTEM_ID, "lanternaAlcance"), abertura: game.settings.get(SYSTEM_ID, "lanternaAbertura") });
  await ator.createEmbeddedDocuments("ActiveEffect", [{
    name: L("Efeito", { item: item.name }), img: item.img, flags: { [SYSTEM_ID]: { [MARCA]: item.id } },
    system: { changes: mudancas(luz) },
  }]);
  ui.notifications.info(L("ComoGirar"));
}

/** A lanterna que o botão e o atalho usam: a acesa, a que está na mão ou a primeira. */
function lanternaDe(ator) {
  const todas = ator?.items?.filter((i) => papelDeLuz(i)) ?? [];
  return luzAcesa(ator) ?? todas.find((i) => i.system.equipado) ?? todas[0] ?? null;
}

/** O botão no menu do token (clique direito). */
function botaoNoToken(hud, html) {
  const ator = hud.object?.actor ?? hud.document?.actor;
  const item = ator?.type === "personagem" && ator.isOwner ? lanternaDe(ator) : null;
  const coluna = (html.querySelector ? html : html[0])?.querySelector(".col.left");
  if (!item || !coluna) return;
  const acesa = luzAcesa(ator)?.id === item.id;
  const botao = document.createElement("button");
  botao.type = "button";
  botao.className = `control-icon${acesa ? " active" : ""}`;
  botao.dataset.tooltip = L(acesa ? "Apagar" : "Acender", { item: item.name });
  botao.setAttribute("aria-label", botao.dataset.tooltip);
  botao.innerHTML = `<i class="fa-solid fa-flashlight" inert></i>`;
  botao.addEventListener("click", async (e) => { e.preventDefault(); await alternarLuz(ator, item); hud.render?.(); });
  coluna.append(botao);
}

export function registrarLanterna() {
  const numero = (chave, padrao, range) => game.settings.register(SYSTEM_ID, chave, {
    name: `OP2.Lanterna.Config.${chave}`, hint: `OP2.Lanterna.Config.${chave}Dica`, scope: "world", config: true, type: Number, default: padrao, range,
  });
  numero("lanternaAlcance", 12, { min: 3, max: 45, step: 1.5 });
  numero("lanternaAbertura", 60, { min: 20, max: 180, step: 5 });
  game.keybindings.register(SYSTEM_ID, "lanterna", {
    name: "OP2.Lanterna.Atalho", hint: "OP2.Lanterna.AtalhoDica", editable: [{ key: "KeyL", modifiers: ["Shift"] }],
    onDown: () => {
      const ator = canvas.tokens?.controlled.find((t) => t.actor?.type === "personagem" && t.isOwner)?.actor ?? game.user.character;
      const item = lanternaDe(ator);
      if (!item) ui.notifications.warn(L("SemLanterna"));
      else void alternarLuz(ator, item);
      return true;
    },
  });
  Hooks.on("renderTokenHUD", botaoNoToken);
  // Acendeu ou apagou: o retrato e a ficha se acertam na hora.
  for (const g of ["createActiveEffect", "deleteActiveEffect"]) {
    Hooks.on(g, (efeito) => {
      if (!marcaDe(efeito)) return;
      for (const t of efeito.parent?.getActiveTokens?.() ?? []) t.renderFlags.set({ refreshRotation: true });
    });
  }
}
