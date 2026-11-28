// Murder Mystery: 1 assassino, 1 detetive e inocentes. O assassino mata com a faca (corpo a corpo); o detetive tem uma pistola.
// Inocentes juntam moedas (10 = pistola). Se o detetive morre, a pistola cai no chão e qualquer inocente pode pegá-la.
import { BaseRoom, Player, Orb } from './rooms.js';
import { PRESETS, sanitizeLook } from '../shared/looks.js';
import { newBody, raycast, rayBox } from '../shared/physics.js';

export const MM = { wait: 15, solo: 18, reveal: 5, ended: 10, bots: 6, knifeReach: 3.3, knifeCd: 900, gunCd: 2400, gunRange: 45, coinsForGun: 10, maxCoins: 9, coinEvery: 3.5 };
const EYE = 1.6, NAMES = ['Ana Bot', 'Beto Bot', 'Carla Bot', 'Davi Bot', 'Edu Bot', 'Fabi Bot', 'Gabi Bot'];
const mulberry = (a) => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// ---- robôs ----
class Bot {
  constructor(room, id, idx) { this.room = room; this.id = id; this.idx = idx; this.fake = { sessionId: id, send() {} }; this.rnd = mulberry((Number(process.env.BOT_SEED) || (Date.now() & 0xffff)) * 17 + idx); this.wp = null; this.wpT = 0; this.hitT = 0; this.shootT = 1.5; this.avoidT = 0; this.avoidSign = 1; this.stuck = 0; this.last = null; this.patience = 14 + idx * 4; }
  go(p, inp, tx, tz) {
    const w = this.room.world, dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    if (d < 0.5) { inp.mx = inp.mz = 0; return d; }
    let ux = dx / d, uz = dz / d; inp.jump = false;
    if (this.avoidT > 0) { this.avoidT -= 1 / 30; const a = this.avoidSign * 1.2, c = Math.cos(a), s = Math.sin(a); [ux, uz] = [ux * c - uz * s, ux * s + uz * c]; }
    const fy = Math.floor(p.y + 0.01), cx = Math.floor(p.x + ux * 0.8), cz = Math.floor(p.z + uz * 0.8);
    if (w.solid(cx, fy, cz)) { if (!w.solid(cx, fy + 1, cz) && !w.solid(cx, fy + 2, cz)) inp.jump = true; else if (this.avoidT <= 0) { this.avoidT = 0.8; this.avoidSign = this.rnd() < 0.5 ? -1 : 1; } }
    inp.mx = ux; inp.mz = uz; inp.ay = Math.atan2(-ux, -uz); inp.ap = 0; inp.ry = inp.ay;
    if (this.last && Math.hypot(this.last[0] - p.x, this.last[1] - p.z) < 0.03) { if (++this.stuck > 25) { inp.jump = true; this.avoidT = 0.7; this.avoidSign = this.rnd() < 0.5 ? -1 : 1; this.stuck = 0; } } else this.stuck = 0;
    return d;
  }
  aimAt(p, t, inp) { const dx = t.x - p.x, dy = t.y + 1.0 - (p.y + EYE), dz = t.z - p.z; inp.ay = Math.atan2(-dx, -dz); inp.ap = Math.atan2(dy, Math.hypot(dx, dz)); inp.ry = inp.ay; return Math.hypot(dx, dy, dz); }
  see(p, t) { const o = [p.x, p.y + EYE, p.z], d = [t.x - p.x, t.y + 1.0 - (p.y + EYE), t.z - p.z], l = Math.hypot(...d), n = d.map((v) => v / l), hit = raycast(this.room.world, o, n, l); return !hit; }
  think(dt) {
    const r = this.room, p = r.state.players.get(this.id), inp = r.inputs.get(this.id); if (!p || !inp) return;
    if (!p.alive || p.spectator || p.stun > 0) { inp.mx = inp.mz = 0; inp.jump = false; return; }
    this.hitT -= dt; this.shootT -= dt; this.wpT -= dt; this.patience -= dt;
    const others = []; r.state.players.forEach((q, id) => { if (id !== this.id && q.alive && !q.spectator) others.push([id, q, Math.hypot(q.x - p.x, q.z - p.z)]); });
    others.sort((a, b) => a[2] - b[2]);
    if (p.role === 'murderer') {
      const guns = others.filter(([, q]) => q.gun > 0), nearGun = guns.find(([, q, d]) => d < 11 && this.see(p, q));
      if (nearGun) { const q = nearGun[1], dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz) || 1; this.go(p, inp, p.x + (dx / d) * 8, p.z + (dz / d) * 8); } // foge de quem tem pistola
      else {
        const tgt = this.patience > 0 ? null : others.find(([id, q, d]) => d < 32 && Math.abs(q.y - p.y) < 3 && !guns.some(([gid, g]) => gid !== id && Math.hypot(g.x - q.x, g.z - q.z) < 13));
        if (tgt) { const [id, q, d] = tgt; this.aimAt(p, q, inp); this.go(p, inp, q.x, q.z); if (d < 2.8 && this.hitT <= 0) { this.hitT = 0.7; r.onHit(this.fake, { id }); this.patience = 4 + this.rnd() * 6; } }
        else this.wander(p, inp);
      }
    } else {
      const m = others.find(([, q]) => q.role === 'murderer');
      if (p.gun > 0 && m && r.anyKill && m[2] < 13 && this.shootT <= 0 && this.see(p, m[1])) { this.aimAt(p, m[1], inp); inp.mx = inp.mz = 0; this.shootT = 1.6 + this.rnd() * 1.8; if (this.rnd() < 0.42) { const e = (this.rnd() - 0.5) * 0.12; inp.ay += e; r.shoot(this.fake); } }
      else if (m && r.anyKill && m[2] < 7 && p.gun === 0) { const dx = p.x - m[1].x, dz = p.z - m[1].z, d = Math.hypot(dx, dz) || 1; this.go(p, inp, p.x + (dx / d) * 6, p.z + (dz / d) * 6); } // foge do assassino se estiver perto
      else { let coin = null, cd = 18; r.state.orbs.forEach((o) => { const d = Math.hypot(o.x - p.x, o.z - p.z); if (d < cd && (o.v > 0 || p.gun === 0)) { cd = d; coin = o; } }); if (coin) this.go(p, inp, coin.x, coin.z); else this.wander(p, inp); }
    }
    this.last = [p.x, p.z];
  }
  wander(p, inp) {
    const s = this.room.world.meta.spawns;
    if (!this.wp || this.wpT <= 0 || Math.hypot(this.wp.x - p.x, this.wp.z - p.z) < 1.2) { this.wp = s[Math.floor(this.rnd() * s.length)]; this.wpT = 10 + this.rnd() * 8; }
    this.go(p, inp, this.wp.x, this.wp.z);
  }
}

export class MurderRoom extends BaseRoom {
  levelId = 'murder';
  maxClients = 12;
  onCreate(o) {
    super.onCreate(o);
    this.state.phase = 'waiting'; this.state.timer = MM.wait; this.state.info = ''; this.soloT = 0; this.bots = new Map(); this.coinT = 0; this.nextOrb = 1; this.gunId = null;
    this.onMessage('shoot', (c) => this.shoot(c));
  }
  setPhase(ph, t) { this.state.phase = ph; this.state.timer = t; this.broadcast('phase', { phase: ph }); }
  humans() { let n = 0; this.state.players.forEach((_, id) => { if (!this.bots.has(id)) n++; }); return n; }
  spawnFor() { const s = this.world.meta.spawns; if (this.state.phase === 'waiting' || this.state.phase === 'ended' || !s.length) return this.world.meta.spawn; return s[Math.floor(Math.random() * s.length)]; }
  afterJoin(client, p) {
    p.role = ''; p.gun = 0;
    if (this.state.phase === 'playing' || this.state.phase === 'reveal') { p.spectator = true; p.alive = false; this.teleport(client.sessionId, { x: 0.5, y: 16, z: 0.5 }); }
    else { const a = Math.random() * 6.28; this.teleport(client.sessionId, { x: 0.5 + Math.cos(a) * 3, y: this.world.meta.top + 1.5, z: 0.5 + Math.sin(a) * 3 }); }
  }
  afterLeave() { if (this.bots.size && this.humans() === 0) { this.resetToLobby(); return; } if (this.state.phase === 'playing') this.checkWin(); }

  // ---- ciclo da partida ----
  startRound() {
    this.fillBots();
    const ids = [...this.state.players.keys()], pool = ids.slice().sort(() => Math.random() - 0.5);
    this.state.orbs.clear(); this.coinT = 0; this.gunId = null; this.anyKill = false;
    ids.forEach((id) => { const p = this.state.players.get(id); Object.assign(p, { role: 'innocent', gun: 0, alive: true, spectator: false, score: 0, kills: 0, stun: MM.reveal }); const sp = this.spawnFor(); this.teleport(id, sp); });
    this.state.players.get(pool[0]).role = 'murderer'; this.state.players.get(pool[1]).role = 'detective'; this.state.players.get(pool[1]).gun = 1;
    this.clients.forEach((c) => c.send('role', { role: this.state.players.get(c.sessionId)?.role }));
    this.state.winner = ''; this.state.info = '';
    this.setPhase('reveal', MM.reveal);
  }
  fillBots() {
    const want = Math.max(0, MM.bots - this.state.players.size); const base = this.bots.size;
    for (let i = 0; i < want; i++) {
      const id = `bot-${base + i + 1}`, p = new Player();
      p.name = NAMES[(base + i) % NAMES.length]; p.skin = 0; p.look = JSON.stringify(sanitizeLook(PRESETS[(base + i) * 2 % PRESETS.length].look));
      Object.assign(p, { ry: 0, pitch: 0, team: '', hp: 20, alive: true, spectator: false, iron: 0, diamond: 0, emerald: 0, obsidian: 0, wool: 0, sword: 0, armor: 0, kills: 0, swing: 0, cp: 0, finished: false, finishTime: 0, score: 0, coins: 0, plot: -1, lockLeft: 0, holding: '', income: 0, gold: 0, apples: 0, tnt: 0, finals: 0, bedsBroken: 0, shield: 0, rebirths: 0, boost: 0, cloak: 0, stolenBy: '', quests: '', dex: '', stun: 0, role: '', gun: 0 });
      const sp = this.spawnFor(); p.x = sp.x; p.y = sp.y; p.z = sp.z;
      this.state.players.set(id, p); this.bodies.set(id, newBody(sp)); this.inputs.set(id, { mx: 0, mz: 0, jump: false, down: false, ry: 0, ay: 0, ap: 0 });
      this.bots.set(id, new Bot(this, id, base + i));
    }
  }
  clearBots() { this.bots.forEach((_, id) => { this.state.players.delete(id); this.bodies.delete(id); this.inputs.delete(id); }); this.bots.clear(); }
  resetToLobby() {
    this.clearBots(); this.state.orbs.clear(); this.state.winner = ''; this.state.info = '';
    this.state.players.forEach((p, id) => { Object.assign(p, { role: '', gun: 0, alive: true, spectator: false, stun: 0, score: 0 }); const a = Math.random() * 6.28; this.teleport(id, { x: 0.5 + Math.cos(a) * 3, y: this.world.meta.top + 1.5, z: 0.5 + Math.sin(a) * 3 }); });
    this.setPhase('waiting', MM.wait); this.soloT = 0;
  }

  // ---- ações ----
  eyeAim(c) { const p = this.state.players.get(c.sessionId), inp = this.inputs.get(c.sessionId); return { p, o: [p.x, p.y + EYE, p.z], f: [-Math.sin(inp.ay) * Math.cos(inp.ap), Math.sin(inp.ap), -Math.cos(inp.ay) * Math.cos(inp.ap)] }; }
  onHit(c, m) { // faca do assassino
    const a = this.state.players.get(c.sessionId); if (this.state.phase !== 'playing' || !a || !a.alive || a.role !== 'murderer' || a.stun > 0) return;
    const t = this.state.players.get(String(m?.id)); if (!t || t === a || !t.alive || t.spectator) return;
    if (!this.rate(c.sessionId, 'knife', MM.knifeCd)) return;
    const { o, f } = this.eyeAim(c), dx = t.x - o[0], dy = t.y + 0.9 - o[1], dz = t.z - o[2], d = Math.hypot(dx, dy, dz);
    if (d > MM.knifeReach || (f[0] * dx + f[1] * dy + f[2] * dz) / (d || 1) < 0.3) return;
    a.swing++; this.kill(String(m.id), c.sessionId, 'knife');
  }
  shoot(c) { // pistola de quem tem arma
    const a = this.state.players.get(c.sessionId); if (this.state.phase !== 'playing' || !a || !a.alive || a.gun < 1 || a.stun > 0 || !this.rate(c.sessionId, 'gun', MM.gunCd)) return;
    const { o, f } = this.eyeAim(c); let best = null, bt = MM.gunRange;
    const blk = raycast(this.world, o, f, MM.gunRange); if (blk) bt = blk.dist;
    this.state.players.forEach((t, id) => { if (id === c.sessionId || !t.alive || t.spectator) return; const hit = rayBox(o, f, [t.x - 0.4, t.y, t.z - 0.4], [t.x + 0.4, t.y + 1.8, t.z + 0.4], bt); if (hit !== null && hit < bt) { bt = hit; best = id; } });
    this.broadcast('shot', { from: c.sessionId, x: o[0] + f[0] * bt, y: o[1] + f[1] * bt, z: o[2] + f[2] * bt, ox: o[0], oy: o[1], oz: o[2] });
    if (!best) return;
    const t = this.state.players.get(best); this.kill(best, c.sessionId, 'gun');
    if (t.role !== 'murderer' && a.alive) { c.send('oops', {}); this.broadcast('chat', { from: '*', text: `${a.name} atirou num inocente!` }); this.kill(c.sessionId, null, 'remorso'); }
  }
  kill(id, byId, how) {
    const v = this.state.players.get(id); if (!v || !v.alive) return;
    this.anyKill = true; v.alive = false; v.spectator = true; v.hp = 0; const by = byId && this.state.players.get(byId); if (by) by.kills++;
    this.broadcast('killed', { id, name: v.name, by: by?.name || '', how, x: v.x, y: v.y, z: v.z });
    this.broadcast('chat', { from: '*', text: how === 'remorso' ? `${v.name} morreu de remorso.` : `${v.name} foi morto${v.role === 'murderer' ? ' — era o ASSASSINO!' : '.'}` });
    if (v.gun > 0 && v.role !== 'murderer') { const o = new Orb(); Object.assign(o, { x: v.x, y: v.y + 0.5, z: v.z, v: -1 }); this.state.orbs.set('g' + this.nextOrb++, o); this.broadcast('chat', { from: '*', text: 'A pistola caiu no chão! Um inocente pode pegá-la.' }); }
    v.gun = 0; this.checkWin();
  }
  checkWin() {
    if (this.state.phase !== 'playing') return;
    let mAlive = false, others = 0;
    this.state.players.forEach((p) => { if (p.role === 'murderer' && p.alive) mAlive = true; else if (p.role !== 'murderer' && p.alive) others++; });
    if (!mAlive) this.endRound('innocents'); else if (others === 0) this.endRound('murderer');
  }
  endRound(winner) {
    const names = { murderer: '', detective: '' }; this.state.players.forEach((p) => { if (p.role === 'murderer') names.murderer = p.name; if (p.role === 'detective') names.detective = p.name; });
    this.state.winner = winner;
    this.state.players.forEach((p, id) => { const win = (winner === 'murderer') === (p.role === 'murderer'); const amount = (win ? 40 : 10) + p.kills * 8 + Math.floor(p.score); this.clients.find((c) => c.sessionId === id)?.send('coins', { amount, why: win ? 'Vitória' : 'Participação' }); });
    this.broadcast('results', { winner, murderer: names.murderer, detective: names.detective });
    this.broadcast('chat', { from: '*', text: winner === 'murderer' ? `O assassino ${names.murderer} venceu!` : `Os inocentes venceram! O assassino era ${names.murderer}.` });
    this.setPhase('ended', MM.ended);
  }

  // ---- laço ----
  afterMove(id, p) {
    if (this.state.phase !== 'playing' || !p.alive || p.role === 'murderer') return;
    [...this.state.orbs.entries()].forEach(([k, o]) => {
      if (Math.hypot(p.x - o.x, p.z - o.z) > 1.3 || Math.abs(p.y + 0.9 - o.y) > 2) return;
      if (o.v < 0) { if (p.gun > 0) return; p.gun = 1; this.state.orbs.delete(k); this.clients.find((c) => c.sessionId === id)?.send('gotGun', {}); this.broadcast('chat', { from: '*', text: `${p.name} pegou a pistola!` }); }
      else { this.state.orbs.delete(k); p.score++; if (p.score >= MM.coinsForGun && p.gun === 0) { p.score = 0; p.gun = 1; this.clients.find((c) => c.sessionId === id)?.send('gotGun', {}); } }
    });
  }
  update(dt) {
    const st = this.state, n = this.humans();
    if (st.phase === 'waiting') {
      st.info = n < 2 ? `Treino solo com robôs em ${Math.max(0, Math.ceil(MM.solo - this.soloT))}s` : '';
      if (n === 0) { st.timer = MM.wait; this.soloT = 0; return; }
      if (n >= 2) { st.timer = Math.max(0, st.timer - dt); this.soloT = 0; if (st.timer === 0) this.startRound(); }
      else { this.soloT += dt; st.timer = MM.wait; if (this.soloT >= MM.solo) this.startRound(); }
      return;
    }
    if (st.phase === 'reveal') { st.timer = Math.max(0, st.timer - dt); if (st.timer === 0) { st.players.forEach((p) => { p.stun = 0; }); this.setPhase('playing', this.level.timeLimit); } return; }
    if (st.phase === 'ended') { st.timer = Math.max(0, st.timer - dt); if (st.timer === 0) this.resetToLobby(); return; }
    st.timer = Math.max(0, st.timer - dt);
    this.bots.forEach((b) => { try { b.think(dt); } catch (e) { if (!this.botErr) { this.botErr = true; console.error('erro no robô:', e); } } });
    this.coinT += dt; let coins = 0; st.orbs.forEach((o) => { if (o.v > 0) coins++; });
    if (this.coinT >= MM.coinEvery && coins < MM.maxCoins) { this.coinT = 0; const s = this.world.meta.coinSpots, sp = s[Math.floor(Math.random() * s.length)]; if (![...st.orbs.values()].some((o) => Math.hypot(o.x - sp.x, o.z - sp.z) < 1.5)) { const o = new Orb(); Object.assign(o, { x: sp.x, y: sp.y + 1.0, z: sp.z, v: 1 }); st.orbs.set('c' + this.nextOrb++, o); } }
    if (st.timer === 0) this.endRound('innocents');
    else this.checkWin();
  }
}
