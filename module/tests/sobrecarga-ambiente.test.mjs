import test from "node:test";
import assert from "node:assert/strict";
import { ambienteDaTabela, tabelaDoMestre } from "../cena/sobrecarga-ambiente.mjs";
import { SOBRECARGA_AMBIENTES, TABELA_SOBRECARGA_PADRAO, tabelaDoAmbiente } from "../config.mjs";

test("a tabela diz o ambiente; a que já vem pronta não conta como do mestre", () => {
  for (const a of Object.keys(SOBRECARGA_AMBIENTES)) assert.equal(ambienteDaTabela(tabelaDoAmbiente(a)), a);
  assert.equal(ambienteDaTabela(TABELA_SOBRECARGA_PADRAO), "");
  assert.equal(tabelaDoMestre(TABELA_SOBRECARGA_PADRAO), false);
  assert.equal(tabelaDoMestre(tabelaDoAmbiente("normal")), false);
  assert.equal(tabelaDoMestre([]), false);
  assert.equal(tabelaDoMestre([{ rodada: 1, dano: "3d6" }]), true);
});
