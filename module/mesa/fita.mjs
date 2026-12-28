/**
 * O toca-fitas do Quadro Mental: o áudio de uma evidência, só para quem aperta o botão.
 *
 * Uma fita por vez. O que está tocando fica aqui, e não no elemento: o papel é refeito
 * quando alguém risca ou renomeia, e a fita não pode voltar ao começo por isso.
 */
import { tocarAqui } from "../cena/leituras.mjs";
import { relogioDaFita } from "./regras.mjs";

const L = (chave, dados) => (dados ? game.i18n.format(`OP2.Mesa.Fita.${chave}`, dados) : game.i18n.localize(`OP2.Mesa.Fita.${chave}`));
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const VOLUME = 0.8;
/** Quanto as teclas de voltar e avançar andam, em segundos. */
const PULO = 10;

/** `{id, som, tocando, onde}`: `som` vazio enquanto o arquivo abre; `onde` vale com a fita parada. */
let fita = null;
let relogio = null;

const tecla = (op, fa, chave) => `<button type="button" class="op2-fita__tecla op2-fita__tecla--${op}" data-action="fita" data-op="${op}" data-tooltip="${esc(L(chave))}" aria-label="${esc(L(chave))}"><i class="fa-solid ${fa}" aria-hidden="true"></i></button>`;

/** O aparelho, com o nome escrito na etiqueta da fita. Cresce com a largura da caixa em que estiver. */
export function desenhoDaFita(id, ev) {
  const etiqueta = ev.titulo || game.i18n.localize("OP2.Mesa.Tipo.fita");
  return `<div class="op2-fita" data-fita="${esc(id)}" data-som="${esc(ev.som)}">
    <div class="op2-fita__porta"><div class="op2-fita__cassete">
      <span class="op2-fita__etiqueta${etiqueta.length > 19 ? " op2-fita__etiqueta--longa" : ""}">${esc(etiqueta)}</span>
      <div class="op2-fita__janela" aria-hidden="true"><i class="op2-fita__carretel"></i><i class="op2-fita__carretel op2-fita__carretel--d"></i></div>
    </div></div>
    <div class="op2-fita__linha"><output class="op2-fita__tempo">0:00</output><input type="range" class="op2-fita__trilho" min="0" max="1000" value="0" aria-label="${esc(L("Posicao"))}"></div>
    <div class="op2-fita__teclas">${tecla("inicio", "fa-backward-step", "Inicio")}${tecla("voltar", "fa-backward", "Voltar")}${tecla("tocar", "fa-play", "Tocar")}${tecla("avancar", "fa-forward", "Avancar")}</div>
  </div>`;
}

/** O botão de ouvir num papel que não é fita (os que já estavam no quadro). */
export const botaoDeSom = (id, som) => `<button type="button" class="op2-ev__som" data-fita="${esc(id)}" data-som="${esc(som)}" data-action="fita" data-op="tocar" data-tooltip="${esc(L("Tocar"))}" aria-label="${esc(L("Tocar"))}"><i class="fa-solid fa-play" aria-hidden="true"></i></button>`;

const duracao = () => (Number.isFinite(fita?.som?.duration) ? fita.som.duration : 0);
const agora = () => (fita?.tocando && Number.isFinite(fita.som?.currentTime) ? fita.som.currentTime : fita?.onde ?? 0);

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
  if (game.settings.get("core", "globalInterfaceVolume") === 0) ui.notifications.info(L("SemVolume"));
  som.addEventListener("end", () => { if (fita === minha) pararFita(); }, { once: true });
  acertarRelogio();
}

function pausar() {
  fita.onde = agora();
  fita.tocando = false;
  if (fita.som?._state === fita.som?.constructor.STATES?.PLAYING) fita.som?.pause();
  else void fita.som?.stop();
  acertarRelogio();
}

/** Leva a fita a um ponto, tocando ou parada. */
async function irPara(segundos) {
  const { som, tocando } = fita;
  if (!som) return;
  const onde = Math.min(Math.max(0, segundos), Math.max(0, duracao() - 0.2));
  if (tocando) pausar();
  fita.onde = onde;
  if (tocando) await continuar(); else pintarFitas();
}

async function continuar() {
  const { som, onde } = fita;
  fita.tocando = true;
  som.pausedTime = undefined; // senão o Foundry somaria o lugar da pausa ao que pedimos
  await som.play({ volume: VOLUME, offset: onde });
  acertarRelogio();
}

/** Tira a fita do aparelho: silêncio, e a próxima começa do início. */
export function pararFita() {
  const antes = fita;
  fita = null;
  if (antes?.tocando) void antes.som?.stop();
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
    return void continuar();
  }
  if (!minha) return;
  void irPara(op === "inicio" ? 0 : agora() + (op === "voltar" ? -PULO : PULO));
}

/** O trilho responde ao soltar: puxar com a fita tocando não vira uma metralhadora de pedaços. */
export function ligarTrilho(raiz) {
  const trilho = raiz.querySelector(".op2-fita__trilho");
  if (!trilho) return;
  const el = trilho.closest("[data-fita]");
  trilho.addEventListener("input", () => { trilho.dataset.puxando = "1"; });
  trilho.addEventListener("change", () => {
    delete trilho.dataset.puxando;
    if (fita?.id === el.dataset.fita && fita.som) void irPara((trilho.value / 1000) * duracao());
    else pintarFitas();
  });
}
