/**
 * O inventário entrando nos testes: o que falta (gazua, maleta, decodificador, estojo),
 * a luz da cena, os Óculos Escuros, o Kit que acaba e o que os itens zeram no fim da
 * cena. A regra pura está em `itens-regras.mjs`; o card sempre diz o motivo.
 */
import { iconeDaMunicao } from "./recarga.mjs";
import { luzAcesa, papelDeLuz } from "./lanterna.mjs";
import { SYSTEM_ID } from "../config.mjs";
import {
  LUZES, SOCIAIS, exigenciasDoTeste, itemCom, luzComItens, luzDoEscuro, temPapel,
} from "./itens-regras.mjs";
import { municaoDoPacote, reserva, resumoDosDisparos } from "./municao-regras.mjs";
import { souOMestre } from "../ui/janelas.mjs";

const L = (k, d) => (d ? game.i18n.format(`OP2.Exigencia.${k}`, d) : game.i18n.localize(`OP2.Exigencia.${k}`));
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));

/* ---- luz da cena ---- */

/** O nível de luz do mapa: o que o mestre escolheu ou, sem escolha, o escuro da cena. */
export function luzDaCena(cena = globalThis.canvas?.scene) {
  const escolhida = cena?.getFlag?.(SYSTEM_ID, "luz");
  if (LUZES.includes(escolhida)) return escolhida;
  return luzDoEscuro(cena?.environment?.darknessLevel ?? cena?.darkness ?? 0);
}

/** Só o mestre: claridade, penumbra, escuridão ou seguir o escuro do mapa. */
export async function escolherLuz() {
  const cena = globalThis.canvas?.scene;
  if (!game.user.isGM || !cena) return;
  const atual = cena.getFlag(SYSTEM_ID, "luz") ?? "";
  const escolha = await foundry.applications.api.DialogV2.wait({
    window: { title: L("LuzTitulo", { cena: cena.name }), icon: "fa-solid fa-lightbulb" },
    classes: ["op2", "op2-dlg", "op2-defesa-janela"],
    position: { width: 400 },
    content: `<p>${esc(L("LuzAjuda"))}</p><p class="op2-ajuda">${esc(L("LuzAgora", { luz: L(`Luz.${luzDaCena(cena)}`) }))}</p>`,
    buttons: [
      { action: "clara", label: L("LuzOpcao.clara"), icon: "fa-solid fa-sun", default: atual === "clara" },
      { action: "penumbra", label: L("LuzOpcao.penumbra"), icon: "fa-solid fa-cloud-moon", default: atual === "penumbra" },
      { action: "escuridao", label: L("LuzOpcao.escuridao"), icon: "fa-solid fa-moon", default: atual === "escuridao" },
      { action: "mapa", label: L("LuzOpcao.mapa"), icon: "fa-solid fa-map", default: !atual },
    ],
    rejectClose: false,
  });
  if (!escolha) return;
  if (escolha === "mapa") await cena.unsetFlag(SYSTEM_ID, "luz");
  else await cena.setFlag(SYSTEM_ID, "luz", escolha);
  ui.notifications.info(L("LuzAgora", { luz: L(`Luz.${luzDaCena(cena)}`) }));
}

/* ---- antes do teste ---- */

/** A luz que este personagem tem, contando a lanterna ou o celular aceso na mão dele. */
export const luzDoAtor = (ator) => {
  const papel = papelDeLuz(luzAcesa(ator));
  return luzComItens(luzDaCena(), { lanterna: papel === "lanterna", celular: papel === "celular" });
};

/** Leva lanterna e não acendeu: o motivo da redução já diz o que fazer. */
const luzApagada = (ator) => (luzAcesa(ator) ? null : itemCom(ator, "lanterna") ?? itemCom(ator, "celular"));

/** As reduções do inventário e da luz neste teste, com o texto que o jogador lê. */
export function exigenciasDoAtor(ator, { pericia, uso = "", tipoDeTeste = "" }) {
  if (ator?.type !== "personagem") return [];
  const apagada = luzApagada(ator);
  const rotulo = (e) => (LUZES.includes(e.id) && apagada ? L("LuzApagada", { luz: L(`Item.${e.id}`), item: apagada.name }) : L(`Item.${e.id}`));
  return exigenciasDoTeste({
    pericia, uso, tipoDeTeste, luz: luzDoAtor(ator), tem: (papel) => Boolean(itemCom(ator, papel)),
  }).map((e) => ({ ...e, rotulo: rotulo(e), nota: L("Nota", { motivo: L(`Item.${e.id}`), passos: e.passos }) }));
}

/* ---- depois de rolar ---- */

/**
 * Óculos Escuros: uma vez por cena, num teste social, rola de novo um dos dados. A
 * pergunta só aparece com os óculos no rosto e um dado que ainda possa melhorar.
 */
export async function usarOculosEscuros(ator, roll, chavePericia) {
  if (!SOCIAIS.has(chavePericia)) return;
  const oculos = itemCom(ator, "oculos", { vestido: true });
  if (!oculos || oculos.system.usadoNaCena) return;
  const dados = roll.dice.map((termo, i) => ({ i, faces: termo.faces, valor: termo.results[0].result, rotulo: roll.componentes[i]?.rotulo ?? "" }));
  const melhoram = dados.filter((d) => d.valor < d.faces);
  if (!melhoram.length) return;
  const escolha = await foundry.applications.api.DialogV2.wait({
    window: { title: oculos.name, icon: "fa-solid fa-glasses" },
    classes: ["op2", "op2-dlg", "op2-defesa-janela"],
    position: { width: 400 },
    content: `<p>${esc(L("OculosPergunta"))}</p>`,
    buttons: [
      ...melhoram.map((d) => ({ action: String(d.i), label: L("OculosDado", { rotulo: d.rotulo, faces: d.faces, valor: d.valor }), icon: "fa-solid fa-rotate" })),
      { action: "nao", label: L("OculosManter"), icon: "fa-solid fa-check", default: true },
    ],
    rejectClose: false,
  });
  const d = melhoram.find((x) => String(x.i) === String(escolha));
  if (!d) return;
  const novo = await new Roll(`1d${d.faces}`).evaluate();
  const { mostrarDados3D } = await import("../dice/teste.mjs");
  await mostrarDados3D(novo);
  roll.dice[d.i].results[0].result = novo.total;
  await oculos.update({ "system.usadoNaCena": true });
  roll.options.ajustes = [...(roll.options.ajustes ?? []), { tipo: "texto", texto: L("OculosNota", { item: oculos.name, de: d.valor, para: novo.total }) }];
}

/** Kit de Primeiros Socorros: se o dado que ele deu tirou 1, os insumos acabaram. */
export async function gastarKit(ator, roll, usados = []) {
  for (const id of usados) {
    const item = ator.items?.get(id);
    if (!item || !temPapel(item, "kit")) continue;
    const dado = roll.dados.find((d) => d.chave === `extra.${id}`);
    if (dado?.resultado !== 1) continue;
    roll.options.ajustes = [...(roll.options.ajustes ?? []), { tipo: "texto", texto: L("KitAcabou", { item: item.name }) }];
    if (item.system.quantidade > 1) await item.update({ "system.quantidade": item.system.quantidade - 1 });
    else await item.delete();
  }
}

/* ---- fim da cena ---- */

/**
 * Fim de cena: o remédio injetado passa, o que é "uma vez por cena" volta, o Coagulante
 * perde o efeito e metade das flechas disparadas é recolhida.
 */
export async function encerrarCenaDosItens(atores) {
  for (const ator of atores ?? []) {
    if (ator?.type !== "personagem") continue;
    const acabaram = ator.items.filter((i) => i.type === "equipamento" && i.system.temporario).map((i) => i.id);
    if (acabaram.length) await ator.deleteEmbeddedDocuments("Item", acabaram);
    const usados = ator.items.filter((i) => i.type === "equipamento" && i.system.usadoNaCena).map((i) => ({ _id: i.id, "system.usadoNaCena": false }));
    if (usados.length) await ator.updateEmbeddedDocuments("Item", usados);
    if (ator.getFlag(SYSTEM_ID, "coagulante")) await ator.unsetFlag(SYSTEM_ID, "coagulante");
    await fecharMunicao(ator);
  }
}

/** O resumo da munição da cena num card, com as flechas recolhidas já no inventário. */
async function fecharMunicao(ator) {
  const disparos = ator.getFlag(SYSTEM_ID, "disparos");
  if (disparos === undefined) return;
  await ator.unsetFlag(SYSTEM_ID, "disparos");
  const resumo = resumoDosDisparos(disparos);
  if (!resumo.length) return;
  const voltam = resumo.find((r) => r.tipo === "flecha")?.voltam ?? 0;
  if (voltam) await devolverFlechas(ator, voltam);
  const M = (k, d) => game.i18n.format(`OP2.Municao.${k}`, d);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: ator }),
    content: `<div class="op2 op2-card op2-recarga-card"><header class="op2-card__topo"><span class="op2-tag op2-tag--pequena">${esc(M("ResumoTitulo"))}</span></header>${resumo.map((r) => `
      <div class="op2-recarga-card__linha"><img src="${esc(iconeDaMunicao(r.tipo, ator))}" alt=""><p class="op2-card__texto">${esc(M("ResumoLinha", { n: r.gastas, municao: M(`Tipo.${r.tipo}`), resta: reserva(ator.items, r.tipo) }))}${
        r.voltam ? ` ${esc(L("FlechasDeVolta", { nome: ator.name, n: r.voltam }))}` : ""}</p></div>`).join("")}</div>`,
  });
}

async function devolverFlechas(ator, voltam) {
  const pacote = ator.items.find((i) => municaoDoPacote(i) === "flecha" && i.system.cargas?.usa && i.system.cargas.value + voltam <= i.system.cargas.max);
  if (pacote) return pacote.update({ "system.cargas.value": pacote.system.cargas.value + voltam });
  return ator.createEmbeddedDocuments("Item", [{
    name: L("Flechas"), type: "equipamento", img: iconeDaMunicao("flecha", ator),
    system: { espacos: 0.5, municao: "flecha", cargas: { usa: true, value: Math.min(10, voltam), max: 10 } },
  }]);
}

export function registrarItensExigidos() {
  // Fim do combate é fim de cena.
  Hooks.on("deleteCombat", async (combate) => {
    if (!souOMestre()) return;
    const atores = new Set([...(combate.combatants ?? [])].map((c) => c.actor).filter(Boolean));
    await encerrarCenaDosItens(atores);
  });
}
