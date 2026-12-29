/**
 * Conectar uma investigação (o painel que conduz a cena) ao Quadro Mental do grupo: os
 * pontos que o mestre confirma viram papéis na mesa e cada informação descoberta vira um
 * post-it, com um fio até o ponto dela. Foto e áudio chegam antes, com o ponto, ocultos.
 *
 * Nada entra sozinho: a flag `quadro.liberados` guarda os pontos que o mestre confirmou
 * (`pontos-no-quadro.mjs` pergunta quando o grupo chega a um), e só aparecem com a cena em jogo.
 *
 * Quem leva é sempre o mestre que automatiza, a partir do que está gravado nos documentos:
 * nenhuma ação precisa saber do quadro, e quem chega depois recebe o atraso no `ready`.
 */
import { FERRAMENTAS_POI, SYSTEM_ID } from "../config.mjs";
import { textoPuroDaLinha } from "../cena/texto-linha.mjs";
import { linhaDoPonto, pecasDaFerramenta } from "../cena/ferramentas.mjs";
import { fotosParaOQuadro } from "../cena/transicoes.mjs";
import { itensRecebidos } from "../cena/itens-do-ponto.mjs";
import { estaAtiva } from "../cena/investigacao-ativa.mjs";
import { souOMestre } from "../ui/janelas.mjs";
import { paraTodos, registrarAcaoDeTodos } from "../ui/socket.mjs";
import { comEstado, copiarImagem, criarMesa, definirMesa, estadoDa, investigacoesDa, lembrarMesa, mesaAtual, mesasVisiveis, prepararLeitura } from "./dados.mjs";
import { deveriaTer, entraAgora, fotoDaPista, handoutEsperando, idDaFoto, idDaPista, idDoItem, pontoDoPapel, sincronizar, somDaPista, temNovidade } from "./ligacao-regras.mjs";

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
const gravar = (investigacao, dados) => investigacao.update({ [`flags.${SYSTEM_ID}.quadro`]: dados });

/** Os pontos desta cena que o mestre confirmou no quadro (ids). */
export const liberadosDe = (investigacao) => new Set(investigacao?.getFlag(SYSTEM_ID, "quadro")?.liberados ?? []);
export const definirLiberados = (investigacao, ids) => gravar(investigacao, { liberados: [...ids] });
/** O papel pode aparecer? O ponto dele está confirmado, e não oculto no painel, numa cena em jogo deste quadro. */
function reguaDoQuadro(mesa) {
  const pontos = new Set(investigacoesDa(mesa).filter(estaAtiva).flatMap((i) => {
    const ocultos = new Set((i.system.poisOcultos ?? []).map((uuid) => uuid.split(".").pop()));
    return [...liberadosDe(i)].filter((id) => !ocultos.has(id));
  }));
  return (id) => pontos.has(pontoDoPapel(id));
}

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
    itens: itensRecebidos(p),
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
  await prepararLeitura(); // o que está oculto vive no cofre: sem ele, o ponto parece apagado
  const postos = postosDe(investigacao);
  const noQuadro = estadoDa(quadro.id)?.evidencias ?? {};
  // O mestre apagou o ponto da mesa: handout novo dele não chega sozinho.
  const lista = reunir(investigacao).filter((e) => !(handoutEsperando(e) && !postos.has(e.id) && postos.has(e.de) && !noQuadro[e.de]));
  const aVista = reguaDoQuadro(quadro.id);
  if (!temNovidade(lista, postos, esquecer, aVista)) return;
  const imagens = {};
  for (const e of lista) {
    if (!e.img || !entraAgora(e, postos, aVista)) continue;
    try { imagens[e.id] = await copiarImagem(e.img, undefined, { fotografar: e.objeto }); } catch (erro) { console.warn(`${SYSTEM_ID} | imagem do ponto "${e.titulo}"`, erro); }
  }
  let depois = null;
  await comEstado(quadro.id, (estado) => {
    depois = sincronizar(estado, lista, postos, { esquecer, imagens, mestre: game.user.id, aVista });
    return depois.estado;
  });
  if (depois) await gravar(investigacao, { postos: [...depois.postos] });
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
 * `fotos`: transições de cena cuja foto volta a ficar oculta (resetar a cena). `itens`: os
 * que o ponto guarda, cuja foto sai junto (idem).
 * @param {{uuid: string, infos: string[], fotos?: string[], itens?: string[]}[]} pistas
 */
export function tirarDoQuadro(pistas) {
  const ids = pistas.flatMap(({ uuid, infos, fotos = [], itens = [] }) => {
    const poi = uuid.split(".").pop();
    return [...infos.flatMap((infoId) => [infoId, fotoDaPista(infoId), somDaPista(infoId)].map((id) => idDaPista(poi, id))), ...fotos.map((id) => idDaFoto(poi, id)), ...itens.map((item) => idDoItem(poi, item))];
  });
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
  // O que esta cena já tinha deixado nesse quadro volta a obedecer à confirmação.
  const pontos = new Set((investigacao.system.pois ?? []).map((uuid) => uuid.split(".").pop()));
  const deixados = Object.entries(estadoDa(mesa)?.evidencias ?? {}).filter(([id]) => pontos.has(pontoDoPapel(id)));
  await gravar(investigacao, { mesa, postos: deixados.map(([id, ev]) => [id, JSON.stringify(ev.ver)]), liberados: [] });
  await abrirPontos(investigacao);
}

/** Só esta tela abre: é a do mestre que acabou de clicar. */
const abrirPontos = async (investigacao, novos) => (await import("./pontos-no-quadro.mjs")).abrirPontosNoQuadro(investigacao, novos);

/** Devolve ao quadro o que alguém apagou à mão. */
export async function reporApagados(investigacao) {
  const evs = estadoDa(quadroDe(investigacao)?.id)?.evidencias ?? {};
  await gravar(investigacao, { postos: [...postosDe(investigacao)].filter(([id]) => evs[id]) });
  agendar();
}
/** Desfaz a ligação. O que já está no quadro fica como está. */
export const desconectar = (investigacao) => investigacao.unsetFlag(SYSTEM_ID, "quadro");

/** O botão do painel: conecta, ou abre a janela dos pontos (com o que dá para fazer com a conexão). */
export async function abrirLigacao(investigacao) {
  if (!game.user.isGM || !investigacao) return;
  await prepararLeitura();
  if (!quadroDe(investigacao)) return void await conectar(investigacao);
  await abrirPontos(investigacao);
}

export function registrarLigacao() {
  registrarAcaoDeTodos("quadroEsquecer", ({ ids }) => agendar(ids));
  Hooks.on("updateActor", (ator, mudou) => {
    if (ator.type === "investigacao" ? mudou.system?.pois || mudou.system?.poisOcultos || mudou.flags?.[SYSTEM_ID]?.quadro
      : ator.type === "personagem" && mudou.system?.estado?.infosReveladas) agendar();
  });
  Hooks.on("updateItem", (item) => { if (item.type === "ponto-interesse") agendar(); });
  Hooks.on("op2.emJogo", () => agendar());
  Hooks.once("ready", () => agendar());
}
