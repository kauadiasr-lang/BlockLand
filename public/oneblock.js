import * as THREE from 'three';
import { OB_PHASES, OB_TOP, PICKS, SPECIALS, FRENZY, BOSS_COLOR } from '/shared/oneblock.js';
import { PETS } from '/shared/pets.js';
import { makePet } from './petmodels.js';
import { labelSprite } from './avatar.js';
import { sfx } from './sfx.js';

const esc = (s) => String(s).replace(/</g, '&lt;');
const phaseIdx = (name) => Math.max(0, OB_PHASES.findIndex((p) => p.name === name));

// Cliente do modo One Block: aura dos blocos especiais e do chefe, barra de vida, picareta, frenesi, céu por fase e animais passeando na ilha.
export function createOneBlock(ctx) {
  const { G, $, toast, banner, burst } = ctx;
  const S = { aura: null, pops: [], animals: [], cur: null, skyOn: false, acc: 0, lastSky: 0 };

  function reset() {
    S.aura = null; S.pops = []; S.animals = []; S.cur = null; S.acc = 0;
    $('obBoss')?.classList.add('hidden'); $('obFrenzy')?.classList.add('hidden');
    if (S.skyOn) { S.skyOn = false; G.paintSky(G.skyDefault.top, G.skyDefault.horizon, G.skyDefault.fog); } // sai do modo: o céu volta ao normal
  }

  // aura em volta do bloco mágico: anel + feixe de luz + rótulo (dourado, surpresa, frenesi ou chefe)
  function buildDecor(meta, group) {
    const bl = meta.block, cx = bl.x + 0.5, cy = bl.y + 0.5, cz = bl.z + 0.5;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.07, 8, 36), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.85 })); ring.rotation.x = Math.PI / 2; ring.position.set(cx, cy, cz); ring.visible = false; group.add(ring);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 12, 16, 1, true), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide })); beam.position.set(cx, cy + 5, cz); beam.visible = false; group.add(beam);
    const cage = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.45, 1.45, 1.45)), new THREE.LineBasicMaterial({ color: BOSS_COLOR })); cage.position.set(cx, cy, cz); cage.visible = false; group.add(cage);
    const labels = {};
    for (const [k, def] of Object.entries(SPECIALS)) { const l = labelSprite(def.name, { size: 0.5, color: def.color, depth: false }); l.position.set(cx, cy + 1.6, cz); l.visible = false; group.add(l); labels[k] = l; }
    OB_PHASES.forEach((p, i) => { const l = labelSprite(`⚔ ${p.boss.name}`, { size: 0.5, color: BOSS_COLOR, depth: false }); l.position.set(cx, cy + 1.7, cz); l.visible = false; group.add(l); labels['boss' + i] = l; });
    S.aura = { ring, beam, cage, labels, cx, cy, cz, group };
    S.animals = [];
  }

  // número flutuante sobre o bloco: ganho da quebra, dano no chefe
  function pop(text, color) {
    if (!S.aura) return; const l = labelSprite(text, { size: 0.42, color, depth: false }); l.position.set(S.aura.cx + (Math.random() - 0.5) * 0.8, S.aura.cy + 1.0, S.aura.cz + (Math.random() - 0.5) * 0.8);
    S.aura.group.add(l); S.pops.push({ l, t: 0 });
  }

  function attach(room) {
    room.onMessage('obBreak', (m) => { if (m.by !== room.sessionId && !m.special) return; const sp = m.special && SPECIALS[m.special]; pop(`+${m.gain}`, sp ? sp.color : '#ffffff'); if (sp) { burst(m.x, m.y + 0.4, m.z, sp.color, 22, 5, 4.5, 0.9); sfx.coin(); } });
    room.onMessage('obBoss', (m) => { banner(`⚔ ${m.name}`, 3000); toast('Quebrem o bloco juntos para derrotá-lo!', 4500); sfx.event(); burst(S.aura?.cx ?? 0.5, S.aura?.cy ?? OB_TOP + 0.5, S.aura?.cz ?? 0.5, BOSS_COLOR, 30, 5.5, 5, 1.0); });
    room.onMessage('obBossHit', (m) => { burst(m.x, m.y, m.z, BOSS_COLOR, 9, 3.6, 3, 0.5); pop(`-${m.dmg}`, BOSS_COLOR); sfx.hit(); });
    room.onMessage('obBossDown', (m) => { banner('Chefe derrotado!', 2800); sfx.win(); if (S.aura) for (const c of ['#ffd24a', '#6cf0ff', '#ff7ad9', '#7dff8a']) burst(S.aura.cx, S.aura.cy + 0.5, S.aura.cz, c, 18, 6, 6, 1.2); });
    room.onMessage('obPhase', () => { if (S.aura) for (const c of ['#ffffff', '#ffd24a']) burst(S.aura.cx, S.aura.cy + 0.5, S.aura.cz, c, 24, 6.5, 5, 1.1); });
    room.onMessage('obFrenzy', (m) => { if (m.on) { banner('⚡ FRENESI x2!', 2400); toast('Ganhos e dano em dobro, e você quebra mais rápido', 3500); sfx.event(); } else toast('O frenesi acabou', 1800); });
    room.onMessage('obPick', (m) => { toast(`Picareta de ${m.name}! Mais blocos, mais dano e quebra mais rápida`, 3200); sfx.win(); });
  }

  // intervalo mínimo (ms) entre quebras no cliente: acompanha o da picareta e do frenesi (o servidor confere o mesmo)
  function cdMs(room) { const me = room?.state.players.get(room.sessionId), pk = PICKS[Math.min(PICKS.length - 1, (me?.pick | 0))]; return pk.cd * (room?.state.frenzy > 0 ? FRENZY.cdMul : 1) * 0.95; }

  function setSky(dt, idx) {
    const t = OB_PHASES[idx].sky; if (!S.cur) S.cur = { top: new THREE.Color(G.skyDefault.top), horizon: new THREE.Color(G.skyDefault.horizon), fog: new THREE.Color(G.skyDefault.fog) };
    ['top', 'horizon', 'fog'].forEach((k) => S.cur[k].lerp(new THREE.Color(t[k]), Math.min(1, dt * 1.4)));
    S.lastSky += dt; if (S.lastSky < 0.1) return; S.lastSky = 0; S.skyOn = true; // repinta a ~10x/s (é uma textura grande)
    G.paintSky('#' + S.cur.top.getHexString(), '#' + S.cur.horizon.getHexString(), '#' + S.cur.fog.getHexString());
  }

  // animais da fase passeando pela ilha (só visual): mais bichos a cada fase, do bioma da fase
  function updateAnimals(dt, clock, idx) {
    if (!S.aura) return; const want = Math.min(7, 2 + idx * 1.2 | 0), biome = [0, 2, 3, 6, 8][idx], pool = PETS.map((p, i) => [p, i]).filter(([p]) => p.biome === biome).map(([, i]) => i);
    while (S.animals.length < want && pool.length) {
      const model = makePet(pool[S.animals.length % pool.length], {}); model.scale.multiplyScalar(0.55); const a = { obj: model, x: (Math.random() - 0.5) * 6, z: (Math.random() - 0.5) * 6, tx: 0, tz: 0, wait: Math.random() * 2 };
      a.x = a.x || 2; a.z = a.z || 2; a.tx = a.x; a.tz = a.z; model.position.set(a.x + 0.5, OB_TOP, a.z + 0.5); S.aura.group.add(model); S.animals.push(a);
    }
    const R = OB_PHASES[idx].radius - 1.5;
    for (const a of S.animals) {
      const dx = a.tx - a.x, dz = a.tz - a.z, d = Math.hypot(dx, dz);
      if (d < 0.2) { // chegou: espera um pouco e escolhe outro ponto livre
        a.wait -= dt; if (a.wait <= 0) { for (let k = 0; k < 12; k++) { const ang = Math.random() * 6.283, r = 2.2 + Math.random() * (R - 2.2), x = Math.cos(ang) * r, z = Math.sin(ang) * r; if (!G.world.solid(Math.floor(x + 0.5), OB_TOP, Math.floor(z + 0.5)) && !G.world.solid(Math.floor(x + 0.5), OB_TOP + 1, Math.floor(z + 0.5))) { a.tx = x; a.tz = z; break; } } a.wait = 1 + Math.random() * 3; }
      } else {
        const sp = 0.9 * dt, nx = a.x + (dx / d) * sp, nz = a.z + (dz / d) * sp;
        if (G.world.solid(Math.floor(nx + 0.5), OB_TOP, Math.floor(nz + 0.5))) { a.tx = a.x; a.tz = a.z; a.wait = 0.2; } // bateu em árvore ou bloco: escolhe outro rumo
        else { a.x = nx; a.z = nz; a.obj.rotation.y = Math.atan2(dx, dz); }
      }
      a.obj.position.set(a.x + 0.5, OB_TOP, a.z + 0.5); a.obj.userData.tick?.(dt, clock);
    }
  }

  function update(dt, clock, room) {
    const st = room.state, idx = phaseIdx(st.info), sp = st.special, A = S.aura;
    if (A) {
      const boss = sp === 'boss', spec = !boss && sp && SPECIALS[sp], color = boss ? BOSS_COLOR : spec ? spec.color : '#fff', on = boss || !!spec;
      A.ring.visible = A.beam.visible = on; A.cage.visible = boss;
      if (on) { A.ring.material.color.set(color); A.beam.material.color.set(color); A.ring.rotation.z += dt * 2.2; A.ring.scale.setScalar(1 + Math.sin(clock * 6) * 0.08); A.beam.material.opacity = 0.16 + Math.sin(clock * 5) * 0.05; }
      if (boss) { A.cage.rotation.y += dt * 1.4; A.cage.rotation.x += dt * 0.7; A.cage.scale.setScalar(1 + Math.sin(clock * 9) * 0.05); }
      for (const [k, l] of Object.entries(A.labels)) l.visible = boss ? k === 'boss' + idx : k === sp;
      S.pops = S.pops.filter((q) => { q.t += dt; q.l.position.y += dt * 1.1; q.l.material.opacity = Math.max(0, 1 - q.t / 0.9); if (q.t >= 0.9) { A.group.remove(q.l); q.l.material.map?.dispose(); q.l.material.dispose(); return false; } return true; });
    }
    // barra de vida do chefe e etiqueta do frenesi
    const bar = $('obBoss');
    if (bar) { if (st.bossMax > 0) { bar.classList.remove('hidden'); const pct = Math.max(0, Math.min(100, (st.bossHp / st.bossMax) * 100)); bar.querySelector('u').style.width = pct.toFixed(1) + '%'; bar.querySelector('b').textContent = `⚔ ${OB_PHASES[idx].boss.name}`; bar.querySelector('small').textContent = `${Math.ceil(st.bossHp)} / ${st.bossMax}`; } else bar.classList.add('hidden'); }
    const fz = $('obFrenzy'); if (fz) { if (st.frenzy > 0) { fz.classList.remove('hidden'); fz.innerHTML = `<b>⚡ FRENESI x${FRENZY.mult}</b><span>${Math.ceil(st.frenzy)}s</span>`; } else fz.classList.add('hidden'); }
    setSky(dt, idx); updateAnimals(dt, clock, idx);
  }

  const picks = (me) => { const lv = Math.min(PICKS.length - 1, me?.pick | 0), cur = PICKS[lv], nx = PICKS[lv + 1]; return { lv, cur, nx }; };

  function hud(room, me) {
    const st = room.state, idx = phaseIdx(st.info), ph = OB_PHASES[idx], { cur, nx } = picks(me);
    if (st.phase === 'ended') return { txt: 'Vitória!', sub: 'Vocês derrotaram o Rei do One Block!' };
    const up = nx ? ` · [U] ${nx.name} (${nx.cost})` : ' · máx';
    if (st.bossMax > 0) return { txt: `⚔ ${ph.boss.name}`, sub: `Quebre para atacar! Dano ${cur.mult * (st.frenzy > 0 ? FRENZY.mult : 1)}${up}` };
    return { txt: `Fase ${idx + 1}/5: ${ph.name}`, sub: `Quebras ${st.timer}/${ph.until} · Blocos ${me.wool}${up}` };
  }

  function sidebar(room, me) {
    const st = room.state, idx = phaseIdx(st.info), ph = OB_PHASES[idx], lo = idx ? OB_PHASES[idx - 1].until : 0, n = st.timer, pct = Math.min(100, ((n - lo) / (ph.until - lo)) * 100), { cur, nx } = picks(me);
    const top = [...st.players.values()].sort((a, b) => b.score - a.score).slice(0, 5).map((q, i) => `<div class="bwrow stat">${i + 1}. ${esc(q.name)} <b>${q.score}</b></div>`).join('');
    const pr = nx ? `<div class="qrow"><span>Picareta ${cur.name} → ${nx.name}</span><i><u style="width:${Math.min(100, (me.wool / nx.cost) * 100).toFixed(0)}%"></u></i><small>${me.wool}/${nx.cost}</small></div>` : `<div class="qrow"><span>Picareta ${cur.name} (máxima)</span><i><u style="width:100%"></u></i><small>★</small></div>`;
    const nextTxt = st.bossMax > 0 ? 'Chefe!' : `Chefe da fase ${idx + 1}`;
    return `<div class="bwhead">ONE BLOCK</div><div class="qrow"><span>${nextTxt}</span><i><u style="width:${pct.toFixed(0)}%"></u></i><small>${n}/${ph.until}</small></div>${pr}${top}`;
  }

  return { reset, buildDecor, attach, update, hud, sidebar, cdMs, S };
}
