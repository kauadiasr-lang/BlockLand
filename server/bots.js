// Robôs do Bedwars: preenchem os times vazios quando só há 1 jogador humano (treino solo).
// Cada robô usa os MESMOS handlers do servidor que um jogador (comprar, colocar, quebrar, bater), então segue as regras reais.
import { raycast } from '../shared/physics.js';
const EYE = 1.6, RING = 10.4; // RING: raio da rota em volta da casa (a ilha vai até 11; a casa até ~9,9 nos cantos)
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

  // A casa (13x13) é inquebrável e só tem a porta da frente (virada para o centro do mapa). Devolve um ponto intermediário quando o
  // caminho reto bateria na casa: sair pela porta, entrar pela porta ou contornar pela borda da ilha. null = pode ir reto.
  houseDetour(p, tx, tz) {
    for (const t of (this.room.meta.teams || [])) {
      const ox = Math.sign(t.cx), oz = Math.sign(t.cz);
      if (Math.hypot(p.x - t.cx, p.z - t.cz) > 12 || Math.abs(p.y - t.gen.y) > 3.5) continue;
      const rel = (x, z) => (oz !== 0 ? [(z - t.cz) * oz, x - t.cx] : [(x - t.cx) * ox, z - t.cz]);   // [para fora, lateral]
      const world = (o, q) => (oz !== 0 ? [t.cx + q, t.cz + oz * o] : [t.cx + ox * o, t.cz + q]);
      const inside = (o, q, m) => Math.abs(o) <= m && Math.abs(q) <= m;
      const [bo, bq] = rel(p.x, p.z), [to, tq] = rel(tx, tz), door = world(-7.8, (bq < 0 ? -1 : 1) * 2.4), botIn = inside(bo, bq, 6.7), tgtIn = inside(to, tq, 6.4); // a porta fica deslocada: bem na frente dela está a cama do time, com o anel de lã
      if (botIn && !tgtIn) return Math.abs(bq) < 2.2 && bo > -5.5 ? world(bo, (bq < 0 ? -1 : 1) * 2.4) : door; // dentro: sai pela porta, desviando da cama que está bem na frente
      if (!botIn && tgtIn) { if (bo < -5.6 && Math.abs(bq) >= 1.8 && Math.abs(bq) <= 3.2) return null; return this.ringWaypoint(p, t.cx, t.cz, door); } // fora: vai até a porta (ao lado da cama)
      if (!botIn && !tgtIn) { // o caminho reto cruza a casa? então contorna pela borda
        let hit = false; for (let k = 1; k <= 12; k++) { const x = p.x + (tx - p.x) * k / 12, z = p.z + (tz - p.z) * k / 12, [o, q] = rel(x, z); if (inside(o, q, 6.9)) { hit = true; break; } }
        if (hit) { const dd = Math.hypot(tx - t.cx, tz - t.cz) || 1; return this.ringWaypoint(p, t.cx, t.cz, [t.cx + (tx - t.cx) / dd * RING, t.cz + (tz - t.cz) / dd * RING]); }
      }
    }
    return null;
  }

  // blocos do escudo de lã do PRÓPRIO time: nunca quebrar
  ownShield(p) { if (!this.shieldKeys) { const mt = (this.room.meta.teams || []).find((t) => t.id === p.team); this.shieldKeys = new Set((mt?.shield || []).map(([x, y, z]) => `${x},${y},${z}`)); } return this.shieldKeys; }

  // anda até (tx,tz); quebra paredes postas, sobe degraus de 1 bloco e (se permitido) faz ponte com lã sobre o vazio
  go(p, b, inp, tx, tz, bridge, noDetour) {
    if (!noDetour) { const wp = this.houseDetour(p, tx, tz); if (wp && Math.hypot(wp[0] - p.x, wp[1] - p.z) > 1.2) { tx = wp[0]; tz = wp[1]; } } // (um desvio que aponta para onde já estou não ajuda; noDetour: migalha da trilha próxima, que o próprio robô já pisou)
    const r = this.room, w = r.world, dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    if (d < 0.6) { inp.mx = inp.mz = 0; return d; }
    let ux = dx / d, uz = dz / d; inp.jump = false;
    if (this.avoidT > 0) { this.avoidT -= 1 / 30; const a = this.avoidSign * 1.15, c = Math.cos(a), sn = Math.sin(a); [ux, uz] = [ux * c - uz * sn, ux * sn + uz * c]; }
    inp.ay = Math.atan2(-ux, -uz); inp.ap = 0; inp.ry = inp.ay;
    const fy = Math.floor(p.y + 0.01), floor = (x, z) => w.solid(x, fy - 1, z) || w.solid(x, fy - 2, z) || w.solid(x, fy - 3, z), ax = Math.abs(ux) >= Math.abs(uz), sx = Math.sign(ux), sz = Math.sign(uz);
    const cx = Math.floor(p.x + (ax ? sx * 0.9 : 0)), cz = Math.floor(p.z + (ax ? 0 : sz * 0.9));
    if (w.solid(cx, fy, cz) || w.solid(cx, fy + 1, cz)) {
      if (w.solid(cx, fy, cz) && !w.solid(cx, fy + 1, cz) && !w.solid(cx, fy + 2, cz)) inp.jump = true; // degrau
      else if (!r.placed.has(`${cx},${w.solid(cx, fy + 1, cz) ? fy + 1 : fy},${cz}`) || this.ownShield(p).has(`${cx},${w.solid(cx, fy + 1, cz) ? fy + 1 : fy},${cz}`)) { if (this.avoidT <= 0) { this.avoidT = 0.9; this.avoidSign = this.rnd() < 0.5 ? -1 : 1; } } // bloco do mapa: contorna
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

  // ---- cama inimiga: rota em volta da ilha, escavação do escudo e quebra ----
  // A cama fica FORA da casa, atrás dela, na fileira central; a casa é inquebrável. Então o robô: faz ponte até a ilha, dá a volta
  // pela borda até ao lado da cama, quebra o que estiver entre o olho e a cama (escudo de lã posto pelo time) e quebra a cama.
  // a cama fica EM FRENTE da porta, centralizada (8 e 9 blocos do centro da ilha, para o lado do centro do mapa): o ponto de ataque é ao lado do anel de lã
  bedGeom(et) { const ox = Math.sign(et.cx), oz = Math.sign(et.cz); return { ox, oz, stand: (side) => (oz !== 0 ? [et.cx + side * 3.0 + 0.5, et.cz - oz * 8.5 + 0.5] : [et.cx - ox * 8.5 + 0.5, et.cz + side * 3.0 + 0.5]) }; }
  firstHit(p, tx, ty, tz, reach = 12) { const r = this.room, eye = [p.x, p.y + EYE, p.z], dx = tx - eye[0], dy = ty - eye[1], dz = tz - eye[2], d = Math.hypot(dx, dy, dz) || 1; return { hit: raycast(r.world, eye, [dx / d, dy / d, dz / d], Math.min(reach, d + 0.5)), d }; }
  aimAt(inp, p, tx, ty, tz) { const dx = tx - p.x, dy = ty - (p.y + EYE), dz = tz - p.z; inp.ay = Math.atan2(-dx, -dz); inp.ap = Math.atan2(dy, Math.hypot(dx, dz)); inp.ry = inp.ay; }
  // rota em arco pela borda da ilha até um ponto; devolve o próximo ponto a seguir
  ringWaypoint(p, cx, cz, target) {
    const a0 = Math.atan2(p.z - cz, p.x - cx), aT = Math.atan2(target[1] - cz, target[0] - cx), r0 = Math.hypot(p.x - cx, p.z - cz); let diff = aT - a0; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    if (Math.abs(diff) < 0.4) return target;
    if (r0 < RING - 1.2) return [cx + RING * Math.cos(a0), cz + RING * Math.sin(a0)]; // perto da casa: primeiro se afasta até a borda (o arco cortaria o canto)
    const a = a0 + Math.sign(diff) * 0.4; return [cx + RING * Math.cos(a), cz + RING * Math.sin(a)];
  }
  raid(p, b, inp, et, eTs) {
    const r = this.room, [fx, fy, fz] = et.bed[0], [hx, hy, hz] = et.bed[1], dc = Math.hypot(p.x - et.cx, p.z - et.cz), g = this.bedGeom(et);
    if (this.side === undefined) this.side = 0;
    // 1) longe da ilha: ponte até a borda da ilha mais próxima de onde estou
    if (dc > 11.8 || Math.abs(p.y - et.gen.y) > 4) { const ux = (p.x - et.cx) / (dc || 1), uz = (p.z - et.cz) / (dc || 1); this.go(p, b, inp, et.cx + ux * 10.6, et.cz + uz * 10.6, true); this.digT = 0; return; }
    // 2) na ilha: escolhe o lado mais curto até a cama e dá a volta pela borda
    if (!this.side) { const lat = g.oz !== 0 ? p.x - et.cx : p.z - et.cz; this.side = lat === 0 ? (this.rnd() < 0.5 ? -1 : 1) : Math.sign(lat); }
    const S = g.stand(this.side), dS = Math.hypot(S[0] - p.x, S[1] - p.z);
    // alvo da quebra: o pedaço de cama mais fácil de enxergar
    const tgt = [[fx, fy, fz], [hx, hy, hz]].map(([x, y, z]) => ({ x, y, z, ...this.firstHit(p, x + 0.5, y + 0.3, z + 0.5) })).sort((a, c) => a.d - c.d);
    const cleared = tgt.find((q) => q.hit && q.hit.x === q.x && q.hit.y === q.y && q.hit.z === q.z && q.d <= 5);
    if (cleared) { inp.mx = inp.mz = 0; this.aimAt(inp, p, cleared.x + 0.5, cleared.y + 0.3, cleared.z + 0.5); if (this.placeT <= 0) { r.onBreak(this.fake, { x: cleared.x, y: cleared.y, z: cleared.z }); this.placeT = 0.15; } return; }
    const q0 = tgt[0], h0 = q0.hit;
    const dBed = Math.hypot(p.x - (fx + 0.5), p.z - (fz + 0.5));
    if (h0 && dBed < 8 && Math.hypot(p.x - (h0.x + 0.5), p.z - (h0.z + 0.5)) < 5.5) { // perto da cama e há algo no meio: escava (só blocos postos quebram)
      this.aimAt(inp, p, h0.x + 0.5, h0.y + 0.5, h0.z + 0.5);
      if (r.placed.has(`${h0.x},${h0.y},${h0.z}`)) {
        if (r.inReach(p, h0.x, h0.y, h0.z, 4.4)) { inp.mx = inp.mz = 0; if (this.placeT <= 0) { r.onBreak(this.fake, { x: h0.x, y: h0.y, z: h0.z }); this.placeT = 0.15; } this.digT = 0; return; }
        this.go(p, b, inp, h0.x + 0.5, h0.z + 0.5, true); return; // longe demais para quebrar: chega mais perto do escudo
      }
      this.digT = (this.digT || 0) + 1 / 30; if (this.digT > 0.6) { this.side = -this.side; this.digT = 0; } // bloco do mapa no caminho: troca de lado e segue a rota
    }
    const wp = this.ringWaypoint(p, et.cx, et.cz, S); this.go(p, b, inp, wp[0], wp[1], true);
  }

  // protege a própria cama: repõe lã do escudo que foi quebrada
  repairShield(p, b, inp, mt) {
    const r = this.room, sup = (x, y, z) => [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(([dx, dy, dz]) => r.world.solid(x + dx, y + dy, z + dz)), miss = mt.shield.filter(([x, y, z]) => r.world.get(x, y, z) === 0 && sup(x, y, z)); // só repõe onde dá para apoiar a lã
    if (!miss.length || p.wool < 1) return false;
    const g = this.bedGeom(mt);
    const cell = miss.map(([x, y, z]) => [x, y, z, Math.hypot(p.x - (x + 0.5), p.z - (z + 0.5))]).sort((a, c) => a[3] - c[3])[0];
    if (cell[3] <= 4.2 && Math.abs(p.y - cell[1]) < 3) { inp.mx = inp.mz = 0; this.aimAt(inp, p, cell[0] + 0.5, cell[1] + 0.5, cell[2] + 0.5); if (this.placeT <= 0) { r.onPlace(this.fake, { x: cell[0], y: cell[1], z: cell[2], kind: 'wool' }); this.placeT = 0.25; } return true; }
    const lat = g.oz !== 0 ? cell[0] + 0.5 - mt.cx : cell[2] + 0.5 - mt.cz, S2 = g.stand(lat < 0 ? -1 : 1), wp = this.ringWaypoint(p, mt.cx, mt.cz, S2); // vai ao ponto ao lado da cama, do lado da lã que falta
    this.go(p, b, inp, wp[0], wp[1], false);
    return true;
  }

  attack(p, id, t, inp) {
    const dx = t.x - p.x, dy = t.y + 0.9 - (p.y + EYE), dz = t.z - p.z, d = Math.hypot(dx, dy, dz);
    inp.ay = Math.atan2(-dx, -dz); inp.ap = Math.atan2(dy, Math.hypot(dx, dz)); inp.ry = inp.ay;
    if (d < 3.7 && this.hitT <= 0) { this.hitT = 0.6 + this.rnd() * 0.3; if (this.rnd() < 0.8) this.room.onHit(this.fake, { id }); }
    return d;
  }

  to(m) { this.mode = m; this.modeT = 0; this.side = 0; this.digT = 0; }
  think(dt) {
    const r = this.room, p = r.state.players.get(this.id), b = r.bodies.get(this.id), inp = r.inputs.get(this.id);
    if (!p || !b || !inp) return;
    if (!p.alive || p.spectator) { inp.mx = inp.mz = 0; inp.jump = false; this.mode = 'farm'; this.target = null; return; }
    this.buyT -= dt; this.hitT -= dt; this.placeT -= dt; this.modeT += dt;
    const mt = r.meta.teams.find((t) => t.id === p.team), ts = r.state.teams.get(p.team); if (!mt) return;
    if (this.buyT <= 0) { this.buyT = 0.8; this.shop(p, ts); if (p.hp < 10 && p.apples > 0) r.onEat(this.fake); }

    // decisão de modo
    const bedPos = { x: mt.bed[0][0] + 0.5, z: mt.bed[0][2] + 0.5 }, threat = this.enemies(p, mt.gen, 13)[0] || this.enemies(p, bedPos, 10)[0], close = this.enemies(p, p, 5.5)[0]; // a cama fica fora da casa: vigia também em volta dela
    const ready = p.sword >= 1 && p.wool >= 32 && r.elapsed >= this.raidAt; // lã para a ida E para a volta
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
      else { const d = this.attack(p, this.target, t, inp); if (d > 1.7) this.go(p, b, inp, t.x, t.z, p.wool >= 12); else inp.mx = inp.mz = 0; if (d < 3 && this.rnd() < 0.02) inp.jump = true; } // com lã de sobra (12+) faz ponte até o inimigo: antes os dois se encaravam do outro lado do vazio
    } else if (this.mode === 'raid') {
      const et = r.meta.teams.find((t) => t.id === this.target), eTs = r.state.teams.get(this.target);
      if (!et || !eTs || this.modeT > 90 || p.wool < 10 && Math.hypot(p.x - et.cx, p.z - et.cz) > 12) this.to('farm'); // volta se a lã chega ao mínimo para o retorno
      else if (!eTs.bed) this.to('farm');
      else this.raid(p, b, inp, et, eTs);
    } else if (this.mode === 'hunt') { // sem camas para quebrar: caça o jogador inimigo mais próximo, fazendo ponte
      const t = r.state.players.get(this.target);
      if (!t || !t.alive || t.spectator || this.modeT > 80) this.to('farm');
      else { const d = this.attack(p, this.target, t, inp); if (d > 1.7) this.go(p, b, inp, t.x, t.z, true); else inp.mx = inp.mz = 0; }
    } else if (this.mode === 'loot') {
      const g = this.target; if (!g || this.modeT > 60) this.to('farm');
      else { const d = Math.hypot(g.x - p.x, g.z - p.z); this.go(p, b, inp, g.x + (d > 6 ? 0 : 1.5), g.z, true); if (d < 4 && this.modeT > 28) this.to('farm'); }
    } else if (ts?.bed && p.wool >= 4 && this.modeT > 2 && this.repairShield(p, b, inp, mt)) { // repõe a lã do escudo da própria cama
    } else { // farm: volta pelo mesmo caminho (migalhas) até o gerador do time, fica nele (ferro/ouro) e compra
      const dh = Math.hypot(p.x - mt.gen.x, p.z - mt.gen.z);
      if (dh > 4 && this.trail.length) { const tp = this.trail[this.trail.length - 1]; if (Math.hypot(tp[0] - p.x, tp[1] - p.z) < 0.9) this.trail.pop(); this.go(p, b, inp, tp[0], tp[1], p.wool > 0, Math.hypot(tp[0] - p.x, tp[1] - p.z) < 2.6); } // migalha perto: segue reto (sem desvio, que fazia o robô oscilar)
      else { this.go(p, b, inp, mt.gen.x, mt.gen.z, dh > 4 && p.wool > 0); if (dh < 1.2) { inp.mx = inp.mz = 0; } }
      if (dh > 14 && p.wool < 4 && this.modeT > 25) this.stranded = (this.stranded || 0) + 1 / 30; else this.stranded = 0; // sem lã e longe de casa: não tem como voltar
    }
    // migalhas do caminho (só fora de casa)
    if (Math.hypot(p.x - mt.gen.x, p.z - mt.gen.z) < 4.5) this.trail.length = 0;
    else if (b.onGround && (!this.trail.length || Math.hypot(this.trail[this.trail.length - 1][0] - p.x, this.trail[this.trail.length - 1][1] - p.z) > 1.3) && this.mode !== 'farm') { this.trail.push([p.x, p.z]); if (this.trail.length > 400) this.trail.shift(); }
    this.last = [p.x, p.z];
  }
}
