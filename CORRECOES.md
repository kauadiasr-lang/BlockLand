# Correções de código (contagem verificável)

Fontes: ESLint (regras de erro + estilo), stylelint, checador de tipos do TypeScript (só como pista), fuzz de mensagens e leitura do código novo.
Não entram na conta: a biblioteca minificada `public/vendor/colyseus.js`, falsos positivos do ESLint (`__game` no `test/e2e.cjs`, 5) e o que eu mesmo criei durante a sessão e corrigi depois (CSS duplicado das minhas sobrescritas, uma regressão em `petmodels.js` pega pelo ESLint).

## A. Corrigem comportamento (16)
1. Painel de inventário tinha `pointer-events: none` herdado do HUD: cliques em itens e receitas não chegavam.
2. Inventário era redesenhado várias vezes por segundo (cliques perdidos, rolagem zerada).
3. Painel da fornalha era redesenhado todo segundo mesmo sem mudança.
4. Cada mob criado gerava dezenas de texturas novas (agora compartilhadas em cache).
5. Geometrias e materiais de mobs removidos nunca eram liberados.
6. Pilhas de itens removidas não liberavam geometria, material nem a textura do rótulo.
7. Mapa de recarga de ações (`cooldown`) crescia para sempre.
8–14. Sete mapas/conjuntos por jogador nunca limpos ao sair: `authFails`, `lastQ`, `lockCd`, `pity`, `onLockBtn`, `spawns` (One Block) e `hitCd` (mobs).
15. Card do One Block no menu descrevia o modo antigo (fases, chefes, ilha que cresce).
16. Lista de novidades do menu também.

## B. Acessibilidade (8)
17–24. Oito imagens decorativas do menu sem `alt`.

## C. Código morto e duplicado, apontados pelo ESLint (51)
- 47 variáveis, imports e funções sem uso removidos.
- 4 métodos duplicados em `server/rooms.js` (`onPlace`, `onBreak`, `onHit`, `onBuy`).

## D. CSS (4 pré-existentes)
- `.logo` duplicado, `#hearts` duplicado, `.slot.sel` duplicado e um bloco vazio.
(Outros 22 avisos do stylelint eram das minhas próprias sobrescritas e foram consolidados; não contam.)

## E. Estilo apontado pelo ESLint (28)
- 28 `new Promise((r) => setTimeout(r, ms))` em testes e ferramentas, com retorno ignorado pelo executor, reescritos com bloco.

**Total contado: 16 + 8 + 51 + 4 + 28 = 107** (comportamento: 16; o resto é limpeza apontada por ferramenta).

## Não corrigido (de propósito)
- `npm audit`: 12 avisos que exigem Colyseus 0.18 (quebra a API) e não parecem exploráveis aqui.
- ESLint `no-shadow` (38), `no-use-before-define` (5, uso dentro de funções, sem erro) e 1 `no-unmodified-loop-condition`.

## Pulo, "micro teleporte" e teleporte (diagnóstico)
- **Chão parado, sem plataformas móveis:** cliente e servidor concordam em qualquer latência (simulação `test/latency-sim.mjs`, protegida no `npm test`; no Hub real, 0 a 0,9 correção por salto).
- **Servidor saudável:** ticks de 33 ms, custo de 0,14 ms por tick; oscilação de rede e travadas do servidor praticamente não geraram correções em chão normal do Obby.
- **Relógio das plataformas:** o cliente fica atrasado em ~metade da latência (-13 ms a 0 ms, -49 ms a 100 ms, -101 ms a 200 ms de ida e volta). As plataformas do Obby são lentas (máx. 0,8 bloco/s), então isso vale no máximo ~0,08 bloco: não explica os puxões. Duas tentativas de corrigi-lo (relógio por ping/pong; plataforma por passo) não melhoraram a medição e foram desfeitas.
- **Causa mais provável medida:** o servidor lê as teclas a 30 Hz (a cada 33 ms), e o cliente enviava o input só a cada 50 ms. Um toque curto de tecla acaba com duração diferente no servidor (diferença de **duração**, não só atraso), e o servidor anda um pouco a mais ou a menos que o cliente. Na simulação, enviar o input na hora em que a tecla muda reduziu as correções de dezenas de milhares para poucas centenas (>40x); no navegador real, com toques aleatórios, a redução foi pequena (~8,8/s para ~8,5/s a 0 ms e 14,3/s para 9,5/s a 100 ms), com ruído alto.
- **Aplicado (1): input ao mudar.** O cliente envia o input assim que uma tecla muda (mínimo 16 ms entre envios) e a cada 50 ms parado.
- **Aplicado (2): comandos com `dt`.** Cada quadro simulado pelo cliente vai ao servidor como um comando `[mx, mz, flags, dt em ms]` (mensagem `cmds`, lotes a cada ~25 ms). O servidor repete os comandos na mesma ordem e com o mesmo `dt` (`server/rooms.js`, `tick`), com orçamento de tempo (ninguém anda mais depressa que o relógio, no máximo 0,3 s adiantado) e comando limitado a 100 ms. O cliente simula com o mesmo `dt` em milissegundos inteiros (carregando o resto). Só quem envia `cmds` usa esse caminho: robôs e clientes antigos continuam no `input`.
  - Teste `test/cmds.mjs`: o servidor chega exatamente onde a simulação local chega (diferença 0,0000, inclusive com `dt` variável de 16 a 40 ms).
  - Navegador real (Obby, toques aleatórios de tecla, mesmas sementes, 3 execuções de 20 s): a 0 ms de ida e volta, de 7,25 para 4,85 correções por segundo (-33%); a 100 ms, de 12,2 para 4,8 (-61%).
- **Testado e NÃO aplicado:** simular o movimento a 60 Hz no servidor (menos ~40% de correções), pois mexeu no comportamento de modos e robôs (testes de robôs e de Steal a Pet passaram a falhar).
- **Teste esporádico explicado:** o da caixa misteriosa do Steal a Pet falhava quando a caixa nascia perto da esteira central, que carregava o jogador para fora do alcance durante a espera do teste (comportamento legítimo do jogo; o teste agora teleporta e abre no mesmo instante, 4 rodadas seguidas sem falha).
- **Ainda existem** correções (~5 por segundo no teste de toques aleatórios): o servidor segue o cliente com atraso e plataformas que só o servidor vê no caminho geram diferenças. Não pude validar numa conexão real.
