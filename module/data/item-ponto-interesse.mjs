/**
 * Ponto de Interesse (POI) — a unidade das cenas de investigação (spec §6.2).
 *
 * Três seções com visibilidades diferentes: o cabeçalho é narrado quando alguém
 * Investiga, o quadro de informações é revelado linha a linha, e a descrição
 * contextual é só do mestre — é ela que resolve as interações livres (spec §6.3.2).
 *
 * O estado de revelação NÃO fica aqui: é por personagem ("uma informação que você
 * ainda não tinha recebido") e mora no actor, em `estado.infosReveladas` — assim o
 * jogador grava as próprias descobertas sem precisar de permissão no item.
 */
import { FERRAMENTAS_POI } from "../config.mjs";

export class PontoInteresseData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    const {
      SchemaField, StringField, NumberField, BooleanField, HTMLField, ArrayField,
    } = foundry.data.fields;

    // `null` = leitura normal, sem reação; texto = o que a ferramenta revela (spec §9.3).
    const ferramentas = {};
    for (const chave of FERRAMENTAS_POI) {
      // Rádio Modificado tem estrutura própria — minigame de ordenação de palavras
      // (spec §9.2), não cabe no texto livre das outras (docs/LACUNAS.md).
      if (chave === "radio") continue;
      ferramentas[chave] = new HTMLField({ nullable: true, initial: null });
    }
    ferramentas.radio = new SchemaField({
      conjuntos: new ArrayField(new SchemaField({
        verdadeiro: new BooleanField({ required: true, initial: true }),
        // As peças certas, em ordem: blocos separados por " | " (como o livro imprime)
        // ou palavras separadas por espaço (docs/LACUNAS.md). O app mistura as peças
        // de todos os conjuntos na hora de jogar; conferir é comparar de novo.
        frase: new StringField({ required: true, initial: "", blank: true }),
      }), { initial: () => [] }),
      // Reação sem enigma ("sai um som horripilante similar a gritos", o Ídolo): o rádio
      // reage, mas não há nada para ordenar — vira o card de leitura comum.
      texto: new HTMLField({ required: true, initial: "", blank: true }),
    }, { nullable: true, initial: null });

    return {
      /** Narrada ao Investigar. */
      descricaoBasica: new HTMLField({ required: true, initial: "", blank: true }),

      /** Só do mestre: a explicação completa, que resolve interações livres. */
      descricaoContextual: new HTMLField({ required: true, initial: "", blank: true }),

      /**
       * Quadro de informações: Perícia · DT · Informação. A coluna DT é lida de duas
       * formas — Investigar compara o tamanho do dado, Examinar compara a soma
       * rolada (spec §6.3). `pericia` aceita "percepcao" e "aptidao.artes".
       */
      informacoes: new ArrayField(new SchemaField({
        id: new StringField({ required: true, blank: false }),
        pericia: new StringField({ required: true, initial: "percepcao", blank: false }),
        // "Aptidão (artes ou folclore)", "Acrobacia ou Sobrevivência": a mesma linha
        // achada por outra perícia. Qualquer uma delas serve, com a mesma DT.
        periciasAlternativas: new ArrayField(new StringField({ required: true, blank: false }), { required: true, initial: () => [] }),
        dt: new NumberField({ required: true, initial: 10, min: 0, integer: true, nullable: false }),
        texto: new HTMLField({ required: true, initial: "", blank: true }),
        // A foto e o áudio que vão junto com a pista (o recado no celular, a foto do monograma).
        imagem: new StringField({ required: true, initial: "", blank: true }),
        audio: new StringField({ required: true, initial: "", blank: true }),
        // Três estados por linha, não dois. Com só `oculta` não existia o estado
        // do meio — o que a mesa mais usa: `oculta` trancava a linha até pro
        // Examinar, e não-oculta já aparecia pronta na tela do jogador. Não havia
        // como deixar algo "lá pra ser achado" (achado em uso real: "não volta a
        // ficar disponível para procurar").
        //
        //   oculta  → rascunho do mestre: invisível E não descobrível
        //   aberta  → o jogador vê sem gastar ação (o mestre já entregou)
        //   nenhuma → o padrão: só quem Examinar com a perícia e a DT descobre
        //
        // `resolverInvestigacao`/`resolverExaminar` filtram as duas: rascunho
        // porque não existe, aberta porque já é sabida — e aí não conta como
        // "informação nova" para efeito do custo de 1 PD (spec §6.3.1).
        oculta: new BooleanField({ required: true, initial: false }),
        aberta: new BooleanField({ required: true, initial: false }),
        // Quem achou pode contar ao grupo: a linha fica visível para todos os
        // participantes, com o nome de quem contou, e deixa de ser "informação nova"
        // para os outros — como `aberta`, mas por decisão do jogador, não do mestre.
        // Guarda os ids dos atores que contaram; vazio é o padrão.
        contadaPor: new ArrayField(new StringField({ required: true, blank: false }), { required: true, initial: () => [] }),
        // Ponto trancado (`acesso.bloqueado`): a linha fica do lado de FORA da tranca e
        // pode ser achada antes de abrir. É o "Ofício (metalurgia) DT 8: você analisa a
        // construção do baú" — lê-se o baú fechado; o que tem dentro, não.
        foraDaTranca: new BooleanField({ required: true, initial: false }),
        // Itens que esta pista guarda (uuids): o gládio e o elmo dentro do baú. Achar
        // a pista não entrega nada — o mestre transfere pelo card (`itens-pista.mjs`).
        itens: new ArrayField(new StringField({ required: true, blank: false }), { required: true, initial: () => [] }),
      })),

      /**
       * Ponto bloqueado por um desafio de acesso (o baú trancado, a porta emperrada):
       * enquanto nenhum desafio do ponto estiver vencido, Examinar só alcança as
       * linhas marcadas `foraDaTranca`. Vencer o desafio (ou o mestre liberar à mão)
       * grava `liberado` e narra `aoLiberar` no chat.
       */
      acesso: new SchemaField({
        bloqueado: new BooleanField({ required: true, initial: false }),
        liberado: new BooleanField({ required: true, initial: false }),
        aoLiberar: new HTMLField({ required: true, initial: "", blank: true }),
      }),

      ferramentas: new SchemaField(ferramentas),

      // A foto e o áudio da leitura principal de cada ferramenta (a foto da Câmera, o
      // arquivo de bipes do Medidor EMF). O texto dela fica em `ferramentas`.
      midias: new SchemaField(Object.fromEntries(FERRAMENTAS_POI.map((chave) => [chave, new SchemaField({
        imagem: new StringField({ required: true, initial: "", blank: true }),
        audio: new StringField({ required: true, initial: "", blank: true }),
      })]))),
      // Outras descobertas da mesma ferramenta neste ponto, inclusive a que o mestre
      // escreveu na hora de responder. Cada uma pode ir ou não (`pecasDaFerramenta`).
      leituras: new ArrayField(new SchemaField({
        id: new StringField({ required: true, blank: false }),
        ferramenta: new StringField({ required: true, blank: false, choices: FERRAMENTAS_POI }),
        texto: new HTMLField({ required: true, initial: "", blank: true }),
        imagem: new StringField({ required: true, initial: "", blank: true }),
        audio: new StringField({ required: true, initial: "", blank: true }),
      }), { required: true, initial: () => [] }),
      // Peças de ferramenta que já são do grupo todo, e por quem (como `contadaPor` das linhas).
      leiturasContadas: new ArrayField(new SchemaField({
        id: new StringField({ required: true, blank: false }),
        por: new StringField({ required: true, blank: false }),
      }), { required: true, initial: () => [] }),
      // Itens guardados aqui que já foram para uma ficha, e as fichas (ids de ator) que os
      // receberam: cada um vira foto no Quadro Mental. Gastar o item não apaga (`itens-pista.mjs`).
      itensEntregues: new ArrayField(new SchemaField({
        item: new StringField({ required: true, blank: false }),
        por: new ArrayField(new StringField({ required: true, blank: false }), { required: true, initial: () => [] }),
      }), { required: true, initial: () => [] }),

      /**
       * Quantos dados o Laboratório Portátil rola neste ponto (spec §9.1: 4 a 6, "conforme
       * instruções no ponto de interesse" — o livro imprime "Sequência mínima: N" ao lado
       * da leitura). O app usa isto como padrão quando aberto a partir do ponto.
       */
      laboratorioDados: new NumberField({ required: true, initial: 4, min: 4, max: 6, integer: true, nullable: false }),

      /** O Laser de Varredura revela quais POIs reagem às demais ferramentas (spec §9). */
      reveladoPorLaser: new BooleanField({ required: true, initial: false }),
      // Transições de cena (só do mestre): levar a mesa até a imagem do lugar, trocando
      // de cena ou abrindo uma janela para todos (`module/cena/transicoes.mjs`).
      transicoes: new ArrayField(new SchemaField({
        id: new StringField({ required: true, blank: false }),
        nome: new StringField({ required: true, initial: "", blank: true }),
        imagem: new StringField({ required: true, initial: "", blank: true }),
        // "cena": cria uma cena a partir da imagem (no primeiro uso); "existente": leva
        // para uma cena que o mestre escolheu; "janela": abre a imagem para todos.
        modo: new StringField({ required: true, initial: "cena", choices: ["cena", "existente", "janela"], blank: false }),
        padrao: new BooleanField({ required: true, initial: false }),
        // A cena criada no primeiro uso (modo "cena") ou a escolhida (modo "existente").
        cenaUuid: new StringField({ required: true, initial: "", blank: true }),
        // Quando a foto aparece ao grupo no Quadro Mental: "" = só quando o mestre a libera lá (`fotoAVista`).
        quadro: new StringField({ required: true, initial: "", blank: true, choices: ["", "ponto", "mostrar", "nunca"] }),
        mostrada: new BooleanField({ required: true, initial: false }),
      }), { initial: () => [] }),
      // Desafios de acesso deste ponto (uuids de Item): a porta trancada do Depósito A
      // é do Depósito A. Um desafio também pode ficar solto, sem ponto (achado em uso
      // real: "geralmente o desafio é atrelado a um ponto, e não dá pra saber").
      desafios: new ArrayField(new StringField({ required: true, blank: false }), { initial: () => [] }),
    };
  }
}
