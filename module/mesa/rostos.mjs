/**
 * Rostos: quem os agentes encontraram e ainda não sabem quem é.
 *
 * Na tela do jogador, o token de NPC ou criatura não mostra o nome: mostra "???", ou o
 * nome que o grupo escreveu para aquele rosto. O álbum (setting do mundo) guarda só rostos
 * que algum jogador viu de verdade: o cliente dele avisa quando um token aparece, e o
 * mestre confere antes de guardar que o token não está oculto. A imagem é copiada com um
 * nome sorteado, porque "as012-krampus.webp" no endereço já seria a resposta.
 */
import { SYSTEM_ID } from "../config.mjs";
import { registrarAcaoDeMestre, soAoMestre } from "../ui/socket.mjs";
import { chaveDoRosto } from "./regras.mjs";
import { copiarImagem } from "./dados.mjs";

export const SEM_NOME = "???";
const album = () => game.settings.get(SYSTEM_ID, "rostos") ?? {};
const modo = () => game.settings.get(SYSTEM_ID, "rostosSemNome");

/** NPC único (ficha vinculada) é um rosto só, mesmo que troque de imagem no meio da cena. */
export const chaveDoToken = (doc) => chaveDoRosto(doc.actorId, doc.actorLink ? "" : doc.texture?.src);

/** O token é de alguém que os jogadores não conhecem? (o mestre pode liberar o nome) */
export function semNome(doc) {
  if (!doc || modo() === "nao" || !["npc", "criatura"].includes(doc.actor?.type) || doc.hasPlayerOwner) return false;
  return !album()[chaveDoToken(doc)]?.revelado;
}
/** O que este usuário lê no lugar do nome. */
export function nomeNaTela(doc) {
  return !game.user.isGM && semNome(doc) ? rotuloDoRosto(chaveDoToken(doc)) : doc?.name ?? "";
}
/** O mesmo, para uma ficha: vale o token dela na cena aberta. */
export function nomeDoAtorNaTela(ator) {
  if (game.user.isGM || !ator) return ator?.name ?? "";
  const doc = ator.token ?? canvas?.scene?.tokens.find((t) => t.actorId === ator.id);
  return doc ? nomeNaTela(doc) : ator.name;
}

export const rotuloDoRosto = (chave) => album()[chave]?.rotulo || SEM_NOME;
export const rosto = (chave) => album()[chave] ?? null;
export const rostosDoAlbum = () => Object.entries(album()).map(([chave, r]) => ({ chave, ...r, rotulo: r.rotulo || SEM_NOME, temRotulo: Boolean(r.rotulo) }))
  .sort((a, b) => (b.quando ?? 0) - (a.quando ?? 0));

/** Só o mestre: o nome de verdade de cada rosto do álbum, procurado nas cenas e nas fichas. */
export function nomesDeVerdade() {
  const r = {};
  if (!game.user.isGM) return r;
  for (const ator of game.actors) if (["npc", "criatura"].includes(ator.type)) r[chaveDoToken({ actorId: ator.id, actorLink: ator.prototypeToken.actorLink, texture: ator.prototypeToken.texture })] = ator.name;
  for (const cena of game.scenes) for (const t of cena.tokens) if (t.actor) r[chaveDoToken(t)] = t.name;
  return r;
}

export const rotular = (chave, rotulo) => soAoMestre("rostoRotular", { chave, rotulo });
export const revelar = (chave, nome) => soAoMestre("rostoRevelar", { chave, nome });
export const esquecer = (chave) => soAoMestre("rostoEsquecer", { chave });

/* -- Escrita (no mestre, uma de cada vez) -------------------------------- */

let fila = Promise.resolve();
function mudarAlbum(fazer) {
  fila = fila.then(async () => {
    const atual = foundry.utils.deepClone(album());
    if (await fazer(atual) !== false) await game.settings.set(SYSTEM_ID, "rostos", atual);
  }).catch((erro) => console.error(`${SYSTEM_ID} | rostos`, erro));
  return fila;
}

/** Guarda o rosto de um token que alguém viu. Token oculto não entra, venha o pedido de quem vier. */
export function guardarRosto(doc) {
  if (!doc || doc.hidden || doc.isSecret || !["npc", "criatura"].includes(doc.actor?.type) || doc.hasPlayerOwner) return null;
  const chave = chaveDoToken(doc);
  return mudarAlbum(async (a) => {
    if (a[chave]?.img) return false;
    // Token em vídeo (ou arquivo que sumiu) não vira retrato: entra com a silhueta.
    const { img } = await copiarImagem(doc.texture.src, 640).catch(() => ({ img: "icons/svg/mystery-man.svg" }));
    a[chave] = { rotulo: "", ...(a[chave] ?? {}), img, quando: Date.now() };
    return true;
  });
}

/* -- No mapa -------------------------------------------------------------- */

const avisados = new Set();
/** O jogador avisa o mestre dos rostos que estão à vista dele agora. */
function relatarVistos() {
  if (game.user.isGM || !canvas?.ready || modo() === "nao" || !game.users.activeGM) return;
  for (const t of canvas.tokens.placeables) {
    if (!t.visible || t.document.hidden || t.document.isSecret || !semNome(t.document)) continue;
    const chave = chaveDoToken(t.document);
    if (avisados.has(chave) || rosto(chave)?.img) continue;
    avisados.add(chave);
    void soAoMestre("rostoVisto", { cena: canvas.scene.id, token: t.document.id });
  }
}

/** Troca, num pedaço da tela do jogador, o nome de quem ele ainda não conhece. */
export function mascararTexto(elemento) {
  if (game.user.isGM || !elemento || modo() === "nao") return;
  const nomes = new Map();
  for (const t of canvas?.scene?.tokens ?? []) {
    if (!semNome(t)) continue;
    for (const n of [t.name, t.actor?.name]) if (n?.trim().length > 2) nomes.set(n.trim(), nomeNaTela(t));
  }
  if (!nomes.size) return;
  const lista = [...nomes.keys()].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const regra = new RegExp(`(?<![\\p{L}\\d])(${lista.join("|")})(?![\\p{L}\\d])`, "gu");
  const anda = document.createTreeWalker(elemento, NodeFilter.SHOW_TEXT);
  while (anda.nextNode()) {
    const texto = anda.currentNode.data;
    const novo = texto.replace(regra, (n) => nomes.get(n));
    if (novo !== texto) anda.currentNode.data = novo;
  }
}

function repintar() {
  avisados.clear();
  for (const t of canvas?.tokens?.placeables ?? []) t.renderFlags?.set({ refreshNameplate: true, refreshState: true });
  ui.combat?.render();
  Hooks.callAll("op2.mesa", null);
}

const comoClasse = (Base) => class extends Base {
  get #mascarado() { return !game.user.isGM && semNome(this.document); }

  _refreshNameplate() {
    super._refreshNameplate();
    if (this.#mascarado) this.nameplate.text = nomeNaTela(this.document);
  }

  _refreshState() {
    super._refreshState();
    if (!this.#mascarado || this.document.isSecret) return;
    this.nameplate.visible = modo() === "sempre" || this.hover || this.layer.highlightObjects;
  }

  // Sem permissão na ficha, o duplo clique não fazia nada: agora pergunta "quem é?".
  _canView(usuario, evento) {
    if (this.#mascarado && this.layer.active && !this.actor.testUserPermission(usuario, "LIMITED")) return true;
    return super._canView(usuario, evento);
  }

  _onClickLeft2(evento) {
    if (!this.#mascarado || this.actor.testUserPermission(game.user, "LIMITED")) return super._onClickLeft2(evento);
    evento.stopPropagation();
    const chave = chaveDoToken(this.document);
    if (!rosto(chave)?.img) void soAoMestre("rostoVisto", { cena: canvas.scene.id, token: this.document.id });
    return void import("./quem-e.mjs").then((m) => m.quemE(chave, this.document.texture.src));
  }
};

export function registrarRostos() {
  game.settings.register(SYSTEM_ID, "rostos", { scope: "world", config: false, type: Object, default: {}, onChange: repintar });
  game.settings.register(SYSTEM_ID, "rostosSemNome", {
    name: "OP2.Rostos.Config", hint: "OP2.Rostos.ConfigDica", scope: "world", config: true, type: String, default: "sempre",
    choices: { sempre: "OP2.Rostos.Sempre", passar: "OP2.Rostos.Passar", nao: "OP2.Rostos.Nao" }, onChange: repintar,
  });
  CONFIG.Token.objectClass = comoClasse(CONFIG.Token.objectClass);

  registrarAcaoDeMestre("rostoVisto", ({ cena, token }) => guardarRosto(game.scenes.get(cena)?.tokens.get(token)));
  registrarAcaoDeMestre("rostoRotular", ({ chave, rotulo }) => mudarAlbum((a) => {
    if (a[chave]?.revelado) return false;
    a[chave] = { ...(a[chave] ?? {}), rotulo: String(rotulo ?? "").trim().slice(0, 60) };
    return true;
  }));
  registrarAcaoDeMestre("rostoRevelar", ({ chave, nome }) => {
    if (!game.user.isGM) return null;
    return mudarAlbum((a) => { a[chave] = { ...(a[chave] ?? {}), revelado: Boolean(nome), rotulo: nome || "" }; });
  });
  registrarAcaoDeMestre("rostoEsquecer", ({ chave }) => mudarAlbum((a) => { delete a[chave]; }));

  const relatar = foundry.utils.debounce(relatarVistos, 1200);
  for (const gancho of ["canvasReady", "sightRefresh", "updateToken", "createToken"]) Hooks.on(gancho, relatar);

  // O que alguém digitou fica como foi digitado (o palpite do jogador é dele); só o nome de quem fala muda.
  Hooks.on("renderChatMessageHTML", (m, html) => mascararTexto(m.isRoll || !m.style ? html : html.querySelector(".message-header")));
  Hooks.on("renderCombatTracker", (_a, html) => mascararTexto(html instanceof HTMLElement ? html : html?.[0]));
  Hooks.on("renderApplicationV2", (app, html) => { if (html?.classList?.contains("op2") && !app.semMascara) mascararTexto(html); });

  // O mestre libera (ou esconde de novo) o nome no menu do token, ao lado do "ocultar".
  Hooks.on("renderTokenHUD", (hud, html) => {
    const doc = hud.object?.document;
    if (!game.user.isGM || modo() === "nao" || !["npc", "criatura"].includes(doc?.actor?.type) || doc.hasPlayerOwner) return;
    const oculto = semNome(doc);
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = `control-icon${oculto ? "" : " active"}`;
    botao.dataset.tooltip = game.i18n.localize(oculto ? "OP2.Rostos.Revelar" : "OP2.Rostos.Esconder");
    botao.innerHTML = '<i class="fa-solid fa-id-badge" inert></i>';
    botao.addEventListener("click", async (e) => {
      e.preventDefault(); e.stopPropagation();
      await revelar(chaveDoToken(doc), oculto ? doc.name : "");
      hud.render();
    });
    html.querySelector(".col.right")?.append(botao);
  });
}
