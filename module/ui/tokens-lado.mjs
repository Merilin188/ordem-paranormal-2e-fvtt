/**
 * Tokens viram de lado em vez de girar: o retrato espelha para o lado aonde a pessoa anda
 * e a rotação fica sempre a mesma. Substitui a "rotação automática" do Foundry, que deixa
 * o retrato deitado ou de ponta-cabeça.
 */
import { SYSTEM_ID } from "../config.mjs";
import { luzAcesa } from "../cena/lanterna.mjs";

const lado = () => game.settings.get(SYSTEM_ID, "ladoDosTokens");

/** O scaleX depois de andar `dx`; reto para cima ou para baixo, fica como estava. Pura. */
export function escalaDoLado(escala, dx, arte) {
  if (Math.abs(dx) < 1) return escala;
  const natural = (dx < 0) === (arte === "esquerda");
  return (natural ? 1 : -1) * (Math.abs(escala) || 1);
}

export function registrarLadoDosTokens() {
  game.settings.register(SYSTEM_ID, "ladoDosTokens", {
    name: "OP2.LadoTokens.Nome", hint: "OP2.LadoTokens.Dica", scope: "world", config: true, type: String, default: "esquerda",
    choices: { esquerda: "OP2.LadoTokens.Esquerda", direita: "OP2.LadoTokens.Direita", girar: "OP2.LadoTokens.Girar" },
  });
  // Com a lanterna acesa a rotação volta a valer: é ela que aponta o facho (o retrato fica travado).
  Hooks.on("preMoveToken", (token, movimento) => { if (lado() !== "girar" && !luzAcesa(token.actor)) movimento.autoRotate = false; });
  Hooks.on("preUpdateToken", (token, mudancas) => {
    if (!("x" in mudancas) || lado() === "girar") return;
    const atual = token._source.texture.scaleX;
    const nova = escalaDoLado(atual, mudancas.x - token._source.x, lado());
    if (nova !== atual) foundry.utils.setProperty(mudancas, "texture.scaleX", nova);
  });
  // A virada é um gesto rápido; o padrão do Foundry (1 s) achata o retrato devagar.
  CONFIG.Token.objectClass = class extends CONFIG.Token.objectClass {
    /** Com a lanterna acesa, quem gira é o facho; o retrato fica em pé. */
    _refreshRotation() {
      super._refreshRotation();
      if (lado() !== "girar" && luzAcesa(this.actor)) this.mesh.angle = 0;
    }

    _getAnimationDuration(de, para, opcoes) {
      const soVirou = Object.keys(para).join() === "texture" && Object.keys(para.texture).join() === "scaleX";
      return soVirou ? 220 : super._getAnimationDuration(de, para, opcoes);
    }
  };
}
