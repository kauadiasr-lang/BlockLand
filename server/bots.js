// Robôs do Bedwars: preenchem os times vazios quando só há 1 jogador humano (treino solo).
// Cada robô usa os MESMOS handlers do servidor que um jogador (comprar, colocar, quebrar, bater), então segue as regras reais.
const EYE = 1.6;
const mulberry = (a) => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const BOT_NAMES = ['Robô Beto', 'Robô Lia', 'Robô Zeca', 'Robô Nina', 'Robô Tito'];

export class Brain {
  constructor(room, id, idx) {
    this.rnd = mulberry((Number(process.env.BOT_SEED) || (Date.now() & 0xffff)) * 31 + idx); this.room = room; this.id = id; this.idx = idx; this.fake = { sessionId: id, send() {} };
    this.mode = 'farm'; this.buyT = 0.5 + idx * 0.3; this.hitT = 0; this.placeT = 0; this.cycle = idx; this.raidAt = 150 + idx * 40 + this.rnd() * 30;
    this.target = null; this.modeT = 0; this.stuck = 0; this.last = null; this.trail = []; this.avoidT = 0; this.avoidSign = 1;
  }

  shop(p, ts) {
    const r = this.room, buy = (it) => { r.onBuy(this.fake, { item: it }); return true; };
    if (!r.nearShop(p)) return;
    if (p.sword === 0 && p.iron >= 10) return buy('stone_sword');
    if (p.armor === 0 && p.iron >= 24) return buy('chain_armor');
    if (p.sword === 1 && p.gold >= 7) return buy('iron_sword');
    if (p.armor === 1 && p.gold >= 12) return buy('iron_armor');
    if (p.sword === 2 && p.emerald >= 4) return buy('diamond_sword');
    if (p.armor === 2 && p.emerald >= 6) return buy('diamond_armor');
    if (p.apples < 2 && p.gold >= 3) return buy('apple');
    if (p.wool < 64 && p.iron >= 4) return buy('wool');
    if (ts) for (const [id, max, costs] of [['sharp', 2, [4, 8]], ['prot', 3, [3, 6, 10]], ['forge', 3, [4, 8, 12]]]) { const lvl = ts[id]; if (lvl < max && p.diamond >= costs[lvl]) { r.onUpgrade(this.fake, { id }); return; } }
  }

  enemies(p, from, radius) {
    const out = []; this.room.state.players.forEach((q, id) => { if (q.team !== p.team && q.alive && !q.spectator && Math.hypot(q.x - from.x, q.z - from.z) <= radius && Math.abs(q.y - from.y) < 6) out.push([id, q, Math.hypot(q.x - p.x, q.z - p.z)]); });
    return out.sort((a, b) => a[2] - b[2]);
  }

  // anda até (tx,tz); quebra paredes postas, sobe degraus de 1 bloco e (se permitido) faz ponte com lã sobre o vazio
  go(p, b, inp, tx, tz, bridge) {
    const r = this.room, w = r.world, dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    if (d < 0.6) { inp.mx = inp.mz = 0; return d; }
    let ux = dx / d, uz = dz / d; inp.jump = false;
    if (this.avoidT > 0) { this.avoidT -= 1 / 30; const a = this.avoidSign * 1.15, c = Math.cos(a), sn = Math.sin(a); [ux, uz] = [ux * c - uz * sn, ux * sn + uz * c]; }
    inp.ay = Math.atan2(-ux, -uz); inp.ap = 0; inp.ry = inp.ay;
    const fy = Math.floor(p.y + 0.01), floor = (x, z) => w.solid(x, fy - 1, z) || w.solid(x, fy - 2, z) || w.solid(x, fy - 3, z), ax = Math.abs(ux) >= Math.abs(uz), sx = Math.sign(ux), sz = Math.sign(uz);
    const cx = Math.floor(p.x + (ax ? sx * 0.9 : 0)), cz = Math.floor(p.z + (ax ? 0 : sz * 0.9));
    if (w.solid(cx, fy, cz) || w.solid(cx, fy + 1, cz)) {
      if (w.solid(cx, fy, cz) && !w.solid(cx, fy + 1, cz) && !w.solid(cx, fy + 2, cz)) inp.jump = true; // degrau
      else if (!r.placed.has(`${cx},${w.solid(cx, fy + 1, cz) ? fy + 1 : fy},${cz}`)) { if (this.avoidT <= 0) { this.avoidT = 0.9; this.avoidSign = this.rnd() < 0.5 ? -1 : 1; } } // bloco do mapa: contorna
      else if (this.placeT <= 0) { for (const yy of [fy + 1, fy]) if (w.solid(cx, yy, cz)) { r.onBreak(this.fake, { x: cx, y: yy, z: cz }); break; } this.placeT = 0.16; inp.mx = inp.mz = 0; return d; }
    } else if (!floor(cx, cz) && !floor(Math.floor(p.x + ux * 0.5), Math.floor(p.z + uz * 0.5))) {
      if (bridge && p.wool > 0 && this.placeT <= 0) { r.onPlace(this.fake, { x: cx, y: fy - 1, z: cz, kind: 'wool' }); this.placeT = 0.2; }
      inp.mx = inp.mz = 0; return d; // sem chão à frente: espera a ponte aparecer (ou não cai no vazio)
    }
    if (bridge && !floor(Math.floor(p.x + ux * 0.7), Math.floor(p.z + uz * 0.7))) { // sobre a ponte: anda em linha reta pelo eixo dominante
      inp.mx = ax ? sx : (Math.floor(p.x) + 0.5 - p.x) * 2; inp.mz = ax ? (Math.floor(p.z) + 0.5 - p.z) * 2 : sz;
    } else { inp.mx = ux; inp.mz = uz; }
    // destravar
    if (this.last && Math.hypot(this.last[0] - p.x, this.last[1] - p.z) < 0.04 && (inp.mx || inp.mz)) { this.stuck += 1; if (this.stuck > 40) { inp.jump = true; if (this.stuck > 70) this.stuck = 0; } } else this.stuck = 0;
    return d;
  }

  attack(p, id, t, inp) {
    const dx = t.x - p.x, dy = t.y + 0.9 - (p.y + EYE), dz = t.z - p.z, d = Math.hypot(dx, dy, dz);
    inp.ay = Math.atan2(-dx, -dz); inp.ap = Math.atan2(dy, Math.hypot(dx, dz)); inp.ry = inp.ay;
    if (d < 3.7 && this.hitT <= 0) { this.hitT = 0.6 + this.rnd() * 0.3; if (this.rnd() < 0.8) this.room.onHit(this.fake, { id }); }
    return d;
  }

  to(m) { this.mode = m; this.modeT = 0; }
  think(dt) {
    const r = this.room, p = r.state.players.get(this.id), b = r.bodies.get(this.id), inp = r.inputs.get(this.id);
    if (!p || !b || !inp) return;
    if (!p.alive || p.spectator) { inp.mx = inp.mz = 0; inp.jump = false; this.mode = 'farm'; this.target = null; return; }
    this.buyT -= dt; this.hitT -= dt; this.placeT -= dt; this.modeT += dt;
    const mt = r.meta.teams.find((t) => t.id === p.team), ts = r.state.teams.get(p.team); if (!mt) return;
    if (this.buyT <= 0) { this.buyT = 0.8; this.shop(p, ts); if (p.hp < 10 && p.apples > 0) r.onEat(this.fake); }

    // decisão de modo
    const threat = this.enemies(p, mt.gen, 11)[0], close = this.enemies(p, p, 5.5)[0];
    const ready = p.sword >= 1 && p.wool >= 24 && r.elapsed >= this.raidAt;
    if (p.hp < 7 && this.mode !== 'farm') this.to('farm');
    if (threat && this.mode !== 'fight') { this.to('fight'); this.target = threat[0]; }
    else if (close && this.mode !== 'fight') { this.to('fight'); this.target = close[0]; }
    else if (this.mode === 'farm' && ready && this.modeT > 6) {
      this.cycle++;
      const alive = [...r.startedTeams].filter((id) => id !== p.team && r.state.teams.get(id)?.alive > 0);
      if (this.cycle % 2 === 0 || !alive.length) { const g = r.meta.diamondGens.slice().sort((a, c) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(c.x - p.x, c.z - p.z))[Math.floor(this.rnd() * 2)]; this.mode = 'loot'; this.target = g; }
      else {
        const withBed = alive.filter((id) => r.state.teams.get(id)?.bed);
        if (!withBed.length) { const hs = this.enemies(p, p, 200)[0]; if (hs) { this.mode = 'hunt'; this.target = hs[0]; } }
        else { const human = withBed.find((id) => [...r.state.players.entries()].some(([pid, q]) => q.team === id && !r.brains.has(pid))); const pick = human && this.rnd() < 0.5 ? human : withBed[Math.floor(this.rnd() * withBed.length)]; this.mode = 'raid'; this.target = pick; }
      }
      this.modeT = 0;
    }

    // oportunista: se uma cama inimiga estiver ao alcance, quebra (mesmo no meio de uma luta)
    for (const tm of r.meta.teams) { if (tm.id === p.team || !r.state.teams.get(tm.id)?.bed) continue; const [bx, by, bz] = tm.bed[0]; if (r.inReach(p, bx, by, bz, 5.2) && r.world.get(bx, by, bz) !== 0) { r.onBreak(this.fake, { x: bx, y: by, z: bz }); break; } }

    if (this.mode === 'fight') {
      const t = r.state.players.get(this.target);
      if (!t || !t.alive || t.spectator || Math.hypot(t.x - p.x, t.z - p.z) > 16 || this.modeT > 20) this.to('farm');
      else { const d = this.attack(p, this.target, t, inp); if (d > 1.7) this.go(p, b, inp, t.x, t.z, false); else inp.mx = inp.mz = 0; if (d < 3 && this.rnd() < 0.02) inp.jump = true; }
    } else if (this.mode === 'raid') {
      const et = r.meta.teams.find((t) => t.id === this.target), eTs = r.state.teams.get(this.target);
      if (!et || !eTs || this.modeT > 90 || p.wool < 4 && Math.hypot(p.x - et.gen.x, p.z - et.gen.z) > 12) this.to('farm');
      else {
        const [bx, by, bz] = et.bed[0];
        if (eTs.bed && r.inReach(p, bx, by, bz, 5.2) && r.world.get(bx, by, bz) !== 0) { inp.mx = inp.mz = 0; inp.ay = Math.atan2(-(bx + 0.5 - p.x), -(bz + 0.5 - p.z)); r.onBreak(this.fake, { x: bx, y: by, z: bz }); if (!eTs.bed) this.to('farm'); }
        else if (!eTs.bed) this.to('farm');
        else this.go(p, b, inp, bx + 0.5, bz + 0.5, true);
      }
    } else if (this.mode === 'hunt') { // sem camas para quebrar: caça o jogador inimigo mais próximo, fazendo ponte
      const t = r.state.players.get(this.target);
      if (!t || !t.alive || t.spectator || this.modeT > 80) this.to('farm');
      else { const d = this.attack(p, this.target, t, inp); if (d > 1.7) this.go(p, b, inp, t.x, t.z, true); else inp.mx = inp.mz = 0; }
    } else if (this.mode === 'loot') {
      const g = this.target; if (!g || this.modeT > 60) this.to('farm');
      else { const d = Math.hypot(g.x - p.x, g.z - p.z); this.go(p, b, inp, g.x + (d > 6 ? 0 : 1.5), g.z, true); if (d < 4 && this.modeT > 28) this.to('farm'); }
    } else { // farm: volta pelo mesmo caminho (migalhas) até o gerador do time, fica nele (ferro/ouro) e compra
      const dh = Math.hypot(p.x - mt.gen.x, p.z - mt.gen.z);
      if (dh > 4 && this.trail.length) { const tp = this.trail[this.trail.length - 1]; if (Math.hypot(tp[0] - p.x, tp[1] - p.z) < 0.9) this.trail.pop(); this.go(p, b, inp, tp[0], tp[1], false); }
      else { this.go(p, b, inp, mt.gen.x, mt.gen.z, dh > 4 && p.wool > 0); if (dh < 1.2) { inp.mx = inp.mz = 0; } }
    }
    // migalhas do caminho (só fora de casa)
    if (Math.hypot(p.x - mt.gen.x, p.z - mt.gen.z) < 4.5) this.trail.length = 0;
    else if (b.onGround && (!this.trail.length || Math.hypot(this.trail[this.trail.length - 1][0] - p.x, this.trail[this.trail.length - 1][1] - p.z) > 1.3) && this.mode !== 'farm') { this.trail.push([p.x, p.z]); if (this.trail.length > 400) this.trail.shift(); }
    this.last = [p.x, p.z];
  }
}
