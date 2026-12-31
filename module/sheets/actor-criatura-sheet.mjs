/** Ficha de Criatura: a do NPC + ataques, habilidades, redução de dano e estratégia. */
import { NpcSheet } from "./actor-npc-sheet.mjs";
import { dadosDoAtaque, danoDoAtaque } from "../data/actor-criatura.mjs";
import { OP2Roll } from "../dice/op2-roll.mjs";
import { mostrarDados3D, enviarParaChat, rotuloDePericia } from "../dice/teste.mjs";
import { iconeDado } from "../ui/dice-icons.mjs";
import { enriquecerHtml } from "../ui/enriquecer.mjs";
import { TIPOS_DANO, ELEMENTOS, excecoesDaReducao, PERFURACAO_SEM_FOGO } from "../cena/tipos-dano.mjs";
import { rotuloDeExcecao } from "../dice/falha-critica.mjs";
import { faseDaCriatura } from "../data/ataque-criatura.mjs";
import { faseAnterior, proximaFase, soltarComCard } from "../cena/fases-criatura.mjs";
import { abrirPresenca, ehPresenca, presencaDe } from "../cena/presenca.mjs";
import { MAX_DADOS_ROLADOS, PERICIAS } from "../config.mjs";
import { mostrarHabilidadeNoChat, opcoesDeCondicao } from "../cena/habilidade-criatura.mjs";

const L = (k, d) => (d ? game.i18n.format(`OP2.Criatura.${k}`, d) : game.i18n.localize(`OP2.Criatura.${k}`));
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
/** Opções de tipo de dano e de elemento, já com a escolhida. */
const opcoesDeTipo = (atual) => TIPOS_DANO.map((v) => ({ v, rotulo: game.i18n.localize(`OP2.TipoDano.${v}`), sel: v === atual }));
const opcoesDeElemento = (atual) => ELEMENTOS.map((v) => ({ v, rotulo: game.i18n.localize(`OP2.Elemento.${v}`), sel: v === atual }));
const opcoesDePericia = (atual) => Object.keys(PERICIAS).map((v) => ({ v, rotulo: rotuloDePericia(v), sel: v === atual }))
  .sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR"));
const ordenar = (obj) => Object.entries(obj ?? {}).sort(([, a], [, b]) => (a.ordem ?? 0) - (b.ordem ?? 0));

export class CriaturaSheet extends NpcSheet {
  static DEFAULT_OPTIONS = {
    classes: ["op2-ficha--criatura"],
    position: { width: 540, height: 760 },
    window: { icon: "fa-solid fa-skull" },
    actions: {
      adicionarAtaque: CriaturaSheet.#adicionarAtaque,
      removerAtaque: CriaturaSheet.#remover,
      rolarAtaque: CriaturaSheet.#rolarAtaque,
      adicionarHabilidade: CriaturaSheet.#adicionarHabilidade,
      removerHabilidade: CriaturaSheet.#remover,
      usarHabilidade: CriaturaSheet.#usarHabilidade,
      editarHabilidade: CriaturaSheet.#editarHabilidade,
      importarFicha: CriaturaSheet.#importarFicha,
      proximaFase: CriaturaSheet.#proximaFase,
      faseAnterior: CriaturaSheet.#faseAnterior,
      editarExcecoes: CriaturaSheet.#editarExcecoes,
      soltarPresos: CriaturaSheet.#soltarPresos,
    },
  };

  static PARTS = {
    corpo: { template: "systems/ordem-paranormal-2e/templates/actor/criatura.hbs" },
  };

  async _prepareContext(opcoes) {
    const contexto = await super._prepareContext(opcoes);
    const sistema = this.actor.system;
    return {
      ...contexto,
      fase: faseDaCriatura(sistema),
      presenca: presencaDe(sistema),
      rdExcecoes: excecoesDaReducao(sistema.rdExcecoes).map(rotuloDeExcecao),
      estrategiaEnriquecida: await enriquecerHtml(sistema.estrategia, this.actor),
      ataques: ordenar(sistema.ataques).map(([id, a]) => ({
        id, ...a,
        icones: dadosDoAtaque(a.dados).map((d) => iconeDado(d)).join(""),
        invalido: !dadosDoAtaque(a.dados).length,
        corpo: a.alcance === "corpo",
        tipos: opcoesDeTipo(a.danoTipo), elementos: opcoesDeElemento(a.elemento),
        aoAcertarOpcoes: ordenar(sistema.habilidades).map(([v, h]) => ({ v, rotulo: h.nome, sel: v === a.aoAcertar })),
      })),
      habilidades: ordenar(sistema.habilidades).map(([id, h]) => ({
        id, ...h,
        condicaoRotulo: opcoesDeCondicao().find((c) => c.id === h.condicao)?.rotulo ?? "",
      })),
    };
  }

  static async #proximaFase() {
    await proximaFase(this.actor);
  }

  static async #faseAnterior() {
    await faseAnterior(this.actor);
  }

  /** Quais danos passam por cima da redução: tipos, elementos e a perfuração sem arma de fogo. */
  static async #editarExcecoes() {
    const atuais = excecoesDaReducao(this.actor.system.rdExcecoes);
    const caixas = (ids) => `<div class="op2-caixas">${ids.map((id) => `<label><input type="checkbox" name="${id}" ${atuais.includes(id) ? "checked" : ""}> ${rotuloDeExcecao(id)}</label>`).join("")}</div>`;
    const marcados = await foundry.applications.api.DialogV2.prompt({
      window: { title: L("RdExcecoesTitulo", { nome: this.actor.name }), icon: "fa-solid fa-shield-halved" },
      classes: ["op2", "op2-dlg"], position: { width: 460 }, rejectClose: false,
      content: `<p>${L("RdExcecoesAjuda")}</p>
        <fieldset><legend>${game.i18n.localize("OP2.TipoDano.Rotulo")}</legend>${caixas([...TIPOS_DANO, PERFURACAO_SEM_FOGO])}</fieldset>
        <fieldset><legend>${game.i18n.localize("OP2.Elemento.Rotulo")}</legend>${caixas(ELEMENTOS)}</fieldset>`,
      ok: { label: L("Salvar"), icon: "fa-solid fa-floppy-disk", callback: (_e, b) => [...b.form.querySelectorAll("input:checked")].map((c) => c.name) },
    });
    if (marcados) await this.actor.update({ "system.rdExcecoes": marcados.join(", ") });
  }

  static async #soltarPresos() {
    await soltarComCard(this.actor);
  }

  static async #adicionarAtaque() {
    const id = foundry.utils.randomID();
    await this.actor.update({ [`system.ataques.${id}`]: { nome: L("NovoAtaque"), ordem: Object.keys(this.actor.system.ataques ?? {}).length } });
  }

  static async #adicionarHabilidade() {
    const id = foundry.utils.randomID();
    await this.actor.update({ [`system.habilidades.${id}`]: { nome: L("NovaHabilidade"), ordem: Object.keys(this.actor.system.habilidades ?? {}).length } });
  }

  static async #remover(_evento, alvo) {
    const { colecao, id } = alvo.dataset;
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: L("Remover") }, content: `<p>${esc(L("RemoverPergunta"))}</p>`, rejectClose: false,
    });
    if (ok) await this.actor.update({ [`system.${colecao}.-=${id}`]: null });
  }

  /**
   * Agredir com o ataque: escolhe o alvo (a mira do Foundry, ou uma lista), rola os
   * dados do bloco ("2d10", "d8+d6") contra a DT 7, ou em teste oposto se o alvo
   * escolher se defender (perguntado antes da rolagem); dano da fórmula (RA/RB + N).
   */
  static async #rolarAtaque(_evento, alvo) {
    const ator = this.actor;
    const ataque = ator.system.ataques?.[alvo.dataset.id];
    if (!ataque) return;
    const dados = dadosDoAtaque(ataque.dados);
    if (!dados.length) return void ui.notifications.warn(L("DadosInvalidos", { dados: ataque.dados }));
    const dano = danoDoAtaque(ataque.dano);
    const { atacarComCriatura } = await import("../cena/acoes-combate.mjs");
    await atacarComCriatura(ator, {
      nome: ataque.nome,
      dano,
      distancia: ataque.alcance === "distancia",
      ataqueId: alvo.dataset.id,
      habilidade: ator.system.habilidades?.[ataque.aoAcertar] ? { id: ataque.aoAcertar, nome: ator.system.habilidades[ataque.aoAcertar].nome } : null,
      info: { tipo: ataque.danoTipo ?? "", elemento: ataque.elemento ?? "" },
      rolar: (opcoes = {}) => rolarAtaqueDeCriatura(ator, alvo.dataset.id, opcoes),
    });
  }

  /**
   * Importa uma ficha de criatura em JSON (os arquivos Ficha-*.json). O "Importar
   * dados" do core espera um export completo do Foundry (_id, _stats…) e não
   * aplicava nada nesses arquivos. Aqui: nome, sistema e token, e o que sobrou da
   * ficha antiga (ataques, habilidades, perícias) é apagado.
   */
  static async #importarFicha() {
    const arquivo = await escolherArquivo(".json");
    if (!arquivo) return;
    let dados;
    try { dados = JSON.parse(await arquivo.text()); } catch { return void ui.notifications.error(L("ImportarInvalido")); }
    if (dados?.type && dados.type !== "criatura") return void ui.notifications.error(L("ImportarTipo", { tipo: dados.type }));
    const sistema = foundry.utils.deepClone(dados?.system ?? {});
    for (const colecao of ["ataques", "habilidades", "pericias"]) {
      sistema[colecao] ??= {};
      for (const chave of Object.keys(this.actor.system[colecao] ?? {})) {
        if (!(chave in sistema[colecao])) sistema[colecao][`-=${chave}`] = null;
      }
    }
    const mudancas = { system: sistema };
    if (dados.name) mudancas.name = dados.name;
    if (dados.img) mudancas.img = dados.img;
    if (dados.prototypeToken) mudancas.prototypeToken = { ...dados.prototypeToken, name: dados.prototypeToken.name ?? dados.name };
    // Nome e barra do token: sempre só para o mestre, qualquer que seja o arquivo.
    mudancas.prototypeToken = {
      ...(mudancas.prototypeToken ?? {}),
      displayName: CONST.TOKEN_DISPLAY_MODES.OWNER_HOVER, displayBars: CONST.TOKEN_DISPLAY_MODES.OWNER_HOVER,
    };
    await this.actor.update(mudancas);
    ui.notifications.info(L("Importada", { nome: this.actor.name }));
  }

  /** Usa a habilidade: card no chat, dano rolado e o que dá para aplicar nos alvos. */
  static async #usarHabilidade(_evento, alvo) {
    // A Presença Aterradora pega todo mundo que viu a criatura: pergunta quem foi.
    if (game.user.isGM && ehPresenca(this.actor.system.habilidades?.[alvo.dataset.id])) return void await abrirPresenca(this.actor, alvo.dataset.id);
    await mostrarHabilidadeNoChat(this.actor, alvo.dataset.id, { aplicar: true });
  }

  /** Edição completa da habilidade (nome, textos, dano, condição e efeito). */
  static async #editarHabilidade(_evento, alvo) {
    const id = alvo.dataset.id;
    const h = this.actor.system.habilidades?.[id];
    if (!h) return;
    const content = await foundry.applications.handlebars.renderTemplate(
      "systems/ordem-paranormal-2e/templates/dialog/habilidade-criatura.hbs",
      { h, condicoes: opcoesDeCondicao(), tipos: opcoesDeTipo(h.danoTipo), elementos: opcoesDeElemento(h.elemento),
        resistePericias: opcoesDePericia(h.resistePericia), resisteContra: opcoesDePericia(h.resisteContra) },
    );
    const dados = await foundry.applications.api.DialogV2.prompt({
      window: { title: L("EditarHabilidadeTitulo", { nome: h.nome || L("NovaHabilidade") }), icon: "fa-solid fa-pen" },
      classes: ["op2", "op2-dlg", "op2-habilidade-dialog"],
      position: { width: 520 },
      content,
      ok: {
        label: L("Salvar"), icon: "fa-solid fa-floppy-disk",
        callback: (_e, botao) => {
          const f = botao.form.elements;
          return {
            nome: f.nome.value.trim() || h.nome, texto: f.texto.value, textoMestre: f.textoMestre.value,
            dano: f.dano.value.trim(), danoRecurso: f.danoRecurso.value, danoTipo: f.danoTipo.value, elemento: f.elemento.value, condicao: f.condicao.value, efeito: f.efeito.value.trim(),
            resistePericia: f.resistePericia.value, resisteDt: Number(f.resisteDt.value) || 0, resisteNex: Number(f.resisteNex.value) || 0, resisteContra: f.resisteContra.value,
            metade: f.metade.checked, pavor: f.pavor.checked, visual: f.visual.checked, porRodada: f.porRodada.checked, condicaoExtra: f.condicaoExtra.value,
          };
        },
      },
      rejectClose: false,
    });
    if (dados) await this.actor.update({ [`system.habilidades.${id}`]: dados });
  }
}

/** Abre o seletor de arquivo do navegador e devolve o arquivo (ou null). */
function escolherArquivo(aceitar) {
  return new Promise((resolver) => {
    const campo = document.createElement("input");
    campo.type = "file";
    campo.accept = aceitar;
    campo.addEventListener("change", () => resolver(campo.files?.[0] ?? null), { once: true });
    campo.addEventListener("cancel", () => resolver(null), { once: true });
    campo.click();
  });
}

/**
 * Rola o ataque do bloco da criatura ("2d10", "d8+d6"), com as reduções da rodada e os
 * passos da situação no maior dado, e os dados que o alvo dá (indefeso: +d10). Usado pelo botão da ficha e pelo desempate do Defender-se.
 */
export async function rolarAtaqueDeCriatura(ator, ataqueId, { dt = null, passos = 0, dados: doAlvo = [], notas = [] } = {}) {
  const ataque = ator.system.ataques?.[ataqueId];
  if (!ataque) return null;
  const dados = dadosDoAtaque(ataque.dados);
  if (!dados.length) return null;
  // Atrapalhar (e outras reduções da rodada): desce o MAIOR dado do ataque.
  const { reducaoDoTeste } = await import("../cena/reducoes.mjs");
  const reducao = await reducaoDoTeste(ator);
  const usados = [...dados];
  const ajustes = [];
  if (reducao.passos || passos) {
    const { stepDie, faces } = await import("../dice/escada.mjs");
    const i = usados.reduce((m, d, j) => (faces(d) > faces(usados[m]) ? j : m), 0);
    const antes = usados[i];
    usados[i] = stepDie(antes, Math.min(2, passos) - reducao.passos);
    for (const n of reducao.notas) {
      ajustes.push({ tipo: "texto", texto: game.i18n.format("OP2.Motivo.ReducaoAtaque", { passos: n.passos, motivo: n.motivo, de: antes, para: usados[i] }) });
    }
  }
  // A fase em que ela está dá um dado aos testes dela (sem dizer "fase": o card é público).
  const fase = faseDaCriatura(ator.system);
  if (fase?.dado) {
    ajustes.push({ tipo: "texto", texto: L("DadoExtraNota", { dado: fase.dado }) });
  }
  for (const texto of notas) ajustes.push({ tipo: "texto", texto });
  // Quatro dados rolados no máximo: o que não coube sai do fim, e o card diz.
  const lista = [...usados, ...(fase?.dado ? [fase.dado] : []), ...doAlvo];
  for (const dado of lista.slice(MAX_DADOS_ROLADOS)) ajustes.push({ tipo: "texto", texto: game.i18n.format("OP2.Motivo.DadoCortado", { dado, max: MAX_DADOS_ROLADOS }) });
  const roll = OP2Roll.paraComponentes(
    lista.slice(0, MAX_DADOS_ROLADOS).map((dado, i) => ({ chave: `ataque.${i}`, rotulo: ataque.nome, tipo: "extra", dado })),
    {
      dt,
      // Só o nome: a observação do ataque é lembrete do mestre, e o card é público.
      rotulo: ataque.nome,
      atorId: ator.id,
      chavePericia: "luta",
      semArma: true,
    },
  );
  if (ajustes.length) roll.options.ajustes = ajustes;
  await roll.evaluate();
  await mostrarDados3D(roll);
  if (roll.precisaSelecao) roll.aplicarSelecao(roll.selecaoSugerida());
  await enviarParaChat(roll, ator, { pularDados3D: true });
  return roll;
}
