import { TIPOS_MUNICAO } from "../cena/municao-regras.mjs";
import { TIPOS_DANO, PROTECOES, PROPRIEDADES_ARMA, TREINOS_ARMA } from "../cena/tipos-dano.mjs";

/**
 * Equipamento genérico.
 *
 * No Gamma o item ocupa espaços (a carga é o dado de Físico), a arma tem tipo de dano
 * e habilidades, e cada proteção vale para um tipo de dano.
 */
export class EquipamentoData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    const { SchemaField, NumberField, BooleanField, HTMLField, StringField, ArrayField, SetField } = foundry.data.fields;

    return {
      quantidade: new NumberField({ required: true, initial: 1, min: 0, integer: true, nullable: false }),
      /** Em uso: na mão ou no corpo. `mao` diz qual ("" = vestido, ou ficha antiga). */
      equipado: new BooleanField({ required: true, initial: false }),
      mao: new StringField({ required: true, initial: "", blank: true, choices: ["", "esquerda", "direita", "ambas"] }),
      /** A ordem em que as peças foram vestidas: só as duas primeiras valem. */
      vestidoEm: new NumberField({ required: true, initial: 0, min: 0, integer: true, nullable: false }),
      descricao: new HTMLField({ required: true, initial: "", blank: true }),
      /** Espaços que cada unidade ocupa, e quantos ela acrescenta à carga (Mochila: +2). */
      espacos: new NumberField({ required: true, initial: 1, min: 0, nullable: false }),
      cargaExtra: new NumberField({ required: true, initial: 0, min: 0, integer: true, nullable: false }),
      /** Preço de I a VI (0 = sem preço); só conta na van (Arsenal da Van). */
      preco: new NumberField({ required: true, initial: 0, min: 0, max: 6, integer: true, nullable: false }),
      /** Peça de vestir: só duas dão benefício ao mesmo tempo. */
      vestuario: new BooleanField({ required: true, initial: false }),
      /** Remédio injetado: vale até o fim da cena e some sozinho. */
      temporario: new BooleanField({ required: true, initial: false }),
      /** "Uma vez por cena" já usado (Óculos Escuros, Jaqueta de Couro). */
      usadoNaCena: new BooleanField({ required: true, initial: false }),
      /** Munição que a arma usa ou que o pacote traz (vazio = pelo nome). */
      municao: new StringField({ required: true, initial: "", blank: true, choices: ["", ...TIPOS_MUNICAO] }),
      /** Acertou com a arma: condição por uma rodada, com o teste que evita (Taser). */
      aoAcertar: new SchemaField({
        condicao: new StringField({ required: true, initial: "", blank: true }),
        pericia: new StringField({ required: true, initial: "vigor", blank: true }),
        dt: new NumberField({ required: true, initial: 13, min: 0, integer: true, nullable: false }),
      }),
      /** Bônus numérico numa perícia enquanto equipado (Coturno: +1 em Atletismo). */
      bonusPericia: new SchemaField({
        pericia: new StringField({ required: true, initial: "", blank: true }),
        valor: new NumberField({ required: true, initial: 0, integer: true, nullable: false }),
      }),
      /** Dado que o item oferece nos testes de uma perícia (Kit de Primeiros Socorros: d6). */
      dadoPericia: new SchemaField({
        pericia: new StringField({ required: true, initial: "", blank: true }),
        dado: new StringField({ required: true, initial: "d6", blank: false }),
      }),
      /** Bandoleira: sacar item é de graça. */
      saqueLivre: new BooleanField({ required: true, initial: false }),

      /** Tipo do dano da arma e as habilidades dela (Gamma, Arsenal da Van). */
      danoTipo: new StringField({ required: true, initial: "", blank: true, choices: ["", ...TIPOS_DANO] }),
      /** Classe da arma nas tabelas do livro: treinamento e empunhadura (0 = não informada). */
      treino: new StringField({ required: true, initial: "", blank: true, choices: ["", ...TREINOS_ARMA] }),
      maos: new NumberField({ required: true, initial: 0, min: 0, max: 2, integer: true, nullable: false }),
      propriedades: new SetField(new StringField({ choices: PROPRIEDADES_ARMA }), { initial: () => [] }),

      /** Armas mudam o dano de RB para RA no combate corpo a corpo (spec §8.1). */
      arma: new BooleanField({ required: true, initial: false }),
      /** Arma à distância: o Agredir sugere Pontaria (sem marcar, o nome decide: arco, pistola…). */
      distancia: new BooleanField({ required: true, initial: false }),
      /** Modificador de dano da arma: dano = RA + modificador. */
      danoBonus: new NumberField({ required: true, initial: 0, integer: true, nullable: false }),
      /** Bônus fixo no teste de ataque com a arma (Gládio: +1), somado ao total. */
      ataqueBonus: new NumberField({ required: true, initial: 0, integer: true, nullable: false }),
      /** Reduz uma perícia em N passos enquanto equipado (elmo: Percepção; cota de malha: Furtividade). */
      penalidade: new SchemaField({
        pericia: new StringField({ required: true, initial: "", blank: true }),
        passos: new NumberField({ required: true, initial: 0, min: 0, max: 4, integer: true, nullable: false }),
      }),
      /** Crítico com dois valores iguais a partir deste número ao atacar com a arma (0 = padrão, 6). */
      criticoMinimo: new NumberField({ required: true, initial: 0, min: 0, max: 12, integer: true, nullable: false }),
      /** Escudo: perdeu o teste oposto de ataque mas somou 7+, reduz a RB do dano recebido. */
      escudo: new BooleanField({ required: true, initial: false }),
      /** Pontos de armadura que o item fornece. */
      armadura: new NumberField({ required: true, initial: 0, min: 0, integer: true, nullable: false }),
      /** Contra que dano a proteção vale (vazio = qualquer dano físico) e quantos pontos já gastou. */
      armaduraTipo: new StringField({ required: true, initial: "", blank: true, choices: ["", ...PROTECOES] }),
      armaduraGastos: new NumberField({ required: true, initial: 0, min: 0, integer: true, nullable: false }),

      /** Ferramentas com carga limitada: UV tem 3, Pó Revelador tem 5 (spec §9). */
      cargas: new SchemaField({
        usa: new BooleanField({ required: true, initial: false }),
        value: new NumberField({ required: true, initial: 0, min: 0, integer: true, nullable: false }),
        max: new NumberField({ required: true, initial: 0, min: 0, integer: true, nullable: false }),
      }),

      /**
       * Uso do item (poção, kit, runa): cada efeito é uma fórmula e o que ela faz —
       * dano físico/mental nos alvos, cura de PV/PD em quem usa, um dado de esconderijo
       * ou só um texto (`module/cena/usar-item.mjs`).
       */
      usos: new ArrayField(new SchemaField({
        formula: new StringField({ required: true, initial: "", blank: true }),
        tipo: new StringField({ required: true, initial: "curaPV", blank: false,
          choices: ["danoFisico", "danoMental", "curaPV", "curaPD", "protecao", "coagulante", "condicao", "esconderijo", "texto"] }),
        texto: new StringField({ required: true, initial: "", blank: true }),
      }), { initial: () => [] }),
      /** Com mais de um efeito: quem usa escolhe UM (um OU outro). */
      escolhaUnica: new BooleanField({ required: true, initial: true }),
      /** Usar gasta uma carga (ou uma unidade). */
      gastaAoUsar: new BooleanField({ required: true, initial: false }),
      /** O que aparece quando o item é gasto (e se tentarem usar de novo). */
      mensagemGasto: new StringField({ required: true, initial: "", blank: true }),
      /** Enquanto está na ficha (e não foi gasto): uma condição e o símbolo na ficha. */
      passiva: new SchemaField({
        status: new StringField({ required: true, initial: "", blank: true }),
        simbolo: new BooleanField({ required: true, initial: false }),
      }),
    };
  }
}
