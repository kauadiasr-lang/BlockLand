import * as THREE from 'three';
import { MOB } from '/shared/mobs.js';

// Modelos 3D dos mobs do One Block, feitos de caixas com texturas pintadas por código (pixel art). Todos olham para -z.
// makeMob(type) -> { group, height, tick(dt, f) } ; f = { moving, hurt, burn, eat, sw, speed, air, look } (estado vindo do servidor)
const rnd = (seed) => { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
const tex = (w, h, paint) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; paint(g, w, h); const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; return t; };
const R = (g, x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
const noise = (g, w, h, base, cols, seed, density = 0.5) => { const r = rnd(seed); R(g, 0, 0, w, h, base); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (r() < density) R(g, x, y, 1, 1, cols[Math.floor(r() * cols.length)]); };
const shade = (g, w, h) => { g.fillStyle = 'rgba(0,0,0,0.14)'; g.fillRect(0, h - 2, w, 2); g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(0, 0, w, 1); };
// pixel art feita à mão: `rows` são strings de 1 letra por pixel, `pal` mapeia letra -> cor ('.' = não pinta)
const pix = (g, rows, pal, ox = 0, oy = 0) => rows.forEach((row, y) => [...row].forEach((c, x) => { if (pal[c]) R(g, ox + x, oy + y, 1, 1, pal[c]); }));
const grad = (g, w, h, top, bot) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, top); gr.addColorStop(1, bot); g.fillStyle = gr; g.fillRect(0, 0, w, h); };
const rim = (g, w, h, light = 'rgba(255,255,255,0.14)', dark = 'rgba(0,0,0,0.28)') => { g.fillStyle = light; g.fillRect(0, 0, w, 1); g.fillRect(0, 0, 1, h); g.fillStyle = dark; g.fillRect(0, h - 1, w, 1); g.fillRect(w - 1, 0, 1, h); }; // luz em cima/esquerda, sombra embaixo/direita
const blotch = (g, seed, n, cols, w, h, size = 2) => { const r = rnd(seed); for (let k = 0; k < n; k++) { const x = Math.floor(r() * (w - size)), y = Math.floor(r() * (h - size)); R(g, x, y, size, size - (r() < 0.5 ? 1 : 0), cols[k % cols.length]); } }; // manchas agrupadas (não pixel solto)
const ZP = { S: '#8fa070', L: '#a6b886', D: '#6f8058', K: '#46553a', B: '#17140f', W: '#ece5c8', w: '#c9c19f', R: '#8a3434', H: '#4d382a', h: '#33241a', E: '#ff5030', Y: '#ffd46a' };
const texCache = new Map(); // texturas pintadas uma vez só e compartilhadas por todos os mobs (evita criar canvas a cada nascimento)
const solid = (color) => { const k = 'solid' + color; if (!texCache.has(k)) texCache.set(k, tex(4, 4, (g) => R(g, 0, 0, 4, 4, color))); return texCache.get(k); };
const mats = []; // materiais do mob atual (para piscar de vermelho, branco ou laranja)
const mat = (t) => { const m = new THREE.MeshLambertMaterial({ map: t }); mats.push(m); return m; };
// caixa com 6 faces (ordem do Three: +x, -x, +y, -y, +z, -z). `f` = textura única ou lista de 6.
function box(w, h, d, f) { const m = Array.isArray(f) ? f.map(mat) : mat(f); return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); }
// membro: pivô no topo (balança a partir da articulação)
function limb(w, h, d, f, x, y, z) { const g = new THREE.Group(); const m = box(w, h, d, f); m.position.y = -h / 2; g.add(m); g.position.set(x, y, z); return g; }

// ---- texturas por mob ----
const skin = {
  cowBody: (seed) => tex(32, 32, (g, w, h) => { noise(g, w, h, '#f1f1ee', ['#e6e6e2'], seed, 0.2); const r = rnd(seed * 7); for (let k = 0; k < 5; k++) { const x = Math.floor(r() * 26), y = Math.floor(r() * 26), ww = 4 + Math.floor(r() * 7), hh = 3 + Math.floor(r() * 6); R(g, x, y, ww, hh, '#1d1d22'); R(g, x + 1, y - 1, Math.max(1, ww - 2), 1, '#1d1d22'); R(g, x + 1, y + hh, Math.max(1, ww - 2), 1, '#1d1d22'); } shade(g, w, h); }),
  zSkin: (seed = 31) => tex(16, 16, (g, w, h) => { grad(g, w, h, '#a2b482', '#82946a'); blotch(g, seed, 3, ['#6f8058', '#7a8b61'], w, h, 3); rim(g, w, h); }),
  zFace: () => tex(16, 16, (g, w, h) => {
    grad(g, w, h, '#a2b482', '#84966c');
    pix(g, ['hHhHHhHHHhHHhHhH', 'HhHHhHHhHhHhHHhH', 'SHhSSHhSSSHhSSHS', 'SSSSSSSSSSSSSSSS', 'DDDDDSSSSSSDDDDD', 'SDKKKDSSSSDKKKDS', 'SDKEEKDSSDKYYKDS', 'SDKKKDSSSSDKKKDS', 'SSDDDSSDDSSDDDSS', 'SSSSSSSDDSSSSSSS', 'SSSSSSSSSSSSSSSS', 'SSDBBBBBBBBBBDSS', 'SSBWWBWWBWWBWWBS', 'SSBWRRRRRRRRWBSS', 'SDDBBBBBBBBBBDDS', 'DDDDDDDDDDDDDDDD'], ZP);
    pix(g, ['K', 'K', 'K', 'K'], ZP, 2, 8); R(g, 1, 9, 3, 1, '#46553a'); R(g, 1, 11, 3, 1, '#46553a'); // cicatriz costurada na bochecha
    R(g, 11, 8, 3, 2, '#6f8058'); R(g, 12, 9, 2, 2, '#46553a'); // pele necrosada
    rim(g, w, h, 'rgba(255,255,255,0.08)', 'rgba(0,0,0,0.25)');
  }),
  zHair: () => tex(16, 16, (g, w, h) => { grad(g, w, h, '#58402e', '#3a281c'); const r = rnd(8); for (let k = 0; k < 9; k++) { const x = Math.floor(r() * 15), y = Math.floor(r() * 10); R(g, x, y, 1, 4 + Math.floor(r() * 3), k % 2 ? '#2a1c12' : '#6a4e38'); } rim(g, w, h); }),
  zShirt: (seed = 4) => tex(16, 24, (g, w, h) => {
    grad(g, w, h, '#9a7a56', '#6e5238'); for (const x of [4, 10]) { R(g, x, 0, 1, h, 'rgba(0,0,0,0.18)'); R(g, x + 1, 0, 1, h, 'rgba(255,255,255,0.08)'); }
    R(g, 0, 7, w, 1, '#58402a'); blotch(g, seed, 3, ['#5a4430', '#4a3624'], w, h, 3);
    for (let x = 0; x < w; x += 2) { const d = 1 + ((x * 7 + seed) % 3); R(g, x, h - d, 2, d, '#33261a'); } rim(g, w, h);
  }),
  zChest: () => tex(16, 24, (g, w, h) => {
    grad(g, w, h, '#9a7a56', '#6e5238'); for (const x of [2, 13]) { R(g, x, 0, 1, h, 'rgba(0,0,0,0.18)'); } R(g, 0, 7, w, 1, '#58402a');
    pix(g, ['..KKKKKKKKKK..', '.KKRRRRRRRRKK.', '.KRRRRRRRRRRK.', '.KRRRRRRRRRRK.', '.KRRRRRRRRRRK.', '.KRRRRRRRRRRK.', '.KRRRRRRRRRRK.', '.KRRRRRRRRRRK.', '.KRRRRRRRRRRK.', '.KRRRRRRRRRRK.', '..KKRRRRRRKK..'], { K: '#3a281c', R: '#7a3030' }, 1, 3);
    for (const y of [5, 7, 9, 11]) { pix(g, ['.wWWWW..WWWWw.'], ZP, 1, y); R(g, 2, y + 1, 3, 1, '#a89e7e'); R(g, 11, y + 1, 3, 1, '#a89e7e'); } R(g, 7, 4, 2, 9, '#d8d0b0'); R(g, 7, 4, 1, 9, '#f4eed8'); // costelas + esterno
    pix(g, ['...K.....K...', '..KKK...KKK..'], { K: '#3a281c' }, 1, 14); // rasgos
    for (let x = 0; x < w; x += 2) { const d = 1 + ((x * 5) % 3); R(g, x, h - d, 2, d, '#33261a'); } rim(g, w, h);
  }),
  zPants: () => tex(16, 24, (g, w, h) => {
    grad(g, w, h, '#5a5850', '#3c3a34'); R(g, 7, 2, 1, h - 2, 'rgba(0,0,0,0.22)'); R(g, 0, 0, w, 2, '#2c2a26'); R(g, 3, 9, 4, 3, '#6a6458'); R(g, 3, 9, 4, 1, '#7a7468'); // remendo no joelho
    R(g, 3, 9, 1, 3, 'rgba(0,0,0,0.25)'); for (let x = 3; x < 7; x += 2) { R(g, x, 10, 1, 1, '#2c2a26'); }
    for (let x = 0; x < w; x += 2) { const d = 2 + ((x * 3) % 3); R(g, x, h - d, 2, d, '#26241f'); } rim(g, w, h);
  }),
  zBare: () => tex(16, 24, (g, w, h) => { grad(g, w, h, '#a2b482', '#7e9066'); blotch(g, 5, 3, ['#6f8058'], w, h, 3); R(g, 0, 9, w, 3, '#d8cfb0'); R(g, 0, 9, w, 1, '#efe8d0'); R(g, 0, 11, w, 1, '#a89e80'); R(g, 0, 15, w, 3, '#d8cfb0'); R(g, 0, 15, w, 1, '#efe8d0'); R(g, 0, 17, w, 1, '#a89e80'); for (let x = 3; x < w; x += 5) R(g, x, 9, 1, 9, 'rgba(0,0,0,0.12)'); rim(g, w, h); }),
  zArm: () => tex(16, 24, (g, w, h) => {
    grad(g, w, h, '#a2b482', '#7e9066'); R(g, 0, 0, w, 8, '#8a6a48'); R(g, 0, 0, w, 3, '#9a7a56'); for (let x = 0; x < w; x += 2) R(g, x, 8, 2, 1 + (x % 3), '#33261a');
    R(g, 0, 11, w, 3, '#d8cfb0'); R(g, 0, 11, w, 1, '#efe8d0'); R(g, 0, 13, w, 1, '#a89e80'); R(g, 0, 17, w, 3, '#d8cfb0'); R(g, 0, 17, w, 1, '#efe8d0'); R(g, 0, 19, w, 1, '#a89e80'); R(g, 3, 20, 4, 3, '#6f8058'); rim(g, w, h);
  }),
  zHand: () => tex(8, 8, (g, w, h) => { grad(g, w, h, '#93a574', '#6f8058'); R(g, 0, 5, w, 1, 'rgba(0,0,0,0.2)'); rim(g, w, h); }),
  pod: (seed = 21) => tex(16, 16, (g, w, h) => { grad(g, w, h, '#ff8a54', '#e0522e'); const r = rnd(seed); for (let k = 0; k < 3; k++) { const x = 1 + Math.floor(r() * 11), y = 1 + Math.floor(r() * 10); pix(g, ['.YY.', 'YWYY', 'YYYK', '.KK.'], { Y: '#ffd46a', W: '#fff2b4', K: '#d89a32' }, x, y); } rim(g, w, h, 'rgba(255,255,255,0.18)', 'rgba(90,20,10,0.4)'); }),
  podFace: () => tex(16, 16, (g, w, h) => {
    grad(g, w, h, '#ff8a54', '#e0522e');
    pix(g, ['.................', '..DD.......DD...'], {}, 0, 0);
    pix(g, ['................', '.KK..........KK.', '..KKK......KKK..', '...KKK....KKK...', '................', '..WWWW....WWWW..', '.WWWWWW..WWWWWW.', '.WWBBWW..WWBBWW.', '.WWBBWW..WWBBWW.', '..WWWW....WWWW..', '................', '................', '................', '................', '................', '................'], { K: '#6a1a10', W: '#fff6dc', B: '#2a0b08' }, 0, 0);
    R(g, 3, 10, 10, 5, '#ffc888'); R(g, 3, 10, 10, 1, '#fde0b4'); pix(g, ['KKKKKKKKKK', 'KWKWKWKWKK', 'KKKKKKKKKK'], { K: '#4a1008', W: '#fff6dc' }, 3, 11); R(g, 3, 14, 10, 1, '#e8a868');
    rim(g, w, h, 'rgba(255,255,255,0.15)', 'rgba(90,20,10,0.4)');
  }),
  podDark: () => tex(8, 8, (g, w, h) => { grad(g, w, h, '#c4442a', '#8a2a18'); R(g, 0, 0, w, 1, '#e0603c'); R(g, 0, h - 1, w, 1, '#5a160c'); R(g, w - 1, 0, 1, h, '#6a1a10'); }),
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
};

// as texturas são iguais para todos os mobs do mesmo tipo: pinta uma vez e reaproveita (os materiais, que piscam, continuam um por mob)
for (const k of Object.keys(skin)) { const fn = skin[k], cache = new Map(); skin[k] = (...a) => { const key = a.join(','); if (!cache.has(key)) cache.set(key, fn(...a)); return cache.get(key); }; }

function cow() {
  const body = box(0.84, 0.64, 1.25, [skin.cowSide(), skin.cowSide(), skin.cowBody(3), skin.cowBody(4), skin.cowSide(), skin.cowSide()]); body.position.set(0, 0.96, 0.06);
  const g = new THREE.Group(); g.add(body);
  const legs = [[-0.26, -0.42], [0.26, -0.42], [-0.26, 0.5], [0.26, 0.5]].map(([x, z]) => { const l = limb(0.24, 0.64, 0.24, skin.cowLeg(), x, 0.64, z); g.add(l); return l; });
  const headG = new THREE.Group(); headG.position.set(0, 1.2, -0.7);
  const head = box(0.5, 0.46, 0.46, [skin.cowSide(), skin.cowSide(), skin.cowSide(), skin.cowSide(), skin.cowSide(), skin.cowFace()]); head.position.z = -0.1; headG.add(head);
  for (const s of [-1, 1]) { const horn = box(0.07, 0.2, 0.07, solid('#e8e2cc')); horn.position.set(s * 0.22, 0.3, -0.1); horn.rotation.z = -s * 0.45; headG.add(horn); const ear = box(0.18, 0.08, 0.13, solid('#1d1d22')); ear.position.set(s * 0.33, 0.14, -0.04); headG.add(ear); }
  g.add(headG);
  const udder = box(0.26, 0.12, 0.3, solid('#e8a8a0')); udder.position.set(0, 0.6, 0.52); g.add(udder);
  const tail = box(0.06, 0.4, 0.06, solid('#1d1d22')); tail.position.set(0, 1.0, 0.72); tail.rotation.x = 0.35; g.add(tail);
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
  const beak = box(0.14, 0.07, 0.14, solid('#ff9c1c')); beak.position.set(0, 0.07, -0.2); headG.add(beak);
  const wattle = box(0.06, 0.1, 0.05, solid('#d8281c')); wattle.position.set(0, -0.02, -0.17); headG.add(wattle);
  const comb = box(0.06, 0.1, 0.15, solid('#d8281c')); comb.position.set(0, 0.29, -0.05); headG.add(comb);
  g.add(headG); const tailF = box(0.22, 0.28, 0.08, skin.chickenWing()); tailF.position.set(0, 0.7, 0.36); tailF.rotation.x = 0.5; g.add(tailF);
  const legs = [-1, 1].map((s) => { const l = limb(0.05, 0.34, 0.05, solid('#f0b020'), s * 0.1, 0.36, 0.04); const foot = box(0.14, 0.03, 0.16, solid('#f0b020')); foot.position.set(0, -0.34, -0.04); l.add(foot); g.add(l); return l; });
  return { group: g, height: 0.95, legs, wings, head: headG, gait: 14 };
}
for (const name of Object.keys(skin)) { const fn = skin[name]; skin[name] = (...a) => { const k = name + JSON.stringify(a); if (!texCache.has(k)) texCache.set(k, fn(...a)); return texCache.get(k); }; }
const glow = (w, h, d, col, op = 1) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: col, transparent: op < 1, opacity: op })); // brilha, não pisca com o dano
// Zumbi: morto-vivo encurvado de pele cinza-esverdeada, roupa marrom em trapos, costelas à mostra, ataduras e cabelo desgrenhado,
// olhos fundos de brilho vermelho/âmbar, boca aberta de dentes tortos e braços estendidos para frente
function zumbi() {
  const g = new THREE.Group(), lean = new THREE.Group(); lean.position.set(0, 0.62, 0); lean.rotation.x = 0.26; g.add(lean);
  const sh = [skin.zShirt(4), skin.zShirt(5), skin.zShirt(6), skin.zPants(), skin.zShirt(7), skin.zChest()];
  const torso = box(0.56, 0.76, 0.3, sh); torso.position.set(0, 0.42, 0); lean.add(torso);
  const headG = new THREE.Group(); headG.position.set(0, 0.88, -0.1);
  const head = box(0.54, 0.54, 0.54, [skin.zSkin(32), skin.zSkin(33), skin.zHair(), skin.zSkin(34), skin.zSkin(35), skin.zFace()]); head.position.y = 0.27; headG.add(head);
  for (const [x, z, w, ry] of [[-0.14, -0.1, 0.2, 0.3], [0.1, 0.05, 0.22, -0.4], [-0.02, 0.2, 0.2, 0.2]]) { const t = box(w, 0.1, 0.16, skin.zHair()); t.position.set(x, 0.58, z); t.rotation.set(0.1, ry, x * 2); headG.add(t); } // mechas
  for (const s of [-1, 1]) { const e = glow(0.055, 0.045, 0.02, s < 0 ? '#ff5030' : '#ffd46a'); e.position.set(s * 0.14, 0.3, -0.272); headG.add(e); }
  lean.add(headG);
  const arms = [-1, 1].map((s) => {
    const a = limb(0.22, 0.76, 0.22, skin.zArm(), s * 0.4, 0.74, 0); a.rotation.z = s * 0.05;
    const hand = box(0.17, 0.17, 0.17, skin.zHand()); hand.position.set(0, -0.82, 0); a.add(hand);
    for (const f of [-1, 0, 1]) { const fi = box(0.05, 0.15, 0.05, skin.zHand()); fi.position.set(f * 0.06, -0.97, 0); fi.rotation.x = 0.35; a.add(fi); }
    lean.add(a); return a;
  });
  const legs = [-1, 1].map((s) => {
    const l = limb(0.27, 0.66, 0.27, skin.zPants(), s * 0.15, 0.66, 0);
    if (s > 0) { const bare = box(0.28, 0.3, 0.28, skin.zBare()); bare.position.y = -0.5; l.add(bare); }
    const foot = box(0.3, 0.12, 0.38, skin.zHand()); foot.position.set(0, -0.64, -0.05); l.add(foot);
    g.add(l); return l;
  });
  return { group: g, height: 1.95, legs, arms, head: headG, gait: 8 };
}
// Estourão: bolota quadrada cor de brasa com pintas de esporo, cara zangada, coroa de espinhos e pavio aceso; incha antes de estourar
function estourao() {
  const g = new THREE.Group(), pod = skin.pod(21), dk = skin.podDark();
  const body = box(0.84, 0.74, 0.74, [pod, pod, skin.pod(22), dk, skin.pod(23), skin.podFace()]); body.position.y = 0.8; g.add(body);
  for (const [x, y, z, w, h, d] of [[0.43, 0.9, 0.1, 0.06, 0.2, 0.2], [-0.43, 0.7, -0.12, 0.06, 0.18, 0.18], [0.43, 0.62, -0.18, 0.06, 0.14, 0.14], [-0.43, 0.96, 0.16, 0.06, 0.14, 0.14]]) { const sp = box(w, h, d, (texCache.get('podspot') || (texCache.set('podspot', tex(4, 4, (gg) => { R(gg, 0, 0, 4, 4, '#ffd36a'); R(gg, 0, 0, 2, 2, '#fff0b0'); })), texCache.get('podspot')))); sp.position.set(x, y, z); g.add(sp); }
  [[-0.24, -0.18, 0.2], [0, 0.1, 0.28], [0.24, -0.1, 0.18], [-0.12, 0.2, 0.16], [0.2, 0.22, 0.2]].forEach(([x, z, h], k) => { const sp = box(0.12, h, 0.12, dk); sp.position.set(x, 1.17 + h / 2, z); sp.rotation.set(Math.sin(k) * 0.25, k, Math.cos(k * 2) * 0.25); g.add(sp); });
  const fuse = box(0.09, 0.2, 0.09, dk); fuse.position.set(0, 1.45, 0.02); g.add(fuse); const tip = glow(0.13, 0.13, 0.13, '#ffd24a'); tip.position.set(0, 1.6, 0.02); g.add(tip);
  const legs = [[-0.26, -0.22], [0.26, -0.22], [-0.26, 0.22], [0.26, 0.22]].map(([x, z]) => { const l = limb(0.24, 0.4, 0.24, dk, x, 0.4, z); g.add(l); return l; });
  return { group: g, height: 1.65, legs, head: null, tip, gait: 11 };
}

export function makeMob(type) {
  mats.length = 0;
  const made = [cow, sheep, chicken, zumbi, estourao][type](), mine = mats.slice(); mats.length = 0;
  if (type >= 3) mine.forEach((m) => { m.emissiveMap = m.map; m.needsUpdate = true; });
  const S = { phase: Math.random() * 6, flash: 0, headY: 0, eatK: 0, fall: 0 };
  const root = new THREE.Group(); root.add(made.group);
  // f = { moving, hurt, burn, eat, sw, speed, air, look (guinada desejada da cabeça, radianos), t }
  function tick(dt, f) {
    S.phase += dt * (f.moving ? made.gait * Math.min(1.4, 0.6 + f.speed * 0.25) : 0); const sw = f.moving ? Math.sin(S.phase) * 0.75 : 0;
    made.legs?.forEach((l, i) => { l.rotation.x = (made.legs.length === 4 ? (i === 0 || i === 3 ? 1 : -1) : (i === 0 ? 1 : -1)) * sw; });
    if (made.tip) made.tip.scale.setScalar(1 + Math.sin(f.t * 18) * 0.25 + (f.sw || 0) * 0.8);
    if (made.arms) made.arms.forEach((a, i) => { a.rotation.x = -1.4 + (i === 0 ? 1 : -1) * Math.sin(S.phase) * 0.12 + Math.sin(f.t * 2.2) * 0.04; });
    if (made.wings) made.wings.forEach((w) => { const flap = f.air || (f.moving && f.speed > 3.4) ? Math.sin(f.t * 34) * 0.9 + 0.7 : 0.05; w.rotation.z = w.userData.s * flap; });
    if (made.head) { S.headY += (Math.max(-0.7, Math.min(0.7, f.look || 0)) - S.headY) * Math.min(1, dt * 8); made.head.rotation.y = S.headY; S.eatK += ((f.eat ? 1 : 0) - S.eatK) * Math.min(1, dt * 7); made.head.rotation.x = S.eatK * 0.95 + (f.moving ? Math.sin(S.phase * 2) * 0.05 : 0); }
    // piscadas: vermelho ao apanhar, laranja pegando fogo, branco no pavio do estourao
    S.flash = f.hurt ? 1 : Math.max(0, S.flash - dt * 4); let r = S.flash * 0.7, gg = 0, b = 0;
    if (f.burn) { r = Math.max(r, 0.55 + Math.sin(f.t * 24) * 0.2); gg = 0.22; }
    if (f.sw > 0) { const w = (Math.sin(f.t * (10 + f.sw * 14)) > 0 ? 0.8 : 0.1) * Math.min(1, f.sw * 2); r = gg = b = Math.max(w, r); }
    const base = type >= 3 ? 0.38 : 0; // os monstros têm brilho próprio: continuam visíveis no escuro
    mine.forEach((m) => m.emissive.setRGB(base + r, base + gg, base + b));
    root.scale.set(1 + (f.sw || 0) * 0.32, 1 + (f.sw || 0) * 0.12, 1 + (f.sw || 0) * 0.32);
  }
  // libera geometrias e materiais deste mob (as texturas são compartilhadas e ficam no cache)
  function dispose() { root.traverse((o) => { if (!o.isSprite) o.geometry?.dispose(); (Array.isArray(o.material) ? o.material : o.material ? [o.material] : []).forEach((m) => m.dispose()); }); }
  return { group: root, height: made.height, tick, dispose };
}
export const MOB_BOX = [[0.45, 1.4], [0.45, 1.3], [0.28, 0.85], [0.4, 1.9], [0.45, 1.65]]; // meia largura e altura da caixa de acerto de cada tipo
export { MOB };
