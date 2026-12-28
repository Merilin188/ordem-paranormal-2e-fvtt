/** "Quem é?": o jogador dá nome a um rosto (duplo clique no token, ou pelo álbum) e o leva para a mesa. */
import { rosto, rotular, rotuloDoRosto, SEM_NOME } from "./rostos.mjs";
import { estadoDa, mesaAtual, mudar } from "./dados.mjs";
import { caixaDaImagem, topo, vaga } from "./regras.mjs";

const L = (chave) => game.i18n.localize(`OP2.Rostos.${chave}`);

/** Pendura um rosto do álbum numa mesa (no vazio mais perto do meio, se não disserem onde). */
export async function pendurarRosto(chave, mesaId, onde = null) {
  const id = foundry.utils.randomID();
  const evs = estadoDa(mesaId)?.evidencias;
  const caixa = caixaDaImagem("rosto", 230);
  await mudar(mesaId, [{ col: "evidencias", id, dados: {
    tipo: "rosto", rosto: chave, img: rosto(chave)?.img ?? "", assina: game.user.character?.name ?? game.user.name,
    ...caixa, ...(onde ?? vaga(evs, caixa)), r: Math.random() * 10 - 5, z: topo(evs),
  } }]);
  return id;
}

export async function quemE(chave, imagem) {
  const atual = rotuloDoRosto(chave);
  const mesa = mesaAtual();
  const esc = foundry.utils.escapeHTML;
  const resposta = await foundry.applications.api.DialogV2.wait({
    window: { title: "OP2.Rostos.QuemE", icon: "fa-solid fa-id-badge" },
    classes: ["op2", "op2-quem-e"],
    rejectClose: false,
    content: `<img src="${esc(rosto(chave)?.img ?? imagem)}" alt=""><div class="form-group"><label>${L("NomeDoGrupo")}</label>
      <input type="text" name="rotulo" maxlength="60" autofocus value="${atual === SEM_NOME ? "" : esc(atual)}" placeholder="${SEM_NOME}"></div><p class="op2-ajuda">${L("NomeDoGrupoDica")}</p>`,
    buttons: [
      { action: "guardar", label: "OP2.Rostos.Guardar", icon: "fa-solid fa-check", default: true, callback: (_e, b) => ({ rotulo: b.form.elements.rotulo.value }) },
      ...(mesa ? [{ action: "mesa", label: "OP2.Rostos.PorNaMesa", icon: "fa-solid fa-thumbtack", callback: (_e, b) => ({ rotulo: b.form.elements.rotulo.value, mesa: true }) }] : []),
    ],
  });
  if (!resposta || typeof resposta !== "object") return;
  if ((resposta.rotulo.trim() || SEM_NOME) !== atual) await rotular(chave, resposta.rotulo);
  if (resposta.mesa) { await pendurarRosto(chave, mesa.id); ui.notifications.info(game.i18n.format("OP2.Rostos.NaMesa", { mesa: mesa.nome })); }
}
