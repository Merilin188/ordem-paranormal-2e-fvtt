/**
 * Teste estendido — a janela da mesa. O mestre escolhe um modelo (ou monta o seu), a
 * janela abre para todos, e cada jogador escolhe a perícia e rola pelo diálogo de teste
 * de sempre. O estado vive num setting de mundo; quem escreve é o mestre.
 */
import { SYSTEM_ID } from "../config.mjs";
import {
  MODELOS_ESTENDIDO, ESTENDIDO_VAZIO, ganhoDoTeste, pontosDo, falhasDo, periciaLivre, podeTestar,
  situacaoDo, faixaDo, fecharRodada,
} from "./teste-estendido-regras.mjs";
import { SOCIAIS, itemCom, rolagemAMais } from "./itens-regras.mjs";
import { duasMaisAltas } from "../dice/analise.mjs";
import { rolarTeste } from "../dice/teste.mjs";
import { aplicarDano } from "../dice/falha-critica.mjs";
import { comoMestre, paraTodos, registrarAcaoDeMestre, registrarAcaoDeTodos } from "../ui/socket.mjs";
import { registrarAcaoDeChat } from "../ui/chat.mjs";
import { chavesDoAtor, rotuloDeChave } from "../ui/ferramentas-testes.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;
const CHAVE = "testeEstendido";
const L = (k, d) => (d ? game.i18n.format(`OP2.Estendido.${k}`, d) : game.i18n.localize(`OP2.Estendido.${k}`));
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));

export const estadoEstendido = () => ({ ...ESTENDIDO_VAZIO(), ...(game.settings.get(SYSTEM_ID, CHAVE) ?? {}) });
const gravar = (e) => game.settings.set(SYSTEM_ID, CHAVE, e);

async function card(conteudo, { classe = "", rolls = [] } = {}) {
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ alias: L("Titulo") }), rolls,
    content: `<div class="op2 op2-card ${classe}"><header class="op2-card__topo"><span class="op2-tag op2-tag--pequena">${esc(L("Titulo"))}</span></header>${conteudo}</div>`,
  });
}

/* -- operações do mestre ------------------------------------------------------ */

const OPS = {
  async registrar(e, teste) {
    if (!podeTestar(e, teste.uuid) || !periciaLivre(e, teste.chave)) return;
    const antes = situacaoDo(e);
    e.testes = [...e.testes, { ...teste, rodada: e.rodada, ciclo: e.ciclo ?? 0 }];
    const agora = situacaoDo(e);
    await gravar(e);
    await card(`<p class="op2-card__texto"><strong>${esc(teste.nome)}</strong> · ${esc(teste.rotulo)}: ${esc(teste.sucesso ? L("Somou", { n: teste.ganho }) : L("UmaFalha"))}</p>
      ${teste.nota ? `<p class="op2-prontidao-nota"><i class="fa-solid fa-vest" aria-hidden="true"></i> ${esc(teste.nota)}</p>` : ""}<p class="op2-ajuda">${esc(placar(e))}</p>`);
    if (!agora || antes) return;
    if (e.porRodada) return void await card(`<p class="op2-card__desfecho op2-card__desfecho--sucesso"><i class="fa-solid fa-eye"></i> ${esc(L("AlcancouRodada", { nome: e.nome }))}</p>`);
    await encerrar(e, agora);
  },
  async rodada(e) {
    const { estado, houveFalha, recomecou } = fecharRodada(e);
    await gravar(estado);
    if (recomecou) await card(`<p class="op2-card__texto">${esc(L("Recomecou", { nome: e.nome }))}</p>`);
    if (!houveFalha || !Roll.validate(e.danoFalha ?? "")) return;
    const roll = await new Roll(e.danoFalha).evaluate();
    const atores = (await Promise.all(e.participantes.map((u) => fromUuid(u)))).filter(Boolean);
    // O card leva o roll, e o Dice So Nice o anima: sem `mostrarDados3D` aqui.
    await card(`<p class="op2-card__desfecho op2-card__desfecho--falha"><i class="fa-solid fa-heart-crack"></i> ${esc(L("DanoDaRodada", { n: roll.total, nomes: atores.map((a) => a.name).join(", ") }))}</p>`, { rolls: [roll] });
    for (const ator of atores) await aplicarDano(ator, roll.total, "pd", { tipo: "emocional" });
  },
  /** Tira o último teste (perícia recusada pelo mestre, clique errado). */
  async desfazer(e) { await gravar({ ...e, testes: e.testes.slice(0, -1), fim: null }); },
  async pontos(e, { delta }) { await gravar({ ...e, base: Math.max(-999, (Number(e.base) || 0) + delta) }); },
  async parar(e) { await encerrar(e, situacaoDo(e) ?? "parou"); },
  async fechar() { await gravar(ESTENDIDO_VAZIO()); },
};

const placar = (e) => `${L("Placar", { pontos: pontosDo(e), meta: e.meta })}${e.maxFalhas > 0 ? ` · ${L("PlacarFalhas", { falhas: falhasDo(e), max: e.maxFalhas })}` : ""}`;

async function encerrar(e, fim) {
  const faixa = faixaDo(e);
  await gravar({ ...e, fim });
  const texto = faixa ? (faixa.chave ? L(`Faixa.${faixa.chave}`) : faixa.texto) : "";
  await card(`<p class="op2-card__desfecho op2-card__desfecho--${fim === "sucesso" ? "sucesso" : "falha"}"><i class="fa-solid ${fim === "sucesso" ? "fa-flag-checkered" : "fa-xmark"}"></i> ${esc(L(`Fim.${fim}`, { nome: e.nome }))}</p>
    <p class="op2-ajuda">${esc(placar(e))}</p>${texto ? `<p class="op2-card__texto">${esc(texto)}</p>` : ""}`);
  if (!faixa?.pd) return;
  const atores = (await Promise.all(e.participantes.map((u) => fromUuid(u)))).filter((a) => a?.system?.recursos?.pd);
  for (const ator of atores) {
    const { value, max } = ator.system.recursos.pd;
    await ator.update({ "system.recursos.pd.value": Math.min(max ?? value + faixa.pd, value + faixa.pd) });
  }
  await card(`<p class="op2-card__texto">${esc(L("RecuperouPD", { n: faixa.pd, nomes: atores.map((a) => a.name).join(", ") }))}</p>`);
}

// Um de cada vez: dois jogadores rolando juntos não podem gravar por cima um do outro.
let fila = Promise.resolve();
function executar({ op, ...dados }) {
  fila = fila.then(() => OPS[op]?.(estadoEstendido(), dados)).catch((erro) => console.error("OP2 | teste estendido", erro));
  return fila;
}
const pedir = (op, dados = {}) => comoMestre("op2Estendido", { op, ...dados });

/* -- janela ------------------------------------------------------------------- */

class EstendidoApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "op2-estendido",
    classes: ["op2", "op2-estendido"],
    window: { title: "OP2.Estendido.Titulo", icon: "fa-solid fa-list-check", resizable: true },
    position: { width: 520, height: "auto" },
    actions: {
      rolar: EstendidoApp.#rolar,
      rodada: () => pedir("rodada"),
      desfazer: () => pedir("desfazer"),
      mais: () => pedir("pontos", { delta: 1 }),
      menos: () => pedir("pontos", { delta: -1 }),
      parar: () => pedir("parar"),
      fechar: () => pedir("fechar"),
      novo: () => configurarEstendido(),
      abrirParaTodos: EstendidoApp.#abrirParaTodos,
    },
  };

  static PARTS = { corpo: { template: `systems/${SYSTEM_ID}/templates/cena/teste-estendido.hbs`, scrollable: [""] } };

  escolhas = {};

  async _prepareContext() {
    const e = estadoEstendido();
    const pontos = pontosDo(e);
    return {
      e, gm: game.user.isGM, pontos, falhas: falhasDo(e),
      porcento: Math.max(0, Math.min(100, Math.round((pontos / Math.max(1, e.meta)) * 100))),
      marcasFalha: Array.from({ length: e.maxFalhas }, (_, i) => i < falhasDo(e)),
      fimTexto: e.fim ? L(`Fim.${e.fim}`, { nome: e.nome }) : "",
      participantes: e.participantes.map((uuid) => {
        const ator = fromUuidSync(uuid);
        if (!ator) return null;
        const livres = chavesDoAtor(ator).filter((c) => periciaLivre(e, c));
        const atual = livres.includes(this.escolhas[uuid]) ? this.escolhas[uuid] : livres.includes("percepcao") ? "percepcao" : livres[0];
        return {
          uuid, nome: ator.name, img: ator.img, pode: ator.isOwner && podeTestar(e, uuid), jaTestou: e.ativo && !e.fim && !podeTestar(e, uuid),
          pericias: livres.map((c) => ({ c, r: rotuloDeChave(c, ator), sel: c === atual })).sort((a, b) => a.r.localeCompare(b.r, "pt-BR")),
        };
      }).filter(Boolean),
      testes: [...e.testes].reverse(),
    };
  }

  _onRender(contexto, opcoes) {
    super._onRender(contexto, opcoes);
    for (const campo of this.element.querySelectorAll("select[data-uuid]")) {
      campo.addEventListener("change", () => { this.escolhas[campo.dataset.uuid] = campo.value; });
    }
  }

  /** Alguém fechou a janela no meio: o mestre a põe de volta na tela da mesa inteira. */
  static #abrirParaTodos() {
    if (!game.user.isGM) return;
    paraTodos("op2EstendidoAbrir", {});
    ui.notifications.info(L("AbertaParaTodos"));
  }

  static async #rolar(_evento, alvo) {
    const { uuid } = alvo.dataset;
    const ator = await fromUuid(uuid);
    const chave = this.element.querySelector(`select[data-uuid="${CSS.escape(uuid)}"]`)?.value;
    const e = estadoEstendido();
    if (!ator?.isOwner || !chave || !podeTestar(e, uuid) || !periciaLivre(e, chave)) return;
    const roll = await rolarTeste(ator, { chavePericia: chave, dt: e.dt, contexto: `${L("Titulo")} — ${e.nome}` });
    if (!roll) return;
    const contados = roll.dados.filter((d) => !d.pavor && !d.consumido);
    const ganho = ganhoDoTeste({ sucesso: roll.sucesso, critico: roll.critico, ra: roll.ra, duas: roll.critico ? duasMaisAltas(contados) : [] });
    const jaqueta = ganho ? await usarJaqueta(ator, chave, contados, roll.critico ? 2 : 1) : null;
    await pedir("registrar", {
      uuid, nome: ator.name, chave, rotulo: rotuloDeChave(chave, ator), nota: jaqueta?.nota ?? "",
      sucesso: Boolean(roll.sucesso || roll.critico),
      critico: Boolean(roll.critico),
      ganho: ganho + (jaqueta?.valor ?? 0),
    });
  }
}

/**
 * Jaqueta de Couro: uma vez por cena, ao passar num teste social do estendido, soma mais
 * uma rolagem (a próxima mais alta) na pontuação.
 */
async function usarJaqueta(ator, chave, dados, jaContados) {
  if (!SOCIAIS.has(chave)) return null;
  const item = itemCom(ator, "jaqueta", { vestido: true });
  const valor = rolagemAMais(dados.map((d) => d.resultado), jaContados);
  if (!item || item.system.usadoNaCena || !valor) return null;
  const sim = await DialogV2.confirm({
    window: { title: item.name, icon: "fa-solid fa-vest" }, classes: ["op2", "op2-dlg"], rejectClose: false,
    content: `<p>${esc(L("JaquetaPergunta", { n: valor }))}</p>`,
  });
  if (!sim) return null;
  await item.update({ "system.usadoNaCena": true });
  return { valor, nota: L("JaquetaNota", { item: item.name, n: valor }) };
}

let app = null;
export function abrirEstendido() {
  app ??= new EstendidoApp();
  app.render({ force: true });
}

/** O mestre escolhe o modelo, confere os números e quem participa. */
export async function configurarEstendido() {
  if (!game.user.isGM) return;
  const personagens = game.actors.filter((a) => a.type === "personagem");
  const naCena = new Set((canvas?.scene?.tokens ?? []).map((t) => t.actorId));
  const donos = new Set(game.users.filter((u) => !u.isGM && u.character).map((u) => u.character.id));
  const marcado = (a) => donos.has(a.id) || (!donos.size && naCena.has(a.id));
  const modelos = Object.keys(MODELOS_ESTENDIDO);
  const preencher = (form, chave) => {
    const m = MODELOS_ESTENDIDO[chave];
    const f = form.elements;
    f.nome.value = L(`Modelo.${chave}`);
    f.dt.value = m.dt; f.meta.value = m.meta; f.maxFalhas.value = m.maxFalhas; f.danoFalha.value = m.danoFalha;
    f.aberto.checked = m.aberto; f.porRodada.checked = m.porRodada;
  };
  const dados = await DialogV2.wait({
    window: { title: L("Titulo"), icon: "fa-solid fa-list-check" },
    classes: ["op2", "op2-dlg"],
    position: { width: 460 },
    content: `<label>${esc(L("ModeloRotulo"))}<select name="modelo">${modelos.map((m) => `<option value="${m}">${esc(L(`Modelo.${m}`))}</option>`).join("")}</select></label>
      <label>${esc(L("Nome"))}<input type="text" name="nome"></label>
      <div class="op2-estendido__campos">
        <label>${esc(L("Dt"))}<input type="number" name="dt" min="1"></label>
        <label>${esc(L("Meta"))}<input type="number" name="meta" min="1"></label>
        <label data-tooltip="${esc(L("MaxFalhasDica"))}">${esc(L("MaxFalhas"))}<input type="number" name="maxFalhas" min="0"></label>
        <label data-tooltip="${esc(L("DanoFalhaDica"))}">${esc(L("DanoFalha"))}<input type="text" name="danoFalha"></label>
      </div>
      <label class="op2-estendido__marca"><input type="checkbox" name="aberto"> <span>${esc(L("Aberto"))}</span></label>
      <label class="op2-estendido__marca"><input type="checkbox" name="porRodada"> <span>${esc(L("PorRodada"))}</span></label>
      <fieldset><legend>${esc(L("Participantes"))}</legend><div class="op2-estendido__quem">
        ${personagens.map((a) => `<label class="op2-estendido__marca"><input type="checkbox" name="quem" value="${a.uuid}" ${marcado(a) ? "checked" : ""}> <span>${esc(a.name)}</span></label>`).join("")}
      </div></fieldset>`,
    render: (_evento, dialogo) => {
      const form = (dialogo.element ?? dialogo).querySelector("form");
      preencher(form, form.elements.modelo.value);
      form.elements.modelo.addEventListener("change", () => preencher(form, form.elements.modelo.value));
    },
    buttons: [
      {
        action: "ok", label: L("Comecar"), icon: "fa-solid fa-play", default: true,
        callback: (_evento, botao) => {
          const f = botao.form.elements;
          return {
            nome: f.nome.value.trim(), dt: Number(f.dt.value) || 10, meta: Math.max(1, Number(f.meta.value) || 20),
            maxFalhas: Math.max(0, Number(f.maxFalhas.value) || 0), danoFalha: f.danoFalha.value.trim(),
            aberto: f.aberto.checked, porRodada: f.porRodada.checked, faixas: MODELOS_ESTENDIDO[f.modelo.value].faixas,
            participantes: [...botao.form.querySelectorAll("input[name=quem]:checked")].map((c) => c.value),
          };
        },
      },
      { action: "cancel", label: game.i18n.localize("OP2.Ferramentas.Cancelar") },
    ],
    rejectClose: false,
  });
  if (!dados?.meta) return;
  if (!dados.participantes.length) return void ui.notifications.warn(L("SemParticipantes"));
  await gravar({ ...ESTENDIDO_VAZIO(), ...dados, nome: dados.nome || L("Titulo"), ativo: true });
  await card(`<p class="op2-card__texto"><strong>${esc(dados.nome)}</strong> — ${esc(L("Comecou", { dt: dados.dt, meta: dados.meta }))}</p>
    <div class="op2-card__acoes"><button type="button" class="op2-botao op2-botao--pequeno" data-op2-acao="estendido-abrir">${esc(L("Abrir"))}</button></div>`);
  // `paraTodos` só chega aos outros: quem começou abre a própria janela.
  abrirEstendido();
  paraTodos("op2EstendidoAbrir", {});
}

/** O botão do mestre: com um em andamento, abre a janela; senão, monta um novo. */
export function botaoEstendido() {
  if (estadoEstendido().ativo) abrirEstendido();
  else void configurarEstendido();
}

/* -- botão flutuante ----------------------------------------------------------- */

const ID_BOTAO = "op2-botao-estendido";

/** O jogador vê o ícone enquanto o teste acontece; o mestre, até fechar a janela de todos. */
export const botaoVisivel = (e, gm) => Boolean(e.ativo && (gm || !e.fim));

function posicionarBotao() {
  const botao = document.getElementById(ID_BOTAO);
  if (botao) botao.style.right = `${(document.getElementById("sidebar")?.getBoundingClientRect().width ?? 0) + 12}px`;
}

function atualizarBotao() {
  const botao = document.getElementById(ID_BOTAO);
  const e = estadoEstendido();
  if (!botao) return;
  // Style direto: a regra do botão não está na camada, e `hidden` perderia para ela.
  botao.style.display = botaoVisivel(e, game.user.isGM) ? "" : "none";
  botao.dataset.tooltip = e.nome ? `${L("Titulo")}: ${e.nome}` : L("Titulo");
}

function criarBotao() {
  if (document.getElementById(ID_BOTAO)) return;
  const botao = document.createElement("button");
  Object.assign(botao, { id: ID_BOTAO, type: "button", className: "op2 op2-botao-flutuante op2-botao-flutuante--estendido" });
  botao.dataset.tooltipDirection = "LEFT";
  botao.setAttribute("aria-label", L("Titulo"));
  botao.innerHTML = '<i class="fa-solid fa-list-check" aria-hidden="true"></i>';
  botao.addEventListener("click", () => (app?.rendered ? app.close() : abrirEstendido()));
  document.body.appendChild(botao);
  posicionarBotao();
  document.getElementById("sidebar")?.addEventListener("transitionend", posicionarBotao);
}

/** Chamar no `init`. */
export function registrarTesteEstendido() {
  game.settings.register(SYSTEM_ID, CHAVE, {
    scope: "world", config: false, type: Object, default: {},
    onChange: () => {
      atualizarBotao();
      if (!estadoEstendido().ativo) return void app?.close();
      if (app?.rendered) app.render();
    },
  });
  registrarAcaoDeMestre("op2Estendido", executar);
  registrarAcaoDeTodos("op2EstendidoAbrir", abrirEstendido);
  registrarAcaoDeChat("estendido-abrir", () => abrirEstendido(), { semAtor: true });
  Hooks.once("ready", () => { criarBotao(); atualizarBotao(); });
  Hooks.on("collapseSidebar", () => setTimeout(posicionarBotao, 400));
}
