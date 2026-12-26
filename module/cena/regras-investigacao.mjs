/**
 * Resumo das regras de investigação (playtest Gamma, p. 73–76), numa janela à direita das
 * Ações de investigação: os dois passos do Investigar, cada um com a sua cor, as outras
 * ações e a sobrecarga mental. O texto é resumo do sistema, não o do livro (que não entra no pacote).
 * Abre junto com as Ações (o jogador pode desligar) e pelo botão "Regras" de lá.
 */
import { SYSTEM_ID, DT_RECAPITULAR, DT_COMPARTILHAR, CUSTO_PD_EXAMINAR, SOBRECARGA_AMBIENTES } from "../config.mjs";
import { lerConfig } from "../settings/register.mjs";
import { rotuloDePericia } from "../dice/teste.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const CHAVE_ABRIR = "op2.regrasInvestigacao.abrir";
const LARGURA = 360;
const VAO = 4;

/**
 * As duas janelas lado a lado: o resumo colado à direita das Ações. Sem espaço ali, são as
 * Ações que andam para a esquerda; o resumo nunca cobre a janela principal. Pura.
 */
export function ladoALado({ left, width }, tela, largura = LARGURA) {
  const sobra = tela - (left + width + VAO + largura);
  const acoes = sobra >= 0 ? left : Math.max(0, left + sobra);
  return { acoes, regras: acoes + width + VAO };
}

export function abrirJuntoLigado() {
  try { return window.localStorage.getItem(CHAVE_ABRIR) !== "0"; } catch { return true; }
}
function gravarAbrirJunto(ligado) {
  try { window.localStorage.setItem(CHAVE_ABRIR, ligado ? "1" : "0"); } catch { /* sem storage: vale só nesta tela */ }
}

class RegrasInvestigacaoApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "op2-regras-investigacao",
    classes: ["op2", "op2-regras-inv"],
    window: { title: "OP2.RegrasInvestigacao.Titulo", icon: "fa-solid fa-book-open", resizable: true },
    position: { width: LARGURA, height: "auto" },
  };

  static PARTS = { corpo: { template: `systems/${SYSTEM_ID}/templates/cena/regras-investigacao.hbs` } };

  /** Aberta sozinha com as Ações: fecha junto com elas. */
  automatica = false;

  async _prepareContext() {
    return {
      dtRecapitular: DT_RECAPITULAR,
      dtCompartilhar: DT_COMPARTILHAR,
      custo: CUSTO_PD_EXAMINAR,
      periciaCompartilhar: rotuloDePericia(lerConfig("compartilharPericia") ?? "pesquisar"),
      sobrecarga: Object.entries(SOBRECARGA_AMBIENTES).map(([ambiente, rodadas]) => ({
        nome: `OP2.Painel.Ambiente.${ambiente}`, rodadas: rodadas.map((d) => (Number(d) === 0 || !d ? "—" : String(d).replace(/^1d/, "d"))),
      })),
      abrirJunto: abrirJuntoLigado(),
    };
  }

  _onRender(contexto, opcoes) {
    super._onRender(contexto, opcoes);
    this.element.querySelector("[data-abrir-junto]")?.addEventListener("change", (e) => gravarAbrirJunto(e.target.checked));
  }
}

let janela = null;

/** Abre (ou traz para a frente) colada à direita da janela de Ações. */
export function abrirRegras(junto = null, { automatica = false } = {}) {
  janela ??= new RegrasInvestigacaoApp();
  if (janela.rendered) return void janela.bringToFront?.();
  janela.automatica = automatica;
  const posicao = {};
  // O retângulo da tela, e não `position`, que pode vir com "auto".
  const caixa = junto?.element?.getBoundingClientRect();
  if (caixa?.width) {
    const { acoes, regras } = ladoALado(caixa, window.innerWidth);
    if (acoes !== caixa.left) junto.setPosition({ left: acoes });
    posicao.top = caixa.top;
    posicao.left = regras;
    // Da mesma altura das Ações: alinhadas em cima e embaixo, e o texto rola por dentro.
    posicao.height = caixa.height;
  }
  void janela.render({ force: true, position: posicao });
}

/** Chamado quando as Ações abrem: abre o resumo se o jogador não desligou. */
export function abrirComAsAcoes(acoes) {
  if (!abrirJuntoLigado()) return;
  // No primeiro desenho o core ainda não pôs a janela no lugar: espera ela assentar.
  setTimeout(() => { if (acoes.rendered) abrirRegras(acoes, { automatica: true }); }, 60);
}

/** As Ações fecharam: o resumo que abriu sozinho com elas fecha também. */
export function fecharComAsAcoes() {
  if (janela?.rendered && janela.automatica) void janela.close();
}
