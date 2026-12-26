/**
 * Regras dos desafios de acesso físico, isoladas do Foundry (spec §7.2/§7.4).
 *
 * Arrombar acumula Rolagem Alta numa pontuação até estourar a Pontuação Alvo (PA)
 * do objeto; o teto de tentativas é opcional — só fechaduras do playtest têm um.
 * Alcançar não guarda estado: o dano de queda depende só do modo e do resultado.
 */

/**
 * ARROMBAR — acumula RA na pontuação, sem passar da PA (spec §7.2).
 * @param {{pontuacaoAtual: number, pontuacaoAlvo: number}} desafio
 * @param {number} ra
 * @returns {number} nova pontuação
 */
export function acumularArrombar(desafio, ra) {
  return Math.min(desafio.pontuacaoAlvo, desafio.pontuacaoAtual + ra);
}

/** @returns {boolean} a pontuação já atingiu a PA. */
export function arrombou(desafio) {
  return desafio.pontuacaoAtual >= desafio.pontuacaoAlvo;
}

/**
 * O desafio está vencido por alguma abordagem ligada? É o "Resolvido" do card, no
 * painel e na janela de ações.
 * @param {object} system — o `system` do Item desafio-acesso.
 */
export function desafioResolvido(system) {
  const { abordagens = {} } = system;
  return Boolean((abordagens.arrombar && arrombou(system))
    || (abordagens.destrancar && system.destrancado)
    || (abordagens.hackTecnico && system.hackTecnico?.resolvido)
    || (abordagens.hackSocial && system.hackSocial?.resolvido)
    || (abordagens.generico && system.generico?.resolvido)
    || (abordagens.equilibrar && system.equilibrar?.resolvido)
    || (abordagens.alcancar && system.alcancar?.resolvido)
    || (abordagens.escalar && system.escalar?.resolvido));
}

/** @returns {boolean} 0 tentativas = sem teto; caso contrário, estourou o teto. */
export function excedeuTentativas(desafio) {
  return desafio.maxTentativas > 0 && desafio.tentativasUsadas >= desafio.maxTentativas;
}

/**
 * ALCANÇAR (spec §7.4): seguro falha com dano = RB (recomeça do zero); arriscado
 * falha com dano = RA (uma ação só, DT+3).
 * @param {"seguro"|"arriscado"} modo
 * @param {{ra: number, rb: number}} resultado
 * @returns {number}
 */
export function danoDeAlcancar(modo, resultado) {
  return modo === "arriscado" ? resultado.ra : resultado.rb;
}

/**
 * ALCANÇAR seguro em duas ações em sequência (livro): sem marca, é a 1ª; com a marca
 * da rodada em que a 1ª foi feita, ainda é a mesma ação ("aguardando"); em outra
 * rodada (o próximo turno, a próxima rodada da investigação), é a 2ª. Pura.
 * @param {{rodada: string}|null} pendente  a marca da 1ª ação
 * @param {string} rodadaAtual  `chaveDaRodada()`
 * @returns {"primeira"|"aguardando"|"segunda"}
 */
export function etapaDoAlcancarSeguro(pendente, rodadaAtual) {
  if (!pendente) return "primeira";
  return pendente.rodada === rodadaAtual ? "aguardando" : "segunda";
}

/**
 * DESTRANCAR (spec §7.1): Mastermind numérico — cada posição do palpite é
 * comparada contra a mesma posição da senha, não contra o conjunto inteiro.
 * @param {number[]} senha oculta, gerada pelo mestre
 * @param {number[]} palpite mesmo tamanho da senha
 * @returns {("exato"|"alto"|"baixo")[]}
 */
export function avaliarPalpite(senha, palpite) {
  return senha.map((valor, i) => {
    if (palpite[i] === valor) return "exato";
    return palpite[i] > valor ? "alto" : "baixo";
  });
}

/** @param {("exato"|"alto"|"baixo")[]} resultado */
export function venceuDestrancar(resultado) {
  return resultado.length > 0 && resultado.every((r) => r === "exato");
}

/**
 * HACKEAR (spec §7.3): falhar num hack só libera nova tentativa na rodada seguinte
 * — nunca duas vezes na mesma rodada. `ultimaTentativaRodada` é `-1` até a primeira
 * tentativa (nunca bloqueia a primeira vez).
 */
export function podeTentarHackNestaRodada(ultimaTentativaRodada, rodadaAtual) {
  return ultimaTentativaRodada < 0 || ultimaTentativaRodada < rodadaAtual;
}

/** Pelo dado da perícia: d4 = 1, d6 = 2, d8 = 3, d10 = 4, D12 = 5. */
const porDado = (dado) => Math.max(1, Math.min(5, Math.round(Number(String(dado ?? "d4").replace(/^d/i, "")) / 2) - 1));

/** HACK SOCIAL (Gamma): sem teste; o dado de Intuição diz quantas tentativas de resposta. */
export const tentativasDeHackSocial = (dadoIntuicao) => porDado(dadoIntuicao);

/** HACK TÉCNICO (Gamma): dados que podem ser rolados de novo, pela Tecnologia (d4 = 0 … D12 = 4). */
export const rerrolagensDoHack = (dadoTecnologia) => porDado(dadoTecnologia) - 1;

/**
 * HACK TÉCNICO: os dados que podem vir a seguir na sequência. Começa no d4 e nunca volta
 * para trás; o teto é o dado de Mente. Um resultado menor que o anterior quebra a sequência.
 * @param {{dado: string, valor: number}[]} sequencia
 * @param {string} dadoMente
 * @param {string[]} escada
 */
export function dadosDoProximoPasso(sequencia, dadoMente, escada) {
  const teto = Math.max(0, escada.indexOf(dadoMente));
  if (!sequencia.length) return [escada[0]];
  return escada.slice(escada.indexOf(sequencia.at(-1).dado), teto + 1);
}

/** O último resultado quebrou a sequência (saiu menor que o anterior)? */
export const sequenciaQuebrou = (sequencia) => sequencia.length > 1 && sequencia.at(-1).valor < sequencia.at(-2).valor;

/**
 * Linha da tabela de um hack que não abre sozinho (o painel do Ato I): o total do teste
 * escolhe a faixa, e a faixa entrega o problema que o jogador tem que resolver.
 *
 * As faixas vêm como o livro imprime: `10+`, `7-9`, `5-6`, `1-4`. Nada abaixo da menor
 * faixa devolve nada — o painel não deu resposta nenhuma.
 * @param {{rolagem: string, desafio: string}[]} tabela
 * @param {number} total  o total do teste
 * @returns {{rolagem: string, desafio: string}|null}
 */
export function linhaDaTabelaDeHack(tabela, total) {
  for (const linha of tabela ?? []) {
    const texto = String(linha.rolagem ?? "").replace(/\s/g, "");
    const aberta = /^(\d+)\+$/.exec(texto);
    if (aberta && total >= Number(aberta[1])) return linha;
    const faixa = /^(\d+)-(\d+)$/.exec(texto);
    if (faixa && total >= Number(faixa[1]) && total <= Number(faixa[2])) return linha;
    const exato = /^(\d+)$/.exec(texto);
    if (exato && total === Number(exato[1])) return linha;
  }
  return null;
}


/**
 * Tentativas de Destrancar por rodada, pelo dado de Crime (spec §7.1):
 * d4 = 1, d6 = 2, d8 = 3, d10 = 4, d12 = 5.
 * @param {string} dadoCrime  "d4" … "d12"
 */
export function tentativasPorRodadaDeDestrancar(dadoCrime) {
  return porDado(dadoCrime);
}

/**
 * Quantas tentativas este ator já gastou nesta rodada, contando pelo histórico do
 * desafio — não há contador à parte para dessincronizar.
 * @param {{atorId?: string, rodada?: number}[]} historico
 */
export function tentativasDeDestrancarNaRodada(historico, atorId, rodada) {
  return (historico ?? []).filter((h) => h.atorId === atorId && h.rodada === rodada).length;
}

/**
 * O livro imprime a conta do painel com a resposta ("16 x 5 = 80"). Para a mesa vai
 * só o enunciado; a resposta fica com o mestre. Texto sem "=" é enunciado inteiro.
 * @returns {{ enunciado: string, resposta: string }}
 */
export function separarProblema(texto) {
  const partes = String(texto ?? "").split("=");
  if (partes.length < 2) return { enunciado: String(texto ?? "").trim(), resposta: "" };
  const resposta = partes.pop().trim();
  return { enunciado: partes.join("=").trim(), resposta };
}

/**
 * "Estante de Livros — Porta Pesada" sob o ponto "Estante de Livros" vira "Porta
 * Pesada": o prefixo já está no rótulo do ponto, logo acima do nome no card.
 */
export function semPrefixoDoPonto(nome, ponto) {
  const cheio = String(nome ?? "");
  if (!ponto || !cheio.startsWith(ponto)) return cheio;
  const resto = cheio.slice(ponto.length).replace(/^[\s—–-]+/, "").trim();
  return resto || cheio;
}

/**
 * Faces do dado de cada posição da senha: `facesPorPosicao` quando tem o tamanho
 * certo, senão `facesSenha` em todas.
 * @param {{tamanhoSenha: number, facesSenha: number, facesPorPosicao?: number[]}} sistema
 * @returns {number[]}
 */
export function facesDasPosicoes(sistema) {
  const tamanho = sistema.tamanhoSenha;
  const lista = sistema.facesPorPosicao ?? [];
  return Array.from({ length: tamanho }, (_, i) => Number(lista[i]) || sistema.facesSenha);
}

/**
 * ESCALAR (Gamma): um passo da escalada. Rápida (DT +3) soma a RA; cautelosa, a RB; crítico
 * soma as duas rolagens mais altas (é meta de pontuação, como o teste estendido).
 * Falhou: não avança. Falhou por 3 ou mais: cai, sofre dano igual ao que já tinha
 * acumulado e recomeça do zero. Pura.
 * @param {{modo: "rapida"|"cautelosa", sucesso: boolean, ra: number, rb: number, critico?: boolean, duas?: number[], falhouPor?: number}} teste
 * @param {number} acumulado pontos antes deste teste
 * @param {number} meta
 */
export function passoDaEscalada({ modo, sucesso, ra, rb, critico = false, duas = [], falhouPor = 3 }, acumulado = 0, meta = 10) {
  if (!sucesso && !critico && falhouPor < 3) return { pontos: acumulado, ganho: 0, caiu: false, parado: true, dano: 0, chegou: false };
  if (!sucesso && !critico) return { pontos: 0, ganho: 0, caiu: true, dano: acumulado, chegou: false };
  const ganho = critico && duas.length >= 2 ? duas[0] + duas[1] : (modo === "rapida" ? ra : rb);
  const pontos = acumulado + ganho;
  return { pontos, ganho, caiu: false, dano: 0, chegou: pontos >= meta };
}
