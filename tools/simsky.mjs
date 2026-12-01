// Simula uma rodada de Skywars acelerada (1 humano parado + 5 robôs). Uso: node tools/simsw.mjs [segundos]
import colyseus from 'colyseus';
import transport from '@colyseus/ws-transport';
import { createServer } from 'http';
import { createRequire } from 'node:module';
import { SkywarsRoom } from '../server/skywars.js';
const { Server } = colyseus; const { Client } = createRequire(import.meta.url)('colyseus.js');
class T extends SkywarsRoom { onCreate(o) { super.onCreate(o); globalThis.__sw = this; } }
const http = createServer(); const gs = new Server({ transport: new transport.WebSocketTransport({ server: http }) }); gs.define('skywars', T);
await new Promise((r) => { http.listen(2596, r); });
const me = await new Client('ws://localhost:2596').joinOrCreate('skywars', { name: 'Parado' });
['chat', 'phase', 'kill', 'results', 'coins', 'loot', 'chestOpened', 'refill', 'b', 'blocks', 'reset', 'hurt', 'kb', 'tnt', 'boom', 'deny', 'healed', 'emote'].forEach((k) => me.onMessage(k, () => {}));
await new Promise((r) => { setTimeout(r, 300); });
const sw = globalThis.__sw, log = []; const ob = sw.broadcast.bind(sw);
sw.broadcast = (t, m) => { if (t === 'chat' && m.from === '*') log.push(`${sw.elapsed.toFixed(0)}s ${m.text}`); return ob(t, m); };
let now = Date.now(); Date.now = () => now; const dt = 1 / 30; sw.startGame();
for (let i = 0; i < (Number(process.argv[2]) || 240) * 30 && sw.state.phase !== 'ended'; i++) { now += dt * 1000; sw.tick(dt); if (process.env.BOTDBG && i % 600 === 0) console.log(`t${sw.elapsed.toFixed(0)}s ` + [...sw.brains.entries()].map(([id, b]) => { const q = sw.state.players.get(id); return `${id}:${b.mode}${q.alive ? '' : '(x)'}@${q.x.toFixed(0)},${q.y.toFixed(0)},${q.z.toFixed(0)} lã${q.wool} esp${q.sword} hp${q.hp.toFixed(0)}`; }).join(' | ')); }
console.log(log.join('\n')); console.log('fase', sw.state.phase, 'vencedor', sw.state.winner, 'vivos', [...sw.state.players.values()].filter((p) => p.alive).length);
process.exit(0);
