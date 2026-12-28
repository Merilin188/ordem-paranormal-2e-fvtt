/**
 * Os objetos de cena da mesa: desenho nosso, em SVG. Enfeitam e reagem ao toque, mas não
 * são evidência: a posição e o estado deles são de cada um e ficam no navegador.
 */
import { SYSTEM_ID } from "../config.mjs";

const g = (id, a, b, extra = "") => `<radialGradient id="${id}" ${extra}><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient>`;

function portaCopos(simbolo) {
  const cortica = Array.from({ length: 46 }, (_, i) => {
    const a = i * 2.4; const r = 8 + ((i * 37) % 88);
    return `<circle cx="${(110 + Math.cos(a) * r).toFixed(1)}" cy="${(110 + Math.sin(a) * r).toFixed(1)}" r="${1 + (i % 3) * 0.7}" fill="#6d4626" opacity=".35"/>`;
  }).join("");
  const marca = simbolo
    ? `<image href="${foundry.utils.escapeHTML(foundry.utils.getRoute(simbolo))}" x="42" y="34" width="136" height="150" opacity=".82"/>`
    : '<g fill="none" stroke="#3a2415" stroke-width="5" opacity=".75"><circle cx="110" cy="110" r="52"/><path d="M110 48v124M58 110h104M74 74l72 72M146 74l-72 72"/></g>';
  return `<svg viewBox="0 0 220 220"><defs>${g("op2pc", "#d6a970", "#a9763f")}</defs><circle cx="110" cy="110" r="104" fill="url(#op2pc)" stroke="#6b4522" stroke-width="4"/><circle cx="110" cy="110" r="94" fill="none" stroke="#6b4522" stroke-width="1.6" opacity=".6"/>${cortica}${marca}</svg>`;
}

/** `cafe`: de 0 (vazia) a 4 (cheia). */
function xicara(cafe) {
  const r = 50 - (4 - cafe) * 5;
  const liquido = cafe > 0
    ? `<circle cx="100" cy="100" r="${r}" fill="url(#op2cf)"/><ellipse cx="86" cy="84" rx="${r * 0.34}" ry="${r * 0.18}" fill="#c78a4c" opacity=".35" transform="rotate(-35 86 84)"/>`
    : '<circle cx="100" cy="104" r="14" fill="#5a3218" opacity=".55"/><path d="M78 92q20 26 46 6" stroke="#5a3218" stroke-width="3" fill="none" opacity=".4"/>';
  return `<svg viewBox="0 0 250 200"><defs>${g("op2xc", "#ffffff", "#c9c2b6", 'cx=".4" cy=".35"')}${g("op2xd", "#b9b1a4", "#efeae1")}${g("op2cf", "#6b3c1c", "#2a1409", 'cx=".45" cy=".4"')}</defs>
    <path d="M168 78q58-6 58 24t-58 22" fill="none" stroke="#b7afa2" stroke-width="20" stroke-linecap="round"/><path d="M168 78q58-6 58 24t-58 22" fill="none" stroke="#f2eee6" stroke-width="13" stroke-linecap="round"/>
    <circle cx="100" cy="100" r="78" fill="url(#op2xc)" stroke="#a49b8d" stroke-width="2"/><circle cx="100" cy="100" r="64" fill="url(#op2xd)"/>${liquido}</svg>${cafe > 1 ? '<i class="op2-vapor"></i><i class="op2-vapor op2-vapor--2"></i>' : ""}`;
}

function relogio() {
  const marcas = Array.from({ length: 12 }, (_, i) => `<path d="M80 ${i % 3 ? 32 : 28}v${i % 3 ? 6 : 12}" stroke="#2a2723" stroke-width="${i % 3 ? 2 : 4}" transform="rotate(${i * 30} 80 80)"/>`).join("");
  return `<svg viewBox="0 0 160 330"><g transform="translate(0 85)"><path d="M46 20L52-84h56l6 104zM46 140l6 104h56l6-104z" fill="#3b2a1e" stroke="#1d130c" stroke-width="3"/><path d="M58-78v90M102-78v90M58 148v90M102 148v90" stroke="#8a6a4a" stroke-width="1.6" stroke-dasharray="5 4"/>
    <defs>${g("op2rl", "#f8f2e2", "#d8cfb8")}</defs><circle cx="80" cy="80" r="66" fill="#8d8f91" stroke="#4a4c4e" stroke-width="3"/><circle cx="80" cy="80" r="56" fill="url(#op2rl)" stroke="#5a5c5e" stroke-width="2"/><rect x="144" y="73" width="10" height="14" rx="2" fill="#7d7f81"/>${marcas}
    <path class="op2-relogio__h" d="M80 88V54" stroke="#1c1a18" stroke-width="6" stroke-linecap="round"/><path class="op2-relogio__m" d="M80 92V38" stroke="#1c1a18" stroke-width="3.6" stroke-linecap="round"/><circle cx="80" cy="80" r="5" fill="#a8161b"/><path d="M46 54q18-24 44-26" stroke="#fff" stroke-width="7" opacity=".4" fill="none" stroke-linecap="round"/></g></svg>`;
}

const luminaria = () => `<svg viewBox="0 0 260 300"><defs>${g("op2lm", "#4f6a55", "#1e2b22", 'cx=".38" cy=".32"')}</defs>
  <path d="M120 0l12 110" stroke="#1a1d1b" stroke-width="20" stroke-linecap="round"/><path d="M118 0l12 110" stroke="#59605a" stroke-width="6"/>
  <circle cx="130" cy="180" r="100" fill="url(#op2lm)" stroke="#131b16" stroke-width="4"/><circle cx="130" cy="180" r="74" fill="none" stroke="#7e9a85" stroke-width="2" opacity=".35"/><circle cx="130" cy="180" r="26" fill="#26332b" stroke="#0f1511" stroke-width="3"/><circle class="op2-luz__botao" cx="130" cy="180" r="11"/><path d="M58 142q22-44 66-48" stroke="#cfe2d3" stroke-width="9" opacity=".25" fill="none" stroke-linecap="round"/></svg>`;

const clipes = () => `<svg viewBox="0 0 170 120" fill="none" stroke-linecap="round" stroke-width="4">${[[22, 60, 24, "#c9ccd0"], [84, 30, -38, "#b9434a"], [104, 82, 70, "#c9ccd0"]]
  .map(([x, y, r, c]) => `<path transform="translate(${x} ${y}) rotate(${r})" stroke="${c}" d="M0 0h34a9 9 0 0 1 0 18H-4a13 13 0 0 1 0-26h40"/>`).join("")}</svg>`;

/** `tamanho` em pixels da mesa; `x`/`y` são o centro. */
export const OBJETOS = {
  portaCopos: { x: 2160, y: 1240, tamanho: 220, desenho: ({ simbolo }) => portaCopos(simbolo) },
  xicara: { x: 2176, y: 1236, tamanho: 214, desenho: ({ cafe }) => xicara(cafe) },
  relogio: { x: 2270, y: 330, tamanho: 118, giro: 14, desenho: relogio },
  luminaria: { x: 190, y: 120, tamanho: 250, giro: -8, desenho: luminaria },
  clipes: { x: 2010, y: 700, tamanho: 130, giro: 12, desenho: clipes },
};

const PADRAO = { pos: {}, cafe: 4, luz: true, cenario: true, foco: null };
export const lerCenario = () => ({ ...PADRAO, ...(game.settings.get(SYSTEM_ID, "mesaCenario") ?? {}) });
export const gravarCenario = (parte) => game.settings.set(SYSTEM_ID, "mesaCenario", { ...lerCenario(), ...parte });
export const simboloDaMesa = () => game.settings.get(SYSTEM_ID, "mesaSimbolo") ?? "";

/** Acerta os ponteiros com o relógio de verdade. */
export function acertarRelogio(raiz) {
  const agora = new Date();
  const m = agora.getMinutes();
  raiz.querySelector(".op2-relogio__h")?.setAttribute("transform", `rotate(${(agora.getHours() % 12) * 30 + m / 2} 80 80)`);
  raiz.querySelector(".op2-relogio__m")?.setAttribute("transform", `rotate(${m * 6} 80 80)`);
}

export function registrarCenario() {
  game.settings.register(SYSTEM_ID, "mesaCenario", { scope: "client", config: false, type: Object, default: {} });
  game.settings.register(SYSTEM_ID, "mesaSimbolo", {
    name: "OP2.Mesa.Simbolo", hint: "OP2.Mesa.SimboloDica", scope: "world", config: true, type: String, default: "", filePicker: "image",
    onChange: () => Hooks.callAll("op2.mesa", null),
  });
}

/* -- O estojo: as ferramentas, desenhadas como o que são ------------------- */

export const FERRAMENTAS = {
  mover: '<svg viewBox="0 0 64 64"><path d="M22 34V16a4.5 4.5 0 0 1 9 0v12-16a4.5 4.5 0 0 1 9 0v17-12a4.5 4.5 0 0 1 9 0v20c0 13-7 21-18 21-9 0-13-4-17-12l-6-12c-2-5 4-8 7-4z" fill="#f0d9bd" stroke="#4a3322" stroke-width="2.5" stroke-linejoin="round"/></svg>',
  caneta: '<svg viewBox="0 0 64 64"><g transform="rotate(45 32 32)"><rect x="27" y="2" width="10" height="40" rx="3" fill="var(--tinta)" stroke="#0008" stroke-width="1.5"/><rect x="27" y="8" width="10" height="5" fill="#fff8"/><path d="M27 42h10l-5 16z" fill="#cfc8ba" stroke="#0008" stroke-width="1.5"/><circle cx="32" cy="58" r="2" fill="var(--tinta)"/></g></svg>',
  canetao: '<svg viewBox="0 0 64 64"><g transform="rotate(45 32 32)"><rect x="22" y="0" width="20" height="38" rx="4" fill="#e9e5dc" stroke="#0008" stroke-width="1.5"/><rect x="22" y="12" width="20" height="14" fill="var(--tinta)"/><path d="M24 38h16l-3 10H27z" fill="#8c867b" stroke="#0008" stroke-width="1.5"/><path d="M28 48h8v8l-8 3z" fill="var(--tinta)"/></g></svg>',
  borracha: '<svg viewBox="0 0 64 64"><g transform="rotate(-28 32 32)"><rect x="8" y="20" width="48" height="24" rx="4" fill="#f1ede6" stroke="#0007" stroke-width="1.5"/><rect x="24" y="20" width="32" height="24" fill="#2f5d9a"/><path d="M24 20v24M8 38q8 5 16 2" stroke="#0004" stroke-width="2" fill="none"/></g></svg>',
  postit: '<svg viewBox="0 0 64 64"><rect x="9" y="13" width="44" height="44" fill="#c9ad2f"/><rect x="11" y="10" width="44" height="44" fill="#e5c840"/><path d="M12 7h44v36L45 53H12z" fill="#f6df66"/><path d="M56 43H45v10z" fill="#cdb03a"/><path d="M19 18h28M19 26h24M19 34h17" stroke="#5a4c12" stroke-width="2.5" stroke-linecap="round"/></svg>',
  escrever: '<svg viewBox="0 0 64 64"><path d="M10 46c8-26 14-34 18-32s-6 26-2 28 8-16 12-16-2 14 2 16 6-4 14-6" fill="none" stroke="#f1ece0" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 56h48" stroke="#f1ece0" stroke-width="2" opacity=".45"/></svg>',
  fio: '<svg viewBox="0 0 64 64"><circle cx="30" cy="34" r="21" fill="#b3201a"/><g fill="none" stroke="#7a100c" stroke-width="2.2" opacity=".85"><path d="M12 24q18-12 36 4M9 34q20-14 42 2M12 45q18-14 36-2M20 15q-8 20 4 39M31 13q-8 22 4 42M42 17q-6 18 2 32"/></g><path d="M46 47q10 2 8 9t-14 3" fill="none" stroke="#b3201a" stroke-width="3" stroke-linecap="round"/></svg>',
  apontar: '<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="22" fill="none" stroke="#e0472f" stroke-width="4" stroke-dasharray="104 34"/><circle cx="32" cy="32" r="11" fill="none" stroke="#e0472f" stroke-width="3" opacity=".7"/><circle cx="32" cy="32" r="4" fill="#e0472f"/></svg>',
};
