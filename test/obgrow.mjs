// Teste do mundo vivo do One Block: grama que se espalha e morre, plantações que crescem (só com luz), mudas que viram árvores.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import colyseus from 'colyseus';
import transport from '@colyseus/ws-transport';
import { createServer } from 'http';
import { OneBlockRoom } from '../server/oneblock.js';
import { B } from '../shared/blocks.js';
import { DAY } from '../shared/survival.js';
const require = createRequire(import.meta.url);
const { Client } = require('colyseus.js');
const { Server } = colyseus;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const http = createServer(), gs = new Server({ transport: new transport.WebSocketTransport({ server: http }) });
class Tracked extends OneBlockRoom { onCreate(o) { super.onCreate(o); globalThis.__ob = this; } } gs.define('oneblock', Tracked);
await new Promise((r) => http.listen(2597, r));
try {
  const cl = await new Client('ws://localhost:2597').joinOrCreate('oneblock', { name: 'Fazendeiro' }), ob = globalThis.__ob, G = ob.growth;
  ['got', 'kb', 'b', 'blocks', 'obBreak', 'obPhase', 'chat', 'obDay', 'hurt'].forEach((k) => cl.onMessage(k, () => {}));
  ob.mobs.autoSpawn = false; const setT = (f) => { ob.time = DAY.len * f; ob.state.tod = f; }; setT(0.3); const lo = () => { G.rnd = () => 0; }, hi = () => { G.rnd = () => 0.999; };
  const step = (n = 1) => { for (let i = 0; i < n; i++) { ob.lm.update(); G.step(); } };
  const flat = (y = 19) => { for (let x = 5; x <= 20; x++) for (let z = 5; z <= 20; z++) { for (let yy = y; yy <= y + 8; yy++) ob.setBlock(x, yy, z, B.AIR); ob.setBlock(x, y, z, B.STONE); } };
  flat();
  // ---- grama se espalha para terra ao lado, com luz; sem chance nada muda ----
  ob.setBlock(10, 19, 10, B.GRASS); ob.setBlock(11, 19, 10, B.DIRT); ob.setBlock(14, 19, 10, B.DIRT);
  hi(); step(5); assert.equal(ob.world.get(11, 19, 10), B.DIRT, 'sem sorte a terra não muda');
  lo(); step(); assert.equal(ob.world.get(11, 19, 10), B.GRASS, 'a grama se espalha para a terra vizinha'); assert.equal(ob.world.get(14, 19, 10), B.DIRT, 'terra isolada (sem grama perto) continua terra');
  // terra coberta por um bloco não vira grama; grama coberta morre
  ob.setBlock(12, 19, 10, B.DIRT); ob.setBlock(12, 20, 10, B.STONE); step(); assert.equal(ob.world.get(12, 19, 10), B.DIRT, 'terra sob um bloco não vira grama');
  ob.setBlock(10, 20, 10, B.STONE); step(); assert.equal(ob.world.get(10, 19, 10), B.DIRT, 'grama sob um bloco morre'); ob.setBlock(10, 20, 10, B.AIR);
  // à noite, sem tocha, não espalha (pouca luz); com tocha espalha
  ob.setBlock(15, 19, 10, B.GRASS); ob.setBlock(16, 19, 10, B.DIRT); setT((DAY.nightFrom + 0.1)); ob.lm.update(); step(); assert.equal(ob.world.get(16, 19, 10), B.DIRT, 'no escuro a grama não se espalha');
  ob.setBlock(17, 20, 11, B.TORCH); ob.lm.update(); step(); assert.equal(ob.world.get(16, 19, 10), B.GRASS, 'perto de uma tocha ela se espalha'); setT(0.3);
  console.log('ok grama: espalha com luz, morre coberta, não espalha no escuro');

  // ---- plantações: crescem por estágios só com luz; madura para de crescer; farmland coberto vira terra ----
  flat(); ob.setBlock(8, 19, 8, B.FARMLAND); ob.setBlock(8, 20, 8, B.WHEAT_0); ob.setBlock(9, 19, 8, B.FARMLAND); ob.setBlock(9, 20, 8, B.CARROT_0);
  hi(); step(5); assert.equal(ob.world.get(8, 20, 8), B.WHEAT_0, 'sem sorte não cresce');
  lo(); step(); assert.equal(ob.world.get(8, 20, 8), B.WHEAT_1); step(); assert.equal(ob.world.get(8, 20, 8), B.WHEAT_2); step(); assert.equal(ob.world.get(8, 20, 8), B.WHEAT_3, 'trigo maduro'); step(3); assert.equal(ob.world.get(8, 20, 8), B.WHEAT_3, 'madura para de crescer'); assert.equal(ob.world.get(9, 20, 8), B.CARROT_2, 'cenoura chega ao fim em 2 passos');
  ob.setBlock(8, 20, 8, B.WHEAT_0); setT((DAY.nightFrom + 0.1)); ob.lm.update(); step(3); assert.equal(ob.world.get(8, 20, 8), B.WHEAT_0, 'de noite no escuro nada cresce'); setT(0.3);
  ob.setBlock(8, 20, 8, B.AIR); ob.setBlock(8, 20, 8, B.STONE); step(); assert.equal(ob.world.get(8, 19, 8), B.DIRT, 'a terra arada coberta volta a ser terra'); 
  console.log('ok plantações: estágios com luz, madura estabiliza, escuro pausa, terra arada coberta seca');

  // ---- muda vira árvore (com copa) se houver espaço, e não se estiver sob um teto ----
  flat(); ob.setBlock(12, 19, 12, B.GRASS); ob.setBlock(12, 20, 12, B.SAPLING); hi(); step(3); assert.equal(ob.world.get(12, 20, 12), B.SAPLING);
  lo(); G.rnd = () => 0.1; step(); // 0.1 < sapling (1/35)? não: 0.1 > 0.028 -> não cresce
  assert.equal(ob.world.get(12, 20, 12), B.SAPLING); G.rnd = () => 0; step();
  assert.equal(ob.world.get(12, 20, 12), B.LOG, 'a muda virou tronco'); assert.equal(ob.world.get(12, 23, 12), B.LOG); let leaves = 0; for (let x = 10; x <= 14; x++) for (let y = 20; y <= 27; y++) for (let z = 10; z <= 14; z++) if (ob.world.get(x, y, z) === B.LEAVES) leaves++; assert.ok(leaves >= 12, 'copa de folhas: ' + leaves);
  flat(); ob.setBlock(12, 19, 12, B.GRASS); ob.setBlock(12, 20, 12, B.SAPLING); ob.setBlock(12, 22, 12, B.STONE); G.rnd = () => 0; step(); assert.equal(ob.world.get(12, 20, 12), B.SAPLING, 'sem espaço em cima a muda espera');
  console.log('ok mudas: viram árvore com copa, esperam se não houver espaço');
  await cl.leave(); console.log('ok mundo vivo');
} catch (e) { console.error('FALHOU:', e); process.exit(1); }
process.exit(0);
