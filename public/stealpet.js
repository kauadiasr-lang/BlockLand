import * as THREE from 'three';
import { BELT, beltPos, FACTORY, factoryCost, REBIRTH, rebirthCost, PETS, BIOMES, RARITIES, SIZES, MUTATIONS, EVENTS, petIncome, petValue, stealTime } from '/shared/pets.js';
import { makePet, makeEgg, petIcon } from './petmodels.js';
import { labelSprite, blobShadow } from './avatar.js';
import { ic, icon } from './ui-icons.js';
import { sfx } from './sfx.js';

const fmt = (n) => (n >= 1e12 ? (n / 1e12).toFixed(1) + 'T' : n >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(Math.floor(n)));
export { fmt };
const esc = (s) => String(s).replace(/</g, '&lt;');

// Cliente do modo "Steal a Pet": bancas de ovos, pets 3D nas bases, roubo segurando E, painel de pets.
export function createStealPet(ctx) {
  const { G, scene, $, toast, banner } = ctx;
  const S = { offers: new Map(), event: '', sky: null, fx: new THREE.Group(), flash: 0, nextBolt: 0, pets: new Map(), eggs: [], plotLabels: [], hold: null, holdDone: false, panelOpen: false, lastPanel: 0, clock: 0, target: null, near: null, group: new THREE.Group() };
  scene.add(S.group); scene.add(S.fx);

  function reset() {
    S.pets.forEach((e) => S.group.remove(e.obj)); S.pets.clear(); S.offers.forEach((e) => scene.remove(e.obj)); S.offers.clear(); (S.dying || []).forEach((q) => scene.remove(q.obj)); S.dying = []; S.belt = null;
    S.group.clear(); S.board = null; S.eggs = []; S.plotLabels = []; S.lockCaps = []; S.hold = null; S.target = null; S.near = null; closePanel();
    $('holdbar').classList.add('hidden'); $('hatch').classList.add('hidden');
    setEvent('');
  }

  function buildCrate() {
    const g = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 1.1), new THREE.MeshToonMaterial({ color: 0xffc83a })); box.position.y = 0.7; g.add(box);
    const rib = new THREE.MeshToonMaterial({ color: 0xe0334a });
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(1.14, 1.14, 0.2), rib), r2 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.14, 1.14), rib); r1.position.y = r2.position.y = 0.7; g.add(r1, r2);
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.28), new THREE.MeshBasicMaterial({ color: 0xffffff })); star.position.y = 1.9; g.add(star);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 40, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })); beam.position.y = 20; g.add(beam);
    const l = labelSprite('Caixa misteriosa!', { size: 0.6, color: '#ffe27a', depth: false }); l.position.y = 2.7; g.add(l);
    g.visible = false; S.group.add(g); S.crate = { g, box, star };
  }
  // placa do ranking histórico (renda/s dos melhores jogadores salvos), na lateral da praça
  function buildBoard(meta) {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 360; const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const g = new THREE.Group(), face = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 3.1), new THREE.MeshBasicMaterial({ map: tex })); face.position.y = 3.1; g.add(face);
    const back = new THREE.Mesh(new THREE.BoxGeometry(4.6, 3.3, 0.18), new THREE.MeshLambertMaterial({ color: 0x5a3a1a })); back.position.set(0, 3.1, -0.12); g.add(back);
    [-1.9, 1.9].forEach((x) => { const post = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3, 0.25), new THREE.MeshLambertMaterial({ color: 0x3a2410 })); post.position.set(x, 1.5, -0.1); g.add(post); });
    const bx = 9.5, bz = 0.5; g.position.set(bx + 0.5, meta.top, bz); g.rotation.y = -Math.PI / 2; S.group.add(g); // na lateral da esteira, virada para ela
    const draw = (rows) => {
      const c = cv.getContext('2d'); c.fillStyle = '#0b0d1a'; c.fillRect(0, 0, 512, 360); c.fillStyle = '#232a4a'; c.fillRect(10, 10, 492, 340); c.fillStyle = '#ffd23f'; c.fillRect(10, 10, 492, 56);
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 40px "Lilita One", system-ui, sans-serif'; c.fillStyle = '#0b0d1a'; c.fillText('MELHORES DE TODOS', 256, 38);
      c.textAlign = 'left'; c.font = '700 28px "Lilita One", system-ui, sans-serif';
      if (!rows.length) { c.fillStyle = '#9aa6c4'; c.textAlign = 'center'; c.fillText('Ninguém no ranking ainda', 256, 190); }
      rows.slice(0, 8).forEach((r, i) => { const y = 92 + i * 31; c.fillStyle = i === 0 ? '#ffe27a' : '#cfd6ff'; c.textAlign = 'left'; c.fillText(`${i + 1}. ${r.name}${r.rebirths ? ' ★' + r.rebirths : ''}`, 28, y); c.textAlign = 'right'; c.fillStyle = '#7dffae'; c.fillText(`${fmt(r.income)}/s`, 488, y); });
      tex.needsUpdate = true;
    };
    draw([]); S.board = { draw, t: 99 };
  }
  function buildDecor(meta) {
    buildBelt(meta); buildGates(meta); buildCrate(); buildBoard(meta);
    meta.eggs.forEach((e) => {
      const b = BIOMES[e.biome], egg = makeEgg(b.color, '#ffffff'); egg.position.set(e.x, e.y + 0.1, e.z); S.group.add(egg);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.04, 8, 28), new THREE.MeshBasicMaterial({ color: b.color })); ring.rotation.x = Math.PI / 2; ring.position.set(e.x, e.y + 0.02, e.z); S.group.add(ring);
      const l = labelSprite(`${b.name}`, { size: 0.5, color: '#fff', depth: true }); l.position.set(e.x, e.y + 1.9, e.z); l.userData.egg = true; S.group.add(l);
      const pr = labelSprite(`${fmt(b.eggPrice)} moedas`, { size: 0.42, color: '#ffe27a', depth: true }); pr.position.set(e.x, e.y + 1.45, e.z); pr.userData.egg = true; S.group.add(pr);
      S.eggs.push({ egg, ring, e, b });
    });
    meta.plots.forEach((p) => {
      const dome = new THREE.Mesh(new THREE.BoxGeometry(15.4, 6, 15.4), new THREE.MeshBasicMaterial({ color: 0xff3b50, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })); dome.position.set(p.cx + 0.5, meta.top + 2.5, p.cz + 0.5); dome.visible = false; S.group.add(dome);
      const locks = []; p.slots.slice(10).forEach((s) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), new THREE.MeshBasicMaterial({ color: 0x1b1030, transparent: true, opacity: 0.62, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(s.x, s.y + 0.03, s.z); S.group.add(m); locks.push(m); });
      { const lb = p.lockBtn; if (lb) { // botão de trancar: base vermelha + botão que afunda ao pisar
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, 0.12, 20), new THREE.MeshLambertMaterial({ color: 0x3a3f4a })); base.position.set(lb.x, lb.y + 0.06, lb.z); S.group.add(base);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.5, 0.16, 20), new THREE.MeshBasicMaterial({ color: 0xff3b50 })); cap.position.set(lb.x, lb.y + 0.2, lb.z); S.group.add(cap);
        const lab = labelSprite('TRANCAR', { size: 0.36, color: '#ff9aa6', depth: true }); lab.position.set(lb.x, lb.y + 1.1, lb.z); S.group.add(lab); (S.lockCaps ||= []).push({ cap, lb, plot: p.i }); } }
      const sp = { sprite: null, text: '', dome, locks }; sp.pos = new THREE.Vector3(p.cx + 0.5, meta.top + 4.2, p.cz + 0.5); S.plotLabels.push(sp);
    });
  }

  function addPet(pet, id) {
    const obj = new THREE.Group(), model = makePet(pet.type, { mut: pet.mut }), r = RARITIES[PETS[pet.type].rarity];
    const sc = SIZES[pet.size].scale * 0.8; model.scale.setScalar(sc); obj.add(model); const sh = blobShadow(1.5 * sc); obj.add(sh);
    const mutName = MUTATIONS[pet.mut].name, nm = `${mutName ? mutName + ' ' : ''}${PETS[pet.type].name}`;
    const label = labelSprite(nm, { size: 0.24, color: pet.mut > 0 ? MUTATIONS[pet.mut].color : r.color, depth: false }); label.position.y = 1.35 * sc + 0.2; obj.add(label);
    obj.position.set(0, -50, 0); scene.add(obj); S.pets.set(id, { obj, model, label, pet, sc, placed: false, anim: performance.now() - (S.joinMs || 0) > 3500 });
  }
  // ---- esteira: uma RETA no meio da ilha, do portal de entrada ao de saída; os pets à venda andam por ela ----
  function buildBelt(meta) {
    const top = meta.top, g = new THREE.Group(); g.position.set(0, top + 0.02, 0);
    const len = BELT.z1 - BELT.z0, cz = (BELT.z0 + BELT.z1) / 2, wd = BELT.halfW * 2 + 1;
    const base = new THREE.Mesh(new THREE.PlaneGeometry(wd, len + 2), new THREE.MeshBasicMaterial({ color: 0x2b2f45 })); base.rotation.x = -Math.PI / 2; base.position.set(BELT.x, 0, cz); g.add(base);
    [-1, 1].forEach((sd) => { const rim = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, len + 2), new THREE.MeshBasicMaterial({ color: 0xffd23f })); rim.position.set(BELT.x + sd * (wd / 2), 0.04, cz); g.add(rim); });
    // setas que andam junto com os pets (mostram o sentido: do portal de entrada para o de saída)
    const arrows = new THREE.Group(), sh = new THREE.Shape(); sh.moveTo(0, 0.34); sh.lineTo(0.62, -0.3); sh.lineTo(0, -0.08); sh.lineTo(-0.62, -0.3); sh.closePath();
    const am = new THREE.MeshBasicMaterial({ color: 0xffe27a, side: THREE.DoubleSide, transparent: true, opacity: 0.75 }), rows = Math.floor(len / 4), spacing = len / rows, list = [];
    for (let i = 0; i < rows; i++) for (const lx of [-1.4, 0, 1.4]) { const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), am); m.rotation.set(-Math.PI / 2, 0, Math.PI); m.position.set(BELT.x + lx, 0.03, BELT.z0); arrows.add(m); list.push({ m, i }); }
    g.add(arrows); S.belt = { g, list, len, spacing };
    S.group.add(g);
  }
  // ---- portais nas pontas: vórtice animado (o arco de obsidiana é de blocos, em shared/world.js) ----
  function buildGates(meta) {
    (meta.gates || []).forEach((gt) => {
      const inn = gt.kind === 'in', col = new THREE.Color(inn ? '#b66bff' : '#4aa8ff');
      const mat = new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, uniforms: { t: { value: 0 }, c: { value: col }, dir: { value: inn ? 1 : -1 } },
        vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec2 v; uniform float t; uniform vec3 c; uniform float dir;
          void main(){ vec2 p = (v - 0.5) * 2.0; float pr = length(p * vec2(1.0, 0.8)), a = atan(p.y, p.x);
            float s1 = sin(a * 5.0 + dir * t * 2.4 - pr * 10.0), s2 = sin(a * 3.0 - dir * t * 1.6 + pr * 7.0);
            float m = 0.5 + 0.3 * s1 + 0.2 * s2; float core = smoothstep(0.5, 0.0, pr);
            vec3 col = mix(c * 0.45, c + vec3(0.5), clamp(m, 0.0, 1.0)) + core * vec3(0.9);
            float edge = smoothstep(1.0, 0.8, max(abs(p.x), abs(p.y))); gl_FragColor = vec4(col, edge * 0.9); }` });
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(7, 6), mat); pane.position.set(gt.x, gt.y + 3.5, gt.z); S.group.add(pane); (G.shaders ||= []).push(mat);
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(9, 5), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.22, depthWrite: false })); pad.rotation.x = -Math.PI / 2; pad.position.set(gt.x, gt.y + 0.03, gt.z - Math.sign(gt.z) * 1.5); S.group.add(pad);
      const lab = labelSprite(inn ? 'ENTRADA DOS PETS' : 'SAÍDA', { size: 0.9, color: inn ? '#e0c4ff' : '#bfe0ff', depth: true }); lab.position.set(gt.x, gt.y + 9.6, gt.z); S.group.add(lab);
    });
  }
  function addOffer(o, id) {
    const obj = new THREE.Group(), model = makePet(o.type, { mut: o.mut }), r = RARITIES[PETS[o.type].rarity], sc = SIZES[o.size].scale * (o.big ? 1.15 : 0.8);
    model.scale.setScalar(sc); obj.add(model);
    const mutName = MUTATIONS[o.mut].name, nm = `${mutName ? mutName + ' ' : ''}${PETS[o.type].name}`;
    const label = labelSprite(`${nm}`, { size: 0.26, color: o.mut > 0 ? MUTATIONS[o.mut].color : r.color, depth: false }); label.position.y = 1.45 * sc + 0.45; obj.add(label);
    const price = labelSprite(`${fmt(o.price)} moedas`, { size: 0.26, color: '#ffe27a', depth: false }); price.position.y = 1.45 * sc + 0.12; obj.add(price);
    if (o.big) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9 * sc + 0.3, 0.05, 8, 32), new THREE.MeshBasicMaterial({ color: 0xffe27a })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.05; obj.add(ring); const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.8, 18, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false })); beam.position.y = 9; obj.add(beam); const tag = labelSprite('★ DIVINO ★', { size: 0.34, color: '#ffe27a', depth: false }); tag.position.y = 1.45 * sc + 0.85; obj.add(tag); }
    const rar = PETS[o.type].rarity; // pets raros ganham aro na cor da raridade; míticos e secretos ganham também um feixe de luz (fácil de ver de longe)
    if (rar >= 3 && !o.big) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.7 * sc + 0.25, 0.04, 8, 28), new THREE.MeshBasicMaterial({ color: r.color })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.05; obj.add(ring); }
    if (rar >= 5) { const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 14, 12, 1, true), new THREE.MeshBasicMaterial({ color: r.color, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide })); beam.position.y = 7; obj.add(beam); }
    obj.visible = false; scene.add(obj); S.offers.set(id, { obj, model, o, label, price, sc });
  }
  const offerPos = (o, t) => { const q = beltPos(o.born, t); return [q.x, q.z]; };
  function updateOffers(dt, room) {
    const t = G.serverTime();
    S.offers.forEach((e) => {
      const [x, z] = offerPos(e.o, t), y = G.meta.top + 0.15 + Math.sin(S.clock * 3 + e.o.born) * 0.05;
      e.obj.scale.setScalar(Math.min(1, Math.max(0.05, (t - e.o.born) / 0.45))); // nasce no portal de entrada crescendo
      e.obj.position.set(x, y, z); e.obj.rotation.y = 0; // andam para +z (do portal de entrada para o de saída)
      const d = e.obj.position.distanceTo(ctx.camera.position); e.obj.visible = d < 60; e.label.visible = e.price.visible = d < 26;
      [e.label, e.price].forEach((sp) => { sp.scale.setScalar(0.96 * Math.min(1.5, Math.max(0.55, d / 8))); sp.scale.y = sp.scale.x / 4; });
      if (e.price.visible) { // preço dourado se você pode pagar, vermelho se faltam moedas (só redesenha ao mudar)
        const can = (G.room?.state.players.get(G.room.sessionId)?.coins ?? 0) >= e.o.price;
        if (e.can !== can) { e.can = can; const np = labelSprite(`${fmt(e.o.price)} moedas`, { size: 0.26, color: can ? '#ffe27a' : '#ff8a8a', depth: false }); np.position.copy(e.price.position); e.obj.remove(e.price); e.price.material.map.dispose(); e.price.material.dispose(); e.price = np; e.obj.add(np); }
      }
      if (e.obj.visible && d < 36) e.model.userData.tick?.(dt, S.clock);
    });
    if (S.dying?.length) S.dying = S.dying.filter((q) => { q.t += dt; const f = Math.max(0, 1 - q.t / 0.45); q.obj.scale.setScalar(f); q.obj.position.z += BELT.speed * dt; q.obj.rotation.y += dt * 9; q.obj.children.forEach((c) => { if (c.isSprite) c.visible = false; }); if (q.t >= 0.45) { scene.remove(q.obj); return false; } return true; });
    if (S.belt) S.belt.list.forEach(({ m, i }) => { m.position.z = BELT.z0 + ((i * S.belt.spacing + t * BELT.speed) % S.belt.len); }); // as setas andam na velocidade dos pets
  }
  function nearestOffer(room) {
    const t = G.serverTime(); let best = null, bd = BELT.buyRange;
    S.offers.forEach((e, id) => { const [x, z] = offerPos(e.o, t), d = Math.hypot(G.body.x - x, G.body.z - z); if (d < bd && Math.abs(G.body.y - G.meta.top) < 3) { bd = d; best = { id, e }; } });
    return best;
  }
  function attach(room) {
    S.joinMs = performance.now();
    room.state.offers.onAdd((o, id) => addOffer(o, id));
    room.state.offers.onRemove((o, id) => { const e = S.offers.get(id); if (e) { S.offers.delete(id); if (e.obj.visible && e.obj.position.z > BELT.z1 - 4) (S.dying ||= []).push({ obj: e.obj, t: 0 }); else scene.remove(e.obj); } }); // chegou ao portal de saída: encolhe e some
    room.state.pets.onAdd((pet, id) => addPet(pet, id));
    room.state.pets.onRemove((pet, id) => { const e = S.pets.get(id); if (e) { scene.remove(e.obj); S.pets.delete(id); } });
    room.onMessage('hatched', (m) => showHatch(m));
    room.onMessage('stolen', (m) => { banner(`${m.by} roubou ${m.name}!`, 2600); sfx.alarm(); });
    room.onMessage('reborn', (m) => { banner(`Renascimento ${m.n}!`, 2800); sfx.event(); });
    room.onMessage('gear', () => sfx.buy());
    room.onMessage('sold', (m) => { sfx.coin(); toast(`${m.name} vendido por ${fmt(m.gain)} moedas`, 2500); });
    room.onMessage('daily', (m) => { banner(`Recompensa diária! Dia ${m.streak}`, 3200); toast(`+${fmt(m.reward)} moedas · volte amanhã para aumentar a sequência (até 7 dias)`, 6500); sfx.win(); });
    room.onMessage('tradeReq', (m) => { const el = $('tradeReq'); el.innerHTML = `<b>${esc(m.name)}</b> quer trocar pets com você<div><button class="chip ok" id="trYes">Aceitar</button><button class="chip" id="trNo">Recusar</button></div>`; el.classList.remove('hidden'); sfx.event(); const hide = () => { el.classList.add('hidden'); clearTimeout(S.trTimer); };
      el.querySelector('#trYes').onclick = () => { room.send('tradeAnswer', { from: m.from, ok: true }); hide(); }; el.querySelector('#trNo').onclick = () => { room.send('tradeAnswer', { from: m.from, ok: false }); hide(); }; clearTimeout(S.trTimer); S.trTimer = setTimeout(hide, 25000); });
    room.onMessage('tradeState', (m) => { S.trade = m; openTrade(room); });
    room.onMessage('tradeEnd', (m) => { toast(`Troca encerrada: ${m.why}`, 3200); closeTrade(); });
    room.onMessage('tradeDone', () => { banner('Troca concluída!', 2200); sfx.win(); closeTrade(); });
    room.onMessage('backup', (m) => { try { localStorage.setItem('spBackup', JSON.stringify({ json: m.json, sig: m.sig })); } catch { /* sem espaço ou bloqueado */ } }); // cópia assinada do progresso (o servidor só a aceita se a assinatura bater)
    room.onMessage('thief', (m) => { banner('👻 Ladrão na sua base!', 2600); toast(`Volte para a base (B) e pise no botão vermelho para trancar, em ${m.secs}s, senão perde ${fmt(m.loss)} moedas`, m.secs * 1000); sfx.event(); });
    room.onMessage('thiefEnd', (m) => { if (m.won) { toast(`Você espantou o ladrão! +${fmt(m.gain)} moedas`, 3500); sfx.win(); } else { toast(`O ladrão fugiu com ${fmt(m.loss)} moedas`, 3500); } });
    room.onMessage('rareOffer', (m) => { banner(`${m.rarity >= 6 ? '★ SECRETO' : 'Mítico'} na esteira: ${m.name}`, 2800); toast(`Custa ${fmt(m.price)} moedas — corra!`, 4500); sfx.event(); });
    room.onMessage('divine', (m) => { banner(`★ Oferta DIVINA: ${m.name} ★`, 3600); toast(`Na esteira por ${fmt(m.price)} moedas — corra!`, 6000); sfx.event(); setTimeout(() => sfx.win(), 500); });
    room.onMessage('trapped', (m) => { const dx = G.body.x - m.x, dz = G.body.z - m.z; if (m.id === room.sessionId) { banner('Armadilha! Você está atordoado', 2600); sfx.hurt(); } else if (Math.hypot(dx, dz) < 30) sfx.hit(); for (let i = 0; i < 18; i++) { const sp = labelSprite('✦', { size: 0.5, color: '#ffe27a', depth: false, bg: null }); sp.position.set(m.x + (Math.random() - 0.5) * 1.6, G.meta.top + 0.5 + Math.random() * 1.8, m.z + (Math.random() - 0.5) * 1.6); S.group.add(sp); (S.pops ||= []).push({ sp, t: 0.6 + Math.random() * 0.5 }); } });
    room.state.traps.onAdd((t, id) => {
      const g = new THREE.Group(); const base = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, 0.08, 16), new THREE.MeshBasicMaterial({ color: 0x3a1020 })); g.add(base);
      for (let i = 0; i < 8; i++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.3, 6), new THREE.MeshBasicMaterial({ color: 0xff4a5e })); const a = (i / 8) * Math.PI * 2; sp.position.set(Math.cos(a) * 0.38, 0.15, Math.sin(a) * 0.38); g.add(sp); }
      g.position.set(t.x, G.meta.top + 0.05, t.z); g.userData.owner = t.owner; S.group.add(g); (S.traps ||= new Map()).set(id, g);
    });
    room.state.traps.onRemove((t, id) => { const g = S.traps?.get(id); if (g) { S.group.remove(g); S.traps.delete(id); } });
    room.onMessage('fused', (m) => { banner(`Fusão! ${SIZES[m.size].name}${MUTATIONS[m.mut].name ? ' ' + MUTATIONS[m.mut].name : ''}`, 2600); sfx.win(); });
    room.onMessage('discovered', (m) => { toast(`Novo na coleção: ${m.name}${m.biomes ? ` · biomas completos: ${m.biomes}` : ''}`, 3500); });
    room.onMessage('crate', () => { banner('Caixa misteriosa na praça!', 2600); sfx.event(); });
    room.onMessage('crateReward', (m) => { banner('Você abriu a caixa!', 2400); toast(`Prêmio: ${m.text}`, 5000); sfx.win?.(); });
    room.onMessage('quest', (m) => { banner('Missão cumprida!', 2200); toast(`${m.name} · +${fmt(m.reward)} moedas`, 4500); sfx.coin(); });
    room.onMessage('offline', (m) => { const mins = Math.max(1, Math.round(m.secs / 60)); banner(`Bem-vindo de volta!`, 3000); toast(`Seus pets renderam ${fmt(m.gain)} moedas em ${mins} min fora`, 6000); sfx.coin(); });
    room.onMessage('returned', (m) => { toast(`${m.name} voltou para a sua base`, 2500); sfx.heal(); });
    room.onMessage('lost', (m) => { toast(`Você perdeu ${m.name}...`, 2500); sfx.lose(); });
  }

  function showHatch(m) {
    const p = PETS[m.type], r = RARITIES[p.rarity], mut = MUTATIONS[m.mut], el = $('hatch');
    el.innerHTML = `<div class="hc ${m.mut ? 'mut m-' + MUTATIONS[m.mut].id : ''}" style="--c:${m.mut ? mut.color : r.color}"><div class="hr">${m.mut ? esc(mut.name) + ' · ' : ''}${r.name}</div><img class="pet" src="${petIcon(m.type, m.mut, 240)}"><b>${esc(mut.name ? mut.name + ' ' : '')}${esc(p.name)}</b><span>${SIZES[m.size].name} · ${ic('coin')}${fmt(petIncome(m.type, m.size, m.mut))}/s</span></div>`;
    sfx.hatch(); if (p.rarity >= 4 || m.mut >= 2) setTimeout(() => sfx.win(), 450);
    el.classList.remove('hidden'); el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    clearTimeout(showHatch.h); showHatch.h = setTimeout(() => el.classList.add('hidden'), 3800);
  }

  // ---- posição dos pets (base do dono ou acima da cabeça de quem roubou) ----
  function holderPos(room, hid) {
    if (hid === room.sessionId) return new THREE.Vector3(G.body.x, G.body.y, G.body.z);
    const av = G.others.get(hid); return av ? av.position.clone() : null;
  }
  function updatePets(dt, room) {
    const meta = G.meta;
    S.pets.forEach((e) => {
      const { pet, obj } = e; let target = null, scale = e.sc, rotY = obj.rotation.y;
      if (pet.holder) { const hp = holderPos(room, pet.holder); if (hp) { target = hp.setY(hp.y + 2.2 + Math.sin(S.clock * 4) * 0.05); scale = 0.55; } }
      else {
        const owner = room.state.players.get(pet.owner), pl = owner && meta.plots[owner.plot], pad = pl?.slots[pet.slot];
        if (pad) { target = new THREE.Vector3(pad.x, pad.y, pad.z); rotY = Math.atan2(pl.fx, pl.fz); }
      }
      if (!target) { obj.visible = false; return; }
      if (!e.placed && e.anim && !e.arc) { e.arc = { t: 0, from: new THREE.Vector3(0.5, meta.top + 0.6, 0.5) }; obj.position.copy(e.arc.from); }
      if (e.arc) { // pet recém-chegado: voa em arco da esteira até a vaga, aterrissa com um "pop"
        e.arc.t += dt / 1.15; const k = Math.min(1, e.arc.t), ease = k * k * (3 - 2 * k);
        obj.position.lerpVectors(e.arc.from, target, ease); obj.position.y += Math.sin(Math.PI * k) * 3.4; scale = e.sc * 0.8 * (0.55 + 0.45 * k);
        if (k >= 1) { e.arc = null; e.placed = true; S.pop = { x: target.x, y: target.y, z: target.z, t: 0 }; const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.62, 28), new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.set(target.x, target.y + 0.06, target.z); S.group.add(ring); (S.rings ||= []).push({ ring, t: 0 }); sfx.place?.(); }
      } else if (!e.placed || obj.position.y < -40) { obj.position.copy(target); e.placed = true; } else obj.position.lerp(target, Math.min(1, dt * 10));
      obj.rotation.y = rotY;
      const k = e.model.scale.x + (scale - e.model.scale.x) * Math.min(1, dt * 8); e.model.scale.setScalar(k);
      const d = obj.position.distanceTo(ctx.camera.position);
      obj.visible = d < 70; e.label.visible = d < 16; e.label.scale.setScalar(0.96 * Math.min(1.5, Math.max(0.55, d / 8))); e.label.scale.y = e.label.scale.x / 4;
      if (obj.visible && d < 38) e.model.userData.tick?.(dt, S.clock);
    });
  }


  // ---- eventos do mundo (céu, partículas, discos voadores, raios) ----
  const ufoParts = () => {
    const g = new THREE.Group();
    const saucer = new THREE.Mesh(new THREE.LatheGeometry([[0, -0.3], [1.1, -0.25], [2.6, 0], [3.1, 0.3], [2.3, 0.6], [1, 0.75], [0, 0.75]].map(([x, y]) => new THREE.Vector2(x, y)), 28), new THREE.MeshToonMaterial({ color: 0xaab4c6 })); g.add(saucer);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.3, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x8dff9a, transparent: true, opacity: 0.7 })); dome.position.y = 0.7; g.add(dome);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(3.4, 22, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xb6ff5a, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })); beam.position.y = -11; beam.rotation.x = Math.PI; g.add(beam);
    return g;
  };
  function clearFx() { S.fx.traverse((o) => { o.geometry?.dispose?.(); }); S.fx.clear(); S.fxList = []; }
  function setEvent(id) {
    S.event = id; clearFx();
    const ov = $('evfx'); ov.className = id ? 'on ev-' + id : '';
    const chip = $('eventChip'); chip.classList.toggle('hidden', !id);
    if (!id) { S.sky = { ...G.skyDefault, t: 0 }; if (G.sun) G.sun.visible = true; return; }
    const ev = EVENTS.find((e) => e.id === id); S.sky = { top: ev.top, horizon: ev.horizon, fog: ev.fog, t: 0 };
    if (G.sun) G.sun.visible = false;
    chip.style.setProperty('--c', ev.color);
    if (id === 'hacked') {
      const n = 500, pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) pos.set([(Math.random() - 0.5) * 90, Math.random() * 40, (Math.random() - 0.5) * 90], i * 3);
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x25ff7a, size: 0.55, transparent: true, opacity: 0.85, depthWrite: false })); S.fx.add(pts); S.fxList.push((dt) => { const a = geo.attributes.position; for (let i = 0; i < n; i++) { let y = a.getY(i) - dt * (8 + (i % 7)); if (y < 0) y = 40; a.setY(i, y); } a.needsUpdate = true; pts.position.set(G.body.x, 0, G.body.z); });
    } else if (id === 'alien') {
      for (let i = 0; i < 3; i++) { const u = ufoParts(); S.fx.add(u); S.fxList.push((dt, t) => { const a = t * 0.25 + (i * Math.PI * 2) / 3, r = 26 + i * 4; u.position.set(Math.cos(a) * r, 36 + Math.sin(t + i) * 1.5, Math.sin(a) * r); u.rotation.y = t * 1.2; }); }
    } else if (id === 'storm') {
      const n = 700, pos = new Float32Array(n * 6); const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const seeds = Array.from({ length: n }, () => [(Math.random() - 0.5) * 70, Math.random() * 30, (Math.random() - 0.5) * 70]);
      const ln = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x9fc8ff, transparent: true, opacity: 0.55 })); S.fx.add(ln);
      S.fxList.push((dt) => { const a = geo.attributes.position; for (let i = 0; i < n; i++) { const sd = seeds[i]; sd[1] -= dt * 38; if (sd[1] < 0) sd[1] = 30; a.setXYZ(i * 2, sd[0], sd[1], sd[2]); a.setXYZ(i * 2 + 1, sd[0] - 0.12, sd[1] + 1.1, sd[2]); } a.needsUpdate = true; ln.position.set(G.body.x, G.body.y - 2, G.body.z); });
    }
  }
  function updateEvent(dt, clock, room) {
    const id = room.state.event || '';
    if (id !== S.event) { const first = S.initialEvent === undefined; S.initialEvent = true; setEvent(id); if (id && !first) { const ev = EVENTS.find((e) => e.id === id); banner(ev.name, 3200); toast(ev.sub, 4200); } }
    if (S.sky) { S.sky.t = Math.min(1, S.sky.t + dt / 2.5); S.cur ||= { top: new THREE.Color(G.skyDefault.top), horizon: new THREE.Color(G.skyDefault.horizon), fog: new THREE.Color(G.skyDefault.fog) };
      ['top', 'horizon', 'fog'].forEach((k) => S.cur[k].lerp(new THREE.Color(S.sky[k]), Math.min(1, dt * 1.6))); G.paintSky('#' + S.cur.top.getHexString(), '#' + S.cur.horizon.getHexString(), '#' + S.cur.fog.getHexString()); }
    S.fxList?.forEach((f) => f(dt, clock));
    // relâmpagos
    if (S.event === 'storm') { S.flash = Math.max(0, S.flash - dt * 2.2); if (clock > S.nextBolt) { S.nextBolt = clock + 2 + Math.random() * 4; S.flash = 1; const ang = Math.random() * 6.28, bx = G.body.x + Math.cos(ang) * (15 + Math.random() * 25), bz = G.body.z + Math.sin(ang) * (15 + Math.random() * 25); const pts = [[bx, 45, bz]]; for (let i = 1; i < 9; i++) pts.push([bx + (Math.random() - 0.5) * 5, 45 - i * 5, bz + (Math.random() - 0.5) * 5]); const g = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(...p))); const bolt = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffffff })); S.fx.add(bolt); setTimeout(() => { S.fx.remove(bolt); g.dispose(); }, 180); } $('evfx').style.setProperty('--flash', S.flash.toFixed(2)); }
    const chip = $('eventChip'), ev = EVENTS.find((e) => e.id === S.event);
    if (ev) { const left = Math.ceil(room.state.eventLeft); chip.innerHTML = `<b>${ev.name}</b><span>${ev.sub} · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}</span>`; }
  }

  // ---- interação ----
  function ownPlot(room, me) { const pl = G.meta.plots[me.plot]; return pl; }
  function inOwnPlot(room, me) { const pl = ownPlot(room, me); return pl && Math.abs(G.body.x - pl.cx) <= 7 && Math.abs(G.body.z - pl.cz) <= 7; }
  function nearestEgg() { let best = null, bd = 3.2; S.eggs.forEach((e) => { const d = Math.hypot(G.body.x - e.e.x, G.body.z - e.e.z); if (d < bd && Math.abs(G.body.y - (e.e.y - 1)) < 3) { bd = d; best = e; } }); return best; }
  function nearestPet(room, me) {
    let best = null, bd = 3.4;
    room.state.pets.forEach((pet, id) => {
      if (pet.owner === room.sessionId || pet.holder) return;
      const owner = room.state.players.get(pet.owner), pad = owner && G.meta.plots[owner.plot]?.slots[pet.slot]; if (!pad) return;
      const d = Math.hypot(G.body.x - pad.x, G.body.z - pad.z);
      if (d < bd && Math.abs(G.body.y - pad.y) < 3) { bd = d; best = { id, pet, owner }; }
    });
    return best;
  }

  function onKey(code, room, me) {
    if (code === 'KeyE') {
      if (me.holding) { if (inOwnPlot(room, me)) room.send('place', {}); else toast('Leve o pet até a sua base', 1800); return; }
      if (room.state.crateOn === 1 && Math.hypot(G.body.x - room.state.crateX, G.body.z - room.state.crateZ) < 2.6) { room.send('openCrate', {}); return; }
      const off = nearestOffer(room); if (off) { room.send('buyOffer', { id: off.id }); return; }
      const egg = nearestEgg(); if (egg) room.send('buyEgg', { biome: egg.b.id });
    } else if (code === 'KeyQ') { if (me.holding) room.send('drop', {}); }
    else if (code === 'KeyB') { if (me.holding) toast('Solte ou guarde o pet antes de voltar à base', 1800); else room.send('home', {}); }
    else if (code === 'KeyP') togglePanel(room);
  }

  // ---- janela de troca ----
  function openTrade(room) {
    if (!S.tradeOpen) { S.tradeOpen = true; S.prevShop = G.shopOpen; G.shopOpen = true; closePanel(true); document.exitPointerLock?.(); G.keys = {}; $('trade').classList.remove('hidden'); $('tradeReq').classList.add('hidden'); }
    renderTrade(room);
  }
  function closeTrade() { if (!S.tradeOpen) return; S.tradeOpen = false; S.trade = null; $('trade').classList.add('hidden'); G.shopOpen = false; if (G.inGame && !G.touch) canvas().requestPointerLock?.(); }
  function renderTrade(room) {
    const t = S.trade, el = $('trade'); if (!t) return;
    const mineIds = new Set(t.mine.map((x) => x.id)), own = []; room.state.pets.forEach((pet, id) => { if (pet.owner === room.sessionId && !pet.holder) own.push({ id, pet }); });
    const card = (x, extra = '') => `<div class="tcard ${extra}" data-id="${x.id}"><img src="${petIcon(x.type, x.mut, 64)}" alt=""><span><b>${esc((MUTATIONS[x.mut].name ? MUTATIONS[x.mut].name + ' ' : '') + PETS[x.type].name)}</b><small>${SIZES[x.size].name} · ${ic('coin')}${fmt(petIncome(x.type, x.size, x.mut))}/s</small></span></div>`;
    el.innerHTML = `<h2>Troca com ${esc(t.with)}</h2><div class="tcols"><div><h3>Você oferece (até 3)</h3>${own.map(({ id, pet }) => card({ id, type: pet.type, size: pet.size, mut: pet.mut }, mineIds.has(id) ? 'sel' : '')).join('') || '<div class="empty">Você não tem pets para trocar.</div>'}</div><div><h3>${esc(t.with)} oferece</h3>${t.theirs.map((x) => card(x, 'ro')).join('') || '<div class="empty">Ainda não escolheu.</div>'}</div></div><div class="tstat">Você: <b>${t.ready[0] ? 'pronto ✔' : 'aguardando'}</b> · ${esc(t.with)}: <b>${t.ready[1] ? 'pronto ✔' : 'aguardando'}</b></div><div class="prow2"><button class="chip ${t.ready[0] ? 'on' : 'ok'}" id="trReady">${t.ready[0] ? 'Desfazer' : 'Pronto'}</button><button class="chip" id="trCancel">Cancelar</button></div>`;
    el.querySelectorAll('.tcard:not(.ro)').forEach((c) => (c.onclick = () => { const ids = new Set(mineIds); if (ids.has(c.dataset.id)) ids.delete(c.dataset.id); else if (ids.size < 3) ids.add(c.dataset.id); room.send('tradeOffer', { pets: [...ids] }); sfx.click(); }));
    el.querySelector('#trReady').onclick = () => room.send('tradeReady', { on: !t.ready[0] }); el.querySelector('#trCancel').onclick = () => room.send('tradeCancel', {});
  }
  // ---- painel "Meus pets" ----
  function togglePanel(room) { S.panelOpen ? closePanel() : openPanel(room); }
  function openPanel(room) { S.panelOpen = true; G.shopOpen = true; renderPanel(room); $('petsPanel').classList.remove('hidden'); document.exitPointerLock?.(); G.keys = {}; }
  function closePanel(keepLock) { if (!S.panelOpen) return; S.panelOpen = false; G.shopOpen = false; $('petsPanel').classList.add('hidden'); if (G.inGame && !keepLock && !G.touch) canvas().requestPointerLock?.(); }
  const canvas = () => document.getElementById('view');
  function renderPanel(room) {
    const me = room.state.players.get(room.sessionId); if (!me) return;
    const cap = 10 + (me.rebirths >= 1 ? 5 : 0);
    const list = []; room.state.pets.forEach((pet, id) => { if (pet.owner === room.sessionId) list.push({ id, pet }); });
    list.sort((a, b) => (b.pet.fav ? 1 : 0) - (a.pet.fav ? 1 : 0) || petIncome(b.pet.type, b.pet.size, b.pet.mut) - petIncome(a.pet.type, a.pet.size, a.pet.mut));
    const total = list.reduce((s, x) => s + (x.pet.holder ? 0 : petIncome(x.pet.type, x.pet.size, x.pet.mut)), 0);
    const el = $('petsPanel'); let html = '';
    const rcost = rebirthCost(me.rebirths), maxed = me.rebirths >= REBIRTH.max;
    const ucost = factoryCost(me.upg), umax = me.upg >= FACTORY.max;
    let extra = `<div class="gearrow"><span><b>Fábrica nível ${me.upg}/${FACTORY.max}</b> (renda +${Math.round(me.upg * FACTORY.bonus * 100)}%)<small>Cada nível dá +${Math.round(FACTORY.bonus * 100)}% de renda; zera ao renascer</small></span><button class="chip" id="upgBtn" ${umax || me.coins < ucost ? 'disabled' : ''}>${umax ? 'MÁX' : ic('coin') + fmt(ucost)}</button></div><div class="rebirth"><span><b>Renascer</b> (x${me.rebirths} agora · renda +${me.rebirths * 50}%)<small>${maxed ? 'Nível máximo!' : `Zera as moedas, mantém os pets. Próximo: +${(me.rebirths + 1) * 50}% de renda`}</small></span><button class="chip" id="rebBtn" ${maxed || me.coins < rcost ? 'disabled' : ''}>${maxed ? 'MÁX' : ic('coin') + fmt(rcost)}</button></div>`;
    { const mine = [...room.state.traps.values()].filter((t) => t.owner === room.sessionId).length; extra += `<div class="gearrow"><span><b>Armadilha (${mine}/3)</b><small>Fique na base e coloque aqui: quem pisar fica atordoado 3,5s e solta o pet</small></span><button class="chip" data-gear="trap" ${me.coins < 1200 || mine >= 3 ? 'disabled' : ''}>${ic('coin')}${fmt(1200)}</button></div>`; }
    [['luck', 'Poção da Sorte', 'Cada ovo sorteia 2 vezes e fica com o melhor, por 90s', 2500], ['speed', 'Capa de Velocidade', 'Corra 60% mais rápido por 40s', 800], ['cloak', 'Capa de Invisibilidade', 'Ninguém vê você por 25s', 1500]].forEach(([id, nm, ds, cost]) => {
      extra += `<div class="gearrow"><span><b>${nm}</b><small>${ds}</small></span><button class="chip" data-gear="${id}" ${me.coins < cost ? 'disabled' : ''}>${ic('coin')}${fmt(cost)}</button></div>`;
    });
    const tabs = `<div class="stabs"><button class="ltab ${S.tab !== 'dex' && S.tab !== 'trade' ? 'on' : ''}" data-tab="pets">Meus pets</button><button class="ltab ${S.tab === 'dex' ? 'on' : ''}" data-tab="dex">Coleção</button><button class="ltab ${S.tab === 'trade' ? 'on' : ''}" data-tab="trade">Trocas</button></div>`;
    if (S.tab === 'trade') {
      let h = `<h2>Trocar pets <small>Escolha um jogador para propor a troca</small></h2>${tabs}`; let any = false;
      room.state.players.forEach((q, id) => { if (id === room.sessionId) return; any = true; h += `<div class="prow" style="--c:#7a4bd6"><div class="pn"><b>${esc(q.name)}</b><span>${q.rebirths ? '★' + q.rebirths + ' · ' : ''}${fmt(q.coins)} moedas</span></div><button data-trade="${id}">Propor troca</button></div>`; });
      if (!any) h += '<div class="empty">Não há outros jogadores na sala agora.</div>';
      h += '<div class="prow2"><button class="chip" id="pclose">Fechar (P)</button></div>'; el.innerHTML = h;
      el.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { S.tab = b.dataset.tab; renderPanel(room); }));
      el.querySelectorAll('[data-trade]').forEach((b) => (b.onclick = () => { room.send('tradeReq', { to: b.dataset.trade }); toast('Pedido de troca enviado', 2200); closePanel(); }));
      el.querySelector('#pclose').onclick = () => closePanel(); return;
    }
    if (S.tab === 'dex') {
      const d = me.dex.length === PETS.length ? me.dex : '0'.repeat(PETS.length), got = [...d].filter((c) => c === '1').length;
      let h = `<h2>Coleção <small>${got}/${PETS.length} pets · cada bioma completo = +5% de renda</small></h2>${tabs}`;
      BIOMES.forEach((b) => { const n = b.pets.filter((t) => d[t] === '1').length, done = n === b.pets.length;
        h += `<div class="dexb ${done ? 'done' : ''}" style="--c:${b.color}"><div class="dexh"><b>${esc(b.name)}</b><small>${n}/${b.pets.length}${done ? ' · +5% ✔' : ''}</small></div><div class="dexg">`;
        b.pets.forEach((t) => { const has = d[t] === '1', r = RARITIES[PETS[t].rarity]; h += has ? `<img title="${esc(PETS[t].name)} · ${r.name}" style="--c:${r.color}" src="${petIcon(t, 0, 64)}" alt="">` : '<i title="Ainda não descoberto">?</i>'; });
        h += '</div></div>';
      });
      h += `<div class="prow2"><button class="chip" id="pclose">Fechar (P)</button></div>`;
      el.innerHTML = h;
      el.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { S.tab = b.dataset.tab; renderPanel(room); }));
      el.querySelector('#pclose').onclick = closePanel; return;
    }
    html = `<h2>Meus pets <small>${list.length}/${cap} · ${ic('coin')}${fmt(total)}/s</small></h2>${tabs}${extra}<div class="plist">`;
    const grp = {}; list.forEach(({ pet }) => { const k = `${pet.type}-${pet.size}-${pet.mut}`; grp[k] = (grp[k] || 0) + (pet.holder ? 0 : 1); });
    list.forEach(({ id, pet }) => {
      const p = PETS[pet.type], r = RARITIES[p.rarity], mut = MUTATIONS[pet.mut], canFuse = !pet.holder && pet.size < SIZES.length - 1 && grp[`${pet.type}-${pet.size}-${pet.mut}`] >= 3;
      html += `<div class="prow" style="--c:${r.color}"><img class="pi" src="${petIcon(pet.type, pet.mut, 80)}"><div class="pn"><b>${esc(mut.name ? mut.name + ' ' : '')}${esc(p.name)}</b><span>${r.name} · ${SIZES[pet.size].name} · ${ic('coin')}${fmt(petIncome(pet.type, pet.size, pet.mut))}/s</span></div><button class="star ${pet.fav ? 'on' : ''}" data-fav="${id}" title="Favorito: não pode ser vendido nem usado em fusão">${pet.fav ? '★' : '☆'}</button>${canFuse ? `<button class="fuse" data-fuse="${id}" title="3 iguais viram 1 maior e melhor">Fundir</button>` : ''}${pet.holder ? '<em>roubado!</em>' : `<button data-sell="${id}">Vender ${ic('coin')}${fmt(petValue(pet.type, pet.size, pet.mut))}</button>`}</div>`;
    });
    if (!list.length) html += '<div class="empty">Você ainda não tem pets. Compre um ovo na praça (E)!</div>';
    html += `</div>`;
    html += `<div class="prow2"><button class="chip" id="cheapBtn" title="Vende pets comuns e incomuns sem mutação e sem estrela">Vender comuns</button><button class="chip" id="pclose">Fechar (P)</button></div>`;
    el.innerHTML = html;
    el.querySelector('#upgBtn')?.addEventListener('click', () => { room.send('factory', {}); setTimeout(() => renderPanel(room), 250); });
    el.querySelector('#cheapBtn')?.addEventListener('click', () => { room.send('sellCheap', {}); setTimeout(() => renderPanel(room), 250); });
    el.querySelectorAll('[data-fav]').forEach((b) => (b.onclick = () => { room.send('fav', { id: b.dataset.fav }); setTimeout(() => renderPanel(room), 200); }));
    el.querySelectorAll('[data-fuse]').forEach((b) => (b.onclick = () => { room.send('fuse', { id: b.dataset.fuse }); setTimeout(() => renderPanel(room), 250); }));
    el.querySelectorAll('[data-sell]').forEach((b) => (b.onclick = () => { const q = room.state.pets.get(b.dataset.sell); if (q && (PETS[q.type].rarity >= 4 || q.mut >= 2) && b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = 'Confirmar venda?'; b.style.background = '#d93a3a'; setTimeout(() => { if (b.isConnected) { b.dataset.armed = ''; renderPanel(room); } }, 3000); return; } room.send('sell', { id: b.dataset.sell }); setTimeout(() => renderPanel(room), 200); }));
    el.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { S.tab = b.dataset.tab; renderPanel(room); }));
    el.querySelector('#rebBtn').onclick = () => { room.send('rebirth', {}); setTimeout(() => renderPanel(room), 250); };
    el.querySelectorAll('[data-gear]').forEach((b) => (b.onclick = () => { room.send(b.dataset.gear === 'trap' ? 'trap' : 'gear', b.dataset.gear === 'trap' ? {} : { id: b.dataset.gear }); setTimeout(() => renderPanel(room), 250); }));
    el.querySelector('#pclose').onclick = closePanel;
  }

  // "+moedas" subindo sobre a sua base a cada segundo + dicas para quem é novo
  function payout(dt, room, me) {
    S.payT = (S.payT || 0) + dt; if (S.payT < 1) return; S.payT = 0;
    if (me.income <= 0) return; const pl = G.meta.plots[me.plot]; if (!pl) return;
    const sp = labelSprite(`+${fmt(me.income)}`, { size: 0.9, color: '#ffe27a', depth: false, bg: null }); sp.position.set(pl.cx + 0.5 + (Math.random() - 0.5) * 3, G.meta.top + 3.2, pl.cz + 0.5 + (Math.random() - 0.5) * 3);
    S.group.add(sp); (S.pops ||= []).push({ sp, t: 0 });
  }
  function updatePops(dt) {
    (S.pops || []).forEach((q) => { q.t += dt; q.sp.position.y += dt * 1.6; q.sp.material.opacity = Math.max(0, 1 - q.t / 1.5); });
    S.pops = (S.pops || []).filter((q) => { if (q.t > 1.5) { S.group.remove(q.sp); q.sp.material.map?.dispose?.(); q.sp.material.dispose(); return false; } return true; });
  }
  function tips() {
    let seen = false; try { seen = localStorage.getItem('sp_tips') === '1'; localStorage.setItem('sp_tips', '1'); } catch { /* ignora */ }
    if (seen) return;
    [['Compre pets na esteira do centro (E) ou choque ovos nas bancas', 1500], ['Leve o pet até a sua base: ele rende moedas sozinho!', 7000], ['P abre seus pets, renascimento e capas · botão vermelho da base tranca', 13000], ['Cuidado: outros jogadores podem roubar seus pets (segure E)', 19000]].forEach(([t, ms]) => setTimeout(() => { if (G.levelId === 'stealpet') toast(t, 5200); }, ms)); // não mostra dicas do Steal a Pet depois de trocar de modo
  }
  const dexBiomesOf = (q) => (q.dex && q.dex.length === PETS.length ? BIOMES.filter((b) => b.pets.every((t) => q.dex[t] === '1')).length : 0);
  // cartão de inspeção: aponte a mira para um pet (da base ou da esteira) para ver os detalhes
  const _ray = new THREE.Vector3(), _dir = new THREE.Vector3(), _q = new THREE.Vector3();
  function inspect(room) {
    const el = $('inspect'); if (G.shopOpen) { el.classList.add('hidden'); return; }
    ctx.camera.getWorldDirection(_dir); _ray.copy(ctx.camera.position); let best = null, bt = 22;
    const test = (obj, hit, info) => { if (!obj.visible) return; _q.copy(obj.position).setY(obj.position.y + 0.6).sub(_ray); const t = _q.dot(_dir); if (t < 0.5 || t > bt) return; const d = _q.sub(_dir.clone().multiplyScalar(t)).length(); if (d < hit) { bt = t; best = info; } };
    S.pets.forEach((e) => { if (!e.pet.holder) test(e.obj, 0.95 * e.sc + 0.3, { kind: 'pet', e }); });
    S.offers.forEach((e) => test(e.obj, 0.95 * e.sc + 0.3, { kind: 'offer', e }));
    if (!best) { el.classList.add('hidden'); return; }
    const src0 = best.kind === 'pet' ? best.e.pet : best.e.o, key = `${best.kind}${src0.type}-${src0.size}-${src0.mut}-${src0.owner || src0.price}-${room.state.players.get(src0.owner)?.rebirths || 0}`;
    if (S.inspKey === key && !el.classList.contains('hidden')) return; S.inspKey = key;
    const src = src0, p = PETS[src.type], r = RARITIES[p.rarity], mut = MUTATIONS[src.mut], inc = petIncome(src.type, src.size, src.mut);
    const owner = best.kind === 'pet' ? room.state.players.get(src.owner) : null;
    const line = best.kind === 'offer' ? `<em>${ic('coin')}${fmt(src.price)}</em> · rende ${fmt(inc)}/s` : `${ic('coin')}${fmt(inc * (owner ? 1 + owner.rebirths * 0.5 + dexBiomesOf(owner) * 0.05 : 1))}/s · vale ${fmt(petValue(src.type, src.size, src.mut))}`;
    const html = `<img src="${petIcon(src.type, src.mut, 112)}" alt=""><div><b>${mut.name ? esc(mut.name) + ' ' : ''}${esc(p.name)}</b><span style="color:${r.color}">${r.name} · ${SIZES[src.size].name}</span><span>${line}</span>${owner ? `<span>Dono: ${esc(owner.name)}</span>` : ''}</div>`;
    if (S.inspHtml !== html) { S.inspHtml = html; el.innerHTML = html; } el.style.setProperty('--c', mut.name ? mut.color : r.color); el.classList.remove('hidden');
  }
  function update(dt, clock, room, me) {
    S.clock = clock; inspect(room);
    if (S.prevHold !== undefined) { if (!S.prevHold && me.holding) sfx.buy(); else if (S.prevHold && !me.holding && inOwnPlot(room, me)) sfx.win(); }
    S.prevHold = me.holding; if (S.prevLock !== undefined && !S.prevLock && me.lockLeft > 0) sfx.portal(); S.prevLock = me.lockLeft > 0; if (!S.tipped) { S.tipped = true; tips(); }
    payout(dt, room, me); updatePops(dt);
    // alerta de invasão: outro jogador (visível) pisou na sua base
    { const pl = G.meta.plots[me.plot]; S.inv = Math.max(0, (S.inv || 0) - dt);
      if (pl && S.inv <= 0 && me.alive !== false) room.state.players.forEach((q, id) => { if (id === room.sessionId || S.inv > 0 || q.cloak > 0) return; if (Math.abs(q.x - pl.cx) <= 7 && Math.abs(q.z - pl.cz) <= 7) { S.inv = 12; toast(`${q.name} entrou na sua base!`, 2800); sfx.alarm(); } }); }
    (S.rings || []).forEach((q) => { q.t += dt; const k = q.t / 0.7; q.ring.scale.setScalar(1 + k * 2.6); q.ring.material.opacity = Math.max(0, 0.9 * (1 - k)); }); S.rings = (S.rings || []).filter((q) => { if (q.t > 0.7) { S.group.remove(q.ring); q.ring.geometry.dispose(); q.ring.material.dispose(); return false; } return true; });
    if (S.board && (S.board.t += dt) > 45) { S.board.t = 0; fetch('/api/top').then((r) => r.json()).then((rows) => S.board?.draw(rows)).catch(() => {}); }
    S.traps?.forEach((g) => { g.visible = g.userData.owner === room.sessionId; g.rotation.y += dt * 0.8; });
    if (S.crate) { const st = room.state, on = st.crateOn === 1; S.crate.g.visible = on; if (on) { S.crate.g.position.set(st.crateX, G.meta.top + 0.1, st.crateZ); S.crate.box.rotation.y += dt * 1.4; S.crate.box.position.y = 0.7 + Math.sin(clock * 3) * 0.12; S.crate.star.rotation.y += dt * 3; } }
    updateEvent(dt, clock, room);
    updatePets(dt, room); updateOffers(dt, room);
    S.lockCaps?.forEach(({ cap, lb, plot }) => { let locked = false; room.state.players.forEach((q) => { if (q.plot === plot && q.lockLeft > 0) locked = true; }); cap.material.color.setHex(locked ? 0x59606e : 0xff3b50); const on = Math.abs(G.body.x - lb.x) < 0.7 && Math.abs(G.body.z - lb.z) < 0.7 && Math.abs(G.body.y - lb.y) < 0.6; cap.position.y = lb.y + (on ? 0.1 : 0.2); }); // o botão afunda quando você pisa
    S.eggs.forEach((e, i) => { e.egg.rotation.y += dt * 1.2; e.egg.position.y = e.e.y + 0.12 + Math.sin(clock * 2 + i) * 0.07; });
    S.group.children.forEach((o) => { if (o.isSprite && o.userData.egg) o.visible = Math.hypot(G.body.x - o.position.x, G.body.z - o.position.z) > 3.4; });
    // rótulos das bases
    G.meta.plots.forEach((pl, i) => {
      let owner = null; room.state.players.forEach((p) => { if (p.plot === i) owner = p; });
      const text = owner ? `${owner.name}${owner.rebirths ? ' ★' + owner.rebirths : ''}${owner.income > 0 ? ' · ' + fmt(owner.income) + '/s' : ''}${owner.lockLeft > 0 ? ` (trancada ${Math.ceil(owner.lockLeft)}s)` : ''}` : `Base ${pl.name} (livre)`;
      const L = S.plotLabels[i]; { const open = !!owner && owner.rebirths >= 1; L.locks.forEach((m) => { m.visible = !open; }); }
      L.dome.visible = !!owner && owner.lockLeft > 0; if (L.dome.visible) L.dome.material.opacity = 0.14 + Math.sin(clock * 4) * 0.05;
      if (L.text !== text) { if (L.sprite) { S.group.remove(L.sprite); } L.text = text; L.sprite = labelSprite(text, { size: 0.7, color: owner ? '#ffe27a' : '#9aa6c4', depth: true }); L.sprite.position.copy(L.pos); S.group.add(L.sprite); }
    });
    // interação por proximidade
    const hold = $('holdbar'), prompt = $('prompt');
    S.near = null; let msg = '', bar = null;
    if (me.holding) msg = inOwnPlot(room, me) ? '<kbd>E</kbd> Guardar o pet na sua base' : 'Leve o pet até a sua base · <kbd>Q</kbd> solta';
    else {
      const egg = nearestEgg(), tp = nearestPet(room, me), off = nearestOffer(room);
      if (room.state.crateOn === 1 && Math.hypot(G.body.x - room.state.crateX, G.body.z - room.state.crateZ) < 2.6) msg = '<kbd>E</kbd> Abrir a caixa misteriosa';
      else if (off) { const q = off.e.o, nm = PETS[q.type].name; msg = `<kbd>E</kbd> Comprar ${MUTATIONS[q.mut].name ? esc(MUTATIONS[q.mut].name) + ' ' : ''}${esc(nm)} ${ic('coin')}${fmt(q.price)}`; }
      else if (egg) { msg = `<kbd>E</kbd> Chocar ovo de ${egg.b.name} ${ic('coin')}${fmt(egg.b.eggPrice)}`; }
      else if (tp) {
        const locked = tp.owner.lockLeft > 0; S.target = tp;
        if (locked) msg = `${ic('lock')}Base de ${esc(tp.owner.name)} trancada`;
        else {
          const need = stealTime(tp.pet.type), nm = PETS[tp.pet.type].name;
          if (G.keys.KeyE && !S.holdDone && !G.shopOpen) {
            if (!S.hold || S.hold.id !== tp.id) { S.hold = { id: tp.id, t: 0, need }; room.send('stealStart', { id: tp.id }); }
            S.hold.t += dt; bar = Math.min(1, S.hold.t / need); msg = `Roubando ${nm}...`;
            if (S.hold.t >= need) { room.send('steal', { id: tp.id }); S.hold = null; S.holdDone = true; }
          } else msg = `Segure <kbd>E</kbd> Roubar ${nm} de ${esc(tp.owner.name)}`;
        }
      } else if (inOwnPlot(room, me)) msg = '<kbd>P</kbd> Meus pets · Botão vermelho tranca a base · <kbd>B</kbd> Voltar';
    }
    if (!G.keys.KeyE) { S.hold = null; S.holdDone = false; }
    if (bar === null) S.hold = null;
    prompt.classList.toggle('hidden', !msg || G.shopOpen); if (msg) prompt.innerHTML = msg;
    hold.classList.toggle('hidden', bar === null); if (bar !== null) hold.firstElementChild.style.width = (bar * 100).toFixed(0) + '%';
    if (S.panelOpen && performance.now() - S.lastPanel > 1000) { S.lastPanel = performance.now(); renderPanel(room); }
  }

  function hud(room, me) {
    $('coinsHud').innerHTML = `${ic('coin')}${fmt(me.coins)} <small>+${fmt(me.income)}/s${me.rebirths ? ` · R${me.rebirths}` : ''}</small>${me.rebirths < 10 ? `<div class="rbbar" title="Progresso até poder renascer"><u style="width:${Math.min(100, (me.coins / rebirthCost(me.rebirths)) * 100).toFixed(0)}%"></u></div>` : ''}${me.boost > 0 || me.cloak > 0 || me.luck > 0 ? `<div class="buffs">${me.boost > 0 ? `<span class="buff">Velocidade ${Math.ceil(me.boost)}s</span>` : ''}${me.cloak > 0 ? `<span class="buff">Invisível ${Math.ceil(me.cloak)}s</span>` : ''}${me.luck > 0 ? `<span class="buff">Sorte ${Math.ceil(me.luck)}s</span>` : ''}</div>` : ''}`;
    // ranking dos mais ricos + alerta de ladrão
    const rows = [...room.state.players.entries()].sort((a, b) => b[1].coins - a[1].coins).slice(0, 5).map(([id, q], i) => `<div class="rankrow ${id === room.sessionId ? 'me' : ''}"><small>${i + 1}</small>${esc(q.name)}${q.rebirths ? ` <small>R${q.rebirths}</small>` : ''}<b>${fmt(q.coins)}</b></div>`).join('');
    let qs = []; try { qs = JSON.parse(me.quests || '[]'); } catch { qs = []; }
    const qh = qs.map(([nm, pr, goal, rw]) => `<div class="qrow"><span>${esc(nm)}</span><i><u style="width:${Math.min(100, (pr / goal) * 100).toFixed(0)}%"></u></i><small>${fmt(pr)}/${fmt(goal)} · +${fmt(rw)}</small></div>`).join('');
    const rk = `<div class="bwhead" style="font-size:18px">RANKING</div>${rows}<div class="bwhead mhead" style="font-size:18px;margin-top:8px">MISSÕES</div>${qh}`; if (S.rankHtml !== rk) { S.rankHtml = rk; $('teamsBar').innerHTML = rk; }
    const arrow = $('thiefArrow'), th = me.stolenBy;
    let tgt = null, tlabel = ''; // seta: aponta para o ladrão que levou o seu pet; senão, para a sua base enquanto você carrega um pet roubado
    if (th) { const hp = holderPos(room, th); if (hp) { tgt = hp; tlabel = 'LADRÃO!'; } }
    else if (me.holding && me.plot >= 0) { const pl = G.meta.plots[me.plot]; if (pl) { tgt = { x: pl.cx + 0.5, z: pl.cz + 0.5 }; tlabel = 'SUA BASE'; } }
    if (tgt) { const ang = Math.atan2(-(tgt.x - G.body.x), -(tgt.z - G.body.z)) - G.yaw; arrow.classList.remove('hidden'); arrow.firstElementChild.style.transform = `rotate(${(-ang * 180 / Math.PI).toFixed(0)}deg)`; const lb = arrow.querySelector('b'); if (lb && lb.textContent !== tlabel) lb.textContent = tlabel; } else arrow.classList.add('hidden');
    const ownedN = [...room.state.pets.values()].filter((p) => p.owner === room.sessionId).length;
    return { txt: 'Steal a Pet', sub: me.holding ? 'Você está carregando um pet! Corra para a sua base!' : `Pets: ${ownedN}/${10 + (me.rebirths >= 1 ? 5 : 0)}` };
  }
  return { reset, buildDecor, attach, update, hud, onKey, closePanel, showHatch, S };
}
