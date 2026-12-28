/**
 * Arsenal da Van (Gamma): o mestre habilita, a janela abre para a mesa e cada agente pega
 * e devolve itens com as contas à vista (espaços, preço, trocas). O estoque é a pasta de
 * itens "Arsenal da Van" do mundo; o estado vive num setting, e quem escreve é o mestre.
 *
 * Pegar e devolver montam um rascunho por agente (`planos`), que todos veem e que já
 * reserva a peça única. O inventário só muda ao confirmar. As trocas não têm contador:
 * são os itens pegos nesta visita que ainda estão com o agente, mais o rascunho.
 */
import { SYSTEM_ID } from "../config.mjs";
import { lerConfig } from "../settings/register.mjs";
import {
  FILTROS_DA_VAN, RIQUEZAS, ROMANO, TROCAS_SEM_TEMPO, casarImagens, comRascunho, contagemPorPreco, filtrosLigados,
  impedeConfirmar, nivelDoMedidor, ordenarAgentes, passaNosFiltros, podePegar, semAcento, tabelasDeArmas,
} from "./arsenal-van-regras.mjs";
import { temPapel, valendo, MAX_VESTIDOS } from "./itens-regras.mjs";
import { pecasDeVestir, vestuarioDemais } from "./equipar-regras.mjs";
import { abrirEquipar, botaoDeEquipar } from "./equipar.mjs";
import { comoMestre, paraTodos, registrarAcaoDeMestre, registrarAcaoDeTodos } from "../ui/socket.mjs";
import { registrarAcaoDeChat } from "../ui/chat.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;
const CHAVE = "arsenalVan";
const L = (k, d) => (d ? game.i18n.format(`OP2.Van.${k}`, d) : game.i18n.localize(`OP2.Van.${k}`));
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const VAZIO = () => ({ ativa: false, modo: "calma", visita: "", planos: {} });
const GRUPO = "grupo";

/** A regra da mesa (configurações do sistema): as categorias contam, e com que riqueza. */
const regraDaMesa = () => ({ regra: lerConfig("contarCategorias") ? "riqueza" : "carga", riqueza: lerConfig("nivelAquisicao") });
const textoDaRegra = () => {
  const { regra, riqueza } = regraDaMesa();
  return regra === "riqueza" ? L("RiquezaAtual", { nome: L(`Riqueza.${riqueza}`) }) : L("SoCarga");
};
export const estadoDaVan = () => ({ ...VAZIO(), ...(game.settings.get(SYSTEM_ID, CHAVE) ?? {}), ...regraDaMesa() });
export const vanAberta = () => { try { return estadoDaVan().ativa; } catch { return false; } };
const gravar = ({ ativa, modo, visita, planos }) => game.settings.set(SYSTEM_ID, CHAVE, { ativa, modo, visita, planos });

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

/** Os itens do ator que vieram deste da van (pela marca ou, se arrastados à mão, pelo nome). */
const doMesmo = (ator, origem) => ator.items.filter((i) => i.getFlag(SYSTEM_ID, "van") === origem.id
  || (!i.getFlag(SYSTEM_ID, "van") && i.type === origem.type && semAcento(i.name) === semAcento(origem.name) && !i.system.temporario));
const agentes = () => game.actors.filter((a) => a.type === "personagem" && a.hasPlayerOwner);
const quantos = (item) => item.system.quantidade ?? 1;
/** O que se leva da van ou para ela: equipamento e ferramenta de verdade, com ao menos um. */
const levados = (ator) => ator.items.filter((i) => ["equipamento", "ferramenta"].includes(i.type) && !i.system.temporario && quantos(i) > 0);

/** O card de quem confirmou: o que entrou, o que saiu e o que ficou, com a quantidade. */
async function avisarTroca(ator, { entrou, saiu, manteve, aviso }) {
  const bloco = (chave, lista) => `<p class="op2-card__texto"><strong>${esc(L(chave))}</strong> ${
    lista.length ? lista.map((l) => `${esc(l.nome)} ×${l.n}`).join(", ") : esc(L("ChatNada"))}</p>`;
  await ChatMessage.create({
    speaker: { alias: L("Titulo") },
    content: `<div class="op2 op2-card"><header class="op2-card__topo"><span class="op2-tag op2-tag--pequena">${esc(L("Titulo"))}</span></header>
      <p class="op2-card__texto">${esc(L("ChatConfirmou", { nome: ator.name }))}</p>
      ${bloco("ChatEntrou", entrou)}${bloco("ChatSaiu", saiu)}${bloco("ChatManteve", manteve)}
      ${entrou.length ? `<p class="op2-prontidao-nota">${esc(L("ChatEquipe"))}</p>` : ""}${aviso ? `<p class="op2-van-card__aviso">${esc(aviso)}</p>` : ""}</div>`,
  });
}

/* ---- rascunho ---- */

const planoDe = (e, atorId) => ({ pegar: {}, devolver: {}, ...(e.planos?.[atorId] ?? {}) });
/** Quantas unidades deste item o agente pegou nesta visita à van. */
function daVisita(item, e) {
  if (!item.getFlag(SYSTEM_ID, "van") || (item.getFlag(SYSTEM_ID, "visita") ?? "") !== (e.visita ?? "")) return 0;
  return Math.min(quantos(item), item.getFlag(SYSTEM_ID, "pegos") ?? quantos(item));
}

/** Quantas peças de vestir o agente leva depois do rascunho (só duas dão benefício). */
const roupasCom = (ator, c) => pecasDeVestir(ator.items)
  + c.pegar.filter(({ item }) => item.system.vestuario).reduce((t, { n }) => t + n, 0)
  - c.devolver.filter(({ item }) => item.system.vestuario).reduce((t, { n }) => t + n, 0);
const avisoDeRoupa = (n) => (vestuarioDemais(n) ? L("RoupaDemais", { n, max: MAX_VESTIDOS }) : "");

/** As contas do agente já com o rascunho, e as linhas dele. */
function contaDe(ator, e) {
  const plano = planoDe(e, ator.id);
  const devolver = Object.entries(plano.devolver).map(([id, n]) => ({ item: ator.items.get(id), n }))
    .filter((d) => d.item).map((d) => ({ ...d, n: Math.min(d.n, quantos(d.item)) }));
  const pegar = Object.entries(plano.pegar).map(([id, n]) => ({ item: game.items.get(id), n })).filter((p) => p.item);
  const linha = ({ item, n }, cargaExtra) => ({ espacos: item.system.espacos ?? 0, preco: item.system.preco ?? 0, n, cargaExtra });
  const conta = comRascunho({
    usados: ator.system.carga.usados, limite: ator.system.carga.limite, precos: precosDe(ator),
    trocas: levados(ator).reduce((t, i) => t + daVisita(i, e), 0),
  }, {
    devolver: devolver.map((d) => ({
      ...linha(d, d.n >= quantos(d.item) && valendo(d.item, ator.items) ? d.item.system.cargaExtra ?? 0 : 0), daVisita: daVisita(d.item, e),
    })),
    // O que se pega vai guardado: a mochila só dá espaço depois de vestida.
    pegar: pegar.map((p) => linha(p, 0)),
  });
  return { ...conta, pegar, devolver, pendentes: [...pegar, ...devolver].reduce((t, x) => t + x.n, 0) };
}

/** Quantos deste item da van o agente tem, contando o rascunho. */
function quantosCom(ator, origem, e) {
  const plano = planoDe(e, ator.id);
  return doMesmo(ator, origem).reduce((t, i) => t + quantos(i) - Math.min(quantos(i), plano.devolver[i.id] ?? 0), 0) + (plano.pegar[origem.id] ?? 0);
}

/** Os preços de tudo o que o ator leva, um por unidade. */
const precosDe = (ator) => [...ator.items].flatMap((i) => (i.type === "equipamento" && i.system.preco > 0
  ? Array(Math.max(0, i.system.quantidade ?? 1)).fill(i.system.preco) : []));

const medidor = (rotulo, usados, max, icone, dica = "") => ({
  rotulo, usados, usadosTexto: String(usados).replace(".", ","), max: max === Infinity ? "∞" : max, icone, dica, nivel: nivelDoMedidor(usados, max),
  porcento: max === Infinity ? 0 : Math.min(100, Math.round((usados / Math.max(1, max)) * 100)),
});

/** Os itens de cada categoria contra as vagas da riqueza; vazio quando a mesa não conta. */
export function medidoresDeCategoria(ator, precos = precosDe(ator)) {
  const { regra, riqueza } = regraDaMesa();
  if (regra !== "riqueza") return [];
  return contagemPorPreco(precos, riqueza)
    .map((p) => medidor(L("PrecoN", { romano: p.romano }), p.usados, p.max, "fa-tag", L("PrecoDica")));
}

function situacao(ator, origem, e, conta = contaDe(ator, e)) {
  const outro = ehUnico(origem) ? agentes().find((a) => quantosCom(a, origem, e) > 0) : null;
  return { ...podePegar({
    preco: origem.system.preco ?? 0, espacos: origem.system.espacos ?? 0, cargaExtra: origem.system.cargaExtra ?? 0,
    precos: conta.precos, usados: conta.usados, limite: conta.limite, modo: e.modo, trocas: conta.trocas,
    regra: e.regra, riqueza: e.riqueza, comOutro: Boolean(outro),
  }), outro };
}

const textoDoMotivo = (motivo, { outro, origem, e }) => (motivo ? L(`Motivo.${motivo}`, {
  nome: outro?.name ?? "", romano: ROMANO[origem.system.preco ?? 0], riqueza: L(`Riqueza.${e.riqueza}`), n: TROCAS_SEM_TEMPO,
}) : "");

/* ---- operações do mestre ---- */

/** Soma `n` numa linha do rascunho; a linha que zera some, e o rascunho vazio também. */
function mudarPlano(e, atorId, tipo, id, n) {
  const plano = foundry.utils.deepClone(planoDe(e, atorId));
  plano[tipo][id] = (plano[tipo][id] ?? 0) + n;
  if (plano[tipo][id] <= 0) delete plano[tipo][id];
  const planos = { ...e.planos, [atorId]: plano };
  if (!Object.keys(plano.pegar).length && !Object.keys(plano.devolver).length) delete planos[atorId];
  return gravar({ ...e, planos });
}

/**
 * Passa o rascunho para o inventário: primeiro o que volta para a van, depois o que sai
 * dela. Tudo entra guardado (equipar é escolha de quem joga) e de uma vez só.
 */
async function efetivar(ator, e, { pegar, devolver }) {
  const marca = (item) => item.flags?.[SYSTEM_ID] ?? {};
  for (const { item, n } of devolver) {
    if (quantos(item) > n) {
      await item.update({ "system.quantidade": quantos(item) - n, [`flags.${SYSTEM_ID}.pegos`]: Math.max(0, daVisita(item, e) - n) });
    } else await item.delete();
  }
  const novos = [];
  for (const { item: origem, n } of pegar) {
    const s = origem.system;
    // Munição e remédio empilham; arma e peça de vestir são sempre uma nova linha.
    const empilha = origem.type === "equipamento" && !s.arma && !s.vestuario;
    const igual = empilha ? doMesmo(ator, origem)[0] : null;
    if (igual) {
      await igual.update({ "system.quantidade": quantos(igual) + n,
        [`flags.${SYSTEM_ID}`]: { van: origem.id, visita: e.visita ?? "", pegos: daVisita(igual, e) + n } });
      continue;
    }
    for (let i = 0; i < (empilha ? 1 : n); i += 1) {
      const dados = origem.toObject();
      delete dados._id;
      delete dados.folder;
      delete dados.ownership;
      dados.flags = { ...(dados.flags ?? {}), [SYSTEM_ID]: { ...marca(dados), van: origem.id, visita: e.visita ?? "", pegos: empilha ? n : 1 } };
      if (origem.type === "equipamento") {
        dados.system.quantidade = empilha ? n : 1;
        dados.system.vestidoEm = 0;
      }
      dados.system.equipado = false;
      dados.system.mao = "";
      novos.push(dados);
    }
  }
  if (novos.length) await ator.createEmbeddedDocuments("Item", novos);
}

const OPS = {
  async pegar(e, { atorId, itemId }) {
    const ator = game.actors.get(atorId);
    const origem = game.items.get(itemId);
    if (!ator || !origem) return;
    // Estava de saída para a van: pegar de novo só cancela a devolução.
    const plano = planoDe(e, atorId);
    const voltando = doMesmo(ator, origem).find((i) => plano.devolver[i.id]);
    if (voltando) return mudarPlano(e, atorId, "devolver", voltando.id, -1);
    if (!situacao(ator, origem, e).motivo) await mudarPlano(e, atorId, "pegar", itemId, 1);
  },
  async devolver(e, { atorId, itemId }) {
    const item = game.actors.get(atorId)?.items.get(itemId);
    if (item && (planoDe(e, atorId).devolver[itemId] ?? 0) < quantos(item)) await mudarPlano(e, atorId, "devolver", itemId, 1);
  },
  async desfazer(e, { atorId, itemId, tipo }) {
    if (["pegar", "devolver"].includes(tipo) && planoDe(e, atorId)[tipo][itemId]) await mudarPlano(e, atorId, tipo, itemId, -1);
  },
  async descartar(e, { atorId }) {
    const planos = { ...e.planos };
    delete planos[atorId];
    await gravar({ ...e, planos });
  },
  async confirmar(e, { atorId }) {
    const ator = game.actors.get(atorId);
    if (!ator) return;
    const conta = contaDe(ator, e);
    if (!conta.pendentes || impedeConfirmar(conta, e)) return;
    // O que saiu some do inventário ao efetivar: nomes e quantidades são lidos antes.
    const linhas = (lista) => lista.map(({ item, n }) => ({ nome: item.name, n }));
    const saiu = new Map(conta.devolver.map(({ item, n }) => [item.id, n]));
    const resumo = {
      entrou: linhas(conta.pegar), saiu: linhas(conta.devolver),
      manteve: linhas(levados(ator).map((item) => ({ item, n: quantos(item) - (saiu.get(item.id) ?? 0) })).filter((l) => l.n > 0)),
    };
    resumo.aviso = avisoDeRoupa(roupasCom(ator, conta));
    // O rascunho sai antes de os itens entrarem: um pedido repetido já encontra a lista vazia.
    await OPS.descartar(e, { atorId });
    await efetivar(ator, e, conta);
    await avisarTroca(ator, resumo);
  },
};
// Um de cada vez: dois jogadores não levam a mesma peça única.
let fila = Promise.resolve();
function executar({ op, ...dados }) {
  fila = fila.then(() => { const e = estadoDaVan(); return e.ativa ? OPS[op]?.(e, dados) : null; })
    .catch((erro) => console.error("OP2 | arsenal da van", erro))
    // Mesmo recusado, todos redesenham: o botão clicado volta a funcionar.
    .then(() => { paraTodos("op2VanAtualizar", {}); atualizar(); });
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

/** Item exigido por um teste (gazua, maleta…) aparece no filtro da perícia dele. */
const PERICIAS_DO_PAPEL = [["gazua", "crime"], ["maleta", "medicina"], ["decodificador", "tecnologia"], ["estojo", "enganacao"]];

const porNomeDoItem = (a, b) => a.name.localeCompare(b.name, "pt-BR");
const ORDENS = {
  nome: porNomeDoItem,
  categoria: (a, b) => (a.system.preco ?? 0) - (b.system.preco ?? 0) || porNomeDoItem(a, b),
  espaco: (a, b) => (a.system.espacos ?? 0) - (b.system.espacos ?? 0) || porNomeDoItem(a, b),
  dano: (a, b) => (b.system.danoBonus ?? 0) - (a.system.danoBonus ?? 0) || porNomeDoItem(a, b),
};

/** As habilidades da arma como o livro escreve: "Disparo (6)", "Fogo"… com a regra na dica. */
const habilidadesDe = (item) => (item.system.arma ? [...(item.system.propriedades ?? [])] : []).map((p) => ({
  nome: `${game.i18n.localize(`OP2.PropriedadeArma.${p}.nome`)}${p === "disparo" && item.system.cargas?.max ? ` (${item.system.cargas.max})` : ""}`,
  dica: game.i18n.localize(`OP2.PropriedadeArma.${p}.texto`),
}));

class VanApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "op2-van",
    classes: ["op2", "op2-van"],
    window: { title: "OP2.Van.Titulo", icon: "fa-solid fa-van-shuttle", resizable: true },
    position: { width: 1040, height: 800 },
    actions: {
      agente: VanApp.#agente, pasta: VanApp.#pasta, filtro: VanApp.#filtro, limpar: VanApp.#limpar, pegar: VanApp.#pegar, devolver: VanApp.#pedir, desfazer: VanApp.#pedir,
      confirmar: VanApp.#pedir, descartar: VanApp.#pedir,
      equipar: VanApp.#equipar,
      ver: VanApp.#ver, configurar: () => botaoDaVan(), imagens: () => buscarImagens(),
    },
  };

  static PARTS = { corpo: { template: `systems/${SYSTEM_ID}/templates/cena/arsenal-van.hbs`, scrollable: [".op2-van__lista", ".op2-van__mochila"] } };

  atorId = null;
  filtros = FILTROS_DA_VAN();
  ordem = "nome";
  /** O resumo de cada item para os filtros, por id. */
  dados = new Map();

  async _prepareContext() {
    const e = estadoDaVan();
    const todos = ordenarAgentes(agentes(), game.user.character?.id);
    if (this.atorId !== GRUPO && !todos.some((a) => a.id === this.atorId)) {
      this.atorId = (todos.find((a) => a.id === game.user.character?.id) ?? (game.user.isGM ? null : todos.find((a) => a.isOwner)))?.id ?? GRUPO;
    }
    const grupo = this.atorId === GRUPO;
    const contas = new Map(todos.map((a) => [a.id, contaDe(a, e)]));
    const ator = todos.find((a) => a.id === this.atorId) ?? null;
    const c = ator ? contas.get(ator.id) : null;
    const meu = Boolean(ator?.isOwner);
    const medidores = [];
    if (ator) {
      medidores.push({
        ...medidor(L("Espacos"), c.usados, c.limite, "fa-box-open", L("EspacosDica", { limite: c.limite, maximo: c.maximo })),
        aviso: c.acima ? L("Lento") : "",
      });
      medidores.push(...medidoresDeCategoria(ator, c.precos));
      if (e.modo === "semTempo") medidores.push(medidor(L("Trocas"), c.trocas, TROCAS_SEM_TEMPO, "fa-stopwatch", L("TrocasDica", { n: TROCAS_SEM_TEMPO })));
    }
    const categorias = estoque();
    if (this.filtros.pasta && !categorias.some((c) => c.id === this.filtros.pasta)) this.filtros.pasta = "";
    this.dados = new Map();
    const roupas = ator ? roupasCom(ator, c) : 0;
    const montar = (item, pasta) => {
      const s = ator ? situacao(ator, item, e, c) : { motivo: "" };
      const nosso = ator ? quantosCom(ator, item, e) : 0;
      const sis = item.system;
      const dano = sis.arma && sis.danoTipo ? sis.danoTipo : "";
      this.dados.set(item.id, {
        busca: semAcento(`${item.name} ${resumo(item)} ${pasta.nome} ${habilidadesDe(item).map((h) => h.nome).join(" ")}`), pasta: pasta.id,
        bloqueado: Boolean(s.motivo), lento: Boolean(s.lento), comigo: Boolean(nosso), preco: sis.preco ?? 0, espacos: sis.espacos ?? 0,
        danos: [dano, sis.armadura ? sis.armaduraTipo : ""].filter(Boolean),
        pericias: [sis.bonusPericia?.pericia, sis.dadoPericia?.pericia, ...(PERICIAS_DO_PAPEL.filter(([papel]) => temPapel(item, papel)).map(([, p]) => p))].filter(Boolean),
      });
      return {
        id: item.id, nome: item.name, img: item.img, resumo: resumo(item),
        preco: sis.preco ? L("PrecoN", { romano: ROMANO[sis.preco] }) : "", romano: ROMANO[sis.preco ?? 0],
        espacos: espacos(sis.espacos ?? 0), losangos: "◆".repeat(Math.floor(sis.espacos ?? 0)) + ((sis.espacos ?? 0) % 1 ? "½" : ""),
        dano: dano ? `RA${sis.danoBonus ? `${sis.danoBonus > 0 ? "+" : ""}${sis.danoBonus}` : ""}` : "", danoTipo: dano ? game.i18n.localize(`OP2.TipoDano.${dano}`) : "",
        efeito: sis.aoAcertar?.condicao ? game.i18n.localize(`OP2.Condicao.${sis.aoAcertar.condicao}`) : "",
        habilidades: habilidadesDe(item),
        unico: ehUnico(item), comigo: nosso ? L("Comigo", { n: nosso }) : "",
        comOutro: s.outro && s.outro.id !== ator?.id ? L("ComOutro", { nome: s.outro.name }) : "",
        bloqueado: Boolean(s.motivo), motivo: textoDoMotivo(s.motivo, { outro: s.outro, origem: item, e }),
        lento: Boolean(s.lento),
        roupaAMais: ator && sis.vestuario && roupas >= MAX_VESTIDOS ? L("RoupaAMais", { max: MAX_VESTIDOS }) : "",
      };
    };
    const ordem = ORDENS[this.ordem] ?? ORDENS.nome;
    const total = categorias.reduce((t, p) => t + p.itens.length, 0);
    const donosDe = (item) => todos.map((a) => ({ nome: a.name, img: a.prototypeToken?.texture?.src || a.img, n: quantosCom(a, item, e), pendente: planoDe(e, a.id).pegar[item.id] > 0 })).filter((d) => d.n > 0);
    const comGrupo = grupo ? this.#comOGrupo(categorias, todos, { donosDe, montar, ordem, e }) : [];
    const grupos = categorias.map((c) => {
      // Na visão do grupo, esta lista é o que ficou na van: ninguém pegou.
      const itens = [...c.itens].filter((i) => !grupo || !donosDe(i).length).sort(ordem);
      const armas = itens.filter((i) => i.system.arma);
      const outros = itens.filter((i) => !i.system.arma);
      return {
        nome: c.nome,
        itens: outros.map((i) => montar(i, c)),
        classes: tabelasDeArmas(armas).map((classe) => ({
          nome: L(classe.treino ? `Treino.${classe.treino}` : "Treino.outras"),
          tabelas: classe.tabelas.map((t) => ({
            distancia: t.distancia, proposito: L(t.distancia ? "ADistancia" : "CorpoACorpo"), maos: t.maos ? L(`Maos${t.maos}`) : "",
            itens: t.itens.map((i) => montar(i, c)),
          })),
        })),
      };
    });
    const linhaDaMochila = (i, n, extra = {}) => ({
      id: i.id, nome: i.name, img: i.img, q: n > 1 ? `×${n}` : "",
      meta: [i.system.preco ? L("PrecoN", { romano: ROMANO[i.system.preco] }) : "", espacos((i.system.espacos ?? 0) * n)].filter(Boolean).join(" · "), ...extra,
    });
    const impede = c?.pendentes ? impedeConfirmar(c, e) : "";
    return {
      e, gm: game.user.isGM, ator, meu, medidores, grupo, comGrupo,
      acabou: Boolean(c) && e.modo === "semTempo" && c.trocas >= TROCAS_SEM_TEMPO,
      nTrocas: TROCAS_SEM_TEMPO,
      pendentes: c?.pendentes ?? 0, impede: impede ? L(`Impede.${impede}`, { n: TROCAS_SEM_TEMPO }) : "",
      rascunho: c ? [
        ...c.pegar.map(({ item, n }) => linhaDaMochila(item, n, { tipo: "pegar" })),
        ...c.devolver.map(({ item, n }) => linhaDaMochila(item, n, { tipo: "devolver", volta: true })),
      ] : [],
      semPasta: !categorias.length,
      modo: L(e.modo === "semTempo" ? "ModoSemTempo" : "ModoCalma"),
      modoDica: L(e.modo === "semTempo" ? "ModoSemTempoDica" : "ModoCalmaDica", { n: TROCAS_SEM_TEMPO }),
      semTempo: e.modo === "semTempo",
      riqueza: textoDaRegra(),
      agentes: todos.map((a) => {
        const { usados, limite, pendentes } = contas.get(a.id);
        return {
          id: a.id, nome: a.name, img: a.prototypeToken?.texture?.src || a.img, atual: a.id === this.atorId, pendentes,
          carga: `${String(usados).replace(".", ",")}/${limite}`, nivel: nivelDoMedidor(usados, limite),
        };
      }),
      abas: [{ id: "", nome: L("Tudo"), n: total }, ...categorias.map((c) => ({ id: c.id, nome: c.nome.replace(/\s*\(.*\)$/, ""), n: c.itens.length }))],
      filtros: this.#opcoesDeFiltro(),
      categorias: grupos,
      mochila: ator ? levados(ator).map((i) => ({ i, n: quantos(i) - (c.devolver.find((d) => d.item === i)?.n ?? 0) })).filter((x) => x.n > 0)
        .sort((x, y) => x.i.name.localeCompare(y.i.name, "pt-BR")).map(({ i, n }) => linhaDaMochila(i, n, { equipar: botaoDeEquipar(i, ator.items) })) : [],
      roupas: ator ? { aviso: avisoDeRoupa(roupas) } : null,
    };
  }

  /** Tudo o que está com o grupo, nas categorias da van; o que não veio dela fica em "Outros". */
  #comOGrupo(categorias, todos, { donosDe, montar, ordem, e }) {
    const cartao = (item, pasta, donos) => ({ ...montar(item, pasta), donos: donos.map((d) => ({ ...d, q: d.n > 1 ? `×${d.n}` : "" })) });
    const daVan = categorias.flatMap((c) => c.itens);
    const grupos = categorias.map((c) => ({ nome: c.nome, itens: [...c.itens].sort(ordem).map((i) => ({ i, donos: donosDe(i) })).filter((x) => x.donos.length).map((x) => cartao(x.i, c, x.donos)) }));
    const conhecidos = new Set(todos.flatMap((a) => daVan.flatMap((o) => doMesmo(a, o).map((i) => i.uuid))));
    const soltos = todos.flatMap((a) => levados(a).filter((i) => !conhecidos.has(i.uuid)).map((i) => {
      const n = quantos(i) - (planoDe(e, a.id).devolver[i.id] ?? 0);
      return n > 0 ? cartao(i, { id: "", nome: L("Outros") }, [{ nome: a.name, img: a.prototypeToken?.texture?.src || a.img, n }]) : null;
    })).filter(Boolean);
    return [...grupos, { nome: L("ForaDaVan"), itens: soltos }].filter((g) => g.itens.length);
  }

  /** Só o que existe na van vira opção: categorias, danos e perícias que algum item tem. */
  #opcoesDeFiltro() {
    const d = [...this.dados.values()];
    const unicos = (v) => [...new Set(v)];
    const porNome = (a, b) => a.r.localeCompare(b.r, "pt-BR");
    return {
      busca: this.filtros.busca,
      categorias: unicos(d.map((x) => x.preco)).filter(Boolean).sort((a, b) => a - b).map((v) => ({ v, r: ROMANO[v], dica: L("PrecoN", { romano: ROMANO[v] }) })),
      espacos: ["ate", "um", "dois"].map((v) => ({ v, r: L(`Faixa.${v}`) })),
      danos: unicos(d.flatMap((x) => x.danos)).map((v) => ({ v, r: game.i18n.localize(`OP2.TipoDano.${v}`), sel: v === this.filtros.dano })).sort(porNome),
      pericias: unicos(d.flatMap((x) => x.pericias)).map((v) => ({ v, r: game.i18n.localize(`OP2.Pericia.${v}`), sel: v === this.filtros.pericia })).sort(porNome),
      ordens: Object.keys(ORDENS).map((v) => ({ v, r: L(`Ordem.${v}`), sel: v === this.ordem })),
    };
  }

  _onRender(contexto, opcoes) {
    super._onRender(contexto, opcoes);
    const raiz = this.element;
    raiz.querySelector("input[name=busca]")?.addEventListener("input", (ev) => { this.filtros.busca = ev.target.value; this.#filtrar(); });
    for (const nome of ["dano", "pericia"]) {
      raiz.querySelector(`select[name=${nome}]`)?.addEventListener("change", (ev) => { this.filtros[nome] = ev.target.value; this.#filtrar(); });
    }
    raiz.querySelector("select[name=ordem]")?.addEventListener("change", (ev) => { this.ordem = ev.target.value; this.render(); });
    this.#filtrar();
  }

  /** Esconde o que não passa, sem redesenhar: a busca não perde o foco e a lista não pula. */
  #filtrar() {
    const f = this.filtros;
    const raiz = this.element;
    let visiveis = 0;
    for (const el of raiz.querySelectorAll("[data-item]")) {
      const passa = passaNosFiltros(this.dados.get(el.dataset.item), f);
      el.hidden = !passa;
      visiveis += Number(passa);
    }
    // De dentro para fora: tabela, classe e grupo somem quando ficam vazios.
    for (const el of raiz.querySelectorAll("[data-grupo]")) el.hidden = !el.querySelector("[data-item]:not([hidden])");
    for (const b of raiz.querySelectorAll("[data-action=pasta]")) b.setAttribute("aria-pressed", String(b.dataset.id === f.pasta));
    for (const b of raiz.querySelectorAll("[data-action=filtro]")) {
      const v = f[b.dataset.campo];
      b.setAttribute("aria-pressed", String(Array.isArray(v) ? v.map(String).includes(b.dataset.valor) : Boolean(v)));
    }
    const n = filtrosLigados(f);
    raiz.querySelector("[data-contagem]").textContent = L("Mostrando", { n: visiveis, total: this.dados.size });
    raiz.querySelector("[data-action=limpar]").hidden = !n;
    raiz.querySelector("[data-nada]").hidden = visiveis > 0 || !this.dados.size;
  }

  static #pasta(_e, alvo) { this.filtros.pasta = alvo.dataset.id; this.#filtrar(); }
  static #filtro(_e, alvo) {
    const { campo, valor } = alvo.dataset;
    const f = this.filtros;
    if (Array.isArray(f[campo])) {
      const v = campo === "categorias" ? Number(valor) : valor;
      f[campo] = f[campo].includes(v) ? f[campo].filter((x) => x !== v) : [...f[campo], v];
    } else f[campo] = !f[campo];
    this.#filtrar();
  }
  static #limpar() {
    this.filtros = { ...FILTROS_DA_VAN(), pasta: this.filtros.pasta };
    this.render();
  }

  static #agente(_e, alvo) {
    this.atorId = alvo.dataset.id;
    // Na visão do grupo não há "posso pegar" nem "já peguei".
    if (this.atorId === GRUPO) Object.assign(this.filtros, { posso: false, leve: false, comigo: false });
    this.render();
  }
  static #ver(_e, alvo) {
    const { id } = alvo.dataset;
    (game.items.get(id) ?? agentes().map((a) => a.items.get(id)).find(Boolean))?.sheet.render(true);
  }

  static async #pegar(_e, alvo) {
    const ator = game.actors.get(this.atorId);
    if (!ator?.isOwner) return;
    const item = game.items.get(alvo.dataset.id);
    const e = estadoDaVan();
    const s = situacao(ator, item, e);
    if (s.motivo) return void ui.notifications.warn(textoDoMotivo(s.motivo, { outro: s.outro, origem: item, e }));
    if (s.lento && !contaDe(ator, e).acima && !(await DialogV2.confirm({
      window: { title: item.name, icon: "fa-solid fa-weight-hanging" }, classes: ["op2", "op2-dlg"], rejectClose: false,
      content: `<p>${esc(L("PerguntaLento", { nome: ator.name, limite: contaDe(ator, e).limite }))}</p>`,
    }))) return;
    // Levar é livre; o aviso é que só duas peças vestidas dão benefício (p. 84).
    const roupas = item.system.vestuario ? roupasCom(ator, contaDe(ator, e)) + 1 : 0;
    if (vestuarioDemais(roupas)) ui.notifications.warn(avisoDeRoupa(roupas));
    alvo.disabled = true;
    await comoMestre("op2Van", { op: "pegar", atorId: ator.id, itemId: item.id });
  }

  /** Equipar ou guardar dali mesmo: o que já está com o agente. */
  static async #equipar(ev, alvo) {
    const ator = game.actors.get(this.atorId);
    const item = ator?.items.get(alvo.dataset.id);
    if (item) await abrirEquipar(ator, item, ev);
  }

  /** Devolver, desfazer, confirmar e descartar: o mestre executa, e a janela redesenha para todos. */
  static async #pedir(_e, alvo) {
    const ator = game.actors.get(this.atorId);
    if (!ator?.isOwner) return;
    const { action: op, id: itemId, tipo } = alvo.dataset;
    alvo.disabled = true;
    await comoMestre("op2Van", { op, atorId: ator.id, itemId, tipo });
  }

  /** O jogador fechou com itens escolhidos e não confirmados: avisa, sem segurar. */
  _onClose(opcoes) {
    super._onClose(opcoes);
    if (game.user.isGM || !vanAberta()) return;
    const e = estadoDaVan();
    const n = agentes().filter((a) => a.isOwner).reduce((t, a) => t + contaDe(a, e).pendentes, 0);
    if (n) ui.notifications.warn(L("FaltaConfirmar", { n }));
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
  const ler = (_ev, botao) => ({ modo: botao.form.elements.modo.value, nivel: botao.form.elements.nivel.value });
  const nivelAtual = e.regra === "riqueza" ? e.riqueza : "";
  const vagas = (r) => RIQUEZAS[r].map((n, i) => `${n === Infinity ? "∞" : n} × ${ROMANO[i + 1]}`).join("  ·  ");
  const escolha = await DialogV2.wait({
    window: { title: L("Botao"), icon: "fa-solid fa-van-shuttle" },
    classes: ["op2", "op2-dlg", "op2-van-config"],
    position: { width: 520 },
    content: `<p class="op2-ajuda">${esc(L(e.ativa ? "JaAberta" : "ConfigAjuda"))}</p>
      <fieldset><legend>${esc(L("Tempo"))}</legend>
        ${opcao("modo", "calma", e.modo, L("ModoCalma"), L("ModoCalmaDica"))}
        ${opcao("modo", "semTempo", e.modo, L("ModoSemTempo"), L("ModoSemTempoDica", { n: TROCAS_SEM_TEMPO }))}</fieldset>
      <fieldset><legend>${esc(L("Nivel"))}</legend>
        <select name="nivel"><option value="" data-vagas="${esc(L("NivelSemLimiteDica"))}">${esc(L("NivelSemLimite"))}</option>
          ${Object.keys(RIQUEZAS).map((r) => `<option value="${r}" data-vagas="${esc(vagas(r))}" ${r === nivelAtual ? "selected" : ""}>${esc(L(`Riqueza.${r}`))}</option>`).join("")}</select>
        <p class="op2-ajuda" data-vagas-texto></p></fieldset>`,
    render: (_ev, dialogo) => {
      const raiz = dialogo.element ?? dialogo;
      const nivel = raiz.querySelector("select[name=nivel]");
      const mostrar = () => { raiz.querySelector("[data-vagas-texto]").textContent = nivel.selectedOptions[0].dataset.vagas; };
      nivel.addEventListener("change", mostrar);
      mostrar();
    },
    buttons: [
      { action: "ok", label: L(e.ativa ? "Atualizar" : "Habilitar"), icon: "fa-solid fa-van-shuttle", default: true, callback: ler },
      ...(e.ativa ? [{ action: "fechar", label: L("Encerrar"), icon: "fa-solid fa-lock", callback: () => "fechar" }] : []),
    ],
    rejectClose: false,
  });
  if (!escolha) return;
  if (escolha === "fechar") {
    if (!(await resolverPendentes())) return;
    await gravar({ ...estadoDaVan(), ativa: false, planos: {} });
    await ChatMessage.create({
      speaker: { alias: L("Titulo") },
      content: `<div class="op2 op2-card"><header class="op2-card__topo"><span class="op2-tag op2-tag--pequena">${esc(L("Titulo"))}</span></header>
        <p class="op2-card__texto">${esc(L("ChatFechou"))}</p></div>`,
    });
    return void ui.notifications.info(L("Encerrada"));
  }
  if (!escolha.modo) return;
  // Voltar à van (ou mudar o tempo) é outra visita: a conta de trocas recomeça.
  const recomeca = !e.ativa || e.modo !== escolha.modo;
  if (escolha.nivel) await game.settings.set(SYSTEM_ID, "nivelAquisicao", escolha.nivel);
  await game.settings.set(SYSTEM_ID, "contarCategorias", Boolean(escolha.nivel));
  await gravar({ ...e, modo: escolha.modo, ativa: true,
    visita: recomeca ? foundry.utils.randomID() : e.visita, planos: e.ativa ? estadoDaVan().planos : {} });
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

/** Ao fechar a van com rascunhos em aberto, o mestre decide. Devolve false se ele desistiu. */
async function resolverPendentes() {
  const e = estadoDaVan();
  const pendentes = agentes().map((a) => ({ a, c: contaDe(a, e) })).filter((x) => x.c.pendentes);
  if (!pendentes.length) return true;
  const escolha = await DialogV2.wait({
    window: { title: L("Encerrar"), icon: "fa-solid fa-lock" }, classes: ["op2", "op2-dlg"], position: { width: 480 }, rejectClose: false,
    content: `<p>${esc(L("PendentesPergunta"))}</p><ul>${pendentes.map(({ a, c }) => `<li>${esc(L("PendentesLinha", { nome: a.name, n: c.pendentes }))}</li>`).join("")}</ul>`,
    buttons: [
      { action: "confirmar", label: L("PendentesConfirmar"), icon: "fa-solid fa-check", default: true },
      { action: "descartar", label: L("PendentesDescartar"), icon: "fa-solid fa-rotate-left" },
    ],
  });
  if (!escolha) return false;
  if (escolha === "confirmar") for (const { a } of pendentes) await executar({ op: "confirmar", atorId: a.id });
  return true;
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
  // O que os agentes já pegaram muda junto.
  for (const ator of agentes()) {
    const mudar = achados.flatMap((a) => doMesmo(ator, itens.find((i) => i.id === a.id)).map((i) => ({ _id: i.id, img: a.img })));
    if (mudar.length) await ator.updateEmbeddedDocuments("Item", mudar);
  }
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
