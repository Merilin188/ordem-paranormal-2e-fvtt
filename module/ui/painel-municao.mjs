/**
 * Painel de munição: fica na tela de quem joga, com o número de tiros na arma e a reserva
 * nos pacotes, em vez de coisas para contar no mapa. A ideia do painel fixo vem do Forien's
 * Ammo Swapper; a do resumo no fim do combate, do Ammo Tracker e do Ammo Recovery.
 *
 * O jogador vê o próprio personagem; o mestre, o do token selecionado.
 */
import { SYSTEM_ID } from "../config.mjs";
import { municaoDaArma, nivelDaMunicao, reserva } from "../cena/municao-regras.mjs";
import { ajustarTiros, armasDeDisparo, iconeDaMunicao, recarregar } from "../cena/recarga.mjs";

const L = (k, d) => (d ? game.i18n.format(`OP2.Municao.${k}`, d) : game.i18n.localize(`OP2.Municao.${k}`));
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const ler = (chave) => game.settings.get(SYSTEM_ID, chave);

/** De quem é o painel: o token selecionado que é meu; sem ele, o personagem do jogador. */
function atorDoPainel() {
  const marcados = (globalThis.canvas?.tokens?.controlled ?? []).map((t) => t.actor).filter((a) => a?.type === "personagem" && a.isOwner);
  return marcados.length === 1 ? marcados[0] : game.user.character ?? null;
}

/** As armas a mostrar: as equipadas; sem nenhuma, a primeira do inventário. */
export function linhasDoPainel(ator) {
  if (ator?.type !== "personagem") return [];
  const armas = armasDeDisparo(ator);
  const equipadas = armas.filter((a) => a.system.equipado);
  return (equipadas.length ? equipadas : armas.slice(0, 1)).map((a) => {
    const tipo = municaoDaArma(a);
    const { value, max } = a.system.cargas;
    const resta = reserva(ator.items, tipo);
    return { id: a.id, nome: a.name, img: a.img, tipo, value, max, resta, nivel: nivelDaMunicao(value, max), pode: value < max && resta > 0 };
  });
}

/** − e + ao lado do número: corrigem na mão, sem gastar ação nem reserva. */
const ajuste = (a, delta) => `<button type="button" class="op2-botao-icone" data-ajustar="${a.id}" data-delta="${delta}" data-tooltip="${esc(L("AjusteDica"))}"
  aria-label="${esc(L(delta < 0 ? "TirarTiro" : "PorTiro", { arma: a.nome }))}" ${(delta < 0 ? a.value <= 0 : a.value >= a.max) ? "disabled" : ""}>
  <i class="fa-solid ${delta < 0 ? "fa-minus" : "fa-plus"}" aria-hidden="true"></i></button>`;

let painel = null;

function desenhar() {
  const ator = ler("painelMunicao") ? atorDoPainel() : null;
  const linhas = linhasDoPainel(ator);
  if (!linhas.length) {
    painel?.remove();
    painel = null;
    return;
  }
  if (!painel) {
    painel = document.createElement("section");
    painel.id = "op2-municao";
    painel.className = "op2 op2-municao";
    painel.setAttribute("aria-label", L("Painel"));
    painel.addEventListener("click", aoClicar);
    painel.addEventListener("pointerdown", aoArrastar);
    document.body.append(painel);
    posicionar(ler("posicaoMunicao"));
  }
  painel.dataset.atorUuid = ator.uuid;
  painel.innerHTML = `<div class="op2-municao__alca" data-tooltip="${esc(L("Mover"))}"></div>${linhas.map((a) => `
    <div class="op2-municao__arma op2-municao--${a.nivel}">
      <img src="${esc(a.img)}" alt="">
      <div class="op2-municao__conta">
        <span class="op2-municao__nome">${esc(ator === game.user.character ? a.nome : `${ator.name}: ${a.nome}`)}</span>
        <span class="op2-municao__ajuste">${ajuste(a, -1)}<span class="op2-municao__tiros">${a.value ? `<strong>${a.value}</strong> / ${a.max}` : `<strong>${esc(L("SemTiros"))}</strong>`}</span>${ajuste(a, 1)}</span>
      </div>
      <div class="op2-municao__reserva" data-tooltip="${esc(L("ReservaDica", { n: a.resta, municao: L(`Tipo.${a.tipo}`) }))}">
        <img src="${esc(iconeDaMunicao(a.tipo, ator))}" alt=""><strong>${a.resta}</strong><small>${esc(L("NaReserva"))}</small></div>
      <button type="button" class="op2-botao op2-botao--pequeno" data-recarregar="${a.id}" ${a.pode ? "" : "disabled"}>
        <i class="fa-solid fa-rotate" aria-hidden="true"></i> ${esc(L("Recarregar"))}</button>
    </div>`).join("")}`;
}

async function aoClicar(evento) {
  const botao = evento.target.closest("[data-recarregar], [data-ajustar]");
  if (!botao) return;
  const ator = await fromUuid(painel.dataset.atorUuid);
  const arma = ator?.items.get(botao.dataset.recarregar ?? botao.dataset.ajustar);
  if (!arma) return;
  botao.disabled = true;
  if (botao.dataset.ajustar) await ajustarTiros(arma, botao.dataset.delta);
  else await recarregar(ator, arma);
  desenhar();
}

function posicionar({ left, top } = {}) {
  if (!Number.isFinite(left) || !Number.isFinite(top)) return;
  const { width, height } = painel.getBoundingClientRect();
  painel.style.left = `${Math.max(0, Math.min(left, window.innerWidth - Math.max(60, width)))}px`;
  painel.style.top = `${Math.max(0, Math.min(top, window.innerHeight - Math.max(40, height)))}px`;
  painel.style.bottom = "auto";
  painel.style.transform = "none";
}

function aoArrastar(evento) {
  if (!evento.target.closest(".op2-municao__alca")) return;
  evento.preventDefault();
  const caixa = painel.getBoundingClientRect();
  const dx = evento.clientX - caixa.left;
  const dy = evento.clientY - caixa.top;
  const mover = (e) => posicionar({ left: e.clientX - dx, top: e.clientY - dy });
  window.addEventListener("pointermove", mover);
  window.addEventListener("pointerup", () => {
    window.removeEventListener("pointermove", mover);
    if (!painel) return;
    const { left, top } = painel.getBoundingClientRect();
    void game.settings.set(SYSTEM_ID, "posicaoMunicao", { left, top });
  }, { once: true });
}

let espera = null;
/** Pegar três itens de uma vez redesenha uma vez só. */
function pedir() {
  clearTimeout(espera);
  espera = setTimeout(desenhar, 60);
}

export function registrarPainelDeMunicao() {
  game.settings.register(SYSTEM_ID, "painelMunicao", {
    name: "OP2.Municao.Config", hint: "OP2.Municao.ConfigDica",
    scope: "client", config: true, type: Boolean, default: true, onChange: pedir,
  });
  game.settings.register(SYSTEM_ID, "posicaoMunicao", { scope: "client", config: false, type: Object, default: {} });
  Hooks.once("ready", pedir);
  for (const gancho of ["controlToken", "canvasReady", "updateUser"]) Hooks.on(gancho, pedir);
  for (const gancho of ["createItem", "updateItem", "deleteItem"]) {
    Hooks.on(gancho, (item) => { if (item.parent?.type === "personagem") pedir(); });
  }
}
