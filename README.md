# Blocky Land — guia rápido para quem vai testar

1. `npm ci && npm start`, abra `http://localhost:2567`, digite um nome e clique em **Jogar** (você entra no Hub).
2. No Hub, ande até um portal (6 modos). **Sozinho**, os modos de partida enchem a sala com **robôs** depois de 15–30s: Bedwars, Skywars e Murder Mystery. One Block e Steal a Pet funcionam sozinhos, e a Corrida Obby também (sem robôs).
3. Controles: WASD, Espaço, mouse, clique esquerdo/direito, **E** ação, **P** pets (Steal a Pet), **1–5** itens/emotes, **Esc** menu (tem uma página **Ajuda** com o objetivo de cada modo). No celular há botões na tela.
4. Para ver multiplayer, abra duas abas ou outro aparelho na mesma rede.
5. Se algo estiver ruim ou confuso, anote o modo e o que aconteceu: o equilíbrio foi ajustado por simulação, não jogando com muita gente.

---

# Blocky Land — protótipo de minigames de blocos

Inspirado na arquitetura que a análise (`../ANALISE_BLOXD_MEELAND.md`) mostrou nos dois jogos: um **hub** com portais,
**uma sala Colyseus por modo**, servidor autoritativo e cliente que renderiza o mundo. Regras, números e arte são próprios.

## Rodar
```bash
npm install
npm run build   # gera public/vendor/colyseus.js
npm start       # http://localhost:2567
npm test        # física, hub/portal, obby completo (bot) e Bedwars com 2 jogadores
```

## Modos
- **Hub:** ilha flutuante de blocos com portais de obsidiana para cada modo.
- **Bedwars:** até 4 times (2 jogadores por time) em ilhas flutuantes. Cama por time, gerador de ferro na ilha,
  geradores de diamante no centro, lojista por time (lã, espadas, armaduras), blocos de lã para fazer pontes,
  combate com knockback, respawn enquanto a cama existir, espectador ao ser eliminado, vitória do último time.
  Com 1 jogador, começa um treino solo após 30 s.
- **Steal a Pet:** 8 bases por sala, bancas de ovos de 11 biomas na praça, 83 pets em 7 raridades (tamanhos e mutações aleatórios),
  renda passiva por segundo, roubo segurando **E** (o tempo cresce com a raridade), taco para derrubar o ladrão, trava de base
  (45 s), venda de pets e painel **P**. Coleção completa em `/pets.html` (visualizador 3D de cada pet).
- **Corrida Obby:** torre de 8 andares temáticos que se embaralham a cada rodada, checkpoints e ranking com pontos.
- **Menu:** Jogar / Modos (cards com selos e jogadores online) / Loja de skins (moedas ganhas jogando) / Config.

## Controles
WASD mover · Espaço pular · Mouse mirar · Clique esq. bater/quebrar · Clique dir. colocar bloco · E loja ·
Tab placar · V trocar câmera (1ª/3ª pessoa) · Enter chat · Esc menu · Shift desce (espectador).

## Estrutura
- `shared/blocks.js`, `shared/world.js` — blocos, mundo voxel e geradores de mapa (rodam igual no servidor e no cliente; só edições trafegam).
- `shared/physics.js` — colisão contra blocos, plataformas móveis, empurrão e raycast (DDA).
- `server/rooms.js` — `HubRoom`, `ObbyRoom`, `BedwarsRoom` (regras autoritativas).
- `public/` — cliente Three.js: atlas de texturas procedurais, mesher de chunks com oclusão ambiente, avatares articulados, HUD e menu.

## Como adicionar um minigame
1. Crie um gerador de mapa em `shared/world.js` e registre em `LEVELS`.
2. Crie uma sala em `server/rooms.js` estendendo `BaseRoom` (use `afterMove`, `update`, `onPlace`, `onBreak`, `onHit`) e registre em `server/index.js`.
3. Adicione um portal no `buildHub`, um card em `MODES` no `public/game.js` e a decoração em `buildDecor`.

## Limites
Sem contas nem persistência (moedas e skins ficam no navegador), sem anti-cheat além de validar tudo no servidor,
sem celular, um mapa por modo, sem bots (Bedwars precisa de 2 jogadores ou do treino solo).

## Pets (Steal a Pet)
- `shared/pets.js` — 11 biomas (8, 8, 8, 8, 6, 8, 8, 8, 7, 7, 7 = 83 pets), raridades, tamanhos, mutações, renda e sorteio de ovos.
- `public/petmodels.js` — gerador de modelos 3D orgânicos (elipsoides suaves, tubos, superfícies de revolução, formas curvas), sombreamento toon com
  contorno, olhos brilhantes, orelhas/caudas/asas/chifres, aura por raridade e animações (respirar, piscar, abanar o rabo, bater asas).
- `public/stealpet.js` — cliente do modo (ovos 3D, pets nas bases, roubo, painel).
- Desenvolvimento: `DEV_COINS=<n>` dá moedas e `DEV_FILL=1` enche a base de pets (só para testes visuais).

## Tiers de mutação e eventos (Steal a Pet)
- **Tiers:** Normal, Dourado (metal polido), Diamante (cristal reflexivo), Arco-íris, Cósmico (galáxia + anéis) e três de evento:
  **Hackeado** (wireframe neon, glitch e dígitos), **Alienígena** (pele verde, antenas, disco voador e raio trator) e **Elétrico** (raios).
  Multiplicam a renda de ×1,5 a ×16. Veja todos em `/pets.html`.
- **Eventos do mundo:** a cada ~4 min (`EVENT_EVERY`, em segundos) um evento dura 90 s (`EVENT_TIME`): muda o céu, chuva de código /
  discos voadores / tempestade com raios, e os ovos têm 40% de chance de sair com a mutação do evento. `EVENT_NOW=hacked|alien|storm` força um evento no início (teste).
- Dev: `DEV_MUT=1` com `DEV_FILL=1` mostra um pet de cada tier na base.

## Visual
Menu e HUD no estilo de jogo casual (painéis chanfrados, ícones em pixel art desenhados em `public/ui-icons.js`, cards com render 3D dos modos e
avatar 3D em `public/dioramas.js`). A fonte "Lilita One" é carregada do Google Fonts; sem internet usa uma fonte do sistema.

## Editor de personagem e portais
- **Editor** (menu > Visual): tom de pele, 8 cabelos + cor, 5 expressões + cor dos olhos, 6 tops, 3 partes de baixo, cores livres (paleta + seletor),
  acessórios de cabeça/rosto/costas (alguns premium, comprados com moedas), 12 estilos prontos, botão aleatório e prévia 3D que gira.
  O visual é validado no servidor (`shared/looks.js`) e aparece para todos os jogadores. Moedas e itens ficam no navegador.
- **Portais do Hub** (`public/portals.js`): arco de tijolo/obsidiana com acento da cor do modo, vórtice animado, partículas, cristais orbitando,
  feixe de luz, objeto 3D flutuante (cama, troféu, ovo + pet) e placa com jogadores online.

## Texturas e Hub
- **Atlas 32 px** (`public/textures.js`): pixel art por código com ruído periódico (sem emendas), cores de paleta, biséis e relevo — grama com folhas,
  terra com pedrinhas, pedra com rachaduras, pedregulho tipo Voronoi, tijolos, tábuas com veio e pregos, tronco com casca, folhas vazadas,
  cerejeira, areia, lã tecida, obsidiana com veios, metais biselados, camas, vidro, lâmpada e plantas. Variantes por posição quebram a repetição.
- **Blocos novos:** água translúcida animada, flores e mato em cruz, lâmpada emissiva, tijolo de pedra, caminho, cerca.
- **Hub** (`buildHub`): terreno com colinas, praia, lagoa, praça com fonte, pedestais de luz, estradas, árvores (carvalho, grande, pinheiro, cerejeira),
  arbustos, pedras, flores, mato, canteiros e ilhotas flutuantes ao fundo, além dos três arcos de portal.

## Bedwars (versão melhorada)
- Mapa novo: ilha central com torres de diamante e altar de ouro, 4 ilhas de time com cama protegida por escudo de lã (quebrável), geradores de ferro/ouro, NPC **Loja** e NPC **Melhorias**.
- Recursos: ferro, ouro (a cada 4,5s), diamante (nas torres; acelera com os eventos).
- Loja (E perto do NPC): lã, espadas (pedra/ferro/diamante), armaduras, maçã dourada (cura 4 ❤), TNT. Aba **Melhorias** (diamantes): Afiação, Proteção, Forja — valem para o time todo.
- TNT: pavio de 3s, explode só blocos colocados por jogadores, dano + knockback, reação em cadeia.
- Eventos: Diamante II (4:00), Diamante III (8:00), camas destruídas (10:00), fim (14:00). `BW_SPEED=10` acelera para testes.
- Proteção de spawn de 3s, abates finais, kill feed, placar lateral, abates no vazio com crédito.
- Hotbar: teclas 1–4 / roda do mouse (espada, lã, TNT, maçã); botão direito usa o item do slot.
- Efeitos: partículas ao quebrar/colocar, tremor de câmera nas explosões, sons sintetizados (volume em Config).

### Economia do Bedwars (3 camadas)
- **Ferro e ouro** (gerados na casa de cada time): itens comuns — lã, espadas de pedra/ferro, armaduras de malha/ferro, maçã dourada, TNT.
- **Esmeralda** (gerada na ilha central, sobe de nível com os eventos Esmeralda II/III): itens e blocos fortes — obsidiana (resiste à TNT), espada e armadura de diamante.
- **Diamante** (gerado nas 4 ilhas de diamante): só melhorias do time — Afiação (ataque), Proteção (armadura) e Forja (geradores de minérios).

## Steal a Pet — progressão (modo noturno de melhorias)
- **Esteira de pets** (inspirada no Steal a Brainrot): uma **esteira reta** cortando a ilha ao meio (do portal de **entrada**, onde os pets saem, ao portal de **saída**, onde somem; ~34 s de percurso) traz pets à venda com preço; chegue perto e aperte **E**. Pets raros aparecem menos e custam o dobro do valor de venda.
- **Renascimento**: zera as moedas e mantém os pets; cada nível dá +50% de renda (máx. 10, custo 150K × 4ⁿ). Botão no painel **P**.
- **Engrenagens**: Capa de Velocidade (+60% por 40s) e Capa de Invisibilidade (25s).
- **Alerta de ladrão**: quando roubam um pet seu, aparece uma seta vermelha apontando para o ladrão e toca um alarme. A base trancada mostra uma barreira vermelha pulsante.
- **Ranking** dos mais ricos na lateral e buffs ativos no contador de moedas.
- **Progresso salvo**: o navegador gera um token anônimo (localStorage); o servidor guarda moedas, renascimentos e pets em `data/stealpet-saves.json` e dá 25% da renda como ganho offline (até 2h) ao voltar.
- **Missões**: 3 ativas por jogador (comprar pets, ganhar moedas, roubar, conseguir um pet Raro); ao completar paga moedas e sorteia outra. O progresso é salvo.
- **Caixa misteriosa**: a cada ~80s aparece uma caixa na praça com um feixe de luz; o primeiro que chegar e apertar E leva moedas, um pet, uma capa ou o jackpot.
- **Coleção**: aba no painel P com os 83 pets por bioma (silhuetas até descobrir); cada bioma completo dá +5% de renda permanente.
- **Cartão de inspeção**: mire num pet (na base ou na esteira) para ver raridade, tamanho, renda, valor e dono.
- **Economia rebalanceada**: antes o ovo se pagava em ~5s e vender dava 10× o preço (dinheiro infinito). Agora o preço do ovo = renda média esperada do bioma × tempo de retorno (1:30 no primeiro bioma até ~13:00 no último), vender devolve cerca de metade do preço médio, e o jogador começa com 2000 moedas.
- **Cenário**: pilares e lampiões nas bases, flores, mato, árvores, lagoinhas e bancos na ilha; sons para chocar, roubar, guardar, vender e trancar.

## Obby (torre temática, estilo Tower of Hell)
Uma torre de **8 andares**, cada um com o seu tema **e as suas próprias plataformas** (não só blocos diferentes):

| Andar (tema) | Plataformas próprias |
|---|---|
| **Entrada** (sempre o 1º) | pedras fixas, para aquecer |
| **Campina** | balsas de madeira que deslizam |
| **Vulcão** | brasas que somem e voltam, e pedras que deslizam |
| **Gelo** | pedras de **gelo escorregadio** (o personagem desliza ao soltar o teclado) e icebergs que deslizam |
| **Neon** | plataformas que piscam (o contorno mostra onde voltam) e algumas que deslizam |
| **Deserto** | **esteiras** de areia que empurram quem está em cima e areia movediça que some |
| **Céu** | nuvens que flutuam devagar |
| **Engrenagens** | esteiras e plataformas que deslizam |

A 1ª e a última pedra de cada andar são sempre fixas (entrada e saída seguras). O HUD mostra o mecanismo do andar quando você entra nele. Todos os andares têm a mesma interface (entra por um checkpoint, sai por outro, na mesma posição e altura), então **qualquer tema liga a qualquer outro, em qualquer ordem**. Quando o tempo da rodada acaba, os andares 2 a 8 são **embaralhados** para a próxima rodada (o servidor refaz o mundo e avisa os jogadores). O código está em `shared/obby.js` (temas, `mix` de plataformas de cada tema, caminhos e geração). O gelo escorregadio só vale no mundo do Obby (marca `world.icy`), então os outros modos não mudam. `test/obby-tower.mjs` simula **todos os saltos** em várias ordens (física real, com esteiras e gelo), confere que nenhuma pedra bate na cabeça de quem pula e que cada tema tem as suas plataformas.

## Hub (mais vivo)
- **Moedas coletáveis**: 28 orbes giratórios espalhados pelo Hub (anel da praça, estrada, lago e colinas); as douradas valem 25. Coletar rende moedas para a loja de visual e o orbe volta depois de 50s (120s o dourado).
- **Emotes** nas teclas 1–4 (acenar, dançar, comemorar, coração) em todos os modos exceto o Bedwars, com balão sobre o personagem para todos verem.
- **Balões de chat**: o que você escreve também aparece sobre o seu personagem por 5s.

## Mais Steal a Pet + teste de navegador
- **Vagas**: 10 vagas na base; o 1º renascimento abre a **fileira dourada do meio** (+5 vagas). Vagas bloqueadas aparecem escurecidas.
- **Fusão**: no painel P, 3 pets iguais (tipo, tamanho e mutação) viram 1 de tamanho maior e mutação melhor (sem mutação → Diamante → Arco-íris → Cósmico; a fusão nunca rende menos renda que os 3 pets juntos), liberando 2 vagas.
- `npm run e2e`: teste de fumaça no navegador (Playwright) que abre os 4 modos, o painel de pets e um emote e falha se aparecer qualquer erro de JavaScript no cliente.
- **Ritmo da economia** (simulação de um jogador "ótimo": `node tools/economia.mjs`): 2º bioma em ~18 min, 1º renascimento em ~36 min e todos os 11 biomas em ~3h. Jogadores comuns devem levar o dobro.

## Bedwars: treino solo com robôs
Se só há 1 jogador quando a partida começa (30s de espera), um **robô entra em cada time vazio** (3 robôs). Eles usam os mesmos comandos de um jogador, então seguem as regras reais:
- ficam no gerador do time, **compram** espadas, armaduras, maçãs, lã e melhorias (e vão às ilhas de diamante buscar mais);
- a partir de ~2:30 saem em **incursão**: quebram paredes, fazem **ponte de lã** sobre o vazio, quebram a cama inimiga (50% de chance de mirar a sua), lutam e voltam pelo mesmo caminho;
- depois que todas as camas caem, **caçam** os jogadores restantes.
Se você morrer sem cama, a partida acaba. `node tools/simbots.mjs [minutos]` simula uma partida acelerada (use `BOT_SEED=n` para repetir o mesmo sorteio).

## Steal a Pet: armadilhas
No painel P (1200 moedas cada, até 3 por jogador): fique dentro da sua base e coloque uma armadilha no chão (só você vê). Quem pisar nela, que não seja o dono, fica **atordoado por 3,5s** (não anda nem pula) e, se estiver carregando um pet roubado, ele volta para o dono. O chat avisa a todos.

## Murder Mystery (modo novo)
Vila murada com poço, praça, ruas em cruz e em anel e 8 casas mobiliadas. Cada rodada tem **1 assassino, 1 detetive e inocentes**:
- **Assassino**: esfaqueia de perto (clique, alcance 3,3 blocos); vence se matar todos.
- **Detetive**: tem a pistola (clique). **Atirar num inocente mata você também.**
- **Inocentes**: juntam moedas (10 = uma pistola). Se quem tem a pistola morre, ela cai no chão e qualquer inocente pode pegá-la.
- A rodada dura 3:30; se o assassino sobreviver ao tempo, os inocentes vencem. Mortos viram espectadores voadores.
- Com 1 jogador, após 18s entram **robôs** (completam 6): o assassino-robô espera e caça de perto; o detetive e quem pegar a pistola reagem depois da primeira morte. `node tools/simmm.mjs` simula uma rodada acelerada.
- O papel de cada jogador vai no estado da sala (um cliente adulterado poderia ler os papéis dos outros; é um protótipo).

## Skywars (modo novo)
8 ilhas pequenas em anel (uma por jogador, com 2 baús cada) e uma ilha central com 6 baús melhores. **Último vivo vence**; cair no vazio é morte (com crédito para quem empurrou por 8s).
- **Baús** (E olhando para o baú): 3 itens aleatórios — lã, espadas e armaduras (pedra/malha nas ilhas; ferro/diamante no centro), maçãs, TNT, obsidiana. O baú some depois de aberto.
- Reaproveita o combate, a TNT, os blocos de lã/obsidiana e o kill feed do Bedwars (sem camas, equipes ou loja). Você começa com 12 de lã para fazer ponte até os baús do centro.
- Com 1 jogador, após 22s entram **robôs** (completam 6): abrem baús, fazem ponte de lã e caçam. `node tools/simsky.mjs` simula uma partida acelerada.

## One Block (cooperativo): ilha que cresce, chefes, picareta e blocos especiais
Um **bloco mágico** no céu que se renova a cada quebra (clique esquerdo). Cada quebra rende blocos do tipo que caiu; o clique direito coloca blocos para expandir a ilha (só dá para quebrar o bloco mágico e os blocos que você pôs; o cenário do mapa não quebra). São **5 fases** pelo número de quebras da sala: Planície (até 40), Mina (90), Tesouros (145), Abismo (195) e Final (240). Até 8 jogadores no mesmo bloco, com ranking de quebras na lateral. Cair no vazio custa 2 blocos e volta você à ilha.

1. **Ilha que cresce e muda a cada fase.** A cada fase a ilha aumenta (raio 6, 8, 10, 12 e 15) e ganha cenário do bioma: árvores e flores na Planície; montes de minério, entradas de mina e postes de luz na Mina; pilares de ouro e vidro, árvores de flor e uma lagoa de gelo nos Tesouros; arcos e pilares de obsidiana com diamante e esmeralda no Abismo; torres de diamante e coroa dourada no Final. A ilha é a mesma para todos, inclusive para quem entra depois. O gerador está em `shared/oneblock.js` (função `islandBlocks`, determinística).
2. **Chefe no fim de cada fase.** Ao completar as quebras da fase, o bloco vira um chefe (Guardião da Planície, Golem da Mina, Dragão do Tesouro, Senhor do Abismo e Rei do One Block) com barra de vida compartilhada, que cresce 30% por jogador extra. Cada quebra é um golpe. Derrotá-lo dá um **baú grande para todos** e abre a próxima fase; o chefe final é a vitória (+moedas), e o bloco recomeça do zero.
3. **Picareta evolutiva.** Aperte **U** (ou **E**; no celular, o botão PICARETA) para gastar blocos e subir de nível: Madeira, Pedra (25 blocos), Ferro (60), Ouro (120) e Diamante (220). Cada nível rende mais blocos por quebra (1, 2, 3, 4, 6), causa mais dano no chefe e deixa a quebra mais rápida (o servidor confere o intervalo).
4. **Blocos especiais e frenesi.** Às vezes o bloco que aparece é especial e ganha uma aura de luz: **dourado** (3 vezes os blocos e moedas), **surpresa** (baú grande) ou **frenesi** (por 15 s todos ganham e causam dano em dobro e quebram mais rápido).
5. **Ambiente por fase.** O céu muda de cor a cada fase (azul, cinza, dourado, roxo e verde-água), há animais da fase passeando pela ilha (só visual), a barra de vida do chefe aparece no topo, a etiqueta do frenesi mostra o tempo e a lateral mostra o progresso até o chefe e o custo da próxima picareta.

- **Tesouro** a cada 15 quebras: blocos extras, velocidade por 40s ou moedas para a loja de visual.
- Testes: `test/run.js` cobre o ritmo de quebra, o chefe (e a fase só mudar depois dele), a picareta, o dourado, a surpresa, o frenesi, a ilha que cresce (e ser inquebrável), a vitória e o recomeço.

## Hub com 6 portais
Fileira do norte: Bedwars, Corrida Obby, Steal a Pet e Murder Mystery; fileira do sul (espelhada, voltada para o norte): **Skywars** e **One Block**. Os portais do sul funcionam igual aos do norte e aparecem no teste automático.

## Celular e tablet (toque)
Em telas de toque aparecem controles na tela: **joystick** à esquerda (toque e arraste), **arrastar o dedo no lado direito** para olhar, botões **PULAR / ATACAR (QUEBRAR, USAR ou TACO conforme o modo) / COLOCAR / AÇÃO**, toque na **hotbar** para escolher o item, **EMOTE**, **CÂMERA** e **☰** (menu). No Steal a Pet também aparecem SOLTAR, PETS e BASE (volta à sua base; para trancar, pise no botão vermelho dela). No computador nada muda. O comportamento foi testado com emulação de toque no Chromium; falta testar num aparelho real. Em celular deitado (altura até ~460px) o HUD fica compacto, o menu inicial usa barra lateral só com ícones e os painéis de pets/loja/troca encolhem e rolam por dentro. O One Block abre com a câmera já apontando para o bloco mágico.

## Steal a Pet: oferta divina e ranking histórico
- **Oferta divina**: a cada ~5 minutos entra na esteira um pet dos 3 últimos biomas, grande e mutante, com preço alto e um feixe de luz dourado; todos recebem um aviso com o nome e o preço. Dura cerca de 100s.
- **Placa "Melhores de todos"** na lateral da praça: ranking histórico por renda/s de todos os jogadores salvos (`/api/top`, atualizada a cada 45s).
- **Skywars**: os baús são **reabastecidos** aos 2:30, 5:00 e 7:30 (aviso na tela); os robôs só saem para caçar depois de ~28s e voltam pela própria ponte quando ficam sem lã.
- **Murder Mystery**: o assassino-robô evita vítimas perto de quem tem a pistola e foge de quem aponta para ele; o detetive-robô tem mira menos certeira.

## Ajuda e dicas
O menu tem uma página **Ajuda** (como jogar cada modo e controles gerais). Na primeira vez que você entra em cada modo aparecem 3 dicas rápidas na tela (guardadas no navegador; o Steal a Pet tem as suas próprias dicas).

## Steal a Pet: troca de pets
No painel **P → Trocas** escolha outro jogador e proponha a troca; ele recebe um aviso para aceitar ou recusar. Na janela de troca cada um escolhe **até 3 pets**, vê a oferta do outro e aperta **Pronto**; mudar a oferta cancela os dois "Pronto" (evita troca de última hora). A troca só acontece com os dois prontos, e o servidor confere se os pets ainda são de quem ofereceu, se não foram roubados e se há vagas na base. Os pets recebidos entram na coleção. Sair da sala ou cancelar encerra a troca.

## Ferramentas de teste extras
- `npm run soak` (ou `node tools/soak.mjs [segundos]`): 5 jogadores-robô fazem ações aleatórias no Steal a Pet (comprar, roubar, trocar, fundir, armadilhas, caixas, renascer…) e, a cada segundo, o script confere invariantes (todo pet tem dono, vagas únicas e dentro da capacidade, moedas finitas e não negativas, sem exceções). Num teste de 100s: 19 roubos, 9 armadilhas, trocas e caixas, sem violações.
- `npm run fuzz`: mensagens lixo em todas as salas.
- `node tools/simbots.mjs`, `tools/simmm.mjs`, `tools/simsky.mjs`: partidas aceleradas com robôs (Bedwars, Murder Mystery, Skywars).
- `npm run soak2` (ou `node tools/soak2.mjs [segundos] [sala]`): 4 jogadores-robô mandam ações aleatórias (colocar, quebrar, bater, comprar, melhorar, atirar, abrir baú…) em Hub, Obby, Bedwars, Skywars, Murder Mystery e One Block; confere campos numéricos finitos, recursos não negativos e ausência de exceções. Rodei 20–60s por modo sem problemas.

## Steal a Pet: recompensa diária
Ao entrar num novo dia (UTC) você ganha moedas proporcionais à sua renda: **dia 1, 2, … até 7 seguidos** multiplicam o prêmio (mínimo 800). Faltar um dia volta a sequência para 1. Entrar duas vezes no mesmo dia não paga de novo. Vale para quem tem progresso salvo no navegador (token).
- **Chegada dos pets**: o pet recém-comprado voa em arco da esteira até a vaga na sua base e aterrissa com um anel dourado.

---
# Exportação e teste externo

## O que é o projeto
Jogo web multiplayer **Blocky Land**: cliente em ES modules + **Three.js** (sem bundler; só o `colyseus.js` é empacotado com esbuild em `public/vendor/colyseus.js`, já incluído) e servidor **Node.js + Express + Colyseus** (WebSocket, lógica autoritativa). Por ter servidor de partidas, **não é uma exportação estática**: precisa rodar `node server/index.js` e servir tudo pela mesma origem (o cliente conecta em `ws(s)://<mesmo host>`).

## Rodar localmente (computador)
```bash
npm ci           # instala dependências (Node 20+)
npm start        # http://localhost:2567   (PORT=3000 npm start para outra porta)
```
Abra a URL, digite um nome e clique em Jogar. Para testar multiplayer, abra em duas abas ou em outro aparelho da mesma rede (`http://IP-do-computador:2567`).

## Gerar o ZIP
```bash
npm run export   # roda `npm run check` e gera dist/blocky-land.zip (sem node_modules)
```
No destino: descompacte, `npm ci` e `npm start`.

## Publicar uma URL de teste
Qualquer hospedagem que rode Node com WebSocket serve (Render, Railway, Fly.io, VPS):
- **Render (mais simples)**: o repositório tem um `render.yaml`. No Render: *New > Blueprint*, escolha o repositório e confirme; o plano gratuito serve para teste (o servidor dorme após ~15 min sem uso e o primeiro acesso demora).
- **Docker**: `docker build -t blocky-land . && docker run -p 2567:2567 blocky-land`
- **Sem Docker**: comando de build `npm ci`, comando de start `npm start` (há `Procfile`). A hospedagem deve fornecer `PORT` (o servidor já lê). Verificação de saúde: `GET /healthz`.
- Use HTTPS: o cliente troca sozinho para `wss://`.
- Hospedagens "estáticas" (GitHub Pages, Netlify estático, Vercel estático) **não funcionam**: não rodam o servidor.
- O progresso do Steal a Pet fica em `data/stealpet-saves.json` (disco local). Em hospedagens com disco efêmero ele se perde a cada deploy; use um volume persistente ou defina `SAVE_FILE`.

## Verificações
`npm run check` (sintaxe + arquivos essenciais), `npm test` (testes de regras + fuzz), `npm run e2e` (navegador com Playwright; opcional) — ver as seções acima.

## Persistência do progresso (Steal a Pet) — leia antes de hospedar
- **Onde fica:** `data/stealpet-saves.json` (ou o caminho em `SAVE_FILE`). Um perfil por token anônimo do navegador: moedas, renascimentos, pets, coleção, missões, Fábrica, pity e recompensa diária.
- **Quando grava:** a cada 20s por jogador, quando o jogador sai e ao receber SIGTERM/SIGINT (desligamento normal). A gravação é atômica (arquivo temporário + renomear) e há limite de 5000 perfis (os mais antigos saem). Se o arquivo estiver corrompido, ele é guardado como `*.corrompido-<hora>` e o servidor começa vazio, sem apagar nada.
- **Render gratuito: o disco é efêmero.** O progresso **é perdido** quando o serviço dorme (~15 min sem uso), reinicia ou faz novo deploy. Para guardar de verdade é preciso um disco persistente pago (`SAVE_FILE` apontando para ele) ou migrar para um banco (PostgreSQL). Isso não foi feito para o primeiro teste.
- Os outros modos não guardam nada: uma rodada em andamento se perde se o servidor reiniciar.

## Avisos conhecidos
- `npm audit` aponta vulnerabilidades em dependências transitivas do Colyseus (ex.: `nanoid`); não afetam o uso normal em teste, mas revise antes de produção.
- Não foi jogado com várias pessoas reais; equilíbrio calibrado por simulação.
- Toque em celular testado só por emulação.
- **Pity de ovos**: depois de 12 ovos sem pet Raro (raridade 3+) o próximo garante um; o contador é salvo com o progresso.
- **Fábrica**: no painel P, até 12 níveis de +15% de renda (custo 8000 × 2,1ⁿ, constantes em shared/pets.js); zera ao renascer e é salva com o progresso.
- **Favoritos**: a estrela no painel P protege o pet de venda e de ser material de fusão; é salva com o progresso.
- **Vender comuns**: botão no painel P que vende em lote os pets Comum/Incomum sem mutação e sem estrela.
- **Poção da Sorte**: 2500 moedas, 90s; cada ovo sorteia 2 vezes e fica com o melhor.
- **Hub**: placa "TOP STEAL A PET" ao lado do portal do Steal a Pet, com os 5 melhores por renda/s.
- **Alerta de invasão**: aviso e alarme quando outro jogador entra na sua base (máx. 1 a cada 12s; invisíveis não disparam).
- **Obby**: a tecla R volta ao último checkpoint (no celular, o botão VOLTAR).
- **Reconexão automática**: se a conexão cair, o cliente tenta voltar ao mesmo modo até 3 vezes (a rodada em andamento de Bedwars/Skywars/Murder Mystery é perdida).

## Movimento, controles e texturas
- **Controlador de movimento novo e único** (`shared/movement.js`), igual no servidor e no cliente, com todos os parâmetros em `MOVE`: aceleração e frenagem rápidas (sem teleporte de velocidade), impulso mantido no ar, **coyote time** (0,1 s), **buffer de pulo** (0,13 s), gravidade um pouco mais firme na descida, diagonal normalizada e joystick analógico. O pulo é enviado ao servidor como contador de toques, então **um toque curto nunca se perde**.
- **Sem "paradinha" ao pular/pousar**: o servidor informa onde você *estava* (atrasado pela latência); comparar isso com a posição de *agora* parecia um erro e puxava o personagem para cima/para trás. Agora o cliente compara com o caminho que ele mesmo já percorreu (`shared/reconcile.js`) e só corrige desvio real, sem nunca empurrar o personagem para dentro de um bloco. Teste automático com 120 ms de atraso: a regra antiga desviava 0,14 bloco com 11 correções; a nova, 0 correções.
- **Voo** (editor e espectador): o cliente prevê o voo com a mesma física do servidor (`advanceFly`, com aceleração suave), em vez de só seguir o servidor a cada atualização, que dava a sensação de travado.
- **Passo fixo de 1/60 s** nos dois lados (independente do FPS), câmera interpolada entre os passos, reconciliação com o servidor só quando a diferença é grande e correção de altura suave na câmera.
- **Boneco**: gira aos poucos para a direção em que anda (ao atacar/mirar ou em 1ª pessoa, acompanha a câmera); pernas e braços aceleram e param aos poucos; os outros jogadores são suavizados por tempo, com o estado enviado a 30/s.
- **Depuração do movimento**: abra o jogo com `?debug=1` na URL para ver fps, estado, velocidade, vetor, chão, buffer/coyote e parâmetros. Jogadores normais não veem.
- **Perda de foco** (trocar de aba/janela) solta teclas e mouse.
- **Controles ficam em Configurações** (lista completa de teclas), e a dica no canto da tela só aparece se você ligar "Mostrar dicas de teclas durante o jogo".
- **Texturas suavizadas**: blocos naturais (grama, terra, pedra, madeira, folhas...) com menos contraste de ruído e menos saturação.
- Investigação, limitações e tabela de parâmetros: [`docs/reverse-engineering/meeland-movement.md`](docs/reverse-engineering/meeland-movement.md). **Os números do Meeland não puderam ser medidos com confiança** (o navegador de teste roda sem GPU); os valores do Blocky Land vêm de calibração própria.

## Conta de administrador e editor de mapas
Existe **uma única conta de administrador**, que só pode ser criada **uma vez**, e quem a cria é quem tem acesso ao **log do servidor**.

**Como criar (primeira vez):**
1. Ao iniciar sem administrador, o servidor escreve no log: `CÓDIGO DE CRIAÇÃO (só este log mostra): XXXXX-XXXXX-XXXXX-XXXXX`. No Render: painel do serviço > **Logs**. Localmente: no terminal.
2. Abra o jogo com `#admin` no endereço (ex.: `https://blocky-land.onrender.com/#admin`). Só assim aparece o botão **Admin** no menu.
3. Em **Admin**, digite o código, escolha a **sua senha** (mínimo 10 caracteres) e crie a conta. **A senha você digita no navegador; nunca a envie em chat.**
4. Pronto: o cadastro fecha. Ninguém mais consegue criar conta, e só entra quem sabe a senha (5 erros bloqueiam o acesso por 15 minutos, por IP).

**Como editar:** logado, entre em qualquer modo e aperte **F2**. Você passa a voar (WASD, Espaço sobe, Shift desce) e aparece só uma barrinha embaixo com o bloco escolhido. Aperte **E** para abrir o **inventário com todos os blocos**: a mira some e o mouse aparece para você clicar no bloco (ao escolher, ou com E/Esc, ou clicando fora, ele fecha e a mira volta). Clique esquerdo quebra, clique direito coloca o bloco escolhido, botão do meio copia o bloco que você mira, a roda do mouse troca o bloco, `[` e `]` mudam o pincel (1, 3, 5 ou 7 de lado). **"Desfazer edições deste modo"** volta o mapa ao original. As mudanças valem para **todas as salas daquele modo** (as abertas recebem na hora e as novas já nascem com elas) e para todo recomeço de partida.

**Segurança:** a senha nunca é guardada, só um hash `scrypt` com sal (`data/admin.json`, permissão 600). Toda ação de edição é validada **no servidor** (token de sessão de 12 h, limite de ritmo, só blocos válidos e dentro do mapa). Jogador comum não vê o botão e o servidor recusa qualquer pedido dele.

**Persistência no Render grátis (importante):** o disco do plano grátis se apaga a cada reinício/deploy. Isso afeta duas coisas:
- **A conta:** o arquivo `data/admin.json` some, e o servidor gera um **código novo no log** (só quem lê o log consegue recriar a conta; ninguém de fora toma a conta). Para a conta **sobreviver** a reinícios, rode **na sua máquina** `npm run admin:hash`, digite a senha lá (ela não aparece na tela) e cole o resultado na variável de ambiente `ADMIN_PASSWORD_HASH` do serviço, no painel do Render. Com essa variável não há código de criação e nada para tomar. Alternativamente, defina `ADMIN_SETUP_CODE` com um código longo e aleatório seu.
- **As edições dos mapas:** ficam em `data/map-edits.json` e também somem. Na página Admin use **Exportar edições** e guarde o arquivo em `maps/map-edits.json` no repositório: o servidor carrega esse arquivo ao iniciar quando não há `data/map-edits.json`. (Disco persistente ou banco de dados resolveriam de vez, mas são serviços pagos; não foram contratados.)

"Todos os servidores" = todas as salas daquele modo neste serviço. Se o serviço rodasse em várias instâncias separadas, cada uma teria o seu conjunto; no plano grátis é uma só.

Variáveis: `ADMIN_PASSWORD_HASH`, `ADMIN_SETUP_CODE`, `ADMIN_FILE`, `MAPS_FILE`. Teste automático: `node test/admin.mjs` (também roda no `npm test`).

## Bedwars: camas, casas e robôs (revisão)
- **A cama fica FORA da casa, centralizada bem em frente da porta**, no eixo da entrada (8 e 9 blocos do centro da ilha, do lado do centro do mapa). Ela tem **2 blocos** (pé e cabeceira, com a cabeceira virada para a casa), é **baixa** (9/16 de bloco) e dá para andar por cima; a mira enxerga e o servidor quebra qualquer das metades.
- **Textura nova**: cobertor acolchoado na cor do time, travesseiro, cabeceira e pé de madeira, laterais com cobertor caído e armação. A textura de cima é girada por time, pois cada cama aponta para um lado.
- **Escudo de lã**: um anel de lã do time, em 2 camadas, em volta da cama (topo aberto, para a cama aparecer). Só ele quebra. Para quebrar a cama é preciso **linha de visão**: o servidor recusa quebrar através de blocos.
- **O mapa não quebra**: a casa e tudo que vem no mapa são **inquebráveis**; só blocos postos por jogadores (e o escudo) quebram.
- **Robôs**: saem da casa pela porta, fazem ponte até a ilha inimiga, vão até o ponto ao lado da cama, **escavam o anel de lã** (olhando o que está entre eles e a cama) e quebram a cama; também **repõem o anel da própria cama** e vigiam em volta dela. Não quebram o escudo do próprio time e voltam para casa com lã de reserva. Testes: `node test/bedwars-bots.mjs` (sai da casa, quebra a cama, repõe o escudo) e as partidas simuladas de `tools/simbots.mjs` (2 a 4 camas quebradas por robôs em 3 a 11 min).
- **Texturas**: rachaduras e brilhos eram gravados com transparência e abriam buracos nos blocos (madeira, diamante, esmeralda, ouro, ferro, pedra...). Agora são misturados à cor do bloco; há teste automático no `npm run e2e` (só vidro, flores, mato e folhagem são vazados de propósito).

## Roube um Pet: novo mapa (revisão)
- **Planta** (refeita com base no que observei da cena do Meeland: uma estrada reta no meio, bases dos dois lados a intervalos iguais, todas viradas para ela, e um portal em cada ponta): a **esteira é uma reta ao longo do eixo Z** no meio da ilha, com um **portal de entrada** (roxo, onde os pets saem) numa ponta e um **portal de saída** (azul, onde somem) na outra. Os pets andam em linha reta, em 3 faixas, na mesma velocidade para todos (`BELT` em `shared/pets.js`; servidor e cliente usam a mesma conta, então o pet de um jogador está no mesmo lugar para todos).
- **8 casas, 4 de cada lado**, à mesma distância da esteira, espaçadas igualmente e **todas com a abertura virada para ela**; a casa de um lado fica de frente para a do outro. Cada uma tem uma faixa de pedra ligando a esteira à porta.
- **Bancas de ovos** dos 11 biomas ao longo da esteira, dos dois lados, entre as ruas das casas; lampiões, bancos, lagoas laterais e a placa do ranking ao lado da esteira.
- A **caixa misteriosa** agora aparece na praça comprida, ao lado da esteira. A **oferta divina** entra pelo portal como as outras (dura o percurso inteiro, ~34 s).
- Testes: `node test/run.js` verifica a planta (8 casas, 4 por lado, viradas para a esteira, espaçamento igual, portais simétricos, esteira desimpedida e com chão, caminho livre até cada casa) e o movimento reto, a velocidade constante e o sumiço do pet no portal de saída.
- **O que não deu para medir no Meeland**: dimensões exatas em blocos, velocidade da esteira e o comportamento dos portais (só li os nomes e as posições dos objetos da cena e vi capturas de tela; não copiei nenhum conteúdo deles).

## Skins: costas e laterais próprias (revisão)
O tronco usava uma única textura nas 6 faces: o bolso e os cordões do moletom, o escudo da camisa de time e o peitoral da armadura apareciam **clonados nas costas** (e espremidos nas laterais). Agora frente, costas e laterais são desenhadas separadas (`torsoTexture(L, face)` em `public/avatar.js`):
- **Moletom**: frente com bolso canguru e cordões; costas lisas, com sombra do capuz e costura central; laterais lisas.
- **Camisa de time**: escudo no peito; costas com a faixa do nome e um **número grande** (depende das cores); frisos nas laterais.
- **Armadura**: peitoral na frente; **espinha e placas** nas costas.
- **Macacão**: peitilho com bolso na frente; **alças cruzadas** nas costas, sem bolso.
- **Camiseta lisa e listrada** (simétricas) continuam iguais em volta.
Há teste automático no `npm run e2e` (frente ≠ costas e frente ≠ lateral nos 4 modelos não simétricos).

## Steal a Pet: avisos e efeitos na esteira
- Pet **Mítico** ou **Secreto** na esteira é anunciado no chat e com banner e som para todos da sala; ganha um feixe de luz na cor da raridade. Pets a partir de Épico ganham um aro na cor da raridade.
- O preço de cada pet fica dourado se você pode pagar e vermelho se faltam moedas.
- O pet nasce crescendo no portal de entrada e encolhe ao chegar ao portal de saída.
- **Tecla B** (botão BASE no celular) volta à própria base, a cada 1,5 s no máximo e nunca carregando um pet. Quem carrega um pet roubado anda a 85% da velocidade (servidor e cliente calculam igual).
- **Ladrão** (Steal a Pet): de tempos em tempos, se você está longe da sua base destrancada e tem pets, aparece um aviso com 12 s para voltar à base (tecla B) ou trancá-la pisando no botão vermelho dela. Espantar rende um bônus de moedas (8 s da sua renda); falhar custa 15 s de renda. O pet nunca é levado.

## Steal a Pet: trancar a base pisando no botão
A trava da base agora é um **botão vermelho no fundo de cada base** (lado oposto à entrada): pise nele para trancar. Vale o mesmo custo e a mesma recarga de antes; só dispara ao entrar no botão, então ficar parado em cima não repete. A tecla **L** e o botão TRANCAR do celular e do painel de pets foram removidos (clientes antigos que mandem `lock` são ignorados). O ladrão avisa para voltar à base e pisar no botão.

## Steal a Pet: backup do progresso no navegador (contra o disco apagado do Render)
No Render gratuito o disco se apaga a cada reinício ou deploy, e com ele o arquivo de progresso. Para reduzir esse dano, o servidor **assina** (HMAC) o save de cada jogador e o navegador guarda a cópia (`localStorage`, chave `spBackup`). Se o servidor não tem o save daquele jogador, ele aceita a cópia **somente se a assinatura bater**: ela é amarrada ao token do jogador, então não dá para forjar moedas, adulterar a cópia nem levar o progresso de outro jogador.

- A chave de assinatura vem da variável de ambiente **`SAVE_SECRET`** (ou, se ela não existir, de `ADMIN_PASSWORD_HASH`). Defina uma delas no painel do Render para ligar o recurso; **sem nenhuma, o backup fica desligado** e tudo funciona como antes.
- Limites: o backup está só no navegador daquele jogador (limpar os dados do site, trocar de navegador ou de aparelho perde a cópia) e vale para o Steal a Pet. Continua sendo melhor um disco persistente (`SAVE_FILE`).
- Testes: `test/run.js` cobre cópia válida, adulterada, de outro token, assinatura falsa e recurso desligado.
