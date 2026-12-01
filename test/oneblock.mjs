// Teste do One Block (sobrevivência): inventário, mineração com ferramentas, colocar/plantar/cama/comer, fome, morte com pilha de itens,
// vazio, dia e noite com luz. Servidor em processo e cliente real (mensagens break/use/sel).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import colyseus from 'colyseus';
import transport from '@colyseus/ws-transport';
import { createServer } from 'http';
import { OneBlockRoom, OB } from '../server/oneblock.js';
import { B } from '../shared/blocks.js';
import { IT, toolId, mineInfo, DAY, HUNGER, skyLevel } from '../shared/survival.js';
const require = createRequire(import.meta.url);
const { Client } = require('colyseus.js');
const { Server } = colyseus;
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 4000, what = '') => { const t = Date.now(); while (!(await fn())) { if (Date.now() - t > ms) throw new Error('timeout ' + what); await wait(30); } };

const http = createServer(), gs = new Server({ transport: new transport.WebSocketTransport({ server: http }) });
class Tracked extends OneBlockRoom { onCreate(o) { super.onCreate(o); globalThis.__ob = this; } } gs.define('oneblock', Tracked);
await new Promise((r) => { http.listen(2596, r); });
try {
  const cl = await new Client('ws://localhost:2596').joinOrCreate('oneblock', { name: 'Minerador' }), ob = globalThis.__ob, sid = cl.sessionId, me = ob.state.players.get(sid), bl = ob.world.meta.block;
  ob.mobs.autoSpawn = false; // este teste não quer mobs aparecendo sozinhos (os mobs têm teste próprio)
  const got = { deny: [], died: 0, respawned: 0, day: [], ui: [], ate: 0, chat: [] };
  cl.onMessage('deny', (m) => got.deny.push(m.text)); cl.onMessage('died', () => got.died++); cl.onMessage('respawned', () => got.respawned++); cl.onMessage('obDay', (m) => got.day.push(m.night)); cl.onMessage('ui', (m) => got.ui.push(m)); cl.onMessage('ate', () => got.ate++); cl.onMessage('chat', (m) => got.chat.push(m.text));
  ['got', 'hurt', 'kb', 'b', 'blocks', 'obBreak', 'obPhase', 'sleep', 'coins', 'phase', 'reset'].forEach((k) => cl.onMessage(k, () => {}));
  const inv = () => Object.fromEntries(me.inv.split(',').filter(Boolean).map((e) => e.split(':').map(Number)));
  const slotOf = (id) => me.inv.split(',').filter(Boolean).map((e) => +e.split(':')[0]).indexOf(id); // ordem real do inventário (um objeto JS reordenaria as chaves numéricas)
  const select = async (id) => { if (slotOf(id) >= 9) { cl.send('invMove', { id, to: 0 }); await until(() => slotOf(id) === 0, 2000, 'mover para a hotbar'); } cl.send('sel', { i: slotOf(id) }); await until(() => me.sel === slotOf(id), 2000, 'selecionar slot'); };
  const stand = async (x = 0.5, y = 21, z = 1.5) => { ob.teleport(sid, { x, y, z }); await wait(80); };
  // segura o botão: manda "break" a cada 90 ms até o bloco mudar (ou estourar o tempo); devolve os segundos gastos
  const mine = async (x, y, z, max = 4500) => { const id0 = ob.world.get(x, y, z), magic = x === bl.x && y === bl.y && z === bl.z, b0 = ob.breaks, t0 = Date.now(); while ((magic ? ob.breaks === b0 : ob.world.get(x, y, z) === id0) && Date.now() - t0 < max) { cl.send('break', { x, y, z }); await wait(90); } return (Date.now() - t0) / 1000; };
  const use = async (m) => { cl.send('use', m); await wait(160); };
  await stand();

  // ---- começo: sem itens, vida e fome cheias, de manhã, bloco mágico à vista ----
  assert.equal(me.hp, 20); assert.equal(me.food, HUNGER.max); assert.equal(me.inv, ''); assert.ok(Math.abs(cl.state.tod - DAY.start) < 0.05, 'começa de manhã');
  assert.equal(ob.world.get(bl.x, bl.y, bl.z), ob.magic, 'o bloco mágico mostra o próximo bloco'); assert.ok(!ob.world.solid(5, 19, 0), 'a ilha começa pequena (só cresce pelo jogador)');
  console.log('ok começo: ilha pequena, sem itens, vida e fome cheias, de manhã');

  // ---- mineração: segurar o botão enche a barra; o bloco mágico quebra rápido e solta o próprio bloco ----
  ob.setBlock(bl.x, bl.y, bl.z, B.DIRT); ob.magic = B.DIRT;
  cl.send('break', { x: bl.x, y: bl.y, z: bl.z }); await wait(100); cl.send('break', { x: bl.x, y: bl.y, z: bl.z }); await until(() => me.mine > 0, 1500, 'progresso de mineração'); assert.ok(me.mine < 1);
  const t = await mine(bl.x, bl.y, bl.z); assert.ok(t > 0.2 && t < 1.6, `bloco mágico com a mão leva ~0,5 s (levou ${t.toFixed(2)})`);
  await until(() => inv()[B.DIRT] === 1, 2000, 'recebeu a terra'); assert.equal(ob.breaks, 1); assert.notEqual(ob.world.get(bl.x, bl.y, bl.z), B.AIR, 'o bloco mágico se renova'); await until(() => me.mine === 0, 1500, 'barra zera');
  // blocos do mapa quebram, com o tempo da dureza e da ferramenta certa; sem ferramenta, pedra não solta nada
  ob.setBlock(2, 20, 0, B.DIRT); const td = await mine(2, 20, 0); assert.ok(td > 0.4 && td < 1.6, `terra com a mão ~0,6 s (levou ${td.toFixed(2)})`); await until(() => inv()[B.DIRT] === 2, 2000, 'terra do chão');
  ob.setBlock(2, 20, 0, B.STONE); got.deny.length = 0; assert.equal(mineInfo(B.STONE, 0).drops, false);
  ob.give(sid, toolId('pickaxe', 0), 1); await select(toolId('pickaxe', 0));
  const ts = await mine(2, 20, 0); assert.ok(ts > 0.9 && ts < 2.4, `pedra com picareta de madeira ~1,4 s (levou ${ts.toFixed(2)})`); await until(() => inv()[B.COBBLE] === 1, 2000, 'pedregulho'); // pedra solta pedregulho
  ob.setBlock(2, 20, 0, B.IRON_ORE); await mine(2, 20, 0); await wait(150); assert.ok(!inv()[B.IRON_ORE], 'ferro com picareta de madeira não solta nada'); assert.ok(got.deny.some((x) => x.includes('picareta melhor')), 'avisa que precisa de picareta melhor');
  ob.give(sid, toolId('pickaxe', 1), 1); await select(toolId('pickaxe', 1)); ob.setBlock(2, 20, 0, B.IRON_ORE); await mine(2, 20, 0); await until(() => inv()[B.IRON_ORE] === 1, 2000, 'minério de ferro com picareta de pedra');
  console.log('ok mineração: tempo por dureza e ferramenta, drops (pedra→pedregulho), exige picareta melhor para minério');

  // ---- colocar, plantar, enxada, cama ----
  ob.give(sid, B.PLANKS, 5); await select(B.PLANKS); await stand(0.5, 21, 1.5);
  await use({ x: 1, y: 19, z: 0, px: 1, py: 20, pz: 0 }); await until(() => ob.world.get(1, 20, 0) === B.PLANKS, 2000, 'colocou madeira'); assert.equal(inv()[B.PLANKS], 4);
  await use({ x: 1, y: 19, z: 0, px: 12, py: 20, pz: 0 }); assert.equal(ob.world.get(12, 20, 0), B.AIR, 'fora do alcance não coloca'); await use({ x: 1, y: 19, z: 1, px: 0, py: 21, pz: 1 }); assert.equal(ob.world.get(0, 21, 1), B.AIR, 'não coloca dentro do próprio corpo');
  ob.give(sid, IT.SEEDS, 3); await select(IT.SEEDS); got.deny.length = 0; await use({ x: -1, y: 19, z: 0, px: -1, py: 20, pz: 0 }); assert.equal(ob.world.get(-1, 20, 0), B.AIR, 'semente não pega na grama'); assert.ok(got.deny.some((x) => x.includes('terra arada')));
  ob.give(sid, toolId('hoe', 0), 1); await select(toolId('hoe', 0)); await use({ x: -1, y: 19, z: 0, px: -1, py: 20, pz: 0 }); assert.equal(ob.world.get(-1, 19, 0), B.FARMLAND, 'a enxada ara a grama');
  await select(IT.SEEDS); await use({ x: -1, y: 19, z: 0, px: -1, py: 20, pz: 0 }); await until(() => ob.world.get(-1, 20, 0) === B.WHEAT_0, 2000, 'plantou trigo'); assert.equal(inv()[IT.SEEDS], 2);
  ob.give(sid, B.TORCH, 2); await select(B.TORCH); await use({ x: 1, y: 20, z: 0, px: 1, py: 21, pz: 0 }); await until(() => ob.world.get(1, 21, 0) === B.TORCH, 2000, 'tocha sobre a madeira');
  got.deny.length = 0; await use({ x: 5, y: 20, z: 5, px: 5, py: 21, pz: 5 }); assert.equal(ob.world.get(5, 21, 5), B.AIR, 'sem apoio (nada ao lado) não coloca');
  ob.give(sid, B.BED_RED, 1); await select(B.BED_RED); await use({ x: -2, y: 19, z: -1, px: -2, py: 20, pz: -1 }); await until(() => ob.world.get(-2, 20, -1) === B.BED_RED && ob.world.get(-2, 20, 0) === B.BED_RED_HEAD, 2000, 'cama de 2 blocos');
  console.log('ok colocar, regras de apoio, enxada, plantar trigo, tocha e cama de 2 blocos');

  // ---- cama: ponto de renascimento; só dá para dormir à noite; dormir (sozinho) amanhece ----
  got.deny.length = 0; await use({ x: -2, y: 20, z: -1 }); assert.ok(ob.spawns.get(sid), 'a cama define o ponto de renascimento'); assert.ok(got.deny.some((x) => x.includes('à noite')), 'de dia não dorme');
  ob.time = DAY.len * (DAY.nightFrom + 0.02); await until(() => got.day.includes(true), 2000, 'anoiteceu'); await until(() => cl.state.tod >= DAY.nightFrom, 2000, 'hora de noite no cliente');
  await use({ x: -2, y: 20, z: -1 }); await until(() => cl.state.tod < DAY.nightFrom || cl.state.tod > DAY.nightTo, 2000, 'amanheceu ao dormir'); await until(() => got.day.includes(false), 2000, 'aviso de dia');
  console.log('ok cama: define o renascimento, só dorme à noite, dormir amanhece');

  // ---- comer ----
  ob.give(sid, IT.APPLE, 2); await select(IT.APPLE); me.food = 10; await use({}); await until(() => me.food === 14, 2000, 'comeu a maçã'); assert.equal(inv()[IT.APPLE], 1); await use({}); assert.equal(me.food, 14, 'recarga: não come duas vezes seguidas'); await wait(900); await use({}); assert.equal(me.food, 18); assert.ok(!inv()[IT.APPLE], 'comeu as duas maçãs'); ob.give(sid, IT.APPLE, 1); await select(IT.APPLE); me.food = 20; await wait(950); await use({}); assert.equal(inv()[IT.APPLE], 1, 'com a fome cheia não come'); assert.equal(me.food, 20);
  console.log('ok comer: restaura fome, com recarga e sem comer cheio');

  // ---- fome, regeneração, starvation ----
  const st = ob.stat.get(sid); me.food = 20; st.sat = 0; st.hungerT = HUNGER.tick - 0.05; await until(() => me.food === 19, 2000, 'perdeu 1 de fome');
  me.hp = 10; me.food = 20; st.regenT = HUNGER.regenEvery - 0.05; await until(() => me.hp === 11, 2000, 'regenerou 1 de vida');
  me.food = 0; me.hp = 3; st.starveT = HUNGER.starveEvery - 0.05; await until(() => me.hp === 2, 2000, 'fome tira vida'); st.starveT = HUNGER.starveEvery - 0.05; await until(() => me.hp === 1, 2000, 'fome tira vida de novo'); st.starveT = HUNGER.starveEvery - 0.05; await wait(300); assert.equal(me.hp, 1, 'a fome não mata (para em 1)');
  me.food = 20; me.hp = 20; console.log('ok fome: gasta com o tempo, regenera com a barra cheia, starvation não mata');

  // ---- morte: itens viram uma pilha no chão (5 min), renasce, recolhe ----
  OB.respawn = 0.25; const before = inv(); assert.ok(Object.keys(before).length > 3); await stand(1.5, 21, -1.5); got.died = 0;
  ob.damage(sid, 99); await until(() => got.died === 1 && !me.alive, 2000, 'morreu'); assert.equal(me.inv, '', 'inventário vazio ao morrer'); assert.equal(ob.state.piles.size, 1, 'os itens viram uma pilha'); const pile = [...ob.state.piles.values()][0]; assert.equal(pile.kind, 'death'); assert.ok(pile.ttl > 290, 'a pilha dura 5 min');
  await until(() => got.respawned === 1 && me.alive, 3000, 'renasceu'); assert.equal(me.hp, 20); assert.equal(me.food, HUNGER.max); assert.equal(me.inv, '', 'renasce sem itens'); assert.ok(Math.hypot(me.x - (-1.5), me.z - (-0.5)) < 0.7, 'renasce na cama (ponto definido): ' + me.x.toFixed(1) + ',' + me.z.toFixed(1));
  ob.teleport(sid, { x: pile.x, y: pile.y, z: pile.z }); await until(() => ob.state.piles.size === 0, 3000, 'recolheu a pilha'); assert.deepEqual(inv(), before, 'recupera TODOS os itens');
  // vazio: morre e a pilha aparece na ilha; pilha vencida some
  ob.teleport(sid, { x: 0.5, y: 5, z: 0.5 }); await until(() => !me.alive, 3000, 'morreu no vazio'); const vp = [...ob.state.piles.values()][0]; assert.ok(vp && Math.abs(vp.x - 0.5) < 0.1 && vp.y > 19, 'itens do vazio ficam na ilha'); vp.ttl = 0.05; await until(() => ob.state.piles.size === 0, 2000, 'pilha vencida some'); await until(() => me.alive, 3000, 'renasceu');
  console.log('ok morte: perde os itens numa pilha, renasce na cama, recolhe tudo; vazio e pilha vencida');

  // ---- luz: de dia 15, de noite 4; tocha acende em volta ----
  ob.setBlock(1, 21, 0, B.AIR); // (tira a tocha que o teste de colocar deixou)
  ob.time = DAY.len * 0.3; await wait(100); assert.equal(skyLevel(cl.state.tod), 15); assert.equal(ob.lightAt(0, 21, 0), 15);
  ob.time = DAY.len * (DAY.nightFrom + 0.1); await wait(100); assert.equal(ob.lightAt(0, 21, 0), 4); ob.setBlock(2, 20, 0, B.TORCH); assert.ok(ob.lightAt(2, 21, 0) >= 12, 'perto da tocha é claro'); assert.ok(ob.lightAt(5, 21, 0) >= 9 && ob.lightAt(5, 21, 0) <= 12, 'a luz cai com a distância'); assert.equal(ob.lightAt(-12, 21, 0), 4, 'longe da tocha continua escuro'); ob.setBlock(2, 20, 0, B.AIR); assert.equal(ob.lightAt(2, 21, 0), 4, 'sem a tocha volta a escurecer');
  console.log('ok luz: céu 15 de dia e 4 de noite; tocha ilumina com queda por distância');

  await cl.leave(); console.log('ok one block (sobrevivência): etapa 1 a 3');
} catch (e) { console.error('FALHOU:', e); process.exit(1); }
process.exit(0);
