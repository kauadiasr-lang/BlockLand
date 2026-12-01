import * as THREE from 'three';
import { LEVELS, TEAMS, getBoxes } from '/shared/world.js';
import { parseOrder } from '/shared/obby.js';
import { advance, advanceFly, newBody, raycast, rayBox, MOVE, overlapsWorld } from '/shared/physics.js';
import { makeHistory, clearHistory, record, decide, applyCorrection } from '/shared/reconcile.js';
import { makeAtlas, animateWater } from './textures.js';
import { initAdmin } from './admin.js';
import { ChunkManager } from './mesher.js';
import { makeAvatar, labelSprite } from './avatar.js';
import { createCustomizer } from './customizer.js';
import { sanitizeLook, parseLook, PRESETS, DEFAULT_LOOK } from '/shared/looks.js';
import { createStealPet } from './stealpet.js';
import { createOneBlock } from './oneblock.js';
import { setAtlas } from './icons.js';
import { LightMap } from '/shared/survival.js';
import { buildPortals } from './portals.js';
import { sfx, setSound } from './sfx.js';
import { initTouch } from './touch.js';
import { B as BL } from '/shared/blocks.js';
import { icon, ic, heartIcon, woolIcon, hydrateIcons, lighten } from './ui-icons.js';
import { modeArt, avatarIcon } from './dioramas.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* sem storage */ } },
};
const SKYCOL = ['#ff4d4d', '#4d8dff', '#4ddc6a', '#ffd84d', '#ff9a3d', '#b57aff', '#4dd9d9', '#ff7ac8'];
const teamColor = (id) => TEAMS.find((t) => t.id === id)?.color || (/^p\d$/.test(id || '') ? SKYCOL[Number(id[1])] : '#ffffff');

// ---------------- Preferências ----------------
const S = { sens: +store.get('sens', 5), fov: +store.get('fov', 75), dist: +store.get('dist', 120), vol: +store.get('vol', 6) };
let coins = +store.get('coins', 0);
let owned = (() => { try { return new Set(JSON.parse(store.get('ownedItems', '[]'))); } catch { return new Set(); } })();
let look = (() => { try { return sanitizeLook(JSON.parse(store.get('look', 'null')) || DEFAULT_LOOK); } catch { return { ...DEFAULT_LOOK }; } })();
const saveProfile = () => { store.set('coins', coins); store.set('ownedItems', JSON.stringify([...owned])); store.set('look', JSON.stringify(look)); };
const renderCoins = () => { $('coinsMenu').textContent = coins; const cv = $('coinsVal'); if (cv) cv.textContent = coins; };
const coinsHtml = () => ic('coin') + '<span id="coinsVal">' + coins + '</span>';

// ---------------- Three.js ----------------
const canvas = $('view');
const MOBILE = matchMedia('(pointer: coarse)').matches; // celular/tablet: menos pixels e sem antialias para manter a fluidez
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !MOBILE, powerPreference: 'high-performance' });
renderer.setPixelRatio(MOBILE ? Math.min(devicePixelRatio, 1) : Math.min(devicePixelRatio, 1.5));
const scene = new THREE.Scene();
const HORIZON = new THREE.Color('#cfe8ff');
scene.background = HORIZON.clone();
scene.fog = new THREE.Fog(HORIZON, 60, S.dist);
const camera = new THREE.PerspectiveCamera(S.fov, 1, 0.05, 700);
camera.rotation.order = 'YXZ';
scene.add(camera);
const atlas = makeAtlas();
const seaTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#2c84d6'; g.fillRect(0, 0, 128, 128);
  let sd = 11; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 26; i++) { const x = r() * 128, y = r() * 128, w = 10 + r() * 22; g.fillStyle = i % 3 ? 'rgba(120,196,255,.35)' : 'rgba(255,255,255,.28)'; for (const ox of [-128, 0, 128]) for (const oy of [-128, 0, 128]) g.fillRect(x + ox, y + oy, w, 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(220, 220); t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const seaMat = new THREE.MeshBasicMaterial({ map: seaTex, transparent: true, opacity: 0.96 });
const skyU = { value: 1 }; // fator de luz do céu (1 de dia; ~0.3 de noite no One Block). A luz das tochas vem por vértice (atributo "bl")
const blockMat = new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true, alphaTest: 0.5 });
blockMat.onBeforeCompile = (sh) => {
  sh.uniforms.uSky = skyU;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float bl;\nvarying float vBl;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBl = bl;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vBl;\nuniform float uSky;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= max(uSky, vBl);');
};
setAtlas(atlas.image);

function applySettings() {
  $('sensVal').textContent = S.sens; $('fovVal').textContent = S.fov; $('distVal').textContent = S.dist;
  camera.fov = S.fov; camera.far = 700; camera.updateProjectionMatrix();
  scene.fog.near = S.dist * 0.5; scene.fog.far = S.dist;
}
['sens', 'fov', 'dist'].forEach((k) => { $(k).value = S[k]; $(k).oninput = (e) => { S[k] = +e.target.value; store.set(k, S[k]); applySettings(); }; });
$('vol').value = S.vol; $('vol').oninput = (e) => { S.vol = +e.target.value; store.set('vol', S.vol); setSound(S.vol > 0, S.vol / 10); $('volVal').textContent = S.vol ? S.vol : 'mudo';
S.showHelp = store.get('showHelp', '0') === '1'; $('showHelp').checked = S.showHelp; $('showHelp').onchange = (e) => { S.showHelp = e.target.checked; store.set('showHelp', S.showHelp ? '1' : '0'); applyHelp(); };
function applyHelp() { $('help').classList.toggle('hidden', !S.showHelp); } applyHelp(); };
setSound(S.vol > 0, S.vol / 10); $('volVal').textContent = S.vol ? S.vol : 'mudo';
applySettings();
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

// Céu em degradê, sol e nuvens de blocos
const skyGeo = new THREE.SphereGeometry(300, 24, 16);
skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(skyGeo.attributes.position.count * 3), 3));
const SKY_DEFAULT = { top: '#3a8fe8', horizon: '#cfe8ff', fog: '#cfe8ff' };
const _c1 = new THREE.Color(), _c2 = new THREE.Color(), _c3 = new THREE.Color();
function paintSky(top, horizon, fog) {
  _c1.set(top); _c2.set(horizon);
  const p = skyGeo.attributes.position, col = skyGeo.attributes.color;
  for (let i = 0; i < p.count; i++) { const k = Math.min(1, Math.max(0, p.getY(i) / 220)); _c3.copy(_c2).lerp(_c1, Math.pow(k, 0.7)); col.setXYZ(i, _c3.r, _c3.g, _c3.b); }
  col.needsUpdate = true; scene.background.set(horizon); scene.fog.color.set(fog || horizon);
}
const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
sky.renderOrder = -10; scene.add(sky);
paintSky(SKY_DEFAULT.top, SKY_DEFAULT.horizon, SKY_DEFAULT.fog);
window.__paintSky = paintSky;
const sun = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 6, 64, 64, 62); grd.addColorStop(0, '#ffffff'); grd.addColorStop(0.25, '#fff4a8'); grd.addColorStop(0.6, 'rgba(255,220,120,.35)'); grd.addColorStop(1, 'rgba(255,220,120,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), fog: false, depthWrite: false, transparent: true }));
  sp.scale.set(110, 110, 1); sp.position.set(150, 190, -120); return sp;
})();
scene.add(sun);
const clouds = [];
for (let i = 0; i < 16; i++) {
  const g = new THREE.Group();
  const n = 3 + Math.floor(Math.random() * 4);
  for (let k = 0; k < n; k++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(10 + Math.random() * 10, 3, 8 + Math.random() * 6), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.88, fog: false }));
    m.position.set(k * 9 - n * 4, Math.random() * 2, (Math.random() - 0.5) * 8); g.add(m);
  }
  g.position.set((Math.random() - 0.5) * 360, 75 + Math.random() * 30, (Math.random() - 0.5) * 360);
  scene.add(g); clouds.push(g);
}

// Contorno do bloco mirado
const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)), new THREE.LineBasicMaterial({ color: 0x000000 }));
outline.visible = false; scene.add(outline);

// Mão/espada em primeira pessoa
const view = new THREE.Group(); view.position.set(0.36, -0.32, -0.55); camera.add(view);
const vmArm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.38), new THREE.MeshLambertMaterial({ color: '#f1c9a0' }));
const vmSword = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.62), new THREE.MeshLambertMaterial({ color: '#cfd3da' }));
vmSword.position.set(0, 0.08, -0.28); vmSword.rotation.x = 0.55; vmSword.scale.set(0.8, 0.8, 0.8); vmSword.visible = false;
view.add(vmArm, vmSword);
const ambLight = new THREE.AmbientLight('#ffffff', 1.1); scene.add(ambLight);
const dl = new THREE.DirectionalLight('#ffffff', 1.0); dl.position.set(0.6, 1, 0.4); scene.add(dl); // (o One Block escurece as luzes à noite)

// ---------------- Estado ----------------
const G = {
  client: null, room: null, levelId: null, world: null, cm: null, meta: null,
  body: null, recon: { nudge: 0, snap: 0 }, hist: makeHistory(), wasFlying: false, jc: 0, jcSeen: 0, face: 0, camY: null, yaw: 0, pitch: 0, keys: {}, mouse: { 0: false, 2: false }, lastAct: { 0: 0, 2: 0 },
  fp: true, inGame: false, chatOpen: false, shopOpen: false, switching: false, name: 'Jogador',
  others: new Map(), decor: new THREE.Group(), tOff: null, lastSend: 0, swingT: 0,
  orbMeshes: new Map(), myAvatar: null, avStates: new Map(), moving: [], target: null, slot: 1, particles: [], tnts: [], shake: 0,
};
scene.add(G.decor);
G.lights = { amb: ambLight, dl, ambBase: 1.1, dlBase: 1.0 }; G.paintSky = paintSky; G.skyDefault = SKY_DEFAULT; G.sun = sun; G.skyUniform = skyU; G.seaMat = seaMat;
const SP = createStealPet({ G, scene, $, toast, banner, camera });
const OBK = createOneBlock({ G, $, toast, banner, burst: (...a) => burst(...a), scene, camera, aim: () => aim(), raycast, rayBox, heartIcon });
G.obSelect = (i) => G.room && OBK.select(G.room, i);
const Admin = initAdmin({ G, $, toast, aim: () => aim(), raycast, atlas, lock: () => canvas.requestPointerLock?.() });
G.mapEdits = new Map(); // edições do administrador recebidas do servidor ("x,y,z" -> id); reaplicadas sempre que o mapa é refeito

function setupWorld(levelId) {
  if (G.cm) G.cm.dispose();
  G.levelId = levelId; setTimeout(() => modeTips(levelId), 300);
  G.world = LEVELS[levelId].build(levelId === 'obby' ? parseOrder(G.obbyOrder) : undefined); G.meta = G.world.meta;
  for (const [k, id] of G.mapEdits) { const [x, y, z] = k.split(',').map(Number); G.world.set(x, y, z, id); }
  if (levelId === 'oneblock') { G.world.lightMap = new LightMap(G.world); G.world.lightMap.update(); }
  G.cm = new ChunkManager(scene, G.world, blockMat); G.cm.buildAll();
  if (levelId === 'oneblock') { const prev = G.world.onChange; G.world.onChange = (x, y, z, id) => { prev?.(x, y, z, id); OBK.blockChanged(x, y, z); }; }
  buildDecor();
}
function clearDecor() {
  SP.reset(); OBK.reset();
  G.decor.traverse((o) => { o.geometry?.dispose?.(); });
  G.decor.clear(); G.moving = []; G.items = [];
}
function buildDecor() {
  clearDecor(); G.shaders = []; G.portalsFx = null;
  const m = G.meta, add = (o) => G.decor.add(o);
  { const sea = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), seaMat); sea.rotation.x = -Math.PI / 2; sea.position.y = { hub: 6, obby: -2, bedwars: 12, skywars: 12, oneblock: 6, stealpet: -9, murder: 1 }[G.levelId] ?? 0; sea.renderOrder = -5; add(sea); }
  G.items = [];
  if (G.levelId === 'hub') {
    G.portalsFx = buildPortals(m, G.decor, G.shaders);
  } else if (G.levelId === 'obby') {
    (m.moving || []).forEach((b, i) => {
      const h = b.h || 1, mat = new THREE.MeshLambertMaterial({ color: b.color, transparent: b.kind === 'blink', emissive: b.kind === 'blink' ? b.color : '#000', emissiveIntensity: 0.35 });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, h, b.d), mat); mesh.userData.mi = i; add(mesh); G.moving.push(mesh);
      if (b.kind === 'blink') { const ghost = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(b.w, 1, b.d)), new THREE.LineBasicMaterial({ color: b.color, transparent: true, opacity: 0.55 })); ghost.visible = false; add(ghost); mesh.userData.ghost = ghost; }
      if (b.kind === 'belt') { // esteira: setas amarelas que correm na direção em que ela empurra
        const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'); g.fillStyle = '#2a2f3a'; g.fillRect(0, 0, 64, 64);
        g.fillStyle = '#ffd24a'; g.beginPath(); g.moveTo(14, 10); g.lineTo(34, 32); g.lineTo(14, 54); g.lineTo(24, 54); g.lineTo(44, 32); g.lineTo(24, 10); g.closePath(); g.fill();
        const tex = new THREE.CanvasTexture(cv); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(b.w, b.d); tex.magFilter = THREE.NearestFilter; tex.colorSpace = THREE.SRGBColorSpace;
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(b.w, b.d), new THREE.MeshBasicMaterial({ map: tex })), ang = Math.abs(b.vx) >= Math.abs(b.vz) ? (b.vx > 0 ? 0 : Math.PI) : (b.vz > 0 ? -Math.PI / 2 : Math.PI / 2);
        plane.rotation.set(-Math.PI / 2, 0, ang); plane.position.y = h / 2 + 0.01; mesh.add(plane); mesh.userData.belt = { tex, speed: Math.hypot(b.vx, b.vz) };
      }
      if (b.h) { const stripe = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.02, 0.22, b.d + 0.02), new THREE.MeshBasicMaterial({ color: '#ffe27a' })); stripe.position.y = h * 0.25; mesh.add(stripe); }
    });
    m.cps.forEach((c) => { if (c.cp > 0) { const fl = m.floors?.[c.cp]; const l = labelSprite(`Andar ${c.cp + 1}${fl ? ' · ' + fl.name : ''}`, { size: 1.1, color: fl?.color || '#9dffb8', depth: true }); l.position.set((c.x0 + c.x1) / 2, c.top + 3, (c.z0 + c.z1) / 2); add(l); } });
    const f = m.finish;
    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.2, 5, 0.2), new THREE.MeshLambertMaterial({ color: '#eee' })); pole.position.set((f.x0 + f.x1) / 2, f.top + 2.5, (f.z0 + f.z1) / 2); add(pole);
    const flag = new THREE.Mesh(new THREE.BoxGeometry(2, 1.2, 0.08), new THREE.MeshLambertMaterial({ color: '#ff4a6a' })); flag.position.set((f.x0 + f.x1) / 2 + 1.1, f.top + 4.2, (f.z0 + f.z1) / 2); add(flag);
    const l = labelSprite('CHEGADA', { size: 1.5, color: '#ffe27a', depth: true }); l.position.set((f.x0 + f.x1) / 2, f.top + 7, (f.z0 + f.z1) / 2); add(l);
  } else if (G.levelId === 'oneblock') {
    OBK.buildDecor(m, G.decor);
  } else if (G.levelId === 'stealpet') {
    SP.buildDecor(m);
  } else if (G.levelId === 'bedwars') {
    m.teams.forEach((t) => {
      [[t.shop, 'Loja', 4], [t.upg, 'Melhorias', 7]].forEach(([n, label, pr]) => {
        const npc = makeAvatar({ name: label, look: PRESETS[pr].look, nameColor: '#ffe27a', npc: true });
        npc.position.set(n.x, n.y, n.z); npc.rotation.y = Math.atan2(n.x - t.cx, n.z - t.cz) + Math.PI;
        npc.userData.set({ sword: 0, armor: 0, team: label === 'Loja' ? '#7a4b1c' : '#3a2f6a' }); add(npc); G.items.push({ obj: npc, kind: 'npc' });
      });
      const l = labelSprite(`Cama ${t.name}`, { size: 1.0, color: t.color, depth: true }); l.position.set((t.bed[0][0] + t.bed[1][0]) / 2 + 0.5, t.bed[0][1] + 3.2, (t.bed[0][2] + t.bed[1][2]) / 2 + 0.5); add(l);
      const iron = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.2), new THREE.MeshBasicMaterial({ color: '#f1f2f8' })); iron.position.set(t.gen.x - 0.5, t.gen.y + 1.3, t.gen.z); add(iron); G.items.push({ obj: iron, kind: 'spin' });
      const gold = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.2), new THREE.MeshBasicMaterial({ color: '#ffd23f' })); gold.position.set(t.gen.x + 0.5, t.gen.y + 1.3, t.gen.z); add(gold); G.items.push({ obj: gold, kind: 'spin' });
    });
    m.emeraldGens.forEach((g) => {
      const e = new THREE.Mesh(new THREE.OctahedronGeometry(0.55), new THREE.MeshBasicMaterial({ color: '#4cf08a' })); e.position.set(g.x, g.y + 4.4, g.z); add(e); G.items.push({ obj: e, kind: 'spin' });
      const l = labelSprite('Esmeraldas', { size: 1.2, color: '#7dffae', depth: true }); l.position.set(g.x, g.y + 6.2, g.z); add(l);
    });
    m.diamondGens.forEach((g) => {
      const d = new THREE.Mesh(new THREE.OctahedronGeometry(0.45), new THREE.MeshBasicMaterial({ color: '#58e6f0' })); d.position.set(g.x, g.y + 3.6, g.z); add(d); G.items.push({ obj: d, kind: 'spin' });
      const l = labelSprite('Diamantes', { size: 1.1, color: '#7ff0ff', depth: true }); l.position.set(g.x, g.y + 5.3, g.z); add(l);
    });
  }
}

// ---------------- Partículas e efeitos ----------------
const WOOLC = { [BL.WOOL_RED]: '#d93a3a', [BL.WOOL_BLUE]: '#3a6ce0', [BL.WOOL_GREEN]: '#46bd50', [BL.WOOL_YELLOW]: '#f2cf3c', [BL.WOOL_WHITE]: '#eeeeee', [BL.WOOL_ORANGE]: '#ee8228', [BL.WOOL_PURPLE]: '#9650d2' };
const blockColor = (id) => WOOLC[id] || { [BL.GRASS]: '#5fae3a', [BL.DIRT]: '#8a5a36', [BL.STONE]: '#8a8b92', [BL.PLANKS]: '#b98a52', [BL.LOG]: '#6b4a2b', [BL.LEAVES]: '#3f9a3a', [BL.TNT]: '#d23a2e', [BL.OBSIDIAN]: '#2b1d4a', [BL.EMERALD]: '#3ad06a', [BL.COBBLE]: '#8d8e96', [BL.SAND]: '#e3cf94' }[id] || '#aaaaaa';
const partGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
function burst(x, y, z, color, n = 10, speed = 3.2, up = 2.5, life = 0.7) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(partGeo, new THREE.MeshBasicMaterial({ color })); m.position.set(x + (Math.random() - 0.5) * 0.7, y + (Math.random() - 0.5) * 0.7, z + (Math.random() - 0.5) * 0.7);
    scene.add(m); G.particles.push({ m, v: [(Math.random() - 0.5) * speed, Math.random() * up + 0.5, (Math.random() - 0.5) * speed], t: life * (0.6 + Math.random() * 0.6), life });
  }
  while (G.particles.length > 220) { const o = G.particles.shift(); scene.remove(o.m); o.m.material.dispose(); }
}
function updateParticles(dt) {
  for (let i = G.particles.length - 1; i >= 0; i--) {
    const p = G.particles[i]; p.t -= dt; p.v[1] -= 12 * dt; p.m.position.x += p.v[0] * dt; p.m.position.y += p.v[1] * dt; p.m.position.z += p.v[2] * dt; p.m.scale.setScalar(Math.max(0.05, p.t / p.life));
    if (p.t <= 0) { scene.remove(p.m); p.m.material.dispose(); G.particles.splice(i, 1); }
  }
  for (let i = G.tnts.length - 1; i >= 0; i--) { // TNT acesa: pisca cada vez mais rápido
    const f = G.tnts[i]; f.t -= dt; const k = 1 - Math.max(0, f.t) / f.total, on = Math.sin(f.t * (6 + k * 26)) > 0;
    f.m.material.opacity = on ? 0.55 : 0.0; f.m.scale.setScalar(1.02 + k * 0.1 + (on ? 0.04 : 0));
    if (f.t < -1) { scene.remove(f.m); f.m.material.dispose(); G.tnts.splice(i, 1); }
  }
  G.shake = Math.max(0, G.shake - dt * 1.6);
}
function addFuse(x, y, z, t) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })); m.position.set(x + 0.5, y + 0.5, z + 0.5); scene.add(m);
  G.tnts.push({ m, t, total: t, x, y, z });
}
function killFeed(m) {
  const el = $('killfeed'), d = document.createElement('div'), tc = (t) => (t ? teamColor(t) : '#fff');
  d.innerHTML = m.killer ? `<b style="color:${tc(m.kt)}">${m.killer.replace(/</g, '&lt;')}</b> ${ic('sword1')} <b style="color:${tc(m.vt)}">${m.victim.replace(/</g, '&lt;')}</b>${m.final ? ' <em>FINAL</em>' : ''}` : `<b style="color:${tc(m.vt)}">${m.victim.replace(/</g, '&lt;')}</b> caiu no vazio${m.final ? ' <em>FINAL</em>' : ''}`;
  el.append(d); while (el.children.length > 5) el.firstChild.remove(); setTimeout(() => d.remove(), 7000);
}

// ---------------- Rede ----------------
function serverTime() {
  const room = G.room; if (!room) return performance.now() / 1000;
  const st = room.state.serverTime;
  if (typeof st === 'number') { const est = st + 0.05 - performance.now() / 1000; G.tOff = G.tOff === null ? est : G.tOff * 0.95 + est * 0.05; }
  return performance.now() / 1000 + (G.tOff ?? 0);
}

// tela de carregamento: esconde o menu e o HUD e mostra o nome do jogo (a câmera continua orbitando atrás)
const LOAD_TIPS = ['Dica: aperte o botão ☰ ou ESC para abrir o menu.', 'Dica: o servidor gratuito pode demorar até 1 minuto para acordar.', 'Dica: use o chat (T) para falar com os outros jogadores.'];
let loadT0 = 0;
function showLoading(name) {
  G.loading = true; loadT0 = performance.now(); G.inGame = false; G.keys = {}; $('menu').classList.add('hidden'); $('hud').classList.add('hidden'); document.exitPointerLock?.();
  $('ldName').textContent = name; $('ldTip').textContent = LOAD_TIPS[Math.floor(Math.random() * LOAD_TIPS.length)]; const el = $('loading'); el.classList.remove('hidden', 'fade');
}
function hideLoading(instant, then) {
  const el = $('loading'); const done = () => { el.classList.add('hidden'); el.classList.remove('fade'); };
  if (instant) { G.loading = false; done(); return; }
  setTimeout(() => { G.loading = false; then?.(); el.classList.add('fade'); setTimeout(done, 380); }, Math.max(0, 900 - (performance.now() - loadT0))); // fica pelo menos ~1s para não piscar; o jogo começa quando a tela some
}
async function connect(roomName) {
  if (G.switching) return;
  G.switching = true; showLoading(LEVELS[roomName]?.name || 'Blocky Land');
  const pb = $('playBtn'), pbText = pb.textContent, slow = setTimeout(() => { if (G.switching) { $('menuSub').textContent = 'Conectando ao servidor... se ele estava dormindo, pode levar até 1 minuto.'; $('ldTip').textContent = 'Acordando o servidor... pode levar até 1 minuto.'; } }, 4000);
  pb.disabled = true; pb.textContent = 'Conectando...';
  try {
    if (!G.client) G.client = new Colyseus.Client(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
    if (G.room) { const old = G.room; G.room = null; try { await old.leave(); } catch { /* ok */ } }
    clearPlayers(); G.tOff = null;
    let backup; try { const raw = localStorage.getItem('spBackup'); if (raw && raw.length < 40000) backup = JSON.parse(raw); } catch { /* sem backup */ }
    const room = await G.client.joinOrCreate(roomName, { name: G.name, look, token: playerToken(), backup: roomName === 'stealpet' ? backup : undefined });
    G.room = room; G.retry = 0;
    G.mapEdits = new Map(); G.obbyOrder = room.state.order || ''; setupWorld(roomName);
    Admin.onJoin(room);
    const sp = G.meta.spawn; G.body = newBody(sp); clearHistory(G.hist); G.face = 0; G.camY = null; G.jcSeen = G.jc; G.yaw = 0; G.pitch = 0;
    if (G.meta.block) { const bl = G.meta.block; G.yaw = Math.atan2(-(bl.x + 0.5 - sp.x), -(bl.z + 0.5 - sp.z)); G.pitch = -0.75; }
    if (roomName === 'oneblock') OBK.attach(room);
    if (roomName === 'stealpet') SP.attach(room); else { $('coinsHud').innerHTML = coinsHtml(); renderCoins(); }
    $('modeName').textContent = LEVELS[roomName].name;
    $('chatlog').innerHTML = ''; $('results').classList.add('hidden'); closeShop();
    G.myAvatar = makeAvatar({ name: '', look }); G.myAvatar.visible = false; scene.add(G.myAvatar);

    room.state.players.onAdd((p, id) => {
      if (id === room.sessionId) return;
      const av = makeAvatar({ name: p.name, look: parseLook(p.look) }); av.position.set(p.x, p.y, p.z);
      scene.add(av); G.others.set(id, av); G.avStates.set(id, { swing: p.swing, y: p.y, pos: new THREE.Vector3(p.x, p.y, p.z) });
    });
    room.state.players.onRemove((p, id) => { const av = G.others.get(id); if (av) { scene.remove(av); G.others.delete(id); G.avStates.delete(id); } });
    room.onMessage('chat', (m) => { addChat(m.from, m.text, m.team); if (m.id) { const av = m.id === room.sessionId ? G.myAvatar : G.others.get(m.id); if (av?.userData.say) { av.userData.say(m.text.length > 42 ? m.text.slice(0, 40) + '…' : m.text, 5, 0.3); } } });
    room.state.orbs.onAdd((o, id) => {
      const g = new THREE.Group(), gold = o.v >= 25, col = gold ? '#ffe27a' : '#ffc83a';
      if (o.v < 0) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.3, 0.16), new THREE.MeshBasicMaterial({ color: '#2b2f3a' })); const gr = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.4, 0.14), new THREE.MeshBasicMaterial({ color: '#4a3a2a' })); gr.position.set(-0.2, -0.28, 0); const gl = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 10), new THREE.MeshBasicMaterial({ color: '#7ff0ff', transparent: true, opacity: 0.22, depthWrite: false })); g.add(b, gr, gl); const lb = labelSprite('Pistola!', { size: 0.5, color: '#7ff0ff', depth: false }); lb.position.y = 1.1; g.add(lb); g.position.set(o.x, o.y, o.z); scene.add(g); G.orbMeshes.set(id, { g, o, ph: 0 }); return; }
      const coin = new THREE.Mesh(new THREE.CylinderGeometry(gold ? 0.5 : 0.34, gold ? 0.5 : 0.34, 0.1, 22), new THREE.MeshBasicMaterial({ color: col })); coin.rotation.x = Math.PI / 2; g.add(coin);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(gold ? 0.5 : 0.34, 0.05, 8, 24), new THREE.MeshBasicMaterial({ color: gold ? '#ff9b21' : '#d99a1f' })); g.add(rim);
      const glow = new THREE.Mesh(new THREE.SphereGeometry(gold ? 0.8 : 0.55, 12, 10), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.16, depthWrite: false })); g.add(glow);
      g.position.set(o.x, o.y, o.z); scene.add(g); G.orbMeshes.set(id, { g, o, ph: Math.random() * 6 });
    });
    room.state.orbs.onRemove((o, id) => { const e = G.orbMeshes.get(id); if (e) { burst(o.x, o.y, o.z, o.v >= 25 ? '#ffe27a' : '#ffc83a', 10, 3.5, 3, 0.6); scene.remove(e.g); G.orbMeshes.delete(id); } });
    room.onMessage('refill', () => { banner('Baús reabastecidos!', 2400); sfx.event(); });
    room.onMessage('loot', (m) => { toast(`Baú: ${m.items.join(', ')}`, 4200); sfx.buy(); });
    room.onMessage('chestOpened', (m) => { burst(m.x, m.y + 0.3, m.z, '#ffd23f', 14, 4, 4, 0.7); if (m.by !== room.sessionId) sfx.click(); });
    room.onMessage('role', (m) => { const t = { murderer: ['Você é o ASSASSINO', 'Mate todos sem ser descoberto. Clique para esfaquear de perto.'], detective: ['Você é o DETETIVE', 'Ache o assassino e atire (clique). Cuidado: atirar num inocente mata você!'], innocent: ['Você é INOCENTE', 'Junte 10 moedas para ganhar uma pistola e sobreviva.'] }[m.role]; if (t) { banner(t[0], 4200); toast(t[1], 6000); sfx.event(); } });
    room.onMessage('killed', (m) => { const el = $('killfeed'), d = document.createElement('div'); d.innerHTML = `<b>${m.name.replace(/</g, '&lt;')}</b> ${m.how === 'remorso' ? 'morreu de remorso' : 'foi morto'}`; el.append(d); while (el.children.length > 5) el.firstChild.remove(); setTimeout(() => d.remove(), 7000); burst(m.x, m.y + 1, m.z, '#c23a4a', 16, 4, 3, 0.8); if (m.id === room.sessionId) { banner('Você morreu', 2600); sfx.lose(); } else sfx.hit(); });
    room.onMessage('shot', (m) => { const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(m.ox, m.oy - 0.15, m.oz), new THREE.Vector3(m.x, m.y, m.z)]); const ln = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xfff1a0, transparent: true, opacity: 0.95 })); scene.add(ln); setTimeout(() => { scene.remove(ln); geo.dispose(); }, 130); sfx.boom?.(); });
    room.onMessage('gotGun', () => { banner('Você pegou uma pistola!', 2200); toast('Clique para atirar. Só no assassino!', 4000); sfx.win(); });
    room.onMessage('oops', () => { banner('Você atirou num inocente!', 2600); sfx.lose(); });
    room.onMessage('emote', (m) => { const av = m.who === room.sessionId ? G.myAvatar : G.others.get(m.who); av?.userData.emote?.(m.id); });
    room.onMessage('phase', (m) => { if (m.phase === 'playing') banner(G.levelId === 'bedwars' ? 'Bedwars!' : G.levelId === 'skywars' ? 'Skywars!' : G.levelId === 'murder' ? 'Descubra o assassino!' : 'Valendo!'); if (m.phase !== 'ended') $('results').classList.add('hidden'); });
    room.onMessage('start', () => { toast('Destrua as camas inimigas e proteja a sua!', 4000); });
    room.onMessage('results', (r) => { if (r.solo) { if (r.coop && G.obT0) { const sec = (performance.now() - G.obT0) / 1000; let best = Infinity; try { best = Number(localStorage.getItem('obBest')) || Infinity; if (sec < best) localStorage.setItem('obBest', String(sec)); } catch { /* sem armazenamento */ } toast(sec < best ? `Novo recorde do One Block: ${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}!` : `Tempo: ${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')} · recorde ${Math.floor(best / 60)}:${String(Math.floor(best % 60)).padStart(2, '0')}`, 6000); G.obT0 = 0; } const el = $('results'); el.innerHTML = `<h2 style="color:#ffe27a">${r.winnerName ? String(r.winnerName).replace(/</g, '&lt;') + ' venceu!' : 'Empate!'}</h2><div>Voltando ao lobby...</div>`; el.classList.remove('hidden'); (r.winner === room.sessionId ? sfx.win : sfx.lose)(); return; } if (r.murderer !== undefined) { const el = $('results'); el.innerHTML = `<h2 style="color:${r.winner === 'murderer' ? '#ff4d5e' : '#58d44b'}">${r.winner === 'murderer' ? 'O assassino venceu!' : 'Os inocentes venceram!'}</h2><div>Assassino: <b>${String(r.murderer).replace(/</g, '&lt;')}</b></div>${r.detective ? `<div>Detetive: <b>${String(r.detective).replace(/</g, '&lt;')}</b></div>` : ''}<div>Voltando ao lobby...</div>`; el.classList.remove('hidden'); const me = room.state.players.get(room.sessionId); ((r.winner === 'murderer') === (me?.role === 'murderer') ? sfx.win : sfx.lose)(); return; } showResults(r); const me = room.state.players.get(room.sessionId); if (r.winner !== undefined && r.results === undefined) (r.winner && me?.team === r.winner ? sfx.win() : sfx.lose()); });
    room.onMessage('goto', (m) => { if (m.room) { toast('Entrando em ' + LEVELS[m.room].name + '...'); connect(m.room); } });
    room.onMessage('b', (m) => { const old = G.world.get(m.x, m.y, m.z); G.world.set(m.x, m.y, m.z, m.id); if (m.id === 0 && old) { burst(m.x + 0.5, m.y + 0.5, m.z + 0.5, blockColor(old), 10); if (old !== BL.TNT) sfx.breakBlock(); } else if (m.id) { burst(m.x + 0.5, m.y + 0.5, m.z + 0.5, blockColor(m.id), 4, 1.5, 1.2, 0.35); sfx.place(); } });
    room.onMessage('blocks', (m) => { for (let i = 0; i < m.list.length; i += 4) G.world.set(m.list[i], m.list[i + 1], m.list[i + 2], m.list[i + 3]); });
    // edições do administrador: valem para todos os jogadores e já vêm aplicadas pelo servidor; aqui só guardo para refazer o mapa nos recomeços
    room.onMessage('mapEdits', (m) => { for (let i = 0; i < m.list.length; i += 4) { G.mapEdits.set(`${m.list[i]},${m.list[i + 1]},${m.list[i + 2]}`, m.list[i + 3]); G.world.set(m.list[i], m.list[i + 1], m.list[i + 2], m.list[i + 3]); } });
    room.onMessage('mb', (m) => { for (let i = 0; i < m.list.length; i += 4) { const k = `${m.list[i]},${m.list[i + 1]},${m.list[i + 2]}`; if (m.restore) G.mapEdits.delete(k); else G.mapEdits.set(k, m.list[i + 3]); G.world.set(m.list[i], m.list[i + 1], m.list[i + 2], m.list[i + 3]); } });
    room.onMessage('reset', (r) => { if (G.levelId) { const lvl = G.levelId; if (r?.order) G.obbyOrder = r.order; setupWorld(lvl); if (lvl === 'obby') toast('Os andares foram embaralhados!', 2500); } });
    room.onMessage('kb', (m) => { if (G.body) { G.body.kx = m.kx; G.body.kz = m.kz; G.body.vy = m.vy; G.body.onGround = false; } });
    room.onMessage('burn', () => { sfx.hurt(); if (G.body) burst(G.body.x, G.body.y + 0.6, G.body.z, '#ff8a1c', 22, 6, 5, 0.9); });
    room.onMessage('hurt', (m) => { if (m.id === room.sessionId) sfx.hurt(); else sfx.hit(); if (m.id === room.sessionId) { $('damage').style.opacity = 1; setTimeout(() => ($('damage').style.opacity = 0), 160); } else G.others.get(m.id)?.userData.hurt(); });
    room.onMessage('coins', (m) => { sfx.coin(); coins += m.amount; saveProfile(); renderCoins(); toast(`+${m.amount} moedas · ${m.why}`, 3500); });
    room.onMessage('deny', (m) => { toast(m.text, 2200); sfx.deny(); });
    room.onMessage('bought', () => sfx.buy()); room.onMessage('healed', () => sfx.heal());
    room.onMessage('tnt', (m) => { addFuse(m.x, m.y, m.z, m.t); sfx.fuse(); });
    room.onMessage('boom', (m) => { burst(m.x, m.y, m.z, '#ff9b21', 26, 8, 6, 0.9); burst(m.x, m.y, m.z, '#555566', 18, 6, 4, 1.1); burst(m.x, m.y, m.z, '#ffe27a', 12, 5, 5, 0.6); sfx.boom(); const near = G.body ? Math.hypot(G.body.x - m.x, G.body.z - m.z) : 99; if (near < 16) G.shake = Math.max(G.shake, 1 - near / 16); G.tnts = G.tnts.filter((f) => { const hit = Math.abs(f.x + 0.5 - m.x) < 0.6 && Math.abs(f.y + 0.5 - m.y) < 0.6 && Math.abs(f.z + 0.5 - m.z) < 0.6; if (hit) { scene.remove(f.m); f.m.material.dispose(); } return !hit; }); });
    room.onMessage('kill', (m) => { killFeed(m); if (m.victim === G.name) sfx.lose(); });
    room.onMessage('bwEvent', (m) => { banner(m.name, 2600); sfx.event(); });
    room.onMessage('bedBroken', (m) => { sfx.bed();  banner(m.team === room.state.players.get(room.sessionId)?.team ? 'Sua cama foi destruída!' : 'Cama destruída!', 1800); });
    room.onLeave((code) => { if (G.room === room) {
      const mode = G.levelId; G.room = null; G.inGame = false; G.retry = (G.retry || 0) + 1;
      if (G.retry <= 3 && mode) { showMenu(`Conexão perdida. Tentando reconectar (${G.retry}/3)...`); setTimeout(() => { if (!G.room) connect(mode).catch(() => showMenu('Não foi possível reconectar. Clique em Jogar para voltar.')); }, 1500 * G.retry); }
      else showMenu('Conexão perdida. Clique em Jogar para voltar.');
    } });
    hideLoading(false, startGame);
  } catch (e) {
    console.error(e); hideLoading(true); showMenu('Não foi possível conectar ao servidor' + (typeof e?.message === 'string' && e.message ? ': ' + e.message : ' (ele pode estar offline ou acordando). Tente de novo em instantes.'));
  } finally { G.switching = false; clearTimeout(slow); pb.disabled = false; pb.textContent = pbText; }
}
function clearPlayers() {
  G.others.forEach((av) => scene.remove(av)); G.others.clear(); G.avStates.clear(); G.orbMeshes.forEach((e) => scene.remove(e.g)); G.orbMeshes.clear();
  if (G.myAvatar) { scene.remove(G.myAvatar); G.myAvatar = null; }
}

// ---------------- UI ----------------
function toast(text, ms = 2500) { const t = $('toast'); t.textContent = text; t.classList.remove('hidden'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.add('hidden'), ms); }
function banner(text, ms = 2200) { const b = $('banner'); b.textContent = text; b.classList.remove('hidden'); b.style.animation = 'none'; void b.offsetWidth; b.style.animation = ''; clearTimeout(banner.h); banner.h = setTimeout(() => b.classList.add('hidden'), ms); }
function addChat(from, text, team) {
  const d = document.createElement('div');
  if (from === '*') { d.className = 'sys'; d.textContent = text; } else { const b = document.createElement('b'); b.textContent = from + ': '; if (team) b.style.color = teamColor(team); d.append(b, document.createTextNode(text)); }
  const log = $('chatlog'); log.append(d); while (log.children.length > 9) log.firstChild.remove();
  setTimeout(() => d.remove(), 15000);
}
function showResults(r) {
  const el = $('results'); el.innerHTML = '';
  if (r.results) {
    el.innerHTML = '<h2>Resultado</h2>';
    if (!r.results.length) el.innerHTML += '<div>Ninguém terminou.</div>';
    r.results.forEach((x) => { const d = document.createElement('div'); d.textContent = `${x.rank}º  ${x.name} — ${x.time.toFixed(1)}s`; el.append(d); });
    { const me0 = G.room?.state.players.get(G.room.sessionId); if (me0 && !r.results.some((x) => x.name === G.name)) { const d = document.createElement('div'); d.textContent = `Você chegou à fase ${Math.min(6, me0.cp + 1)} de 6`; el.append(d); } }
    const mine = r.results.find((x) => x.name === G.name);
    if (mine) { let best = Infinity; try { best = Number(localStorage.getItem('obbyBest')) || Infinity; if (mine.time < best) localStorage.setItem('obbyBest', String(mine.time)); } catch { /* sem armazenamento */ } const d = document.createElement('div'); d.style.color = '#ffe27a'; d.textContent = mine.time < best ? `Novo recorde pessoal: ${mine.time.toFixed(1)}s!` : `Seu recorde: ${best.toFixed(1)}s`; el.append(d); }
  } else {
    const h = document.createElement('h2'); h.textContent = r.winner ? `Time ${r.winnerName} venceu!` : 'Empate!'; if (r.winner) h.style.color = teamColor(r.winner); el.append(h);
    const d = document.createElement('div'); d.textContent = 'Voltando ao lobby...'; el.append(d);
  }
  el.classList.remove('hidden');
}

const GOLD = { w: '#fff6b0', s: '#ffd23f', S: '#d99a1f' };
const EMER = { c: '#b6ffc8', C: '#17a04a', w: '#ffffff' };
const resIc = (r) => (r === 'iron' ? ic('iron') : r === 'gold' ? ic('iron', '', GOLD) : r === 'emerald' ? ic('gem', '', EMER) : ic('gem'));
const SHOP = [
  { cat: 'Blocos', id: 'wool', ic: () => woolIcon(teamColor(G.room?.state.players.get(G.room.sessionId)?.team)), name: 'Lã x16', cost: ['iron', 4], have: (me) => me.wool },
  { cat: 'Blocos', id: 'obsidian', ic: () => woolIcon('#2b1d4a'), name: 'Obsidiana x4 (resiste à TNT)', cost: ['emerald', 4], cap: ['obsidian', 24], have: (me) => me.obsidian },
  { cat: 'Armas', id: 'stone_sword', ic: () => icon('sword1'), name: 'Espada de pedra', cost: ['iron', 10], need: ['sword', 0] },
  { cat: 'Armas', id: 'iron_sword', ic: () => icon('sword2'), name: 'Espada de ferro', cost: ['gold', 7], need: ['sword', 1] },
  { cat: 'Armas', id: 'diamond_sword', ic: () => icon('sword3'), name: 'Espada de diamante', cost: ['emerald', 4], need: ['sword', 2] },
  { cat: 'Armaduras', id: 'chain_armor', ic: () => icon('shield0'), name: 'Armadura de malha', cost: ['iron', 24], need: ['armor', 0] },
  { cat: 'Armaduras', id: 'iron_armor', ic: () => icon('shield1'), name: 'Armadura de ferro', cost: ['gold', 12], need: ['armor', 1] },
  { cat: 'Armaduras', id: 'diamond_armor', ic: () => icon('shield2'), name: 'Armadura de diamante', cost: ['emerald', 6], need: ['armor', 2] },
  { cat: 'Utilidades', id: 'apple', ic: () => icon('apple'), name: 'Maçã dourada (cura 4 ❤)', cost: ['gold', 3], cap: ['apples', 5], have: (me) => me.apples },
  { cat: 'Utilidades', id: 'tnt', ic: () => icon('tnt'), name: 'TNT (explode blocos)', cost: ['gold', 6], cap: ['tnt', 6], have: (me) => me.tnt },
];
const UPG = [
  { id: 'sharp', name: 'Afiação', desc: '+1,5 de dano para o time', max: 2, cost: [4, 8], ic: () => icon('sword3') },
  { id: 'prot', name: 'Proteção', desc: '-8% de dano por nível', max: 3, cost: [3, 6, 10], ic: () => icon('shield2') },
  { id: 'forge', name: 'Forja', desc: 'Geradores 50% mais rápidos por nível', max: 3, cost: [4, 8, 12], ic: () => icon('iron') },
];
G.shopTab = 'itens';
function renderShop() {
  const me = G.room?.state.players.get(G.room.sessionId); if (!me) return;
  const el = $('shop'), ts = G.room.state.teams.get(me.team);
  el.innerHTML = `<h2>Loja do time</h2><div class="stabs"><button class="ltab ${G.shopTab === 'itens' ? 'on' : ''}" data-t="itens">Itens</button><button class="ltab ${G.shopTab === 'melhorias' ? 'on' : ''}" data-t="melhorias">Melhorias</button></div><div class="wallet">${ic('iron')}${me.iron}${ic('iron', '', GOLD)}${me.gold}${resIc('emerald')}${me.emerald}${ic('gem')}${me.diamond}</div><div class="wnote">Ferro e ouro: itens comuns · Esmeralda: itens e blocos fortes · Diamante: melhorias do time</div>`;
  el.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { G.shopTab = b.dataset.t; sfx.click(); renderShop(); }));
  if (G.shopTab === 'itens') {
    let cat = '';
    SHOP.forEach((it) => {
      if (it.cat !== cat) { cat = it.cat; const h = document.createElement('div'); h.className = 'scat'; h.textContent = cat; el.append(h); }
      const b = document.createElement('button'); b.className = 'item';
      const owned_ = it.need && me[it.need[0]] !== it.need[1], maxed = it.cap && me[it.cap[0]] >= it.cap[1];
      b.disabled = owned_ || maxed || me[it.cost[0]] < it.cost[1];
      b.innerHTML = `<img class="ic" src="${it.ic()}" alt=""><span class="nm">${it.name}${it.have ? ` <small>(${it.have(me)})</small>` : owned_ ? ' <small>✔</small>' : ''}</span><span class="cost">${resIc(it.cost[0])}${it.cost[1]}</span>`;
      b.onclick = () => { G.room.send('buy', { item: it.id }); setTimeout(renderShop, 150); };
      el.append(b);
    });
  } else {
    UPG.forEach((u) => {
      const lvl = ts?.[u.id] ?? 0, b = document.createElement('button'); b.className = 'item';
      const maxed = lvl >= u.max, cost = u.cost[lvl]; b.disabled = maxed || me.diamond < cost;
      const pips = Array.from({ length: u.max }, (_, i) => `<i class="pip ${i < lvl ? 'on' : ''}"></i>`).join('');
      b.innerHTML = `<img class="ic" src="${u.ic()}" alt=""><span class="nm">${u.name} <span class="pips">${pips}</span><small>${u.desc}</small></span><span class="cost">${maxed ? 'MÁX' : ic('gem') + cost}</span>`;
      b.onclick = () => { G.room.send('upgrade', { id: u.id }); setTimeout(renderShop, 150); };
      el.append(b);
    });
  }
}
function openShop() { G.shopOpen = true; renderShop(); $('shop').classList.remove('hidden'); document.exitPointerLock?.(); G.keys = {}; }
function closeShop() { if (G.paletteOpen) { Admin.closePalette(); return; } if (!G.shopOpen) return; if (G.levelId === 'stealpet') { SP.closePanel(); return; } if (G.levelId === 'oneblock') { OBK.closeUi(); return; } G.shopOpen = false; $('shop').classList.add('hidden'); if (G.inGame) canvas.requestPointerLock?.(); }

let hudCache = {};
const setHtml = (el, key, html) => { if (hudCache[key] !== html) { hudCache[key] = html; el.innerHTML = html; } };
function nearOwnShop(me) {
  if (G.levelId !== 'bedwars' || !me.team) return false;
  const t = G.meta.teams.find((x) => x.id === me.team);
  return t && [t.shop, t.upg].some((n) => Math.hypot(me.x - n.x, me.z - n.z) <= 5 && Math.abs(me.y - n.y) <= 4);
}
function updateHud() {
  const room = G.room; if (!room?.state.players) return;
  const st = room.state, me = st.players.get(room.sessionId); if (!me) return;
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const bw = G.levelId === 'bedwars', ob = G.levelId === 'obby';
  let txt = '', sub = st.info || '';
  if (bw) {
    if (st.phase === 'waiting') txt = st.players.size >= 2 ? `Começa em ${Math.ceil(st.timer)}s` : 'Aguardando jogadores';
    else if (st.phase === 'playing') { txt = fmt(st.timer); const ts = st.teams.get(me.team); sub = me.spectator ? 'Você está eliminado' : ts ? (ts.bed ? 'Sua cama está protegida ✔' : 'Sua cama foi destruída! ✖') : ''; }
    else txt = st.winner ? `Time ${TEAMS.find((t) => t.id === st.winner)?.name} venceu!` : 'Fim de jogo';
  } else if (ob) {
    if (st.phase === 'playing' && me.cp > (G.lastCp ?? 0)) { banner(`Andar ${me.cp + 1}: ${G.meta.floors?.[me.cp]?.name || ''}${G.meta.floors?.[me.cp]?.mech ? ' — ' + G.meta.floors[me.cp].mech : ''}`, 3200); sfx.coin(); }
    G.lastCp = st.phase === 'playing' ? me.cp : 0;
    if (st.phase === 'playing') { const fl = G.meta.floors || [], nx = fl[me.cp + 1]; sub = `Andar ${me.cp + 1}/${fl.length || 8} · ${fl[me.cp]?.name || ''}${nx ? ' → próximo: ' + nx.name : ' → chegada!'}`; }
    if (st.phase === 'waiting') txt = `Começa em ${Math.ceil(st.timer)}s`; else if (st.phase === 'playing') txt = fmt(st.timer); else txt = `Próxima rodada em ${Math.ceil(st.timer)}s`;
    if (me.finished) sub = 'Você terminou! Aguarde os outros';
    else if (st.phase !== 'playing') sub = (G.meta.floors || []).map((f) => f.name).join(' → ');
  } else if (G.levelId === 'oneblock') {
    const h = OBK.hud(room, me); txt = h.txt; sub = h.sub;
  } else if (G.levelId === 'skywars') {
    let alive = 0; st.players.forEach((q) => { if (q.alive) alive++; });
    if (st.phase === 'waiting') txt = st.players.size >= 2 ? `Começa em ${Math.ceil(st.timer)}s` : 'Aguardando jogadores';
    else if (st.phase === 'playing') { txt = fmt(st.timer); sub = me.spectator ? 'Você caiu — assista a partida' : `Vivos: ${alive} · abra baús (E) e derrube os outros!`; }
    else txt = st.winner ? `${st.players.get(st.winner)?.name || 'Alguém'} venceu!` : 'Empate';
  } else if (G.levelId === 'murder') {
    if (st.phase === 'waiting') txt = st.players.size >= 2 ? `Começa em ${Math.ceil(st.timer)}s` : 'Aguardando jogadores';
    else if (st.phase === 'reveal') txt = 'Prepare-se...';
    else if (st.phase === 'playing') { txt = fmt(st.timer); sub = !me.alive ? 'Você morreu — assista a partida' : me.role === 'murderer' ? 'Você é o ASSASSINO: elimine todos!' : me.role === 'detective' ? 'Você é o DETETIVE: ache o assassino (clique para atirar)' : me.gun > 0 ? 'Você tem a pistola! (clique)' : `Inocente · moedas ${me.score}/10`; }
    else txt = st.winner === 'murderer' ? 'O assassino venceu!' : 'Os inocentes venceram!';
  } else if (G.levelId === 'stealpet') { const h = SP.hud(room, me); txt = h.txt; sub = h.sub; } else txt = 'Ande até um portal';
  $('phaseText').textContent = txt; $('subText').textContent = sub;

  // placar do Bedwars: próximo evento, times e suas estatísticas
  if (bw && st.phase === 'playing') {
    let html = `<div class="bwhead">BEDWARS</div>`;
    if (st.bwEvent) html += `<div class="bwrow ev">${st.bwEvent} <b>${fmt(st.bwEventIn)}</b></div>`;
    TEAMS.forEach((t) => { const ts = st.teams.get(t.id); if (!ts) return; html += `<div class="tchip ${t.id === me.team ? 'me' : ''} ${ts.alive === 0 ? 'dead' : ''}" style="--c:${t.color}">${ts.bed ? `<img class="ic" src="${icon('bed', { r: t.color, R: lighten(t.color, 0.6) })}" alt="">` : ts.alive ? ic('heart') + ts.alive : 'X'} ${t.name}${t.id === me.team ? ' <small>(você)</small>' : ''}</div>`; });
    html += `<div class="bwrow stat">Abates <b>${me.kills}</b> · Finais <b>${me.finals}</b> · Camas <b>${me.bedsBroken}</b></div>`;
    setHtml($('teamsBar'), 'teams', html);
  } else if (G.levelId === 'oneblock') {
    setHtml($('teamsBar'), 'teams', OBK.sidebar(room, me));
  } else if (G.levelId === 'skywars') {
    let alive = 0, total = 0; st.players.forEach((q) => { total++; if (q.alive) alive++; });
    setHtml($('teamsBar'), 'teams', st.phase === 'playing' ? `<div class="bwhead">SKYWARS</div><div class="bwrow">Vivos <b>${alive}/${total}</b></div><div class="bwrow stat">Abates <b>${me.kills}</b></div>` : '');
  } else if (G.levelId === 'murder') {
    const roleName = { murderer: 'ASSASSINO', detective: 'DETETIVE', innocent: 'INOCENTE' }[me.role], col = { murderer: '#ff4d5e', detective: '#4aa8ff', innocent: '#58d44b' }[me.role];
    let alive = 0, total = 0; st.players.forEach((q) => { total++; if (q.alive) alive++; });
    setHtml($('teamsBar'), 'teams', st.phase === 'playing' || st.phase === 'reveal' ? `<div class="bwhead">MURDER MYSTERY</div>${me.role ? `<div class="tchip me" style="--c:${col}">${roleName}</div>` : ''}<div class="bwrow">Vivos <b>${alive}/${total}</b></div>${me.role !== 'murderer' ? `<div class="bwrow">Moedas <b>${me.score}/10</b> · ${me.gun > 0 ? 'PISTOLA ✔' : 'sem arma'}</div>` : ''}` : '');
  } else if (G.levelId !== 'stealpet') setHtml($('teamsBar'), 'teams', '');

  // vida, recursos, hotbar
  const sw = G.levelId === 'skywars', show = ((bw || sw) && st.phase === 'playing' && !me.spectator) || (G.levelId === 'oneblock' && me.alive);
  $('stats').classList.toggle('hidden', !show); $('hotbar').classList.toggle('hidden', !show);
  if (show && G.levelId === 'oneblock') OBK.bars(room, me, setHtml);
  else if (show) {
    const full = Math.floor(me.hp / 2), half = me.hp % 2 >= 1 ? 1 : 0; let h = '';
    for (let i = 0; i < 10; i++) h += `<img src="${heartIcon(i < full ? 'full' : i < full + half ? 'half' : 'empty')}" alt="">`;
    setHtml($('hearts'), 'hearts', h + (me.shield > 0 ? `<span class="shieldtag">PROTEGIDO</span>` : ''));
    setHtml($('res'), 'res', sw ? '' : `<span>${ic('iron')}${me.iron}</span><span>${ic('iron', '', GOLD)}${me.gold}</span><span>${resIc('emerald')}${me.emerald}</span><span>${ic('gem')}${me.diamond}</span>`);
    const swordIcon = icon(['fist', 'sword1', 'sword2', 'sword3'][me.sword]), armorIcon = icon(['shield0', 'shield0', 'shield1', 'shield2'][me.armor]);
    const sl = (i, img, n) => `<div class="slot ${G.slot === i ? 'sel' : ''}"><b class="key">${i + 1}</b><img src="${img}" alt="">${n != null ? `<small>${n}</small>` : ''}</div>`;
    setHtml($('hotbar'), 'hotbar', sl(0, swordIcon) + sl(1, woolIcon(teamColor(me.team)), me.wool) + sl(2, woolIcon('#2b1d4a'), me.obsidian) + sl(3, icon('tnt'), me.tnt) + sl(4, icon('apple'), me.apples) + `<div class="slot armor ${me.armor ? '' : 'dim'}"><img src="${armorIcon}" alt=""></div>`);
  }
  // morte / espectador
  const dead = (bw && st.phase === 'playing' && !me.alive && !me.spectator) || (G.levelId === 'oneblock' && !me.alive);
  const spec = bw && me.spectator && st.phase === 'playing';
  $('deathBox').classList.toggle('hidden', !(dead || spec));
  setHtml($('deathBox'), 'death', dead ? 'VOCÊ MORREU<small style="font-size:22px">Reaparecendo...</small>' : spec ? 'ELIMINADO<small style="font-size:22px">Espectador · Espaço sobe · Shift desce</small>' : '');
  // prompt da loja
  const near = bw && st.phase === 'playing' && me.alive && nearOwnShop(me);
  if (bw) { $('prompt').classList.toggle('hidden', !near || G.shopOpen); if (near) $('prompt').innerHTML = '<kbd>E</kbd> Abrir loja'; if (G.shopOpen && !near) closeShop(); else if (G.shopOpen) renderShop(); }
  if (!$('board').classList.contains('hidden')) renderBoard();
}
function renderBoard() {
  const room = G.room; if (!room) return;
  const rows = []; room.state.players.forEach((p, id) => rows.push({ id, p }));
  rows.sort((a, b) => (b.p.kills - a.p.kills) || (b.p.score - a.p.score));
  let html = '<h3>JOGADORES</h3>';
  rows.forEach(({ id, p }) => {
    const val = G.levelId === 'bedwars' ? `${p.kills} abates` : G.levelId === 'obby' ? `${p.score} pts` : '';
    html += `<div class="${id === room.sessionId ? 'me' : ''}"><span style="${p.team ? `color:${teamColor(p.team)}` : ''}">${p.finished ? ic('star') : ''}${p.name.replace(/</g, '&lt;')}</span><span>${val}</span></div>`;
  });
  setHtml($('board'), 'board', html);
}

// ---------------- Menu ----------------
const MODES = [
  { id: 'hub', name: 'Hub', desc: 'Colete moedas, use emotes e entre nos portais', bg: '#3aa45a', on: true },
  { id: 'bedwars', name: 'Bedwars', desc: '4 ilhas, casas, esmeraldas e diamantes · treino com robôs', bg: '#c8443f', on: true, badge: 'POPULAR' },
  { id: 'stealpet', name: 'Steal a Pet', desc: 'Esteira de pets, renascimento, fusão, armadilhas e roubo', bg: '#d6659c', on: true, badge: 'UPDATE' },
  { id: 'oneblock', name: 'One Block', desc: 'Sobrevivência numa ilha de um bloco: quebre, construa, plante, fabrique e aguente a noite', bg: '#4aa84a', on: true, badge: 'NOVO' },
  { id: 'skywars', name: 'Skywars', desc: 'Abra baús, faça pontes e derrube todos no vazio · treino com robôs', bg: '#3fa0c8', on: true, badge: 'NOVO' },
  { id: 'murder', name: 'Murder Mystery', desc: 'Descubra o assassino antes que ele ache você · treino com robôs', bg: '#7a4bd6', on: true, badge: 'NOVO' },
  { id: 'obby', name: 'Corrida Obby', desc: 'Torre de 8 andares com temas que mudam de lugar a cada rodada', bg: '#3f7fd6', on: true, badge: 'UPDATE' },
];
async function renderCards(el, list) {
  let counts = {}; try { counts = await (await fetch('/api/modes')).json(); } catch { /* offline */ }
  el.innerHTML = '';
  list.forEach((m) => {
    const b = document.createElement('button'); b.className = 'card'; b.disabled = !m.on; b.style.setProperty('--bg', m.bg);
    const art = m.on ? `<img src="${modeArt(m.id)}" alt="">` : `<img class="lock" src="${icon('lock')}" alt="">`;
    b.innerHTML = `<div class="art">${art}</div><div class="info"><b></b><span></span></div>`;
    b.querySelector('b').textContent = m.name; b.querySelector('span').textContent = m.desc;
    if (m.badge) { const r = document.createElement('i'); r.className = 'ribbon' + (m.badge === 'NOVO' ? ' new' : ''); r.textContent = m.badge; b.prepend(r); }
    if (m.on) { const o = document.createElement('i'); o.className = 'online'; o.textContent = `${counts[m.id] ?? 0} online`; b.prepend(o); b.onclick = () => enter(m.id); }
    el.append(b);
  });
}
function renderPreview() {
  $('heroAvatar').src = avatarIcon(look, 230); $('whoAvatar').src = avatarIcon(look, 110, 'head', 0.2);
  $('whoName').textContent = ($('nameIn').value.trim() || store.get('name', '') || 'Jogador').slice(0, 16);
}
const customizer = createCustomizer({ $, toast: (t, ms) => toast(t, ms), getLook: () => look, setLook: (l) => { look = l; saveProfile(); renderPreview(); }, getOwned: () => owned, getCoins: () => coins, setCoins: (v) => { coins = v; renderCoins(); }, saveProfile });
const HOWTO = {
  hub: { name: 'Hub', goal: 'Lobby social: ande até um portal para escolher o jogo.', tips: ['Colete as moedas douradas para comprar visuais na aba Visual', 'Teclas 1–4 fazem emotes (acenar, dançar, comemorar, coração)', 'Enter abre o chat; o que você escreve aparece sobre o seu personagem'] },
  obby: { name: 'Corrida Obby', goal: 'Suba os 8 andares até a chegada antes dos outros. Os andares (menos o 1º) são embaralhados a cada rodada.', tips: ['Cair no vazio volta ao último checkpoint (R volta manualmente)', 'Cada andar tem um tema: plataformas que piscam (Neon), que deslizam (Engrenagens) e mais', 'Quando o tempo acaba, os andares (menos o 1º) trocam de lugar para a próxima rodada'] },
  bedwars: { name: 'Bedwars', goal: 'Proteja a sua cama e destrua as dos outros times. Sem cama, quem morre não volta.', tips: ['Fique no gerador da sua casa para juntar ferro e ouro; E perto do lojista abre a loja', 'Esmeraldas (ilha central) compram itens fortes; diamantes (ilhas das diagonais) pagam as melhorias do time', 'Botão direito coloca o item da hotbar (teclas 1–5): lã, obsidiana, TNT, maçã'] },
  skywars: { name: 'Skywars', goal: 'Último vivo vence. Abra baús, faça pontes de lã e derrube os outros no vazio.', tips: ['E olhando para um baú abre; os do centro têm itens melhores', 'Você começa com 12 de lã: use para fazer ponte até as outras ilhas', 'Os baús são reabastecidos aos 2:30, 5:00 e 7:30'] },
  murder: { name: 'Murder Mystery', goal: 'Descubra quem é o assassino. Há 1 assassino, 1 detetive e inocentes.', tips: ['Assassino: clique para esfaquear de perto. Detetive/quem tem pistola: clique para atirar', 'Cuidado: atirar num inocente mata você também', 'Inocentes: junte 10 moedas para ganhar uma pistola; se o detetive morrer, pegue a pistola do chão'] },
  oneblock: { name: 'One Block', goal: 'Sobreviva e construa: quebre o bloco mágico, use o que cair para expandir a ilha, plante, fabrique e enfrente a noite.', tips: ['Segure o botão esquerdo para quebrar; o direito coloca blocos, planta, come ou usa a bancada e a fornalha', '1 a 9 escolhem o item e E abre o inventário; de noite monstros nascem no escuro: use tochas', 'Se morrer você perde os itens numa pilha no chão: volte lá em até 5 minutos para recuperar'] },
  stealpet: { name: 'Steal a Pet', goal: 'Compre pets, guarde na base para render moedas e roube os dos outros.', tips: ['E perto da esteira ou das bancas compra pets; P abre pets, coleção, renascimento e capas', 'Segure E perto do pet de outro jogador para roubar; leve até a sua base', 'pise no botão vermelho da sua base para trancá-la; B volta para ela; armadilhas atordoam ladrões'] },
};
function renderHelp() {
  $('helpList').innerHTML = Object.entries(HOWTO).map(([id, h]) => `<div class="helpc"><b>${h.name}</b><p>${h.goal}</p><ul>${h.tips.map((t) => `<li>${t}</li>`).join('')}</ul></div>`).join('') + '<div class="helpc"><b>Controles gerais</b><ul><li>WASD mover, Espaço pular, mouse mirar, Esc abre o menu</li><li>V troca a câmera, Tab mostra o placar, Enter abre o chat</li><li>No celular: joystick à esquerda, arraste à direita para olhar e use os botões</li></ul></div>';
}
function modeTips(mode) {
  const h = HOWTO[mode]; if (!h || mode === 'stealpet') return;
  let seen = false; try { seen = localStorage.getItem('tips_' + mode) === '1'; localStorage.setItem('tips_' + mode, '1'); } catch { /* ignora */ }
  if (seen) return; h.tips.forEach((t, i) => setTimeout(() => { if (G.levelId === mode) toast(t, 5200); }, 2500 + i * 6500));
}
function setPage(p) {
  document.querySelectorAll('.nav').forEach((n) => n.classList.toggle('on', n.dataset.page === p));
  ['home', 'modes', 'shop', 'help', 'settings', 'admin'].forEach((x) => $('page-' + x).classList.toggle('hidden', x !== p));
  if (p === 'admin') Admin.refreshPage();
  if (p === 'help') renderHelp();
  if (p === 'home') renderCards($('homeCards'), MODES.filter((m) => m.badge));
  if (p === 'modes') renderCards($('modeList'), MODES);
  if (p === 'shop') customizer.start(); else customizer.stop();
}
document.querySelectorAll('.nav').forEach((n) => (n.onclick = () => setPage(n.dataset.page)));
function playerToken() { let t = ''; try { t = localStorage.getItem('token') || ''; if (!/^[a-z0-9]{16,40}$/.test(t)) { t = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => (b % 36).toString(36)).join('') + Date.now().toString(36); localStorage.setItem('token', t); } } catch { t = ''; } return t; }
function enter(roomName) { G.name = ($('nameIn').value.trim() || 'Jogador').slice(0, 16); store.set('name', G.name); connect(roomName); }
function showMenu(msg) {
  document.exitPointerLock?.(); renderPreview(); $('menu').classList.remove('hidden'); $('hud').classList.toggle('hidden', !G.room);
  $('menuSub').textContent = msg || (G.room ? 'Jogo pausado' : 'Entre no Hub, ande até um portal e escolha seu jogo.');
  $('playBtn').classList.toggle('hidden', !!G.room); $('resumeBtn').classList.toggle('hidden', !G.room); $('hubBtn').classList.toggle('hidden', !G.room || G.levelId === 'hub');
  setPage('home'); renderPreview();
}
function startGame() { $('menu').classList.add('hidden'); $('hud').classList.remove('hidden'); G.inGame = true; if (!G.touch) canvas.requestPointerLock?.(); renderCoins(); }
$('playBtn').onclick = () => { sfx.unlock(); sfx.click(); enter('hub'); };
$('resumeBtn').onclick = () => startGame();
$('hubBtn').onclick = () => enter('hub');
$('nameIn').value = store.get('name', '');
$('nameIn').addEventListener('input', renderPreview);

// ---------------- Entrada ----------------
// Perdeu o foco (trocou de aba/janela): solta teclas e botões do mouse, senão o personagem continua andando sozinho.
const clearHeld = () => { G.keys = {}; G.mouse = { 0: false, 2: false }; };
addEventListener('blur', clearHeld); document.addEventListener('visibilitychange', () => { if (document.hidden) clearHeld(); });
addEventListener('keydown', (e) => {
  if (G.chatOpen) {
    if (e.key === 'Enter') { const v = $('chatin').value.trim(); if (v && G.room) G.room.send('chat', v); closeChat(); } else if (e.key === 'Escape') closeChat();
    return;
  }
  if (!G.inGame) return;
  if (G.editor && /^(KeyE|KeyQ|KeyP|KeyB|KeyR|Digit\d)$/.test(e.code)) return; // no editor essas teclas não fazem as ações do modo (E abre os blocos)
  if (e.key === 'Enter') { e.preventDefault(); openChat(); return; }
  if (e.key === 'Tab') { e.preventDefault(); $('board').classList.remove('hidden'); renderBoard(); }
  if (e.code === 'KeyV') G.fp = !G.fp;
  if (e.code === 'KeyR' && G.levelId === 'obby' && !e.repeat) { G.room?.send('respawn', {}); toast('Voltando ao último checkpoint', 1500); }
  if (G.levelId !== 'bedwars' && G.levelId !== 'skywars' && G.levelId !== 'oneblock' && !G.shopOpen && /^Digit[1-4]$/.test(e.code) && !e.repeat) { G.room?.send('emote', { id: Number(e.code.slice(5)) - 1 }); sfx.click(); }
  if ((G.levelId === 'bedwars' || G.levelId === 'skywars') && /^Digit[1-5]$/.test(e.code)) { G.slot = Number(e.code.slice(5)) - 1; sfx.click(); }
  if (G.levelId === 'oneblock' && G.room && !G.chatOpen && !e.repeat && OBK.onKey(e.code, G.room)) return;
  if (G.levelId === 'stealpet') { const me = G.room?.state.players.get(G.room.sessionId); if (me && !e.repeat && ['KeyE', 'KeyQ', 'KeyP', 'KeyB'].includes(e.code)) SP.onKey(e.code, G.room, me); }
  else if (e.code === 'KeyE') { if (G.levelId === 'skywars') { const { dir, eye } = aim(), b = raycast(G.world, eye, dir, 5); if (b && G.world.get(b.x, b.y, b.z) === BL.CHEST) G.room?.send('openChest', { x: b.x, y: b.y, z: b.z }); } else if (G.shopOpen) closeShop(); else if (nearOwnShopNow()) openShop(); }
  if (e.key === 'Escape' && G.shopOpen) closeShop();
  G.keys[e.code] = true;
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) G.jc++; }
});
const nearOwnShopNow = () => { const me = G.room?.state.players.get(G.room.sessionId); return me && G.room.state.phase === 'playing' && me.alive && nearOwnShop(me); };
addEventListener('keyup', (e) => { G.keys[e.code] = false; if (e.key === 'Tab') $('board').classList.add('hidden'); });
function openChat() { G.chatOpen = true; G.keys = {}; document.exitPointerLock?.(); const i = $('chatin'); i.classList.remove('hidden'); i.value = ''; i.focus(); }
function closeChat() { G.chatOpen = false; const i = $('chatin'); i.classList.add('hidden'); i.blur(); canvas.requestPointerLock?.(); }
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas) return;
  const k = 0.0007 * S.sens;
  G.yaw -= e.movementX * k; G.pitch = Math.min(1.5, Math.max(-1.5, G.pitch - e.movementY * k));
});
addEventListener('wheel', (e) => { if (G.inGame && !G.editor && (G.levelId === 'bedwars' || G.levelId === 'skywars') && !G.shopOpen) { G.slot = (G.slot + (e.deltaY > 0 ? 1 : 4)) % 5; sfx.click(); } else if (G.inGame && !G.editor && G.levelId === 'oneblock' && !G.shopOpen && G.room) OBK.onWheel(e.deltaY, G.room); }, { passive: true });
canvas.addEventListener('mousedown', (e) => {
  if (!G.inGame || G.chatOpen || G.shopOpen) return;
  if (document.pointerLockElement !== canvas) { canvas.requestPointerLock?.(); return; }
  if (e.button === 0 || e.button === 2) { G.mouse[e.button] = true; act(e.button, true); }
});
addEventListener('mouseup', (e) => { G.mouse[e.button] = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement !== canvas && G.inGame && !G.chatOpen && !G.shopOpen) { G.inGame = false; G.keys = {}; G.mouse = { 0: false, 2: false }; showMenu(); }
});

function aim() {
  const cp = Math.cos(G.pitch);
  return { dir: [-Math.sin(G.yaw) * cp, Math.sin(G.pitch), -Math.cos(G.yaw) * cp], eye: [G.body.x, G.body.y + 1.6, G.body.z] };
}
function act(button, force) {
  if (G.editor) { Admin.act(button); return; } // modo editor do administrador: quebra/coloca em qualquer lugar
  const now = performance.now();
  if (!force && now - G.lastAct[button] < (button === 0 ? (G.levelId === 'oneblock' ? 90 : 230) : (G.levelId === 'oneblock' ? 150 : 190))) return;
  G.lastAct[button] = now;
  const room = G.room, me = room?.state.players.get(room.sessionId); if (!me) return;
  const { dir, eye } = aim();
  const blk = raycast(G.world, eye, dir, 6);
  if (button === 0) {
    let best = null;
    if (G.levelId === 'oneblock') { if (me.alive) OBK.act(0, room, me, blk); return; }
    if (G.levelId === 'murder') {
      if (!me.alive) return;
      if (me.gun > 0) { room.send('shoot', {}); G.swingT = 0.18; sfx.boom?.(); return; }
      if (me.role !== 'murderer') return;
    }
    if (G.levelId === 'bedwars' || G.levelId === 'skywars' || G.levelId === 'stealpet' || G.levelId === 'murder') G.others.forEach((av, id) => {
      const p = room.state.players.get(id); if (!p || !p.alive || p.spectator || (G.levelId === 'bedwars' && p.team === me.team)) return;
      const t = rayBox(eye, dir, [av.position.x - 0.35, av.position.y, av.position.z - 0.35], [av.position.x + 0.35, av.position.y + 1.8, av.position.z + 0.35], G.levelId === 'murder' ? 3.3 : 4.4);
      if (t !== null && (!best || t < best.t)) best = { id, t };
    });
    G.swingT = 0.25; G.myAvatar?.userData.attack(); sfx.swing();
    if (best && (!blk || best.t < blk.dist)) room.send('hit', { id: best.id });
    else if (blk && (G.levelId === 'bedwars' || G.levelId === 'skywars')) room.send('break', { x: blk.x, y: blk.y, z: blk.z });
  } else if (G.levelId === 'oneblock') {
    if (me.alive) OBK.act(2, room, me, blk);
  } else if (G.levelId === 'bedwars' || G.levelId === 'skywars') {
    if (G.slot === 4) { if (me.apples > 0 && me.hp < 20) room.send('eat'); return; }
    if (!blk) return;
    const x = blk.x + blk.face[0], y = blk.y + blk.face[1], z = blk.z + blk.face[2];
    if (G.slot === 1 && me.wool > 0) { room.send('place', { x, y, z, kind: 'wool' }); G.swingT = 0.15; }
    else if (G.slot === 2 && me.obsidian > 0) { room.send('place', { x, y, z, kind: 'obsidian' }); G.swingT = 0.15; }
    else if (G.slot === 3 && me.tnt > 0) { room.send('place', { x, y, z, kind: 'tnt' }); G.swingT = 0.15; }
  }
}

function readInput() {
  const k = G.keys;
  const f = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) + (G.joy?.y || 0), r = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + (G.joy?.x || 0);
  const sy = Math.sin(G.yaw), cy = Math.cos(G.yaw);
  let mx = -sy * f + cy * r, mz = -cy * f - sy * r;
  const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
  return { mx, mz, jump: !!k.Space, down: !!(k.ShiftLeft || k.ShiftRight) };
}

// ---------------- Loop ----------------
// Modo de depuração do movimento: só aparece com ?debug=1 na URL (ou localStorage debugMove=1). Jogadores normais não veem.
const DEBUG = /[?&]debug(=1|=true)?(&|$)/.test(location.search) || store.get('debugMove', '0') === '1';
let dbgEl = null, fpsAvg = 60;
function updateDebug(dt, b) {
  if (!dbgEl) { dbgEl = document.createElement('pre'); dbgEl.id = 'dbgMove'; dbgEl.style.cssText = 'position:fixed;left:8px;top:84px;z-index:60;margin:0;padding:6px 8px;background:rgba(0,0,0,.62);color:#9fffa0;font:11px/1.35 monospace;pointer-events:none;white-space:pre;border-radius:6px'; document.body.append(dbgEl); }
  fpsAvg += (1 / Math.max(dt, 1e-3) - fpsAvg) * 0.05;
  const sp = Math.hypot(b.hx, b.hz), names = ['parado', 'andando', 'subindo', 'caindo', 'pousando'];
  dbgEl.textContent = `fps ${fpsAvg.toFixed(0)}  passo ${(MOVE.step * 1000).toFixed(1)}ms\nestado ${names[b.state]}  chão ${b.onGround ? 'sim' : 'não'}  ar ${b.air.toFixed(2)}s\nvel ${sp.toFixed(2)} / ${(MOVE.maxSpeed * (b.spd || 1)).toFixed(2)}  vy ${b.vy.toFixed(2)}\nvetor ${b.hx.toFixed(2)}, ${b.hz.toFixed(2)}\nbuffer ${b.jbuf.toFixed(2)}  coyote ${Math.max(0, MOVE.coyote - b.air).toFixed(2)}  pousou ${b.landT.toFixed(2)}\npos ${b.x.toFixed(2)} ${b.y.toFixed(2)} ${b.z.toFixed(2)}\ncorreções ${G.recon.nudge} puxões, ${G.recon.snap} teleportes\nacel ${MOVE.accelGround}/${MOVE.decelGround} ar ${MOVE.accelAir}/${MOVE.decelAir}  pulo ${MOVE.jumpSpeed} g ${MOVE.gravityUp}/${MOVE.gravityDown}`;
}
let last = performance.now(), clock = 0;
const _v = new THREE.Vector3();
function frame(now) {
  requestAnimationFrame(frame);
  const rawDt = (now - last) / 1000, dt = Math.min(0.1, rawDt), dtPhys = Math.min(0.25, rawDt); last = now; clock += dt; // a física aceita quadros mais longos (celular fraco) para não ficar atrasada em relação ao servidor
  clouds.forEach((c) => { c.position.x += dt * 1.5; if (c.position.x > 190) c.position.x = -190; });
  seaTex.offset.set(clock * 0.012, clock * 0.007); animateWater(clock); G.shaders?.forEach((m) => (m.uniforms.t.value = clock)); G.portalsFx?.update(dt, clock, !!G.room);
  const room = G.room;

  if (room && G.body && G.world && !G.loading) {
    const me = room.state.players.get(room.sessionId);
    const t = serverTime(), boxes = getBoxes(G.meta, t);
    const inp = G.inGame && !G.chatOpen && !G.shopOpen && !(room.state.players.get(room.sessionId)?.stun > 0) ? readInput() : { mx: 0, mz: 0, jump: false, down: false };
    const flying = !!(me && me.spectator), frozen = !!(me && !me.alive && !me.spectator); // voando (espectador/editor) é previsto aqui; morto esperando renascer só segue o servidor

    G.body.spd = (me && me.boost > 0 ? 1.6 : 1) * (me && me.holding ? 0.85 : 1);
    const bd = G.body, press = G.jc !== G.jcSeen; G.jcSeen = G.jc;
    if (G.wasFlying && !flying) { bd.hx = bd.hz = bd.vy = 0; } G.wasFlying = flying; // ao parar de voar, começa do repouso
    // dt em milissegundos inteiros (com o resto carregado): é exatamente o que vai no comando, e o servidor repete esse mesmo dt
    G.dtCarry = (G.dtCarry || 0) + dtPhys * 1000; const dtMs = Math.floor(G.dtCarry + 0.5); G.dtCarry -= dtMs; const dtq = dtMs / 1000;
    if (frozen) { bd.acc = 0; bd.px = bd.x; bd.py = bd.y; bd.pz = bd.z; }
    else if (flying) advanceFly(bd, inp, dtPhys);
    else advance(bd, press && G.inGame ? { ...inp, press: true } : inp, dtq, G.world, boxes);
    // Comando de movimento deste quadro (o mesmo dt e o mesmo input que acabei de simular): o servidor repete na mesma ordem e chega ao mesmo lugar.
    if (!frozen && !flying && dtMs > 0) {
      // o servidor limita cada comando a 100 ms: um quadro longo (aba em segundo plano) vira vários comandos seguidos (equivalente: o passo é fixo)
      for (let left = dtMs, first = true; left > 0; first = false) { const part = Math.min(100, left); left -= part; (G.cmdBuf ||= []).push([+inp.mx.toFixed(2), +inp.mz.toFixed(2), (inp.jump ? 1 : 0) | (inp.down ? 2 : 0) | (first && press && G.inGame ? 4 : 0), part]); }
      G.cmdT = (G.cmdT || 0) + dtq;
      if (G.cmdT >= 0.025 || press || G.cmdBuf.length >= 12) { room.send('cmds', { c: G.cmdBuf }); G.cmdBuf = []; G.cmdT = 0; }
    }
    // Envia o input assim que uma tecla muda (no mínimo a cada 16 ms) e, parado ou segurando, a cada 50 ms. Antes só saía a cada 50 ms, então
    // soltar ou trocar uma tecla chegava ao servidor até 50 ms atrasado e o servidor andava um pedaço a mais: era isso que puxava o personagem de volta
    // ("micro teleporte") e, perto de uma borda, o fazia cair no servidor e voltar ao checkpoint.
    const ik = `${Math.round(inp.mx * 10)},${Math.round(inp.mz * 10)},${inp.jump ? 1 : 0},${inp.down ? 1 : 0},${G.jc}`;
    if (now - G.lastSend > 50 || (ik !== G.lastInputKey && now - G.lastSend >= 16)) { G.lastSend = now; G.lastInputKey = ik; room.send('input', { ...inp, jc: G.jc, ry: G.face, ay: G.yaw, ap: G.pitch }); }

    if (me) {
      // Reconciliação tolerante a atraso (shared/reconcile.js): o servidor informa onde você ESTAVA; só corrige se essa posição
      // sair do caminho que o seu cliente já percorreu. Antes, comparar com a posição de agora puxava o personagem (paradinha no ar).
      const nowS = now / 1000, nudge = (d) => { const [mx, my, mz] = applyCorrection(bd, d, flying ? () => false : (q) => overlapsWorld(G.world, q)); bd.px += mx; bd.py += my; bd.pz += mz; };
      if (frozen) { bd.x = bd.px = me.x; bd.y = bd.py = me.y; bd.z = bd.pz = me.z; bd.vy = 0; bd.kx = 0; bd.kz = 0; bd.hx = 0; bd.hz = 0; clearHistory(G.hist); }
      else {
        record(G.hist, nowS, bd.x, bd.y, bd.z);
        const d = decide(G.hist, me, !inp.mx && !inp.mz && !inp.jump && !flying && bd.onGround);
        if (d?.snap) { G.recon.snap++; bd.x = bd.px = me.x; bd.y = bd.py = me.y; bd.z = bd.pz = me.z; bd.vy = 0; bd.kx = 0; bd.kz = 0; bd.hx = 0; bd.hz = 0; clearHistory(G.hist); record(G.hist, nowS, me.x, me.y, me.z); }
        else if (d) { G.recon.nudge++; nudge(d); }
      }
    }
    if (G.inGame) { if (G.mouse[0]) act(0); if (G.mouse[2]) act(2); }

    // plataformas móveis, itens girando, portais pulsando
    G.moving.forEach((mesh) => { const b = boxes[mesh.userData.mi]; mesh.position.set((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2); const bt = mesh.userData.belt; if (bt) bt.tex.offset.x = -((clock * bt.speed) % 1); /* as setas da esteira correm */ const gh = mesh.userData.ghost; if (gh) { mesh.visible = !b.off && (!b.warn || Math.sin(clock * 30) > 0); gh.visible = !!b.off; gh.position.copy(mesh.position); } });
    G.orbMeshes.forEach((e) => { e.g.rotation.y += dt * 2.4; e.g.position.y = e.o.y + Math.sin(clock * 2.5 + e.ph) * 0.12; });
    (G.items || []).forEach((it) => { if (it.kind === 'spin') { it.obj.rotation.y += dt * 2; it.obj.position.y += Math.sin(clock * 3) * dt * 0.3; } });
    G.decor.children.forEach((o) => { if (o.userData.pulse) o.material.opacity = 0.45 + Math.sin(clock * 3) * 0.12; });

    // jogadores remotos
    G.others.forEach((av, id) => {
      const p = room.state.players.get(id), s = G.avStates.get(id); if (!p || !s) return;
      av.visible = p.alive && !p.spectator && !(p.cloak > 0) && camera.position.distanceTo(av.position) > 1.1; // não entra na cabeça de outro jogador
      // posição suavizada por tempo (não por frame) + velocidade estimada entre as atualizações do servidor
      const nowS = now / 1000;
      if (s.sx === undefined) { s.sx = p.x; s.sy = p.y; s.sz = p.z; s.st = nowS; s.vx = 0; s.vy = 0; s.vz = 0; s.spd = 0; }
      if (p.x !== s.sx || p.y !== s.sy || p.z !== s.sz) { const h = Math.min(0.25, Math.max(0.016, nowS - s.st)); s.vx = (p.x - s.sx) / h; s.vy = (p.y - s.sy) / h; s.vz = (p.z - s.sz) / h; s.sx = p.x; s.sy = p.y; s.sz = p.z; s.st = nowS; }
      else if (nowS - s.st > 0.12) { s.vx = s.vy = s.vz = 0; }
      const lead = 0.06, kp = 1 - Math.exp(-dt * 16);
      _v.set(p.x + s.vx * lead, p.y + s.vy * lead * 0.5, p.z + s.vz * lead);
      if (_v.distanceTo(av.position) > 4) av.position.copy(_v); else av.position.lerp(_v, kp);
      s.spd += (Math.hypot(s.vx, s.vz) - s.spd) * (1 - Math.exp(-dt * 12)); const speed = s.spd;
      let dyaw = p.ry - av.rotation.y; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw)); av.rotation.y += dyaw * (1 - Math.exp(-dt * 14));
      av.userData.set({ sword: p.sword, armor: p.armor, team: p.team ? teamColor(p.team) : null });
      if (p.swing !== s.swing) { s.swing = p.swing; av.userData.attack(); }
      av.userData.animate(dt, speed, Math.abs(s.vy) < 1.5, p.pitch);
      const lab = av.userData.label; if (lab && p.team && lab.userData.team !== p.team) { lab.userData.team = p.team; }
    });

    if (G.levelId === 'stealpet' && me) SP.update(dt, clock, room, me);
    if (G.levelId === 'oneblock' && me) OBK.update(dt, clock, room, me);

    // câmera
    const al = Math.min(1, G.body.acc / MOVE.step), rx = G.body.px + (G.body.x - G.body.px) * al, ry = G.body.py + (G.body.y - G.body.py) * al, rz = G.body.pz + (G.body.z - G.body.pz) * al;
    // câmera: suaviza só a altura (degraus e pousos não dão trancos); o resto segue o personagem sem atraso
    G.camY = G.camY === null || Math.abs(ry - G.camY) > 1.5 ? ry : G.camY + (ry - G.camY) * (1 - Math.exp(-dt * 22));
    const eye = new THREE.Vector3(rx, G.camY + 1.6, rz);
    const fpMode = G.fp || me?.spectator;
    if (fpMode) {
      camera.position.copy(eye); camera.rotation.set(G.pitch, G.yaw, 0);
      view.visible = !!(me && me.alive && !me.spectator);
    } else {
      view.visible = false;
      const cp = Math.cos(G.pitch), back = [Math.sin(G.yaw) * cp, -Math.sin(G.pitch), Math.cos(G.yaw) * cp];
      const hit = raycast(G.world, [eye.x, eye.y, eye.z], back, 4.6);
      const dist = hit ? Math.max(0.4, hit.dist - 0.3) : 4.6;
      camera.position.set(eye.x + back[0] * dist, eye.y + back[1] * dist + 0.2, eye.z + back[2] * dist);
      camera.rotation.set(G.pitch, G.yaw, 0);
    }
    if (G.myAvatar) {
      G.myAvatar.visible = !fpMode && !!(me && me.alive && !me.spectator);
      // o boneco gira aos poucos para a direção em que anda (ou para onde você mira, ao atacar/na 1ª pessoa)
      const aiming = fpMode || G.mouse[0] || G.mouse[2] || G.swingT > 0, hs = Math.hypot(G.body.hx, G.body.hz);
      if (aiming) G.face = G.yaw; else if (hs > 0.6) { const target = Math.atan2(-G.body.hx, -G.body.hz); let d = target - G.face; d = Math.atan2(Math.sin(d), Math.cos(d)); G.face += d * (1 - Math.exp(-dt * 16)); }
      G.myAvatar.position.set(rx, ry, rz); G.myAvatar.rotation.y = G.face;
      if (me) G.myAvatar.userData.set({ sword: me.sword, armor: me.armor, team: me.team ? teamColor(me.team) : null });
      G.myAvatar.userData.animate(dt, Math.hypot(G.body.hx || 0, G.body.hz || 0), G.body.onGround, G.pitch);
    }
    if (DEBUG) updateDebug(dt, G.body);
    // mão em primeira pessoa
    if (me) { const bat = G.levelId === 'stealpet', mm = G.levelId === 'murder', knife = mm && me.role === 'murderer' && me.alive, gun = mm && me.gun > 0 && me.alive; vmSword.visible = me.sword > 0 || bat || knife || gun; vmSword.material.color.set(gun ? '#2b2f3a' : knife ? '#e8ecf5' : bat ? '#c68a4a' : ['#cfd3da', '#8d8f96', '#e6e9ee', '#59e3ee'][me.sword]); }
    G.swingT = Math.max(0, G.swingT - dt);
    const sw = G.swingT > 0 ? Math.sin((1 - G.swingT / 0.25) * Math.PI) : 0;
    view.rotation.set(-sw * 1.1, 0, 0); view.position.set(0.36, -0.32 - sw * 0.06, -0.55 - sw * 0.1);

    // bloco mirado
    const a = aim(), blk = G.inGame && me?.alive && !me.spectator ? raycast(G.world, a.eye, a.dir, 6) : null;
    outline.visible = !!blk; if (blk) outline.position.set(blk.x + 0.5, blk.y + 0.5, blk.z + 0.5);

    G.cm.flush(8); updateParticles(dt);
    if (G.freecam) { view.visible = false; outline.visible = false; camera.position.set(G.freecam.x, G.freecam.y, G.freecam.z); camera.rotation.set(G.freecam.pitch, G.freecam.yaw, 0); }
    if (G.shake > 0) camera.position.add(new THREE.Vector3((Math.random() - 0.5) * G.shake * 0.35, (Math.random() - 0.5) * G.shake * 0.35, (Math.random() - 0.5) * G.shake * 0.35));
    updateHud();
    if (G.levelId === 'skywars') { const { dir, eye } = aim(), b = raycast(G.world, eye, dir, 5), on = !!(b && me?.alive && G.world.get(b.x, b.y, b.z) === BL.CHEST); $('prompt').classList.toggle('hidden', !on); if (on) $('prompt').innerHTML = '<kbd>E</kbd> Abrir baú'; }
  } else {
    // fundo do menu: câmera orbitando o Hub
    if (!G.world) setupWorld('hub');
    if (G.loading) $('hud').classList.add('hidden'); // durante o carregamento nenhuma interface aparece
    const a = clock * 0.12, sp = G.loading && G.meta?.spawn;
    if (sp) { camera.position.set(sp.x + Math.sin(a) * 24, sp.y + 12, sp.z + Math.cos(a) * 24); camera.lookAt(sp.x, sp.y - 1, sp.z); }
    else { camera.position.set(Math.sin(a) * 30, 30, Math.cos(a) * 30); camera.lookAt(0, 19, -2); } view.visible = false; outline.visible = false;
    G.cm.flush(8);
  }
  sky.position.copy(camera.position); sun.position.set(camera.position.x + 150, camera.position.y + 190, camera.position.z - 120);
  renderer.render(scene, camera);
}
setupWorld('hub');
hydrateIcons(); renderCoins(); renderPreview(); setPage('home');
requestAnimationFrame(frame);
G.connect = connect; G.serverTime = serverTime; G.sp = SP;
initTouch({ G, act, openMenu: () => { G.inGame = false; G.keys = {}; G.mouse = { 0: false, 2: false }; G.joy = { x: 0, y: 0 }; showMenu(); }, S });
window.__game = G;
