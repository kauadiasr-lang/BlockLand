// One Block: mobs no servidor. Física compartilhada (a mesma dos jogadores), IA simples por tipo, nascimento por luz e hora do dia, combate e drops.
//  - Vaca: passeia, foge quando machucada.            - Ovelha: passeia e come grama (a grama vira terra e ela se cura).
//  - Galinha: ágil, cai devagar e bota ovos.           - Zumbi: persegue e bate; pega fogo ao sol.
//  - Estourão: persegue em silêncio, acende o pavio perto de você e EXPLODE (fura o chão e machuca).
import { Mob as MobSchema } from './rooms.js';
import { advance, newBody, MOVE } from '../shared/physics.js';
import { B } from '../shared/blocks.js';
import { MOBS, MOB, ST, POD, ZOMBIE, MOB_CAPS, SPAWN } from '../shared/mobs.js';
import { IT, MOB_LIGHT_MAX_SPAWN, PASSIVE_MIN_LIGHT, skyLevel, attackDamage, isNight } from '../shared/survival.js';
import { OB_TOP } from '../shared/oneblock.js';

const rnd = Math.random, between = (a, b) => a + rnd() * (b - a), angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const wpick = (list, w) => { const t = list.reduce((s, e) => s + w(e), 0); let r = rnd() * t; for (const e of list) { if ((r -= w(e)) < 0) return e; } return list[0]; };

export class MobManager {
  constructor(room) { this.room = room; this.list = new Map(); this.n = 1; this.spawnT = 0; this.grassT = 99; this.grass = 0; this.hitCd = new Map(); this.autoSpawn = true; } // autoSpawn=false: só nascem mobs chamados à mão (testes)
  get world() { return this.room.world; }
  count(hostile) { let n = 0; for (const m of this.list.values()) if (m.def.hostile === hostile) n++; return n; }

  spawn(type, x, y, z) {
    const def = MOBS[type], key = 'm' + this.n++, sch = new MobSchema(); Object.assign(sch, { type, x, y, z, ry: rnd() * 6.28, hp: def.hp, st: 0, sw: 0 }); this.room.state.mobs.set(key, sch);
    const body = newBody({ x, y, z }); body.spd = def.speed / MOVE.maxSpeed;
    const m = { key, type, def, sch, body, hp: def.hp, ry: sch.ry, mode: 'idle', t: between(0.5, 3), tx: x, tz: z, fleeT: 0, fx: 0, fz: 0, hurtT: 0, cd: 0, fuse: 0, eatT: 0, eggT: between(40, 110), burnT: 0, burnTick: 0, age: 0 };
    this.list.set(key, m); return m;
  }
  remove(m) { this.room.state.mobs.delete(m.key); this.list.delete(m.key); }

  // ---------------- IA ----------------
  alivePlayers() { const out = []; this.room.state.players.forEach((p, sid) => { if (p.alive && !p.spectator) out.push([sid, p]); }); return out; }
  nearest(players, b, maxD) { let best = null; for (const [sid, p] of players) { const d = Math.hypot(p.x - b.x, p.z - b.z); if (d < maxD && Math.abs(p.y - b.y) < 9 && (!best || d < best.d)) best = { sid, p, d }; } return best; }
  floorAt(x, y, z) { const w = this.world; return w.solid(Math.floor(x), Math.floor(y) - 1, Math.floor(z)) || w.solid(Math.floor(x), Math.floor(y) - 2, Math.floor(z)); }
  think(m, dt, players) { if (m.still) { m.mode = "idle"; m.dirx = 0; m.dirz = 0; }
    const w = this.world, b = m.body, def = m.def; m.age += dt; m.cd = Math.max(0, m.cd - dt); m.hurtT = Math.max(0, m.hurtT - dt);
    let mx = 0, mz = 0, speed = 1, st = 0;
    const near = def.hostile ? this.nearest(players, b, m.type === MOB.ZOMBIE ? ZOMBIE.sight : 16) : null;
    if (m.type === MOB.ZOMBIE) {
      if (near) { const dx = near.p.x - b.x, dz = near.p.z - b.z, d = near.d || 1; mx = dx / d; mz = dz / d; if (d < ZOMBIE.reach && Math.abs(near.p.y - b.y) < 1.9) { mx = mz = 0; if (m.cd <= 0) { m.cd = ZOMBIE.cooldown; this.room.damage(near.sid, def.dmg, (dx / d) * 6, (dz / d) * 6); } } }
      else { this.wander(m, dt, 0.5); mx = m.wx || 0; mz = m.wz || 0; }
      // pega fogo ao sol (de dia, com o céu aberto em cima)
      if (skyLevel(this.room.state.tod) >= 12 && this.room.lm.exposed(Math.floor(b.x), Math.floor(b.y) + 1, Math.floor(b.z))) { m.burnT += dt; st |= ST.BURN; m.burnTick += dt; if (m.burnTick >= ZOMBIE.burnEvery) { m.burnTick = 0; m.hp -= ZOMBIE.burn; if (m.hp <= 0) { this.die(m, null); return; } } } else m.burnT = 0;
    } else if (m.type === MOB.POD) {
      if (m.fuse > 0 || (near && near.d < POD.trigger)) {
        if (near && near.d < POD.cancel) { m.fuse += dt; st |= ST.FUSE; if (m.fuse >= POD.fuse) { this.explode(m); return; } } else m.fuse = Math.max(0, m.fuse - dt * 2); // longe demais: o pavio apaga
      } else if (near) { const dx = near.p.x - b.x, dz = near.p.z - b.z, d = near.d || 1; mx = dx / d; mz = dz / d; } else { this.wander(m, dt, 0.5); mx = m.wx || 0; mz = m.wz || 0; }
      if (m.fuse > 0) st |= ST.FUSE;
      if (m.age > 25 && skyLevel(this.room.state.tod) >= 12 && !this.nearest(players, b, 12)) { this.remove(m); return; } // de dia, sem ninguém por perto, some
    } else { // passivos
      if (m.fleeT > 0) { m.fleeT -= dt; const dx = b.x - m.fx, dz = b.z - m.fz, d = Math.hypot(dx, dz) || 1; mx = dx / d; mz = dz / d; speed = 1.8; }
      else if (m.eatT > 0) { m.eatT -= dt; st |= ST.EAT; if (m.eatT <= 0) this.finishEating(m); }
      else { this.wander(m, dt, 1); mx = m.wx || 0; mz = m.wz || 0; if (m.type === MOB.SHEEP && m.mode === 'idle' && this.world.get(Math.floor(b.x), Math.floor(b.y) - 1, Math.floor(b.z)) === B.GRASS && rnd() < dt * 0.1) { m.eatT = 2.2; m.mode = 'eat'; } }
      if (m.type === MOB.CHICKEN) { m.eggT -= dt; if (m.eggT <= 0) { m.eggT = between(60, 140); this.room.dropPile(b.x, b.y + 0.3, b.z, [[IT.EGG, 1]], 'drop'); } }
    }
    // anda: evita cair da ilha (passivos e ao vagar), pula degraus de 1 bloco
    const len = Math.hypot(mx, mz); let jump = false;
    if (len > 0.01) {
      mx /= len; mz /= len; const ax = b.x + mx * 0.65, az = b.z + mz * 0.65;
      if (!def.hostile || !near) { if (!this.floorAt(ax + mx * 0.3, b.y, az + mz * 0.3)) { mx = mz = 0; m.mode = 'idle'; m.t = between(1, 3); m.wx = m.wz = 0; } } // não anda para o vazio
      if (w.solid(Math.floor(ax), Math.floor(b.y + 0.05), Math.floor(az)) && !w.solid(Math.floor(ax), Math.floor(b.y + 1.05), Math.floor(az)) && !w.solid(Math.floor(b.x), Math.floor(b.y + 2.05), Math.floor(b.z))) jump = true;
    }
    if (mx || mz) { st |= ST.MOVING; const want = Math.atan2(-mx, -mz); m.ry += angDiff(m.ry, want) * Math.min(1, dt * 9); }
    else if (near && def.hostile) m.ry += angDiff(m.ry, Math.atan2(-(near.p.x - b.x), -(near.p.z - b.z))) * Math.min(1, dt * 9); // parado, mas olhando para o alvo
    b.spd = (def.speed / MOVE.maxSpeed) * speed;
    if ((mx || mz) && b.onGround && !this.groundAhead(b, mx, mz)) { mx = mz = 0; st &= ~ST.MOVING; if (m.mode === 'walk') { m.mode = 'idle'; m.t = between(1, 3); m.wx = m.wz = 0; } } // não caminha para fora da ilha
    advance(b, { mx, mz, jump }, dt, w, []);
    if (m.type === MOB.CHICKEN && b.vy < -2.4) b.vy = -2.4;                        // galinha cai devagar (bate as asas)
    if (b.y < w.meta.killY) { this.remove(m); return; }
    if (m.hurtT > 0) st |= ST.HURT;
    const s = m.sch; s.x = b.x; s.y = b.y; s.z = b.z; s.ry = m.ry; s.hp = m.hp; s.st = st; s.sw = Math.min(1, m.fuse / POD.fuse);
  }
  // há chão (até 2 blocos abaixo) um passo à frente? senão o mob para na beirada em vez de cair no vazio
  groundAhead(b, mx, mz) { const n = Math.hypot(mx, mz) || 1, x = Math.floor(b.x + (mx / n) * 0.7), z = Math.floor(b.z + (mz / n) * 0.7), y = Math.floor(b.y); return this.world.solid(x, y - 1, z) || this.world.solid(x, y - 2, z) || this.world.solid(x, y, z); }
  // passivos: ficam parados um tempo e depois caminham até um ponto perto
  wander(m, dt, slow) {
    const b = m.body; m.t -= dt;
    if (m.mode === 'walk') { const dx = m.tx - b.x, dz = m.tz - b.z, d = Math.hypot(dx, dz); if (d < 0.5 || m.t <= 0) { m.mode = 'idle'; m.t = between(2, 6); m.wx = m.wz = 0; } else { m.wx = (dx / d) * slow; m.wz = (dz / d) * slow; } }
    else if (m.mode === 'idle' && m.t <= 0) { const a = rnd() * 6.283, r = between(2.5, 7); m.tx = b.x + Math.cos(a) * r; m.tz = b.z + Math.sin(a) * r; m.mode = 'walk'; m.t = 4.5; }
    else if (m.mode === 'eat') { m.wx = m.wz = 0; if (m.eatT <= 0) { m.mode = 'idle'; m.t = between(2, 5); } }
    else { m.wx = m.wz = 0; }
  }
  finishEating(m) { const b = m.body, x = Math.floor(b.x), y = Math.floor(b.y) - 1, z = Math.floor(b.z); if (this.world.get(x, y, z) === B.GRASS) this.room.setBlock(x, y, z, B.DIRT); m.hp = Math.min(m.def.hp, m.hp + 2); m.mode = 'idle'; m.t = between(2, 5); } // a grama vira terra e a ovelha se cura

  // ---------------- combate ----------------
  hit(sid, p, key) {
    const m = this.list.get(key), now = Date.now(); if (!m || !p.alive || now < (this.hitCd.get(sid) || 0)) return; this.hitCd.set(sid, now + 420);
    const b = m.body, dx = b.x - p.x, dz = b.z - p.z, dy = b.y + 0.9 - (p.y + 1.6), d = Math.hypot(dx, dy, dz); if (d > 4.4) return;
    const dmg = attackDamage(this.room.selId(sid)); m.hp -= dmg; m.hurtT = 0.35; const h = Math.hypot(dx, dz) || 1; b.kx = (dx / h) * 8; b.kz = (dz / h) * 8; b.vy = 4.2; b.onGround = false;
    if (!m.def.hostile) { m.fleeT = 3.5; m.fx = p.x; m.fz = p.z; m.eatT = 0; }
    this.room.broadcast('mobHit', { id: key, dmg });
    if (m.hp <= 0) this.die(m, sid);
  }
  die(m, killer) {
    const b = m.body, items = [];
    for (const [it, a, c] of m.def.drops) { const n = a + Math.floor(rnd() * (c - a + 1)); if (n > 0) items.push([it, n]); }
    if (killer !== null) for (const [it, ch] of m.def.rare || []) if (rnd() < ch) items.push([it, 1]);
    this.room.broadcast('mobDie', { x: b.x, y: b.y, z: b.z, type: m.type });
    if (items.length) this.room.dropPile(b.x, b.y + 0.3, b.z, items, 'drop');
    this.remove(m);
  }
  explode(m) {
    const r = this.room, w = this.world, b = m.body, cx = b.x, cy = b.y + 0.6, cz = b.z, R = POD.radius, bl = w.meta.block;
    r.broadcast('boom', { x: cx, y: cy, z: cz });
    r.state.players.forEach((p, sid) => { if (!p.alive) return; const d = Math.hypot(p.x - cx, p.y + 0.9 - cy, p.z - cz); if (d < R + 1.6) { const k = d || 1; r.damage(sid, Math.max(1, Math.round(POD.maxDmg * (1 - d / (R + 1.6)))), ((p.x - cx) / k) * 10, ((p.z - cz) / k) * 10); } });
    const R2 = Math.ceil(R), broke = [];
    for (let dx = -R2; dx <= R2; dx++) for (let dy = -R2; dy <= R2; dy++) for (let dz = -R2; dz <= R2; dz++) {
      const x = Math.floor(cx) + dx, y = Math.floor(cy) + dy, z = Math.floor(cz) + dz, id = w.get(x, y, z); if (id === B.AIR || (x === bl.x && y === bl.y && z === bl.z)) continue;
      if (Math.hypot(dx + 0.5 - (cx % 1), dy + 0.5 - (cy % 1), dz + 0.5 - (cz % 1)) <= R * (0.7 + rnd() * 0.4)) { r.setBlock(x, y, z, B.AIR); broke.push([x, y, z]); }
    }
    for (const [x, y, z] of broke) r.settle(x, y + 1, z);
    for (const o of this.list.values()) { if (o === m) continue; const d = Math.hypot(o.body.x - cx, o.body.z - cz); if (d < R + 1.2) { o.hp -= 8; o.hurtT = 0.35; if (o.hp <= 0) this.die(o, null); } }
    this.remove(m);
  }

  // ---------------- nascimento: animais de dia na grama com luz; monstros no escuro (noite ou sem luz) ----------------
  countGrass() { const w = this.world; let n = 0; for (let x = -26; x <= 26; x++) for (let z = -26; z <= 26; z++) for (let y = OB_TOP - 3; y <= OB_TOP + 8; y++) if (w.get(x, y, z) === B.GRASS && w.get(x, y + 1, z) === B.AIR) n++; this.grass = n; }
  trySpawn() {
    const r = this.room, w = this.world, players = this.alivePlayers(); if (!players.length || this.list.size >= MOB_CAPS.total) return null;
    const night = isNight(r.state.tod), sky = skyLevel(r.state.tod), passive = this.count(false), hostile = this.count(true);
    const passiveCap = Math.min(MOB_CAPS.passiveMax, 1 + Math.floor(this.grass / 9)), hostileCap = Math.min(8, MOB_CAPS.hostileBase + 2 * players.length);
    const [, pl] = players[Math.floor(rnd() * players.length)];
    for (let k = 0; k < 10; k++) {
      const x = Math.floor(pl.x + (rnd() - 0.5) * 2 * SPAWN.maxDist), z = Math.floor(pl.z + (rnd() - 0.5) * 2 * SPAWN.maxDist); if (Math.abs(x) > 26 || Math.abs(z) > 26) continue;
      let y = OB_TOP + 10; while (y > OB_TOP - 4 && !w.solid(x, y, z)) y--; if (y <= OB_TOP - 4 || w.get(x, y + 1, z) !== B.AIR || w.get(x, y + 2, z) !== B.AIR) continue;
      const near = this.nearest(players, { x: x + 0.5, y, z: z + 0.5 }, 999), dist = near ? near.d : 99, light = r.lm.at(x, y + 1, z, sky), top = w.get(x, y, z);
      if (!night && passive < passiveCap && top === B.GRASS && light >= PASSIVE_MIN_LIGHT && dist >= SPAWN.passiveMinDist && rnd() < 0.7) {
        const def = wpick(MOBS.filter((d) => !d.hostile), (d) => d.weight); return this.spawn(def.id, x + 0.5, y + 1, z + 0.5);
      }
      if (hostile < hostileCap && light <= MOB_LIGHT_MAX_SPAWN && dist >= SPAWN.minDist && rnd() < (night ? 0.75 : 0.12)) {
        const def = wpick(MOBS.filter((d) => d.hostile), (d) => d.weight); return this.spawn(def.id, x + 0.5, y + 1, z + 0.5);
      }
    }
    return null;
  }

  // tira do mundo quem ficou longe de todos (para sobrar espaço no limite) e monstros que sobraram de dia
  cull(players) {
    if (!players.length) return;
    for (const m of [...this.list.values()]) {
      const d = Math.min(...players.map(([, q]) => Math.hypot(q.x - m.body.x, q.z - m.body.z)));
      if (d > (m.def.hostile ? 40 : 70) || (m.def.hostile && !isNight(this.room.state.tod) && m.age > 12 && d > 22)) this.remove(m);
    }
  }
  update(dt) {
    const players = this.alivePlayers(); for (const m of [...this.list.values()]) this.think(m, dt, players);
    this.cullT = (this.cullT || 0) + dt; if (this.cullT >= 2) { this.cullT = 0; this.cull(players); }
    this.grassT += dt; if (this.grassT > 5) { this.grassT = 0; this.countGrass(); }
    this.spawnT += dt; if (this.spawnT >= SPAWN.every) { this.spawnT = 0; if (this.autoSpawn) this.trySpawn(); }
  }
}
