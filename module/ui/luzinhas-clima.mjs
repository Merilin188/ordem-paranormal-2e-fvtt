/**
 * O humor das luzinhas durante o confronto com uma criatura em fases (Gamma, p. 32 a 43).
 * Puro: cada tela chega sozinha ao mesmo resultado, a partir da fase da criatura.
 *
 * chegada: as luzes falham duas vezes. galhos (a partir da 2ª rodada): algumas queimam.
 * sombras: manchas escuras passeiam pelas luzes. furia: quase metade estoura e o resto
 * falha sem ritmo. normal depois da fúria: silêncio, e então elas voltam uma a uma.
 *
 * Nada pisca junto mais de uma vez por segundo, e no modo fotossensível nada pisca.
 */

/** queimadas: parte das lâmpadas que morre; clarao: quanto a luz do chão acompanha. */
export const CLIMAS = Object.freeze({
  normal: { queimadas: 0, clarao: 1 },
  chegada: { queimadas: 0, clarao: 1 },
  galhos: { queimadas: 0.1, clarao: 0.9 },
  sombras: { queimadas: 0.1, clarao: 0.5 },
  furia: { queimadas: 0.45, clarao: 0.65 },
});

/** Segundos: queimar todas, trocar de clima, silêncio depois da queda e voltar a brilhar. */
export const TEMPOS = Object.freeze({ queima: 5, troca: 1.2, silencio: 4.5, volta: 5 });

const suave = (x) => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
const entre = (a, b, k) => a + (b - a) * k;
const sorteio = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

/**
 * O clima do confronto. Na fase 1 só com o combate iniciado: antes dele nada pode entregar
 * a luta. Da fase 2 em diante vale sempre, porque ela corre fora do combate (teste
 * estendido e furtividade).
 * @param {{fase?: {n: number, total: number}|null, pv?: number, lutando?: boolean, rodada?: number}} c
 */
export function climaDoConfronto({ fase = null, pv = 1, lutando = false, rodada = 0 } = {}) {
  if (!fase || fase.total < 2) return "normal";
  if (fase.n >= fase.total) return pv <= 0 ? "normal" : "furia";
  if (fase.n > 1) return "sombras";
  if (!lutando) return "normal";
  return rodada >= 2 ? "galhos" : "chegada";
}

/** A sorte de cada lâmpada: as primeiras a queimar são as mesmas em todas as telas. */
export const sina = (l) => sorteio(l.fase * 997 + l.cor);

/** A lâmpada já queimou? `ha`: segundos desde que este clima começou. */
export function queimou(l, { clima, antes = clima, ha = Infinity }) {
  const [era, limite] = [CLIMAS[antes].queimadas, CLIMAS[clima].queimadas];
  const s = sina(l);
  if (s >= limite) return false;
  return s < era || ha >= ((s - era) / (limite - era)) * TEMPOS.queima;
}

/** Duas quedas lentas e juntas, quando ele chega. */
const falha = (ha) => 1 - 0.92 * Math.max(suave(1 - Math.abs(ha - 0.9) / 0.8), suave(1 - Math.abs(ha - 2.9) / 0.8));

/** As manchas de sombra que atravessam a cena (0,04 a 1). */
const sombra = (l, t) => entre(0.04, 1, suave((Math.sin(l.u * 8.2 + t * 0.33) + Math.sin(l.v * 6.4 - t * 0.26 + l.u * 3.9) + 0.45) / 1.1));

/** Mau contato: cada lâmpada sorteia um brilho novo umas duas vezes por segundo. */
function mauContato(l, t) {
  const x = t * 2.2 + l.fase * 50;
  const k = Math.floor(x);
  const valor = entre(sorteio(k + l.fase * 313), sorteio(k + 1 + l.fase * 313), suave((x - k) * 1.6));
  return 0.05 + 0.95 * valor ** 1.6;
}

function noClima(clima, l, t, ha, base) {
  if (clima === "chegada") return base * falha(ha);
  if (clima === "sombras") return base * sombra(l, t);
  return clima === "furia" ? mauContato(l, t) : base;
}

/** Acabou a fúria: tudo se apaga, silêncio, e as luzes voltam uma a uma. */
const renascer = (l, ha, base) => (ha < TEMPOS.silencio
  ? 0.03
  : entre(0.03, base, suave((ha - TEMPOS.silencio - sina(l) * TEMPOS.volta) / 0.9)));

/**
 * O brilho da lâmpada neste momento do confronto; 0 é lâmpada queimada.
 * @param {{u: number, v: number, cor: number, fase: number}} l
 * @param {number} t segundos correndo
 * @param {number} base o brilho do pisca-pisca comum
 * @param {{clima: string, antes?: string, ha?: number}} momento
 */
export function brilhoNoClima(l, t, base, { clima, antes = clima, ha = Infinity }) {
  if (queimou(l, { clima, antes, ha })) return 0;
  const agora = clima === "normal" && antes === "furia" ? renascer(l, ha, base) : noClima(clima, l, t, ha, base);
  if (ha >= TEMPOS.troca || antes === clima) return agora;
  const era = queimou(l, { clima: antes }) ? 0 : noClima(antes, l, t, Infinity, base);
  return entre(era, agora, suave(ha / TEMPOS.troca));
}

/** Sem animação (modo fotossensível): só o nível de cada clima, parado. */
export const brilhoParado = (l, clima) => (queimou(l, { clima }) ? 0 : 0.9 * (clima === "sombras" ? 0.5 : 1));

/** Quanto da luz do chão sobra agora (0 a 1). */
export function claraoNoClima({ clima, antes = clima, ha = Infinity }) {
  const alvo = CLIMAS[clima].clarao;
  if (clima === "normal" && antes === "furia") return ha < TEMPOS.silencio ? 0.1 : entre(0.1, alvo, suave((ha - TEMPOS.silencio) / TEMPOS.volta));
  return clima === "chegada" ? alvo * falha(ha) : entre(CLIMAS[antes].clarao, alvo, suave(ha / TEMPOS.queima));
}
