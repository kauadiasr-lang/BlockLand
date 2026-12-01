// Teste de "estresse": vários jogadores-robô fazem ações aleatórias (comprar, roubar, trocar, fundir, trancar...) no Steal a Pet
// e, a cada segundo, conferimos invariantes (donos existentes, vagas únicas, moedas finitas...). Uso: node tools/soak.mjs [segundos]
import colyseus from 'colyseus';
import transport from '@colyseus/ws-transport';
import { createServer } from 'http';
import { createRequire } from 'node:module';
import { StealPetRoom } from '../server/rooms.js';
import { buildPetWorld } from '../shared/world.js';
import { stealTime } from '../shared/pets.js';
process.env.SAVE_FILE = '/tmp/claude-0/soak-saves.json'; process.env.DEV_COINS = '5000000';
const { Server } = colyseus; const { Client } = createRequire(import.meta.url)('colyseus.js');
class T extends StealPetRoom { onCreate(o) { super.onCreate(o); globalThis.__sp = this; } }
const http = createServer(); const gs = new Server({ transport: new transport.WebSocketTransport({ server: http }) }); gs.define('stealpet', T);
await new Promise((r) => { http.listen(2594, r); });
const bad = []; const onErr = (e) => bad.push('EXC ' + String(e?.stack || e).split('\n').slice(0, 4).join(' | ')); process.on('uncaughtException', onErr); process.on('unhandledRejection', onErr);
const N = 5, secs = Number(process.argv[2]) || 60, meta = buildPetWorld().meta, rnd = (n) => Math.floor(Math.random() * n), pick = (a) => a[rnd(a.length)];
const clients = []; for (let i = 0; i < N; i++) { const r = await new Client('ws://localhost:2594').joinOrCreate('stealpet', { name: 'Bot' + i, token: 'soaktoken000000' + String(i).padStart(2, '0') + 'xx' }); r.onMessage('*', () => {}); clients.push(r); }
await new Promise((r) => { setTimeout(r, 400); });
const rm = globalThis.__sp; const ids = clients.map((c) => c.sessionId);
const check = (t) => {
  const st = rm.state, caps = new Map();
  st.players.forEach((p, id) => { caps.set(id, rm.capacity(id)); for (const k of ['coins', 'income', 'x', 'y', 'z']) if (!Number.isFinite(p[k])) bad.push(`t${t}: ${p.name}.${k}=${p[k]}`); if (p.coins < 0) bad.push(`t${t}: ${p.name} moedas negativas ${p.coins}`); if (p.holding) { const q = st.pets.get(p.holding); if (!q || q.holder !== id) bad.push(`t${t}: ${p.name} segura pet inconsistente`); } });
  const used = new Map();
  st.pets.forEach((q, k) => {
    if (!st.players.has(q.owner)) bad.push(`t${t}: pet ${k} sem dono`);
    if (q.holder && !st.players.has(q.holder)) bad.push(`t${t}: pet ${k} com ladrão inexistente`);
    if (q.slot < 0 || q.slot >= 15) bad.push(`t${t}: pet ${k} slot inválido ${q.slot}`);
    const key = `${q.owner}:${q.slot}`; if (used.has(key)) bad.push(`t${t}: slot repetido ${key}`); used.set(key, k);
    if (q.slot >= (caps.get(q.owner) ?? 10) && st.players.has(q.owner)) bad.push(`t${t}: pet ${k} fora da capacidade (slot ${q.slot})`);
  });
  st.traps.forEach((tr, k) => { if (!st.players.has(tr.owner)) bad.push(`t${t}: armadilha ${k} sem dono`); });
  st.offers.forEach((o, k) => { if (!Number.isFinite(o.price) || o.price <= 0) bad.push(`t${t}: oferta ${k} com preço ${o.price}`); });
};
const busy = new Set();
const act = (i) => {
  if (busy.has(i)) return; const c = clients[i], id = ids[i], p = rm.state.players.get(id); if (!p) return; const r = rnd(26);
  const mine = [...rm.state.pets.entries()].filter(([, q]) => q.owner === id), others = [...rm.state.pets.entries()].filter(([, q]) => q.owner !== id && !q.holder);
  if (r === 0) { const e = pick(meta.eggs); rm.teleport(id, { x: e.x + 1, y: 10, z: e.z }); c.send('buyEgg', { biome: e.biome }); }
  else if (r === 1) { const [oid, o] = pick([...rm.state.offers.entries(), [0, null]]); if (o) { const pp = rm.offerPos(o); rm.teleport(id, { x: pp.x + 1, y: 10, z: pp.z }); c.send('buyOffer', { id: oid }); } }
  else if (r === 2 && rm.state.crateOn) { rm.teleport(id, { x: rm.state.crateX + 1, y: 10, z: rm.state.crateZ }); c.send('openCrate', {}); }
  else if (r === 3) { const pl = meta.plots[p.plot]; rm.teleport(id, { x: pl.cx + 0.5, y: 10, z: pl.cz + 0.5 }); c.send('place', {}); }
  else if (r === 4 && mine.length && Math.random() < 0.25) { const pl = meta.plots[p.plot]; rm.teleport(id, { x: pl.cx + 0.5, y: 10, z: pl.cz + 0.5 }); c.send('sell', { id: pick(mine)[0] }); }
  else if (r === 5 && mine.length) { const pl = meta.plots[p.plot]; rm.teleport(id, { x: pl.cx + 0.5, y: 10, z: pl.cz + 0.5 }); c.send('fuse', { id: pick(mine)[0] }); }
  else if (r === 6 && Math.random() < 0.2) c.send('rebirth', {});
  else if (r === 7) c.send('gear', { id: pick(['speed', 'cloak', 'luck']) });
  else if (r === 8) { const pl = meta.plots[p.plot]; rm.teleport(id, { x: pl.cx + 0.5 + rnd(5) - 2, y: 10, z: pl.cz + 0.5 + rnd(5) - 2 }); c.send('trap', {}); }
  else if (r === 9) { const lb = meta.plots[p.plot]?.lockBtn; if (lb) rm.teleport(id, { x: lb.x, y: 10, z: lb.z }); }
  else if ((r === 10 || r === 11 || r === 13) && others.length) { const [pid, q] = pick(others), ow = rm.state.players.get(q.owner), pad = ow && meta.plots[ow.plot]?.slots[q.slot]; if (pad && !p.holding) { busy.add(i); rm.teleport(id, { x: pad.x + 1.2, y: 10, z: pad.z }); c.send('stealStart', { id: pid }); setTimeout(() => { c.send('steal', { id: pid }); setTimeout(() => { const pl2 = meta.plots[p.plot]; rm.teleport(id, { x: pl2.cx + 0.5, y: 10, z: pl2.cz + 0.5 }); c.send('place', {}); busy.delete(i); }, 700 + rnd(1500)); }, stealTime(q.type) * 1000 + 300); } }
  else if (r === 12) { const pl = meta.plots[p.plot]; rm.teleport(id, { x: pl.cx + 0.5, y: 10, z: pl.cz + 0.5 }); c.send('place', {}); }
  else if (r === 13) c.send('drop', {});
  else if (r === 14) { const to = pick(ids.filter((x) => x !== id)); c.send('tradeReq', { to }); }
  else if (r === 15) { const tid = rm.tradeOf.get(id); if (tid) c.send('tradeOffer', { pets: mine.slice(0, 1 + rnd(3)).map(([k]) => k) }); }
  else if (r === 16) { if (rm.tradeOf.get(id)) c.send('tradeReady', { on: Math.random() < 0.8 }); }
  else if (r === 17) c.send('tradeAnswer', { from: pick(ids), ok: Math.random() < 0.8 });
  else if (r === 18) c.send('tradeCancel', {});
  else if (r === 19) c.send('input', { mx: Math.random() * 2 - 1, mz: Math.random() * 2 - 1, jump: Math.random() < 0.3, ay: Math.random() * 6, ap: 0, ry: 0 });
  else if (r === 20) { const pl = meta.plots[p.plot]; rm.teleport(id, { x: pl.lockBtn.x, y: 10, z: pl.lockBtn.z }); }
  else if (r === 21 && mine.length) c.send('drop', {});
  else if (r === 22 && mine.length) c.send('fav', { id: pick(mine)[0] });
  else if (r === 23) { const pl = meta.plots[p.plot]; rm.teleport(id, { x: pl.cx + 0.5, y: 10, z: pl.cz + 0.5 }); c.send('sellCheap', {}); }
  else if (r === 24) c.send('factory', {});
  else if (r === 25) c.send('fav', { id: String(rnd(99)) });
};
const ev = { roubos: 0, trocas: 0, fusoes: 0, armadilhas: 0, caixas: 0, renasc: 0 }; const ob = rm.broadcast.bind(rm); rm.broadcast = (ty, m) => { if (ty === 'chat') { const x = m.text || ''; if (x.includes('roubou')) ev.roubos++; else if (x.includes('fizeram uma troca')) ev.trocas++; else if (x.includes('fundiu')) ev.fusoes++; else if (x.includes('armadilha')) ev.armadilhas++; else if (x.includes('caixa misteriosa e ganhou')) ev.caixas++; else if (x.includes('renasceu')) ev.renasc++; } return ob(ty, m); };
rm.spawnDivine?.(); rm.spawnCrate?.();
const mem0 = process.memoryUsage().heapUsed; let t = 0; const iv = setInterval(() => { for (let k = 0; k < 6; k++) act(rnd(N)); }, 120); const chk = setInterval(() => { t++; check(t); }, 1000);
await new Promise((r) => { setTimeout(r, secs * 1000); }); clearInterval(iv); clearInterval(chk); check(t + 1);
const pets = rm.state.pets.size; let rb = 0; rm.state.players.forEach((p) => { rb += p.rebirths; });
console.log(`memória: ${(mem0 / 1e6).toFixed(0)} MB -> ${(process.memoryUsage().heapUsed / 1e6).toFixed(0)} MB (heap)`);
console.log('eventos:', JSON.stringify(ev), 'pets criados:', rm.nextPet - 1);
console.log(`soak: ${secs}s, ${N} jogadores, ${pets} pets no fim, renascimentos totais ${rb}, ofertas ${rm.state.offers.size}, trocas abertas ${rm.trades.size}`);
if (bad.length) { console.error('PROBLEMAS (' + bad.length + '):\n' + [...new Set(bad)].slice(0, 12).join('\n')); process.exit(1); }
console.log('soak ok: invariantes mantidas e nenhuma exceção'); process.exit(0);
