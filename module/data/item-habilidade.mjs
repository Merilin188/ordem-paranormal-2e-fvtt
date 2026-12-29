/**
 * Habilidade — de perfil, de ocupação ou ganha por nível/treino (spec §2.1).
 *
 * O playtest é assimétrico de propósito: habilidades fazem coisas diferentes entre si,
 * não concedem bônus genéricos (spec §1). Por isso o efeito mecânico aqui é declarativo
 * e restrito ao que o motor sabe aplicar — o resto é texto para a mesa.
 */
import { ATRIBUTOS, PERICIAS } from "../config.mjs";

export const ORIGENS_HABILIDADE = ["perfil", "ocupacao", "nivel", "treino", "outra"];

/** O que a habilidade oferece a um teste, quando o jogador escolhe usá-la. */
export const EFEITOS_HABILIDADE = ["nenhum", "passo", "dado-extra"];

/** O que o teste é, além da perícia: habilidades podem valer só para um destes. */
export const TIPOS_DE_TESTE = ["examinar", "ataque", "trauma"];

export class HabilidadeData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    const { SchemaField, StringField, NumberField, BooleanField, HTMLField, SetField } = foundry.data.fields;

    return {
      origem: new StringField({ required: true, initial: "perfil", choices: ORIGENS_HABILIDADE, blank: false }),
      /** Perfil de origem, quando `origem === "perfil"`. */
      perfil: new StringField({ required: true, initial: "", blank: true }),
      custo: new StringField({ required: true, initial: "", blank: true }),
      /**
       * PD cobrados ao usar a habilidade num teste. `custo` é texto livre para a mesa
       * ler; este é o número que o diálogo de teste desconta quando o jogador marca a
       * habilidade — sem isso "gaste 2 PD para receber +d4" ficava só na descrição.
       */
      custoPD: new NumberField({ required: true, initial: 0, min: 0, integer: true, nullable: false }),
      descricao: new HTMLField({ required: true, initial: "", blank: true }),

      efeito: new SchemaField({
        tipo: new StringField({ required: true, initial: "nenhum", choices: EFEITOS_HABILIDADE, blank: false }),
        /** Passos concedidos quando `tipo === "passo"`. Pode ser negativo. */
        passos: new NumberField({ required: true, initial: 1, integer: true, nullable: false }),
        /** Dado adicional quando `tipo === "dado-extra"`; conta contra o teto de 4 (spec §4.5). */
        dado: new StringField({ required: true, initial: "d6", blank: false }),
        /** Vazio = oferece em qualquer teste; senão, só nestas chaves. */
        chaves: new SetField(new StringField(), { initial: () => [] }),
        /** Efeitos paranormais raros podem levar d12 → d20; precisa ser declarado (spec §3). */
        permitirD20: new BooleanField({ required: true, initial: false }),
        /**
         * PD recuperados quando Examinar revela informação nova ("Amor pela Descoberta",
         * ficha do Antônio, Ato II). Zero = a habilidade não faz isso. Aplicado em
         * `examinar()`, que é quem sabe se houve informação nova.
         */
        pdAoDescobrir: new NumberField({ required: true, initial: 0, min: 0, integer: true, nullable: false }),
      }),

      /** Bônus numérico fixo: alvo = perícia ou tipo de teste ("examinar", "ataque"). */
      bonusFixo: new SchemaField({
        alvo: new StringField({ required: true, initial: "", blank: true }),
        valor: new NumberField({ required: true, initial: 0, integer: true, nullable: false }),
      }),
      /** Dano a mais nos ataques com arma (Para Bellum: +2 com armas de fogo). */
      danoBonus: new SchemaField({
        valor: new NumberField({ required: true, initial: 0, integer: true, nullable: false }),
        soFogo: new BooleanField({ required: true, initial: false }),
      }),
      /** Uma vez por cena: já usada (Incansável, Sexto Sentido, a recuperação do Estoico). */
      usadoNaCena: new BooleanField({ required: true, initial: false }),

      /**
       * Barra de Ímpeto (fichas do Ato I). O estado mora AQUI, não no personagem:
       * a barra é a habilidade. Guardada no ator, apagar a habilidade deixava a barra
       * para trás (achado em uso real). `espacos: 0` = esta habilidade não é uma barra.
       */
      impeto: new SchemaField({
        espacos: new NumberField({ required: true, initial: 0, min: 0, max: 6, integer: true, nullable: false }),
        preenchidos: new NumberField({ required: true, initial: 0, min: 0, max: 6, integer: true, nullable: false }),
      }),

      /** Automação do poder (module/cena/poderes.mjs). Vazio = só texto. */
      automacao: new StringField({ required: true, initial: "", blank: true }),
      /** Análise: marcadores guardados (máx. 4). */
      marcadores: new NumberField({ required: true, initial: 0, min: 0, max: 4, integer: true, nullable: false }),
      /** Espectro, o lobo: machucado até o fim da cena. */
      machucadoNaCena: new BooleanField({ required: true, initial: false }),
      /** Curandeiro: quem já foi curado nesta cena. */
      alvosNaCena: new foundry.data.fields.ArrayField(new StringField(), { initial: () => [] }),
      /** Prontidão: em que rodada já foi usada. */
      usadoNaRodada: new StringField({ required: true, initial: "", blank: true }),
      /** Arsenal de Herborista: preparados já usados (cada um é de uso único). */
      arsenal: new SchemaField({
        tonico: new BooleanField({ required: true, initial: false }),
        balsamo: new BooleanField({ required: true, initial: false }),
        vespa: new BooleanField({ required: true, initial: false }),
      }),

      /** Habilidades podem ter uso próprio em cenas de investigação (spec §6.6). */
      usoEmInvestigacao: new HTMLField({ required: true, initial: "", blank: true }),
    };
  }

  /**
   * A habilidade se oferece neste teste?
   *
   * Casa contra a perícia E contra o atributo pareado: "quando faz um teste mental"
   * (Foco Mental, ficha do Ato I) é sobre o atributo, não sobre uma perícia
   * específica. Comparar só a chave da perícia fazia a habilidade nunca aparecer
   * (achado em uso real: "adiciona +d4 na rolagem, como fazer isso?").
   *
   * @param {string} chavePericia   ex.: "percepcao" ou "aptidao.artes"
   * @param {string} [chaveAtributo] ex.: "mente" — o atributo que vai ser rolado junto
   * @param {string} [tipoDeTeste] "examinar", "ataque", "trauma"… (o que o teste é)
   */
  aplicavelA(chavePericia, chaveAtributo, tipoDeTeste = "") {
    if (this.efeito.tipo === "nenhum") return false;
    if (!this.efeito.chaves.size) return true;
    return this.efeito.chaves.has(chavePericia)
      || (Boolean(chaveAtributo) && this.efeito.chaves.has(chaveAtributo))
      || (Boolean(tipoDeTeste) && this.efeito.chaves.has(tipoDeTeste));
  }

  /**
   * PD cobrados ao usar a habilidade num teste.
   *
   * `custoPD` é o número; quando ele não foi preenchido — habilidade escrita à mão, ou
   * importada antes do campo existir — vale o que estiver escrito em `custo` ("2 PD").
   * Sem isso, "gaste 2 PD para receber +d4" não cobrava nada (achado em uso real).
   */
  get custoEmPD() {
    // Sexto Sentido: os 3 PD são da ação; o d10 já ganho entra no teste de graça.
    if (this.automacao === "sextoSentido") return 0;
    if (this.custoPD > 0) return this.custoPD;
    const escrito = /(\d+)\s*(pd|dp)\b/i.exec(this.custo ?? "");
    return escrito ? Number(escrito[1]) : 0;
  }

  /** Esta habilidade É uma barra de Ímpeto? */
  get temBarraImpeto() {
    return this.impeto.espacos > 0;
  }

  get impetoCheio() {
    return this.temBarraImpeto && this.impeto.preenchidos >= this.impeto.espacos;
  }

  /** Chaves válidas para o seletor da ficha do item. */
  static chavesDisponiveis() {
    return [...Object.keys(ATRIBUTOS), ...Object.keys(PERICIAS), ...TIPOS_DE_TESTE];
  }
}
