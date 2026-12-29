import test from "node:test";
import assert from "node:assert/strict";
import { areaDaCaixinha, proximoZoom, ZOOMS,
  aberturaDaPagina, aberturas, aplicar, caminhoDoTraco, chaveDoRosto, comFilhos, curvaDoFio, diferencas, esticar, evidenciaEm, fatorPossivel, juntar, levarPregados, menorTamanho, mesaDe, naBeira,
  paraDentro, paraFora, podeVer, privadasDe, riscosEm, sanearMudanca, separar, simplificar, vaga,
} from "../mesa/regras.mjs";

const ev = (extra = {}) => ({ tipo: "foto", x: 100, y: 100, w: 100, h: 60, r: 0, z: 1, ver: "todos", autor: "ana", titulo: "", texto: "", em: "", ...extra });
const mesa = (extra = {}) => ({ nome: "Krampus", aberta: true, arquivada: false, tampo: "madeira", tamanho: 0, evidencias: {}, fios: {}, tracos: {}, livro: {}, ...extra });
const ana = { mestre: false, usuario: "ana" };
const gm = { mestre: true, usuario: "gm" };

test("o que está oculto não vai para o documento do mundo, nem o fio que toca nele", () => {
  const e = mesa({
    evidencias: { a: ev(), b: ev({ ver: "ninguem", titulo: "O assassino" }), c: ev({ ver: ["ana"] }) },
    fios: { f: { a: "a", b: "b", texto: "matou" }, g: { a: "a", b: "c", texto: "viu" } },
    tracos: { t: { em: "b", pts: [0, 0, 1, 1] }, u: { em: "", pts: [0, 0, 1, 1] } },
  });
  const { publico, cofre } = separar(e);
  assert.deepEqual([Object.keys(publico.evidencias), Object.keys(publico.fios), Object.keys(publico.tracos)], [["a"], [], ["u"]]);
  assert.ok(!/assassino|matou/.test(JSON.stringify(publico)));
  assert.deepEqual(juntar(publico, cofre), { ...e, evidencias: juntar(publico, cofre).evidencias });
  assert.deepEqual(Object.keys(juntar(publico, cofre).evidencias).sort(), ["a", "b", "c"]);
});

test("investigação em preparação fica inteira no cofre, com nome e tudo", () => {
  const { publico, cofre } = separar(mesa({ aberta: false, evidencias: { a: ev({ titulo: "Sino" }) }, livro: { p1: true } }));
  assert.ok(!/Krampus|Sino/.test(JSON.stringify(publico)));
  assert.deepEqual([publico.nome, cofre.nome, publico.livro, cofre.livro], ["", "Krampus", {}, { p1: true }]);
  assert.equal(juntar(publico, cofre).nome, "Krampus");
});

test("cada jogador recebe só as evidências que são dele", () => {
  const e = mesa({
    evidencias: { a: ev(), b: ev({ ver: "ninguem" }), c: ev({ ver: ["ana"] }), d: ev({ ver: ["bia"] }) },
    fios: { f: { a: "a", b: "c" }, g: { a: "c", b: "d" }, h: { a: "a", b: "b" } },
  });
  assert.deepEqual([Object.keys(privadasDe(e, "ana").evidencias), Object.keys(privadasDe(e, "ana").fios)], [["c"], ["f"]]);
  assert.deepEqual(Object.keys(privadasDe(e, "bia").evidencias), ["d"]);
  assert.deepEqual(privadasDe({ ...e, aberta: false }, "ana").evidencias, {});
  assert.deepEqual([podeVer(ev({ ver: [] }), "ana"), podeVer(ev({ ver: "ninguem" }), "gm", true)], [false, true]);
});

test("a atualização toca só no que mudou e apaga por chave", () => {
  const antes = separar(mesa({ evidencias: { a: ev(), b: ev() } })).publico;
  const depois = separar(mesa({ evidencias: { a: ev({ x: 5 }) } })).publico;
  const d = diferencas(antes, depois, "f");
  assert.deepEqual(Object.keys(d).sort(), ["f.evidencias.-=b", "f.evidencias.a"]);
  assert.deepEqual(diferencas(antes, antes, "f"), {});
});

test("jogador não oculta, não trava, não mexe no que está travado nem apaga o dos outros", () => {
  const e = mesa({ evidencias: { a: ev({ autor: "gm" }), t: ev({ travada: true }), m: ev(), o: ev({ ver: "ninguem" }) } });
  const muda = (id, dados, quem = ana, estado = e) => sanearMudanca({ col: "evidencias", id, dados }, estado, quem);
  assert.equal(muda("a", { ver: "ninguem" }), null);
  assert.deepEqual(muda("a", { ver: "ninguem", x: 10.4 }).dados, { x: 10 });
  assert.deepEqual(muda("a", { ver: ["ana", "ana"] }, gm).dados, { ver: ["ana"] });
  assert.equal(muda("t", { x: 1 }), null);
  assert.equal(muda("a", null), null);
  assert.ok(muda("m", null));
  assert.equal(muda("o", { x: 1 }), null, "nem sabendo o id mexe no que não vê");
  assert.equal(muda("a", { x: 1 }, ana, { ...e, arquivada: true }), null);
  assert.equal(muda("a", { x: 1 }, ana, { ...e, aberta: false }), null);
});

test("evidência nova nasce completa e limpa", () => {
  const e = mesa();
  const nova = sanearMudanca({ col: "evidencias", id: "n", dados: { tipo: "foto", img: "https://espiao.com/x.png", x: 99999, r: 370, ver: "ninguem", autor: "outro" } }, e, ana).dados;
  assert.deepEqual([nova.img, nova.x, nova.r, nova.ver, nova.autor], ["", 2460, 10, "todos", "ana"]);
  assert.equal(sanearMudanca({ col: "evidencias", id: "n", dados: { tipo: "bomba" } }, e, ana), null);
  assert.equal(sanearMudanca({ col: "evidencias", id: "../x", dados: { tipo: "foto" } }, e, ana), null);
  assert.equal(sanearMudanca({ col: "outra", id: "n", dados: {} }, e, ana), null);
});

test("fio liga duas evidências que existem; tirar uma leva os fios e solta os post-its", () => {
  const e = mesa({ evidencias: { a: ev(), b: ev(), p: ev({ tipo: "postit", em: "a" }) }, tracos: { t: { em: "a", pts: [0, 0, 1, 1] } } });
  const fio = (a, b) => sanearMudanca({ col: "fios", id: "f", dados: { a, b } }, e, ana);
  assert.equal(fio("a", "a"), null);
  assert.equal(fio("a", "zz"), null);
  const com = aplicar(e, [fio("a", "b")]);
  assert.equal(com.fios.f.autor, "ana");
  const sem = aplicar(com, [{ col: "evidencias", id: "a", dados: null }]);
  assert.deepEqual([Object.keys(sem.fios), Object.keys(sem.tracos), sem.evidencias.p.em], [[], [], ""]);
  assert.equal(e.evidencias.p.em, "a", "não mexe no estado antigo");
  assert.deepEqual(comFilhos({ ...e.evidencias, q: ev({ em: "p" }) }, "a"), ["a", "p", "q"]);
});

test("entrar e sair do papel girado dá no mesmo ponto; o de cima ganha o toque", () => {
  const torta = ev({ r: 30 });
  const p = paraFora(torta, 20, -10);
  const q = paraDentro(torta, p.x, p.y);
  assert.ok(Math.abs(q.x - 20) < 1e-9 && Math.abs(q.y + 10) < 1e-9);
  const evs = { baixo: ev({ z: 1 }), cima: ev({ z: 5, x: 130 }) };
  assert.deepEqual([evidenciaEm(evs, 120, 100), evidenciaEm(evs, 60, 100), evidenciaEm(evs, 900, 900)], ["cima", "baixo", null]);
  assert.equal(evidenciaEm(evs, 120, 100, { exceto: ["cima"] }), "baixo");
});

test("o risco perde os pontos que não fazem falta e guarda as quinas", () => {
  const reta = Array.from({ length: 50 }, (_, i) => [i * 4, 0]).flat();
  assert.deepEqual(simplificar(reta), [0, 0, 196, 0]);
  assert.deepEqual(simplificar([...reta, 196, 50, 196, 100]), [0, 0, 196, 0, 196, 100]);
  assert.match(caminhoDoTraco([0, 0, 10, 0, 10, 10]), /^M0 0Q10 0 .*L10 10$/);
  const c = curvaDoFio({ x: 0, y: 0 }, { x: 200, y: 0 });
  assert.ok(c.meio.y > 0 && c.meio.x === 100, "o cordão faz barriga para baixo");
});

test("caixinha do livro: a área de clique passa do quadradinho sem invadir a vizinha", () => {
  const campos = [["a", "m", 0.1964, 0.6287, 0.0216, 0.0168], ["b", "m", 0.2145, 0.6469, 0.0216, 0.0155], ["c", "m", 0.5812, 0.6563, 0.0243, 0.0168], ["t", "t", 0.1, 0.6, 0.7, 0.1],
    ["d", "m", 0.2334, 0.2284, 0.0243, 0.0202], ["e", "m", 0.26, 0.2277, 0.0234, 0.0208], ["f", "m", 0.3586, 0.2277, 0.0234, 0.0208]];
  const [a, b, c, , , e, f] = campos.map((campo) => areaDaCaixinha(campos, campo));
  for (const [area, [, , x, y, w, h]] of [[a, campos[0]], [b, campos[1]], [c, campos[2]], [f, campos[6]]]) {
    assert.ok(area.x < x && area.x + area.w > x + w, "passa para os lados");
    assert.ok(area.y <= y + h / 2 - 0.006 && area.y + area.h >= y + h / 2 + 0.006);
  }
  assert.ok(a.y + a.h <= b.y + 1e-9, "a de cima acaba onde a de baixo começa");
  assert.ok(c.h > 0.029, "sem vizinha na coluna, a folga é inteira");
  assert.ok(e.x + e.w <= f.x + 1e-9, "nem invade a do lado");
});

test("o livro abre na capa, depois de duas em duas", () => {
  assert.deepEqual(aberturas(12), [[null, 0], [1, 2], [3, 4], [5, 6], [7, 8], [9, 10], [11, null]]);
  assert.deepEqual(aberturas(0), []);
  assert.deepEqual([0, 1, 2, 3, 11].map(aberturaDaPagina), [0, 1, 1, 2, 6]);
});

test("o mesmo rosto tem a mesma chave, e a chave não diz de quem é", () => {
  assert.equal(chaveDoRosto("x", "a/krampus.webp?1"), chaveDoRosto("x", "a/krampus.webp"));
  assert.notEqual(chaveDoRosto("x", "a.webp"), chaveDoRosto("y", "a.webp"));
  assert.ok(!/krampus/.test(chaveDoRosto("x", "krampus")));
});

test("evidência nova procura um lugar vazio, dentro da mesa", () => {
  const evs = {};
  for (let i = 0; i < 12; i++) { const caixa = { w: 300, h: 260 }; evs[i] = { ...caixa, ...vaga(evs, caixa) }; }
  const lista = Object.values(evs);
  for (const [i, a] of lista.entries()) {
    assert.ok(a.x >= 150 && a.x <= 2250 && a.y >= 130 && a.y <= 1370, "cabe na mesa");
    for (const b of lista.slice(i + 1)) assert.ok(Math.abs(a.x - b.x) >= 300 || Math.abs(a.y - b.y) >= 260, "uma não cobre a outra");
  }
  const cheia = Object.fromEntries(Array.from({ length: 80 }, (_, i) => [i, { x: (i % 10) * 250, y: Math.floor(i / 10) * 200, w: 300, h: 260 }]));
  assert.ok(Number.isFinite(vaga(cheia, { w: 300, h: 260 }).x), "mesa cheia ainda dá um lugar");
});

test("o jogador não liga nem risca uma evidência que ele não vê", () => {
  const e = mesa({ evidencias: { a: ev(), b: ev({ ver: "ninguem" }) } });
  const fio = { col: "fios", id: "f", dados: { a: "a", b: "b" } };
  assert.equal(sanearMudanca(fio, e, ana), null);
  assert.ok(sanearMudanca(fio, e, gm));
  assert.equal(sanearMudanca({ col: "tracos", id: "t", dados: { pts: [0, 0, 9, 9], em: "b" } }, e, ana).dados.em, "");
});

test("a borracha pega o risco do papel de cima, e não o da mesa embaixo dele", () => {
  const e = mesa({
    evidencias: { a: ev({ x: 100, y: 100, w: 100, h: 60 }) },
    tracos: { mesa: { pts: [0, 100, 400, 100], esp: 5, em: "", autor: "ana" }, papel: { pts: [-20, 0, 20, 0], esp: 5, em: "a", autor: "ana" } },
  });
  assert.deepEqual(riscosEm(e, 100, 108, 10), ["papel"]);
  assert.deepEqual(riscosEm(e, 300, 108, 10), ["mesa"]);
  assert.deepEqual(riscosEm(e, 300, 140, 10), []);
});

test("puxar um canto: o oposto fica parado, a proporção fica, e há limite", () => {
  const perto = (a, b) => Math.abs(a - b) < 0.01;
  for (const r of [0, 30, -75]) {
    const a = ev({ x: 500, y: 400, w: 200, h: 100, r });
    const oposto = paraFora(a, -100, -50);
    const alvo = paraFora(a, 200, 100); // o canto de baixo vai para o dobro
    const d = { ...a, ...esticar(a, [1, 1], alvo.x, alvo.y) };
    assert.ok(perto(d.w, 300) && perto(d.h, 150), `${d.w}x${d.h}`);
    const depois = paraFora(d, -d.w / 2, -d.h / 2);
    assert.ok(perto(depois.x, oposto.x) && perto(depois.y, oposto.y));
  }
  const a = ev({ x: 500, y: 400, w: 200, h: 100 });
  const livre = esticar(a, [1, 1], 700, 450, true);
  assert.deepEqual([livre.w, livre.h], [300, 100]);
  const minimo = esticar(a, [1, 1], -900, -900);
  assert.deepEqual([minimo.w, minimo.h], [80, 40]);
  assert.equal(fatorPossivel(ev({ w: 1000, h: 500 }), 9), 1.5);
});

test("mudou o tamanho: o post-it pregado e o risco acompanham o papel", () => {
  const evs = { a: ev({ x: 500, y: 400, w: 200, h: 100 }), p: ev({ tipo: "postit", em: "a", x: 550, y: 425 }) };
  assert.deepEqual(levarPregados(evs, "a", { x: 500, y: 400, w: 100, h: 50 }), [["p", { x: 525, y: 412.5 }]]);
  const e = mesa({ evidencias: { a: ev({ x: 500, y: 400, w: 400, h: 200 }) }, tracos: { t: { em: "a", l: 200, esp: 4, pts: [0, 0, 50, 0] } } });
  assert.deepEqual(riscosEm(e, 595, 400, 3), ["t"]);
  assert.deepEqual(riscosEm(e, 610, 400, 3), []);
  const novo = sanearMudanca({ col: "tracos", id: "n", dados: { em: "a", l: 400, pts: [0, 0, 1, 1] } }, e, ana);
  assert.equal(novo.dados.l, 400);
});

test("mesa ampliada: cabe mais longe, não encolhe por cima de evidência, e a beira acompanha", () => {
  const longe = { col: "evidencias", id: "a", dados: { x: 3900, y: 2500 } };
  const normal = mesa({ evidencias: { a: ev() } });
  assert.equal(sanearMudanca(longe, normal, ana).dados.x, 2460);
  const grande = { ...normal, tamanho: 2 };
  assert.deepEqual([mesaDe(grande).w, mesaDe(grande).h], [4200, 2625]);
  assert.equal(sanearMudanca(longe, grande, ana).dados.x, 3900);
  assert.equal(menorTamanho(grande), 0);
  assert.equal(menorTamanho({ ...grande, evidencias: { a: ev({ x: 3900, y: 2500 }) } }), 2);
  assert.deepEqual(naBeira({ x: 2200, y: 100 }, mesaDe(grande)), { x: 4000, y: 100 });
  assert.equal(separar(grande).publico.tamanho, 2);
  assert.equal(diferencas(separar(normal).publico, separar(grande).publico, "m")["m.tamanho"], 2);
});

test("fio e risco ocultos ficam só com o mestre, e só ele pode mostrar", () => {
  const ev = (x) => ({ tipo: "foto", ver: "todos", x, y: 300, w: 100, h: 100, em: "" });
  const estado = {
    aberta: true, evidencias: { a: ev(200), b: ev(600) }, livro: {},
    fios: { f: { a: "a", b: "b", oculto: true }, g: { a: "a", b: "b" } }, tracos: { t: { pts: [1, 1, 5, 5], em: "a", oculto: true }, s: { pts: [1, 1, 5, 5], em: "" } },
  };
  const { publico, cofre } = separar(estado);
  assert.deepEqual(Object.keys(publico.fios), ["g"]);
  assert.deepEqual(Object.keys(publico.tracos), ["s"]);
  assert.ok(cofre.fios.f && cofre.tracos.t);
  assert.deepEqual(Object.keys(privadasDe(estado, "u1").fios), []);
  const mostrar = { col: "tracos", id: "t", dados: { oculto: false } };
  assert.deepEqual(sanearMudanca(mostrar, estado, { mestre: true, usuario: "gm" }).dados, { oculto: false });
  assert.equal(sanearMudanca(mostrar, estado, { mestre: false, usuario: "u1" }), null);
  const doJogador = sanearMudanca({ col: "fios", id: "g", dados: { oculto: true } }, estado, { mestre: false, usuario: "u1" });
  assert.equal(doJogador?.dados.oculto, undefined, "jogador não esconde o que é da mesa");
});

test("o zoom de leitura anda um passo por vez e para nas pontas", () => {
  const sobe = [1], desce = [ZOOMS.at(-1)];
  for (let i = 0; i < 20; i += 1) { sobe.push(proximoZoom(sobe.at(-1), 1)); desce.push(proximoZoom(desce.at(-1), -1)); }
  assert.deepEqual([...new Set(sobe)], ZOOMS);
  assert.deepEqual([...new Set(desce)], [...ZOOMS].reverse());
  assert.equal(proximoZoom(2.2, 1), 2.5);
  assert.equal(proximoZoom(2.2, -1), 2);
});
