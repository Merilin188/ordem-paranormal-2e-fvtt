/**
 * Criatura — oponente de combate (bestiário de Contos da Vigília). Parte da ficha
 * reduzida de NPC (atributos, perícias declaradas, PV/PD) e acrescenta o que o
 * bloco de estatísticas do livro traz: ações de ataque (dados do teste e dano em
 * RA/RB + N), habilidades especiais, redução de dano e a estratégia de combate.
 */
import { NpcData } from "./actor-npc.mjs";
import { TIPOS_DANO, ELEMENTOS } from "../cena/tipos-dano.mjs";

export class CriaturaData extends NpcData {
  static defineSchema() {
    const { SchemaField, StringField, BooleanField, HTMLField, NumberField, TypedObjectField, ObjectField } = foundry.data.fields;
    const tipoDeDano = () => new StringField({ required: true, initial: "", blank: true, choices: ["", ...TIPOS_DANO] });
    const elemento = () => new StringField({ required: true, initial: "", blank: true, choices: ["", ...ELEMENTOS] });
    const ataque = new SchemaField({
      nome: new StringField({ required: true, initial: "", blank: true }),
      alcance: new StringField({ required: true, initial: "corpo", choices: ["corpo", "distancia"] }),
      // "2d6", "d8+d6", "2d10": cada dado é um dado do teste (somados como sempre).
      dados: new StringField({ required: true, initial: "2d6", blank: true }),
      // "RA+1", "RB", "RA+4"; vazio = sem dano direto (ex.: Afogar).
      dano: new StringField({ required: true, initial: "RA", blank: true }),
      danoTipo: tipoDeDano(),
      elemento: elemento(),
      nota: new StringField({ required: true, initial: "", blank: true }),
      // Id da habilidade que entra de graça quando o ataque acerta.
      aoAcertar: new StringField({ required: true, initial: "", blank: true }),
      ordem: new NumberField({ required: true, initial: 0, integer: true }),
    });
    const habilidade = new SchemaField({
      nome: new StringField({ required: true, initial: "", blank: true }),
      // O que a mesa lê no chat.
      texto: new StringField({ required: true, initial: "", blank: true }),
      // Bastidor: no mesmo card, mas só o mestre vê.
      textoMestre: new StringField({ required: true, initial: "", blank: true }),
      // Dano da habilidade ("2d6", "1d4+1"); vazio = sem dano. Rola ao mostrar no chat.
      dano: new StringField({ required: true, initial: "", blank: true }),
      danoRecurso: new StringField({ required: true, initial: "pv", choices: ["pv", "pd"] }),
      danoTipo: tipoDeDano(),
      elemento: elemento(),
      // Condição do sistema que ela aplica (id de CONDICOES) e/ou um efeito escrito à mão.
      condicao: new StringField({ required: true, initial: "", blank: true }),
      // Teste que evita: perícia e DT, ou (DT 0) oposto à perícia da própria criatura.
      resistePericia: new StringField({ required: true, initial: "", blank: true }),
      resisteDt: new NumberField({ required: true, initial: 13, min: 0, integer: true, nullable: false }),
      resisteContra: new StringField({ required: true, initial: "", blank: true }),
      // NEX a partir do qual a pessoa nem é afetada (Presença Aterradora); 0 = não há.
      resisteNex: new NumberField({ required: true, initial: 0, min: 0, integer: true, nullable: false }),
      // Quem passa sofre metade do dano; quem falha recebe um dado de pavor.
      metade: new BooleanField({ required: true, initial: false }),
      pavor: new BooleanField({ required: true, initial: false }),
      // É pelo olhar: cego não é afetado e os Óculos Escuros ajudam a resistir.
      visual: new BooleanField({ required: true, initial: false }),
      // A condição passa sozinha uma rodada depois.
      porRodada: new BooleanField({ required: true, initial: false }),
      condicaoExtra: new StringField({ required: true, initial: "", blank: true }),
      efeito: new StringField({ required: true, initial: "", blank: true }),
      ordem: new NumberField({ required: true, initial: 0, integer: true }),
    });
    const colecao = (campo) => (TypedObjectField ? new TypedObjectField(campo) : new ObjectField());
    return {
      ...super.defineSchema(),
      ataques: colecao(ataque),
      habilidades: colecao(habilidade),
      // "70+d4, 60+d6, 50+d8": os PV de cada fase e o dado que ela dá aos testes.
      fases: new StringField({ required: true, initial: "", blank: true }),
      faseAtual: new NumberField({ required: true, initial: 1, min: 1, integer: true, nullable: false }),
      reducaoDano: new NumberField({ required: true, initial: 0, min: 0, integer: true }),
      // O que passa por cima da redução: "sangue, perfuracao-sem-fogo" (tipos-dano.mjs).
      rdExcecoes: new StringField({ required: true, initial: "", blank: true }),
      estrategia: new HTMLField({ required: true, initial: "", blank: true }),
    };
  }

  /** A criatura tem todas as perícias: a da lista é a treinada; rola com o atributo dela. */
  get pareiaPericias() { return true; }
}

export { dadosDoAtaque, danoDoAtaque, fasesDaCriatura } from "./ataque-criatura.mjs";
