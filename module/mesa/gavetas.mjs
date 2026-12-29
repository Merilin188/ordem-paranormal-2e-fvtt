/** O conteúdo da gaveta lateral da mesa: casos, rostos e o que os agentes já acharam. */
import { linhaDoPonto } from "../cena/ferramentas.mjs";
import { textoPuroDaLinha } from "../cena/texto-linha.mjs";
import { investigacoesVisiveis } from "../cena/investigacao-ativa.mjs";
import { mesasVisiveis, quemVe } from "./dados.mjs";
import { nomesDeVerdade, rostosDoAlbum, SEM_NOME } from "./rostos.mjs";

const L = (chave, dados) => (dados ? game.i18n.format(`OP2.Mesa.${chave}`, dados) : game.i18n.localize(`OP2.Mesa.${chave}`));
const esc = (t) => foundry.utils.escapeHTML(String(t ?? ""));
const rota = (src) => esc(foundry.utils.getRoute(src));
const icone = (acao, fa, dica, dados = "", ativo = false) => `<button type="button" class="op2-botao-icone${ativo ? " op2-mesa__ligado" : ""}" data-action="${acao}" ${dados} data-tooltip="${esc(L(dica))}" aria-label="${esc(L(dica))}"><i class="fa-solid ${fa}" aria-hidden="true"></i></button>`;

function casos(atual) {
  const mestre = game.user.isGM;
  const lista = mesasVisiveis();
  const cartoes = lista.map((m) => {
    const d = `data-id="${m.id}"`;
    const veem = mestre && m.aberta ? quemVe(m.id).map((u) => u.character.name) : [];
    const selo = m.arquivada ? L("Encerrada") : !m.aberta ? L("EmPreparacao") : !mestre ? "" : veem.length ? L("AbertaPara", { nomes: veem.join(", ") }) : L("NinguemVe");
    return `<li class="op2-caso${m.id === atual ? " op2-caso--atual" : ""}${m.arquivada ? " op2-caso--encerrado" : ""}">
      <button type="button" class="op2-caso__abrir" data-action="abrirCaso" ${d} ${m.id === atual ? 'aria-current="true"' : ""}>
        <strong>${esc(m.nome)}</strong><small>${esc(L("Contagem", { n: Object.keys(m.evidencias).length }))}${selo ? ` · ${esc(selo)}` : ""}</small></button>
      ${mestre ? `<div class="op2-caso__acoes">
        ${icone("casoVisivel", m.aberta ? "fa-eye" : "fa-eye-slash", m.aberta ? "FecharCaso" : "AbrirCaso", d, m.aberta)}
        ${icone("casoRenomear", "fa-pen", "Renomear", d)}
        ${icone("casoTampo", "fa-table", "TrocarTampo", d)}
        ${icone("casoArquivar", "fa-box-archive", m.arquivada ? "Reabrir" : "Encerrar", d, m.arquivada)}
        ${icone("casoApagar", "fa-trash", "ApagarCaso", d)}</div>` : ""}</li>`;
  }).join("");
  return `<h3>${L("Casos")}</h3>${mestre ? `<p class="op2-ajuda">${L("CasosDica")}</p>` : ""}
    ${lista.length ? `<ul class="op2-mesa__casos">${cartoes}</ul>` : `<p class="op2-vazio">${L(mestre ? "SemCasosMestre" : "SemCasos")}</p>`}
    ${mestre ? `<button type="button" class="op2-botao" data-action="novoCaso"><i class="fa-solid fa-folder-plus" aria-hidden="true"></i> ${L("NovoCaso")}</button>
      <button type="button" class="op2-botao op2-botao--fantasma" data-action="ligarCompendio"><i class="fa-solid fa-book" aria-hidden="true"></i> ${game.i18n.localize("OP2.Livro.Ligar")}</button>` : ""}`;
}

function rostos() {
  const mestre = game.user.isGM;
  const nomes = nomesDeVerdade();
  const lista = rostosDoAlbum().filter((r) => r.img);
  return `<h3>${L("Rostos")}</h3><p class="op2-ajuda">${L(mestre ? "RostosDicaMestre" : "RostosDica")}</p>
    ${lista.length ? `<ul class="op2-mesa__rostos">${lista.map((r) => `<li class="op2-rosto">
      <img src="${rota(r.img)}" alt="">
      <input type="text" data-rosto="${r.chave}" maxlength="60" value="${r.temRotulo ? esc(r.rotulo) : ""}" placeholder="${SEM_NOME}" aria-label="${esc(game.i18n.localize("OP2.Rostos.NomeDoGrupo"))}" ${r.revelado ? "disabled" : ""}>
      ${mestre ? `<small>${esc(nomes[r.chave] ?? "?")}</small>` : ""}
      <div class="op2-rosto__acoes">${icone("rostoMesa", "fa-thumbtack", "PorNaMesa", `data-chave="${r.chave}"`)}
      ${mestre ? icone("rostoRevelar", "fa-id-badge", r.revelado ? "EsconderNome" : "RevelarNome", `data-chave="${r.chave}" data-nome="${esc(r.revelado ? "" : nomes[r.chave] ?? "")}"`, r.revelado) + icone("rostoEsquecer", "fa-user-slash", "Esquecer", `data-chave="${r.chave}"`) : ""}</div></li>`).join("")}</ul>`
    : `<p class="op2-vazio">${L("SemRostos")}</p>`}`;
}

/** As fichas de quem está na mesa: o jogador, as dele; o mestre, as do grupo. */
function fichas() {
  const minhas = game.actors.filter((a) => a.type === "personagem" && (game.user.isGM ? a.hasPlayerOwner : a.isOwner));
  return minhas.sort((a, b) => (b.id === game.user.character?.id) - (a.id === game.user.character?.id) || a.name.localeCompare(b.name));
}

/** `{id, tipo: "pista"|"item", titulo, texto, img, de}` do que dá para levar à mesa. */
export function achados() {
  const r = [];
  const vistas = new Set();
  // A pista de uma cena fora de jogo não aparece para o jogador, como no painel.
  const emJogo = game.user.isGM ? null : new Set(investigacoesVisiveis().flatMap((i) => i.system.pois));
  for (const ator of fichas()) {
    for (const chave of ator.system.estado?.infosReveladas ?? []) {
      const corte = chave.lastIndexOf(":");
      if (emJogo && !emJogo.has(chave.slice(0, corte))) continue;
      const poi = fromUuidSync(chave.slice(0, corte));
      const info = poi?.system ? linhaDoPonto(poi.system, chave.slice(corte + 1)) : null;
      const texto = textoPuroDaLinha(info?.texto ?? "");
      if (!texto || vistas.has(chave)) continue;
      vistas.add(chave);
      r.push({ id: chave, tipo: "pista", titulo: poi.name, texto, de: ator.name });
    }
    for (const item of ator.items) if (["equipamento", "ferramenta"].includes(item.type)) r.push({ id: item.uuid, tipo: "item", titulo: item.name, texto: "", img: item.img, de: ator.name });
  }
  return r;
}

function achadosHtml(estado) {
  const evs = Object.values(estado?.evidencias ?? {});
  const naMesa = (a) => evs.some((e) => e.titulo === a.titulo && (a.tipo === "item" ? ["objeto", "foto"].includes(e.tipo) : ["recorte", "postit"].includes(e.tipo) && e.texto === a.texto));
  const lista = achados();
  const linha = (a) => `<li class="op2-achado op2-achado--${a.tipo}${naMesa(a) ? " op2-achado--na-mesa" : ""}">${a.img ? `<img src="${rota(a.img)}" alt="">` : ""}
    <div><strong>${esc(a.titulo)}</strong>${a.texto ? `<p>${esc(a.texto)}</p>` : ""}<small>${esc(a.de)}${naMesa(a) ? ` · ${esc(L("JaNaMesa"))}` : ""}</small></div>
    ${icone("achadoMesa", "fa-thumbtack", "PorNaMesa", `data-id="${esc(a.id)}"`)}</li>`;
  const bloco = (tipo, titulo, vazio) => {
    const l = lista.filter((a) => a.tipo === tipo);
    return `<h4>${L(titulo)}</h4>${l.length ? `<ul class="op2-mesa__achados">${l.map(linha).join("")}</ul>` : `<p class="op2-vazio">${L(vazio)}</p>`}`;
  };
  return `<h3>${L("Achados")}</h3><p class="op2-ajuda">${L("AchadosDica")}</p>${bloco("pista", "Pistas", "SemPistas")}${bloco("item", "Itens", "SemItens")}`;
}

export function gaveta(aba, { mesaId, estado }) {
  const corpo = { casos: () => casos(mesaId), rostos, achados: () => achadosHtml(estado) }[aba]();
  return `<button type="button" class="op2-botao-icone op2-mesa__fechar" data-action="gaveta" data-aba="${aba}" aria-label="${esc(L("Fechar"))}"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>${corpo}`;
}
