// Robôs do Bedwars com a cama FORA da casa: saem da casa pela porta, dão a volta pela borda, escavam o escudo de lã e quebram a cama;
// e repõem o escudo da própria cama. Roda com relógio simulado (sem esperar tempo real).
import assert from 'node:assert/strict';
process.env.BOT_SEED = '2';
import colyseus from 'colyseus';
import transport from '@colyseus/ws-transport';
import { createServer } from 'http';
import { createRequire } from 'node:module';
import { BedwarsRoom } from '../server/rooms.js';
const { Server } = colyseus; const { Client: C } = createRequire(import.meta.url)('colyseus.js');
class T extends BedwarsRoom { onCreate(o) { super.onCreate(o); globalThis.__bw = this; } }
const http = createServer(); const gs = new Server({ transport: new transport.WebSocketTransport({ server: http }) }); gs.define('bedwars', T);
await new Promise((r) => http.listen(2596, r));
const c = new C('ws://localhost:2596'); const me = await c.joinOrCreate('bedwars', { name: 'Parado' });
['chat', 'phase', 'b', 'blocks', 'reset', 'start', 'kb', 'hurt', 'coins', 'deny', 'bedBroken', 'results', 'kill', 'burn', 'emote', 'mapEdits', 'mb'].forEach((k) => me.onMessage(k, () => {}));
await new Promise((r) => setTimeout(r, 300));
const rb = globalThis.__bw; rb.startGame();
const dt = 1 / 30; let simNow = Date.now(); Date.now = () => simNow;
const step = (n) => { for (let i = 0; i < n * 30; i++) { simNow += dt * 1000; rb.tick(dt); } };
const ids = [...rb.brains.keys()], id = ids[1], br = rb.brains.get(id), q = rb.state.players.get(id), mine = rb.meta.teams.find((t) => t.id === q.team);
rb.brains.forEach((b2, bid) => { if (bid !== id) { b2.mode = 'farm'; b2.raidAt = 1e9; } });
const fail = (e) => { console.error('FALHOU:', e); process.exit(1); };
try {
  // 1) sair da casa pela porta: robô no meio da própria casa com alvo longe, fora da casa
  const house = (x, z) => Math.abs(x - mine.cx) <= 6.6 && Math.abs(z - mine.cz) <= 6.6;
  assert.ok(house(q.x, q.z), 'o robô começa dentro da própria casa');
  q.wool = 64; q.sword = 2; br.raidAt = 0; br.cycle = 0; br.mode = 'farm'; br.modeT = 99; rb.state.players.forEach((p2, pid) => { if (pid !== id) p2.shield = 3600; });
  br.enemies = () => []; // só navegação (sem lutar com ninguém)
  step(8);
  assert.ok(!house(q.x, q.z), `o robô sai da casa pela porta (está em ${q.x.toFixed(1)},${q.z.toFixed(1)})`);
  // 2) incursão: teleporta para a borda da ilha inimiga e confere que contorna a casa e quebra a cama
  const enemy = rb.meta.teams.find((t) => t.id !== q.team && t.id === br.target) || rb.meta.teams.find((t) => t.id !== q.team);
  br.target = enemy.id; br.mode = 'raid'; br.modeT = 0; br.side = 0;
  const rim = [enemy.cx - Math.sign(enemy.cx) * 10.4, enemy.cz - Math.sign(enemy.cz) * 10.4]; // lado da frente da ilha (virado para o centro)
  rb.teleport(id, { x: rim[0] + (enemy.cx ? 0 : 0.5), y: 30, z: rim[1] + (enemy.cz ? 0 : 0.5) });
  const shield0 = enemy.shield.length, before = q.kills + 0;
  let t = 0; while (rb.state.teams.get(enemy.id)?.bed && t < 40) { step(1); t++; }
  assert.ok(!rb.state.teams.get(enemy.id).bed, `o robô quebrou a cama de ${enemy.id} (${t}s)`);
  assert.ok(enemy.shield.some(([x, y, z]) => rb.world.get(x, y, z) === 0), 'para chegar à cama ele quebrou parte do escudo de lã');
  assert.ok(q.bedsBroken >= 1, 'a cama contou para o robô');
  console.log(`ok robô contorna a casa, escava o escudo e quebra a cama (${t}s, escudo ${shield0} blocos)`);
  // 3) defesa: robô repõe o escudo da própria cama
  br.mode = 'farm'; br.modeT = 10; br.target = null; br.raidAt = 1e9; q.wool = 40; br.trail.length = 0; /* sem nova incursão: só defesa */ rb.teleport(id, { x: mine.gen.x, y: mine.gen.y, z: mine.gen.z });
  const broken = mine.shield.filter((_, k) => k % 4 === 0).slice(0, 6); broken.forEach(([x, y, z]) => rb.setBlock(x, y, z, 0));
  const missing = () => mine.shield.filter(([x, y, z]) => rb.world.get(x, y, z) === 0).length;
  assert.equal(missing(), broken.length);
  t = 0; while (missing() > 0 && t < 40) { step(1); t++; }
  assert.equal(missing(), 0, `o robô repôs a lã do escudo da própria cama (${t}s)`);
  console.log(`ok robô repõe o escudo da própria cama (${t}s)`);
  console.log('ok robôs do bedwars com a cama fora da casa');
} catch (e) { fail(e); }
process.exit(0);
