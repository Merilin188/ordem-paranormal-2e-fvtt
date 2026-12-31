/**
 * O menu do seletor de dado abre para baixo; perto do fim de uma área com rolagem
 * (a lista de perícias), ele ficava cortado e era preciso rolar para ver as opções.
 * Aqui ele vira para cima quando não cabe embaixo, e anda para o lado quando passa da borda (a ficha
 * estreita e a lista em duas colunas põem dados encostados nela).
 */
function areaRolavel(el) {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if (overflowY === "auto" || overflowY === "scroll") return p;
  }
  return document.documentElement;
}

export function posicionarMenuDeDado(controle) {
  if (!controle) return;
  controle.classList.remove("acima");
  controle.style.removeProperty("--op2-menu-x");
  if (!controle.classList.contains("aberto")) return;
  const menu = controle.querySelector(".op2-controle-dado__menu");
  if (!menu) return;
  const el = areaRolavel(controle);
  const area = el.getBoundingClientRect();
  const m = menu.getBoundingClientRect();
  if (m.bottom > Math.min(area.bottom, window.innerHeight)) controle.classList.add("acima");
  const esquerda = Math.max(area.left, 0) + 4;
  const direita = Math.min(area.left + el.clientWidth, window.innerWidth) - 4;
  const desvio = m.right > direita ? direita - m.right : Math.max(0, esquerda - m.left);
  if (desvio) controle.style.setProperty("--op2-menu-x", `${Math.round(desvio)}px`);
}
