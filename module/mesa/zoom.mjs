/**
 * O zoom de leitura, o mesmo no livro e no "ver de perto" do Quadro Mental: roda do mouse,
 * botões, teclas + − 0, e arrastar para andar pelo papel ampliado.
 *
 * O papel cresce de verdade (muda de tamanho, em vez de ser esticado por `transform`): a
 * imagem é redesenhada na resolução dela, o texto escrito fica nítido, as caixinhas crescem
 * junto e a rolagem é a do navegador.
 */
import { proximoZoom } from "./regras.mjs";

const L = (chave) => game.i18n.localize(`OP2.Mesa.Zoom.${chave}`);
/** Quanto o papel aproxima num clique só. */
const DE_UM_CLIQUE = 2.5;

function botao(passo, rotulo, miolo) {
  const b = Object.assign(document.createElement("button"), { type: "button", className: "op2-botao op2-botao--pequeno", innerHTML: miolo });
  Object.assign(b.dataset, { zoom: passo, tooltip: rotulo });
  b.setAttribute("aria-label", rotulo);
  return b;
}

/**
 * @param {HTMLElement} lente  a área que rola
 * @param {HTMLElement} papel  o que cresce dentro dela
 * @param {object} o
 * @param {number} [o.valor]  o zoom de partida
 * @param {string} [o.clique]  o gesto que aproxima no papel: "click" ou "dblclick" (onde se marca caixinha)
 * @param {(z: number) => void} [o.aplicar]  dá o tamanho ao papel; sem isso, mede e multiplica
 * @param {(z: number) => void} [o.aoMudar]
 * @returns {{barra: HTMLElement, para: Function, passo: Function, tecla: Function}}
 */
export function ligarZoom(lente, papel, { valor = 1, clique = "dblclick", aplicar = (z) => medir(papel, z), aoMudar = null } = {}) {
  let z = valor;
  const barra = document.createElement("div");
  barra.className = "op2-zoom";
  barra.setAttribute("role", "group");
  barra.setAttribute("aria-label", L("Titulo"));
  const menos = botao(-1, L("Menos"), '<i class="fa-solid fa-magnifying-glass-minus" aria-hidden="true"></i>');
  const inteiro = botao(0, L("Inteiro"), "");
  const mais = botao(1, L("Mais"), '<i class="fa-solid fa-magnifying-glass-plus" aria-hidden="true"></i>');
  barra.append(menos, inteiro, mais);

  const pintar = () => {
    aplicar(z);
    lente.classList.toggle("op2-lente--perto", z > 1);
    inteiro.textContent = `${Math.round(z * 100)}%`;
    menos.disabled = proximoZoom(z, -1) === z;
    mais.disabled = proximoZoom(z, 1) === z;
  };

  /** Muda o zoom sem tirar do lugar o ponto do papel que está sob o ponteiro (ou no meio da área). */
  const para = (novo, ponto = null) => {
    if (novo === z) return;
    const l = lente.getBoundingClientRect(), antes = papel.getBoundingClientRect();
    const x = ponto?.clientX ?? l.left + l.width / 2, y = ponto?.clientY ?? l.top + l.height / 2;
    const fx = Math.min(1, Math.max(0, (x - antes.left) / (antes.width || 1))), fy = Math.min(1, Math.max(0, (y - antes.top) / (antes.height || 1)));
    z = novo;
    pintar();
    const agora = papel.getBoundingClientRect();
    lente.scrollLeft += agora.left + fx * agora.width - x;
    lente.scrollTop += agora.top + fy * agora.height - y;
    aoMudar?.(z);
  };
  const passo = (n, ponto) => para(n ? proximoZoom(z, n) : 1, ponto);

  barra.addEventListener("click", (e) => { const b = e.target.closest("[data-zoom]"); if (b) { e.stopPropagation(); passo(Number(b.dataset.zoom)); } });

  // Mouse manda um giro grande; touchpad, dezenas de pequenos: soma até valer um passo.
  let giro = 0;
  lente.addEventListener("wheel", (e) => {
    if (e.target.matches("textarea:focus") && e.target.scrollHeight > e.target.clientHeight) return;
    e.preventDefault(); e.stopPropagation();
    giro += e.deltaY * (e.deltaMode ? 33 : 1);
    if (Math.abs(giro) < 50) return;
    passo(giro < 0 ? 1 : -1, e);
    giro = 0;
  }, { passive: false });

  // Arrastar anda pelo papel. No toque, quem rola é o navegador.
  let pego = null, arrastou = false;
  lente.addEventListener("pointerdown", (e) => {
    arrastou = false;
    if (z <= 1 || e.button || e.pointerType === "touch" || e.target.matches("textarea")) return;
    pego = { x: e.clientX, y: e.clientY, l: lente.scrollLeft, t: lente.scrollTop };
  });
  lente.addEventListener("pointermove", (e) => {
    if (!pego) return;
    const dx = e.clientX - pego.x, dy = e.clientY - pego.y;
    if (!arrastou) {
      if (Math.hypot(dx, dy) < 5) return;
      arrastou = true;
      lente.setPointerCapture(e.pointerId);
      lente.classList.add("op2-lente--levando");
    }
    lente.scrollLeft = pego.l - dx;
    lente.scrollTop = pego.t - dy;
  });
  const soltar = () => { pego = null; lente.classList.remove("op2-lente--levando"); };
  for (const tipo of ["pointerup", "pointercancel", "lostpointercapture"]) lente.addEventListener(tipo, soltar);
  // Soltar o papel não é clicar nele, nem na caixinha que ficou embaixo do ponteiro.
  lente.addEventListener("click", (e) => { if (arrastou) { arrastou = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  lente.addEventListener(clique, (e) => { if (!e.target.closest("button, a, input, textarea")) para(z > 1 ? 1 : DE_UM_CLIQUE, e); });

  /** As teclas do zoom. Volta `true` se usou a tecla. */
  const tecla = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches?.("input, textarea")) return false;
    const n = { "+": 1, "=": 1, "-": -1, "_": -1, 0: 0 }[e.key];
    const rolar = z > 1 ? { ArrowUp: -90, ArrowDown: 90 }[e.key] : 0;
    if (n === undefined && !rolar) return false;
    if (rolar) lente.scrollTop += rolar; else passo(n);
    e.preventDefault(); e.stopPropagation();
    return true;
  };

  // A janela mudou de tamanho, ou a imagem só chegou agora: mede de novo. Medir encolhe o papel por um
  // instante, e a rolagem iria para o canto (a barra de rolagem que aparece já conta como mudança).
  const remedir = () => {
    if (z <= 1 || !lente.isConnected) return;
    const { scrollLeft, scrollTop } = lente;
    aplicar(z);
    Object.assign(lente, { scrollLeft, scrollTop });
  };
  new ResizeObserver(remedir).observe(lente);
  papel.addEventListener("load", remedir);
  pintar();
  return { barra, para, passo, tecla };
}

/** O papel no tamanho em que ele cabe, vezes `z`. */
function medir(papel, z) {
  Object.assign(papel.style, { width: "", height: "", maxWidth: "", maxHeight: "" });
  if (z <= 1) return;
  const { offsetWidth: w, offsetHeight: h } = papel;
  if (w && h) Object.assign(papel.style, { width: `${w * z}px`, height: `${h * z}px`, maxWidth: "none", maxHeight: "none" });
}
