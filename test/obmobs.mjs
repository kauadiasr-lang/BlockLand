// Teste dos mobs do One Block: regras de nascimento (luz, dia/noite, grama), IA de cada um dos 5 (vaca, ovelha, galinha, zumbi, estourao),
// combate com espada, drops em pilhas, fogo do zumbi ao sol, explosão do estourao. Servidor em processo e cliente real.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import colyseus from 'colyseus';
import transport from '@colyseus/ws-transport';
import { createServer } from 'http';
import { OneBlockRoom } from '../server/oneblock.js';
import { B } from '../shared/blocks.js';
import { IT, toolId, DAY } from '../shared/survival.js';
import { MOB, ST, MOBS } from '../shared/mobs.js';
const require = createRequire(import.meta.url);
const { Client } = require('colyseus.js');
const { Server } = colyseus;
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 4000, what = '') => { const t = Date.now(); while (!(await fn())) { if (Date.now() - t > ms) throw new Error('timeout ' + what); await wait(30); } };

const http = createServer(), gs = new Server({ transport: new transport.WebSocketTransport({ server: http }) });
class Tracked extends OneBlockRoom { onCreate(o) { super.onCreate(o); globalThis.__ob = this; } } gs.define('oneblock', Tracked);
await new Promise((r) => { http.listen(2595, r); });
try {
  const cl = await new Client('ws://localhost:2595').joinOrCreate('oneblock', { name: 'Caçador' }), ob = globalThis.__ob, sid = cl.sessionId, me = ob.state.players.get(sid), M = ob.mobs;
  M.autoSpawn = false;
  const got = { hurt: 0, boom: 0, die: [], hit: [] };
  cl.onMessage('hurt', () => got.hurt++); cl.onMessage('boom', () => got.boom++); cl.onMessage('mobDie', (m) => got.die.push(m)); cl.onMessage('mobHit', (m) => got.hit.push(m));
  ['got', 'kb', 'b', 'blocks', 'obBreak', 'obPhase', 'sleep', 'chat', 'deny', 'obDay', 'died', 'respawned', 'coins', 'phase', 'reset'].forEach((k) => cl.onMessage(k, () => {}));
  const day = () => { ob.time = DAY.len * 0.3; }, night = () => { ob.time = DAY.len * (DAY.nightFrom + 0.1); };
  const clear = () => { for (const m of [...M.list.values()]) M.remove(m); ob.state.piles.clear(); };
  // arena: chão de grama 25x25 em volta do bloco mágico (y=19), para os mobs terem onde andar; jogador no centro
  for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) ob.setBlock(x, 19, z, B.GRASS);
  const stand = async (x = 0.5, z = 1.5, hp = 20) => { me.hp = hp; me.alive = true; ob.teleport(sid, { x, y: 20, z }); await wait(100); };
  const mob = (type, x, z, y = 20) => M.spawn(type, x, y, z);
  await stand(); M.countGrass(); assert.ok(M.grass > 400, 'a arena tem muita grama: ' + M.grass);

  // ---- nascimento: de dia, animais na grama com luz; nunca monstros ao sol ----
  day(); clear(); await wait(100); let tries = 0; while (M.count(false) < 3 && tries++ < 400) M.trySpawn();
  assert.ok(M.count(false) >= 3, 'animais nascem de dia (3+ em ' + tries + ' tentativas)'); assert.equal(M.count(true), 0, 'sem monstros de dia ao céu aberto');
  for (const m of M.list.values()) { assert.ok(!m.def.hostile); assert.equal(ob.world.get(Math.floor(m.body.x), Math.floor(m.body.y) - 1, Math.floor(m.body.z)), B.GRASS, 'animais nascem na grama'); assert.ok(ob.lightAt(Math.floor(m.body.x), Math.floor(m.body.y), Math.floor(m.body.z)) >= 9, 'com luz'); }
  assert.ok(M.count(false) <= 9, 'respeita o limite de animais');
  // ---- à noite: só monstros, só no escuro; a tocha afasta ----
  night(); clear(); ob.setBlock(8, 20, 8, B.TORCH); ob.setBlock(-8, 20, -8, B.TORCH); await wait(100); tries = 0; while (M.count(true) < 6 && tries++ < 800) M.trySpawn();
  assert.ok(M.count(true) >= 4, 'monstros nascem de noite (' + M.count(true) + ')'); assert.equal(M.count(false), 0, 'sem animais de noite');
  for (const m of M.list.values()) { const l = ob.lightAt(Math.floor(m.body.x), Math.floor(m.body.y), Math.floor(m.body.z)); assert.ok(l <= 7, `monstro nasceu num lugar escuro (luz ${l})`); assert.ok(m.type === MOB.ZOMBIE || m.type === MOB.POD); assert.ok(Math.hypot(m.body.x - 8, m.body.z - 8) > 4.5 && Math.hypot(m.body.x + 8, m.body.z + 8) > 4.5, 'longe das tochas (a luz anda em Manhattan: 7 na diagonal = 4,95)'); }
  console.log('ok nascimento: animais de dia na grama com luz; monstros só no escuro à noite, longe das tochas');

  // ---- vaca: foge quando machucada; espada dá mais dano; ao morrer solta couro e carne numa pilha ----
  clear(); day(); await stand(); ob.give(sid, toolId('sword', 1), 1); cl.send('sel', { i: 0 }); await until(() => me.sel === 0, 2000, 'sel');
  const cow = mob(MOB.COW, 2.5, 1.5); await wait(100); const x0 = cow.body.x; cl.send('hitMob', { id: cow.key }); await until(() => cow.hp < MOBS[0].hp, 2000, 'vaca machucada'); assert.equal(cow.hp, 10 - 5, 'espada de pedra dá 5 de dano'); assert.ok(cow.fleeT > 0, 'a vaca foge'); await until(() => got.hit.length >= 1, 2000, 'mobHit');
  await wait(900); assert.ok(Math.hypot(cow.body.x - me.x, cow.body.z - me.z) > Math.hypot(x0 - me.x, 1.5 - me.z) + 0.5, 'foge para longe do jogador');
  cow.body.x = 1.5; cow.body.z = 1.5; cow.body.y = 20; await wait(500); cl.send('hitMob', { id: cow.key }); await until(() => !M.list.has(cow.key), 3000, 'vaca morreu'); // (2 golpes)
  if (M.list.has(cow.key)) { await wait(450); cl.send('hitMob', { id: cow.key }); await until(() => !M.list.has(cow.key), 3000, 'vaca morreu'); }
  await until(() => got.die.length >= 1, 2000, 'aviso de morte'); assert.equal(ob.state.piles.size, 1, 'a vaca solta uma pilha'); assert.ok(ob.state.piles.get([...ob.state.piles.keys()][0]).items.includes(`${IT.BEEF}:`), 'carne crua nos drops');
  console.log('ok vaca: foge ao apanhar, espada dá dano certo, morre e solta carne (e couro) numa pilha');

  // ---- ovelha come grama (vira terra) e se cura; galinha cai devagar e bota ovo ----
  clear(); await stand(); const sh = mob(MOB.SHEEP, -3.5, 3.5); sh.hp = 4; sh.eatT = 0.05; sh.mode = 'eat'; await wait(700);
  assert.equal(ob.world.get(-4, 19, 3), B.DIRT, 'a grama sob a ovelha virou terra'); assert.equal(sh.hp, 6, 'a ovelha se curou comendo');
  const ch = mob(MOB.CHICKEN, 4.5, 4.5, 34); await wait(900); assert.ok(ch.body.vy >= -2.5 && ch.body.vy < 0, 'a galinha cai devagar (vy ' + ch.body.vy.toFixed(2) + ')'); await until(() => ch.body.onGround, 6000, 'galinha pousou');
  ch.eggT = 0.05; await until(() => [...ob.state.piles.values()].some((p) => p.items.startsWith(`${IT.EGG}:`)), 2000, 'ovo');
  console.log('ok ovelha come grama e se cura; galinha cai devagar e bota ovo');

  // ---- zumbi: persegue, bate com recarga, pega fogo ao sol ----
  clear(); night(); await stand(0.5, 0.5); const z = mob(MOB.ZOMBIE, 6.5, 0.5); const d0 = Math.hypot(z.body.x - me.x, z.body.z - me.z); await wait(1200);
  assert.ok(Math.hypot(z.body.x - me.x, z.body.z - me.z) < d0 - 1.5, 'o zumbi persegue'); got.hurt = 0; await until(() => me.hp < 20, 4000, 'zumbi bateu'); const hp1 = me.hp; assert.equal(hp1, 17, 'zumbi dá 3 de dano'); await wait(500); assert.equal(me.hp, hp1, 'há recarga entre os golpes'); await until(() => me.hp < hp1, 3000, 'segundo golpe');
  clear(); day(); await stand(0.5, 0.5); const z2 = mob(MOB.ZOMBIE, 8.5, 8.5); z2.hp = 3; await until(() => (z2.sch.st & ST.BURN) !== 0, 2000, 'em chamas'); await until(() => !M.list.has(z2.key), 5000, 'queimou até morrer');
  clear(); day(); await stand(0.5, 0.5); ob.setBlock(8, 23, 8, B.STONE); ob.setBlock(8, 24, 8, B.STONE); for (let x = 6; x <= 10; x++) for (let z = 6; z <= 10; z++) ob.setBlock(x, 22, z, B.STONE); // telhado: sem céu aberto, o zumbi não queima
  const z3 = mob(MOB.ZOMBIE, 8.5, 8.5); await wait(2200); assert.ok(z3.hp > 17, 'sob um teto o zumbi não queima (hp ' + z3.hp + ')'); clear();
  console.log('ok zumbi: persegue, bate com recarga (3 de dano), queima ao sol, protegido por um teto');

  // ---- estourao: acende o pavio perto de você, explode (machuca e fura o chão); longe, o pavio apaga ----
  clear(); night(); await stand(0.5, 0.5); const cr = mob(MOB.POD, 3.5, 0.5); await until(() => (cr.sch.st & ST.FUSE) !== 0, 4000, 'pavio aceso'); await wait(400); assert.ok(cr.sch.sw > 0.1, 'incha enquanto o pavio queima (sw ' + cr.sch.sw.toFixed(2) + ')');
  got.boom = 0; me.hp = 20; await until(() => got.boom === 1, 4000, 'explodiu'); assert.ok(me.hp < 20, 'a explosão machuca: hp ' + me.hp); assert.ok(!M.list.has(cr.key), 'o estourao some'); let holes = 0; for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) if (ob.world.get(x, 19, z) === B.AIR) holes++; assert.ok(holes > 0, 'a explosão fura o chão (buracos: ' + holes + ')'); assert.notEqual(ob.world.get(0, 20, 0), B.AIR, 'o bloco mágico sobrevive');
  clear(); night(); await stand(8.5, 8.5); const cr2 = mob(MOB.POD, 6, 8.5); await until(() => cr2.fuse > 0.2, 4000, 'pavio'); ob.teleport(sid, { x: -9, y: 20, z: -9 }); await until(() => cr2.fuse === 0 || !M.list.has(cr2.key), 4000, 'pavio apaga longe'); assert.ok(M.list.has(cr2.key), 'longe do jogador o estourao não explode'); clear();
  console.log('ok estourao: pavio e inchaço, explosão machuca e fura o chão, não derruba o bloco mágico, pavio apaga se você foge');

  // ---- bordas e limpeza: o mob não anda para fora da ilha; longe do jogador (ou monstro sobrando de dia) some ----
  clear(); day(); await stand(0.5, 0.5);
  for (let x = 21; x <= 23; x++) for (let z = 21; z <= 23; z++) ob.setBlock(x, 19, z, B.GRASS);
  const edge = mob(MOB.COW, 22.5, 22.5); edge.mode = 'walk'; edge.tx = 40; edge.tz = 22.5; edge.t = 8; await wait(3500);
  assert.ok(edge.body.y > 19 && edge.body.x < 23.9 && M.list.has(edge.key), 'a vaca para na beirada em vez de cair (x ' + edge.body.x.toFixed(2) + ', y ' + edge.body.y.toFixed(2) + ')'); clear();
  const far = mob(MOB.COW, 5.5, 5.5); far.body.x = 90; const zfar = mob(MOB.ZOMBIE, 0.5, 8.5); zfar.age = 13; zfar.body.x = 26.5; M.cull(ob.mobs.alivePlayers());
  assert.ok(!M.list.has(far.key), 'animal a 70+ blocos some'); assert.ok(!M.list.has(zfar.key), 'monstro sobrando de dia, longe, some'); clear();
  console.log('ok bordas e limpeza: não cai da ilha; mobs distantes saem do limite');

  await cl.leave(); console.log('ok mobs: 5 tipos com IA, nascimento por luz e hora, combate e drops');
} catch (e) { console.error('FALHOU:', e); process.exit(1); }
process.exit(0);
