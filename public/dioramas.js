import * as THREE from 'three';
import { World } from '/shared/world.js';
import { B } from '/shared/blocks.js';
import { PETS } from '/shared/pets.js';
import { ChunkManager } from './mesher.js';
import { makeAtlas } from './textures.js';
import { makeAvatar } from './avatar.js';
import { lookKey, sanitizeLook } from '/shared/looks.js';
import { makePet, makeEgg } from './petmodels.js';

// Renderiza "dioramas" 3D (miniaturas dos modos) e retratos de avatar para o menu.
let R = null, scene = null, cam = null, mat = null;
const cache = new Map();
function ensure() {
  if (R) return;
  R = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); R.setPixelRatio(1);
  scene = new THREE.Scene(); scene.add(new THREE.AmbientLight(0xffffff, 1.6)); const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(3, 5, 4); scene.add(d);
  cam = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
  mat = new THREE.MeshBasicMaterial({ map: makeAtlas(), vertexColors: true, alphaTest: 0.5 });
}
function island(w, cx, cz, top, r, layers = 5) {
  for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
    const d = Math.hypot(dx, dz); if (d > r) continue;
    w.set(cx + dx, top - 1, cz + dz, B.GRASS); w.set(cx + dx, top - 2, cz + dz, B.DIRT);
    for (let k = 0; k < layers; k++) if (d <= r - 0.6 - k * (r / (layers + 1))) w.set(cx + dx, top - 3 - k, cz + dz, B.STONE);
  }
}
function tree(w, x, y, z) { for (let i = 0; i < 4; i++) w.set(x, y + i, z, B.LOG); for (let dy = 2; dy <= 5; dy++) { const r = dy >= 4 ? 1 : 2; for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) { if (Math.abs(dx) === r && Math.abs(dz) === r) continue; if (!w.get(x + dx, y + dy, z + dz)) w.set(x + dx, y + dy, z + dz, B.LEAVES); } } }

const SCENES = {
  hub(w, extra) {
    island(w, 0, 0, 8, 7, 6); tree(w, -3, 8, 2); tree(w, 4, 8, 3);
    for (let dy = 0; dy < 6; dy++) for (let dx = -2; dx <= 2; dx++) if (dy === 0 || dy === 5 || Math.abs(dx) === 2) w.set(dx, 8 + dy, -5, B.OBSIDIAN);
    for (let z = -4; z <= 6; z++) w.set(0, 7, z, B.PLANKS);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(3, 4), new THREE.MeshBasicMaterial({ color: 0xff8ad0, transparent: true, opacity: 0.7, side: THREE.DoubleSide })); pane.position.set(0.5, 8 + 3, -4.5); extra.push(pane);
    return { c: [0.5, 8, 0], d: 24, dir: [0.7, 0.55, 1] };
  },
  bedwars(w, extra) {
    island(w, 0, 0, 8, 6, 5); island(w, 13, -9, 8, 3, 3);
    w.set(-2, 8, 0, B.BED_RED); w.set(-2, 8, 1, B.BED_RED_HEAD); w.fill(-3, 8, -1, -3, 8, 2, B.WOOL_RED); w.fill(-3, 9, 0, -3, 9, 1, B.WOOL_RED);
    w.set(2, 7, 0, B.IRON); w.set(3, 8, 3, B.DIAMOND); w.set(2, 8, 3, B.GOLD);
    w.set(13, 8, -9, B.BED_BLUE); w.set(13, 8, -10, B.BED_BLUE_HEAD);
    for (let i = 0; i < 5; i++) w.set(5 + i * 2 - (i > 2 ? 0 : 0), 7, -3 - i, B.WOOL_BLUE);
    const sword = new THREE.Group(); const bl = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3, 0.25), new THREE.MeshBasicMaterial({ color: 0xd8dde8 })); const gd = new THREE.Mesh(new THREE.BoxGeometry(1, 0.25, 0.3), new THREE.MeshBasicMaterial({ color: 0x8a5a2b })); gd.position.y = -1.2; sword.add(bl, gd); sword.position.set(1, 11, 0); sword.rotation.z = -0.4; extra.push(sword);
    return { c: [5, 8, -3], d: 34, dir: [0.7, 0.6, 1] };
  },
  obby(w) {
    const cols = [B.WOOL_BLUE, B.WOOL_RED, B.WOOL_YELLOW, B.WOOL_GREEN, B.WOOL_PURPLE, B.WOOL_ORANGE, B.CHECKPOINT];
    cols.forEach((c, i) => { const x = i * 3 - 9, y = 5 + i, z = -i * 2 + 4; w.fill(x, y - 1, z, x + 1, y - 1, z + 1, c); });
    w.fill(11, 11, -9, 14, 11, -6, B.FINISH); w.fill(11, 10, -9, 14, 10, -6, B.STONE);
    for (let i = 0; i < 4; i++) w.set(12, 12 + i, -8, B.LOG);
    return { c: [2, 9, -2], d: 50, dir: [0.8, 0.62, 1] };
  },
  skywars(w, extra) {
    island(w, 0, 0, 8, 5, 5); island(w, 12, -8, 8, 3, 4); island(w, -11, -7, 8, 3, 4);
    // baús e pontes de lã entre as ilhas
    w.set(-2, 8, 1, B.CHEST); w.set(1, 8, -2, B.CHEST); w.set(12, 8, -8, B.CHEST); w.set(-11, 8, -7, B.CHEST);
    for (let i = 0; i < 5; i++) { w.set(5 + i, 7, -2 - i, B.WOOL_BLUE); w.set(-5 - i, 7, -2 - i * 0.8 | 0, B.WOOL_RED); }
    tree(w, 3, 8, 2); tree(w, 12, 8, -9);
    const sw = new THREE.Group(); const bl = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3, 0.25), new THREE.MeshBasicMaterial({ color: 0x59e3ee })); const gd = new THREE.Mesh(new THREE.BoxGeometry(1, 0.25, 0.3), new THREE.MeshBasicMaterial({ color: 0x8a5a2b })); gd.position.y = -1.4; sw.add(bl, gd); sw.position.set(0, 14, 1); sw.rotation.z = 0.5; extra.push(sw);
    return { c: [1, 8, -3], d: 36, dir: [0.7, 0.6, 1] };
  },
  murder(w, extra) {
    for (let dx = -8; dx <= 8; dx++) for (let dz = -8; dz <= 8; dz++) { const d = Math.hypot(dx, dz); if (d > 8.2) continue; w.set(dx, 7, dz, d < 3 ? B.COBBLE : (Math.abs(dx) <= 1 || Math.abs(dz) <= 1) ? B.PATH : B.GRASS); }
    const house = (cx, cz, col) => { for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) { const e = Math.abs(dx) === 2 || Math.abs(dz) === 2; for (let y = 8; y < 11; y++) if (e && !(dz === 2 && Math.abs(dx) <= 0 && y < 10)) w.set(cx + dx, y, cz + dz, Math.abs(dx) === 2 && Math.abs(dz) === 2 ? B.LOG : B.PLANKS); w.set(cx + dx, 11, cz + dz, B.WOOL_WHITE); if (Math.abs(dx) < 2 && Math.abs(dz) < 2) w.set(cx + dx, 12, cz + dz, col); } };
    house(-5, -4, B.WOOL_PURPLE); house(5, -4, B.WOOL_RED);
    w.set(0, 8, 0, B.WATER); w.set(1, 8, 0, B.STONE_BRICK); w.set(-1, 8, 0, B.STONE_BRICK); w.set(0, 8, 1, B.STONE_BRICK); w.set(0, 8, -1, B.STONE_BRICK);
    w.set(-1, 8, 5, B.LAMP); w.set(2, 8, 4, B.PLANKS); w.set(2, 9, 4, B.PLANKS);
    // faca e chapéu de detetive
    const kn = new THREE.Group(); const bl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.4, 0.15), new THREE.MeshBasicMaterial({ color: 0xe8ecf5 })); const gd = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.25, 0.3), new THREE.MeshBasicMaterial({ color: 0x7a2a3a })); gd.position.y = -1.7; const gr = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1, 0.3), new THREE.MeshBasicMaterial({ color: 0x3a2418 })); gr.position.y = -2.4; kn.add(bl, gd, gr); kn.position.set(-1, 15, 4); kn.rotation.z = -0.5; extra.push(kn);
    const hat = new THREE.Group(); const brim = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 0.2, 22), new THREE.MeshBasicMaterial({ color: 0x2a2438 })), crown = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.15, 1.1, 22), new THREE.MeshBasicMaterial({ color: 0x2a2438 })); crown.position.y = 0.6; hat.add(brim, crown); hat.position.set(5.5, 14, 2); hat.rotation.z = 0.25; extra.push(hat);
    return { c: [0, 9, -1], d: 36, dir: [0.6, 0.65, 1] };
  },
  oneblock(w, extra) {
    for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) { if (Math.hypot(dx, dz) > 3.6) continue; w.set(dx, 7, dz, B.GRASS); w.set(dx, 6, dz, B.DIRT); w.set(dx, 5, dz, B.STONE); if (Math.hypot(dx, dz) < 2.4) w.set(dx, 4, dz, B.STONE); }
    w.set(0, 8, 0, B.GRASS); w.set(0, 9, 0, B.DIRT); // o bloco mágico (2 camadas para destacar)
    w.set(2, 8, 1, B.LOG); w.set(2, 9, 1, B.LOG); w.set(-2, 8, -1, B.STONE); w.set(-2, 8, 0, B.IRON); w.set(1, 8, -2, B.DIAMOND); w.set(-1, 8, 2, B.GOLD);
    // partículas de blocos subindo + picareta
    [[B.GOLD, -1, 12, 0], [B.EMERALD, 2, 13, -1], [B.DIAMOND, 0, 15, 1]].forEach(([id, x, y, z]) => w.set(x, y, z, id));
    const pk = new THREE.Group(); const hd = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.5, 0.5), new THREE.MeshBasicMaterial({ color: 0xd8dde8 })); hd.position.y = 1.5; const st = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.4, 0.35), new THREE.MeshBasicMaterial({ color: 0x8a5a2b })); pk.add(hd, st); pk.position.set(4, 10, 2); pk.rotation.z = -0.6; extra.push(pk);
    return { c: [0.5, 9, 0], d: 26, dir: [0.6, 0.55, 1] };
  },
  stealpet(w, extra) {
    for (let dx = -6; dx <= 6; dx++) for (let dz = -6; dz <= 6; dz++) { w.set(dx, 7, dz, B.PLANKS); if (Math.abs(dx) === 6 || Math.abs(dz) === 6) if (!(dz === 6 && Math.abs(dx) <= 1)) w.set(dx, 8, dz, B.WOOL_ORANGE); }
    [[-3, -2], [0, -2], [3, -2], [-3, 2], [3, 2]].forEach(([x, z]) => w.set(x, 7, z, B.WOOL_WHITE));
    w.set(0, 8, 3, B.STONE); w.set(0, 7, 3, B.GOLD);
    const place = (name, x, z, mut = 0, sc = 1.6) => { const t = PETS.findIndex((p) => p.name === name); if (t < 0) return; const p = makePet(t, { mut }); p.userData.tick(0.016, 0.7); p.scale.setScalar(sc); p.position.set(x + 0.5, 8, z + 0.5); p.rotation.y = 0.25; extra.push(p); };
    place('Dragão Místico', -3, -2); place('Raposinha', 0, -2, 1); place('Panda de Pelúcia', 3, -2); place('Lebrinha', -3, 2); place('Gato de Fogo', 3, 2, 2);
    const egg = makeEgg('#ff8ac0', '#ffffff'); egg.scale.setScalar(2.2); egg.position.set(0.5, 9, 3.5); extra.push(egg);
    return { c: [0.5, 9, 0], d: 21, dir: [0.2, 0.7, 1] };
  },
};

export function modeArt(id, w = 480, h = 330) {
  const key = `m:${id}:${w}`; if (cache.has(key)) return cache.get(key);
  ensure(); const build = SCENES[id]; if (!build) return '';
  const world = new World([-16, 0, -16], [48, 24, 32]); const extra = [];
  const info = build(world, extra);
  const cm = new ChunkManager(scene, world, mat); cm.buildAll(); extra.forEach((o) => scene.add(o));
  R.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix();
  const dir = new THREE.Vector3(...info.dir).normalize(), c = new THREE.Vector3(...info.c);
  cam.position.copy(c).addScaledVector(dir, info.d); cam.lookAt(c);
  R.setClearColor(0x000000, 0); R.render(scene, cam);
  const url = R.domElement.toDataURL('image/png');
  cm.dispose(); extra.forEach((o) => scene.remove(o)); cache.set(key, url); return url;
}

// Retrato do avatar. focus: full | head | torso | legs | back
const FOCUS = { full: { y: 0.95, cy: 1.05, z: 4.3, ar: 1.25 }, head: { y: 1.62, cy: 1.66, z: 1.9, ar: 1 }, torso: { y: 1.1, cy: 1.12, z: 2.6, ar: 1 }, legs: { y: 0.4, cy: 0.45, z: 2.6, ar: 1 }, back: { y: 0.95, cy: 1.05, z: 4.3, ar: 1.25 } };
export function avatarIcon(look, px = 200, focus = 'full', pose = 0.55) {
  const L = sanitizeLook(look), key = `a:${lookKey(L)}:${px}:${focus}`;
  if (cache.has(key)) return cache.get(key);
  ensure(); const f = FOCUS[focus] || FOCUS.full;
  const av = makeAvatar({ name: '', look: L }); av.rotation.y = (focus === 'back' ? 0 : Math.PI) + pose; av.userData.set({ sword: 0, armor: 0 }); av.userData.animate(0.016, 0, true, 0); scene.add(av);
  R.setSize(px, Math.round(px * f.ar)); cam.aspect = 1 / f.ar; cam.updateProjectionMatrix();
  cam.position.set(0, f.cy, f.z); cam.lookAt(0, f.y, 0);
  R.setClearColor(0x000000, 0); R.render(scene, cam);
  const url = R.domElement.toDataURL('image/png'); scene.remove(av); cache.set(key, url); return url;
}
