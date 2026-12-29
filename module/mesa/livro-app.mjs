/**
 * O livro folheável (o Compêndio da Ordem, ou qualquer diário feito de imagens).
 *
 * As páginas são as páginas de imagem de um diário do mundo; nada do livro vem no pacote.
 * Uma página pode trazer campos (`flags.<sistema>.campos`: `[id, "m"|"t", x, y, w, h]`, em
 * fração da página): caixinha de marcar e linha de escrever. O que o grupo marca fica na
 * investigação aberta, então cada missão tem o seu Compêndio preenchido.
 */
import { SYSTEM_ID } from "../config.mjs";
import { aberturas, aberturaDaPagina, areaDaCaixinha, topo, vaga } from "./regras.mjs";
import { estadoDa, mesaAtual, mudar, prepararLeitura } from "./dados.mjs";
import { ligarZoom } from "./zoom.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;
const L = (chave) => game.i18n.localize(`OP2.Livro.${chave}`);

export const paginasDoLivro = (diario) => (diario?.pages.contents ?? [])
  .filter((p) => p.type === "image" && p.src)
  .sort((a, b) => a.sort - b.sort)
  .map((p) => ({ id: p.id, nome: p.name, src: p.src, campos: p.getFlag(SYSTEM_ID, "campos") ?? [] }));

/** O diário que um item abre: o ligado a ele, ou o do Compêndio, para a ferramenta Compêndio. */
export function livroDoItem(item) {
  const uuid = item?.getFlag?.(SYSTEM_ID, "livro") || (item?.type === "ferramenta" && item.system.subtipo === "compendio" ? game.settings.get(SYSTEM_ID, "livroCompendio") : "");
  const diario = uuid ? fromUuidSync(uuid) : null;
  return diario?.documentName === "JournalEntry" && paginasDoLivro(diario).length ? diario : null;
}

/** Os livros que o grupo tem em mãos: `[{diario, com: "Amanda"}]`. O mestre vê também o que ninguém pegou. */
export function livrosDoGrupo() {
  const r = new Map();
  for (const ator of game.actors) {
    if (ator.type !== "personagem" || !ator.hasPlayerOwner) continue;
    for (const item of ator.items) {
      const diario = livroDoItem(item);
      if (diario && !r.has(diario.id)) r.set(diario.id, { diario, com: ator.name });
    }
  }
  const padrao = fromUuidSync(game.settings.get(SYSTEM_ID, "livroCompendio") || "");
  if (game.user.isGM && padrao && !r.has(padrao.id) && paginasDoLivro(padrao).length) r.set(padrao.id, { diario: padrao, com: "" });
  return [...r.values()];
}

/**
 * Uma página com o que foi marcado nela. `aoMudar(campo, valor)` liga os campos; sem ele,
 * `aoNegar` diz a quem clicou por que não dá. `el.pintar(marcas)` atualiza sem refazer a
 * página: refeita no meio de um clique, o clique se perdia.
 */
export function folha(pagina, marcas = {}, aoMudar = null, aoNegar = null) {
  const el = document.createElement("div");
  el.className = "op2-folha";
  const img = Object.assign(document.createElement("img"), { src: foundry.utils.getRoute(pagina.src), alt: pagina.nome, draggable: false });
  el.append(img);
  const pintores = [];
  el.pintar = (novas) => { for (const p of pintores) p(novas); };
  for (const dados of pagina.campos) {
    const [id, tipo, x, y, w, h] = dados;
    const marcar = tipo === "m";
    const campo = document.createElement(marcar ? "button" : aoMudar ? "textarea" : "div");
    campo.className = marcar ? "op2-folha__marca" : "op2-folha__linhas";
    const area = marcar ? areaDaCaixinha(pagina.campos, dados) : { x, y, w, h };
    const posto = (alvo, a, em = { x: 0, y: 0, w: 1, h: 1 }) => Object.assign(alvo.style, {
      left: `${((a.x - em.x) / em.w) * 100}%`, top: `${((a.y - em.y) / em.h) * 100}%`, width: `${(a.w / em.w) * 100}%`, height: `${(a.h / em.h) * 100}%`,
    });
    posto(campo, area);
    if (marcar) {
      campo.type = "button";
      campo.dataset.campo = id;
      const caixa = Object.assign(document.createElement("span"), { className: "op2-folha__caixa" });
      posto(caixa, { x, y, w, h }, area);
      campo.append(caixa);
      const pintar = (v) => { campo.setAttribute("aria-pressed", String(v)); campo.classList.toggle("op2-folha__marca--sim", v); };
      pintores.push((novas) => pintar(Boolean(novas[id])));
      campo.setAttribute("aria-label", L("Marcar"));
      if (aoMudar || aoNegar) campo.addEventListener("click", (e) => {
        e.stopPropagation(); // na página vista de perto, clicar no papel é a lupa
        if (!aoMudar) return aoNegar();
        const v = campo.getAttribute("aria-pressed") !== "true";
        pintar(v);
        aoMudar(id, v);
      });
      else campo.tabIndex = -1;
    } else if (aoMudar) {
      campo.maxLength = 2000;
      campo.setAttribute("aria-label", L("Escrever"));
      campo.addEventListener("click", (e) => e.stopPropagation());
      campo.addEventListener("change", () => aoMudar(id, campo.value));
      // Quem está escrevendo não perde o texto porque outra pessoa marcou algo.
      pintores.push((novas) => { if (campo !== document.activeElement) campo.value = novas[id] ?? ""; });
    } else pintores.push((novas) => { campo.textContent = novas[id] ?? ""; });
    el.append(campo);
  }
  el.pintar(marcas);
  return el;
}

class LivroApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "op2-livro",
    classes: ["op2", "op2-livro"],
    window: { title: "OP2.Livro.Titulo", icon: "fa-solid fa-book", resizable: true },
    position: { width: 1040, height: 760 },
    actions: {
      virar: LivroApp.#virar,
      destacar: LivroApp.#destacar,
      painel: LivroApp.#painel,
    },
  };

  static PARTS = { corpo: { template: `systems/${SYSTEM_ID}/templates/mesa/livro.hbs` } };

  /** O nome da investigação vem do mestre: não passa pela troca de nomes por "???". */
  semMascara = true;
  diario = null;
  abertura = 0;
  #virando = false;
  /** Para qual quadro (e com que permissão) as páginas abertas foram montadas. */
  #montadoPara = "";
  /** O zoom continua o mesmo ao virar a página; fechar o livro volta ao inteiro. */
  #zoom = 1;
  #lente = null;

  get title() { return this.diario?.name ?? L("Titulo"); }
  get #paginas() { return paginasDoLivro(this.diario); }

  async _prepareContext() {
    const mesa = mesaAtual();
    return { mesa: mesa?.nome ?? "", podeDestacar: Boolean(mesa) };
  }

  _onRender(contexto, opcoes) {
    super._onRender(contexto, opcoes);
    this.#montar();
    const palco = this.element.querySelector(".op2-livro__palco");
    const lente = palco.querySelector(".op2-livro__lente");
    this.#lente = ligarZoom(lente, palco.querySelector(".op2-livro__aberto"), {
      valor: this.#zoom, aplicar: (z) => lente.style.setProperty("--ampliado", z), aoMudar: (z) => { this.#zoom = z; },
    });
    this.element.querySelector(".op2-livro__centro").append(this.#lente.barra);
    palco.addEventListener("keydown", (e) => {
      if (this.#lente.tecla(e)) return;
      const passo = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[e.key];
      if (!passo || e.target.matches("textarea")) return;
      e.preventDefault(); e.stopPropagation();
      void this.virar(passo);
    });
    palco.focus({ preventScroll: true });
  }

  _onClose(opcoes) {
    super._onClose(opcoes);
    this.#zoom = 1;
  }

  /** Virou a página com zoom: a leitura recomeça no alto da primeira página, ou da última, voltando. */
  #irAoComeco(passo) {
    if (this.#zoom <= 1) return;
    const lente = this.element.querySelector(".op2-livro__lente");
    const lados = [...this.element.querySelectorAll(".op2-livro__lado")].filter((l) => !l.querySelector(".op2-folha--vazia"));
    const lado = (passo > 0 ? lados[0] : lados.at(-1))?.getBoundingClientRect();
    const l = lente.getBoundingClientRect();
    if (lado) { lente.scrollLeft += lado.left - l.left; lente.scrollTop += lado.top - l.top; }
  }

  #podeMarcar(mesa) { return Boolean(mesa) && (game.user.isGM || mesa.aberta); }
  #chave(mesa) { return JSON.stringify([mesa?.id ?? "", mesa?.nome ?? "", this.#podeMarcar(mesa)]); }

  #folha(i) {
    const vazia = document.createElement("div");
    vazia.className = "op2-folha op2-folha--vazia";
    if (i === null) return vazia;
    const mesa = mesaAtual();
    const p = this.#paginas[i];
    return p ? folha(p, mesa?.livro ?? {}, this.#podeMarcar(mesa) ? (id, valor) => void mudar(mesa.id, [{ col: "livro", id, dados: valor }]) : null, () => ui.notifications.warn(L("SemMesa"))) : vazia;
  }

  /** Desenha a abertura atual (sem animação). */
  #montar() {
    const abs = aberturas(this.#paginas.length);
    this.abertura = Math.max(0, Math.min(abs.length - 1, this.abertura));
    const [e, d] = abs[this.abertura] ?? [null, null];
    const lados = this.element.querySelectorAll(".op2-livro__lado");
    lados[0]?.replaceChildren(this.#folha(e));
    lados[1]?.replaceChildren(this.#folha(d));
    this.element.querySelector(".op2-livro__folha-viva")?.remove();
    const palco = this.element.querySelector(".op2-livro__aberto");
    palco.classList.toggle("op2-livro__aberto--capa", e === null);
    palco.classList.toggle("op2-livro__aberto--fim", d === null);
    this.#rodape(abs, e, d);
    this.#montadoPara = this.#chave(mesaAtual());
  }

  #rodape(abs, e, d) {
    const total = this.#paginas.length;
    const nums = [e, d].filter((i) => i !== null).map((i) => i + 1);
    this.element.querySelector(".op2-livro__conta").textContent = game.i18n.format("OP2.Livro.Pagina", { n: nums.join("–"), total });
    for (const b of this.element.querySelectorAll("[data-action=virar]")) b.disabled = Number(b.dataset.passo) < 0 ? this.abertura === 0 : this.abertura >= abs.length - 1;
    for (const b of this.element.querySelectorAll("[data-action=destacar]")) {
      const i = b.dataset.lado === "e" ? e : d;
      b.hidden = i === null;
      if (i !== null) { b.dataset.pagina = i; b.querySelector("span").textContent = game.i18n.format("OP2.Livro.Destacar", { n: i + 1 }); }
    }
  }

  async virar(passo) {
    const abs = aberturas(this.#paginas.length);
    const alvo = this.abertura + passo;
    if (this.#virando || !abs[alvo]) return;
    const palco = this.element.querySelector(".op2-livro__aberto");
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden) { this.abertura = alvo; this.#montar(); return this.#irAoComeco(passo); }
    this.#virando = true;
    const [e0, d0] = abs[this.abertura];
    const [e1, d1] = abs[alvo];
    const lados = this.element.querySelectorAll(".op2-livro__lado");
    const viva = document.createElement("div");
    viva.className = `op2-livro__folha-viva op2-livro__folha-viva--${passo > 0 ? "ir" : "vir"}`;
    const [frente, verso] = [document.createElement("div"), document.createElement("div")];
    frente.className = "op2-livro__frente"; verso.className = "op2-livro__verso";
    frente.append(this.#folha(passo > 0 ? d0 : e0));
    verso.append(this.#folha(passo > 0 ? e1 : d1));
    viva.append(frente, verso);
    palco.classList.remove("op2-livro__aberto--capa", "op2-livro__aberto--fim");
    if (passo > 0) lados[1].replaceChildren(this.#folha(d1));
    else lados[0].replaceChildren(this.#folha(e1));
    palco.append(viva);
    await Promise.race([viva.getAnimations()[0]?.finished ?? null, new Promise((r) => { setTimeout(r, 900); })]).catch(() => {});
    this.abertura = alvo;
    this.#virando = false;
    if (this.rendered) { this.#montar(); this.#irAoComeco(passo); }
  }

  /** A mesa mudou: repinta as marcas no lugar. Só refaz as páginas se mudou o quadro ou o que se pode nele. */
  atualizar() {
    if (!this.rendered || this.#virando) return;
    const mesa = mesaAtual();
    if (this.#chave(mesa) !== this.#montadoPara) { if (!this.element.querySelector("textarea:focus")) void this.render(); return; }
    for (const f of this.element.querySelectorAll(".op2-folha")) f.pintar?.(mesa?.livro ?? {});
  }

  static #virar(_evento, alvo) { void this.virar(Number(alvo.dataset.passo)); }

  static async #destacar(_evento, alvo) {
    const mesa = mesaAtual();
    const p = this.#paginas[Number(alvo.dataset.pagina)];
    if (!mesa || !p) return;
    const evs = estadoDa(mesa.id)?.evidencias;
    const caixa = { w: 330, h: 443 };
    await mudar(mesa.id, [{ col: "evidencias", id: foundry.utils.randomID(), dados: {
      tipo: "pagina", livro: this.diario.id, pagina: p.id, titulo: game.i18n.format("OP2.Livro.Folha", { livro: this.diario.name, n: Number(alvo.dataset.pagina) + 1 }),
      assina: game.user.character?.name ?? game.user.name, ...caixa, ...vaga(evs, caixa), r: Math.random() * 10 - 5, z: topo(evs),
    } }]);
    ui.notifications.info(game.i18n.format("OP2.Livro.Destacada", { mesa: mesa.nome }));
  }

  static async #painel() { (await import("./mesa-app.mjs")).abrirMesa(); }
}

/** O livro abre do maior tamanho que a tela dá com folga: a letra das páginas é miúda. */
function tamanhoDeAbertura() {
  const height = Math.round(Math.max(560, Math.min(1200, innerHeight * 0.88)));
  return { height, width: Math.round(Math.min(innerWidth * 0.94, (height - 150) * 1.489 + 130)) };
}

let janela = null;
/** Abre um livro. `pagina`: id da página, para já abrir nela. */
export async function abrirLivro(diario, { pagina = null } = {}) {
  if (!diario) return null;
  await prepararLeitura();
  janela ??= new LivroApp({ position: tamanhoDeAbertura() });
  if (janela.diario?.id !== diario.id) { janela.diario = diario; janela.abertura = 0; }
  const i = pagina ? paginasDoLivro(diario).findIndex((p) => p.id === pagina) : -1;
  if (i >= 0) janela.abertura = aberturaDaPagina(i);
  await janela.render({ force: true });
  janela.bringToFront();
  return janela;
}

/** O clique no item: abre o livro se ele tiver um. O mestre sem livro ligado escolhe na hora. */
export async function abrirLivroDoItem(item) {
  const diario = livroDoItem(item);
  if (diario) return Boolean(await abrirLivro(diario));
  if (game.user.isGM && item.type === "ferramenta" && item.system.subtipo === "compendio") return Boolean(await ligarCompendio());
  return false;
}

/** O mestre escolhe qual diário de imagens é o Compêndio da Ordem deste mundo. */
export async function ligarCompendio() {
  const livros = game.journal.filter((d) => paginasDoLivro(d).length > 1);
  if (!livros.length) return void ui.notifications.warn(L("SemDiario"));
  const atual = game.settings.get(SYSTEM_ID, "livroCompendio");
  const uuid = await DialogV2.prompt({
    window: { title: "OP2.Livro.Ligar", icon: "fa-solid fa-book" }, classes: ["op2", "op2-ferr-dialogo"], rejectClose: false,
    content: `<p>${L("LigarDica")}</p><div class="form-group"><label>${L("Diario")}</label><select name="livro">${livros.map((d) => `<option value="${d.uuid}" ${d.uuid === atual ? "selected" : ""}>${foundry.utils.escapeHTML(d.name)} (${paginasDoLivro(d).length})</option>`).join("")}</select></div>`,
    ok: { label: "OP2.Livro.Ligar", callback: (_e, b) => b.form.elements.livro.value },
  });
  if (!uuid) return null;
  await game.settings.set(SYSTEM_ID, "livroCompendio", uuid);
  return abrirLivro(fromUuidSync(uuid));
}

export function registrarLivro() {
  game.settings.register(SYSTEM_ID, "livroCompendio", { scope: "world", config: false, type: String, default: "" });
  Hooks.on("op2.mesa", () => janela?.atualizar());
}
