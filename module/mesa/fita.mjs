/**
 * O toca-fitas do Quadro Mental: o áudio de uma evidência, só para quem aperta o botão.
 *
 * Uma fita por vez. O que está tocando fica aqui, e não no elemento: o papel é refeito
 * quando alguém risca ou renomeia, e a fita não pode voltar ao começo por isso.
 */
import { tocarAqui } from "../cena/leituras.mjs";
import { SYSTEM_ID } from "../config.mjs";
import { ganhoDaFita, relogioDaFita, volumeDaFita } from "./regras.mjs";

const L = (chave, dados) => (dados ? game.i18n.format(`OP2.Mesa.Fita.${chave}`, dados) : game.i18n.localize(`OP2.Mesa.Fita.${chave}`));
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
/** Onde o controle de volume nasce. Ele é de cada computador e vale para todas as fitas. */
const VOLUME = 85;
/** Quanto as teclas de voltar e avançar andam, em segundos. */
const PULO = 10;

/**
 * `{id, som, tocando, onde, pulou, ocupada, ganho}`: `som` vazio enquanto o arquivo abre; `onde` vale com a fita
 * parada ou a caminho de outro ponto (`pulou`). A tela muda isto na hora; `obedecer()` leva o som até lá.
 */
let fita = null;
let relogio = null;

const tecla = (op, fa, chave) => `<button type="button" class="op2-fita__tecla op2-fita__tecla--${op}" data-action="fita" data-op="${op}" data-tooltip="${esc(L(chave))}" aria-label="${esc(L(chave))}"><i class="fa-solid ${fa}" aria-hidden="true"></i></button>`;

/** O controle de volume que está na mão agora; fora disso, vale o guardado. */
let mexendo = null;
const controle = () => mexendo ?? game.settings.get(SYSTEM_ID, "fitaVolume");
const volume = () => volumeDaFita(controle()) * (fita?.ganho ?? 1);

/** O aparelho, com o nome escrito na etiqueta da fita. Cresce com a largura da caixa em que estiver. */
export function desenhoDaFita(id, ev) {
  const etiqueta = ev.titulo || game.i18n.localize("OP2.Mesa.Tipo.fita");
  return `<div class="op2-fita" data-fita="${esc(id)}" data-som="${esc(ev.som)}">
    <div class="op2-fita__porta"><div class="op2-fita__cassete">
      <span class="op2-fita__etiqueta${etiqueta.length > 19 ? " op2-fita__etiqueta--longa" : ""}">${esc(etiqueta)}</span>
      <div class="op2-fita__janela" aria-hidden="true"><i class="op2-fita__carretel"></i><i class="op2-fita__carretel op2-fita__carretel--d"></i></div>
    </div>
    <div class="op2-fita__volume" data-tooltip="${esc(L("Volume"))}" data-tooltip-direction="RIGHT"><i class="fa-solid fa-volume-high" aria-hidden="true"></i><input type="range" class="op2-fita__fader" min="0" max="100" value="${controle()}" aria-label="${esc(L("Volume"))}" aria-orientation="vertical"></div></div>
    <div class="op2-fita__linha"><output class="op2-fita__tempo">0:00</output><input type="range" class="op2-fita__trilho" min="0" max="1000" value="0" aria-label="${esc(L("Posicao"))}"></div>
    <div class="op2-fita__teclas">${tecla("inicio", "fa-backward-step", "Inicio")}${tecla("voltar", "fa-backward", "Voltar")}${tecla("tocar", "fa-play", "Tocar")}${tecla("avancar", "fa-forward", "Avancar")}</div>
  </div>`;
}

/** O botão de ouvir num papel que não é fita (os que já estavam no quadro). */
export const botaoDeSom = (id, som) => `<button type="button" class="op2-ev__som" data-fita="${esc(id)}" data-som="${esc(som)}" data-action="fita" data-op="tocar" data-tooltip="${esc(L("Tocar"))}" aria-label="${esc(L("Tocar"))}"><i class="fa-solid fa-play" aria-hidden="true"></i></button>`;

const duracao = () => (Number.isFinite(fita?.som?.duration) ? fita.som.duration : 0);
/**
 * O arquivo longo (mais de 10 min) toca direto do disco, num elemento de áudio. Esse nós comandamos sem passar pelo
 * Foundry: ele não consegue voltar a tocar um que foi pausado, e a fita ficava muda.
 */
const longo = (som) => (som?.buffer ? null : som?.element ?? null);
const agora = () => {
  const t = fita?.tocando && !fita.pulou ? longo(fita.som)?.currentTime ?? fita.som?.currentTime : NaN;
  return Number.isFinite(t) ? t : fita?.onde ?? 0;
};

/** Quanto levantar esta gravação. Arquivo que toca direto do disco (mais de 10 min) fica como é. */
function ganhoDe(som) {
  if (!som.buffer) return 1;
  let pico = 0, soma = 0;
  const canal = som.buffer.getChannelData(0);
  for (const v of canal) { const a = Math.abs(v); if (a > pico) pico = a; soma += v * v; }
  return ganhoDaFita({ pico, media: Math.sqrt(soma / canal.length) });
}

/** Todo controle de volume na tela no mesmo lugar, e o som junto. */
function acertarVolume() {
  const valor = controle();
  for (const fader of document.querySelectorAll(".op2-mesa .op2-fita__fader")) {
    if (Number(fader.value) !== valor) fader.value = valor;
    fader.ariaValueText = L("VolumeValor", { valor });
    fader.parentElement.style.setProperty("--volume", valor / 100);
    fader.previousElementSibling.className = `fa-solid ${valor ? (valor < 45 ? "fa-volume-low" : "fa-volume-high") : "fa-volume-xmark"}`;
  }
  if (fita?.som) fita.som.volume = volume();
}
export function registrarFita() {
  game.settings.register(SYSTEM_ID, "fitaVolume", { scope: "client", config: false, type: Number, default: VOLUME, onChange: acertarVolume });
}

/**
 * Leva o som ao que a fita diz, uma ordem de cada vez. O Foundry ignora em silêncio a ordem de tocar que chega no
 * meio de outra: dois toques seguidos em "avançar" deixavam a fita girando muda.
 */
async function obedecer(minha) {
  if (!minha?.som || minha.ocupada) return;
  minha.ocupada = true;
  const { som } = minha;
  const direto = longo(som);
  const soando = () => (direto ? !direto.paused : som._state === som.constructor.STATES.PLAYING);
  try {
    for (let volta = 0; volta < 40 && fita === minha && (minha.pulou || minha.tocando !== soando()); volta++) {
      if (soando()) (direto ?? som).pause();
      minha.pulou = false;
      if (!minha.tocando) break;
      if (direto) { direto.currentTime = minha.onde; await direto.play(); continue; }
      som.pausedTime = undefined; // senão o Foundry somaria o lugar da pausa ao que pedimos
      await som.play({ volume: volume(), offset: minha.onde });
    }
  } finally { minha.ocupada = false; }
  if (fita !== minha) void som.stop();
  else acertarRelogio();
}

/** Põe na tela o que a fita está fazendo, em todo lugar em que ela aparece (a mesa e o "ver de perto"). */
export function pintarFitas() {
  for (const el of document.querySelectorAll(".op2-mesa [data-fita]")) {
    const minha = fita?.id === el.dataset.fita;
    const toca = Boolean(minha && fita.tocando);
    const total = minha ? duracao() : 0;
    const t = minha ? agora() : 0;
    el.classList.toggle("op2-fita--tocando", Boolean(toca && fita.som));
    const botao = el.matches("button") ? el : el.querySelector("[data-op=tocar]");
    if (botao.ariaPressed !== String(toca)) {
      botao.ariaPressed = String(toca);
      botao.firstElementChild.className = `fa-solid ${toca ? "fa-pause" : "fa-play"}`;
      botao.ariaLabel = botao.dataset.tooltip = L(toca ? "Pausar" : "Tocar");
      if (game.tooltip?.element === botao) game.tooltip.activate(botao); // a dica já aberta também muda
    }
    if (el === botao) continue;
    const tempo = el.querySelector(".op2-fita__tempo");
    const texto = relogioDaFita(t, total);
    if (tempo.textContent !== texto) tempo.textContent = texto;
    const parte = total ? t / total : 0;
    el.style.setProperty("--andou", parte.toFixed(3));
    const trilho = el.querySelector(".op2-fita__trilho");
    if (!trilho.dataset.puxando) trilho.value = Math.round(parte * 1000);
    trilho.ariaValueText = texto;
  }
}

function acertarRelogio() {
  clearInterval(relogio);
  relogio = fita?.tocando ? setInterval(pintarFitas, 250) : null;
  pintarFitas();
}

async function tocar(el) {
  const minha = fita = { id: el.dataset.fita, som: null, tocando: true, onde: 0 };
  acertarRelogio();
  const som = await tocarAqui(el.dataset.som).catch(() => null);
  // Trocou de fita (ou pausou) enquanto o arquivo abria.
  if (fita !== minha || !minha.tocando) { som?.stop(); if (fita === minha) pararFita(); return; }
  if (!som || som.failed) { pararFita(); ui.notifications.warn(L("NaoAbriu")); return; }
  minha.som = som;
  minha.ganho = ganhoDe(som);
  som.volume = volume();
  if (game.settings.get("core", "globalInterfaceVolume") === 0) ui.notifications.info(L("SemVolume"));
  som.addEventListener("end", () => { if (fita === minha) pararFita(); }, { once: true });
  acertarRelogio();
}

function pausar() {
  fita.onde = agora();
  fita.tocando = false;
  acertarRelogio();
  void obedecer(fita);
}

/** Leva a fita a um ponto, tocando ou parada. */
function irPara(segundos) {
  if (!fita.som) return;
  fita.onde = Math.min(Math.max(0, segundos), Math.max(0, duracao() - 0.2));
  fita.pulou = true;
  pintarFitas();
  void obedecer(fita);
}

function continuar() {
  fita.tocando = true;
  fita.pulou = true;
  acertarRelogio();
  void obedecer(fita);
}

/** Tira a fita do aparelho: silêncio, e a próxima começa do início. */
export function pararFita() {
  const antes = fita;
  fita = null;
  if (antes?.tocando || longo(antes?.som)) void antes.som?.stop();
  else if (antes?.som) game.audio.playing.delete(antes.som.id); // pausada, o Foundry não a tira da lista sozinho
  acertarRelogio();
}
export const fitaNoAparelho = () => fita?.id ?? null;

/** Uma tecla do aparelho. */
export function acionarFita(botao) {
  const el = botao.closest("[data-fita]");
  if (!el?.dataset.som) return;
  const minha = fita?.id === el.dataset.fita;
  const { op } = botao.dataset;
  if (op === "tocar") {
    if (!minha) { pararFita(); return void tocar(el); }
    if (fita.tocando) return fita.som ? pausar() : pararFita();
    return continuar();
  }
  if (!minha) return;
  irPara(op === "inicio" ? 0 : agora() + (op === "voltar" ? -PULO : PULO));
}

/** O trilho responde ao soltar: puxar com a fita tocando não vira uma metralhadora de pedaços. */
export function ligarTrilho(raiz) {
  const trilho = raiz.querySelector(".op2-fita__trilho");
  if (!trilho) return;
  const el = trilho.closest("[data-fita]");
  const fader = el.querySelector(".op2-fita__fader");
  // Muda o som enquanto a mão puxa; só guarda quando ela solta.
  fader.addEventListener("input", () => { mexendo = Number(fader.value); acertarVolume(); });
  fader.addEventListener("change", async () => { await game.settings.set(SYSTEM_ID, "fitaVolume", Number(fader.value)); mexendo = null; acertarVolume(); });
  acertarVolume();
  trilho.addEventListener("input", () => { trilho.dataset.puxando = "1"; });
  trilho.addEventListener("change", () => {
    delete trilho.dataset.puxando;
    if (fita?.id === el.dataset.fita && fita.som) irPara((trilho.value / 1000) * duracao());
    else pintarFitas();
  });
}
