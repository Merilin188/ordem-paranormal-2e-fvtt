/**
 * Combate simplificado (spec §8.1) — orquestração.
 *
 * Guia de combate de Contos da Vigília: o ataque é contra a DT 7. Só vira teste
 * oposto quando o alvo se defende — está Defendendo-se (declarou Defender-se) ou tem
 * Esquiva — e isso é perguntado a ele ANTES de o atacante rolar. O dano, como todo
 * efeito no sistema, precisa de um clique.
 *
 * O playtest marca este módulo como temporário (§8): o combate completo vem depois.
 */
import { SYSTEM_ID } from "../config.mjs";
import { rolarTeste, renderizar, rotuloDePericia } from "../dice/teste.mjs";
import { resolverAtaque, opcoesDeDefesa, acertaContraDT } from "./combate.mjs";
import { OBJETOS, dtDoObjeto, situacaoDoAtaque } from "./situacao-ataque.mjs";
import { DADOS_CONHECIDOS } from "../ui/dice-icons.mjs";
import { emZonasDiferentes, movimentoDaRodada } from "./zonas.mjs";
import { maiorDado, resolverOposto } from "../dice/desempate.mjs";
import { comoMestre, perguntarA, registrarAcaoDeMestre, registrarPergunta, responsavelPor } from "../ui/socket.mjs";
import { municaoDaArma, reserva } from "./municao-regras.mjs";
import { semMunicaoNoAtaque } from "./recarga.mjs";
import { alvosDisponiveis, alvosMarcados } from "./encerrar-investigacao.mjs";

/**
 * Agredir: escolhe o alvo, pergunta a ELE se vai se defender (antes de rolar), rola e
 * publica o card. Sem defesa, o ataque é contra a DT 7; com defesa, o card espera o
 * teste oposto do alvo.
 */
export async function atacar(ator, opcoes = {}) {
  try {
    return await atacarSemLimpar(ator, opcoes);
  } finally {
    limparAlvos();
  }
}

/** Quem ataca escolheu não mirar em ninguém: é um objeto, uma armadilha, o que não tem ficha. */
export const SEM_ALVO = Object.freeze({ semAlvo: true, id: "", uuid: "", name: "", statuses: new Set() });

/** Depois da ação (executada ou cancelada), o alvo marcado sai da mira. */
export function limparAlvos() {
  for (const t of [...(game.user?.targets ?? [])]) {
    try { t.setTarget(false, { releaseOthers: false, groupSelection: true }); } catch { /* token já saiu da cena */ }
  }
}

async function atacarSemLimpar(ator, { alvoUuid, armado, armaId = null, rapido = false } = {}) {
  let alvo = alvoUuid ? await fromUuid(alvoUuid) : await escolherAlvo(ator, undefined, { semAlvo: true });
  if (!alvo) return null;

  // Com qual arma (ou desarmado) e qual perícia: à distância sugere Pontaria.
  const outraZona = !alvo.semAlvo && emZonasDiferentes(ator, alvo);
  const escolha = armado === false ? { arma: null, pericia: "luta" } : await escolherArma(ator, { alvo, outraZona, armaId });
  if (!escolha) return null;
  const { arma, pericia } = escolha;
  if (escolha.objeto) alvo = { ...SEM_ALVO, name: escolha.objeto.nome };
  const distancia = pericia === "pontaria";
  // Corpo a corpo só alcança a própria zona (Gamma, Zonas e Movimentação).
  if (outraZona && !distancia) return void ui.notifications.warn(game.i18n.format("OP2.Zonas.ForaDeAlcance", { alvo: alvo.name }));
  // A arma precisa estar na mão (p. 84): guardada, oferece sacar.
  const { garantirNaMao } = await import("./equipar.mjs");
  if (arma && !(await garantirNaMao(ator, arma))) return null;
  const nome = arma?.name ?? game.i18n.localize("OP2.Combate.Desarmado");

  // Fintar vencido (+2 passos) e Mirar (+1d6 à distância) contra este alvo.
  const { vantagensContra, consumirVantagem } = await import("./reducoes.mjs");
  const vantagens = alvo.semAlvo ? { finta: null, mira: null } : await vantagensContra(ator, alvo);
  // A arma de disparo gasta munição atirando; a que tem carga sem ser de disparo (Taser), a cada golpe.
  const dispara = Boolean(municaoDaArma(arma));
  const municao = arma?.system.cargas?.usa && (distancia || !dispara) ? (escolha.rajada ? 10 : 1) : 0;
  if (municao && !(await gastarMunicao(ator, arma, municao))) return null;
  const propriedades = [...(arma?.system.propriedades ?? [])];
  const situacao = situacaoDoAtaque({ ...escolha, distancia, propriedades, statusAlvo: alvo.statuses });
  const notas = situacao.motivos.map(textoDaSituacao);
  const dadosExtras = situacao.dados.map((dado, i) => ({ chave: `situacao.${i}`, rotulo: game.i18n.localize("OP2.Situacao.Dado"), tipo: "extra", dado }));
  let passos = situacao.passos ? { pericia: situacao.passos } : null;
  if (vantagens.finta) {
    passos = { pericia: situacao.passos + 2 };
    notas.push(game.i18n.format("OP2.Motivo.Finta", { alvo: alvo.name }));
  }
  if (vantagens.mira && distancia) {
    dadosExtras.push({ chave: "mira", rotulo: game.i18n.localize("OP2.Motivo.MirarRotulo"), tipo: "extra", dado: "d6" });
    notas.push(game.i18n.format("OP2.Motivo.Mira", { alvo: alvo.name }));
  }

  const defesa = alvo.semAlvo ? null : await perguntarDefesa(ator, alvo, { distancia, nome });
  const roll = await rolarTeste(ator, {
    chavePericia: pericia,
    ...(defesa ? { oposto: true } : { dt: situacao.dt }),
    tipoDeTeste: "ataque",
    rapido,
    arma,
    passos,
    dadosExtras,
    notas: dispara && municao ? [...notas, notaDaMunicao(ator, arma)] : notas,
    contexto: game.i18n.format("OP2.Combate.AtaqueContexto", { alvo: alvo.name }),
  });
  if (!roll) {
    // Cancelou o teste: a munição volta.
    if (municao) await arma.update({ "system.cargas.value": arma.system.cargas.value + municao });
    if (municao) await contarDisparos(ator, arma, -municao);
    return null;
  }
  if (vantagens.finta) await consumirVantagem(ator, vantagens.finta.id);
  await publicarAtaque(ator, alvo, roll, {
    armado: Boolean(arma), defesa, distancia, nome,
    // Arma que só dá condição (Taser): sem tipo de dano, não machuca.
    dano: arma?.system.aoAcertar?.condicao && !arma.system.danoTipo ? null : arma
      ? { base: "ra", bonus: (arma.system.danoBonus ?? 0) + (escolha.duasMaos && propriedades.includes("adaptavel") ? 1 : 0) + bonusDeDano(ator, arma) }
      : { base: "rb", bonus: 0 },
    info: { tipo: arma ? arma.system.danoTipo ?? "" : "impacto", fogo: propriedades.includes("fogo"), pungente: propriedades.includes("pungente"), elemento: "" },
    objeto: escolha.objeto ?? null,
    // Condição é de quem tem corpo: contra um objeto, não há o que resistir.
    aoAcertar: arma?.system.aoAcertar?.condicao && !alvo.semAlvo ? { ...arma.system.aoAcertar, nome: arma.name } : null,
    cruel: propriedades.includes("cruel"), rajada: Boolean(escolha.rajada),
    // A DT pode ter sido mudada na janela do teste: vale a que rolou.
    dt: roll.dt ?? situacao.dt,
    // Empate com a defesa: o ataque se repete com a mesma composição (Finta e Mira inclusas).
    repetir: { tipo: "personagem", armaId: arma?.id ?? null, pericia, passos, dadosExtras, notas },
  });
  return roll;
}

/**
 * Ataque de criatura (botão de punho da ficha): mesmo fluxo do Agredir, com os dados
 * do bloco e o dano da fórmula dela ("RA+1", "RB+2"). À distância, o alvo que se
 * defende só tem Acrobacia.
 * `rolar({ dt })` rola e publica o teste; devolve o roll.
 */
export async function atacarComCriatura(ator, { rolar, dano = null, distancia = false, nome = "", ataqueId = null, info = {}, habilidade = null }) {
  try {
    let alvo = await escolherAlvo(ator, undefined, { semAlvo: true });
    if (!alvo) return null;
    const outraZona = !alvo.semAlvo && emZonasDiferentes(ator, alvo);
    if (outraZona && !distancia) ui.notifications.warn(game.i18n.format("OP2.Zonas.ForaDeAlcance", { alvo: alvo.name }));
    const escolha = await perguntarSituacao(alvo, { distancia, outraZona });
    if (!escolha) return null;
    if (escolha.objeto) alvo = { ...SEM_ALVO, name: escolha.objeto.nome };
    const statusAlvo = new Set(alvo.statuses ?? []);
    // Sentenciado: indefeso só contra a criatura que o sentenciou.
    if (statusAlvo.has("sentenciado")) statusAlvo.add("indefeso");
    const situacao = situacaoDoAtaque({ ...escolha, distancia, statusAlvo });
    const defesa = alvo.semAlvo ? null : await perguntarDefesa(ator, alvo, { distancia, nome });
    const extras = { passos: situacao.passos, dados: situacao.dados, notas: situacao.motivos.map(textoDaSituacao) };
    // O dado que o mestre soma à mão vem antes dos do alvo: o limite de quatro corta do fim.
    if (escolha.dadoExtra) {
      extras.dados = [escolha.dadoExtra, ...extras.dados];
      extras.notas.push(game.i18n.format("OP2.Motivo.DadoAdicional", { dado: escolha.dadoExtra }));
    }
    const roll = await rolar({ dt: defesa ? null : situacao.dt, ...extras });
    if (!roll) return null;
    await publicarAtaque(ator, alvo, roll, { armado: true, dano, distancia, nome, defesa, info, habilidade: alvo.semAlvo ? null : habilidade, objeto: escolha.objeto ?? null, dt: situacao.dt, repetir: ataqueId ? { tipo: "criatura", ataqueId, ...extras } : null });
    return roll;
  } finally {
    limparAlvos();
  }
}

/* ---------------- situação do ataque ---------------- */

/** Um motivo da situação ("Alvo caído: +1 passo") no idioma da mesa. */
function textoDaSituacao({ chave, dados = {} }) {
  const d = { ...dados };
  if (d.condicao) d.condicao = game.i18n.localize(`OP2.Condicao.${d.condicao}`);
  return game.i18n.format(`OP2.Situacao.${chave}`, d);
}

/** Para Bellum e parecidas: dano a mais da habilidade ("fogo" = só com arma de fogo). */
function bonusDeDano(ator, arma) {
  const fogo = arma?.system.propriedades?.has?.("fogo");
  return (ator.items ?? []).filter((i) => i.type === "habilidade" && i.system.danoBonus?.valor
    && (!i.system.danoBonus.soFogo || fogo)).reduce((t, i) => t + i.system.danoBonus.valor, 0);
}

/** Gasta a munição da arma de disparo; sem munição, avisa e não ataca. */
async function gastarMunicao(ator, arma, quantas) {
  const c = arma.system.cargas;
  if (c.value < quantas) {
    if (!(await semMunicaoNoAtaque(ator, arma, quantas))) return false;
  }
  await arma.update({ "system.cargas.value": arma.system.cargas.value - quantas });
  await contarDisparos(ator, arma, quantas);
  return true;
}

/** "Revólver: 5/6 tiros, 15 na reserva": a mesa inteira vê no card. */
const notaDaMunicao = (ator, arma) => game.i18n.format("OP2.Municao.NoCard", {
  arma: arma.name, tem: arma.system.cargas.value, max: arma.system.cargas.max, n: reserva(ator.items, municaoDaArma(arma)),
});

/** O que se disparou na cena, por tipo: vira o resumo no fim (e metade das flechas volta). */
async function contarDisparos(ator, arma, n) {
  const tipo = municaoDaArma(arma);
  if (!tipo) return;
  await ator.setFlag(SYSTEM_ID, "disparos", { [tipo]: Math.max(0, (ator.getFlag(SYSTEM_ID, "disparos")?.[tipo] ?? 0) + n) });
}

/** Os campos de distância, cobertura, ocultação e vantagem, iguais para personagem e criatura. */
function camposDaSituacao({ outraZona = false } = {}) {
  const S = (c) => foundry.utils.escapeHTML(game.i18n.localize(`OP2.Situacao.${c}`));
  return `<fieldset class="op2-situacao"><legend>${S("Titulo")}</legend>
    <label class="op2-campo op2-campo--inline" data-so-distancia><input type="checkbox" name="longe" ${outraZona ? "checked" : ""}> <span>${S("CampoLonge")}</span></label>
    <label class="op2-campo op2-campo--inline"><input type="checkbox" name="cobertura"> <span>${S("CampoCobertura")}</span></label>
    <label class="op2-campo op2-campo--inline"><input type="checkbox" name="vantagem"> <span>${S("CampoVantagem")}</span></label>
    <div class="form-group"><label>${S("CampoOcultacao")}</label><select name="ocultacao">
      <option value="nenhuma">${S("OcultacaoNenhuma")}</option><option value="leve">${S("CampoOcultacaoLeve")}</option><option value="total">${S("CampoOcultacaoTotal")}</option></select></div>
  </fieldset>`;
}

/**
 * Sem alvo: no lugar da distância e da cobertura, o objeto. O tamanho dá a DT da tabela (p. 69), e o
 * número continua editável para o que tem DT própria (uma armadilha).
 */
function camposDoObjeto() {
  const S = (c, d) => foundry.utils.escapeHTML(d ? game.i18n.format(`OP2.Situacao.Objeto.${c}`, d) : game.i18n.localize(`OP2.Situacao.Objeto.${c}`));
  const tamanhos = Object.keys(OBJETOS).map((t) => `<option value="${t}" ${t === "medio" ? "selected" : ""}>${S(`Tamanho.${t}`)}</option>`).join("");
  return `<fieldset class="op2-situacao" data-objeto><legend>${S("Titulo")}</legend>
    <div class="form-group"><label>${S("Nome")}</label><input type="text" name="objetoNome" placeholder="${S("NomeExemplo")}"></div>
    <div class="form-group"><label>${S("Tamanho.Rotulo")}</label><select name="tamanho">${tamanhos}</select></div>
    <label class="op2-campo op2-campo--inline"><input type="checkbox" name="movimento"> <span>${S("Movimento")}</span></label>
    <label class="op2-campo op2-campo--inline" data-so-distancia><input type="checkbox" name="longe"> <span>${S("Longe")}</span></label>
    <label class="op2-campo op2-campo--inline"><input type="checkbox" name="vantagem"> <span>${foundry.utils.escapeHTML(game.i18n.localize("OP2.Situacao.CampoVantagem"))}</span></label>
    <div class="form-group"><label>${S("Dt")}</label><input type="number" name="objetoDt" min="0" step="1" value="${dtDoObjeto("medio")}"></div>
    <p class="op2-ajuda" data-objeto-ajuda></p>
  </fieldset>`;
}

/** Tamanho, movimento e alcance refazem a DT e a linha de RD e PV do livro. */
function ligarObjeto(raiz) {
  const campo = raiz.querySelector?.("[data-objeto]");
  if (!campo) return;
  const q = (nome) => campo.querySelector(`[name=${nome}]`);
  const refazer = () => {
    const tamanho = q("tamanho").value;
    const { comum, resistente } = OBJETOS[tamanho];
    q("objetoDt").value = dtDoObjeto(tamanho, { movimento: q("movimento").checked, longe: q("longe").checked && !campo.querySelector("[data-so-distancia]").hidden });
    campo.querySelector("[data-objeto-ajuda]").textContent = game.i18n.format("OP2.Situacao.Objeto.Tabela", { rd: comum.rd, pv: comum.pv, rdr: resistente.rd, pvr: resistente.pv });
  };
  for (const nome of ["tamanho", "movimento", "longe"]) q(nome).addEventListener("change", refazer);
  refazer();
}

const lerObjeto = (f) => ({
  nome: f.objetoNome.value.trim() || game.i18n.localize("OP2.Situacao.Objeto.Padrao"),
  dt: Math.max(0, Number(f.objetoDt.value) || 0), tamanho: f.tamanho.value,
});

function lerSituacao(form) {
  const f = form.elements;
  if (f.objetoDt) return { objeto: lerObjeto(f), longe: Boolean(f.longe.checked), vantagem: f.vantagem.checked };
  return { longe: Boolean(f.longe?.checked), cobertura: f.cobertura.checked, vantagem: f.vantagem.checked, ocultacao: f.ocultacao.value };
}

/** Criatura: o mestre confirma a situação antes de rolar (Enter segue com o padrão). */
function perguntarSituacao(alvo, { distancia, outraZona }) {
  return foundry.applications.api.DialogV2.prompt({
    window: { title: alvo.semAlvo ? game.i18n.localize("OP2.Combate.SemAlvo") : game.i18n.format("OP2.Situacao.Contra", { alvo: alvo.name }), icon: "fa-solid fa-hand-back-fist" },
    classes: ["op2", "op2-ferr-dialogo"],
    content: `${alvo.semAlvo ? camposDoObjeto() : camposDaSituacao({ outraZona })}
      <div class="form-group"><label>${foundry.utils.escapeHTML(game.i18n.localize("OP2.Dialog.Teste.DadoAdicional"))}</label>
        <select name="dadoExtra"><option value="">${foundry.utils.escapeHTML(game.i18n.localize("OP2.Situacao.SemDadoExtra"))}</option>${DADOS_CONHECIDOS.map((d) => `<option value="${d}">+${d}</option>`).join("")}</select></div>`,
    render: (_e, dialogo) => {
      const raiz = dialogo.element ?? dialogo;
      const linha = raiz.querySelector?.("[data-so-distancia]");
      if (linha) linha.hidden = !distancia;
      ligarObjeto(raiz);
    },
    ok: { label: game.i18n.localize("OP2.Combate.Atacar"), callback: (_e, b) => ({ ...lerSituacao(b.form), dadoExtra: b.form.elements.dadoExtra.value }) },
    rejectClose: false,
  });
}

/* ---------------- defesa perguntada antes da rolagem ---------------- */

const PD = (chave, dados) => (dados ? game.i18n.format(`OP2.Defesa.${chave}`, dados) : game.i18n.localize(`OP2.Defesa.${chave}`));

function rotuloDaDefesa({ modo, pericia }, itemEsquiva = null) {
  const per = rotuloDePericia(pericia);
  if (modo === "movimento") return PD("OpcaoMovimento", { pericia: per });
  return modo === "habilidade"
    ? PD("OpcaoEsquiva", { pericia: per, habilidade: itemEsquiva?.name ?? "Esquiva" })
    : PD("OpcaoDefendendo", { pericia: per });
}

async function opcoesDoAlvo(alvo, distancia) {
  const { poderDe, chaveDaRodada } = await import("./poderes.mjs");
  return opcoesDeDefesa({
    defendendo: Boolean(alvo.statuses?.has("defendendo")),
    temEsquiva: Boolean(poderDe(alvo, "esquiva")),
    esquivaUsada: alvo.getFlag(SYSTEM_ID, "esquivaRodada") === chaveDaRodada(),
    distancia,
    emMovimento: Boolean(movimentoDaRodada(alvo, chaveDaRodada())),
  });
}

/**
 * Antes de o atacante rolar: o alvo que está Defendendo-se (ou tem Esquiva) escolhe
 * se gasta a defesa. A janela abre para quem joga com o alvo; sem resposta, segue
 * sem defesa. Devolve `{ modo, pericia }` ou null.
 */
async function perguntarDefesa(atacante, alvo, { distancia, nome }) {
  const opcoes = await opcoesDoAlvo(alvo, distancia);
  if (!opcoes.length) return null;
  const usuario = responsavelPor(alvo);
  if (usuario && usuario.id !== game.user.id) ui.notifications.info(PD("Aguardando", { nome: alvo.name }));
  const escolha = await perguntarA(usuario, "op2PerguntarDefesa", {
    atacanteId: atacante.id, alvoUuid: alvo.uuid, distancia, nome,
  });
  return escolha?.modo ? escolha : null;
}

/** No cliente de quem joga com o alvo: a janela "vai se defender?". Gasta o que usar. */
async function responderDefesa({ atacanteId, alvoUuid, distancia, nome }) {
  const alvo = await fromUuid(alvoUuid);
  const atacante = game.actors.get(atacanteId);
  if (!alvo) return null;
  const opcoes = await opcoesDoAlvo(alvo, distancia);
  if (!opcoes.length) return null;
  const { poderDe, chaveDaRodada } = await import("./poderes.mjs");
  const esquiva = poderDe(alvo, "esquiva");
  const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
  const escolha = await foundry.applications.api.DialogV2.wait({
    window: { title: `${PD("Titulo")} — ${alvo.name}`, icon: "fa-solid fa-shield" },
    classes: ["op2", "op2-ferr-dialogo", "op2-defesa-janela"],
    position: { width: 420 },
    content: `<p>${PD("Pergunta", {
      atacante: `<strong>${esc(atacante?.name ?? "?")}</strong>`, alvo: `<strong>${esc(alvo.name)}</strong>`,
      ataque: esc(nome || game.i18n.localize("OP2.Combate.Atacar")),
      alcance: esc(PD(distancia ? "Distancia" : "Corpo")),
    })}</p><p class="op2-ajuda">${esc(PD("Ajuda"))}</p>`,
    buttons: [
      ...opcoes.map((o, i) => ({ action: String(i), label: rotuloDaDefesa(o, esquiva), icon: "fa-solid fa-shield", default: i === 0 })),
      { action: "nao", label: PD("Nao"), icon: "fa-solid fa-xmark" },
    ],
    rejectClose: false,
  });
  const opcao = opcoes[Number(escolha)];
  if (!opcao || escolha === "nao") return null;
  // A defesa se gasta na escolha: Defendendo-se sai; a Esquiva fica usada na rodada.
  if (opcao.modo === "movimento") return opcao;
  if (opcao.modo === "declarada") await alvo.toggleStatusEffect("defendendo", { active: false });
  else await alvo.setFlag(SYSTEM_ID, "esquivaRodada", chaveDaRodada());
  return opcao;
}

/* ---------------- card do ataque ---------------- */

async function publicarAtaque(ator, alvo, roll, { armado, dano = null, distancia = false, nome = "", defesa = null, repetir = null, info = {}, cruel = false, rajada = false, dt = 7, aoAcertar = null, habilidade = null, objeto = null }) {
  // Objeto enorme de perto (DT 0): acerta sem teste, até na falha crítica; a rolagem é só o dano.
  const sozinho = Boolean(objeto) && dt === 0;
  const acertou = defesa ? null : sozinho || acertaContraDT(roll, dt);
  const esquiva = defesa ? (await import("./poderes.mjs")).poderDe(alvo, "esquiva") : null;
  // Os dados do card ficam na flag: a Guardiã e o dado do crítico re-renderizam o card.
  const dados = {
    titulo: nome || game.i18n.localize("OP2.Combate.Atacar"),
    atacanteId: ator.id,
    atacanteNome: ator.name,
    rollId: roll.options?.id ?? null,
    critico: Boolean(roll.critico),
    alvoId: alvo.id,
    alvoNome: alvo.name,
    total: roll.total,
    ra: roll.ra,
    rb: roll.rb,
    armado,
    danoBase: dano?.base ?? "",
    danoBonus: dano?.bonus ?? 0,
    distancia,
    defesa: defesa ? { ...defesa, rotulo: rotuloDaDefesa(defesa, esquiva) } : null,
    acertou,
    alvoUuid: alvo.uuid,
    repetir,
    dt,
    info: { tipo: info.tipo ?? "", fogo: Boolean(info.fogo), pungente: Boolean(info.pungente), elemento: info.elemento ?? "" },
    // O maior dado do ataque decide o empate do teste oposto (depois da RA).
    maiorDado: maiorDado(roll.dados),
    dadoCruel: null,
    aoAcertar: aoAcertar ? { ...aoAcertar, periciaNome: rotuloDePericia(aoAcertar.pericia), condicaoNome: game.i18n.localize(`OP2.Condicao.${aoAcertar.condicao}`) } : null,
    habilidade,
    // Sem alvo: ninguém para aplicar o dano; o card diz quanto foi e o que o livro dá de RD e PV.
    semAlvo: Boolean(objeto),
    tabelaDoObjeto: objeto ? textoDaTabela(objeto) : "",
    rajada: rajada ? { aberta: true, valores: [] } : null,
    notaAgarrado: distancia && alvo.statuses?.has("agarrado") && (roll.dados ?? []).some((d) => !d.pavor && d.resultado <= 2)
      ? game.i18n.format("OP2.Situacao.Agarrado", { alvo: alvo.name }) : "",
  };
  // Arma cruel: crítico causa +d6 de dano.
  if (cruel && roll.critico) {
    const extra = await new Roll("1d6").evaluate();
    const { mostrarDados3D } = await import("../dice/teste.mjs");
    await mostrarDados3D(extra);
    dados.dadoCruel = extra.total;
  }
  Object.assign(dados, await calcularDanoDoAtaque(dados, roll));
  const conteudo = await renderizar(`systems/${SYSTEM_ID}/templates/chat/ataque.hbs`, dados);

  await ChatMessage.create({
    content: conteudo,
    speaker: ChatMessage.getSpeaker({ actor: ator }),
    flags: { [SYSTEM_ID]: { tipo: "ataque", atorId: ator.id, ataque: dados } },
  });
}

/**
 * Texto, total e dano do card a partir do teste. No crítico, o dano soma as duas
 * rolagens mais altas do teste (sem dado extra), e o card diz quais.
 */
async function calcularDanoDoAtaque(d, roll) {
  const { danoBaseDoRoll, duasMaiores } = await import("../dice/teste.mjs");
  // Sem o roll (rajada, depois do card pronto): a base e os dados do crítico ficaram no card.
  const total = roll ? roll.total : d.total;
  const base = !d.danoBase ? 0 : roll ? danoBaseDoRoll(roll, d.danoBase) : d.baseDano ?? 0;
  const doCritico = roll ? duasMaiores(roll) : d.doCritico ?? [];
  const daRajada = d.rajada?.errou ? 0 : (d.rajada?.valores ?? []).reduce((t, v) => t + v, 0);
  if (d.rajada?.errou) d = { ...d, acertou: false };
  const dano = d.acertou && d.danoBase ? Math.max(0, base + (d.danoBonus ?? 0) + (d.dadoCruel ?? 0) + daRajada) : 0;
  let notaDano = "";
  // Ataque sem dano numérico (o efeito está na observação) não tem conta de crítico a mostrar.
  if (d.critico && d.acertou && d.danoBase) {
    notaDano = game.i18n.format("OP2.Combate.DanoCritico", { dados: doCritico.join(" + "), bonus: d.danoBonus ?? 0, dano });
  }
  if (d.dadoCruel && d.acertou) notaDano += ` ${game.i18n.format("OP2.Combate.DanoCruel", { n: d.dadoCruel })}`;
  const danoTipo = rotuloDoDano(d.info);
  if (d.rajada?.errou) {
    return { total, dano: 0, notaDano: "", danoTipo, acertou: false, texto: game.i18n.format("OP2.Combate.RajadaErrou", { atacante: d.atacanteNome, valores: d.rajada.valores.join(", ") }) };
  }
  const notaRajada = d.rajada?.valores?.length ? game.i18n.format("OP2.Combate.RajadaSoma", { valores: d.rajada.valores.join(" + "), total: daRajada }) : "";
  const texto = d.semAlvo && d.acertou && d.dt === 0
    ? game.i18n.format("OP2.Combate.AcertouSozinho", { atacante: d.atacanteNome, alvo: d.alvoNome })
    : d.defesa
    ? game.i18n.format("OP2.Combate.AtaqueDefendido", { atacante: d.atacanteNome, alvo: d.alvoNome, total, defesa: d.defesa.rotulo })
    : game.i18n.format(d.acertou ? "OP2.Combate.Acertou" : "OP2.Combate.Errou", { atacante: d.atacanteNome, alvo: d.alvoNome, total, dt: d.dt ?? 7 });
  return { total, dano, notaDano, notaRajada, danoTipo, texto, baseDano: base, doCritico };
}

/** "Médio: RD 5 e PV 20; se for resistente, RD 10 e PV 20." */
function textoDaTabela({ tamanho }) {
  const { comum, resistente } = OBJETOS[tamanho] ?? OBJETOS.medio;
  return `${game.i18n.localize(`OP2.Situacao.Objeto.Tamanho.${tamanho}`)}: ${game.i18n.format("OP2.Situacao.Objeto.Tabela", { rd: comum.rd, pv: comum.pv, rdr: resistente.rd, pvr: resistente.pv })}`;
}

/** "Corte", "Perfuração (arma de fogo)", "Impacto de Conhecimento"; vazio sem tipo. */
export function rotuloDoDano(info = {}) {
  if (!info?.tipo) return "";
  const tipo = game.i18n.localize(`OP2.TipoDano.${info.tipo}`);
  if (info.elemento) return game.i18n.format("OP2.TipoDano.Paranormal", { tipo, elemento: game.i18n.localize(`OP2.Elemento.${info.elemento}`) });
  return info.fogo ? game.i18n.format("OP2.TipoDano.DeFogo", { tipo }) : tipo;
}

/** Rajada: um d4 por clique. 2 ou mais soma no dano; 1 e o ataque erra. */
export async function rolarRajada(atacante, dataset) {
  if (!game.user.isGM && !atacante.isOwner) return void ui.notifications.warn(game.i18n.localize("OP2.Aviso.SemPermissao"));
  const mensagem = game.messages.get(dataset.mensagemId);
  const f = mensagem?.flags?.[SYSTEM_ID];
  const a = f?.ataque;
  if (!a?.rajada?.aberta || f.respondido) return;
  const d4 = await new Roll("1d4").evaluate();
  const { mostrarDados3D } = await import("../dice/teste.mjs");
  await mostrarDados3D(d4);
  const errou = d4.total === 1;
  const ataque = { ...a, rajada: { aberta: !errou, errou, valores: [...a.rajada.valores, d4.total] } };
  if (errou) ataque.acertou = false;
  Object.assign(ataque, await calcularDanoDoAtaque(ataque, null));
  const content = await renderizar(`systems/${SYSTEM_ID}/templates/chat/ataque.hbs`, ataque);
  await comoMestre("op2AtaqueAtualizar", { id: mensagem.id, content, ataque });
}

/** O dado do crítico rolou no card do teste: os cards de ataque daquele teste se refazem. */
export async function atualizarAtaquesDoTeste(roll) {
  const id = roll.options?.id;
  if (!id) return;
  for (const m of game.messages.filter((x) => x.flags?.[SYSTEM_ID]?.ataque?.rollId === id)) {
    const atual = m.flags[SYSTEM_ID].ataque;
    const ataque = { ...atual, ...(await calcularDanoDoAtaque(atual, roll)) };
    if (m.flags[SYSTEM_ID].guardia) ataque.texto = atual.texto;
    const content = await renderizar(`systems/${SYSTEM_ID}/templates/chat/ataque.hbs`, ataque);
    await comoMestre("op2AtaqueAtualizar", { id: m.id, content, ataque });
  }
}

/**
 * Teste oposto do alvo que escolheu se defender: Acrobacia (ou Luta) com +d6 — a
 * única exceção aditiva do playtest (spec §8.1). Vencendo, não sofre nem causa dano.
 */
export async function defender(defensor, { atacanteId, totalAtaque, raAtaque, rbAtaque, pericia = "acrobacia", danoAtacante = null, rapido = false, mensagemAtaqueId = null, emMovimento = false }) {
  const atacante = game.actors.get(atacanteId);
  if (!atacante) return null;

  const roll = await rolarTeste(defensor, {
    chavePericia: pericia,
    oposto: true,
    rapido,
    // Quem está se movimentando evita o golpe sem o +d6 de Defender-se.
    dadosExtras: emMovimento ? [] : [{ chave: "defesa", rotulo: game.i18n.localize("OP2.Defesa.Titulo"), tipo: "extra", dado: "d6" }],
    contexto: game.i18n.format("OP2.Combate.DefesaContexto", { atacante: atacante.name }),
  });
  if (!roll) return null;

  const danoInfo = danoAtacante ?? { base: "ra", bonus: 0 };
  const ataqueOriginal = game.messages.get(mensagemAtaqueId)?.getFlag(SYSTEM_ID, "ataque");
  // Empate (Gamma): vence a maior RA; se também empatar, cada um rola o seu maior dado.
  const { desempatar } = await import("../dice/desempate-app.mjs");
  const oposto = await resolverOposto(
    { total: totalAtaque, ra: raAtaque, dado: ataqueOriginal?.maiorDado ?? "d6" },
    { total: roll.total, ra: roll.ra, dado: maiorDado(roll.dados) },
    desempatar,
  );
  const vencedor = oposto.vencedor === "a" ? "atacante" : "defensor";
  const { dano, alvo } = resolverAtaque({
    vencedor,
    esquiva: true,
    leituraAtacante: { ra: danoInfo.base === "rb" ? rbAtaque : raAtaque, rb: rbAtaque },
    leituraDefensor: { ra: roll.ra, rb: roll.rb },
    armadoAtacante: true,
    armadoDefensor: false,
    bonusAtacante: danoInfo.bonus ?? 0,
  });

  // Escudo: o defensor perdeu, mas somou 7+ → o dano cai em RB do defensor.
  let danoFinal = dano;
  const escudo = defensor.items?.find((i) => i.type === "equipamento" && i.system.equipado && i.system.escudo);
  if (escudo && alvo === "defensor" && roll.total >= 7) danoFinal = Math.max(0, dano - roll.rb);

  const quemSofre = alvo === "defensor" ? defensor : null;
  const { notaDoDesempate } = await import("../dice/desempate-app.mjs");
  const info = ataqueOriginal?.info ?? {};
  const conteudo = await renderizar(`systems/${SYSTEM_ID}/templates/chat/ataque-resultado.hbs`, {
    titulo: game.i18n.localize("OP2.Combate.Resultado"),
    totalAtaque,
    totalDefesa: roll.total,
    esquiva: true,
    texto: textoDoDesfecho({ vencedor, atacante, defensor, dano: danoFinal }),
    notaEmpate: notaDoDesempate(oposto, { a: { nome: atacante.name, ra: raAtaque }, b: { nome: defensor.name, ra: roll.ra } }),
    repetir: null,
    info, danoTipo: rotuloDoDano(info),
    danosMutuos: [],
    temDano: danoFinal > 0 && Boolean(quemSofre),
    dano: danoFinal,
    quemSofreId: quemSofre?.id ?? "",
    quemSofreUuid: quemSofre?.uuid ?? "",
    quemSofreNome: quemSofre?.name ?? "",
  });

  await ChatMessage.create({
    content: conteudo,
    speaker: ChatMessage.getSpeaker({ actor: defensor }),
    flags: { [SYSTEM_ID]: { tipo: "ataque-resultado", atorId: defensor.id } },
  });

  return { roll, vencedor, dano: danoFinal, alvo };
}

/** Card com defesa: o teste do alvo abre sozinho para quem joga com ele. */
const emAndamento = new Set();

export async function rolarDefesaDoCard(defensor, dataset) {
  const id = dataset.mensagemId;
  const mensagem = game.messages.get(id);
  if (mensagem?.getFlag(SYSTEM_ID, "respondido")) return void ui.notifications.warn(PD("JaRolou"));
  if (emAndamento.has(id)) return;
  emAndamento.add(id);
  try {
    const r = await defender(defensor, {
      atacanteId: dataset.atacanteId,
      totalAtaque: Number(dataset.total),
      raAtaque: Number(dataset.ra),
      rbAtaque: Number(dataset.rb),
      pericia: dataset.pericia || "acrobacia",
      danoAtacante: dataset.danoBase ? { base: dataset.danoBase, bonus: Number(dataset.danoBonus) || 0 } : null,
      mensagemAtaqueId: id,
      emMovimento: mensagem?.getFlag(SYSTEM_ID, "ataque")?.defesa?.modo === "movimento",
    });
    if (r) {
      const { marcarAtaqueRespondido } = await import("./guardia.mjs");
      await marcarAtaqueRespondido(id);
    }
  } finally {
    emAndamento.delete(id);
  }
}

function abrirDefesaAoNascer(mensagem) {
  const f = mensagem.flags?.[SYSTEM_ID];
  if (f?.tipo !== "ataque" || !f.ataque?.defesa || f.respondido) return;
  const defensor = (f.ataque.alvoUuid && fromUuidSync(f.ataque.alvoUuid)) || game.actors.get(f.ataque.alvoId);
  if (!defensor || responsavelPor(defensor)?.id !== game.user.id) return;
  const a = f.ataque;
  void rolarDefesaDoCard(defensor, {
    mensagemId: mensagem.id, atacanteId: a.atacanteId, total: a.total, ra: a.ra, rb: a.rb,
    pericia: a.defesa.pericia, danoBase: a.danoBase, danoBonus: a.danoBonus,
  });
}

export function registrarDefesa() {
  registrarPergunta("op2PerguntarDefesa", responderDefesa);
  registrarAcaoDeMestre("op2AtaqueAtualizar", async ({ id, content, ataque }) => {
    await game.messages.get(id)?.update({ content, [`flags.${SYSTEM_ID}.ataque`]: ataque });
  });
  Hooks.on("createChatMessage", abrirDefesaAoNascer);
}

/**
 * Desempate do Defender-se: quem atacou rola o mesmo ataque de novo, sem gastar outra
 * ação, e o card nasce já com a defesa escolhida — o teste do alvo abre sozinho.
 */
export async function repetirAtaqueEmpatado(atacante, dataset) {
  if (!game.user.isGM && !atacante.isOwner) return void ui.notifications.warn(game.i18n.localize("OP2.Aviso.SemPermissao"));
  const resultado = game.messages.get(dataset.mensagemId);
  if (resultado?.getFlag(SYSTEM_ID, "respondido")) return void ui.notifications.warn(PD("JaRolou"));
  const a = game.messages.get(dataset.mensagemAtaqueId)?.getFlag(SYSTEM_ID, "ataque");
  const alvo = a?.alvoUuid ? await fromUuid(a.alvoUuid) : game.actors.get(a?.alvoId);
  if (!a?.repetir || !alvo) return null;
  const { marcarAtaqueRespondido } = await import("./guardia.mjs");
  await marcarAtaqueRespondido(dataset.mensagemId);
  const r = a.repetir;
  let roll;
  if (r.tipo === "criatura") {
    const { rolarAtaqueDeCriatura } = await import("../sheets/actor-criatura-sheet.mjs");
    roll = await rolarAtaqueDeCriatura(atacante, r.ataqueId, { dt: null, passos: r.passos ?? 0, dados: r.dados ?? [], notas: r.notas ?? [] });
  } else {
    roll = await rolarTeste(atacante, {
      chavePericia: r.pericia, oposto: true, arma: r.armaId ? atacante.items.get(r.armaId) ?? null : null,
      passos: r.passos ?? null, dadosExtras: r.dadosExtras ?? [], notas: r.notas ?? [],
      contexto: game.i18n.format("OP2.Combate.AtaqueDesempate", { alvo: alvo.name }),
    });
  }
  if (!roll) return null;
  const defesa = a.defesa ? { modo: a.defesa.modo, pericia: a.defesa.pericia } : null;
  await publicarAtaque(atacante, alvo, roll, {
    armado: a.armado, distancia: a.distancia, nome: a.titulo, defesa,
    dano: a.danoBase ? { base: a.danoBase, bonus: a.danoBonus ?? 0 } : null,
    repetir: r, info: a.info ?? {}, dt: a.dt ?? 7,
  });
  return roll;
}

function textoDoDesfecho({ vencedor, atacante, defensor, dano }) {
  if (vencedor === "atacante") return game.i18n.format("OP2.Combate.Venceu", { vencedor: atacante.name, perdedor: defensor.name, dano });
  return game.i18n.format("OP2.Combate.DefendeuTexto", { defensor: defensor.name });
}

/** Armas que o ator carrega: o item é arma; à distância pelo campo ou pelo nome. */
const NOME_DISTANCIA = /\b(arco|besta|pistola|rev[oó]lver|rifle|espingarda|fuzil|carabina|funda|estilingue|zarabatana|dardos?)\b/i;
export function armaADistancia(item) {
  return Boolean(item?.system?.distancia) || NOME_DISTANCIA.test(item?.name ?? "");
}

/**
 * Agredir: escolhe a arma (ou desarmado) e a perícia. Corpo a corpo sugere Luta; à
 * distância, Pontaria — o jogador pode trocar. Devolve `{ arma, pericia }` ou null.
 */
async function escolherArma(ator, { alvo = null, outraZona = false, armaId: pedida = null } = {}) {
  const armas = (ator.items?.filter((i) => i.type === "equipamento" && i.system.arma) ?? [])
    .sort((a, b) => Number(b.system.equipado) - Number(a.system.equipado));
  const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
  const padrao = armas.find((a) => a.id === pedida) ?? armas.find((a) => a.system.equipado) ?? armas[0] ?? null;
  const opcoes = [
    ...armas.map((a) => `<option value="${a.id}" data-distancia="${armaADistancia(a)}" data-mao="${a.system.mao ?? ""}" data-props="${[...(a.system.propriedades ?? [])].join(" ")}" ${a === padrao ? "selected" : ""}>${esc(a.name)}${
      a.system.danoBonus ? ` (RA+${a.system.danoBonus})` : " (RA)"}${a.system.cargas?.usa ? ` · ${a.system.cargas.value}/${a.system.cargas.max}` : ""}${a.system.equipado ? "" : ` — ${esc(game.i18n.localize("OP2.Equipamento.NaoEquipado"))}`}</option>`),
    `<option value="" data-distancia="false" data-props="" ${padrao ? "" : "selected"}>${esc(game.i18n.localize("OP2.Combate.Desarmado"))}</option>`,
  ].join("");
  const periciaPadrao = armaADistancia(padrao) ? "pontaria" : "luta";
  const pericias = ["luta", "pontaria"].map((p) => `<option value="${p}" ${p === periciaPadrao ? "selected" : ""}>${esc(rotuloDePericia(p))}</option>`).join("");
  const resposta = await foundry.applications.api.DialogV2.prompt({
    window: { title: alvo?.semAlvo ? game.i18n.localize("OP2.Combate.SemAlvo") : alvo ? game.i18n.format("OP2.Situacao.Contra", { alvo: alvo.name }) : game.i18n.localize("OP2.Combate.Atacar"), icon: "fa-solid fa-hand-fist" },
    classes: ["op2", "op2-ferr-dialogo"],
    content: `<div class="form-group"><label>${esc(game.i18n.localize("OP2.Combate.Arma"))}</label><select name="arma">${opcoes}</select></div>
      <div class="form-group"><label>${esc(game.i18n.localize("OP2.Combate.PericiaAtaque"))}</label><select name="pericia">${pericias}</select></div>
      ${["duasMaos:adaptavel", "primeiro:alongada", "rajada:rajada"].map((x) => {
        const [campo, prop] = x.split(":");
        return `<label class="op2-campo op2-campo--inline" data-prop="${prop}"><input type="checkbox" name="${campo}"> <span>${esc(game.i18n.localize(`OP2.Situacao.Campo${campo[0].toUpperCase()}${campo.slice(1)}`))}</span></label>`;
      }).join("")}
      ${alvo?.semAlvo ? camposDoObjeto() : camposDaSituacao({ outraZona })}
      <p class="op2-ajuda">${esc(game.i18n.localize("OP2.Combate.ArmaAjuda"))}</p>`,
    render: (_evento, dialogo) => {
      const raiz = dialogo.element ?? dialogo;
      const arma = raiz.querySelector?.("select[name=arma]");
      const pericia = raiz.querySelector?.("select[name=pericia]");
      const ajustar = () => {
        const props = (arma.selectedOptions[0]?.dataset.props ?? "").split(" ");
        for (const linha of raiz.querySelectorAll("[data-prop]")) {
          linha.hidden = !props.includes(linha.dataset.prop);
          if (linha.hidden) linha.querySelector("input").checked = false;
        }
        // Adaptável já empunhada com as duas mãos: o +1 vem marcado.
        const duas = raiz.querySelector("input[name=duasMaos]");
        if (duas && !duas.closest("[data-prop]").hidden) duas.checked = arma.selectedOptions[0]?.dataset.mao === "ambas";
        const linhaLonge = raiz.querySelector("[data-so-distancia]");
        if (linhaLonge) linhaLonge.hidden = pericia.value !== "pontaria";
        // Trocar para corpo a corpo tira o alcance longo da DT do objeto.
        raiz.querySelector("[data-objeto] [name=tamanho]")?.dispatchEvent(new Event("change"));
      };
      ligarObjeto(raiz);
      arma?.addEventListener("change", () => {
        pericia.value = arma.selectedOptions[0]?.dataset.distancia === "true" ? "pontaria" : "luta";
        ajustar();
      });
      pericia?.addEventListener("change", ajustar);
      if (arma) ajustar();
    },
    ok: { label: game.i18n.localize("OP2.Combate.Atacar"), icon: "fa-solid fa-crosshairs", callback: (_e, botao) => {
      const f = botao.form.elements;
      return {
        armaId: f.arma.value, pericia: f.pericia.value, ...lerSituacao(botao.form),
        duasMaos: f.duasMaos.checked, primeiro: f.primeiro.checked, rajada: f.rajada.checked,
      };
    } },
    rejectClose: false,
  });
  if (!resposta) return null;
  const { armaId, ...resto } = resposta;
  return { ...resto, arma: armaId ? ator.items.get(armaId) : null };
}

/**
 * O jogador clica no token do alvo ("Clique contra quem quer realizar sua ação").
 * Vale qualquer token visível — inclusive um aliado, em conflito entre jogadores.
 * Só o Esc cancela: o botão direito continua arrastando o mapa. Sem mapa, cai na lista.
 */
function alvoPorClique(ator, { semAlvo = false } = {}) {
  const vista = globalThis.canvas;
  const elemento = vista?.ready ? vista.app?.view : null;
  if (!elemento || typeof vista.canvasCoordinatesFromClient !== "function") return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const aviso = ui.notifications.info(game.i18n.localize("OP2.Combate.CliqueAlvo"), { permanent: true });
    const barra = semAlvo ? barraSemAlvo(() => fim(SEM_ALVO), () => fim(null)) : null;
    const fim = (valor) => {
      barra?.remove();
      elemento.removeEventListener("pointerdown", clique, true);
      document.removeEventListener("keydown", tecla, true);
      clearTimeout(timer);
      try { ui.notifications.remove(aviso); } catch { aviso?.remove?.(); }
      resolve(valor);
    };
    const tecla = (e) => { if (e.key === "Escape") { e.preventDefault(); fim(null); } };
    const clique = (e) => {
      if (e.button !== 0) return;
      const p = vista.canvasCoordinatesFromClient({ x: e.clientX, y: e.clientY });
      const tokens = (vista.tokens?.placeables ?? []).filter((t) => t.visible !== false && t.actor && t.bounds?.contains(p.x, p.y));
      const token = tokens.at(-1);
      if (!token) return;
      if (token.actor.uuid === ator.uuid) return void ui.notifications.warn(game.i18n.localize("OP2.Combate.CliqueProprio"));
      token.setTarget?.(true, { releaseOthers: true, groupSelection: false });
      fim(token.actor);
    };
    const timer = setTimeout(() => fim(null), 120000);
    elemento.addEventListener("pointerdown", clique, true);
    document.addEventListener("keydown", tecla, true);
  });
}

/**
 * Quem apanha. A mira do Foundry manda: marcou um token, é nele. Sem marcação, o
 * jogador clica no token do alvo; sem mapa, escolhe da lista de quem está no combate,
 * na cena ou na investigação. Com `semAlvo`, dá para atacar sem mirar em ninguém: devolve `SEM_ALVO`.
 */
export async function escolherAlvo(ator, titulo = game.i18n.localize("OP2.Combate.Atacar"), { semAlvo = false } = {}) {
  const marcados = alvosMarcados({ exceto: ator });
  if (marcados.length === 1) return marcados[0];
  if (!marcados.length) {
    const clicado = await alvoPorClique(ator, { semAlvo });
    if (clicado !== undefined) return clicado;
  }

  const candidatos = marcados.length > 1 ? marcados : alvosDisponiveis({ exceto: ator });
  if (!candidatos.length) {
    if (semAlvo) return SEM_ALVO;
    ui.notifications.warn(game.i18n.localize("OP2.Combate.SemAlvos"));
    return null;
  }
  const opcoes = candidatos
    .map((a) => `<option value="${a.uuid}">${foundry.utils.escapeHTML(a.name)}</option>`).join("")
    + (semAlvo ? `<option value="sem-alvo">${foundry.utils.escapeHTML(game.i18n.localize("OP2.Combate.SemAlvo"))}</option>` : "");
  const uuid = await foundry.applications.api.DialogV2.prompt({
    window: { title: titulo },
    classes: ["op2", "op2-ferr-dialogo"],
    content: `
      <div class="form-group">
        <label>${game.i18n.localize("OP2.Combate.Alvo")}</label>
        <select name="alvo">${opcoes}</select>
      </div>`,
    ok: { label: titulo, callback: (_evento, botao) => botao.form.elements.alvo.value },
    rejectClose: false,
  });
  if (uuid === "sem-alvo") return SEM_ALVO;
  return uuid ? fromUuid(uuid) : null;
}

/** A barra que aparece enquanto se escolhe o alvo: atacar sem mirar, ou desistir (também no toque). */
function barraSemAlvo(aoAtacar, aoCancelar) {
  document.getElementById("op2-barra-alvo")?.remove();
  const barra = document.createElement("div");
  barra.id = "op2-barra-alvo";
  barra.className = "op2 op2-barra-alvo";
  const botao = (rotulo, icone, classe, acao) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `op2-botao ${classe}`;
    b.innerHTML = `<i class="fa-solid ${icone}" aria-hidden="true"></i> ${foundry.utils.escapeHTML(rotulo)}`;
    b.addEventListener("click", acao);
    return b;
  };
  barra.append(
    botao(game.i18n.localize("OP2.Combate.SemAlvo"), "fa-cube", "", aoAtacar),
    botao(game.i18n.localize("OP2.Ferramentas.Cancelar"), "fa-xmark", "op2-botao--fantasma", aoCancelar),
  );
  document.body.append(barra);
  return barra;
}
