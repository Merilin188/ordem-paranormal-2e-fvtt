/**
 * O ambiente da sobrecarga mental (Gamma): é ele que diz em que rodada o dano começa e
 * quanto é. Ligar a sobrecarga sem escolher o ambiente deixava valer a tabela antiga.
 */
import { SOBRECARGA_AMBIENTES, TABELA_SOBRECARGA_PADRAO, tabelaDoAmbiente } from "../config.mjs";

const texto = (tabela) => JSON.stringify((tabela ?? []).map((l) => [Number(l.rodada), String(l.dano).replace(/^d/, "1d")]));

/** Pura: o ambiente que a tabela segue ("" = nenhum; o mestre mexeu ou é a do Beta). */
export const ambienteDaTabela = (tabela) =>
  Object.keys(SOBRECARGA_AMBIENTES).find((a) => texto(tabelaDoAmbiente(a)) === texto(tabela)) ?? "";

/** Pura: a tabela foi montada pelo mestre (nem de um ambiente, nem a que já vem pronta). */
export const tabelaDoMestre = (tabela) => Boolean(tabela?.length) && !ambienteDaTabela(tabela) && texto(tabela) !== texto(TABELA_SOBRECARGA_PADRAO);

/**
 * Pergunta o ambiente. Nada vem marcado e o botão só libera depois da escolha.
 * @returns {Promise<object[]|null>} a tabela a usar, ou null se desistiu
 */
export async function escolherAmbiente(atual = []) {
  const L = (k) => foundry.utils.escapeHTML(game.i18n.localize(`OP2.Painel.${k}`));
  const linha = (v, rotulo, dica, danos) => `<label class="op2-ambiente"><input type="radio" name="ambiente" value="${v}">
    <span><strong>${rotulo}</strong><small>${dica}</small></span>
    <span class="op2-ambiente__danos">${danos.map((d, i) => `<span class="${d === "0" ? "zero" : ""}"><small>${i + 1}ª${i === danos.length - 1 ? "+" : ""}</small>${d === "0" ? "—" : foundry.utils.escapeHTML(d)}</span>`).join("")}</span></label>`;
  const escolha = await foundry.applications.api.DialogV2.wait({
    window: { title: game.i18n.localize("OP2.Painel.AmbienteTitulo"), icon: "fa-solid fa-brain" },
    classes: ["op2", "op2-dlg"],
    position: { width: 540 },
    content: `<p class="op2-ajuda">${L("AmbienteAjuda")}</p>${Object.entries(SOBRECARGA_AMBIENTES)
      .map(([a, danos]) => linha(a, L(`Ambiente.${a}`), L(`AmbienteDica.${a}`), danos)).join("")}${
      tabelaDoMestre(atual) ? linha("atual", L("Ambiente.personalizado"), L("AmbienteDica.personalizado"), atual.map((l) => String(l.dano))) : ""}`,
    buttons: [{
      action: "ok", label: game.i18n.localize("OP2.Painel.AmbienteLigar"), icon: "fa-solid fa-brain", default: true,
      callback: (_evento, botao) => botao.form.elements.ambiente.value,
    }],
    render: (_evento, dialogo) => {
      const raiz = dialogo.element ?? dialogo;
      const ok = raiz.querySelector("button[data-action=ok]");
      ok.disabled = true;
      for (const r of raiz.querySelectorAll("input[name=ambiente]")) r.addEventListener("change", () => { ok.disabled = false; });
    },
    rejectClose: false,
  });
  if (!escolha) return null;
  return escolha === "atual" ? atual : tabelaDoAmbiente(escolha);
}
