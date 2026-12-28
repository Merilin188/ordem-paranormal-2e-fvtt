/** O papel de cada evidência: monta o elemento a partir dos dados (a mesa cuida do lugar e do toque). */
import { caminhoDoTraco, escalaDoRisco, letraDoPostit } from "./regras.mjs";
import { botaoDeSom, desenhoDaFita, ligarTrilho } from "./fita.mjs";
import { folha, paginasDoLivro } from "./livro-app.mjs";
import { rosto, rotuloDoRosto } from "./rostos.mjs";

const L = (chave, dados) => (dados ? game.i18n.format(`OP2.Mesa.${chave}`, dados) : game.i18n.localize(`OP2.Mesa.${chave}`));
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
export const rotaDa = (src) => (src ? foundry.utils.getRoute(src) : "");

/** O tamanho do que foi escrito direto na mesa. */
export function caixaDoEscrito(texto) {
  const linhas = String(texto).split("\n");
  return { w: Math.min(1100, Math.max(90, Math.max(...linhas.map((l) => l.length)) * 19 + 30)), h: linhas.length * 46 + 16 };
}

/** Quantas vezes o papel está maior que o de sempre: a letra e a legenda acompanham. */
export function escalaDoPapel(ev) {
  if (ev.tipo === "postit") return Math.min(ev.w, ev.h) / 190;
  if (ev.tipo === "escrito") return ev.h / caixaDoEscrito(ev.texto).h;
  return ev.w / ({ foto: 320, rosto: 230, recorte: 320, objeto: 300, fita: 340 }[ev.tipo] ?? ev.w);
}

export const tituloDa = (ev) => (ev.tipo === "rosto" ? rotuloDoRosto(ev.rosto) : ev.titulo || (["postit", "escrito"].includes(ev.tipo) ? ev.texto.slice(0, 60) : "") || L(`Tipo.${ev.tipo}`));
export const imagemDa = (ev) => (ev.tipo === "rosto" ? rosto(ev.rosto)?.img || ev.img : ev.img);

function papel(id, ev, marcas) {
  const img = (src) => (src ? `<img src="${esc(rotaDa(src))}" alt="" draggable="false">` : '<span class="op2-ev__sem-imagem"><i class="fa-solid fa-image" aria-hidden="true"></i></span>');
  switch (ev.tipo) {
    case "foto": return `${img(ev.img)}<span class="op2-ev__legenda">${esc(ev.titulo)}</span>`;
    case "rosto": {
      const nome = rotuloDoRosto(ev.rosto);
      return `${img(imagemDa(ev))}<span class="op2-ev__legenda${nome.length > 11 ? " op2-ev__legenda--longa" : ""}">${esc(nome)}</span>`;
    }
    case "objeto": return `${img(ev.img)}${ev.titulo ? `<span class="op2-ev__etiqueta">${esc(ev.titulo)}</span>` : ""}`;
    case "recorte": return `${ev.titulo ? `<strong>${esc(ev.titulo)}</strong>` : ""}<p>${esc(ev.texto)}</p>`;
    case "postit": return `<p style="--letra:${letraDoPostit(ev.texto, escalaDoPapel(ev))}px">${esc(ev.texto)}</p>${ev.assina ? `<span class="op2-ev__assina">${esc(ev.assina)}</span>` : ""}`;
    case "fita": return desenhoDaFita(id, ev);
    case "escrito": return `<p>${esc(ev.texto)}</p>`;
    case "pagina": {
      const p = paginasDoLivro(game.journal.get(ev.livro)).find((x) => x.id === ev.pagina);
      return p ? folha(p, marcas) : img("");
    }
    default: return img(ev.img);
  }
}

/** O que, mudando, obriga a refazer o papel (mover e girar não obrigam). */
export function assinatura(ev, tracos, marcas, extra) {
  const nome = ev.tipo === "rosto" ? [rotuloDoRosto(ev.rosto), imagemDa(ev)] : "";
  const pag = ev.tipo === "pagina" ? marcas : "";
  return JSON.stringify([ev.tipo, ev.img, ev.titulo, ev.texto, ev.cor, ev.w, ev.h, ev.ver, ev.travada, ev.assina, ev.som, nome, pag, tracos.map(([id, t]) => [id, t.oculto]), extra]);
}

export function montar(el, ev, { tracos, marcas, preso }) {
  const oculta = ev.ver === "ninguem";
  const alguns = Array.isArray(ev.ver);
  el.className = `op2-ev op2-ev--${ev.tipo}${oculta ? " op2-ev--oculta" : ""}${alguns ? " op2-ev--alguns" : ""}${ev.travada ? ` op2-ev--travada${game.user.isGM ? "" : " op2-ev--fixa"}` : ""}${preso ? " op2-ev--presa" : ""}`;
  el.setAttribute("aria-label", `${L(`Tipo.${ev.tipo}`)}: ${tituloDa(ev)}`);
  const corpo = document.createElement("div");
  corpo.className = "op2-ev__papel";
  const conteudo = papel(el.dataset.id, ev, marcas);
  if (typeof conteudo === "string") corpo.innerHTML = conteudo; else corpo.append(conteudo);
  if (ev.tipo === "postit") corpo.style.setProperty("--papel", ev.cor || "#f3d85b");
  if (ev.tipo === "escrito") corpo.style.color = ev.cor || "#f1ece0";
  el.replaceChildren(corpo);
  const riscos = tracos.length ? `<svg class="op2-ev__tracos" viewBox="${-ev.w / 2} ${-ev.h / 2} ${ev.w} ${ev.h}" aria-hidden="true">${tracos.map(([id, t]) => `<path data-traco="${id}" ${t.oculto ? 'class="op2-mesa__risco--oculto"' : ""} d="${caminhoDoTraco(t.pts)}" stroke="${t.cor}" stroke-width="${t.esp}" transform="scale(${escalaDoRisco(t, ev)})"/>`).join("")}</svg>` : "";
  const selos = [
    game.user.isGM && oculta ? ["fa-eye-slash", L("SoVoceVe")] : null,
    game.user.isGM && alguns ? ["fa-user-check", L("SoAlguns", { nomes: ev.ver.map((id) => game.users.get(id)?.name).filter(Boolean).join(", ") })] : null,
    !game.user.isGM && alguns ? ["fa-user-secret", L("SoVoceSabe")] : null,
    ev.travada ? ["fa-lock", L("Travada")] : null,
    ev.texto && ["foto", "documento", "objeto", "rosto", "pagina", "fita"].includes(ev.tipo) ? ["fa-note-sticky", L("TemAnotacao")] : null,
  ].filter(Boolean).map(([fa, dica]) => `<i class="fa-solid ${fa}" data-tooltip="${esc(dica)}"></i>`).join("");
  el.insertAdjacentHTML("beforeend", `${riscos}${selos ? `<span class="op2-ev__selos">${selos}</span>` : ""}${ev.som && ev.tipo !== "fita" ? botaoDeSom(el.dataset.id, ev.som) : ""}<button type="button" class="op2-ev__alfinete" tabindex="-1" data-tooltip="${esc(L("PuxarFio"))}" aria-label="${esc(L("PuxarFio"))}"></button>${CANTOS.map(([x, y]) => `<i class="op2-ev__canto op2-ev__canto--${x === y ? "se" : "ne"}" data-canto="${x},${y}" style="left:${(x + 1) * 50}%;top:${(y + 1) * 50}%" data-tooltip="${esc(L("TamanhoDica"))}"></i>`).join("")}`);
  ligarTrilho(el);
}
const CANTOS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
