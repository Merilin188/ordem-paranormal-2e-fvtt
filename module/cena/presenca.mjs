/**
 * Presença Aterradora: a primeira coisa quando a criatura aparece (Gamma, p. 33 e 36).
 * O mestre escolhe quem a viu; a tela dessas pessoas escurece por alguns segundos, sai o
 * card da habilidade e quem joga com cada uma recebe a janela do teste.
 *
 * Os números (dano, perícia, DT, NEX que evita) são os da própria habilidade na ficha:
 * aqui só mora quem é afetado e a encenação.
 */
import { mostrarHabilidadeNoChat, personagensDaCena } from "./habilidade-criatura.mjs";
import { resistir } from "./resistir-habilidade.mjs";
import { mostrarPresenca } from "../ui/presenca-efeito.mjs";
import { paraTodos, registrarAcaoDeTodos, responsavelPor } from "../ui/socket.mjs";
import { rotuloDePericia } from "../dice/teste.mjs";

const { DialogV2 } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(`OP2.Presenca.${k}`, d) : game.i18n.localize(`OP2.Presenca.${k}`));
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
/** O susto vem antes dos dados. */
const ANTES_DO_CARD = 3200;

/** É a Presença Aterradora, e a ficha diz como se resiste a ela? */
export const ehPresenca = (h) => Boolean(h?.resistePericia) && /^presença (aterradora|perturbadora)/i.test(String(h?.nome ?? "").trim());

/** A primeira Presença da ficha, para o botão do topo: `{id, nome}` ou null. */
export function presencaDe(sistema) {
  const achada = Object.entries(sistema?.habilidades ?? {}).find(([, h]) => ehPresenca(h));
  return achada ? { id: achada[0], nome: achada[1].nome } : null;
}

/** Os personagens escolhidos no perfil de cada jogador, conectado ou não. */
const personagensDosJogadores = () => [...new Set(game.users.filter((u) => !u.isGM).map((u) => u.character).filter((a) => a?.type === "personagem"))];

/** Junta os dois grupos sem repetir e diz em quais cada um está. Pura. */
export function quemPodeVer(cena, jogadores) {
  return [...new Set([...cena, ...jogadores])].map((ator) => ({
    ator, naCena: cena.includes(ator), jogador: jogadores.includes(ator), cego: Boolean(ator.statuses?.has?.("cego")),
  })).sort((a, b) => a.ator.name.localeCompare(b.ator.name, "pt-BR"));
}

/** Pergunta ao mestre quem viu a criatura e dispara. */
export async function abrirPresenca(criatura, id) {
  const h = criatura?.system.habilidades?.[id];
  if (!game.user.isGM || !h) return null;
  const lista = quemPodeVer(personagensDaCena(), personagensDosJogadores());
  if (!lista.length) return void ui.notifications.warn(L("Ninguem"));
  const grupo = lista.some((p) => p.naCena) ? "cena" : "jogadores";
  const marcado = (p, g) => !p.cego && (g === "cena" ? p.naCena : p.jogador);
  const opcao = (g) => `<label><input type="radio" name="grupo" value="${g}" ${g === grupo ? "checked" : ""} ${lista.some((p) => (g === "cena" ? p.naCena : p.jogador)) ? "" : "disabled"}> <span>${esc(L(g === "cena" ? "SoCena" : "TodosJogadores"))}</span></label>`;
  const escolhidos = await DialogV2.prompt({
    window: { title: `${h.nome}: ${criatura.name}`, icon: "fa-solid fa-eye" },
    classes: ["op2", "op2-dlg", "op2-presenca-janela"],
    position: { width: 420 },
    content: `<p>${esc(L("Quem"))}</p>
      <div class="op2-caixas op2-presenca-janela__grupo">${opcao("cena")}${opcao("jogadores")}</div>
      <ul class="op2-presenca-janela__lista">${lista.map((p) => `<li><label>
        <input type="checkbox" name="ator" value="${esc(p.ator.uuid)}" ${marcado(p, grupo) ? "checked" : ""}>
        <img src="${esc(p.ator.img)}" alt=""><strong>${esc(p.ator.name)}</strong>
        <small>${esc(p.cego ? L("Cego") : p.naCena ? L("NaCena") : L("ForaDaCena"))}</small></label></li>`).join("")}</ul>
      <p class="op2-ajuda">${esc(L("Ajuda", { pericia: rotuloDePericia(h.resistePericia), dt: h.resisteDt }))}</p>`,
    render: (_e, dialogo) => {
      const raiz = dialogo.element;
      for (const radio of raiz.querySelectorAll("[name=grupo]")) radio.addEventListener("change", () => {
        for (const caixa of raiz.querySelectorAll("[name=ator]")) caixa.checked = marcado(lista.find((p) => p.ator.uuid === caixa.value), radio.value);
      });
    },
    ok: {
      label: L("Disparar"), icon: "fa-solid fa-eye",
      callback: (_e, botao) => [...botao.form.querySelectorAll("[name=ator]:checked")].map((c) => c.value),
    },
    rejectClose: false,
  });
  if (!escolhidos) return null;
  if (!escolhidos.length) return void ui.notifications.warn(L("Ninguem"));
  return dispararPresenca(criatura, id, lista.map((p) => p.ator).filter((a) => escolhidos.includes(a.uuid)));
}

async function dispararPresenca(criatura, id, alvos) {
  const h = criatura.system.habilidades[id];
  const efeito = { uuids: alvos.map((a) => a.uuid), elemento: h.elemento ?? "", titulo: h.nome };
  paraTodos("op2PresencaEfeito", efeito);
  mostrarPresenca(efeito);
  await espera(ANTES_DO_CARD);
  const mensagem = await mostrarHabilidadeNoChat(criatura, id, { em: alvos });
  if (mensagem) paraTodos("op2PresencaTeste", { mensagemId: mensagem.id });
  return mensagem;
}

/** No cliente de cada jogador: a janela do teste. Fechou? O botão do card continua lá. */
async function pedirTeste({ mensagemId }) {
  if (game.user.isGM) return;
  let mensagem = null;
  for (let i = 0; i < 20 && !(mensagem = game.messages.get(mensagemId)); i++) await espera(150);
  if (!mensagem) return;
  const card = new DOMParser().parseFromString(mensagem.content, "text/html");
  for (const botao of card.querySelectorAll("[data-op2-acao=resistir-habilidade]")) {
    const ator = fromUuidSync(botao.dataset.atorUuid);
    if (!ator || responsavelPor(ator)?.id !== game.user.id) continue;
    const d = { ...botao.dataset, mensagemId };
    const rolar = await DialogV2.confirm({
      window: { title: d.nome, icon: "fa-solid fa-eye" }, classes: ["op2", "op2-dlg"],
      content: `<p>${L("Pedido", { nome: `<strong>${esc(ator.name)}</strong>`, pericia: esc(rotuloDePericia(d.pericia)), dt: esc(d.dt) })}</p>`,
      yes: { label: L("Rolar"), icon: "fa-solid fa-dice" }, no: { label: L("Depois") }, rejectClose: false,
    });
    if (rolar) await resistir(ator, d);
  }
}

export function registrarPresenca() {
  registrarAcaoDeTodos("op2PresencaEfeito", mostrarPresenca);
  registrarAcaoDeTodos("op2PresencaTeste", pedirTeste);
}
