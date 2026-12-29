/* global Folder, JournalEntry */
/**
 * Mesa do Quadro Mental — onde as investigações moram.
 *
 * Cada investigação é um diário na pasta "Quadros Mentais", com o estado em
 * `flags.<sistema>.mesa`. O servidor manda todo documento do mundo para todos os
 * clientes, com ou sem permissão; por isso o que está oculto NÃO fica no diário: vai para
 * o cofre, um arquivo por investigação com nome sorteado, numa pasta que o jogador não
 * consegue listar. O que é visível só para alguns sai do cofre pelo socket, direto para
 * quem pode ver. Quem escreve é sempre um mestre, em fila.
 */
import { SYSTEM_ID } from "../config.mjs";
import { estaAtiva, participaDe } from "../cena/investigacao-ativa.mjs";
import { souOMestre } from "../ui/janelas.mjs";
import { registrarAcaoDeMestre, registrarAcaoDeTodos, paraUsuarios, soAoMestre } from "../ui/socket.mjs";
import { aplicar, diferencas, juntar, privadasDe, sanearMudanca, separar } from "./regras.mjs";

const L = (chave) => game.i18n.localize(`OP2.Mesa.${chave}`);
const CAMINHO = `flags.${SYSTEM_ID}.mesa`;
const LADO_MAXIMO = 1600;
const raiz = () => `worlds/${game.world.id}/mesa`;
const seletor = () => foundry.applications.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
const avisar = (mesaId) => Hooks.callAll("op2.mesa", mesaId);

const publicoDe = (doc) => doc?.flags?.[SYSTEM_ID]?.mesa ?? null;
export const ehMesa = (doc) => Boolean(publicoDe(doc));

/* -- Arquivos ---------------------------------------------------------- */

let pastas = null;
/** Cria as pastas da mesa uma vez por sessão ("já existe" é o caso normal). */
function garantirPastas() {
  pastas ??= (async () => {
    for (const p of [raiz(), `${raiz()}/cofre`]) {
      try { await seletor().createDirectory("data", p); } catch { /* já existe */ }
    }
  })();
  return pastas;
}

async function subir(pasta, arquivo) {
  await garantirPastas();
  const r = await seletor().upload("data", pasta, arquivo, {}, { notify: false });
  if (!r?.path) throw new Error(game.i18n.localize("OP2.Extras.RecusadoPeloServidor"));
  return r.path;
}

/** Abre a imagem. SVG não passa pelo `createImageBitmap`: vai pelo `<img>`, em 512 px se não disser o tamanho. */
async function abrirImagem(blob) {
  try { return await createImageBitmap(blob); } catch { /* svg, ou nem é imagem */ }
  const url = URL.createObjectURL(blob);
  try {
    const img = Object.assign(new Image(), { src: url });
    await img.decode();
    if (!img.naturalWidth) Object.assign(img, { width: 512, height: 512 });
    return img;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
}

/** Imagem de até 1600 px, em webp (mantém a transparência). Volta também se tem fundo vazado. */
export async function reduzirImagem(blob, lado = LADO_MAXIMO) {
  const img = await abrirImagem(blob);
  const e = Math.min(1, lado / Math.max(img.width, img.height));
  const tela = Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(img.width * e)), height: Math.max(1, Math.round(img.height * e)) });
  const c = tela.getContext("2d", { willReadFrequently: true });
  c.drawImage(img, 0, 0, tela.width, tela.height);
  const canto = [[0, 0], [tela.width - 1, 0], [0, tela.height - 1], [tela.width - 1, tela.height - 1]];
  const vazado = canto.filter(([x, y]) => c.getImageData(x, y, 1, 1).data[3] < 40).length >= 3;
  const saida = await new Promise((r) => { tela.toBlob(r, "image/webp", 0.86); });
  return { blob: saida, proporcao: tela.height / tela.width, vazado };
}

const nomeSorteado = () => `${foundry.utils.randomID(20)}.webp`;

/** Objeto recortado (sem fundo) vira foto de evidência: posto sobre um pano claro, com sombra. */
async function fotografarObjeto(blob) {
  const img = await abrirImagem(blob);
  const tela = Object.assign(document.createElement("canvas"), { width: 560, height: 520 });
  const c = tela.getContext("2d");
  const pano = c.createRadialGradient(280, 220, 40, 280, 260, 400);
  pano.addColorStop(0, "#cfc8b8");
  pano.addColorStop(1, "#6d6557");
  c.fillStyle = pano;
  c.fillRect(0, 0, tela.width, tela.height);
  const e = Math.min(400 / img.width, 380 / img.height);
  const [w, h] = [img.width * e, img.height * e];
  Object.assign(c, { shadowColor: "rgb(0 0 0 / 60%)", shadowBlur: 26, shadowOffsetX: 8, shadowOffsetY: 16, imageSmoothingQuality: "high" });
  c.drawImage(img, (tela.width - w) / 2, (tela.height - h) / 2, w, h);
  const saida = await new Promise((r) => { tela.toBlob(r, "image/webp", 0.86); });
  return { blob: saida, proporcao: tela.height / tela.width, vazado: false };
}

/** Cópia com nome sorteado: "as012-krampus.webp" no endereço da imagem já seria a resposta. */
export async function copiarImagem(src, lado, { fotografar = false } = {}) {
  const resposta = await fetch(/^https?:/i.test(src) ? src : foundry.utils.getRoute(src));
  if (!resposta.ok) throw new Error(`${resposta.status} ${src}`);
  const original = await resposta.blob();
  const reduzida = await reduzirImagem(original, lado);
  const { blob, proporcao, vazado } = fotografar && reduzida.vazado ? await fotografarObjeto(original) : reduzida;
  return { img: await subir(raiz(), new File([blob], nomeSorteado(), { type: "image/webp" })), proporcao, vazado };
}

/** Áudio que o mestre soltou na mesa: sobe com nome sorteado, pela mesma razão da imagem. */
export const guardarAudio = (arquivo) => subir(raiz(), new File([arquivo], `${foundry.utils.randomID(20)}.${arquivo.name.split(".").pop().toLowerCase()}`, { type: arquivo.type }));

/* -- Cofre (só no cliente do mestre) ------------------------------------ */

/** @type {Map<string, {arquivo: string|null, dados: object}>} */
const cofres = new Map();
let abrindo = null;

/** Lê todos os cofres uma vez. Um cofre ilegível fica de fora e trava a gravação daquela mesa. */
export function abrirCofres() {
  if (!game.user.isGM) return Promise.resolve();
  abrindo ??= (async () => {
    await garantirPastas();
    const { files } = await seletor().browse("data", `${raiz()}/cofre`);
    await Promise.all(files.map(async (caminho) => {
      const nome = decodeURIComponent(caminho).split("/").pop();
      const id = nome.split("-")[0];
      if (!game.journal.has(id)) return;
      try {
        const r = await fetch(foundry.utils.getRoute(caminho), { cache: "no-store" });
        cofres.set(id, { arquivo: nome, dados: await r.json() });
      } catch (erro) {
        console.error(`${SYSTEM_ID} | cofre da mesa ${id}`, erro);
        cofres.set(id, { arquivo: nome, dados: null });
      }
    }));
  })().catch((erro) => { abrindo = null; throw erro; });
  return abrindo;
}

async function gravarCofre(id, dados) {
  const arquivo = cofres.get(id)?.arquivo ?? `${id}-${foundry.utils.randomID(24)}.json`;
  cofres.set(id, { arquivo, dados });
  await subir(`${raiz()}/cofre`, new File([JSON.stringify(dados)], arquivo, { type: "application/json" }));
  paraUsuarios(game.users.filter((u) => u.active && u.isGM && u.id !== game.user.id).map((u) => u.id), "mesaCofre", { id, arquivo, dados });
}

/* -- Leitura ------------------------------------------------------------ */

/** O que o mestre me mandou só para mim, por mesa. */
const privadas = new Map();

/** O estado que este usuário enxerga. */
export function estadoDa(id) {
  const publico = publicoDe(game.journal.get(id));
  if (!publico) return null;
  return juntar(publico, game.user.isGM ? cofres.get(id)?.dados ?? {} : publico.aberta ? privadas.get(id) ?? {} : {});
}

/** As cenas de investigação ligadas a este quadro. */
export const investigacoesDa = (id) => game.actors.filter((a) => a.type === "investigacao" && a.getFlag(SYSTEM_ID, "quadro")?.mesa === id);

/**
 * Este usuário entra neste quadro? Só pela cena: ela está em jogo e o personagem dele participa,
 * a mesma régua do painel de investigação. Quadro sem cena ligada é só do mestre.
 */
export const participa = (id, usuario = game.user) => usuario.isGM
  || investigacoesDa(id).some((cena) => estaAtiva(cena) && participaDe(cena, usuario));

/** Os jogadores que abrem este quadro agora (para o mestre saber quem está vendo). */
export const quemVe = (id) => (publicoDe(game.journal.get(id))?.aberta ? game.users.filter((u) => !u.isGM && participa(id, u)) : []);

/** As investigações que este usuário pode abrir; as encerradas por último. */
export function mesasVisiveis() {
  return game.journal.filter(ehMesa)
    .map((doc) => ({ id: doc.id, ordem: doc.sort, ...estadoDa(doc.id) }))
    .filter((m) => game.user.isGM || (m.aberta && participa(m.id)))
    .sort((a, b) => a.arquivada - b.arquivada || b.aberta - a.aberta || a.ordem - b.ordem || a.nome.localeCompare(b.nome));
}

/** Em qual mesa cai o que vem de fora dela (página destacada, rosto do mapa): a última aberta. */
export function mesaAtual() {
  const lista = mesasVisiveis().filter((m) => !m.arquivada);
  return lista.find((m) => m.id === game.settings.get(SYSTEM_ID, "mesaAtual")) ?? lista[0] ?? null;
}
export const lembrarMesa = (id) => game.settings.set(SYSTEM_ID, "mesaAtual", id);

/* -- Escrita ------------------------------------------------------------ */

const filas = new Map();
function naFila(id, fazer) {
  const vez = (filas.get(id) ?? Promise.resolve()).then(fazer);
  filas.set(id, vez.catch(() => {}));
  return vez;
}

const ultimas = new Map();
function mandarPrivadas(id, estado, usuarios = game.users.filter((u) => u.active && !u.isGM), forcar = false) {
  for (const u of usuarios.filter((x) => participa(id, x))) {
    const dados = privadasDe(estado, u.id);
    const texto = JSON.stringify(dados);
    const chave = `${id}.${u.id}`;
    if (!forcar && (ultimas.get(chave) ?? '{"evidencias":{},"fios":{},"tracos":{}}') === texto) continue;
    ultimas.set(chave, texto);
    paraUsuarios([u.id], "mesaPrivadas", { id, dados });
  }
}

/** Grava o estado novo, separando o público do cofre. Nada some se uma das duas gravações falhar. */
async function gravarEstado(doc, depois) {
  const antes = cofres.get(doc.id)?.dados ?? {};
  const { publico, cofre } = separar(depois);
  const mudancas = diferencas(publicoDe(doc), publico, CAMINHO);
  const nome = publico.nome || L("EmPreparacao");
  if (doc.name !== nome) mudancas.name = nome;
  const guardar = JSON.stringify(antes) === JSON.stringify(cofre) ? null : () => gravarCofre(doc.id, cofre);
  const publicar = foundry.utils.isEmpty(mudancas) ? null : () => doc.update(mudancas);
  const saiDoCofre = ["evidencias", "fios", "tracos"].some((c) => Object.keys(antes[c] ?? {}).some((k) => !(k in cofre[c])));
  for (const passo of saiDoCofre ? [publicar, guardar] : [guardar, publicar]) await passo?.();
  mandarPrivadas(doc.id, depois);
  avisar(doc.id);
}

/** Uma mudança de cada vez, sobre o estado inteiro (público e cofre). Só no mestre. */
export function comEstado(id, mudar) {
  return naFila(id, async () => {
    await abrirCofres();
    const doc = game.journal.get(id);
    if (!ehMesa(doc)) return null;
    if (cofres.get(id)?.dados === null) return void ui.notifications.error(L("CofreIlegivel"));
    const depois = mudar(estadoDa(id));
    if (depois) await gravarEstado(doc, depois);
    return depois;
  });
}

/** Aplica as mudanças pedidas por um usuário. Só roda no mestre. */
function executar({ id, mudancas, de }) {
  const usuario = game.users.get(de);
  if (!usuario || !participa(id, usuario)) return null;
  return comEstado(id, (estado) => {
    let atual = estado;
    for (const m of mudancas.slice(0, 200)) {
      const limpa = sanearMudanca(m, atual, { mestre: usuario.isGM, usuario: usuario.id });
      if (limpa) atual = aplicar(atual, [limpa]);
    }
    return atual === estado ? null : atual;
  });
}

/** Pede mudanças: `[{col, id, dados}]`, `dados: null` apaga. */
export const mudar = (id, mudancas) => soAoMestre("mesaMudar", { id, mudancas, de: game.user.id });

/** Põe uma evidência com imagem que veio do computador de quem pediu. */
export async function mandarImagem(id, blob, evidencia) {
  const leitor = new FileReader();
  const dataURL = await new Promise((ok, erro) => { leitor.onload = () => ok(leitor.result); leitor.onerror = erro; leitor.readAsDataURL(blob); });
  return soAoMestre("mesaImagem", { id, dataURL, evidencia, de: game.user.id });
}

export async function criarMesa(nome) {
  const pasta = game.folders.find((f) => f.type === "JournalEntry" && f.getFlag(SYSTEM_ID, "mesas"))
    ?? await Folder.create({ name: L("Pasta"), type: "JournalEntry", flags: { [SYSTEM_ID]: { mesas: true } } });
  const doc = await JournalEntry.create({
    name: L("EmPreparacao"), folder: pasta.id, ownership: { default: 0 },
    flags: { [SYSTEM_ID]: { mesa: separar({ aberta: false }).publico } },
  });
  await definirMesa(doc.id, { nome });
  return doc.id;
}
/** `campos`: nome, aberta, arquivada, tampo, tamanho. */
export const definirMesa = (id, campos) => comEstado(id, (estado) => ({ ...estado, ...campos }));
export async function apagarMesa(id) {
  await abrirCofres();
  // O Foundry não apaga arquivo: o cofre fica vazio.
  if (cofres.get(id)) await gravarCofre(id, {});
  cofres.delete(id);
  await game.journal.get(id)?.delete();
}

export function registrarDados() {
  game.settings.register(SYSTEM_ID, "mesaAtual", { scope: "client", config: false, type: String, default: "" });
  registrarAcaoDeMestre("mesaMudar", executar);
  registrarAcaoDeMestre("mesaImagem", async ({ id, dataURL, evidencia, de }) => {
    if (!/^data:image\/(webp|png|jpeg);base64,/.test(dataURL ?? "") || dataURL.length > 9e6) return;
    // Refaz a imagem aqui: o que não for imagem de verdade não vira arquivo do mundo.
    const { blob } = await reduzirImagem(await (await fetch(dataURL)).blob());
    const img = await subir(raiz(), new File([blob], nomeSorteado(), { type: "image/webp" }));
    await executar({ id, de, mudancas: [{ col: "evidencias", id: evidencia.id, dados: { ...evidencia.dados, img } }] });
  });
  registrarAcaoDeMestre("mesaPedirPrivadas", async ({ de }) => {
    await abrirCofres();
    const usuario = game.users.get(de);
    if (usuario && !usuario.isGM) for (const m of mesasVisiveis()) mandarPrivadas(m.id, m, [usuario], true);
  });
  registrarAcaoDeTodos("mesaPrivadas", ({ id, dados }) => { privadas.set(id, dados); avisar(id); });
  registrarAcaoDeTodos("mesaCofre", ({ id, arquivo, dados }) => { if (game.user.isGM) { cofres.set(id, { arquivo, dados }); avisar(id); } });
  // Entrou ou saiu da investigação, ou ela mudou de quadro: cada tela refaz o que enxerga, e quem
  // acabou de entrar recebe o que é só dele.
  const mudouQuemVe = foundry.utils.debounce(() => {
    avisar(null);
    if (souOMestre()) for (const m of mesasVisiveis()) if (m.aberta) mandarPrivadas(m.id, m, undefined, true);
  }, 200);
  Hooks.on("updateActor", (ator, mudou) => { if (ator.type === "investigacao" && (mudou.system?.participantes || mudou.system?.participantesOcultos || mudou.flags?.[SYSTEM_ID])) mudouQuemVe(); });
  Hooks.on("deleteActor", (ator) => { if (ator.type === "investigacao") mudouQuemVe(); });
  Hooks.on("op2.emJogo", mudouQuemVe);
  Hooks.on("updateUser", (_u, mudou) => { if ("character" in mudou) mudouQuemVe(); });
  Hooks.on("updateJournalEntry", (doc) => { if (ehMesa(doc)) avisar(doc.id); });
  Hooks.on("createJournalEntry", (doc) => { if (ehMesa(doc)) avisar(doc.id); });
  Hooks.on("deleteJournalEntry", (doc) => { if (ehMesa(doc)) avisar(doc.id); });
}

let pedi = false;
/** Antes de abrir a mesa: o mestre lê os cofres; o jogador pede o que é só dele. */
export async function prepararLeitura() {
  if (game.user.isGM) return abrirCofres();
  if (!pedi && game.users.activeGM) { pedi = true; await soAoMestre("mesaPedirPrivadas", { de: game.user.id }); }
  return null;
}
