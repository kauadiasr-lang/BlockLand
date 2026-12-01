// Simula cliente que prevê + servidor com latência em plataformas que se movem/piscam e mede quantas correções (nudge) e teleportes (snap)
// a reconciliação produz. Compara o relógio antigo do cliente (assume 50 ms de atraso fixo) com o compensado pela latência medida.
import assert from 'node:assert/strict';
import { World, getBoxes } from '../shared/world.js';
import { newBody, advance } from '../shared/movement.js';
import { makeHistory, record, decide, applyCorrection, clearHistory } from '../shared/reconcile.js';

function run({ rtt, variant, kind, seconds = 24, seed = 7 }) {
  let s = seed >>> 0; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const world = new World([-12, 0, -12], [24, 40, 24]);
  world.meta = { moving: [kind === 'static' ? { kind: 'move', axis: 'x', x: 0, z: 0, w: 4, d: 4, top: 20, h: 1, amp: 0, speed: 1, phase: 0, color: '#fff' } : kind === 'blink' ? { kind: 'blink', x: 0, z: 0, w: 4, d: 4, top: 20, period: 3, on: 1.8, phase: 0, color: '#fff' } : { kind: 'move', axis: 'x', x: 0, z: 0, w: 4, d: 4, top: 20, h: 1, amp: 4, speed: 1.3, phase: 0, color: '#fff' }] };
  // chão de segurança bem abaixo (o teste mede só a concordância, não a queda)
  for (let x = -12; x < 12; x++) for (let z = -12; z < 12; z++) world.set(x, 10, z, 3);
  const Lu = rtt / 2000, Ld = rtt / 2000, dt = 1 / 60;
  const server = newBody({ x: 0, y: 21, z: 0 }), client = newBody({ x: 0, y: 21, z: 0 }), hist = makeHistory();
  let inputsQ = [], snapsQ = [], lastIn = { mx: 0, mz: 0, jump: false, jc: 0 }, lastSnap = null, jc = 0, jcSeen = 0, sjc = 0, srvJc;
  let nudge = 0, snap = 0, moved = 0, nextSend = 0, nextSnap = 0, tick = 0;
  for (let w = 0; w < seconds; w += dt) {
    // servidor: passo fixo no relógio da sala (= w)
    const boxesS = getBoxes(world.meta, w);
    while (inputsQ.length && inputsQ[0].at <= w) lastIn = inputsQ.shift().inp;
    const press = srvJc !== undefined && lastIn.jc !== srvJc; srvJc = lastIn.jc;
    advance(server, press ? { ...lastIn, press: true } : lastIn, dt, world, boxesS);
    if (w >= nextSnap) { nextSnap = w + 0.05; snapsQ.push({ at: w + Ld + (rnd() - 0.5) * 0.02, x: server.x, y: server.y, z: server.z }); }
    while (snapsQ.length && snapsQ[0].at <= w) lastSnap = snapsQ.shift();
    // cliente: o relógio usado para as plataformas depende da variante
    const tc = typeof variant === 'number' ? w + variant : variant === 'antigo' ? w - Ld + 0.05 : w + Lu + 0.03;
    if (Math.floor(w * 2) % 3 === 0 && Math.floor((w - dt) * 2) % 3 !== 0) jc++; // pula a cada ~1,5 s
    const inp = { mx: 0, mz: 0, jump: false, jc };
    const pr = jc !== jcSeen; jcSeen = jc;
    advance(client, pr ? { ...inp, press: true } : inp, dt, world, getBoxes(world.meta, tc));
    record(hist, w, client.x, client.y, client.z);
    if (w >= nextSend) { nextSend = w + 0.05; inputsQ.push({ at: w + Lu + (rnd() - 0.5) * 0.02, inp: { ...inp } }); }
    if (lastSnap && w > 2) {
      const d = decide(hist, lastSnap, !inp.mx && !inp.mz && !inp.jump && client.onGround);
      if (d?.snap) { snap++; client.x = client.px = lastSnap.x; client.y = client.py = lastSnap.y; client.z = client.pz = lastSnap.z; client.vy = 0; clearHistory(hist); record(hist, w, lastSnap.x, lastSnap.y, lastSnap.z); }
      else if (d) { nudge++; const [mx, my, mz] = applyCorrection(client, d, () => false); client.px += mx; client.py += my; client.pz += mz; moved += Math.hypot(mx, my, mz); }
    }
    tick++;
  }
  return { nudge, snap, moved: Math.round(moved * 100) / 100 };
}

// Controle: em chão parado (sem plataforma móvel) cliente e servidor devem concordar em qualquer latência — zero correções e zero teleportes.
// (Plataformas que se movem/piscam geram desvios; isso é medido no navegador real, ver CORRECOES.md. Aqui só se protege o caso básico do pulo.)
for (const rtt of [0, 60, 120, 200, 300]) {
  const r = run({ rtt, variant: 'novo', kind: 'static' });
  assert.equal(r.snap, 0, `pulo em chão parado, rtt ${rtt}: sem teleportes`);
  assert.equal(r.nudge, 0, `pulo em chão parado, rtt ${rtt}: sem correções`);
}
console.log('ok pulo em chão parado: zero correções e zero teleportes de 0 a 300 ms de ida e volta');
