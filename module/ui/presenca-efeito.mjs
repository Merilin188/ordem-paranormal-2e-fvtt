/**
 * A tela da Presença Aterradora: parente da vinheta de loucura, mas de uma vez só. A
 * escuridão fecha da borda para o centro, as veias avançam, dois olhos se abrem na cor do
 * elemento da criatura, e em uns 5 segundos tudo passa. Vê quem foi afetado (e o mestre).
 */
import { SYSTEM_ID } from "../config.mjs";
import { veias } from "./vinheta-loucura.mjs";
import { tocarPresenca } from "./terror.mjs";

const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const DURACAO = 5200;
/** A cor de cada elemento (luz dos olhos e brilho da borda). */
const CORES = { conhecimento: "255 196 60", energia: "176 92 255", medo: "236 236 246", morte: "150 170 150", sangue: "255 44 44" };

export function mostrarPresenca({ uuids = [], elemento = "", titulo = "" } = {}) {
  if (!uuids.some((u) => fromUuidSync(u)?.isOwner)) return;
  try { if (!game.settings.get(SYSTEM_ID, "vinhetaLoucura")) return; } catch { /* antes do ready */ }
  document.querySelector(".op2-presenca")?.remove();
  const el = document.createElement("div");
  el.className = "op2 op2-presenca";
  el.style.setProperty("--op2-presenca-cor", CORES[elemento] ?? "200 60 90");
  el.innerHTML = `<span class="op2-presenca__trevas"></span>${veias("presenca")}<span class="op2-presenca__borda"></span>
    <div class="op2-presenca__olhos"><i></i><i></i></div><strong class="op2-presenca__titulo">${esc(titulo)}</strong>`;
  el.querySelector(".op2-veias-inicio")?.setAttribute("offset", "30%");
  document.body.append(el);
  tocarPresenca();
  setTimeout(() => el.remove(), DURACAO);
}
