// Fuzz: manda mensagens lixo para todas as salas e confirma que o servidor não lança erro nem trava. Uso: node tools/fuzz.mjs [sala]
import colyseus from 'colyseus';
import transport from '@colyseus/ws-transport';
import { createServer } from 'http';
import { createRequire } from 'node:module';
import { HubRoom, ObbyRoom, BedwarsRoom, StealPetRoom } from '../server/rooms.js';
import { MurderRoom } from '../server/murder.js';
import { SkywarsRoom } from '../server/skywars.js';
import { OneBlockRoom } from '../server/oneblock.js';
process.env.SAVE_FILE = '/tmp/claude-0/fuzz-saves.json';
const { Server } = colyseus; const { Client } = createRequire(import.meta.url)('colyseus.js');
const http = createServer(); const gs = new Server({ transport: new transport.WebSocketTransport({ server: http }) });
const defs = { hub: HubRoom, obby: ObbyRoom, bedwars: BedwarsRoom, stealpet: StealPetRoom, murder: MurderRoom, skywars: SkywarsRoom, oneblock: OneBlockRoom };
Object.entries(defs).forEach(([n, c]) => gs.define(n, c));
await new Promise((r) => { http.listen(2595, r); });
const client = new Client('ws://localhost:2595'), wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const bad = []; const onErr = (e) => bad.push(String(e?.stack || e).split('\n').slice(0, 4).join(' | ')); process.on('uncaughtException', onErr); process.on('unhandledRejection', onErr);
const types = ['input', 'chat', 'place', 'break', 'hit', 'buy', 'upgrade', 'eat', 'buyEgg', 'stealStart', 'steal', 'drop', 'sell', 'lock', 'rebirth', 'gear', 'buyOffer', 'openCrate', 'fuse', 'trap', 'emote', 'shoot', 'openChest', 'foo'];
const deep = (n) => (n ? { a: deep(n - 1), id: 'x'.repeat(50), x: 1e308 } : 1);
const payloads = [undefined, null, 0, -1, 1e308, -1e308, NaN, Infinity, 'x', 'x'.repeat(3000), {}, [], [[1, 2]], { id: {} }, { id: '__proto__' }, { item: '__proto__' }, { id: 'constructor' }, { x: 'a', y: [], z: null }, { x: 1.5, y: -5, z: 1e9, kind: 'tnt' }, { x: 0, y: 0, z: 0, kind: 'obsidian' }, { biome: -1 }, { biome: 1e9 }, { biome: '3' }, { id: 5, mx: 'q', mz: {}, jump: 'yes', ay: 1e99, ap: -1e99 }, deep(8), { mx: 99, mz: -99, jump: true, down: true, ry: NaN, ay: NaN, ap: NaN }, true, false];
const only = process.argv[2];
for (const name of Object.keys(defs).filter((n) => !only || n === only)) {
  const t00 = Date.now(); const keeper = await client.joinOrCreate(name, { name: 'Fica' }); await wait(120); const t0 = keeper.state.serverTime;
  for (const t of types) {
    const fz = await client.joinOrCreate(name, { name: 'F'.repeat(40) + '<script>', look: { hs: 'x', sk: 12, tc: null }, token: { a: 1 } });
    for (const pl of payloads) { try { fz.send(t, pl); } catch { /* serialização inválida no cliente */ } }
    await wait(60); try { fz.leave(); } catch { /* ok */ }
  }
  await wait(300);
  { const js = keeper.state.players.toJSON?.() || {}; if (process.env.FUZZDBG) console.log('  jogadores no estado:', Object.keys(js).length, 'campos', Object.keys(Object.values(js)[0] || {}).length); Object.entries(js).forEach(([id, pl]) => Object.entries(pl).forEach(([k, v]) => { if (typeof v === 'number' && !Number.isFinite(v)) bad.push(`${name}: campo ${k} do jogador ficou ${v}`); })); }
  console.log(`${name}: ${keeper.state.serverTime > t0 + 0.3 ? 'rodando' : 'TRAVOU'} (${((Date.now() - t00) / 1000).toFixed(1)}s) erros até aqui: ${bad.length}`);
  keeper.leave(); await wait(150);
}
if (bad.length || process.exitCode) { console.error('ERROS:\n' + bad.slice(0, 5).join('\n')); process.exit(1); }
console.log('fuzz ok: nenhuma exceção não tratada'); process.exit(0);
