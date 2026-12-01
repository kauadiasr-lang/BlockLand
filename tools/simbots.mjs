// Simula uma partida de Bedwars solo (1 humano parado + 3 robôs) acelerada, sem rede em tempo real, e imprime a linha do tempo.
// Uso: node tools/simbots.mjs [minutos]
import colyseus from 'colyseus';
import transport from '@colyseus/ws-transport';
import { createServer } from 'http';
import { BedwarsRoom } from '../server/rooms.js';
import { createRequire } from 'node:module';
const { Server } = colyseus; const { Client: C } = createRequire(import.meta.url)('colyseus.js');
const minutes = Number(process.argv[2]) || 10;
class T extends BedwarsRoom { onCreate(o) { super.onCreate(o); globalThis.__bw = this; } }
const http = createServer(); const gs = new Server({ transport: new transport.WebSocketTransport({ server: http }) }); gs.define('bedwars', T);
await new Promise((r) => { http.listen(2598, r); });
const c = new C('ws://localhost:2598'); const me = await c.joinOrCreate('bedwars', { name: 'Parado' }); ['chat', 'phase', 'b', 'blocks', 'reset', 'start', 'kb', 'hurt', 'coins', 'deny', 'bedBroken', 'results', 'kill', 'bwEvent', 'tnt', 'boom', 'bought', 'healed', 'emote'].forEach((k) => me.onMessage(k, () => {}));
await new Promise((r) => { setTimeout(r, 300); });
const rb = globalThis.__bw; rb.startGame();
const log = []; const origBroadcast = rb.broadcast.bind(rb);
rb.broadcast = (type, msg) => { if (type === 'chat' && msg.from === '*') log.push(`${(rb.elapsed / 60).toFixed(1)}min ${msg.text}`); return origBroadcast(type, msg); };
const dt = 1 / 30; let simNow = Date.now(); Date.now = () => simNow; // relógio simulado: limites de taxa (golpes, compras) valem em tempo de jogo
for (let i = 0; i < minutes * 60 * 30 && rb.state.phase === 'playing'; i++) {
  simNow += dt * 1000; rb.tick(dt);
  if (process.env.BOTDBG && i % (30 * 20) === 0) console.log(`t${(rb.elapsed).toFixed(0)}s ` + [...rb.brains.entries()].map(([id, br]) => { const q = rb.state.players.get(id); return `${id}:${br.mode}@${q.x.toFixed(0)},${q.y.toFixed(0)},${q.z.toFixed(0)} lã${q.wool} hp${q.hp.toFixed(0)} tgt${br.target && typeof br.target === 'string' ? br.target + '(' + (rb.state.players.get(br.target)?.hp.toFixed(0)) + ')' : '-'} sw${q.sword}`; }).join(' | '));
  if (i % (30 * 60) === 0) { const s = [...rb.state.players.entries()].map(([id, p]) => `${p.name}[${p.team}] hp${p.hp.toFixed(0)} esp${p.sword} arm${p.armor} lã${p.wool} cama${rb.state.teams.get(p.team)?.bed ? 'S' : 'N'}`).join(' | '); log.push(`-- ${(rb.elapsed / 60).toFixed(0)}min: ${s}`); }
}
console.log(log.slice(-60).join('\n')); console.log('fase final:', rb.state.phase, 'vencedor:', rb.state.winner || '-', 'tempo', (rb.elapsed / 60).toFixed(1), 'min');
process.exit(0);
