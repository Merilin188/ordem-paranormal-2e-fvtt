/**
 * Barra de Ímpeto (fichas do Ato I) — o estado mora na habilidade, não no personagem.
 *
 * A barra É a habilidade: apagar a habilidade tem de levar a barra junto. Estas
 * funções são o único caminho para achá-la e mexer nela, para que ninguém volte a
 * guardar esse estado no ator.
 */
import { SYSTEM_ID } from "../config.mjs";
import { DADO_DO_IMPETO, impetoQueMuda } from "./impeto-regras.mjs";

/** @returns {Item|null} a habilidade que carrega a barra, se houver. */
export function barraDeImpeto(ator) {
  return ator?.items?.find((i) => i.type === "habilidade" && i.system.temBarraImpeto) ?? null;
}

export { DADO_DO_IMPETO };

/** Gastar 2 espaços por +d10 é da barra grande (5 espaços, elite). */
export const impetoTemD10 = (ator) => (barraDeImpeto(ator)?.system.impeto.espacos ?? 0) >= 5;

/** Espaços preenchidos disponíveis para gastar. */
export function impetoDisponivel(ator) {
  return barraDeImpeto(ator)?.system.impeto.preenchidos ?? 0;
}

/** Ainda cabe preencher (falha em teste)? */
export function podePreencherImpeto(ator) {
  const barra = barraDeImpeto(ator);
  return Boolean(barra) && barra.system.impeto.preenchidos < barra.system.impeto.espacos;
}

/** Gasta `quantos` espaços; devolve quantos foram gastos de fato. */
export async function gastarImpeto(ator, quantos = 1) {
  const barra = barraDeImpeto(ator);
  if (!barra) return 0;
  const atual = barra.system.impeto.preenchidos;
  const gasto = Math.min(quantos, atual);
  if (gasto > 0) await barra.update({ "system.impeto.preenchidos": atual - gasto });
  return gasto;
}

/** Preenche um espaço; devolve o estado novo, ou null se não há barra/espaço. */
export async function preencherImpeto(ator) {
  const barra = barraDeImpeto(ator);
  if (!barra) return null;
  const { preenchidos, espacos } = barra.system.impeto;
  if (preenchidos >= espacos) return null;
  await barra.update({ "system.impeto.preenchidos": preenchidos + 1 });
  return { preenchidos: preenchidos + 1, espacos };
}

/**
 * O teste falhou e ainda há Ímpeto que possa mudar o resultado: pergunta, gasta e soma o dado ao
 * MESMO teste. Assim a consequência da falha (dado de esconderijo perdido, dano) só vem com o
 * resultado final. Devolve o dado somado, ou null.
 */
export async function oferecerImpetoDepois(ator, roll, { ocultoDoMestre = false } = {}) {
  if (!game.settings.get(SYSTEM_ID, "impetoDepois") || !impetoDisponivel(ator)) return null;
  const r = roll.resultado;
  const opcoes = impetoQueMuda({
    valores: roll.dadosDoTeste.map((d) => d.resultado), componentes: roll.componentes, dt: roll.dt,
    sucesso: r.sucesso, falhaCritica: r.falhaCritica, modificador: roll.modificador,
    disponivel: impetoDisponivel(ator), temD10: impetoTemD10(ator),
  });
  if (!opcoes.length) return null;
  const L = (chave, dados) => game.i18n.format(`OP2.Impeto.${chave}`, dados ?? {});
  const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
  const escolha = await foundry.applications.api.DialogV2.wait({
    window: { title: `${L("Titulo")} — ${ator.name}`, icon: "fa-solid fa-fire-flame-curved" },
    classes: ["op2", "op2-dlg", "op2-impeto-depois"],
    position: { width: 400 },
    content: `<p>${esc(r.falhaCritica ? L("DepoisCritica") : L("DepoisPergunta", { total: r.total, dt: roll.dt, falta: roll.dt - r.total }))}</p>
      <p class="op2-ajuda">${esc(L("DepoisAjuda", { tem: impetoDisponivel(ator) }))}</p>`,
    buttons: [
      ...opcoes.map((o, i) => ({ action: String(o.n), label: L("DepoisGastar", { n: o.n, dado: o.dado }), icon: "fa-solid fa-dice", default: i === 0 })),
      { action: "nao", label: L("DepoisNao"), icon: "fa-solid fa-xmark" },
    ],
    rejectClose: false,
  });
  const opcao = opcoes.find((o) => String(o.n) === escolha);
  if (!opcao || (await gastarImpeto(ator, opcao.n)) < opcao.n) return null;
  const { mostrarDados3D } = await import("../dice/teste.mjs");
  const extra = await new Roll(`1${opcao.dado}`).evaluate();
  await mostrarDados3D(extra, { ocultoDoMestre });
  roll.somarDado({ chave: "impetoDepois", rotulo: game.i18n.localize("OP2.Impeto.Titulo"), tipo: "extra", dado: opcao.dado }, extra);
  roll.options.ajustes = [...(roll.options.ajustes ?? []), { tipo: "texto", texto: L("DepoisNota", { n: opcao.n, dado: opcao.dado, valor: extra.total }) }];
  return opcao.dado;
}
