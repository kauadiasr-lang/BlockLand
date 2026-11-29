# Movimentação: investigação do Meeland e reconstrução no Blocky Land

> **Resumo honesto:** consegui abrir o meeland.io, entrar como convidado e observar o meu próprio personagem, mas a
> medição ficou **limitada pelo ambiente** (navegador sem GPU, 5–25 quadros por segundo). Só duas observações são
> confiáveis o bastante para registrar; todo o resto está marcado como **hipótese** ou **desconhecido**. Os parâmetros do
> novo controlador **não foram copiados do Meeland**: vêm de uma auditoria do nosso próprio código, de princípios
> conhecidos de "game feel" e de calibração por simulação (ver seções 13 e 14).

## 1. Metodologia de investigação

- **Acesso:** `https://meeland.io/` carregado num Chromium controlado por Playwright (renderização por software), como
  convidado, **um único cliente**, sessões de poucos minutos. Nenhuma conta, nenhum login, nenhuma automação em massa.
- **Observação:** com o jogo em execução, li a posição do **meu próprio personagem** a cada quadro (a entidade do jogador
  fica acessível no cliente), enquanto enviava teclas (W, W+D, Espaço). Registrei `(tempo, x, y, z)` e calculei
  velocidades por diferença entre quadros. Também tirei capturas de tela da câmera.
- **O que não fiz:** não li, copiei nem reproduzi código, assets ou dados proprietários do Meeland. Só observei o
  comportamento do meu personagem.
- **Ferramentas de apoio (não fazem parte do repositório):** scripts Playwright de coleta e de análise.

### Limitações técnicas (registradas, como pedido)

| Limitação | Efeito |
|---|---|
| Sem GPU: o Chromium renderiza por software. O jogo rodou a **5,2 fps** (Obby Tower, 1100x650), **5,9 fps** (Creative, 640x400) e **25 fps** (One Block, 360x220) | Resolução temporal de 40–200 ms. Aceleração e frenagem acontecem em 50–150 ms, então **não dá para resolvê-las**. A 5 fps o passo de física do jogo pode estar distorcido (se ele depender do FPS). |
| Em baixa resolução o layout do lobby muda (versão "celular") e o cartão do modo some da tela | Uma rodada ficou **inválida** (ver abaixo). |
| Latência de rede por proxy, sem controle | Irrelevante para a física local, mas impede comparar com a predição do servidor. |
| Sem celular de verdade | Controles de toque do Meeland **não** foram observados. |

## 2–4. Mecânicas observadas, confirmadas e inferidas

### Confirmado (visto diretamente)

1. **Câmera em terceira pessoa por trás do personagem**; o personagem aparece de costas para a câmera (captura do Obby
   Tower). Há também um modo de mundo aberto (Creative) com coordenadas na tela.
2. **O jogo expõe um personagem como entidade única do motor (PlayCanvas)**, com posição em coordenadas do mundo.

### Observado, com **baixa confiança** (Obby Tower, 5,2 fps, toque de 80 ms no Espaço, uma única tentativa)

| Medida | Valor | Observação |
|---|---|---|
| Velocidade horizontal andando (W segurado) | 2,7 a 3,9 un/s, com ruído | A unidade do mundo do Meeland **não é conhecida**, então não é comparável a "blocos/s". |
| Pulo: altura do ponto mais alto acima do chão | ≈ 1,4 un | idem |
| Pulo: tempo no ar | ≈ 1,5 s | **Suspeito**: pode ser efeito dos 5 fps. |
| Desaceleração vertical na subida | ≈ 4,4 un/s² (velocidade vertical 3,0 → 2,1 → 1,3 → 0,4) | Compatível com gravidade constante na subida (em un/s² do Meeland). |

Conclusão permitida: o pulo observado tem **subida com desaceleração constante** (parábola) e **altura sem relação com
quanto tempo a tecla ficou apertada** não foi testada. Nada além disso.

### Rodada inválida (não usar)

O One Block (25 fps) foi um erro de escolha: no lobby deles **não há chão onde andar**, o personagem caiu no vazio
(y de 65 até -0,2). Os números dessa rodada **não representam caminhada** e foram descartados.

## 5. Aspectos que **não** puderam ser investigados

Ficam como **desconhecido** (não inventei valores):

- Aceleração e desaceleração no chão, derrapagem ao soltar, curvas, mudanças bruscas de direção.
- Normalização da diagonal.
- Existência de caminhar vs correr.
- Buffer de pulo, coyote time, altura variável pelo tempo de toque, pulo duplo.
- Controle horizontal e conservação de velocidade no ar; aterrissagem e novo pulo imediato.
- Animações (idle, andar, correr, pulo, queda, aterrissagem), blending e sincronia com a física.
- Suavização e atraso da câmera; rotação do personagem ao mudar de direção.
- Controles móveis (joystick, botão de pulo).

> Para esses pontos o novo controlador usa **princípios de projeto** (seção 13), declarados como escolha de projeto,
> e **não** como comportamento do Meeland.

## 6–10. Características (movimentação, pulo, transições, câmera, animações)

Do Meeland: apenas o que está na seção "Confirmado" e na tabela de baixa confiança acima. Todo o resto é desconhecido.

## 11. Comparação com o sistema anterior do Blocky Land

O sistema anterior (`shared/physics.js` + laço do cliente em `public/game.js`) foi auditado. As causas **reais** da falta de
fluidez, encontradas lendo o código e comprovadas por testes locais:

| # | Problema | Efeito que o jogador sentia |
|---|---|---|
| 1 | O **servidor simulava com passo variável** (até 33 ms) e o **cliente com 1/60 s** | Resultados diferentes nos dois lados (altura/alcance do pulo, colisões) → correções constantes |
| 2 | **Reconciliação de 8% por quadro** puxando o jogador para a posição do servidor, que **sempre está atrasada** | "Puxões" para trás ao andar e no meio do pulo: movimento travado |
| 3 | O **toque no pulo** era lido como "tecla segurada" e enviado a cada 50 ms | Toque curto podia **nunca chegar ao servidor** → pulo desfeito pela correção; impossível passar trechos do Obby |
| 4 | Câmera usava a posição do **último passo de física**, sem interpolar | Tremor em telas de 90/120/144 Hz ou com FPS irregular |
| 5 | **Velocidade instantânea** ao apertar/soltar a tecla; (numa primeira correção, o arrasto no ar parava o personagem na hora) | Sensação de duro/pesado |
| 6 | Animação **estalava** entre parado/andando/pulando; outros jogadores seguiam um `lerp` **por quadro** (depende do FPS) com a velocidade derivada desse lerp | Pernas tremendo, outros jogadores "andando mal" |
| 7 | Sem tratamento de **perda de foco** | Tecla "presa": personagem continua andando sozinho ao trocar de aba |
| 8 | O boneco **sempre olhava para onde a câmera olha** | Em 3ª pessoa não gira ao andar para os lados (artificial) |
| 9 | (Defeito achado durante a reconstrução) Corpo novo no ar podia **pular por coyote** nos primeiros 0,1 s | Pulo involuntário após teleporte/respawn |

Não encontrei: conflito entre dois controladores (só havia um `stepPlayer`), nem dependência do FPS na física do cliente
(já era passo fixo), nem problema de detecção de chão.

## 12. Resumo dos problemas existentes (depois da reconstrução)

- A **sensação** só pode ser julgada jogando. Parâmetros foram calibrados por simulação, não por feedback humano.
- O Meeland **não foi medido** nos pontos decisivos (seção 5), então a "semelhança" é de princípios, não de números.
- **Altura variável do pulo não foi implementada** (ver 13).

## 13. Arquitetura do novo sistema

```
shared/movement.js   (NOVO)  ← controlador único, roda igual no servidor e no cliente
  MOVE               parâmetros centralizados
  newBody()          estado do personagem
  stepPlayer()       UM passo de física (1/60 s): intenção → velocidade → pulo → gravidade → colisão → estado
  advance()          passo fixo com acumulador; guarda a posição anterior para interpolar
shared/physics.js    só raycast/rayBox (+ re-exporta o controlador por compatibilidade)
server/rooms.js      tick chama advance(); entende "novo toque de pulo" por contador
public/game.js       entrada → advance() → reconciliação suave → câmera interpolada → rotação do boneco
public/touch.js      joystick analógico; botão PULAR incrementa o contador de toques
public/avatar.js     animação com mistura suave (amplitude e pose no ar)
```

Decisões técnicas:

- **Um único controlador** (`movement.js`). O código antigo foi **removido** de `physics.js` e do laço do cliente (trava
  `jbuf`, `G.prev`, `stepPlayer` solto). Os bots chamam o mesmo caminho pelo servidor.
- **Passo fixo de 1/60 s** nos dois lados (`advance`). Não depende do FPS (há teste com 20, 60 e 144 fps e quadros
  irregulares).
- **Pulo:** `press` (novo toque) alimenta o **buffer de 0,13 s**; `jump` segurado repete o pulo ao pousar; **coyote de
  0,1 s** só vale depois de ter pisado no chão. O toque é um **contador** (`jc`) enviado ao servidor: o servidor compara
  com o último valor, então **um toque de 20 ms nunca se perde** (testado de ponta a ponta no navegador).
- **Gravidade assimétrica** (subida -28, descida -31): a queda é um pouco mais firme que a subida.
- **No ar:** o impulso é mantido (arrasto leve de 10); o controle é de 80 contra 140 no chão.
- **Diagonal** normalizada; o joystick é **analógico** (inclinar menos anda mais devagar).
- **Rotação:** o boneco gira **aos poucos** (16/s) para a direção do movimento; ao atacar, mirar ou em 1ª pessoa, acompanha a
  câmera. Os outros jogadores recebem esse ângulo (`ry`, que só é usado para desenhar).
- **Câmera:** só a **altura** é suavizada (22/s), para degraus e pousos não darem tranco; o resto segue o personagem sem atraso.
- **Perda de foco** (`blur`/aba oculta) solta teclas e mouse.
- **Depuração:** `?debug=1` na URL mostra fps, estado, velocidade, vetor, chão, buffer/coyote e parâmetros. Desligado por
  padrão; jogadores normais não veem.
- **Não implementado de propósito:** *altura variável do pulo* (pular mais alto segurando). Não há evidência de que o
  Meeland faça isso, e o Obby foi desenhado para pulos de altura fixa (vão de 3 blocos com 1 de subida); mudar isso
  tornaria o Obby mais difícil. Pode ser ligado depois com um parâmetro.

## 14. Tabela de parâmetros

`Meeland` = o que foi observado (baixa confiança) ou **desconhecido**. `Blocky Land` = valor escolhido em `MOVE`.

| Parâmetro | Blocky Land | Meeland | Justificativa |
|---|---|---|---|
| Velocidade máxima | 6,2 blocos/s | ~2,7–3,9 un/s (unidade desconhecida, baixa confiança) | Mantida: o mapa e o Obby foram construídos para ela |
| Aceleração no chão | 140 /s² (~0,045 s até o máximo) | desconhecido | Rápida o bastante para ser responsiva, sem teleporte de velocidade |
| Desaceleração no chão | 120 /s² (~0,05 s) | desconhecido | Para sem deslizar |
| Aceleração no ar | 80 /s² | desconhecido | Controle um pouco menor que no chão |
| Arrasto no ar sem direção | 10 /s² | desconhecido | O impulso se mantém (calibrado: soltar no ar não "trava") |
| Velocidade do pulo | 10,0 blocos/s | desconhecido | Altura teórica 1,79 e medida em jogo ≈ 1,7 bloco: sobe 1 bloco com folga, não sobe 2 |
| Gravidade na subida | -28 | ≈ -4,4 un/s² (baixa confiança, 5 fps) | Mantida da versão anterior |
| Gravidade na descida | -31 | desconhecido | Queda um pouco mais firme; é um valor **testado** que mantém todos os saltos do Obby possíveis (não varri todos os valores para achar o limite exato) |
| Velocidade máxima de queda | -50 | desconhecido | Evita atravessar blocos |
| Coyote time | 0,10 s | desconhecido | Perdoa a borda |
| Buffer de pulo | 0,13 s | desconhecido | Perdoa o aperto antecipado |
| Passo de física | 1/60 s | desconhecido | Igual no servidor e no cliente |
| Suavização da altura da câmera | 22 /s | desconhecido | Remove trancos de degrau/pouso |
| Rotação do boneco | 16 /s | desconhecido | Gira sem estalar e sem atraso perceptível |

### Calibração por simulação (e não por palpite)

O par jogo-gravidade foi escolhido por testes reais contra o Obby (`test/run.js`, "percurso do obby: 30 saltos
verificados"): com a descida em -34 três saltos do Obby (vão 3, subida 1) ficavam **impossíveis**; com -31 todos passam.
Também testei outros conjuntos de velocidade do pulo e gravidade (9,6/-28/-28, 10,0/-28/-31 e 10,2/-28/-32 passaram no Obby)
e fiquei com 10,0/-28/-31, pela altura de pulo e pela queda mais firme.

## 15. Testes e resultados

Ver o relatório final na conversa e a seção "Movimento" do `README.md`. Testes automáticos novos em `test/run.js`:
aceleração/parada, coyote, **mesma distância em 20/60/144 fps e com quadros irregulares**, diagonal normalizada, buffer
de pulo (e expiração), impulso no ar, estado "pousando", repetição do pulo ao segurar sem pulo duplo no ar.
