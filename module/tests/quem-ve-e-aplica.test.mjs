/** Quem enxerga a cena e o quadro dela, e quem pode clicar nos botões que mexem numa ficha. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { instalarStubs } from "./stub-foundry.mjs";

instalarStubs();

test("participar é ter o personagem na cena, e à vista: sem personagem ou oculto, não participa", async () => {
  const { participaDe } = await import("../cena/investigacao-ativa.mjs");
  const cena = { system: { participantes: ["Actor.a", "Actor.b"], participantesOcultos: ["Actor.b"] } };
  assert.equal(participaDe(cena, { character: { uuid: "Actor.a" } }), true);
  assert.equal(participaDe(cena, { character: { uuid: "Actor.b" } }), false, "o mestre escondeu este participante");
  assert.equal(participaDe(cena, { character: { uuid: "Actor.c" } }), false);
  assert.equal(participaDe(cena, { character: null }), false);
});

test("cena arquivada nunca está em jogo, mesmo com o uuid sobrando na lista", async () => {
  const { estaAtiva } = await import("../cena/investigacao-ativa.mjs");
  const antes = game.settings.get;
  game.settings.get = () => ["Actor.x"];
  try {
    const cena = (arquivada) => ({ uuid: "Actor.x", getFlag: () => arquivada });
    assert.equal(estaAtiva(cena(false)), true);
    assert.equal(estaAtiva(cena(true)), false);
    assert.equal(estaAtiva({ uuid: "Actor.y", getFlag: () => false }), false);
  } finally { game.settings.get = antes; }
});

test("botão de dano: o jogador só aplica na própria ficha, nunca em criatura nem em aliado", async () => {
  const { daFichaDeOutro } = await import("../ui/chat.mjs");
  const antes = game.user;
  const [minha, dela] = [{ isOwner: true }, { isOwner: false }];
  try {
    game.user = { isGM: false };
    assert.equal(daFichaDeOutro("dano-ataque", dela), true);
    assert.equal(daFichaDeOutro("aplicar-dano", minha), false);
    assert.equal(daFichaDeOutro("prontidao", dela), false, "a Prontidão usa o poder de quem clica");
    game.user = { isGM: true };
    assert.equal(daFichaDeOutro("dano-ataque", dela), false);
  } finally { game.user = antes; }
});

test("o quanto o grupo já viu de um ponto: cada coisa conta uma vez", async () => {
  const { quantoJaViram } = await import("../mesa/pontos-no-quadro.mjs");
  const poi = { uuid: "Item.p", system: { informacoes: [{ id: "1", contadaPor: ["a"] }, { id: "2", contadaPor: [] }], leiturasContadas: [], transicoes: [{ id: "t", mostrada: true }, { id: "u" }] } };
  const agente = (...infos) => ({ system: { estado: { infosReveladas: new Set(infos) } } });
  assert.equal(quantoJaViram(poi, []), 2);
  assert.equal(quantoJaViram(poi, [agente("Item.p:1", "Item.p:2"), agente("Item.p:2", "Item.outro:9")]), 3);
});
