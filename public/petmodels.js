import * as THREE from 'three';
import { PETS, RARITIES, MUTATIONS } from '/shared/pets.js';

// Gerador procedural de criaturas 3D orgânicas (sem cubos): elipsoides suaves, tubos ao longo de curvas,
// superfícies de revolução e formas curvas, com sombreamento toon, contorno e olhos brilhantes.
// Frente do modelo = +z. Altura normalizada em ~1 unidade.

// ---------- materiais ----------
const gradientMap = (() => {
  const t = new THREE.DataTexture(new Uint8Array([105, 175, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
})();
const outlineMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  uniforms: { t: { value: 0.022 } },
  vertexShader: 'uniform float t; void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normalize(normal) * t, 1.0); }',
  fragmentShader: 'void main(){ gl_FragColor = vec4(0.10, 0.07, 0.17, 1.0); }',
});
const C = (c) => new THREE.Color(c);

function toon(color, o = {}) {
  const m = new THREE.MeshToonMaterial({ color: C(color), gradientMap, map: o.map || null, side: o.double ? THREE.DoubleSide : THREE.FrontSide, transparent: o.opacity != null, opacity: o.opacity ?? 1 });
  if (o.emissive) { m.emissive = C(o.emissive); m.emissiveIntensity = o.ei ?? 0.8; }
  return m;
}

// ---------- geometrias orgânicas ----------
function ell(rx, ry, rz, seg = 28) {
  const g = new THREE.SphereGeometry(1, seg, Math.max(12, seg >> 1));
  g.scale(rx, ry, rz); g.computeVertexNormals(); return g;
}
function lathe(points, seg = 28) { const g = new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), seg); g.computeVertexNormals(); return g; }
function tube(pts, r, seg = 24, rad = 10, taper = null) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(curve, seg, r, rad, false);
  if (taper) { // afina a ponta
    const pos = g.attributes.position, n = seg + 1, per = rad + 1;
    for (let i = 0; i < n; i++) {
      const k = 1 - (1 - taper) * (i / (n - 1)), c = curve.getPoint(i / (n - 1));
      for (let j = 0; j < per; j++) { const idx = i * per + j; pos.setXYZ(idx, c.x + (pos.getX(idx) - c.x) * k, c.y + (pos.getY(idx) - c.y) * k, c.z + (pos.getZ(idx) - c.z) * k); }
    }
    g.computeVertexNormals();
  }
  return g;
}
function cone(r, h, seg = 18) { const g = new THREE.ConeGeometry(r, h, seg); g.translate(0, h / 2, 0); g.computeVertexNormals(); return g; } // base em y=0
function leaf(w, h) { // folha/pena em forma de gota
  const s = new THREE.Shape(); s.moveTo(0, 0); s.bezierCurveTo(w, h * 0.25, w * 0.9, h * 0.8, 0, h); s.bezierCurveTo(-w * 0.9, h * 0.8, -w, h * 0.25, 0, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 3, curveSegments: 16 }); g.center(); g.computeVertexNormals(); return g;
}

// ---------- texturas de pelagem ----------
function bodyTexture(c1, c2, c3, o) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const g = cv.getContext('2d');
  g.fillStyle = c1; g.fillRect(0, 0, 256, 128);
  // barriga clara (mancha na frente e gradiente inferior)
  const grad = g.createLinearGradient(0, 128, 0, 60); grad.addColorStop(0, c2); grad.addColorStop(1, 'rgba(255,255,255,0)'); g.globalAlpha = 0.9; g.fillStyle = grad; g.fillRect(0, 60, 256, 68); g.globalAlpha = 1;
  g.fillStyle = c2; g.beginPath(); g.ellipse(64, 78, 26, 38, 0, 0, Math.PI * 2); g.fill(); // frente (u=0.25)
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  if (o.spots) { g.fillStyle = c3; g.globalAlpha = 0.55; for (let i = 0; i < 26; i++) { g.beginPath(); g.ellipse(rnd() * 256, 10 + rnd() * 70, 5 + rnd() * 9, 4 + rnd() * 7, 0, 0, 7); g.fill(); } g.globalAlpha = 1; }
  if (o.stripes) { g.fillStyle = c2; g.globalAlpha = 0.9; for (let x = 0; x < 256; x += 36) g.fillRect(x, 0, 16, 128); g.globalAlpha = 1; }
  if (o.galaxy) { g.fillStyle = c3; g.globalAlpha = 0.5; for (let i = 0; i < 90; i++) { g.beginPath(); g.arc(rnd() * 256, rnd() * 128, rnd() * 2.2, 0, 7); g.fill(); } g.globalAlpha = 1; }
  if (o.stars) { g.fillStyle = c3; for (let i = 0; i < 16; i++) { const x = rnd() * 256, y = 10 + rnd() * 80; g.beginPath(); g.arc(x, y, 3 + rnd() * 3, 0, 7); g.fill(); } }
  if (o.stone) { g.fillStyle = c2; g.globalAlpha = 0.5; for (let i = 0; i < 40; i++) g.fillRect(rnd() * 256, rnd() * 128, 14 * rnd() + 4, 3); g.globalAlpha = 1; }
  if (o.fur) { g.strokeStyle = c2; g.globalAlpha = 0.55; for (let i = 0; i < 140; i++) { const x = rnd() * 256, y = rnd() * 128; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 3, y + 9); g.stroke(); } g.globalAlpha = 1; }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// ---------- construtor base ----------
class Rig {
  constructor(def) {
    this.def = def; this.o = def.opts; this.root = new THREE.Group(); this.bodyMats = []; this.anim = []; this.glowMats = [];
    this.c1 = def.c1; this.c2 = def.c2; this.c3 = def.c3;
    this.mBody = this.track(toon('#ffffff', { map: bodyTexture(def.c1, def.c2, def.c3, def.opts) }));
    this.mC1 = this.track(toon(def.c1)); this.mC2 = this.track(toon(def.c2)); this.mC3 = toon(def.c3);
  }
  track(m) { this.bodyMats.push(m); return m; }
  add(parent, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], { outline = true, scale = null } = {}) {
    const m = new THREE.Mesh(geo, mat); m.position.set(...pos); m.rotation.set(...rot); if (scale) m.scale.set(...scale);
    if (outline && !mat.transparent) { const o = new THREE.Mesh(geo, outlineMat); m.add(o); }
    parent.add(m); return m;
  }
  eyes(parent, pos, spread, size, style = 'cute') {
    const wh = toon('#ffffff'), dk = toon('#15101f'), hl = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const pairs = [];
    [-1, 1].forEach((s) => {
      const g = new THREE.Group(); g.position.set(pos[0] + s * spread, pos[1], pos[2]); parent.add(g);
      const keep = (m) => { m.userData.keep = true; return m; };
      keep(this.add(g, ell(size, size * 1.15, size * 0.55), wh, [0, 0, 0], [0, 0, 0], { outline: false }));
      keep(this.add(g, ell(size * 0.72, size * 0.88, size * 0.4), dk, [0, -size * 0.05, size * 0.3], [0, 0, 0], { outline: false }));
      keep(this.add(g, ell(size * 0.24, size * 0.28, size * 0.2), hl, [s * -size * 0.2, size * 0.28, size * 0.52], [0, 0, 0], { outline: false }));
      keep(this.add(g, ell(size * 0.12, size * 0.13, size * 0.1), hl, [s * size * 0.22, -size * 0.2, size * 0.5], [0, 0, 0], { outline: false }));
      pairs.push(g);
    });
    this.anim.push((dt, t) => { const k = Math.sin(t * 1.3 + this.phase) > 0.985 ? 0.1 : 1; pairs.forEach((g) => (g.scale.y += (k - g.scale.y) * 0.5)); });
    return pairs;
  }
  blush(parent, pos, spread, r = 0.07) { [-1, 1].forEach((s) => this.add(parent, ell(r, r * 0.65, r * 0.2), toon('#ff8fa8', { opacity: 0.85 }), [pos[0] + s * spread, pos[1], pos[2]], [0, s * 0.35, 0], { outline: false })); }
  nose(parent, pos, r = 0.035, color = '#2a1b2e') { return this.add(parent, ell(r * 1.2, r, r), toon(color), pos, [0, 0, 0], { outline: false }); }
  smile(parent, pos, r = 0.05) {
    const g = new THREE.TorusGeometry(r, 0.008, 6, 16, Math.PI); const m = new THREE.Mesh(g, toon('#2a1b2e')); m.rotation.z = Math.PI; m.position.set(...pos); parent.add(m);
  }
}

// ---------- partes reutilizáveis ----------
function earsFor(rig, head, o, headR, c1, c2) {
  const type = o.ears; if (!type || type === 'none') return [];
  const out = [], inner = toon(rig.def.c3 || '#ffb3c1');
  [-1, 1].forEach((s) => {
    const pv = new THREE.Group(); pv.position.set(s * headR[0] * 0.55, headR[1] * 0.78, -headR[2] * 0.05); head.add(pv); out.push(pv);
    if (type === 'long') { pv.rotation.z = -s * 0.25; rig.add(pv, ell(0.075, 0.3, 0.05), rig.mC1, [0, 0.26, 0]); rig.add(pv, ell(0.04, 0.22, 0.03), inner, [0, 0.25, 0.035], [0, 0, 0], { outline: false }); }
    else if (type === 'round') { rig.add(pv, ell(0.13, 0.13, 0.06), rig.mC1, [s * 0.04, 0.06, 0]); rig.add(pv, ell(0.07, 0.07, 0.04), inner, [s * 0.04, 0.06, 0.04], [0, 0, 0], { outline: false }); pv.position.x += s * 0.06; }
    else if (type === 'point') { pv.rotation.z = -s * 0.3; rig.add(pv, cone(0.12, 0.28), rig.mC1, [0, 0, 0]); rig.add(pv, cone(0.065, 0.2), inner, [0, 0.01, 0.045], [0, 0, 0], { outline: false }); }
    else if (type === 'floppy') { pv.rotation.z = -s * 0.9; rig.add(pv, ell(0.1, 0.19, 0.045), rig.mC1, [0, 0.0, 0]); }
    else if (type === 'tufts') { pv.rotation.z = -s * 0.5; rig.add(pv, cone(0.09, 0.22), rig.mC1, [0, 0, 0]); }
  });
  return out;
}
function tailFor(rig, parent, o, pos, c) {
  const type = o.tail || 'none'; if (type === 'none') return null;
  const pv = new THREE.Group(); pv.position.set(...pos); parent.add(pv);
  const n = Number(o.tails) || 1;
  for (let i = 0; i < n; i++) {
    const g = new THREE.Group(); g.rotation.y = (i - (n - 1) / 2) * 0.55; pv.add(g);
    if (type === 'ball') rig.add(g, ell(0.13, 0.13, 0.13), rig.mC2, [0, 0.02, -0.1]);
    else if (type === 'thin') rig.add(g, tube([[0, 0, 0], [0, 0.08, -0.2], [0.12, 0.16, -0.38], [0.2, 0.3, -0.42]], 0.028, 16, 8, 0.6), toon(rig.def.c3), [0, 0, 0]);
    else if (type === 'curve') rig.add(g, tube([[0, 0, 0], [0, 0.1, -0.18], [0, 0.32, -0.28], [0, 0.5, -0.12], [0, 0.55, 0.02]], 0.05, 22, 8, 0.55), rig.mC1, [0, 0, 0]);
    else if (type === 'thick') rig.add(g, tube([[0, 0, 0], [0, 0.02, -0.25], [0, 0.08, -0.5]], 0.11, 14, 10, 0.25), rig.mC1, [0, 0, 0]);
    else if (type === 'curl') rig.add(g, tube([[0, 0, 0], [0.08, 0.1, -0.08], [0.0, 0.2, -0.1], [-0.06, 0.12, -0.04]], 0.03, 16, 8), rig.mC1, [0, 0, 0]);
    else if (type === 'tuft') { rig.add(g, tube([[0, 0, 0], [0, 0.08, -0.25], [0, 0.2, -0.45]], 0.035, 14, 8), rig.mC1, [0, 0, 0]); rig.add(g, ell(0.09, 0.09, 0.14), rig.mC3, [0, 0.2, -0.5]); }
    else if (type === 'flame') { const f = toon('#ffa21f', { emissive: '#ff6a00', ei: 1 }), f2 = toon('#ffe27a', { emissive: '#ffd24a', ei: 1 }); rig.add(g, cone(0.15, 0.5), f, [0, 0.0, -0.16], [-1.0, 0, 0], { outline: false }); rig.add(g, cone(0.09, 0.34), f2, [0, 0.0, -0.18], [-1.0, 0, 0], { outline: false }); }
    else if (type === 'comet') { rig.add(g, tube([[0, 0, 0], [0, 0.18, -0.3], [0, 0.4, -0.5]], 0.07, 16, 8, 0.2), rig.mC1, [0, 0, 0]); rig.add(g, ell(0.12, 0.12, 0.12), toon(rig.def.c3, { emissive: rig.def.c3, ei: 1 }), [0, 0.42, -0.52], [0, 0, 0], { outline: false }); }
    else if (type === 'huge') rig.add(g, ell(0.2, 0.42, 0.28), rig.mC1, [0, 0.35, -0.2], [0.35, 0, 0]);
    else { // bushy / ringed
      const big = new THREE.Group(); g.add(big); big.rotation.x = -0.9;
      rig.add(big, ell(0.15, 0.15, 0.38), rig.mC1, [0, 0, 0.3]);
      rig.add(big, ell(0.1, 0.1, 0.17), type === 'ringed' ? rig.mC3 : rig.mC2, [0, 0, 0.58]);
      if (type === 'ringed') { [0.12, 0.28, 0.44].forEach((z) => { const tor = new THREE.Mesh(new THREE.TorusGeometry(0.15 - z * 0.12, 0.03, 8, 20), rig.mC3); tor.position.z = z; big.add(tor); }); }
    }
  }
  return pv;
}
function snoutFor(rig, head, o, hr) {
  const t = o.snout || 'short'; const z = hr[2];
  if (t === 'long') { rig.add(head, ell(0.12, 0.1, 0.22), rig.mC2, [0, -hr[1] * 0.28, z * 0.82]); rig.nose(head, [0, -hr[1] * 0.1, z * 1.18], 0.04); }
  else if (t === 'blunt') { rig.add(head, ell(0.2, 0.15, 0.14), rig.mC2, [0, -hr[1] * 0.3, z * 0.82]); rig.nose(head, [0, -hr[1] * 0.12, z * 0.98], 0.045); }
  else if (t === 'pig') { rig.add(head, new THREE.CylinderGeometry(0.11, 0.11, 0.1, 20), rig.mC2, [0, -hr[1] * 0.25, z * 0.98], [Math.PI / 2, 0, 0]); [-1, 1].forEach((s) => rig.add(head, ell(0.018, 0.028, 0.012), toon('#8a3a4a'), [s * 0.04, -hr[1] * 0.25, z * 0.98 + 0.052], [0, 0, 0], { outline: false })); }
  else { rig.add(head, ell(0.11, 0.08, 0.1), rig.mC2, [0, -hr[1] * 0.3, z * 0.85]); rig.nose(head, [0, -hr[1] * 0.2, z * 0.95], 0.032); rig.smile(head, [0, -hr[1] * 0.4, z * 0.92], 0.045); }
}
function hornsFor(rig, head, hr, big = false, color = null) {
  [-1, 1].forEach((s) => { const pv = new THREE.Group(); pv.position.set(s * hr[0] * 0.5, hr[1] * 0.85, 0); pv.rotation.z = -s * 0.5; head.add(pv); rig.add(pv, cone(big ? 0.09 : 0.065, big ? 0.34 : 0.24), color ? toon(color) : rig.mC3, [0, 0, 0], [-0.25, 0, 0]); });
}
function antlers(rig, head, hr, blossoms = false) {
  const col = toon(rig.def.c3);
  [-1, 1].forEach((s) => {
    const g = new THREE.Group(); g.position.set(s * hr[0] * 0.5, hr[1] * 0.85, -0.02); head.add(g);
    rig.add(g, tube([[0, 0, 0], [s * 0.05, 0.14, 0], [s * 0.12, 0.28, 0], [s * 0.16, 0.4, 0]], 0.022, 14, 6, 0.6), col, [0, 0, 0]);
    rig.add(g, tube([[s * 0.07, 0.16, 0], [s * 0.18, 0.22, 0], [s * 0.26, 0.3, 0]], 0.016, 10, 6, 0.6), col, [0, 0, 0]);
    rig.add(g, tube([[s * 0.11, 0.28, 0], [s * 0.2, 0.36, 0], [s * 0.27, 0.46, 0]], 0.014, 10, 6, 0.6), col, [0, 0, 0]);
    if (blossoms) [[0.16, 0.4], [0.26, 0.3], [0.27, 0.46]].forEach(([x, y]) => rig.add(g, ell(0.035, 0.035, 0.035), toon('#ff9ac8'), [s * x, y, 0], [0, 0, 0], { outline: false }));
  });
}
function batWing(rig, side, color, size = 1) {
  const g = new THREE.Group();
  const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(0.25 * size, 0.38 * size, 0.62 * size, 0.42 * size);
  s.quadraticCurveTo(0.55 * size, 0.28 * size, 0.7 * size, 0.18 * size); s.quadraticCurveTo(0.52 * size, 0.14 * size, 0.55 * size, -0.02 * size);
  s.quadraticCurveTo(0.34 * size, 0.04 * size, 0.3 * size, -0.2 * size); s.quadraticCurveTo(0.14 * size, -0.05 * size, 0, -0.12 * size); s.lineTo(0, 0);
  const geo = new THREE.ShapeGeometry(s, 14); geo.computeVertexNormals();
  const mem = new THREE.Mesh(geo, toon(color, { double: true })); g.add(mem);
  const bone = new THREE.Mesh(tube([[0, 0, 0], [0.22 * size, 0.2 * size, 0], [0.6 * size, 0.4 * size, 0]], 0.018, 12, 6), rig.mC3); g.add(bone);
  g.scale.x = side; return g;
}
function featherWing(rig, side, color, size = 1) {
  const g = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const f = new THREE.Mesh(ell(0.07 * size, (0.42 - i * 0.04) * size, 0.03), toon(i % 2 ? color : rig.def.c2));
    f.position.set(side * (0.08 + i * 0.05) * size, (0.18 - i * 0.05) * size, -i * 0.012); f.rotation.z = side * (-0.6 - i * 0.28);
    const o = new THREE.Mesh(f.geometry, outlineMat); f.add(o); g.add(f);
  }
  return g;
}
function crystalCluster(rig, parent, pos, color = '#7fe9ff', n = 4, s = 1) {
  const m = toon(color, { emissive: color, ei: 0.5, opacity: 0.92 });
  for (let i = 0; i < n; i++) {
    const c = new THREE.Mesh(cone(0.05 * s, (0.2 + (i % 2) * 0.12) * s, 6), m); c.position.set(pos[0] + (i - n / 2) * 0.05 * s, pos[1], pos[2] + (i % 2) * 0.04); c.rotation.set((i - n / 2) * 0.22, 0, (i - n / 2) * 0.3); parent.add(c);
  }
}
function crownMesh(rig, parent, pos, s = 1) {
  const gold = toon('#ffd24a', { emissive: '#ffb300', ei: 0.4 });
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.13 * s, 0.026 * s, 8, 24), gold); band.rotation.x = Math.PI / 2; band.position.set(...pos); parent.add(band);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2, c = new THREE.Mesh(cone(0.032 * s, 0.1 * s, 8), gold); c.position.set(pos[0] + Math.cos(a) * 0.13 * s, pos[1] + 0.02, pos[2] + Math.sin(a) * 0.13 * s); parent.add(c); }
}
function haloMesh(parent, pos, s = 1) {
  const m = new THREE.Mesh(new THREE.TorusGeometry(0.17 * s, 0.022 * s, 8, 32), new THREE.MeshBasicMaterial({ color: 0xfff1a0 })); m.rotation.x = Math.PI / 2; m.position.set(...pos); parent.add(m); return m;
}
function hatMesh(rig, parent, pos, o, hr) {
  const kind = o.hat;
  if (o.hat && (rig.def.name === 'Bruxo' || rig.def.name === 'Gato Coringa')) {
    // chapéu de bruxo/palhaço: cone com aba
    const g = new THREE.Group(); g.position.set(...pos);
    rig.add(g, cone(0.17, 0.42), toon(rig.def.c3), [0, 0.02, 0], [-0.15, 0, 0.1]);
    const brim = rig.add(g, new THREE.CylinderGeometry(0.26, 0.26, 0.03, 28), toon(rig.def.c3), [0, 0.0, 0]); brim.scale.set(1, 1, 1);
    parent.add(g);
  } else if (rig.def.name === 'Tanuki') {
    rig.add(parent, ell(0.16, 0.06, 0.12), toon('#5aa84a'), [pos[0], pos[1] + 0.03, pos[2]], [0.2, 0.3, 0.2]);
  } else {
    // gorro do duende
    rig.add(parent, cone(0.17, 0.4), toon('#d9462a'), [pos[0], pos[1], pos[2]], [-0.2, 0, 0.1]);
    rig.add(parent, new THREE.TorusGeometry(0.16, 0.035, 8, 24), toon('#ffffff'), [pos[0], pos[1] + 0.02, pos[2]], [Math.PI / 2, 0, 0]);
  }
}

// ---------- arquétipos ----------
const ARCH = {
  bunny: { body: [0.36, 0.33, 0.42], head: [0.34, 0.3, 0.3], legH: 0.18, leg: 0.085, ears: 'long', tail: 'ball', neck: 0 },
  cat: { body: [0.3, 0.28, 0.44], head: [0.33, 0.28, 0.28], legH: 0.22, leg: 0.075, ears: 'point', tail: 'curve', neck: 0 },
  fox: { body: [0.3, 0.28, 0.44], head: [0.3, 0.26, 0.27], legH: 0.24, leg: 0.07, ears: 'point', tail: 'bushy', neck: 0 },
  bear: { body: [0.44, 0.4, 0.46], head: [0.36, 0.32, 0.3], legH: 0.2, leg: 0.12, ears: 'round', tail: 'ball', neck: 0 },
  deer: { body: [0.3, 0.3, 0.5], head: [0.24, 0.24, 0.3], legH: 0.42, leg: 0.05, ears: 'point', tail: 'ball', neck: 0.28 },
  hedgehog: { body: [0.4, 0.34, 0.44], head: [0.26, 0.24, 0.3], legH: 0.14, leg: 0.07, ears: 'round', tail: 'none', neck: 0 },
  dragon: { body: [0.36, 0.34, 0.5], head: [0.3, 0.26, 0.3], legH: 0.2, leg: 0.09, ears: 'none', tail: 'none', neck: 0.1 },
};

function buildQuad(rig, A) {
  const o = { ...rig.o }; const { def } = rig;
  const a = { ...A, ears: o.ears ?? A.ears, tail: o.tail ?? A.tail };
  Object.assign(o, { ears: a.ears, tail: a.tail });
  const small = o.small ? 0.78 : 1, big = o.big ? 1.2 : 1, long = o.long ? 1.15 : 1;
  const bd = a.body.map((v) => v * small * big), bodyY = a.legH + bd[1] * 0.8;
  const body = new THREE.Group(); body.position.y = 0; rig.root.add(body);
  const torso = rig.add(body, ell(bd[0], bd[1], bd[2] * long, 32), rig.mBody, [0, bodyY, 0]);
  // pernas e patas
  const legs = [];
  [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(([sx, sz]) => {
    const pv = new THREE.Group(); pv.position.set(sx * bd[0] * 0.62, bodyY - bd[1] * 0.35, sz * bd[2] * 0.58 * long); body.add(pv); legs.push(pv);
    rig.add(pv, new THREE.CapsuleGeometry(a.leg, a.legH * 0.9, 6, 12), o.patch ? rig.mC3 : rig.mC1, [0, -a.legH * 0.5, 0]);
    rig.add(pv, ell(a.leg * 1.25, a.leg * 0.7, a.leg * 1.6), o.patch ? rig.mC3 : rig.mC2, [0, -a.legH * 0.98, a.leg * 0.5]);
  });
  // pescoço (cervo/dragão) e cabeça
  const hr = a.head.map((v) => v * small * big);
  const neckLen = a.neck, headPos = [0, bodyY + bd[1] * 0.55 + neckLen * 0.9 + hr[1] * 0.45, bd[2] * long * 0.62 + neckLen * 0.4];
  if (neckLen > 0) rig.add(body, tube([[0, bodyY + bd[1] * 0.2, bd[2] * long * 0.4], [0, bodyY + bd[1] * 0.5 + neckLen * 0.5, bd[2] * long * 0.5 + neckLen * 0.25], headPos], hr[0] * 0.55, 14, 12), rig.mBody, [0, 0, 0]);
  const head = new THREE.Group(); head.position.set(...headPos); body.add(head);
  rig.add(head, ell(hr[0], hr[1], hr[2], 32), rig.mBody, [0, 0, 0]);
  if (o.mask) rig.add(head, ell(hr[0] * 0.98, hr[1] * 0.22, hr[2] * 0.6), toon('#222028'), [0, hr[1] * 0.06, hr[2] * 0.58], [0, 0, 0], { outline: false });
  const eyeY = hr[1] * 0.1, eyeZ = hr[2] * 0.82;
  if (o.patch) [-1, 1].forEach((s) => rig.add(head, ell(0.075, 0.1, 0.04), rig.mC3, [s * hr[0] * 0.42, eyeY, eyeZ * 0.96], [0, s * 0.35, s * -0.3], { outline: false }));
  rig.eyes(head, [0, eyeY, eyeZ], hr[0] * 0.42, Math.min(0.085, hr[0] * 0.25));
  snoutFor(rig, head, o, hr);
  if (o.blush || def.arch === 'bunny' || def.arch === 'cat') rig.blush(head, [0, -hr[1] * 0.18, hr[2] * 0.84], hr[0] * 0.66);
  const ears = earsFor(rig, head, o, hr);
  if (o.horns) hornsFor(rig, head, hr, !!o.big, def.arch === 'dragon' ? null : (def.name.startsWith('Yeti') ? '#9fd8ff' : null));
  if (o.antlers) antlers(rig, head, hr, !!o.blossoms);
  if (o.fangs) [-1, 1].forEach((s) => rig.add(head, cone(0.025, 0.07, 8), toon('#ffffff'), [s * 0.05, -hr[1] * 0.42, hr[2] * 0.88], [Math.PI, 0, 0], { outline: false }));
  if (o.tusks) [-1, 1].forEach((s) => rig.add(head, cone(0.03, 0.12, 8), toon('#fffbe8'), [s * 0.07, -hr[1] * 0.42, hr[2] * 0.86], [0.1, 0, s * 0.35], { outline: false }));
  if (o.mane) { for (let i = 0; i < 14; i++) { const ang = (i / 14) * Math.PI * 2; rig.add(head, ell(0.1, 0.13, 0.1), rig.mC3, [Math.cos(ang) * hr[0] * 0.85, Math.sin(ang) * hr[1] * 0.85, -hr[2] * 0.25], [0, 0, 0], { outline: true }); } }
  if (o.horse) { for (let i = 0; i < 6; i++) rig.add(body, ell(0.07, 0.11, 0.08), rig.mC3, [0, bodyY + bd[1] * 0.7 + neckLen * (1 - i / 6) * 0.9 - i * 0.015, bd[2] * long * (0.2 + i * 0.07) - 0.1 * (i / 6)], [0, 0, 0]); }
  if (o.leaf) rig.add(head, leaf(0.09, 0.2), toon('#6ac85a'), [0, hr[1] * 0.95, 0], [0.2, 0, 0.4]);
  if (o.hat) hatMesh(rig, head, [0, hr[1] * 0.92, 0], o, hr);
  if (o.helmet) { const hm = new THREE.Mesh(ell(hr[0] * 1.35, hr[1] * 1.4, hr[2] * 1.35), new THREE.MeshToonMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.28, gradientMap })); head.add(hm); const ring = new THREE.Mesh(new THREE.TorusGeometry(hr[0] * 1.15, 0.03, 8, 24), toon('#e8eeff')); ring.rotation.x = Math.PI / 2; ring.position.y = -hr[1] * 0.9; head.add(ring); }
  if (o.crown) crownMesh(rig, head, [0, hr[1] * 0.98, 0]);
  if (o.stripes && !o.patch) { /* listras vêm da textura */ }
  const tail = tailFor(rig, body, o, [0, bodyY + (def.arch === 'dragon' ? -0.04 : 0.02), -bd[2] * long * 0.92], a);
  // dragão: cauda comprida + espinhos + asas
  let wings = [];
  if (def.arch === 'dragon') {
    const tl = tube([[0, bodyY - 0.05, -bd[2] * 0.7], [0, bodyY - 0.08, -bd[2] - 0.2], [0.1, bodyY, -bd[2] - 0.45], [0.08, bodyY + 0.12, -bd[2] - 0.62]], 0.12 * small, 24, 12, 0.18);
    rig.add(body, tl, rig.mBody, [0, 0, 0]);
    rig.add(body, cone(0.09, 0.2), rig.mC3, [0.08, bodyY + 0.12, -bd[2] - 0.64], [-1.4, 0, 0]);
    if (o.spikes || !o.small) for (let i = 0; i < 6; i++) rig.add(body, cone(0.045 - i * 0.003, 0.13), rig.mC3, [0, bodyY + bd[1] * 0.95 - i * 0.015, bd[2] * 0.5 - i * bd[2] * 0.2], [-0.2 * (i / 3), 0, 0]);
    if (!o.horns) hornsFor(rig, head, hr);
    if (o.crystals) crystalCluster(rig, body, [0, bodyY + bd[1] * 0.9, -0.05], def.c3 === '#ffffff' ? '#8fe3ff' : def.c3, 5, 1.1);
    if (o.stone) rig.add(body, ell(0.12, 0.08, 0.14), rig.mC2, [0.15, bodyY + bd[1] * 0.7, 0.1], [0, 0, 0]);
  }
  if (o.wings) {
    const makeW = def.arch === 'dragon' || o.bat ? batWing : (o.bigwings ? featherWing : featherWing);
    [-1, 1].forEach((s) => {
      const pv = new THREE.Group(); pv.position.set(s * bd[0] * 0.55, bodyY + bd[1] * 0.45, -0.02); body.add(pv); pv.rotation.y = s * -0.4;
      const w = makeW(rig, s, def.arch === 'dragon' ? def.c2 : def.c1, (o.small ? 0.7 : 1) * (o.bigwings ? 1.35 : 1)); pv.add(w); wings.push({ pv, s });
    });
    rig.anim.push((dt, t) => wings.forEach(({ pv, s }) => (pv.rotation.z = s * (-0.15 + Math.sin(t * 5 + rig.phase) * 0.28))));
  }
  if (o.spikes && def.arch === 'hedgehog') {
    for (let i = 0; i < 60; i++) {
      const th = Math.random() * 1.2 + 0.1, ph = (i / 60) * Math.PI * 2 * 3.1; const r = [bd[0] * 1.02, bd[1] * 1.02, bd[2] * 1.02];
      const dir = new THREE.Vector3(Math.sin(th) * Math.cos(ph) * r[0], Math.cos(th) * r[1], -Math.abs(Math.sin(th) * Math.sin(ph)) * r[2] * 0.9);
      const c = new THREE.Mesh(cone(0.045, 0.2, 6), i % 3 ? rig.mC3 : rig.mC1); c.position.set(dir.x, bodyY + dir.y * 0.95, dir.z * 1.0 - 0.02); c.lookAt(c.position.clone().add(new THREE.Vector3(dir.x, dir.y, dir.z * 1.0))); c.rotateX(Math.PI / 2);
      body.add(c); c.add(new THREE.Mesh(c.geometry, outlineMat));
    }
  }
  if (o.crystals && def.arch !== 'dragon') crystalCluster(rig, body, [0, bodyY + bd[1] * 0.85, -0.05], def.c3, 5, 1.0);
  if (o.gems) crystalCluster(rig, body, [0, bodyY + bd[1] * 0.85, -0.1], def.c3, 4, 0.9);
  if (o.blossoms && def.arch !== 'deer') { /* já em antlers */ }
  if (o.skeleton) for (let i = 0; i < 4; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(bd[1] * 0.86, 0.018, 8, 20, Math.PI), toon('#d8d4c4')); r.position.set(0, bodyY, bd[2] * (0.5 - i * 0.3)); r.rotation.y = Math.PI / 2; body.add(r); }
  if (o.flame && def.arch === 'dragon') for (let i = 0; i < 2; i++) rig.add(head, cone(0.06 - i * 0.02, 0.2), toon('#ffb21f', { emissive: '#ff6a00', ei: 1 }), [0, -hr[1] * 0.3, hr[2] * 1.1], [Math.PI / 2 - 0.2, 0, 0], { outline: false });
  // animações
  rig.anim.push((dt, t) => {
    const b = Math.sin(t * 2.2 + rig.phase);
    body.position.y = b * 0.012; head.rotation.x = Math.sin(t * 1.5 + rig.phase) * 0.06; head.rotation.y = Math.sin(t * 0.9 + rig.phase) * 0.18;
    ears.forEach((e, i) => (e.rotation.x = Math.sin(t * 3 + i + rig.phase) * 0.06));
    if (tail) tail.rotation.y = Math.sin(t * 3.2 + rig.phase) * 0.35;
  });
}

function buildUpright(rig) {
  const { def } = rig, o = rig.o, owl = def.arch === 'owl', body = new THREE.Group(); rig.root.add(body);
  const profile = [[0, 0], [0.26, 0.02], [0.42, 0.18], [0.46, 0.42], [0.38, 0.7], [0.22, 0.92], [0.0, 1.0]];
  const egg = rig.add(body, lathe(profile, 36), rig.mBody, [0, 0.04, 0]);
  rig.add(body, ell(0.29, 0.38, 0.14), rig.mC2, [0, 0.45, 0.34], [0.08, 0, 0], { outline: false });
  const head = new THREE.Group(); head.position.set(0, owl ? 0.82 : 0.98, owl ? 0.1 : 0.04); body.add(head);
  if (!owl) rig.add(head, ell(0.32, 0.29, 0.3, 32), rig.mBody, [0, 0.06, 0]);
  const eyeY = owl ? 0.0 : 0.08;
  if (owl) { [-1, 1].forEach((s) => { rig.add(head, ell(0.17, 0.17, 0.05), rig.mC2, [s * 0.15, eyeY + 0.12, 0.32], [0, 0, 0], { outline: false }); }); rig.eyes(head, [0, eyeY + 0.12, 0.34], 0.15, 0.1); }
  else rig.eyes(head, [0, eyeY + 0.06, 0.27], 0.12, 0.075);
  const beakMat = toon(def.c3);
  if (owl) rig.add(head, cone(0.06, 0.12), beakMat, [0, eyeY + 0.0, 0.4], [Math.PI / 2 + 0.2, 0, 0]);
  else rig.add(head, ell(0.09, 0.045, 0.12), beakMat, [0, eyeY - 0.04, 0.34], [0.1, 0, 0]);
  if (o.crest) for (let i = 0; i < 3; i++) rig.add(head, cone(0.04, 0.2 + i * 0.03), toon(i % 2 ? '#ffae2e' : '#ff5a8a'), [(i - 1) * 0.06, 0.32, -0.04], [-0.3, 0, (i - 1) * 0.35]);
  if (o.tufts) [-1, 1].forEach((s) => rig.add(head, cone(0.08, 0.2), rig.mC1, [s * 0.2, 0.26, 0], [0, 0, -s * 0.5]));
  if (o.disc && owl) { /* disco facial já é do olho */ }
  if (o.hat) hatMesh(rig, head, [0, 0.3, 0], o, [0.3, 0.3, 0.3]);
  if (o.crown) crownMesh(rig, head, [0, 0.36, 0]);
  if (o.halo) haloMesh(head, [0, 0.46, 0], 1);
  // asas/nadadeiras e pés
  const wingsPv = [];
  [-1, 1].forEach((s) => {
    const pv = new THREE.Group(); pv.position.set(s * 0.43, 0.56, 0); body.add(pv); wingsPv.push({ pv, s });
    if (o.wings && o.bigwings) { const w = featherWing(rig, s, def.c2, 1.5); w.position.set(0, 0.1, -0.12); pv.add(w); }
    else if (o.wings) { const w = featherWing(rig, s, def.c1, 0.9); w.position.set(0, 0.1, -0.08); pv.add(w); }
    else rig.add(pv, ell(0.09, 0.3, 0.17), rig.mC1, [s * 0.02, -0.12, 0], [0, 0, s * 0.35]);
    rig.add(body, ell(0.14, 0.05, 0.19), toon(def.c3), [s * 0.18, 0.03, 0.14], [0, s * 0.12, 0]);
  });
  if (!owl && o.patch) rig.add(body, ell(0.2, 0.22, 0.1), rig.mC2, [0, 0.6, 0.32], [0, 0, 0], { outline: false });
  if (o.flame) { const f = toon('#ffa21f', { emissive: '#ff6a00', ei: 1 }); for (let i = 0; i < 3; i++) rig.add(body, cone(0.09, 0.45 - i * 0.07), f, [(i - 1) * 0.1, 0.35, -0.42], [-1.1 - i * 0.1, 0, (i - 1) * 0.3], { outline: false }); }
  rig.anim.push((dt, t) => {
    body.position.y = Math.abs(Math.sin(t * 2 + rig.phase)) * 0.025; body.rotation.z = Math.sin(t * 2 + rig.phase) * 0.04; head.rotation.y = Math.sin(t * 1.1 + rig.phase) * 0.25;
    wingsPv.forEach(({ pv, s }) => (pv.rotation.z = s * (0.1 + Math.sin(t * (o.wings ? 5 : 2.6) + rig.phase) * (o.wings ? 0.3 : 0.12))));
  });
}

function buildBlob(rig) {
  const { def } = rig, o = rig.o, body = new THREE.Group(); rig.root.add(body);
  const g = ell(0.5, 0.46, 0.5, 36); // gota achatada embaixo
  const pos = g.attributes.position; for (let i = 0; i < pos.count; i++) { if (pos.getY(i) < 0) pos.setY(i, pos.getY(i) * 0.55); } g.computeVertexNormals();
  const b = rig.add(body, g, o.galaxy || o.stars ? rig.mBody : rig.mBody, [0, 0.3, 0]);
  rig.eyes(body, [0, 0.42, 0.42], 0.15, o.eyes === 'big' ? 0.11 : 0.085);
  rig.smile(body, [0, 0.26, 0.47], 0.06); rig.blush(body, [0, 0.3, 0.46], 0.28, 0.07);
  if (o.antennae) [-1, 1].forEach((s) => { rig.add(body, tube([[s * 0.1, 0.72, 0], [s * 0.2, 0.9, 0], [s * 0.22, 1.02, 0.02]], 0.02, 12, 6), rig.mC3, [0, 0, 0]); rig.add(body, ell(0.055, 0.055, 0.055), toon(def.c3, { emissive: def.c3, ei: 0.8 }), [s * 0.22, 1.04, 0.02], [0, 0, 0], { outline: false }); });
  if (o.hat) hatMesh(rig, body, [0, 0.76, 0], o, [0.4, 0.4, 0.4]);
  if (o.halo) haloMesh(body, [0, 0.92, 0], 1.3);
  if (o.ears) [-1, 1].forEach((s) => rig.add(body, cone(0.1, 0.22), rig.mC1, [s * 0.28, 0.66, 0], [0, 0, -s * 0.5]));
  if (o.wings) [-1, 1].forEach((s) => { const pv = new THREE.Group(); pv.position.set(s * 0.4, 0.42, -0.05); body.add(pv); const w = batWing(rig, s, def.c2, 0.9); pv.add(w); rig.anim.push((dt, t) => (pv.rotation.z = s * Math.sin(t * 7 + rig.phase) * 0.35)); });
  if (o.flame) { const f = toon('#ffb21f', { emissive: '#ff6a00', ei: 1 }); [[0, 0.95, 0, 0.18], [-0.18, 0.88, 0, 0.11], [0.18, 0.88, 0, 0.11]].forEach(([x, y, z, r]) => rig.add(body, cone(r, r * 3.2), f, [x, y, z], [0, 0, 0], { outline: false })); }
  if (o.stars) for (let i = 0; i < 4; i++) rig.add(body, leaf(0.07, 0.14), toon('#fff6c8', { emissive: '#ffe27a', ei: 0.6 }), [Math.cos(i * 1.6) * 0.62, 0.35 + i * 0.1, Math.sin(i * 1.6) * 0.3], [0, 0, i], { outline: false });
  rig.anim.push((dt, t) => { const s = Math.sin(t * 3 + rig.phase) * 0.05; b.scale.set(1 - s, 1 + s * 1.4, 1 - s); b.position.y = 0.3 + s * 0.1; });
}

function buildFish(rig) {
  const { def } = rig, o = rig.o, body = new THREE.Group(); body.position.y = 0.45; rig.root.add(body);
  rig.add(body, ell(0.3, 0.34, 0.5, 36), rig.mBody, [0, 0, 0]);
  rig.eyes(body, [0, 0.1, 0.34], 0.17, 0.08);
  rig.add(body, ell(0.16, 0.06, 0.1), toon('#ff8fa8'), [0, -0.1, 0.46], [0, 0, 0], { outline: false });
  const tailPv = new THREE.Group(); tailPv.position.set(0, 0, -0.46); body.add(tailPv);
  rig.add(tailPv, leaf(0.2, 0.42), rig.mC3, [0, 0, -0.18], [Math.PI / 2, 0, Math.PI]);
  if (o.dorsal) rig.add(body, cone(0.1, 0.3), rig.mC3, [0, 0.32, 0.0], [-0.3, 0, 0]);
  else rig.add(body, ell(0.025, 0.14, 0.16), rig.mC3, [0, 0.34, -0.1]);
  [-1, 1].forEach((s) => rig.add(body, leaf(0.09, 0.22), rig.mC3, [s * 0.3, -0.12, 0.05], [0.4, 0, s * 1.3]));
  for (let i = 0; i < 3; i++) { const bub = new THREE.Mesh(new THREE.SphereGeometry(0.05 + i * 0.02, 12, 10), new THREE.MeshBasicMaterial({ color: 0xbff4ff, transparent: true, opacity: 0.55 })); bub.position.set(0.1 * i, 0.7 + i * 0.22, 0.4); rig.root.add(bub); rig.anim.push((dt, t) => (bub.position.y = 0.7 + ((t * 0.3 + i * 0.33 + rig.phase) % 1) * 0.5)); }
  rig.anim.push((dt, t) => { body.position.y = 0.5 + Math.sin(t * 2.4 + rig.phase) * 0.06; body.rotation.z = Math.sin(t * 2.4 + rig.phase) * 0.08; tailPv.rotation.y = Math.sin(t * 7 + rig.phase) * 0.5; });
}

function buildFrog(rig) {
  const { def } = rig, o = rig.o, body = new THREE.Group(); rig.root.add(body);
  rig.add(body, ell(0.4, 0.3, 0.44, 32), rig.mBody, [0, 0.32, -0.02]);
  const head = new THREE.Group(); head.position.set(0, 0.5, 0.3); body.add(head);
  rig.add(head, ell(0.42, 0.26, 0.3, 32), rig.mBody, [0, 0, 0]);
  [-1, 1].forEach((s) => rig.add(head, ell(0.14, 0.14, 0.14), rig.mBody, [s * 0.2, 0.2, 0.05]));
  rig.eyes(head, [0, 0.24, 0.12], 0.2, 0.085);
  rig.smile(head, [0, -0.06, 0.28], 0.1); rig.blush(head, [0, -0.04, 0.26], 0.3, 0.06);
  if (o.gills) [-1, 1].forEach((s) => [0, 1, 2].forEach((i) => { const g = rig.add(head, tube([[0, 0, 0], [s * 0.12, 0.05 + i * 0.07, -0.02], [s * 0.24, 0.1 + i * 0.12, -0.04]], 0.018, 10, 6, 0.6), rig.mC3, [s * 0.34, -0.02 + i * 0.03, 0.0], [0, 0, 0]); rig.add(head, ell(0.04, 0.04, 0.04), rig.mC3, [s * (0.58 + 0.0), 0.08 + i * 0.12 + i * 0.03, -0.04], [0, 0, 0], { outline: false }); }));
  if (o.crown) crownMesh(rig, head, [0, 0.36, 0], 1);
  [-1, 1].forEach((s) => { rig.add(body, ell(0.12, 0.09, 0.2), rig.mC1, [s * 0.34, 0.1, 0.2], [0, s * 0.3, 0]); rig.add(body, ell(0.14, 0.1, 0.24), rig.mC1, [s * 0.36, 0.1, -0.2], [0, -s * 0.3, 0]); });
  rig.add(body, tube([[0, 0.2, -0.38], [0, 0.18, -0.6], [0.0, 0.3, -0.78]], 0.07, 14, 8, 0.2), rig.mC1, [0, 0, 0]);
  rig.anim.push((dt, t) => { const s = Math.sin(t * 2.5 + rig.phase) * 0.03; body.scale.set(1 + s, 1 - s, 1 + s); head.rotation.y = Math.sin(t + rig.phase) * 0.15; });
}

function buildInsect(rig) {
  const { def } = rig, o = rig.o, body = new THREE.Group(); body.position.y = 0.55; rig.root.add(body);
  rig.add(body, ell(0.3, 0.28, 0.4, 32), rig.mBody, [0, 0, -0.1]);
  const head = new THREE.Group(); head.position.set(0, 0.06, 0.32); body.add(head);
  rig.add(head, ell(0.26, 0.24, 0.24, 28), rig.mC1, [0, 0, 0]); rig.eyes(head, [0, 0.02, 0.19], 0.11, 0.07);
  rig.smile(head, [0, -0.1, 0.22], 0.04);
  if (o.antennae) [-1, 1].forEach((s) => { rig.add(head, tube([[s * 0.06, 0.18, 0.06], [s * 0.12, 0.34, 0.12], [s * 0.2, 0.42, 0.2]], 0.015, 12, 6), rig.mC3, [0, 0, 0]); rig.add(head, ell(0.04, 0.04, 0.04), rig.mC3, [s * 0.2, 0.43, 0.2], [0, 0, 0], { outline: false }); });
  rig.add(body, cone(0.045, 0.14), rig.mC3, [0, 0, -0.5], [-Math.PI / 2, 0, 0]);
  [-1, 1].forEach((s) => [-0.12, 0.05, 0.2].forEach((z, i) => rig.add(body, tube([[s * 0.2, -0.18, z], [s * 0.34, -0.3, z + 0.02], [s * 0.38, -0.48, z + 0.05]], 0.016, 8, 6), rig.mC3, [0, 0, 0])));
  const wings = [];
  [-1, 1].forEach((s) => {
    const pv = new THREE.Group(); pv.position.set(s * 0.12, 0.26, -0.05); body.add(pv); wings.push({ pv, s });
    if (o.bigwings) { const w = batWing(rig, s, def.c2, 1.0); w.children[0].material = toon(def.c2, { double: true, opacity: 0.92 }); pv.add(w); }
    else { const w = new THREE.Mesh(ell(0.2, 0.025, 0.34), toon('#ffffff', { opacity: 0.6 })); w.position.set(s * 0.18, 0.04, -0.1); w.rotation.z = s * 0.3; pv.add(w); }
  });
  rig.anim.push((dt, t) => { body.position.y = 0.55 + Math.sin(t * 3 + rig.phase) * 0.06; wings.forEach(({ pv, s }) => (pv.rotation.z = s * (0.1 + Math.sin(t * 28 + rig.phase) * 0.35))); });
}

function buildTurtle(rig) {
  const { def } = rig, o = rig.o, body = new THREE.Group(); rig.root.add(body);
  const shell = new THREE.SphereGeometry(0.5, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2); shell.scale(1, 0.75, 1.12); shell.computeVertexNormals();
  const tex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d'); g.fillStyle = def.c1; g.fillRect(0, 0, 128, 128); g.strokeStyle = def.c2; g.lineWidth = 5; for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(i * 0.785) * 80, 64 + Math.sin(i * 0.785) * 80); g.stroke(); } g.beginPath(); g.arc(64, 64, 34, 0, 7); g.stroke(); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  rig.add(body, shell, toon('#ffffff', { map: tex }), [0, 0.2, 0]);
  rig.add(body, ell(0.46, 0.12, 0.52), rig.mC2, [0, 0.2, 0]);
  const head = new THREE.Group(); head.position.set(0, 0.3, 0.56); body.add(head);
  rig.add(head, ell(0.2, 0.17, 0.22), rig.mC2, [0, 0, 0]); rig.eyes(head, [0, 0.04, 0.14], 0.09, 0.055); rig.smile(head, [0, -0.07, 0.19], 0.04);
  [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(([sx, sz]) => rig.add(body, ell(0.1, 0.09, 0.14), rig.mC2, [sx * 0.34, 0.1, sz * 0.32]));
  rig.add(body, cone(0.06, 0.16), rig.mC2, [0, 0.14, -0.6], [-Math.PI / 2 - 0.4, 0, 0]);
  if (o.crystals) crystalCluster(rig, body, [0, 0.62, 0], def.c3, 5, 1.2);
  rig.anim.push((dt, t) => { head.position.z = 0.56 + Math.sin(t * 1.6 + rig.phase) * 0.03; body.position.y = Math.sin(t * 2 + rig.phase) * 0.01; });
}

function buildSpider(rig) {
  const { def } = rig, o = rig.o, body = new THREE.Group(); body.position.y = 0.4; rig.root.add(body);
  rig.add(body, ell(0.36, 0.32, 0.4, 28), rig.mBody, [0, 0.05, -0.28]);
  const head = new THREE.Group(); head.position.set(0, 0.05, 0.18); body.add(head);
  rig.add(head, ell(0.26, 0.23, 0.24, 28), rig.mC1, [0, 0, 0]);
  rig.eyes(head, [0, 0.06, 0.17], 0.1, 0.07);
  if (o.eyes === 'many') [[-0.06, 0.17, 0.2], [0.06, 0.17, 0.2], [-0.14, 0.15, 0.17], [0.14, 0.15, 0.17]].forEach((p) => rig.add(head, ell(0.025, 0.025, 0.025), toon(def.c3, { emissive: def.c3, ei: 1 }), p, [0, 0, 0], { outline: false }));
  [-1, 1].forEach((s) => rig.add(head, cone(0.03, 0.1, 8), toon('#ffffff'), [s * 0.06, -0.1, 0.2], [Math.PI, 0, 0], { outline: false }));
  const legs = [];
  [-1, 1].forEach((s) => [0, 1, 2, 3].forEach((i) => {
    const z = 0.14 - i * 0.12, sp = 0.5 + i * 0.05;
    const pv = new THREE.Group(); pv.position.set(s * 0.2, 0.0, z); body.add(pv); legs.push({ pv, i, s });
    rig.add(pv, tube([[0, 0, 0], [s * 0.2, 0.18, (i - 1.5) * 0.06], [s * 0.4, 0.04, (i - 1.5) * 0.12], [s * 0.46, -0.3, (i - 1.5) * 0.14]], 0.022, 14, 6, 0.6), rig.mC1, [0, 0, 0]);
  }));
  rig.anim.push((dt, t) => { body.position.y = 0.42 + Math.abs(Math.sin(t * 3 + rig.phase)) * 0.02; legs.forEach(({ pv, i, s }) => (pv.rotation.y = Math.sin(t * 6 + i * 1.3 + (s > 0 ? 0 : Math.PI) + rig.phase) * 0.12)); });
}

function buildRobot(rig) {
  const { def } = rig, o = rig.o, body = new THREE.Group(); rig.root.add(body);
  const metal = toon(def.c1), light = toon(def.c3, { emissive: def.c3, ei: 0.9 });
  rig.add(body, ell(0.34, 0.36, 0.3, 28), metal, [0, 0.55, 0]);
  rig.add(body, ell(0.14, 0.14, 0.06), light, [0, 0.55, 0.28], [0, 0, 0], { outline: false });
  const head = new THREE.Group(); head.position.set(0, 1.02, 0); body.add(head);
  rig.add(head, ell(0.36, 0.3, 0.32, 32), toon(def.c2), [0, 0, 0]);
  rig.add(head, ell(0.29, 0.17, 0.12), toon('#10131f'), [0, 0.02, 0.24], [0, 0, 0], { outline: false });
  [-1, 1].forEach((s) => rig.add(head, ell(0.06, 0.06, 0.03), light, [s * 0.12, 0.03, 0.34], [0, 0, 0], { outline: false }));
  rig.add(head, tube([[0, 0.28, 0], [0, 0.4, 0], [0.04, 0.5, 0]], 0.02, 10, 6), metal, [0, 0, 0]); rig.add(head, ell(0.05, 0.05, 0.05), light, [0.04, 0.52, 0], [0, 0, 0], { outline: false });
  [-1, 1].forEach((s) => { rig.add(body, new THREE.CapsuleGeometry(0.07, 0.22, 6, 12), metal, [s * 0.42, 0.52, 0], [0, 0, s * 0.3]); rig.add(body, ell(0.13, 0.07, 0.17), toon(def.c2), [s * 0.14, 0.04, 0.04]); rig.add(body, new THREE.CapsuleGeometry(0.06, 0.12, 6, 10), metal, [s * 0.14, 0.2, 0]); });
  rig.anim.push((dt, t) => { head.rotation.y = Math.sin(t * 1.2 + rig.phase) * 0.35; body.position.y = Math.sin(t * 2 + rig.phase) * 0.015; });
}

// ---------- decoração por raridade e mutação ----------
function decorateRarity(rig, rarity, name) {
  const col = RARITIES[rarity].color, root = rig.root;
  if (rarity >= 3) { // anel brilhante aos pés
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.7, 40), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.55, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.01; root.add(ring);
    rig.anim.push((dt, t) => { ring.material.opacity = 0.35 + Math.sin(t * 3) * 0.2; ring.scale.setScalar(1 + Math.sin(t * 3) * 0.05); });
  }
  const orbs = rarity >= 4 ? [0, 2, 3, 4, 6][Math.min(4, rarity - 3 + (rarity >= 6 ? 1 : 0))] || 2 : 0;
  const n = rarity === 4 ? 2 : rarity === 5 ? 3 : rarity >= 6 ? 5 : 0;
  const list = [];
  for (let i = 0; i < n; i++) { const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.06, 0), new THREE.MeshBasicMaterial({ color: col })); root.add(m); list.push(m); }
  if (n) rig.anim.push((dt, t) => list.forEach((m, i) => { const a = t * 1.6 + (i / n) * Math.PI * 2; m.position.set(Math.cos(a) * 0.75, 0.6 + Math.sin(t * 2 + i) * 0.15 + i * 0.05, Math.sin(a) * 0.75); m.rotation.y = a * 2; }));
  if (rig.o.glow || rarity >= 6) {
    const g = new THREE.Mesh(new THREE.SphereGeometry(0.85, 24, 18), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.1, depthWrite: false })); g.position.y = 0.55; root.add(g);
    rig.anim.push((dt, t) => (g.material.opacity = 0.08 + Math.sin(t * 2.2) * 0.04));
  }
}
// ---------- mutações: cada tier muda cor, material e efeitos ----------
const mutCache = {};
function galaxyTexture() {
  if (mutCache.galaxy) return mutCache.galaxy;
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const g = cv.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 256, 128); grd.addColorStop(0, '#1a0f45'); grd.addColorStop(0.5, '#4a1f8a'); grd.addColorStop(1, '#14326a'); g.fillStyle = grd; g.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 5; i++) { const n = g.createRadialGradient(40 + i * 50, 30 + (i % 3) * 30, 2, 40 + i * 50, 30 + (i % 3) * 30, 48); n.addColorStop(0, i % 2 ? 'rgba(255,90,200,.55)' : 'rgba(90,200,255,.5)'); n.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = n; g.fillRect(0, 0, 256, 128); }
  let sd = 3; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#fff'; for (let i = 0; i < 110; i++) { g.globalAlpha = 0.4 + r() * 0.6; g.beginPath(); g.arc(r() * 256, r() * 128, r() * 1.6 + 0.3, 0, 7); g.fill(); } g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return (mutCache.galaxy = t);
}
function studioEnv() {
  if (mutCache.env) return mutCache.env;
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const g = cv.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#f4fbff'); gr.addColorStop(0.45, '#9fb4cc'); gr.addColorStop(0.55, '#4a5a70'); gr.addColorStop(1, '#1c2230'); g.fillStyle = gr; g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#ffffff'; [[20, 18], [90, 26], [150, 14], [215, 30]].forEach(([x, w]) => g.fillRect(x, 8, w, 56));
  const t = new THREE.CanvasTexture(cv); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; return (mutCache.env = t);
}
function digitSprite(txt, color) {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64; const g = cv.getContext('2d'); g.font = 'bold 44px monospace'; g.fillStyle = color; g.shadowColor = color; g.shadowBlur = 10; g.textAlign = 'center'; g.fillText(txt, 64, 46);
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
}
function sparkle(color, size = 0.05) { return new THREE.Mesh(new THREE.OctahedronGeometry(size, 0), new THREE.MeshBasicMaterial({ color })); }

function applyMutation(rig, mut, box) {
  if (!mut) return;
  const m = MUTATIONS[mut], root = rig.root, tint = C(m.color);
  const mats = new Set(), meshes = [];
  root.traverse((o) => { if (o.isMesh && !o.userData.keep && o.material !== outlineMat && o.material.isMeshToonMaterial && !o.material.transparent) { meshes.push(o); mats.add(o.material); } });
  const lum = new Map(); mats.forEach((mt) => { const c = mt.color; lum.set(mt, 0.55 + 0.45 * (0.3 * c.r + 0.59 * c.g + 0.11 * c.b)); });
  const recolor = (fn) => mats.forEach((mt) => { mt.map = null; fn(mt, lum.get(mt)); mt.needsUpdate = true; });
  const top = box ? box.max.y : 1, cx = box ? (box.max.x + box.min.x) / 2 : 0, cz = box ? (box.max.z + box.min.z) / 2 : 0;
  const orbit = (n, mk, rad, speed, h) => { const l = []; for (let i = 0; i < n; i++) { const o = mk(i); root.add(o); l.push(o); } rig.anim.push((dt, t) => l.forEach((o, i) => { const a = t * speed + (i / n) * Math.PI * 2; o.position.set(cx + Math.cos(a) * rad, h + Math.sin(t * 2 + i * 1.7) * 0.12, cz + Math.sin(a) * rad); o.rotation.y = a * 2; o.rotation.x = a; })); return l; };
  const glow = (color, op, r) => { const g = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 18), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false })); g.position.set(cx, top * 0.5, cz); root.add(g); rig.anim.push((dt, t) => (g.material.opacity = op * (0.75 + Math.sin(t * 2.4) * 0.25))); return g; };

  const swapStd = (mk) => { const map = new Map(); meshes.forEach((me) => { let nm = map.get(me.material); if (!nm) { nm = mk(lum.get(me.material)); map.set(me.material, nm); } me.material = nm; }); };
  if (m.id === 'gold') { // ouro polido: material metálico com reflexo de estúdio
    const env = studioEnv();
    swapStd((l) => new THREE.MeshStandardMaterial({ color: C('#ffc82a').multiplyScalar(0.85 + 0.35 * l), metalness: 0.9, roughness: 0.22, envMap: env, envMapIntensity: 1.7, emissive: C('#8a5200'), emissiveIntensity: 0.5 }));
    orbit(5, () => sparkle('#fff2a8', 0.045), 0.7, 1.4, top * 0.55); glow('#ffd24a', 0.12, top * 0.85);
  } else if (m.id === 'diamond') { // diamante: cristal brilhante, azul-gelo, reflexo forte
    const env = studioEnv();
    swapStd((l) => new THREE.MeshStandardMaterial({ color: C('#7fe6ff').multiplyScalar(0.7 + 0.45 * l), metalness: 0.55, roughness: 0.06, envMap: env, envMapIntensity: 1.6, emissive: C('#1c9bb8'), emissiveIntensity: 0.55 }));
    orbit(6, () => { const d = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), new THREE.MeshBasicMaterial({ color: '#e9fdff' })); d.scale.y = 1.5; return d; }, 0.75, 1.1, top * 0.6); glow('#6fe9ff', 0.15, top * 0.9);
  } else if (m.id === 'rainbow') { // arco-íris: matiz girando
    rig.anim.push((dt, t) => { let i = 0; mats.forEach((mt) => { const h = (t * 0.25 + i++ * 0.13) % 1; mt.color.setHSL(h, 0.85, 0.5 + 0.12 * (lum.get(mt) - 0.7)); mt.emissive = new THREE.Color().setHSL(h, 1, 0.3); mt.emissiveIntensity = 0.55; }); });
    recolor(() => {});
    orbit(8, (i) => { const s = sparkle('#fff', 0.04); s.userData.h = i / 8; return s; }, 0.72, 1.6, top * 0.5);
  } else if (m.id === 'cosmic') { // cósmico: textura de galáxia, anéis e estrelas
    const tex = galaxyTexture();
    mats.forEach((mt) => { mt.map = tex; mt.color.set('#ffffff'); mt.emissive = C('#5b2fd0'); mt.emissiveIntensity = 0.55; mt.needsUpdate = true; });
    [['#ff7ad6', 0.2], ['#7ae6ff', -0.35]].forEach(([c, tilt], i) => { const r = new THREE.Mesh(new THREE.TorusGeometry(0.62 + i * 0.12, 0.012, 8, 56), new THREE.MeshBasicMaterial({ color: c })); r.position.set(cx, top * 0.5, cz); r.rotation.x = Math.PI / 2 + tilt; root.add(r); rig.anim.push((dt, t) => (r.rotation.z = t * (0.8 + i * 0.5))); });
    orbit(7, () => sparkle('#ffffff', 0.035), 0.7, 0.9, top * 0.55); glow('#8a5bff', 0.16, top * 0.95);
  } else if (m.id === 'hacked') { // glitch: preto-esverdeado com wireframe neon e dígitos
    recolor((mt, l) => { mt.color.set('#06220f'); mt.emissive = C('#00c850'); mt.emissiveIntensity = 0.28 * l; });
    const wm = new THREE.MeshBasicMaterial({ color: 0x25ff7a, wireframe: true, transparent: true, opacity: 0.7 }), wires = [];
    meshes.forEach((me) => { const w = new THREE.Mesh(me.geometry, wm); w.scale.setScalar(1.012); me.add(w); wires.push(w); });
    const digs = []; for (let i = 0; i < 6; i++) { const d = digitSprite(['01', '10', '0xFF', '11', '00', '1'][i], '#25ff7a'); d.scale.set(0.5, 0.25, 1); root.add(d); digs.push(d); }
    const base = root.position.clone(); let nextG = 0;
    rig.anim.push((dt, t) => {
      digs.forEach((d, i) => { const k = (t * 0.35 + i / 6) % 1; d.position.set(cx + Math.cos(i * 1.7) * 0.5, k * (top + 0.6), cz + Math.sin(i * 1.7) * 0.5); d.material.opacity = 1 - k; });
      if (t > nextG) { nextG = t + 0.05 + Math.random() * 0.25; const g = Math.random() < 0.35; root.position.set(base.x + (g ? (Math.random() - 0.5) * 0.14 : 0), base.y, base.z + (g ? (Math.random() - 0.5) * 0.06 : 0)); wm.opacity = g ? 1 : 0.7; wm.color.set(g && Math.random() < 0.4 ? 0xff2a6a : 0x25ff7a); }
    });
    glow('#25ff7a', 0.1, top * 0.9);
  } else if (m.id === 'alien') { // alienígena: pele verde, antenas, disco voador e raio trator
    recolor((mt, l) => { mt.color.set('#8dff7a').multiplyScalar(0.6 + 0.5 * l); mt.emissive = C('#22d85a'); mt.emissiveIntensity = 0.45; });
    [-1, 1].forEach((s) => { root.add(Object.assign(new THREE.Mesh(tube([[cx + s * 0.1, top - 0.05, cz], [cx + s * 0.2, top + 0.15, cz], [cx + s * 0.25, top + 0.3, cz]], 0.016, 12, 6), toon('#6aff6a')), {})); const o = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), new THREE.MeshBasicMaterial({ color: '#c8ff3a' })); o.position.set(cx + s * 0.25, top + 0.32, cz); root.add(o); });
    const ufo = new THREE.Group(); ufo.position.set(cx, top + 1.0, cz); root.add(ufo);
    const saucer = new THREE.Mesh(lathe([[0, -0.05], [0.18, -0.04], [0.42, 0.0], [0.5, 0.05], [0.38, 0.1], [0.16, 0.12], [0, 0.12]], 32), toon('#b9c4d6')); saucer.add(new THREE.Mesh(saucer.geometry, outlineMat)); ufo.add(saucer);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#8dff9a', transparent: true, opacity: 0.7 })); dome.position.y = 0.1; ufo.add(dome);
    const lights = []; for (let i = 0; i < 6; i++) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffe27a' })); const a = (i / 6) * Math.PI * 2; l.position.set(Math.cos(a) * 0.42, 0.02, Math.sin(a) * 0.42); ufo.add(l); lights.push(l); }
    const beam = new THREE.Mesh(new THREE.ConeGeometry(0.55, top + 0.9, 28, 1, true), new THREE.MeshBasicMaterial({ color: '#b6ff5a', transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false })); beam.position.set(cx, (top + 0.9) / 2 - 0.02, cz); beam.rotation.x = Math.PI; root.add(beam);
    rig.anim.push((dt, t) => { ufo.position.y = top + 1.0 + Math.sin(t * 2) * 0.06; ufo.rotation.y = t * 1.5; lights.forEach((l, i) => (l.visible = Math.floor(t * 6 + i) % 2 === 0)); beam.material.opacity = 0.16 + Math.sin(t * 5) * 0.05; });
  } else if (m.id === 'electric') { // elétrico: amarelo vibrante com raios
    recolor((mt, l) => { mt.color.set('#fffbe0').multiplyScalar(0.8 + 0.3 * l); mt.emissive = C('#9fd8ff'); mt.emissiveIntensity = 0.5; });
    const bolts = []; for (let i = 0; i < 4; i++) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(8 * 3), 3)); const ln = new THREE.Line(g, new THREE.LineBasicMaterial({ color: i % 2 ? 0xfff7b0 : 0x9fe8ff })); root.add(ln); bolts.push(ln); }
    let nextB = 0;
    rig.anim.push((dt, t) => { if (t < nextB) return; nextB = t + 0.06 + Math.random() * 0.1; bolts.forEach((ln) => { const a0 = Math.random() * 6.28, a1 = a0 + 0.8 + Math.random(), pos = ln.geometry.attributes.position; for (let k = 0; k < 8; k++) { const f = k / 7, a = a0 + (a1 - a0) * f, r = 0.55 + (Math.random() - 0.5) * 0.25; pos.setXYZ(k, cx + Math.cos(a) * r, 0.1 + f * (top * 0.9) + (Math.random() - 0.5) * 0.12, cz + Math.sin(a) * r); } pos.needsUpdate = true; ln.visible = Math.random() > 0.25; }); });
    glow('#bfe8ff', 0.16, top * 0.95);
  }
}

// ---------- API ----------
const cache = new Map();
export function makePet(typeIdx, { mut = 0, normalize = true } = {}) {
  const def = PETS[typeIdx], rig = new Rig(def); rig.phase = (typeIdx * 1.37) % 6.28;
  switch (def.arch) {
    case 'bunny': case 'cat': case 'fox': case 'bear': case 'deer': case 'hedgehog': case 'dragon': buildQuad(rig, ARCH[def.arch]); break;
    case 'owl': case 'penguin': buildUpright(rig); break;
    case 'blob': buildBlob(rig); break; case 'fish': buildFish(rig); break; case 'frog': buildFrog(rig); break;
    case 'insect': buildInsect(rig); break; case 'turtle': buildTurtle(rig); break; case 'spider': buildSpider(rig); break; case 'robot': buildRobot(rig); break;
    default: buildBlob(rig);
  }
  const root = rig.root;
  let k = 1, box = null;
  if (normalize) { box = new THREE.Box3().setFromObject(root); const size = box.getSize(new THREE.Vector3()); k = Math.min(1.3, 1 / Math.max(size.y * 0.9, size.z * 0.8, size.x * 0.7, 0.01)); }
  else box = new THREE.Box3().setFromObject(root);
  decorateRarity(rig, def.rarity, def.name); applyMutation(rig, mut, box);
  root.scale.setScalar(k);
  const wrap = new THREE.Group(); wrap.add(root);
  const bsize = box.getSize(new THREE.Vector3()).multiplyScalar(k), bctr = box.getCenter(new THREE.Vector3()).multiplyScalar(k);
  wrap.userData = { tick: (dt, t) => rig.anim.forEach((f) => f(dt, t)), def, bounds: { size: bsize, center: bctr, extraTop: mut === 6 ? 1.0 * k : 0.12 } };
  return wrap;
}

// ---------- ícones (renderização única offscreen) ----------
let iconRenderer = null, iconScene = null, iconCam = null;
export function petIcon(typeIdx, mut = 0, px = 128) {
  const key = `${typeIdx}:${mut}:${px}`; if (cache.has(key)) return cache.get(key);
  if (!iconRenderer) {
    iconRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); iconRenderer.setSize(px, px); iconRenderer.setPixelRatio(1);
    iconScene = new THREE.Scene(); iconScene.add(new THREE.AmbientLight(0xffffff, 1.5)); const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(2, 3, 3); iconScene.add(d);
    iconCam = new THREE.PerspectiveCamera(30, 1, 0.1, 20); iconCam.position.set(1.25, 1.0, 1.75); iconCam.lookAt(0, 0.46, 0);
  }
  iconRenderer.setSize(px, px);
  const pet = makePet(typeIdx, { mut }); pet.rotation.y = 0.5; pet.userData.tick(0.016, 0.8); iconScene.add(pet);
  const bd = pet.userData.bounds, ctr = bd.center.clone(); ctr.y += bd.extraTop / 2; const sz = bd.size.clone(); sz.y += bd.extraTop;
  const dist = (Math.max(sz.y * 1.08, sz.x * 0.95, sz.z * 0.95) / 2 / Math.tan((iconCam.fov * Math.PI) / 360)) * 1.18 + sz.z * 0.4;
  iconCam.position.copy(ctr).add(new THREE.Vector3(0.55, 0.42, 0.78).normalize().multiplyScalar(dist)); iconCam.lookAt(ctr);
  iconRenderer.setClearColor(0x000000, 0); iconRenderer.render(iconScene, iconCam);
  const url = iconRenderer.domElement.toDataURL('image/png'); iconScene.remove(pet);
  cache.set(key, url); return url;
}

// ---------- ovo 3D (superfície de revolução, sem cubos) ----------
export function makeEgg(c1, c2) {
  const g = new THREE.Group(); const pts = [];
  for (let i = 0; i <= 28; i++) { const t = (i / 28) * Math.PI; pts.push([Math.sin(t) * (0.3 + 0.07 * Math.cos(t)), 0.5 - 0.5 * Math.cos(t) * 1.15 + 0.08]); }
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const x = cv.getContext('2d');
  x.fillStyle = c1; x.fillRect(0, 0, 256, 128); x.fillStyle = c2;
  for (let i = 0; i < 30; i++) { x.beginPath(); x.arc((i * 83) % 256, 12 + ((i * 47) % 100), 6 + (i % 5) * 2, 0, 7); x.fill(); }
  x.fillRect(0, 54, 256, 12);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const geo = lathe(pts, 32), m = new THREE.Mesh(geo, toon('#ffffff', { map: tex })); m.add(new THREE.Mesh(geo, outlineMat));
  g.add(m); return g;
}
