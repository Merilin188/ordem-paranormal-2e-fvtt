/**
 * Mecânica de furtividade (Contos da Vigília, p. 55–56) — só regra, sem Foundry.
 *
 * Cada personagem guarda os dados do teste de esconderijo com o valor rolado para
 * cima. As criaturas procuram rolando dados: todo dado de esconderijo com o mesmo
 * valor de um rolado é descartado. Sem dados, o personagem foi encontrado.
 */

/** DT das ações especiais: 10 na primeira vez, +3 a cada uso (13, 16…). */
export const dtPorUsos = (usos = 0, base = 10, passo = 3) => base + passo * Math.max(0, usos);

/**
 * Quantos marcadores protegem esta criatura agora: enquanto houver um, ela não perde PV
 * (Krampus, Fase 3; Gamma, p. 41). Vale só para quem caça, com a cena rodando.
 */
export const marcadoresQueProtegem = (cena, uuid) => (cena?.ativa && (cena.criaturas ?? []).some((c) => c.uuid === uuid)
  ? Math.max(0, Number(cena.marcadores) || 0) : 0);

export const facesDe = (dado) => Number(String(dado ?? "").replace(/^\d*d/, "")) || 0;

/**
 * Tabela "Ações das criaturas" (1d10). `tipo`:
 * - numeros: o mestre fala dois números;
 * - sopro: um personagem sorteado escolhe ficar parado (2d6 PD) ou sair de perto (fica
 *   só com um dado; se só tinha um, é encontrado);
 * - todos: procura todos rolando `formula`;
 * - um: procura um personagem sorteado, com a fórmula pelo maior dado dele;
 * - nada: as criaturas param.
 *
 * As fórmulas são as de um algoz com Percepção d6. `ajuste` diz de onde elas saem —
 * passos no dado de Percepção e quantos dados —, e `formulaDoAlgoz` refaz a conta para
 * qualquer outro (o Krampus tem Percepção d10).
 */
export const TABELA_CRIATURAS = {
  1: { tipo: "numeros" },
  2: { tipo: "sopro" },
  3: { tipo: "todos", formula: "1d10", ajuste: [2, 1] },
  4: { tipo: "todos", formula: "2d8", ajuste: [1, 2] },
  5: { tipo: "todos", formula: "3d6", ajuste: [0, 3] },
  6: { tipo: "todos", formula: "1d8", ajuste: [1, 1] },
  7: { tipo: "todos", formula: "2d6", ajuste: [0, 2] },
  8: { tipo: "um", formulas: ["1d12", "2d10", "3d8"], ajustes: [[3, 1], [2, 2], [1, 3]] },
  9: { tipo: "um", formulas: ["1d10", "2d8", "3d6"], ajustes: [[2, 1], [1, 2], [0, 3]] },
  10: { tipo: "nada" },
};

const ESCADA_ALGOZ = ["d4", "d6", "d8", "d10", "d12"];

/** O dado de Percepção do algoz com `passos` aumentos (teto no D12) e `n` dados: "2d12". */
export function formulaDoAlgoz(percepcao, [passos, n]) {
  const i = Math.max(0, ESCADA_ALGOZ.indexOf(percepcao));
  return `${n}${ESCADA_ALGOZ[Math.min(ESCADA_ALGOZ.length - 1, i + passos)]}`;
}

/**
 * As fórmulas de uma linha para o algoz da cena. Só recalcula o que está no padrão: a
 * fórmula que o mestre escreveu na configuração fica como está.
 */
export function formulasDaLinha(valor, formulas, percepcao = "d6") {
  const padrao = TABELA_CRIATURAS[valor];
  const ajustes = padrao?.ajustes ?? (padrao?.ajuste ? [padrao.ajuste] : []);
  const originais = padrao?.formulas ?? (padrao?.formula ? [padrao.formula] : []);
  return formulas.map((f, i) => (ajustes[i] && f === originais[i] ? formulaDoAlgoz(percepcao, ajustes[i]) : f));
}

/** Sair de perto do algoz: perde todos os dados menos o escolhido; se só tinha um, perde esse. */
export function dadosAoSair(participante, manterId) {
  const ativos = dadosAtivos(participante);
  return ativos.length <= 1 ? ativos.map((d) => d.id) : ativos.filter((d) => d.id !== manterId).map((d) => d.id);
}

/** Linha 8/9: d12 → primeira fórmula, d10 → segunda, d8 ou menor → terceira. */
export function formulaPeloMaiorDado(dados, formulas) {
  const maior = Math.max(0, ...(dados ?? []).map((d) => facesDe(d.dado)));
  if (maior >= 12) return formulas[0];
  if (maior >= 10) return formulas[1];
  return formulas[2];
}

/** Dados que ainda escondem (os perdidos ficam na lista só para a animação). */
export const dadosAtivos = (participante) => (participante?.dados ?? []).filter((d) => !d.perdido);

export const encontrado = (participante) => !!participante?.testou && dadosAtivos(participante).length === 0;

/**
 * Aplica uma busca: todo dado ativo cujo valor saiu nos rolados é marcado como
 * perdido (com o id do evento). `alvos` limita a quem é procurado (null = todos).
 * Devolve os participantes novos, quem perdeu o quê e quem acabou de ser encontrado.
 */
export function aplicarBusca(participantes, valores, eventoId, alvos = null) {
  const procurados = new Set(valores.map(Number));
  const perdas = [];
  const descobertos = [];
  const novos = participantes.map((p) => {
    if (alvos && !alvos.includes(p.uuid)) return p;
    // Parado em segurança (travessia): não perde dados de esconderijo.
    if (p.seguro) return p;
    const antes = dadosAtivos(p).length;
    const dados = p.dados.map((d) => {
      if (d.perdido || !procurados.has(d.valor)) return d;
      perdas.push({ uuid: p.uuid, id: d.id, dado: d.dado, valor: d.valor });
      return { ...d, perdido: eventoId };
    });
    const novo = { ...p, dados };
    if (antes > 0 && dadosAtivos(novo).length === 0) descobertos.push(p.uuid);
    return novo;
  });
  return { participantes: novos, perdas, descobertos };
}

/** Marca um dado específico como perdido (descartar, sopro na nuca, ação chamativa). */
export function perderDado(participante, dadoId, eventoId) {
  const dados = participante.dados.map((d) => (d.id === dadoId && !d.perdido ? { ...d, perdido: eventoId } : d));
  return { ...participante, dados };
}

/**
 * Os dados acertados à mão: só dado conhecido, com valor dentro das faces. O que continuou na
 * lista guarda o id (a animação de perda não confunde um dado com o outro); os novos nascem sem.
 * @param {{id?: string, dado: string, valor: number}[]} dados
 */
export function dadosAjustados(dados) {
  return (dados ?? []).filter((d) => DADOS_DE_ESCONDERIJO.includes(d?.dado)).map((d) => ({
    id: d.id || "", dado: d.dado, valor: Math.min(facesDe(d.dado), Math.max(1, Math.round(Number(d.valor)) || 1)),
  }));
}

/**
 * Quem acerta os dados à mão: o mestre e o jogador de confiança (cargo "Trusted Player" do Foundry).
 * O jogador comum não: mexer no próprio dado sem ninguém ver viraria trapaça.
 */
export const podeAjustarDados = (usuario) => Boolean(usuario?.isGM || usuario?.hasRole?.("TRUSTED"));

/** O que serve de dado de esconderijo: todos os do jogo, do d4 ao d20. */
export const DADOS_DE_ESCONDERIJO = ["d4", "d6", "d8", "d10", "d12", "d20"];

/** Tira de vez os dados perdidos em eventos anteriores ao atual. */
export function limparPerdidos(participante, eventoAtual) {
  return { ...participante, dados: participante.dados.filter((d) => !d.perdido || d.perdido === eventoAtual) };
}
