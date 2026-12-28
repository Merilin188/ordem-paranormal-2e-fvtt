/** A investigação ligada ao Quadro Mental: o que vai para a mesa, para quem, e o que nunca vai. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { deveriaTer, idDaPista, idDoPonto, sincronizar, temNovidade } from "../mesa/ligacao-regras.mjs";
import { caixaDoPostit, evidenciaEm, letraDoPostit, privadasDe } from "../mesa/regras.mjs";

const vazio = () => ({ aberta: true, nome: "Caso", tamanho: 0, evidencias: {}, fios: {}, tracos: {}, livro: {} });
const info = (id, extra = {}) => ({ id, texto: `texto ${id}`, aberta: false, contadaPor: [], ...extra });
const ponto = (id, infos = [], extra = {}) => ({ id, uuid: `Item.${id}`, nome: `Ponto ${id}`, img: "", texto: "descrição", oculto: false, infos, ...extra });
const agente = (id, usuario, ...reveladas) => ({ id, nome: `Agente ${id}`, usuarios: usuario ? [usuario] : [], reveladas: new Set(reveladas) });
const levar = (dados, estado = vazio(), postos = new Map(), op = {}) => sincronizar(estado, deveriaTer(dados), postos, { mestre: "gm", sorte: () => 0.5, ...op });

test("conectar: só os pontos à vista, sem nenhuma pista não descoberta", () => {
  const { estado } = levar({ pontos: [ponto("a", [info("1")]), ponto("b", [info("2")], { oculto: true })], agentes: [agente("x", "u1")] });
  assert.deepEqual(Object.keys(estado.evidencias), [idDoPonto("a")]);
  assert.equal(estado.evidencias[idDoPonto("a")].tipo, "recorte");
});

test("pista de um só agente: post-it só para ele, com o fio junto; contada ao grupo, para todos", () => {
  const p = [ponto("a", [info("1")])];
  const so = levar({ pontos: p, agentes: [agente("x", "u1", "Item.a:1"), agente("y", "u2")] });
  const id = idDaPista("a", "1");
  assert.deepEqual(so.estado.evidencias[id].ver, ["u1"]);
  assert.equal(so.estado.evidencias[id].assina, "Agente x");
  assert.equal(Object.values(so.estado.fios).filter((f) => f.a === idDoPonto("a") && f.b === id).length, 1);
  assert.ok(privadasDe(so.estado, "u1").evidencias[id], "quem descobriu recebe");
  assert.ok(!privadasDe(so.estado, "u2").evidencias[id], "quem não descobriu não recebe nem pelo canal particular");
  const contou = levar({ pontos: [ponto("a", [info("1", { contadaPor: ["x"] })])], agentes: [agente("x", "u1", "Item.a:1")] }, so.estado, so.postos);
  assert.equal(contou.estado.evidencias[id].ver, "todos");
  assert.equal(Object.keys(contou.estado.evidencias).length, 2, "o mesmo papel, não outro");
});

test("nada chega em dobro, e o que foi apagado do quadro não volta sozinho", () => {
  const dados = { pontos: [ponto("a", [info("1", { aberta: true })])], agentes: [] };
  const um = levar(dados);
  assert.equal(temNovidade(deveriaTer(dados), um.postos), false);
  const evidencias = Object.fromEntries(Object.entries(um.estado.evidencias).filter(([id]) => id !== idDaPista("a", "1")));
  const dois = levar(dados, { ...um.estado, evidencias }, um.postos);
  assert.equal(dois.estado.evidencias[idDaPista("a", "1")], undefined);
  assert.equal(Object.keys(levar(dados, um.estado, new Map()).estado.evidencias).length, 2, "queda no meio da gravação não duplica");
});

test("ponto escondido de novo some para os jogadores e volta quando reaparece", () => {
  const com = (oculto) => ({ pontos: [ponto("a", [info("1", { aberta: true })], { oculto })], agentes: [] });
  const um = levar(com(false));
  const dois = levar(com(true), um.estado, um.postos);
  assert.ok(Object.values(dois.estado.evidencias).every((e) => e.ver === "ninguem"));
  const tres = levar(com(false), dois.estado, dois.postos);
  assert.ok(Object.values(tres.estado.evidencias).every((e) => e.ver === "todos"));
});

test("encerrar a cena deixa o post-it; desfazer a descoberta tira, e redescobrir traz de volta", () => {
  const p = [ponto("a", [info("1")])];
  const id = idDaPista("a", "1");
  const um = levar({ pontos: p, agentes: [agente("x", "u1", "Item.a:1")] });
  const ninguem = { pontos: p, agentes: [agente("x", "u1")] };
  assert.ok(levar(ninguem, um.estado, um.postos).estado.evidencias[id], "encerrar só limpa as fichas");
  const desfeita = levar(ninguem, um.estado, um.postos, { esquecer: [id] });
  assert.equal(desfeita.estado.evidencias[id], undefined);
  assert.equal(Object.keys(desfeita.estado.fios).length, 0);
  assert.ok(levar({ pontos: p, agentes: [agente("x", "u1", "Item.a:1")] }, desfeita.estado, desfeita.postos).estado.evidencias[id]);
  const outroSabe = levar({ pontos: p, agentes: [agente("y", "u2", "Item.a:1")] }, um.estado, um.postos, { esquecer: [id] });
  assert.deepEqual(outroSabe.estado.evidencias[id].ver, ["u2"], "um esqueceu, o outro ainda sabe");
});

test("muitas pistas: a mesa cresce em vez de empilhar papel", () => {
  const pontos = Array.from({ length: 8 }, (_, i) => ponto(`p${i}`, Array.from({ length: 8 }, (__, j) => info(`${j}`, { aberta: true, texto: "x".repeat(300) }))));
  const { estado } = levar({ pontos, agentes: [] });
  const evs = Object.entries(estado.evidencias);
  assert.equal(evs.length, 72);
  assert.ok(estado.tamanho > 0);
  for (const [id, e] of evs) assert.equal(evidenciaEm(estado.evidencias, e.x, e.y), id, "cada centro é só de um papel");
});

test("post-it automático: o papel cresce com o texto e a letra continua legível", () => {
  for (const n of [20, 120, 300, 775]) {
    const { w, h } = caixaDoPostit("x".repeat(n));
    const k = Math.min(w, h) / 190;
    assert.ok(letraDoPostit("x".repeat(n), k) * k >= 14, `${n} letras`);
  }
  assert.equal(letraDoPostit("x".repeat(600)), 12, "no papel de sempre a letra não some");
});
