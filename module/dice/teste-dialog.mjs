/**
 * Diálogo de teste.
 *
 * Monta os componentes antes de rolar: a perícia, o atributo pareado — que o mestre pode
 * trocar, porque o atributo-base é sugestão e não trava (spec §2.3) — os passos vindos
 * de ajuda e habilidades, e os dados extras. O teto de 4 dados rolados é imposto aqui
 * (spec §4.5).
 */
import { MAX_DADOS_ROLADOS, MAX_DADOS_CONTADOS, MAX_DADOS_BONUS, ATRIBUTOS } from "../config.mjs";
import { dadoComPassos } from "./escada.mjs";
import { limitarPassos, MAX_AUMENTOS, motivoSemLugar, somarBonus } from "./limites.mjs";
import { DADOS_CONHECIDOS, iconeDado } from "../ui/dice-icons.mjs";
import { lerConfig } from "../settings/register.mjs";
import { impetoDisponivel, impetoTemD10, DADO_DO_IMPETO } from "../cena/impeto.mjs";
import { SEMPRE_LIGADAS } from "../cena/poderes.mjs";
import { somarExigencias } from "../cena/itens-regras.mjs";
import { custoReal } from "../cena/gasto-pd.mjs";
import { vestirPerfil } from "../ui/perfil.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class TesteDialog extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "op2-teste-dialog",
    classes: ["op2", "op2-dialog", "op2-teste-dialog"],
    tag: "form",
    window: { title: "OP2.Dialog.Teste.Titulo", icon: "fa-solid fa-dice-d20", contentClasses: ["standard-form"] },
    position: { width: 460, height: "auto" },
    form: { handler: TesteDialog.#enviar, closeOnSubmit: true },
    actions: {
      passo: TesteDialog.#ajustarPasso,
      alternarExtra: TesteDialog.#alternarExtra,
      alternarImpeto: TesteDialog.#alternarImpeto,
      alternarExigencia: TesteDialog.#alternarExigencia,
      somarDado: TesteDialog.#somarDado,
      tirarDado: TesteDialog.#tirarDado,
      alternarGuardado: TesteDialog.#alternarGuardado,
    },
  };

  static PARTS = {
    corpo: { template: "systems/ordem-paranormal-2e/templates/dialog/teste.hbs" },
    rodape: { template: "templates/generic/form-footer.hbs" },
  };

  /** @type {(resultado: object|null) => void} */
  #resolver;

  constructor({ ator, base, resolver, ...opcoes } = {}) {
    super(opcoes);
    this.ator = ator;
    this.base = base;
    this.#resolver = resolver;
    // A ajuda do aliado (spec §4.7) entra como passo já marcado no dado que o
    // setting `ajudaAlvo` indica — visível e ajustável, não um bônus escondido.
    const ajuda = base.ajuda;
    this.estado = {
      chaveAtributo: base.chaveAtributo,
      somenteAtributo: base.somenteAtributo ?? false,
      ajuda,
      // Ímpeto: apagar um espaço dá +d4 no teste (ficha do Ato I). É escolha do
      // jogador na hora, então mora aqui e não numa ação separada.
      impetoDisponivel: impetoDisponivel(ator),
      // 0, 1 (+d4) ou 2 (+d10, só na barra de 5 espaços).
      gastarImpeto: 0,
      impetoD10: impetoTemD10(ator),
      // Bônus ou penalidade combinados na mesa (Traje Social +1 etc.).
      ajusteNumerico: 0,
      // Item que falta e luz da cena: o que já é certo vem marcado; o resto, a mesa marca.
      exigencias: (base.exigencias ?? []).map((e) => ({ ...e })),
      passos: {
        pericia: (ajuda?.alvo === "pericia" ? ajuda.passos : 0) + Math.max(0, base.passos?.pericia ?? 0),
        atributo: (ajuda?.alvo === "atributo" ? ajuda.passos : 0) + Math.max(0, base.passos?.atributo ?? 0),
      },
      // Estoico, Observador e Obcecado: o dado (ou passo) é de graça e vale sempre, então já vem marcado.
      // Instinto de Sobrevivência: com metade ou menos dos PV, o passo já vem marcado.
      extras: new Set(ator.items.filter((i) => i.type === "habilidade" && ((i.system.automacao === "instinto"
        && (ator.system.recursos?.pv?.value ?? 0) <= (ator.system.recursos?.pv?.max ?? 0) / 2)
        || (SEMPRE_LIGADAS.includes(i.system.automacao)
          && i.system.aplicavelA?.(base.chavePericia, base.chaveAtributo, base.tipoDeTeste)))).map((i) => i.id)),
      // Dados que quem rola soma à mão (d4 a d20): o que o mestre concedeu e o sistema não conhece.
      dadosMao: [],
      // Dados guardados para um teste (relação invocada): já vêm marcados, enquanto couberem.
      guardados: new Set(),
      dt: base.dt ?? lerConfig("dtPadrao"),
      oposto: base.oposto ?? false,
      // Examinar não tem DT única: cada informação do quadro tem a sua (spec §6.3.1).
      semDT: base.semDT ?? false,
    };
    this.#marcarGuardados();
  }

  /** Os dados guardados na ficha, lidos na hora: a relação pode ser invocada com esta janela aberta. */
  get dadosGuardados() {
    return this.ator.system.estado?.dadosGuardados ?? [];
  }

  #vistos = new Set();

  /** Marca os que ainda não tinham aparecido, até o limite de dados de bônus. */
  #marcarGuardados() {
    for (const g of this.dadosGuardados) {
      if (this.#vistos.has(g.id)) continue;
      this.#vistos.add(g.id);
      if (!motivoSemLugar(this.componentes())) this.estado.guardados.add(g.id);
    }
  }

  #aoMudarAtor = null;

  _onFirstRender(contexto, opcoes) {
    super._onFirstRender?.(contexto, opcoes);
    this.#aoMudarAtor = Hooks.on("updateActor", (ator) => {
      if (ator !== this.ator || !this.dadosGuardados.some((g) => !this.#vistos.has(g.id))) return;
      this.#marcarGuardados();
      this.render();
    });
  }

  /**
   * Abre o diálogo e resolve com a configuração escolhida, ou `null` se cancelado.
   * @returns {Promise<object|null>}
   */
  static abrir({ ator, base }) {
    return new Promise((resolver) => new TesteDialog({ ator, base, resolver }).render({ force: true }));
  }

  get title() {
    return `${this.ator.name} — ${this.base.rotuloPericia}`;
  }

  /**
   * Habilidades do ator que se oferecem para este teste (spec §4.5/§6.6). O atributo
   * pareado entra na conta: "quando faz um teste mental" é sobre o atributo, e o
   * jogador pode ter trocado o par no próprio diálogo.
   */
  get extrasDisponiveis() {
    const pd = this.ator.system.recursos?.pd?.value ?? 0;
    const itens = this.ator.items.filter((i) => i.type === "equipamento" && i.system.dadoPericia?.pericia === this.base.chavePericia)
      .map((i) => ({
        id: i.id, nome: i.name, img: i.img, tipo: "dado-extra", passos: 0, dado: i.system.dadoPericia.dado,
        custoPD: 0, semPD: false, ativo: this.estado.extras.has(i.id),
      }));
    return this.ator.items
      .filter((i) => i.type === "habilidade"
        && !(i.system.automacao === "lobo" && i.system.machucadoNaCena)
        && !(i.system.automacao === "sextoSentido" && !i.system.marcadores)
        && !(i.system.automacao === "instinto" && (this.ator.system.recursos?.pv?.value ?? 0) > (this.ator.system.recursos?.pv?.max ?? 0) / 2)
        && i.system.aplicavelA?.(this.base.chavePericia, this.estado.chaveAtributo, this.base.tipoDeTeste))
      .map((i) => ({
        id: i.id,
        nome: i.name,
        img: i.img,
        tipo: i.system.efeito.tipo,
        passos: i.system.efeito.passos,
        dado: i.system.efeito.dado,
        custoPD: custoReal(this.ator, i.system.custoEmPD),
        // Sem PD suficiente a habilidade aparece, mas não deixa marcar: esconder
        // faria parecer que ela não existe naquele teste.
        semPD: custoReal(this.ator, i.system.custoEmPD) > pd,
        ativo: this.estado.extras.has(i.id),
      })).concat(itens);
  }

  /** PD que as habilidades marcadas vão cobrar nesta rolagem. */
  get custoDeExtras() {
    let total = 0;
    for (const id of this.estado.extras) total += custoReal(this.ator, this.ator.items.get(id)?.system.custoEmPD);
    return total;
  }

  /** Os dados que serão rolados com a configuração atual. */
  componentes() {
    const perfilPericia = this.base.pericia;

    let passosPericia = this.estado.passos.pericia;
    const extras = [];

    for (const item of this.ator.items) {
      if (!this.estado.extras.has(item.id)) continue;
      const efeito = item.system.efeito ?? { tipo: "dado-extra", dado: item.system.dadoPericia?.dado };
      if (efeito.tipo === "passo") passosPericia += efeito.passos;
      else if (efeito.tipo === "dado-extra") {
        extras.push({ chave: `extra.${item.id}`, rotulo: item.name, tipo: "extra", dado: efeito.dado });
      }
    }

    const permitirD20 = this.#algumExtraPermiteD20();
    // Gamma: até 2 aumentos por teste, contando os que a ficha já traz (Ímpeto, passo
    // concedido). Redução não tem limite — por isso a da rodada entra depois do corte.
    const limite = limitarPassos(passosPericia, this.estado.passos.atributo, this.base.aumentosDaFicha);
    this.passosCortados = limite.cortados;
    this.aumentosUsados = Math.max(0, limite.pericia) + Math.max(0, limite.atributo) + Math.max(0, this.base.aumentosDaFicha ?? 0);
    // Item que falta, luz da cena e a redução da rodada descem o dado antes dos aumentos.
    const imposto = (this.base.reducaoPassos ?? 0) + somarExigencias(this.estado.exigencias) + Math.min(0, this.base.passos?.pericia ?? 0);
    const reducoes = { pericia: Math.max(0, -imposto), atributo: Math.max(0, -(this.base.passos?.atributo ?? 0)) };

    const lista = [
      {
        chave: `pericia.${this.base.chavePericia}`,
        rotulo: this.base.rotuloPericia,
        tipo: "pericia",
        dado: dadoComPassos(perfilPericia.dadoEfetivo, { reducoes: reducoes.pericia, aumentos: limite.pericia + Math.max(0, imposto), permitirD20 }),
      },
    ];

    // Um atributo puro não pareia com outro atributo (spec §4.1): o teste é o dado
    // dele sozinho, sem o segundo componente automático.
    if (!this.estado.somenteAtributo) {
      const atributo = this.ator.system.atributos[this.estado.chaveAtributo];
      lista.push({
        chave: `atributo.${this.estado.chaveAtributo}`,
        rotulo: game.i18n.localize(`OP2.Atributo.${this.estado.chaveAtributo}`),
        tipo: "atributo",
        dado: dadoComPassos(atributo.dadoEfetivo, { reducoes: reducoes.atributo, aumentos: limite.atributo, permitirD20 }),
      });
    }

    if (this.estado.gastarImpeto) {
      extras.unshift({
        chave: "impeto",
        rotulo: game.i18n.localize("OP2.Impeto.Titulo"),
        tipo: "extra",
        dado: DADO_DO_IMPETO[this.estado.gastarImpeto],
      });
    }

    for (const g of this.dadosGuardados) {
      if (this.estado.guardados.has(g.id)) extras.push({ chave: `guardado.${g.id}`, rotulo: g.rotulo, tipo: "extra", dado: g.dado, motivo: g.motivo });
    }
    this.estado.dadosMao.forEach((dado, i) => {
      extras.push({ chave: `mao.${i}`, rotulo: game.i18n.localize("OP2.Dialog.Teste.DadoAdicional"), tipo: "extra", dado, indiceMao: i });
    });

    // Dados que a ação já traz (o +d6 da esquiva, spec §8.1) entram antes dos
    // extras opcionais: eles são parte do teste, não uma escolha do jogador.
    // Máximo de 2 dados de bônus por teste, também quando o teste é de um dado só.
    lista.push(...[...(this.base.dadosExtras ?? []), ...extras].slice(0, MAX_DADOS_BONUS));
    return lista.slice(0, MAX_DADOS_ROLADOS);
  }

  #algumExtraPermiteD20() {
    for (const id of this.estado.extras) {
      if (this.ator.items.get(id)?.system.efeito?.permitirD20) return true;
    }
    return false;
  }

  /** A janela veste a cor do perfil de quem a abriu. */
  _onRender(contexto, opcoes) {
    super._onRender(contexto, opcoes);
    vestirPerfil(this.element, this.ator);
  }

  async _prepareContext() {
    const componentes = this.componentes();
    const extras = this.extrasDisponiveis;

    return {
      ator: this.ator,
      estado: this.estado,
      // Sem atributo pareado para trocar quando o teste já É de um atributo puro.
      atributos: this.estado.somenteAtributo ? [] : Object.keys(ATRIBUTOS).map((chave) => ({
        chave,
        rotulo: game.i18n.localize(`OP2.Atributo.${chave}`),
        dado: this.ator.system.atributos[chave].dadoEfetivo,
        selecionado: chave === this.estado.chaveAtributo,
      })),
      componentes: componentes.map((c) => ({ ...c, icone: iconeDado(c.dado), ...this.#limitesDoPasso(c), daMao: c.indiceMao !== undefined })),
      dadosAdicionais: DADOS_CONHECIDOS.map((dado) => ({ dado, icone: iconeDado(dado) })),
      // Sem lugar para mais um dado: os botões apagam e a janela diz qual limite foi.
      semLugar: motivoSemLugar(componentes),
      guardados: this.dadosGuardados.map((g) => ({ id: g.id, dado: g.dado, rotulo: g.rotulo, ativo: this.estado.guardados.has(g.id) })),
      // O que já desce o dado: sem isto na janela, o "+" parecia não funcionar.
      motivos: this.base.motivos ?? [],
      aumentosUsados: this.aumentosUsados, maxAumentos: MAX_AUMENTOS,
      extras,
      temExtras: extras.length > 0,
      // Rolar mais do que se soma obriga a escolher depois da rolagem (spec §4.5).
      excedeContagem: componentes.length > MAX_DADOS_CONTADOS,
      noTeto: componentes.length >= MAX_DADOS_ROLADOS,
      passosCortados: this.passosCortados,
      opcoesImpeto: this.#opcoesDeImpeto(),
      bonus: this.#bonus(),
      maxContados: MAX_DADOS_CONTADOS,
      maxRolados: MAX_DADOS_ROLADOS,
      buttons: [
        { type: "submit", icon: "fa-solid fa-dice", label: "OP2.Dialog.Teste.Rolar" },
      ],
    };
  }

  /** O "+" e o "−" só ficam acesos quando mudam o dado: nenhum clique cai no vazio. */
  #limitesDoPasso({ tipo, dado }) {
    const subido = (this.estado.passos[tipo] ?? 0) > 0;
    const noTopo = dado === "d20" || (dado === "d12" && !this.#algumExtraPermiteD20());
    const noLimite = this.aumentosUsados >= MAX_AUMENTOS && (this.estado.passos[tipo] ?? 0) >= 0;
    return {
      semMais: noTopo || noLimite,
      dicaMais: noTopo ? "OP2.Dialog.Teste.NoTopo" : noLimite ? "OP2.Dialog.Teste.PassosCortados" : "OP2.StepUp",
      semMenos: dado === "d4" && !subido,
      dicaMenos: dado === "d4" && !subido ? "OP2.Dialog.Teste.NoPiso" : "OP2.StepDown",
    };
  }

  /** Os gastos de Ímpeto possíveis agora: 1 espaço (+d4) e, na barra de 5, 2 (+d10). */
  #opcoesDeImpeto() {
    return Object.entries(DADO_DO_IMPETO)
      .map(([n, dado]) => ({ n: Number(n), dado, ativo: this.estado.gastarImpeto === Number(n) }))
      .filter((o) => o.n <= this.estado.impetoDisponivel && (o.n === 1 || this.estado.impetoD10));
  }

  /** Bônus da ficha (itens, habilidades) + o combinado na mesa, já com o limite de +2. */
  #bonus() {
    const fontes = this.base.bonus ?? [];
    const soma = somarBonus([...fontes.map((f) => f.valor), this.estado.ajusteNumerico]);
    const comSinal = (n) => (n > 0 ? `+${n}` : String(n));
    return {
      fontes: fontes.map((f) => ({ ...f, valor: comSinal(f.valor) })),
      total: comSinal(soma.total), temTotal: soma.total !== 0, cortado: soma.cortados > 0,
    };
  }

  static #ajustarPasso(_evento, alvo) {
    const alvoPasso = alvo.dataset.alvo;
    const delta = Number(alvo.dataset.delta);
    this.estado.passos[alvoPasso] = Math.clamp(this.estado.passos[alvoPasso] + delta, -4, 4);
    this.render();
  }

  static #alternarImpeto(_evento, alvo) {
    const n = Number(alvo.dataset.espacos) || 1;
    if (!this.estado.gastarImpeto && !this.#cabeMaisUm()) return this.render();
    this.estado.gastarImpeto = this.estado.gastarImpeto === n ? 0 : n;
    this.render();
  }

  /** Cabe mais um dado? Sem lugar, avisa qual limite: nenhum recurso se gasta num dado que não entra. */
  #cabeMaisUm() {
    const motivo = motivoSemLugar(this.componentes());
    if (motivo) ui.notifications.warn(this.#textoSemLugar(motivo));
    return !motivo;
  }

  #textoSemLugar(motivo) {
    return motivo === "bonus" ? game.i18n.format("OP2.Aviso.TetoDeBonus", { max: MAX_DADOS_BONUS })
      : game.i18n.format("OP2.Aviso.TetoDeDados", { max: MAX_DADOS_ROLADOS });
  }

  static #somarDado(_evento, alvo) {
    const { dado } = alvo.dataset;
    if (DADOS_CONHECIDOS.includes(dado) && this.#cabeMaisUm()) this.estado.dadosMao.push(dado);
    this.render();
  }

  static #tirarDado(_evento, alvo) {
    this.estado.dadosMao.splice(Number(alvo.dataset.indice), 1);
    this.render();
  }

  static #alternarGuardado(_evento, alvo) {
    const { id } = alvo.dataset;
    if (this.estado.guardados.has(id)) this.estado.guardados.delete(id);
    else if (this.#cabeMaisUm()) this.estado.guardados.add(id);
    this.render();
  }

  static #alternarExigencia(_evento, alvo) {
    const e = this.estado.exigencias.find((x) => x.id === alvo.dataset.id);
    if (e) e.ativa = !e.ativa;
    this.render();
  }

  static #alternarExtra(_evento, alvo) {
    const id = alvo.dataset.itemId;
    const item = this.ator.items.get(id);
    const custo = custoReal(this.ator, item?.system.custoEmPD);
    if (this.estado.extras.has(id)) this.estado.extras.delete(id);
    else if (custo > (this.ator.system.recursos?.pd?.value ?? 0) - this.custoDeExtras) {
      ui.notifications.warn(game.i18n.format("OP2.Aviso.SemPD", { nome: item.name, custo }));
    }
    // Passo não é dado: só o dado extra precisa de lugar.
    else if (item?.system.efeito?.tipo === "passo" || this.#cabeMaisUm()) this.estado.extras.add(id);
    this.render();
  }

  static async #enviar(_evento, _form, dadosDoForm) {
    if (!this.#resolver) return; // Clique duplo: o primeiro já respondeu, e a janela está fechando.
    const { dt, oposto, chaveAtributo, ajusteNumerico } = dadosDoForm.object;
    this.estado.chaveAtributo = chaveAtributo ?? this.estado.chaveAtributo;
    const componentes = this.componentes();
    this.#resolver({
      componentes,
      dt: (oposto || this.estado.semDT) ? null : Number(dt),
      oposto: Boolean(oposto),
      gastarImpeto: this.estado.gastarImpeto,
      custoPD: this.custoDeExtras,
      ajusteNumerico: Number(ajusteNumerico) || 0,
      passosCortados: this.passosCortados ?? 0,
      habilidades: [...this.estado.extras],
      // Só o que de fato rolou se gasta.
      guardados: [...this.estado.guardados].filter((id) => componentes.some((c) => c.chave === `guardado.${id}`)),
      exigencias: this.estado.exigencias,
    });
    this.#resolver = null;
  }

  async _onChangeForm(_config, evento) {
    // O atributo pareado muda o dado exibido no preview, então re-renderiza na hora.
    if (evento.target?.name === "chaveAtributo") {
      this.estado.chaveAtributo = evento.target.value;
      this.render();
    }
    if (evento.target?.name === "ajusteNumerico") {
      this.estado.ajusteNumerico = Number(evento.target.value) || 0;
      this.render();
    }
    if (evento.target?.name === "dt") this.estado.dt = Number(evento.target.value);
    if (evento.target?.name === "oposto") this.estado.oposto = evento.target.checked;
  }

  _onClose(opcoes) {
    super._onClose(opcoes);
    if (this.#aoMudarAtor !== null) Hooks.off("updateActor", this.#aoMudarAtor);
    this.#resolver?.(null);
    this.#resolver = null;
  }
}
