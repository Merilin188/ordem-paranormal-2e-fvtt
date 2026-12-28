import test from "node:test";
import assert from "node:assert/strict";
import { instalarStubs } from "./stub-foundry.mjs";
import {
  corpoDoAtor, encaixesDe, maoLivre, maosDoAtor, modoDeEquipar, mudancaDeUso, ondeEsta, pecasDeVestir, planejarEquipar, secaoDoItem, vestuarioDemais,
} from "../cena/equipar-regras.mjs";
import { valendo } from "../cena/itens-regras.mjs";
import { depoisDaBatida, janelaQueAge } from "../ui/janelas.mjs";

instalarStubs();

const eq = (id, system = {}, type = "equipamento") => ({ id, name: system.nome ?? id, type, system: { quantidade: 1, propriedades: [], ...system } });
const faca = (id, extra) => eq(id, { arma: true, maos: 1, ...extra });
const fuzil = (id, extra) => eq(id, { arma: true, maos: 2, ...extra });
const roupa = (id, extra) => eq(id, { vestuario: true, ...extra });
/** Aplica o plano nos itens, como o Foundry faria. */
const depois = (itens, plano) => itens.map((i) => {
  const p = plano.find((x) => x._id === i.id);
  if (!p) return i;
  const system = { ...i.system };
  for (const [k, v] of Object.entries(p)) if (k.startsWith("system.")) system[k.slice(7)] = v;
  return { ...i, system };
});

test("cada item vai para o seu lugar: mão, duas mãos ou corpo", () => {
  assert.deepEqual(encaixesDe(faca("a")), ["esquerda", "direita"]);
  assert.deepEqual(encaixesDe(faca("a", { propriedades: ["adaptavel"] })), ["esquerda", "direita", "ambas"]);
  assert.deepEqual(encaixesDe(fuzil("f")), ["ambas"]);
  assert.equal(modoDeEquipar(roupa("j")), "vestir");
  assert.equal(modoDeEquipar(eq("elmo", { nome: "Elmo do Guerreiro" })), "vestir");
  assert.equal(modoDeEquipar(eq("emf", { subtipo: "emf" }, "ferramenta")), "mao");
  assert.equal(modoDeEquipar(roupa("r", { temporario: true })), "");
});

test("pôr na mão guarda o que estava lá, e só o que estava lá", () => {
  let itens = [faca("a", { equipado: true, mao: "esquerda" }), faca("b", { equipado: true, mao: "direita" }), faca("c"), fuzil("f")];
  itens = depois(itens, planejarEquipar(itens, itens[2], "direita"));
  assert.deepEqual(itens.map((i) => ondeEsta(i, itens)), ["esquerda", "", "direita", ""]);
  itens = depois(itens, planejarEquipar(itens, itens[3], "ambas"));
  assert.deepEqual(itens.map((i) => ondeEsta(i, itens)), ["", "", "", "ambas"]);
  itens = depois(itens, planejarEquipar(itens, itens[3], "guardar"));
  assert.ok(itens.every((i) => !i.system.equipado && !i.system.mao));
});

test("a Adaptável nas duas mãos cede uma, e com a mão comprometida só cabe um item", () => {
  const itens = [faca("m", { propriedades: ["adaptavel"], equipado: true, mao: "ambas" }), faca("b")];
  const r = depois(itens, planejarEquipar(itens, itens[1], "esquerda"));
  assert.deepEqual(r.map((i) => ondeEsta(i, r)), ["direita", "esquerda"]);
  const u = depois(itens, planejarEquipar(itens, itens[1], "esquerda", { umaMao: true }));
  assert.deepEqual(u.map((i) => ondeEsta(i, u)), ["", "esquerda"]);
});

test("ficha antiga, sem mão marcada: ocupa a livre, e o que não cabe é avisado", () => {
  const itens = [faca("a", { equipado: true }), faca("b", { equipado: true }), faca("c", { equipado: true })];
  const m = maosDoAtor(itens);
  assert.deepEqual([m.direita.id, m.esquerda.id, m.sobra.map((i) => i.id)], ["a", "b", ["c"]]);
  assert.equal(ondeEsta(itens[2], itens), "semMao");
  assert.equal(maoLivre(itens.slice(0, 1), itens[1]), "esquerda");
});

test("só as duas peças vestidas primeiro valem; tirar uma faz a terceira valer", () => {
  let itens = [roupa("jaleco"), roupa("coturno"), roupa("amuleto")];
  for (const n of [2, 0, 1]) itens = depois(itens, planejarEquipar(itens, itens[n], "vestir"));
  assert.deepEqual(corpoDoAtor(itens).valem.map((i) => i.id), ["amuleto", "jaleco"]);
  assert.deepEqual(corpoDoAtor(itens).sobra.map((i) => i.id), ["coturno"]);
  assert.equal(valendo(itens[1], itens), false);
  itens = depois(itens, planejarEquipar(itens, itens[2], "guardar"));
  assert.equal(valendo(itens[1], itens), true);
  assert.equal(pecasDeVestir(itens), 3);
  assert.deepEqual([vestuarioDemais(2), vestuarioDemais(3)], [false, true]);
});

test("o aviso diz o que aconteceu, e fica calado quando nada mudou de lugar", () => {
  const a = faca("a"), r = roupa("r");
  assert.equal(mudancaDeUso(a, { equipado: false }, { equipado: true, mao: "direita" }), "sacou");
  assert.equal(mudancaDeUso(a, { equipado: true, mao: "direita" }, { equipado: true, mao: "esquerda" }), "trocou");
  assert.equal(mudancaDeUso(a, { equipado: true, mao: "direita" }, { equipado: false, mao: "" }), "guardou");
  assert.equal(mudancaDeUso(a, { equipado: true, mao: "direita" }, { equipado: true, mao: "direita" }), "");
  assert.deepEqual([mudancaDeUso(r, {}, { equipado: true }), mudancaDeUso(r, { equipado: true }, {})], ["vestiu", "tirou"]);
});

test("o inventário usa as seções da van", () => {
  const s = (item, pasta) => secaoDoItem(item, pasta);
  assert.equal(s(faca("a")), "armas");
  assert.equal(s(roupa("j")), "vestuario");
  assert.equal(s(roupa("m"), "Itens paranormais"), "paranormais");
  assert.equal(s(eq("k", { usos: [{ tipo: "curaPV" }] })), "medicamentos");
  assert.equal(s(eq("corda")), "gerais");
  assert.equal(s(eq("emf", {}, "ferramenta")), "ferramentas");
});

test("o mestre em duas janelas: só a mais antiga automatiza, e a que some é esquecida", () => {
  const [a, b] = [{ id: "a", desde: 20 }, { id: "b", desde: 10 }];
  assert.equal(janelaQueAge([a, b]), "b");
  assert.equal(janelaQueAge([{ ...a, desde: 10 }, b]), "a");
  let vivas = [{ ...b, silencio: 0 }];
  vivas = depoisDaBatida(depoisDaBatida(vivas));
  assert.equal(vivas.length, 1);
  assert.equal(depoisDaBatida(vivas).length, 0);
});

test("o facho da lanterna segue a configuração, e o celular é mais fraco", async () => {
  const { facho } = await import("../cena/lanterna.mjs");
  const l = facho("lanterna", { alcance: 12, abertura: 60 }), c = facho("celular", { alcance: 12, abertura: 60 });
  assert.deepEqual([l.dim, l.angle], [12, 60]);
  assert.ok(l.bright < l.dim && c.dim < l.dim && c.bright < c.dim);
  const { pulso } = await import("../ui/efeitos-ferramenta.mjs");
  assert.deepEqual([pulso(0), pulso(0.25), pulso(1)], [0, 1, 0]);
});

test("o anúncio das janelas espera o jogo ficar pronto: no init ainda não há usuário", async () => {
  const { registrarJanelas } = await import("../ui/janelas.mjs");
  const antes = [globalThis.Hooks, globalThis.game];
  const ganchos = [];
  try {
    globalThis.Hooks = { once: (nome) => ganchos.push(nome), on: () => {} };
    globalThis.game = { user: null, socket: { emit: () => assert.fail("falou cedo demais") } };
    registrarJanelas();
    assert.deepEqual(ganchos, ["ready"]);
  } finally { [globalThis.Hooks, globalThis.game] = antes; }
});
