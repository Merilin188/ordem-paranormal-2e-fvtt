/**
 * A ação Movimentar-se (Gamma), pedida pela ficha ou arrastando o token para outra zona.
 *
 * O jogador diz aonde quer ir; quem decide é o mestre, na janela dele: confere o destino,
 * escolhe se o acesso pede teste (e a DT) e autoriza ou não. Enquanto isso o jogador vê a
 * janela de espera, com a opção de desistir. O teste, se houver, é o jogador quem rola.
 *
 * Sem combate iniciado, o jogador só diz o lugar: as zonas existem apenas na janela do mestre, e o
 * nome delas não sai em card nem em teste.
 */
import { SYSTEM_ID } from "../config.mjs";
import { lerConfig } from "../settings/register.mjs";
import { comoMestre, perguntarAosMestres, registrarPergunta } from "../ui/socket.mjs";
import { Z, card, desenhoDaCena, distanciaEntreZonas, emCombate, mapaDeVizinhas, primeiraNoCaminho, tokenDe, zonaDoAtor, zonasDaCena } from "./zonas.mjs";

const { DialogV2 } = foundry.applications.api;
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const forte = (t) => `<strong>${esc(t)}</strong>`;

/** Quem já tem a janela aberta ou um pedido na mesa do mestre (neste cliente). */
const pedindo = new Set();
let abertas = 0;

/**
 * As outras zonas da cena, da mais perto à mais longe da zona atual. `longe`: quantas zonas
 * de distância (Infinity = sem caminho); `por`: a vizinha por onde o caminho começa.
 */
function destinosDe(cena, atual) {
  const zonas = zonasDaCena(cena);
  const vizinhas = atual ? mapaDeVizinhas(desenhoDaCena(cena, zonas)) : null;
  // Zona desenhada longe de todas as outras: sem vizinha nenhuma, a trava prenderia o token ali.
  const solta = !vizinhas?.get(atual.id)?.size;
  return zonas.filter((z) => z.id !== atual?.id && (game.user.isGM || !z.soMestre))
    .map((z) => ({
      ...z, longe: solta ? 1 : distanciaEntreZonas(vizinhas, atual.id, z.id) ?? Infinity,
      por: solta ? "" : zonas.find((v) => v.id === primeiraNoCaminho(vizinhas, atual.id, z.id))?.nome ?? "",
    }))
    .sort((a, b) => a.longe - b.longe || a.nome.localeCompare(b.nome, "pt-BR"));
}

/**
 * Para onde vai quem arrastou o token: a zona onde soltou, se for vizinha da atual; senão, a
 * primeira do caminho, porque só se troca uma zona por rodada (`desvio`). Pura.
 */
export function destinoDoArraste({ atual, solto, saida, vizinhas }) {
  const perto = (z) => Boolean(z) && z !== atual && Boolean(vizinhas.get(atual)?.has(z));
  if (perto(solto) || (solto && solto !== atual && !vizinhas.get(atual)?.size)) return { zonaId: solto, desvio: false };
  const longe = solto && solto !== atual;
  const zonaId = saida ?? (longe ? primeiraNoCaminho(vizinhas, atual, solto) : null);
  return { zonaId, desvio: Boolean(longe && zonaId && zonaId !== solto) };
}

/** A lista de zonas da janela: as vizinhas para escolher; as outras apagadas, com o motivo na dica. */
function listaDeZonas(destinos, escolhida, mestre) {
  const linha = (id, nome, nota = "", dica = "") => `<label class="op2-zona-opcao${dica ? " op2-zona-opcao--longe" : ""}" ${dica ? `data-tooltip="${esc(dica)}"` : ""}>
    <input type="radio" name="zona" value="${id}" ${id === escolhida ? "checked" : ""} ${dica ? "disabled data-longe" : ""}><span>${esc(nome)}</span>${nota ? `<small>${esc(nota)}</small>` : ""}</label>`;
  const temLonge = destinos.some((z) => z.longe > 1);
  return `<fieldset class="op2-zonas-lista"><legend>${esc(Z("Destino"))}</legend>
    ${linha("", Z("MesmaZona"))}
    ${destinos.map((z) => {
      const longe = z.longe > 1;
      const nota = [longe ? (Number.isFinite(z.longe) ? Z("Longe", { n: z.longe }) : Z("SemCaminho")) : Z("Vizinha"), z.soMestre ? Z("SoMestre") : ""].filter(Boolean).join(" · ");
      return linha(z.id, z.nome, nota, longe ? (z.por ? Z("LongeDica", { zona: z.por }) : Z("SemCaminhoDica")) : "");
    }).join("")}
    ${mestre && temLonge ? `<label class="op2-zona-opcao op2-zona-opcao--excecao" data-tooltip="${esc(Z("ExcecaoDica"))}"><input type="checkbox" name="excecao"><span>${esc(Z("Excecao"))}</span></label>` : ""}
  </fieldset>`;
}

/**
 * A janela de destino. O jogador escolhe só aonde vai; o mestre também decide o teste.
 * Devolve `{zonaId, lugar, teste, dt, agora}` ou null.
 */
async function perguntar({ ator, cena, atual, zonaId = "", lugar = "", jogador = "", queria = "", jaTrocou = false, encerrada = null }) {
  const mestre = game.user.isGM;
  const livre = !emCombate(cena);
  const destinos = destinosDe(cena, atual);
  const pedido = destinos.find((z) => z.id === zonaId);
  const quem = jogador ? `${forte(ator.name)} (${esc(jogador)})` : forte(ator.name);
  const topo = livre ? (jogador ? Z("QuerLivre", { nome: quem }) : "")
    : !jogador ? (atual ? Z("OndeEsta", { zona: forte(atual.nome) }) : "")
    : pedido ? Z("Quer", { nome: quem, de: forte(atual?.nome ?? "—"), para: forte(pedido.nome) })
      : Z("QuerMesma", { nome: quem });
  const teste = `<div class="form-group"><label>${esc(Z("Acesso"))}</label><select name="teste">
        <option value="">${esc(Z("AcessoFacil"))}</option>
        <option value="atletismo">${esc(game.i18n.localize("OP2.Pericia.atletismo"))}</option>
        <option value="acrobacia">${esc(game.i18n.localize("OP2.Pericia.acrobacia"))}</option></select></div>
      <div class="form-group" data-dt hidden><label>${esc(Z("Dt"))}</label><input type="number" name="dt" min="1" step="1" value="${lerConfig("dtPadrao")}"></div>`;
  const ler = (_e, b) => {
    const f = b.form.elements;
    return { zonaId: f.zona?.value ?? "", lugar: f.lugar.value.trim(), teste: f.teste?.value ?? "", dt: Number(f.dt?.value) || undefined };
  };
  // Quem move o próprio token é o mestre: ele pode dispensar o fim da rodada.
  const podeJa = mestre && !jogador && !livre;
  const deslocar = abertas++ * 30;
  try {
    const resposta = await DialogV2.wait({
      window: { title: `${Z("Titulo")} — ${ator.name}`, icon: "fa-solid fa-person-running" },
      classes: ["op2", "op2-ferr-dialogo"], position: { width: 440 },
      content: `${topo ? `<p>${topo}</p>` : ""}
        ${queria && pedido ? `<p class="op2-aviso">${avisoDoDesvio(ator, queria, pedido.nome)}</p>` : ""}
        ${jaTrocou && !livre ? `<p class="op2-aviso"><span>${Z("JaTrocou", { nome: forte(ator.name) })}</span></p>` : ""}
        ${livre && !mestre ? "" : listaDeZonas(destinos, pedido ? zonaId : "", mestre)}
        <div class="form-group"><label>${esc(Z(livre ? "LugarLivre" : "Lugar"))}</label><input type="text" name="lugar" value="${esc(lugar)}" placeholder="${esc(Z("LugarExemplo"))}"></div>
        ${mestre ? teste : ""}
        <p class="op2-ajuda">${esc(Z(`${mestre ? "AjudaMestre" : "Ajuda"}${livre ? "Livre" : ""}`))}${podeJa ? ` ${esc(Z("AjudaAgora"))}` : ""}</p>`,
      buttons: [
        { action: "ir", default: true, icon: "fa-solid fa-person-running", label: Z(jogador ? "Autorizar" : mestre ? "Ir" : "Pedir"), callback: ler },
        ...(podeJa ? [{ action: "agora", icon: "fa-solid fa-forward", label: Z("MoverAgora"), callback: (e, b) => ({ ...ler(e, b), agora: true }) }] : []),
        ...(jogador ? [{ action: "negar", icon: "fa-solid fa-xmark", label: Z("NaoAutorizar") }] : []),
      ],
      render: (_e, dialogo) => {
        const form = dialogo.element;
        form.querySelector("[name=teste]")?.addEventListener("change", (e) => { form.querySelector("[data-dt]").hidden = !e.target.value; });
        // Voo, salto, poder: o mestre libera a zona distante para este movimento.
        form.querySelector("[name=excecao]")?.addEventListener("change", (e) => {
          for (const r of form.querySelectorAll("[data-longe]")) {
            r.disabled = !e.target.checked;
            if (r.disabled && r.checked) form.querySelector('[name=zona][value=""]').checked = true;
          }
        });
        // Dois pedidos ao mesmo tempo: um não cobre o outro.
        if (deslocar) dialogo.setPosition({ left: dialogo.position.left + deslocar, top: dialogo.position.top + deslocar });
        // Outro mestre respondeu, ou o jogador desistiu.
        void encerrada?.then(() => dialogo.close());
      },
      rejectClose: false,
    });
    return resposta && typeof resposta === "object" ? resposta : null;
  } finally { abertas--; }
}

/** Soltou o token longe demais: por que ele para antes, e onde. */
const avisoDoDesvio = (ator, queria, para) => `<i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> <span>${Z("Desvio", { nome: forte(ator.name), queria: forte(queria), para: forte(para) })}</span>`;

/** A janela do jogador enquanto o mestre decide. `desistiu` resolve se ele fechar. */
function esperar(ator, de, para, queria = "") {
  const rota = para ? Z("Rota", { de: forte(de || "—"), para: forte(para) }) : de ? Z("RotaMesma", { de: forte(de) }) : "";
  const janela = new DialogV2({
    window: { title: `${Z("Titulo")} — ${ator.name}`, icon: "fa-solid fa-hourglass-half" },
    // No alto: não cobre o token parado na borda.
    classes: ["op2", "op2-ferr-dialogo"], position: { width: 400, top: 90 },
    content: `${rota ? `<p>${rota}</p>` : ""}
      ${queria && para ? `<p class="op2-aviso">${avisoDoDesvio(ator, queria, para)}</p>` : ""}
      <p class="op2-espera"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> <span>${esc(Z(para ? "Espera" : "EsperaMesma"))}</span></p>`,
    buttons: [{ action: "desistir", icon: "fa-solid fa-xmark", label: Z("Desistir") }],
  });
  const desistiu = new Promise((r) => janela.addEventListener("close", r, { once: true }));
  void janela.render({ force: true });
  return { desistiu, fechar: () => janela.close() };
}

/** Manda o pedido para os mestres. null = não autorizado; undefined = o jogador desistiu. */
async function pedirAoMestre(ator, { cena, atual, zonaId, lugar, queria = "", jaTrocou = false }) {
  if (!game.users.activeGM) return void ui.notifications.warn(game.i18n.localize("OP2.Aviso.SemMestreOnline"));
  pedindo.add(ator.uuid);
  const espera = esperar(ator, emCombate(cena) ? atual?.nome : "", zonasDaCena(cena).find((z) => z.id === zonaId)?.nome, queria);
  try {
    const resposta = await perguntarAosMestres("op2PedirMovimento", {
      uuid: ator.uuid, cenaId: cena.id, atualId: atual?.id ?? "", zonaId, lugar, queria, jaTrocou, jogador: game.user.name,
    }, { desistiu: espera.desistiu });
    if (resposta === null) ui.notifications.warn(Z("NaoAutorizou", { nome: ator.name }));
    return resposta;
  } finally {
    pedindo.delete(ator.uuid);
    void espera.fechar();
  }
}

/** Já há um pedido deste personagem esperando o mestre? */
export const pedidoAberto = (ator) => pedindo.has(ator?.uuid);

/**
 * @param {Actor} ator
 * @param {{zonaId: string, alvo: {x: number, y: number}, soltoId: string, queria: string}} [arraste] o destino de
 *   quem arrastou o token; `queria`: o nome da zona distante onde ele soltou, se teve de parar antes
 */
export async function movimentarSe(ator, arraste = null) {
  if (ator.statuses?.has?.("agarrado")) return void ui.notifications.warn(Z("Agarrado", { nome: ator.name }));
  if (pedidoAberto(ator)) return void ui.notifications.info(Z("BordaPedido", { nome: ator.name }));
  const token = tokenDe(ator);
  const cena = token?.parent ?? globalThis.canvas?.scene;
  const atual = zonaDoAtor(ator);
  const { chaveDaRodada } = await import("./poderes.mjs");
  const jaTrocou = ator.getFlag(SYSTEM_ID, "trocouZona") === chaveDaRodada();
  const queria = arraste?.queria ?? "";
  let escolha = arraste ? { zonaId: arraste.zonaId, lugar: "" } : null;
  if (!arraste || game.user.isGM) {
    pedindo.add(ator.uuid);
    try { escolha = await perguntar({ ator, cena, atual, zonaId: arraste?.zonaId, queria, jaTrocou }); } finally { pedindo.delete(ator.uuid); }
  }
  if (escolha && !game.user.isGM) escolha = await pedirAoMestre(ator, { cena, atual, queria, jaTrocou, ...escolha });
  if (!escolha) return null;

  const destino = zonasDaCena(cena).find((z) => z.id === escolha.zonaId) ?? null;
  const lutando = emCombate(cena);
  const onde = lutando ? destino?.nome ?? (escolha.lugar || Z("OutroLugar")) : escolha.lugar || Z("OutroPonto");
  if (escolha.teste) {
    const { rolarTeste } = await import("../dice/teste.mjs");
    // Perna Comprometida: duas reduções de passo nos testes de Movimentar-se.
    const perna = ator.system.lesoes?.some?.((l) => l.chave === "semPe");
    const roll = await rolarTeste(ator, {
      chavePericia: escolha.teste, dt: escolha.dt, contexto: Z("Contexto", { destino: onde }),
      passos: perna ? { pericia: -2 } : null, notas: perna ? [Z("Perna")] : [],
    });
    if (!roll) return null;
    if (!roll.sucesso) return card(ator, Z("Falhou", { nome: forte(ator.name), destino: esc(onde) }));
  }
  const agora = Boolean(escolha.agora && destino);
  await comoMestre("op2Movimentar", {
    uuid: ator.uuid, agora,
    movimento: {
      rodada: chaveDaRodada(), zonaId: destino?.id ?? "", zona: destino?.nome ?? "", deId: atual?.id ?? "", de: atual?.nome ?? "",
      lugar: escolha.lugar, tokenId: token?.id ?? "", cenaId: cena?.id ?? "",
      // Chega onde o jogador soltou o token, se o mestre manteve a zona.
      alvo: arraste && destino?.id === arraste.soltoId ? arraste.alvo : null,
    },
  });
  // Já entrou: o card da chegada basta.
  if (agora) return true;
  return card(ator, Z(destino && lutando ? "Declarou" : "DeclarouPerto", { nome: forte(ator.name), destino: forte(onde) }),
    lutando ? [destino ? Z("SoNoFim") : "", Z("PodeEvitar")].filter(Boolean) : []);
}

/** O movimento que o ator já declarou e ainda não concluiu, ou null. */
export const movimentoDeclarado = (ator) => {
  const m = ator?.getFlag(SYSTEM_ID, "movimento");
  return m?.zonaId ? m : null;
};

export function registrarMovimentarSe() {
  registrarPergunta("op2PedirMovimento", async ({ uuid, cenaId, atualId, zonaId, lugar, jogador, queria, jaTrocou }, { encerrada } = {}) => {
    const ator = await fromUuid(uuid);
    const cena = game.scenes.get(cenaId);
    if (!ator || !cena) return null;
    return perguntar({ ator, cena, atual: zonasDaCena(cena).find((z) => z.id === atualId) ?? null, zonaId, lugar, jogador, queria, jaTrocou, encerrada });
  });
}
