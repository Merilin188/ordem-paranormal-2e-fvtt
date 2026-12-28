/** O que uma ferramenta revelou, em HTML: o texto, a foto (abre grande) e o áudio (com play). */
import { temHtml } from "./texto-linha.mjs";

const editor = () => foundry.applications?.ux?.TextEditor?.implementation ?? TextEditor;

const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const rota = (src) => esc(foundry.utils.getRoute(src));

/** Texto digitado na ficha não tem marcação: as quebras de linha aparecem como o mestre escreveu. */
const textoEmHtml = (texto) => (texto && !temHtml(texto) ? esc(texto).replace(/\n/g, "<br>") : texto ?? "");

/** A pista do quadro como vai para o card e o painel: o texto e, embaixo, a foto e o áudio dela. */
export function pistaEmHtml(info) {
  const midia = midiaEmHtml(info);
  return textoEmHtml(info.texto) + (midia ? `<div class="op2-peca">${midia}</div>` : "");
}

/** @param {{texto?: string, imagem?: string, audio?: string}} linha */
export async function htmlDaLinha(linha, poi) {
  const texto = textoEmHtml(linha.texto);
  return `<div class="op2-peca">${texto ? `<div class="op2-peca__texto">${await editor().enrichHTML(texto, { relativeTo: poi })}</div>` : ""}${midiaEmHtml(linha)}</div>`;
}

function midiaEmHtml(linha) {
  const partes = [];
  if (linha.imagem) {
    const dica = esc(game.i18n.localize("OP2.Ferramenta.AbrirFoto"));
    partes.push(`<img class="op2-peca__foto" src="${rota(linha.imagem)}" alt="${dica}" data-op2-ampliar data-tooltip="${dica}">`);
  }
  if (linha.audio) partes.push(`<audio class="op2-peca__audio" controls preload="none" src="${rota(linha.audio)}"></audio>`);
  return partes.join("");
}

/** Toca um áudio só neste cliente, no volume de interface de quem ouve. Volta o som, para poder parar. */
export function tocarAqui(src) {
  return foundry.audio.AudioHelper.play({ src, volume: 0.8, autoplay: true, loop: false, channel: "interface" }, false);
}

/** Clicar na foto, no chat ou no painel, abre a imagem grande. */
export function registrarLeituras() {
  document.addEventListener("click", (e) => {
    const foto = e.target.closest?.("img[data-op2-ampliar]");
    if (!foto) return;
    e.preventDefault();
    e.stopPropagation();
    void new foundry.applications.apps.ImagePopout({ src: foto.getAttribute("src"), window: { title: foto.closest(".op2-card, .op2-poi-card")?.querySelector(".op2-card__dt, .op2-poi-card__nome")?.textContent?.trim() || game.i18n.localize("OP2.Ferramenta.Rotulo") } }).render({ force: true });
  }, true);
}
