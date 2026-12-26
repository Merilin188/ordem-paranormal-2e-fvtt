/**
 * Guia rápido de combate — consulta para todos os jogadores: botão flutuante (abaixo
 * do painel de investigação) e atalho Shift+C. Resumo das ações de combate, manobras,
 * testes de ataque e situações específicas, com busca.
 */
import { SYSTEM_ID } from "../config.mjs";

const { ApplicationV2 } = foundry.applications.api;

export const GUIA = [
  { secao: "Fases da rodada", itens: [
    ["Ordem", "Cada rodada tem três fases: Geral (qualquer ação, exceto ataques), Ataques à Distância e Ataques Corpo a Corpo. Quem age numa fase não age nas seguintes. Ações da mesma fase são simultâneas."],
    ["Ações livres e reações", "Só uma ação livre de cada tipo por rodada. Reações podem ser feitas mesmo atordoado. Efeitos que dão ação extra não acumulam: no máximo uma a mais por rodada."],
  ] },
  { secao: "Ações gerais", itens: [
    ["Atrapalhar", "Alvo em alcance curto. Teste de uma perícia coerente oposto à Percepção dele. Se vencer, ele sofre uma redução de passo em todos os testes até o fim da rodada."],
    ["Defender-se", "Até o fim da rodada, você pode se defender de um ataque sofrido: Acrobacia +1d6 oposto ao ataque. Se vencer, não sofre dano (nem causa). Contra corpo a corpo, pode usar Luta no lugar de Acrobacia."],
    ["Erguer-se", "Se estiver caído, levanta. Pode ser ação livre, mas aí sofre uma redução de passo em todos os testes da rodada."],
    ["Fintar", "Enganação oposta à Intuição de um alvo em alcance curto. Se vencer, recebe dois aumentos de passo no próximo ataque contra ele (até o fim da próxima rodada)."],
    ["Jogar-se no chão (livre)", "Você fica caído até se levantar."],
    ["Mirar", "Mire em um alvo visível dentro do alcance da arma. Na próxima rodada, +1d6 nos ataques à distância contra ele."],
    ["Movimentar-se", "Vá para um lugar específico (atrás de um muro, uma posição elevada) ou para a zona ao lado. Você só muda de zona no fim da rodada; até lá, ainda é atingido na zona em que começou. Se o lugar for de difícil acesso, o mestre pode pedir Acrobacia ou Atletismo. Se sofrer um ataque corpo a corpo nesta rodada, pode evitá-lo com Acrobacia ou Atletismo oposto ao ataque. Agarrado, a ação falha."],
    ["Preparar", "Declare uma ação e o evento que a dispara. Ela acontece como reação, antes do evento se resolver. Se o evento não ocorrer até o fim da rodada, perde a ação."],
    ["Primeiros Socorros", "Mente + Medicina contra DT 7 num personagem moribundo (você mesmo ou um aliado); +3 na DT a cada uso de primeiros socorros nele na cena. Se passar, ele deixa de estar moribundo, recupera 1 PV e acorda. Sem maleta de medicamentos, duas reduções de passo; em si mesmo, outras duas."],
    ["Recarregar", "Enche a arma de disparo com a munição dos seus pacotes. Gasta a ação; com Recarga Livre (arco), é ação livre."],
    ["Sacar ou guardar item", "Saca ou guarda um item. Como ação livre, sofre uma redução de passo em todos os testes da rodada."],
    ["Usar habilidade ou item", "Usa uma habilidade ou item que precise ser ativado. Veja o texto dele."],
  ] },
  { secao: "Ataques", itens: [
    ["Agredir", "Ataque a um alvo. Corpo a corpo: alvos na mesma zona. À distância: na mesma zona ou em outra."],
    ["Teste de ataque", "Luta (corpo a corpo) ou Pontaria (à distância). DT 7; alcance longo +3 (exige arma de distância)."],
    ["Ataques opostos", "Se você e o inimigo atacam corpo a corpo um ao outro, os testes ficam opostos: o maior acerta; empate, os dois acertam (desde que atinjam a DT 7)."],
    ["Dano", "Ao acertar: normalmente RA (rolagem alta) + modificador da arma. Crítico: as duas rolagens mais altas + modificador."],
    ["Dano não letal", "Socos causam dano não letal. Trocar letal por não letal (ou o contrário) custa duas reduções de passo. Reduzido a 0 PV por ele: +1d6 no teste de lesão e 2d20 (o melhor) na tabela."],
  ] },
  { secao: "Manobras (substituem um ataque corpo a corpo)", itens: [
    ["Como funciona", "Teste de ataque oposto à Acrobacia ou Luta do alvo; se ele atacar você na mesma rodada, o oposto é o ataque dele. Se vencer, gera o efeito."],
    ["Agarrar", "Só com um soco. O alvo não pode se movimentar, sofre redução de passo em ataques e só ataca desarmado ou com armas pequenas. Soltar-se: ação, vencendo manobra oposta. Você fica com uma mão ocupada e pode trocar um ataque por agarrar de novo: vencendo, causa dano de impacto igual à RA. Tiro contra quem está agarrado: um dado 1 ou 2 atinge o outro."],
    ["Derrubar", "O alvo fica caído. Vencendo por 5 ou mais, causa dano de impacto igual à RB."],
    ["Desarmar", "O alvo derruba um item empunhado. Vencendo por 5 ou mais, pode pegá-lo (mão livre) ou arremessá-lo."],
    ["Empurrar", "Empurra o alvo alguns metros. Vencendo por 5 ou mais, ele fica caído."],
    ["Quebrar", "Atinge um item do alvo. Se vencer, causa o dano do ataque no objeto."],
  ] },
  { secao: "Situações específicas", itens: [
    ["Caído", "Redução de passo nos próprios ataques corpo a corpo. Corpo a corpo contra caído: aumento de passo."],
    ["Cobertura leve", "Atrás de árvore, carro etc.: DT para atingir +3 (10 em alcance curto, 13 em longo)."],
    ["Cobertura total", "Totalmente protegido: não pode ser atacado."],
    ["Zonas", "Uma zona: todos se alcançam. Duas ou três: corpo a corpo e alcance curto só na mesma zona; em outra zona, só ataque à distância e alcance longo (DT +3). Para trocar de zona, use Movimentar-se."],
    ["Ocultação leve", "Penumbra, neblina, folhagem: inimigos sofrem uma redução de passo nos ataques contra você."],
    ["Ocultação total", "Escuridão total: duas reduções de passo nos ataques contra você. Se os dois tiverem ocultação, ambos sofrem as reduções."],
    ["Vantagem tática", "Posição favorável (terreno elevado…): um aumento de passo no ataque."],
    ["Atacar objetos", "Solto: ataque contra a DT do objeto (10 se for pequeno; 7 se for médio ou maior; +3 em movimento, +3 longe). Na mão de alguém: manobra Quebrar. RD/PV: minúsculo 0/2 (resistente 5/5), pequeno 0/10 (5/10), médio 5/20 (10/20), grande 5/50."],
  ] },
  { secao: "Testes", itens: [
    ["Limites", "No máximo dois aumentos de passo, +2 de bônus e dois dados de bônus por teste (rola 4, soma 3). Reduções e penalidades não têm limite."],
    ["Dificuldade", "A DT padrão é 10. Fácil 7, difícil 13, muito difícil 16. Quem falha não tenta de novo até algo mudar."],
    ["Empate em teste oposto", "Vence a maior rolagem alta. Se também empatar, cada um rola de novo o seu maior dado."],
  ] },
  { secao: "Condições", itens: [
    ["Agarrado", "Não pode se movimentar, −1 passo em ataques, só ataca desarmado ou com armas pequenas."],
    ["Alquebrado", "Perde 1 PD a mais sempre que perde ou gasta PD."],
    ["Atordoado", "Não pode fazer ações (reações, sim)."],
    ["Cego", "−2 passos em ataques, Acrobacia, Atletismo e Percepção. Falha no que depende só da visão."],
    ["Confuso", "Rola 1d6 no começo da rodada: 1 fica parado; 2 ajuda um inimigo (ou atrapalha um aliado); 3 derruba um item; 4 anda sem rumo; 5 ataca alguém próximo; 6 a confusão passa."],
    ["Debilitado e Enfraquecido", "Enfraquecido: −1 passo num atributo. De novo: debilitado, −2 passos. Fica no contador de reduções da ficha."],
    ["Distraído", "Não pode fazer ações e sofre −2 passos em Percepção, até algo chamar a atenção."],
    ["Fatigado e Exausto", "Fatigado: Físico −1 passo e fôlego −2. Fatigado de novo: exausto, Físico −2 passos e sem fôlego. Exausto de novo: inconsciente."],
    ["Fustigado", "Perde 1d6 PV no fim de cada rodada."],
    ["Indefeso", "Ataques contra ele recebem +1d10."],
    ["Inconsciente e Paralisado", "Contam como indefeso. Inconsciente também está caído e não age; paralisado só faz ações mentais."],
    ["Invisível", "−2 passos nos ataques e testes de Percepção dos outros contra ele."],
    ["Lento", "−2 passos em Acrobacia, Atletismo e Luta. Carregar acima da capacidade deixa lento."],
    ["Ofuscado", "−1 passo em ataques e Percepção."],
    ["Surdo", "−2 passos em Percepção. Falha no que depende só da audição."],
  ] },
  { secao: "Defesa e medo", itens: [
    ["Pontos de armadura", "Vêm dos itens; muitos só valem contra um tipo de dano. Ao sofrer dano, gaste 1 ponto (ação livre, só 1 por vez) para reduzir esse dano em 10. Gastos não voltam neste playtest."],
    ["Dado de pavor", "Começa em d6 (receber de novo: sobe um passo). Rola junto em todo teste, não soma e anula os resultados menores que ele; anulou todos, falha crítica. Os anulados saem só da soma: continuam valendo para RA e RB. Tirou 1: o pavor termina. Antes do teste: 1 PD reduz um passo; 5 PD o convertem em dado bônus."],
  ] },
];

class GuiaCombate extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "op2-guia-combate",
    classes: ["op2", "op2-guia"],
    window: { title: "OP2.Guia.Titulo", icon: "fa-solid fa-book-open", resizable: true },
    position: { width: 520, height: 640 },
  };

  async _renderHTML() {
    const esc = foundry.utils.escapeHTML;
    const secoes = GUIA.map((s) => `<section class="op2-guia__secao"><h3>${esc(s.secao)}</h3>${s.itens
      .map(([t, d]) => `<details class="op2-guia__item" data-busca="${esc(`${t} ${d}`.toLowerCase())}"><summary>${esc(t)}</summary><p>${esc(d)}</p></details>`)
      .join("")}</section>`).join("");
    const div = document.createElement("div");
    div.className = "op2-guia__corpo";
    div.innerHTML = `<input type="search" class="op2-guia__busca" placeholder="${game.i18n.localize("OP2.Guia.Buscar")}">${secoes}`;
    return div;
  }

  _replaceHTML(resultado, conteudo) {
    conteudo.replaceChildren(resultado);
    const busca = conteudo.querySelector(".op2-guia__busca");
    busca.addEventListener("input", () => {
      const termo = busca.value.trim().toLowerCase();
      for (const item of conteudo.querySelectorAll(".op2-guia__item")) {
        const casa = !termo || item.dataset.busca.includes(termo);
        item.hidden = !casa;
        item.open = Boolean(termo) && casa;
      }
      for (const secao of conteudo.querySelectorAll(".op2-guia__secao")) {
        secao.hidden = ![...secao.querySelectorAll(".op2-guia__item")].some((i) => !i.hidden);
      }
    });
  }
}

let guia = null;
export function alternarGuiaCombate() {
  guia ??= new GuiaCombate();
  if (guia.rendered) void guia.close();
  else guia.render({ force: true });
}

function posicionarBotao() {
  const botao = document.getElementById("op2-botao-guia");
  const sidebar = document.getElementById("sidebar");
  if (!botao) return;
  botao.style.right = `${(sidebar?.getBoundingClientRect().width ?? 0) + 12}px`;
}

export function registrarGuiaCombate() {
  game.keybindings.register(SYSTEM_ID, "guiaCombate", {
    name: "OP2.Guia.Titulo",
    editable: [{ key: "KeyC", modifiers: ["Shift"] }],
    onDown: () => { alternarGuiaCombate(); return true; },
    precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL,
  });
  Hooks.once("ready", () => {
    if (document.getElementById("op2-botao-guia")) return;
    const botao = document.createElement("button");
    botao.id = "op2-botao-guia";
    botao.type = "button";
    botao.className = "op2 op2-botao-flutuante op2-botao-flutuante--guia";
    botao.dataset.tooltip = game.i18n.localize("OP2.Guia.Titulo");
    botao.dataset.tooltipDirection = "LEFT";
    botao.innerHTML = `<i class="fa-solid fa-book-open" aria-hidden="true"></i>`;
    botao.addEventListener("click", alternarGuiaCombate);
    document.body.appendChild(botao);
    posicionarBotao();
    document.getElementById("sidebar")?.addEventListener("transitionend", posicionarBotao);
  });
  Hooks.on("collapseSidebar", () => setTimeout(posicionarBotao, 400));
  Hooks.on("renderSidebar", () => setTimeout(posicionarBotao, 50));
}
