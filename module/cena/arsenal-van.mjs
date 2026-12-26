/**
 * Arsenal da Van (Gamma): o mestre habilita, a janela abre para a mesa e cada agente pega
 * e devolve itens com as contas à vista (espaços, preço, trocas). O estoque é a pasta de
 * itens "Arsenal da Van" do mundo; o estado vive num setting, e quem escreve é o mestre.
 */
import { SYSTEM_ID } from "../config.mjs";
import { lerConfig } from "../settings/register.mjs";
import {
  ROMANO, TROCAS_SEM_TEMPO, contagemPorPreco, nivelDoMedidor, podePegar, casarImagens, semAcento,
} from "./arsenal-van-regras.mjs";
import { vestidos, MAX_VESTIDOS, semBeneficio } from "./itens-regras.mjs";
import { comoMestre, paraTodos, registrarAcaoDeMestre, registrarAcaoDeTodos } from "../ui/socket.mjs";
import { registrarAcaoDeChat } from "../ui/chat.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;
const CHAVE = "arsenalVan";
const L = (k, d) => (d ? game.i18n.format(`OP2.Van.${k}`, d) : game.i18n.localize(`OP2.Van.${k}`));
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const VAZIO = () => ({ ativa: false, modo: "calma", trocas: {} });

/** A regra da mesa (configurações do sistema): as categorias contam, e com que riqueza. */
const regraDaMesa = () => ({ regra: lerConfig("contarCategorias") ? "riqueza" : "carga", riqueza: lerConfig("nivelAquisicao") });
const textoDaRegra = () => {
  const { regra, riqueza } = regraDaMesa();
  return regra === "riqueza" ? L("RiquezaAtual", { nome: L(`Riqueza.${riqueza}`) }) : L("SoCarga");
};
export const estadoDaVan = () => ({ ...VAZIO(), ...(game.settings.get(SYSTEM_ID, CHAVE) ?? {}), ...regraDaMesa() });
export const vanAberta = () => { try { return estadoDaVan().ativa; } catch { return false; } };
const gravar = ({ ativa, modo, trocas }) => game.settings.set(SYSTEM_ID, CHAVE, { ativa, modo, trocas });

/* ---- estoque ---- */

const pastaDaVan = () => game.folders?.find((f) => f.type === "Item" && /arsenal\s+da\s+van/i.test(f.name)) ?? null;
/** Peça única da van: item paranormal e ferramenta da Ordem (as pastas dizem). */
const ehUnico = (item) => item.type === "ferramenta" || /paranorma/i.test(item.folder?.name ?? "");

function estoque() {
  const raiz = pastaDaVan();
  if (!raiz) return [];
  const pastas = [raiz, ...(raiz.getSubfolders?.(true) ?? [])];
  return pastas.map((p) => ({
    id: p.id, nome: p === raiz ? L("Outros") : p.name, ordem: p.sort ?? 0,
    itens: game.items.filter((i) => i.folder?.id === p.id && ["equipamento", "ferramenta"].includes(i.type))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
  })).filter((c) => c.itens.length);
}

/** O item do ator que veio deste da van (pela marca ou, se foi arrastado à mão, pelo nome). */
const doMesmo = (ator, origem) => ator.items.find((i) => i.getFlag(SYSTEM_ID, "van") === origem.id
  || (!i.getFlag(SYSTEM_ID, "van") && i.type === origem.type && semAcento(i.name) === semAcento(origem.name) && !i.system.temporario));
const agentes = () => game.actors.filter((a) => a.type === "personagem" && a.hasPlayerOwner);

/** Os preços de tudo o que o ator leva, um por unidade. */
const precosDe = (ator) => [...ator.items].flatMap((i) => (i.type === "equipamento" && i.system.preco > 0
  ? Array(Math.max(0, i.system.quantidade ?? 1)).fill(i.system.preco) : []));

const medidor = (rotulo, usados, max, icone, dica = "") => ({
  rotulo, usados, max: max === Infinity ? "∞" : max, icone, dica, nivel: nivelDoMedidor(usados, max),
  porcento: max === Infinity ? 0 : Math.min(100, Math.round((usados / Math.max(1, max)) * 100)),
});

/** Os itens de cada categoria contra as vagas da riqueza; vazio quando a mesa não conta. */
export function medidoresDeCategoria(ator) {
  const { regra, riqueza } = regraDaMesa();
  if (regra !== "riqueza") return [];
  return contagemPorPreco(precosDe(ator), riqueza)
    .map((p) => medidor(L("PrecoN", { romano: p.romano }), p.usados, p.max, "fa-tag", L("PrecoDica")));
}

function situacao(ator, origem, e) {
  const { usados, limite } = ator.system.carga;
  const outro = ehUnico(origem) ? agentes().find((a) => doMesmo(a, origem)) : null;
  return { ...podePegar({
    preco: origem.system.preco ?? 0, espacos: origem.system.espacos ?? 0, cargaExtra: origem.system.cargaExtra ?? 0,
    precos: precosDe(ator), usados, limite, modo: e.modo, trocas: e.trocas[ator.id] ?? 0,
    regra: e.regra, riqueza: e.riqueza, comOutro: Boolean(outro),
  }), outro };
}

const textoDoMotivo = (motivo, { outro, origem, e }) => (motivo ? L(`Motivo.${motivo}`, {
  nome: outro?.name ?? "", romano: ROMANO[origem.system.preco ?? 0], riqueza: L(`Riqueza.${e.riqueza}`), n: TROCAS_SEM_TEMPO,
}) : "");

/* ---- operações do mestre ---- */

const OPS = {
  async pegar(e, { atorId, itemId }) {
    const ator = game.actors.get(atorId);
    const origem = game.items.get(itemId);
    if (!e.ativa || !ator || !origem) return;
    if (situacao(ator, origem, e).motivo) return;
    const s = origem.system;
    const igual = doMesmo(ator, origem);
    // Munição e remédio empilham; arma e peça de vestir são sempre uma nova linha.
    if (igual && origem.type === "equipamento" && !s.arma && !s.vestuario) {
      await igual.update({ "system.quantidade": (igual.system.quantidade ?? 1) + 1 });
    } else {
      const dados = origem.toObject();
      delete dados._id;
      delete dados.folder;
      delete dados.ownership;
      dados.flags = { ...(dados.flags ?? {}), [SYSTEM_ID]: { ...(dados.flags?.[SYSTEM_ID] ?? {}), van: origem.id } };
      if (origem.type === "equipamento") {
        dados.system.equipado = s.vestuario ? vestidos(ator.items).length < MAX_VESTIDOS : Boolean(s.arma);
      }
      await ator.createEmbeddedDocuments("Item", [dados]);
    }
    if (e.modo === "semTempo") await gravar({ ...e, trocas: { ...e.trocas, [ator.id]: (e.trocas[ator.id] ?? 0) + 1 } });
    paraTodos("op2VanAtualizar", {});
    atualizar();
  },
  async devolver(e, { atorId, itemId }) {
    const item = game.actors.get(atorId)?.items.get(itemId);
    if (!e.ativa || !item) return;
    if (item.type === "equipamento" && item.system.quantidade > 1) await item.update({ "system.quantidade": item.system.quantidade - 1 });
    else await item.delete();
    paraTodos("op2VanAtualizar", {});
    atualizar();
  },
};
// Um de cada vez: dois jogadores não levam a mesma peça única.
let fila = Promise.resolve();
function executar({ op, ...dados }) {
  fila = fila.then(() => OPS[op]?.(estadoDaVan(), dados)).catch((erro) => console.error("OP2 | arsenal da van", erro));
  return fila;
}

/* ---- janela ---- */

const espacos = (n) => L(n === 1 ? "EspacoUm" : "EspacosN", { n: String(n).replace(".", ",") });

function resumo(item) {
  const s = item.system;
  if (item.type === "ferramenta") return "";
  const partes = [];
  if (s.arma) partes.push(`RA${s.danoBonus ? (s.danoBonus > 0 ? `+${s.danoBonus}` : s.danoBonus) : ""}${s.danoTipo ? ` ${game.i18n.localize(`OP2.TipoDano.${s.danoTipo}`)}` : ""}`);
  if (s.armadura && !s.usos?.length) partes.push(`${s.armadura} PA${s.armaduraTipo ? ` (${game.i18n.localize(`OP2.TipoDano.${s.armaduraTipo}`)})` : ""}`);
  if (s.bonusPericia?.valor && s.bonusPericia.pericia) partes.push(`${s.bonusPericia.valor > 0 ? "+" : ""}${s.bonusPericia.valor} ${game.i18n.localize(`OP2.Pericia.${s.bonusPericia.pericia}`)}`);
  if (s.dadoPericia?.pericia) partes.push(`+${s.dadoPericia.dado} ${game.i18n.localize(`OP2.Pericia.${s.dadoPericia.pericia}`)}`);
  if (s.cargaExtra) partes.push(L("MaisEspacos", { n: s.cargaExtra }));
  if (s.cargas?.usa) partes.push(L(s.arma && s.distancia ? "Tiros" : "Cargas", { n: s.cargas.max }));
  for (const u of s.usos ?? []) if (["curaPV", "curaPD"].includes(u.tipo)) partes.push(`${u.formula} ${u.tipo === "curaPV" ? "PV" : "PD"}`);
  return partes.join(" · ");
}

class VanApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "op2-van",
    classes: ["op2", "op2-van"],
    window: { title: "OP2.Van.Titulo", icon: "fa-solid fa-van-shuttle", resizable: true },
    position: { width: 940, height: 760 },
    actions: {
      agente: VanApp.#agente, categoria: VanApp.#categoria, pegar: VanApp.#pegar, devolver: VanApp.#devolver,
      ver: VanApp.#ver, configurar: () => botaoDaVan(), imagens: () => buscarImagens(),
    },
  };

  static PARTS = { corpo: { template: `systems/${SYSTEM_ID}/templates/cena/arsenal-van.hbs`, scrollable: [".op2-van__estoque", ".op2-van__mochila"] } };

  atorId = null;
  categoria = "";
  busca = "";

  async _prepareContext() {
    const e = estadoDaVan();
    const todos = agentes().sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    if (!todos.some((a) => a.id === this.atorId)) {
      this.atorId = (game.user.character && todos.find((a) => a.id === game.user.character.id)
        || todos.find((a) => a.isOwner) || todos[0])?.id ?? null;
    }
    const ator = todos.find((a) => a.id === this.atorId) ?? null;
    const meu = Boolean(ator?.isOwner);
    const medidores = [];
    if (ator) {
      const c = ator.system.carga;
      medidores.push({
        ...medidor(L("Espacos"), c.usados, c.limite, "fa-box-open", L("EspacosDica", { limite: c.limite, maximo: c.maximo })),
        aviso: c.acima ? L("Lento") : "",
      });
      medidores.push(...medidoresDeCategoria(ator));
      if (e.modo === "semTempo") medidores.push(medidor(L("Trocas"), e.trocas[ator.id] ?? 0, TROCAS_SEM_TEMPO, "fa-stopwatch", L("TrocasDica", { n: TROCAS_SEM_TEMPO })));
    }
    const categorias = estoque();
    if (this.categoria && !categorias.some((c) => c.id === this.categoria)) this.categoria = "";
    return {
      e, gm: game.user.isGM, ator, meu, medidores,
      semPasta: !categorias.length,
      modo: L(e.modo === "semTempo" ? "ModoSemTempo" : "ModoCalma"),
      modoDica: L(e.modo === "semTempo" ? "ModoSemTempoDica" : "ModoCalmaDica", { n: TROCAS_SEM_TEMPO }),
      semTempo: e.modo === "semTempo",
      riqueza: textoDaRegra(),
      agentes: todos.map((a) => ({
        id: a.id, nome: a.name, img: a.prototypeToken?.texture?.src || a.img, atual: a.id === this.atorId,
        carga: `${a.system.carga.usados}/${a.system.carga.limite}`, nivel: nivelDoMedidor(a.system.carga.usados, a.system.carga.limite),
      })),
      abas: [{ id: "", nome: L("Tudo"), atual: !this.categoria }, ...categorias.map((c) => ({ id: c.id, nome: c.nome, atual: c.id === this.categoria }))],
      busca: this.busca,
      categorias: categorias.filter((c) => !this.categoria || c.id === this.categoria).map((c) => ({
        nome: c.nome,
        itens: c.itens.map((item) => {
          const s = ator ? situacao(ator, item, e) : { motivo: "" };
          const meuItem = ator ? doMesmo(ator, item) : null;
          const nosso = meuItem?.system.quantidade === 0 ? null : meuItem;
          return {
            id: item.id, nome: item.name, img: item.img, resumo: resumo(item),
            busca: semAcento(`${item.name} ${resumo(item)} ${c.nome}`),
            preco: item.system.preco ? L("PrecoN", { romano: ROMANO[item.system.preco] }) : "",
            espacos: espacos(item.system.espacos ?? 0),
            unico: ehUnico(item), comigo: nosso ? L("Comigo", { n: nosso.system.quantidade ?? 1 }) : "",
            comOutro: s.outro && s.outro.id !== ator?.id ? L("ComOutro", { nome: s.outro.name }) : "",
            bloqueado: Boolean(s.motivo), motivo: textoDoMotivo(s.motivo, { outro: s.outro, origem: item, e }),
            lento: Boolean(s.lento),
          };
        }),
      })),
      mochila: ator ? ator.items.filter((i) => ["equipamento", "ferramenta"].includes(i.type) && !i.system.temporario && i.system.quantidade !== 0)
        .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")).map((i) => ({
          id: i.id, nome: i.name, img: i.img, q: (i.system.quantidade ?? 1) > 1 ? `×${i.system.quantidade}` : "",
          semBeneficio: semBeneficio(i, ator.items),
          meta: [i.system.preco ? L("PrecoN", { romano: ROMANO[i.system.preco] }) : "", espacos((i.system.espacos ?? 0) * (i.system.quantidade ?? 1))].filter(Boolean).join(" · "),
        })) : [],
    };
  }

  _onRender(contexto, opcoes) {
    super._onRender(contexto, opcoes);
    const campo = this.element.querySelector("input[name=busca]");
    const filtrar = () => {
      this.busca = campo.value;
      const termo = semAcento(campo.value);
      for (const c of this.element.querySelectorAll("[data-busca]")) c.hidden = Boolean(termo) && !c.dataset.busca.includes(termo);
      for (const g of this.element.querySelectorAll(".op2-van__grupo")) g.hidden = !g.querySelector("[data-busca]:not([hidden])");
    };
    campo?.addEventListener("input", filtrar);
    if (campo?.value) filtrar();
  }

  static #agente(_e, alvo) { this.atorId = alvo.dataset.id; this.render(); }
  static #categoria(_e, alvo) { this.categoria = alvo.dataset.id; this.render(); }
  static #ver(_e, alvo) { (game.items.get(alvo.dataset.id) ?? game.actors.get(this.atorId)?.items.get(alvo.dataset.id))?.sheet.render(true); }

  static async #pegar(_e, alvo) {
    const ator = game.actors.get(this.atorId);
    if (!ator?.isOwner) return;
    const item = game.items.get(alvo.dataset.id);
    const e = estadoDaVan();
    const s = situacao(ator, item, e);
    if (s.motivo) return void ui.notifications.warn(textoDoMotivo(s.motivo, { outro: s.outro, origem: item, e }));
    if (s.lento && !ator.system.carga.acima && !(await DialogV2.confirm({
      window: { title: item.name, icon: "fa-solid fa-weight-hanging" }, classes: ["op2", "op2-dlg"], rejectClose: false,
      content: `<p>${esc(L("PerguntaLento", { nome: ator.name, limite: ator.system.carga.limite }))}</p>`,
    }))) return;
    alvo.disabled = true;
    await comoMestre("op2Van", { op: "pegar", atorId: ator.id, itemId: item.id });
  }

  static async #devolver(_e, alvo) {
    const ator = game.actors.get(this.atorId);
    if (!ator?.isOwner) return;
    alvo.disabled = true;
    await comoMestre("op2Van", { op: "devolver", atorId: ator.id, itemId: alvo.dataset.id });
  }
}

let app = null;
export function abrirVan({ atorId = null } = {}) {
  if (!vanAberta() && !game.user.isGM) return void ui.notifications.warn(L("Fechada"));
  app ??= new VanApp();
  if (atorId) app.atorId = atorId;
  app.render({ force: true });
}

let espera = null;
/** Vários itens mudando juntos redesenham uma vez só. */
function atualizar() {
  if (!app?.rendered) return;
  clearTimeout(espera);
  espera = setTimeout(() => app?.rendered && app.render(), 80);
}

/** As fichas abertas mostram ou escondem o "Abrir a Van". */
function atualizarFichas() {
  for (const a of game.actors) if (a.type === "personagem" && a.sheet?.rendered) a.sheet.render();
}

/* ---- o botão do mestre ---- */

export async function botaoDaVan() {
  if (!game.user.isGM) return;
  if (!pastaDaVan()) return void ui.notifications.warn(L("SemPasta"));
  const e = estadoDaVan();
  const opcao = (nome, valor, atual, titulo, dica) => `<label class="op2-van-config__opcao"><input type="radio" name="${nome}" value="${valor}" ${valor === atual ? "checked" : ""}>
    <span><strong>${esc(titulo)}</strong><small>${esc(dica)}</small></span></label>`;
  const ler = (_ev, botao) => {
    return { modo: botao.form.elements.modo.value };
  };
  const escolha = await DialogV2.wait({
    window: { title: L("Botao"), icon: "fa-solid fa-van-shuttle" },
    classes: ["op2", "op2-dlg", "op2-van-config"],
    position: { width: 520 },
    content: `<p class="op2-ajuda">${esc(L(e.ativa ? "JaAberta" : "ConfigAjuda"))}</p>
      <fieldset><legend>${esc(L("Tempo"))}</legend>
        ${opcao("modo", "calma", e.modo, L("ModoCalma"), L("ModoCalmaDica"))}
        ${opcao("modo", "semTempo", e.modo, L("ModoSemTempo"), L("ModoSemTempoDica", { n: TROCAS_SEM_TEMPO }))}</fieldset>
      <p class="op2-ajuda"><i class="fa-solid fa-tag" aria-hidden="true"></i> ${esc(L("RegraAtual", { regra: textoDaRegra() }))}</p>`,
    buttons: [
      { action: "ok", label: L(e.ativa ? "Atualizar" : "Habilitar"), icon: "fa-solid fa-van-shuttle", default: true, callback: ler },
      ...(e.ativa ? [{ action: "fechar", label: L("Encerrar"), icon: "fa-solid fa-lock", callback: () => "fechar" }] : []),
    ],
    rejectClose: false,
  });
  if (!escolha) return;
  if (escolha === "fechar") {
    await gravar({ ...e, ativa: false });
    return void ui.notifications.info(L("Encerrada"));
  }
  if (!escolha.modo) return;
  // Voltar à van (ou mudar o tempo) recomeça a conta de trocas.
  const recomeca = !e.ativa || e.modo !== escolha.modo;
  await gravar({ ...e, ...escolha, ativa: true, trocas: recomeca ? {} : e.trocas });
  if (recomeca) {
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ alias: L("Titulo") }),
      content: `<div class="op2 op2-card"><header class="op2-card__topo"><span class="op2-tag op2-tag--pequena">${esc(L("Titulo"))}</span></header>
        <p class="op2-card__texto">${esc(L("Habilitada"))} ${esc(L(escolha.modo === "semTempo" ? "ModoSemTempoDica" : "ModoCalmaDica", { n: TROCAS_SEM_TEMPO }))}</p>
        <div class="op2-card__acoes"><button type="button" class="op2-botao op2-botao--pequeno" data-op2-acao="van-abrir"><i class="fa-solid fa-van-shuttle"></i> ${esc(L("Abrir"))}</button></div></div>`,
    });
  }
  paraTodos("op2VanAbrir", {});
  abrirVan();
}

/** Mestre: troca as imagens do estoque pelos arquivos de uma pasta com o mesmo nome do item. */
async function buscarImagens() {
  if (!game.user.isGM) return;
  const pasta = await DialogV2.prompt({
    window: { title: L("Imagens"), icon: "fa-solid fa-images" }, classes: ["op2", "op2-dlg"], position: { width: 520 },
    content: `<p class="op2-ajuda">${esc(L("ImagensAjuda"))}</p><label>${esc(L("ImagensPasta"))}<input type="text" name="pasta" value="${esc(game.settings.get(SYSTEM_ID, "vanImagens"))}"></label>`,
    ok: { label: L("Imagens"), icon: "fa-solid fa-images", callback: (_e, b) => b.form.elements.pasta.value.trim() },
    rejectClose: false,
  });
  if (!pasta) return;
  const Seletor = foundry.applications.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
  let arquivos;
  try { ({ files: arquivos } = await Seletor.browse("data", pasta)); } catch { return void ui.notifications.error(L("ImagensSemPasta", { pasta })); }
  await game.settings.set(SYSTEM_ID, "vanImagens", pasta);
  const itens = estoque().flatMap((c) => c.itens);
  const achados = casarImagens(itens, arquivos);
  if (achados.length) await Item.implementation.updateDocuments(achados.map((a) => ({ _id: a.id, img: a.img })));
  ui.notifications.info(L("ImagensTrocadas", { n: achados.length, total: itens.length }));
  atualizar();
}

export function registrarArsenalDaVan() {
  game.settings.register(SYSTEM_ID, CHAVE, {
    scope: "world", config: false, type: Object, default: {},
    onChange: () => {
      if (!vanAberta() && !game.user.isGM) void app?.close();
      atualizar();
      atualizarFichas();
    },
  });
  game.settings.register(SYSTEM_ID, "vanImagens", { scope: "world", config: false, type: String, default: "" });
  Hooks.on("op2RegraDeCategorias", () => { atualizar(); atualizarFichas(); });
  registrarAcaoDeMestre("op2Van", executar);
  registrarAcaoDeTodos("op2VanAbrir", () => abrirVan());
  registrarAcaoDeTodos("op2VanAtualizar", atualizar);
  registrarAcaoDeChat("van-abrir", () => abrirVan(), { semAtor: true });
  for (const g of ["createItem", "updateItem", "deleteItem"]) Hooks.on(g, atualizar);
}
