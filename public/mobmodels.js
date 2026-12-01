import * as THREE from 'three';
import { MOB } from '/shared/mobs.js';

// Modelos 3D dos mobs do One Block, feitos de caixas com texturas pintadas por código (pixel art). Todos olham para -z.
// makeMob(type) -> { group, height, tick(dt, f) } ; f = { moving, hurt, burn, eat, sw, speed, air, look } (estado vindo do servidor)
const rnd = (seed) => { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
const tex = (w, h, paint) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; paint(g, w, h); const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; return t; };
const R = (g, x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
const noise = (g, w, h, base, cols, seed, density = 0.5) => { const r = rnd(seed); R(g, 0, 0, w, h, base); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (r() < density) R(g, x, y, 1, 1, cols[Math.floor(r() * cols.length)]); };
const shade = (g, w, h) => { g.fillStyle = 'rgba(0,0,0,0.14)'; g.fillRect(0, h - 2, w, 2); g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(0, 0, w, 1); };
const mats = []; // materiais do mob atual (para piscar de vermelho, branco ou laranja)
const mat = (t) => { const m = new THREE.MeshLambertMaterial({ map: t }); mats.push(m); return m; };
// caixa com 6 faces (ordem do Three: +x, -x, +y, -y, +z, -z). `f` = textura única ou lista de 6.
function box(w, h, d, f) { const m = Array.isArray(f) ? f.map(mat) : mat(f); return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); }
// membro: pivô no topo (balança a partir da articulação)
function limb(w, h, d, f, x, y, z) { const g = new THREE.Group(); const m = box(w, h, d, f); m.position.y = -h / 2; g.add(m); g.position.set(x, y, z); return g; }

// ---- texturas por mob ----
const skin = {
  cowBody: (seed) => tex(32, 32, (g, w, h) => { noise(g, w, h, '#f1f1ee', ['#e6e6e2'], seed, 0.2); const r = rnd(seed * 7); for (let k = 0; k < 5; k++) { const x = Math.floor(r() * 26), y = Math.floor(r() * 26), ww = 4 + Math.floor(r() * 7), hh = 3 + Math.floor(r() * 6); R(g, x, y, ww, hh, '#1d1d22'); R(g, x + 1, y - 1, Math.max(1, ww - 2), 1, '#1d1d22'); R(g, x + 1, y + hh, Math.max(1, ww - 2), 1, '#1d1d22'); } shade(g, w, h); }),
  cowLeg: () => tex(16, 16, (g, w, h) => { R(g, 0, 0, w, h, '#f1f1ee'); R(g, 0, 11, w, 5, '#3a2a26'); R(g, 0, 10, w, 1, '#c8b8b0'); }),
  cowFace: () => tex(16, 16, (g, w, h) => { R(g, 0, 0, w, h, '#f1f1ee'); R(g, 0, 0, 16, 4, '#1d1d22'); R(g, 3, 6, 3, 3, '#ffffff'); R(g, 4, 7, 2, 2, '#1d1d22'); R(g, 10, 6, 3, 3, '#ffffff'); R(g, 10, 7, 2, 2, '#1d1d22'); R(g, 3, 10, 10, 5, '#e8a8a0'); R(g, 5, 12, 2, 2, '#8a4a44'); R(g, 9, 12, 2, 2, '#8a4a44'); }),
  cowSide: () => tex(16, 16, (g, w, h) => { R(g, 0, 0, w, h, '#f1f1ee'); R(g, 0, 0, 16, 5, '#1d1d22'); R(g, 8, 8, 6, 5, '#1d1d22'); }),
  sheepWool: (seed) => tex(32, 32, (g, w, h) => { noise(g, w, h, '#efe8d6', ['#e2d9c2', '#f8f3e6', '#d8cfb6'], seed, 0.55); const r = rnd(seed); for (let k = 0; k < 22; k++) { const x = Math.floor(r() * 30), y = Math.floor(r() * 30); R(g, x, y, 2, 2, '#fbf7ec'); R(g, x + 1, y + 1, 1, 1, '#d4caae'); } shade(g, w, h); }),
  sheepFace: () => tex(16, 16, (g, w, h) => { R(g, 0, 0, w, h, '#cdbca0'); R(g, 0, 0, 16, 3, '#efe8d6'); R(g, 2, 6, 4, 3, '#ffffff'); R(g, 4, 7, 2, 2, '#1d1d22'); R(g, 10, 6, 4, 3, '#ffffff'); R(g, 10, 7, 2, 2, '#1d1d22'); R(g, 5, 11, 6, 4, '#b8a48a'); R(g, 6, 12, 1, 1, '#6a5640'); R(g, 9, 12, 1, 1, '#6a5640'); }),
  sheepSkin: () => tex(16, 16, (g, w, h) => { R(g, 0, 0, w, h, '#cdbca0'); noise(g, w, h, '#cdbca0', ['#bcab90', '#d8c8ac'], 9, 0.3); }),
  sheepLeg: () => tex(16, 16, (g, w, h) => { R(g, 0, 0, w, h, '#c4b498'); R(g, 0, 12, w, 4, '#4a3c30'); }),
  chickenBody: (seed) => tex(32, 32, (g, w, h) => { noise(g, w, h, '#f6f6f2', ['#ececE6', '#ffffff'], seed, 0.4); for (let y = 6; y < 30; y += 6) R(g, 0, y, w, 1, '#e0e0d8'); shade(g, w, h); }),
  chickenFace: () => tex(16, 16, (g, w, h) => { R(g, 0, 0, w, h, '#f6f6f2'); R(g, 2, 5, 3, 3, '#1d1d22'); R(g, 11, 5, 3, 3, '#1d1d22'); R(g, 6, 9, 4, 3, '#ff9c1c'); R(g, 7, 12, 2, 3, '#d8281c'); }),
  chickenWing: () => tex(16, 16, (g, w, h) => { R(g, 0, 0, w, h, '#ececE6'); for (let y = 2; y < 16; y += 4) R(g, 0, y, w, 1, '#d4d4ca'); R(g, 0, 13, w, 3, '#bcbcb0'); }),
  zombieHead: (face) => tex(16, 16, (g, w, h) => { noise(g, w, h, '#5f8f48', ['#527f3c', '#6c9c52', '#4a7436'], 31, 0.5); if (face) { R(g, 3, 5, 4, 2, '#1a1a1a'); R(g, 9, 5, 4, 2, '#1a1a1a'); R(g, 3, 4, 4, 1, '#3a5a2a'); R(g, 9, 4, 4, 1, '#3a5a2a'); R(g, 6, 8, 4, 1, '#3c5c2e'); R(g, 4, 10, 8, 2, '#2a1a1a'); R(g, 5, 10, 1, 2, '#c8c8b8'); R(g, 10, 10, 1, 2, '#c8c8b8'); } }),
  zombieShirt: (seed) => tex(16, 24, (g, w, h) => { noise(g, w, h, '#2f8f9c', ['#287e8a', '#38a0ac'], seed, 0.4); const r = rnd(seed); for (let k = 0; k < 4; k++) R(g, Math.floor(r() * 12), Math.floor(r() * 18), 3, 3, '#5f8f48'); R(g, 0, h - 3, w, 3, '#1f6a76'); }),
  zombieArm: () => tex(16, 24, (g, w, h) => { noise(g, w, h, '#5f8f48', ['#527f3c', '#6c9c52'], 5, 0.4); R(g, 0, 0, w, 9, '#2f8f9c'); R(g, 0, 8, w, 1, '#1f6a76'); }),
  zombieLeg: () => tex(16, 24, (g, w, h) => { noise(g, w, h, '#34378c', ['#2c2f7a', '#3c409c'], 8, 0.4); R(g, 0, h - 4, w, 4, '#222222'); }),
  creeper: (seed) => tex(16, 16, (g, w, h) => { noise(g, w, h, '#4cae3c', ['#3e9a30', '#5cc04a', '#348a28', '#6ccc58'], seed, 0.7); }),
  creeperFace: () => tex(16, 16, (g, w, h) => { noise(g, w, h, '#4cae3c', ['#3e9a30', '#5cc04a', '#348a28'], 77, 0.6); R(g, 3, 4, 3, 3, '#0e0e0e'); R(g, 10, 4, 3, 3, '#0e0e0e'); R(g, 6, 7, 4, 2, '#0e0e0e'); R(g, 5, 9, 6, 4, '#0e0e0e'); R(g, 4, 11, 2, 3, '#0e0e0e'); R(g, 10, 11, 2, 3, '#0e0e0e'); }),
};

// as texturas são iguais para todos os mobs do mesmo tipo: pinta uma vez e reaproveita (os materiais, que piscam, continuam um por mob)
for (const k of Object.keys(skin)) { const fn = skin[k], cache = new Map(); skin[k] = (...a) => { const key = a.join(','); if (!cache.has(key)) cache.set(key, fn(...a)); return cache.get(key); }; }

function cow() {
  const body = box(0.84, 0.64, 1.25, [skin.cowSide(), skin.cowSide(), skin.cowBody(3), skin.cowBody(4), skin.cowSide(), skin.cowSide()]); body.position.set(0, 0.96, 0.06);
  const g = new THREE.Group(); g.add(body);
  const legs = [[-0.26, -0.42], [0.26, -0.42], [-0.26, 0.5], [0.26, 0.5]].map(([x, z]) => { const l = limb(0.24, 0.64, 0.24, skin.cowLeg(), x, 0.64, z); g.add(l); return l; });
  const headG = new THREE.Group(); headG.position.set(0, 1.2, -0.7);
  const head = box(0.5, 0.46, 0.46, [skin.cowSide(), skin.cowSide(), skin.cowSide(), skin.cowSide(), skin.cowSide(), skin.cowFace()]); head.position.z = -0.1; headG.add(head);
  for (const s of [-1, 1]) { const horn = box(0.07, 0.2, 0.07, tex(4, 4, (gg) => R(gg, 0, 0, 4, 4, '#e8e2cc'))); horn.position.set(s * 0.22, 0.3, -0.1); horn.rotation.z = -s * 0.45; headG.add(horn); const ear = box(0.18, 0.08, 0.13, tex(4, 4, (gg) => R(gg, 0, 0, 4, 4, '#1d1d22'))); ear.position.set(s * 0.33, 0.14, -0.04); headG.add(ear); }
  g.add(headG);
  const udder = box(0.26, 0.12, 0.3, tex(4, 4, (gg) => R(gg, 0, 0, 4, 4, '#e8a8a0'))); udder.position.set(0, 0.6, 0.52); g.add(udder);
  const tail = box(0.06, 0.4, 0.06, tex(4, 4, (gg) => R(gg, 0, 0, 4, 4, '#1d1d22'))); tail.position.set(0, 1.0, 0.72); tail.rotation.x = 0.35; g.add(tail);
  return { group: g, height: 1.45, legs, head: headG, gait: 8 };
}
function sheep() {
  const wool = skin.sheepWool(5), g = new THREE.Group();
  const body = box(0.88, 0.8, 1.02, wool); body.position.set(0, 0.98, 0.04); g.add(body);
  const legs = [[-0.24, -0.34], [0.24, -0.34], [-0.24, 0.42], [0.24, 0.42]].map(([x, z]) => { const l = limb(0.17, 0.52, 0.17, skin.sheepLeg(), x, 0.56, z); const puff = box(0.23, 0.16, 0.23, skin.sheepWool(9)); puff.position.y = -0.04; l.add(puff); g.add(l); return l; });
  const headG = new THREE.Group(); headG.position.set(0, 1.3, -0.52);
  const head = box(0.4, 0.4, 0.42, [skin.sheepSkin(), skin.sheepSkin(), skin.sheepWool(6), skin.sheepSkin(), skin.sheepSkin(), skin.sheepFace()]); head.position.z = -0.14; headG.add(head);
  const tuft = box(0.44, 0.16, 0.3, skin.sheepWool(11)); tuft.position.set(0, 0.24, -0.02); headG.add(tuft);
  for (const s of [-1, 1]) { const ear = box(0.18, 0.08, 0.14, skin.sheepSkin()); ear.position.set(s * 0.28, 0.1, -0.1); ear.rotation.z = -s * 0.3; headG.add(ear); }
  g.add(headG); const tail = box(0.2, 0.2, 0.18, skin.sheepWool(13)); tail.position.set(0, 1.0, 0.58); g.add(tail);
  return { group: g, height: 1.35, legs, head: headG, gait: 9 };
}
function chicken() {
  const g = new THREE.Group(), body = box(0.44, 0.4, 0.6, skin.chickenBody(2)); body.position.set(0, 0.55, 0.02); body.rotation.x = -0.15; g.add(body);
  const wings = [-1, 1].map((s) => { const w = limb(0.06, 0.3, 0.4, skin.chickenWing(), s * 0.26, 0.74, 0.02); w.userData.s = s; g.add(w); return w; });
  const headG = new THREE.Group(); headG.position.set(0, 0.82, -0.28);
  const head = box(0.26, 0.3, 0.26, [skin.chickenBody(3), skin.chickenBody(3), skin.chickenBody(4), skin.chickenBody(4), skin.chickenBody(3), skin.chickenFace()]); head.position.set(0, 0.1, -0.05); headG.add(head);
  const beak = box(0.14, 0.07, 0.14, tex(4, 4, (gg) => R(gg, 0, 0, 4, 4, '#ff9c1c'))); beak.position.set(0, 0.07, -0.2); headG.add(beak);
  const wattle = box(0.06, 0.1, 0.05, tex(4, 4, (gg) => R(gg, 0, 0, 4, 4, '#d8281c'))); wattle.position.set(0, -0.02, -0.17); headG.add(wattle);
  const comb = box(0.06, 0.1, 0.15, tex(4, 4, (gg) => R(gg, 0, 0, 4, 4, '#d8281c'))); comb.position.set(0, 0.29, -0.05); headG.add(comb);
  g.add(headG); const tailF = box(0.22, 0.28, 0.08, skin.chickenWing()); tailF.position.set(0, 0.7, 0.36); tailF.rotation.x = 0.5; g.add(tailF);
  const legs = [-1, 1].map((s) => { const l = limb(0.05, 0.34, 0.05, tex(4, 4, (gg) => R(gg, 0, 0, 4, 4, '#f0b020')), s * 0.1, 0.36, 0.04); const foot = box(0.14, 0.03, 0.16, tex(4, 4, (gg) => R(gg, 0, 0, 4, 4, '#f0b020'))); foot.position.set(0, -0.34, -0.04); l.add(foot); g.add(l); return l; });
  return { group: g, height: 0.95, legs, wings, head: headG, gait: 14 };
}
function humanoid(isZombie) {
  const g = new THREE.Group(), face = isZombie ? skin.zombieHead(true) : null;
  const torso = box(0.5, 0.72, 0.26, isZombie ? skin.zombieShirt(4) : skin.creeper(1)); torso.position.set(0, 0.98, 0); g.add(torso);
  const headG = new THREE.Group(); headG.position.set(0, 1.34, 0);
  const hm = skin.zombieHead(false), head = box(0.5, 0.5, 0.5, [hm, hm, hm, hm, hm, face]); head.position.y = 0.25; headG.add(head); g.add(headG);
  const arms = [-1, 1].map((s) => { const a = limb(0.22, 0.72, 0.22, skin.zombieArm(), s * 0.36, 1.32, 0); a.rotation.x = -1.4; g.add(a); return a; });
  const legs = [-1, 1].map((s) => { const l = limb(0.25, 0.62, 0.25, skin.zombieLeg(), s * 0.13, 0.62, 0); g.add(l); return l; });
  return { group: g, height: 1.9, legs, arms, head: headG, gait: 9 };
}
function creeper() {
  const g = new THREE.Group(), skinT = skin.creeper(21), body = box(0.5, 0.75, 0.3, skinT); body.position.set(0, 0.8, 0); g.add(body);
  const headG = new THREE.Group(); headG.position.set(0, 1.18, 0); const head = box(0.5, 0.5, 0.5, [skinT, skinT, skinT, skinT, skinT, skin.creeperFace()]); head.position.y = 0.25; headG.add(head); g.add(headG);
  const legs = [[-0.13, -0.2], [0.13, -0.2], [-0.13, 0.2], [0.13, 0.2]].map(([x, z]) => { const l = limb(0.25, 0.43, 0.25, skinT, x, 0.43, z); g.add(l); return l; });
  return { group: g, height: 1.7, legs, head: headG, gait: 10 };
}

export function makeMob(type) {
  mats.length = 0;
  const made = [cow, sheep, chicken, () => humanoid(true), creeper][type](), mine = mats.slice(); mats.length = 0;
  const S = { phase: Math.random() * 6, flash: 0, headY: 0, eatK: 0, fall: 0 };
  const root = new THREE.Group(); root.add(made.group);
  // f = { moving, hurt, burn, eat, sw, speed, air, look (guinada desejada da cabeça, radianos), t }
  function tick(dt, f) {
    S.phase += dt * (f.moving ? made.gait * Math.min(1.4, 0.6 + f.speed * 0.25) : 0); const sw = f.moving ? Math.sin(S.phase) * 0.75 : 0;
    made.legs?.forEach((l, i) => { l.rotation.x = (made.legs.length === 4 ? (i === 0 || i === 3 ? 1 : -1) : (i === 0 ? 1 : -1)) * sw; });
    if (made.arms) made.arms.forEach((a, i) => { a.rotation.x = -1.4 + (i === 0 ? 1 : -1) * Math.sin(S.phase) * 0.12 + Math.sin(f.t * 2.2) * 0.04; });
    if (made.wings) made.wings.forEach((w) => { const flap = f.air || (f.moving && f.speed > 3.4) ? Math.sin(f.t * 34) * 0.9 + 0.7 : 0.05; w.rotation.z = w.userData.s * flap; });
    if (made.head) { S.headY += (Math.max(-0.7, Math.min(0.7, f.look || 0)) - S.headY) * Math.min(1, dt * 8); made.head.rotation.y = S.headY; S.eatK += ((f.eat ? 1 : 0) - S.eatK) * Math.min(1, dt * 7); made.head.rotation.x = S.eatK * 0.95 + (f.moving ? Math.sin(S.phase * 2) * 0.05 : 0); }
    // piscadas: vermelho ao apanhar, laranja pegando fogo, branco no pavio do creeper
    S.flash = f.hurt ? 1 : Math.max(0, S.flash - dt * 4); let r = S.flash * 0.7, gg = 0, b = 0;
    if (f.burn) { r = Math.max(r, 0.55 + Math.sin(f.t * 24) * 0.2); gg = 0.22; }
    if (f.sw > 0) { const w = (Math.sin(f.t * (10 + f.sw * 14)) > 0 ? 0.8 : 0.1) * Math.min(1, f.sw * 2); r = gg = b = Math.max(w, r); }
    mine.forEach((m) => m.emissive.setRGB(r, gg, b));
    root.scale.set(1 + (f.sw || 0) * 0.32, 1 + (f.sw || 0) * 0.12, 1 + (f.sw || 0) * 0.32);
  }
  return { group: root, height: made.height, tick };
}
export const MOB_BOX = [[0.45, 1.4], [0.45, 1.3], [0.28, 0.85], [0.28, 1.9], [0.3, 1.7]]; // meia largura e altura da caixa de acerto de cada tipo
export { MOB };
