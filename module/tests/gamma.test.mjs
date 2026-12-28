/** Regras novas do playtest Gamma, só as puras. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { limitarPassos, somarBonus } from "../dice/limites.mjs";
import { maiorDado, vencedorPorRA, resolverOposto } from "../dice/desempate.mjs";
import { protege, ignoraReducao, reduzirDano } from "../cena/tipos-dano.mjs";
import { passosDasCondicoes, somarPassos, vantagensPeloAlvo, semAcao, apareceNaFicha } from "../cena/condicoes-regras.mjs";
import { situacaoDoAtaque } from "../cena/situacao-ataque.mjs";
import { instalarStubs } from "./stub-foundry.mjs";
import {
  MODELOS_ESTENDIDO, ESTENDIDO_VAZIO, ganhoDoTeste, pontosDo, falhasDo, periciaLivre, podeTestar, situacaoDo, faixaDo, fecharRodada,
} from "../cena/teste-estendido-regras.mjs";

test("limites: dois aumentos de passo e +2 no total; penalidade não tem limite", () => {
  assert.deepEqual(limitarPassos(3, 0), { pericia: 2, atributo: 0, cortados: 1 });
  assert.deepEqual(limitarPassos(2, 1), { pericia: 2, atributo: 0, cortados: 1 });
  assert.deepEqual(limitarPassos(-4, 1), { pericia: -4, atributo: 1, cortados: 0 });
  assert.deepEqual(limitarPassos(2, 0, 1), { pericia: 1, atributo: 0, cortados: 1 }, "o aumento da ficha conta");
  assert.deepEqual(somarBonus([1, 2, -3]), { total: -1, cortados: 1 });
});

test("oposto empatado: maior RA; empatando de novo, cada um rola o seu maior dado", async () => {
  assert.equal(maiorDado([{ dado: "d6" }, { dado: "d10" }, { dado: "d12", pavor: true }]), "d10");
  assert.equal(vencedorPorRA({ total: 9, ra: 6 }, { total: 9, ra: 5 }), "a");
  const saidas = [4, 4, 2, 7];
  const r = await resolverOposto({ total: 9, ra: 5, dado: "d8" }, { total: 9, ra: 5, dado: "d10" }, async () => saidas.shift());
  assert.equal(r.vencedor, "b");
  assert.equal(r.por, "dado");
  assert.equal(r.rolagens.length, 2);
});

test("proteções e a redução do Krampus: passa Sangue e perfuração que não seja de arma de fogo", () => {
  const rd = "sangue, perfuracao-sem-fogo";
  assert.equal(ignoraReducao(rd, { tipo: "perfuracao" }), true);
  assert.equal(ignoraReducao(rd, { tipo: "perfuracao", fogo: true }), false);
  assert.equal(ignoraReducao(rd, { tipo: "impacto", elemento: "sangue" }), true);
  assert.equal(ignoraReducao(rd, {}), null, "sem tipo, o mestre decide");
  assert.equal(reduzirDano(24, 20), 4);
  assert.equal(reduzirDano(24, 20, { pungente: true }), 9);
  assert.equal(protege("balistica", { tipo: "perfuracao", fogo: true }), true);
  assert.equal(protege("perfuracao", { tipo: "perfuracao", fogo: true }), false);
});

test("condições: passos na ficha, vantagem contra o alvo e quem não age", () => {
  assert.deepEqual(somarPassos(passosDasCondicoes(new Set(["cego", "surdo"]))).pericia.percepcao, -4);
  assert.deepEqual(somarPassos(passosDasCondicoes(new Set(["fatigado", "exausto"]))).atributo, { fisico: -2 });
  assert.deepEqual(vantagensPeloAlvo(new Set(["caido", "inconsciente"])).dados, ["d10"]);
  assert.equal(vantagensPeloAlvo(new Set(["caido"]), { distancia: true }).passos, 0);
  assert.equal(semAcao(new Set(["atordoado"])), "atordoado");
});

test("Sentenciado só aparece na ficha depois de aplicado", () => {
  assert.equal(apareceNaFicha("sentenciado", false), false);
  assert.equal(apareceNaFicha("sentenciado", true), true);
  assert.equal(apareceNaFicha("cego", false), true);
});

test("situação do ataque: DT 7, +3 por alcance longo e cobertura, cada um com motivo", () => {
  const s = situacaoDoAtaque({ distancia: true, longe: true, cobertura: true, ocultacao: "leve" });
  assert.equal(s.dt, 13);
  assert.equal(s.passos, -1);
  assert.equal(s.motivos.length, 3);
  assert.equal(situacaoDoAtaque({ distancia: false, longe: true }).dt, 7, "alcance só conta à distância");
});

test("zona: o token vai para o ponto livre mais perto dentro da região", async () => {
  instalarStubs();
  const { pontoNaZona } = await import("../cena/zonas.mjs");
  const p = pontoNaZona({
    limites: { x: 1000, y: 0, width: 400, height: 400 }, dentro: () => true, passo: 100,
    token: { w: 100, h: 100, cx: 50, cy: 50 }, ocupados: [{ x: 1050, y: 50 }],
  });
  assert.ok(p.x >= 1000 && Math.hypot(p.x + 50 - 1050, p.y + 50 - 50) >= 95);
});

test("zonas vizinhas: saem do desenho, com folga pequena; longe não é adjacente", async () => {
  const { mapaDeVizinhas, distanciaEntreZonas, primeiraNoCaminho } = await import("../cena/zonas.mjs");
  // Faixas: telhado | (folga) | arredores | praça, com o pinheiro dentro da praça.
  const zonaEm = (x, y) => {
    if (x < 100) return "telhado";
    if (x < 115) return null;
    if (x < 300) return "arredores";
    return Math.hypot(x - 450, y - 150) < 60 ? "pinheiro" : "praca";
  };
  const m = mapaDeVizinhas({ zonaEm, largura: 600, altura: 300, passo: 10 });
  assert.deepEqual([...m.get("arredores")].sort(), ["praca", "telhado"]);
  assert.deepEqual([...m.get("pinheiro")], ["praca"]);
  assert.equal(distanciaEntreZonas(m, "praca", "pinheiro"), 1);
  assert.equal(distanciaEntreZonas(m, "pinheiro", "telhado"), 3);
  assert.equal(distanciaEntreZonas(m, "pinheiro", "ilha"), null);
  assert.equal(primeiraNoCaminho(m, "praca", "pinheiro"), "pinheiro");
  assert.equal(distanciaEntreZonas(m, primeiraNoCaminho(m, "pinheiro", "telhado"), "telhado"), 2);
  assert.equal(primeiraNoCaminho(m, "pinheiro", "ilha"), null);
});

test("borda da zona: o caminho é cortado onde sai, com folga; dentro passa inteiro", async () => {
  const { cortarNaBorda } = await import("../cena/zonas.mjs");
  const dentro = (p) => p.x < 300;
  assert.equal(cortarNaBorda({ pontos: [{ x: 50, y: 0 }, { x: 200, y: 0 }], dentro }), null);
  const reto = cortarNaBorda({ pontos: [{ x: 50, y: 0 }, { x: 650, y: 0 }], dentro, recuo: 50 });
  assert.equal(reto.caminho.length, 1);
  assert.ok(reto.caminho[0].x > 230 && reto.caminho[0].x <= 250);
  assert.ok(reto.saida.x >= 300);
  // Com esquina: guarda a curva e corta só o último trecho.
  const curva = cortarNaBorda({ pontos: [{ x: 50, y: 0 }, { x: 50, y: 200 }, { x: 450, y: 200 }], dentro, recuo: 50 });
  assert.deepEqual(curva.caminho[0], { x: 50, y: 200 });
  assert.ok(Math.abs(curva.caminho[1].y - 200) < 1e-6 && curva.caminho[1].x <= 250);
  // Já encostado na borda: não sai do lugar. Sair e voltar para a zona também é cortado.
  assert.deepEqual(cortarNaBorda({ pontos: [{ x: 260, y: 0 }, { x: 400, y: 0 }], dentro, recuo: 50 }).caminho, []);
  assert.ok(cortarNaBorda({ pontos: [{ x: 50, y: 0 }, { x: 400, y: 0 }, { x: 60, y: 0 }], dentro, recuo: 50 }));
});

test("borda da zona: Movimentar-se leva o token até encostar na zona escolhida, num lugar livre", async () => {
  const { fronteiras, pontoNaBorda } = await import("../cena/zonas.mjs");
  const zonaEm = (x) => (x < 300 ? "a" : x < 600 ? "b" : "c");
  const pares = fronteiras({ zonaEm, largura: 900, altura: 400, passo: 20 });
  const base = { pares, token: { w: 100, h: 100, cx: 100, cy: 200 }, dentro: (p) => p.x < 300 };
  const p = pontoNaBorda({ ...base, de: "a", para: "b" });
  assert.ok(Math.abs(p.x + 100 - 300) <= 10, `a beirada encosta na borda: ${p.x}`);
  const q = pontoNaBorda({ ...base, de: "a", para: "b", ocupados: [{ x: 250, y: 200 }] });
  assert.ok(Math.abs(q.y - p.y) >= 90, "o lugar ocupado fica para quem já está lá");
  assert.equal(pontoNaBorda({ ...base, de: "a", para: "c" }), null);
});

test("arrastar para outra zona: vale onde soltou, se for vizinha; senão, a primeira do caminho", async () => {
  const { destinoDoArraste } = await import("../cena/movimentar-se.mjs");
  const vizinhas = new Map([["a", new Set(["b", "d"])], ["b", new Set(["a", "c"])]]);
  const ir = (dados) => destinoDoArraste({ atual: "a", vizinhas, ...dados });
  assert.deepEqual(ir({ solto: "d", saida: "b" }), { zonaId: "d", desvio: false });
  assert.deepEqual(ir({ solto: "c", saida: "b" }), { zonaId: "b", desvio: true }, "longe: para na do meio");
  assert.deepEqual(ir({ solto: "a", saida: "b" }), { zonaId: "b", desvio: false }, "saiu e voltou");
  assert.deepEqual(ir({ solto: null, saida: null }), { zonaId: null, desvio: false });
  assert.deepEqual(ir({ solto: "c", saida: null }), { zonaId: "b", desvio: true }, "passou por fora das zonas: a primeira do caminho");
});

test("pergunta aos mestres: vale a primeira resposta, as outras janelas fecham, e dá para desistir", async () => {
  const { perguntarAosMestres, registrarPergunta, registrarSocket } = await import("../ui/socket.mjs");
  const antes = globalThis.game;
  let ids = 0;
  foundry.utils.randomID ??= () => `id${ids++}`;
  const clientes = [];
  // Um "servidor" de mentira: cada cliente recebe o que os outros emitem.
  const cliente = (id, isGM) => {
    const c = { id, ouvir: null };
    clientes.push(c);
    c.game = { user: { id, isGM }, users: { activeGM: null }, socket: {
      on: (_canal, f) => { c.ouvir = f; },
      emit: (_canal, m) => { for (const o of clientes) if (o !== c) setTimeout(() => { globalThis.game = o.game; void o.ouvir?.(structuredClone(m)); }, 0); },
    } };
    return c;
  };
  const [jogador, m1, m2] = [cliente("j", false), cliente("m1", true), cliente("m2", true)];
  for (const c of clientes) { globalThis.game = c.game; registrarSocket(); }
  let fechadas = 0;
  registrarPergunta("teste", (dados, { encerrada }) => {
    void encerrada.then(() => { fechadas += 1; });
    // Só o segundo mestre responde; o primeiro fica com a janela aberta.
    return globalThis.game === m2.game && dados.n === 1 ? "sim" : new Promise(() => {});
  });
  // Os mestres dividem o módulo (e o mapa de perguntas) neste teste: basta que fechem.
  globalThis.game = jogador.game;
  assert.equal(await perguntarAosMestres("teste", { n: 1 }), "sim");
  await new Promise((r) => setTimeout(r, 10));
  globalThis.game = jogador.game;
  assert.equal(await perguntarAosMestres("teste", { n: 2 }, { desistiu: new Promise((r) => setTimeout(r, 5)) }), undefined);
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(fechadas >= 1 && m1.ouvir);
  globalThis.game = antes;
});

test("exceções da redução de dano: o texto da ficha vira lista", async () => {
  const { excecoesDaReducao } = await import("../cena/tipos-dano.mjs");
  assert.deepEqual(excecoesDaReducao("Sangue, perfuracao-sem-fogo,"), ["sangue", "perfuracao-sem-fogo"]);
  assert.deepEqual(excecoesDaReducao(""), []);
});

test("token vira para o lado aonde anda, sem girar; reto para cima não vira", async () => {
  const { escalaDoLado } = await import("../ui/tokens-lado.mjs");
  assert.equal(escalaDoLado(1, 150, "esquerda"), -1);
  assert.equal(escalaDoLado(-1, -150, "esquerda"), 1);
  assert.equal(escalaDoLado(-1.2, 0, "esquerda"), -1.2);
  assert.equal(escalaDoLado(1.2, 150, "direita"), 1.2);
  assert.equal(escalaDoLado(1.2, -150, "direita"), -1.2);
});

const estendido = (modelo, extra = {}) => ({ ...ESTENDIDO_VAZIO(), ...MODELOS_ESTENDIDO[modelo], ativo: true, ...extra });
const passou = (uuid, chave, ganho, rodada = 1) => ({ uuid, chave, sucesso: true, ganho, rodada, ciclo: 0 });
const falhou = (uuid, chave, rodada = 1) => ({ uuid, chave, sucesso: false, ganho: 0, rodada, ciclo: 0 });

test("teste estendido: soma a RA (duas no crítico), três falhas derrubam", () => {
  assert.equal(ganhoDoTeste({ sucesso: true, ra: 6 }), 6);
  assert.equal(ganhoDoTeste({ sucesso: true, critico: true, ra: 8, duas: [8, 8] }), 16);
  assert.equal(ganhoDoTeste({ sucesso: false, ra: 6 }), 0);
  const e = estendido("curto", { testes: [passou("a", "crime", 8), falhou("a", "crime"), falhou("b", "luta"), falhou("a", "luta")] });
  assert.equal(pontosDo(e), 8);
  assert.equal(falhasDo(e), 3);
  assert.equal(situacaoDo(e), "fracasso");
});

test("Cancelem o Natal!: cada perícia uma vez no grupo, e a faixa sai da pontuação", () => {
  const e = estendido("cancelemNatal", { testes: [passou("a", "persuasao", 8), passou("b", "tecnologia", 13)] });
  assert.equal(periciaLivre(e, "persuasao"), false);
  assert.equal(periciaLivre(e, "crime"), true);
  assert.equal(podeTestar(e, "a"), true, "o mesmo personagem pode tentar de novo");
  assert.deepEqual([faixaDo(e).chave, faixaDo(e).pd], ["civis2", 1]);
  assert.equal(faixaDo(estendido("cancelemNatal")).chave, "civis3");
});

test("O Silêncio dos Sinos: um teste por rodada, perícia repete, falha machuca, a meta recomeça", () => {
  const e = estendido("silencioSinos", { testes: [passou("a", "percepcao", 6), falhou("b", "percepcao")] });
  assert.equal(podeTestar(e, "a"), false);
  assert.equal(podeTestar(e, "c"), true);
  assert.equal(periciaLivre(e, "percepcao"), true);
  const r1 = fecharRodada(e);
  assert.equal(r1.houveFalha, true);
  assert.equal(r1.recomecou, false);
  assert.equal(pontosDo(r1.estado), 6, "a pontuação segue para a outra rodada");
  const e2 = { ...r1.estado, testes: [...r1.estado.testes, passou("a", "percepcao", 5, 2)] };
  assert.equal(situacaoDo(e2), "sucesso");
  const r2 = fecharRodada(e2);
  assert.equal(r2.houveFalha, false, "a falha da rodada 1 não conta de novo");
  assert.equal(r2.recomecou, true);
  assert.equal(pontosDo(r2.estado), 0);
});
