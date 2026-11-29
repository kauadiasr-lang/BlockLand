import { B, BLOCKS } from './blocks.js';

// Mundo de blocos com limites fixos (Uint8Array). Os mapas são gerados de forma
// determinística no servidor e no cliente; só as edições (blocos postos/quebrados) trafegam.
export class World {
  constructor(min, size) {
    this.min = min; this.size = size;
    this.data = new Uint8Array(size[0] * size[1] * size[2]);
    this.onChange = null;
    this.meta = {};
  }
  inBounds(x, y, z) {
    return x >= this.min[0] && y >= this.min[1] && z >= this.min[2] &&
      x < this.min[0] + this.size[0] && y < this.min[1] + this.size[1] && z < this.min[2] + this.size[2];
  }
  idx(x, y, z) {
    return (x - this.min[0]) + this.size[0] * ((z - this.min[2]) + this.size[2] * (y - this.min[1]));
  }
  get(x, y, z) { return this.inBounds(x, y, z) ? this.data[this.idx(x, y, z)] : B.AIR; }
  set(x, y, z, id) {
    if (!this.inBounds(x, y, z)) return false;
    this.data[this.idx(x, y, z)] = id;
    if (this.onChange) this.onChange(x, y, z, id);
    return true;
  }
  solid(x, y, z) { const id = this.get(x, y, z); return id !== B.AIR && !BLOCKS[id]?.nonSolid; }
  // o que a mira enxerga: blocos sólidos e os "pickable" (camas: dá para andar por elas, mas dá para mirar e quebrar)
  pick(x, y, z) { const id = this.get(x, y, z); return id !== B.AIR && (!BLOCKS[id]?.nonSolid || !!BLOCKS[id]?.pickable); }
  fill(x0, y0, z0, x1, y1, z1, id) {
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.set(x, y, z, id);
  }
}

// ---------- utilidades de construção ----------
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function tree(w, x, y, z) {
  const h = 4;
  for (let i = 0; i < h; i++) w.set(x, y + i, z, B.LOG);
  for (let dy = h - 2; dy <= h + 1; dy++) {
    const r = dy >= h ? 1 : 2;
    for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      if (Math.abs(dx) === r && Math.abs(dz) === r && (dy === h + 1 || dy === h - 2)) continue;
      if (w.get(x + dx, y + dy, z + dz) === B.AIR) w.set(x + dx, y + dy, z + dz, B.LEAVES);
    }
  }
}

// Ilha flutuante circular (grama em cima, terra, pedra afunilando).
function floatingIsland(w, cx, cz, top, r, { stone = B.STONE, layers = 6 } = {}) {
  for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
    const d = Math.hypot(dx, dz);
    if (d > r) continue;
    w.set(cx + dx, top - 1, cz + dz, B.GRASS);
    for (let k = 2; k <= 3; k++) w.set(cx + dx, top - k, cz + dz, B.DIRT);
    for (let k = 0; k < layers; k++) {
      const rr = r - 1 - k * (r / (layers + 1));
      if (d <= rr) w.set(cx + dx, top - 4 - k, cz + dz, stone);
    }
  }
}

// ---------- HUB ----------
const hf = (i, j, sd) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(sd, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function vnoise(x, z, sd) { // ruído de valor suave (colinas)
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, sm = (t) => t * t * (3 - 2 * t), tx = sm(fx), tz = sm(fz);
  return hf(i, j, sd) * (1 - tx) * (1 - tz) + hf(i + 1, j, sd) * tx * (1 - tz) + hf(i, j + 1, sd) * (1 - tx) * tz + hf(i + 1, j + 1, sd) * tx * tz;
}
function bigTree(w, kind, x, y, z, r) {
  if (kind === 'blossom') { // cerejeira: tronco curvo e copa larga e achatada de flores
    const h = 5; for (let i = 0; i < h; i++) w.set(x + (i > 3 ? 1 : 0), y + i, z, B.LOG);
    for (let dy = h - 2; dy <= h + 1; dy++) { const rr = dy >= h + 1 ? 2 : 3; for (let dx = -rr; dx <= rr; dx++) for (let dz = -rr; dz <= rr; dz++) { if (dx * dx + dz * dz > rr * rr + 1) continue; if (w.get(x + 1 + dx, y + dy, z + dz) === B.AIR) w.set(x + 1 + dx, y + dy, z + dz, B.BLOSSOM); } }
  } else if (kind === 'pine') { // pinheiro em camadas
    const h = 7; for (let i = 0; i < h; i++) w.set(x, y + i, z, B.LOG);
    for (let dy = 2; dy <= h + 1; dy++) { const rr = Math.max(0, Math.floor((h + 2 - dy) / 2.4)); for (let dx = -rr; dx <= rr; dx++) for (let dz = -rr; dz <= rr; dz++) { if (Math.abs(dx) + Math.abs(dz) > rr + 0) continue; if (w.get(x + dx, y + dy, z + dz) === B.AIR) w.set(x + dx, y + dy, z + dz, B.LEAVES); } }
  } else if (kind === 'tall') { // carvalho grande
    const h = 6; for (let i = 0; i < h; i++) { w.set(x, y + i, z, B.LOG); if (i < 2) { w.set(x + 1, y + i, z, B.LOG); } }
    for (let dy = h - 3; dy <= h + 2; dy++) { const rr = dy >= h + 1 ? 2 : 3; for (let dx = -rr; dx <= rr; dx++) for (let dz = -rr; dz <= rr; dz++) { if (dx * dx + dz * dz > rr * rr + 1) continue; if (w.get(x + dx, y + dy, z + dz) === B.AIR) w.set(x + dx, y + dy, z + dz, B.LEAVES); } }
  } else tree(w, x, y, z);
}

export function buildHub() {
  const w = new World([-30, 0, -30], [60, 48, 60]);
  const top = 20, PLAZA = 10.5;
  const portals = [
    { id: 'bedwars', label: 'Bedwars', x: -14, z: -11, color: '#ff5a5a', room: 'bedwars', icon: '🛏️' },
    { id: 'obby', label: 'Corrida Obby', x: -5, z: -11, color: '#4aa8ff', room: 'obby', icon: '🏃' },
    { id: 'stealpet', label: 'Steal a Pet', x: 4, z: -11, color: '#ff9ac8', room: 'stealpet', icon: '🐾' },
    { id: 'murder', label: 'Murder Mystery', x: 13, z: -11, color: '#b57aff', room: 'murder', icon: '🔪' },
    { id: 'skywars', label: 'Skywars', x: -9, z: 16, dir: 1, color: '#3fb0e0', room: 'skywars', icon: '☁️' },
    { id: 'oneblock', label: 'One Block', x: 9, z: 16, dir: 1, color: '#5ccf5c', room: 'oneblock', icon: '🟩' },
  ];
  const rimR = (x, z) => 22.5 + 2 * Math.sin(Math.atan2(z, x) * 3 + 1);
  const pond = { x: -14, z: 7, r: 4.3 };
  const inPond = (x, z) => Math.hypot(x - pond.x, z - pond.z) <= pond.r;
  const onRoad = (x, z) => Math.abs(x) <= 1 && z >= -9 && z <= 19;
  const flat = (x, z) => Math.hypot(x, z) <= 14 || (z >= -17 && z <= -4 && Math.abs(x) <= 19) || (z >= 10 && z <= 21 && Math.abs(x) <= 15) || (Math.abs(x) <= 3 && z >= -4 && z <= 19);
  const height = (x, z) => { if (flat(x, z)) return 0; const d = Math.hypot(x, z); const n = vnoise(x / 6, z / 6, 1) * 0.7 + vnoise(x / 3, z / 3, 2) * 0.3; return Math.round(Math.max(0, n * 4.4 - 1.3) * Math.min(1, (d - 14) / 4)); };
  const gh = new Map(); // altura do terreno por coluna (topo = y do primeiro ar acima)
  for (let x = -27; x <= 27; x++) for (let z = -27; z <= 27; z++) {
    const d = Math.hypot(x, z); if (d > rimR(x, z)) continue;
    const pondCell = inPond(x, z), h = pondCell ? -2 : height(x, z), ground = top + h;
    const beach = d > rimR(x, z) - 2.4 || Math.hypot(x - pond.x, z - pond.z) <= pond.r + 1.3;
    w.set(x, ground - 1, z, beach || pondCell ? B.SAND : B.GRASS);
    w.set(x, ground - 2, z, beach || pondCell ? B.SAND : B.DIRT); w.set(x, ground - 3, z, B.DIRT);
    const depth = Math.floor((1 - d / rimR(x, z)) * 17) + 2;
    for (let k = 0; k < depth; k++) w.set(x, ground - 4 - k, z, k % 5 === 4 && hf(x, z, k) < 0.5 ? B.COBBLE : B.STONE);
    if (pondCell) { w.set(x, top - 2, z, B.WATER); w.set(x, top - 1, z, B.WATER); }
    gh.set(`${x},${z}`, ground);
  }
  // praça com anel de tijolos, estradas e fonte
  for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) {
    const d = Math.hypot(x, z); if (d > PLAZA) continue;
    const ring = d > 9 || (d > 6.2 && d < 7);
    w.set(x, top - 1, z, ring ? B.STONE_BRICK : (hf(x, z, 4) < 0.5 ? B.COBBLE : B.STONE_BRICK));
  }
  for (let z = -9; z <= 19; z++) for (let x = -1; x <= 1; x++) if (Math.hypot(x, z) > PLAZA - 0.5) w.set(x, top - 1, z, B.PATH);
  for (let x = -14; x <= 14; x++) for (let z = -9; z <= -7; z++) if (Math.hypot(x, z) > PLAZA - 0.5) w.set(x, top - 1, z, B.PATH);
  for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) { // fonte
    const m = Math.max(Math.abs(x), Math.abs(z));
    if (m === 3) { w.set(x, top, z, B.STONE_BRICK); w.set(x, top - 1, z, B.STONE_BRICK); }
    else { w.set(x, top - 2, z, B.STONE_BRICK); w.set(x, top - 1, z, B.WATER); }
  }
  for (let y = top - 1; y <= top + 2; y++) w.set(0, y, 0, B.STONE_BRICK);
  [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([x, z]) => w.set(x, top - 1, z, B.STONE_BRICK));
  w.set(0, top + 3, 0, B.LAMP); [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([x, z]) => w.set(x, top + 2, z, B.WATER));
  // pedestais de luz: base de tijolo e lâmpada brilhante
  [[8, 5], [-8, 5], [8, -5], [-8, -5], [6, 13], [-6, 13], [4, 17], [-4, 17]].forEach(([x, z]) => { w.set(x, top, z, B.STONE_BRICK); w.set(x, top + 1, z, B.STONE_BRICK); w.set(x, top + 2, z, B.LAMP); });
  // arcos dos portais: pilares de tijolo com base de obsidiana, lintel com coroa dourada e piso colorido
  const ACCENT = { bedwars: B.WOOL_RED, obby: B.WOOL_BLUE, stealpet: B.WOOL_PURPLE, murder: B.WOOL_ORANGE, skywars: B.WOOL_BLUE, oneblock: B.WOOL_GREEN };
  portals.forEach((p) => {
    const open = !!p.room, acc = ACCENT[p.id] || B.STONE, stone = open ? B.BRICK : B.COBBLE, dark = open ? B.OBSIDIAN : B.STONE;
    const m = p.dir === 1 ? -1 : 1; // m = 1: fileira do norte (de frente para o sul); m = -1: fileira do sul (espelhada)
    const zs = [p.z - 3 * m, p.z - 2 * m];
    // piso: tijolo com borda e faixa da cor do modo
    for (let dx = -5; dx <= 5; dx++) for (let dz = -4; dz <= 3; dz++) {
      const x = p.x + dx, z = p.z + dz * m, edge = Math.abs(dx) === 5 || dz === -4 || dz === 3;
      w.set(x, top - 1, z, edge ? (open ? acc : B.COBBLE) : (Math.abs(dx) <= 1 && dz >= -1 ? acc : stone));
    }
    zs.forEach((z) => {
      [-3, -2, 2, 3].forEach((dx) => {
        for (let dy = 0; dy <= 5; dy++) w.set(p.x + dx, top + dy, z, dy === 0 ? dark : dy === 2 && open ? acc : stone);
        w.set(p.x + dx, top + 4, z, open ? B.GOLD : stone); // lanterna dourada
      });
      for (let dx = -3; dx <= 3; dx++) { w.set(p.x + dx, top + 5, z, dark); w.set(p.x + dx, top + 6, z, dark); }
      for (let dx = -2; dx <= 2; dx++) w.set(p.x + dx, top + 7, z, open ? acc : stone);
      w.set(p.x, top + 5, z, open ? B.DIAMOND : dark); w.set(p.x, top + 8, z, open ? B.GOLD : stone);
    });
  });
  // decoração: árvores variadas, arbustos, pedras, flores e mato
  const placed = [];
  const free = (x, z) => !flat(x, z) && !inPond(x, z) && !onRoad(x, z) && gh.has(`${x},${z}`) && Math.hypot(x, z) < rimR(x, z) - 3;
  const kinds = ['oak', 'tall', 'pine', 'oak', 'blossom', 'pine', 'tall'];
  let n = 0;
  for (let tries = 0; tries < 400 && n < 26; tries++) {
    const x = Math.floor((hf(tries, 1, 91) - 0.5) * 50), z = Math.floor((hf(tries, 2, 92) - 0.5) * 50);
    if (!free(x, z) || Math.hypot(x, z) < 15 || placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < 5.5)) continue;
    bigTree(w, kinds[n % kinds.length], x, gh.get(`${x},${z}`), z); placed.push([x, z]); n++;
  }
  for (let i = 0; i < 10; i++) { // arbustos
    const x = Math.floor((hf(i, 3, 93) - 0.5) * 46), z = Math.floor((hf(i, 4, 94) - 0.5) * 46);
    if (!free(x, z) || placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < 3)) continue;
    const y = gh.get(`${x},${z}`); [[0, 0], [1, 0], [0, 1]].forEach(([dx, dz]) => { if (w.get(x + dx, y, z + dz) === B.AIR) w.set(x + dx, y, z + dz, B.LEAVES); }); w.set(x, y + 1, z, B.LEAVES); placed.push([x, z]);
  }
  for (let i = 0; i < 8; i++) { // pedras
    const x = Math.floor((hf(i, 5, 95) - 0.5) * 46), z = Math.floor((hf(i, 6, 96) - 0.5) * 46);
    if (!free(x, z) || placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < 3)) continue;
    const y = gh.get(`${x},${z}`); w.set(x, y, z, B.COBBLE); w.set(x + 1, y, z, B.STONE); if (hf(i, 7, 97) < 0.6) w.set(x, y + 1, z, B.COBBLE); placed.push([x, z]);
  }
  for (let x = -27; x <= 27; x++) for (let z = -27; z <= 27; z++) { // flores e mato
    const key = `${x},${z}`; if (!gh.has(key) || inPond(x, z) || onRoad(x, z) || Math.hypot(x, z) <= PLAZA + 0.5) continue;
    const y = gh.get(key); if (w.get(x, y - 1, z) !== B.GRASS && w.get(x, y - 1, z) !== B.SAND) continue; if (w.get(x, y, z) !== B.AIR) continue;
    const r = hf(x, z, 31), nearPond = Math.hypot(x - pond.x, z - pond.z) <= pond.r + 2.2;
    if (w.get(x, y - 1, z) === B.GRASS) { if (r < 0.07) w.set(x, y, z, [B.FLOWER_RED, B.FLOWER_YELLOW, B.FLOWER_BLUE][Math.floor(hf(x, z, 32) * 3)]); else if (r < 0.2) w.set(x, y, z, B.TALL_GRASS); }
    else if (nearPond && r < 0.35) w.set(x, y, z, B.TALL_GRASS);
  }
  // canteiros de flores na praça e ao lado das lâmpadas
  [[7, 8], [-7, 8], [7, -2], [-7, -2]].forEach(([cx, cz], k) => { for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) { const x = cx + dx, z = cz + dz; if (Math.hypot(x, z) < 6) continue; w.set(x, top - 1, z, B.GRASS); if (w.get(x, top, z) === B.AIR) w.set(x, top, z, [B.FLOWER_RED, B.FLOWER_YELLOW, B.FLOWER_BLUE, B.FLOWER_RED][(dx + dz + k + 8) % 4]); } });
  // ilhotas flutuantes ao fundo
  [[-25, top + 6, -3, 3], [25, top + 9, 4, 3], [-21, top + 15, 15, 2], [22, top + 13, -14, 2], [0, top + 18, -24, 2]].forEach(([x, y, z, r], i) => {
    floatingIsland(w, x, z, y, r, { layers: 3 }); if (i % 2 === 0) tree(w, x, y, z); else { w.set(x, y, z, B.FLOWER_RED); w.set(x + 1, y, z, B.FLOWER_YELLOW); w.set(x - 1, y, z, B.TALL_GRASS); } });
  // moedas coletáveis (orbes) espalhadas: anel da praça, estrada, colinas e margem do lago
  const orbs = []; const addOrb = (x, z, v = 3) => { const y = gh.get(`${Math.floor(x)},${Math.floor(z)}`); if (y !== undefined && !orbs.some((o) => Math.hypot(o.x - x, o.z - z) < 2)) orbs.push({ x: Math.floor(x) + 0.5, y: y + 1.1, z: Math.floor(z) + 0.5, v }); };
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; addOrb(Math.cos(a) * 7, Math.sin(a) * 7, k % 4 === 0 ? 6 : 3); }
  [3, 7, 11, 15].forEach((z, i) => addOrb(i % 2 ? 2 : -2, z, 4));
  for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2 + 0.3; addOrb(pond.x + Math.cos(a) * (pond.r + 2.4), pond.z + Math.sin(a) * (pond.r + 2.4), 4); }
  for (let i = 0, n = 0; i < 400 && n < 12; i++) { const x = Math.floor((hf(i, 11, 71) - 0.5) * 48), z = Math.floor((hf(i, 12, 72) - 0.5) * 48), y = gh.get(`${x},${z}`); if (y !== undefined && y > top + 1 && !inPond(x, z) && Math.hypot(x, z) > 13) { const before = orbs.length; addOrb(x, z, n % 5 === 0 ? 25 : 5); if (orbs.length > before) n++; } }
  w.meta = { portals, spawn: { x: 0.5, y: top, z: 9.5 }, killY: 2, orbs };
  return w;
}

// ---------- OBBY ----------
// Percurso em 6 fases (Campina, Vulcão, Piscadas, Barras, Torre, Final) com plataformas fixas, móveis, verticais,
// que piscam, barras varredoras, trampolins e lava. Gerado por código; cliente e servidor calculam o mesmo.
export const OBBY_STAGES = ['Campina', 'Vulcão', 'Piscadas', 'Barras', 'Torre', 'Final'];
const pf = (cx, top, z0, w, d, block = B.STONE, extra = {}) => ({ x0: cx - Math.floor(w / 2), z0, w, d, top, block, ...extra });
function obbyCourse() {
  const P = [], M = [], lavaZones = [];
  const cols = [B.WOOL_BLUE, B.WOOL_RED, B.WOOL_YELLOW, B.WOOL_GREEN, B.WOOL_ORANGE, B.WOOL_PURPLE];
  let far = -3, top = 10, stageTop = [10];
  P.push(pf(0, 10, -3, 7, 7, B.GRASS, { cp: 0, stage: 0 }));
  const add = (cx, dTop, gap, w, d, block, extra = {}) => { top += dTop; const z0 = far - gap - d; const p = pf(cx, top, z0, w, d, block, extra); P.push(p); far = z0; return p; };
  const mover = (cx, dTop, gap, w, d, opt) => { top += dTop; const z0 = far - gap - d; M.push({ x: cx, z: z0 + d / 2, w, d, top, color: '#ff9d3c', ...opt }); far = z0; };
  const stageStart = () => ({ z1: far, minTop: top });
  const endStage = (st, i) => { lavaZones.push({ z0: far - 1, z1: st.z1 + 1, y: st.minTop - 3 }); void i; };
  let st;
  // 1. Campina: degraus de lã em ziguezague e uma trave
  [0, 2, -2, 1, -1, 2, -2, 0].forEach((x, i) => add(x, i % 3 === 2 ? 1 : 0, 2 + (i % 2), 3, 3, cols[i % 6]));
  add(0, 0, 2, 1, 9, B.PLANKS); add(0, 1, 2, 7, 7, B.CHECKPOINT, { cp: 1, stage: 1 });
  // 2. Vulcão: sobre a lava, degraus pequenos, plataforma móvel e trampolim
  st = stageStart();
  [0, -1, 1, 0].forEach((x, i) => add(x, i === 1 ? 1 : 0, 3, 2, 2, B.STONE_BRICK));
  mover(0, 0, 2, 3, 3, { axis: 'x', amp: 3, speed: 1.1 }); add(0, 0, 2, 3, 3, B.COBBLE);
  add(0, 0, 2, 3, 3, B.PAD); add(0, 2, 6, 3, 3, B.COBBLE);
  [1, -1, 0].forEach((x, i) => add(x, i === 0 ? 1 : 0, 3, 2, 2, B.STONE_BRICK));
  add(0, 0, 2, 7, 7, B.CHECKPOINT, { cp: 2, stage: 2 }); endStage(st);
  // 3. Piscadas: plataformas que somem e voltam
  st = stageStart();
  for (let i = 0; i < 6; i++) { top += i === 3 ? 1 : 0; const z0 = far - 2 - 3; M.push({ kind: 'blink', x: [0, 2, -2, 1, -1, 0][i], z: z0 + 1.5, w: 3, d: 3, top, color: '#5be7ff', period: 4, on: 2.8, phase: i * 1.1 }); far = z0; }
  add(0, 0, 2, 7, 7, B.CHECKPOINT, { cp: 3, stage: 3 }); endStage(st);
  // 4. Barras: ponte estreita com barras que varrem de lado a lado (pule por cima)
  st = stageStart();
  const bridge = add(0, 0, 2, 3, 30, B.PLANKS);
  [[0.7, 1.7, 0], [0.5, 2.1, 1.7], [0.3, 1.9, 3.3], [0.1, 2.4, 0.9]].forEach(([f, sp, ph]) => M.push({ x: 0, z: bridge.z0 + bridge.d * (0.12 + f * 0.8) - 0.5, w: 2.4, d: 1, h: 1.1, top: top + 1.1, axis: 'x', amp: 3.1, speed: sp, phase: ph, color: '#e0334a' }));
  add(0, 0, 2, 7, 7, B.CHECKPOINT, { cp: 4, stage: 4 }); endStage(st);
  // 5. Torre: elevadores e degraus de gelo subindo
  st = stageStart(); const base = top;
  M.push({ x: 0, z: far - 2 - 1.5, w: 3, d: 3, top: base + 3.5, axis: 'y', amp: 3.5, speed: 0.8, color: '#b9e8ff' }); far = far - 2 - 3;
  top = base + 7; add(0, 0, 2, 3, 3, B.ICE);
  [2, -2, 2, -2, 0].forEach((x, i) => add(x, 1, 2, 2, 2, B.ICE));
  M.push({ x: 0, z: far - 2 - 1.5, w: 3, d: 3, top: top + 3, axis: 'y', amp: 3, speed: 0.95, phase: 2, color: '#b9e8ff' }); far = far - 2 - 3; top += 6;
  add(0, 0, 2, 7, 7, B.CHECKPOINT, { cp: 5, stage: 5 }); endStage(st);
  // 6. Final: trave com barra, trampolim, piscadas e a chegada
  st = stageStart();
  const beam = add(0, 0, 2, 1, 11, B.PLANKS); M.push({ x: 0, z: beam.z0 + 5, w: 2.2, d: 1, h: 1.1, top: top + 1.1, axis: 'x', amp: 2.4, speed: 2.2, color: '#e0334a' });
  add(0, 0, 2, 3, 3, B.PAD); add(0, 2, 5, 3, 3, B.COBBLE);
  for (let i = 0; i < 4; i++) { const z0 = far - 3 - 2; M.push({ kind: 'blink', x: [1, -1, 1, 0][i], z: z0 + 1, w: 2, d: 2, top: top + (i === 1 ? 1 : 0), color: '#ff7ad6', period: 3.4, on: 2.3, phase: i * 0.9 }); far = z0; if (i === 1) top += 1; }
  add(0, 0, 2, 7, 7, B.FINISH, { finish: true }); endStage(st);
  return { P, M, lavaZones };
}
const COURSE = obbyCourse();
export const OBBY_PLATFORMS = COURSE.P;
export const OBBY_MOVING = COURSE.M;

export function buildObby() {
  const minZ = Math.min(...COURSE.P.map((p) => p.z0)) - 8;
  const w = new World([-20, 0, minZ], [40, 72, 16 - minZ]);
  COURSE.P.forEach((p) => {
    const thick = p.w >= 5 ? 2 : 1;
    for (let k = 0; k < thick; k++) w.fill(p.x0, p.top - 1 - k, p.z0, p.x0 + p.w - 1, p.top - 1 - k, p.z0 + p.d - 1, k === 0 ? p.block : (p.block === B.PAD ? B.STONE : B.STONE));
  });
  COURSE.lavaZones.forEach((l) => { for (let y = Math.max(1, l.y - 3); y <= l.y; y++) w.fill(-12, y, l.z0, 12, y, l.z1, B.LAVA); });
  const cps = OBBY_PLATFORMS.filter((p) => p.cp != null).map((p) => ({ cp: p.cp, stage: p.stage, x0: p.x0, x1: p.x0 + p.w, z0: p.z0, z1: p.z0 + p.d, top: p.top }));
  const f = OBBY_PLATFORMS.find((p) => p.finish);
  w.meta = {
    spawn: { x: 0.5, y: 10, z: 0.5 }, killY: -4, cps, moving: OBBY_MOVING,
    finish: { x0: f.x0, x1: f.x0 + f.w, z0: f.z0, z1: f.z0 + f.d, top: f.top },
    cpSpawn: cps.map((c) => ({ x: (c.x0 + c.x1) / 2, y: c.top, z: (c.z0 + c.z1) / 2 })),
  };
  return w;
}

// ---------- BEDWARS ----------
export const TEAMS = [
  { id: 'red', name: 'Vermelho', color: '#ff4d4d', wool: B.WOOL_RED, bed: B.BED_RED },
  { id: 'blue', name: 'Azul', color: '#4d8dff', wool: B.WOOL_BLUE, bed: B.BED_BLUE },
  { id: 'green', name: 'Verde', color: '#4ddc6a', wool: B.WOOL_GREEN, bed: B.BED_GREEN },
  { id: 'yellow', name: 'Amarelo', color: '#ffd84d', wool: B.WOOL_YELLOW, bed: B.BED_YELLOW },
];

export function buildBedwars() {
  const w = new World([-56, 0, -56], [112, 56, 112]);
  const top = 30, D = 34;
  const meta = { teams: [], diamondGens: [], emeraldGens: [], killY: 6, lobby: { x: 0.5, y: top + 1, z: 4.5 } };
  meta.spawn = meta.lobby;
  const lampPost = (x, z) => { w.set(x, top, z, B.STONE_BRICK); w.set(x, top + 1, z, B.LAMP); };

  // Ilha central grande: piso de tijolos, torres de diamante, altar de ouro e árvores
  floatingIsland(w, 0, 0, top, 11, { layers: 7, stone: B.STONE });
  for (let dx = -11; dx <= 11; dx++) for (let dz = -11; dz <= 11; dz++) { const d = Math.hypot(dx, dz); if (d <= 4.2 || (d > 7.6 && d < 8.6)) w.set(dx, top - 1, dz, B.STONE_BRICK); }
  [[-6, -6], [6, -6], [-6, 6], [6, 6]].forEach(([x, z]) => lampPost(x, z));
  // 4 ilhas de diamante nas diagonais: altar de pedra com cristal de diamante cercado de vidro e pilares de luz
  [[-24, -24], [24, -24], [-24, 24], [24, 24]].forEach(([ix, iz]) => {
    floatingIsland(w, ix, iz, top, 7, { layers: 7, stone: B.STONE });
    for (let dx = -7; dx <= 7; dx++) for (let dz = -7; dz <= 7; dz++) { const d = Math.hypot(dx, dz); if (d <= 3.6 || (d > 5.6 && d < 6.6)) w.set(ix + dx, top - 1, iz + dz, d <= 3.6 && d > 2.2 ? B.STONE_BRICK : d <= 2.2 ? B.COBBLE : B.PATH); }
    // altar 3x3 com diamante central elevado e vidro em volta
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) w.set(ix + dx, top, iz + dz, B.STONE_BRICK);
    w.set(ix, top + 1, iz, B.DIAMOND); w.set(ix, top + 2, iz, B.GLASS); w.set(ix, top + 3, iz, B.LAMP);
    [[-2, -2], [2, -2], [-2, 2], [2, 2]].forEach(([dx, dz]) => { w.set(ix + dx, top, iz + dz, B.STONE_BRICK); w.set(ix + dx, top + 1, iz + dz, B.DIAMOND); w.set(ix + dx, top + 2, iz + dz, B.LAMP); });
    [[-5, 0], [5, 0], [0, -5], [0, 5]].forEach(([dx, dz]) => { w.set(ix + dx, top, iz + dz, B.COBBLE); w.set(ix + dx, top + 1, iz + dz, B.FENCE); w.set(ix + dx, top + 2, iz + dz, B.LAMP); });
    tree(w, ix + (ix > 0 ? 4 : -4), top, iz + (iz > 0 ? -4 : 4));
    meta.diamondGens.push({ x: ix + 0.5, y: top + 1, z: iz + 0.5 });
  });
  // altar central de ESMERALDAS: base de pedra, bloco de esmeralda e cristais nos cantos
  w.fill(-2, top, -2, 2, top, 2, B.STONE_BRICK); w.fill(-1, top, -1, 1, top, 1, B.EMERALD); w.set(0, top + 1, 0, B.EMERALD); w.set(0, top + 2, 0, B.GLASS); w.set(0, top + 3, 0, B.LAMP);
  [[-2, -2], [2, -2], [-2, 2], [2, 2]].forEach(([x, z]) => { w.set(x, top + 1, z, B.EMERALD); w.set(x, top + 2, z, B.LAMP); });
  meta.emeraldGens = [{ x: 0.5, y: top + 1, z: 0.5 }];
  [[-3, -3], [3, -3], [-3, 3], [3, 3]].forEach(([x, z]) => lampPost(x, z));
  tree(w, -9, top, 1); tree(w, 9, top, -1); tree(w, 1, top, 9);

  const pos = [[0, D], [0, -D], [D, 0], [-D, 0]]; // vermelho, azul, verde, amarelo
  TEAMS.forEach((t, i) => {
    const [cx, cz] = pos[i];
    const ox = Math.sign(cx), oz = Math.sign(cz); // direção "para fora" do mapa
    // ilha do time: grama com acabamento de lã nas bordas
    for (let dx = -11; dx <= 11; dx++) for (let dz = -11; dz <= 11; dz++) {
      const d = Math.hypot(dx, dz); if (d > 11) continue;
      const trim = d > 9.9;
      w.set(cx + dx, top - 1, cz + dz, trim ? ((dx + dz) % 2 === 0 ? t.wool : B.WOOL_WHITE) : B.GRASS);
      w.set(cx + dx, top - 2, cz + dz, B.DIRT);
      w.set(cx + dx, top - 3, cz + dz, B.STONE);
      if (d < 9.2) w.set(cx + dx, top - 4, cz + dz, B.STONE);
      if (d < 7) w.set(cx + dx, top - 5, cz + dz, B.COBBLE);
      if (d < 4.5) w.set(cx + dx, top - 6, cz + dz, B.COBBLE);
    }
    // casa do time: quadrada (13x13) e CENTRADA no gerador, com a frente totalmente aberta (entrada larga de 7 blocos
    // sob uma viga), pilares de tronco, paredes de tábua com janelas e telhado em degraus. Gerador e lojas ficam dentro.
    // A casa e tudo do mapa são INQUEBRÁVEIS (só blocos postos por jogadores quebram). A CAMA fica FORA da casa, CENTRALIZADA
    // bem em frente da porta (no meio da ilha, no eixo da entrada), com a cabeceira virada para a casa e um anel de lã do time em
    // volta (esse escudo sim é quebrável).
    const shield = [];
    const pt = (o, p) => (oz !== 0 ? [cx + p, cz + oz * o] : [cx + ox * o, cz + p]); // o = para fora, p = lateral
    const put = (o, p, y, id) => { const [x, z] = pt(o, p); w.set(x, y, z, id); };
    const O0 = -6, O1 = 6, P0 = -6, P1 = 6, H = 5, EW = 3; // centrada em (0,0); EW = meia largura da entrada
    for (let o = O0; o <= O1; o++) for (let p = P0; p <= P1; p++) {
      const front = o === O0, back = o === O1, side = p === P0 || p === P1, corner = (front || back) && side, wall = front || back || side;
      const [fx, fz] = pt(o, p); if (Math.hypot(fx - cx, fz - cz) > 11.2) continue;
      const rug = Math.abs(p) <= 1 && !back; // passadeira da entrada até a cama
      const checker = !wall && !rug && (Math.abs(o) + Math.abs(p)) % 2 === 0 && Math.max(Math.abs(o), Math.abs(p)) <= 4; // xadrez de madeira no centro
      w.set(fx, top - 1, fz, rug ? t.wool : wall ? B.STONE_BRICK : checker ? B.FENCE : B.PLANKS);
      if (wall) {
        for (let y = top; y < top + H; y++) {
          if (front && Math.abs(p) <= EW) continue;
          const win = (y === top + 1 || y === top + 2) && ((side && Math.abs(o) % 3 === 1) || (back && Math.abs(p) % 3 === 1)) && !corner;
          put(o, p, y, corner ? B.LOG : win ? B.GLASS : B.PLANKS);
        }
      }
      if (front && Math.abs(p) <= EW) put(o, p, top + H - 1, B.LOG); // viga sobre a entrada
      put(o, p, top + H, wall ? B.WOOL_WHITE : t.wool); // beiral branco, centro na cor do time
      if (Math.abs(o) <= 4 && Math.abs(p) <= 4) put(o, p, top + H + 1, wall ? B.WOOL_WHITE : t.wool);
      if (Math.abs(o) <= 2 && Math.abs(p) <= 2) put(o, p, top + H + 2, t.wool);
    }
    // pilares de tronco ladeando a entrada
    [-(EW + 1), EW + 1].forEach((p) => { for (let y = top; y < top + H; y++) put(O0, p, y, B.LOG); });
    // lampiões e luminárias
    [[O0 + 1, P0 + 1], [O0 + 1, P1 - 1], [O1 - 1, P0 + 1], [O1 - 1, P1 - 1], [0, P0 + 1], [0, P1 - 1], [O1 - 1, 0]].forEach(([o, p]) => put(o, p, top + H - 1, B.LAMP));
    // ---- decoração interna ----
    const flowers = [B.FLOWER_RED, B.FLOWER_YELLOW, B.FLOWER_BLUE];
    // cantos do fundo: estantes de madeira com vaso de flor em cima
    [[O1 - 1, P0 + 1], [O1 - 1, P1 - 1]].forEach(([o, p], i) => { put(o, p, top, B.PLANKS); put(o, p, top + 1, B.PLANKS); put(o, p, top + 2, flowers[i]); });
    [[O1 - 1, P0 + 2], [O1 - 1, P1 - 2]].forEach(([o, p]) => { put(o, p, top, B.PLANKS); put(o, p, top + 1, t.wool); }); // baús/almofadas na cor do time
    // mesas laterais no meio da casa (mesa de madeira + cerca de pé + objeto em cima)
    [[-3, 1], [3, 1]].forEach(([o, sgn]) => [-1, 1].forEach((sd) => { const p = sd * 5; put(o, p, top, B.FENCE); put(o, p, top + 1, B.PLANKS); put(o, p + -sd, top + 1, B.PLANKS); put(o, p, top + 2, sd < 0 ? B.FLOWER_YELLOW : B.FLOWER_RED); }));
    // colunas de pedra com lâmpada flanqueando o gerador (pedestal)
    [-2, 2].forEach((p) => { put(2, p, top, B.STONE_BRICK); put(2, p, top + 1, B.STONE_BRICK); put(2, p, top + 2, B.LAMP); });
    // faixa de lã na cor do time contornando o piso interno e bandeiras nas paredes laterais
    [-4, 4].forEach((o) => [-5, 5].forEach((p) => { put(o, p, top + 2, t.wool); put(o, p, top + 3, t.wool); }));
    // ---- decoração externa ----
    // canteiros de flor e arbustos ladeando a entrada
    [-(EW + 2), EW + 2].forEach((p, i) => { for (let k = 0; k < 3; k++) { const [fx, fz] = pt(O0 - 1 - k, p); if (Math.hypot(fx - cx, fz - cz) > 10.2) continue; w.set(fx, top, fz, k === 1 ? B.LEAVES : flowers[(i + k) % 3]); } });
    // caminho de pedra em direção ao meio
    for (let o = O0 - 1; o >= O0 - 3; o--) for (let p = -1; p <= 1; p++) { const [fx, fz] = pt(o, p); if (Math.hypot(fx - cx, fz - cz) <= 10.4) w.set(fx, top - 1, fz, B.PATH); }
    // bandeirolas de lã nas laterais externas
    [-1, 1].forEach((sd) => { const p = sd * (P1 + 1); for (let y = top; y < top + 3; y++) { const [fx, fz] = pt(0, p); if (Math.hypot(fx - cx, fz - cz) <= 10.2) { w.set(fx, y, fz, y === top + 2 ? t.wool : B.FENCE); } } });
    // gerador de ferro e ouro no centro da casa
    [[-1, B.IRON], [0, B.IRON], [1, B.GOLD]].forEach(([p, id]) => { const [gx, gz] = pt(0, p); w.set(gx, top - 1, gz, id); });
    [[-8, -6], [-8, 6]].forEach(([o, p]) => { const [lx, lz] = pt(o, p); if (Math.hypot(lx - cx, lz - cz) < 10.4) lampPost(lx, lz); });
    // cama FORA da casa, CENTRALIZADA bem em frente da porta, no eixo da entrada: a cabeceira fica do lado da casa e o pé do lado do
    // centro do mapa. O = para fora; a frente da casa é O0 (negativo), então a cama fica em -8 (cabeceira) e -9 (pé).
    const BED_HEAD = O0 - 2, BED_FOOT = O0 - 3; // -8 e -9 (a ilha vai até ~10,4)
    { const [fx, fz] = pt(BED_FOOT, 0), [hx, hz] = pt(BED_HEAD, 0); w.set(fx, top, fz, t.bed); w.set(hx, top, hz, t.bed + (B.BED_RED_HEAD - B.BED_RED)); }
    // escudo de lã do time em volta da cama (laterais, atrás, entre a cama e a casa e por cima): é o que os inimigos precisam quebrar
    for (let o = BED_FOOT - 1; o <= BED_HEAD + 1; o++) for (let p = -1; p <= 1; p++) for (let y = top; y <= top + 1; y++) {
      const isBed = p === 0 && (o === BED_FOOT || o === BED_HEAD); if (isBed) continue; // a cama (e o espaço em cima dela) fica livre: dá para vê-la; o escudo é o anel de 2 camadas em volta
      const [sx, sz] = pt(o, p); if (Math.hypot(sx - cx, sz - cz) > 10.6) continue; // fica sobre a ilha
      w.set(sx, y, sz, t.wool); shield.push([sx, y, sz]);
    }
    const b1 = [...pt(BED_FOOT, 0)], b2 = [...pt(BED_HEAD, 0)]; b1.splice(1, 0, top); b2.splice(1, 0, top);
    // lojas: itens de um lado, melhorias do outro, com cerquinha e piso de madeira
    const px = oz !== 0 ? 1 : 0, pz = ox !== 0 ? 1 : 0;
    const shop = { x: cx + 0.5 + px * 3, y: top, z: cz + 0.5 + pz * 3 }, upg = { x: cx + 0.5 - px * 3, y: top, z: cz + 0.5 - pz * 3 };
    [shop, upg].forEach((n) => { const x = Math.floor(n.x), z = Math.floor(n.z); w.set(x, top - 1, z, B.PLANKS); [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dz]) => { if (dx * -ox + dz * -oz >= 0 && (x + dx !== cx || z + dz !== cz)) w.set(x + dx, top - 1, z + dz, B.PLANKS); }); });
    meta.teams.push({
      ...t, cx, cz,
      spawn: { x: cx + 0.5 - ox * 1, y: top, z: cz + 0.5 - oz * 1 },
      bed: [b1, b2], bedBlock: t.bed, shield,
      gen: { x: cx + 0.5, y: top, z: cz + 0.5 },
      shop, upg,
    });
  });
  w.meta = meta;
  return w;
}

// ---------- STEAL A PET ----------
export const PLOT_BLOCKS = [B.WOOL_RED, B.WOOL_BLUE, B.WOOL_GREEN, B.WOOL_YELLOW, B.WOOL_ORANGE, B.WOOL_PURPLE, B.WOOL_WHITE, B.OBSIDIAN];
export const PLOT_NAMES = ['Vermelha', 'Azul', 'Verde', 'Amarela', 'Laranja', 'Roxa', 'Branca', 'Sombria'];
export const PET_TOP = 10;
export function buildPetWorld() {
  // Planta (inspirada na observação do Meeland: uma estrada reta no meio, uma casa de cada lado a cada ~18 blocos, todas viradas
  // para ela, e uma porta em cada ponta): a ESTEIRA é uma reta ao longo do eixo Z, cortando a ilha ao meio. Os pets saem do
  // portal de ENTRADA (z negativo) e somem no portal de SAÍDA (z positivo). 4 casas à direita (x>0) e 4 à esquerda (x<0).
  const w = new World([-48, 0, -48], [96, 36, 96]);
  const top = PET_TOP; // a esteira ocupa x de -2 a +2
  floatingIsland(w, 0, 0, top, 42, { layers: 12 });
  const meta = { plots: [], eggs: [], killY: 2, top, spawn: { x: 6.5, y: top, z: 0.5 }, belt: { x: 0.5, z0: -36.5, z1: 37.5, halfW: 2 }, gates: [] };
  // praça comprida de pedra dos dois lados da esteira (|x| <= 10) e a esteira em si (|x| <= 2), com friso dourado nas bordas
  for (let x = -10; x <= 10; x++) for (let z = -40; z <= 40; z++) {
    if (Math.hypot(x, z) > 41.4) continue;
    const ax = Math.abs(x);
    w.set(x, top - 1, z, ax <= 2 ? B.STONE_BRICK : ax === 3 ? B.GOLD : ((x + z) % 2 === 0 ? B.COBBLE : B.STONE_BRICK));
  }
  // portais nas duas pontas: arco de obsidiana com luzes (o vórtice animado é desenhado no cliente)
  [[-39, B.WOOL_PURPLE], [39, B.WOOL_BLUE]].forEach(([gz, accent], k) => {
    for (let x = -4; x <= 4; x++) { w.set(x, top - 1, gz, B.OBSIDIAN); w.set(x, top - 1, gz - Math.sign(gz) * 1, B.OBSIDIAN); }
    [-4, 4].forEach((px) => { for (let y = 0; y < 7; y++) w.set(px, top + y, gz, y === 6 ? B.LAMP : B.OBSIDIAN); w.set(px, top, gz - Math.sign(gz), B.OBSIDIAN); });
    for (let x = -4; x <= 4; x++) { w.set(x, top + 6, gz, x === -4 || x === 4 ? B.LAMP : B.OBSIDIAN); w.set(x, top + 7, gz, accent); }
    for (let y = 1; y < 6; y++) { w.set(-4, top + y, gz, y % 2 ? B.OBSIDIAN : accent); w.set(4, top + y, gz, y % 2 ? B.OBSIDIAN : accent); }
    meta.gates.push({ kind: k === 0 ? 'in' : 'out', x: 0.5, z: gz + 0.5, y: top });
  });
  // casas: 4 de cada lado, todas com a abertura virada para a esteira
  const zsPlots = [-27, -9, 9, 27], centers = [...zsPlots.map((z) => [17, z]), ...zsPlots.map((z) => [-17, z])];
  centers.forEach(([cx, cz]) => { // caminho de pedra da esteira até a porta de cada casa
    for (let x = Math.abs(cx) - 7; x >= 3; x--) for (let k = -1; k <= 1; k++) w.set(Math.sign(cx) * x, top - 1, cz + k, B.PATH);
  });
  const xs = [-4, -2, 0, 2, 4], zs = [-4, 4, 0]; // as 2 primeiras fileiras (10 vagas) + fileira dourada do meio (5 vagas, abre no 1º renascimento)
  centers.forEach(([cx, cz], i) => {
    const fx = -Math.sign(cx), fz = 0; // lado voltado à esteira (aberto)
    for (let dx = -6; dx <= 6; dx++) for (let dz = -6; dz <= 6; dz++) {
      w.set(cx + dx, top - 1, cz + dz, B.PLANKS);
      const edge = Math.abs(dx) === 6 || Math.abs(dz) === 6;
      const open = dx === fx * 6 && Math.abs(dz) <= 1;
      if (edge && !open) w.set(cx + dx, top, cz + dz, PLOT_BLOCKS[i]);
    }
    const slots = [];
    zs.forEach((zz) => xs.forEach((xx) => { w.set(cx + xx, top - 1, cz + zz, zz === 0 ? B.GOLD : B.WOOL_WHITE); slots.push({ x: cx + xx + 0.5, y: top, z: cz + zz + 0.5 }); }));
    meta.plots.push({ i, cx, cz, fx, fz, block: PLOT_BLOCKS[i], name: PLOT_NAMES[i], slots, spawn: { x: cx + fx * 4.5 + 0.5, y: top, z: cz + fz * 4.5 + 0.5 } });
  });
  // bancas de ovos (11 biomas) ao longo da esteira, dos dois lados, entre as ruas das casas
  [-34, -23, -18, -13, -5, 0, 5, 13, 18, 23, 34].forEach((ez, k) => {
    const ex = k % 2 === 0 ? 6 : -6;
    w.set(ex, top, ez, B.STONE); w.set(ex, top - 1, ez, B.GOLD);
    meta.eggs.push({ biome: k, x: ex + 0.5, y: top + 1, z: ez + 0.5 });
  });
  // lampiões ao longo da esteira
  [-36, -30, -21, -15, -4, 4, 15, 21, 30, 36].forEach((lz) => [-5, 5].forEach((lx) => { w.set(lx, top, lz, B.STONE_BRICK); w.set(lx, top + 1, lz, B.LAMP); }));
  // ---- cenário: pilares e lampiões nas casas, flores, mato, árvores, lagoinhas e bancos ----
  centers.forEach(([cx, cz], i) => {
    [[-6, -6], [6, -6], [-6, 6], [6, 6]].forEach(([dx, dz]) => { for (let k = 0; k < 3; k++) w.set(cx + dx, top + k, cz + dz, k === 2 ? B.LOG : PLOT_BLOCKS[i]); w.set(cx + dx, top + 3, cz + dz, B.LAMP); });
    const pl = meta.plots[i];
    [-2, 2].forEach((o) => { const x = cx + pl.fx * 7, z = cz + o; w.set(x, top, z, B.STONE_BRICK); w.set(x, top + 1, z, B.LAMP); }); // postes na entrada
  });
  const nearPlot = (x, z, r) => centers.some(([cx, cz]) => Math.abs(x - cx) <= r && Math.abs(z - cz) <= r);
  for (let x = -40; x <= 40; x++) for (let z = -40; z <= 40; z++) {
    const d = Math.hypot(x, z); if (d > 40 || Math.abs(x) <= 11 || nearPlot(x, z, 8) || w.get(x, top - 1, z) !== B.GRASS || w.get(x, top, z) !== B.AIR) continue;
    const r = hf(x, z, 7);
    if (r < 0.012 && d < 37 && !nearPlot(x, z, 11)) { tree(w, x, top, z); continue; }
    if (r < 0.1) w.set(x, top, z, r < 0.05 ? B.TALL_GRASS : [B.FLOWER_RED, B.FLOWER_YELLOW, B.FLOWER_BLUE][Math.floor(hf(x, z, 9) * 3)]);
  }
  // lagoinhas decorativas com margem de areia (nas laterais, entre as casas)
  [[-34, 0], [34, 0], [-34, -36], [34, -36], [-34, 36], [34, 36]].forEach(([px, pz]) => { for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) { const d = Math.hypot(dx, dz), x = px + dx, z = pz + dz; if (d > 4.2 || Math.hypot(x, z) > 39 || nearPlot(x, z, 7)) continue; w.set(x, top, z, B.AIR); w.set(x, top - 1, z, d < 3.1 ? B.WATER : B.SAND); } });
  // bancos de madeira ao lado da esteira
  [-16, -3, 3, 16].forEach((bz) => [-8, 8].forEach((bx) => { w.set(bx, top, bz, B.PLANKS); w.set(bx, top + 1, bz, B.FENCE); }));
  w.meta = meta;
  return w;
}

// ---------- MURDER MYSTERY ----------
// Vila murada: praça com poço no centro, ruas em cruz e em anel, 8 casas mobiliadas, árvores e caixotes para se esconder.
export function buildMurder() {
  const w = new World([-30, 0, -30], [60, 28, 60]);
  const top = 10, R = 27;
  for (let dx = -R; dx <= R; dx++) for (let dz = -R; dz <= R; dz++) {
    const d = Math.hypot(dx, dz); if (d > R + 0.4) continue;
    const street = Math.abs(dx) <= 1 || Math.abs(dz) <= 1 || (d >= 15.2 && d <= 17.4), plaza = d <= 7.6;
    w.set(dx, top - 1, dz, plaza ? (d > 6.2 ? B.BRICK : B.COBBLE) : street ? B.PATH : B.GRASS);
    w.set(dx, top - 2, dz, B.DIRT); w.set(dx, top - 3, dz, B.STONE); if (d < R - 3) w.set(dx, top - 4, dz, B.STONE);
    if (d > R - 0.6) for (let k = 0; k < 4; k++) w.set(dx, top + k, dz, k === 3 ? B.COBBLE : B.STONE_BRICK); // muro da vila
  }
  // poço central
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) { w.set(dx, top, dz, Math.abs(dx) + Math.abs(dz) === 0 ? B.WATER : B.STONE_BRICK); }
  w.set(-1, top + 1, -1, B.FENCE); w.set(1, top + 1, -1, B.FENCE); w.set(-1, top + 1, 1, B.FENCE); w.set(1, top + 1, 1, B.FENCE); w.set(0, top + 3, 0, B.LAMP);
  [-1, 1].forEach((a) => [-1, 1].forEach((b) => { w.set(a, top + 2, b, B.FENCE); }));
  const spawns = [], coinSpots = [];
  // casas: 8 ao redor da praça, porta voltada ao centro
  const colors = [B.WOOL_RED, B.WOOL_BLUE, B.WOOL_GREEN, B.WOOL_YELLOW, B.WOOL_ORANGE, B.WOOL_PURPLE, B.WOOL_WHITE, B.WOOL_RED];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8, cx = Math.round(Math.cos(a) * 20), cz = Math.round(Math.sin(a) * 20);
    const fx = Math.abs(cx) >= Math.abs(cz) ? -Math.sign(cx) : 0, fz = fx === 0 ? -Math.sign(cz) : 0; // lado da porta (para o centro)
    for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
      const x = cx + dx, z = cz + dz, edge = Math.abs(dx) === 3 || Math.abs(dz) === 3, corner = Math.abs(dx) === 3 && Math.abs(dz) === 3;
      w.set(x, top - 1, z, B.PLANKS);
      if (edge) for (let k = 0; k < 4; k++) {
        const door = (fx !== 0 && dx === fx * 3 && Math.abs(dz) <= 1 && k < 3) || (fz !== 0 && dz === fz * 3 && Math.abs(dx) <= 1 && k < 3);
        const win = k === 1 && !corner && ((Math.abs(dx) === 3 && dz % 2 !== 0 && dx !== fx * 3) || (Math.abs(dz) === 3 && dx % 2 !== 0 && dz !== fz * 3));
        if (door) continue; w.set(x, top + k, z, corner ? B.LOG : win ? B.GLASS : B.PLANKS);
      }
      w.set(x, top + 4, z, edge ? B.WOOL_WHITE : colors[i]); if (Math.abs(dx) <= 2 && Math.abs(dz) <= 2) w.set(x, top + 5, z, colors[i]);
    }
    // mobília: cama no fundo, mesa, caixote e lampião
    const bx = cx - fx * 2 + (fz !== 0 ? 2 : 0), bz = cz - fz * 2 + (fx !== 0 ? 2 : 0);
    w.set(bx, top, bz, B.BED_RED + (i % 4)); w.set(cx + (fz !== 0 ? -2 : -fx * 0), top, cz + (fx !== 0 ? -2 : 0), B.PLANKS); w.set(cx, top, cz, B.FENCE); w.set(cx, top + 1, cz, B.PLANKS);
    w.set(cx + (fz !== 0 ? 2 : -fx * 2), top, cz + (fx !== 0 ? 2 : -fz * 2), B.PLANKS); w.set(cx + 1, top + 3, cz + 1, B.LAMP);
    coinSpots.push({ x: cx + 0.5, y: top + 0.1, z: cz + 0.5 }, { x: cx - fx * 2 + 0.5 + (fz !== 0 ? -2 : 0), y: top + 0.1, z: cz - fz * 2 + 0.5 + (fx !== 0 ? -2 : 0) });
    spawns.push({ x: cx + fx * 6 + 0.5, y: top, z: cz + fz * 6 + 0.5 }); // na rua em frente à porta
  }
  // caixotes e feno na praça e nas ruas (esconderijos), árvores e postes
  for (let i = 0; i < 26; i++) {
    const x = Math.floor((hf(i, 3, 41) - 0.5) * 50), z = Math.floor((hf(i, 4, 42) - 0.5) * 50), d = Math.hypot(x, z);
    if (d > R - 3 || d < 3 || w.get(x, top, z) !== B.AIR || w.get(x, top - 1, z) === B.PLANKS) continue;
    if (i % 3 === 0 && d > 9) { tree(w, x, top, z); continue; }
    w.set(x, top, z, B.PLANKS); if (i % 2 === 0) w.set(x, top + 1, z, B.PLANKS);
  }
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2, lx = Math.round(Math.cos(a) * 9), lz = Math.round(Math.sin(a) * 9); w.set(lx, top, lz, B.STONE_BRICK); w.set(lx, top + 1, lz, B.LAMP); }
  for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2 + 0.2; spawns.push({ x: Math.cos(a) * 12 + 0.5, y: top, z: Math.sin(a) * 12 + 0.5 }); }
  for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2 + 0.1, r = 12 + (k % 2) * 7; coinSpots.push({ x: Math.cos(a) * r + 0.5, y: top + 0.1, z: Math.sin(a) * r + 0.5 }); }
  w.meta = { top, killY: 2, spawn: { x: 0.5, y: top, z: 5.5 }, spawns: spawns.filter((p) => w.get(Math.floor(p.x), top, Math.floor(p.z)) === B.AIR), coinSpots: coinSpots.filter((p) => w.get(Math.floor(p.x), top, Math.floor(p.z)) === B.AIR) };
  return w;
}

// ---------- SKYWARS ----------
// 8 ilhas pequenas em anel (uma por jogador, com 2 baús) e uma ilha central com baús melhores. Vence o último vivo.
export function buildSkywars() {
  const w = new World([-50, 0, -50], [100, 60, 100]);
  const top = 30, spawns = [], chests = [], cols = [B.WOOL_RED, B.WOOL_BLUE, B.WOOL_GREEN, B.WOOL_YELLOW, B.WOOL_ORANGE, B.WOOL_PURPLE, B.WOOL_WHITE, B.WOOL_RED];
  const put = (x, y, z, id) => w.set(x, y, z, id);
  // ilha central
  floatingIsland(w, 0, 0, top, 9, { layers: 8, stone: B.STONE });
  for (let dx = -9; dx <= 9; dx++) for (let dz = -9; dz <= 9; dz++) { const d = Math.hypot(dx, dz); if (d <= 3.5) put(dx, top - 1, dz, B.STONE_BRICK); else if (d > 7.4 && d <= 8.4) put(dx, top - 1, dz, B.COBBLE); }
  [[-5, 0], [5, 0], [0, -5], [0, 5], [-3, -3], [3, 3]].forEach(([x, z], i) => { put(x, top, z, B.CHEST); chests.push({ x, y: top, z, tier: 2 }); if (i < 4) { put(x + (x ? Math.sign(x) : 1), top, z + (z ? Math.sign(z) : 0), B.LAMP); } });
  put(0, top, 0, B.GOLD); put(0, top + 1, 0, B.LAMP);
  // ilhas dos jogadores
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, cx = Math.round(Math.cos(a) * 32), cz = Math.round(Math.sin(a) * 32), wool = cols[k];
    floatingIsland(w, cx, cz, top, 5, { layers: 6, stone: B.STONE });
    for (let dx = -5; dx <= 5; dx++) for (let dz = -5; dz <= 5; dz++) { const d = Math.hypot(dx, dz); if (d <= 5 && d > 3.9) put(cx + dx, top - 1, cz + dz, (dx + dz) % 2 === 0 ? wool : B.WOOL_WHITE); }
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) put(cx + dx, top - 1, cz + dz, wool);
    tree(w, cx - Math.round(Math.cos(a) * 3.2), top, cz - Math.round(Math.sin(a) * 3.2));
    [[2, -2], [-2, 2]].forEach(([ox, oz]) => { const x = cx + ox, z = cz + oz; put(x, top, z, B.CHEST); put(x, top + 1, z, B.AIR); chests.push({ x, y: top, z, tier: 1 }); });
    spawns.push({ x: cx + 0.5, y: top, z: cz + 0.5 });
  }
  w.meta = { top, killY: 8, spawn: { x: 0.5, y: top + 1, z: 4.5 }, spawns, chests: chests.filter((c) => w.get(c.x, c.y, c.z) === B.CHEST) };
  return w;
}

// ---------- ONE BLOCK ----------
// Um único bloco no céu que se renova a cada quebra; as fases mudam o que ele dá. Expanda a ilha com os blocos coletados.
export function buildOneBlock() {
  const w = new World([-28, 0, -28], [56, 44, 56]);
  const top = 20;
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) { w.set(dx, top - 1, dz, B.GRASS); w.set(dx, top - 2, dz, B.DIRT); w.set(dx, top - 3, dz, B.STONE); }
  w.set(0, top, 0, B.GRASS);
  w.meta = { top, killY: 6, spawn: { x: 1.5, y: top, z: 1.5 }, block: { x: 0, y: top, z: 0 } };
  return w;
}

export const LEVELS = {
  hub: { id: 'hub', name: 'Hub', build: buildHub },
  obby: { id: 'obby', name: 'Corrida Obby', build: buildObby, timeLimit: 420 },
  bedwars: { id: 'bedwars', name: 'Bedwars', build: buildBedwars, timeLimit: 600 },
  stealpet: { id: 'stealpet', name: 'Steal a Pet', build: buildPetWorld },
  murder: { id: 'murder', name: 'Murder Mystery', build: buildMurder, timeLimit: 210 },
  skywars: { id: 'skywars', name: 'Skywars', build: buildSkywars, timeLimit: 600 },
  oneblock: { id: 'oneblock', name: 'One Block', build: buildOneBlock },
};

// Caixas móveis (plataformas que deslizam) no instante t.
export function getBoxes(meta, t) {
  return (meta.moving || []).map((b, i) => {
    const h = b.h || 1, ph = b.phase || 0, hw = b.w / 2, hd = b.d / 2;
    if (b.kind === 'blink') { // aparece por `on` segundos a cada `period`; avisa piscando no final
      const tt = (((t + ph) % b.period) + b.period) % b.period, on = tt < b.on;
      return { i, vx: 0, vz: 0, vy: 0, color: b.color, minX: b.x - hw, maxX: b.x + hw, minZ: b.z - hd, maxZ: b.z + hd, minY: b.top - 1, maxY: b.top, off: !on, warn: on && tt > b.on - 0.9 };
    }
    const o = Math.sin(t * b.speed + ph) * b.amp, v = Math.cos(t * b.speed + ph) * b.amp * b.speed;
    const cx = b.x + (b.axis === 'x' ? o : 0), cz = b.z + (b.axis === 'z' ? o : 0), oy = b.axis === 'y' ? o : 0;
    return {
      i, vx: b.axis === 'x' ? v : 0, vz: b.axis === 'z' ? v : 0, vy: b.axis === 'y' ? v : 0, color: b.color,
      minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd,
      minY: b.top - h + oy, maxY: b.top + oy,
    };
  });
}
