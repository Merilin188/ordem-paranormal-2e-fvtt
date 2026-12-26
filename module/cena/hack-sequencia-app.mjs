/**
 * Hack técnico do playtest Gamma: uma sequência de dados que não pode cair.
 *
 * O primeiro dado é um d4. A cada rolagem o jogador escolhe manter ou subir o dado, até o
 * da Mente. Cada resultado precisa ser igual ou maior que o anterior; saiu menor, a
 * sequência quebra — a menos que ele role aquele dado de novo (quantas vezes, diz a
 * Tecnologia). Completou os dados que o dispositivo pede, invade.
 */
import { ESCADA } from "../config.mjs";
import { dadosDoProximoPasso, rerrolagensDoHack, sequenciaQuebrou } from "./desafios.mjs";
import { registrarHackSequencia } from "./acoes-desafio.mjs";
import { mostrarDados3D } from "../dice/teste.mjs";
import { vestirPerfil } from "../ui/perfil.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

class HackSequenciaApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "op2-hack-sequencia",
    classes: ["op2", "op2-laboratorio"],
    window: { title: "OP2.Desafio.HackTecnico", icon: "fa-solid fa-laptop-code", resizable: true },
    position: { width: 460, height: "auto" },
    actions: { rolar: HackSequenciaApp.#rolar, deNovo: HackSequenciaApp.#deNovo, desistir: HackSequenciaApp.#desistir },
  };

  static PARTS = { corpo: { template: "systems/ordem-paranormal-2e/templates/cena/hack-sequencia.hbs" } };

  constructor(ator, desafio, resolver) {
    super();
    this.ator = ator;
    this.desafio = desafio;
    this.resolver = resolver;
    this.total = desafio.system.hackTecnico.dados;
    this.dadoMente = ator.system.atributos.mente.dadoEfetivo;
    this.restantes = rerrolagensDoHack(ator.system.resolverChave("tecnologia")?.dado);
    this.sequencia = [];
    this.fim = false;
  }

  get title() { return `${game.i18n.localize("OP2.Desafio.HackTecnico")} — ${this.desafio.name}`; }

  _onRender(contexto, opcoes) {
    super._onRender(contexto, opcoes);
    vestirPerfil(this.element, this.ator);
  }

  async _prepareContext() {
    const quebrou = sequenciaQuebrou(this.sequencia);
    return {
      total: this.total, dadoMente: this.dadoMente, restantes: this.restantes, quebrou, fim: this.fim,
      posicoes: Array.from({ length: this.total }, (_, i) => {
        const passo = this.sequencia[i];
        return passo ? { dado: passo.dado, resultado: passo.valor, contado: true, quebrou: quebrou && i === this.sequencia.length - 1 } : { vazio: true };
      }),
      opcoes: quebrou || this.fim ? [] : dadosDoProximoPasso(this.sequencia, this.dadoMente, ESCADA),
      podeRolarDeNovo: this.sequencia.length > 0 && this.restantes > 0 && !this.fim,
    };
  }

  async #rolarDado(dado) {
    const roll = await new Roll(`1${dado}`).evaluate();
    await mostrarDados3D(roll);
    return roll.total;
  }

  static async #rolar(_evento, alvo) {
    if (this.fim || this.rolando) return;
    this.rolando = true;
    this.sequencia.push({ dado: alvo.dataset.dado, valor: await this.#rolarDado(alvo.dataset.dado) });
    await this.#conferir();
  }

  /** Rola de novo o último dado (o mesmo dado), gastando uma das rolagens da Tecnologia. */
  static async #deNovo() {
    if (this.fim || this.rolando || this.restantes <= 0) return;
    this.rolando = true;
    const ultimo = this.sequencia.at(-1);
    this.restantes -= 1;
    ultimo.antes = [...(ultimo.antes ?? []), ultimo.valor];
    ultimo.valor = await this.#rolarDado(ultimo.dado);
    await this.#conferir();
  }

  static async #desistir() { await this.#encerrar(false); }

  async #conferir() {
    this.rolando = false;
    const quebrou = sequenciaQuebrou(this.sequencia);
    if (quebrou && this.restantes <= 0) return this.#encerrar(false);
    // Completou: ainda dá para fechar aqui, porque nada depois dela pode quebrar.
    if (!quebrou && this.sequencia.length >= this.total) return this.#encerrar(true);
    return this.render();
  }

  async #encerrar(sucesso) {
    if (this.fim) return;
    this.fim = true;
    const sequencia = this.sequencia.map((p, i) => ({
      dado: p.dado, resultado: p.valor, contado: i === 0 || p.valor >= this.sequencia[i - 1].valor,
    }));
    await registrarHackSequencia(this.ator, this.desafio, { sucesso, sequencia });
    this.resolver?.({ sucesso });
    this.resolver = null;
    await this.close();
  }

  _onClose(opcoes) {
    super._onClose(opcoes);
    // Fechar sem rolar nada não gasta a tentativa; depois do primeiro dado, conta como falha.
    if (!this.fim && this.sequencia.length) void this.#encerrar(false);
    this.resolver?.(null);
    this.resolver = null;
  }
}

/** Abre a janela do hack; resolve com `{ sucesso }` ou null (fechou sem rolar). */
export function abrirHackSequencia(ator, desafio) {
  return new Promise((resolver) => new HackSequenciaApp(ator, desafio, resolver).render({ force: true }));
}
