/**
 * Porta de entrada do Quadro Mental (a mesa): registro, botão e atalho.
 *
 * Não confundir com o painel de investigação (`cena/painel-investigacao.mjs`), que conduz
 * a cena com pontos de interesse e rodadas: aqui é o quadro de evidências do grupo.
 */
import { SYSTEM_ID } from "../config.mjs";
import { registrarDados } from "./dados.mjs";
import { registrarLigacao } from "./ligacao.mjs";
import { registrarPontosNoQuadro } from "./pontos-no-quadro.mjs";
import { registrarRostos } from "./rostos.mjs";
import { registrarLivro } from "./livro-app.mjs";
import { registrarCenario } from "./cenario.mjs";
import { registrarFita } from "./fita.mjs";
import { alternarMesa, registrarMesaApp } from "./mesa-app.mjs";

function posicionarBotao() {
  const botao = document.getElementById("op2-botao-mesa");
  if (botao) botao.style.right = `${(document.getElementById("sidebar")?.getBoundingClientRect().width ?? 0) + 12}px`;
}

function criarBotao() {
  if (document.getElementById("op2-botao-mesa")) return;
  const botao = document.createElement("button");
  Object.assign(botao, { id: "op2-botao-mesa", type: "button", className: "op2 op2-botao-flutuante op2-botao-flutuante--mesa" });
  Object.assign(botao.dataset, { tooltip: game.i18n.localize("OP2.Mesa.Botao"), tooltipDirection: "LEFT" });
  botao.setAttribute("aria-label", game.i18n.localize("OP2.Mesa.Botao"));
  botao.innerHTML = '<i class="fa-solid fa-thumbtack" aria-hidden="true"></i>';
  botao.addEventListener("click", alternarMesa);
  document.body.appendChild(botao);
  posicionarBotao();
  document.getElementById("sidebar")?.addEventListener("transitionend", posicionarBotao);
}

/** Chamar no `init`: configuração e atalho só se registram antes do `ready`. */
export function registrarMesa() {
  registrarDados();
  registrarFita();
  registrarLigacao();
  registrarPontosNoQuadro();
  registrarRostos();
  registrarLivro();
  registrarCenario();
  registrarMesaApp();
  game.keybindings.register(SYSTEM_ID, "mesa", {
    name: "OP2.Mesa.Atalho", hint: "OP2.Mesa.AtalhoDica",
    editable: [{ key: "KeyM" }],
    onDown: () => { alternarMesa(); return true; },
    precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL,
  });
  Hooks.once("ready", criarBotao);
  Hooks.on("collapseSidebar", () => setTimeout(posicionarBotao, 400));
  Hooks.on("renderSidebar", () => setTimeout(posicionarBotao, 50));
}
