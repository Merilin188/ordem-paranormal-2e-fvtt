# Ordem Paranormal 2 — Sistema Foundry VTT

> Memória do projeto para agentes de código. Cópia de `CLAUDE.md` — **os dois precisam
> ficar em sincronia.** Só ponteiros e convenções; o conteúdo vive em `docs/`.

## Leitura antes de trabalhar

1. `docs/op2-playtest-spec-foundry.md` — **a fonte da verdade das regras.** Toda decisão
   mecânica cita uma seção dela (`spec §4.2`).
2. `docs/ROADMAP.md` — fase ativa e critério de pronto.
3. `docs/ARQUITETURA.md` — antes de criar arquivo novo.
4. `docs/LACUNAS.md` — antes de implementar regra ambígua.
5. `docs/ESTILO-VISUAL.md` — antes de mexer em CSS ou template.

O PDF do playtest fica em `docs/` mas **não é commitado** (`.gitignore`). Ele é a fonte
da spec e das amostras visuais; extraia dele em vez de adivinhar.

## Estado

**Fases 1 a 4 fechadas; compêndios fechados; os dois atos montados do PDF do mestre.**
O texto do livro não entra no pacote (Licença da Comunidade): o sistema leva o
**extrator** (`module/extrator/`) e a janela *Aventuras do playtest*
(`module/aventura/`) lê o PDF do mestre no navegador, monta cada ato como um único
`Adventure` e guarda no compêndio do mundo `world.op2-aventuras`. Ato I (`Ato I — O
Porão`): cena murada, trilha, pré-gerados, handouts, 31 pontos com 87 linhas de quadro,
10 desafios, itens de mesa, roteiro e maldição rodada a rodada. Ato II (`Ato II — O
Porão`, só do PDF completo): cena com as paredes transportadas, os cinco agentes,
handouts e Compêndio em PDF, áudios EMF, as dez ferramentas, 25 pontos com 63 linhas e
o setor de ferramentas (44 leituras), 3 desafios, roteiro, mecânicas de mestre e a
maldição como evento parado (o gatilho ali é quebrar o Ídolo, p. 87). O extrator é
byte-idêntico ao gabarito Python na revisão 1 do PDF e lê a 1.1 e o gratuito —
`.claude/skills/revisar-extrator/` é o roteiro para a próxima revisão. **Nenhuma arte do
livro entra no sistema:** cada aventura declara em `flags.extras` o que espera do zip
da editora (o gratuito do Ato I, o de assinante do Ato II) e o importador
(`module/ui/extras-aventura.mjs`) pede o zip e sobe para `worlds/<mundo>/ato-*/`. Os
únicos compêndios embarcados são os de regras (habilidades, ocupações, ferramentas);
pré-gerados, cena, handouts e trilha vão em `assets/aventura/fontes-ato-*.json`, para
dentro da aventura. O selo da licença (`assets/licenca/`) é o único arquivo da editora
no pacote. Pronto para a rodada de teste manual que fecha a v1.
**Playtest Gamma aplicado** (dezembro/2026): regras na seção 14 da spec, decisões no fim
de `docs/LACUNAS.md`. Não há chave Beta/Gamma.
**Versão:** 0.0.1 (a v1 é decisão de release).
**Próximo:** o que o playtest ainda não publicou (NEX, progressão, traumas
permanentes). **v13 e v14 exercitados pelo e2e** (13.351: 532 verificações; 14.363:
570) — o bundle da cena leva os dois formatos de fundo, e o que só existe no v14 (níveis,
`Collection#every`, `Note.author`) é tratado com guarda dos dois lados.

## Convenções

- **Regra de ouro: revisar antes de entregar.** Toda mudança de tela é olhada
  renderizada (`npm run preview`, e2e ou o HTML lado a lado com um componente que já
  funciona) e reaproveita a classe/partial do equivalente em vez de inventar estilo.
  Procure efeito duplicado: `mostrarDados3D()` + `rolls` na mensagem faz o Dice So
  Nice rolar os dados DUAS vezes — card com dados já mostrados vai sem `rolls`.
- **Regra de ouro: dado alterado tem motivo.** Toda automação que muda um dado (passo,
  dado extra) escreve no card o motivo e o que mudou (`roll.options.ajustes`).
- **Identificadores em pt-BR**: tipos, chaves, funções (`personagem`, `pericias`, `stepDie`
  é exceção por ser termo técnico consolidado). Comentários e docs em pt-BR.
- **Sem `template.json`** — sempre `TypeDataModel`.
- **Sem Active Effects** — a escada de dados não é aditiva. Passos vão para `stepMod` e
  são resolvidos em `prepareDerivedData()`. É também o que mantém v13 e v14 compatíveis.
- **ApplicationV2 / DocumentSheetV2** em tudo. Nada de AppV1.
- Prefixo CSS `.op2-*`, variáveis `--op2-*`, tudo dentro de `@layer system`.
- i18n namespace `OP2.*`. `lang/pt-BR.json` é primário, `lang/en.json` espelha — o teste
  `module/tests/i18n.test.mjs` falha se divergirem.
- **O jogo é em pt-BR.** `aplicarIdiomaPadrao()` em `module/op2.mjs` põe pt-BR para quem
  nunca escolheu idioma. Ele grava a chave `core.language` no `localStorage` em vez de
  mexer no default do setting: o core só registra `core.language` *depois* do hook
  `init` e resolve o idioma logo em seguida, sem hook no meio. A interface do próprio
  Foundry só fica em português com o módulo `pt-BR`, que o manifesto recomenda.
- **Investigar tem dois passos no Gamma** (p. 74; spec §6.3, `cena/investigar.mjs`; nos comentários
  antigos, "passo 2" é a escolha da perícia e "passo 3" é Observar/Examinar, a contagem do Beta).
  Um card só no chat: o jogador escolhe UMA perícia do ponto (sem DT); o mestre recebe a
  janela com as linhas dela, marcado o que o dado alcança, e envia; depois o jogador
  escolhe **Observar** (outra perícia, sem rolar) **ou Examinar** (rola a do passo 2) —
  um tira o outro, e a ação acaba. Examinar perde 1 PD quando nada é novo; o passivo não
  conta. `examinar()` (passivo + rolagem juntos, o Alpha) fica só para macro.
  O card é **público**; o texto das linhas vai em `data-op2-segredo` (o hook do chat
  troca pelo aviso "descobriu alguma coisa" para quem não é dono) e os botões de quem
  age em `data-op2-so-dono` (os outros veem desabilitados). Como `data-op2-gm`, isso
  esconde do DOM — não é segredo de verdade, e o texto do ponto já está no cliente.
- **Três estados por linha do quadro:** oculta (`oculta`; na tela "Oculta" — antes
  "Rascunho"), descobrível (padrão, o único que Examinar acha) e aberta (`aberta`, o
  jogador vê sem gastar ação). Oculta só chega a alguém pela janela do mestre. A pista é
  de quem achou (revelação por personagem); **contar ao grupo** (`contadaPor`) é o
  jogador tornando a dele visível para a mesa — vale como aberta, com o nome dele. Não
  é a ação Compartilhar (spec §6.5), que é o teste do aliado por uma pista nova.
- **Marcador no mapa é nota sem diário: mexe em três coisas do core.** O ponto vira
  `Note` da cena (`module/cena/marcadores.mjs`). (1) O core esconde do jogador toda nota
  sem diário cujo autor seja mestre — por isso ela nasce com `author: null`. (2) Quem
  decide a visão é o nosso `isVisible`: acende quando o ponto não está oculto na
  investigação. (3) `Note#_canView` devolve `false` sem diário, e aí o gerente de mouse
  **nem chama o duplo clique** — sem sobrescrever isso, o marcador fica inerte no mapa.
- **O inventário entra no teste pelo papel do item** (`cena/itens-regras.mjs`: gazua, maleta,
  óculos… reconhecidos pelo nome). A regra é pura; quem rola passa `uso` ao `rolarTeste`.
- **Arsenal da Van** (`cena/arsenal-van.mjs`): o estoque é a pasta de itens "Arsenal da Van"
  do mundo; o estado é um setting e só o mestre escreve, em fila (peça única não duplica).
  Pegar e devolver são **rascunho** (`planos`, um por agente); o inventário só muda ao
  confirmar. Troca não tem contador: são os itens marcados com a `visita` atual.
- **Toda descrição no mundo é o texto do livro na íntegra** (item, habilidade, ponto de interesse,
  item achado em cena, NPC, criatura, cena), extraído do PDF do mestre por script e conferido;
  nunca resumo. Dica nossa vai à parte, sob "No sistema". No pacote, só mecânica (nomes e números).
  **Exceção:** dica de regra dentro da pista ("(dano de corte)") sai do texto que o jogador lê e
  vai para a descrição contextual, que é só do mestre. Erro evidente do livro se corrige.
- **Cena já jogada se arquiva** (`cena/arquivo-cenas.mjs`): sai do topo dos seletores e nunca
  é a escolhida ao abrir o painel. Seletor de cenas novo usa o partial `seletor-cenas`.
- **Criatura que prende marca o efeito** (`presoPor`, uuid dela, em `definirCondicao`): ao zerar uma
  fase ou escapar, `soltarPresos()` tira só o que ela pôs.
- **Munição se lê, não se conta:** número no painel da tela (`ui/painel-municao.mjs`) e no
  card do ataque. Nada em cima do token (testado em uso real e recusado).
- **Quem gasta a Prontidão se escolhe** (`pedirProntidao()` em `module/cena/poderes.mjs`, a mesma janela no teste, no
  oposto e no Examinar): `game.user.character` só pré-seleciona. O limite é por rodada, ou por teste se nada conta rodadas.
- **"Aguardar pra agir" está desligado, não apagado.** No Gamma a Prontidão é só a troca de
  um dado; `AGUARDAR_ATIVO` (`poderes-regras.mjs`) religa a fila, a janela e a declaração.
- **Ímpeto se declara antes de rolar, sempre** (decisão da mesa): só na janela de teste. Nada de oferecer o gasto depois
  de ver os dados. Por isso teste de jogador não usa `rapido: true`: pularia a janela e a chance de declarar.
- **Dado guardado para um teste** (`estado.dadosGuardados`, relação invocada): já vem marcado na janela de teste e sai da
  ficha quando rola. Quem quiser dar um dado para depois usa esse caminho, não um lembrete no chat.
- **Relação devolvida pelo mestre** (`cena/relacoes-mestre.mjs`): tudo passa por `marcarInvocada(…, false)`, que tira também
  o dado dado a quem foi ajudado (`origem` em `dadosGuardados`).
- **Quem ajusta os dados de esconderijo é "Trusted Player" ou mestre** (`podeAjustarDados`). A ação de mestre recebe quem pediu
  no 2º argumento, vindo do servidor (`ui/socket.mjs`): regra de cargo se confere ali, não só no botão.
- **NPC e criatura têm todas as perícias**: a ficha declara as treinadas e `periciasSemTreino()` completa com d4. Seletor novo de
  perícia usa `chavesDoAtor()`. O dado das não declaradas vai com `semCampo` (sem `<select>`), senão o `submitOnChange` as gravava.
- **Ataque sem alvo é `SEM_ALVO`** (`cena/acoes-combate.mjs`), não `null` (que é desistir). Só o ataque pede com `semAlvo: true`;
  o que depende de quem apanha (defesa, condição, Fintar) não roda.
- **Zona é região da cena com nome "Zona: X"** ("Zona do mestre: X" não aparece para o
  jogador). Trocar de zona só acontece na virada da rodada (`cena/zonas.mjs`). As adjacentes saem
  do desenho: regiões que se encostam (folga pequena vale); duas áreas soltas são duas regiões.
  No combate (nunca fora dele), `preMoveToken` corta o arraste na borda e abre o pedido, do jogador
  e do mestre (`cena/movimentar-se.mjs`). Para o mestre só `dragging`/`keyboard`: o que o sistema move
  sai do cliente dele. O tracejado com os nomes é nosso (`cena/zonas-mapa.mjs`), não Drawing.
  **Fora do combate, nada na tela do jogador entrega que há zonas** (mapa, janela, aviso, card): evita
  metagame. Texto novo que cite zona passa por `emCombate(cena)`. `nextRound` espera o mestre decidir as trocas antes de virar.
- **Quadro Mental** (`module/mesa/`): cada investigação é um diário na pasta "Quadros Mentais".
  **O Foundry manda todo documento do mundo a todo cliente**, com ou sem permissão; por isso o que o jogador não
  pode ver (evidência oculta, investigação em preparação, até o nome dela) fica num arquivo de nome sorteado
  (`worlds/<mundo>/mesa/cofre/`) e só vai por socket a quem pode. Nunca grave segredo em flag. Imagem posta na
  mesa é copiada com nome sorteado: o caminho original diz o que é. Escrita passa por `mudar()` (fila no mestre).
- **Investigação ligada ao quadro** (`mesa/ligacao.mjs`, regras puras em `ligacao-regras.mjs`): a mesma régua do
  painel do jogador decide o que vai e para quem. **Vê o quadro quem é participante E com a investigação em jogo**
  (`participa()`, `mesa/dados.mjs`); sem investigação ligada, só o mestre. Ponto novo só entra confirmado pelo mestre
  (`liberados` na flag `quadro`, janela `mesa/pontos-no-quadro.mjs`); fora de jogo o papel volta ao cofre ("guardado:").
  Mudou o que está em jogo? O hook é `op2.emJogo`. Ids fixos por ponto e pista: nada em dobro, e o apagado à mão
  não volta. Quem desfaz uma descoberta chama `tirarDoQuadro()`; encerrar a cena não chama.
  Texto vira post-it, imagem vira foto e áudio vira `fita`, cada um com id próprio (`fotoDaPista`, `somDaPista`).
  Foto e áudio são **handout**: entram com o ponto, ocultos (`espera`), e a descoberta só muda quem vê e quem assina.
  **Item que chega a uma ficha** (hook `createItem`, `cena/itens-pista.mjs`) fica em `itensEntregues` do ponto e vira foto
  (`idDoItem`); quem entrega item por código usa `copiaDoItem()`, que marca a origem.
  A foto da **transição de cena** entra oculta: só o mestre a libera, no papel (`fotoAVista`); a sincronia não desfaz isso.
- **Zoom de leitura** (`mesa/zoom.mjs`): o mesmo no livro e no "Ver de perto". O papel muda de tamanho de verdade, sem
  `transform`, para a imagem e o texto ficarem nítidos e as caixinhas continuarem certas no clique.
- **Toca-fitas** (`mesa/fita.mjs`): quem toca, e onde parou, vive no módulo, não no elemento (o papel é refeito a cada
  mudança). Uma fita por vez, só nesta tela. Os botões só mudam o estado; quem mexe no som é `obedecer()`, em série: o
  Foundry ignora `play()` no meio de outra ordem e quebra ao retomar áudio de mais de 10 min (`longo()` fala com o elemento).
  O volume (`fitaVolume`) é de cada computador.
- **Ferramenta da Ordem passa pelo mestre** (`cena/ferramenta-mestre.mjs`): quem usa chama `pedirAoMestre()`; o estado vive na
  flag `ferramenta` da mensagem. O ponto guarda `ferramentas` (texto), `midias` (imagem e áudio) e `leituras` (outras
  descobertas); `pecasDaFerramenta()` junta tudo em peças com id fixo (`f-<ferramenta>-<leitura>-<tipo>`), e a peça anda
  pelos mesmos caminhos da linha do quadro (`infosReveladas`, contar ao grupo, Quadro Mental) via `linhaDoPonto()`.
  A linha do quadro também tem `imagem` e `audio`: todo card ou painel que a mostra usa `pistaEmHtml()` (`cena/leituras.mjs`).
- **Lista no modelo de dados: `initial: () => []`, nunca `initial: []`.** O Foundry entrega a mesma lista a todo
  documento sem o campo, e mudar um muda todos. Há teste para isso.
- **Lista vazia de "Em jogo" é escolha do mestre**, não mundo antigo: migração olha se o setting já foi gravado, nunca
  se está vazio (`migrarInvestigacoesAtivas`). O erro punha todas as cenas à vista dos jogadores a cada F5 do mestre.
- **Automação que só pode acontecer uma vez pergunta `souOMestre()` ou `fuiEu()`** (`ui/janelas.mjs`), nunca
  `activeGM` direto: a mesma pessoa pode estar em duas janelas. No `init`, `game.user` ainda é nulo: nada de socket.
- **Equipar passa por `equipar()`** (`cena/equipar.mjs`): mão, roupa, custo no conflito e card. Bônus e luz só valem
  com o item em uso. Usar algo guardado chama `garantirNaMao()`. A lanterna é um ActiveEffect com `token.light.*`.
- **Luz da cena** (`cena/itens-exigidos.mjs`, conta em `planoDaLuz`): o escuro do mapa manda e os testes o leem;
  a flag `luz` só existe quando o mestre separa os dois.
- **Luzinhas do mapa** (`ui/luzinhas.mjs`): a flag `luzinhas: { arquivo, estilo }` da cena aponta um JSON do mundo com
  as posições. Nada do mapa vai no pacote, e só token visível nesta tela apaga a luz embaixo dele.
  O confronto em fases muda o humor delas (`luzinhas-clima.mjs`, puro): cada tela calcula, nada é gravado.
- **Névoa** (`module/ui/nevoa.mjs`): flag `nevoa: { arquivo, forca?, velocidade? }` na cena; a imagem (só a névoa do mapa,
  borrada, com transparência) fica no mundo, nunca no pacote. É um shader em `canvas.primary`.
- **Nome de NPC é "???" para o jogador** (`mesa/rostos.mjs`) no token, no chat, no combate e em toda janela `op2`.
  Janela cujo texto vem do mestre para o grupo põe `semMascara = true`. A máscara é só da tela.
- **Decisão do mestre vai para todos os mestres**, com `perguntarAosMestres()` (`ui/socket.mjs`): o
  `activeGM` pode ser um segundo login que ninguém está olhando.
- **`controle-dado.hbs` precisa de `die` no contexto.** Sem ele nenhum `<option>` fica marcado e o
  `submitOnChange` de qualquer campo grava d4 em todos os dados da ficha.
- **Jogador não escreve em documento de mundo.** POI e Desafio são Items de mundo:
  passe por `comoMestre()` (`module/ui/socket.mjs`), que executa no `activeGM`.
- **`dragDrop` em `DEFAULT_OPTIONS` é do AppV1** e o AppV2 ignora em silêncio. No V2,
  construa `DragDrop.implementation` num getter `_dragDrop` e religue em `_onRender`.
- **`OP2Roll` entra em `CONFIG.Dice.rolls` com `push`, nunca `unshift`.** O primeiro da
  lista é a classe padrão de TODA rolagem do jogo (`/r 1d8`, módulos de dados); com o
  OP2Roll na frente, uma rolagem comum era renderizada pelo template do teste e saía
  vazia no chat.
- **Card com rolagem própria (Examinar, sobrecarga) mostra a falha crítica.** O partial
  `partials/falha-critica.hbs` leva o desfecho e o botão do mestre; `chat/dano.hbs` é o
  card de dano avulso. Nunca `roll.toMessage()` cru: o card do core não diz o que é.
- **Evento com roteiro conta as rodadas a partir do gatilho.** A maldição do Ato I não
  começa na rodada 0 da cena: começa quando o grupo acha o Ídolo. O roteiro é o Item
  `evento` (rodadas relativas + `rodadaInicial`), vinculado à investigação; disparar é
  ato de mestre, no painel.
- **O sistema fala pelo socket, e o manifesto precisa declarar isso.** Sem
  `"socket": true` no `system.json`, o servidor não relaia `system.<id>` e tudo que
  passa por `comoMestre()`/`paraTodos()` some — só que o mestre executa direto, então
  o bug só aparece com dois clientes.
- **`paraTodos()` não roda em quem chama.** Quem emite precisa fazer também a parte dele.
- **O que a criatura segurou é segredo do mestre.** Resistência, redução, imunidade, PV perdido e fase nunca saem em
  card ou aviso que o jogador veja: `avisarDano()` (`dice/falha-critica.mjs`) só fala com mestre.
- **Jogador só aplica na própria ficha.** Botão de card que mexe em ator passa por `daFichaDeOutro()` (`ui/chat.mjs`),
  na tela e de novo no clique. Botão novo desse tipo entra na lista de lá.
- **Card só do mestre nasce no cliente do mestre.** Sussurro criado pelo jogador tem o
  jogador como autor, e o Foundry mostra toda mensagem ao próprio autor — o "só você vê"
  do Interagir apareceu para o jogador. Bastidor (contextual, perguntas do hack social,
  senha) vai por `enviarCardAoMestre()` (`module/ui/card-mestre.mjs`), pela ponte
  `comoMestre()`; `data-op2-gm` só esconde do DOM, não é segredo.
- **O core arredonda `button` e deixa a janela translúcida.** Botão pequeno nosso pede
  `border-radius: 0`; janela do sistema fixa fundo opaco e `backdrop-filter: none`.
- **O texto do livro não entra no pacote, nunca.** Nem em compêndio, nem cifrado. O que
  o sistema embarca é o extrator; o texto vem do PDF do mestre, na hora. Os scripts de
  `scripts/ato-*` e `scripts/extrator/` escrevem em `build/` e em
  `packs/sources/ato-*-aventura/`, que o `.gitignore` mantém fora — e o release tira
  do manifesto os packs sem banco.
- **Documento embutido preso a nível que a cena não tem some do mapa.** No v14 parede,
  luz, som, nota e token levam `levels: [id]`; a cena capturada do mundo de alguém vem
  com o id do nível DELE (`defaultLevel0000`), e a cena montada do pacote cria o nível
  com outro id — 36 das 39 paredes do Porão ficaram invisíveis. `comNivel()`
  (`scripts/aventura/fontes.mjs`) religa tudo ao nível que cria, e `importar-cena.mjs`
  nem grava `levels`. O e2e confere as paredes desenhadas no canvas, não só contadas.
- **O `system.json` do repositório não tem `manifest` nem `download`.** O release
  (`release.yml`) injeta os dois no manifesto publicado. Com eles no repo, o Foundry
  oferecia "Update" para a cópia symlinkada e extraía o zip da release POR CIMA da
  pasta de desenvolvimento (aconteceu: `system.json` reescrito pelo setup do v13).
  Nunca clique em "Update" num sistema symlinkado; nunca instale pelo `POST /setup`
  com o symlink no lugar.
- **A ficha do personagem tem três formatos** (`_ficha-tamanhos.scss`): larga, larga e baixa (notebook) e estreita, de uma coluna.
  Quem decide é o tamanho da janela, por container query (`op2-ficha` na largura, `op2-ficha-miolo` na altura). A coluna de
  perícias é também a aba `pericias`, que só aparece na estreita. O limite de 700 px está no CSS e no JS (há teste).
- **Toda janela do sistema leva `op2` na raiz e rola pela regra global** (`_base.scss`:
  `max-height` na janela, `overflow-y: auto` no `.window-content`). Nada de mecanismo
  próprio de rolagem por janela. Janela nova entra no bloco do e2e "cabe na tela e rola
  por dentro", que enche cada tipo de janela — a ficha do ponto ficou anos sem rolar.
- Commits: Conventional Commits, em português.
- Nunca commitar direto na `main` — sempre feature branch.

## Rodando local

```bash
npm install
npm run setup        # symlink -> ~/Library/Application Support/FoundryVTT/Data/systems/
npm run watch:css    # sass em watch
npm run check        # lint + testes + build do CSS — rode antes de commitar
npm run pack:build   # compila os compêndios de packs/sources/ (não versionados: rode depois de clonar)
npm run ato-i:gerar-cena  # deriva as paredes do Porão comparando os três mapas
npm run ato-i:cena   # traz a cena do seu mundo de volta para packs/sources/
node scripts/extrator/rodar.mjs <pdf> [gabarito] --texto --completo  # extrai os dois atos para build/js/
npm run ato-i:gerar-aventura && npm run ato-ii:gerar-aventura   # os Adventures locais, para o e2e
npm run posicoes -- --ato ato-i --mundo op2-meu   # marcadores e tokens de uma cena do mundo → posicoes.json
npm run ato-ii:cena -- --mundo op2-meu   # paredes, luzes, sons da cena do Ato II de volta para packs/sources/
npm run ato-ii:gerar-cena   # ou: paredes, luzes, grade, escuridão e marcadores do Ato I → cena do Ato II
npm run reparar-pastas -- <mundo>   # refaz as pastas de compêndio de um mundo
```

No Foundry: **Configurações → Configurar Aplicação → Hot Reload**. Com isso, `F5`
recarrega CSS e templates sem reiniciar o servidor. Mudança em `.mjs` exige `F5` também.

### Preview da ficha sem o Foundry

```bash
npm run preview        # gera preview.html
open preview.html
```

`scripts/preview.mjs` instancia a ficha **de verdade** com os stubs de teste, então o
contexto vem do mesmo `_prepareContext` que roda no jogo. Serve para iterar em CSS e
layout depressa. **Não** reproduz o chrome da janela, o sistema de abas do core nem o
tema do usuário — não dá nada por validado só porque o preview está bonito.

### Testar nas duas versões

O sistema declara `minimum: 13, verified: 14`. Toda mudança que toca API do Foundry
precisa passar nas duas.

- **v14** — `/Applications/Foundry Virtual Tabletop-14.app`, User Data em
  `~/Library/Application Support/FoundryVTT`.
- **v13** — `/Applications/Foundry Virtual Tabletop-13.app` (entrada `main.js`), User Data
  próprio. Para o e2e, `scripts/e2e/README.md` (porta 30013, `/tmp/fvtt-e2e-v13`). Para
  desenvolver nele, instale pelo manifesto da release em vez de symlinkar: dois Foundry
  no mesmo `packs/` disputam o LevelDB.
- O que quebrou no v13 e agora tem teste: `Playlist.fade` precisa ser positivo, a cena
  lê o fundo por `background` (não `levels`), `Collection` não tem `every`, `Note` não
  tem `author`, packs compilados por um v14 não abrem ("core version newer").

**Nunca abra o mesmo mundo nas duas versões.** A migração do v14 é irreversível: um mundo
aberto no v14 não volta para o v13. Mantenha mundos de teste separados.

O servidor do Foundry v14 exige **Node 24**. O `npm test` do projeto roda em Node 22+.

## Testes

### Offline — `npm test`

`node --test`, sem runner externo:

- `escada.test.mjs` — piso, teto, d20, passos compostos.
- `analise.test.mjs` — RA/RB, crítico, falha crítica, precedência sobre a DT.
- `investigacao.test.mjs` — as duas leituras da coluna DT, custo de PD, sobrecarga.
- `desafios.test.mjs` — Arrombar, dano de Alcançar, Destrancar (avaliação de palpite).
- `ferramentas.test.mjs` — escada do Laboratório Portátil, tabela do Rádio Modificado.
- `ferimentos.test.mjs` — escada de DT 7/10/13/16, quando o teste é devido, passos de Ajuda.
- `combate.test.mjs` — teste oposto, dano RA/RB, esquiva que anula, empate.
- `i18n.test.mjs` — paridade pt-BR/en e chave inexistente usada no código.
- `carga.test.mjs` — todo módulo importa, todo template compila, manifesto consistente.
- `extrator.test.mjs` — a grade (linhas, colunas, vazias) e `lerTabela` nos casos que
  mais quebram: DT com alternativa, rótulo compartilhado, número de página.
- `aventura.test.mjs` — `montarAtoI`/`montarAtoII` com um ato sintético: vínculos,
  pastas, ids estáveis, handouts das duas revisões.
- `npc.test.mjs` — a perícia do NPC a partir do diálogo: chave do sistema, Aptidão sem
  ponto na chave, "Outra" em slug.
- `acoes-app.test.mjs` — a janela de ações fecha depois da ação e fica quando cancelada.
- `ligacao-quadro.test.mjs` — o que a investigação leva ao Quadro Mental, para quem, e o que nunca vai.
- `luzinhas-clima.test.mjs` — o clima de cada fase, o que não entrega a luta e o limite contra estrobo.
- `nevoa.test.mjs` — limites da flag e deriva lenta, sem salto.
- `luzinhas.test.mjs` — onde cada luz cai, o ritmo do pisca-pisca e o que some embaixo do token.
- `quem-ve-e-aplica.test.mjs` — quem vê o quadro, quem clica no botão do card, aviso só do mestre.
- `equipar.test.mjs` — mãos, roupas, custo no conflito, lanterna e janelas duplicadas.
- `mesa.test.mjs` — o Quadro Mental: o que vai para o cofre, o que cada um pode mudar, geometria,
  borracha, lugar vazio, chave do rosto.
- `ajustes-da-mesa.test.mjs` — dado adicional, ataque sem alvo, relação, ajuste do esconderijo e tamanhos da ficha.
- `filtros-painel.test.mjs` — os chips do painel (visibilidade, progresso, mapa, perícia,
  abordagem), a ordem e o progresso do ponto.

### Dentro do Foundry — `npm run e2e`

Sobe o sistema num Foundry de verdade e confere o que os testes offline não alcançam:
sanitização do conteúdo de chat, contexto real das fichas, hooks depreciados, CSS
aplicado e texto cortado. Precisa de Node 24 e de um Foundry descartável rodando —
o passo a passo está em `scripts/e2e/README.md`.

**Um Foundry por vez.** O e2e symlinka este repositório, então ele e o seu Foundry
abrem os mesmos bancos de `packs/`. LevelDB aceita um processo só: com o e2e no ar, o
seu app sobe o mundo **sem compêndio algum**, e sem erro nenhum na tela. `pkill -f
"port=30099"` antes de abrir o app; `lsof packs/*/LOCK` confirma que soltou.

Rode antes de fechar qualquer fase. Foi ele que pegou o sanitizador removendo `<svg>`
dos cards de chat e o `{{actor.name}}` vazio na ficha.

### Prints do README — `node scripts/e2e/capturar.mjs`

Monta um mundo de demonstração no mesmo Foundry descartável e fotografa as telas em
`docs/img/`. Nenhuma imagem do README é mockup; se a interface mudar, rode de novo.

**Regra:** mexeu em ficha, painel, janela de ações, card de chat ou qualquer tela que o
README mostra? Rode `capturar.mjs` e commite os prints junto com a mudança. README com
print velho mente sobre o sistema — e é a primeira coisa que alguém vê.

`module/tests/stub-foundry.mjs` tem stubs mínimos da API — o suficiente para carregar os
módulos fora do Foundry. Não simula comportamento: lógica de regra fica em módulos puros
(`dice/escada.mjs`, `dice/analise.mjs`) justamente para ser testável de verdade.

## Agentes

`.claude/agents/` tem briefings especializados. `.claude/commands/` tem `/feature`,
`/verify`, `/handoff` e `/rule`.

`AGENTS.md` é a cópia deste arquivo para o Kimi Code — **mantenha os dois em sincronia**.

## Regras em uma tela

Dois dados somados (perícia + atributo), DT padrão 10 (ataque, lesão e trauma: 7). Escada d4→d12; tudo é passo, nunca
`+N`. RA/RB = maior/menor valor rolado. Crítico = dois dados iguais ≥ 6, ignora DT. Falha
crítica = todos em 1, ignora DT, rola 1d8 na tabela. Até 4 dados rolados, 3 somados.
Investigação compara o *tamanho* do dado contra a DT, sem rolar; Examinar rola e custa
1 PD se não trouxer informação nova.
