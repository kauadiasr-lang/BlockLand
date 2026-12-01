// Estresse dos modos de partida: jogadores-robô mandam ações aleatórias (a cada 80ms) e conferimos campos numéricos e exceções.
// Uso: node tools/soak2.mjs [segundos] [sala]
import colyseus from 'colyseus';
import transport from '@colyseus/ws-transport';
import { createServer } from 'http';
import { createRequire } from 'node:module';
import { ObbyRoom, BedwarsRoom, HubRoom } from '../server/rooms.js';
import { MurderRoom } from '../server/murder.js';
import { SkywarsRoom } from '../server/skywars.js';
import { OneBlockRoom } from '../server/oneblock.js';
const { Server } = colyseus; const { Client } = createRequire(import.meta.url)('colyseus.js');
const defs = { hub: HubRoom, obby: ObbyRoom, bedwars: BedwarsRoom, skywars: SkywarsRoom, murder: MurderRoom, oneblock: OneBlockRoom };
const http = createServer(); const gs = new Server({ transport: new transport.WebSocketTransport({ server: http }) });
const rooms = {}; for (const [n, C] of Object.entries(defs)) { gs.define(n, class extends C { onCreate(o) { super.onCreate(o); rooms[n] = this; } }); }
await new Promise((r) => { http.listen(2593, r); });
const bad = []; const onErr = (e) => bad.push('EXC ' + String(e?.stack || e).split('\n').slice(0, 4).join(' | ')); process.on('uncaughtException', onErr); process.on('unhandledRejection', onErr);
const secs = Number(process.argv[2]) || 40, only = process.argv[3], rnd = (n) => Math.floor(Math.random() * n), pick = (a) => a[rnd(a.length)];
const ACTS = {
  bedwars: ['place', 'break', 'hit', 'buy', 'upgrade', 'eat'], skywars: ['place', 'break', 'hit', 'openChest', 'eat'], murder: ['hit', 'shoot'], oneblock: ['break', 'use'], obby: [], hub: ['emote', 'chat'],
};
const ITEMS = ['wool', 'stone_sword', 'iron_sword', 'diamond_sword', 'chain_armor', 'iron_armor', 'diamond_armor', 'apple', 'tnt', 'obsidian'];
for (const name of Object.keys(defs).filter((n) => !only || n === only)) {
  const cl = []; for (let i = 0; i < 4; i++) { const r = await new Client('ws://localhost:2593').joinOrCreate(name, { name: 'B' + i }); r.onMessage('*', () => {}); cl.push(r); }
  await new Promise((r) => { setTimeout(r, 300); }); const rm = rooms[name];
  if (name === 'bedwars' || name === 'skywars' || name === 'murder') { rm.startGame?.(); rm.startRound?.(); }
  const t0 = Date.now(); let n = 0, errsBefore = bad.length;
  const iv = setInterval(() => {
    cl.forEach((c, i) => {
      const p = rm.state.players.get(c.sessionId); if (!p) return;
      c.send('input', { mx: Math.random() * 2 - 1, mz: Math.random() * 2 - 1, jump: Math.random() < 0.3, down: false, ay: Math.random() * 6.28, ap: Math.random() - 0.5, ry: 0 });
      const acts = ACTS[name]; if (!acts.length || Math.random() < 0.4) return; const a = pick(acts); n++;
      const near = () => ({ x: Math.floor(p.x) + rnd(7) - 3, y: Math.floor(p.y) + rnd(4) - 2, z: Math.floor(p.z) + rnd(7) - 3 });
      if (a === 'place') c.send(a, { ...near(), kind: pick(['wool', 'tnt', 'obsidian', 'ob']) }); else if (a === 'break') c.send(a, near()); else if (a === 'openChest') { const ch = rm.meta?.chests && pick(rm.meta.chests); c.send(a, ch ? { x: ch.x, y: ch.y, z: ch.z } : near()); }
      else if (a === 'hit') c.send(a, { id: pick(cl).sessionId }); else if (a === 'buy') c.send(a, { item: pick(ITEMS) }); else if (a === 'upgrade') c.send(a, { id: pick(['sharp', 'prot', 'forge']) });
      else if (a === 'emote') c.send(a, { id: rnd(4) }); else if (a === 'chat') c.send(a, 'oi'); else c.send(a, {});
    });
    // teleporta de vez em quando para perto de lojas/baús/inimigos para exercitar as regras de alcance
    if (Math.random() < 0.25) { const c = pick(cl), p = rm.state.players.get(c.sessionId); if (p) { const q = rm.state.players.get(pick(cl).sessionId); if (q && q !== p) rm.teleport(c.sessionId, { x: q.x + 1.2, y: q.y, z: q.z }); } }
    if (name === 'bedwars' && Math.random() < 0.1) { const c = pick(cl), t = rm.meta.teams?.find((x) => x.id === rm.state.players.get(c.sessionId)?.team); if (t) rm.teleport(c.sessionId, { x: t.shop.x + 1.5, y: t.shop.y, z: t.shop.z }); }
    if (name === 'bedwars' && Math.random() < 0.1) rm.state.players.forEach((p) => { p.iron += 20; p.gold += 10; p.diamond += 5; p.emerald += 5; });
  }, 80);
  const chk = setInterval(() => rm.state.players.forEach((p) => Object.entries(p.toJSON()).forEach(([k, v]) => { if (typeof v === 'number' && !Number.isFinite(v)) bad.push(`${name}: ${p.name}.${k}=${v}`); if (['iron', 'gold', 'diamond', 'emerald', 'wool', 'tnt', 'apples', 'obsidian', 'hp'].includes(k) && typeof v === 'number' && v < 0) bad.push(`${name}: ${p.name}.${k} negativo ${v}`); })), 500);
  await new Promise((r) => { setTimeout(r, secs * 1000); }); clearInterval(iv); clearInterval(chk);
  console.log(`${name}: ${n} ações em ${((Date.now() - t0) / 1000).toFixed(0)}s, fase ${rm.state.phase}, jogadores ${rm.state.players.size}, problemas novos ${bad.length - errsBefore}`);
  cl.forEach((c) => { try { c.leave(); } catch { /* ok */ } }); await new Promise((r) => { setTimeout(r, 300); });
}
if (bad.length) { console.error('PROBLEMAS:\n' + [...new Set(bad)].slice(0, 12).join('\n')); process.exit(1); }
console.log('soak2 ok'); process.exit(0);
