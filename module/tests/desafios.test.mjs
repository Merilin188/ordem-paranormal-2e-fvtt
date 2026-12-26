import test from "node:test";
import assert from "node:assert/strict";
import {
  separarProblema, semPrefixoDoPonto, desafioResolvido,
  acumularArrombar, arrombou, excedeuTentativas, danoDeAlcancar, avaliarPalpite, venceuDestrancar,
  podeTentarHackNestaRodada, tentativasDeHackSocial, rerrolagensDoHack, dadosDoProximoPasso, sequenciaQuebrou,
  linhaDaTabelaDeHack, tentativasPorRodadaDeDestrancar, tentativasDeDestrancarNaRodada,
} from "../cena/desafios.mjs";

test("alcançar seguro: 1ª ação, a mesma rodada aguarda, a rodada seguinte é a 2ª", async () => {
  const { etapaDoAlcancarSeguro } = await import("../cena/desafios.mjs");
  assert.equal(etapaDoAlcancarSeguro(null, "c1.2"), "primeira");
  assert.equal(etapaDoAlcancarSeguro({ rodada: "c1.2" }, "c1.2"), "aguardando");
  assert.equal(etapaDoAlcancarSeguro({ rodada: "c1.2" }, "c1.3"), "segunda");
  assert.equal(etapaDoAlcancarSeguro({ rodada: "i9.4" }, "i9.5"), "segunda");
});

test("arrombar acumula RA na pontuação, sem passar da PA (spec §7.2)", () => {
  const desafio = { pontuacaoAtual: 5, pontuacaoAlvo: 10 };
  assert.equal(acumularArrombar(desafio, 3), 8);
  assert.equal(acumularArrombar(desafio, 8), 10);
});

test("arrombou compara a pontuação contra a PA", () => {
  assert.equal(arrombou({ pontuacaoAtual: 9, pontuacaoAlvo: 10 }), false);
  assert.equal(arrombou({ pontuacaoAtual: 10, pontuacaoAlvo: 10 }), true);
  assert.equal(arrombou({ pontuacaoAtual: 12, pontuacaoAlvo: 10 }), true);
});

test("excedeuTentativas: 0 é sem teto — só fechaduras do playtest têm limite", () => {
  assert.equal(excedeuTentativas({ maxTentativas: 0, tentativasUsadas: 999 }), false);
  assert.equal(excedeuTentativas({ maxTentativas: 3, tentativasUsadas: 2 }), false);
  assert.equal(excedeuTentativas({ maxTentativas: 3, tentativasUsadas: 3 }), true);
});

test("alcançar seguro falha com dano = RB, arriscado falha com dano = RA (spec §7.4)", () => {
  const resultado = { ra: 6, rb: 2 };
  assert.equal(danoDeAlcancar("seguro", resultado), 2);
  assert.equal(danoDeAlcancar("arriscado", resultado), 6);
});

test("avaliarPalpite compara posição a posição, não o conjunto (spec §7.1)", () => {
  assert.deepEqual(avaliarPalpite([3, 5, 1, 6], [3, 2, 4, 6]), ["exato", "baixo", "alto", "exato"]);
});

test("venceuDestrancar exige exato em toda posição", () => {
  assert.equal(venceuDestrancar(["exato", "exato", "exato"]), true);
  assert.equal(venceuDestrancar(["exato", "alto", "exato"]), false);
  assert.equal(venceuDestrancar([]), false);
});

test("podeTentarHackNestaRodada: falha só libera nova tentativa na rodada seguinte (spec §7.3)", () => {
  assert.equal(podeTentarHackNestaRodada(-1, 0), true, "nunca tentou ainda");
  assert.equal(podeTentarHackNestaRodada(2, 2), false, "mesma rodada da última tentativa");
  assert.equal(podeTentarHackNestaRodada(2, 3), true, "rodada seguinte");
  assert.equal(podeTentarHackNestaRodada(2, 1), false, "rodada não avançou (não devia acontecer, mas não libera)");
});

test("hack social (Gamma): sem teste, as tentativas saem do dado de Intuição", () => {
  assert.deepEqual(["d4", "d6", "d8", "d10", "d12"].map(tentativasDeHackSocial), [1, 2, 3, 4, 5]);
});

test("hack técnico (Gamma): começa no d4, o dado só sobe até a Mente, e cair quebra", () => {
  const escada = ["d4", "d6", "d8", "d10", "d12"];
  assert.deepEqual(["d4", "d6", "d8", "d10", "d12"].map(rerrolagensDoHack), [0, 1, 2, 3, 4]);
  assert.deepEqual(dadosDoProximoPasso([], "d8", escada), ["d4"]);
  assert.deepEqual(dadosDoProximoPasso([{ dado: "d6", valor: 3 }], "d8", escada), ["d6", "d8"]);
  assert.equal(sequenciaQuebrou([{ dado: "d4", valor: 3 }, { dado: "d6", valor: 3 }]), false, "igual vale");
  assert.equal(sequenciaQuebrou([{ dado: "d4", valor: 3 }, { dado: "d6", valor: 2 }]), true);
});

// A tabela do painel do Ato I, como o livro imprime.
const TABELA_DO_PAINEL = [
  { rolagem: "10+", desafio: "16 x 5 = 80" },
  { rolagem: "7-9", desafio: "192 ÷ 8 = 24" },
  { rolagem: "5-6", desafio: "13² = 169" },
  { rolagem: "1-4", desafio: "√2209 = 47" },
];

test("tabela do hack: faixa aberta pega tudo dali para cima", () => {
  assert.equal(linhaDaTabelaDeHack(TABELA_DO_PAINEL, 10).desafio, "16 x 5 = 80");
  assert.equal(linhaDaTabelaDeHack(TABELA_DO_PAINEL, 23).desafio, "16 x 5 = 80");
});

test("tabela do hack: faixa fechada pega os dois extremos", () => {
  assert.equal(linhaDaTabelaDeHack(TABELA_DO_PAINEL, 7).desafio, "192 ÷ 8 = 24");
  assert.equal(linhaDaTabelaDeHack(TABELA_DO_PAINEL, 9).desafio, "192 ÷ 8 = 24");
  assert.equal(linhaDaTabelaDeHack(TABELA_DO_PAINEL, 5).desafio, "13² = 169");
  assert.equal(linhaDaTabelaDeHack(TABELA_DO_PAINEL, 4).desafio, "√2209 = 47");
});

test("tabela do hack: abaixo da menor faixa o painel não devolve nada", () => {
  assert.equal(linhaDaTabelaDeHack(TABELA_DO_PAINEL, 0), null);
});

test("sem tabela não há linha — é hack comum, resolvido pela DT", () => {
  assert.equal(linhaDaTabelaDeHack([], 12), null);
  assert.equal(linhaDaTabelaDeHack(undefined, 12), null);
});

test("tentativas por rodada de Destrancar seguem o dado de Crime (spec §7.1)", () => {
  assert.deepEqual(["d4", "d6", "d8", "d10", "d12"].map(tentativasPorRodadaDeDestrancar), [1, 2, 3, 4, 5]);
  assert.equal(tentativasPorRodadaDeDestrancar(undefined), 1);
});

test("a contagem da rodada é o histórico do desafio, por ator e rodada", () => {
  const historico = [
    { atorId: "a", rodada: 2 }, { atorId: "a", rodada: 2 },
    { atorId: "b", rodada: 2 }, { atorId: "a", rodada: 1 },
  ];
  assert.equal(tentativasDeDestrancarNaRodada(historico, "a", 2), 2);
  assert.equal(tentativasDeDestrancarNaRodada(historico, "b", 2), 1);
  assert.equal(tentativasDeDestrancarNaRodada(historico, "a", 3), 0);
  assert.equal(tentativasDeDestrancarNaRodada(undefined, "a", 1), 0);
});

test("separarProblema: a conta do painel vai sem a resposta; sem '=' vai inteira", () => {
  assert.deepEqual(separarProblema("16 x 5 = 80"), { enunciado: "16 x 5", resposta: "80" });
  assert.deepEqual(separarProblema("23 x 4 - 25 = 67"), { enunciado: "23 x 4 - 25", resposta: "67" });
  assert.deepEqual(separarProblema("Qual a raiz de 144?"), { enunciado: "Qual a raiz de 144?", resposta: "" });
  assert.deepEqual(separarProblema(""), { enunciado: "", resposta: "" });
});

test("nome do desafio sem o prefixo do ponto: o ponto já aparece acima do nome", () => {
  assert.equal(semPrefixoDoPonto("Estante de Livros — Porta Pesada", "Estante de Livros"), "Porta Pesada");
  assert.equal(semPrefixoDoPonto("Depósito A — Porta Trancada", "Depósito A"), "Porta Trancada");
  assert.equal(semPrefixoDoPonto("Painel Confuso", "Depósito A, Painel Elétrico"), "Painel Confuso");
  assert.equal(semPrefixoDoPonto("Estante de Livros", "Estante de Livros"), "Estante de Livros");
  assert.equal(semPrefixoDoPonto("Cofre", null), "Cofre");
});

test("desafioResolvido: só uma abordagem LIGADA e vencida resolve", () => {
  const base = { pontuacaoAtual: 0, pontuacaoAlvo: 10, destrancado: false, hackTecnico: { resolvido: false }, hackSocial: { resolvido: false }, generico: { resolvido: false } };
  assert.equal(desafioResolvido({ ...base, abordagens: { arrombar: true } }), false);
  assert.equal(desafioResolvido({ ...base, abordagens: { arrombar: true }, pontuacaoAtual: 10 }), true);
  assert.equal(desafioResolvido({ ...base, abordagens: { hackTecnico: true }, hackTecnico: { resolvido: true } }), true);
  // hack resolvido mas a abordagem desligada: não conta
  assert.equal(desafioResolvido({ ...base, abordagens: { arrombar: true }, hackTecnico: { resolvido: true } }), false);
  assert.equal(desafioResolvido({ ...base, abordagens: { generico: true }, generico: { resolvido: true } }), true);
});

test("desafioResolvido: Equilibrar-se vencido resolve só com a abordagem ligada", () => {
  const base = { pontuacaoAtual: 0, pontuacaoAlvo: 10, destrancado: false };
  assert.equal(desafioResolvido({ ...base, abordagens: { equilibrar: true }, equilibrar: { resolvido: false } }), false);
  assert.equal(desafioResolvido({ ...base, abordagens: { equilibrar: true }, equilibrar: { resolvido: true } }), true);
  assert.equal(desafioResolvido({ ...base, abordagens: { arrombar: true }, equilibrar: { resolvido: true } }), false);
});

test("desafioResolvido: Alcançar vencido resolve só com a abordagem ligada", () => {
  const base = { pontuacaoAtual: 0, pontuacaoAlvo: 10, destrancado: false };
  assert.equal(desafioResolvido({ ...base, abordagens: { alcancar: true }, alcancar: { resolvido: false } }), false);
  assert.equal(desafioResolvido({ ...base, abordagens: { alcancar: true }, alcancar: { resolvido: true } }), true);
  assert.equal(desafioResolvido({ ...base, abordagens: { arrombar: true }, alcancar: { resolvido: true } }), false);
});

test("trancar de novo: zera o que venceu o desafio, sem trocar a senha", async () => {
  const { instalarStubs } = await import("./stub-foundry.mjs");
  instalarStubs();
  const { dadosParaTrancar } = await import("../cena/acesso-poi.mjs");
  const dados = dadosParaTrancar({ alcancar: { resolvido: true }, equilibrar: { resolvido: true }, generico: {} });
  assert.equal(dados["system.pontuacaoAtual"], 0);
  assert.equal(dados["system.destrancado"], false);
  assert.equal(dados["system.alcancar.resolvido"], false);
  assert.equal(dados["system.equilibrar.resolvido"], false);
  assert.equal(dados["system.senha"], undefined);
  const resolvido = { abordagens: { alcancar: true }, alcancar: { resolvido: dados["system.alcancar.resolvido"] }, pontuacaoAtual: 0, pontuacaoAlvo: 10 };
  assert.equal(desafioResolvido(resolvido), false);
});
