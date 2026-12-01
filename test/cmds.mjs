// Comandos de movimento: o servidor repete cada comando (input + dt) na mesma ordem e chega EXATAMENTE onde a simulação local chega.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import colyseus from 'colyseus';
import transport from '@colyseus/ws-transport';
import { createServer } from 'http';
import { HubRoom } from '../server/rooms.js';
import { advance, newBody } from '../shared/movement.js';
const require = createRequire(import.meta.url);
const { Client } = require('colyseus.js');
const { Server } = colyseus;
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 6000, what = '') => { const t = Date.now(); while (!(await fn())) { if (Date.now() - t > ms) throw new Error('timeout ' + what); await wait(20); } };
const http = createServer(), gs = new Server({ transport: new transport.WebSocketTransport({ server: http }) });
class Tracked extends HubRoom { onCreate(o) { super.onCreate(o); globalThis.__r = this; } } gs.define('hub', Tracked);
await new Promise((r) => { http.listen(2594, r); });
try {
  const cl = await new Client('ws://localhost:2594').joinOrCreate('hub', { name: 'Cmd' }), room = globalThis.__r, sid = cl.sessionId;
  ['kb', 'b', 'blocks', 'chat', 'reset', 'coins', 'phase', 'hurt', 'cp', 'checkpoint', 'finish', 'results', 'order', 'goto', 'sleep'].forEach((k) => cl.onMessage(k, () => {}));
  await until(() => room.bodies.get(sid), 3000, 'corpo'); await wait(1500); // depois da entrada o servidor ainda acomoda o jogador (queda inicial/imobilização curta)
  const sb = room.bodies.get(sid); const mine = newBody({ x: sb.x, y: sb.y, z: sb.z }); Object.assign(mine, { ...sb });
  const world = room.world; // o Hub não tem plataformas móveis: o resultado só depende dos comandos
  // O servidor repete cada comando (input + dt) e tem de chegar exatamente onde a simulação local chega. Distâncias curtas: assim nenhuma
  // plataforma móvel do mapa entra no caminho (o teste local não as tem).
  const run = async (cmds, label) => {
    const sb = room.bodies.get(sid); const mine = newBody({ x: sb.x, y: sb.y, z: sb.z }); Object.assign(mine, { ...sb });
    for (const c of cmds) advance(mine, { mx: c[0], mz: c[1], jump: !!(c[2] & 1), down: !!(c[2] & 2) }, c[3] / 1000, room.world, []);
    const x0 = sb.x, z0 = sb.z;
    cl.send('cmds', { c: cmds }); await until(() => (room.cmdQ.get(sid)?.length || 0) > 0, 3000, 'comandos chegaram'); await until(() => (room.cmdQ.get(sid)?.length || 0) === 0, 8000, 'fila consumida'); await wait(40); // mede logo após o último comando (depois disso o corpo só desacelera)
    const err = Math.hypot(sb.x - mine.x, sb.z - mine.z);
    console.log(label, '| servidor', (sb.x - x0).toFixed(3), (sb.z - z0).toFixed(3), '| local', (mine.x - x0).toFixed(3), (mine.z - z0).toFixed(3), '| diferença', err.toFixed(4));
    assert.ok(err < 0.02, `${label}: servidor e simulação local no mesmo lugar (diferença ${err.toFixed(4)})`);
    await wait(700);
  };
  let s = 5; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  await run(Array.from({ length: 8 }, () => [1, 0, 0, 50]), 'andar +x por 400 ms');
  await run(Array.from({ length: 14 }, (_, i) => [[0, 1, 0][Math.floor(i / 5)], [1, 0, -1][Math.floor(i / 5)], 0, 16 + Math.floor(rnd() * 25)]), 'virar e parar com dt variável (16 a 40 ms)');
  // ninguém anda mais depressa que o relógio: 400 comandos de 100 ms enviados de uma vez não podem ser consumidos instantaneamente
  cl.send('cmds', { c: Array.from({ length: 16 }, () => [1, 0, 0, 100]) }); await wait(150);
  assert.ok((room.cmdQ.get(sid)?.length || 0) > 8, 'o orçamento de tempo segura comandos adiantados (anti-aceleração)');
  await cl.leave(); console.log('ok comandos: o servidor repete a sequência do cliente e respeita o relógio');
} catch (e) { console.error('FALHOU:', e); process.exit(1); }
process.exit(0);
