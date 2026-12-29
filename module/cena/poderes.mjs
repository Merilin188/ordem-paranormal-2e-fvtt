/**
 * Poderes automatizados das fichas do playtest 2 (Rhiona, Rowan, Cavan, Malik, Sira,
 * Sorcha, Cormac e o Arsenal de Herborista) e do playtest Gamma (Raven, Heitor, Amanda,
 * Antônio e Val).
 *
 * Cada habilidade declara `system.automacao` (uma chave daqui). O que é escolha do
 * jogador vira botão (Usar), janela antes/depois do teste ou botão no card do chat;
 * o que é passivo entra sozinho no cálculo (armadura, passo, crítico com 5…).
 */
import { custoReal } from "./gasto-pd.mjs";
import { estadoFurtividade } from "./furtividade.mjs";
import { ajustesDoTeste, dadosDoPlano, quemPodeProntidao } from "./poderes-regras.mjs";
import { estadoPerseguicao } from "./perseguicao.mjs";
import { estaAtiva, investigacaoAtiva, investigacoesAtivas } from "./investigacao-ativa.mjs";
import { SYSTEM_ID, patamarDoNivel } from "../config.mjs";
import { comoMestre, registrarAcaoDeMestre } from "../ui/socket.mjs";
import { registrarAcaoDeChat } from "../ui/chat.mjs";

const { DialogV2 } = foundry.applications.api;
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const P = (chave, dados) => (dados ? game.i18n.format(`OP2.Poder.${chave}`, dados) : game.i18n.localize(`OP2.Poder.${chave}`));

export const AUTOMACOES = [
  "", "analise", "leituraCombate", "segredoAco", "prontidao", "esquiva", "lobo", "curandeiro", "mentoria",
  "impetoFervilhante", "antecipacao", "sorrateiro", "guardia", "instinto", "heranca", "plano", "arsenal",
  // Agentes do playtest Gamma (A Noite do Krampus).
  "observador", "olharInfalivel", "obcecado", "estoico", "incansavel", "sextoSentido", "socorrista", "bonusDeCura",
];

/** Habilidades sem custo que valem sempre: já vêm marcadas no diálogo do teste em que se aplicam. */
export const SEMPRE_LIGADAS = ["observador", "obcecado", "estoico"];

/** PD que o Estoico recupera no primeiro teste de trauma da cena. */
const PD_DO_ESTOICO = 9;

/** Automações que têm botão "Usar" na ficha. */
export const USAVEIS = ["analise", "curandeiro", "mentoria", "guardia", "plano", "arsenal", "antecipacao", "incansavel", "sextoSentido", "socorrista"];

export const poderDe = (ator, automacao) => ator?.items?.find((i) => i.type === "habilidade" && i.system.automacao === automacao) ?? null;

async function card(ator, titulo, texto, extra = "") {
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: ator }),
    content: `<div class="op2 op2-card op2-poder-card">
      <header class="op2-card__topo"><span class="op2-tag op2-tag--pequena">${esc(titulo)}</span></header>
      <p class="op2-card__texto">${texto}</p>${extra}</div>`,
    flags: { [SYSTEM_ID]: { tipo: "poder", atorId: ator.id } },
  });
}

async function pagarPD(ator, preco) {
  const pd = ator.system.recursos.pd.value;
  const custo = custoReal(ator, preco);
  if (pd < custo) {
    ui.notifications.warn(P("SemPD", { custo }));
    return false;
  }
  await ator.update({ "system.recursos.pd.value": pd - custo });
  if (custo > preco) ui.notifications.info(game.i18n.format("OP2.Motivo.AlquebradoGasto", { nome: ator.name, custo, preco }));
  return true;
}

function escolherAtor(titulo, atores, rotulo) {
  if (!atores.length) return Promise.resolve(null);
  const opcoes = atores.map((a) => `<option value="${a.id}">${esc(a.name)}</option>`).join("");
  return DialogV2.prompt({
    window: { title: titulo },
    classes: ["op2", "op2-ferr-dialogo"],
    content: `<div class="form-group"><label>${esc(rotulo)}</label><select name="alvo">${opcoes}</select></div>`,
    ok: { callback: (_e, b) => b.form.elements.alvo.value },
    rejectClose: false,
  }).then((id) => (id ? game.actors.get(id) : null));
}

const aliados = (ator) => game.actors.filter((a) => a.type === "personagem" && a.id !== ator.id);

/* ================== usar (botão da ficha) ================== */

export async function usarPoder(ator, item) {
  switch (item.system.automacao) {
    case "analise": return ganharMarcadores(ator, item, 2, P("AnaliseAcao"));
    case "curandeiro": return curar(ator, item);
    case "mentoria": return mentorar(ator, item);
    case "guardia": {
      if (!(await pagarPD(ator, 2))) return null;
      return card(ator, item.name, P("GuardiaUso", { nome: esc(ator.name) }));
    }
    case "plano": return planoEstrategico(ator, item);
    case "arsenal": return usarArsenal(ator, item);
    case "antecipacao": return anteciparNoCombate(ator);
    case "incansavel": return incansavel(ator, item);
    case "sextoSentido": return sextoSentido(ator, item);
    case "socorrista": return curar(ator, item, { dt: 10, paralisa: true });
    default: return null;
  }
}

/* ---- Antecipação Tática: uma rodada a mais, antes de todos, no início do combate ---- */

/**
 * Pode antecipar: combate na primeira rodada, personagem com a habilidade, ainda não
 * usou neste combate. Pura, para a janela de declaração e para o teste.
 */
export function podeAntecipar({ rodada, temHabilidade, jaUsou, ehNpc }) {
  return Boolean(temHabilidade) && !ehNpc && !jaUsou && Number(rodada) <= 1;
}

export const antecipadosDe = (combate) => combate?.getFlag(SYSTEM_ID, "antecipados") ?? [];

/**
 * Gasta 2 PD e põe uma cópia do combatente na fase "Antecipação" (antes de todos)
 * — o original continua na fase que o jogador declarou. A cópia sai do combate no
 * começo da rodada 2.
 */
export async function anteciparNoCombate(ator, combate = game.combat) {
  const item = poderDe(ator, "antecipacao");
  if (!item) return null;
  const combatente = combate?.combatants.find((c) => c.actor?.id === ator.id && !c.getFlag(SYSTEM_ID, "antecipacao"));
  const pode = combate?.started && combatente && podeAntecipar({
    rodada: combate.round, temHabilidade: true, jaUsou: antecipadosDe(combate).includes(ator.id), ehNpc: false,
  });
  if (!pode) return void ui.notifications.warn(P("AntecipacaoSoNoInicio"));
  if (!(await pagarPD(ator, 2))) return null;
  await comoMestre("op2Antecipar", { combateId: combate.id, combatenteId: combatente.id });
  return card(ator, item.name, P("AntecipacaoUso", { nome: esc(ator.name) }));
}

async function criarAntecipacao({ combateId, combatenteId }) {
  const combate = game.combats.get(combateId);
  const c = combate?.combatants.get(combatenteId);
  if (!c) return;
  const usados = antecipadosDe(combate);
  if (usados.includes(c.actorId)) return;
  await combate.setFlag(SYSTEM_ID, "antecipados", [...usados, c.actorId]);
  await combate.createEmbeddedDocuments("Combatant", [{
    tokenId: c.tokenId, sceneId: c.sceneId, actorId: c.actorId, hidden: c.hidden, initiative: 4,
    flags: { [SYSTEM_ID]: { antecipacao: true, origem: c.id } },
  }]);
}

/* ---- Análise: marcadores (máx. 4), +2 por ação, +1 ao se defender ---- */

export async function ganharMarcadores(ator, item, n, motivo) {
  const atual = item.system.marcadores ?? 0;
  const novo = Math.min(4, atual + n);
  await item.update({ "system.marcadores": novo });
  await card(ator, item.name, P("MarcadoresGanhos", { nome: esc(ator.name), n: novo - atual, total: novo, motivo: esc(motivo) }));
}

/**
 * Leitura de Combate: gastar a ação para se defender dá 1 marcador de análise — uma
 * vez por rodada, venha de "Defender-se" declarado ou da resposta a um ataque.
 */
export async function leituraDeCombate(ator) {
  const analise = poderDe(ator, "analise");
  if (!analise || !poderDe(ator, "leituraCombate")) return;
  const rodada = chaveDaRodada();
  if (ator.getFlag(SYSTEM_ID, "leituraRodada") === rodada) return;
  await ator.setFlag(SYSTEM_ID, "leituraRodada", rodada);
  await ganharMarcadores(ator, analise, 1, game.i18n.localize("OP2.Poder.LeituraMotivo"));
}

/**
 * Depois de rolar: gastar marcadores de análise (±1 por marcador num dado, até o máximo
 * do dado). Também aplica a Mentoria pendente (trocar um dado pela RA do mentor).
 * Mexe direto nos resultados do roll.
 */
export async function ajustarDepoisDaRolagem(ator, roll) {
  const analise = poderDe(ator, "analise");
  const marcadores = analise?.system.marcadores ?? 0;
  const mentoria = ator.system.estado?.mentoria ?? 0;
  if (!marcadores && !mentoria) return;

  const dados = roll.dice.map((termo, i) => ({ i, faces: termo.faces, valor: termo.results[0].result, rotulo: roll.componentes[i]?.rotulo ?? `d${termo.faces}` }));
  const resultado = await new Promise((resolver) => {
    const estado = { valores: dados.map((d) => d.valor), gastos: 0, mentoriaEm: null };
    const linhas = () => dados.map((d) => `
      <div class="op2-analise__dado">
        <span class="op2-analise__rotulo">${esc(d.rotulo)} (d${d.faces})</span>
        ${marcadores ? `<button type="button" data-menos="${d.i}">−</button>` : ""}
        <strong data-valor="${d.i}">${estado.valores[d.i]}</strong>
        ${marcadores ? `<button type="button" data-mais="${d.i}">+</button>` : ""}
        ${mentoria ? `<button type="button" data-mentoria="${d.i}" title="${esc(P("MentoriaTrocar", { ra: mentoria }))}">→ ${mentoria}</button>` : ""}
      </div>`).join("");
    const dialogo = new DialogV2({
      window: { title: P("AjustarTitulo"), icon: "fa-solid fa-magnifying-glass-chart" },
      classes: ["op2", "op2-analise"],
      content: `<p>${marcadores ? P("AnaliseAjuda", { n: marcadores }) : ""} ${mentoria ? P("MentoriaAjuda", { ra: mentoria }) : ""}</p>
        <div class="op2-analise__dados">${linhas()}</div>
        <p class="op2-analise__restantes" data-restantes></p>`,
      buttons: [{ action: "ok", label: P("Confirmar"), default: true }],
      submit: () => resolver(estado),
    });
    dialogo.addEventListener("close", () => resolver(estado), { once: true });
    dialogo.render({ force: true }).then(() => {
      const raiz = dialogo.element;
      const atualizar = () => {
        for (const d of dados) raiz.querySelector(`[data-valor="${d.i}"]`).textContent = estado.valores[d.i];
        const r = raiz.querySelector("[data-restantes]");
        if (r && marcadores) r.textContent = P("MarcadoresRestantes", { n: marcadores - estado.gastos });
      };
      const mexer = (i, delta) => {
        const d = dados[i];
        const novo = Math.max(1, Math.min(d.faces, estado.valores[i] + delta));
        // Cada marcador é ±1; voltar em direção ao valor rolado devolve o marcador.
        const custoAntes = Math.abs(estado.valores[i] - d.valor);
        const custoDepois = Math.abs(novo - d.valor);
        if (estado.gastos - custoAntes + custoDepois > marcadores) return;
        estado.gastos += custoDepois - custoAntes;
        estado.valores[i] = novo;
        atualizar();
      };
      raiz.querySelectorAll("[data-mais]").forEach((b) => b.addEventListener("click", () => mexer(Number(b.dataset.mais), 1)));
      raiz.querySelectorAll("[data-menos]").forEach((b) => b.addEventListener("click", () => mexer(Number(b.dataset.menos), -1)));
      raiz.querySelectorAll("[data-mentoria]").forEach((b) => b.addEventListener("click", () => {
        const i = Number(b.dataset.mentoria);
        estado.mentoriaEm = i;
        estado.valores[i] = Math.min(dados[i].faces, mentoria);
        raiz.querySelectorAll("[data-mentoria]").forEach((x) => { x.disabled = true; });
        atualizar();
      }));
      atualizar();
    });
  });

  roll.dice.forEach((termo, i) => { termo.results[0].result = resultado.valores[i]; });
  // O card conta o que mudou (como a nota da Prontidão); fica no roll e sobrevive a re-renders.
  const ajustes = ajustesDoTeste(ator.name, dados.map((d) => d.valor), resultado.valores, resultado.gastos, resultado.mentoriaEm, mentoria);
  if (ajustes.length) roll.options.ajustes = [...(roll.options.ajustes ?? []), ...ajustes];
  if (resultado.gastos && analise) await analise.update({ "system.marcadores": marcadores - resultado.gastos });
  if (mentoria) await ator.update({ "system.estado.mentoria": 0 });
}

/* ---- Espectro, o lobo: dado do lobo tirou 1 → machucado até o fim da cena ---- */

export async function conferirLobo(ator, roll) {
  const lobo = poderDe(ator, "lobo");
  if (!lobo) return;
  const i = roll.componentes.findIndex((c) => c.chave === `extra.${lobo.id}`);
  if (i < 0 || roll.dice[i]?.results[0]?.result !== 1) return;
  await lobo.update({ "system.machucadoNaCena": true });
  await card(ator, lobo.name, P("LoboMachucado", { nome: esc(ator.name) }));
}

/* ---- Plano Estratégico: passou = +1d6, e +1d6 a cada 3 pontos acima da DT ---- */

async function planoEstrategico(ator, item) {
  if (!(await pagarPD(ator, 3))) return null;
  const { rolarTeste } = await import("../dice/teste.mjs");
  const chave = Object.keys(ator.system.aptidoes ?? {}).find((k) => /guerra/i.test(k) || /guerra/i.test(ator.system.aptidoes[k]?.rotulo ?? "")) ?? "tatica";
  const roll = await rolarTeste(ator, { chavePericia: `aptidao.${chave}`, dt: 7, contexto: item.name });
  if (!roll) return null;
  const n = dadosDoPlano(roll.total, roll.sucesso);
  if (!n) return card(ator, item.name, P("PlanoFalhou", { nome: esc(ator.name) }));
  const grupo = [ator, ...aliados(ator)];
  for (const a of grupo) await comoMestre("op2DarBonusPlano", { atorId: a.id, n });
  return card(ator, item.name, P("PlanoSucesso", { nome: esc(ator.name), n }));
}

/** Antes do teste: usar dados do Plano Estratégico (d6 cada). Devolve quantos. */
export async function escolherBonusPlano(ator, espaco) {
  const disponiveis = ator.system.estado?.bonusPlano ?? 0;
  if (!disponiveis || espaco <= 0) return 0;
  const max = Math.min(disponiveis, espaco);
  const opcoes = Array.from({ length: max + 1 }, (_, i) => `<option value="${i}">${i}</option>`).join("");
  const n = await DialogV2.prompt({
    window: { title: P("PlanoTitulo"), icon: "fa-solid fa-chess-knight" },
    classes: ["op2", "op2-ferr-dialogo"],
    content: `<p>${P("PlanoPergunta", { n: disponiveis })}</p><div class="form-group"><label>d6</label><select name="n">${opcoes}</select></div>`,
    ok: { label: P("Confirmar"), callback: (_e, b) => Number(b.form.elements.n.value) },
    rejectClose: false,
  });
  const usar = Number(n) || 0;
  if (usar) await ator.update({ "system.estado.bonusPlano": disponiveis - usar });
  return usar;
}

/* ---- Curandeiro: ação + 2 PD, Medicina DT 7, cura = RA; 1×/cena por alvo ---- */

async function curar(ator, item, { dt = 7, paralisa = false } = {}) {
  const jaCurados = new Set(item.system.alvosNaCena ?? []);
  const candidatos = aliados(ator).filter((a) => !jaCurados.has(a.id));
  if (!candidatos.length) return void ui.notifications.warn(P("CurandeiroSemAlvo"));
  const alvo = await escolherAtor(item.name, candidatos, P("Aliado"));
  if (!alvo) return null;
  if (!(await pagarPD(ator, 2))) return null;
  const { rolarTeste } = await import("../dice/teste.mjs");
  const roll = await rolarTeste(ator, { chavePericia: "medicina", dt, contexto: `${item.name} → ${alvo.name}` });
  if (!roll) return null;
  await item.update({ "system.alvosNaCena": [...jaCurados, alvo.id] });
  if (!roll.sucesso) return card(ator, item.name, P("CurandeiroFalhou", { nome: esc(alvo.name) }));
  const bonus = bonusDeCura(ator);
  const total = roll.ra + bonus.valor;
  await comoMestre("op2Curar", { atorId: alvo.id, recurso: "pv", quantidade: total });
  return card(ator, item.name, [
    P("CurandeiroCurou", { nome: esc(alvo.name), n: total }),
    bonus.valor ? P("BonusDeCuraNota", { ra: roll.ra, bonus: bonus.valor, habilidade: esc(bonus.nome) }) : "",
    paralisa ? P("SocorristaParado", { nome: esc(alvo.name) }) : "",
  ].filter(Boolean).join(" "));
}

/**
 * Vocação Curandeiro (Gamma): todo efeito de cura de quem a tem cura mais, pelo patamar
 * (+2, +3, +4, +5). Sem a vocação, zero.
 */
export function bonusDeCura(ator) {
  const item = poderDe(ator, "bonusDeCura");
  return item ? { valor: 2 + patamarDoNivel(ator.system?.nivel ?? 1), nome: item.name } : { valor: 0, nome: "" };
}

/* ---- Uma vez por cena: Incansável e Sexto Sentido ---- */

function jaUsadoNaCena(item) {
  if (!item.system.usadoNaCena) return false;
  ui.notifications.warn(P("JaUsadoNaCena", { habilidade: item.name }));
  return true;
}

/** Incansável: 5 PV por uma ação extra, uma vez por cena de conflito. */
async function incansavel(ator, item) {
  if (jaUsadoNaCena(item)) return null;
  const pv = ator.system.recursos.pv.value;
  if (pv <= 5) return void ui.notifications.warn(P("IncansavelSemPV"));
  const ok = await DialogV2.confirm({
    window: { title: item.name, icon: "fa-solid fa-person-running" }, classes: ["op2", "op2-ferr-dialogo"],
    content: `<p>${P("IncansavelPergunta", { nome: esc(ator.name) })}</p>`, rejectClose: false,
  });
  if (!ok) return null;
  await ator.update({ "system.recursos.pv.value": pv - 5 });
  await item.update({ "system.usadoNaCena": true });
  return card(ator, item.name, P("IncansavelUso", { nome: esc(ator.name) }));
}

/**
 * Sexto Sentido: 3 PD, Intuição DT 10. Passou: uma dica do mestre OU um d10 de bônus até
 * o fim da cena. O d10 fica guardado na habilidade (`marcadores: 1`) e aparece no diálogo
 * do teste; usado, some.
 */
async function sextoSentido(ator, item) {
  if (jaUsadoNaCena(item)) return null;
  if (!(await pagarPD(ator, 3))) return null;
  await item.update({ "system.usadoNaCena": true });
  const { rolarTeste } = await import("../dice/teste.mjs");
  const roll = await rolarTeste(ator, { chavePericia: "intuicao", dt: 10, contexto: item.name });
  if (!roll) return null;
  if (!roll.sucesso) return card(ator, item.name, P("SextoFalhou", { nome: esc(ator.name) }));
  return card(ator, item.name, P("SextoSucesso", { nome: esc(ator.name) }), `<div class="op2-card__acoes" data-op2-gm>
    <button type="button" class="op2-botao op2-botao--pequeno" data-op2-acao="sexto-sentido" data-ator-id="${ator.id}" data-escolha="dado">${P("SextoDado")}</button>
    <button type="button" class="op2-botao op2-botao--pequeno op2-botao--fantasma" data-op2-acao="sexto-sentido" data-ator-id="${ator.id}" data-escolha="dica">${P("SextoDica")}</button></div>`);
}

/** O mestre decide: o d10 de bônus ou a dica (que ele conta à mesa). */
async function resolverSextoSentido(ator, dataset) {
  const item = poderDe(ator, "sextoSentido");
  if (!item || !game.user.isGM) return;
  const dado = dataset.escolha === "dado";
  if (dado) await item.update({ "system.marcadores": 1 });
  const mensagem = game.messages.get(dataset.mensagemId);
  const texto = P(dado ? "SextoDadoFeito" : "SextoDicaFeito", { nome: esc(ator.name) });
  await mensagem?.update({ content: mensagem.content.replace(/<div class="op2-card__acoes"[\s\S]*$/, `<p class="op2-ajuda">${texto}</p></div>`) });
}

/** O d10 do Sexto Sentido é um só: usado num teste, some. */
export async function gastarSextoSentido(ator, habilidades = []) {
  const sexto = poderDe(ator, "sextoSentido");
  if (sexto?.system.marcadores && habilidades.includes(sexto.id)) await sexto.update({ "system.marcadores": 0 });
}

/** Estoico: na primeira vez que testa trauma na cena, recupera 9 PD (antes de rolar). */
export async function recuperacaoDoEstoico(ator) {
  const item = poderDe(ator, "estoico");
  if (!item || item.system.usadoNaCena) return;
  await item.update({ "system.usadoNaCena": true });
  const pd = ator.system.recursos.pd;
  const novo = Math.min(pd.max, pd.value + PD_DO_ESTOICO);
  await ator.update({ "system.recursos.pd.value": novo });
  await card(ator, item.name, P("EstoicoRecupera", { nome: esc(ator.name), n: novo - pd.value }));
}

/* ---- Mentoria: ao ajudar, teste DT 7; se passar, o aliado troca um dado pela RA ---- */

async function mentorar(ator, item) {
  const alvo = await escolherAtor(item.name, aliados(ator), P("Aliado"));
  if (!alvo) return null;
  const { rolarTeste } = await import("../dice/teste.mjs");
  const { escolherPericiaSimples } = await import("../ui/ferramentas-testes.mjs");
  const chave = await escolherPericiaSimples(ator, P("MentoriaPericia"));
  if (!chave) return null;
  const roll = await rolarTeste(ator, { chavePericia: chave, dt: 7, contexto: `${item.name} → ${alvo.name}` });
  if (!roll) return null;
  if (!roll.sucesso) return card(ator, item.name, P("MentoriaFalhou", { nome: esc(alvo.name) }));
  await comoMestre("op2DarMentoria", { atorId: alvo.id, ra: roll.ra });
  return card(ator, item.name, P("MentoriaSucesso", { nome: esc(alvo.name), ra: roll.ra }));
}

/* ---- Arsenal de Herborista: três preparados de uso único ---- */

const PREPARADOS = ["tonico", "balsamo", "vespa"];

async function usarArsenal(ator, item) {
  const usados = item.system.arsenal ?? {};
  const restantes = PREPARADOS.filter((p) => !usados[p]);
  if (!restantes.length) return void ui.notifications.warn(P("ArsenalVazio"));
  const botoes = restantes.map((p) => ({ action: p, label: P(`Arsenal.${p}`), icon: p === "vespa" ? "fa-solid fa-bug" : "fa-solid fa-leaf" }));
  const escolha = await DialogV2.wait({
    window: { title: item.name, icon: "fa-solid fa-seedling" },
    classes: ["op2", "op2-dlg"],
    content: `<p>${P("ArsenalPergunta")}</p><ul>${restantes.map((p) => `<li><strong>${P(`Arsenal.${p}`)}:</strong> ${P(`Arsenal.${p}Texto`)}</li>`).join("")}</ul>`,
    buttons: botoes,
    rejectClose: false,
  });
  if (!restantes.includes(escolha)) return null;
  const todos = game.actors.filter((a) => ["personagem", "npc", "criatura"].includes(a.type));
  const alvo = await escolherAtor(P(`Arsenal.${escolha}`), escolha === "vespa" ? todos.filter((a) => a.id !== ator.id) : todos, P("Alvo"));
  if (!alvo) return null;
  await item.update({ [`system.arsenal.${escolha}`]: true });

  if (escolha === "tonico") {
    await comoMestre("op2AumentoTemporario", { atorId: alvo.id, atributo: "fisico" });
    return card(ator, P("Arsenal.tonico"), P("Arsenal.tonicoUso", { alvo: esc(alvo.name) }));
  }
  if (escolha === "balsamo") {
    const roll = await new Roll("2d4").evaluate();
    const { mostrarDados3D } = await import("../dice/teste.mjs");
    await mostrarDados3D(roll);
    await comoMestre("op2Curar", { atorId: alvo.id, recurso: "pv", quantidade: roll.total });
    const aviso = alvo.id === ator.id ? "" : ` ${P("Arsenal.balsamoParado", { alvo: esc(alvo.name) })}`;
    return card(ator, P("Arsenal.balsamo"), P("Arsenal.balsamoUso", { alvo: esc(alvo.name), n: roll.total }) + aviso);
  }
  // Pote de vespa: Sobrevivência como ataque à distância; dano RA+1.
  const { rolarTeste } = await import("../dice/teste.mjs");
  const roll = await rolarTeste(ator, { chavePericia: "sobrevivencia", dt: 7, contexto: `${P("Arsenal.vespa")} → ${alvo.name}` });
  if (!roll) return null;
  if (!roll.sucesso) return card(ator, P("Arsenal.vespa"), P("Arsenal.vespaErrou", { alvo: esc(alvo.name) }));
  const dano = roll.ra + 1;
  return card(ator, P("Arsenal.vespa"), P("Arsenal.vespaAcertou", { alvo: esc(alvo.name), dano }),
    `<div class="op2-card__acoes"><button type="button" class="op2-botao op2-botao--pequeno op2-botao--perigo" data-op2-gm
      data-op2-acao="aplicar-dano-alvo" data-ator-id="${alvo.id}" data-quantidade="${dano}" data-recurso="pv">${P("AplicarDano", { dano })}</button></div>`);
}

/* ================== Prontidão: rerrolar um dado (2 PD, 1×/rodada) ================== */

/**
 * A rodada que vale agora: combate iniciado, senão cena de furtividade ativa,
 * senão a investigação ativa. Cada cena entra na chave pelo id, para a rodada 1
 * de uma cena nova não parecer a rodada 1 da anterior.
 */
export function chaveDaRodada() {
  if (game.combat?.started) return `c${game.combat.id}.${game.combat.round}`;
  const furtividade = estadoFurtividade();
  if (furtividade.ativa) return `f${furtividade.cenaId ?? ""}.${furtividade.rodada}`;
  const perseguicao = estadoPerseguicao();
  if (perseguicao.ativa) return `p${perseguicao.cenaId ?? ""}.${perseguicao.rodada}`;
  const investigacao = investigacaoAtiva();
  return `i${investigacao?.id ?? ""}.${investigacao?.system?.rodada ?? 0}`;
}

/**
 * A rodada que limita a Prontidão. Sem nada contando rodadas (fora de combate e de cena em jogo) a chave
 * nunca mudaria, e um uso travava a habilidade para sempre: aí o limite é uma vez por teste.
 */
function rodadaDaProntidao(mensagemId) {
  if (game.combat?.started || estadoFurtividade().ativa || estadoPerseguicao().ativa) return chaveDaRodada();
  // O mestre pode estar olhando uma cena que ainda prepara: vale a que está em jogo.
  const vendo = investigacaoAtiva();
  const emJogo = vendo && estaAtiva(vendo) ? vendo : investigacoesAtivas()[0];
  return emJogo ? `i${emJogo.id}.${emJogo.system.rodada ?? 0}` : `m${mensagemId}`;
}

/**
 * A janela da Prontidão: quem gasta os 2 PD e qual dado rola de novo. O jogador usa o personagem
 * dele; quem controla mais de um (o mestre, todos) escolhe, com os da cena primeiro e o motivo ao
 * lado de quem não pode. Ao confirmar, paga e marca o uso da rodada.
 * @param {{dados: {valor: number, rotulo: string}[], alvo: Actor|{id: string, name: string}, mensagemId: string}} pedido
 * @returns {Promise<{usuario: Actor, dado: number}|null>}
 */
async function pedirProntidao({ dados, alvo, mensagemId }) {
  const avisar = (chave, extra) => { ui.notifications.warn(P(chave, extra)); return null; };
  const meus = game.actors.filter((a) => a.isOwner && a.type === "personagem" && poderDe(a, "prontidao"));
  const vivos = meus.filter((a) => !a.statuses?.has?.("morto"));
  if (!vivos.length) return avisar(meus.length ? "ProntidaoMorto" : "ProntidaoSem");
  if (!dados.length) return avisar("ProntidaoSemDado");

  const { alvosDisponiveis } = await import("./encerrar-investigacao.mjs");
  const naCena = new Set(alvosDisponiveis({ tipos: ["personagem"] }).map((a) => a.id));
  const rodada = rodadaDaProntidao(mensagemId);
  const jaUsou = (a) => poderDe(a, "prontidao").system.usadoNaRodada === rodada;
  const { opcoes, padrao } = quemPodeProntidao(vivos.map((a) => ({
    id: a.id, nome: a.name, naCena: naCena.has(a.id), usou: jaUsou(a), semPD: a.system.recursos.pd.value < custoReal(a, 2),
  })), [game.user.character?.id, alvo.id]);
  const usou = P(rodada === `m${mensagemId}` ? "ProntidaoMotivoUsouTeste" : "ProntidaoMotivoUsou");
  const motivo = (o) => (o.usou ? usou : o.semPD ? P("ProntidaoMotivoPD") : "");
  if (!padrao) return avisar("ProntidaoNinguem", { quem: opcoes.map((o) => `${o.nome} (${motivo(o)})`).join(", ") });

  const pd = (id) => { const r = game.actors.get(id).system.recursos.pd; return `${r.value}/${r.max} PD`; };
  const linha = (o) => `<option value="${o.id}" ${o.id === padrao ? "selected" : ""} ${motivo(o) ? "disabled" : ""}>${esc(o.nome)} — ${esc(motivo(o) || pd(o.id))}</option>`;
  const fora = opcoes.filter((o) => !o.naCena);
  const dentro = opcoes.filter((o) => o.naCena);
  const lista = dentro.length && fora.length
    ? `<optgroup label="${esc(P("ProntidaoNaCena"))}">${dentro.map(linha).join("")}</optgroup><optgroup label="${esc(P("ProntidaoForaDaCena"))}">${fora.map(linha).join("")}</optgroup>`
    : opcoes.map(linha).join("");
  const so = opcoes.length === 1 ? opcoes[0] : null;
  const pergunta = !so ? P("ProntidaoQuem", { alvo: esc(alvo.name) })
    : so.id === alvo.id ? P("ProntidaoPergunta", { nome: esc(so.nome) }) : P("ProntidaoOposto", { nome: esc(so.nome), alvo: esc(alvo.name) });
  const escolha = await DialogV2.prompt({
    window: { title: P("Prontidao"), icon: "fa-solid fa-bolt" },
    classes: ["op2", "op2-ferr-dialogo"],
    content: `<p>${pergunta}</p>
      ${so ? "" : `<div class="form-group"><label>${P("ProntidaoQuemUsa")}</label><select name="quem">${lista}</select></div>`}
      <div class="form-group">${so ? "" : `<label>${P("ProntidaoDado")}</label>`}<select name="d" aria-label="${esc(P("ProntidaoDado"))}">${dados.map((d) => `<option value="${d.valor}">${esc(d.rotulo)}</option>`).join("")}</select></div>`,
    ok: { label: P("ProntidaoRerrolar"), callback: (_e, b) => ({ quem: b.form.elements.quem?.value ?? so.id, dado: Number(b.form.elements.d.value) }) },
    rejectClose: false,
  });
  if (!escolha) return null;
  const usuario = game.actors.get(escolha.quem);
  // Outra tela pode ter usado enquanto esta janela estava aberta.
  if (jaUsou(usuario)) return avisar("ProntidaoJaUsou");
  if (!(await pagarPD(usuario, 2))) return null;
  await poderDe(usuario, "prontidao").update({ "system.usadoNaRodada": rodada });
  return { usuario, dado: escolha.dado };
}

/** Os dados que a Prontidão alcança: do teste, e que não caíram em 1. */
const dadosDaProntidao = (dados) => dados.map((d, i) => ({ ...d, valor: d.indice ?? i }))
  .filter((d) => !d.pavor && !d.consumido && d.dado && d.resultado !== 1)
  .map((d) => ({ valor: d.valor, rotulo: `${d.componente?.rotulo ?? d.dado}: ${d.resultado}` }));

/**
 * Prontidão num teste oposto (ex.: empate da perseguição): qualquer jogador com a
 * habilidade gasta 2 PD e rerrola um dado (não 1) de qualquer um dos lados.
 */
async function prontidaoNoOposto(_autor, dataset) {
  const mensagem = game.messages.get(dataset.mensagemId);
  const indice = Number(dataset.lado);
  // Relido depois da janela: alguém pode ter mexido no card enquanto ela estava aberta.
  const ler = () => { const d = mensagem?.getFlag(SYSTEM_ID, "oposto"); return d?.resolvido ? null : d?.lados?.[indice]; };
  const antes = ler();
  if (!antes?.resultado) return;
  const uso = await pedirProntidao({ dados: dadosDaProntidao(antes.resultado.dados), alvo: { id: antes.atorId, name: antes.nome }, mensagemId: mensagem.id });
  const lado = uso && ler();
  if (!lado?.resultado) return;
  const alvo = lado.resultado.dados[uso.dado];
  const novo = await new Roll(`1${alvo.dado}`).evaluate();
  const { mostrarDados3D } = await import("../dice/teste.mjs");
  await mostrarDados3D(novo);
  const { analisar, soma } = await import("../dice/analise.mjs");
  const dadosNovos = lado.resultado.dados.map((d, j) => (j === uso.dado ? { ...d, resultado: novo.total } : d));
  const modificador = lado.resultado.total - soma(lado.resultado.dados);
  const analise = analisar(dadosNovos);
  const resultado = {
    ...lado.resultado, dados: dadosNovos, total: analise.total + modificador, desfecho: analise.desfecho,
    prontidao: [...(lado.resultado.prontidao ?? []), { nome: uso.usuario.name, antes: alvo.resultado, depois: novo.total }],
  };
  await comoMestre("ferrRegistrarOposto", { mensagemId: mensagem.id, indice, resultado });
}

/**
 * Rola de novo um dado de um card que guarda os dados em vez de um Roll — o Examinar do
 * Investigar. O total é refeito com o mesmo modificador. Quem chamou já escolheu o dado e pagou,
 * e decide o que muda no card (as linhas que o novo resultado alcança).
 * @param {object[]} dados os `roll.dados` guardados
 * @param {number} total o total guardado (com modificadores)
 * @param {number} escolhido o índice do dado
 * @param {(antes: number, depois: number) => string} nota
 * @returns {Promise<{dados: object[], total: number, critico: boolean, falhaCritica: boolean, nota: string}>}
 */
async function rolarDeNovoNosDados(dados, total, escolhido, nota) {
  const alvo = dados[escolhido];
  const novo = await new Roll(`1${alvo.dado}`).evaluate();
  const { mostrarDados3D } = await import("../dice/teste.mjs");
  await mostrarDados3D(novo);
  const { analisar, soma } = await import("../dice/analise.mjs");
  const doTeste = (lista) => lista.filter((d) => !d.pavor && !d.consumido);
  const dadosNovos = dados.map((d, j) => (j === escolhido ? { ...d, resultado: novo.total } : d));
  const modificador = total - soma(doTeste(dados));
  const analise = analisar(doTeste(dadosNovos));
  return {
    dados: dadosNovos,
    total: analise.total + modificador,
    critico: analise.critico,
    falhaCritica: analise.falhaCritica,
    nota: nota(alvo.resultado, novo.total),
  };
}

/** Prontidão nos dados de um Examinar: de qualquer um que a tenha, 1×/rodada, dado diferente de 1. */
export async function prontidaoNosDados(dados, total, ator, mensagemId) {
  const uso = await pedirProntidao({ dados: dadosDaProntidao(dados.map((d, indice) => ({ ...d, indice }))), alvo: ator, mensagemId });
  return uso && rolarDeNovoNosDados(dados, total, uso.dado, (antes, depois) => P("ProntidaoNota", { nome: uso.usuario.name, antes, depois }));
}

/** Olhar Infalível: só no Examinar de quem tem a habilidade; qualquer dado, 2 PD por vez. */
export async function olharInfalivelNosDados(dados, total, ator) {
  const poder = poderDe(ator, "olharInfalivel");
  if (!poder) return null;
  const elegiveis = dados.map((d, i) => ({ ...d, i })).filter((d) => !d.pavor && !d.consumido && d.dado);
  if (!elegiveis.length) { ui.notifications.warn(P("ProntidaoSemDado")); return null; }
  const escolhido = await DialogV2.prompt({
    window: { title: poder.name, icon: "fa-solid fa-bolt" },
    classes: ["op2", "op2-ferr-dialogo"],
    content: `<p>${P("OlharPergunta", { nome: esc(ator.name), alvo: esc(ator.name) })}</p>
      <div class="form-group"><select name="d">${elegiveis.map((d) => `<option value="${d.i}">${esc(d.componente?.rotulo ?? d.dado)}: ${d.resultado}</option>`).join("")}</select></div>`,
    ok: { label: P("ProntidaoRerrolar"), callback: (_e, b) => Number(b.form.elements.d.value) },
    rejectClose: false,
  });
  if (escolhido === null || escolhido === undefined) return null;
  if (!(await pagarPD(ator, 2))) return null;
  return rolarDeNovoNosDados(dados, total, escolhido, (antes, depois) => P("OlharNota", { nome: ator.name, antes, depois }));
}

/** O teste de um card: a rolagem da mensagem, ou a do teste pedido pelo mestre, que mora na flag do pedido. */
function rolagemDoCard(mensagem) {
  const roll = mensagem?.rolls?.[0];
  if (roll?.dados) return roll;
  const guardada = mensagem?.getFlag(SYSTEM_ID, "solicitacao")?.roll;
  return guardada ? Roll.fromJSON(guardada) : null;
}

async function usarProntidao(_autor, dataset) {
  const mensagem = game.messages.get(dataset.mensagemId);
  const antesDaJanela = rolagemDoCard(mensagem);
  if (!antesDaJanela?.dados) return void ui.notifications.warn(P("ProntidaoSemRolagem"));
  const dono = game.actors.get(antesDaJanela.options.atorId);
  const uso = await pedirProntidao({ dados: dadosDaProntidao(antesDaJanela.dados), alvo: dono ?? { id: "", name: mensagem.alias }, mensagemId: mensagem.id });
  if (!uso) return;
  const { usuario } = uso;
  // Relida depois da janela: outra Prontidão pode ter mexido no card enquanto ela estava aberta.
  const roll = rolagemDoCard(mensagem);

  const termo = roll.dice[uso.dado];
  const novo = await new Roll(`1d${termo.faces}`).evaluate();
  const { mostrarDados3D, htmlDoTeste } = await import("../dice/teste.mjs");
  await mostrarDados3D(novo);
  const antes = termo.results[0].result;
  termo.results[0].result = novo.total;
  // Recalcula: dados voltam a valer; o pavor (se houver) anula de novo os menores.
  for (const t of roll.dice) for (const r of t.results) { r.active = true; r.discarded = false; }
  roll.options.consumidos = [];
  roll.aplicarPavor();
  if (roll.precisaSelecao) roll.aplicarSelecao(roll.selecaoSugerida());
  roll._total = roll.resultado.total;
  // As notas ficam na rolagem: o segundo uso no mesmo card não apaga o motivo do primeiro.
  roll.options.notasProntidao = [...(roll.options.notasProntidao ?? []), P("ProntidaoNota", { nome: usuario.name, antes, depois: novo.total })];
  const html = await htmlDoTeste(roll, dono ?? usuario)
    + roll.options.notasProntidao.map((n) => `<p class="op2-prontidao-nota"><i class="fa-solid fa-bolt"></i> ${esc(n)}</p>`).join("");
  const json = JSON.stringify(roll.toJSON());
  if (mensagem.getFlag(SYSTEM_ID, "solicitacao")) return void await comoMestre("ferrRegistrarSolicitacao", { mensagemId: mensagem.id, html, roll: json });
  await comoMestre("op2AtualizarMensagem", { id: mensagem.id, content: html, rolls: [json] });
}

/* ================== fim de cena ================== */

/** Encerrar a cena: Ímpeto esvazia (Fervilhante já começa com 1), marcadores somem… */
export async function encerrarCenaDosPoderes(atores) {
  for (const ator of atores) {
    const fervilhante = Boolean(poderDe(ator, "impetoFervilhante"));
    for (const item of ator.items.filter((i) => i.type === "habilidade")) {
      const s = item.system;
      const mudancas = {};
      if (s.impeto?.espacos > 0) mudancas["system.impeto.preenchidos"] = fervilhante ? 1 : 0;
      if (s.automacao === "analise" && s.marcadores) mudancas["system.marcadores"] = 0;
      if (s.automacao === "lobo" && s.machucadoNaCena) mudancas["system.machucadoNaCena"] = false;
      if (s.automacao === "sextoSentido" && s.marcadores) mudancas["system.marcadores"] = 0;
      if (s.usadoNaCena) mudancas["system.usadoNaCena"] = false;
      if (["curandeiro", "socorrista"].includes(s.automacao) && s.alvosNaCena?.length) mudancas["system.alvosNaCena"] = [];
      if (Object.keys(mudancas).length) await item.update(mudancas);
    }
    if (ator.system.estado?.bonusPlano) await ator.update({ "system.estado.bonusPlano": 0 });
  }
}

/* ================== registro ================== */

export function registrarPoderes() {
  registrarAcaoDeChat("prontidao", usarProntidao);
  registrarAcaoDeChat("sexto-sentido", resolverSextoSentido);
  registrarAcaoDeChat("oposto-prontidao", prontidaoNoOposto);
  registrarAcaoDeMestre("op2Curar", async ({ atorId, recurso, quantidade }) => {
    const a = game.actors.get(atorId);
    if (!a) return;
    const r = a.system.recursos[recurso];
    await a.update({ [`system.recursos.${recurso}.value`]: Math.min(r.max, r.value + quantidade) });
  });
  registrarAcaoDeMestre("op2AumentoTemporario", async ({ atorId, atributo }) => {
    const a = game.actors.get(atorId);
    if (!a?.system?.estado?.aumentosTemporarios) return;
    await a.update({ [`system.estado.aumentosTemporarios.${atributo}`]: (a.system.estado.aumentosTemporarios[atributo] ?? 0) + 1 });
  });
  registrarAcaoDeMestre("op2DarBonusPlano", async ({ atorId, n }) => {
    const a = game.actors.get(atorId);
    if (a?.system?.estado) await a.update({ "system.estado.bonusPlano": (a.system.estado.bonusPlano ?? 0) + n });
  });
  registrarAcaoDeMestre("op2DarMentoria", async ({ atorId, ra }) => {
    const a = game.actors.get(atorId);
    if (a?.system?.estado) await a.update({ "system.estado.mentoria": ra });
  });
  registrarAcaoDeMestre("op2AtualizarMensagem", async ({ id, content, rolls }) => {
    await game.messages.get(id)?.update(rolls ? { content, rolls } : { content });
  });
  registrarAcaoDeMestre("op2Antecipar", criarAntecipacao);
  registrarAcaoDeMestre("op2DefinirIniciativa", async ({ combateId, id, valor }) => {
    await game.combats.get(combateId)?.combatants.get(id)?.update({ initiative: valor });
  });
}

