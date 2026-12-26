/**
 * Cenas pré-configuradas de perseguição e de furtividade ("Preparação").
 *
 * O mestre cria quantas quiser, cada uma com nome e parâmetros próprios; o painel
 * escolhe uma e, ao iniciar, guarda uma cópia dela no estado da cena (mudar a
 * configuração depois não mexe na cena em andamento).
 */
import { gruposDeCenas } from "./arquivo-cenas.mjs";
import { AREAS_MISSAO_1, areasDaCena } from "./travessia-regras.mjs";
import { SYSTEM_ID, PERICIAS } from "../config.mjs";
import { TABELA_CRIATURAS, formulasDaLinha } from "./furtividade-regras.mjs";
import { CONDICOES } from "./condicoes.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(`OP2.CenaConfig.${k}`, d) : game.i18n.localize(`OP2.CenaConfig.${k}`));
const CHAVES = { perseguicao: "perseguicoesConfig", furtividade: "furtividadesConfig" };

/* -- padrões ------------------------------------------------------------------ */

export const PERSEGUICAO_PADRAO = () => ({
  id: "ellen-trechend",
  nome: "Fuga do Ellén Trechend",
  perseguidor: "Ellén Trechend",
  rodadas: 5,
  meta: 30,
  dtAvanco: 10,
  periciaPadrao: "atletismo",
  outrasUmaVez: true,
  folego: true,
  som: true,
  marcos: [{ rodada: 3, pa: 15 }, { rodada: 4, pa: 20 }, { rodada: 5, pa: 30 }],
  eventos: [{
    id: "vala",
    nome: "A vala oculta",
    gatilhoPA: 15,
    descricao: "{nome} estava correndo à frente e identificou que há um buraco escondido pela vegetação rasteira, no caminho entre o grupo e a vila.",
    chamada: "Escolha um método para evitar a vala:",
    pericias: ["percepcao", "sobrevivencia"],
    dt: 10,
    passosFalha: -2,
    avisavel: true,
    passosAviso: 1,
    textoPassou: "{nome} percebe a vala e salta por cima dela.",
    textoFalhou: "{nome} tropeça e se desequilibra: duas reduções de passo no teste de avanço.",
  }],
  // Ser alcançado = morte (a Ellén devora quem fica para trás). Sem isso, vale a
  // consequência abaixo (a enxurrada derruba e arrasta).
  alcancadoMorte: true,
  alcancaTodos: false,
  alcancado: { dano: "", recurso: "pv", porRodada: false, condicao: "", efeito: "" },
  inicioRodada: {
    nome: "Ataque das cabeças",
    ataques: [
      { nome: "Uma cabeça morde", dano: "1d6", recurso: "pv", texto: "{nome} sofre {n} pontos de dano físico (mordida ou veneno)." },
      { nome: "A cabeça de muitos olhos encara", dano: "1d6", recurso: "pd", texto: "{nome} sofre {n} pontos de dano emocional." },
    ],
  },
});

/**
 * Missão 1, "Regras da perseguição" (p. 35): a enxurrada. 4 rodadas, 25 PA para
 * chegar à elevação; no fim das rodadas 2, 3 e 4 a água atinge TODOS com menos de
 * 5, 15 e 25 PA: derrubado e arrastado, não age mais (nem pode ser carregado) e
 * sofre 1d6 de dano por rodada até o fim.
 */
export const PERSEGUICAO_ENXURRADA = () => ({
  ...PERSEGUICAO_PADRAO(),
  id: "enxurrada-missao-1",
  nome: "Fuga da enxurrada (Missão 1)",
  perseguidor: "A enxurrada",
  rodadas: 4,
  meta: 25,
  dtAvanco: 10,
  periciaPadrao: "atletismo",
  outrasUmaVez: true,
  folego: true,
  som: true,
  marcos: [{ rodada: 2, pa: 5 }, { rodada: 3, pa: 15 }, { rodada: 4, pa: 25 }],
  eventos: [],
  alcancadoMorte: false,
  alcancaTodos: true,
  alcancado: {
    dano: "1d6", recurso: "pv", porRodada: true, condicao: "caido",
    efeito: "Derrubado e empurrado pela água para longe: até o fim da perseguição, não pode mais agir (nem ser carregado) e sofre 1d6 de dano por rodada.",
  },
  inicioRodada: { nome: "", ataques: [] },
});

const PERSEGUICAO_NOVA = (nome) => ({
  ...PERSEGUICAO_PADRAO(), id: foundry.utils.randomID(), nome, perseguidor: "", alcancadoMorte: true, alcancaTodos: false,
  eventos: [], inicioRodada: { nome: L("InicioRodadaPadrao"), ataques: [] },
});

export const FURTIVIDADE_PADRAO = () => ({
  id: "esconder-padrao",
  nome: "Cena de esconder",
  dtBase: 10,
  dtPasso: 3,
  danoEncontrado: "1d6",
  // Quem fica parado perto do algoz perde isto em PD (ou o dano da Presença, se for maior).
  danoParado: "2d6",
  // Percepção do algoz: vazio = o da ficha da criatura na cena.
  percepcao: "",
  // Marcadores que saem um a um quando o algoz termina a fase sem achar ninguém (0 = sem).
  marcadores: { nome: "", total: 0 },
  tabela: Object.fromEntries(Object.entries(TABELA_CRIATURAS).map(([n, l]) => [n, {
    tipo: l.tipo, formula: l.formula ?? (l.formulas ?? []).join(", "), texto: "",
  }])),
  // Travessia: áreas que o grupo cruza durante a furtividade (vazio = sem travessia).
  areas: [],
});

/**
 * "A Noite do Krampus" (Gamma), Fase 3: o Krampus é o algoz e fica imune a dano enquanto
 * tiver marcadores de ódio. Sai um a cada fase do algoz sem ninguém descoberto. Quem é
 * descoberto é atacado como em combate — por isso não há dano automático.
 */
export const FURTIVIDADE_KRAMPUS = () => ({
  ...FURTIVIDADE_PADRAO(),
  id: "krampus-dobre-de-finados",
  nome: "Fase 3 — O Dobre de Finados (Krampus)",
  danoEncontrado: "0",
  danoParado: "2d8",
  percepcao: "d10",
  marcadores: { nome: "Marcadores de ódio", total: 3 },
});

const NOVA_ACAO = () => ({
  id: foundry.utils.randomID(), nome: L("NovaAcaoArea"), tipo: "teste", estado: "", pericia: "acrobacia", dt: 10,
  avancos: 1, quando: "sucesso", danoFalha: "", porAvanco: "", periciaBonus: "",
});
const NOVA_AREA = () => ({
  id: foundry.utils.randomID(), nome: L("NovaArea"), avancos: 4, acoes: [NOVA_ACAO()],
  penalidade: { aPartir: 0, passos: -1, nome: "" },
});
const TIPOS_ACAO_AREA = ["teste", "preparo", "equilibrio", "salto"];

const PADROES = { perseguicao: PERSEGUICAO_PADRAO, furtividade: FURTIVIDADE_PADRAO };

/* -- leitura e gravação ------------------------------------------------------- */

/**
 * Uma vez por mundo, a perseguição da Missão 1 entra na lista já configurada (se o
 * mestre a apagar depois, não volta).
 */
export async function garantirPerseguicoesPadrao() {
  if (game.users.activeGM?.id !== game.user.id) return;
  if (game.settings.get(SYSTEM_ID, "perseguicaoEnxurradaCriada")) return;
  if (!listarCenas("perseguicao").some((c) => c.id === "enxurrada-missao-1")) {
    await salvarCena("perseguicao", PERSEGUICAO_ENXURRADA());
  }
  await game.settings.set(SYSTEM_ID, "perseguicaoEnxurradaCriada", true);
}

/** Uma vez por mundo, a furtividade da Fase 3 do Krampus entra na lista já configurada. */
export async function garantirFurtividadesPadrao() {
  if (game.users.activeGM?.id !== game.user.id) return;
  if (game.settings.get(SYSTEM_ID, "furtividadeKrampusCriada")) return;
  if (!listarCenas("furtividade").some((c) => c.id === "krampus-dobre-de-finados")) {
    await salvarCena("furtividade", FURTIVIDADE_KRAMPUS());
  }
  await game.settings.set(SYSTEM_ID, "furtividadeKrampusCriada", true);
}

export function listarCenas(tipo) {
  let salvo = null;
  try { salvo = game.settings.get(SYSTEM_ID, CHAVES[tipo])?.lista; } catch { /* antes do init */ }
  return Array.isArray(salvo) && salvo.length ? foundry.utils.deepClone(salvo) : [PADROES[tipo]()];
}

export function obterCena(tipo, id) {
  const lista = listarCenas(tipo);
  return lista.find((c) => c.id === id) ?? lista[0];
}

/** Os grupos do seletor de cenas preparadas (as arquivadas no fim) e a que abre escolhida. */
export function cenasParaSeletor(tipo, escolhida) {
  const lista = listarCenas(tipo);
  const atual = lista.find((c) => c.id === escolhida) ?? lista.find((c) => !c.arquivada) ?? lista[0];
  return {
    cenaEscolhida: atual?.id, cenaArquivada: Boolean(atual?.arquivada),
    grupos: gruposDeCenas(lista.map((c) => ({ id: c.id, nome: c.nome, arquivada: Boolean(c.arquivada) })), { ordenar: false }),
  };
}

/** Arquiva a cena preparada, ou a traz de volta. */
export async function arquivarCena(tipo, id) {
  const cena = listarCenas(tipo).find((c) => c.id === id);
  if (game.user.isGM && cena) await salvarCena(tipo, { ...cena, arquivada: !cena.arquivada });
}

async function gravarLista(tipo, lista) {
  await game.settings.set(SYSTEM_ID, CHAVES[tipo], { lista });
}

export async function salvarCena(tipo, cena) {
  const lista = listarCenas(tipo);
  const i = lista.findIndex((c) => c.id === cena.id);
  if (i >= 0) lista[i] = { arquivada: lista[i].arquivada, ...cena };
  else lista.push(cena);
  await gravarLista(tipo, lista);
}

/** "+ Nova": pede o nome, cria e abre a configuração. Devolve o id. */
export async function novaCena(tipo) {
  const nome = await DialogV2.prompt({
    window: { title: L(tipo === "perseguicao" ? "NovaPerseguicao" : "NovaFurtividade") },
    content: `<div class="form-group"><label>${L("Nome")}</label><input type="text" name="nome" autofocus></div>`,
    ok: { label: L("Criar"), callback: (_e, b) => b.form.elements.nome.value.trim() },
    rejectClose: false,
  });
  if (!nome) return null;
  const cena = tipo === "perseguicao" ? PERSEGUICAO_NOVA(nome) : { ...FURTIVIDADE_PADRAO(), id: foundry.utils.randomID(), nome };
  await salvarCena(tipo, cena);
  new ConfigCenaApp(tipo, cena.id).render({ force: true });
  return cena.id;
}

/* -- linha da tabela das criaturas a partir da configuração --------------------- */

/** @param {string} [percepcao] dado de Percepção do algoz: refaz as fórmulas que estão no padrão. */
export function linhaDaTabela(config, valor, percepcao = "d6") {
  const linha = config?.tabela?.[valor] ?? TABELA_CRIATURAS[valor];
  if (!linha) return null;
  const formulas = String(linha.formula ?? (linha.formulas ?? []).join(",")).split(",").map((f) => f.trim()).filter(Boolean);
  formulas.splice(0, formulas.length, ...formulasDaLinha(valor, formulas, percepcao));
  return { tipo: linha.tipo, formula: formulas[0] ?? "1d10", formulas: [formulas[0] ?? "1d12", formulas[1] ?? formulas[0] ?? "2d10", formulas[2] ?? formulas[0] ?? "3d8"], texto: linha.texto ?? "" };
}

/* -- janela de configuração --------------------------------------------------- */

const TIPOS_LINHA = ["numeros", "sopro", "todos", "um", "nada"];

export class ConfigCenaApp extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(tipo, id, opcoes = {}) {
    super({ id: `op2-config-${tipo}`, ...opcoes });
    this.tipo = tipo;
    this.cena = obterCena(tipo, id);
  }

  static DEFAULT_OPTIONS = {
    classes: ["op2", "op2-cena-config"],
    tag: "form",
    window: { icon: "fa-solid fa-sliders", resizable: true },
    position: { width: 640, height: 720 },
    form: { handler: ConfigCenaApp.#salvar, closeOnSubmit: true },
    actions: {
      adicionar: ConfigCenaApp.#adicionar,
      carregarMissao1: ConfigCenaApp.#carregarMissao1,
      remover: ConfigCenaApp.#remover,
      excluirCena: ConfigCenaApp.#excluirCena,
    },
  };

  static PARTS = {
    perseguicao: { template: "systems/ordem-paranormal-2e/templates/cena/config-perseguicao.hbs" },
    furtividade: { template: "systems/ordem-paranormal-2e/templates/cena/config-furtividade.hbs" },
  };

  get title() {
    return `${L(this.tipo === "perseguicao" ? "TituloPerseguicao" : "TituloFurtividade")}: ${this.cena.nome}`;
  }

  _configureRenderOptions(opcoes) {
    super._configureRenderOptions(opcoes);
    opcoes.parts = [this.tipo];
  }

  /** A contagem "N marcada(s)" das perícias de cada evento acompanha os cliques. */
  _onRender(contexto, opcoes) {
    super._onRender?.(contexto, opcoes);
    for (const bloco of this.element.querySelectorAll("[data-pericias-escolha]")) {
      bloco.addEventListener("change", () => {
        const contagem = bloco.querySelector("[data-contagem]");
        if (contagem) contagem.textContent = L("PericiasMarcadas", { n: bloco.querySelectorAll("input:checked").length });
      });
    }
  }

  async _prepareContext() {
    const c = this.cena;
    const pericias = Object.keys(PERICIAS).filter((k) => k !== "aptidao")
      .map((k) => ({ k, r: game.i18n.localize(`OP2.Pericia.${k}`) }))
      .sort((a, b) => a.r.localeCompare(b.r));
    if (this.tipo === "perseguicao") {
      return {
        c, somLigado: c.som !== false, pericias: pericias.map((p) => ({ ...p, sel: p.k === c.periciaPadrao })),
        eventos: c.eventos.map((ev, i) => ({
          ...ev, i, periciasEv: pericias.map((p) => ({ ...p, sel: ev.pericias.includes(p.k) })),
          periciasMarcadas: ev.pericias.length,
        })),
        marcos: c.marcos.map((m, i) => ({ ...m, i })),
        ataques: c.inicioRodada.ataques.map((a, i) => ({ ...a, i, pv: a.recurso !== "pd" })),
        podeExcluir: listarCenas(this.tipo).length > 1,
        alcancadoMorte: c.alcancadoMorte !== false,
        alcancado: { dano: "", recurso: "pv", porRodada: false, condicao: "", efeito: "", ...(c.alcancado ?? {}) },
        condicoesAlcancado: CONDICOES.filter((x) => !["defendendo", "morto"].includes(x.id))
          .map((x) => ({ id: x.id, rotulo: game.i18n.localize(x.name), sel: x.id === c.alcancado?.condicao })),
      };
    }
    // Sem as áreas vazias que uma leitura antiga gravou: some ao salvar de novo.
    c.areas = areasDaCena(c);
    const cenasDoMundo = (game.scenes?.contents ?? []).map((s) => ({ id: s.id, nome: s.name })).sort((a, b) => a.nome.localeCompare(b.nome));
    return {
      c,
      percepcoes: ["", "d4", "d6", "d8", "d10", "d12"].map((d) => ({ d, r: d || L("PercepcaoDaFicha"), sel: d === (c.percepcao ?? "") })),
      areas: c.areas.map((a, ai) => ({
        ...a, ai,
        penalidade: { aPartir: 0, passos: -1, nome: "", ...(a.penalidade ?? {}) },
        cenas: cenasDoMundo.map((s) => ({ ...s, sel: s.id === a.cena })),
        acoes: (a.acoes ?? []).map((ac, i) => ({
          ...ac, i, ai,
          estados: ["", "agua", "ambos"].map((e) => ({ e, r: L(`EstadoAcao.${e || "seco"}`), sel: e === (ac.estado ?? "") })),
          pericias: pericias.map((p) => ({ ...p, sel: p.k === ac.pericia })),
          periciasBonus: pericias.map((p) => ({ ...p, sel: p.k === ac.periciaBonus })),
          quandoOpcoes: ["sucesso", "sempre"].map((q) => ({ q, r: L(`Quando.${q}`), sel: q === (ac.quando ?? "sucesso") })),
          tipos: TIPOS_ACAO_AREA.map((t) => ({ t, r: L(`TipoAcaoArea.${t}`), sel: t === (ac.tipo ?? "teste") })),
        })),
      })),
      linhas: Object.entries(c.tabela).map(([n, l]) => ({
        n, ...l, padrao: game.i18n.localize(`OP2.Furtividade.Tabela.${n}`),
        tipos: TIPOS_LINHA.map((t) => ({ t, r: L(`TipoLinha.${t}`), sel: t === l.tipo })),
      })),
      podeExcluir: listarCenas(this.tipo).length > 1,
    };
  }

  /** Lê o formulário de volta para `this.cena` (antes de adicionar/remover e ao salvar). */
  #ler() {
    const f = this.element;
    const v = (nome, el = f) => el.querySelector(`[name="${nome}"]`)?.value ?? "";
    const n = (nome, el = f) => Number(v(nome, el)) || 0;
    const c = this.cena;
    c.nome = v("nome").trim() || c.nome;
    if (this.tipo === "furtividade") {
      Object.assign(c, {
        dtBase: n("dtBase"), dtPasso: n("dtPasso"), danoEncontrado: v("danoEncontrado").trim() || "0",
        danoParado: v("danoParado").trim() || "2d6", percepcao: v("percepcao"),
        marcadores: { nome: v("marcadoresNome").trim(), total: Math.max(0, n("marcadoresTotal")) },
      });
      for (const el of f.querySelectorAll("[data-linha]")) {
        c.tabela[el.dataset.linha] = { tipo: v("tipo", el), formula: v("formula", el).trim(), texto: v("texto", el).trim() };
      }
      const antigas = c.areas ?? [];
      // `data-area-bloco`, não `data-area`: os botões "+ Ação" e "×" das ações também
      // levam `data-area`, e cada um virava uma área vazia (achado em uso real).
      c.areas = [...f.querySelectorAll("[data-area-bloco]")].map((el, ai) => ({
        id: antigas[ai]?.id ?? foundry.utils.randomID(),
        nome: v("areaNome", el).trim(), avancos: Math.max(1, n("areaAvancos", el)),
        penalidade: { aPartir: Math.max(0, n("penAPartir", el)), passos: n("penPassos", el) || -1, nome: v("penNome", el).trim() },
        cena: v("areaCena", el),
        acoes: [...el.querySelectorAll("[data-acao-area]")].map((ac, i) => ({
          id: antigas[ai]?.acoes?.[i]?.id ?? foundry.utils.randomID(),
          nome: v("acaoNome", ac).trim(), tipo: v("acaoTipo", ac) || "teste", pericia: v("acaoPericia", ac),
          dt: Math.max(1, n("acaoDt", ac)), avancos: Math.max(0, n("acaoAvancos", ac)), quando: v("acaoQuando", ac) || "sucesso",
          danoFalha: v("acaoDano", ac).trim(), porAvanco: v("acaoPorAvanco", ac).trim(), periciaBonus: v("acaoPericiaBonus", ac),
          estado: v("acaoEstado", ac),
        })),
      }));
      return;
    }
    Object.assign(c, {
      perseguidor: v("perseguidor").trim(), rodadas: Math.max(1, n("rodadas")), meta: n("meta"),
      dtAvanco: n("dtAvanco"), periciaPadrao: v("periciaPadrao"),
      outrasUmaVez: !!f.querySelector("[name=outrasUmaVez]")?.checked, folego: !!f.querySelector("[name=folego]")?.checked,
      som: !!f.querySelector("[name=som]")?.checked,
      alcancadoMorte: !!f.querySelector("[name=alcancadoMorte]")?.checked,
      alcancaTodos: !!f.querySelector("[name=alcancaTodos]")?.checked,
      alcancado: {
        dano: v("alcancadoDano").trim(), recurso: v("alcancadoRecurso") || "pv",
        porRodada: !!f.querySelector("[name=alcancadoPorRodada]")?.checked,
        condicao: v("alcancadoCondicao"), efeito: v("alcancadoEfeito").trim(),
      },
    });
    c.marcos = [...f.querySelectorAll("[data-marco]")].map((el) => ({ rodada: n("rodada", el), pa: n("pa", el) }));
    c.eventos = [...f.querySelectorAll("[data-evento]")].map((el, i) => ({
      id: c.eventos[i]?.id ?? foundry.utils.randomID(),
      nome: v("nome", el).trim(), gatilhoPA: n("gatilhoPA", el), descricao: v("descricao", el).trim(), chamada: v("chamada", el).trim(),
      pericias: [...el.querySelectorAll("[name=pericias]:checked")].map((o) => o.value),
      dt: n("dt", el), passosFalha: n("passosFalha", el),
      avisavel: !!el.querySelector("[name=avisavel]")?.checked, passosAviso: n("passosAviso", el),
      textoPassou: v("textoPassou", el).trim(), textoFalhou: v("textoFalhou", el).trim(),
    }));
    c.inicioRodada = {
      nome: v("inicioNome").trim(),
      ataques: [...f.querySelectorAll("[data-ataque]")].map((el) => ({
        nome: v("nome", el).trim(), dano: v("dano", el).trim(), recurso: v("recurso", el), texto: v("texto", el).trim(),
      })),
    };
  }

  static async #adicionar(_e, alvo) {
    this.#ler();
    const c = this.cena;
    const o = alvo.dataset.lista;
    if (o === "areas") { (c.areas ??= []).push(NOVA_AREA()); return this.render(); }
    if (o === "acoesArea") { c.areas[Number(alvo.dataset.area)]?.acoes.push(NOVA_ACAO()); return this.render(); }
    if (o === "marcos") c.marcos.push({ rodada: c.rodadas, pa: c.meta });
    if (o === "eventos") {
      c.eventos.push({
        id: foundry.utils.randomID(), nome: L("NovoEvento"), gatilhoPA: 0, descricao: "", chamada: "", pericias: ["percepcao"], dt: 10,
        passosFalha: -1, avisavel: false, passosAviso: 1, textoPassou: "", textoFalhou: "",
      });
    }
    if (o === "ataques") c.inicioRodada.ataques.push({ nome: L("NovoAtaque"), dano: "1d6", recurso: "pv", texto: "{nome} sofre {n} de dano." });
    this.render();
  }

  /** Preenche as áreas com o modelo da Missão 1 (bosque, rio, encosta); pergunta antes de trocar. */
  static async #carregarMissao1() {
    this.#ler();
    if (this.cena.areas?.length) {
      const ok = await DialogV2.confirm({ window: { title: L("CarregarMissao1") }, content: `<p>${L("CarregarMissao1Troca")}</p>`, rejectClose: false });
      if (!ok) return;
    }
    this.cena.areas = AREAS_MISSAO_1();
    this.render();
  }

  static async #remover(_e, alvo) {
    this.#ler();
    if (alvo.dataset.lista === "areas") { this.cena.areas.splice(Number(alvo.dataset.i), 1); return this.render(); }
    if (alvo.dataset.lista === "acoesArea") { this.cena.areas[Number(alvo.dataset.area)]?.acoes.splice(Number(alvo.dataset.i), 1); return this.render(); }
    const lista = alvo.dataset.lista === "ataques" ? this.cena.inicioRodada.ataques : this.cena[alvo.dataset.lista];
    lista.splice(Number(alvo.dataset.i), 1);
    this.render();
  }

  static async #excluirCena() {
    const ok = await DialogV2.confirm({ window: { title: L("Excluir") }, content: `<p>${L("ExcluirPergunta", { nome: this.cena.nome })}</p>`, rejectClose: false });
    if (!ok) return;
    await gravarLista(this.tipo, listarCenas(this.tipo).filter((c) => c.id !== this.cena.id));
    this.close();
  }

  static async #salvar() {
    this.#ler();
    await salvarCena(this.tipo, this.cena);
    ui.notifications.info(L("Salva", { nome: this.cena.nome }));
  }
}

export function registrarCenasConfig() {
  game.settings.register(SYSTEM_ID, "furtividadeKrampusCriada", { scope: "world", config: false, type: Boolean, default: false });
  game.settings.register(SYSTEM_ID, "perseguicaoEnxurradaCriada", { scope: "world", config: false, type: Boolean, default: false });
  for (const chave of Object.values(CHAVES)) {
    game.settings.register(SYSTEM_ID, chave, {
      scope: "world", config: false, type: Object, default: { lista: [] },
      onChange: () => Hooks.callAll("op2CenasConfig"),
    });
  }
}
