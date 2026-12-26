/**
 * Habilidade com teste de resistência: um botão por alvo no card. Quem joga com o alvo
 * rola; passando, leva metade do dano (se a habilidade diz) e evita o resto; falhando,
 * leva o dano, o dado de pavor e a condição.
 *
 * Também é o caminho do item que pede teste ao acertar (Taser).
 */
import { SYSTEM_ID } from "../config.mjs";
import { CONDICOES } from "./condicoes.mjs";
import { itemCom } from "./itens-regras.mjs";
import { comoMestre, registrarAcaoDeMestre } from "../ui/socket.mjs";
import { registrarAcaoDeChat } from "../ui/chat.mjs";
import { maiorDado, resolverOposto } from "../dice/desempate.mjs";

const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const L = (k, d) => (d ? game.i18n.format(`OP2.Resistir.${k}`, d) : game.i18n.localize(`OP2.Resistir.${k}`));
/** "lento caido" → "Lento e Caído". */
const listaDeCondicoes = (texto) => String(texto ?? "").split(" ").filter(Boolean);
const nomeDaCondicao = (texto) => listaDeCondicoes(texto)
  .map((id) => CONDICOES.find((x) => x.id === id)).filter(Boolean).map((c) => game.i18n.localize(c.name)).join(" + ");

/** Pura: o que o alvo sofre. */
export function resultadoDaResistencia({ passou, dano = 0, metade = false, pavor = false, condicao = "" }) {
  if (passou) return { dano: metade ? Math.floor(dano / 2) : 0, pavor: false, condicao: "" };
  return { dano, pavor, condicao };
}

/** Os botões "Raven: resistir", um por alvo. */
export function botoesDeResistir(alvos, dados) {
  const attrs = Object.entries(dados).map(([k, v]) => `data-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${esc(v)}"`).join(" ");
  return `<div class="op2-card__acoes op2-resistir">${alvos.map((a) => `<button type="button" class="op2-botao op2-botao--pequeno" data-op2-acao="resistir-habilidade"
    data-op2-so-dono="${esc(a.id)}" data-ator-id="${esc(a.id)}" data-ator-uuid="${esc(a.uuid)}" ${attrs}><i class="fa-solid fa-shield-heart" aria-hidden="true"></i> ${esc(L("Botao", { nome: a.name }))}</button>`).join("")}</div>`;
}

/**
 * Passou? Contra DT, o teste já diz. No oposto, vence o maior total; empatou, a maior RA e,
 * se ainda empatar, cada um rola de novo o seu maior dado (Gamma, "Teste Oposto").
 */
export async function desfechoDaResistencia(roll, d, rolar = async (dado) => (await new Roll(`1${dado}`).evaluate()).total) {
  if (d.contra !== "1") return { passou: Boolean(roll.sucesso || roll.critico), nota: "" };
  if (roll.critico || roll.falhaCritica) return { passou: Boolean(roll.critico), nota: "" };
  const r = await resolverOposto(
    { total: roll.total, ra: roll.ra, dado: maiorDado(roll.dados) },
    { total: Number(d.dt) || 0, ra: Number(d.contraRa) || 0, dado: d.contraDado || "d4" }, rolar);
  const ultima = r.rolagens.at(-1);
  const nota = r.por === "ra" ? L("EmpateRA", { a: roll.ra, b: d.contraRa }) : ultima ? L("EmpateDado", ultima) : "";
  return { passou: r.vencedor === "a", nota };
}

const emCurso = new Set();

export async function resistir(ator, d) {
  if (!game.user.isGM && !ator.isOwner) return void ui.notifications.warn(game.i18n.localize("OP2.Aviso.SemPermissao"));
  const mensagem = game.messages.get(d.mensagemId);
  const chave = `${d.mensagemId}.${ator.uuid}`;
  if ((mensagem?.getFlag(SYSTEM_ID, "resistiram") ?? []).includes(ator.uuid) || emCurso.has(chave)) return void ui.notifications.warn(L("JaRolou", { nome: ator.name }));
  emCurso.add(chave);
  try {
    const visual = d.visual === "1";
    if (visual && ator.statuses?.has("cego")) {
      await comoMestre("op2Resistiu", { mensagemId: d.mensagemId, uuid: ator.uuid });
      return void await publicar(ator, d, `<p class="op2-card__texto">${esc(L("CegoImune", { nome: ator.name }))}</p>`, true);
    }
    // Vista bloqueada: os óculos dão dois passos contra o que é pelo olhar.
    const oculos = visual ? itemCom(ator, "oculos", { vestido: true }) : null;
    const { rolarTeste } = await import("../dice/teste.mjs");
    const roll = await rolarTeste(ator, {
      chavePericia: d.pericia, ...(d.contra === "1" ? { oposto: true } : { dt: Number(d.dt) || 10 }), contexto: L("Contexto", { nome: d.nome }),
      ...(oculos ? { passos: { pericia: 2 }, notas: [L("Oculos", { item: oculos.name })] } : {}),
    });
    if (!roll) return;
    await comoMestre("op2Resistiu", { mensagemId: d.mensagemId, uuid: ator.uuid });
    const { passou, nota } = await desfechoDaResistencia(roll, d);
    const r = resultadoDaResistencia({ passou, dano: Number(d.quantidade) || 0, metade: d.metade === "1", pavor: d.pavor === "1", condicao: d.condicao ?? "" });
    const sofre = [
      r.dano ? `${r.dano} ${game.i18n.localize(`OP2.Recurso.${d.recurso || "pv"}`)}` : "",
      r.pavor ? L("DadoDePavor") : "", nomeDaCondicao(r.condicao),
    ].filter(Boolean).join(" + ");
    await publicar(ator, d, `<p class="op2-card__desfecho op2-card__desfecho--${passou ? "sucesso" : "falha"}"><i class="fa-solid ${passou ? "fa-check" : "fa-xmark"}" aria-hidden="true"></i>
      ${esc(L(`${passou ? "Passou" : "Falhou"}${d.contra === "1" ? "Oposto" : ""}`, { nome: ator.name, total: roll.total, dt: d.dt }))}</p>
      ${nota ? `<p class="op2-card__texto">${esc(nota)}</p>` : ""}
      <p class="op2-card__texto">${esc(sofre ? L("Sofre", { nome: ator.name, efeito: sofre }) : L("NadaSofre", { nome: ator.name }))}</p>`, passou);
    if (r.dano) {
      const { aplicarDano } = await import("../dice/falha-critica.mjs");
      await aplicarDano(ator, r.dano, d.recurso || "pv", { tipo: d.tipo ?? "", elemento: d.elemento ?? "" });
    }
    if (r.pavor || r.condicao) await comoMestre("op2ResistirEfeitos", { uuid: ator.uuid, pavor: r.pavor, condicao: r.condicao, porRodada: d.porRodada === "1" });
  } finally {
    emCurso.delete(chave);
  }
}

const publicar = (ator, d, conteudo, bom) => ChatMessage.create({
  speaker: ChatMessage.getSpeaker({ actor: ator }),
  content: `<div class="op2 op2-card op2-card--${bom ? "sucesso" : "falha"}"><header class="op2-card__topo"><span class="op2-tag op2-tag--pequena">${esc(d.nome)}</span></header>${conteudo}</div>`,
});

export function registrarResistirHabilidade() {
  registrarAcaoDeChat("resistir-habilidade", resistir);
  registrarAcaoDeMestre("op2Resistiu", async ({ mensagemId, uuid }) => {
    const m = game.messages.get(mensagemId);
    if (m) await m.setFlag(SYSTEM_ID, "resistiram", [...new Set([...(m.getFlag(SYSTEM_ID, "resistiram") ?? []), uuid])]);
  });
  registrarAcaoDeMestre("op2ResistirEfeitos", async ({ uuid, pavor, condicao, porRodada }) => {
    const ator = await fromUuid(uuid);
    if (!ator) return;
    if (pavor && ator.type === "personagem") {
      const { receberPavor } = await import("./pavor.mjs");
      await receberPavor(ator);
    }
    const { condicaoPorRodada } = await import("./condicao-temporaria.mjs");
    const { definirCondicao } = await import("./ferimentos.mjs");
    for (const c of listaDeCondicoes(condicao)) {
      if (porRodada) await condicaoPorRodada(ator, c);
      else await definirCondicao(ator, c, true);
    }
  });
}
