// Teste do crafting e da fornalha do One Block: receitas (com e sem bancada), fundição com combustível e tempo, coleta, fornalha quebrada.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import colyseus from 'colyseus';
import transport from '@colyseus/ws-transport';
import { createServer } from 'http';
import { OneBlockRoom } from '../server/oneblock.js';
import { B } from '../shared/blocks.js';
import { IT, toolId, SMELT_TIME } from '../shared/survival.js';
const require = createRequire(import.meta.url);
const { Client } = require('colyseus.js');
const { Server } = colyseus;
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 4000, what = '') => { const t = Date.now(); while (!(await fn())) { if (Date.now() - t > ms) throw new Error('timeout ' + what); await wait(30); } };
const http = createServer(), gs = new Server({ transport: new transport.WebSocketTransport({ server: http }) });
class Tracked extends OneBlockRoom { onCreate(o) { super.onCreate(o); globalThis.__ob = this; } } gs.define('oneblock', Tracked);
await new Promise((r) => { http.listen(2596, r); });
try {
  const cl = await new Client('ws://localhost:2596').joinOrCreate('oneblock', { name: 'Artesão' }), ob = globalThis.__ob, sid = cl.sessionId, me = ob.state.players.get(sid);
  ob.mobs.autoSpawn = false;
  const msgs = { deny: [], crafted: [], furn: [], ui: [] };
  for (const k of Object.keys(msgs)) cl.onMessage(k, (m) => msgs[k].push(m));
  ['got', 'kb', 'b', 'blocks', 'obBreak', 'obPhase', 'sleep', 'chat', 'obDay', 'died', 'respawned', 'hurt', 'phase', 'reset', 'ate'].forEach((k) => cl.onMessage(k, () => {}));
  const n = (id) => ob.count(sid, id);
  const reset = () => { ob.invs.get(sid).clear(); ob.syncInv(sid); msgs.deny.length = msgs.crafted.length = 0; };
  for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) ob.setBlock(x, 19, z, B.GRASS);
  ob.teleport(sid, { x: 3.5, y: 20, z: 3.5 }); await wait(100);

  // ---- receitas sem bancada ----
  reset(); ob.give(sid, B.LOG, 3);
  await wait(100); cl.send('craft', { id: 'planks', n: 2 }); await until(() => msgs.crafted.length === 1, 2000, 'crafted'); assert.equal(n(B.PLANKS), 8); assert.equal(n(B.LOG), 1);
  await wait(100); cl.send('craft', { id: 'sticks', n: 1 }); await until(() => n(IT.STICK) === 4, 2000, 'gravetos'); assert.equal(n(B.PLANKS), 6);
  await wait(100); cl.send('craft', { id: 'crafting', n: 1 }); await until(() => n(B.CRAFTING) === 1, 2000, 'bancada'); assert.equal(n(B.PLANKS), 2);
  await wait(100); cl.send('craft', { id: 'crafting', n: 1 }); await until(() => msgs.deny.length === 1, 2000, 'sem material'); assert.equal(n(B.CRAFTING), 1);
  // ---- receita de bancada: recusada longe da bancada, aceita perto ----
  reset(); ob.give(sid, B.PLANKS, 3); ob.give(sid, IT.STICK, 2); await wait(100); cl.send('craft', { id: 'pickaxe_0', n: 1 }); await until(() => msgs.deny.length === 1, 2000, 'sem bancada'); assert.match(msgs.deny[0].text, /bancada/i); assert.equal(n(toolId('pickaxe', 0)), 0);
  ob.setBlock(2, 20, 3, B.CRAFTING); await wait(80); msgs.deny.length = 0; await wait(100); cl.send('craft', { id: 'pickaxe_0', n: 1 }); await until(() => n(toolId('pickaxe', 0)) === 1, 2000, 'picareta'); assert.equal(n(B.PLANKS), 0); assert.equal(n(IT.STICK), 0);
  // a bancada some -> não dá mais
  ob.setBlock(2, 20, 3, B.AIR); reset(); ob.give(sid, B.PLANKS, 8); await wait(100); cl.send('craft', { id: 'chest', n: 1 }); await until(() => msgs.deny.length === 1, 2000, 'sem bancada 2'); assert.equal(n(B.CHEST), 0);
  console.log('ok crafting: receitas sem bancada, receitas com bancada (só perto), consumo de materiais');

  // ---- fornalha: fundir com combustível, tempo e coleta ----
  ob.setBlock(4, 20, 3, B.FURNACE); await wait(60); reset(); ob.give(sid, B.IRON_ORE, 3); ob.give(sid, IT.COAL, 1); msgs.furn.length = 0;
  cl.send('use', { x: 4, y: 20, z: 3, px: 4, py: 21, pz: 3 }); await until(() => msgs.ui.length === 1 && msgs.furn.length >= 1, 2000, 'abre fornalha'); assert.equal(msgs.ui[0].kind, 'furnace');
  await wait(100); cl.send('smelt', { id: B.IRON_ORE, n: 3 }); await until(() => ob.world.get(4, 20, 3) === B.FURNACE_LIT, 2000, 'fornalha acesa'); assert.equal(n(B.IRON_ORE), 0); assert.equal(n(IT.COAL), 0, 'o combustível foi usado');
  assert.ok(ob.lightAt(4, 21, 3) >= 12, 'a fornalha acesa ilumina');
  await wait(SMELT_TIME * 1000 + 400); assert.equal(ob.craftSys.get(4, 20, 3).out[IT.IRON_INGOT], 1, 'a primeira barra saiu');
  await until(() => ob.craftSys.get(4, 20, 3).out[IT.IRON_INGOT] === 3 && ob.world.get(4, 20, 3) === B.FURNACE, (SMELT_TIME * 3 + 3) * 1000, 'fundiu tudo e apagou');
  await wait(100); cl.send('collect', {}); await until(() => n(IT.IRON_INGOT) === 3, 2000, 'coletou'); assert.equal(Object.keys(ob.craftSys.get(4, 20, 3).out).length, 0);
  // sem combustível não funde; areia com lenha vira vidro; sobra de combustível fica na fornalha
  await wait(100); cl.send('smelt', { id: B.SAND, n: 1 }); await until(() => msgs.deny.length >= 1, 2000, 'sem item'); msgs.deny.length = 0;
  ob.craftSys.get(4, 20, 3).fuel = 0; ob.give(sid, B.SAND, 2); await wait(100); cl.send('smelt', { id: B.SAND, n: 2 }); await until(() => msgs.deny.length >= 1, 2000, 'sem combustível'); assert.match(msgs.deny[0].text, /combust/i); assert.equal(n(B.SAND), 2);
  ob.give(sid, B.LOG, 1); await wait(100); cl.send('smelt', { id: B.SAND, n: 2 }); await until(() => n(B.SAND) === 1, 2000, 'fundindo areia'); assert.equal(n(B.LOG), 0, 'uma lenha (1.5) alimenta só 1 fundição'); await until(() => ob.craftSys.get(4, 20, 3).out[B.GLASS] >= 1, 6000, 'vidro');
  // quebrar a fornalha devolve o que estava dentro
  ob.give(sid, B.COBBLE, 0); const f = ob.craftSys.get(4, 20, 3); f.out = { [B.GLASS]: 5 }; ob.breakBlock(sid, me, 4, 20, 3, B.FURNACE, false, true); assert.equal(n(B.GLASS), 5, 'produtos voltam ao quebrar'); assert.ok(n(B.FURNACE) >= 1, 'a fornalha vira item');
  console.log('ok fornalha: abre, consome combustível, acende com luz, funde com tempo, coleta, sem combustível recusa, quebrada devolve');
  await cl.leave(); console.log('ok crafting e fornalha');
} catch (e) { console.error('FALHOU:', e); process.exit(1); }
process.exit(0);
