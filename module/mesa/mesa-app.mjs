/**
 * O Quadro Mental: a mesa vista de cima, numa janela de cada um.
 *
 * O `render()` do ApplicationV2 desenha só a moldura. O que está na mesa é casado por id
 * em `sincronizar()`, sem refazer a tela: outra pessoa mexendo não tira o que você está
 * arrastando ou escrevendo. O que você faz aparece na hora (`#pendentes`) e vale quando o
 * mestre grava; se ele não gravar, volta para o lugar e a mesa avisa.
 */
import { SYSTEM_ID } from "../config.mjs";
import { paraTodos, paraUsuarios, registrarAcaoDeTodos } from "../ui/socket.mjs";
import {
  alfinete, aplicar, CAIXA_FITA, caixaDaImagem, caixaDoTexto, caminhoDoTraco, comFilhos, CORES_FIO, CORES_POSTIT, CORES_TINTA,
  curvaDoFio, DE_TEXTO, esticar, evidenciaEm, fatorPossivel, levarPregados, menorTamanho, mesaDe, naBeira, paraDentro, paraFora, podeApagar,
  publica, riscosEm, sanearMudanca, simplificar, TAMANHOS, TAMPOS, topo, vaga,
} from "./regras.mjs";
import {
  apagarMesa, copiarImagem, criarMesa, definirMesa, ehMesa, estadoDa, guardarAudio, lembrarMesa, mandarImagem, mesaAtual, mesasVisiveis, mudar, prepararLeitura, quemVe, reduzirImagem,
} from "./dados.mjs";
import { acertarRelogio, FERRAMENTAS, gravarCenario, lerCenario, OBJETOS, simboloDaMesa } from "./cenario.mjs";
import { assinatura, caixaDoEscrito, escalaDoPapel, imagemDa, montar, rotaDa, tituloDa } from "./evidencia.mjs";
import { acionarFita, desenhoDaFita, fitaNoAparelho, ligarTrilho, pararFita, pintarFitas } from "./fita.mjs";
import { achados, gaveta } from "./gavetas.mjs";
import { ligarZoom } from "./zoom.mjs";
import { abrirLivro, folha, ligarCompendio, livrosDoGrupo, paginasDoLivro } from "./livro-app.mjs";
import { chaveDoToken, esquecer, guardarRosto, revelar, rotular, rotuloDoRosto, SEM_NOME } from "./rostos.mjs";
import { pendurarRosto } from "./quem-e.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;
const L = (chave, dados) => (dados ? game.i18n.format(`OP2.Mesa.${chave}`, dados) : game.i18n.localize(`OP2.Mesa.${chave}`));
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const novoId = () => foundry.utils.randomID();
const giroSolto = () => Math.round(Math.random() * 10 - 5);
const eu = () => game.user.character?.name ?? game.user.name;
const PRAZO = 7000;

class MesaApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "op2-mesa",
    classes: ["op2", "op2-mesa"],
    window: { title: "OP2.Mesa.Titulo", icon: "fa-solid fa-thumbtack", resizable: true },
    position: { width: 1280, height: 820 },
    actions: {
      gaveta(_e, alvo) { this.#abrirGaveta(this.#aba === alvo.dataset.aba ? null : alvo.dataset.aba); },
      ferramenta(_e, alvo) { this.#usar(alvo.dataset.nome); },
      enviar() { this.element.querySelector("input[type=file]").click(); },
      doServidor() { this.#doServidor(); },
      audio() { this.#escolherAudio(); },
      fita(_e, alvo) { acionarFita(alvo); },
      chegaOculta(_e, alvo) {
        this.#chegaOculta = !this.#chegaOculta;
        alvo.setAttribute("aria-pressed", String(this.#chegaOculta));
        this.#avisar(L(this.#chegaOculta ? "OcultaLigada" : "OcultaDesligada"), 4000);
      },
      enquadrar() { this.enquadrar(); },
      ampliarMesa() { return this.#mudarTamanho(1); },
      reduzirMesa() { return this.#mudarTamanho(-1); },
      arrumar() { void gravarCenario({ cenario: !lerCenario().cenario }).then(() => this.#montarCenario()); },
      chamar() { this.#chamar(); },
      tinta(_e, alvo) { this.#cores[this.#tipoDeCor] = alvo.dataset.cor; this.#mostrarTintas(); },
      abrirCaso(_e, alvo) { void this.trocar(alvo.dataset.id); },
      novoCaso() { void this.#novoCaso(); },
      casoVisivel(_e, alvo) { void this.#casoVisivel(alvo.dataset.id); },
      casoRenomear(_e, alvo) { void this.#casoRenomear(alvo.dataset.id); },
      casoTampo(_e, alvo) { const m = estadoDa(alvo.dataset.id); void definirMesa(alvo.dataset.id, { tampo: TAMPOS[(TAMPOS.indexOf(m.tampo) + 1) % TAMPOS.length] }); },
      casoArquivar(_e, alvo) { const m = estadoDa(alvo.dataset.id); void definirMesa(alvo.dataset.id, { arquivada: !m.arquivada }); },
      casoApagar(_e, alvo) { void this.#casoApagar(alvo.dataset.id); },
      ligarCompendio() { void ligarCompendio(); },
      rostoMesa(_e, alvo) { void this.#pendurar(alvo.dataset.chave); },
      rostoRevelar(_e, alvo) { void revelar(alvo.dataset.chave, alvo.dataset.nome); },
      rostoEsquecer(_e, alvo) { void esquecer(alvo.dataset.chave); },
      achadoMesa(_e, alvo) { void this.#levarAchado(alvo.dataset.id); },
      hud(_e, alvo) { void this.#acaoDoHud(alvo); },
      fecharPerto() { this.#fecharPerto(); },
      abrirNoLivro(_e, alvo) { void abrirLivro(game.journal.get(alvo.dataset.livro), { pagina: alvo.dataset.pagina }); },
    },
  };

  static PARTS = { corpo: { template: `systems/${SYSTEM_ID}/templates/mesa/mesa.hbs` } };

  /** Esta janela já escolhe o que mostra: a troca automática de nomes não passa nela. */
  semMascara = true;
  mesaId = null;
  estado = null;
  #vista = { x: 0, y: 0, zoom: 0.5 };
  #vistas = new Map();
  #ferramenta = "mover";
  /** Vermelho e branco aparecem na madeira e no papel; as escuras ficam à escolha. */
  #cores = { tinta: CORES_TINTA[2], escrito: CORES_TINTA[3], postit: CORES_POSTIT[0], fio: CORES_FIO[0] };
  /** A evidência que está a caminho (o arquivo ainda subindo). */
  #esperando = null;
  #aba = null;
  #chegaOculta = true;
  #elementos = new Map();
  #pendentes = [];
  /** Posições de agora, enquanto alguém arrasta (eu ou outra pessoa). */
  #vivo = new Map();
  #arrastando = new Set();
  #editando = null;
  #fioDe = null;
  #hud = null;
  #perto = null;
  #relogio = null;
  #observador = null;
  #ultimoToque = { id: null, quando: 0 };

  get title() { return this.estado?.nome ? L("TituloDe", { nome: this.estado.nome }) : L("Titulo"); }
  get #quem() { return { mestre: game.user.isGM, usuario: game.user.id }; }
  /** Quem está com a lanterna desta mesa, se ela está no escuro. */
  get #lanterna() { return (this.estado && lanternas.get(this.mesaId)) || null; }
  get #podeMexer() { return Boolean(this.estado) && (game.user.isGM || (this.estado.aberta && !this.estado.arquivada)); }
  get #tipoDeCor() { return { postit: "postit", fio: "fio", escrever: "escrito" }[this.#ferramenta] ?? "tinta"; }
  #el(seletor) { return this.element.querySelector(`.op2-mesa__${seletor}`); }

  async _prepareContext() {
    return {
      mestre: game.user.isGM,
      temPersonagem: Boolean(game.user.character),
      chegaOculta: String(this.#chegaOculta),
      ferramentas: Object.entries(FERRAMENTAS).map(([nome, svg]) => ({ nome, svg, rotulo: L(`Ferramenta.${nome}`), dica: L(`FerramentaDica.${nome}`) })),
    };
  }

  _onRender(contexto, opcoes) {
    super._onRender(contexto, opcoes);
    this.#elementos.clear();
    this.#medida = 1;
    const tela = this.#el("tela");
    tela.addEventListener("pointerdown", (e) => this.#aoApertar(e));
    tela.addEventListener("contextmenu", (e) => this.#aoBotaoDireito(e));
    tela.addEventListener("wheel", (e) => this.#aoRolar(e), { passive: false });
    tela.addEventListener("keydown", (e) => this.#aoTeclar(e));
    tela.addEventListener("dragover", (e) => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; });
    tela.addEventListener("drop", (e) => void this.#aoSoltar(e));
    tela.addEventListener("paste", (e) => { const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); void this.#receberArquivo(f); } });
    tela.addEventListener("pointermove", (e) => this.#aoMoverPonteiro(e));
    tela.addEventListener("pointerleave", () => this.#mandarCursor(null));
    this.element.querySelector("input[type=file]").addEventListener("change", (e) => { const [f] = e.target.files; e.target.value = ""; if (f) void this.#receberArquivo(f); });
    this.#el("gaveta").addEventListener("change", (e) => { if (e.target.dataset.rosto) void rotular(e.target.dataset.rosto, e.target.value); });
    this.#observador?.disconnect();
    this.#observador = new ResizeObserver(() => { this.#fecharHud(); if (this.#vista.auto) this.enquadrar(); });
    this.#observador.observe(tela);
    clearInterval(this.#relogio);
    this.#relogio = setInterval(() => acertarRelogio(this.element), 15000);
    this.#usar(this.#ferramenta);
    this.#montarCenario();
    this.enquadrar();
    this.sincronizar();
    this.#mostrarGaveta();
    tela.focus({ preventScroll: true });
  }

  _onClose(opcoes) {
    super._onClose(opcoes);
    clearInterval(this.#relogio);
    this.#observador?.disconnect();
    pararFita();
    this.#editando = this.#perto = this.#hud = this.#fioDe = null;
    anunciar(null);
  }

  /** Troca de investigação. Sem `id`, a última aberta. */
  async trocar(id = null) {
    const lista = mesasVisiveis();
    const mesa = lista.find((m) => m.id === id) ?? lista.find((m) => m.id === this.mesaId) ?? mesaAtual() ?? lista[0] ?? null;
    if (this.mesaId) this.#vistas.set(this.mesaId, { ...this.#vista });
    this.mesaId = mesa?.id ?? null;
    this.#pendentes = [];
    this.#vivo.clear();
    pararFita();
    if (this.mesaId) await lembrarMesa(this.mesaId);
    anunciar(this.mesaId);
    if (!this.rendered) return;
    this.#fecharTudo();
    const vista = this.#vistas.get(this.mesaId);
    if (vista) { this.#vista = vista; this.#aplicarVista(); } else this.enquadrar();
    this.sincronizar();
    this.#mostrarGaveta();
  }

  /** O mundo mudou (outra pessoa, o mestre ou eu mesmo). */
  atualizar(id) {
    if (!this.rendered) return;
    if (!this.mesaId || !mesasVisiveis().some((m) => m.id === this.mesaId)) return void this.trocar();
    if (id === null) this.#montarCenario();
    if (id === null || id === this.mesaId) this.sincronizar();
    this.#mostrarGaveta();
  }

  /* -- Estado ---------------------------------------------------------- */

  #ler() {
    let estado = this.mesaId ? estadoDa(this.mesaId) : null;
    if (!estado) return null;
    const agora = Date.now();
    const igual = (m) => {
      const atual = estado[m.col]?.[m.id];
      if (m.dados === null) return atual === undefined;
      if (atual === undefined) return false;
      if (m.col === "livro") return atual === m.dados;
      return Object.entries(m.dados).every(([k, v]) => JSON.stringify(atual[k]) === JSON.stringify(v));
    };
    const vencidas = this.#pendentes.filter((m) => m.ate < agora && !igual(m));
    this.#pendentes = this.#pendentes.filter((m) => m.ate >= agora && !igual(m));
    if (vencidas.length) this.#avisar(L("NaoGravou"), 6000);
    estado = aplicar(estado, this.#pendentes);
    return estado;
  }

  /** Muda a mesa: já mostra aqui e pede para o mestre gravar. */
  #mudar(mudancas) {
    if (!this.estado) return false;
    if (!game.user.isGM && !game.users.activeGM) { this.#avisar(L("SemMestre"), 5000); this.sincronizar(); return false; }
    let estado = this.estado;
    const limpas = [];
    for (const m of mudancas) {
      const limpa = sanearMudanca(m, estado, this.#quem);
      if (!limpa) continue;
      limpas.push(limpa);
      estado = aplicar(estado, [limpa]);
    }
    if (!limpas.length) { this.sincronizar(); return false; }
    const ate = Date.now() + PRAZO;
    this.#pendentes.push(...limpas.map((m) => ({ ...m, ate })));
    setTimeout(() => { if (this.rendered) this.sincronizar(); }, PRAZO + 100);
    this.sincronizar();
    void mudar(this.mesaId, limpas);
    return true;
  }

  #criar(dados, id = novoId()) {
    const z = this.#topo();
    const ok = this.#mudar([{ col: "evidencias", id, dados: { assina: eu(), z, r: giroSolto(), ...(this.#soParaMim ? { ver: "ninguem" } : {}), ...dados } }]);
    return ok ? id : null;
  }

  /** O mestre com a "Oculta" ligada: tudo o que ele põe na mesa fica só com ele até mostrar. */
  get #soParaMim() { return game.user.isGM && this.#chegaOculta; }

  #topo() { return topo(this.estado?.evidencias); }
  /** A evidência com a posição de agora. */
  #ev(id) { const e = this.estado?.evidencias[id]; return e && this.#vivo.has(id) ? { ...e, ...this.#vivo.get(id) } : e; }

  /* -- Desenho ----------------------------------------------------------- */

  sincronizar() {
    if (!this.rendered && !this.element) return;
    this.estado = this.#ler();
    const e = this.estado;
    const titulo = this.element.querySelector(".window-title");
    if (titulo) titulo.textContent = this.title;
    this.element.querySelector(".op2-mesa__caso span").textContent = e?.nome ?? L("SemCasoAberto");
    this.#el("tampo").className = `op2-mesa__tampo op2-mesa__tampo--${e?.tampo ?? "madeira"}`;
    this.#el("estojo").classList.toggle("op2-mesa__estojo--parado", !this.#podeMexer);
    this.#el("tela").classList.toggle("op2-mesa__tela--parada", !this.#podeMexer);
    // Jogador sem nenhuma cena em jogo: nada de mesa, gaveta ou ferramenta.
    const sem = !e && !game.user.isGM;
    this.#el("sem").hidden = !sem;
    this.element.classList.toggle("op2-mesa--sem", sem);
    this.#medir();
    if (Boolean(this.#lanterna) !== this.element.classList.contains("op2-mesa--no-escuro")) this.#montarCenario();
    this.#pintarPresentes();
    // Um recado passageiro não é atropelado pelo aviso fixo.
    if (this.#el("aviso").hidden || this.#el("aviso").dataset.fixo) {
      this.#avisar(!e ? (game.user.isGM ? L("SemCasosMestre") : "") : e.arquivada && !game.user.isGM ? L("SoLeituraEncerrada") : !e.aberta ? L("PreparandoDica") : game.user.isGM && !quemVe(this.mesaId).length ? L("ForaDeJogo") : "");
    }

    const evs = e?.evidencias ?? {};
    if (this.#esperando && evs[this.#esperando]) { this.#esperando = null; this.#avisar(""); }
    const caixa = this.#el("evidencias");
    for (const [id, el] of this.#elementos) if (!evs[id]) { el.remove(); this.#elementos.delete(id); if (this.#hud?.id === id) this.#fecharHud(); if (this.#perto === id) this.#fecharPerto(); }
    if (fitaNoAparelho() && !evs[fitaNoAparelho()]) pararFita();
    const presas = new Set(Object.values(e?.fios ?? {}).flatMap((f) => [f.a, f.b]));
    const riscos = {};
    for (const par of Object.entries(e?.tracos ?? {})) (riscos[par[1].em || ""] ??= []).push(par);
    for (const [id, ev] of Object.entries(evs)) {
      let el = this.#elementos.get(id);
      if (!el) {
        el = document.createElement("div");
        Object.assign(el, { tabIndex: 0 });
        el.dataset.id = id;
        el.setAttribute("role", "group");
        this.#elementos.set(id, el);
        caixa.append(el);
      }
      if (this.#editando !== id) {
        const tracos = riscos[id] ?? [];
        const marcas = e.livro;
        const sinal = assinatura(ev, tracos, marcas, presas.has(id));
        if (el.sinal !== sinal) { el.sinal = sinal; montar(el, ev, { tracos, marcas, preso: presas.has(id) }); }
      }
      this.#colocar(id);
    }
    const soltos = riscos[""] ?? [];
    const svg = this.#el("tracos");
    const sinal = soltos.map(([id, t]) => `${id}${t.oculto ? "*" : ""}`).join();
    if (svg.dataset.sinal !== sinal) {
      svg.dataset.sinal = sinal;
      svg.innerHTML = soltos.map(([id, t]) => `<path data-traco="${id}" ${t.oculto ? 'class="op2-mesa__risco--oculto"' : ""} d="${caminhoDoTraco(t.pts)}" stroke="${t.cor}" stroke-width="${t.esp}"/>`).join("");
    }
    this.#desenharFios();
    pintarFitas();
    this.#el("perto").querySelector(".op2-folha")?.pintar(e?.livro ?? {});
  }

  #medida = 1;
  /** A mesa desta investigação pode ter sido ampliada: o tampo, a luz e os objetos da beira acompanham. */
  #medir() {
    const mesa = mesaDe(this.estado);
    const menor = this.element.querySelector("[data-action=reduzirMesa]");
    if (menor) menor.hidden = !this.estado?.tamanho;
    if (mesa.k === this.#medida) return;
    this.#medida = mesa.k;
    const mundo = this.#el("mundo").style;
    mundo.setProperty("--mw", `${mesa.w}px`); mundo.setProperty("--mh", `${mesa.h}px`); mundo.setProperty("--mk", mesa.k);
    this.#montarCenario();
    if (this.#vista.auto) this.enquadrar();
  }

  async #mudarTamanho(passo) {
    if (!this.estado || !game.user.isGM) return;
    const agora = this.estado.tamanho ?? 0;
    const tamanho = Math.max(0, Math.min(TAMANHOS.length - 1, agora + passo));
    if (tamanho === agora) return this.#avisar(L("MesaNoMaximo"), 3500);
    if (passo < 0 && tamanho < menorTamanho(this.estado)) return this.#avisar(L("MesaNaoCabe"), 5000);
    this.#vista = { ...this.#vista, auto: true };
    await definirMesa(this.mesaId, { tamanho });
  }

  #colocar(id) {
    const ev = this.#ev(id);
    const el = this.#elementos.get(id);
    if (!ev || !el) return;
    Object.assign(el.style, { left: `${ev.x - ev.w / 2}px`, top: `${ev.y - ev.h / 2}px`, width: `${ev.w}px`, height: `${ev.h}px`, transform: `rotate(${ev.r}deg)`, zIndex: ev.z });
    el.style.setProperty("--k", escalaDoPapel(ev));
  }

  #desenharFios() {
    const svg = this.#el("fios");
    const fios = this.estado?.fios ?? {};
    for (const g of [...svg.querySelectorAll("[data-fio]")]) if (!fios[g.dataset.fio]) g.remove();
    for (const [id, f] of Object.entries(fios)) {
      const [a, b] = [this.#ev(f.a), this.#ev(f.b)];
      let g = svg.querySelector(`[data-fio="${id}"]`);
      if (!a || !b) { g?.remove(); continue; }
      if (!g) {
        svg.insertAdjacentHTML("beforeend", `<g data-fio="${id}"><path class="op2-fio__sombra"/><path class="op2-fio__linha"/><path class="op2-fio__trama"/><path class="op2-fio__toque"/><circle class="op2-fio__alfinete" r="8"/><circle class="op2-fio__alfinete" r="8"/><circle class="op2-fio__brilho" r="2.6"/><circle class="op2-fio__brilho" r="2.6"/><foreignObject width="240" height="60"><div class="op2-fio__nota"><span></span></div></foreignObject></g>`);
        g = svg.lastElementChild;
      }
      const [p, q] = [alfinete(a), alfinete(b)];
      const c = curvaDoFio(p, q);
      for (const c2 of g.querySelectorAll("path")) c2.setAttribute("d", c.d);
      g.style.setProperty("--fio", f.cor);
      g.classList.toggle("op2-fio--oculto", Boolean(f.oculto));
      g.querySelectorAll(".op2-fio__alfinete").forEach((o, i) => { o.dataset.ev = [f.a, f.b][i]; o.setAttribute("cx", [p, q][i].x); o.setAttribute("cy", [p, q][i].y); });
      g.querySelectorAll(".op2-fio__brilho").forEach((o, i) => { o.setAttribute("cx", [p, q][i].x - 2.5); o.setAttribute("cy", [p, q][i].y - 2.5); });
      const nota = g.querySelector("foreignObject");
      nota.setAttribute("x", c.meio.x - 120); nota.setAttribute("y", c.meio.y - 30);
      nota.style.display = f.texto ? "" : "none";
      nota.querySelector("span").textContent = f.texto;
    }
  }

  #montarCenario() {
    const caixa = this.#el("cenario");
    const c = lerCenario();
    const mesa = mesaDe(this.estado);
    const objetos = Object.entries(OBJETOS).map(([nome, o]) => ({ nome, ...o, html: o.desenho({ simbolo: simboloDaMesa(), cafe: c.cafe }) }));
    livrosDoGrupo().forEach(({ diario, com }, i) => {
      const capa = paginasDoLivro(diario)[0];
      objetos.push({ nome: `livro-${diario.id}`, x: 210 + i * 60, y: 1230 - i * 50, tamanho: 230, giro: -7 + i * 9, livro: diario.id, dica: com ? L("LivroCom", { livro: diario.name, nome: com }) : L("LivroDoMestre", { livro: diario.name }), html: `<img src="${esc(rotaDa(capa.src))}" alt="${esc(diario.name)}" draggable="false">` });
    });
    caixa.classList.toggle("op2-mesa__cenario--guardado", !c.cenario);
    caixa.replaceChildren(...objetos.map((o) => {
      const el = document.createElement("div");
      el.className = `op2-obj op2-obj--${o.livro ? "livro" : o.nome}`;
      Object.assign(el.dataset, { obj: o.nome, ...(o.livro ? { livro: o.livro } : {}), tooltip: o.dica ?? L(`Objeto.${o.nome}`) });
      const p = c.pos[o.nome] ? { x: Math.min(mesa.w, c.pos[o.nome].x), y: Math.min(mesa.h, c.pos[o.nome].y) } : naBeira(o, mesa);
      Object.assign(el.style, { left: `${p.x}px`, top: `${p.y}px`, width: `${o.tamanho}px`, transform: `translate(-50%, -50%) rotate(${o.giro ?? 0}deg)` });
      el.innerHTML = o.html;
      return el;
    }));
    acertarRelogio(this.element);
    const lamp = c.pos.luminaria ?? OBJETOS.luminaria;
    const luz = this.#el("luz");
    const dono = this.#lanterna;
    luz.classList.toggle("op2-mesa__luz--apagada", Boolean(dono));
    luz.classList.toggle("op2-mesa__luz--seguindo", Boolean(dono) && dono.de !== game.user.id);
    this.element.classList.toggle("op2-mesa--no-escuro", Boolean(dono));
    if (dono) this.#mirar(dono); else { luz.style.setProperty("--lx", `${lamp.x + 1010 * mesa.k}px`); luz.style.setProperty("--ly", `${lamp.y + 600 * mesa.k}px`); }
  }

  /* -- Lanterna e ponteiros: o que os outros veem de cada um ------------------ */

  #mirar({ x, y }) {
    const luz = this.#el("luz");
    luz.style.setProperty("--lx", `${x}px`); luz.style.setProperty("--ly", `${y}px`);
  }

  /** Um toque na luminária apaga a mesa para todos; a luz segue o ponteiro de quem apagou. Outro toque, de qualquer um, acende. */
  #alternarLanterna(p) {
    const dono = lanternas.has(this.mesaId) ? null : { de: game.user.id, x: Math.round(p.x), y: Math.round(p.y) };
    lembrarLanterna(this.mesaId, dono);
    this.#aosPresentes("mesaLanterna", { mesa: this.mesaId, dono });
    this.pintarLanterna();
  }
  pintarLanterna() {
    if (!this.rendered) return;
    this.#montarCenario();
    const dono = this.#lanterna;
    if (dono && dono.de !== game.user.id) this.#avisar(L("LanternaDe", { nome: nomeNaMesa(game.users.get(dono.de)) }), 4000);
  }

  #aosPresentes(nome, dados) {
    if (this.estado?.aberta) paraUsuarios([...presentes].filter(([, mesa]) => mesa === this.mesaId).map(([id]) => id), nome, dados);
  }

  #ultimoPonto = null;
  #cursorAdiado = null;
  #aoMoverPonteiro(e) {
    const p = this.#ponto(e);
    const dono = lanternas.get(this.mesaId);
    if (dono?.de === game.user.id) { Object.assign(dono, { x: Math.round(p.x), y: Math.round(p.y) }); this.#mirar(dono); }
    this.#mandarCursor(p);
  }
  /**
   * Manda onde está o ponteiro, no máximo a cada 50 ms (o último lugar sempre chega). O do mestre
   * só vai com a lanterna na mão: parado sobre uma pista oculta, ele a entregaria.
   */
  #mandarCursor(p) {
    if (game.user.isGM && lanternas.get(this.mesaId)?.de !== game.user.id) return;
    this.#ultimoPonto = p;
    this.#cursorAdiado ??= setTimeout(() => {
      this.#cursorAdiado = null;
      const q = this.#ultimoPonto;
      if (this.rendered) this.#aosPresentes("mesaCursor", { mesa: this.mesaId, de: game.user.id, x: q ? Math.round(q.x) : null, y: q ? Math.round(q.y) : null });
    }, 50);
  }
  receberCursor({ de, x, y }) {
    const dono = lanternas.get(this.mesaId);
    if (dono?.de === de && x !== null) { Object.assign(dono, { x, y }); this.#mirar(dono); }
    const u = game.users.get(de);
    if (!u || u.isGM) return;
    let el = this.#el("sinais").querySelector(`[data-ponteiro="${de}"]`);
    if (x === null) return void el?.remove();
    if (!el) {
      el = document.createElement("div");
      el.className = "op2-mesa__cursor";
      el.dataset.ponteiro = de;
      el.style.setProperty("--cor", u.color?.css ?? u.color ?? "#e0472f");
      el.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 2l15 11-7 1.2L8.5 21z"/></svg><span>${esc(nomeNaMesa(u))}</span>`;
      this.#el("sinais").append(el);
    }
    el.style.left = `${x}px`; el.style.top = `${y}px`;
    el.classList.remove("op2-mesa__cursor--parado");
    clearTimeout(el.parado);
    el.parado = setTimeout(() => el.classList.add("op2-mesa__cursor--parado"), 6000);
  }
  /** Some o ponteiro de quem saiu desta mesa. */
  #varrerCursores() {
    for (const el of this.#el("sinais").querySelectorAll("[data-ponteiro]")) if (presentes.get(el.dataset.ponteiro) !== this.mesaId) el.remove();
  }

  /* -- Vista --------------------------------------------------------------- */

  #aplicarVista() {
    const { x, y, zoom } = this.#vista;
    this.#el("mundo").style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
    this.#el("tela").style.setProperty("--zoom", zoom);
    this.#fecharHud();
  }
  #ponto(e) {
    const r = this.#el("tela").getBoundingClientRect();
    return { x: (e.clientX - r.left - this.#vista.x) / this.#vista.zoom, y: (e.clientY - r.top - this.#vista.y) / this.#vista.zoom };
  }
  #centro() {
    const r = this.#el("tela").getBoundingClientRect();
    return this.#ponto({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
  }
  /** Onde a evidência cai: no ponto pedido, ou no vazio mais perto do meio da tela (que vai até lá se preciso). */
  #lugar(caixa, p = null) {
    if (p) return { x: p.x, y: p.y };
    const lugar = vaga(this.estado?.evidencias, caixa, this.#centro(), mesaDe(this.estado));
    const r = this.#el("tela").getBoundingClientRect(), v = this.#vista;
    const x = lugar.x * v.zoom + v.x, y = lugar.y * v.zoom + v.y;
    if (x < 40 || y < 60 || x > r.width - 40 || y > r.height - 90) {
      this.#vista = { zoom: v.zoom, x: v.x + r.width / 2 - x, y: v.y + r.height / 2 - y };
      this.#aplicarVista();
    }
    return lugar;
  }
  enquadrar() {
    const r = this.#el("tela").getBoundingClientRect();
    if (!r.width) return;
    const mesa = mesaDe(this.estado);
    const zoom = Math.min(r.width / (mesa.w + 40), (r.height - 96) / (mesa.h + 20));
    this.#vista = { zoom, x: (r.width - mesa.w * zoom) / 2, y: 44 + (r.height - 96 - 44 - mesa.h * zoom) / 2 + 10, auto: true };
    this.#aplicarVista();
  }
  #zoomEm(fator, cx, cy) {
    const v = this.#vista;
    const zoom = Math.min(3, Math.max(0.08, v.zoom * fator));
    this.#vista = { zoom, x: cx - ((cx - v.x) * zoom) / v.zoom, y: cy - ((cy - v.y) * zoom) / v.zoom };
    this.#aplicarVista();
  }
  /** Leva o olho até uma evidência (o mestre pediu, ou alguém clicou no aviso). */
  focar(id) {
    const ev = this.#ev(id);
    if (!ev) return;
    const r = this.#el("tela").getBoundingClientRect();
    const zoom = Math.min(1.4, Math.max(0.6, (r.height * 0.55) / ev.h));
    this.#el("mundo").classList.add("op2-mesa__mundo--indo");
    this.#vista = { zoom, x: r.width / 2 - ev.x * zoom, y: r.height / 2 - ev.y * zoom };
    this.#aplicarVista();
    const el = this.#elementos.get(id);
    el?.classList.add("op2-ev--acesa");
    setTimeout(() => { this.element?.querySelector(".op2-mesa__mundo")?.classList.remove("op2-mesa__mundo--indo"); el?.classList.remove("op2-ev--acesa"); }, 2600);
  }

  #aoRolar(e) {
    if (e.target.closest(".op2-ev__papel p, textarea") && e.target.closest(".op2-ev__papel p, textarea").scrollHeight > e.target.closest(".op2-ev__papel p, textarea").clientHeight + 2 && !e.ctrlKey) return;
    e.preventDefault();
    const id = e.target.closest(".op2-ev")?.dataset.id;
    // Shift + roda gira, como no token.
    if (e.shiftKey && id && this.#podeMexer) {
      const ev = this.#ev(id);
      if (ev.travada && !game.user.isGM) return;
      this.#vivo.set(id, { ...(this.#vivo.get(id) ?? {}), r: ev.r + Math.sign(e.deltaY || e.deltaX) * 5 });
      this.#colocar(id); this.#desenharFios();
      clearTimeout(this.giroAdiado);
      this.giroAdiado = setTimeout(() => { const r = this.#vivo.get(id)?.r; this.#vivo.delete(id); if (r !== undefined) this.#mudar([{ col: "evidencias", id, dados: { r } }]); }, 350);
      return;
    }
    // Alt + roda muda o tamanho do papel.
    if (e.altKey && id && this.#podeMexer) {
      if (this.estado.evidencias[id].travada && !game.user.isGM) return;
      this.#passoDeTamanho(id, 1.06 ** -Math.sign(e.deltaY || e.deltaX));
      clearTimeout(this.tamanhoAdiado);
      this.tamanhoAdiado = setTimeout(() => { if (this.rendered && this.estado?.evidencias[id]) this.#soltarTamanho(id); }, 350);
      return;
    }
    const r = this.#el("tela").getBoundingClientRect();
    this.#zoomEm(1.0016 ** -e.deltaY, e.clientX - r.left, e.clientY - r.top);
  }

  /* -- Ferramentas ---------------------------------------------------------- */

  #usar(nome) {
    this.#ferramenta = this.#podeMexer || ["mover", "apontar"].includes(nome) ? nome : "mover";
    this.#fioDe = null;
    this.#el("tela").dataset.ferramenta = this.#ferramenta;
    for (const b of this.element.querySelectorAll("[data-action=ferramenta]")) b.setAttribute("aria-pressed", String(b.dataset.nome === this.#ferramenta));
    this.#el("tela").querySelector(".op2-fio__solto")?.remove();
    this.#mostrarTintas();
    this.#fecharHud();
    if (this.#ferramenta === "fio") this.#avisar(L("FioDica"), 5000);
  }

  #mostrarTintas() {
    const caixa = this.#el("tintas");
    const f = this.#ferramenta;
    const cores = { caneta: CORES_TINTA, canetao: CORES_TINTA, escrever: CORES_TINTA, postit: CORES_POSTIT, fio: CORES_FIO }[f];
    caixa.hidden = !cores;
    caixa.innerHTML = (cores ?? []).map((c) => `<button type="button" class="op2-mesa__tinta" data-action="tinta" data-cor="${c}" style="--c:${c}" aria-pressed="${c === this.#cores[this.#tipoDeCor]}" aria-label="${c}"></button>`).join("");
    this.#el("estojo").style.setProperty("--tinta", this.#cores.tinta);
  }

  /** Acompanha o ponteiro até soltar, mesmo fora da janela. */
  #seguir(e, mover, soltar) {
    const m = (x) => { if (x.pointerId === e.pointerId) mover(x); };
    const s = (x) => {
      if (x.pointerId !== e.pointerId) return;
      for (const [t, f] of [["pointermove", m], ["pointerup", s], ["pointercancel", s]]) window.removeEventListener(t, f, true);
      if (this.rendered) soltar(x);
    };
    for (const [t, f] of [["pointermove", m], ["pointerup", s], ["pointercancel", s]]) window.addEventListener(t, f, true);
  }

  #aoApertar(e) {
    if (e.target.closest("textarea, input")) return;
    if (e.button === 0 && e.target.closest("[data-action=fita]")) return; // a tecla do toca-fitas não arrasta o papel
    this.#el("tela").focus({ preventScroll: true });
    this.#fecharHud();
    this.#moveu = false;
    if (e.button === 1 || e.button === 2) { e.preventDefault(); return this.#arrastarVista(e); }
    if (e.button !== 0 || !this.estado) return this.#arrastarVista(e);
    e.preventDefault();
    const p = this.#ponto(e);
    const id = e.target.closest(".op2-ev")?.dataset.id ?? null;
    if (e.altKey || this.#ferramenta === "apontar") return this.#apontar(p);
    const canto = e.target.closest(".op2-ev__canto")?.dataset.canto;
    if (canto && id) return this.#puxarCanto(e, id, canto.split(",").map(Number));
    // O alfinete puxa cordão novo, seja o do papel solto, seja o que já segura outro cordão.
    const pino = e.target.closest(".op2-ev__alfinete") ? id : e.target.closest(".op2-fio__alfinete")?.dataset.ev;
    if (pino && this.#podeMexer) return this.#puxarFio(e, pino);
    switch (this.#ferramenta) {
      case "caneta": case "canetao": return this.#riscar(e, p);
      case "borracha": return this.#apagarRiscos(e);
      case "fio": return id ? this.#puxarFio(e, id) : this.#arrastarVista(e);
      case "postit": return void this.#novoTexto("postit", p);
      case "escrever": return void this.#novoTexto("escrito", p);
      default:
    }
    const fio = e.target.closest("[data-fio]")?.dataset.fio;
    if (fio) return this.#hudDoFio(fio, e);
    const obj = e.target.closest(".op2-obj");
    if (obj) return this.#arrastarObjeto(e, obj);
    if (id) return this.#arrastarEvidencia(e, id, p);
    return this.#arrastarVista(e);
  }
  #moveu = false;

  #arrastarVista(e) {
    const ini = { x: e.clientX, y: e.clientY, ...{ vx: this.#vista.x, vy: this.#vista.y } };
    this.#seguir(e, (x) => {
      if (!this.#moveu && Math.hypot(x.clientX - ini.x, x.clientY - ini.y) < 5) return;
      this.#moveu = true;
      this.#el("tela").classList.add("op2-mesa__tela--levando");
      this.#vista = { zoom: this.#vista.zoom, x: ini.vx + x.clientX - ini.x, y: ini.vy + x.clientY - ini.y };
      this.#aplicarVista();
    }, () => this.#el("tela").classList.remove("op2-mesa__tela--levando"));
  }

  #arrastarEvidencia(e, id, p0) {
    const evs = this.estado.evidencias;
    const pode = this.#podeMexer && (!evs[id].travada || game.user.isGM);
    const ids = comFilhos(evs, id).filter((k) => k === id || !evs[k].travada || game.user.isGM);
    const ini = new Map(ids.map((k) => [k, { x: evs[k].x, y: evs[k].y }]));
    const el = this.#elementos.get(id);
    this.#seguir(e, (x) => {
      const p = this.#ponto(x);
      if (!this.#moveu && Math.hypot(p.x - p0.x, p.y - p0.y) * this.#vista.zoom < 5) return;
      if (!pode) return;
      if (!this.#moveu) { this.#moveu = true; for (const k of ids) { this.#arrastando.add(k); this.#elementos.get(k)?.classList.add("op2-ev--no-ar"); } }
      for (const [k, i] of ini) { this.#vivo.set(k, { x: i.x + p.x - p0.x, y: i.y + p.y - p0.y }); this.#colocar(k); }
      this.#desenharFios();
      this.#transmitir(ids);
    }, () => {
      for (const k of ids) { this.#arrastando.delete(k); this.#elementos.get(k)?.classList.remove("op2-ev--no-ar"); }
      if (!this.#moveu) return this.#marcarNaPagina(e) || this.#tocar(id, el);
      const z = this.#topo();
      const mudancas = ids.map((k, n) => ({ col: "evidencias", id: k, dados: { ...this.#vivo.get(k), z: z + n } }));
      if (evs[id].tipo === "postit") {
        // Largado em cima de um papel, o post-it gruda nele e passa a andar junto.
        const c = this.#vivo.get(id);
        mudancas[0].dados.em = evidenciaEm(evs, c.x, c.y, { exceto: ids, serve: (v) => !["postit", "escrito"].includes(v.tipo) }) ?? "";
      }
      for (const k of ids) this.#vivo.delete(k);
      this.#mudar(mudancas);
    });
  }

  /** Puxar um canto muda o tamanho ali mesmo; com Shift, estica só para um lado. */
  #puxarCanto(e, id, canto) {
    const ev = this.estado.evidencias[id];
    if (!this.#podeMexer || (ev.travada && !game.user.isGM)) return;
    const p0 = this.#ponto(e);
    const quina = paraFora(ev, (canto[0] * ev.w) / 2, (canto[1] * ev.h) / 2);
    const folga = { x: quina.x - p0.x, y: quina.y - p0.y };
    this.#elementos.get(id)?.classList.add("op2-ev--esticando");
    this.#seguir(e, (x) => {
      const p = this.#ponto(x);
      if (!this.#moveu && Math.hypot(p.x - p0.x, p.y - p0.y) * this.#vista.zoom < 3) return;
      this.#moveu = true;
      this.#dimensionar(id, esticar(ev, canto, p.x + folga.x, p.y + folga.y, x.shiftKey));
    }, () => { this.#elementos.get(id)?.classList.remove("op2-ev--esticando"); this.#soltarTamanho(id); });
  }

  /** Mostra a evidência num tamanho novo, com o que está pregado nela, sem gravar ainda. */
  #dimensionar(id, caixa) {
    const evs = this.estado.evidencias;
    this.#vivo.set(id, { x: evs[id].x, y: evs[id].y, ...caixa });
    this.#colocar(id);
    for (const [k, pos] of levarPregados(evs, id, this.#vivo.get(id))) { this.#vivo.set(k, pos); this.#colocar(k); }
    this.#desenharFios();
  }
  #soltarTamanho(id) {
    const ids = comFilhos(this.estado.evidencias, id).filter((k) => this.#vivo.has(k));
    const mudancas = ids.map((k) => ({ col: "evidencias", id: k, dados: this.#vivo.get(k) }));
    for (const k of ids) this.#vivo.delete(k);
    if (mudancas.length) this.#mudar(mudancas);
  }
  /** Um passo para mais ou para menos, a partir do centro (menu do botão direito e Alt + roda). */
  #passoDeTamanho(id, f) {
    const ev = this.#ev(id);
    const k = fatorPossivel(ev, f);
    this.#dimensionar(id, { x: ev.x, y: ev.y, w: ev.w * k, h: ev.h * k });
  }

  /** Um toque na caixinha de uma página destacada marca ali mesmo, se ela estiver grande o bastante para acertar. */
  #marcarNaPagina(e) {
    const caixinha = e.target.closest(".op2-folha__marca");
    if (!caixinha || !this.#podeMexer || caixinha.getBoundingClientRect().height < 8) return false;
    const { campo } = caixinha.dataset;
    return this.#mudar([{ col: "livro", id: campo, dados: !this.estado.livro[campo] }]);
  }

  #tocar(id, el) {
    const agora = Date.now();
    el?.focus({ preventScroll: true });
    const dobrado = this.#ultimoToque.id === id && agora - this.#ultimoToque.quando < 400;
    this.#ultimoToque = dobrado ? { id: null, quando: 0 } : { id, quando: agora };
    if (dobrado) this.#abrir(id);
  }

  #abrir(id) {
    const ev = this.estado.evidencias[id];
    if (["postit", "escrito"].includes(ev?.tipo)) this.#editar(id); else this.#verDePerto(id);
  }

  #ultimoEnvio = 0;
  /** Os outros veem o papel andando enquanto você arrasta. */
  #transmitir(ids) {
    const agora = Date.now();
    if (!this.estado.aberta || agora - this.#ultimoEnvio < 90) return;
    this.#ultimoEnvio = agora;
    const pos = Object.fromEntries(ids.filter((k) => publica(this.estado.evidencias[k])).map((k) => { const v = this.#vivo.get(k); return [k, [Math.round(v.x), Math.round(v.y)]]; }));
    if (Object.keys(pos).length) paraTodos("mesaArrasto", { mesa: this.mesaId, pos });
  }
  receberArrasto(pos) {
    for (const [k, [x, y]] of Object.entries(pos)) {
      if (this.#arrastando.has(k) || !this.estado?.evidencias[k]) continue;
      const v = { x, y };
      this.#vivo.set(k, v);
      const el = this.#elementos.get(k);
      el?.classList.add("op2-ev--levada");
      this.#colocar(k);
      setTimeout(() => { if (this.#vivo.get(k) !== v) return; this.#vivo.delete(k); el?.classList.remove("op2-ev--levada"); if (this.rendered) { this.#colocar(k); this.#desenharFios(); } }, 900);
    }
    this.#desenharFios();
  }

  #arrastarObjeto(e, el) {
    const nome = el.dataset.obj;
    const p0 = this.#ponto(e);
    const ini = { x: parseFloat(el.style.left), y: parseFloat(el.style.top) };
    let pos = ini;
    this.#seguir(e, (x) => {
      const p = this.#ponto(x);
      if (!this.#moveu && Math.hypot(p.x - p0.x, p.y - p0.y) * this.#vista.zoom < 5) return;
      this.#moveu = true;
      pos = { x: Math.round(ini.x + p.x - p0.x), y: Math.round(ini.y + p.y - p0.y) };
      el.style.left = `${pos.x}px`; el.style.top = `${pos.y}px`;
    }, async () => {
      const c = lerCenario();
      const mesa = mesaDe(this.estado);
      if (this.#moveu) await gravarCenario({ pos: { ...c.pos, [nome]: { x: Math.min(mesa.w, Math.max(0, pos.x)), y: Math.min(mesa.h, Math.max(0, pos.y)) } } });
      else if (el.dataset.livro) return void abrirLivro(game.journal.get(el.dataset.livro));
      else if (nome === "xicara") await gravarCenario({ cafe: c.cafe > 0 ? c.cafe - 1 : 4 });
      else if (nome === "luminaria") return this.#alternarLanterna(p0);
      else return;
      this.#montarCenario();
    });
  }

  #riscar(e, p) {
    if (!this.#podeMexer) return;
    const em = evidenciaEm(this.estado.evidencias, p.x, p.y) ?? "";
    const cor = this.#cores.tinta;
    const esp = this.#ferramenta === "canetao" ? 12 : 5;
    const pts = [p.x, p.y];
    const svg = this.#el("fios");
    const vivo = document.createElementNS("http://www.w3.org/2000/svg", "path");
    vivo.setAttribute("class", "op2-mesa__risco-vivo");
    vivo.setAttribute("stroke", cor); vivo.setAttribute("stroke-width", esp);
    svg.append(vivo);
    this.#seguir(e, (x) => {
      const juntos = x.getCoalescedEvents?.() ?? [];
      for (const c of juntos.length ? juntos : [x]) { const q = this.#ponto(c); if (Math.hypot(q.x - pts.at(-2), q.y - pts.at(-1)) * this.#vista.zoom > 1.5) pts.push(q.x, q.y); }
      if (pts.length >= 4) vivo.setAttribute("d", caminhoDoTraco(pts));
    }, () => {
      vivo.remove();
      if (pts.length < 4) pts.push(pts[0] + 0.5, pts[1] + 0.5);
      let finais = simplificar(pts, 0.7 / this.#vista.zoom);
      const ev = em ? this.#ev(em) : null;
      if (ev) finais = Array.from({ length: finais.length / 2 }, (_, i) => paraDentro(ev, finais[i * 2], finais[i * 2 + 1])).flatMap((q) => [q.x, q.y]);
      this.#mudar([{ col: "tracos", id: novoId(), dados: { pts: finais, cor, esp, em, ...(ev ? { l: ev.w } : {}), ...(this.#soParaMim ? { oculto: true } : {}) } }]);
    });
  }

  #apagarRiscos(e) {
    if (!this.#podeMexer) return;
    let antes = this.#ponto(e);
    const raio = 9 / this.#vista.zoom;
    const passar = (x) => {
      const p = this.#ponto(x);
      // O mouse rápido salta: confere o caminho todo, não só onde o ponteiro parou.
      const passos = Math.max(1, Math.ceil(Math.hypot(p.x - antes.x, p.y - antes.y) / raio));
      const tocados = new Set();
      for (let i = 1; i <= passos; i++) for (const id of riscosEm(this.estado, antes.x + ((p.x - antes.x) * i) / passos, antes.y + ((p.y - antes.y) * i) / passos, raio)) tocados.add(id);
      antes = p;
      const meus = [...tocados].filter((id) => podeApagar("tracos", this.estado.tracos[id], this.#quem));
      if (meus.length) this.#mudar(meus.map((id) => ({ col: "tracos", id, dados: null })));
      else if (tocados.size) this.#avisar(L("RiscoDeOutro"), 2500);
    };
    passar(e);
    this.#seguir(e, passar, () => {});
  }

  /** Cordão: arrastar de um papel até outro, ou clicar num e depois no outro. */
  #puxarFio(e, id) {
    if (this.#fioDe && this.#fioDe !== id) return this.#ligar(this.#fioDe, id);
    this.#fioDe = id;
    const svg = this.#el("fios");
    svg.querySelector(".op2-fio__solto")?.remove();
    const solto = document.createElementNS("http://www.w3.org/2000/svg", "path");
    solto.setAttribute("class", "op2-fio__solto");
    solto.style.setProperty("--fio", this.#cores.fio);
    svg.append(solto);
    const desenhar = (x) => { if (this.#fioDe !== id) return; const ev = this.#ev(id); if (ev) solto.setAttribute("d", curvaDoFio(alfinete(ev), this.#ponto(x)).d); };
    const tela = this.#el("tela");
    const solta = (x) => { if (!solto.isConnected) return tela.removeEventListener("pointermove", solta); return desenhar(x); };
    this.#seguir(e, desenhar, (x) => {
      const p = this.#ponto(x);
      const alvo = evidenciaEm(this.estado.evidencias, p.x, p.y);
      if (alvo && alvo !== id) return this.#ligar(id, alvo);
      if (alvo === id && this.#ferramenta === "fio") return void tela.addEventListener("pointermove", solta);
      solto.remove(); this.#fioDe = null;
    });
  }
  #ligar(a, b) {
    this.#fioDe = null;
    this.#el("fios").querySelector(".op2-fio__solto")?.remove();
    if (Object.values(this.estado.fios).some((f) => (f.a === a && f.b === b) || (f.a === b && f.b === a))) return this.#avisar(L("JaLigadas"), 2500);
    this.#mudar([{ col: "fios", id: novoId(), dados: { a, b, cor: this.#cores.fio, ...(this.#soParaMim ? { oculto: true } : {}) } }]);
  }

  #apontar(p) {
    this.sinalizar({ ...p, de: game.user.id });
    if (this.estado?.aberta) paraTodos("mesaApontar", { mesa: this.mesaId, x: p.x, y: p.y, de: game.user.id });
  }
  sinalizar({ x, y, de }) {
    const u = game.users.get(de);
    const el = document.createElement("div");
    el.className = "op2-mesa__sinal";
    el.style.cssText = `left:${x}px;top:${y}px;--cor:${u?.color?.css ?? u?.color ?? "#e0472f"}`;
    el.innerHTML = `<i></i><i></i><span>${esc(u?.character?.name ?? u?.name)}</span>`;
    this.#el("sinais").append(el);
    setTimeout(() => el.remove(), 2600);
  }

  /* -- Texto ----------------------------------------------------------------- */

  #novoTexto(tipo, p) {
    if (!this.#podeMexer) return;
    const em = tipo === "postit" ? evidenciaEm(this.estado.evidencias, p.x, p.y, { serve: (v) => !["postit", "escrito"].includes(v.tipo) }) ?? "" : "";
    const id = this.#criar({ tipo, texto: "", x: p.x, y: p.y, em, ...(tipo === "postit" ? { w: 190, h: 190, cor: this.#cores.postit } : { w: 320, h: 62, r: 0, cor: this.#cores.escrito }) });
    this.#usar("mover");
    if (id) this.#editar(id, true);
  }

  #editar(id, novo = false) {
    const ev = this.estado.evidencias[id];
    const el = this.#elementos.get(id);
    if (!el || !this.#podeMexer || (ev.travada && !game.user.isGM)) return;
    this.#editando = id;
    const papel = el.querySelector(".op2-ev__papel");
    const area = document.createElement("textarea");
    area.value = ev.texto; area.maxLength = 600;
    area.placeholder = L(ev.tipo === "postit" ? "PostitVazio" : "EscritoVazio");
    papel.replaceChildren(area);
    area.focus();
    let feito = false;
    const fechar = (guardar) => {
      if (feito) return;
      feito = true;
      this.#editando = null;
      el.sinal = null;
      const texto = area.value.trim();
      if (!texto && (novo || guardar)) this.#mudar([{ col: "evidencias", id, dados: podeApagar("evidencias", ev, this.#quem) ? null : { texto: "" } }]);
      else if (guardar && texto !== ev.texto) this.#mudar([{ col: "evidencias", id, dados: { texto, ...(ev.tipo === "escrito" ? this.#caixaEscrita(ev, texto) : {}) } }]);
      else this.sincronizar();
    };
    area.addEventListener("blur", () => fechar(true));
    area.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") { e.preventDefault(); fechar(novo); this.#el("tela").focus(); }
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); area.blur(); }
    });
  }

  /** O escrito aumentado continua com a letra grande depois de editar. */
  #caixaEscrita(ev, texto) {
    const c = caixaDoEscrito(texto), k = escalaDoPapel(ev);
    return { w: c.w * k, h: c.h * k };
  }

  /* -- Ver de perto ------------------------------------------------------------ */

  #verDePerto(id) {
    const ev = this.estado.evidencias[id];
    if (!ev) return;
    this.#perto = id;
    this.#fecharHud();
    const caixa = this.#el("perto");
    const pode = this.#podeMexer && (!ev.travada || game.user.isGM);
    const trava = pode ? "" : "disabled";
    const rostoDela = ev.tipo === "rosto";
    const nome = rostoDela ? (rotuloDoRosto(ev.rosto) === SEM_NOME ? "" : rotuloDoRosto(ev.rosto)) : ev.titulo;
    caixa.innerHTML = `<div class="op2-mesa__visor op2-lente" tabindex="-1"></div><div class="op2-mesa__ficha">
      <button type="button" class="op2-botao-icone op2-mesa__fechar" data-action="fecharPerto" aria-label="${esc(L("Fechar"))}"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
      <label>${rostoDela ? game.i18n.localize("OP2.Rostos.NomeDoGrupo") : L("TituloDaEvidencia")}<input type="text" name="titulo" maxlength="${rostoDela ? 60 : 140}" value="${esc(nome)}" placeholder="${rostoDela ? SEM_NOME : esc(L(`Tipo.${ev.tipo}`))}" ${trava}></label>
      <label class="op2-mesa__notas">${L(ev.tipo === "recorte" ? "TextoDaPista" : "Anotacoes")}<textarea name="texto" maxlength="4000" placeholder="${esc(L("AnotacoesDica"))}" ${trava}>${esc(ev.texto)}</textarea></label>
      <small>${esc(L("PostaPor", { nome: ev.assina || game.users.get(ev.autor)?.name || "?" }))}</small>
      ${ev.tipo === "pagina" ? `<button type="button" class="op2-botao" data-action="abrirNoLivro" data-livro="${esc(ev.livro)}" data-pagina="${esc(ev.pagina)}"><i class="fa-solid fa-book-open" aria-hidden="true"></i> ${L("AbrirNoLivro")}</button>` : ""}</div>`;
    const visor = caixa.querySelector(".op2-mesa__visor");
    const p = ev.tipo === "pagina" ? paginasDoLivro(game.journal.get(ev.livro)).find((x) => x.id === ev.pagina) : null;
    if (p) visor.append(folha(p, this.estado.livro, this.#podeMexer ? (campo, valor) => this.#mudar([{ col: "livro", id: campo, dados: valor }]) : null, () => this.#avisar(L("SoLeituraEncerrada"), 4000)));
    else if (ev.tipo === "recorte") visor.innerHTML = `<div class="op2-ev__papel op2-mesa__recorte">${ev.titulo ? `<strong>${esc(ev.titulo)}</strong>` : ""}<p>${esc(ev.texto)}</p></div>`;
    else if (ev.tipo === "fita") visor.innerHTML = `<div class="op2-mesa__fita">${desenhoDaFita(id, ev)}</div>`;
    else visor.innerHTML = `<img src="${esc(rotaDa(imagemDa(ev)))}" alt="${esc(tituloDa(ev))}" draggable="false">`;
    // O visor recebe o foco (`tabindex`): sem isso, clicar no papel soltava o teclado, e o Esc fechava o quadro inteiro.
    // A lupa: clicar aproxima onde está o ponteiro. A roda, os botões e as teclas vão aos poucos.
    const zoom = ev.tipo === "fita" ? null : ligarZoom(visor, visor.firstElementChild, { clique: "click", ...(ev.tipo === "recorte" ? { aplicar: (z) => visor.style.setProperty("--ampliado", z) } : {}) });
    if (zoom) visor.after(zoom.barra);
    ligarTrilho(visor);
    pintarFitas();
    caixa.querySelector("[name=titulo]").addEventListener("change", (e) => (rostoDela ? void rotular(ev.rosto, e.target.value) : this.#mudar([{ col: "evidencias", id, dados: { titulo: e.target.value } }])));
    caixa.querySelector("[name=texto]").addEventListener("change", (e) => this.#mudar([{ col: "evidencias", id, dados: { texto: e.target.value } }]));
    caixa.onkeydown = (e) => { e.stopPropagation(); if (zoom?.tecla(e)) return; if (e.key === "Escape") { e.preventDefault(); document.activeElement?.blur(); this.#fecharPerto(); } };
    caixa.hidden = false;
    caixa.querySelector(".op2-mesa__fechar").focus({ preventScroll: true });
  }
  #fecharPerto() {
    const caixa = this.#el("perto");
    if (caixa.contains(document.activeElement)) document.activeElement.blur();
    this.#perto = null;
    caixa.hidden = true; caixa.replaceChildren();
    this.#el("tela").focus({ preventScroll: true });
  }

  /* -- Botão direito (o mesmo gesto do token) ----------------------------------- */

  #aoBotaoDireito(e) {
    e.preventDefault(); e.stopPropagation();
    if (this.#moveu) return;
    if (this.#fioDe || this.#ferramenta !== "mover") return this.#usar("mover");
    const fio = e.target.closest("[data-fio]")?.dataset.fio;
    if (fio) return this.#hudDoFio(fio, e);
    const id = e.target.closest(".op2-ev")?.dataset.id ?? document.activeElement?.closest?.(".op2-ev")?.dataset.id;
    if (id) return this.#hudDaEvidencia(id);
    // Risco solto que só o mestre vê: o botão direito em cima dele mostra ao grupo.
    const p = this.#ponto(e);
    const riscos = game.user.isGM && this.estado ? riscosEm(this.estado, p.x, p.y, 12 / this.#vista.zoom).filter((k) => this.estado.tracos[k].oculto) : [];
    if (riscos.length) { this.#mudar(riscos.map((k) => ({ col: "tracos", id: k, dados: { oculto: false } }))); return this.#avisar(L("RiscoMostrado"), 3000); }
    return this.#fecharHud();
  }

  #hudDaEvidencia(id) {
    const ev = this.#ev(id);
    if (!ev || !this.#podeMexer) return;
    const mestre = game.user.isGM;
    const livre = !ev.travada || mestre;
    const b = (op, fa, dica, ativo = false) => `<button type="button" data-action="hud" data-op="${op}" class="${ativo ? "ativo" : ""}" data-tooltip="${esc(L(dica))}" aria-label="${esc(L(dica))}" aria-pressed="${ativo}"><i class="fa-solid ${fa}" aria-hidden="true"></i></button>`;
    const esquerda = [
      mestre && b("ocultar", "fa-eye-slash", publica(ev) ? "Ocultar" : "Mostrar", !publica(ev)),
      mestre && b("quemVe", "fa-users", "QuemVe", Array.isArray(ev.ver)),
      mestre && b("travar", "fa-lock", ev.travada ? "Destravar" : "Travar", ev.travada),
      mestre && b("mostrarAoGrupo", "fa-bullhorn", "MostrarAoGrupo"),
    ];
    const direita = [
      b("abrir", DE_TEXTO.includes(ev.tipo) && ev.tipo !== "recorte" ? "fa-pen" : "fa-magnifying-glass", DE_TEXTO.includes(ev.tipo) && ev.tipo !== "recorte" ? "Editar" : "VerDePerto"),
      b("anotar", "fa-note-sticky", "ColarPostit"),
      livre && b("maior", "fa-magnifying-glass-plus", "Aumentar"),
      livre && b("menor", "fa-magnifying-glass-minus", "Diminuir"),
      livre && b("frente", "fa-arrow-up", "ParaFrente"),
      livre && b("fundo", "fa-arrow-down", "ParaFundo"),
      podeApagar("evidencias", ev, this.#quem) && b("apagar", "fa-trash", "ApagarEvidencia"),
    ];
    const cores = { postit: CORES_POSTIT, escrito: CORES_TINTA }[ev.tipo];
    const z = this.#vista.zoom;
    const hud = this.#abrirHud({ tipo: "evidencia", id }, this.#vista.x + ev.x * z, this.#vista.y + ev.y * z, "op2-mesa__hud--ev");
    hud.style.setProperty("--w", `${Math.max(110, ev.w * z)}px`);
    hud.style.setProperty("--h", `${Math.max(150, ev.h * z)}px`);
    hud.innerHTML = `<div class="op2-hud__col op2-hud__col--e">${esquerda.filter(Boolean).join("")}</div><div class="op2-hud__col op2-hud__col--d">${direita.filter(Boolean).join("")}</div>
      ${livre ? `<button type="button" class="op2-hud__alca op2-hud__alca--giro" data-tooltip="${esc(L("Girar"))}" aria-label="${esc(L("Girar"))}"><i class="fa-solid fa-rotate" aria-hidden="true"></i></button>
      <button type="button" class="op2-hud__alca op2-hud__alca--tamanho" data-tooltip="${esc(L("Tamanho"))}" aria-label="${esc(L("Tamanho"))}"><i class="fa-solid fa-up-right-and-down-left-from-center" aria-hidden="true"></i></button>` : ""}
      ${cores && livre ? `<div class="op2-hud__cores">${cores.map((c) => `<button type="button" class="op2-mesa__tinta" data-action="hud" data-op="cor" data-cor="${c}" style="--c:${c}" aria-label="${c}"></button>`).join("")}</div>` : ""}`;
    hud.querySelector(".op2-hud__alca--giro")?.addEventListener("pointerdown", (e) => this.#girarOuEsticar(e, id, "giro"));
    hud.querySelector(".op2-hud__alca--tamanho")?.addEventListener("pointerdown", (e) => this.#girarOuEsticar(e, id, "tamanho"));
  }

  #girarOuEsticar(e, id, modo) {
    e.preventDefault(); e.stopPropagation();
    const ev = this.#ev(id);
    const p0 = this.#ponto(e);
    const [d0, a0] = [Math.hypot(p0.x - ev.x, p0.y - ev.y), Math.atan2(p0.y - ev.y, p0.x - ev.x)];
    this.#el("hud").classList.add("op2-mesa__hud--em-uso");
    this.#seguir(e, (x) => {
      const p = this.#ponto(x);
      if (modo === "giro") {
        const r = ev.r + ((Math.atan2(p.y - ev.y, p.x - ev.x) - a0) * 180) / Math.PI;
        this.#vivo.set(id, { r: x.shiftKey ? Math.round(r / 15) * 15 : r });
      } else {
        const f = fatorPossivel(ev, Math.hypot(p.x - ev.x, p.y - ev.y) / d0);
        return this.#dimensionar(id, { w: ev.w * f, h: ev.h * f });
      }
      this.#colocar(id); this.#desenharFios();
    }, () => {
      if (modo === "tamanho") { this.#fecharHud(); return this.#soltarTamanho(id); }
      const v = this.#vivo.get(id);
      this.#vivo.delete(id);
      this.#fecharHud();
      if (v) this.#mudar([{ col: "evidencias", id, dados: v }]);
    });
  }

  #hudDoFio(id, e) {
    const f = this.estado.fios[id];
    if (!f || !this.#podeMexer) return;
    const r = this.#el("tela").getBoundingClientRect();
    const hud = this.#abrirHud({ tipo: "fio", id }, e.clientX - r.left, e.clientY - r.top, "op2-mesa__hud--fio");
    hud.innerHTML = `<input type="text" maxlength="80" value="${esc(f.texto)}" placeholder="${esc(L("FioNota"))}" aria-label="${esc(L("FioNota"))}">
      <div class="op2-hud__cores">${CORES_FIO.map((c) => `<button type="button" class="op2-mesa__tinta" data-action="hud" data-op="cor" data-cor="${c}" style="--c:${c}" aria-pressed="${c === f.cor}" aria-label="${c}"></button>`).join("")}
      ${game.user.isGM ? `<button type="button" data-action="hud" data-op="fioOculto" class="${f.oculto ? "ativo" : ""}" aria-pressed="${Boolean(f.oculto)}" data-tooltip="${esc(L(f.oculto ? "Mostrar" : "Ocultar"))}" aria-label="${esc(L(f.oculto ? "Mostrar" : "Ocultar"))}"><i class="fa-solid fa-eye-slash" aria-hidden="true"></i></button>` : ""}
      <button type="button" data-action="hud" data-op="cortar" data-tooltip="${esc(L("CortarFio"))}" aria-label="${esc(L("CortarFio"))}"><i class="fa-solid fa-scissors" aria-hidden="true"></i></button></div>`;
    const campo = hud.querySelector("input");
    const guardar = () => { if (campo.value.trim() !== f.texto) this.#mudar([{ col: "fios", id, dados: { texto: campo.value.trim() } }]); };
    campo.addEventListener("change", guardar);
    campo.addEventListener("keydown", (x) => { x.stopPropagation(); if (["Enter", "Escape"].includes(x.key)) { x.preventDefault(); if (x.key === "Escape") campo.value = f.texto; campo.blur(); this.#fecharHud(); } });
    setTimeout(() => campo.focus(), 30);
  }

  #abrirHud(dono, x, y, classe) {
    this.#fecharHud();
    this.#hud = dono;
    const hud = this.#el("hud");
    hud.className = `op2-mesa__hud op2-mesa__ui ${classe}`;
    const r = this.#el("tela").getBoundingClientRect();
    hud.style.left = `${Math.max(70, Math.min(r.width - 70, x))}px`;
    hud.style.top = `${Math.max(60, Math.min(r.height - 60, y))}px`;
    hud.hidden = false;
    return hud;
  }
  #fecharHud() {
    const hud = this.element?.querySelector(".op2-mesa__hud");
    if (!hud || hud.hidden) return;
    if (hud.contains(document.activeElement)) document.activeElement.blur();
    this.#hud = null;
    hud.hidden = true; hud.replaceChildren();
  }

  async #acaoDoHud(alvo) {
    const { op, cor } = alvo.dataset;
    const { id, tipo } = this.#hud ?? {};
    if (!id) return;
    if (tipo === "fio") {
      this.#fecharHud();
      this.#mudar([{ col: "fios", id, dados: op === "cortar" ? null : op === "fioOculto" ? { oculto: !this.estado.fios[id].oculto } : { cor } }]);
      return;
    }
    const ev = this.estado.evidencias[id];
    if (op === "quemVe") return this.#menuQuemVe(id);
    if (op === "jogador") {
      const marcados = [...this.#el("hud").querySelectorAll(".op2-hud__quem input:checked")].map((i) => i.value);
      const todos = this.#jogadores().length;
      return void this.#mudar([{ col: "evidencias", id, dados: { ver: marcados.length === todos ? "todos" : marcados } }]);
    }
    if (op === "maior" || op === "menor") {
      // O menu continua aberto: quem muda o tamanho clica mais de uma vez.
      this.#passoDeTamanho(id, op === "maior" ? 1.2 : 1 / 1.2);
      this.#soltarTamanho(id);
      this.#hudDaEvidencia(id);
      return void this.#el("hud").querySelector(`[data-op=${op}]`)?.focus();
    }
    this.#fecharHud();
    const muda = (dados) => this.#mudar([{ col: "evidencias", id, dados }]);
    const zs = Object.values(this.estado.evidencias).map((e) => e.z ?? 0);
    switch (op) {
      case "ocultar": return void muda({ ver: publica(ev) ? "ninguem" : "todos" });
      case "travar": return void muda({ travada: !ev.travada });
      case "frente": return void muda({ z: Math.max(...zs) + 1 });
      case "fundo": {
        // Para o fundo: empurra as outras, porque `z` não desce de zero.
        const menor = Math.min(...zs);
        if (menor > 0) return void muda({ z: menor - 1 });
        return void this.#mudar(Object.entries(this.estado.evidencias).map(([k, e]) => ({ col: "evidencias", id: k, dados: { z: k === id ? 0 : (e.z ?? 0) + 1 } })));
      }
      case "cor": return void muda({ cor });
      case "abrir": return this.#abrir(id);
      case "anotar": return this.#novoTexto("postit", { x: ev.x + ev.w * 0.28, y: ev.y + ev.h * 0.3 });
      case "mostrarAoGrupo":
        if (!this.estado.aberta || !publica(ev)) return this.#avisar(L("MostrarOculta"), 4000);
        paraTodos("mesaAbrir", { id: this.mesaId, ev: id });
        return this.focar(id);
      case "apagar": {
        const ok = ["postit", "escrito"].includes(ev.tipo) || await DialogV2.confirm({ window: { title: "OP2.Mesa.ApagarEvidencia" }, classes: ["op2"], content: `<p>${esc(L("ApagarConfirma", { nome: tituloDa(ev) }))}</p>`, rejectClose: false });
        if (ok) muda(null);
        return;
      }
      default:
    }
  }

  #jogadores() { return game.users.filter((u) => !u.isGM && u.character).concat(game.users.filter((u) => !u.isGM && !u.character && u.active)); }
  #menuQuemVe(id) {
    const hud = this.#el("hud");
    const aberto = hud.querySelector(".op2-hud__quem");
    if (aberto) return void aberto.remove();
    const { ver } = this.estado.evidencias[id];
    const ve = (u) => ver === "todos" || (Array.isArray(ver) && ver.includes(u.id));
    hud.insertAdjacentHTML("beforeend", `<div class="op2-hud__quem"><strong>${L("QuemVe")}</strong>${this.#jogadores().map((u) => `<label><input type="checkbox" value="${u.id}" ${ve(u) ? "checked" : ""}><i style="background:${esc(u.color?.css ?? u.color)}"></i>${esc(u.character?.name ?? u.name)}</label>`).join("")}</div>`);
    for (const i of hud.querySelectorAll(".op2-hud__quem input")) i.addEventListener("change", () => void this.#acaoDoHud({ dataset: { op: "jogador" } }));
  }

  /* -- Teclado ------------------------------------------------------------------ */

  #aoTeclar(e) {
    // No toca-fitas, Enter e espaço apertam a tecla (e espaço não pausa o jogo); as setas andam no trilho.
    if (e.target.matches?.("[data-action=fita], .op2-fita input") && ["Enter", " ", ...(e.target.matches("input") ? ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"] : [])].includes(e.key)) return e.stopPropagation();
    const id = e.target.closest?.(".op2-ev")?.dataset.id;
    const parar = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.key === "Escape") {
      if (this.#hud || this.#fioDe || this.#ferramenta !== "mover" || this.#aba) { parar(); if (this.#hud) this.#fecharHud(); else if (this.#fioDe || this.#ferramenta !== "mover") this.#usar("mover"); else this.#abrirGaveta(null); }
      return;
    }
    const seta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (seta) {
      parar();
      if (id && this.#podeMexer) {
        const ev = this.#ev(id);
        const passo = e.shiftKey ? 40 : 10;
        this.#mudar(comFilhos(this.estado.evidencias, id).map((k) => ({ col: "evidencias", id: k, dados: { x: (k === id ? ev : this.estado.evidencias[k]).x + seta[0] * passo, y: (k === id ? ev : this.estado.evidencias[k]).y + seta[1] * passo } })));
      } else { this.#vista = { ...this.#vista, auto: false, x: this.#vista.x - seta[0] * 60, y: this.#vista.y - seta[1] * 60 }; this.#aplicarVista(); }
    } else if (["Delete", "Backspace"].includes(e.key)) {
      parar(); // senão o Foundry apagaria o token selecionado no mapa
      if (id && podeApagar("evidencias", this.estado.evidencias[id], this.#quem) && this.#podeMexer) { this.#hud = { tipo: "evidencia", id }; void this.#acaoDoHud({ dataset: { op: "apagar" } }); }
    } else if (e.key === "Enter" && id) { parar(); this.#abrir(id); }
    else if ("+=-_".includes(e.key)) { parar(); const r = this.#el("tela").getBoundingClientRect(); this.#zoomEm("+=".includes(e.key) ? 1.2 : 1 / 1.2, r.width / 2, r.height / 2); }
  }

  /* -- O que chega na mesa ------------------------------------------------------- */

  async #receberArquivo(arquivo, p = null) {
    if (!this.#podeMexer) return this.#avisar(L("SoLeituraEncerrada"), 4000);
    if (!game.users.activeGM) return this.#avisar(L("SemMestre"), 5000);
    let r;
    try { r = await reduzirImagem(arquivo); } catch { return void ui.notifications.warn(L("NaoEImagem")); }
    const url = URL.createObjectURL(r.blob);
    const sugerido = r.vazado ? "objeto" : r.proporcao > 1.25 ? "documento" : "foto";
    const resposta = await DialogV2.prompt({
      window: { title: "OP2.Mesa.NovaEvidencia", icon: "fa-solid fa-camera" }, classes: ["op2", "op2-nova-evidencia"], rejectClose: false,
      // O endereço "blob:" não passa pela limpeza do HTML do Foundry: a prévia entra depois.
      render: (_e, janelinha) => { (janelinha.element ?? janelinha).querySelector("img").src = url; },
      content: `<img alt=""><div class="form-group"><label>${L("TituloDaEvidencia")}</label><input type="text" name="titulo" maxlength="140" autofocus></div>
        <fieldset><legend>${L("ComoEntra")}</legend>${["foto", "documento", "objeto"].map((t) => `<label><input type="radio" name="tipo" value="${t}" ${t === sugerido ? "checked" : ""}> ${L(`Tipo.${t}`)} <small>${L(`TipoDica.${t}`)}</small></label>`).join("")}</fieldset>`,
      ok: { label: "OP2.Mesa.PorNaMesa", icon: "fa-solid fa-thumbtack", callback: (_e, b) => ({ titulo: b.form.elements.titulo.value.trim(), tipo: b.form.elements.tipo.value }) },
    });
    URL.revokeObjectURL(url);
    if (!resposta) return;
    const id = novoId();
    this.#esperando = id;
    this.#avisar(L("Enviando"), 8000);
    const caixa = caixaDaImagem(resposta.tipo, { foto: 320, documento: 380, objeto: 300 }[resposta.tipo], r.proporcao);
    await mandarImagem(this.mesaId, r.blob, { id, dados: { ...resposta, assina: eu(), ...caixa, ...this.#lugar(caixa, p), r: giroSolto(), z: this.#topo(), ...(this.#soParaMim ? { ver: "ninguem" } : {}) } });
  }

  /** O mestre põe uma imagem que já está no servidor: vai uma cópia, com nome sorteado. */
  async #porImagem(src, { titulo = "", p = null, solto = false } = {}) {
    this.#avisar(L("Enviando"), 8000);
    const { img, proporcao, vazado } = await copiarImagem(src);
    const t = vazado ? "objeto" : proporcao > 1.25 && !solto ? "documento" : "foto";
    this.#avisar("");
    const caixa = caixaDaImagem(t, { foto: 320, documento: 380, objeto: 300 }[t], proporcao);
    return this.#criar({ tipo: t, img, titulo, ...caixa, ...this.#lugar(caixa, p) });
  }
  #doServidor() {
    if (!this.estado) return;
    const FP = foundry.applications.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
    void new FP({ type: "image", callback: (caminho) => void this.#porImagem(caminho) }).render(true);
  }

  #escolherAudio() {
    if (!this.estado) return;
    const FP = foundry.applications.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
    void new FP({ type: "audio", callback: (caminho) => void this.#porAudio(caminho) }).render(true);
  }
  /** O mestre põe um áudio: vira um toca-fitas. O nome do arquivo não vai na etiqueta sem ele querer. */
  async #porAudio(som, { titulo = "", p = null } = {}) {
    const nome = await DialogV2.prompt({
      window: { title: "OP2.Mesa.Fita.Nova", icon: "fa-solid fa-cassette-tape" }, classes: ["op2", "op2-ferr-dialogo"], rejectClose: false,
      content: `<div class="form-group"><label>${L("Fita.Etiqueta")}</label><input type="text" name="titulo" maxlength="140" value="${esc(titulo)}" placeholder="${esc(L("Tipo.fita"))}" autofocus></div><p class="hint">${L("Fita.EtiquetaDica")}</p>`,
      ok: { label: "OP2.Mesa.PorNaMesa", icon: "fa-solid fa-thumbtack", callback: (_e, b) => ({ titulo: b.form.elements.titulo.value.trim() }) },
    });
    if (nome) this.#criar({ tipo: "fita", som, ...nome, ...CAIXA_FITA, ...this.#lugar(CAIXA_FITA, p) });
  }

  async #aoSoltar(e) {
    e.preventDefault(); e.stopPropagation();
    if (!this.#podeMexer) return;
    const p = this.#ponto(e);
    const arquivo = [...(e.dataTransfer.files ?? [])].find((f) => f.type.startsWith("image/"));
    if (arquivo) return void this.#receberArquivo(arquivo, p);
    const gravacao = game.user.isGM && [...(e.dataTransfer.files ?? [])].find((f) => f.type.startsWith("audio/"));
    if (gravacao) {
      this.#avisar(L("Enviando"), 8000);
      const som = await guardarAudio(gravacao);
      this.#avisar("");
      return void this.#porAudio(som, { p });
    }
    const dados = foundry.applications.ux.TextEditor.implementation.getDragEventData(e);
    const doc = dados?.uuid ? await fromUuid(dados.uuid) : null;
    if (!doc) return;
    if (doc.documentName === "Item") return void this.#porItem(doc, p);
    if (!game.user.isGM) return this.#avisar(L("SoltarNao"), 4000);
    if (doc.documentName === "PlaylistSound") return void this.#porAudio(doc.path, { titulo: doc.name, p });
    if (doc.documentName === "Actor") {
      const token = doc.token ?? canvas?.scene?.tokens.find((t) => t.actorId === doc.id) ?? await doc.getTokenDocument();
      await guardarRosto({ hidden: false, isSecret: false, actor: doc, actorId: doc.id, actorLink: token.actorLink, hasPlayerOwner: doc.hasPlayerOwner, texture: token.texture });
      return void this.#pendurar(chaveDoToken({ actorId: doc.id, actorLink: token.actorLink, texture: token.texture }), p);
    }
    const paginas = doc.documentName === "JournalEntryPage" ? [doc] : doc.documentName === "JournalEntry" ? doc.pages.contents : [];
    // Um diário inteiro se espalha pela mesa; uma página só cai onde foi solta.
    const imagens = paginas.filter((x) => x.type === "image" && x.src);
    for (const pag of imagens) await this.#porImagem(pag.src, { p: imagens.length === 1 ? p : null });
  }

  /**
   * Um item vira objeto na mesa se a arte tiver fundo vazado; com fundo, vira foto do objeto.
   * O do jogador usa a própria arte; a do mestre vai copiada, sem o nome no endereço.
   */
  async #porItem(item, p = null) {
    if (game.user.isGM) return this.#porImagem(item.img, { titulo: item.name, p, solto: true });
    const { proporcao, vazado } = await fetch(rotaDa(item.img)).then((r) => r.blob()).then((b) => reduzirImagem(b)).catch(() => ({ proporcao: 1, vazado: true }));
    const tipo = vazado ? "objeto" : "foto";
    const caixa = caixaDaImagem(tipo, 260, proporcao);
    return this.#criar({ tipo, img: item.img, titulo: item.name, ...caixa, ...this.#lugar(caixa, p) });
  }

  async #levarAchado(id) {
    if (!this.#podeMexer) return;
    const a = achados().find((x) => x.id === id);
    if (!a) return;
    if (a.tipo === "item") return void this.#porItem(await fromUuid(a.id));
    const caixa = caixaDoTexto(a.titulo, a.texto);
    this.#criar({ tipo: "recorte", titulo: a.titulo, texto: a.texto, assina: a.de, ...caixa, ...this.#lugar(caixa), ...(game.user.isGM ? { ver: "todos" } : {}) });
  }

  async #pendurar(chave, p = null) { if (this.#podeMexer) await pendurarRosto(chave, this.mesaId, this.#lugar(caixaDaImagem("rosto", 230), p)); }

  /* -- Casos (mestre) ------------------------------------------------------------- */

  #pedirNome(titulo, valor = "") {
    return DialogV2.prompt({
      window: { title: titulo }, classes: ["op2", "op2-ferr-dialogo"], rejectClose: false,
      content: `<div class="form-group"><label>${L("NomeDoCaso")}</label><input type="text" name="nome" maxlength="80" value="${esc(valor)}" autofocus></div>`,
      ok: { callback: (_e, b) => b.form.elements.nome.value.trim() },
    });
  }
  async #novoCaso() { const nome = await this.#pedirNome("OP2.Mesa.NovoCaso"); if (nome) await this.trocar(await criarMesa(nome)); }
  async #casoRenomear(id) { const nome = await this.#pedirNome("OP2.Mesa.Renomear", estadoDa(id).nome); if (nome) await definirMesa(id, { nome }); }
  async #casoVisivel(id) { await definirMesa(id, { aberta: !estadoDa(id).aberta }); }
  async #casoApagar(id) {
    const ok = await DialogV2.confirm({ window: { title: "OP2.Mesa.ApagarCaso" }, classes: ["op2"], content: `<p>${esc(L("ApagarCasoConfirma", { nome: estadoDa(id).nome }))}</p>`, rejectClose: false });
    if (ok) await apagarMesa(id);
  }
  #chamar() {
    if (!this.estado?.aberta) return this.#avisar(L("ChamarFechada"), 5000);
    if (!quemVe(this.mesaId).length) return this.#avisar(L("ForaDeJogo"), 5000);
    paraTodos("mesaAbrir", { id: this.mesaId });
    ui.notifications.info(L("Chamados"));
  }

  /* -- Moldura --------------------------------------------------------------------- */

  #abrirGaveta(aba) { this.#aba = aba; this.#mostrarGaveta(true); }
  #mostrarGaveta(forcar = false) {
    const caixa = this.#el("gaveta");
    if (!this.estado && this.#aba === null && game.user.isGM) this.#aba = "casos";
    caixa.hidden = !this.#aba;
    for (const b of this.#el("barra").querySelectorAll("[data-aba]")) b.setAttribute("aria-pressed", String(b.dataset.aba === this.#aba));
    if (!this.#aba || (!forcar && caixa.contains(document.activeElement) && document.activeElement.matches("input"))) return;
    const rolagem = caixa.scrollTop;
    caixa.innerHTML = gaveta(this.#aba, { mesaId: this.mesaId, estado: this.estado });
    caixa.scrollTop = rolagem;
  }
  #fecharTudo() { this.#fecharHud(); if (this.#perto) this.#fecharPerto(); this.#usar("mover"); }

  /** Sem `ms`, fica até outra coisa ocupar o lugar. */
  #avisar(texto, ms = 0) {
    const el = this.#el("aviso");
    clearTimeout(this.avisoAte);
    el.hidden = !texto;
    el.textContent = texto;
    if (texto && !ms) el.dataset.fixo = "1"; else delete el.dataset.fixo;
    if (ms) this.avisoAte = setTimeout(() => { el.hidden = true; if (this.rendered) this.sincronizar(); }, ms);
  }

  #pintarPresentes() {
    this.#varrerCursores();
    const aqui = game.users.filter((u) => u.active && (u.id === game.user.id || presentes.get(u.id) === this.mesaId));
    this.#el("presentes").innerHTML = this.mesaId ? aqui.map((u) => `<i style="background:${esc(u.color?.css ?? u.color)}" data-tooltip="${esc(u.character?.name ?? u.name)}">${esc((u.character?.name ?? u.name).slice(0, 1))}</i>`).join("") : "";
  }
  pintarPresentes() { if (this.rendered) this.#pintarPresentes(); }
}

/* -- Quem está na mesa ---------------------------------------------------------------- */

const presentes = new Map();
/** Quem apagou a luminária de cada mesa e para onde aponta a lanterna: `mesa → {de, x, y}`. Só vive enquanto essa pessoa está nela. */
const lanternas = new Map();
const nomeNaMesa = (u) => u?.character?.name ?? u?.name ?? "?";
const lembrarLanterna = (mesa, dono) => (dono ? lanternas.set(mesa, dono) : lanternas.delete(mesa));
/** Quem saiu de uma mesa leva a lanterna junto. Volta a mesa em que a luz acendeu, ou null. */
function largarLanterna(de, exceto = null) {
  const mesa = [...lanternas].find(([id, dono]) => dono.de === de && id !== exceto)?.[0] ?? null;
  if (mesa) lanternas.delete(mesa);
  return mesa;
}
/** Diz em que mesa estou; quem chega depois recebe junto a lanterna que eu tiver na mão. */
function anunciar(mesa, responder = true) {
  largarLanterna(game.user.id, mesa);
  const minha = lanternas.get(mesa);
  paraTodos("mesaPresenca", { de: game.user.id, mesa, responder, lanterna: minha?.de === game.user.id ? minha : null });
}

let janela = null;
/** Abre o Quadro Mental, na investigação `id` ou na última aberta. */
export async function abrirMesa(id = null) {
  await prepararLeitura();
  janela ??= new MesaApp();
  await janela.trocar(id);
  if (!janela.rendered) {
    const [w, h] = [Math.min(1500, window.innerWidth - 60), Math.min(960, window.innerHeight - 40)];
    await janela.render({ force: true, position: { width: Math.max(560, w), height: Math.max(420, h) } });
  }
  janela.bringToFront();
  return janela;
}
export function alternarMesa() {
  if (janela?.rendered) void janela.close();
  else void abrirMesa();
}

export function registrarMesaApp() {
  Hooks.on("op2.mesa", (id) => janela?.atualizar(id));
  // Pista nova, item que mudou de mão: a gaveta e o livro na mesa acompanham.
  const outra = foundry.utils.debounce(() => janela?.atualizar(null), 400);
  Hooks.on("updateActor", (ator) => { if (ator.type === "personagem") outra(); });
  for (const g of ["createItem", "deleteItem"]) Hooks.on(g, (item) => { if (item.parent?.type === "personagem") outra(); });
  Hooks.on("userConnected", (u, ligado) => { if (!ligado) { presentes.delete(u.id); if (largarLanterna(u.id)) janela?.pintarLanterna(); } janela?.pintarPresentes(); });
  // Clicar no diário da investigação abre a mesa: dentro dele não há página nenhuma.
  Hooks.on("renderJournalEntrySheet", (app) => { if (ehMesa(app.document)) { void app.close({ animate: false }); void abrirMesa(app.document.id); } });

  const nesta = (mesa) => janela?.rendered && janela.mesaId === mesa;
  registrarAcaoDeTodos("mesaPresenca", ({ de, mesa, responder, lanterna = null }) => {
    if (mesa) presentes.set(de, mesa); else presentes.delete(de);
    const apagada = largarLanterna(de, mesa);
    if (lanterna) lembrarLanterna(mesa, lanterna);
    if (apagada || lanterna) janela?.pintarLanterna();
    if (responder && mesa && janela?.rendered && janela.mesaId) anunciar(janela.mesaId, false);
    janela?.pintarPresentes();
  });
  registrarAcaoDeTodos("mesaArrasto", ({ mesa, pos }) => { if (nesta(mesa)) janela.receberArrasto(pos); });
  registrarAcaoDeTodos("mesaCursor", (c) => { if (nesta(c.mesa)) janela.receberCursor(c); });
  registrarAcaoDeTodos("mesaLanterna", ({ mesa, dono }) => { lembrarLanterna(mesa, dono); if (nesta(mesa)) janela.pintarLanterna(); });
  registrarAcaoDeTodos("mesaApontar", (s) => { if (nesta(s.mesa)) janela.sinalizar(s); });
  registrarAcaoDeTodos("mesaAbrir", async ({ id, ev }) => {
    if (!mesasVisiveis().some((m) => m.id === id)) return;
    const app = await abrirMesa(id);
    if (ev) setTimeout(() => app.focar(ev), 350);
  });
}
