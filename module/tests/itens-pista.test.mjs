import test from "node:test";
import assert from "node:assert/strict";
import { instalarStubs } from "./stub-foundry.mjs";

instalarStubs();

test("itens da pista: o mestre tira itens; só o resto vai para a ficha", async () => {
  const { itensAEntregar, chaveDoItem, podeSerItemDePista } = await import("../cena/itens-pista.mjs");
  const uuids = ["Item.gladio", "Item.elmo"];
  assert.deepEqual(itensAEntregar("i1", uuids, []), uuids);
  assert.deepEqual(itensAEntregar("i1", uuids, [chaveDoItem("i1", "Item.elmo")]), ["Item.gladio"]);
  // Tirar o item de OUTRA pista do mesmo card não mexe nesta.
  assert.deepEqual(itensAEntregar("i1", uuids, [chaveDoItem("i2", "Item.elmo")]), uuids);
  assert.equal(podeSerItemDePista({ type: "equipamento" }), true);
  assert.equal(podeSerItemDePista({ type: "desafio-acesso" }), false);
  assert.equal(podeSerItemDePista(null), false);
});

test("item entregue: o ponto anota uma vez por pessoa, e só fica público se a pista for do grupo ou vier de desafio", async () => {
  const { comEntrega, itensRecebidos, itensDoPonto } = await import("../cena/itens-do-ponto.mjs");
  const um = comEntrega([], "Item.sol", "amanda");
  assert.deepEqual(um, [{ item: "Item.sol", por: ["amanda"] }]);
  assert.equal(comEntrega(um, "Item.sol", "amanda"), null);
  assert.deepEqual(comEntrega(um, "Item.sol", "erick"), [{ item: "Item.sol", por: ["amanda", "erick"] }]);

  const docs = { "Item.sol": { name: "Pedra", img: "sol.png" }, "Item.gladio": { name: "Gládio", img: "g.svg" }, "Item.bau": { system: { itens: ["Item.gladio"] } } };
  const antes = globalThis.fromUuidSync;
  globalThis.fromUuidSync = (uuid) => docs[uuid] ?? null;
  try {
    const poi = (contadaPor = []) => ({ system: {
      desafios: ["Item.bau"], informacoes: [{ id: "i1", itens: ["Item.sol"], aberta: false, contadaPor }, { id: "i2", itens: [], aberta: true, contadaPor: [] }],
      itensEntregues: [{ item: "Item.sol", por: ["amanda"] }, { item: "Item.gladio", por: ["erick"] }, { item: "Item.apagado", por: ["erick"] }],
    } });
    assert.deepEqual(itensDoPonto(poi()), ["Item.sol", "Item.gladio"]);
    assert.deepEqual(itensRecebidos(poi()).map((i) => [i.nome, i.pistas, i.deTodos]), [["Pedra", ["i1"], false], ["Gládio", [], true]]);
    assert.equal(itensRecebidos(poi(["amanda"]))[0].deTodos, true, "contada ao grupo");
  } finally { globalThis.fromUuidSync = antes; }
});

test("lista vazia do modelo é sempre nova: o Foundry reaproveita a mesma em todo documento que ainda não tem o campo", async () => {
  const { readdir, readFile } = await import("node:fs/promises");
  const pasta = new URL("../data/", import.meta.url);
  for (const nome of await readdir(pasta)) {
    const codigo = await readFile(new URL(nome, pasta), "utf8");
    assert.doesNotMatch(codigo, /initial: (\[|\{)/, `${nome}: use initial: () => []`);
  }
});
