/** Ficha de item. Uma classe, um template por tipo. */
import { posicionarMenuDeDado } from "./menu-dado.mjs";
import { AUTOMACOES } from "../cena/poderes.mjs";
import { ESCADA, ATRIBUTOS, PERICIAS, FERRAMENTAS_ORDO } from "../config.mjs";
import { TIPOS_DANO, PROTECOES, PROPRIEDADES_ARMA, TREINOS_ARMA } from "../cena/tipos-dano.mjs";
import { ORIGENS_HABILIDADE, EFEITOS_HABILIDADE, TIPOS_DE_TESTE } from "../data/item-habilidade.mjs";
import { iconeDado } from "../ui/dice-icons.mjs";
import { CONDICOES } from "../cena/condicoes.mjs";
import { TIPOS_DE_USO, opcoesDePassiva } from "../cena/usar-item.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ItemSheetV2 } = foundry.applications.sheets;

export class OP2ItemSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["op2", "op2-ficha", "op2-ficha--item"],
    position: { width: 520, height: "auto" },
    window: { resizable: true },
    form: { submitOnChange: true, closeOnSubmit: false },
    actions: {
      escolherDado: OP2ItemSheet.#escolherDado, abrirSeletor: OP2ItemSheet.#abrirSeletor,
      adicionarUso: OP2ItemSheet.#adicionarUso, removerUso: OP2ItemSheet.#removerUso,
    },
  };

  /** O template segue o tipo do item. */
  static PARTS = {
    corpo: { template: "systems/ordem-paranormal-2e/templates/item/item.hbs" },
  };

  _configureRenderParts(opcoes) {
    const partes = super._configureRenderParts(opcoes);
    partes.corpo.template = `systems/ordem-paranormal-2e/templates/item/${this.item.type}.hbs`;
    return partes;
  }

  async _prepareContext(opcoes) {
    const contexto = await super._prepareContext(opcoes);
    const editor = foundry.applications?.ux?.TextEditor?.implementation ?? TextEditor;

    return {
      ...contexto,
      item: this.item,
      sistema: this.item.system,
      // `fields` alimenta o {{formInput}}; sem ele o editor de texto rico não sobe.
      fields: this.item.system.schema.fields,
      editavel: this.isEditable,
      escada: ESCADA.map((dado) => ({ dado, icone: iconeDado(dado) })),
      origens: ORIGENS_HABILIDADE.map((v) => ({ v, rotulo: game.i18n.localize(`OP2.Habilidade.Origem.${v}`) })),
      efeitos: EFEITOS_HABILIDADE.map((v) => ({ v, rotulo: game.i18n.localize(`OP2.Habilidade.Efeito.${v}`) })),
      automacoes: AUTOMACOES.map((v) => ({ v, rotulo: game.i18n.localize(`OP2.Poder.Tipo.${v || "nenhuma"}`) })),
      periciasLista: Object.keys(PERICIAS).filter((c) => c !== "aptidao").map((c) => ({ c, rotulo: game.i18n.localize(`OP2.Pericia.${c}`) })),
      subtiposFerramenta: FERRAMENTAS_ORDO.map((v) => ({ v, rotulo: game.i18n.localize(`OP2.Ferramenta.Subtipo.${v}`) })),
      chaves: [
        ...Object.keys(ATRIBUTOS).map((c) => ({ c, rotulo: game.i18n.localize(`OP2.Atributo.${c}`), grupo: "atributo" })),
        ...Object.keys(PERICIAS).map((c) => ({ c, rotulo: game.i18n.localize(`OP2.Pericia.${c}`), grupo: "pericia" })),
      ],
      // Onde a habilidade se oferece (ou dá bônus): atributo, perícia ou tipo de teste.
      alvosDeTeste: [
        ...TIPOS_DE_TESTE.map((c) => ({ c, rotulo: game.i18n.localize(`OP2.TipoDeTeste.${c}`) })),
        ...Object.keys(ATRIBUTOS).map((c) => ({ c, rotulo: game.i18n.localize(`OP2.Atributo.${c}`) })),
        ...Object.keys(PERICIAS).map((c) => ({ c, rotulo: game.i18n.localize(`OP2.Pericia.${c}`) })),
      ].map((o) => ({ ...o, marcada: this.item.system.efeito?.chaves?.has?.(o.c) ?? false, bonus: this.item.system.bonusFixo?.alvo === o.c })),
      tiposDeDano: TIPOS_DANO.map((v) => ({ v, rotulo: game.i18n.localize(`OP2.TipoDano.${v}`), sel: v === this.item.system.danoTipo })),
      treinos: TREINOS_ARMA.map((v) => ({ v, rotulo: game.i18n.localize(`OP2.Van.Treino.${v}`), sel: v === this.item.system.treino })),
      empunhaduras: [1, 2].map((v) => ({ v, rotulo: game.i18n.localize(`OP2.Van.Maos${v}`), sel: v === this.item.system.maos })),
      maoRotulo: this.item.system.mao ? game.i18n.localize(`OP2.Equipar.Onde.${this.item.system.mao}`) : "",
      precos: ["—", "I", "II", "III", "IV", "V", "VI"].map((rotulo, v) => ({ v, rotulo, sel: v === (this.item.system.preco ?? 0) })),
      condicoesAcerto: CONDICOES.map((c) => ({ v: c.id, rotulo: game.i18n.localize(c.name), sel: c.id === this.item.system.aoAcertar?.condicao })),
      protecoes: PROTECOES.map((v) => ({ v, rotulo: game.i18n.localize(`OP2.TipoDano.${v}`), sel: v === this.item.system.armaduraTipo })),
      propriedadesArma: PROPRIEDADES_ARMA.map((v) => ({
        v, rotulo: game.i18n.localize(`OP2.PropriedadeArma.${v}.nome`), dica: game.i18n.localize(`OP2.PropriedadeArma.${v}.texto`),
        marcada: this.item.system.propriedades?.has?.(v) ?? false,
      })),
      // Uso e passiva do equipamento.
      usosItem: (this.item.system.usos ?? []).map((u, i) => ({
        ...u, i,
        tipos: TIPOS_DE_USO.map((t) => ({ t, rotulo: game.i18n.localize(`OP2.Uso.Tipo.${t}`), sel: t === u.tipo })),
        ehTexto: u.tipo === "texto",
      })),
      passivas: this.item.type === "equipamento"
        ? opcoesDePassiva().map((c) => ({ ...c, sel: c.id === this.item.system.passiva?.status })) : [],
      descricao: await editor.enrichHTML(this.item.system.descricao ?? "", {
        relativeTo: this.item, secrets: this.item.isOwner,
      }),
    };
  }

  /** Caixas que gravam um conjunto (habilidades da arma, onde a habilidade vale). */
  _onRender(contexto, opcoes) {
    super._onRender(contexto, opcoes);
    for (const caixa of this.element.querySelectorAll("[data-conjunto]")) {
      caixa.addEventListener("change", async (evento) => {
        evento.stopPropagation();
        const caminho = caixa.dataset.conjunto;
        const valores = [...this.element.querySelectorAll(`[data-conjunto="${caminho}"]:checked`)].map((c) => c.value);
        await this.item.update({ [caminho]: valores });
      });
    }
  }

  static async #adicionarUso() {
    const usos = this.item.system.toObject().usos ?? [];
    usos.push({ formula: "1d6", tipo: "curaPV", texto: "" });
    await this.item.update({ "system.usos": usos });
  }

  static async #removerUso(_evento, alvo) {
    const usos = (this.item.system.toObject().usos ?? []).filter((_u, i) => i !== Number(alvo.dataset.i));
    await this.item.update({ "system.usos": usos });
  }

  static async #abrirSeletor(_evento, alvo) {
    alvo.closest(".op2-controle-dado")?.classList.toggle("aberto");
    posicionarMenuDeDado(alvo.closest(".op2-controle-dado"));
  }

  static async #escolherDado(_evento, alvo) {
    alvo.closest(".op2-controle-dado")?.classList.remove("aberto");
    await this.item.update({ [alvo.dataset.caminho]: alvo.dataset.dado });
  }
}
