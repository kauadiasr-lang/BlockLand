// Simula uma rodada de Murder Mystery acelerada (1 humano parado + 5 robôs). Uso: node tools/simmm.mjs [segundos]
import colyseus from 'colyseus';
import transport from '@colyseus/ws-transport';
import { createServer } from 'http';
import { createRequire } from 'node:module';
import { MurderRoom } from '../server/murder.js';
const { Server } = colyseus; const { Client } = createRequire(import.meta.url)('colyseus.js');
class T extends MurderRoom { onCreate(o) { super.onCreate(o); globalThis.__mm = this; } }
const http = createServer(); const gs = new Server({ transport: new transport.WebSocketTransport({ server: http }) }); gs.define('murder', T);
await new Promise((r) => { http.listen(2597, r); });
const me = await new Client('ws://localhost:2597').joinOrCreate('murder', { name: 'Parado' });
['chat', 'phase', 'role', 'killed', 'shot', 'results', 'coins', 'oops', 'gotGun', 'emote'].forEach((k) => me.onMessage(k, () => {}));
await new Promise((r) => { setTimeout(r, 300); });
const mm = globalThis.__mm, log = []; const ob = mm.broadcast.bind(mm);
mm.broadcast = (t, m) => { if (t === 'chat' && m.from === '*') log.push(`${(mm.level.timeLimit - mm.state.timer).toFixed(0)}s ${m.text}`); return ob(t, m); };
let now = Date.now(); Date.now = () => now; const dt = 1 / 30; mm.startRound();
for (let i = 0; i < (Number(process.argv[2]) || 240) * 30 && mm.state.phase !== 'ended'; i++) { now += dt * 1000; mm.tick(dt); }
console.log(log.join('\n')); const mu = [...mm.state.players.values()].find((p) => p.role === 'murderer'); console.log('assassino', mu?.name, 'mortes causadas', mu?.kills); console.log('fase', mm.state.phase, 'vencedor', mm.state.winner, 'vivos', [...mm.state.players.values()].filter((p) => p.alive).length);
process.exit(0);
