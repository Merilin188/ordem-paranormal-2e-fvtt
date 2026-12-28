/**
 * Conectar uma investigação (o painel que conduz a cena) ao Quadro Mental do grupo: os
 * pontos que os jogadores veem viram papéis na mesa e cada informação descoberta vira um
 * post-it, com um fio até o ponto dela.
 *
 * Quem leva é sempre o mestre que automatiza, a partir do que está gravado nos documentos:
 * nenhuma ação precisa saber do quadro, e quem chega depois recebe o atraso no `ready`.
 */
import { FERRAMENTAS_POI, SYSTEM_ID } from "../config.mjs";
import { textoPuroDaLinha } from "../cena/texto-linha.mjs";
import { linhaDoPonto, pecasDaFerramenta } from "../cena/ferramentas.mjs";
import { fotosParaOQuadro } from "../cena/transicoes.mjs";
import { souOMestre } from "../ui/janelas.mjs";
import { paraTodos, registrarAcaoDeTodos } from "../ui/socket.mjs";
import { comEstado, copiarImagem, criarMesa, definirMesa, estadoDa, lembrarMesa, mesaAtual, mesasVisiveis, prepararLeitura } from "./dados.mjs";
import { deveriaTer, fotoDaPista, idDaPista, sincronizar, somDaPista, temNovidade } from "./ligacao-regras.mjs";

const L = (chave, dados) => (dados ? game.i18n.format(`OP2.Mesa.Ligacao.${chave}`, dados) : game.i18n.localize(`OP2.Mesa.Ligacao.${chave}`));
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const ESPERA_MS = 500;

/** O quadro a que esta investigação está ligada: `{id, nome}`, ou null (também se ele foi apagado). */
export function quadroDe(investigacao) {
  const id = investigacao?.getFlag(SYSTEM_ID, "quadro")?.mesa;
  const estado = id ? estadoDa(id) : null;
  return estado ? { id, nome: estado.nome || game.i18n.localize("OP2.Mesa.EmPreparacao") } : null;
}
const postosDe = (investigacao) => new Map(investigacao.getFlag(SYSTEM_ID, "quadro")?.postos ?? []);
const gravar = (investigacao, mesa, postos) => investigacao.update({ [`flags.${SYSTEM_ID}.quadro`]: { mesa, postos: [...postos] } });

/** Sem marcação nem atalho do Foundry (`@UUID[…]{nome}` vira o nome): o papel mostra texto corrido. */
const textoCorrido = (html) => textoPuroDaLinha(html).replace(/@\w+\[[^\]]*\]\{([^}]*)\}/g, "$1").replace(/@\w+\[[^\]]*\]/g, "").trim();
/** Ícone do sistema ou do Foundry não é a imagem do ponto. */
const imagemPropria = (img) => (/^(icons\/|systems\/)/.test(img ?? "") ? "" : img ?? "");

/** O que uma ferramenta revelou, como papel: o texto vira post-it; a foto, polaroid; o áudio, toca-fitas. */
function daFerramenta(poi, id) {
  const { ferramenta, texto, imagem = "", audio = "", contadaPor } = linhaDoPonto(poi.system, id);
  const nome = game.i18n.localize(`OP2.POI.Ferramenta.${ferramenta}`);
  return { id, titulo: nome, texto: texto && !imagem && !audio ? `${nome}: ${textoCorrido(texto)}` : "", img: imagem, som: audio, contadaPor };
}

function reunir(investigacao) {
  const { pois = [], poisOcultos = [] } = investigacao.system;
  const agentes = game.actors.filter((a) => a.type === "personagem").map((a) => ({
    id: a.id, nome: a.name, reveladas: a.system.estado?.infosReveladas ?? new Set(),
    usuarios: game.users.filter((u) => !u.isGM && a.testUserPermission(u, "OWNER"))
      .sort((x, y) => (y.character?.id === a.id) - (x.character?.id === a.id)).map((u) => u.id),
  })).filter((a) => a.reveladas.size || a.usuarios.length);
  const pontos = pois.map((uuid) => fromUuidSync(uuid)).filter((p) => p?.type === "ponto-interesse" && p.system?.informacoes).map((p) => ({
    id: p.id, uuid: p.uuid, nome: p.name, img: imagemPropria(p.img), texto: textoCorrido(p.system.descricaoBasica), oculto: poisOcultos.includes(p.uuid),
    fotos: fotosParaOQuadro(p).filter((f) => f.img !== p.img),
    infos: [
      ...p.system.informacoes.flatMap((i) => {
        const deQuem = { pista: i.id, aberta: i.aberta, contadaPor: i.contadaPor ?? [] };
        return [
          { ...deQuem, id: i.id, texto: textoCorrido(i.texto) },
          ...(i.imagem ? [{ ...deQuem, id: fotoDaPista(i.id), texto: "", img: i.imagem }] : []),
          ...(i.audio ? [{ ...deQuem, id: somDaPista(i.id), texto: "", som: i.audio }] : []),
        ];
      }),
      ...FERRAMENTAS_POI.flatMap((f) => pecasDaFerramenta(p.system, f).map(({ id }) => daFerramenta(p, id))),
    ],
  }));
  return deveriaTer({ pontos, agentes });
}

async function atualizar(investigacao, esquecer) {
  const quadro = quadroDe(investigacao);
  if (!quadro) return;
  const lista = reunir(investigacao);
  const postos = postosDe(investigacao);
  if (!temNovidade(lista, postos, esquecer)) return;
  const imagens = {};
  for (const e of lista) {
    if (!e.img || e.esconder || postos.has(e.id)) continue;
    try { imagens[e.id] = await copiarImagem(e.img); } catch (erro) { console.warn(`${SYSTEM_ID} | imagem do ponto "${e.titulo}"`, erro); }
  }
  let depois = null;
  await comEstado(quadro.id, (estado) => {
    depois = sincronizar(estado, lista, postos, { esquecer, imagens, mestre: game.user.id });
    return depois.estado;
  });
  if (depois) await gravar(investigacao, quadro.id, depois.postos);
}

let espera = null;
let fila = Promise.resolve();
const paraEsquecer = new Set();
/** Junta as mudanças que chegam juntas (a mesma descoberta mexe na ficha e no ponto). */
function agendar(ids = []) {
  for (const id of ids) paraEsquecer.add(id);
  clearTimeout(espera);
  espera = setTimeout(() => {
    const esquecer = [...paraEsquecer];
    paraEsquecer.clear();
    if (!souOMestre()) return;
    fila = fila.then(async () => {
      for (const inv of game.actors.filter((a) => a.type === "investigacao" && quadroDe(a))) await atualizar(inv, esquecer);
    }).catch((erro) => console.error(`${SYSTEM_ID} | Quadro Mental`, erro));
  }, ESPERA_MS);
}

/**
 * O mestre desfez descobertas (limpar uma pista, resetar a cena): os post-its delas saem,
 * se mais ninguém souber. Encerrar a cena NÃO passa por aqui: o que o grupo descobriu fica.
 * @param {{uuid: string, infos: string[]}[]} pistas
 */
export function tirarDoQuadro(pistas) {
  const ids = pistas.flatMap(({ uuid, infos }) => infos.flatMap((infoId) => [infoId, fotoDaPista(infoId), somDaPista(infoId)].map((id) => idDaPista(uuid.split(".").pop(), id))));
  if (!ids.length) return;
  paraTodos("quadroEsquecer", { ids });
  agendar(ids);
}

/* -- Conectar e desconectar -------------------------------------------- */

const NOVO = "novo";

async function conectar(investigacao) {
  const quadros = mesasVisiveis().filter((m) => !m.arquivada);
  const atual = mesaAtual()?.id;
  const escolha = await foundry.applications.api.DialogV2.prompt({
    window: { title: L("Conectar"), icon: "fa-solid fa-link" }, classes: ["op2", "op2-dlg"], position: { width: 460 },
    content: `<p>${esc(L("Explica", { nome: investigacao.name }))}</p>
      <label class="op2-campo"><span>${esc(L("Qual"))}</span><select name="mesa">
        ${quadros.map((m) => `<option value="${m.id}" ${m.id === atual ? "selected" : ""}>${esc(m.nome)}</option>`).join("")}
        <option value="${NOVO}">${esc(L("Novo", { nome: investigacao.name }))}</option></select></label>
      <label class="op2-campo op2-campo--inline"><input type="checkbox" name="aberta" checked><span>${esc(L("Aberto"))}</span></label>`,
    ok: { label: L("Conectar"), icon: "fa-solid fa-link", callback: (_e, botao) => ({ mesa: botao.form.elements.mesa.value, aberta: botao.form.elements.aberta.checked }) },
    rejectClose: false,
  });
  if (!escolha) return;
  const mesa = escolha.mesa === NOVO ? await criarMesa(investigacao.name) : escolha.mesa;
  if (escolha.aberta) await definirMesa(mesa, { aberta: true });
  await lembrarMesa(mesa);
  await gravar(investigacao, mesa, []);
  agendar();
  ui.notifications.info(L("Pronto", { nome: estadoDa(mesa)?.nome ?? "" }));
}

/** O botão do painel: conecta, ou mostra o que dá para fazer com a conexão. */
export async function abrirLigacao(investigacao) {
  if (!game.user.isGM || !investigacao) return;
  await prepararLeitura();
  const quadro = quadroDe(investigacao);
  if (!quadro) return void await conectar(investigacao);
  const op = await foundry.applications.api.DialogV2.wait({
    window: { title: L("Conectado"), icon: "fa-solid fa-link" }, classes: ["op2", "op2-dlg"], position: { width: 460 },
    content: `<p>${esc(L("Situacao", { nome: investigacao.name, quadro: quadro.nome }))}</p><p class="op2-ajuda">${esc(L("SituacaoDica"))}</p>`,
    buttons: [
      { action: "abrir", label: L("Abrir"), icon: "fa-solid fa-thumbtack", default: true },
      { action: "repor", label: L("Repor"), icon: "fa-solid fa-rotate-right" },
      { action: "sair", label: L("Desconectar"), icon: "fa-solid fa-link-slash" },
    ], rejectClose: false,
  });
  if (op === "abrir") return void (await import("./mesa-app.mjs")).abrirMesa(quadro.id);
  if (op === "sair") return void await investigacao.unsetFlag(SYSTEM_ID, "quadro");
  if (op === "repor") {
    const evs = estadoDa(quadro.id).evidencias;
    await gravar(investigacao, quadro.id, [...postosDe(investigacao)].filter(([id]) => evs[id]));
    agendar();
  }
}

export function registrarLigacao() {
  registrarAcaoDeTodos("quadroEsquecer", ({ ids }) => agendar(ids));
  Hooks.on("updateActor", (ator, mudou) => {
    if (ator.type === "investigacao" ? mudou.system?.pois || mudou.system?.poisOcultos || mudou.flags?.[SYSTEM_ID]?.quadro
      : ator.type === "personagem" && mudou.system?.estado?.infosReveladas) agendar();
  });
  Hooks.on("updateItem", (item) => { if (item.type === "ponto-interesse") agendar(); });
  Hooks.once("ready", () => agendar());
}
