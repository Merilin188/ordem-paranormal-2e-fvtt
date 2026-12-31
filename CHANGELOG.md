# Mudanças

Formato: [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).
Versões seguem [SemVer](https://semver.org/lang/pt-BR/).

## [Não publicado]

- **A ficha do personagem cabe no notebook**: com a janela baixa, o cabeçalho encolhe (atributos, PV e PD lado a lado) e
  as abas ficam sempre inteiras; antes elas eram espremidas até os nomes saírem cortados. A ficha abre do tamanho que cabe
  na tela, nunca maior.
- **Versão estreita da ficha**: abaixo de 700 px de largura ela vira uma coluna só, com as perícias numa aba e as abas
  presas no alto. O botão das duas colunas, ao lado do fechar, encolhe a ficha para o lado da tela e a devolve.
- **Todas as perícias na ficha da criatura e do NPC**: as que a ficha não traz aparecem como sem treino (d4 + atributo),
  com as que as ações dos agentes costumam pedir à vista. Trocar o dado passa a perícia para as treinadas. O teste oposto,
  o estendido, a perseguição e o Procurar também oferecem todas.
- **Relações dos agentes, para o mestre**: um botão na barra do mestre mostra quem já invocou o quê e devolve uma
  invocação (com o dado que ela guardou, inclusive o que foi para quem recebeu ajuda), ou marca uma que ficou de fora.
- **Só jogador de confiança ajusta os dados de esconderijo**: o lápis aparece para "Trusted Player" e para o mestre, e o
  pedido de quem não é também é recusado do lado do mestre.
- O menu que troca o dado já não sai cortado quando o dado está encostado na borda da janela.
- Criatura sem Percepção na ficha procura com d4, o dado de quem não tem treino; a tabela da furtividade usava d6.
- **Dado adicional em qualquer teste**: a janela de teste tem uma fileira de dados, do d4 ao d20, para quem rola somar o
  que o mestre concedeu. Até dois dados de bônus por teste, quatro rolados no total; o card diz que o dado foi somado à
  mão. O ataque da criatura tem o mesmo campo.
- **Atacar sem alvo**: ao escolher o alvo, "Atacar sem alvo" serve para objeto, armadilha, porta. A janela pede o que é e
  o tamanho, que já dá a DT da tabela (dá para mudar), e o card traz o dano; só o mestre vê a RD e os PV da tabela. Vale
  para personagens e criaturas.
- **Invocar uma relação pela ficha**: o botão "Invocar", na aba Relações, mostra os benefícios do grau, aplica o escolhido
  e marca a relação como invocada. O dado fica guardado e já vem marcado na próxima janela de teste; ajudar dá o passo e
  o dado à pessoa; motivar rola e recupera os PD dela. Desmarcar "Invocada" devolve.
- **Teste estendido: "Abrir para todos" e um ícone na tela**: enquanto o teste acontece, um ícone abre e fecha a janela,
  como na furtividade e na perseguição. O mestre também pode pôr a janela de volta na tela de todos.
- **Clicar numa perícia agora abre a janela do teste** (Shift rola direto): Ímpeto e dado adicional se declaram antes de
  rolar, e o clique que rolava na hora não dava essa chance. Os testes da perseguição também passam pela janela. Quem
  prefere rolar com um clique inverte em "Clique abre o diálogo de teste", nas configurações.
- **Ímpeto mais à vista na janela de teste**: a opção agora vem no topo, com o quanto o personagem tem.
- Em "Escolha os dados", o dado já não vaza da moldura do botão.
- Toda pergunta de confirmação responde "Sim" e "Não" em português, mesmo sem o módulo de tradução do Foundry.
- A janela de invocar relação usa a cor do perfil do personagem.
- Crítico de um ataque sem dano numérico já não mostra uma conta que dava zero.
- **Dados de esconderijo ajustáveis à mão**: o lápis ao lado dos dados muda valor e tamanho, tira, soma do d4 ao d20 e
  devolve o que acabou de ser descartado. O chat avisa quem ajustou, sem os números.
- **Corrigido**: num teste só de atributo com dois dados de bônus, o Ímpeto era gasto e o dado não rolava; uma habilidade
  que só muda o passo era recusada com quatro dados; o empate ao Distrair o algoz saía como sucesso no card e falhava
  mesmo assim; o teste de atributo aparecia com o nome técnico no lugar de Físico, Mente ou Emoção.
- **Corrigido: a observação do ataque da criatura aparecia para os jogadores.** Ela ia no título do card, cortada; agora
  o card leva só o nome do ataque, e a observação fica na ficha da criatura, que só o mestre vê.
- **Corrigido: encerrar ou resetar uma cena apagava as descobertas das outras.** As fichas dos participantes perdiam o
  que tinham achado em qualquer cena; agora saem só as pistas e os pontos da cena que acabou.
- **Zoom de leitura no Compêndio e no "Ver de perto"**: roda do mouse, botões − e + com a porcentagem, teclas + − 0, e
  arrastar para andar pelo papel, de 100% a 500%. No livro, dois cliques no papel aproximam ali; no "Ver de perto", um.
  Dá para marcar e escrever com a página ampliada, e o zoom continua ao virar a folha. O livro também abre maior, do
  tamanho que a tela permitir. Clicar no papel não solta mais o teclado: Esc fecha só o papel, não o quadro.
- **Uma lista vazia não é mais dividida entre documentos**: num campo que ainda não existia no mundo, anotar num ponto
  anotava em todos (um item de uma cena aparecia no quadro de outra). Vale para todos os modelos de dados.
- **Fotos e fitas de áudio entram no quadro com o ponto, ocultas**: antes, o handout só virava papel depois de
  descoberto, e o mestre abria o quadro sem achar as fitas. Agora ele vê tudo desde já, e cada jogador passa a ver
  quando descobre a pista ou recebe a leitura da ferramenta. O que o mestre mostrou a todos à mão continua de todos.
- **Compêndio: dá para marcar na página destacada**, direto na mesa ou vendo de perto, e a marca é a mesma do livro. A
  área de clique ficou maior e não invade a caixinha vizinha, um clique não se perde mais quando o quadro muda no meio
  dele, e quem não pode marcar é avisado do motivo. O que se escreve nas páginas de relatório sai à tinta, como no papel
  (saía claro sobre o papel claro).
- **Item recebido vira polaroid no Quadro Mental**: quando um personagem recebe um item guardado numa pista ou num
  desafio do ponto (pelo card, pelo Sussurro ou arrastado para a ficha), a foto dele aparece no quadro, com o fio até o
  ponto. Vê a foto quem vê a pista e quem recebeu o item; contada a pista ao grupo, todos. Item de desafio aparece para
  todos. Gastar o item não tira a foto; resetar a cena tira.
- **Prontidão: escolha quem usa**: quem controla mais de um personagem com a habilidade (o mestre, todos) escolhe na
  janela quem gasta os 2 PD, com os da cena primeiro e o motivo ao lado de quem não pode. Antes era sempre o primeiro
  personagem do mundo, e depois dele ninguém mais podia usar na rodada.
- **Corrigido**: o botão Prontidão não fazia nada no teste pedido pelo mestre; um segundo uso no mesmo card apagava a
  nota do primeiro; fora de combate e de cena em jogo, a habilidade ficava travada depois do primeiro uso (ali, agora,
  é uma vez por teste).
- **A foto da transição de cena entra oculta no Quadro Mental**: chega sozinha com o ponto, mas só o mestre vê, até
  escolher "Mostrar a todos" nela. Antes, a única imagem do ponto aparecia para o grupo junto com ele. Em cada
  transição ainda dá para escolher: à vista com o ponto, quando mostrar aos jogadores, ou nunca. Resetar a cena esconde
  de novo.
- **Volume em cada fita do Quadro Mental**: um controle deslizante na própria fita. Vale só para aquele computador e
  para todas as fitas. Gravação baixa demais é reforçada sozinha, sem distorcer.
- **Corrigido**: tirar todas as investigações de "Em jogo" não durava. Quando o mestre recarregava a página, o sistema
  punha todas em jogo de novo, e os jogadores viam as cenas antes da hora.
- **Corrigido**: a fita do Quadro Mental girava muda quando se clicava rápido em avançar ou voltar, e emudecia de vez
  ao pausar um áudio com mais de 10 minutos.
- **Quadro Mental só com a investigação em jogo**: o quadro aparece para quem é participante da investigação ligada a
  ele **e** só enquanto ela está "Em jogo". Sem nenhuma, a tela fica vazia, como o Painel. Quadro sem investigação
  ligada é só do mestre. As gavetas de pistas e pontos seguem a mesma regra.
- **Ponto de interesse só entra no quadro depois do mestre confirmar**: conectar abre a janela "Pontos no Quadro
  Mental", com tudo desmarcado. Ela volta sozinha quando alguém descobre algo num ponto que ainda não entrou, e há um
  alfinete por ponto no painel. Tirar esconde, sem apagar.
- **O aviso de dano, resistência e redução é só do mestre.** O jogador vê o golpe, não o que a criatura segurou.
- **Botão de aplicar no card só funciona para o dono da ficha.** Na ficha dos outros, até de aliado, o jogador vê
  "O mestre aplica".
- **O Dobre de Finados**: a criatura não perde PV enquanto houver marcadores (p. 41), e o aviso diz por quê. Os
  marcadores e o nome da cena de esconder são só do mestre.
- **O card público não diz mais em que fase a criatura está.**
- **Corrigido**: a janela do teste estendido não abria para o mestre que o iniciava; clicar duas vezes em "Rolar" dava
  erro; clicar duas vezes em "Rerrolar", no Laboratório Portátil, gastava rerrolagens em dobro; um mestre entrando
  por um navegador novo desfazia a altura das barras dos tokens de toda a mesa.
- **Ferramentas da Ordo Realitas passam pelo mestre**, como o Investigar: quem usa manda o pedido, o mestre vê o que o
  ponto tem para aquela ferramenta, marca e desmarca, acrescenta um recado e envia (só a quem usou ou ao grupo).
  Vale para as dez, inclusive o laser, o laboratório e o rádio depois do enigma.
- **Foto e áudio nas ferramentas**: cada uma aceita imagem e áudio no ponto. Aparecem no chat, no Painel de
  investigação e no Quadro Mental (a foto como polaroid, o áudio como toca-fitas).
- **Foto e áudio na pista**: cada linha do quadro de informações também aceita imagem e áudio (o recado no celular, a
  foto do monograma). Vão junto no card, no painel e no Quadro Mental.
- **Toca-fitas no Quadro Mental**: todo áudio que chega ao quadro vira um toca-fitas, com o nome na etiqueta, tocar e
  pausar, voltar e avançar 10 segundos, tempo e trilho. Só quem aperta ouve. O mestre também põe um áudio à mão, pelo
  botão "Áudio" ou soltando na mesa um arquivo ou uma faixa de playlist.
- **Configuração das ferramentas refeita** na ficha do ponto: um cartão por ferramenta, com o que ela faz, prévia da
  imagem e do áudio, e mais de uma descoberta por ferramenta. O rádio mostra as peças separadas enquanto se digita.
- **Rádio**: as peças também se separam por ponto e vírgula.
- **Quadro Mental**: lanterna compartilhada (quem liga ou desliga muda para todos, e a luz segue o mouse dele), ponteiros
  com cor e nome do personagem, só os participantes da investigação veem o quadro, e as imagens das transições
  de cena chegam como polaroids ao lado do ponto. **Corrigido**: a opção "Oculta" valia só para parte das coisas.
- **Zonas**: na janela, as que não são vizinhas ficam desabilitadas e dizem por quê; arrastar por mais de uma para na do
  meio e explica. O mestre pode liberar a exceção.
- **Corrigido**: a etiqueta do card quebrava ao meio quando o nome do ponto era longo.
- **Corrigido**: na janela do teste, o primeiro clique no "+" se perdia e d4 não chegava a d8; botão direito não cancela
  mais a escolha do alvo; na redução de dano, os dois botões davam no mesmo.

- **Equipar de verdade**: tudo o que vem da van entra guardado. O botão de mão ou de camisa de cada item, na
  aba Inventário, pergunta em que mão (ou nas duas, ou vestir), e cada troca sai no chat. Item guardado não
  dá bônus. Ao atacar ou usar uma ferramenta guardada, o sistema oferece sacar. No conflito, pergunta se gasta
  a ação ou se é ação livre (−1 passo). Nova ação "Sacar ou guardar item".
- **Aviso de roupa demais**: a van avisa quem leva mais de dois itens de vestir (só dois dão benefício), sem impedir.
- **Inventário por seções**, como na van, com as mãos e as roupas no topo, letras maiores e azul mais claro
  na ficha do Analista.
- **Lanterna na mão**: facho de luz preso ao token, que gira com Ctrl + roda ou ao andar. Liga e desliga no
  inventário, no menu do token ou com Shift+L. O celular ilumina menos. Alcance e abertura nas configurações.
- **Ferramentas da Ordo Realitas com animação e som**, iguais com ou sem reação (não entregam a resposta).
- **Luz da cena escurece o mapa**: claridade, penumbra ou escuridão mudam o mapa na tela de todos, aos poucos, e
  os testes acompanham. Dá para mudar só o mapa ou só os testes, e voltar ao escuro original. Mexer no escuro
  pelo próprio Foundry também vale para os testes.
- **Luzinhas de Natal no mapa**: acendem coloridas em cima das lâmpadas desenhadas, piscam devagar, brilham no
  escuro e somem embaixo dos tokens. Ficam paradas no modo fotossensível.
- **As luzinhas seguem as fases do Krampus**: falham quando o combate começa, algumas queimam na 2ª rodada, sombras
  passam por elas na fase 2, quase metade estoura em faíscas na fase 3 e todas voltam quando ele cai. Fora do
  combate, a fase 1 não muda nada. Dá para desligar nas configurações.
- **Névoa em movimento** nas cenas que apontam a imagem dela: a névoa pintada no mapa ondula devagar, embaixo dos
  tokens e do nome das zonas. Parada no modo fotossensível.
- **Aba Itens só do mestre**: configuração que tira a aba Itens da barra lateral dos jogadores. A van, o inventário e
  as fichas continuam iguais. Nasce desligada.
- **Quadro Mental: tamanho livre**: puxe qualquer canto de foto, papel ou post-it (Shift estica um lado), use
  Alt + roda, ou + e − no botão direito. O mestre amplia a mesa em até cinco tamanhos.
- **Conectar ao Quadro Mental**, no Painel de investigação: os pontos visíveis vão para o quadro e cada
  informação descoberta vira um post-it com um fio até o ponto. A pista de um agente só ele vê, até contar ao
  grupo. Esconder o ponto, limpar a pista ou resetar a cena acerta o quadro; encerrar a cena deixa tudo lá.
- **Corrigido: tudo em dobro** com o mestre em duas janelas. Só uma automatiza, e um aviso pede para fechar a outra.
- **Corrigido**: ataque fora de alcance avisa antes de oferecer sacar a arma.

- **Quadro Mental** (tecla M, botão do alfinete): uma mesa vista de cima, em janela própria de cada
  um. Fotos, documentos, recortes, objetos, post-its, cordões com etiqueta e cor, caneta, canetão, texto
  solto e borracha, tudo ao vivo para o grupo. Duplo clique olha de perto, com lupa e anotações.
- **Investigações separadas**: o mestre cria uma pasta por missão, com mesa de madeira ou de metal,
  prepara escondido, abre quando quiser e encerra (vira só leitura).
- **Ocultar evidência** como se oculta token (botão direito, olho), para todos ou por jogador. O que o
  jogador não pode ver não chega ao computador dele.
- **Compêndio folheável**: usar o livro no inventário abre as páginas; dá para marcar os campos (cada
  investigação guarda as suas marcas) e destacar uma página para a mesa.
- **Rostos sem nome**: token de NPC e criatura aparece como "???" para os jogadores, que dão o nome (duplo
  clique) e penduram a foto na mesa. Vale também no chat, no combate e nas janelas. O mestre revela o nome
  no menu do token. Token oculto nunca entra no álbum. Configuração "Nome dos NPCs para os jogadores" para desligar.
- **Achados**: as pistas descobertas e os itens do inventário vão para a mesa com um clique.

- **Zonas no mapa**: a divisa tracejada e o nome de cada zona, como no livro (p. 38-39), para todos e
  embaixo dos tokens. Aparecem quando o combate começa e somem quando acaba; a configuração "Zonas no
  mapa" muda para só as linhas, sempre ou nunca.
- **Fora do combate, nada entrega as zonas ao jogador**: Movimentar-se pergunta só o lugar, os cards não
  citam zona e o ataque corpo a corpo não avisa que o alvo está em outra.
- **Trava de zonas também para o mestre**: no combate, o token que ele arrasta para na borda e abre a
  janela de Movimentar-se, com "Mover agora" para entrar sem esperar o fim da rodada.
- **Van no chat**: confirmar a troca mostra o que entrou, saiu e ficou, com as quantidades;
  fechar a van também avisa.
- **Como investigar** nas regras do Gamma (dois passos, Interagir à parte, sobrecarga mental) e
  sempre colada à direita das Ações de investigação, sem cobri-las.
- **Painel de munição** com − e + para corrigir os tiros na mão, sem gastar ação nem reserva.
- **Presença Aterradora**: botão na ficha da criatura que tem a habilidade com teste. O mestre
  escolhe quem viu (só a cena ou todos os jogadores), a tela dessas pessoas escurece por uns 5
  segundos, sai o card e cada jogador recebe a janela do teste. Quem tem o NEX que evita fica de fora.
- **Voltar fase** na ficha da criatura, com os PV cheios da fase anterior.
- **Zonas adjacentes**: Movimentar-se calcula as vizinhas pelo desenho e o jogador só escolhe entre
  elas; o mestre vê a distância das outras.
- **Voltar rodada** no painel de investigação, só para o mestre: volta o número e quem já tinha agido,
  avisa no chat e não mexe nos PD.
- **Sobrecarga mental**: o botão de dano do card vale uma vez por personagem. O segundo clique tirava
  PD de novo. Quem já sofreu numa rodada desfeita não sofre outra vez quando ela é encerrada.
- **Movimentar-se passa pelo mestre**: pela ficha ou arrastando o token para outra zona, o pedido abre
  nos mestres conectados (vale a primeira resposta). Ele confere o destino, escolhe se há teste e a DT,
  e autoriza ou não; o jogador vê a janela de espera e pode desistir. No fim da rodada, quem arrastou
  chega onde soltou o token.
- **Redução de dano** da criatura mostra por extenso o que ela não cobre, com uma janela para marcar.
  O campo antigo cortava a lista e parecia ter uma exceção só.
- **Zonas travadas no combate**: o token do jogador para na borda. Movimentar-se o leva até lá e, ao
  virar a rodada, o mestre confirma numa janela só quem entra; a rodada nova começa depois. Fora do
  combate, o movimento é livre. Configuração "Travar zonas no combate".
- **Tokens viram de lado em vez de girar**: o retrato espelha para o lado aonde anda. Configuração
  para dizer para que lado a arte olha, ou voltar à rotação do Foundry.
- **Teste oposto da criatura** segue a regra de empate: decide a maior RA e, se empatar, cada lado
  rola de novo o maior dado. Antes a criatura vencia todo empate.
- **Corrigido: fichas de NPC e criatura gravavam d4** em todos os atributos e perícias quando
  qualquer campo era editado.
- **Fases da criatura** soltam de verdade quem ela agarrou, acorrentou ou pôs na bolsa; botão
  "Soltar presos" na ficha para quando ela escapa.
- **Guardiã** só pergunta por personagem com dono jogador ou com token na cena ativa.
- **Regras do Playtest Gamma** (A Noite do Krampus) — resumo na seção 14 da spec:
  - DT padrão 10; limites de passos, bônus e dados por teste; empate de oposto pela RA.
  - Ataque com situação (alcance, cobertura, ocultação, vantagem), tipos de dano,
    armadura por tipo, redução de dano com exceções, habilidades de arma e munição.
  - Zonas de combate como regiões da cena e a ação Movimentar-se.
  - 17 condições novas, com os passos já aplicados na ficha.
  - Poderes dos cinco agentes: Observador, Olhar Infalível, Obcecado por Detalhes,
    Estoico, Incansável, Sexto Sentido, Socorrista e o bônus de cura do Curandeiro.
  - Carga em espaços e o campo Pecado na ficha.
  - Alcançar, Escalar, hack técnico e hack social nas regras novas.
  - Sobrecarga mental pelo ambiente, em um seletor no painel.
  - **Teste estendido**: ferramenta nova do mestre, com os modelos "Cancelem o Natal!" e
    "O Silêncio dos Sinos".
  - Furtividade pela Percepção da criatura, ação discreta, marcadores, e a cena
    "Fase 3 — O Dobre de Finados (Krampus)" já configurada.
  - "Aguardar pra agir" (Prontidão) desligado; o código fica para uma melhoria futura.
- **Arsenal da Van:** botão do mestre na barra de ferramentas, com "Com tempo suficiente" e
  "Sem tempo" (até 2 itens por agente). A janela abre para todos e volta pelo botão "Abrir a
  Van" no inventário. Mostra espaços, trocas e peças únicas (paranormais e ferramentas).
  Pegar e devolver formam um rascunho, que se desfaz (com o espaço e a troca de volta) e só
  vai para o inventário em "Confirmar". A aba "O Grupo" mostra tudo o que a equipe leva e o
  que ficou na van; o personagem do jogador vem primeiro na lista.
  As armas vêm nas tabelas do livro (treinamento, propósito e empunhadura), e há filtros por
  disponibilidade, categoria, espaço, tipo de dano e perícia.
- **Nível de aquisição do grupo:** escolhido na janela "Habilitar o Arsenal da Van". Com um
  nível, os itens contam por categoria; "Sem limite de categoria" deixa só a carga.
- **Arquivar cenas:** investigações, perseguições e cenas de esconder já jogadas vão para o
  grupo "Arquivadas", no fim do seletor. As em jogo e as próximas vêm primeiro.
- **Atirar pela ficha:** clicar no nome da arma, no inventário, ataca com ela; clicar no
  pacote de munição recarrega.
- **Correção:** motivar com Devoção recupera 2d8 PD (o texto dizia 2d6).
- **Munição:** ação Recarregar, reserva em pacotes, um painel na tela com os tiros
  da arma e a reserva em números, e o resumo do que cada um gastou no fim da cena (metade
  das flechas volta).
- **Itens nos testes:** gazua, maleta, decodificador, estojo, luz da cena, Óculos Escuros,
  jaqueta, kit que acaba e o limite de duas peças vestidas. O card diz o motivo.
- **Medicamentos:** escolhem em quem, somam o bônus de cura do Curandeiro sozinhos, e os de
  proteção e o Coagulante valem até o fim da cena.
- **Criaturas:** fases com PV e dado próprios, teste de resistência com botão por alvo,
  habilidade de graça quando o ataque acerta, condição que acaba na virada da rodada.
- **Recapitular e Compartilhar:** o painel mostra a todos se já foram usadas na cena e por
  quem; o mestre marca e libera com um clique, e sai um aviso no chat.
- **Correção:** registrar a pista pelo card trava a cena de quem usou a ação, não a que o
  mestre estiver olhando.
- **Sobrecarga mental:** ligar pergunta o ambiente, com o dano de cada rodada à vista, e só liga
  depois da escolha.
- **Home de Natal:** cena com neve e pisca-pisca, no ajuste "Cenas de Natal".
- **Home sem barras pretas:** as Homes cobrem a tela inteira para todos, em qualquer tamanho de janela.
- **Sentenciado (Krampus):** some da ficha do personagem até a habilidade ser aplicada; só o mestre tira.
- **Cena de furtividade:** o seletor abre na última cena preparada.
- **Correção:** cancelar o teste de ataque devolve a munição.

- **Regras da v1.2 do PDF** (Contos da Vigília, missões 1 e 2):
  - **Crítico com 4 dados:** o crítico sai dos três que ficam. A seleção padrão descarta
    o menor, a menos que ele seja um dos dados do crítico (8, 7, 6, 6 → 8, 6, 6). O
    setting "Crítico considera" saiu.
  - **Pavor "Apenas em Testes":** os dados anulados saem só da soma e continuam valendo
    para RA e RB (dano, avanço, Alcançar). O card diz isso.
  - **Empate em teste oposto:** repete até haver vencedor. Teste oposto do mestre com
    "Repetir os testes"; manobras e Defender-se com botão de desempate para quem agiu.
  - **Moribundo faz teste de lesão**, com a DT na mesma escada da queda a 0 PV.
  - **Dano não letal:** o card do teste de lesão tem "Com dano não letal (+d6)", e a
    tabela de Lesões rola 2d20 e fica com o melhor.
  - **Primeiros Socorros** em Ações de combate → Ações gerais: Mente + Medicina DT 7
    (+3 por uso no personagem na cena), −2 passos sem maleta e −2 em si mesmo. Passou:
    sai de moribundo, recupera 1 PV e acorda.
  - **Desafio Escalar:** rápida (DT 8, soma a RA) ou cautelosa (DT 6, soma a RB) até a
    meta; falhou, cai com dano igual ao acumulado.
  - **Alcançar com perícia configurável** no desafio (a Plataforma Elevada é Atletismo).
  - **Guia de combate:** movimentação e zonas, Sobrecarregado, Primeiros Socorros e o
    pavor "Apenas em Testes".
- **Interagir:** o card do mestre lista o que o ponto guarda (linhas ocultas com itens)
  com o botão de entregar cada item.

- **Alcançar seguro em duas ações**, como no livro: a 1ª passou, o personagem fica
  marcado e a 2ª vem na próxima ação dele (próximo turno no combate, próxima rodada na
  investigação). Uma janela flutuante, para o jogador e o mestre, aparece depois da 1ª
  e volta quando chega a vez dele; o mesmo botão do Alcançar também faz a 2ª. O mestre
  pode adiantar; desistir zera. Encerrar/Resetar cena tira a marca.
- **Travessia na cena de furtividade** (etapa 1): a cena configurada ganha áreas
  (bosque, rio, encosta…), cada uma com os avanços para cruzar e as ações — perícia,
  DT, avanços que soma (sempre ou só passando) e dano na falha. No painel, cada
  personagem tem a barra de avanços e os botões das ações da área; o card diz o que
  veio e por quê. Quem cruza pode ficar **parado em segurança** (não age; a busca das
  criaturas não tira dados dele). O mestre tem ±1 avanço (ideias livres) e "Próxima
  área".
- **Travessia, etapa 2** — tipos de ação: **Preparo** (Procurar Trilhas: +1 passo numa
  perícia até o fim da área), **Equilíbrio** (o tronco: um teste de equilíbrio por
  rodada, com os dados de equilíbrio que não voltam até o fim da área; caindo, dano e
  fica **Na água**, mantendo os avanços, e só aparecem as ações de água, como Nadar),
  **Salto de fé** (dano por avanço que falta, reduzido pela RB se passar; chega do outro
  lado). No Teste, **falhar por 3 ou mais** com "dano por avanço" é cair e chegar, com
  1 dado por avanço que faltava. Cada área pode ter uma **penalidade** (Escuridão: a
  partir de N avanços, −1 passo em todos os testes). Passos de preparo e penalidade
  entram no teste com o motivo no card. "Voltar à margem" fica no ±1 do mestre.
- **Travessia, etapa 3**: botão **Carregar as áreas da Missão 1** na preparação da
  furtividade (Bosque dos Espinheiros, Rio de Brumas, Encosta Escura — só nomes e
  números; as descrições ficam com o mestre). Cada área pode ter uma **cena** do mundo,
  ativada para todos ao iniciar a furtividade e no "Próxima área". Ação com "Aparece:
  Sempre" (o Nadar do rio vale para quem está no tronco e para quem caiu).
- **Crítico sem dado extra** (livro, Críticos): o teste passa direto e, em ataques e
  testes estendidos, soma as **duas rolagens mais altas** do próprio teste no dano e na
  pontuação do Arrombar (o card diz quais). Sai o botão "Dado do crítico" e a rolagem
  automática em ataques e testes opostos. O dado adicional fica só no esconderijo.
- **Investigar do playtest Beta**, em três passos num card só do chat: as perícias do
  ponto sem DT; a perícia escolhida abre para o mestre uma janela com as linhas dela,
  marcado o que o dado alcança — ele desmarca, inclui (até oculta), muda o estado e
  envia; depois **Observar** (outra perícia, sem rolar) **ou Examinar** (rola; nada novo
  = perde 1 PD, sem contar o passivo). "Contar ao grupo" segue igual.
- O card do Investigar é **público**: a mesa vê a descrição, as perícias e os dados; só o
  texto das linhas é de quem achou — os outros leem "Parece que … descobriu alguma
  coisa…". O que ele já sabia vem marcado **Já descoberto** e não conta como novo
  (Examinar sem nada novo perde 1 PD, inclusive o que alguém contou ao grupo).
- **Prontidão** rerrola um dado do Examinar (de quem quer que tenha a habilidade): o
  card refaz o que o novo total alcança.
- Painel: quem contou ao grupo e quem achou a linha aparecem embaixo do texto.
- **Tirar do grupo** (mestre, no painel e na ficha do ponto): a linha contada sai do
  painel de todos; quem achou continua sabendo.
- **Resetar cena** (painel): rodada 0, descobertas de todos nos pontos da cena e o que
  foi contado ao grupo, trancas e desafios do zero, usos das habilidades limitadas dos
  participantes e eventos disparados. O preparo do mestre fica.
- Ações de investigação: o topo, as abas e a barra de filtros ficam presos ao rolar.
- Destrancar: a tentativa da rodada nova libera na hora em que o mestre avança a
  rodada, sem fechar e reabrir a janela.
- O estado "Rascunho" das linhas passa a se chamar **Oculta** na tela.
- **Interagir** ganha "Solicitar teste" no card (só do mestre), com quem agiu e uma
  perícia do ponto preenchidos.
- **Resumo das regras de investigação** ao lado das Ações de investigação (botão
  "Regras"; dá para não abrir junto).
- **Solicitar teste e Teste oposto:** a lista de fichas segue as pastas da barra de
  atores, com busca e "Só quem está na cena".
- **Prontidão: aguardar pra agir** no combate, com a janela verde "Agir agora".
- Rolagem sem a opção `rollMode` no `toMessage`: o core aplica o modo do usuário nas duas
  versões, e no v14 a opção estava depreciada (aviso a cada rolagem).
- A release no GitHub traz como corpo a seção da versão no CHANGELOG e a linha de
  instalação (antes era o assunto do commit da tag). As releases antigas foram reescritas.

## [0.9.6] — 2026-09-07

- **Filtros no painel do mestre**: chips por visibilidade, progresso (intocado, em
  andamento, esgotado) e marcador no mapa, seletor de perícia do quadro e ordem
  (original, nome, progresso) na aba de pontos; a aba de desafios ganha busca, os mesmos
  chips por estado e o seletor de abordagem. Buscar pelo nome abre o card achado mesmo
  recolhido; a barra conta "x de y" e tem limpar. O jogador tem a mesma barra no painel
  e na janela de ações, sem visibilidade e sem "esgotado" (entregaria que acabou), com
  a perícia só do que ele já vê. Na janela de ações a busca passa a ser por aba.
- O card com marcador tem um botão que centraliza o mapa nele.
- Atalhos de teclado: **I** abre e fecha o painel de investigação; **Shift+I**, a janela
  de ações do personagem (troque em Configurar controles).
- **Toda janela do sistema cabe na tela e rola por dentro** — regra global; a ficha do ponto
  com muitas linhas sumia por baixo. O e2e enche cada tipo de janela e exige rolagem.
- A ficha do ponto (a que abre pelo marcador no mapa) traz os controles do card do painel:
  oculto/visível em cada investigação, quem já revelou cada linha, limpar revelação.
- O jogador não vê mais o total de pistas do ponto ("0/3") no painel.
- A janela de ações fecha depois de a ação rolar; cancelada, fica — e, aberta, acompanha o
  que o mestre libera no painel.
- Linhas do quadro gravadas em HTML (versões antigas) aparecem como texto puro na ficha do
  ponto e são migradas no carregamento do mundo.
- O marcador no mapa mostra se o ponto está oculto dos jogadores: esmaecido, com o selo de
  olho cortado no canto.
- No painel, o jogador vê as pistas do ponto como lista, agrupadas pela perícia que as acha.
- O card de Examinar explica o que veio de graça: "uma linha veio sem rolar: a DT dela não
  passa do tamanho do seu dado".
- A lista de investigações ativas não guarda mais uuids de investigações apagadas.

- Perícia de NPC pelo diálogo: a lista do playtest (chave do sistema, rola como a do
  personagem), Aptidões com o campo, "Outra" com nome livre e o dado — em vez de um
  campo de texto solto.

- Link de apoio ao sistema (Ko-fi) na tela de boas-vindas e no README.

## [0.9.5] — 2026-09-07

- Listagem do Foundry: capa é o card do sistema, ícone é o selo, cinco prints com legenda
  (`media` do manifesto). Reenviar o zip das artes pela janela de aventuras.

## [0.9.4] — 2026-09-07

- Auditoria visual do tema claro, tela a tela (`scripts/e2e/auditoria-visual.mjs`): tag
  OCULTO do desafio visível, nome da investigação com reticências na lateral estreita,
  caixa das Notas da ficha visível mesmo vazia, caixa do arquivo no envio do zip sem cortar
  o botão nativo.
- A linha do quadro é texto puro nos dois atos (a ficha do ponto mostrava `<p><em>`).
- Menu de configurações: "Aventuras do playtest" antes de "Arquivos das aventuras"; o menu
  de arquivos não repete um ato que exista no pack de desenvolvimento e no do mundo.

## [0.9.3] — 2026-09-07

- Card do setup centralizado: o Foundry usa a imagem do sistema também como fundo do card de
  mundo, cortando as laterais e pondo o título do mundo por cima — o alto fica só com os
  escorridos, e nada de texto ou selo nas bordas.

## [0.9.2] — 2026-09-07

- **Tema claro do Foundry**: cabeçalho das janelas, diálogos, selo (preto no claro), cores de
  linha e rótulo, pips da ficha e botões vermelhos — tudo legível nos dois temas.
- Card do setup refeito: escuro, com o escorrido no alto.

## [0.9.1] — 2026-09-07

- Card do sistema na tela de setup (`media` tipo `setup`): fontes e paleta do sistema, selo
  da licença — nenhuma arte do livro. Gerador em `scripts/marca/`.

## [0.9.0] — 2026-09-06

Candidata à v1: tudo que a jogatina do Ato I e a revisão das mecânicas do Ato II vão
exercitar. Roda no v13 (13.351) e no v14 (14.363), os dois cobertos pelo e2e.

### Adicionado

- **Ficha, motor de dados e testes.** Escada d4→d12, dois dados somados, RA/RB,
  crítico (dois dados iguais ≥ 6), falha crítica com a tabela de 1d8, testes opostos,
  Ajuda e dados extras. Tudo em `stepMod`, resolvido em `prepareDerivedData()`.
- **Cenas de investigação.** Pontos de interesse com quadro Perícia · DT · Informação
  em três estados por linha, Examinar, Interagir, Recapitular, Compartilhar,
  sobrecarga mental por rodada e o painel do mestre — que é a mesma tela da ficha da
  investigação.
- **Desafios de acesso.** Arrombar, Destrancar (com o minigame de senha), Alcançar,
  Sustentar, hack técnico (com contador na tela da mesa) e hack social.
- **Ferramentas da Ordo Realitas.** As dez, com Laboratório Portátil e Rádio
  Modificado em janela própria e o setor de ferramentas nos pontos.
- **Contar ao grupo.** A pista é de quem achou; um botão na linha (no card de Examinar
  e na janela de ações) a torna visível para todos os participantes, com o nome de
  quem contou. O mestre continua podendo abrir qualquer linha pelo painel.
- **Eventos com roteiro próprio.** Item `evento` com gatilho e rodadas contadas a
  partir dele: disparar é ato de mesa, no painel.
- **Marcadores no mapa.** O ponto vira nota da cena com o ícone dele; nasce só do
  mestre e acende para a mesa quando o ponto deixa de estar oculto.
- **Identidade visual dos perfis.** Analista, Executor e Vigilante pintam a ficha
  inteira e as janelas abertas a partir dela.
- **Compêndios.** Habilidades, ocupações e ferramentas; pré-gerados, cenas, handouts
  e trilha dos atos I e II.

### Notas

- **As aventuras nascem do seu PDF, dentro do Foundry.** O texto do livro não vem no
  pacote — a Licença da Comunidade não permite. *Configurações → Aventuras do
  playtest*: o sistema lê o PDF do playtest no navegador, monta o Ato I (e o Ato II, se
  o PDF for o completo) e guarda no compêndio do mundo, pronto para importar. Lê as
  revisões 1 e 1.1 do playtest e o PDF gratuito; contradição do livro (o Rádio da 1.1)
  vira aviso na janela, não erro. A janela mostra o que há das artes na pasta do mundo
  e tem o botão de enviar o zip antes de importar.
- **Nenhuma arte do livro vem no pacote.** As do Ato I são o zip gratuito do site da
  editora; as do Ato II vêm com a assinatura dos Arquivos Secretos. O sistema pede o
  zip de cada ato na hora de importar e guarda os arquivos na pasta do mundo.
- **Cena pronta para jogar.** Marcadores dos pontos, tokens dos pré-gerados na posição
  inicial, luzes, grade e escuridão capturados de uma mesa montada vêm nos dois atos;
  o Ato II herda do Ato I pela transformação do mapa, com os marcadores casados pelo
  nome do ponto. Reimportar um ato com a cena aberta mantém o nível da cena.
- O selo e o aviso da Licença da Comunidade na tela de boas-vindas, na janela de
  aventuras, no README e na capa da listagem.
- Sistema não-oficial, feito por fã, sem afiliação com os detentores dos direitos de
  Ordem Paranormal RPG.
