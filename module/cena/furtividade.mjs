/**
 * Cena de furtividade (Contos da Vigília, p. 55–56): painel compartilhado com os
 * dados de esconderijo de cada personagem, fase dos personagens e fase das
 * criaturas, tabela de ações das criaturas, vinheta na tela e as animações de
 * dado perdido e de personagem encontrado.
 *
 * O estado mora num setting de mundo (só o mestre grava). O jogador rola no
 * próprio cliente e pede a gravação pela ponte `comoMestre()`. O `onChange` do
 * setting roda em todos os clientes: re-renderiza o painel, liga a vinheta e
 * dispara as animações do evento novo.
 */
import { EFEITOS, precarregarEfeitos } from "../ui/terror.mjs";
import { SYSTEM_ID, PERICIAS } from "../config.mjs";
import { comoMestre, registrarAcaoDeMestre, paraTodos, registrarAcaoDeTodos } from "../ui/socket.mjs";
import { registrarAcaoDeChat } from "../ui/chat.mjs";
import { iconeResultado } from "../ui/dice-icons.mjs";
import {
  TABELA_CRIATURAS, dtPorUsos, formulaPeloMaiorDado, dadosAtivos, encontrado,
  aplicarBusca, perderDado, limparPerdidos, facesDe, dadosAoSair, dadosAjustados, podeAjustarDados,
} from "./furtividade-regras.mjs";
import { arquivarCena, cenasParaSeletor, listarCenas, obterCena, novaCena, ConfigCenaApp, linhaDaTabela, garantirFurtividadesPadrao } from "./cenas-config.mjs";
import {
  areaAtual, areasDaCena, resultadoDaAcao, somarAvancos, concluiu, todosConcluiram, acoesDisponiveis, passosNaArea,
  danoDoSalto, formulaPorAvanco,
} from "./travessia-regras.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;
const CHAVE = "furtividade";
const L = (k, d) => (d ? game.i18n.format(`OP2.Furtividade.${k}`, d) : game.i18n.localize(`OP2.Furtividade.${k}`));
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const ANONIMO = "icons/svg/mystery-man.svg";

/* -- estado ----------------------------------------------------------------- */

const VAZIO = () => ({
  ativa: false, rodada: 1, fase: "personagens", participantes: [], criaturas: [],
  usosDistrair: 0, acaoRolada: false, evento: null,
  // Travessia (áreas da cena configurada): em qual área a cena está.
  areaIndice: 0,
});

export function estadoFurtividade() {
  let salvo = {};
  try { salvo = game.settings.get(SYSTEM_ID, CHAVE) ?? {}; } catch { /* antes do init */ }
  const e = { ...VAZIO(), ...foundry.utils.deepClone(salvo) };
  e.config ??= obterCena("furtividade");
  return e;
}

/** DT das ações especiais pela cena configurada. */
const dtDe = (e, usos) => dtPorUsos(usos, Number(e.config?.dtBase ?? 10), Number(e.config?.dtPasso ?? 3));
const ator = (uuid) => fromUuidSync(uuid);
/**
 * O dado de Percepção do algoz: o da configuração ou o da ficha da criatura. A ficha que não lista a
 * perícia tem d4, sem treino, como em todo o resto do sistema; sem criatura na cena, d6.
 */
function percepcaoDoAlgoz(e) {
  const fichas = (e.criaturas ?? []).map((c) => ator(c.uuid)?.system).filter((s) => s?.resolverChave);
  const daFicha = fichas.map((s) => s.pericias?.percepcao?.die).find(Boolean) ?? fichas[0]?.resolverChave("percepcao")?.dado;
  return String(e.config?.percepcao || daFicha || "d6").toLowerCase();
}
const linhaDoAlgoz = (e, n) => linhaDaTabela(e.config, n, percepcaoDoAlgoz(e));
/** Texto da linha da tabela: o configurado ou o padrão, com os dados deste algoz. */
function textoDaLinha(e, n) {
  const linha = linhaDoAlgoz(e, n);
  if (!linha) return "";
  const [a, b, c] = linha.formulas;
  return linha.texto || L(`Tabela.${n}`, { formula: linha.formula, a, b, c, dano: e.config?.danoParado || "2d6" });
}
/** Os dados do algoz numa perícia (oposto do Distrair), com o atributo dela. */
function dadosDoAlgoz(e, chave) {
  const doc = (e.criaturas ?? []).map((c) => ator(c.uuid)).find((d) => d?.system?.atributos);
  if (!doc) return null;
  const pericia = doc.system.pericias?.[chave]?.die ?? doc.system.pericias?.[chave]?.dado ?? "d4";
  const chaveAtributo = PERICIAS[chave]?.atributo ?? "emocao";
  const atributo = doc.system.atributos?.[chaveAtributo]?.die ?? "d4";
  return { doc, formula: `1${pericia} + 1${atributo}` };
}
const nomeDe = (uuid) => ator(uuid)?.name ?? "?";

/** Nome de quem procura no card (anônimo se alguma criatura está oculta). */
function quemProcura(estado) {
  const criaturas = estado.criaturas ?? [];
  if (!criaturas.length || criaturas.some((c) => c.oculta)) return L("Algo");
  return criaturas.map((c) => nomeDe(c.uuid)).join(", ");
}

/* -- operações do mestre ------------------------------------------------------ */

let fila = Promise.resolve();

async function gravar(estado, eventoId = null) {
  if (eventoId) estado.participantes = estado.participantes.map((p) => limparPerdidos(p, eventoId));
  await game.settings.set(SYSTEM_ID, CHAVE, estado);
}

const OPS = {
  iniciar(e, { configId } = {}) {
    e.config = obterCena("furtividade", configId);
    Object.assign(e, { ativa: true, cenaId: foundry.utils.randomID(), rodada: 1, fase: "personagens", usosDistrair: 0, acaoRolada: false, evento: null, areaIndice: 0, marcadores: Number(e.config?.marcadores?.total) || 0 });
    e.participantes = e.participantes.map((p) => ({ ...p, dados: [], testou: false, usosEsconder: 0, agiu: false, avancos: 0, seguro: false, agua: false, bonus: {} }));
  },
  encerrar(e) { e.ativa = false; e.evento = null; },
  adicionar(e, { uuid, papel }) {
    if (e.participantes.some((p) => p.uuid === uuid) || e.criaturas.some((c) => c.uuid === uuid)) return;
    if (papel === "criatura") e.criaturas.push({ uuid, oculta: false });
    else e.participantes.push({ uuid, dados: [], testou: false, usosEsconder: 0, avancos: 0, seguro: false });
  },
  remover(e, { uuid }) {
    e.participantes = e.participantes.filter((p) => p.uuid !== uuid);
    e.criaturas = e.criaturas.filter((c) => c.uuid !== uuid);
  },
  agiu(e, { uuid }) {
    const p = e.participantes.find((x) => x.uuid === uuid);
    if (p) p.agiu = !p.agiu;
  },
  /** O mestre acerta os marcadores à mão (o Krampus consumiu uma sentença fora de hora). */
  marcadores(e, { delta }) { e.marcadores = Math.max(0, (e.marcadores ?? 0) + delta); },
  /** Ação discreta: marca a rodada (a redução de passo fica no personagem). */
  discreta(e, { uuid }) {
    const p = e.participantes.find((x) => x.uuid === uuid);
    if (p) p.discreta = e.rodada;
  },
  /** Saiu de perto do algoz: fica só com o dado escolhido (se tinha um só, é encontrado). */
  sair(e, { uuid, manterId }, eventoId) {
    const i = e.participantes.findIndex((x) => x.uuid === uuid);
    if (i < 0) return;
    const perdas = dadosAoSair(e.participantes[i], manterId);
    const dados = e.participantes[i].dados.filter((d) => perdas.includes(d.id));
    for (const id of perdas) e.participantes[i] = perderDado(e.participantes[i], id, eventoId);
    e.evento = {
      id: eventoId, perdas: dados.map((d) => ({ uuid, ...d })),
      descobertos: dadosAtivos(e.participantes[i]).length === 0 ? [uuid] : [],
    };
    return true;
  },
  ocultar(e, { uuid }) {
    const c = e.criaturas.find((x) => x.uuid === uuid);
    if (c) c.oculta = !c.oculta;
  },
  dadoExtra(e, { uuid, dado, valor }) {
    const p = e.participantes.find((x) => x.uuid === uuid);
    if (p) p.dados = [...(p.dados ?? []), { id: foundry.utils.randomID(), dado, valor }];
  },
  esconderijo(e, { uuid, dados }) {
    const p = e.participantes.find((x) => x.uuid === uuid);
    if (!p) return;
    p.dados = dados.map((d) => ({ id: foundry.utils.randomID(), dado: d.dado, valor: d.valor }));
    p.testou = true;
  },
  uso(e, { uuid, tipo }) {
    if (tipo === "distrair") e.usosDistrair = (e.usosDistrair ?? 0) + 1;
    const p = e.participantes.find((x) => x.uuid === uuid);
    if (p && tipo === "esconder") p.usosEsconder = (p.usosEsconder ?? 0) + 1;
  },
  /** Acerto à mão: a lista vira a que a mesa escreveu (o dado que a regra tirou volta, o que faltou entra). */
  ajustar(e, { uuid, dados }) {
    const p = e.participantes.find((x) => x.uuid === uuid);
    if (!p) return;
    p.dados = dadosAjustados(dados).map((d) => ({ ...d, id: d.id || foundry.utils.randomID() }));
    p.testou = p.testou || p.dados.length > 0;
  },
  ganhar(e, { uuid, dado, valor }) {
    const p = e.participantes.find((x) => x.uuid === uuid);
    if (!p) return;
    p.dados.push({ id: foundry.utils.randomID(), dado, valor });
    p.testou = true;
  },
  transferir(e, { de, para, dadoId }, eventoId) {
    const origem = e.participantes.find((x) => x.uuid === de);
    const destino = e.participantes.find((x) => x.uuid === para);
    const dado = origem?.dados.find((d) => d.id === dadoId && !d.perdido);
    if (!dado || !destino) return;
    origem.dados = origem.dados.filter((d) => d.id !== dadoId);
    destino.dados.push({ ...dado, id: foundry.utils.randomID() });
    destino.testou = true;
    // Deu o último dado: quem chamou a atenção foi encontrado.
    if (!dadosAtivos(origem).length) {
      e.evento = { id: eventoId, perdas: [], descobertos: [de] };
      return true;
    }
  },
  perder(e, { uuid, dadoId }, eventoId) {
    const i = e.participantes.findIndex((x) => x.uuid === uuid);
    if (i < 0) return;
    const antes = dadosAtivos(e.participantes[i]).length;
    const dado = e.participantes[i].dados.find((d) => d.id === dadoId);
    e.participantes[i] = perderDado(e.participantes[i], dadoId, eventoId);
    e.evento = {
      id: eventoId, perdas: dado ? [{ uuid, ...dado }] : [],
      descobertos: antes > 0 && dadosAtivos(e.participantes[i]).length === 0 ? [uuid] : [],
    };
    return true;
  },
  /** Travessia: soma (ou tira) avanços; a ação da área conta como a ação do personagem. */
  avanco(e, { uuid, delta, agiu = false }) {
    const p = e.participantes.find((x) => x.uuid === uuid);
    if (!p) return;
    p.avancos = somarAvancos(p.avancos, delta);
    if (agiu) p.agiu = true;
    // Voltou para baixo do total (o mestre tirou um avanço): não está mais "do outro lado".
    if (!concluiu(p, areaAtual(e.config, e.areaIndice ?? 0))) p.seguro = false;
  },
  /** Quem cruzou escolhe ficar parado em segurança (não age, não perde dados) ou seguir agindo. */
  seguro(e, { uuid }) {
    const p = e.participantes.find((x) => x.uuid === uuid);
    if (p && concluiu(p, areaAtual(e.config, e.areaIndice ?? 0))) p.seguro = !p.seguro;
  },
  /** Preparo (Procurar Trilhas): passos numa perícia até o fim da área. */
  bonus(e, { uuid, pericia, passos = 1, agiu = false }) {
    const p = e.participantes.find((x) => x.uuid === uuid);
    if (!p) return;
    if (pericia) p.bonus = { ...(p.bonus ?? {}), [pericia]: (p.bonus?.[pericia] ?? 0) + passos };
    if (agiu) p.agiu = true;
  },
  /** Caiu do tronco: Na água (mantém os avanços; agora só as ações de água). */
  agua(e, { uuid, agua = true, agiu = false }) {
    const p = e.participantes.find((x) => x.uuid === uuid);
    if (!p) return;
    p.agua = Boolean(agua);
    if (agiu) p.agiu = true;
  },
  /** Próxima área: avanços, "em segurança", Na água e os bônus preparados zeram. */
  proximaArea(e) {
    e.areaIndice = (e.areaIndice ?? 0) + 1;
    e.participantes = e.participantes.map((p) => ({ ...p, avancos: 0, seguro: false, agua: false, bonus: {} }));
  },
  busca(e, { valores, alvos = null }, eventoId) {
    const r = aplicarBusca(e.participantes, valores, eventoId, alvos);
    e.participantes = r.participantes;
    e.evento = { id: eventoId, perdas: r.perdas, descobertos: r.descobertos, valores };
    return r;
  },
};

/** Anuncia a área em que a cena entrou (ou o fim da travessia). */
async function cardDaArea(estado) {
  const area = areaAtual(estado.config, estado.areaIndice ?? 0);
  const total = areasDaCena(estado.config).length;
  await card(area
    ? `<h3><i class="fa-solid fa-route"></i> ${esc(L("Travessia.AreaNova", { area: area.nome, n: (estado.areaIndice ?? 0) + 1, total }))}</h3>
       <p>${esc(L("Travessia.AreaPede", { n: area.avancos }))}</p>`
    : `<h3><i class="fa-solid fa-flag-checkered"></i> ${esc(L("Travessia.Concluida"))}</h3>`);
}

/** Executa uma operação no cliente do mestre, em fila (duas ao mesmo tempo perdiam escrita). */
function executar({ op, ...dados }, quem = null) {
  // O botão nem aparece para o jogador comum; aqui a trava vale mesmo para quem pedir por fora dele.
  if (op === "ajustar" && !podeAjustarDados(quem)) return Promise.resolve(false);
  const resultado = fila.then(async () => {
    if (op === "acaoCriaturas") return executarTabela(dados.valor);
    if (op === "linha") return executarLinha(dados.valor);
    if (op === "avancar") return avancarFase();
    if (op === "procurar") return procurar(dados);
    const estado = estadoFurtividade();
    const eventoId = foundry.utils.randomID();
    const novoEvento = OPS[op]?.(estado, dados, eventoId);
    await gravar(estado, novoEvento ? eventoId : null);
    if (op === "proximaArea" || (op === "iniciar" && areasDaCena(estado.config).length)) await cardDaArea(estado);
    // Área com cena própria: a mesa vai para ela (como as transições dos pontos).
    if (op === "proximaArea" || op === "iniciar") {
      const area = areaAtual(estado.config, estado.areaIndice ?? 0);
      const cena = area?.cena ? game.scenes.get(area.cena) : null;
      if (cena && !cena.active) await cena.activate();
    }
    // Fim da área (ou cena nova): os dados de equilíbrio gastos no tronco voltam.
    if (op === "proximaArea" || op === "iniciar") {
      const { encerrarEquilibrioDaTravessia } = await import("./equilibrio.mjs");
      for (const p of estado.participantes) { const doc = ator(p.uuid); if (doc) await encerrarEquilibrioDaTravessia(doc); }
    }
    if (novoEvento && ["perder", "transferir", "sair"].includes(op) && estado.evento?.descobertos?.length) await cardDescobertos(estado.evento.descobertos);
  });
  fila = resultado.catch((erro) => console.error(`${SYSTEM_ID} | furtividade`, erro));
  return resultado.catch(() => false);
}

const pedir = (op, dados = {}) => comoMestre("op2Furtividade", { op, ...dados });

/* -- criaturas (cliente do mestre) ------------------------------------------- */

async function rolar(formula, opcoes = {}) {
  const roll = await new Roll(formula).evaluate();
  const { mostrarDados3D } = await import("../dice/teste.mjs");
  await mostrarDados3D(roll, opcoes);
  return roll;
}

const valoresDe = (roll) => roll.dice.flatMap((d) => d.results.map((r) => r.result));

async function card(html, extra = {}) {
  await ChatMessage.create({
    content: `<div class="op2 op2-card op2-furt-card">${html}</div>`,
    speaker: { alias: L("Titulo") },
    flags: { [SYSTEM_ID]: { tipo: "furtividade" } },
    ...extra,
  });
}

async function cardDescobertos(uuids) {
  if (!uuids.length) return;
  await card(uuids.map((u) => `<p class="op2-furt-card__encontrado"><i class="fa-solid fa-skull"></i> ${esc(L("FoiEncontrado", { nome: nomeDe(u) }))}</p>`).join(""));
}

/** Busca: rola, descarta os dados iguais e conta no chat. */
async function buscar(formula, alvos = null, valoresProntos = null) {
  const estado = estadoFurtividade();
  const valores = valoresProntos ?? valoresDe(await rolar(formula));
  const eventoId = foundry.utils.randomID();
  const r = OPS.busca(estado, { valores, alvos }, eventoId);
  await gravar(estado, eventoId);

  const chips = valores.map((v) => `<span class="op2-furt-card__valor">${v}</span>`).join("");
  const perdas = {};
  for (const p of r.perdas) (perdas[p.uuid] ??= []).push(`${p.dado}:${p.valor}`);
  const linhas = Object.entries(perdas)
    .map(([u, l]) => `<li>${esc(L("Perdeu", { nome: nomeDe(u), dados: l.join(", ") }))}</li>`).join("");
  const alvoTxt = alvos ? alvos.map(nomeDe).join(", ") : L("Todos");
  await card(`
    <h3>${esc(L("Procura", { quem: quemProcura(estado), alvo: alvoTxt }))}</h3>
    <p class="op2-furt-card__valores">${formula ? `<small>${esc(formula)}</small>` : ""}${chips}</p>
    ${linhas ? `<ul>${linhas}</ul>` : `<p>${esc(L("NinguemPerdeu"))}</p>`}`);
  await cardDescobertos(r.descobertos);
}

/** Anuncia o resultado do d10. A ação só acontece quando o mestre clica no card. */
async function executarTabela(valor) {
  const estado = estadoFurtividade();
  const linha = linhaDoAlgoz(estado, valor);
  if (!linha) return;
  estado.acaoRolada = true;
  await gravar(estado);
  mostrarTabelaMestre(valor);
  const botao = linha.tipo === "nada" ? "" : `
    <div class="op2-furt-card__executar">
      <button type="button" class="op2-botao op2-botao--pequeno op2-botao--perigo" data-op2-gm data-op2-furt-executar="${valor}">
        <i class="fa-solid fa-play"></i> ${esc(L("Executar"))}</button>
      <p class="op2-dica">${esc(L("AguardandoMestre"))}</p>
    </div>`;
  await card(`<h3>${esc(L("AcaoTitulo", { valor }))}</h3><p>${esc(textoDaLinha(estado, valor))}</p>${botao}`);
}

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/** A lista que acende de cima para baixo, desacelera e para em `final`. Roda em todos os clientes. */
export async function animarSorteio({ itens, final, passos, titulo = null }) {
  document.getElementById("op2-sorteio-tela")?.remove();
  const tela = document.createElement("div");
  tela.id = "op2-sorteio-tela";
  tela.className = "op2 op2-sorteio-tela";
  tela.innerHTML = `<div class="op2-sorteio-tela__caixa">
    <h3>${esc(titulo ?? L("SorteioTitulo"))}</h3>
    <ul class="op2-furt-sorteio__lista">${itens.map((p) => `<li><img src="${esc(p.img)}" alt=""><span>${esc(p.nome)}</span></li>`).join("")}</ul>
  </div>`;
  document.body.append(tela);
  const linhas = [...tela.querySelectorAll("li")];
  const atrasos = Array.from({ length: passos }, (_, passo) => 70 + 380 * (passo / passos) ** 2.2);
  tocarBatimento((atrasos.reduce((t, x) => t + x, 0) + 1500) / 1000);
  for (let passo = 0; passo < passos; passo++) {
    linhas.forEach((el, j) => el.classList.toggle("aceso", j === passo % linhas.length));
    await espera(atrasos[passo]);
  }
  linhas[final]?.classList.add("escolhido");
  await espera(1800);
  tela.classList.add("saindo");
  setTimeout(() => tela.remove(), 600);
}

/**
 * Sorteio do alvo: o mestre abre a lista dos personagens ainda escondidos e clica
 * em Sortear; a animação roda na tela de todos. Só nomes, nada de dados.
 */
async function sortearAlvo(estado) {
  const candidatos = estado.participantes.filter((p) => dadosAtivos(p).length && !p.seguro);
  if (!candidatos.length) {
    ui.notifications.info(L("NinguemEscondido"));
    return null;
  }
  const itens = candidatos.map((p) => ({ nome: ator(p.uuid)?.name ?? "?", img: ator(p.uuid)?.img ?? ANONIMO }));
  const lista = itens.map((p) => `<li><img src="${esc(p.img)}" alt=""><span>${esc(p.nome)}</span></li>`).join("");
  const ok = await DialogV2.confirm({
    window: { title: L("SorteioTitulo"), icon: "fa-solid fa-shuffle" },
    classes: ["op2", "op2-furt-sorteio"],
    position: { width: 380 },
    content: `<p class="op2-dica">${esc(L("SorteioAjuda"))}</p><ul class="op2-furt-sorteio__lista">${lista}</ul>`,
    yes: { label: L("Sortear"), icon: "fa-solid fa-dice" },
    no: { label: L("Cancelar") },
    rejectClose: false,
  });
  if (!ok) return null;
  const final = Math.floor(Math.random() * itens.length);
  const passos = itens.length * Math.max(3, Math.ceil(12 / itens.length)) + final + 1;
  const sorteio = { itens, final, passos };
  paraTodos("op2FurtSorteio", sorteio);
  await animarSorteio(sorteio);
  return candidatos[final];
}

/** Executa a linha da tabela (clique do mestre no card). false = cancelado. */
async function executarLinha(valor) {
  const estado = estadoFurtividade();
  const linha = linhaDoAlgoz(estado, valor);
  if (!linha) return false;
  if (linha.tipo === "todos") {
    await buscar(linha.formula);
    return true;
  }
  if (linha.tipo === "numeros") {
    const valores = await DialogV2.prompt({
      window: { title: L("DoisNumeros") },
      content: `<p>${esc(L("DoisNumerosAjuda"))}</p>
        <div class="op2-furt-numeros"><input type="number" name="a" min="1" max="12" value="1">
        <input type="number" name="b" min="1" max="12" value="2"></div>`,
      ok: { callback: (_e, b) => [Number(b.form.elements.a.value), Number(b.form.elements.b.value)] },
      rejectClose: false,
    });
    if (!valores) return false;
    await buscar(null, null, valores.filter(Boolean));
    return true;
  }
  if (linha.tipo !== "um" && linha.tipo !== "sopro") return true;
  const alvo = await sortearAlvo(estado);
  if (!alvo) return false;
  const doc = ator(alvo.uuid);
  await card(`<h3 class="op2-furt-card__alvo">${esc(L(`Alvo.${valor}`, { nome: doc?.name ?? "?" }))}</h3>`);
  if (linha.tipo === "um") {
    await buscar(formulaPeloMaiorDado(dadosAtivos(alvo), linha.formulas), [alvo.uuid]);
    return true;
  }
  await card(`<p>${esc(L("SoproPara", { nome: doc?.name ?? "?" }))}</p><p>${esc(L("SoproAjuda", { dano: estado.config?.danoParado || "2d6" }))}</p>
    <div class="op2-furt-card__botoes">
      <button type="button" class="op2-botao op2-botao--pequeno" data-op2-acao="furtividade-sopro" data-ator-id="${doc?.id}" data-escolha="parado">${esc(L("SoproParado", { dano: estado.config?.danoParado || "2d6" }))}</button>
      <button type="button" class="op2-botao op2-botao--pequeno" data-op2-acao="furtividade-sopro" data-ator-id="${doc?.id}" data-escolha="sair">${esc(L("SoproSair"))}</button>
    </div>`);
  return true;
}

/** Botão "Executar ação" do card da tabela: só o mestre, uma vez. */
function ligarBotaoExecutar(msg, html) {
  for (const botao of html.querySelectorAll("[data-op2-furt-executar]")) {
    botao.addEventListener("click", async (evento) => {
      evento.preventDefault();
      if (!game.user.isGM) return;
      botao.disabled = true;
      const feito = `<p class="op2-dica"><i class="fa-solid fa-check"></i> ${esc(L("Executada"))}</p></div>`;
      // Só marca como executada depois que a ação aconteceu: fechar o sorteio ou os dois números devolve o botão.
      const ok = await executar({ op: "linha", valor: Number(botao.dataset.op2FurtExecutar) });
      if (ok === false) return void (botao.disabled = false);
      await msg.update({ content: msg.content.replace(/<div class="op2-furt-card__executar">[\s\S]*$/, feito) });
    });
  }
}

/** A tabela Ações das Criaturas, só na tela do mestre, com a linha rolada acesa. */
let janelaTabela = null;
export function mostrarTabelaMestre(valor = null) {
  if (!game.user.isGM) return;
  const estado = estadoFurtividade();
  const linhas = Object.keys(TABELA_CRIATURAS).map((n) => `
    <tr class="${Number(n) === valor ? "op2-tabela__sorteada" : ""}">
      <td class="op2-tabela__faixa">${n}</td><td>${esc(textoDaLinha(estado, n))}</td></tr>`).join("");
  janelaTabela?.close();
  janelaTabela = new DialogV2({
    window: { title: L("TabelaTitulo"), icon: "fa-solid fa-dice-d10" },
    classes: ["op2", "op2-furt-tabela"],
    position: { width: 560 },
    content: `<p class="op2-dica">${esc(valor ? L("TabelaRolado", { valor }) : L("TabelaAjuda"))}</p>
      <div class="op2-tabela__linhas"><table><thead><tr><th>d10</th><th>${esc(L("TabelaAcao"))}</th></tr></thead><tbody>${linhas}</tbody></table></div>`,
    buttons: [{ action: "ok", label: L("Fechar"), default: true }],
  });
  janelaTabela.render({ force: true });
}

async function procurar({ formula, alvo }) {
  if (!formula || !Roll.validate(formula)) return void ui.notifications.warn(L("FormulaInvalida"));
  await buscar(formula, alvo ? [alvo] : null);
}

/** Passa de fase. Do fim da fase das criaturas para a próxima rodada: 1d6 em quem foi encontrado. */
async function avancarFase() {
  const estado = estadoFurtividade();
  if (estado.fase === "personagens") {
    estado.fase = "criaturas";
    estado.acaoRolada = false;
    return gravar(estado);
  }
  const { aplicarDano } = await import("../dice/falha-critica.mjs");
  for (const p of estado.participantes.filter(encontrado)) {
    const doc = ator(p.uuid);
    if (!doc) continue;
    const formula = estado.config?.danoEncontrado ?? "1d6";
    // "0": sem dano automático (o descoberto é atacado como em combate).
    if (String(formula).trim() === "0") continue;
    const roll = await rolar(Roll.validate(formula) ? formula : "1d6");
    await aplicarDano(doc, roll.total, "pv");
    await card(`<p class="op2-furt-card__encontrado"><i class="fa-solid fa-hand-back-fist"></i> ${esc(L("DanoEncontrado", { nome: doc.name, n: roll.total }))}</p>`);
  }
  // Marcadores (Krampus, Fase 3): sai um quando o algoz termina a fase sem ninguém descoberto.
  if (estado.config?.marcadores?.total > 0 && estado.marcadores > 0) {
    const nome = estado.config.marcadores.nome || L("Marcadores");
    const achou = estado.participantes.some(encontrado);
    if (!achou) estado.marcadores -= 1;
    const texto = achou ? L("MarcadorFica", { nome, n: estado.marcadores })
      : estado.marcadores > 0 ? L("MarcadorSai", { nome, n: estado.marcadores }) : L("MarcadoresAcabaram", { nome });
    // Diz quando a criatura fica imune: é do mestre.
    await card(`<p><i class="fa-solid fa-fire"></i> ${esc(texto)}</p>`, { whisper: ChatMessage.getWhisperRecipients("GM") });
  }
  Object.assign(estado, { fase: "personagens", rodada: estado.rodada + 1, acaoRolada: false });
  estado.participantes = estado.participantes.map((p) => ({ ...p, agiu: false }));
  await gravar(estado);
}

/* -- ações do jogador (no cliente dele) --------------------------------------- */

async function escolherDado(dados, titulo) {
  if (!dados.length) return null;
  if (dados.length === 1) return dados[0];
  const escolha = await DialogV2.wait({
    window: { title: titulo },
    content: `<p>${esc(L("EscolhaDado"))}</p>`,
    buttons: dados.map((d, i) => ({ action: String(i), label: `${d.dado}: ${d.valor}` })),
    rejectClose: false,
  });
  return escolha === null || escolha === undefined ? null : dados[Number(escolha)] ?? null;
}

async function escolherAliado(estado, excluir, incluirSiMesmo = false) {
  const opcoes = estado.participantes.filter((p) => incluirSiMesmo || p.uuid !== excluir);
  if (!opcoes.length) return null;
  if (opcoes.length === 1) return opcoes[0].uuid;
  return DialogV2.prompt({
    window: { title: L("EscolhaAliado") },
    content: `<select name="alvo">${opcoes.map((p) => `<option value="${p.uuid}">${esc(nomeDe(p.uuid))}</option>`).join("")}</select>`,
    ok: { callback: (_e, b) => b.form.elements.alvo.value },
    rejectClose: false,
  });
}

const dadosDoRoll = (roll) => roll.dadosDoTeste.map((d) => ({ dado: d.dado, valor: d.resultado }));

async function testeDeEsconderijo(doc) {
  const { escolherPericia } = await import("../dice/pericia-dialog.mjs");
  const chave = await escolherPericia(doc, { titulo: L("TesteEsconderijo"), ajuda: L("TesteEsconderijoAjuda"), mostrarAtributo: true });
  if (!chave) return;
  const { rolarTeste } = await import("../dice/teste.mjs");
  const roll = await rolarTeste(doc, { chavePericia: chave, semDT: true, contexto: L("TesteEsconderijo"), ocultoDoMestre: true });
  if (!roll) return;
  const dados = dadosDoRoll(roll);
  // Crítico: rola mais um dado igual a um dos do teste e ele também vira esconderijo.
  if (roll.resultado?.critico) {
    const { dadoDoCritico } = await import("../dice/critico-extra.mjs");
    const faces = dadoDoCritico(roll.dados);
    const extra = await rolar(`1d${faces}`, { ocultoDoMestre: true });
    dados.push({ dado: `d${faces}`, valor: extra.total });
  }
  // Dados de esconderijo guardados (a runa invocada fora da cena) entram agora.
  const guardados = doc.getFlag(SYSTEM_ID, "esconderijoGuardado") ?? [];
  if (guardados.length) {
    dados.push(...guardados);
    await doc.unsetFlag(SYSTEM_ID, "esconderijoGuardado");
  }
  await pedir("esconderijo", { uuid: doc.uuid, dados });
}

/**
 * Um dado de esconderijo ganho fora do teste (a Runa de Brenna: 1d10). Com a cena de
 * furtividade em andamento e o personagem nela, entra na hora; senão fica guardado
 * e entra no próximo teste de esconderijo. Devolve "cena" ou "guardado".
 */
export async function ganharDadoDeEsconderijo(doc, { dado, valor }) {
  const e = estadoFurtividade();
  if (e.ativa && e.participantes?.some((p) => p.uuid === doc.uuid)) {
    await pedir("dadoExtra", { uuid: doc.uuid, dado, valor });
    return "cena";
  }
  const atuais = doc.getFlag(SYSTEM_ID, "esconderijoGuardado") ?? [];
  await doc.setFlag(SYSTEM_ID, "esconderijoGuardado", [...atuais, { dado, valor }]);
  return "guardado";
}

async function acaoComTeste(doc, { chave, dt, uso, titulo }) {
  const { rolarTeste } = await import("../dice/teste.mjs");
  const roll = await rolarTeste(doc, { chavePericia: chave, dt, contexto: titulo, ocultoDoMestre: true });
  if (!roll) return null;
  await pedir("uso", { uuid: doc.uuid, tipo: uso });
  return roll;
}

/** Falhou em Esconder-se ou Distrair: descarta um dado de esconderijo à escolha (se tiver). */
async function descartarPelaFalha(doc, p, titulo) {
  const meus = dadosAtivos(p);
  await card(`<p>${esc(L(meus.length ? "FalhouDescarta" : "FalhouSemDado", { nome: doc.name, acao: titulo }))}</p>`);
  if (!meus.length) return;
  // Fechar a janela não escapa do descarte: vai o primeiro.
  const dado = (await escolherDado(meus, L("Descartar"))) ?? meus[0];
  await pedir("perder", { uuid: doc.uuid, dadoId: dado.id });
}

/** Rola e aplica um dano em PV; devolve { n, formula } ou null. */
async function danoDaTravessia(doc, formula) {
  if (!formula || !Roll.validate(formula)) return null;
  const rolagem = await rolar(formula);
  const { aplicarDano } = await import("../dice/falha-critica.mjs");
  if (rolagem.total > 0) await aplicarDano(doc, rolagem.total, "pv");
  return { n: rolagem.total, formula };
}

/** O card da ação da área: o que veio, os avanços e o dano, cada um com o motivo. */
async function cardDaAcao(doc, { area, acao, cabecalho = "", linhas = [], antes, depois }) {
  const corpo = [`<h3>${esc(doc.name)} — ${esc(acao.nome)}</h3>`, cabecalho, ...linhas];
  if (depois >= area.avancos && antes < area.avancos) corpo.push(`<p><strong><i class="fa-solid fa-flag"></i> ${esc(L("Travessia.Cruzou", { nome: doc.name }))}</strong></p>`);
  await card(corpo.filter(Boolean).join(""), { speaker: ChatMessage.getSpeaker({ actor: doc }) });
}

const linhaAvanco = (n, atual, total, chave = "Travessia.Avancou") => `<p><i class="fa-solid fa-person-walking-arrow-right"></i> ${esc(n
  ? L(chave, { n, atual, total }) : L("Travessia.NaoAvancou", { atual, total }))}</p>`;
const linhaDano = (dano, chave = "Travessia.Dano", extra = {}) => (dano
  ? `<p class="op2-furt-card__encontrado"><i class="fa-solid fa-droplet"></i> ${esc(L(chave, { n: dano.n, formula: dano.formula, ...extra }))}</p>` : "");

/**
 * Ação da área (travessia), pelo tipo: teste (com queda por 3 ou mais), preparo
 * (passo até o fim da área), equilíbrio no tronco, Salto de Fé. Os passos do preparo e
 * da penalidade da área entram no teste com o motivo no card (regra de ouro).
 */
async function acaoDaArea(doc, estado, p, dataset) {
  const area = areaAtual(estado.config, estado.areaIndice ?? 0);
  const acao = area && acoesDisponiveis(area, p).find((a) => a.id === dataset.acaoId);
  if (!acao) return;
  const antes = p.avancos ?? 0;
  const faltam = Math.max(0, area.avancos - antes);

  if (acao.tipo === "equilibrio") {
    const { equilibrioNaTravessia } = await import("./equilibrio.mjs");
    const r = await equilibrioNaTravessia(doc, { acaoId: acao.id, nome: acao.nome });
    if (r === "equilibrou") await resultadoDoTronco(doc, acao.id, true);
    return;
  }

  const { rolarTeste, rotuloDePericia } = await import("../dice/teste.mjs");
  const { bonus, penalidade } = passosNaArea(area, p, acao.pericia);
  const notas = [];
  if (bonus) notas.push(L("Travessia.NotaBonus", { n: bonus, pericia: rotuloDePericia(acao.pericia) }));
  if (penalidade) notas.push(L("Travessia.NotaPenalidade", { nome: area.penalidade.nome || area.nome, n: penalidade }));
  const passos = bonus + penalidade ? { pericia: bonus + penalidade } : null;

  // Salto de Fé: o dano vem de qualquer jeito; o teste só o reduz (pela RB).
  if (acao.tipo === "salto") {
    const formula = formulaPorAvanco(acao.porAvanco || "1d6", faltam);
    const roll = await rolarTeste(doc, { chavePericia: acao.pericia, dt: acao.dt, contexto: `${area.nome} — ${acao.nome}`, passos, notas });
    if (!roll) return;
    const sucesso = Boolean(roll.resultado?.sucesso);
    const rolagem = formula && Roll.validate(formula) ? await rolar(formula) : null;
    const total = danoDoSalto(rolagem?.total ?? 0, sucesso, roll.resultado?.rb ?? roll.rb);
    if (total > 0) { const { aplicarDano } = await import("../dice/falha-critica.mjs"); await aplicarDano(doc, total, "pv"); }
    await pedir("avanco", { uuid: doc.uuid, delta: faltam, agiu: true });
    return cardDaAcao(doc, { area, acao, antes, depois: antes + faltam, linhas: [
      `<p>${esc(L("Travessia.Salto", { faltam, formula: formula ?? "—", rolado: rolagem?.total ?? 0 }))}</p>`,
      sucesso ? `<p>${esc(L("Travessia.SaltoReduz", { rb: roll.resultado?.rb ?? roll.rb }))}</p>` : "",
      `<p class="op2-furt-card__encontrado"><i class="fa-solid fa-droplet"></i> ${esc(L("Travessia.SaltoDano", { n: total }))}</p>`,
    ] });
  }

  const roll = await rolarTeste(doc, { chavePericia: acao.pericia, dt: acao.dt, contexto: `${area.nome} — ${acao.nome}`, passos, notas });
  if (!roll) return;
  const sucesso = Boolean(roll.resultado?.sucesso);
  const cabecalho = `<p class="op2-dica">${esc(rotuloDePericia(acao.pericia))} · DT ${acao.dt} · ${esc(L(sucesso ? "Travessia.Passou" : "Travessia.Falhou"))}</p>`;

  // Preparo: passando, +1 passo na perícia até o fim da área. Não soma avanço.
  if (acao.tipo === "preparo") {
    if (sucesso && acao.periciaBonus) await pedir("bonus", { uuid: doc.uuid, pericia: acao.periciaBonus, passos: 1, agiu: true });
    else await pedir("avanco", { uuid: doc.uuid, delta: 0, agiu: true });
    return cardDaAcao(doc, { area, acao, cabecalho, antes, depois: antes, linhas: [
      `<p><i class="fa-solid fa-compass"></i> ${esc(sucesso && acao.periciaBonus
        ? L("Travessia.Preparou", { pericia: rotuloDePericia(acao.periciaBonus) }) : L("Travessia.NaoPreparou"))}</p>`,
    ] });
  }

  const r = resultadoDaAcao(acao, sucesso, { margem: (roll.total ?? 0) - acao.dt, faltam });
  const dano = await danoDaTravessia(doc, r.dano);
  await pedir("avanco", { uuid: doc.uuid, delta: r.avancos, agiu: true });
  const depois = somarAvancos(antes, r.avancos);
  const linhas = r.caiu
    ? [`<p><strong>${esc(L("Travessia.CaiuFeio", { faltam }))}</strong></p>`, linhaDano(dano, "Travessia.DanoQueda", { faltam })]
    : [linhaAvanco(r.avancos, depois, area.avancos, acao.quando === "sempre" && !sucesso ? "Travessia.AvancouMesmoAssim" : "Travessia.Avancou"), linhaDano(dano)];
  return cardDaAcao(doc, { area, acao, cabecalho, linhas, antes, depois });
}

/**
 * Fim da rodada no tronco (chamado pelo equilíbrio): equilibrou, soma os avanços da
 * ação; caiu, sofre o dano e fica Na água — mantém o que tinha avançado.
 */
export async function resultadoDoTronco(doc, acaoId, equilibrou) {
  const estado = estadoFurtividade();
  const p = estado.participantes.find((x) => x.uuid === doc.uuid);
  const area = areaAtual(estado.config, estado.areaIndice ?? 0);
  const acao = area?.acoes.find((a) => a.id === acaoId);
  if (!p || !acao) return;
  const antes = p.avancos ?? 0;
  if (equilibrou) {
    await pedir("avanco", { uuid: doc.uuid, delta: acao.avancos, agiu: true });
    const depois = somarAvancos(antes, acao.avancos);
    return cardDaAcao(doc, { area, acao, antes, depois, linhas: [linhaAvanco(acao.avancos, depois, area.avancos)] });
  }
  const dano = await danoDaTravessia(doc, acao.danoFalha);
  await pedir("agua", { uuid: doc.uuid, agua: true, agiu: true });
  return cardDaAcao(doc, { area, acao, antes, depois: antes, linhas: [
    `<p><strong><i class="fa-solid fa-water"></i> ${esc(L("Travessia.CaiuNaAgua", { nome: doc.name, atual: antes, total: area.avancos }))}</strong></p>`,
    linhaDano(dano),
  ] });
}

const ACOES_JOGADOR = {
  async teste(doc) { await testeDeEsconderijo(doc); },
  area: acaoDaArea,
  async esconder(doc, estado, p) {
    const roll = await acaoComTeste(doc, { chave: "furtividade", dt: dtDe(estado, p.usosEsconder), uso: "esconder", titulo: L("Esconder") });
    if (!roll) return;
    if (!roll.resultado?.sucesso) return void await descartarPelaFalha(doc, p, L("Esconder"));
    const d = await escolherDado(dadosDoRoll(roll), L("Esconder"));
    if (d) await pedir("ganhar", { uuid: doc.uuid, ...d });
  },
  /** Enganação oposta à Intuição do algoz (+3 por uso do grupo); sem ficha de criatura, a DT. */
  async distrair(doc, estado, p) {
    const algoz = dadosDoAlgoz(estado, "intuicao");
    let dt = dtDe(estado, estado.usosDistrair);
    let resistencia = null;
    if (algoz) {
      resistencia = await new Roll(algoz.formula).evaluate();
      const extra = Number(estado.config?.dtPasso ?? 3) * (estado.usosDistrair ?? 0);
      dt = resistencia.total + extra;
    }
    // Oposto: empate não vence, então a DT do teste é um a mais que o resultado do algoz. Assim o
    // card diz o mesmo que a consequência.
    const roll = await acaoComTeste(doc, { chave: "enganacao", dt: resistencia ? dt + 1 : dt, uso: "distrair", titulo: L("Distrair") });
    if (!roll) return;
    if (resistencia) {
      await card(`<p>${esc(L("DistrairOposto", {
        nome: doc.name, total: roll.total, algoz: quemProcura(estado), resistencia: dt, usos: estado.usosDistrair ?? 0,
      }))}</p>`);
    }
    if (!roll.resultado?.sucesso) return void await descartarPelaFalha(doc, p, L("Distrair"));
    const d = await escolherDado(dadosDoRoll(roll), L("Distrair"));
    const alvo = d && await escolherAliado(estado, doc.uuid, true);
    if (alvo) await pedir("ganhar", { uuid: alvo, ...d });
  },
  async chamar(doc, estado, p) {
    const meus = dadosAtivos(p);
    if (!meus.length) return void ui.notifications.warn(L("SemDados"));
    const alvo = await escolherAliado(estado, doc.uuid);
    if (!alvo) return;
    const dado = await escolherDado(meus, L("Transferir"));
    if (!dado) return;
    await pedir("transferir", { de: doc.uuid, para: alvo, dadoId: dado.id });
    const resto = meus.filter((d) => d.id !== dado.id);
    const descarte = await escolherDado(resto, L("Descartar"));
    if (descarte) await pedir("perder", { uuid: doc.uuid, dadoId: descarte.id });
  },
  /** Ação discreta: −1 passo em todos os testes do personagem nesta rodada, sem perder dado. */
  async discreta(doc, estado, p) {
    if (p.discreta === estado.rodada) return void ui.notifications.info(L("DiscretaJa"));
    const { reduzirNaRodada } = await import("./reducoes.mjs");
    await reduzirNaRodada(doc, { passos: 1, motivo: L("Discreta") });
    await pedir("discreta", { uuid: doc.uuid });
    await card(`<p><i class="fa-solid fa-shoe-prints"></i> ${esc(L("DiscretaCard", { nome: doc.name }))}</p>`);
  },
  async chamativa(doc, _estado, p) {
    const dado = await escolherDado(dadosAtivos(p), L("Chamativa"));
    if (dado) await pedir("perder", { uuid: doc.uuid, dadoId: dado.id });
  },
};

async function soproNaNuca(doc, dataset) {
  if (!doc.isOwner) return void ui.notifications.warn(L("SoproNaoEhVoce", { nome: doc.name }));
  const sair = dataset.escolha === "sair";
  // Sair de perto: escolhe o dado que FICA antes; fechar a janela não gasta a escolha.
  let dado = null;
  if (sair) {
    const p = estadoFurtividade().participantes.find((x) => x.uuid === doc.uuid);
    dado = await escolherDado(dadosAtivos(p), L("SoproSair"));
    if (!dado) return;
  }
  // O card do sopro vira "Ação executada" (mensagem do mestre: passa pela ponte).
  const mensagem = game.messages.get(dataset.mensagemId);
  if (mensagem) {
    const feito = `<p class="op2-dica"><i class="fa-solid fa-check"></i> ${esc(L("Executada"))}</p></div>`;
    await comoMestre("op2AtualizarMensagem", { id: mensagem.id, content: mensagem.content.replace(/<div class="op2-furt-card__botoes">[\s\S]*$/, feito) });
  }
  await card(`<p><strong>${esc(L(sair ? "SoproEscolheuSair" : "SoproEscolheuParado", { nome: doc.name }))}</strong></p>`);
  if (sair) return void await pedir("sair", { uuid: doc.uuid, manterId: dado.id });
  const formula = estadoFurtividade().config?.danoParado;
  const roll = await rolar(formula && Roll.validate(formula) ? formula : "2d6");
  const { aplicarDano } = await import("../dice/falha-critica.mjs");
  await aplicarDano(doc, roll.total, "pd");
  await card(`<p>${esc(L("SoproPerdeuPD", { nome: doc.name, n: roll.total }))}</p>`);
}

/* -- painel ------------------------------------------------------------------- */

/** Eventos cuja animação este cliente já mostrou. */
const animados = new Set();

export class FurtividadeApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "op2-furtividade",
    classes: ["op2", "op2-furtividade"],
    window: { title: "OP2.Furtividade.Titulo", icon: "fa-solid fa-eye-slash", resizable: true },
    position: { width: 520, height: 620 },
    actions: {
      iniciar: FurtividadeApp.#iniciar,
      novaCena: FurtividadeApp.#novaCena,
      arquivar: FurtividadeApp.#arquivar,
      configurar: FurtividadeApp.#configurar,
      encerrar: FurtividadeApp.#encerrar,
      avancar: () => pedir("avancar"),
      marcadorMais: () => pedir("marcadores", { delta: 1 }),
      marcadorMenos: () => pedir("marcadores", { delta: -1 }),
      rolarAcao: FurtividadeApp.#rolarAcao,
      procurar: FurtividadeApp.#procurar,
      ocultar: (_e, alvo) => pedir("ocultar", { uuid: alvo.dataset.uuid }),
      remover: (_e, alvo) => pedir("remover", { uuid: alvo.dataset.uuid }),
      descartar: FurtividadeApp.#descartar,
      ajustarDados: FurtividadeApp.#ajustarDados,
      ficha: (_e, alvo) => ator(alvo.dataset.uuid)?.sheet?.render(true),
      jogador: FurtividadeApp.#jogador,
      agiu: (_e, alvo) => pedir("agiu", { uuid: alvo.dataset.uuid }),
      avancoMais: (_e, alvo) => pedir("avanco", { uuid: alvo.dataset.uuid, delta: 1 }),
      avancoMenos: (_e, alvo) => pedir("avanco", { uuid: alvo.dataset.uuid, delta: -1 }),
      seguro: (_e, alvo) => pedir("seguro", { uuid: alvo.dataset.uuid }),
      proximaArea: FurtividadeApp.#proximaArea,
      tabela: () => mostrarTabelaMestre(),
    },
  };

  static PARTS = { corpo: { template: "systems/ordem-paranormal-2e/templates/cena/furtividade.hbs" } };

  /** Cena configurada escolhida no seletor (antes de iniciar). */
  configId = null;

  /** O seletor abre na cena que ficou preparada (a última gravada), não na primeira da lista. */
  #cenas(estado) {
    this.configId ??= listarCenas("furtividade").find((c) => c.id === estado.config?.id && !c.arquivada)?.id ?? null;
    const seletor = cenasParaSeletor("furtividade", this.configId);
    this.configId = seletor.cenaEscolhida;
    return seletor;
  }

  static async #iniciar() {
    await pedir("iniciar", { configId: this.configId });
  }

  /** Arquivou: o seletor volta para a próxima cena que ainda vai acontecer. */
  static async #arquivar() {
    const id = this.configId;
    const arquivada = listarCenas("furtividade").find((c) => c.id === id)?.arquivada;
    await arquivarCena("furtividade", id);
    if (!arquivada) this.configId = null;
    this.render();
  }

  static async #novaCena() {
    const id = await novaCena("furtividade");
    if (id) this.configId = id;
    this.render();
  }

  static #configurar() {
    new ConfigCenaApp("furtividade", this.configId).render({ force: true });
  }

  async _prepareContext() {
    const e = estadoFurtividade();
    const gm = game.user.isGM;
    const eventoId = e.evento?.id;
    const animar = eventoId && !animados.has(eventoId);
    const criaturas = e.criaturas.map((c) => {
      const doc = ator(c.uuid);
      const anonima = c.oculta && !gm;
      return {
        uuid: c.uuid, oculta: c.oculta,
        nome: anonima ? L("Anonima") : doc?.name ?? "?",
        img: anonima ? ANONIMO : doc?.img ?? ANONIMO,
      };
    });
    const area = e.ativa ? areaAtual(e.config, e.areaIndice ?? 0) : null;
    const participantes = e.participantes.map((p) => {
      const doc = ator(p.uuid);
      // O mestre não vê valor, forma nem quantidade dos dados de esconderijo.
      const dados = gm ? [] : p.dados
        .filter((d) => !d.perdido || (animar && d.perdido === eventoId))
        .map((d) => ({ id: d.id, sumindo: !!d.perdido, html: iconeResultado({ dado: d.dado, resultado: d.valor }) }));
      return {
        uuid: p.uuid, nome: doc?.name ?? "?", img: doc?.img ?? ANONIMO,
        dono: !gm && !!doc?.isOwner, podeMarcar: gm || !!doc?.isOwner, agiu: !!p.agiu,
        podeAjustar: podeAjustarDados(game.user) && !!doc?.isOwner,
        dados, testou: p.testou,
        discreta: e.ativa && p.discreta === e.rodada,
        encontrado: encontrado(p), dtEsconder: dtDe(e, p.usosEsconder),
        // Travessia: avanços nesta área, se cruzou e se ficou parado em segurança.
        avancos: p.avancos ?? 0,
        cruzou: concluiu(p, area),
        seguro: !!p.seguro,
        agua: !!p.agua,
        preparos: Object.entries(p.bonus ?? {}).filter(([, n]) => n)
          .map(([k, n]) => `+${n} ${game.i18n.localize(`OP2.Pericia.${k}`)}`).join(", "),
        acoesArea: area ? acoesDisponiveis(area, p).map((a) => ({
          ...a, rotuloPericia: game.i18n.localize(`OP2.Pericia.${a.pericia}`),
          dica: [
            `${game.i18n.localize(`OP2.Pericia.${a.pericia}`)} DT ${a.dt}`,
            L(`Travessia.Dica.${a.tipo}`, { n: a.avancos, dano: a.danoFalha || "—", porAvanco: a.porAvanco || "1d6", pericia: a.periciaBonus ? game.i18n.localize(`OP2.Pericia.${a.periciaBonus}`) : "—" }),
            a.tipo === "teste" ? L(a.quando === "sempre" ? "Travessia.SomaSempre" : "Travessia.SomaPassando", { n: a.avancos }) : "",
            a.tipo === "teste" && a.danoFalha ? L("Travessia.DanoFalha", { formula: a.danoFalha }) : "",
            a.tipo === "teste" && a.porAvanco ? L("Travessia.DicaQueda", { porAvanco: a.porAvanco }) : "",
          ].filter(Boolean).join(" · "),
          icone: { equilibrio: "fa-person-falling", salto: "fa-person-falling-burst", preparo: "fa-compass" }[a.tipo]
            ?? (a.estado === "agua" ? "fa-person-swimming" : "fa-person-walking-arrow-right"),
        })) : [],
        pctAvanco: area ? Math.min(100, Math.round(((p.avancos ?? 0) / area.avancos) * 100)) : 0,
      };
    });
    return {
      gm, ativa: e.ativa, rodada: e.rodada, criaturasFase: e.fase === "criaturas",
      podeRolarAcao: e.ativa && e.fase === "criaturas" && (gm || !e.acaoRolada),
      dtDistrair: dtDe(e, e.usosDistrair), criaturas, participantes,
      // O nome da cena e os marcadores contam o que a criatura é e quando fica imune: só o mestre vê.
      nomeCena: gm ? e.config?.nome : "",
      distrairOposto: Boolean(dadosDoAlgoz(e, "intuicao")), usosDistrair: 3 * (e.usosDistrair ?? 0),
      marcadores: gm && e.ativa && e.config?.marcadores?.total > 0
        ? { nome: e.config.marcadores.nome || L("Marcadores"), n: e.marcadores ?? 0, bolinhas: Array.from({ length: Math.max(e.config.marcadores.total, e.marcadores ?? 0) }, (_, i) => ({ cheia: i < (e.marcadores ?? 0) })) } : null,
      travessia: area ? {
        nome: area.nome, n: (e.areaIndice ?? 0) + 1, total: areasDaCena(e.config).length, avancos: area.avancos,
        todos: todosConcluiram(e.participantes, area), ultima: (e.areaIndice ?? 0) + 1 >= areasDaCena(e.config).length,
        penalidade: area.penalidade.aPartir > 0
          ? L("Travessia.PenalidadeRotulo", { nome: area.penalidade.nome || "", n: area.penalidade.aPartir, passos: area.penalidade.passos }) : "",
      } : null,
      ...this.#cenas(e),
      vazio: !criaturas.length && !participantes.length,
    };
  }

  get _dragDrop() {
    return this._op2DragDrop ??= new foundry.applications.ux.DragDrop.implementation({
      dropSelector: ".op2-furt",
      permissions: { drop: () => game.user.isGM },
      callbacks: { drop: this.#aoSoltar.bind(this) },
    });
  }

  _onRender(contexto, opcoes) {
    super._onRender(contexto, opcoes);
    this._dragDrop.bind(this.element);
    this.element.querySelector("[data-seletor-cena]")?.addEventListener("change", (ev) => {
      this.configId = ev.target.value;
      this.render();
    });
    const eventoId = estadoFurtividade().evento?.id;
    if (eventoId && this.element.querySelector(".op2-furt__dado--sumindo")) {
      setTimeout(() => animados.add(eventoId), 2200);
    }
  }

  async #aoSoltar(evento) {
    let dados;
    try { dados = JSON.parse(evento.dataTransfer.getData("text/plain")); } catch { return; }
    if (dados?.type !== "Actor") return;
    const doc = await fromUuid(dados.uuid);
    if (!doc) return;
    const papel = evento.target.closest("[data-zona]")?.dataset.zona
      ?? (doc.type === "personagem" ? "personagem" : "criatura");
    await pedir("adicionar", { uuid: doc.uuid, papel });
  }

  static async #proximaArea() {
    const e = estadoFurtividade();
    const area = areaAtual(e.config, e.areaIndice ?? 0);
    if (!area) return;
    if (!todosConcluiram(e.participantes, area)) {
      const ok = await DialogV2.confirm({ window: { title: L("Travessia.ProximaArea") }, content: `<p>${esc(L("Travessia.NemTodos"))}</p>`, rejectClose: false });
      if (!ok) return;
    }
    await pedir("proximaArea");
  }

  static async #encerrar() {
    const ok = await DialogV2.confirm({ window: { title: L("Encerrar") }, content: `<p>${esc(L("EncerrarPergunta"))}</p>`, rejectClose: false });
    if (ok) await pedir("encerrar");
  }

  static async #rolarAcao() {
    const roll = await rolar("1d10");
    await pedir("acaoCriaturas", { valor: roll.total });
  }

  static async #procurar(_e, alvo) {
    const e = estadoFurtividade();
    const doc = ator(alvo.dataset.uuid);
    // Procurar é Percepção: aparece mesmo quando a ficha não a lista (sem treino, d4).
    const percepcao = { rotulo: game.i18n.localize("OP2.Pericia.percepcao"), die: doc?.system?.resolverChave?.("percepcao")?.dado };
    const fichas = Object.entries({ percepcao, ...(doc?.system?.atributos ?? {}), ...(doc?.system?.pericias ?? {}) })
      .filter(([, v]) => v?.die)
      .map(([k, v]) => ({ rotulo: v.rotulo || game.i18n.localize(`OP2.Atributo.${k}`), faces: facesDe(v.die) }));
    const presets = ["1d6", "1d8", "1d10", "1d12", "2d6", "2d8", "2d10", "3d6", "3d8"];
    const opcoesFicha = fichas.flatMap((f) => [1, 2, 3].map((n) => `<option value="${n}d${f.faces}">${n}d${f.faces} — ${esc(f.rotulo)}</option>`)).join("");
    const resposta = await DialogV2.prompt({
      window: { title: L("ProcurarTitulo", { nome: doc?.name ?? "" }) },
      content: `<div class="op2-furt-procurar">
        <label>${esc(L("Dados"))}<select name="formula">
          ${opcoesFicha ? `<optgroup label="${esc(L("DaFicha"))}">${opcoesFicha}</optgroup>` : ""}
          <optgroup label="${esc(L("DaTabela"))}">${presets.map((f) => `<option>${f}</option>`).join("")}</optgroup>
        </select></label>
        <label>${esc(L("OuFormula"))}<input type="text" name="livre" placeholder="2d8"></label>
        <label>${esc(L("Alvo"))}<select name="alvo"><option value="">${esc(L("Todos"))}</option>
          ${e.participantes.map((p) => `<option value="${p.uuid}">${esc(nomeDe(p.uuid))}</option>`).join("")}</select></label>
      </div>`,
      ok: { label: L("Procurar"), callback: (_ev, b) => ({ formula: b.form.elements.livre.value.trim() || b.form.elements.formula.value, alvo: b.form.elements.alvo.value }) },
      rejectClose: false,
    });
    if (resposta) await pedir("procurar", resposta);
  }

  static async #descartar(_e, alvo) {
    if (!game.user.isGM) return;
    const { uuid, id } = alvo.dataset;
    const ok = await DialogV2.confirm({ window: { title: L("Descartar") }, content: `<p>${esc(L("DescartarPergunta"))}</p>`, rejectClose: false });
    if (ok) await pedir("perder", { uuid, dadoId: id });
  }

  /**
   * Acertar os dados de esconderijo à mão. Só o jogador de confiança, e nos seus; o mestre pode, mas é
   * avisado antes: abrir mostra o que a regra esconde dele. O card diz quem mexeu, nunca os números.
   */
  static async #ajustarDados(_e, alvo) {
    const { uuid } = alvo.dataset;
    const doc = await fromUuid(uuid);
    if (!doc?.isOwner || !podeAjustarDados(game.user)) return;
    if (game.user.isGM) {
      const ok = await DialogV2.confirm({
        window: { title: L("AjustarTitulo", { nome: doc.name }), icon: "fa-solid fa-mask" }, classes: ["op2", "op2-dlg"],
        content: `<p>${esc(L("AjustarAvisoMestre", { nome: doc.name }))}</p>`, rejectClose: false,
      });
      if (!ok) return;
    }
    const p = estadoFurtividade().participantes.find((x) => x.uuid === uuid);
    if (!p) return;
    const { ajustarEsconderijo } = await import("./ajuste-esconderijo.mjs");
    const dados = await ajustarEsconderijo(doc, p.dados);
    if (!dados) return;
    // Uma busca no meio da edição tirou (ou deu) um dado: gravar por cima desfaria a jogada.
    const agora = estadoFurtividade().participantes.find((x) => x.uuid === uuid);
    const ids = (x) => dadosAtivos(x).map((d) => d.id).join();
    if (!agora || ids(agora) !== ids(p)) return void ui.notifications.warn(L("AjustarMudou"));
    await pedir("ajustar", { uuid, dados });
    await card(`<p><i class="fa-solid fa-pen" aria-hidden="true"></i> ${esc(L(game.user.isGM ? "AjustouMestre" : "Ajustou", { nome: doc.name }))}</p>`);
  }

  static async #jogador(_e, alvo) {
    const { uuid, acao } = alvo.dataset;
    const doc = await fromUuid(uuid);
    const estado = estadoFurtividade();
    const p = estado.participantes.find((x) => x.uuid === uuid);
    if (!doc?.isOwner || !p) return;
    // Parado em segurança não age (travessia).
    if (p.seguro) return void ui.notifications.warn(L("Travessia.EmSegurancaNaoAge"));
    await ACOES_JOGADOR[acao]?.(doc, estado, p, alvo.dataset);
  }
}

let painel = null;
export function abrirFurtividade() {
  painel ??= new FurtividadeApp();
  painel.render({ force: true });
  return painel;
}

/* -- vinheta e animações ------------------------------------------------------ */

/** Quem pediu a vinheta (furtividade, perseguição): ela fica enquanto houver algum. */
const fontesVinheta = new Set();
export function ligarVinheta(fonte, ativa) {
  if (ativa) fontesVinheta.add(fonte);
  else fontesVinheta.delete(fonte);
  atualizarVinheta(fontesVinheta.size > 0);
}

function atualizarVinheta(ativa) {
  let vinheta = document.getElementById("op2-vinheta-furtividade");
  const ligar = ativa && game.settings.get(SYSTEM_ID, "vinhetaFurtividade");
  if (!ligar) return void vinheta?.classList.remove("ativa");
  if (!vinheta) {
    vinheta = document.createElement("div");
    vinheta.id = "op2-vinheta-furtividade";
    vinheta.className = "op2-vinheta";
    vinheta.innerHTML = `<span class="op2-vinheta__nevoa n1"></span><span class="op2-vinheta__nevoa n2"></span><span class="op2-vinheta__nevoa n3"></span>`;
    // Logo depois do canvas: cobre o mapa, mas fica embaixo da interface.
    const board = document.getElementById("board");
    if (board) board.after(vinheta);
    else document.body.prepend(vinheta);
  }
  requestAnimationFrame(() => vinheta.classList.add("ativa"));
}

/** Tela de "encontrado": vulto, garras e o retrato manchando de vermelho. */
export function mostrarEncontrado(uuid, rotulo = null) {
  const doc = ator(uuid);
  if (!doc) return;
  const el = document.createElement("div");
  el.className = "op2 op2-encontrado";
  el.innerHTML = `
    <div class="op2-encontrado__flash"></div>
    <div class="op2-encontrado__retrato"><img src="${esc(doc.img)}" alt="">
      <img class="op2-encontrado__garras" src="${EFEITOS}/garras.webp" alt="">
    </div>
    <div class="op2-encontrado__texto"><small>${esc(rotulo ?? L("Encontrado"))}</small><strong>${esc(doc.name)}</strong></div>`;
  document.body.append(el);
  tocarAviso();
  setTimeout(() => el.remove(), 4600);
}

function tocarAviso() {
  tocarBatimento(4.4);
}

/**
 * Batimento cardíaco gerado na hora (sem arquivo): grave, abafado, começando
 * em ~52 bpm e subindo só até ~88 bpm, com uma batida que "falha" no meio e um
 * zumbido baixo por baixo. Volume baixo, pelo volume de interface do Foundry.
 * @param {number} duracao segundos
 */
export function tocarBatimento(duracao = 4.4) {
  try {
    const Contexto = window.AudioContext ?? window.webkitAudioContext;
    if (!Contexto) return;
    let volume = 0.5;
    try { volume = game.settings.get("core", "globalInterfaceVolume") ?? 0.5; } catch { /* sem o setting */ }
    if (volume <= 0) return;
    const ctx = new Contexto();
    const t = ctx.currentTime;
    const mestre = ctx.createGain();
    mestre.gain.setValueAtTime(0.0001, t);
    mestre.gain.exponentialRampToValueAtTime(0.26 * volume, t + 0.3);
    mestre.gain.setValueAtTime(0.26 * volume, t + duracao - 0.8);
    mestre.gain.linearRampToValueAtTime(0.0001, t + duracao);
    mestre.connect(ctx.destination);
    const filtro = ctx.createBiquadFilter();
    filtro.type = "lowpass";
    filtro.frequency.value = 140;
    filtro.connect(mestre);

    // Zumbido grave que cresce devagar (a "pressão" no ouvido).
    const zumbido = ctx.createOscillator();
    const gZumbido = ctx.createGain();
    zumbido.type = "sine";
    zumbido.frequency.setValueAtTime(38, t);
    zumbido.frequency.linearRampToValueAtTime(44, t + duracao);
    gZumbido.gain.setValueAtTime(0.0001, t);
    gZumbido.gain.exponentialRampToValueAtTime(0.18, t + duracao * 0.8);
    zumbido.connect(gZumbido).connect(filtro);
    zumbido.start(t);
    zumbido.stop(t + duracao);

    const pulsar = (inicio, freq, forca) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(freq * 1.6, t + inicio);
      o.frequency.exponentialRampToValueAtTime(freq, t + inicio + 0.1);
      g.gain.setValueAtTime(0.0001, t + inicio);
      g.gain.exponentialRampToValueAtTime(forca, t + inicio + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + inicio + 0.38);
      o.connect(g).connect(filtro);
      o.start(t + inicio);
      o.stop(t + inicio + 0.4);
    };
    let inicio = 0.1;
    let intervalo = 1.15;
    let batida = 0;
    while (inicio < duracao - 0.5) {
      const forca = 0.75 + 0.25 * (inicio / duracao);
      pulsar(inicio, 55, forca);
      pulsar(inicio + 0.24, 46, forca * 0.6);
      batida++;
      // Uma batida "falha" (pausa mais longa) no meio: o susto de quem prende o fôlego.
      inicio += batida === 3 ? intervalo * 1.6 : intervalo;
      intervalo = Math.max(0.68, intervalo * 0.92);
    }
    setTimeout(() => ctx.close(), (duracao + 0.5) * 1000);
  } catch (erro) {
    console.warn(`${SYSTEM_ID} | som de aviso`, erro);
  }
}

let ultimoEvento = null;
let estavaAtiva = false;

function aoMudar(valor) {
  const e = { ...VAZIO(), ...(valor ?? {}) };
  ligarVinheta("furtividade", e.ativa);
  if (e.ativa && !estavaAtiva) abrirFurtividade();
  estavaAtiva = e.ativa;
  atualizarBotao(e.ativa);
  if (painel?.rendered) painel.render();
  if (e.evento?.id && e.evento.id !== ultimoEvento) {
    ultimoEvento = e.evento.id;
    (e.evento.descobertos ?? []).forEach((uuid, i) => setTimeout(() => mostrarEncontrado(uuid), 900 + i * 4700));
  }
}

/* -- botão flutuante e registro ---------------------------------------------- */

function posicionarBotao() {
  const botao = document.getElementById("op2-botao-furtividade");
  if (botao) botao.style.right = `${(document.getElementById("sidebar")?.getBoundingClientRect().width ?? 0) + 12}px`;
}

function atualizarBotao(ativa) {
  const botao = document.getElementById("op2-botao-furtividade");
  // Jogador só vê o botão com a cena ativa (style direto: a regra do botão não está na camada).
  if (botao) botao.style.display = game.user.isGM || ativa ? "" : "none";
}

function criarBotao() {
  if (document.getElementById("op2-botao-furtividade")) return;
  const botao = document.createElement("button");
  botao.id = "op2-botao-furtividade";
  botao.type = "button";
  botao.className = "op2 op2-botao-flutuante op2-botao-flutuante--furtividade";
  botao.dataset.tooltip = L("Titulo");
  botao.dataset.tooltipDirection = "LEFT";
  botao.innerHTML = `<i class="fa-solid fa-eye-slash" aria-hidden="true"></i>`;
  botao.addEventListener("click", () => (painel?.rendered ? painel.close() : abrirFurtividade()));
  document.body.appendChild(botao);
  posicionarBotao();
  document.getElementById("sidebar")?.addEventListener("transitionend", posicionarBotao);
}

/** aeris-damage-vignette lê o PV por caminho; o padrão dele é o do D&D. */
async function ajustarVinhetaDeDano() {
  const modulo = "aeris-damage-vignette";
  if (!game.user.isGM || !game.modules.get(modulo)?.active) return;
  const caminhos = { hpPathValue: ["system.attributes.hp.value", "system.recursos.pv.value"], hpPathMax: ["system.attributes.hp.max", "system.recursos.pv.max"] };
  for (const [chave, [padrao, nosso]] of Object.entries(caminhos)) {
    try {
      if (game.settings.get(modulo, chave) === padrao) await game.settings.set(modulo, chave, nosso);
    } catch { /* versão do módulo sem esse setting */ }
  }
}

export function registrarFurtividade() {
  game.settings.register(SYSTEM_ID, CHAVE, { scope: "world", config: false, type: Object, default: {}, onChange: aoMudar });
  game.settings.register(SYSTEM_ID, "vinhetaFurtividade", {
    name: "OP2.Furtividade.VinhetaNome", hint: "OP2.Furtividade.VinhetaDica",
    scope: "client", config: true, type: Boolean, default: true,
    onChange: () => atualizarVinheta(fontesVinheta.size > 0),
  });
  registrarAcaoDeMestre("op2Furtividade", executar);
  registrarAcaoDeChat("furtividade-sopro", soproNaNuca);
  Hooks.on("renderChatMessageHTML", ligarBotaoExecutar);
  registrarAcaoDeTodos("op2FurtSorteio", animarSorteio);

  Hooks.once("ready", () => {
    void garantirFurtividadesPadrao();
    precarregarEfeitos();
    const e = estadoFurtividade();
    ultimoEvento = e.evento?.id ?? null;
    if (ultimoEvento) animados.add(ultimoEvento);
    estavaAtiva = e.ativa;
    criarBotao();
    atualizarBotao(e.ativa);
    ligarVinheta("furtividade", e.ativa);
    ajustarVinhetaDeDano();
  });
  Hooks.on("collapseSidebar", () => setTimeout(posicionarBotao, 400));
  Hooks.on("updateActor", () => { if (painel?.rendered) painel.render(); });
  Hooks.on("op2CenasConfig", () => { if (painel?.rendered) painel.render(); });
}
