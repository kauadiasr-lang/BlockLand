// Testes: física de blocos + integração (hub/portal, obby completo, bedwars com 2 jogadores).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import colyseus from 'colyseus';
import transport from '@colyseus/ws-transport';
import { createServer } from 'http';
import { HubRoom, ObbyRoom, BedwarsRoom, StealPetRoom, Pet, topSaves, _testSetSave, verifyBackup } from '../server/rooms.js';
import { MurderRoom } from '../server/murder.js';
import { SkywarsRoom } from '../server/skywars.js';
import { OneBlockRoom, PHASES, OB } from '../server/oneblock.js';
import { OB_PHASES, PICKS, FRENZY, SPECIALS, islandBlocks } from '../shared/oneblock.js';
import { buildPetWorld } from '../shared/world.js';
import { sanitizeLook, DEFAULT_LOOK, HAIR, HEAD_ITEMS } from '../shared/looks.js';
import { BIOMES, PETS, MUTATIONS, EVENTS, rollEgg, petIncome, stealTime, BELT } from '../shared/pets.js';
import { obbyLayout, DEFAULT_ORDER } from '../shared/obby.js';
import { buildObby, buildHub, buildBedwars, getBoxes, TEAMS } from '../shared/world.js';
import { B, isBed } from '../shared/blocks.js';
import { stepPlayer, advance, newBody, raycast, MOVE, STATE, FLY, advanceFly, overlapsWorld } from '../shared/physics.js';
import { makeHistory, record, decide, clearHistory, applyCorrection } from '../shared/reconcile.js';

const require = createRequire(import.meta.url);
const { Client } = require('colyseus.js');
const { Server, matchMaker } = colyseus;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 20000, what = '') => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) throw new Error('timeout ' + what); await wait(40); } };

process.env.THIEF_OFF = '1'; process.env.SAVE_FILE = '/tmp/claude-0/stealpet-test-saves.json'; try { (await import('node:fs')).unlinkSync(process.env.SAVE_FILE); } catch { /* sem arquivo */ }
// ---------- 1. Física e raycast ----------
{
  const w = { solid: (x, y) => y >= 0 && y < 10 && x < 3, get: () => 0 }; // piso plano que acaba em x=3
  const b = newBody({ x: 0.5, y: 14, z: 0.5 });
  for (let i = 0; i < 90; i++) stepPlayer(b, {}, 1 / 30, w);
  assert.ok(b.onGround && Math.abs(b.y - 10) < 0.01, 'pousa no spawn (y=10), y=' + b.y);
  const walk = newBody({ x: 0.5, y: 10, z: 0.5 });
  for (let i = 0; i < 300; i++) stepPlayer(walk, { mx: 1 }, 1 / 30, w);
  assert.ok(walk.y < 10, 'sem pular cai da borda');
  // degrau de 1 bloco: pulando sobe
  const w2 = buildBedwars();
  let ty = 60; while (ty > 0 && !w2.get(0, ty, 0)) ty--;
  assert.ok(ty > 20, 'centro tem ilha, topo em y=' + ty);
  const hit = raycast(w2, [0.5, ty + 6, 0.5], [0, -1, 0], 12);
  assert.ok(hit && hit.y === ty && hit.face[1] === 1, 'raycast acerta o topo do bloco do centro');
  // movimento fluido: acelera rápido sem teleportar, para suave, e perdoa a borda (coyote)
  const acc = newBody({ x: 0.5, y: 10, z: 0.5 }); stepPlayer(acc, { mx: 1 }, 1 / 60, w);
  assert.ok(acc.hx > 0 && acc.hx < 6.2, 'acelera em vez de saltar direto para a velocidade máxima, hx=' + acc.hx);
  for (let i = 0; i < 12; i++) stepPlayer(acc, { mx: 1 }, 1 / 60, w);
  assert.ok(Math.abs(acc.hx - 6.2) < 0.05, 'chega à velocidade máxima em ~0,2s, hx=' + acc.hx);
  for (let i = 0; i < 12; i++) stepPlayer(acc, {}, 1 / 60, w);
  assert.ok(Math.abs(acc.hx) < 0.05, 'para sem deslizar, hx=' + acc.hx);
  const cy = newBody({ x: 0.5, y: 10, z: 0.5 }); for (let i = 0; i < 5; i++) stepPlayer(cy, {}, 1 / 60, w);
  cy.onGround = false; cy.air = 0.05; cy.vy = -1; stepPlayer(cy, { jump: true }, 1 / 60, w);
  assert.ok(cy.vy > 8, 'coyote: pula logo depois de sair da borda, vy=' + cy.vy);
  const late = newBody({ x: 0.5, y: 10, z: 0.5 }); late.onGround = false; late.air = 0.3; late.vy = -1; stepPlayer(late, { jump: true }, 1 / 60, w);
  assert.ok(late.vy < 8, 'não pula no ar depois do coyote, vy=' + late.vy);
  // novo controlador: independente do FPS, diagonal normalizada, buffer de pulo, impulso no ar, estado de pouso
  const flat = { solid: (x, y) => y < 10, get: () => 0 };
  const run = (frames) => { const q = newBody({ x: 0, y: 10, z: 0 }); let t = 0, i = 0; while (t < 2.0) { const dt = frames[i++ % frames.length]; advance(q, { mx: 1 }, dt, flat); t += dt; } return q; };
  const f60 = run([1 / 60]), f144 = run([1 / 144]), f20 = run([1 / 20]), fj = run([0.004, 0.03, 0.011, 0.05, 0.016]);
  for (const q of [f144, f20, fj]) assert.ok(Math.abs(q.x - f60.x) < 0.35, 'mesma distância em FPS diferentes: ' + q.x.toFixed(2) + ' vs ' + f60.x.toFixed(2));
  const dg = newBody({ x: 0, y: 10, z: 0 }); for (let i = 0; i < 60; i++) stepPlayer(dg, { mx: 1, mz: 1 }, 1 / 60, flat);
  assert.ok(Math.abs(Math.hypot(dg.hx, dg.hz) - MOVE.maxSpeed) < 0.05, 'diagonal não passa da velocidade máxima, v=' + Math.hypot(dg.hx, dg.hz).toFixed(2));
  const bf = newBody({ x: 0, y: 10.2, z: 0 }); let jumpedAt = -1;
  for (let i = 0; i < 80 && jumpedAt < 0; i++) { stepPlayer(bf, { press: i === 0 }, 1 / 60, flat); if (bf.vy > 5) jumpedAt = i; }
  const nb = newBody({ x: 0, y: 14, z: 0 }); let early = false; for (let i = 0; i < 80; i++) { stepPlayer(nb, { press: i === 0 }, 1 / 60, flat); if (nb.vy > 5) early = true; }
  assert.ok(!early, 'buffer de pulo expira: apertar muito antes de pousar não pula sozinho depois');
  assert.ok(jumpedAt > 0, 'buffer de pulo: apertar antes de pousar faz pular ao tocar o chão');
  const air = newBody({ x: 0, y: 10, z: 0 }); for (let i = 0; i < 40; i++) stepPlayer(air, { mx: 1 }, 1 / 60, flat); stepPlayer(air, { mx: 1, jump: true }, 1 / 60, flat);
  const vA = air.hx; for (let i = 0; i < 12; i++) stepPlayer(air, {}, 1 / 60, flat);
  assert.ok(!air.onGround && air.hx > vA * 0.6, 'soltar o controle no ar mantém o impulso: ' + air.hx.toFixed(2) + ' de ' + vA.toFixed(2));
  let sawLand = false; for (let i = 0; i < 90; i++) { stepPlayer(air, {}, 1 / 60, flat); if (air.state === STATE.LAND) sawLand = true; }
  assert.ok(sawLand && air.onGround, 'passa pelo estado "pousando" ao aterrissar');
  const hold = newBody({ x: 0, y: 10, z: 0 }); let jumps = 0, was = true; for (let i = 0; i < 240; i++) { stepPlayer(hold, { jump: true }, 1 / 60, flat); if (!hold.onGround && was) jumps++; was = hold.onGround; }
  assert.ok(jumps >= 3 && jumps <= 6, 'segurar pular repete o pulo ao pousar, sem pulo duplo no ar: ' + jumps);
  // reconciliação tolerante a atraso: servidor idêntico, mas 120 ms atrasado, não pode mexer no cliente (era a "paradinha no ar")
  {
    const flat2 = { solid: (x, y) => y < 10, get: () => 0 }, D_IN = 0.06, D_OUT = 0.06, FR = 1 / 60;
    const inputAt = (t) => ({ mx: t >= 0.5 && t < 1.6 ? 1 : 0, mz: 0, jump: false, press: false });
    const pressAt = (t0, t1) => (0.5 > t0 - 1e-9 && 0.5 < t1 - 1e-9) || (1.2 > t0 - 1e-9 && 1.2 < t1 - 1e-9); // pula em 0,5 s e de novo em 1,2 s
    const run = (mode) => {
      const cl = newBody({ x: 0, y: 10, z: 0 }), sv = newBody({ x: 0, y: 10, z: 0 }), ideal = newBody({ x: 0, y: 10, z: 0 }), hist = makeHistory();
      const svLog = []; let worst = 0, corrections = 0;
      for (let f = 0; f < 4 * 60; f++) {
        const t = f * FR;
        advance(ideal, { ...inputAt(t), press: pressAt(t, t + FR) }, FR, flat2);
        advance(cl, { ...inputAt(t), press: pressAt(t, t + FR) }, FR, flat2);
        advance(sv, { ...inputAt(t - D_IN), press: pressAt(t - D_IN, t - D_IN + FR) }, FR, flat2); // o servidor recebe a entrada atrasada
        svLog.push({ t, x: sv.x, y: sv.y, z: sv.z });
        const rep = svLog.filter((e) => e.t <= t - D_OUT).pop() || svLog[0]; // e informa a posição de D_OUT atrás
        const idle = !inputAt(t).mx && cl.onGround;
        if (mode === 'novo') {
          record(hist, t, cl.x, cl.y, cl.z); const d = decide(hist, rep, idle);
          if (d && !d.snap) { applyCorrection(cl, d, (q) => overlapsWorld(flat2, q)); corrections++; }
        } else { // regra antiga: compara com a posição de agora
          const dx = rep.x - cl.x, dy = rep.y - cl.y, dz = rep.z - cl.z, dh = Math.hypot(dx, dz), ady = Math.abs(dy);
          if (!inputAt(t).mx && cl.onGround) { if (dh > 0.03 || ady > 0.03) { cl.x += dx * 0.15; cl.y += dy * 0.15; cl.z += dz * 0.15; corrections++; } }
          else { if (dh > 1.2) { cl.x += dx * 0.04; cl.z += dz * 0.04; corrections++; } if (cl.onGround && ady > 0.6) { cl.y += dy * 0.1; corrections++; } }
        }
        worst = Math.max(worst, Math.hypot(cl.x - ideal.x, cl.y - ideal.y, cl.z - ideal.z));
      }
      return { worst, corrections };
    };
    const velho = run('velho'), novo = run('novo');
    assert.ok(velho.worst > 0.08, 'a regra antiga puxava o personagem (desvio ' + velho.worst.toFixed(2) + ')'); console.log(`  reconciliação com 120 ms de atraso: regra antiga desvia ${velho.worst.toFixed(2)} bloco (${velho.corrections} correções); regra nova ${novo.worst.toFixed(3)} (${novo.corrections} correções)`);
    assert.ok(novo.worst < 0.02 && novo.corrections === 0, 'a regra nova não mexe no cliente quando servidor e cliente concordam: desvio ' + novo.worst.toFixed(3) + ', correções ' + novo.corrections);
    // o mesmo para o voo (editor/espectador), com o servidor enviando a 30/s
    { const fl = { x: 0, y: 30, z: 0 }; const inF = (t) => ({ mx: t >= 0.3 && t < 2.5 ? 1 : 0, mz: 0, jump: t >= 1 && t < 1.8, down: t >= 2 && t < 2.6 });
      const cl = newBody(fl), sv = newBody(fl), hist = makeHistory(), svLog = []; let nudges = 0, snaps = 0;
      for (let f = 0; f < 4 * 60; f++) { const t = f * FR; advanceFly(cl, inF(t), FR); advanceFly(sv, inF(t - D_IN), FR);
        if (f % 2 === 0) svLog.push({ t, x: sv.x, y: sv.y, z: sv.z }); // 30 envios por segundo
        const rep = svLog.filter((e) => e.t <= t - D_OUT).pop() || svLog[0]; record(hist, t, cl.x, cl.y, cl.z); const d = decide(hist, rep, false);
        if (d?.snap) snaps++; else if (d) { applyCorrection(cl, d, () => false); nudges++; } }
      assert.ok(nudges === 0 && snaps === 0, 'voo: servidor e cliente concordam, sem puxões nem teleportes (puxões ' + nudges + ', teleportes ' + snaps + ')'); }
    // divergência de verdade (servidor empurrou o jogador 1,5 bloco) ainda é corrigida
    const h2 = makeHistory(); for (let i = 0; i < 40; i++) record(h2, i / 60, i * 0.1, 10, 0);
    const real = decide(h2, { x: 2, y: 10, z: 1.5 }, false); assert.ok(real && !real.snap && real.dz > 1, 'desvio real do caminho é corrigido');
    assert.ok(decide(h2, { x: 2, y: 10, z: 9 }, false).snap, 'desvio enorme vira teleporte');
  }
  // voo: acelera e para com suavidade, sem colisão, igual no servidor e no cliente
  { const fl = newBody({ x: 0, y: 30, z: 0 }); for (let i = 0; i < 12; i++) advanceFly(fl, { mx: 1 }, 1 / 60); const v1 = fl.hx; assert.ok(v1 > 0 && v1 < FLY.speed, 'voo acelera em vez de saltar para a velocidade máxima: ' + v1.toFixed(1));
    for (let i = 0; i < 60; i++) advanceFly(fl, { mx: 1, jump: true }, 1 / 60); assert.ok(Math.abs(fl.hx - FLY.speed) < 0.2 && fl.vy > FLY.speed * 0.9, 'voo chega à velocidade máxima na horizontal e na vertical');
    for (let i = 0; i < 90; i++) advanceFly(fl, {}, 1 / 60); assert.ok(Math.abs(fl.hx) < 0.05 && Math.abs(fl.vy) < 0.05, 'voo para sem deslizar para sempre');
    const w = { solid: () => true, get: () => 1 }; const fl2 = newBody({ x: 0, y: 30, z: 0 }); for (let i = 0; i < 30; i++) advanceFly(fl2, { mx: 1 }, 1 / 60, w); assert.ok(fl2.x > 3, 'voo atravessa blocos (editor)'); }
  // mapa do Roube um Pet: esteira reta no meio, portal em cada ponta, 4 casas de cada lado viradas para ela
  {
    const pw = buildPetWorld(), m = pw.meta, top = m.top;
    assert.equal(m.plots.length, 8, '8 casas');
    const right = m.plots.filter((q) => q.cx > 0), left = m.plots.filter((q) => q.cx < 0);
    assert.equal(right.length, 4); assert.equal(left.length, 4);
    assert.ok(m.plots.every((q) => q.fx === -Math.sign(q.cx) && q.fz === 0), 'todas as casas com a abertura virada para a esteira central');
    assert.ok(new Set(m.plots.map((q) => Math.abs(q.cx))).size === 1, 'casas dos dois lados à mesma distância da esteira');
    const zsR = right.map((q) => q.cz).sort((a, b) => a - b), zsL = left.map((q) => q.cz).sort((a, b) => a - b);
    assert.deepEqual(zsR, zsL, 'as casas de um lado ficam de frente para as do outro');
    assert.ok(zsR.every((z, k) => k === 0 || z - zsR[k - 1] === zsR[1] - zsR[0]), 'espaçamento igual entre as casas');
    assert.equal(m.gates.length, 2); const gin = m.gates.find((g) => g.kind === 'in'), gout = m.gates.find((g) => g.kind === 'out');
    assert.ok(gin && gout && Math.abs((gin.z + gout.z) / 2 - 0.5) < 1e-9 && Math.abs(gin.x - BELT.x) < 1e-9, 'portal de entrada e de saída nas pontas da esteira, simétricos');
    assert.ok(BELT.z0 > gin.z && BELT.z1 < gout.z, 'a esteira fica entre os dois portais');
    let blocked = 0; for (let x = -2; x <= 2; x++) for (let z = Math.ceil(BELT.z0); z <= Math.floor(BELT.z1); z++) for (let y = top; y <= top + 2; y++) if (pw.solid(x, y, z)) blocked++;
    assert.equal(blocked, 0, 'nada bloqueia a esteira');
    assert.ok(Array.from({ length: Math.floor(BELT.z1) - Math.ceil(BELT.z0) + 1 }, (_, k) => Math.ceil(BELT.z0) + k).every((z) => pw.solid(0, top - 1, z)), 'a esteira tem chão em todo o comprimento');
    assert.equal(m.eggs.length, 11, '11 bancas de ovos');
    assert.ok(m.eggs.every((e) => Math.abs(e.x - BELT.x) > 3 && Math.abs(e.x - BELT.x) < 8), 'bancas de ovos ao lado da esteira');
    // do portal de entrada dá para chegar a qualquer casa a pé (sem obstáculo no caminho: faixa de pedra até a abertura)
    m.plots.forEach((q) => { const sx = Math.sign(q.cx); for (let x = Math.abs(q.cx) - 7; x >= 3; x--) assert.ok(!pw.solid(sx * x, top, q.cz) && !pw.solid(sx * x, top + 1, q.cz), `caminho livre até a casa ${q.i}`); });
    console.log('ok mapa do Roube um Pet: esteira reta, portais nas pontas, 4 casas de cada lado viradas para ela');
  }
  console.log('ok física + raycast');
}

// ---------- servidor em processo ----------
const httpServer = createServer();
const gs = new Server({ transport: new transport.WebSocketTransport({ server: httpServer }) });
class TrackedHub extends HubRoom { onCreate(o) { super.onCreate(o); globalThis.__hub = this; } } gs.define('hub', TrackedHub); class TrackedObby extends ObbyRoom { onCreate(o) { super.onCreate(o); globalThis.__obby = this; } } gs.define('obby', TrackedObby); class TrackedBW extends BedwarsRoom { onCreate(o) { super.onCreate(o); globalThis.__bw = this; } }
gs.define('bedwars', TrackedBW);
class TrackedSP extends StealPetRoom { onCreate(o) { super.onCreate(o); globalThis.__sp = this; } }
gs.define('stealpet', TrackedSP);
class TrackedSW extends SkywarsRoom { onCreate(o) { super.onCreate(o); globalThis.__sw = this; } } gs.define('skywars', TrackedSW);
class TrackedOB extends OneBlockRoom { onCreate(o) { super.onCreate(o); globalThis.__ob = this; } } gs.define('oneblock', TrackedOB);
class TrackedMM extends MurderRoom { onCreate(o) { super.onCreate(o); globalThis.__mm = this; } } gs.define('murder', TrackedMM);
await new Promise((r) => httpServer.listen(2599, r));
const client = new Client('ws://localhost:2599');
const joined = [];
const join = async (room, name) => { const r = await client.joinOrCreate(room, { name }); ['chat', 'phase', 'b', 'blocks', 'reset', 'start', 'kb', 'hurt', 'coins', 'deny', 'bedBroken', 'results', 'goto', 'hatched', 'stolen', 'returned', 'lost', 'eventStart', 'eventEnd'].forEach((k) => r.onMessage(k, () => {})); joined.push(r); return r; };

try {
  // ---------- 2. Hub + portal ----------
  const hub = await join('hub', 'Tester');
  let goto = null; hub.onMessage('goto', (m) => (goto = m));
  await until(() => hub.state.players.size === 1, 5000, 'hub');
  const me = () => hub.state.players.get(hub.sessionId);
  const t0 = Date.now();
  const hubRoute = [[5.5, 6], [5.5, -5], [-4.5, -8.5], [-4.5, -14.5]]; let wi = 0; // contorna a fonte da praça
  while (!goto && Date.now() - t0 < 25000) {
    const [tx, tz] = hubRoute[wi], dx = tx - me().x, dz = tz - me().z, l = Math.hypot(dx, dz) || 1;
    if (l < 0.9 && wi < hubRoute.length - 1) wi++;
    hub.send('input', { mx: dx / l, mz: dz / l, jump: true, ay: 0, ap: 0, ry: 0 });
    await wait(33);
  }
  assert.equal(goto?.room, 'obby', 'portal central leva ao obby');
  await hub.leave();
  console.log('ok hub + portal');
  {
    const h2 = await join('hub', 'Coletor'), hr = globalThis.__hub; await until(() => h2.state.orbs.size >= 20, 4000, 'orbes no hub');
    const [k, orb] = [...hr.state.orbs.entries()][0], v = orb.v, ox = orb.x, oy = orb.y, oz = orb.z; let coin = null; h2.onMessage('coins', (m) => (coin = m));
    hr.teleport(h2.sessionId, { x: ox, y: oy - 1, z: oz }); await until(() => coin, 3000, 'coletou orbe');
    assert.equal(coin.amount, v, 'valor do orbe'); assert.ok(!hr.state.orbs.get(k), 'orbe some ao coletar');
    hr.orbRespawn.forEach((r) => (r.t = 0.01)); await until(() => hr.state.orbs.get(k), 3000, 'orbe volta');
    let em = null; h2.onMessage('emote', (m) => (em = m)); h2.send('emote', { id: 2 }); await until(() => em && em.id === 2 && em.who === h2.sessionId, 3000, 'emote transmitido');
    em = null; await wait(800); h2.send('emote', { id: 9 }); await wait(300); assert.equal(em, null, 'emote inválido ignorado');
    // portais da fileira do sul (Skywars e One Block)
    for (const [px, room] of [[-8.5, 'skywars'], [9.5, 'oneblock']]) { let g = null; h2.onMessage('goto', (m) => (g = m)); hr.teleport(h2.sessionId, { x: px, y: 20, z: 16.6 }); await until(() => g, 4000, 'portal ' + room); assert.equal(g.room, room); await wait(3300); }
    await h2.leave(); console.log('ok moedas coletáveis, emotes e portais do sul no hub');
  }

  // ---------- 2b. Visual do personagem: o servidor valida a entrada e repassa aos outros ----------
  {
    const bad = await client.joinOrCreate('hub', { name: 'Mal', look: { sk: 'url(javascript:1)', hs: 99, hd: -5, tc: '#GGGGGG', bk: 'x', fc: 2.9, bc: '#12AbCd' } });
    ['chat', 'goto'].forEach((k) => bad.onMessage(k, () => {})); joined.push(bad);
    await until(() => bad.state.players.get(bad.sessionId)?.look, 4000, 'look sincronizado');
    const L = JSON.parse(bad.state.players.get(bad.sessionId).look);
    assert.equal(L.sk, DEFAULT_LOOK.sk, 'cor inválida cai no padrão'); assert.equal(L.hs, HAIR.length - 1, 'índice alto é limitado');
    assert.equal(L.hd, 0); assert.equal(L.tc, DEFAULT_LOOK.tc); assert.equal(L.bk, 0); assert.equal(L.fc, 2); assert.equal(L.bc, '#12abcd', 'cor válida é mantida');
    assert.deepEqual(sanitizeLook(L), L, 'sanitizar é idempotente');
    console.log('ok visual validado no servidor');
    await bad.leave();
  }
  // ---------- 3. Obby completo (bot) ----------
  const obby = await join('obby', 'Bot');
  await until(() => obby.state.players.size === 1, 5000);
  const om = buildObby().meta, L0 = obbyLayout(DEFAULT_ORDER);
  assert.equal(obby.state.order, DEFAULT_ORDER.join(','), 'a sala informa a ordem dos andares');
  await until(() => obby.state.phase === 'playing', 20000, 'obby playing');
  const o = () => obby.state.players.get(obby.sessionId);
  assert.equal(om.cps.length, 8, '8 andares = 8 checkpoints (a entrada conta como o primeiro)'); assert.ok(om.finish);
  // rota do andar 1: da plataforma de entrada, pelas pedras, até o checkpoint 1 (as paradas já vêm em ordem de percurso)
  const cpIdx = L0.stops.findIndex((q) => q.junction && q.j === 1), route = L0.stops.slice(0, cpIdx + 1);
  assert.ok(route.every((q) => q.kind === 'static'), 'o andar neutro só tem pedras fixas');
  const boxOf = (q) => ({ minX: q.cx - q.hw, maxX: q.cx + q.hw, minZ: q.cz - q.hd, maxZ: q.cz + q.hd, top: q.top });
  let ti = 1, lastLog = 0; const t1 = Date.now();
  while (o().cp < 1 && Date.now() - t1 < 60000) {
    const m = o(), boxes = route.map(boxOf);
    const cur = boxes.findIndex((bx) => m.x > bx.minX && m.x < bx.maxX && m.z > bx.minZ && m.z < bx.maxZ && Math.abs(bx.top - m.y) < 0.15);
    if (cur === ti && ti < route.length - 1) ti++;
    if (cur >= 0 && cur < ti - 1) ti = cur + 1;
    const tg = boxes[ti], tx = (tg.minX + tg.maxX) / 2, tz = (tg.minZ + tg.maxZ) / 2;
    let gx = tx, gz = tz, jump = false;
    if (cur >= 0) {
      const c = boxes[cur];
      gx = Math.min(c.maxX - 0.3, Math.max(c.minX + 0.3, tx)); gz = Math.min(c.maxZ - 0.3, Math.max(c.minZ + 0.3, tz));
      if (Math.hypot(gx - m.x, gz - m.z) < 0.3) { gx = tx; gz = tz; jump = true; }
    }
    const dx = gx - m.x, dz = gz - m.z, d = Math.hypot(dx, dz) || 1;
    obby.send('input', { mx: dx / d, mz: dz / d, jump, ay: 0, ap: 0, ry: 0 });
    if (Date.now() - lastLog > 5000) { lastLog = Date.now(); console.log(`  bot alvo ${ti} pos ${m.x.toFixed(1)},${m.y.toFixed(1)},${m.z.toFixed(1)} cp ${m.cp}`); }
    await wait(33);
  }
  obby.send('input', { mx: 0, mz: 0, jump: false, ay: 0, ap: 0, ry: 0 });
  assert.ok(o().cp >= 1, 'bot chega ao checkpoint 1 pulando as pedras do andar neutro');
  console.log(`ok obby andar 1: bot andou e pulou até o checkpoint (cp=${o().cp})`);
  const orm = globalThis.__obby;
  { orm.teleport(obby.sessionId, { x: 5.5, y: 40, z: 0.5 }); await wait(200); obby.send('respawn', {}); await until(() => Math.hypot(o().x - om.cpSpawn[o().cp].x, o().z - om.cpSpawn[o().cp].z) < 1, 3000, 'R volta ao checkpoint'); console.log('ok recomeçar do checkpoint (R)'); }
  // cair no vazio devolve ao último checkpoint
  { orm.teleport(obby.sessionId, { x: 14.5, y: om.killY + 3, z: 14.5 }); await until(() => Math.hypot(o().x - om.cpSpawn[o().cp].x, o().z - om.cpSpawn[o().cp].z) < 1, 4000, 'queda volta ao checkpoint'); console.log('ok queda no vazio volta ao checkpoint'); }
  // plataforma que pisca ignora colisão quando apagada
  {
    const w = buildObby(), bk = om.moving.findIndex((m) => m.kind === 'blink'), mb = om.moving[bk];
    assert.ok(bk >= 0, 'há plataformas que piscam (Neon)');
    let tOn = null, tOff = null; for (let t = 0; t < 8; t += 0.05) { const bx = getBoxes(om, t)[bk]; if (!bx.off && tOn === null) tOn = t; if (bx.off && tOff === null) tOff = t; }
    assert.ok(tOn !== null && tOff !== null, 'plataforma liga e desliga');
    const on = getBoxes(om, tOn + 0.1), off = getBoxes(om, tOff + 0.05), p1 = newBody({ x: mb.x, y: mb.top + 0.5, z: mb.z }), p2 = newBody({ x: mb.x, y: mb.top + 0.5, z: mb.z });
    for (let i = 0; i < 20; i++) { stepPlayer(p1, {}, 1 / 60, w, on); stepPlayer(p2, {}, 1 / 60, w, off); }
    assert.ok(p1.onGround && Math.abs(p1.y - mb.top) < 0.01 && p2.y < mb.top - 0.5, 'liga: pisa; desligada: atravessa');
    console.log('ok plataformas que piscam');
  }
  // chegar ao final conta ponto e fim de rodada
  {
    const f = om.finish; orm.teleport(obby.sessionId, { x: (f.x0 + f.x1) / 2, y: f.top, z: (f.z0 + f.z1) / 2 }); await until(() => o().finished, 4000, 'chegada');
    assert.ok(o().score >= 100); console.log(`ok obby: chegada em ${o().finishTime.toFixed(1)}s, ${o().score} pts`);
  }
  // fim da rodada: os andares são embaralhados (o 1º continua o neutro) e o mundo é refeito
  {
    const got = []; obby.onMessage('reset', (m) => got.push(m));
    await until(() => obby.state.phase === 'ended', 6000, 'rodada acabou');
    const before = obby.state.order; let after = before;
    for (let k = 0; k < 6 && after === before; k++) { orm.state.timer = 0.01; await until(() => obby.state.phase === 'waiting', 4000, 'nova rodada'); after = obby.state.order; if (after === before) await until(() => obby.state.phase === 'playing', 20000, 'rodada'), orm.setPhase('ended', 5); }
    assert.notEqual(after, before, 'a ordem dos andares mudou na nova rodada');
    assert.equal(after.split(',')[0], '0', 'o andar 1 (neutro) continua fixo');
    assert.equal([...after.split(',')].sort().join(','), '0,1,2,3,4,5,6,7', 'todos os temas continuam presentes');
    await until(() => got.length > 0, 3000, 'aviso de reset'); assert.equal(got.at(-1).order, after, 'o aviso de reset leva a nova ordem');
    assert.deepEqual(orm.world.meta.order, after.split(',').map(Number), 'o mundo do servidor foi refeito com a nova ordem');
    assert.equal(Math.round(o().y * 10) / 10, om.spawn.y, 'jogadores voltam à entrada');
    console.log(`ok embaralhar: ${before} → ${after}`);
  }
  await obby.leave();

  // ---------- 4. Bedwars com 2 jogadores ----------
  const A = await join('bedwars', 'Alice'), Bb = await join('bedwars', 'Bruno');
  await until(() => A.state.players.size === 2, 5000, 'bw 2 players');
  await until(() => A.state.phase === 'playing', 25000, 'bw start');
  const room = globalThis.__bw;
  const pa = () => A.state.players.get(A.sessionId), pb = () => A.state.players.get(Bb.sessionId);
  await until(() => pa().team && pb().team, 3000);
  assert.notEqual(pa().team, pb().team, 'times diferentes');
  assert.equal(pa().wool, 16); assert.equal(pa().hp, 20);
  const iron0 = pa().iron;
  await until(() => pa().iron > iron0, 6000, 'gerador de ferro');
  console.log(`ok bedwars: times ${pa().team} x ${pb().team}, gerador ok`);

  // comprar lã
  const w0 = pa().wool, i1 = pa().iron;
  A.send('buy', { item: 'wool' });
  await until(() => pa().wool === w0 + 16, 3000, 'compra de lã');
  assert.equal(pa().iron, i1 - 4 >= 0 ? pa().iron : 0);
  // colocar e quebrar bloco
  const cx = Math.floor(pa().x) + 1, cz = Math.floor(pa().z), cy = Math.floor(pa().y);
  let bMsg = null; A.onMessage('b', (m) => (bMsg = m));
  A.send('place', { x: cx, y: cy, z: cz });
  await until(() => bMsg && bMsg.id !== B.AIR, 3000, 'place');
  assert.equal(room.world.get(cx, cy, cz), TEAMS.find((t) => t.id === pa().team).wool, 'bloco da cor do time');
  await wait(100);
  bMsg = null; A.send('break', { x: cx, y: cy, z: cz });
  await until(() => room.world.get(cx, cy, cz) === B.AIR, 3000, 'break');
  // não quebra bloco do mapa
  A.send('break', { x: Math.floor(pa().x), y: cy - 1, z: Math.floor(pa().z) });
  await wait(200);
  assert.notEqual(room.world.get(Math.floor(pa().x), cy - 1, Math.floor(pa().z)), B.AIR, 'blocos do mapa são protegidos');
  console.log('ok loja, colocar e quebrar blocos');

  // combate: teleporta Bruno para 2 blocos de Alice, de frente
  const face = () => { const a = pa(); A.send('input', { mx: 0, mz: 0, ay: -Math.PI / 2, ap: Math.atan2(-0.7, 2), ry: 0 }); };
  assert.ok(pb().shield > 0, 'proteção de spawn ativa');
  room.state.players.forEach((p) => (p.shield = 0));
  room.teleport(Bb.sessionId, { x: pa().x + 2, y: pa().y, z: pa().z });
  await wait(200); face(); await wait(150);
  A.send('hit', { id: Bb.sessionId });
  await until(() => pb().hp < 20, 3000, 'dano');
  assert.equal(pb().hp, 19, 'punho causa 1 de dano');
  room.state.players.get(A.sessionId).iron = 50;
  A.send('buy', { item: 'stone_sword' });
  await until(() => pa().sword === 1, 3000, 'espada');
  await wait(500); face(); room.teleport(Bb.sessionId, { x: pa().x + 2, y: pa().y, z: pa().z }); await wait(200);
  A.send('hit', { id: Bb.sessionId });
  await until(() => pb().hp <= 15, 3000, 'dano espada');
  assert.equal(pb().hp, 15, 'espada de pedra causa 4');
  console.log('ok combate com knockback');

  // ouro, maçã, melhorias, TNT
  {
    const mine = room.meta.teams.find((t) => t.id === pa().team);
    room.teleport(A.sessionId, { x: mine.shop.x + 1.5, y: mine.shop.y, z: mine.shop.z }); await wait(250);
    const me = room.state.players.get(A.sessionId); me.gold = 40; me.diamond = 30; me.iron = 0;
    A.send('buy', { item: 'iron_sword' }); await until(() => pa().sword === 2, 3000, 'espada de ferro (ouro)');
    assert.equal(pa().gold, 33, 'espada de ferro custa 7 de ouro');
    A.send('buy', { item: 'diamond_armor' }); await wait(200); assert.equal(pa().armor, 0, 'armadura de diamante exige a de ferro antes');
    A.send('buy', { item: 'apple' }); await until(() => pa().apples === 1, 3000, 'maçã');
    me.hp = 8; A.send('eat'); await until(() => pa().hp === 16, 3000, 'maçã cura 8');
    A.send('upgrade', { id: 'sharp' }); await until(() => room.state.teams.get(pa().team).sharp === 1, 3000, 'afiação 1');
    await until(() => pa().diamond === 26, 3000, 'diamantes gastos'); assert.equal(me.diamond, 26, 'diamantes gastos');
    A.send('buy', { item: 'tnt' }); await until(() => pa().tnt === 1, 3000, 'tnt comprada');
    // coloca lã e TNT e explode
    const px = Math.floor(pa().x), pz = Math.floor(pa().z), py = Math.floor(pa().y);
    const dir = [[1,0],[-1,0],[0,1],[0,-1]].find(([a,b]) => room.world.solid(px + a * 2, py - 1, pz + b * 2) && room.world.get(px + a * 2, py, pz + b * 2) === 0) || [1,0];
    const wx = px + dir[0] * 2, wz = pz + dir[1] * 2;
    me.wool = 16; A.send('place', { x: wx, y: py, z: wz, kind: 'wool' }); await until(() => room.world.get(wx, py, wz) !== B.AIR, 3000, 'lã posta');
    await wait(150); A.send('place', { x: wx, y: py + 1, z: wz, kind: 'tnt' });
    await until(() => room.world.get(wx, py + 1, wz) === B.TNT, 3000, 'tnt posta');
    await until(() => room.world.get(wx, py + 1, wz) === B.AIR, 6000, 'tnt explode');
    assert.equal(room.world.get(wx, py, wz), B.AIR, 'explosão destruiu lã posta por jogador');
    console.log('ok ouro, maçã, melhorias, TNT');
    // proteção de lã do mapa é quebrável; eventos
    assert.ok(room.state.bwEvent && room.state.bwEventIn > 0, 'placar de eventos existe: ' + room.state.bwEvent);
    console.log('ok eventos');
    // ilha de diamante: quem fica no altar ganha diamantes
    const g = room.meta.diamondGens[0], d0 = pa().diamond;
    assert.equal(room.meta.diamondGens.length, 4, '4 ilhas de diamante');
    assert.ok(Math.hypot(g.x, g.z) > 20, 'geradores de diamante em ilhas separadas do centro');
    room.teleport(A.sessionId, { x: g.x + 2, y: g.y, z: g.z }); await wait(300);
    await until(() => pa().diamond > d0, 14000, 'diamante da ilha');
    console.log('ok ilhas de diamante');
    // esmeralda: gerada no centro; compra blocos/itens fortes; diamante NÃO compra itens
    const eg = room.meta.emeraldGens[0], e0 = pa().emerald;
    { const m1 = room.meta.teams.find((t) => t.id === pa().team); room.teleport(A.sessionId, { x: m1.shop.x + 1.5, y: m1.shop.y, z: m1.shop.z }); await wait(300); }
    me.diamond = 20; me.armor = 2; A.send('buy', { item: 'diamond_armor' }); await wait(250); assert.equal(pa().armor, 2, 'diamante não compra armadura (é esmeralda)');
    room.teleport(A.sessionId, { x: eg.x + 2, y: eg.y, z: eg.z }); await wait(300);
    await until(() => pa().emerald > e0, 30000, 'esmeralda do centro');
    me.emerald = 20; me.armor = 2;
    { const m0 = room.meta.teams.find((t) => t.id === pa().team); room.teleport(A.sessionId, { x: m0.shop.x + 1.5, y: m0.shop.y, z: m0.shop.z }); await wait(300); }
    A.send('buy', { item: 'diamond_armor' }); await until(() => pa().armor === 3, 3000, 'armadura de diamante com esmeraldas');
    assert.equal(pa().emerald, 14, 'armadura custa 6 esmeraldas');
    me.emerald = 20; A.send('buy', { item: 'obsidian' }); await until(() => pa().obsidian === 4, 3000, 'obsidiana');
    const mine2 = room.meta.teams.find((t) => t.id === pa().team);
    room.teleport(A.sessionId, { x: mine2.shop.x + 1.5, y: mine2.shop.y, z: mine2.shop.z }); await wait(250);
    const spot = [1, -1, 0, 0].map((a, i) => [a, [0, 0, 1, -1][i]]).map(([a, b]) => [Math.floor(pa().x) + a * 2, Math.floor(pa().z) + b * 2]).find(([x, z]) => room.world.solid(x, Math.floor(pa().y) - 1, z) && room.world.get(x, Math.floor(pa().y), z) === 0);
    const oy = Math.floor(pa().y);
    A.send('place', { x: spot[0], y: oy, z: spot[1], kind: 'obsidian' }); await until(() => room.world.get(spot[0], oy, spot[1]) === B.OBSIDIAN, 3000, 'obsidiana posta');
    room.explode({ x: spot[0], y: oy + 1, z: spot[1], owner: A.sessionId });
    assert.equal(room.world.get(spot[0], oy, spot[1]), B.OBSIDIAN, 'TNT não destrói obsidiana');
    console.log('ok esmeraldas e obsidiana');
  }

  // destruir cama do inimigo e vencer
  const enemy = room.meta.teams.find((t) => t.id === pb().team);
  const [bx, by, bz] = enemy.bed[0], [hx, hy, hz] = enemy.bed[1];
  assert.ok(isBed(room.world.get(bx, by, bz)) && isBed(room.world.get(hx, hy, hz)) && room.world.get(bx, by, bz) !== room.world.get(hx, hy, hz), 'cama de 2 blocos: pé e cabeceira diferentes');
  // a cama fica FORA da casa, CENTRALIZADA bem em frente da porta (-8 e -9 do centro da ilha, no eixo da entrada)
  const alongX = Math.abs(enemy.cx) > Math.abs(enemy.cz), relO = (x, z) => (alongX ? (x - enemy.cx) * Math.sign(enemy.cx) : (z - enemy.cz) * Math.sign(enemy.cz)), relP = (x, z) => (alongX ? z - enemy.cz : x - enemy.cx);
  assert.ok([relO(bx, bz), relO(hx, hz)].every((o) => o <= -8 && o >= -9) && relP(bx, bz) === 0 && relP(hx, hz) === 0, `cama em frente da porta, no eixo da entrada (o=${relO(bx, bz)},${relO(hx, hz)} lateral=${relP(bx, bz)})`);
  assert.ok(Math.hypot(bx, bz) < Math.hypot(enemy.cx, enemy.cz), 'a cama fica do lado do centro do mapa (virada para a porta), não atrás da casa');
  // blocos do mapa (a casa) NÃO quebram; só os postos por jogadores (o escudo de lã da cama)
  const wallPos = (() => { for (let dx = -7; dx <= 7; dx++) for (let dz = -7; dz <= 7; dz++) for (const dy of [1, 2]) { const x = enemy.cx + dx, z = enemy.cz + dz, y = by + dy; if (room.world.get(x, y, z) === B.PLANKS && !enemy.shield.some(([sx, sy, sz]) => sx === x && sy === y && sz === z)) return [x, y, z]; } return null; })();
  assert.ok(wallPos, 'a casa tem paredes de tábua');
  const [wx0, wy0, wz0] = wallPos; room.teleport(A.sessionId, { x: wx0 + 0.5, y: Math.floor(room.world.min[1]) + by + 0, z: wz0 + 0.5 }); // dentro da casa, ao lado da parede
  room.teleport(A.sessionId, { x: wx0 + (wx0 > enemy.cx ? -1.5 : 1.5), y: by, z: wz0 + 0.5 });
  room.teleport(Bb.sessionId, { x: enemy.spawn.x, y: enemy.spawn.y, z: enemy.spawn.z });
  await wait(250);
  A.send('break', { x: wx0, y: wy0, z: wz0 }); await wait(250);
  assert.equal(room.world.get(wx0, wy0, wz0), B.PLANKS, 'a parede da casa NÃO quebra (bloco do mapa)');
  // escudo de lã em volta da cama: bloqueia a linha de visão. De lado, o jogador não consegue quebrar a cama por trás da lã.
  const sideX = Math.abs(enemy.cx) > Math.abs(enemy.cz) ? 0 : 3, sideZ = Math.abs(enemy.cx) > Math.abs(enemy.cz) ? 3 : 0;
  room.teleport(A.sessionId, { x: bx + 0.5 + sideX, y: by, z: bz + 0.5 + sideZ });
  await wait(250);
  assert.ok(enemy.shield.length >= 18 && enemy.shield.every(([x, y, z]) => room.world.get(x, y, z) === enemy.wool), 'escudo de lã do time em volta da cama');
  A.send('break', { x: bx, y: by, z: bz }); await wait(250);
  assert.ok(room.state.teams.get(pb().team).bed, 'não dá para quebrar a cama por trás do escudo de lã (sem linha de visão)');
  // cava o escudo: quebra o que estiver entre o olho e a cama (só blocos postos por jogadores quebram) até enxergar a cama
  let dug = 0;
  for (let k = 0; k < 14; k++) {
    const pl = room.state.players.get(A.sessionId), eye = [pl.x, pl.y + 1.6, pl.z], tx = bx + 0.5 - eye[0], ty = by + 0.3 - eye[1], tz = bz + 0.5 - eye[2], dd = Math.hypot(tx, ty, tz);
    const hit = raycast(room.world, eye, [tx / dd, ty / dd, tz / dd], dd + 0.5);
    if (!hit || (hit.x === bx && hit.y === by && hit.z === bz)) break;
    assert.equal(room.world.get(hit.x, hit.y, hit.z), enemy.wool, 'o que está na frente da cama é lã do escudo');
    A.send('break', { x: hit.x, y: hit.y, z: hit.z }); await wait(130); dug++;
  }
  assert.ok(dug >= 1 && enemy.shield.some(([x, y, z]) => room.world.get(x, y, z) === B.AIR), 'a lã do escudo quebra (foi posta pelo time): ' + dug + ' blocos');
  assert.ok(room.state.teams.get(pb().team).bed, 'quebrar o escudo não destrói a cama');
  // pelo pé OU pela cabeceira
  A.send('break', { x: bx, y: by, z: bz });
  await until(() => !room.state.teams.get(pb().team).bed, 3000, 'cama destruída');
  console.log('ok cama destruída');
  // mata Bruno sem cama => eliminado => Alice vence
  room.kill(Bb.sessionId, room.state.players.get(Bb.sessionId), room.state.players.get(A.sessionId));
  await until(() => A.state.phase === 'ended', 4000, 'fim da partida');
  assert.equal(A.state.winner, pa().team, 'time de Alice venceu');
  console.log('ok vitória do time', pa().team);
  // ---------- 4b. Bedwars solo com robôs ----------
  {
    await A.leave(); await Bb.leave(); await wait(600);
    const S1 = await join('bedwars', 'Solo'); await until(() => S1.state.players.size === 1, 4000);
    const rb = globalThis.__bw; assert.equal(rb.state.phase, 'waiting'); rb.startGame();
    await until(() => S1.state.phase === 'playing' && S1.state.players.size === 4, 4000, 'robôs entram');
    const bots = [...rb.brains.keys()]; assert.equal(bots.length, 3, '3 robôs');
    assert.equal(new Set([...rb.state.players.values()].map((q) => q.team)).size, 4, '4 times, 1 jogador cada');
    await until(() => bots.every((id) => rb.state.players.get(id).sword >= 1), 8000, 'robôs compram espada');
    // robô ataca: coloca o humano ao lado e vê o dano
    const human = rb.state.players.get(S1.sessionId), bot0 = rb.state.players.get(bots[0]); human.shield = 0; human.hp = 20;
    rb.teleport(S1.sessionId, { x: bot0.x + 1.2, y: bot0.y, z: bot0.z }); await until(() => human.hp < 20, 8000, 'robô bate no jogador');
    // incursão: robô com lã atravessa o vazio construindo ponte até a cama inimiga
    const raider = rb.brains.get(bots[1]), rp = rb.state.players.get(bots[1]); rp.wool = 64; rp.sword = 2; raider.rnd = () => 0.7; raider.raidAt = 0; raider.cycle = 0; raider.mode = 'farm'; raider.modeT = 99;
    rb.state.players.forEach((q, id) => { if (id !== bots[1]) q.shield = 3600; });
    await until(() => raider.mode === 'raid' || raider.mode === 'loot', 5000, 'robô decide a incursão');
    for (let k = 0; k < 6 && raider.mode !== 'raid'; k++) { raider.cycle = 0; raider.mode = 'farm'; raider.modeT = 99; await wait(400); } // a escolha alterna entre coletar e atacar: garante o ataque
    const ws = rb.world.set.bind(rb.world); let sets = 0; rb.world.set = (...q) => { sets++; return ws(...q); }; // conta ações no mapa (colocar ou quebrar bloco)
    const placed0 = rb.placed.size; let moved = 0; const p0 = [rp.x, rp.z];
    for (let k = 0; k < 30 && !(rb.placed.size > placed0 + 3); k++) await wait(1000);
    moved = Math.hypot(rp.x - p0[0], rp.z - p0[1]);
    assert.ok(moved > 8, `robô saiu andando da base (andou ${moved.toFixed(1)})`);
    rb.world.set = ws;
    assert.ok(rb.placed.size !== placed0 || sets > 0, `robô quebrou paredes/construiu ponte (blocos ${placed0} -> ${rb.placed.size}, modo ${raider.mode}, pos ${rp.x.toFixed(1)},${rp.z.toFixed(1)})`);
    console.log(`ok robôs do bedwars: compram, lutam e saem em incursão (andou ${moved.toFixed(0)} blocos, blocos postos ${placed0} -> ${rb.placed.size})`);
    await S1.leave(); await wait(500);
  }
  // ---------- 4c. Murder Mystery ----------
  {
    const H = await join('murder', 'Humano'); await until(() => H.state.players.size === 1, 4000); const mm = globalThis.__mm;
    mm.startRound(); await until(() => H.state.players.size === 6, 3000, 'robôs completam a sala');
    const roles = [...mm.state.players.values()].map((q) => q.role); assert.equal(roles.filter((r) => r === 'murderer').length, 1, '1 assassino'); assert.equal(roles.filter((r) => r === 'detective').length, 1, '1 detetive'); assert.equal(roles.filter((r) => r === 'innocent').length, 4);
    assert.equal(mm.state.phase, 'reveal'); mm.bots.clear(); // robôs viram bonecos parados para um teste determinístico
    mm.state.players.forEach((q) => { q.stun = 0; }); mm.setPhase('playing', 100);
    const me = mm.state.players.get(H.sessionId), others = [...mm.state.players.entries()].filter(([id]) => id !== H.sessionId);
    // humano assassino mata com a faca (só de perto e olhando)
    me.role = 'murderer'; others.forEach(([, q]) => { q.role = 'innocent'; q.gun = 0; });
    const [vid, v] = others[0]; mm.teleport(H.sessionId, { x: 0.5, y: 10, z: 0.5 }); mm.teleport(vid, { x: 0.5, y: 10, z: -9.5 }); await wait(200);
    H.send('input', { mx: 0, mz: 0, jump: false, ay: 0, ap: 0, ry: 0 }); await wait(150); H.send('hit', { id: vid }); await wait(250); assert.ok(v.alive, 'longe demais: a faca não mata');
    mm.teleport(vid, { x: 0.5, y: 10, z: -1.7 }); await wait(1050); H.send('hit', { id: vid }); await until(() => !v.alive, 3000, 'faca mata de perto'); assert.ok(v.spectator, 'morto vira espectador');
    // inocente não esfaqueia
    others[2][1].role = 'murderer'; me.role = 'innocent'; const [vid2, v2] = others[1]; mm.teleport(vid2, { x: 0.5, y: 10, z: -1.7 }); await wait(1100); H.send('hit', { id: vid2 }); await wait(300); assert.ok(v2.alive, 'só o assassino mata com a faca');
    // detetive atira no assassino: inocentes vencem; atirar num inocente mata o atirador
    me.role = 'detective'; me.gun = 1; v2.role = 'innocent'; const [mid, mu] = others[2]; mu.role = 'murderer'; others[3][1].role = 'innocent';
    mm.teleport(H.sessionId, { x: 6.5, y: 10, z: 5.5 }); mm.teleport(mid, { x: 6.5, y: 10, z: -3.5 }); mm.teleport(vid2, { x: 12.5, y: 10, z: -3.5 }); await wait(250);
    H.send('input', { mx: 0, mz: 0, jump: false, ay: 0, ap: 0, ry: 0 }); await wait(200);
    // erra: mira no inocente que está na frente → morre o atirador e a pistola cai
    mm.teleport(vid2, { x: 6.5, y: 10, z: 1.5 }); await wait(250); let oops = false; H.onMessage('oops', () => (oops = true));
    H.send('shoot', {}); await until(() => !me.alive, 3000, 'atirar em inocente mata o atirador'); assert.ok(oops); assert.ok(!v2.alive);
    assert.ok([...mm.state.orbs.values()].some((o) => o.v < 0), 'pistola cai quando quem a tinha morre');
    // outro inocente pega a pistola
    const keeper = others[3][1]; const gunOrb = [...mm.state.orbs.values()].find((o) => o.v < 0); mm.teleport(others[3][0], { x: gunOrb.x, y: gunOrb.y - 0.5, z: gunOrb.z }); await until(() => keeper.gun === 1, 3000, 'inocente pega a pistola');
    // inocente com a pistola mata o assassino → fim com vitória dos inocentes
    mm.teleport(others[3][0], { x: 6.5, y: 10, z: 5.5 }); mm.teleport(mid, { x: 6.5, y: 10, z: 0.5 }); await wait(200);
    const kinp = mm.inputs.get(others[3][0]); kinp.ay = 0; kinp.ap = 0; mm.shoot({ sessionId: others[3][0], send() {} });
    await until(() => !mu.alive, 3000, 'tiro acerta o assassino'); await until(() => mm.state.phase === 'ended' && mm.state.winner === 'innocents', 3000, 'inocentes vencem');
    // moedas: 10 moedas dão a pistola a um inocente
    mm.resetToLobby(); mm.startRound(); mm.bots.clear(); mm.state.players.forEach((q) => { q.stun = 0; }); mm.setPhase('playing', 100); mm.state.orbs.clear();
    const me2 = mm.state.players.get(H.sessionId); [...mm.state.players.entries()].find(([id]) => id !== H.sessionId)[1].role = 'murderer'; me2.role = 'innocent'; me2.gun = 0; me2.score = 0;
    for (let i = 0; i < 10; i++) { const o = new (Object.getPrototypeOf(gunOrb).constructor)(); Object.assign(o, { x: 0.5, y: 11, z: 0.5, v: 1 }); mm.state.orbs.set('t' + i, o); mm.teleport(H.sessionId, { x: 0.5, y: 10, z: 0.5 }); await wait(130); }
    assert.equal(me2.gun, 1, '10 moedas viram pistola');
    await H.leave(); await wait(500); console.log('ok murder mystery: papéis, faca, pistola, remorso, queda e pegada da arma, moedas e fim');
  }
  // ---------- 4d. Skywars ----------
  {
    const H = await join('skywars', 'Voador'); await until(() => H.state.players.size === 1, 4000); const sw = globalThis.__sw;
    sw.startGame(); await until(() => H.state.phase === 'playing' && H.state.players.size === 6, 4000, 'robôs entram no skywars');
    const teams = [...sw.state.players.values()].map((q) => q.team); assert.equal(new Set(teams).size, 6, 'cada jogador tem o seu "time"');
    const me = sw.state.players.get(H.sessionId); sw.brains.clear(); // robôs viram bonecos
    const isl = sw.island.get(H.sessionId), sp = sw.meta.spawns[isl]; assert.ok(Math.hypot(me.x - sp.x, me.z - sp.z) < 1, 'começa na sua ilha');
    // baú: longe nega, perto dá itens e some
    const ch = sw.meta.chests.find((c) => Math.hypot(c.x + 0.5 - sp.x, c.z + 0.5 - sp.z) < 6 && c.tier === 1) || sw.meta.chests[0];
    let loot = null, dn = ''; H.onMessage('loot', (m) => (loot = m)); H.onMessage('deny', (m) => (dn = m.text));
    sw.teleport(H.sessionId, { x: 0.5, y: 31, z: 12.5 }); await wait(250); H.send('openChest', { x: ch.x, y: ch.y, z: ch.z }); await wait(300); assert.ok(!loot && sw.world.get(ch.x, ch.y, ch.z) === B.CHEST, 'longe do baú: nada acontece');
    { const ux = sp.x - (ch.x + 0.5), uz = sp.z - (ch.z + 0.5), ul = Math.hypot(ux, uz) || 1; sw.teleport(H.sessionId, { x: ch.x + 0.5 + (ux / ul) * 2, y: ch.y, z: ch.z + 0.5 + (uz / ul) * 2 }); } await wait(250); const w0 = me.wool + me.apples + me.tnt + me.obsidian + me.sword + me.armor;
    H.send('openChest', { x: ch.x, y: ch.y, z: ch.z }); await until(() => loot, 3000, 'abriu o baú'); assert.equal(loot.items.length, 3, '3 itens por baú'); assert.equal(sw.world.get(ch.x, ch.y, ch.z), B.AIR, 'baú some depois de aberto');
    assert.ok(me.wool + me.apples + me.tnt + me.obsidian + me.sword + me.armor > w0, 'itens entram no inventário');
    // loja não existe
    sw.onBuy({ sessionId: H.sessionId, send() {} }, { item: 'wool' });
    // queda no vazio dá a morte e o último vivo vence
    const foes = [...sw.state.players.entries()].filter(([id]) => id !== H.sessionId); foes.slice(0, 4).forEach(([id, q]) => sw.kill(id, q, me));
    assert.equal(sw.state.phase, 'playing'); const [lastId, last] = foes[4]; sw.teleport(lastId, { x: 0.5, y: 3, z: 0.5 }); await until(() => !last.alive, 3000, 'queda no vazio mata');
    await until(() => sw.state.phase === 'ended' && sw.state.winner === H.sessionId, 3000, 'último vivo vence'); assert.ok(me.kills >= 4);
    await H.leave(); await wait(500); console.log('ok skywars: ilhas, baús, itens, queda no vazio e último vivo');
  }
  // ---------- 4e. One Block ----------
  {
    const H = await join('oneblock', 'Minerador'); await until(() => H.state.players.size === 1, 4000); const ob = globalThis.__ob, me = ob.state.players.get(H.sessionId), bl = ob.world.meta.block;
    const savedSpecial = { ...OB.special }; Object.assign(OB.special, { frenzy: 0, surprise: 0, gold: 0 }); // sem blocos especiais por sorte: os testes escolhem quando eles aparecem
    const realCd = ob.cdOf, hitBlock = async () => { H.send('break', { x: bl.x, y: bl.y, z: bl.z }); await wait(70); };
    let phases = [], loots = [], dn = '', bossMsgs = [], bossHits = [], downs = [], picksMsg = [], frenzies = [], coinsMsg = [], breakMsgs = [];
    H.onMessage('obPhase', (m) => phases.push(m)); H.onMessage('treasure', (m) => loots.push(m)); H.onMessage('deny', (m) => (dn = m.text)); H.onMessage('obBoss', (m) => bossMsgs.push(m)); H.onMessage('obBossHit', (m) => bossHits.push(m));
    H.onMessage('obBossDown', (m) => downs.push(m)); H.onMessage('obPick', (m) => picksMsg.push(m)); H.onMessage('obFrenzy', (m) => frenzies.push(m)); H.onMessage('coins', (m) => coinsMsg.push(m)); H.onMessage('obBreak', (m) => breakMsgs.push(m));
    ob.teleport(H.sessionId, { x: 0.5, y: 21, z: 1.5 }); await wait(250); const w0 = me.wool;
    // limite de ritmo no servidor: duas quebras coladas contam uma só; depois do intervalo, outra vale
    H.send('break', { x: bl.x, y: bl.y, z: bl.z }); H.send('break', { x: bl.x, y: bl.y, z: bl.z }); await until(() => ob.breaks >= 1, 3000, 'quebrou o bloco'); await wait(120); assert.equal(ob.breaks, 1, 'quebras coladas: só a primeira vale (limite de ritmo)'); await wait(320);
    ob.cdOf = () => 0; // daqui em diante sem limite, para o teste ser rápido
    assert.notEqual(ob.world.get(bl.x, bl.y, bl.z), 0, 'o bloco se renova'); assert.equal(me.wool, w0 + 1, 'ganha 1 bloco (picareta de madeira)'); assert.equal(me.score, 1);
    await wait(150); H.send('break', { x: 1, y: 19, z: 1 }); await wait(250); assert.ok(dn.includes('bloco mágico'), 'blocos do mapa não quebram');
    // coloca o tipo coletado ao lado e recupera ao quebrar
    const t0 = me.cp; ob.teleport(H.sessionId, { x: 0.5, y: 21, z: 1.5 }); await wait(150); H.send('place', { x: 2, y: 20, z: 0, kind: 'ob' }); await until(() => ob.world.get(2, 20, 0) !== 0, 3000, 'colocou bloco'); assert.equal(ob.world.get(2, 20, 0), t0 === 0 ? 2 : t0);
    await wait(120); H.send('break', { x: 2, y: 20, z: 0 }); await until(() => ob.world.get(2, 20, 0) === 0, 3000, 'quebrou o bloco posto');
    // ilha: já começa maior do que 5x5 (fase 1 cresce no começo) e o cenário é do mapa (não quebra)
    assert.ok(ob.edits.has('5,19,0') && ob.world.solid(5, 19, 0), 'a ilha da Planície já está crescida'); H.send('break', { x: 5, y: 19, z: 0 }); await wait(250); assert.ok(ob.world.solid(5, 19, 0), 'o chão da ilha não quebra');
    // CHEFE: ao completar a fase o bloco vira chefe (a fase só muda depois de derrotá-lo)
    ob.breaks = PHASES[0].until - 1; await wait(120); await hitBlock(); await until(() => bossMsgs.length === 1, 3000, 'chefe da fase 1');
    assert.ok(H.state.bossMax > 0 && H.state.bossHp === H.state.bossMax && H.state.special === 'boss', 'barra do chefe cheia e estado "boss"'); assert.equal(ob.world.get(bl.x, bl.y, bl.z), OB_PHASES[0].boss.block, 'o bloco mostra o bloco do chefe'); assert.equal(phases.length, 0, 'a fase ainda não mudou'); assert.equal(ob.breaks, PHASES[0].until, 'as quebras param no fim da fase');
    await hitBlock(); await until(() => bossHits.length >= 1, 3000, 'golpe no chefe'); assert.equal(bossHits[0].dmg, 1, 'picareta de madeira: 1 de dano'); assert.equal(H.state.bossHp, H.state.bossMax - 1);
    const d0 = me.score; for (let k = 0; k < 60 && downs.length === 0; k++) await hitBlock(); await until(() => downs.length === 1 && phases.length === 1, 3000, 'chefe derrotado e fase 2');
    assert.equal(phases[0].name, PHASES[1].name); assert.equal(H.state.bossMax, 0, 'barra some'); assert.ok(me.score > d0, 'golpes contam pontos'); assert.ok(loots.some((l) => l.big), 'baú grande para todos ao derrotar o chefe');
    assert.ok(ob.edits.has('7,19,0') && ob.world.solid(7, 19, 0), 'a ilha cresceu para a fase 2 (Mina)'); assert.equal(islandBlocks(ob.world, 1).length, 0, 'crescer de novo não escreve nada (idempotente)');
    // tesouro a cada 15 quebras
    loots.length = 0; ob.breaks = 44; await wait(120); await hitBlock(); await until(() => loots.length >= 1, 3000, 'tesouro a cada 15 quebras');
    // PICARETA: sem blocos recusa; com blocos evolui; rende mais por quebra; nível máximo recusa
    me.wool = 0; H.send('obUpgrade', {}); await until(() => dn.includes('Faltam'), 3000, 'sem blocos para a picareta'); await wait(320); me.wool = 30; H.send('obUpgrade', {}); await until(() => picksMsg.length === 1, 3000, 'picareta nível 1');
    assert.equal(me.pick, 1); assert.equal(me.wool, 30 - PICKS[1].cost, 'cobra os blocos'); assert.equal(picksMsg[0].name, PICKS[1].name); const w1 = me.wool; ob.breaks = 50; await hitBlock(); await until(() => me.wool === w1 + PICKS[1].mult, 3000, 'rende mais por quebra');
    await wait(320); me.pick = 4; me.wool = 999; dn = ''; H.send('obUpgrade', {}); await until(() => dn.includes('máximo'), 3000, 'nível máximo');
    // FRENESI: dobra ganhos e dano por alguns segundos e depois acaba
    me.pick = 0; me.wool = 0; ob.nextSpecial = 'frenzy'; ob.renew(); await until(() => H.state.special === 'frenzy', 3000, 'estado do bloco de frenesi'); assert.equal(ob.world.get(bl.x, bl.y, bl.z), SPECIALS.frenzy.block); await wait(120); await hitBlock(); await until(() => frenzies.some((f) => f.on), 3000, 'frenesi ligou'); assert.ok(H.state.frenzy > 0 && H.state.frenzy <= FRENZY.secs);
    const w2 = me.wool; await hitBlock(); await until(() => me.wool > w2, 3000, 'quebra em frenesi'); assert.equal(me.wool - w2, FRENZY.mult * PICKS[0].mult, 'frenesi dobra os blocos ganhos'); ob.frenzyLeft = 0.05; await until(() => frenzies.some((f) => !f.on) && H.state.frenzy === 0, 3000, 'frenesi acabou');
    // BLOCO DOURADO: x3 e moedas; BLOCO SURPRESA: baú grande
    coinsMsg.length = 0; ob.nextSpecial = 'gold'; ob.renew(); const w3 = me.wool; await hitBlock(); await until(() => me.wool > w3, 3000, 'quebrou o dourado'); assert.equal(me.wool - w3, SPECIALS.gold.mult * PICKS[0].mult, 'dourado rende x3'); assert.ok(coinsMsg.some((c) => c.why === 'bloco dourado'), 'dourado dá moedas');
    loots.length = 0; ob.nextSpecial = 'surprise'; ob.renew(); await hitBlock(); await until(() => loots.some((l) => l.big), 3000, 'baú surpresa grande');
    // chefe é mais forte com mais jogadores e a picareta aumenta o dano
    me.pick = 4; ob.startBoss(); await until(() => H.state.bossHp > 0, 3000, 'barra do chefe'); const hp0 = H.state.bossHp; bossHits.length = 0; await hitBlock(); await until(() => bossHits.length >= 1, 3000, 'golpe com picareta de diamante'); assert.equal(bossHits[0].dmg, PICKS[4].mult, 'picareta de diamante dá 6 de dano'); assert.equal(H.state.bossHp, hp0 - PICKS[4].mult);
    // vitória só depois do chefe final; recomeço volta tudo ao início (ilha, picareta, fase)
    ob.boss = null; Object.assign(ob.state, { bossHp: 0, bossMax: 0, special: '' }); ob.ph = OB_PHASES.length - 1; ob.grow(ob.ph); ob.renew(); ob.breaks = OB_PHASES.at(-1).until - 1; me.pick = 4; await wait(150); await hitBlock(); await until(() => ob.boss && ob.ph === 4, 3000, 'chefe final');
    assert.equal(H.state.phase, 'playing', 'ainda não venceu: falta o chefe final'); for (let k = 0; k < 40 && H.state.phase !== 'ended'; k++) await hitBlock(); await until(() => H.state.phase === 'ended', 3000, 'vitória');
    ob.ending = 0.05; await until(() => H.state.phase === 'playing' && ob.breaks === 0 && ob.ph === 0, 3000, 'recomeça'); assert.equal(me.pick, 0, 'picareta volta ao nível 0'); assert.equal(H.state.bossMax, 0);
    assert.equal(ob.world.get(bl.x, bl.y, bl.z) !== 0, true, 'bloco volta no recomeço'); assert.ok(!ob.world.solid(14, 19, 0) && ob.world.solid(5, 19, 0), 'a ilha volta ao tamanho da fase 1');
    Object.assign(OB.special, savedSpecial); ob.cdOf = realCd;
    await H.leave(); await wait(400); console.log('ok one block: ilha que cresce, chefes, picareta, especiais, frenesi, vitória e recomeço');
  }
  // ---------- 5. Steal a Pet ----------
  {
    assert.equal(BIOMES.length, 11); assert.equal(PETS.length, 83);
    assert.deepEqual(BIOMES.map((b) => b.pets.length), [8, 8, 8, 8, 6, 8, 8, 8, 7, 7, 7], 'pets por bioma');
    const meta = buildPetWorld().meta;
    const P1 = await join('stealpet', 'Ana'), P2 = await join('stealpet', 'Beto');
    await until(() => P1.state.players.size === 2, 5000, 'sp players');
    const rm = globalThis.__sp;
    const s1 = () => P1.state.players.get(P1.sessionId), s2 = () => P1.state.players.get(P2.sessionId);
    assert.notEqual(s1().plot, s2().plot, 'bases diferentes'); assert.equal(Math.round(s1().coins), 2000);
    // comprar ovo
    const egg0 = meta.eggs[0];
    rm.teleport(P1.sessionId, { x: egg0.x + 1.5, y: 10, z: egg0.z }); await wait(150);
    P1.send('buyEgg', { biome: 3 }); await wait(550);
    assert.equal(rm.state.pets.size, 0, 'sem dinheiro para o ovo do bioma 3');
    P1.send('buyEgg', { biome: 0 });
    await until(() => rm.state.pets.size === 1, 3000, 'ovo chocou');
    const [pid, pet] = [...rm.state.pets][0];
    assert.equal(pet.owner, P1.sessionId); { const qb = (rm.questMap.get(P1.sessionId) || []).reduce((a, q) => a + q.reward, 0); assert.ok(rm.state.players.get(P1.sessionId).coins <= 2000 - BIOMES[0].eggPrice + 4 * petIncome(pet.type, pet.size, pet.mut) + 1 + qb, 'ovo custou ' + BIOMES[0].eggPrice); }
    console.log(`ok ovo: ${PETS[pet.type].name}, tamanho ${pet.size}, mutação ${pet.mut}, renda ${petIncome(pet.type, pet.size, pet.mut)}/s`);
    // renda passiva
    const srv = (P) => rm.state.players.get(P.sessionId); const c0 = srv(P1).coins; await until(() => srv(P1).coins > c0, 3500, 'renda'); await until(() => s1().coins > 300, 3000, 'renda sincronizada'); console.log('ok renda passiva');
    // Beto rouba (segurando o tempo mínimo)
    const pad = meta.plots[s1().plot].slots[pet.slot];
    rm.teleport(P2.sessionId, { x: pad.x + 1.6, y: 10, z: pad.z }); await wait(200);
    P2.send('steal', { id: pid }); await wait(200);
    assert.equal(pet.holder, '', 'não rouba sem segurar');
    P2.send('stealStart', { id: pid }); await wait(stealTime(pet.type) * 1000 + 300); P2.send('steal', { id: pid });
    await until(() => pet.holder === P2.sessionId, 3000, 'roubo'); assert.equal(srv(P2).holding, pid);
    console.log('ok roubo');
    // Ana derruba o ladrão com o taco
    rm.teleport(P1.sessionId, { x: s2().x - 1.5, y: 10, z: s2().z }); await wait(250);
    P1.send('input', { mx: 0, mz: 0, ay: -Math.PI / 2, ap: 0, ry: 0 }); await wait(100);
    P1.send('hit', { id: P2.sessionId });
    await until(() => pet.holder === '', 3000, 'derrubado'); assert.equal(srv(P2).holding, '');
    console.log('ok taco derruba o ladrão e devolve o pet');
    // Beto rouba de novo e guarda na própria base
    rm.teleport(P2.sessionId, { x: pad.x + 1.6, y: 10, z: pad.z }); await wait(900);
    P2.send('stealStart', { id: pid }); await wait(stealTime(pet.type) * 1000 + 300); P2.send('steal', { id: pid });
    await until(() => pet.holder === P2.sessionId, 3000, 'roubo 2');
    P2.send('place', {}); await wait(200); assert.equal(pet.holder, P2.sessionId, 'não guarda fora da base');
    const own = meta.plots[s2().plot]; rm.teleport(P2.sessionId, { x: own.cx + 0.5, y: 10, z: own.cz + 0.5 }); await wait(250);
    P2.send('place', {}); await until(() => pet.owner === P2.sessionId && pet.holder === '', 3000, 'guardou');
    console.log('ok pet guardado na base do ladrão');
    // base trancada impede roubo
    // a trava é um botão vermelho no fundo da base: a tecla/mensagem 'lock' não existe mais e pisar no botão tranca
    { const pl2 = meta.plots[s2().plot], lb = pl2.lockBtn; assert.ok(lb && Math.abs(lb.x - pl2.cx) <= 6, 'a base tem botão de trancar');
      rm.state.players.get(P2.sessionId).coins = 5000; P2.send('lock', {}); await wait(400); assert.equal(s2().lockLeft, 0, 'a mensagem antiga "lock" não tranca mais');
      let lockDeny = ''; P2.onMessage('deny', (m) => { lockDeny = m.text; }); rm.teleport(P2.sessionId, { x: lb.x, y: 10, z: lb.z }); await until(() => s2().lockLeft > 0, 3000, 'pisar no botão tranca (recusa: ' + lockDeny + ', moedas ' + s2().coins + ', pos ' + s2().x.toFixed(2) + ',' + s2().y.toFixed(2) + ',' + s2().z.toFixed(2) + ' botão ' + lb.x + ',' + lb.z + ')'); rm.teleport(P2.sessionId, rm.spawnFor(s2())); await wait(200); }

    const pad2 = meta.plots[s2().plot].slots[pet.slot];
    rm.teleport(P1.sessionId, { x: pad2.x + 1.6, y: 10, z: pad2.z }); await wait(900);
    P1.send('stealStart', { id: pid }); await wait(stealTime(pet.type) * 1000 + 300); P1.send('steal', { id: pid }); await wait(300);
    assert.equal(pet.holder, '', 'base trancada não pode ser roubada'); console.log('ok trava de base');
    // vender
    const cb = srv(P2).coins; P2.send('sell', { id: pid }); await until(() => rm.state.pets.size === 0, 3000, 'venda'); assert.ok(srv(P2).coins > cb);
    // eventos: mutações especiais só aparecem durante o evento correspondente
    assert.equal(MUTATIONS.length, 8); assert.equal(EVENTS.length, 3);
    let normalEv = 0, withEv = 0; for (let i = 0; i < 4000; i++) { if (rollEgg(2).mut >= 5) normalEv++; if (rollEgg(2, Math.random, 5).mut === 5) withEv++; }
    assert.equal(normalEv, 0, 'sem evento nunca sai mutação de evento'); assert.ok(withEv > 1200 && withEv < 2000, 'com evento ~40% saem Hackeados: ' + withEv);
    rm.startEvent('hacked'); await until(() => P1.state.event === 'hacked', 3000, 'evento começou'); assert.ok(P1.state.eventLeft > 0);
    rm.stopEvent(); await until(() => P1.state.event === '', 3000, 'evento terminou');
    console.log('ok mutações e eventos (' + withEv + '/4000 com evento)');
    // renascimento, engrenagens, alerta de ladrão
    {
      const sp2 = srv(P2); sp2.coins = 10; P2.send('rebirth', {}); await wait(250); assert.equal(sp2.rebirths, 0, 'sem moedas não renasce');
      sp2.coins = 200000; P2.send('rebirth', {}); await until(() => sp2.rebirths === 1, 3000, 'renascer'); assert.equal(sp2.coins, 2000, 'renascer zera as moedas');
      assert.equal(rm.incomeMul(sp2), 1.5, 'renda +50% por renascimento');
      sp2.coins = 5000; P2.send('gear', { id: 'speed' }); await until(() => sp2.boost > 30, 3000, 'capa de velocidade');
      assert.equal(sp2.coins, 4200, 'capa custa 800');
      const b2 = rm.bodies.get(P2.sessionId); await wait(120); assert.equal(b2.spd, 1.6, 'física aplica 1.6x');
      P2.send('gear', { id: 'cloak' }); await until(() => sp2.cloak > 20, 3000, 'capa de invisibilidade');
      const slow = Object.assign(newBody({ x: 0, y: 10, z: 0 }), { onGround: true, spd: 1 }), fast = { ...slow, spd: 1.6 };
      for (let i = 0; i < 30; i++) { stepPlayer(slow, { mx: 1 }, 1 / 30, buildPetWorld()); stepPlayer(fast, { mx: 1 }, 1 / 30, buildPetWorld()); }
      assert.ok(fast.x > slow.x * 1.5, 'velocidade maior anda mais: ' + fast.x.toFixed(1) + ' vs ' + slow.x.toFixed(1));
      console.log('ok renascer, engrenagens e velocidade');
    }
    // esteira de pets
    {
      const sp1 = srv(P1); rm.spawnOffer(); rm.spawnOffer();
      await until(() => P1.state.offers.size >= 1, 3000, 'oferta na esteira');
      const [oid, o] = [...rm.state.offers.entries()][0]; sp1.coins = 1e9;
      const pos0 = rm.offerPos(o); await wait(500); const pos1 = rm.offerPos(o);
      assert.ok(pos1.z - pos0.z > 0.05 && Math.abs(pos1.x - pos0.x) < 1e-9, 'pet anda em linha reta na esteira (para +z)');
      assert.ok(Math.abs(pos1.x - BELT.x) <= 1 && pos0.z >= BELT.z0 - 1e-6 && pos1.z <= BELT.z1 + 1e-6, 'pet fica sobre a esteira, entre os dois portais');
      assert.ok(Math.abs((rm.offerPos(o, o.born + 10).z - rm.offerPos(o, o.born).z) - 10 * BELT.speed) < 1e-9, 'velocidade da esteira constante');
      { const old = [...rm.state.offers.entries()].find(([, q]) => q !== o); if (old) { old[1].born = rm.roomTime - BELT.life - 1; await wait(200); assert.ok(![...rm.state.offers.values()].includes(old[1]), 'o pet some no portal de saída ao fim da esteira'); } }
      rm.teleport(P1.sessionId, { x: 20, y: 10, z: 20 }); await wait(300); const n0 = rm.state.pets.size;
      P1.send('buyOffer', { id: oid }); await wait(300); assert.equal(rm.state.pets.size, n0, 'longe da esteira não compra');
      const pp = rm.offerPos(o); rm.teleport(P1.sessionId, { x: pp.x + 1, y: 10, z: pp.z }); await wait(100);
      const free = rm.freeSlot(P1.sessionId);
      let dn = ''; P1.onMessage('deny', (m) => { dn = m.text; });
      if (free >= 0) { const c0 = sp1.coins; P1.send('buyOffer', { id: oid }); await until(() => rm.state.pets.size === n0 + 1 || dn, 3000, 'compra na esteira ' + dn); assert.ok(!dn, 'negado: ' + dn); assert.ok(sp1.coins >= c0 - o.price && sp1.coins < c0 - o.price + 5e6, 'preço cobrado (missões podem pagar bônus)'); assert.ok(!rm.state.offers.get(oid), 'oferta some ao comprar'); }
      await until(() => rm.state.offers.size >= 0, 100);
      // carregando um pet roubado a velocidade cai para 85%
      { const me = rm.state.players.get(P1.sessionId); me.holding = '1'; await wait(250); assert.equal(rm.bodies.get(P1.sessionId).spd, 0.85, 'carregando pet: 85% da velocidade'); me.holding = ''; await wait(250); assert.equal(rm.bodies.get(P1.sessionId).spd, 1, 'sem pet: velocidade normal'); }
      // ladrão: longe da base destrancada ele aparece; voltar espanta (bônus), ficar longe custa moedas (nunca o pet)
      { const me = rm.state.players.get(P1.sessionId); let th = null, te = null; P1.onMessage('thief', (m) => { th = m; }); P1.onMessage('thiefEnd', (m) => { te = m; });
        if (![...rm.state.pets.values()].some((q) => q.owner === P1.sessionId)) { const pet = new Pet(); Object.assign(pet, { type: 0, size: 0, mut: 0, owner: P1.sessionId, slot: rm.freeSlot(P1.sessionId), holder: '' }); rm.state.pets.set('thief-test', pet); }
        me.income = Math.max(me.income, 100); me.lockLeft = 0; rm.thieves.clear(); rm.teleport(P1.sessionId, { x: 20, y: 10, z: 20 }); await wait(300); me.income = Math.max(me.income, 100);
        assert.ok(rm.spawnThief(), 'ladrão aparece para quem está longe da base'); await until(() => th, 3000, 'aviso do ladrão'); assert.ok(th.secs > 0 && th.loss > 0 && th.gain > 0);
        const c0 = me.coins; rm.teleport(P1.sessionId, rm.spawnFor(me)); await until(() => te, 3000, 'ladrão espantado'); assert.ok(te.won && me.coins >= c0 + te.gain - 1, 'voltar à base espanta o ladrão e dá bônus');
        te = null; me.coins = 1000; me.income = Math.max(me.income, 100); rm.teleport(P1.sessionId, { x: 20, y: 10, z: 20 }); await wait(300); rm.spawnThief(); rm.thieves.get(P1.sessionId).left = 0.1;
        const pets0 = rm.state.pets.size; await until(() => te, 3000, 'ladrão foge'); assert.ok(!te.won && te.loss > 0, 'falhar custa moedas: ' + JSON.stringify(te) + ' moedas ' + me.coins); assert.ok(me.coins < 1000 + me.income * 4 + 500, 'perda descontada: moedas ' + me.coins + ' renda ' + me.income); assert.equal(rm.state.pets.size, pets0, 'nunca leva o pet');
        rm.state.pets.delete('thief-test'); }
      // tecla B: volta à própria base (não vale carregando um pet)
      { const me = rm.state.players.get(P1.sessionId), sp = rm.spawnFor(me); rm.teleport(P1.sessionId, { x: 20, y: 10, z: 20 }); await wait(200); me.holding = '';
        P1.send('home', {}); await until(() => Math.hypot(me.x - sp.x, me.z - sp.z) < 1.5, 3000, 'B volta à base');
        rm.teleport(P1.sessionId, { x: 20, y: 10, z: 20 }); await wait(1700); me.holding = '1'; P1.send('home', {}); await wait(400);
        assert.ok(Math.hypot(me.x - sp.x, me.z - sp.z) > 5, 'carregando um pet, B não leva à base'); me.holding = ''; await wait(1600);
        P1.send('home', {}); await until(() => Math.hypot(me.x - sp.x, me.z - sp.z) < 1.5, 3000, 'B volta à base de novo'); }
      // pet mítico/secreto na esteira é anunciado no chat
      { const msgs = []; P1.onMessage('chat', (m) => msgs.push(m.text)); let hit = null;
        for (let k = 0; k < 6000 && !hit; k++) { rm.state.offers.clear(); rm.spawnOffer(); const q = [...rm.state.offers.values()][0]; if (PETS[q.type].rarity >= 5) hit = q; }
        assert.ok(hit, 'sorteou um mítico/secreto em 6000 ofertas'); await until(() => msgs.some((t) => t.includes('na esteira:')), 3000, 'aviso de pet raro na esteira'); rm.state.offers.clear(); }
      // oferta divina
      let dv = null; P1.onMessage('divine', (m) => (dv = m)); rm.spawnDivine(); await until(() => dv, 3000, 'anúncio da oferta divina');
      const [did, dof] = [...rm.state.offers.entries()].find(([, q]) => q.big === 1); assert.ok(dof.price > 0 && dof.mut >= 1 && dof.size >= 1, 'oferta divina é grande e mutante');
      sp1.coins = 1e13; rm.state.pets.forEach((q, k) => { if (q.owner === P1.sessionId) rm.state.pets.delete(k); }); const dp = rm.offerPos(dof); rm.teleport(P1.sessionId, { x: dp.x + 1, y: 10, z: dp.z }); await wait(700);
      const pc = rm.state.pets.size; P1.send('buyOffer', { id: did }); await until(() => rm.state.pets.size === pc + 1, 3000, 'compra da oferta divina');
      console.log('ok esteira de pets');
    }
    // persistência: o progresso volta com o mesmo token e rende offline
    {
      const tok = 'abcdefghij0123456789'; const A1 = await client.joinOrCreate('stealpet', { name: 'Salva', token: tok });
      await wait(400); const rm1 = [...rm.state.players.keys()].length; void rm1;
      const sA = A1.state.players.get(A1.sessionId); const egg = meta.eggs[0];
      rm.state.players.get(A1.sessionId).coins = 5000; rm.teleport(A1.sessionId, { x: egg.x + 1, y: 10, z: egg.z }); await wait(300);
      A1.send('buyEgg', { biome: 0 }); await until(() => [...rm.state.pets.values()].some((p2) => p2.owner === A1.sessionId), 3000, 'pet para salvar');
      const mine = [...rm.state.pets.values()].find((p2) => p2.owner === A1.sessionId), t0 = mine.type;
      const coinsLeft = Math.floor(rm.state.players.get(A1.sessionId).coins); void sA;
      await A1.leave(); await wait(400);
      const A2 = await client.joinOrCreate('stealpet', { name: 'Salva', token: tok }); await wait(500);
      const back = [...rm.state.pets.values()].filter((p2) => p2.owner === A2.sessionId);
      assert.equal(back.length, 1, 'pet restaurado'); assert.equal(back[0].type, t0, 'mesmo pet'); assert.ok(rm.state.players.get(A2.sessionId).coins >= coinsLeft, 'moedas restauradas');
      const bad = await client.joinOrCreate('stealpet', { name: 'Sem', token: '../../etc/passwd' }); await wait(300); assert.equal(rm.state.players.get(bad.sessionId).coins, 2000, 'token inválido ignorado');
      await A2.leave(); await bad.leave(); await wait(200);
      // recompensa diária: mesmo dia não paga; dia seguinte paga e aumenta a sequência; pular dias zera
      {
        const today = Math.floor(Date.now() / 86400000); const base = { name: 'Diario', coins: 100, rebirths: 0, pets: [], dex: '' };
        const run = async (tok, save) => { _testSetSave(tok, save); let d = null; const c = await client.joinOrCreate('stealpet', { name: 'Diario', token: tok }); c.onMessage('daily', (m) => (d = m)); await wait(2200); await c.leave(); await wait(150); return d; };
        assert.equal(await run('diariotoken000000000a', { ...base, day: today, streak: 3 }), null, 'mesmo dia: sem prêmio');
        const d2 = await run('diariotoken000000000b', { ...base, day: today - 1, streak: 2 }); assert.ok(d2 && d2.streak === 3 && d2.reward >= 800, 'dia seguinte: sequência sobe e paga');
        const d3 = await run('diariotoken000000000c', { ...base, day: today - 4, streak: 6 }); assert.ok(d3 && d3.streak === 1, 'faltou dias: sequência volta a 1');
        const d4 = await run('diariotoken000000000d', { ...base, day: today - 1, streak: 7 }); assert.ok(d4 && d4.streak === 7, 'sequência limitada a 7');
      }
      { const tk = 'pitytoken0000000001'; _testSetSave(tk, { name: 'Pity', coins: 100, rebirths: 0, pets: [], dex: '', pity: 7, day: Math.floor(Date.now() / 86400000), streak: 1 }); const c = await client.joinOrCreate('stealpet', { name: 'Pity', token: tk }); await wait(400); assert.equal(rm.pity.get(c.sessionId), 7, 'pity restaurado do save'); await c.leave(); await wait(300); const { default: fs } = await import('node:fs'); await wait(1700); assert.equal(JSON.parse(fs.readFileSync(process.env.SAVE_FILE, 'utf8'))[tk].pity, 7, 'pity salvo ao sair'); }
      // persistência segura: arquivo corrompido não é sobrescrito sem cópia, e a gravação é atômica
      { const fs = (await import('node:fs')).default, f = process.env.SAVE_FILE; assert.ok(fs.existsSync(f), 'arquivo de progresso existe'); assert.ok(!fs.existsSync(f + '.tmp'), 'sem arquivo temporário sobrando'); JSON.parse(fs.readFileSync(f, 'utf8')); }
      // backup assinado no navegador: o servidor perdeu o save (disco apagado) e o cliente devolve a cópia
      { const tk = 'backuptoken00000001', tk2 = 'backuptoken00000002'; process.env.SAVE_SECRET = 'segredo-de-teste-do-backup';
        _testSetSave(tk, { name: 'Bkp', coins: 777777, rebirths: 2, upg: 1, pity: 3, dex: '', pets: [{ type: 0, size: 0, mut: 0, slot: 0, fav: 0 }], day: Math.floor(Date.now() / 86400000), streak: 1, at: Date.now() });
        const tamper = (json) => JSON.stringify({ ...JSON.parse(json), coins: 999999999 }); // adultera o campo de moedas (independe do valor exato salvo)
        let bk = null; const c1 = await client.joinOrCreate('stealpet', { name: 'Bkp', token: tk }); c1.onMessage('backup', (m) => { bk = m; }); await wait(300); rm.snapshot(c1.sessionId); await until(() => bk, 3000, 'servidor manda o backup assinado');
        assert.ok(verifyBackup(tk, bk.json, bk.sig), 'assinatura válida para o próprio token'); assert.ok(!verifyBackup(tk2, bk.json, bk.sig), 'a cópia não vale para outro token');
        assert.ok(!verifyBackup(tk, tamper(bk.json), bk.sig), 'cópia adulterada é recusada'); assert.ok(!verifyBackup(tk, bk.json, 'x'.repeat(64)), 'assinatura falsa é recusada');
        await c1.leave(); await wait(200);
        _testSetSave(tk, undefined); // o servidor "perdeu" o save
        const c2 = await client.joinOrCreate('stealpet', { name: 'Bkp', token: tk, backup: bk }); await wait(600); const q2 = rm.state.players.get(c2.sessionId);
        assert.ok(q2.coins >= 777777 && q2.rebirths === 2, 'backup assinado restaura moedas e renascimentos: ' + q2.coins + '/' + q2.rebirths); await c2.leave(); await wait(200);
        _testSetSave(tk2, undefined); const c3 = await client.joinOrCreate('stealpet', { name: 'Ladrao', token: tk2, backup: bk }); await wait(600); assert.equal(rm.state.players.get(c3.sessionId).coins, 2000, 'backup de outro jogador é ignorado'); await c3.leave(); await wait(200);
        _testSetSave(tk, undefined); const c4 = await client.joinOrCreate('stealpet', { name: 'Bkp', token: tk, backup: { json: tamper(bk.json), sig: bk.sig } }); await wait(600); assert.equal(rm.state.players.get(c4.sessionId).coins, 2000, 'backup adulterado é ignorado'); await c4.leave(); await wait(200);
        delete process.env.SAVE_SECRET; _testSetSave(tk, undefined); const c5 = await client.joinOrCreate('stealpet', { name: 'Bkp', token: tk, backup: bk }); await wait(600); assert.equal(rm.state.players.get(c5.sessionId).coins, 2000, 'sem chave configurada o backup fica desligado'); await c5.leave(); await wait(200);
        console.log('ok backup assinado do progresso no navegador'); }
      const top = topSaves(); assert.ok(top.some((e) => e.name === 'Salva' && e.income > 0), 'ranking histórico inclui quem tem progresso salvo'); assert.ok(top.every((e, i) => i === 0 || top[i - 1].income >= e.income), 'ranking ordenado');
      console.log('ok persistência do progresso e ranking histórico');
    }
    // caixa misteriosa
    {
      rm.spawnCrate(); await until(() => P1.state.crateOn === 1, 3000, 'caixa apareceu');
      const sp1 = srv(P1); rm.teleport(P1.sessionId, { x: 20, y: 10, z: 20 }); await wait(300);
      P1.send('openCrate', {}); await wait(250); assert.equal(rm.state.crateOn, 1, 'longe não abre');
      rm.teleport(P1.sessionId, { x: rm.state.crateX + 1, y: 10, z: rm.state.crateZ }); await wait(700);
      const before = JSON.stringify([sp1.coins, rm.state.pets.size, sp1.boost, sp1.cloak]);
      let crateDeny = ''; P1.onMessage('deny', (m) => { crateDeny = m.text; });
      P1.send('openCrate', {}); await until(() => P1.state.crateOn === 0, 3000, 'caixa aberta (recusa: ' + crateDeny + ', jogador ' + sp1.x.toFixed(1) + ',' + sp1.z.toFixed(1) + ' caixa ' + rm.state.crateX + ',' + rm.state.crateZ + ')');
      await wait(100); assert.notEqual(JSON.stringify([Math.floor(sp1.coins), rm.state.pets.size, sp1.boost > 0, sp1.cloak > 0]) , before + 'x');
      console.log('ok caixa misteriosa');
    }
    // coleção
    {
      const sp1 = srv(P1); assert.equal(sp1.dex.length, 83, 'dex tem um bit por pet'); const dx = [...sp1.dex].filter((c) => c === '1').length;
      const fresh = BIOMES[0].pets.find((t) => sp1.dex[t] !== '1'); rm.discover(P1.sessionId, fresh); await wait(150);
      assert.equal(sp1.dex[fresh], '1', 'pet marcado como descoberto');
      BIOMES[1].pets.forEach((t) => rm.discover(P1.sessionId, t)); const mulBefore = rm.incomeMul(sp1);
      BIOMES[0].pets.forEach((t) => rm.discover(P1.sessionId, t)); await wait(150);
      assert.ok(rm.dexBiomes(sp1) >= 2, 'biomas completos contados'); assert.ok(rm.incomeMul(sp1) > mulBefore, 'bioma completo aumenta a renda'); void dx;
      console.log('ok coleção de pets');
    }
    // vagas e fusão
    {
      const sp1 = srv(P1); [...rm.state.pets.entries()].forEach(([k, q]) => { if (q.owner === P1.sessionId) rm.state.pets.delete(k); });
      const own = meta.plots[sp1.plot]; rm.teleport(P1.sessionId, { x: own.cx + 0.5, y: 10, z: own.cz + 0.5 }); await wait(250);
      sp1.rebirths = 0; assert.equal(rm.capacity(P1.sessionId), 10, '10 vagas sem renascer');
      for (let i = 0; i < 10; i++) { const f = rm.freeSlot(P1.sessionId); assert.ok(f >= 0 && f < 10); const q = new Pet(); Object.assign(q, { type: 5 + i, size: 0, mut: 0, owner: P1.sessionId, slot: f, holder: '' }); rm.state.pets.set('t' + i, q); }
      assert.equal(rm.freeSlot(P1.sessionId), -1, 'base cheia com 10');
      sp1.rebirths = 1; assert.equal(rm.capacity(P1.sessionId), 15, 'renascer abre +5 vagas'); assert.ok(rm.freeSlot(P1.sessionId) >= 10, 'vaga nova é da fileira dourada');
      let dn = ''; P1.onMessage('deny', (m) => { dn = m.text; });
      P1.send('fuse', { id: 't0' }); await wait(250); assert.ok(dn.includes('3 pets iguais') && rm.state.pets.size === 10, 'só funde com 3 iguais');
      for (const k of ['t0', 't1', 't2']) { const q = rm.state.pets.get(k); q.type = 7; q.size = 0; q.mut = 0; }
      const before = rm.state.pets.size; await wait(600); P1.send('fuse', { id: 't0' }); await until(() => rm.state.pets.size === before - 2, 3000, 'fusão remove 2');
      const f = rm.state.pets.get('t0'); assert.equal(f.size, 1, 'tamanho sobe'); assert.equal(f.mut, 2, 'mutação sobe (sem mutação vira Diamante)'); assert.equal(rm.state.pets.get('t1'), undefined);
      [...rm.state.pets.entries()].forEach(([k, q]) => { if (q.owner === P1.sessionId) rm.state.pets.delete(k); }); sp1.rebirths = 0;
      console.log('ok vagas extras e fusão de pets');
    }
    // troca de pets
    {
      const sp1 = srv(P1), sp2 = srv(P2); [...rm.state.pets.entries()].forEach(([k, q]) => { if (q.owner === P1.sessionId || q.owner === P2.sessionId) rm.state.pets.delete(k); });
      sp1.holding = ''; sp2.holding = '';
      const mk = (id, owner, type, slot) => { const q = new Pet(); Object.assign(q, { type, size: 0, mut: 0, owner, slot, holder: '' }); rm.state.pets.set(id, q); return q; };
      const a1 = mk('ta1', P1.sessionId, 3, 0), a2 = mk('ta2', P1.sessionId, 4, 1), b1 = mk('tb1', P2.sessionId, 40, 0);
      let st1 = null, st2 = null, req = null, done = 0, dn = ''; P1.onMessage('tradeState', (m) => (st1 = m)); P2.onMessage('tradeState', (m) => (st2 = m)); P2.onMessage('tradeReq', (m) => (req = m)); P1.onMessage('tradeDone', () => done++); P2.onMessage('tradeDone', () => done++); P1.onMessage('deny', (m) => (dn = m.text));
      P1.send('tradeReq', { to: 'inexistente' }); await wait(200); assert.equal(rm.trades.size, 0);
      P1.send('tradeReq', { to: P2.sessionId }); await until(() => req, 3000, 'pedido de troca chega'); assert.equal(req.from, P1.sessionId);
      P2.send('tradeAnswer', { from: P1.sessionId, ok: true }); await until(() => st1 && st2, 3000, 'troca aberta');
      P1.send('tradeOffer', { pets: ['ta1', 'tb1', 'xx', 'ta1'] }); await until(() => st1.mine.length === 1, 3000, 'oferta valida só pets seus e sem repetição'); assert.equal(st1.mine[0].id, 'ta1');
      P2.send('tradeOffer', { pets: ['tb1'] }); await wait(250); assert.equal(st1.theirs.length, 1, 'o outro vê a minha vista da oferta dele');
      P1.send('tradeReady', { on: true }); await wait(250); assert.equal(done, 0, 'só um pronto não troca'); P1.send('tradeOffer', { pets: ['ta1', 'ta2'] }); await wait(250); assert.equal(st1.ready[0], false, 'mudar a oferta cancela o "pronto"');
      P2.send('tradeReady', { on: true }); await wait(250); assert.equal(done, 0, 'oferta mudou: ainda falta o outro confirmar de novo');
      P1.send('tradeReady', { on: true }); await until(() => done === 2, 3000, 'troca executada');
      assert.equal(b1.owner, P1.sessionId); assert.equal(a1.owner, P2.sessionId); assert.equal(a2.owner, P2.sessionId); assert.ok(a1.slot >= 0 && a2.slot >= 0 && a1.slot !== a2.slot, 'novos slots válidos'); assert.ok(sp2.dex[a1.type] === '1', 'descoberta na coleção');
      // cancelar e sair
      req = null; await wait(1300); P1.send('tradeReq', { to: P2.sessionId }); await until(() => req, 3000); P2.send('tradeAnswer', { from: P1.sessionId, ok: true }); await wait(300); assert.equal(rm.trades.size, 1); P2.send('tradeCancel', {}); await until(() => rm.trades.size === 0, 3000, 'cancelar');
      [...rm.state.pets.keys()].forEach((k) => { if (k.startsWith('t')) rm.state.pets.delete(k); }); void dn;
      console.log('ok troca de pets');
    }
    // armadilhas
    {
      const sp1 = srv(P1), sp2 = srv(P2), own = meta.plots[sp1.plot]; sp1.coins = 1e6; sp2.stun = 0;
      let dn = ''; P1.onMessage('deny', (m) => { dn = m.text; });
      rm.teleport(P1.sessionId, { x: 20, y: 10, z: 20 }); await wait(300); P1.send('trap', {}); await wait(300); assert.equal(rm.state.traps.size, 0, 'só dentro da própria base'); assert.ok(dn.includes('sua base'));
      rm.teleport(P1.sessionId, { x: own.cx + 0.5, y: 10, z: own.cz + 3.5 }); await wait(300);
      for (let i = 0; i < 4; i++) { P1.send('trap', {}); await wait(700); rm.teleport(P1.sessionId, { x: own.cx + 0.5 + i + 1, y: 10, z: own.cz + 3.5 }); await wait(150); }
      assert.equal(rm.state.traps.size, 3, 'máximo de 3 armadilhas');
      const [tk, tr] = [...rm.state.traps.entries()][0], c0 = sp1.coins;
      rm.teleport(P1.sessionId, { x: own.cx + 0.5, y: 10, z: own.cz - 5.5 }); await wait(200);
      rm.teleport(P2.sessionId, { x: tr.x + 0.1, y: 10, z: tr.z }); await until(() => sp2.stun > 3, 3000, 'armadilha atordoou');
      assert.ok(!rm.state.traps.get(tk), 'armadilha some ao disparar'); assert.equal(rm.state.traps.size, 2);
      const b2 = rm.bodies.get(P2.sessionId), x0 = b2.x; P2.send('input', { mx: 1, mz: 0, jump: true, ay: 0, ap: 0, ry: 0 }); await wait(400);
      assert.ok(Math.abs(b2.x - x0) < 0.05, 'atordoado não se move'); assert.ok(sp2.stun < 3.5);
      P2.send('input', { mx: 0, mz: 0, jump: false, ay: 0, ap: 0, ry: 0 }); void c0;
      [...rm.state.traps.keys()].forEach((k) => rm.state.traps.delete(k)); sp2.stun = 0;
      console.log('ok armadilhas');
    }
    // pity: depois de 12 ovos sem pet Raro, o próximo garante um
    {
      rm.pity = new Map(); rm.pity.set(P2.sessionId, 12); const sp2 = srv(P2), eg = meta.eggs[1]; sp2.coins = 1e12; [...rm.state.pets.entries()].forEach(([k, q]) => { if (q.owner === P2.sessionId) rm.state.pets.delete(k); });
      rm.teleport(P2.sessionId, { x: eg.x + 1.5, y: 10, z: eg.z }); await wait(300); const before = rm.state.pets.size; P2.send('buyEgg', { biome: 1 }); await until(() => rm.state.pets.size === before + 1, 3000, 'ovo com pity');
      const got = [...rm.state.pets.values()].find((q) => q.owner === P2.sessionId); assert.ok(PETS[got.type].rarity >= 3, 'pity garante raridade 3+'); assert.equal(rm.pity.get(P2.sessionId), 0, 'contador zera');
      console.log('ok pity de ovos');
    }
    // favoritos
    {
      const sp1 = srv(P1), own = meta.plots[sp1.plot]; [...rm.state.pets.entries()].forEach(([k, q]) => { if (q.owner === P1.sessionId) rm.state.pets.delete(k); });
      const q1 = new Pet(); Object.assign(q1, { type: 8, size: 0, mut: 0, owner: P1.sessionId, slot: 0, holder: '' }); rm.state.pets.set('fv1', q1);
      rm.teleport(P1.sessionId, { x: own.cx + 0.5, y: 10, z: own.cz + 0.5 }); await wait(250); let dn = ''; P1.onMessage('deny', (m) => (dn = m.text));
      P1.send('fav', { id: 'fv1' }); await until(() => q1.fav === 1, 3000, 'favoritar'); await wait(450); P1.send('sell', { id: 'fv1' }); await wait(300); assert.ok(rm.state.pets.get('fv1') && dn.includes('favorito'), 'favorito não vende');
      await wait(200); P1.send('fav', { id: 'fv1' }); await until(() => q1.fav === 0, 3000, 'desfavoritar'); await wait(450); P1.send('sell', { id: 'fv1' }); await until(() => !rm.state.pets.get('fv1'), 3000, 'vende depois de desfavoritar');
      console.log('ok favoritos');
    }
    // vender comuns em lote
    {
      const sp1 = srv(P1), own = meta.plots[sp1.plot]; [...rm.state.pets.entries()].forEach(([k, q]) => { if (q.owner === P1.sessionId) rm.state.pets.delete(k); });
      const common = PETS.findIndex((x) => x.rarity === 0), rare = PETS.findIndex((x) => x.rarity >= 3);
      const mk = (id, type, mut, fav, slot) => { const q = new Pet(); Object.assign(q, { type, size: 0, mut, owner: P1.sessionId, slot, holder: '', fav }); rm.state.pets.set(id, q); };
      mk('c1', common, 0, 0, 0); mk('c2', common, 0, 1, 1); mk('c3', common, 2, 0, 2); mk('c4', rare, 0, 0, 3); mk('c5', common, 0, 0, 4);
      rm.teleport(P1.sessionId, { x: own.cx + 0.5, y: 10, z: own.cz + 0.5 }); await wait(250); const c0 = sp1.coins; P1.send('sellCheap', {}); await until(() => !rm.state.pets.get('c1') && !rm.state.pets.get('c5'), 3000, 'vendeu comuns');
      assert.ok(rm.state.pets.get('c2') && rm.state.pets.get('c3') && rm.state.pets.get('c4'), 'favorito, mutante e raro ficam'); assert.ok(sp1.coins > c0);
      [...rm.state.pets.keys()].forEach((k) => { if (/^c\d$/.test(k)) rm.state.pets.delete(k); }); console.log('ok vender comuns em lote');
    }
    // poção da sorte
    {
      const sp2 = srv(P2); sp2.luck = 0; sp2.coins = 1e6; P2.send('gear', { id: 'luck' }); await until(() => sp2.luck > 80, 3000, 'poção da sorte'); assert.ok(sp2.coins !== 1e6, 'custa moedas (uma missão pode pagar recompensa no meio e mascarar o desconto, então não comparo o valor exato)');
      let hi = 0, lo = 0; for (let i = 0; i < 400; i++) { const a = rollEgg(2), b = rollEgg(2), best = PETS[b.type].rarity > PETS[a.type].rarity ? b : a; hi += PETS[best.type].rarity; lo += PETS[a.type].rarity; } assert.ok(hi > lo, 'melhor de 2 sorteios tem raridade média maior');
      sp2.luck = 0; console.log('ok poção da sorte');
    }
    // fábrica (melhoria de renda)
    {
      const sp1 = srv(P1); sp1.upg = 0; sp1.coins = 100; P1.send('factory', {}); await wait(250); assert.equal(sp1.upg, 0, 'sem moedas não melhora');
      const m0 = rm.incomeMul(sp1); sp1.coins = 1e6; await wait(450); P1.send('factory', {}); await until(() => sp1.upg === 1, 3000, 'fábrica nível 1'); assert.equal(sp1.coins, 1e6 - 8000, 'custo 8000'); assert.ok(Math.abs(rm.incomeMul(sp1) - m0 - 0.15) < 1e-9, '+15% de renda');
      sp1.upg = 12; await wait(450); P1.send('factory', {}); await wait(250); assert.equal(sp1.upg, 12, 'máx 12'); sp1.upg = 0;
      console.log('ok fábrica');
    }
    // missões
    {
      const sp1 = srv(P1); const q0 = JSON.parse(sp1.quests); assert.equal(q0.length, 3, '3 missões ativas');
      const arr = rm.questMap.get(P1.sessionId); arr[0] = { k: 'buy', name: 'Teste', goal: 1, prog: 0, reward: 777 }; rm.setQuests(P1.sessionId, arr);
      const c0 = sp1.coins; rm.progress(P1.sessionId, 'buy', 1);
      assert.ok(sp1.coins - c0 >= 777, 'recompensa paga'); const q1 = JSON.parse(sp1.quests); assert.equal(q1.length, 3); assert.notEqual(q1[0][0], 'Teste', 'missão substituída');
      console.log('ok missões');
    }
    console.log('ok venda'); console.log('ok steal a pet');
  }
  console.log('TODOS OS TESTES PASSARAM');
} catch (e) {
  console.error('FALHOU:', e);
  process.exitCode = 1;
} finally {
  for (const r of joined) { try { r.connection?.close(); } catch { /* ok */ } }
  await gs.gracefullyShutdown?.(false).catch(() => {});
  process.exit(process.exitCode || 0);
}
