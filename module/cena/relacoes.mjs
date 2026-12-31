/**
 * Invocar uma relação (Gamma, p. 109): o botão da aba Relações abre os benefícios do grau, aplica o
 * escolhido e marca a relação como invocada — nada para anotar à mão.
 *
 * O dado do teste fica guardado na ficha (`estado.dadosGuardados`) e já vem marcado na próxima
 * janela de teste; o da ajuda vai para a ficha de quem foi ajudado.
 */
import { SYSTEM_ID } from "../config.mjs";
import { renderDoPerfil } from "../ui/perfil.mjs";
import { comoMestre, registrarAcaoDeMestre } from "../ui/socket.mjs";
import { DADO_DA_RELACAO, PD_DA_MOTIVACAO, acharPessoa, beneficiosDaRelacao, motivoDeNaoInvocar } from "./relacoes-regras.mjs";

const { DialogV2 } = foundry.applications.api;
const L = (chave, dados) => (dados ? game.i18n.format(`OP2.Relacoes.${chave}`, dados) : game.i18n.localize(`OP2.Relacoes.${chave}`));
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const ICONES = { teste: "fa-dice", ajudar: "fa-hands-holding", motivar: "fa-comment-medical", acao: "fa-bolt" };

/** A pessoa da relação entre os personagens do mundo; os da cena e os com jogador vêm na frente. */
function pessoaDaRelacao(ator, nome) {
  const naCena = new Set((game.scenes?.active?.tokens ?? []).map((t) => t.actorId));
  const peso = (a) => (naCena.has(a.id) ? 2 : 0) + (a.hasPlayerOwner ? 1 : 0);
  return acharPessoa(nome, game.actors.filter((a) => a.type === "personagem" && a.id !== ator.id).sort((a, b) => peso(b) - peso(a)));
}

/** Abre a escolha do benefício. Fechar a janela, ou desistir da ajuda, não gasta a relação. */
export async function invocarRelacao(ator, indice) {
  const relacao = ator.system.relacoes?.[indice];
  const impedimento = motivoDeNaoInvocar(relacao);
  if (impedimento) return void ui.notifications.warn(L(impedimento));
  const { grau } = relacao;
  const dado = DADO_DA_RELACAO[grau];
  const nomeDoGrau = L(`NomeDoGrau${grau}`);
  const pessoa = pessoaDaRelacao(ator, relacao.nome);
  const nome = relacao.nome.trim();
  const dados = { nome, dado, pd: PD_DA_MOTIVACAO[grau] ?? "" };
  const beneficios = beneficiosDaRelacao(grau).filter((b) => b !== "ajudar" || pessoa);

  const escolha = await DialogV2.wait({
    window: { title: L("InvocarTitulo", { nome }), icon: "fa-solid fa-heart" },
    classes: ["op2", "op2-dlg", "op2-invocar-relacao"],
    position: { width: 460 },
    content: `<div class="op2-dlg__topo"><h2>${esc(nome)}</h2><p>${esc(nomeDoGrau)}${relacao.rotulo ? ` · ${esc(relacao.rotulo)}` : ""}</p></div>
      <label class="op2-campo"><span>${esc(L("Sentimento", { nome }))}</span>
        <textarea name="sentimento" rows="2"></textarea></label>
      <p class="op2-ajuda">${esc(L("UmaPorMissao"))}</p>`,
    buttons: [
      ...beneficios.map((b, i) => ({
        action: b, label: L(`Opcao.${b}`, dados), icon: `fa-solid ${ICONES[b]}`, default: i === 0,
        callback: (_e, botao) => ({ beneficio: b, sentimento: botao.form.elements.sentimento.value.trim() }),
      })),
      { action: "cancelar", label: game.i18n.localize("OP2.Ferramentas.Cancelar"), icon: "fa-solid fa-xmark" },
    ],
    rejectClose: false,
    render: renderDoPerfil(ator),
  });
  if (!escolha?.beneficio) return null;
  const linha = await APLICAR[escolha.beneficio](ator, { relacao, pessoa, nome, dado, nomeDoGrau, formula: PD_DA_MOTIVACAO[grau] });
  if (!linha) return null;
  await marcarInvocada(ator, relacao, true);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: ator }),
    content: `<div class="op2 op2-card op2-relacao-card">
      <header class="op2-card__topo"><span class="op2-tag op2-tag--pequena"><i class="fa-solid fa-heart" aria-hidden="true"></i> ${esc(L("Invocou"))}</span></header>
      <p class="op2-card__texto"><strong>${esc(ator.name)}</strong> → <strong>${esc(nome)}</strong> (${esc(nomeDoGrau)})</p>
      ${escolha.sentimento ? `<p class="op2-relacao-card__sentimento">${esc(escolha.sentimento)}</p>` : ""}
      <p class="op2-prontidao-nota">${esc(linha)}</p></div>`,
    flags: { [SYSTEM_ID]: { tipo: "relacao", atorId: ator.id } },
  });
  return escolha.beneficio;
}

/** Cada benefício aplica o que dá e devolve a linha do card; null = desistiu, e nada se gasta. */
const APLICAR = {
  async teste(ator, { nome, dado, nomeDoGrau }) {
    await guardarDado(ator, { dado, rotulo: L("RotuloDoDado", { nome }), motivo: L("MotivoTeste", { nome, grau: nomeDoGrau }), relacao: nome });
    return L("Feito.teste", { nome, dado });
  },
  async ajudar(ator, { pessoa, nome, dado, nomeDoGrau }) {
    const { ajudar } = await import("./acoes-ajuda.mjs");
    const feito = await ajudar(ator, { alvo: pessoa });
    if (!feito) return null;
    await comoMestre("op2GuardarDado", {
      uuid: pessoa.uuid, dado, rotulo: L("RotuloDaAjuda", { nome: ator.name }),
      motivo: L("MotivoAjuda", { nome: ator.name, grau: nomeDoGrau }), relacao: "", origem: origemDe(ator, nome),
    });
    return L("Feito.ajudar", { nome: pessoa.name, dado });
  },
  async motivar(ator, { pessoa, nome, formula }) {
    const roll = await new Roll(formula).evaluate();
    const { mostrarDados3D } = await import("../dice/teste.mjs");
    await mostrarDados3D(roll);
    if (pessoa) await comoMestre("op2Curar", { atorId: pessoa.id, recurso: "pd", quantidade: roll.total });
    return L(pessoa ? "Feito.motivar" : "Feito.motivarNpc", { nome: pessoa?.name ?? nome, n: roll.total, formula });
  },
  acao: async (_ator, { nome }) => L("Feito.acao", { nome }),
};

const origemDe = (ator, nome) => `${ator.uuid}|${nome.trim()}`;

/**
 * Marca (ou desmarca) a relação. Desmarcar também tira o dado que ela tinha guardado, nesta ficha ou na
 * de quem recebeu a ajuda: é o jeito de desfazer um clique errado.
 */
export async function marcarInvocada(ator, relacao, invocada) {
  const lista = foundry.utils.deepClone(ator.system.relacoes);
  const r = lista.find((x) => x.nome === relacao.nome && x.grau === relacao.grau);
  if (!r) return;
  r.invocada = invocada;
  await ator.update({
    "system.relacoes": lista,
    ...(invocada ? {} : { "system.estado.dadosGuardados": ator.system.estado.dadosGuardados.filter((g) => g.relacao !== r.nome.trim()) }),
  });
  if (!invocada && comAjudaDe(origemDe(ator, r.nome)).length) await comoMestre("op2TirarAjuda", { origem: origemDe(ator, r.nome) });
}

/** Fichas que ainda guardam o dado dado por esta relação. */
const comAjudaDe = (origem) => game.actors.filter((a) => a.type === "personagem" && a.system.estado.dadosGuardados.some((g) => g.origem === origem));

async function guardarDado(ator, { dado, rotulo, motivo, relacao, origem = "" }) {
  await ator.update({ "system.estado.dadosGuardados": [
    ...ator.system.estado.dadosGuardados, { id: foundry.utils.randomID(), dado, rotulo, motivo, relacao, origem },
  ] });
}

/** Rolou com eles: saem da ficha. */
export async function gastarDadosGuardados(ator, ids = []) {
  if (!ids?.length) return;
  await ator.update({ "system.estado.dadosGuardados": ator.system.estado.dadosGuardados.filter((g) => !ids.includes(g.id)) });
}

/** Chamar no `init`. */
export function registrarRelacoes() {
  registrarAcaoDeMestre("op2GuardarDado", async ({ uuid, ...dado }) => {
    const ator = await fromUuid(uuid);
    if (ator?.type === "personagem") await guardarDado(ator, dado);
  });
  registrarAcaoDeMestre("op2TirarAjuda", async ({ origem }) => {
    for (const ator of origem ? comAjudaDe(origem) : []) {
      await gastarDadosGuardados(ator, ator.system.estado.dadosGuardados.filter((g) => g.origem === origem).map((g) => g.id));
    }
  });
}
