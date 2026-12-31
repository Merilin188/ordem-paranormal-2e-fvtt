/**
 * Acertar os dados de esconderijo à mão: mudar o valor, trocar o dado, tirar, somar de d4 a d20 e
 * devolver o que a regra acabou de descartar (uma falha que virou sucesso com um dado rolado fora).
 * Só a janela: quem grava é o painel de furtividade, que também diz quem pode (`podeAjustarDados`).
 */
import { iconeDado, iconeResultado } from "../ui/dice-icons.mjs";
import { DADOS_DE_ESCONDERIJO, facesDe } from "./furtividade-regras.mjs";

const L = (k, d) => (d ? game.i18n.format(`OP2.Furtividade.${k}`, d) : game.i18n.localize(`OP2.Furtividade.${k}`));
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));

function linhaDoDado({ id = "", dado, valor = "" }) {
  const opcoes = DADOS_DE_ESCONDERIJO.map((d) => `<option value="${d}" ${d === dado ? "selected" : ""}>${d}</option>`).join("");
  return `<li data-dado-id="${esc(id)}">
    <span class="op2-ajuste__icone">${iconeDado(dado)}</span>
    <select name="dado" aria-label="${esc(L("AjustarDado"))}">${opcoes}</select>
    <input type="number" name="valor" min="1" max="${facesDe(dado)}" step="1" value="${esc(valor)}" required inputmode="numeric" aria-label="${esc(L("AjustarValor"))}" placeholder="${esc(L("AjustarValor"))}">
    <button type="button" class="op2-botao-icone" data-tirar aria-label="${esc(L("AjustarTirar"))}" data-tooltip="${esc(L("AjustarTirar"))}"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>
  </li>`;
}

const lerLinhas = (raiz) => [...raiz.querySelectorAll("[data-lista] li")].map((li) => ({
  id: li.dataset.dadoId, dado: li.querySelector("select").value, valor: Number(li.querySelector("input").value),
}));

/**
 * @param {Actor} ator
 * @param {{id: string, dado: string, valor: number, perdido?: string}[]} dados
 * @returns {Promise<{id: string, dado: string, valor: number}[]|null>} a lista nova, ou null se desistiu
 */
export function ajustarEsconderijo(ator, dados = []) {
  const perdidos = dados.filter((d) => d.perdido);
  return foundry.applications.api.DialogV2.prompt({
    window: { title: L("AjustarTitulo", { nome: ator.name }), icon: "fa-solid fa-pen" },
    classes: ["op2", "op2-dlg", "op2-ajuste"],
    position: { width: 400 },
    content: `<ul class="op2-ajuste__lista" data-lista>${dados.filter((d) => !d.perdido).map(linhaDoDado).join("")}</ul>
      <p class="op2-ajuda" data-vazio>${esc(L("AjustarVazio"))}</p>
      ${perdidos.length ? `<div class="op2-ajuste__perdidos"><span class="op2-dado-adicional__rotulo">${esc(L("AjustarPerdidos"))}</span>
        ${perdidos.map((d) => `<button type="button" class="op2-botao op2-botao--pequeno" data-devolver data-dado="${d.dado}" data-valor="${d.valor}" data-id="${esc(d.id)}">${iconeResultado({ dado: d.dado, resultado: d.valor })} ${esc(L("AjustarDevolver"))}</button>`).join("")}</div>` : ""}
      <div class="op2-dado-adicional" role="group" aria-label="${esc(L("AjustarSomar"))}">
        <span class="op2-dado-adicional__rotulo">${esc(L("AjustarSomar"))}</span>
        <span class="op2-dado-adicional__dados">${DADOS_DE_ESCONDERIJO.map((d) => `<button type="button" data-somar="${d}" data-tooltip="${esc(L("AjustarSomarUm", { dado: d }))}" aria-label="${esc(L("AjustarSomarUm", { dado: d }))}">${iconeDado(d)}</button>`).join("")}</span>
      </div>
      <p class="op2-ajuda">${esc(L("AjustarAjuda"))}</p>`,
    render: (_evento, dialogo) => {
      const raiz = dialogo.element ?? dialogo;
      const lista = raiz.querySelector("[data-lista]");
      const conferir = () => { raiz.querySelector("[data-vazio]").hidden = lista.children.length > 0; };
      const somar = (dado, focar = true) => {
        lista.insertAdjacentHTML("beforeend", linhaDoDado(dado));
        if (focar) lista.lastElementChild.querySelector("input").focus();
        conferir();
      };
      raiz.addEventListener("click", (e) => {
        const alvo = e.target.closest?.("[data-somar], [data-tirar], [data-devolver]");
        if (!alvo) return;
        e.preventDefault();
        if (alvo.dataset.somar) return void somar({ dado: alvo.dataset.somar });
        if (alvo.hasAttribute("data-devolver")) {
          somar({ id: alvo.dataset.id, dado: alvo.dataset.dado, valor: alvo.dataset.valor }, false);
          const grupo = alvo.parentElement;
          alvo.remove();
          grupo.hidden = !grupo.querySelector("[data-devolver]");
          return;
        }
        alvo.closest("li").remove();
        conferir();
      });
      lista.addEventListener("change", (e) => {
        if (e.target.name !== "dado") return;
        const li = e.target.closest("li");
        li.querySelector(".op2-ajuste__icone").innerHTML = iconeDado(e.target.value);
        li.querySelector("input").max = facesDe(e.target.value);
      });
      conferir();
    },
    ok: {
      label: L("AjustarSalvar"), icon: "fa-solid fa-check",
      callback: (_evento, _botao, dialogo) => lerLinhas(dialogo.element ?? dialogo),
    },
    rejectClose: false,
  });
}
