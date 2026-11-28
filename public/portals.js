import * as THREE from 'three';
import { PETS } from '/shared/pets.js';
import { makeEgg, makePet } from './petmodels.js';

// Efeitos 3D dos portais do Hub: vórtice animado, partículas, objeto flutuante de cada modo e placa com jogadores online.
const TOP = 20;
const mk = (geo, color, o = {}) => new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color, emissive: o.emissive || 0x000000, emissiveIntensity: o.ei ?? 0.4 }));
const box = (w, h, d, color, o) => mk(new THREE.BoxGeometry(w, h, d), color, o);
const at = (m, x, y, z) => { m.position.set(x, y, z); return m; };

function nameplate(title, sub, color, locked) {
  const cv = document.createElement('canvas'); cv.width = 640; cv.height = 240; const g = cv.getContext('2d');
  const rr = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  g.fillStyle = '#0b0d1a'; rr(8, 8, 624, 224, 30); g.fill();
  g.fillStyle = '#232a4a'; rr(18, 18, 604, 204, 24); g.fill();
  g.fillStyle = color; rr(18, 18, 604, 26, 20); g.fill(); g.fillRect(18, 30, 604, 14);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.font = '700 74px "Lilita One", "Arial Rounded MT Bold", "Trebuchet MS", system-ui, sans-serif';
  g.lineWidth = 12; g.strokeStyle = '#0b0d1a'; g.strokeText(title, 320, 110); g.fillStyle = '#fff'; g.fillText(title, 320, 110);
  g.font = '700 42px "Lilita One", "Trebuchet MS", system-ui, sans-serif';
  if (!locked) { g.fillStyle = '#58d44b'; g.beginPath(); g.arc(210, 178, 11, 0, 7); g.fill(); }
  g.fillStyle = locked ? '#8a93aa' : '#cfd6ff'; g.fillText(sub, locked ? 320 : 345, 178);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false })); sp.scale.set(6.4, 2.4, 1); return sp;
}

function iconFor(p) {
  const g = new THREE.Group();
  if (p.id === 'bedwars') {
    g.add(at(box(1.7, 0.35, 2.4, '#8a5a2b'), 0, 0, 0));
    g.add(at(box(1.6, 0.4, 1.5, '#ff4d5e', { emissive: '#aa1a2a' }), 0, 0.35, 0.4));
    g.add(at(box(1.5, 0.3, 0.7, '#ffffff'), 0, 0.35, -0.75));
    [[-0.75, -1.05], [0.75, -1.05], [-0.75, 1.05], [0.75, 1.05]].forEach(([x, z]) => g.add(at(box(0.22, 0.4, 0.22, '#5a3515'), x, -0.35, z)));
    const sword = new THREE.Group(); sword.add(at(box(0.18, 1.6, 0.18, '#d8dde8'), 0, 0.3, 0)); sword.add(at(box(0.8, 0.16, 0.2, '#8a5a2b'), 0, -0.45, 0)); sword.position.set(1.6, 0.4, 0); sword.rotation.z = -0.5; g.add(sword);
  } else if (p.id === 'obby') {
    const pts = [[0, 0], [0.7, 0], [0.8, 0.15], [0.35, 0.3], [0.3, 0.9], [0.8, 1.1], [1.0, 1.7], [0.85, 1.9], [0, 1.9]].map(([x, y]) => new THREE.Vector2(x * 0.9, y * 0.9));
    const cup = new THREE.Mesh(new THREE.LatheGeometry(pts, 24), new THREE.MeshLambertMaterial({ color: '#ffd23f', emissive: '#aa7000', emissiveIntensity: 0.6 })); cup.position.y = -0.8; g.add(cup);
    const flag = at(box(0.9, 0.55, 0.06, '#ff4a6a', { emissive: '#aa1a3a' }), 0.55, 1.5, 0); const pole = at(box(0.07, 1.4, 0.07, '#e8e8ee'), 0.1, 1.15, 0); g.add(flag, pole);
  } else if (p.id === 'murder') {
    const blade = at(box(0.2, 1.7, 0.1, '#e8ecf5', { emissive: '#8890a8' }), 0, 0.45, 0); const guard = at(box(0.85, 0.16, 0.22, '#7a2a3a', { emissive: '#4a1020' }), 0, -0.4, 0); const grip = at(box(0.2, 0.55, 0.2, '#3a2418'), 0, -0.8, 0); const pom = at(box(0.3, 0.2, 0.3, '#ffd23f', { emissive: '#aa7000' }), 0, -1.15, 0);
    const knife = new THREE.Group(); knife.add(blade, guard, grip, pom); knife.rotation.z = -0.5; knife.position.set(-0.6, 0.1, 0); g.add(knife);
    const hat = new THREE.Group(); hat.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.1, 22), new THREE.MeshLambertMaterial({ color: '#2a2438' })), 0, 0, 0), at(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.58, 0.55, 22), new THREE.MeshLambertMaterial({ color: '#2a2438' })), 0, 0.3, 0), at(new THREE.Mesh(new THREE.CylinderGeometry(0.59, 0.59, 0.12, 22), new THREE.MeshLambertMaterial({ color: '#b57aff', emissive: '#6a2ab0', emissiveIntensity: 0.6 })), 0, 0.18, 0)); hat.position.set(0.85, -0.2, 0); hat.rotation.z = 0.25; g.add(hat);
  } else if (p.id === 'skywars') {
    const isl = new THREE.Group(); isl.add(at(box(2.2, 0.35, 2.2, '#6a4a2a'), 0, -0.45, 0), at(box(2.2, 0.2, 2.2, '#58c850', { emissive: '#206a20' }), 0, -0.2, 0), at(box(0.9, 0.7, 0.7, '#a8742f', { emissive: '#503010' }), 0.4, 0.2, 0.2));
    const sw = new THREE.Group(); sw.add(at(box(0.16, 1.5, 0.16, '#59e3ee', { emissive: '#1a8aa0' }), 0, 0.3, 0), at(box(0.7, 0.14, 0.18, '#8a5a2b'), 0, -0.4, 0)); sw.position.set(-1.1, 0.5, 0); sw.rotation.z = 0.5; g.add(isl, sw);
  } else if (p.id === 'oneblock') {
    const blk = at(box(1.7, 1.7, 1.7, '#6a4a2a'), 0, -0.3, 0); const top = at(box(1.72, 0.45, 1.72, '#58c850', { emissive: '#206a20' }), 0, 0.45, 0); const pick = new THREE.Group(); pick.add(at(box(0.14, 1.5, 0.14, '#8a5a2b'), 0, 0, 0), at(box(1.2, 0.2, 0.2, '#d8dde8', { emissive: '#505870' }), 0, 0.7, 0)); pick.position.set(1.5, 0.3, 0); pick.rotation.z = -0.5; g.add(blk, top, pick);
  } else if (p.id === 'stealpet') {
    const egg = makeEgg('#ff8ac0', '#ffffff'); egg.scale.setScalar(2.2); egg.position.set(-0.7, -0.9, 0); g.add(egg);
    const t = PETS.findIndex((x) => x.name === 'Raposinha'); const pet = makePet(t, { mut: 1 }); pet.scale.setScalar(1.7); pet.position.set(0.9, -0.9, 0.2); g.add(pet); g.userData.pet = pet;
  } else {
    const b = box(1.4, 1.1, 0.8, '#d9a21a'); b.position.y = -0.2; g.add(b); const sh = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.12, 8, 16, Math.PI), new THREE.MeshLambertMaterial({ color: '#9aa3bb' })); sh.position.y = 0.45; g.add(sh);
  }
  return g;
}

export function buildPortals(meta, group, shaders) {
  const list = [], cleanup = [];
  meta.portals.forEach((p) => {
    const open = !!p.room, col = new THREE.Color(open ? p.color : '#7a8099'), cx = p.x + 0.5, mm = p.dir === 1 ? -1 : 1, cz = p.z - 2 * mm;
    // vórtice
    const mat = new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, uniforms: { t: { value: 0 }, c: { value: col }, on: { value: open ? 1 : 0.25 } },
      vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec2 v; uniform float t; uniform vec3 c; uniform float on;
        void main(){ vec2 p = (v - 0.5) * 2.0; vec2 e = vec2(p.x, p.y * 0.62); float pr = length(e), a = atan(e.y, e.x);
          float s1 = sin(a * 4.0 + t * 2.2 - pr * 9.0), s2 = sin(a * 7.0 - t * 1.4 + pr * 6.0);
          float m = 0.5 + 0.28 * s1 + 0.22 * s2; float core = smoothstep(0.38, 0.0, pr);
          vec3 col = mix(c * 0.45, c + vec3(0.45), clamp(m, 0.0, 1.0)); col += core * vec3(1.0);
          float sq = pow(pow(abs(p.x), 4.0) + pow(abs(p.y), 4.0), 0.25); float edge = smoothstep(1.0, 0.82, sq); float ring = smoothstep(0.05, 0.0, abs(sq - 0.86)) * 0.6;
          gl_FragColor = vec4(col + ring, (edge * 0.92 + core * 0.2) * on); }` });
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(3, 5), mat); pane.position.set(cx, TOP + 2.5, cz); group.add(pane); shaders.push(mat);
    // brilho no chão (almofada de pouso)
    const padMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, c: { value: col } },
      vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 v; uniform float t; uniform vec3 c; void main(){ float r = length(v - 0.5) * 2.0; float w = 0.5 + 0.5 * sin(r * 10.0 - t * 3.0); gl_FragColor = vec4(c + 0.3, smoothstep(1.0, 0.2, r) * (0.25 + 0.3 * w)); }' });
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), padMat); pad.rotation.x = -Math.PI / 2; pad.position.set(p.x + 0.5, TOP + 0.04, p.z + 0.5 * mm); group.add(pad); shaders.push(padMat);
    // feixe de luz
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.9, 16, 24, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: open ? 0.14 : 0.05, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); beam.position.set(cx, TOP + 11, cz); group.add(beam);
    // partículas subindo pelo vão
    const n = 70, pos = new Float32Array(n * 3), seed = Array.from({ length: n }, () => [Math.random() * 6.28, 0.3 + Math.random() * 1.2, Math.random()]);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: col.clone().lerp(new THREE.Color('#fff'), 0.6), size: 0.22, transparent: true, opacity: open ? 0.9 : 0.3, depthWrite: false, blending: THREE.AdditiveBlending })); group.add(pts);
    // cristais orbitando o arco
    const orb = []; for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), new THREE.MeshBasicMaterial({ color: col.clone().lerp(new THREE.Color('#fff'), 0.4) })); c.scale.y = 1.5; group.add(c); orb.push(c); }
    // objeto flutuante do modo + placa
    const icon = iconFor(p); icon.position.set(cx, TOP + 11.2, cz); group.add(icon);
    let label = null, lastSub = '';
    const entry = { p, pane, beam, pts, geo, seed, orb, icon, cx, cz, open, label: null };
    const setSub = (sub) => { if (sub === lastSub) return; lastSub = sub; if (label) { group.remove(label); label.material.map.dispose(); label.material.dispose(); } label = nameplate(p.label, sub, p.color, !open); label.position.set(cx, TOP + 14.3, cz); group.add(label); entry.label = label; };
    setSub(open ? '0 jogando' : 'Em breve');
    entry.setSub = setSub; list.push(entry);
  });
  // placa do ranking do Steal a Pet, na frente do portal dele
  const sp = meta.portals.find((q) => q.id === 'stealpet');
  let board = null;
  if (sp) {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 300; const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true })); mesh.position.set(sp.x + 6.5, TOP + 2.6, sp.z + 4.2); group.add(mesh);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.2, 0.18), new THREE.MeshLambertMaterial({ color: '#3a2410' })); post.position.set(sp.x + 6.5, TOP + 1.1, sp.z + 4.3); group.add(post);
    const fm = (n) => (n >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n));
    board = (rows) => { const c = cv.getContext('2d'); c.clearRect(0, 0, 512, 300); c.fillStyle = '#0b0d1a'; c.beginPath(); c.roundRect(4, 4, 504, 292, 22); c.fill(); c.fillStyle = '#232a4a'; c.beginPath(); c.roundRect(12, 12, 488, 276, 16); c.fill(); c.fillStyle = '#ff9ac8'; c.fillRect(12, 12, 488, 46);
      c.font = '700 32px "Lilita One", system-ui, sans-serif'; c.textBaseline = 'middle'; c.textAlign = 'center'; c.fillStyle = '#0b0d1a'; c.fillText('TOP STEAL A PET', 256, 36);
      c.font = '700 26px "Lilita One", system-ui, sans-serif'; if (!rows.length) { c.fillStyle = '#9aa6c4'; c.fillText('Ninguém no ranking ainda', 256, 160); }
      rows.slice(0, 5).forEach((r, i) => { const y = 88 + i * 40; c.textAlign = 'left'; c.fillStyle = i === 0 ? '#ffe27a' : '#cfd6ff'; c.fillText(`${i + 1}. ${r.name}`, 30, y); c.textAlign = 'right'; c.fillStyle = '#7dffae'; c.fillText(`${fm(r.income)}/s`, 484, y); }); tex.needsUpdate = true; };
    board([]);
  }
  let tFetch = 0;
  async function refresh() { try { const c = await (await fetch('/api/modes')).json(); list.forEach((e) => { if (e.open) e.setSub(`${c[e.p.id] ?? 0} jogando`); }); } catch { /* offline */ } if (board) { try { board(await (await fetch('/api/top')).json()); } catch { /* offline */ } } }
  refresh();
  return {
    update(dt, clock, labelsOn = true) {
      tFetch += dt; if (tFetch > 5) { tFetch = 0; refresh(); }
      list.forEach((e, i) => {
        if (e.label) e.label.visible = labelsOn;
        e.icon.rotation.y = clock * 0.9 + i; e.icon.position.y = TOP + 11.2 + Math.sin(clock * 1.6 + i) * 0.3;
        e.icon.userData.pet?.userData.tick(dt, clock);
        e.orb.forEach((c, k) => { const a = clock * 1.3 + (k / 3) * Math.PI * 2; c.position.set(e.cx + Math.cos(a) * 3.2, TOP + 7.5 + Math.sin(clock * 2 + k) * 0.4, e.cz + Math.sin(a) * 0.8); c.rotation.y = a; });
        const pa = e.geo.attributes.position;
        for (let k = 0; k < e.seed.length; k++) { const s = e.seed[k], f = (clock * 0.28 * s[1] + s[2]) % 1, rad = (1 - f) * 1.3 * s[1] * 0.9, ang = s[0] + clock * 1.2; pa.setXYZ(k, e.cx + Math.cos(ang) * rad, TOP + 0.4 + f * 4.6, e.cz + Math.sin(ang) * rad * 0.4); }
        pa.needsUpdate = true;
        e.beam.material.opacity = (e.open ? 0.13 : 0.05) * (0.8 + Math.sin(clock * 2 + i) * 0.2);
      });
    },
  };
}
