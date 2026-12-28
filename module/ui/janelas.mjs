/**
 * A mesma pessoa com o jogo aberto em duas janelas (o aplicativo e o navegador, por
 * exemplo). O Foundry entrega tudo às duas, e as duas se acham "o mestre ativo" ou "quem
 * mexeu": sem isto, uma troca na van entregava os itens em dobro e o sangramento doía duas
 * vezes (achado em uso real).
 *
 * As janelas do mesmo usuário se anunciam pelo socket e só a mais antiga viva automatiza.
 * A que fecha se despede; a que some sem se despedir (queda) é esquecida por silêncio.
 */
import { SYSTEM_ID } from "../config.mjs";

const CANAL = `system.${SYSTEM_ID}`;
const BATIDA_MS = 20000;
const SILENCIO_MAX = 2;

const EU = { id: Math.random().toString(36).slice(2), desde: Date.now() };
/** As outras janelas deste usuário: id → {id, desde, silencio}. */
const irmas = new Map();

/** Qual janela automatiza: a mais antiga; no empate, a de menor id. Pura. */
export function janelaQueAge(janelas) {
  return [...janelas].sort((a, b) => a.desde - b.desde || (a.id < b.id ? -1 : 1))[0]?.id ?? null;
}

/** Uma batida: quem ficou calado por batidas demais sai da lista. Pura (devolve a nova lista). */
export function depoisDaBatida(janelas, max = SILENCIO_MAX) {
  return [...janelas].filter((j) => j.silencio < max).map((j) => ({ ...j, silencio: j.silencio + 1 }));
}

/** Esta é a janela do usuário que executa o que só pode acontecer uma vez? */
export const janelaPrincipal = () => !irmas.size || janelaQueAge([EU, ...irmas.values()]) === EU.id;

/** O mestre que automatiza: o designado pelo Foundry e, dele, uma janela só. */
export const souOMestre = () => Boolean(game.users.activeGM) && game.users.activeGM.id === game.user.id && janelaPrincipal();

/** Num gancho de documento: fui eu que mexi (e esta é a janela que responde por isso). */
export const fuiEu = (usuarioId) => usuarioId === game.user.id && janelaPrincipal();

const falar = (tipo) => game.socket.emit(CANAL, { janela: { tipo, usuario: game.user.id, id: EU.id, desde: EU.desde } });

let avisou = false;
function avisar() {
  if (avisou || !game.user.isGM) return;
  avisou = true;
  ui.notifications.warn(game.i18n.format("OP2.Aviso.DuasJanelas", { nome: game.user.name }), { permanent: true });
}

/** Chegou uma mensagem de janela pelo canal do sistema. */
export function receberJanela({ tipo, usuario, id, desde }) {
  if (usuario !== game.user.id || id === EU.id) return;
  if (tipo === "tchau") return void irmas.delete(id);
  irmas.set(id, { id, desde, silencio: 0 });
  if (tipo === "oi") falar("aqui");
  avisar();
}

/** No `ready`: antes disso não há usuário para anunciar. */
export function registrarJanelas() {
  Hooks.once("ready", () => {
    falar("oi");
    window.addEventListener("pagehide", () => falar("tchau"));
    setInterval(() => {
      if (!irmas.size) return;
      const vivas = depoisDaBatida(irmas.values());
      irmas.clear();
      for (const j of vivas) irmas.set(j.id, j);
      falar("oi");
    }, BATIDA_MS);
  });
}
