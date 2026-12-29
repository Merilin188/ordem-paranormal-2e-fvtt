/**
 * A investigação ligada ao Quadro Mental — a parte pura: o que deveria estar no quadro e
 * o que falta fazer para chegar lá.
 *
 * Cada ponto e cada pista têm um id fixo na mesa, e `postos` guarda o que já foi levado e
 * para quem estava à vista. Assim nada chega em dobro, e o que alguém tirou do quadro
 * não volta sozinho.
 *
 * O ponto só fica à vista com a cena em jogo E depois de o mestre confirmar que ele entra
 * (`aVista`). Fora disso, o que já estava na mesa fica guardado: ninguém vê, e volta como
 * estava quando a cena volta.
 */
import {
  aplicar, CAIXA_FITA, caixaDaImagem, caixaDoPostit, caixaDoTexto, CORES_FIO, CORES_POSTIT, mesaDe, normalizarVer, sanearMudanca, TAMANHOS, topo, vaga,
} from "./regras.mjs";

const curto = (t) => { let h = 5381; for (const c of String(t)) h = ((h * 33) ^ c.codePointAt(0)) >>> 0; return h.toString(36); };
export const idDoPonto = (poiId) => `p-${poiId}`;
export const idDaPista = (poiId, infoId) => `i-${poiId}-${curto(infoId)}`;
/** A foto que acompanha uma pista: papel próprio, com a mesma régua de quem vê. */
export const fotoDaPista = (infoId) => `${infoId}/foto`;
/** O áudio também: um toca-fitas ao lado do texto. */
export const somDaPista = (infoId) => `${infoId}/som`;
export const idDaFoto = (poiId, transicaoId) => `t-${poiId}-${curto(transicaoId)}`;
/** De que ponto é este papel (o id do Foundry não tem hífen). */
export const pontoDoPapel = (id) => String(id).split("-")[1] ?? "";

/**
 * O que deveria estar no quadro, na mesma régua do painel do jogador: o ponto que não
 * está oculto; a pista que o mestre abriu ou alguém contou ao grupo, para todos; a que só
 * alguns descobriram, só para eles. `esconder`: não chega, e o que já chegou some.
 * `fotos` são as imagens das transições de cena do ponto: entram com ele, mas ocultas (só o
 * mestre vê) até ele liberar no quadro. `aVista`: esta ele deixou para aparecer sozinha.
 * @param {{pontos: object[], agentes: {id: string, nome: string, usuarios: string[], reveladas: Set<string>}[]}} dados
 */
export function deveriaTer({ pontos, agentes }) {
  const r = [];
  for (const p of pontos) {
    const de = idDoPonto(p.id);
    r.push({ id: de, titulo: p.nome, texto: p.texto, img: p.img, ver: p.oculto ? "ninguem" : "todos", esconder: p.oculto });
    for (const f of p.fotos ?? []) {
      r.push({ id: idDaFoto(p.id, f.id), de, foto: true, transicao: true, titulo: f.nome, texto: "", img: f.img, ver: !p.oculto && f.aVista ? "todos" : "ninguem", esconder: p.oculto });
    }
    for (const info of p.infos) {
      const sabem = agentes.filter((a) => a.reveladas.has(`${p.uuid}:${info.pista ?? info.id}`));
      const deTodos = info.aberta || info.contadaPor.length > 0;
      if (!(info.texto || info.img || info.som) || (!deTodos && !sabem.length)) continue;
      const dono = agentes.find((a) => info.contadaPor.includes(a.id)) ?? sabem[0];
      r.push({
        id: idDaPista(p.id, info.id), de, titulo: info.titulo ?? p.nome, texto: info.texto, esconder: p.oculto,
        ...(info.img ? { foto: true, img: info.img } : {}), ...(info.som ? { som: info.som } : {}),
        ver: p.oculto ? "ninguem" : deTodos ? "todos" : normalizarVer(sabem.flatMap((a) => a.usuarios)),
        autor: dono?.usuarios[0], assina: dono?.nome ?? "", cor: CORES_POSTIT[Math.max(0, agentes.indexOf(dono)) % CORES_POSTIT.length],
      });
    }
  }
  return r;
}

/** O papel guardado: quem o via antes, e o que `postos` dizia dele. */
const GUARDADO = "guardado:";
const guardado = (posto) => String(posto).startsWith(GUARDADO);
const sempre = () => true;

/** Falta levar, mostrar, guardar ou esconder algo? */
export const temNovidade = (lista, postos, esquecer = [], aVista = sempre) => [...postos].some(([id, posto]) => guardado(posto) === aVista(id))
  || lista.some((e) => aVista(e.id) && (postos.has(e.id) ? postos.get(e.id) !== JSON.stringify(e.ver) : !e.esconder))
  || esquecer.some((id) => postos.has(id) && (lista.find((e) => e.id === id)?.transicao ?? true));

/** O lugar de um papel que chega: mesa cheia cresce sozinha até caber. */
function lugarPara(estado, caixa, folga, perto) {
  for (let atual = estado; ; atual = { ...atual, tamanho: (atual.tamanho ?? 0) + 1 }) {
    const { cheia, ...lugar } = vaga(atual.evidencias, { w: caixa.w + folga, h: caixa.h + folga }, perto, mesaDe(atual));
    if (!cheia) return [atual, lugar];
    if ((atual.tamanho ?? 0) >= TAMANHOS.length - 1) return [estado, lugar];
  }
}

/**
 * Leva ao quadro o que falta. `esquecer`: ids de pistas que o mestre desfez (saem, e podem
 * voltar se forem descobertas de novo); a foto de transição fica, oculta como chegou. `imagens`: id do ponto → {img, proporcao} já copiada.
 * `aVista(id)`: o ponto deste papel pode aparecer (cena em jogo e confirmado pelo mestre)?
 * @returns {{estado: object, postos: Map<string, string>}}
 */
export function sincronizar(estado, lista, postos, { esquecer = [], imagens = {}, mestre = "", sorte = Math.random, aVista = sempre } = {}) {
  let atual = estado;
  const levados = new Map(postos);
  const fazer = (m, usuario = mestre) => {
    const limpa = sanearMudanca(m, atual, { mestre: true, usuario });
    if (limpa) atual = aplicar(atual, [limpa]);
  };
  for (const id of esquecer) {
    if (!levados.has(id)) continue;
    const e = lista.find((x) => x.id === id);
    if (!e) {
      levados.delete(id);
      fazer({ col: "evidencias", id, dados: null });
    } else if (e.transicao) {
      const comoChegou = JSON.stringify(e.ver);
      if (guardado(levados.get(id))) levados.set(id, GUARDADO + JSON.stringify({ ver: e.ver, antes: comoChegou }));
      else {
        levados.set(id, comoChegou);
        if (atual.evidencias[id]) fazer({ col: "evidencias", id, dados: { ver: e.ver } });
      }
    }
  }
  for (const [id, posto] of levados) {
    if (guardado(posto) !== aVista(id)) continue;
    const ev = atual.evidencias[id];
    if (guardado(posto)) {
      const { ver, antes } = JSON.parse(posto.slice(GUARDADO.length));
      // "ninguem" era o mestre escondendo à mão: continua escondido.
      if (ev && ver !== "ninguem") fazer({ col: "evidencias", id, dados: { ver } });
      levados.set(id, antes);
    } else {
      levados.set(id, GUARDADO + JSON.stringify({ ver: ev?.ver ?? "ninguem", antes: posto }));
      if (ev) fazer({ col: "evidencias", id, dados: { ver: "ninguem" } });
    }
  }
  for (const e of lista) {
    if (!aVista(e.id)) continue;
    const quemVe = JSON.stringify(e.ver);
    if (levados.has(e.id) || atual.evidencias[e.id]) {
      if (levados.get(e.id) !== quemVe) fazer({ col: "evidencias", id: e.id, dados: { ver: e.ver } });
      levados.set(e.id, quemVe);
      continue;
    }
    if (e.esconder) continue;
    const foto = imagens[e.id];
    if (e.foto && !foto) continue; // a imagem não abriu: tenta de novo na próxima mudança
    const caixa = foto ? caixaDaImagem("foto", e.de ? 260 : 320, foto.proporcao) : e.som ? CAIXA_FITA : e.de ? caixaDoPostit(e.texto) : caixaDoTexto(e.titulo, e.texto);
    // Os pontos chegam espaçados, para os post-its caberem em volta de cada um.
    const [cabendo, lugar] = lugarPara(atual, caixa, e.de ? 0 : 190, atual.evidencias[e.de]);
    atual = cabendo;
    fazer({ col: "evidencias", id: e.id, dados: {
      tipo: foto ? "foto" : e.som ? "fita" : e.de ? "postit" : "recorte", titulo: e.titulo, texto: e.texto, img: foto?.img ?? "", cor: e.cor ?? "", ...(e.som ? { som: e.som } : {}),
      assina: e.assina ?? "", ver: e.ver, ...caixa, ...lugar, r: sorte() * 6 - 3, z: topo(atual.evidencias),
    } }, e.autor ?? mestre);
    if (e.de && atual.evidencias[e.de]) fazer({ col: "fios", id: `f${e.id}`, dados: { a: e.de, b: e.id, cor: CORES_FIO[0] } });
    levados.set(e.id, quemVe);
  }
  return { estado: atual, postos: levados };
}
