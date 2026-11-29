import * as THREE from 'three';

import { PRESETS, parseLook, sanitizeLook, DEFAULT_LOOK } from '/shared/looks.js';
export const SKINS = PRESETS; // compatibilidade: lista de estilos prontos

const mat = (c) => new THREE.MeshLambertMaterial({ color: c });
const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);

let _shadowTex = null;
export function shadowTexture() {
  if (_shadowTex) return _shadowTex;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(0.6, 'rgba(0,0,0,.28)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return (_shadowTex = new THREE.CanvasTexture(c));
}
export function blobShadow(size = 1) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.03; m.renderOrder = 1; return m;
}
export function labelSprite(text, { size = 0.5, color = '#fff', bg = 'rgba(0,0,0,.55)', font = '700 52px system-ui, sans-serif', depth = false } = {}) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = Math.min(500, g.measureText(text).width + 44);
  if (bg) { g.fillStyle = bg; g.beginPath(); g.roundRect(256 - w / 2, 16, w, 96, 26); g.fill(); }
  g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,.6)'; g.strokeText(text, 256, 66);
  g.fillStyle = color; g.fillText(text, 256, 66);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: depth, transparent: true }));
  s.scale.set(size * 4, size, 1); s.renderOrder = 20;
  return s;
}

// ---------- texturas do personagem ----------
const tcache = new Map();
function canvasTex(w, h, draw, key) {
  if (key && tcache.has(key)) return tcache.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
  if (key) tcache.set(key, t); return t;
}
function faceTexture(L) {
  return canvasTex(32, 32, (g) => {
    g.fillStyle = L.sk; g.fillRect(0, 0, 32, 32);
    const eye = (x, y, w, h) => { g.fillStyle = '#fff'; g.fillRect(x, y, w, h); g.fillStyle = L.ey; g.fillRect(x + 1, y, w - 2, h); g.fillStyle = '#10101c'; g.fillRect(x + 1, y + 1, w - 3, h - 1); g.fillStyle = '#fff'; g.fillRect(x + 1, y, 1, 1); };
    const brow = (x, y, w, tilt = 0) => { g.fillStyle = 'rgba(40,24,16,.7)'; g.fillRect(x, y + tilt, w, 1); };
    if (L.fc === 2) { eye(7, 13, 5, 5); g.fillStyle = '#10101c'; g.fillRect(19, 15, 6, 1); g.fillRect(20, 14, 4, 1); } // piscadinha
    else if (L.fc === 1) { g.fillStyle = '#10101c'; for (const x of [7, 19]) { g.fillRect(x, 16, 1, 1); g.fillRect(x + 1, 15, 3, 1); g.fillRect(x + 4, 16, 1, 1); } } // feliz ^^
    else if (L.fc === 3) { eye(7, 12, 5, 7); eye(20, 12, 5, 7); } // surpreso
    else if (L.fc === 4) { eye(7, 14, 5, 4); eye(20, 14, 5, 4); brow(6, 11, 7, 1); brow(19, 11, 7, 0); } // sério
    else { eye(7, 13, 5, 5); eye(20, 13, 5, 5); }
    if (L.fc !== 4) { brow(7, 10, 5); brow(20, 10, 5); }
    g.fillStyle = 'rgba(255,110,130,.35)'; g.fillRect(4, 19, 4, 2); g.fillRect(24, 19, 4, 2);
    g.fillStyle = '#7a3a38';
    if (L.fc === 3) { g.fillRect(14, 23, 4, 4); } else if (L.fc === 4) { g.fillRect(12, 25, 8, 1); } else if (L.fc === 1) { g.fillRect(11, 23, 10, 1); g.fillRect(12, 24, 8, 2); } else { g.fillRect(12, 24, 8, 1); g.fillRect(11, 23, 1, 1); g.fillRect(20, 23, 1, 1); }
  }, 'f' + L.sk + L.ey + L.fc);
}
// Textura do tronco por FACE: frente, costas e laterais são desenhadas separadas (antes a mesma imagem ia nas 6 faces, e o bolso e os
// cordões do moletom apareciam também nas costas e espremidos nas laterais). Só os modelos simétricos (lisa, listrada) repetem.
export function torsoTexture(L, face = 'front') {
  const sh = (c, k) => { const n = parseInt(c.slice(1), 16); const v = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => Math.max(0, Math.min(255, Math.round(x * k)))); return `rgb(${v})`; };
  // dígitos 3x5 para o número da camisa de time (nas costas)
  const DIG = { 0: ['111', '101', '101', '101', '111'], 1: ['010', '110', '010', '010', '111'], 2: ['111', '001', '111', '100', '111'], 3: ['111', '001', '111', '001', '111'], 4: ['101', '101', '111', '001', '001'], 5: ['111', '100', '111', '001', '111'], 6: ['111', '100', '111', '101', '111'], 7: ['111', '001', '010', '010', '010'], 8: ['111', '101', '111', '101', '111'], 9: ['111', '101', '111', '001', '111'] };
  return canvasTex(32, 32, (g) => {
    g.fillStyle = L.tc; g.fillRect(0, 0, 32, 32);
    const front = face === 'front', back = face === 'back', side = face === 'side';
    if (L.tp === 1) { g.fillStyle = L.t2; for (let y = 2; y < 32; y += 8) g.fillRect(0, y, 32, 4); } // listrada: simétrica, igual em volta
    else if (L.tp === 2) { // moletom
      if (front) { g.fillStyle = sh(L.tc, 0.78); g.fillRect(6, 20, 20, 9); g.fillStyle = L.t2; g.fillRect(12, 2, 1, 9); g.fillRect(19, 2, 1, 9); } // bolso canguru e cordões
      else if (back) { g.fillStyle = sh(L.tc, 0.9); g.fillRect(0, 0, 32, 5); g.fillStyle = sh(L.tc, 0.85); g.fillRect(15, 5, 2, 25); } // sombra do capuz e costura central: liso, sem bolso nem cordão
      else { g.fillStyle = sh(L.tc, 0.9); g.fillRect(0, 0, 32, 4); } // laterais lisas
    } else if (L.tp === 3) { // camisa de time
      g.fillStyle = L.t2; g.fillRect(0, 0, 32, 3); g.fillRect(0, 29, 32, 3);
      if (front) { const cx = 16, cy = 15; g.fillRect(cx - 1, cy - 5, 3, 11); g.fillRect(cx - 5, cy - 1, 11, 3); g.fillRect(cx - 3, cy - 3, 7, 7); g.fillStyle = L.tc; g.fillRect(cx - 1, cy - 2, 3, 5); g.fillRect(cx - 2, cy - 1, 5, 3); } // escudo no peito
      else if (back) { g.fillRect(9, 7, 14, 2); const n = String((Math.abs(parseInt(L.tc.slice(1), 16) + parseInt(L.t2.slice(1), 16)) % 90) + 10); // nome + número grande (depende das cores)
        n.split('').forEach((d, k) => DIG[d].forEach((row, y) => row.split('').forEach((b, x) => { if (b === '1') g.fillRect(8 + k * 9 + x * 3, 12 + y * 3, 3, 3); }))); }
    } else if (L.tp === 4) { // armadura
      if (front) { g.fillStyle = L.t2; g.fillRect(2, 2, 28, 28); g.fillStyle = L.tc; g.fillRect(4, 4, 24, 24); g.fillStyle = sh(L.t2, 1.1); g.fillRect(14, 4, 4, 24); g.fillStyle = L.t2; for (const [x, y] of [[5, 5], [25, 5], [5, 25], [25, 25]]) g.fillRect(x, y, 2, 2); }
      else if (back) { g.fillStyle = L.t2; g.fillRect(2, 2, 28, 28); g.fillStyle = L.tc; g.fillRect(4, 4, 24, 24); g.fillStyle = sh(L.t2, 0.8); g.fillRect(15, 4, 2, 24); for (let y = 7; y < 26; y += 5) g.fillRect(11, y, 10, 2); g.fillStyle = L.t2; for (const [x, y] of [[6, 6], [24, 6], [6, 24], [24, 24]]) g.fillRect(x, y, 2, 2); } // espinha e placas
      else { g.fillStyle = L.t2; g.fillRect(0, 2, 32, 2); g.fillRect(0, 28, 32, 2); }
    } else if (L.tp === 5) { // macacão
      g.fillStyle = L.t2; g.fillRect(0, 12, 32, 20);
      if (front) { g.fillStyle = L.tc; g.fillRect(6, 0, 4, 12); g.fillRect(22, 0, 4, 12); g.fillStyle = '#ffd23f'; g.fillRect(7, 12, 2, 2); g.fillRect(23, 12, 2, 2); g.fillStyle = sh(L.t2, 0.8); g.fillRect(11, 17, 10, 7); }
      else if (back) { g.fillStyle = sh(L.tc, 0.85); for (let k = 0; k < 12; k++) { g.fillRect(Math.round(6 + k * 1.33), k, 4, 1); g.fillRect(Math.round(22 - k * 1.33), k, 4, 1); } g.fillStyle = '#ffd23f'; g.fillRect(7, 12, 2, 2); g.fillRect(23, 12, 2, 2); } // alças cruzadas nas costas, sem bolso
    }
    g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(0, 30, 32, 2);
  }, `t${face}${L.tp}${L.tc}${L.t2}`);
}

// Personagem em blocos com articulações, totalmente guiado por `look`. Frente = -z local.
export function makeAvatar({ name = '', look = null, skin = null, nameColor = '#fff', npc = false } = {}) {
  const L = sanitizeLook(look || (typeof skin === 'number' ? PRESETS[skin % PRESETS.length].look : DEFAULT_LOOK));
  const group = new THREE.Group();
  const skinM = mat(L.sk), hairM = mat(L.hc), pantsM = mat(L.bc), shoeM = mat(L.sh), shirtM = new THREE.MeshLambertMaterial({ map: torsoTexture(L, 'front') }), backM = new THREE.MeshLambertMaterial({ map: torsoTexture(L, 'back') }), sideM = new THREE.MeshLambertMaterial({ map: torsoTexture(L, 'side') }), topM = mat(L.tc);
  const sleeveM = mat(L.tp === 1 || L.tp === 3 ? L.t2 : L.tc), mats = [skinM, pantsM, shoeM, hairM];
  const sleeveLong = L.tp === 2 || L.tp === 4, bare = L.tp === 5;

  // tronco
  const torso = box(0.56, 0.7, 0.3, [sideM, sideM, topM, topM, backM, shirtM]); torso.position.y = 1.05; group.add(torso); // ordem das faces: +x, -x, +y, -y, +z (costas), -z (frente)
  if (L.tp === 2) { const hood = box(0.5, 0.16, 0.2, mat(L.tc)); hood.position.set(0, 1.45, 0.14); group.add(hood); }
  // cabeça
  const faceM = new THREE.MeshLambertMaterial({ map: faceTexture(L) });
  const head = box(0.46, 0.46, 0.46, [skinM, skinM, skinM, skinM, skinM, faceM]); // índice 5 = face frontal (-z)
  const headPivot = new THREE.Group(); headPivot.position.y = 1.4; head.position.y = 0.23; headPivot.add(head); group.add(headPivot);
  const hb = (w, h, d, x, y, z, m = hairM) => { const b = box(w, h, d, m); b.position.set(x, y, z); headPivot.add(b); return b; };
  switch (L.hs) { // cabelos
    case 1: hb(0.5, 0.12, 0.5, 0, 0.5, 0); hb(0.5, 0.26, 0.1, 0, 0.36, 0.2); hb(0.1, 0.16, 0.34, 0.2, 0.38, -0.02); hb(0.1, 0.16, 0.34, -0.2, 0.38, -0.02); break;
    case 2: hb(0.5, 0.12, 0.5, 0, 0.5, 0); hb(0.5, 0.24, 0.1, 0, 0.36, 0.2); for (let i = -2; i <= 2; i++) { const sp = hb(0.09, 0.2 + (i % 2 ? 0 : 0.06), 0.09, i * 0.1, 0.62, (i % 2) * 0.1 - 0.04); sp.rotation.z = -i * 0.14; } break;
    case 3: hb(0.5, 0.12, 0.5, 0, 0.5, 0); hb(0.5, 0.62, 0.1, 0, 0.2, 0.2); hb(0.08, 0.5, 0.36, 0.23, 0.22, 0.02); hb(0.08, 0.5, 0.36, -0.23, 0.22, 0.02); break;
    case 4: hb(0.12, 0.2, 0.5, 0, 0.58, 0); hb(0.5, 0.06, 0.5, 0, 0.48, 0, mat(L.hc)); break;
    case 5: hb(0.5, 0.12, 0.5, 0, 0.5, 0); hb(0.5, 0.2, 0.1, 0, 0.38, 0.2); { const tail = hb(0.12, 0.5, 0.12, 0, 0.2, 0.3); tail.rotation.x = 0.35; } break;
    case 6: hb(0.5, 0.12, 0.5, 0, 0.5, 0); hb(0.5, 0.2, 0.1, 0, 0.38, 0.2); hb(0.2, 0.2, 0.2, 0, 0.66, 0.06); break;
    case 7: { const afro = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 14), hairM); afro.scale.set(1.05, 0.85, 1.05); afro.position.set(0, 0.46, 0.04); headPivot.add(afro); break; }
    default: break; // careca
  }
  // acessórios de rosto
  if (L.fa === 1) { const fm = mat('#1a1a2a'); [-1, 1].forEach((s) => hb(0.16, 0.12, 0.03, s * 0.12, 0.26, -0.24, fm)); hb(0.06, 0.03, 0.03, 0, 0.27, -0.24, fm); }
  else if (L.fa === 2) { const fm = mat('#0a0a14'); hb(0.42, 0.12, 0.04, 0, 0.27, -0.24, fm); hb(0.06, 0.03, 0.04, 0, 0.27, -0.25, fm); }
  else if (L.fa === 3) { const fm = mat('#1a1a2a'); hb(0.48, 0.2, 0.5, 0, 0.14, 0, fm); hb(0.3, 0.06, 0.03, 0, 0.15, -0.255, mat('#ffffff')); }
  // acessórios de cabeça
  if (L.hd === 1) { const cm = mat(L.tc); hb(0.5, 0.16, 0.5, 0, 0.55, 0, cm); hb(0.5, 0.04, 0.26, 0, 0.5, -0.36, cm); }
  else if (L.hd === 2) { const hm = mat('#2a2f45'); hb(0.54, 0.05, 0.1, 0, 0.5, 0, hm); [-1, 1].forEach((s) => hb(0.1, 0.22, 0.22, s * 0.29, 0.2, 0, hm)); }
  else if (L.hd === 3) { const gm = new THREE.MeshLambertMaterial({ color: '#ffd23f', emissive: '#a06a00', emissiveIntensity: 0.5 }); hb(0.5, 0.1, 0.5, 0, 0.53, 0, gm); for (const [x, z] of [[-0.2, -0.2], [0, -0.2], [0.2, -0.2], [-0.2, 0.2], [0, 0.2], [0.2, 0.2]]) hb(0.08, 0.14, 0.08, x, 0.65, z, gm); }
  else if (L.hd === 4) { const h = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.03, 8, 28), new THREE.MeshBasicMaterial({ color: 0xfff1a0 })); h.rotation.x = Math.PI / 2; h.position.y = 0.78; headPivot.add(h); }
  else if (L.hd === 5) { const bm = mat(L.tc); hb(0.52, 0.22, 0.52, 0, 0.5, 0, bm); hb(0.54, 0.05, 0.54, 0, 0.4, 0, mat(L.t2)); hb(0.1, 0.1, 0.1, 0, 0.66, 0, mat(L.t2)); }

  // braços e pernas (articulados)
  const limb = (w, h, d, px, py) => { const p = new THREE.Group(); p.position.set(px, py, 0); group.add(p); return p; };
  const armL = limb(0, 0, 0, -0.39, 1.38), armR = limb(0, 0, 0, 0.39, 1.38);
  [armL, armR].forEach((a) => {
    const up = box(0.22, sleeveLong || bare ? 0.7 : 0.3, 0.24, sleeveM); up.position.y = -(sleeveLong || bare ? 0.35 : 0.15); a.add(up);
    if (!(sleeveLong || bare)) { const lo = box(0.2, 0.4, 0.22, skinM); lo.position.y = -0.5; a.add(lo); }
    if (bare) { up.material = skinM; const strap = box(0.24, 0.12, 0.26, mat(L.tc)); strap.position.y = -0.06; a.add(strap); }
  });
  const legL = limb(0, 0, 0, -0.14, 0.7), legR = limb(0, 0, 0, 0.14, 0.7);
  [legL, legR].forEach((l) => {
    const short = L.bt === 1, skirt = L.bt === 2;
    const top = box(0.26, skirt ? 0.5 : short ? 0.3 : 0.58, 0.26, skirt ? skinM : pantsM); top.position.y = -(skirt ? 0.25 : short ? 0.15 : 0.29); l.add(top);
    if (short || skirt) { const lo = box(0.24, skirt ? 0.2 : 0.28, 0.24, skinM); lo.position.y = -(skirt ? 0.6 : 0.44); l.add(lo); }
    const shoe = box(0.28, 0.12, 0.34, shoeM); shoe.position.set(0, -0.64, -0.03); l.add(shoe);
  });
  if (L.bt === 2) { const sk = box(0.62, 0.22, 0.36, pantsM); sk.position.y = 0.66; group.add(sk); }

  // acessórios de costas
  const backParts = [];
  if (L.bk === 1) { const bp = new THREE.Group(); bp.position.set(0, 1.08, 0.24); group.add(bp); const bm = mat(L.tc === L.bc ? '#8a5a2b' : L.bc); const b1 = box(0.4, 0.5, 0.2, bm); bp.add(b1); const b2 = box(0.3, 0.2, 0.06, mat(L.t2)); b2.position.set(0, -0.08, 0.12); bp.add(b2); }
  else if (L.bk === 2) { const cp = new THREE.Group(); cp.position.set(0, 1.4, 0.17); group.add(cp); const cm = new THREE.MeshLambertMaterial({ color: L.t2 === '#ffffff' ? L.tc : L.t2, side: THREE.DoubleSide }); const c1 = box(0.54, 0.95, 0.04, cm); c1.position.y = -0.46; cp.add(c1); backParts.push({ kind: 'cape', o: cp }); }
  else if (L.bk === 3) { [-1, 1].forEach((s) => { const w = new THREE.Group(); w.position.set(s * 0.18, 1.3, 0.2); group.add(w); const wm = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#bfc8e8', emissiveIntensity: 0.25 }); for (let i = 0; i < 4; i++) { const f = box(0.1, 0.5 - i * 0.07, 0.04, wm); f.position.set(s * (0.12 + i * 0.1), 0.1 - i * 0.04, 0); f.rotation.z = -s * (0.7 + i * 0.12); w.add(f); } backParts.push({ kind: 'wing', o: w, s }); }); }

  // espada na mão direita (Bedwars)
  const sword = new THREE.Group();
  const blade = box(0.07, 0.62, 0.07, mat('#cfd3da')); blade.position.set(0, -0.78, -0.2);
  const guard = box(0.22, 0.05, 0.08, mat('#6b4a2b')); guard.position.set(0, -0.5, -0.2);
  sword.add(blade, guard); sword.rotation.x = -0.25; armR.add(sword); sword.visible = false;

  if (name) { const l = labelSprite(name, { size: 0.36, color: nameColor }); l.position.y = 2.35; group.add(l); group.userData.label = l; }
  group.add(blobShadow(1.1));
  if (npc) group.userData.npc = true;

  const st = { phase: 0, swing: 0, hurt: 0, amt: 0, air: 0 };
  const swordColors = [null, '#8d8f96', '#e6e9ee', '#59e3ee'];
  const origTex = shirtM.map;
  group.userData.set = ({ sword: tier = 0, armor = 0, team = null }) => {
    sword.visible = tier > 0; if (tier > 0) blade.material.color.set(swordColors[tier]);
    if (team) { shirtM.map = null; shirtM.color.set(team); sleeveM.color.set(team); }
    else if (armor > 0) { shirtM.map = null; shirtM.color.set(armor === 2 ? '#bfeaf5' : '#a8abb3'); sleeveM.color.set(armor === 2 ? '#bfeaf5' : '#a8abb3'); }
    else { shirtM.map = origTex; shirtM.color.set('#ffffff'); sleeveM.color.set(L.tp === 1 || L.tp === 3 ? L.t2 : L.tc); }
    shirtM.needsUpdate = true;
    pantsM.color.set(armor === 2 ? '#8fc9dc' : armor === 1 ? '#7d8088' : L.bc);
  };
  group.userData.hurt = () => { st.hurt = 0.25; };
  group.userData.attack = () => { st.swing = 0.28; };
  // balões de fala/emote e emotes (acenar, dançar, comemorar, coração)
  let bub = null, bubT = 0;
  group.userData.say = (text, secs = 4, size = 0.34, color = '#ffffff') => {
    if (bub) { group.remove(bub); bub.material.map?.dispose(); bub.material.dispose(); }
    bub = labelSprite(text, { size, color, depth: false }); bub.position.y = group.userData.label ? 2.85 : 2.5; group.add(bub); bubT = secs;
  };
  group.userData.emote = (id) => { st.emote = { id, t: 0 }; group.userData.say(['Oi!', '♪ ♫', 'Uhuu!', '♥'][id] || '', 2.4, 0.5, ['#ffffff', '#9fe8ff', '#ffe27a', '#ff7a9a'][id]); };
  group.userData.look = L;
  group.userData.animate = (dt, speed, onGround, pitch = 0) => {
    // Passada suave: a amplitude e a pose no ar seguem o movimento aos poucos (sem estalar entre parado/andando/pulando).
    const ka = 1 - Math.exp(-dt * 12);
    st.amt += (Math.min(1, speed / 5) - st.amt) * ka;
    st.air += ((onGround ? 0 : 1) - st.air) * (1 - Math.exp(-dt * 14));
    if (st.amt > 0.02) st.phase += dt * (3 + speed * 1.2);
    const amt = st.amt, sw = Math.sin(st.phase) * 0.9 * amt, ar = st.air, lr = (a, b) => a + (b - a) * ar;
    legL.rotation.x = lr(sw, 0.4); legR.rotation.x = lr(-sw, -0.4); armL.rotation.x = lr(-sw * 0.8, -2.6); armR.rotation.x = lr(sw * 0.8, -2.6);
    if (st.swing > 0) { st.swing -= dt; const k = 1 - Math.max(0, st.swing) / 0.28; armR.rotation.x = -1.4 - Math.sin(k * Math.PI) * 1.1; }
    if (st.emote) {
      const e = st.emote; e.t += dt; armL.rotation.z = armR.rotation.z = 0;
      if (speed > 1.2 || !onGround || e.t > 3) st.emote = null;
      else if (e.id === 0) { armR.rotation.x = -2.9; armR.rotation.z = -0.5 + Math.sin(e.t * 12) * 0.45; }
      else if (e.id === 1) { const b = Math.sin(e.t * 9); armL.rotation.x = -2.7 + b * 0.6; armR.rotation.x = -2.7 - b * 0.6; legL.rotation.x = b * 0.7; legR.rotation.x = -b * 0.7; headPivot.rotation.z = b * 0.25; }
      else if (e.id === 2) { const b = Math.abs(Math.sin(e.t * 8)); armL.rotation.x = armR.rotation.x = -3.0 - b * 0.2; armL.rotation.z = 0.45 + b * 0.2; armR.rotation.z = -0.45 - b * 0.2; legL.rotation.z = 0.15; legR.rotation.z = -0.15; }
      else if (e.id === 3) { armL.rotation.x = armR.rotation.x = -2.6; armL.rotation.z = -0.55; armR.rotation.z = 0.55; }
    } else { armL.rotation.z = armR.rotation.z = 0; legL.rotation.z = legR.rotation.z = 0; headPivot.rotation.z = 0; }
    if (bub && (bubT -= dt) <= 0) { group.remove(bub); bub.material.map?.dispose(); bub.material.dispose(); bub = null; }
    headPivot.rotation.x = -pitch * 0.8;
    backParts.forEach((b) => { const t = performance.now() / 1000; if (b.kind === 'cape') b.o.rotation.x = 0.12 + amt * 0.5 + Math.sin(t * 3) * 0.04; else b.o.rotation.z = b.s * (0.1 + Math.sin(t * 4) * 0.08 + (onGround ? 0 : 0.35)); });
    if (st.hurt > 0) { st.hurt -= dt; mats.concat([shirtM, backM, sideM, topM, sleeveM]).forEach((m) => m.emissive?.setRGB(0.7, 0.05, 0.05)); }
    else mats.concat([shirtM, backM, sideM, topM, sleeveM]).forEach((m) => m.emissive?.setRGB(0, 0, 0));
  };
  return group;
}
