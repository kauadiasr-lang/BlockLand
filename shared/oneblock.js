// One Block: dados compartilhados entre servidor e cliente (fases, picaretas, chefes, céu de cada fase) e o gerador da ILHA que cresce.
// Tudo aqui é determinístico (nada de Math.random): o mesmo resultado no servidor, no cliente e nos testes.
import { B } from './blocks.js';

export const OB_TOP = 20;                       // altura do chão da ilha (o bloco mágico fica em (0, OB_TOP, 0))
export const OB_GOAL = 240;                     // quebras até o chefe final
export const OB_PHASES = [
  { name: 'Planície', until: 40, radius: 6, boss: { name: 'Guardião da Planície', hp: 14, block: B.LOG }, sky: { top: '#5aa8f0', horizon: '#cdeaff', fog: '#cdeaff' } },
  { name: 'Mina', until: 90, radius: 8, boss: { name: 'Golem da Mina', hp: 20, block: B.IRON }, sky: { top: '#6f7f93', horizon: '#b7c3cf', fog: '#a9b5c1' } },
  { name: 'Tesouros', until: 145, radius: 10, boss: { name: 'Dragão do Tesouro', hp: 26, block: B.GOLD }, sky: { top: '#d98a3d', horizon: '#ffe0a3', fog: '#f4cf8c' } },
  { name: 'Abismo', until: 195, radius: 12, boss: { name: 'Senhor do Abismo', hp: 32, block: B.OBSIDIAN }, sky: { top: '#1b1038', horizon: '#6a3ba8', fog: '#3b2266' } },
  { name: 'Final', until: 240, radius: 15, boss: { name: 'Rei do One Block', hp: 45, block: B.DIAMOND }, sky: { top: '#0e1f4a', horizon: '#7be3d3', fog: '#4aa8b8' } },
];
export const phaseIndexOf = (breaks) => { const i = OB_PHASES.findIndex((p) => breaks < p.until); return i < 0 ? OB_PHASES.length - 1 : i; };

// Picareta: `mult` = blocos por quebra e dano no chefe; `cd` = intervalo mínimo entre quebras (ms); `cost` = blocos para chegar a este nível.
export const PICKS = [
  { name: 'Madeira', cost: 0, mult: 1, cd: 300 },
  { name: 'Pedra', cost: 25, mult: 2, cd: 240 },
  { name: 'Ferro', cost: 60, mult: 3, cd: 190 },
  { name: 'Ouro', cost: 120, mult: 4, cd: 150 },
  { name: 'Diamante', cost: 220, mult: 6, cd: 115 },
];
export const FRENZY = { secs: 15, mult: 2, cdMul: 0.6 };
export const SPECIALS = { gold: { block: B.GOLD, name: 'BLOCO DOURADO', color: '#ffd24a', mult: 3 }, surprise: { block: B.CHEST, name: 'BLOCO SURPRESA', color: '#ff7ad9' }, frenzy: { block: B.LAMP, name: 'FRENESI!', color: '#6cf0ff' } };
export const BOSS_COLOR = '#ff3b50';

// ---------------- ilha ----------------
const hash = (x, z, s = 0) => (((x * 73856093) ^ (z * 19349663) ^ (s * 83492791)) >>> 0) / 4294967296;
const ring = (r) => { const out = []; for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) if (dx * dx + dz * dz <= r * r + 1) out.push([dx, dz]); return out; };

// Devolve a lista [x, y, z, id, ...] a ESCREVER no mundo para a fase `ph` ser a ilha atual (só em células vazias: nunca sobrescreve blocos postos por jogadores).
// A ilha é cumulativa: a fase 3 inclui o chão e o cenário das fases 0, 1 e 2 (chame growIsland para cada fase até a atual).
export function islandBlocks(world, ph) {
  const top = OB_TOP, out = [], seen = new Set();
  const put = (x, y, z, id) => { const k = `${x},${y},${z}`; if (seen.has(k) || !world.inBounds(x, y, z) || world.get(x, y, z) !== B.AIR) return; seen.add(k); out.push(x, y, z, id); };
  const r = OB_PHASES[ph].radius, r0 = ph === 0 ? 0 : OB_PHASES[ph - 1].radius;
  const mat = [
    { top: B.GRASS, mid: B.DIRT, deep: B.STONE },
    { top: B.STONE, mid: B.COBBLE, deep: B.STONE },
    { top: B.STONE_BRICK, mid: B.STONE_BRICK, deep: B.STONE },
    { top: B.OBSIDIAN, mid: B.OBSIDIAN, deep: B.STONE },
    { top: B.GOLD, mid: B.STONE_BRICK, deep: B.STONE },
  ][ph];
  // chão do anel novo (da borda da ilha anterior até o novo raio); o interior das fases anteriores já existe
  for (const [dx, dz] of ring(r)) {
    if (dx * dx + dz * dz <= r0 * r0 + 1 && ph > 0) continue;
    const h = hash(dx, dz, ph), edge = dx * dx + dz * dz > (r - 1.4) * (r - 1.4);
    let t = mat.top;
    if (ph === 1 && h < 0.18) t = B.COBBLE; if (ph === 2 && h < 0.2) t = B.PATH; if (ph === 4) t = (dx + dz) % 2 === 0 ? B.GOLD : B.DIAMOND; if (ph === 3 && h < 0.07) t = B.DIAMOND; if (ph === 3 && h > 0.93) t = B.EMERALD;
    if (ph === 1 && h > 0.9) t = B.IRON; if (ph === 2 && h > 0.92) t = B.GOLD; if (ph === 4 && edge) t = B.EMERALD;
    put(dx, top - 1, dz, t); put(dx, top - 2, dz, mat.mid); put(dx, top - 3, dz, mat.deep);
  }
  const spot = (min, max, n, salt) => { const pts = []; for (let k = 0; k < 400 && pts.length < n; k++) { const dx = Math.floor((hash(k, salt, 11) - 0.5) * 2 * max), dz = Math.floor((hash(salt, k, 17) - 0.5) * 2 * max), d = Math.hypot(dx, dz); if (d >= min && d <= max && pts.every(([x, z]) => Math.hypot(x - dx, z - dz) > 2.6)) pts.push([dx, dz]); } return pts; };
  const tree = (x, z, leaf, log) => { for (let y = 0; y < 4; y++) put(x, top + y, z, log); for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (let dy = 3; dy <= 4; dy++) if (Math.abs(dx) + Math.abs(dz) + (dy === 4 ? 1 : 0) <= 3 && !(dx === 0 && dz === 0 && dy < 4)) put(x + dx, top + dy, z + dz, leaf); put(x, top + 5, z, leaf); };
  const pillar = (x, z, h, body, cap) => { for (let y = 0; y < h; y++) put(x, top + y, z, body); put(x, top + h, z, cap); };
  if (ph === 0) { // Planície: árvores, flores e mato
    spot(4.4, 5.6, 4, 3).forEach(([x, z]) => tree(x, z, B.LEAVES, B.LOG));
    for (const [dx, dz] of ring(r)) { const d = Math.hypot(dx, dz), h = hash(dx, dz, 5); if (d > 2.4 && d < r - 0.6) { if (h < 0.12) put(dx, top, dz, [B.FLOWER_RED, B.FLOWER_YELLOW, B.FLOWER_BLUE][Math.floor(h * 100) % 3]); else if (h < 0.22) put(dx, top, dz, B.TALL_GRASS); } }
  } else if (ph === 1) { // Mina: montes de pedra com minério e postes de luz
    spot(6.3, 7.4, 5, 7).forEach(([x, z], i) => { put(x, top, z, i % 2 ? B.COBBLE : B.STONE); put(x, top + 1, z, i % 3 === 0 ? B.IRON : B.COBBLE); });
    [[0, -7], [0, 7]].forEach(([x, z]) => { pillar(x - 1, z, 3, B.LOG, B.PLANKS); pillar(x + 1, z, 3, B.LOG, B.PLANKS); put(x, top + 3, z, B.PLANKS); }); // entradas de mina
    [[5, 5], [-5, -5], [5, -5], [-5, 5]].forEach(([x, z]) => pillar(x, z, 2, B.STONE_BRICK, B.LAMP));
  } else if (ph === 2) { // Tesouros: pilares de ouro e vidro, árvores de flor, laguinha de gelo
    spot(7.4, 9.2, 4, 9).forEach(([x, z]) => tree(x, z, B.BLOSSOM, B.LOG));
    [[7, 0], [-7, 0], [0, 8], [0, -8]].forEach(([x, z], i) => pillar(x, z, 3, i % 2 ? B.GLASS : B.GOLD, B.LAMP));
    for (const [dx, dz] of ring(2)) put(dx + 5, top - 1, dz + 5, B.ICE);
    for (const [dx, dz] of ring(r)) { const d = Math.hypot(dx, dz), h = hash(dx, dz, 21); if (d > 6.5 && d < r - 0.8 && h < 0.1) put(dx, top, dz, h < 0.05 ? B.WOOL_PURPLE : B.WOOL_BLUE); }
  } else if (ph === 3) { // Abismo: arcos e pilares de obsidiana, luzes e minérios raros
    [[0, -9], [0, 9], [9, 0], [-9, 0]].forEach(([x, z], i) => { const alongX = i < 2; for (let y = 0; y < 5; y++) { put(x + (alongX ? -2 : 0), top + y, z + (alongX ? 0 : -2), B.OBSIDIAN); put(x + (alongX ? 2 : 0), top + y, z + (alongX ? 0 : 2), B.OBSIDIAN); } for (let k = -2; k <= 2; k++) put(x + (alongX ? k : 0), top + 5, z + (alongX ? 0 : k), k === 0 ? B.LAMP : B.OBSIDIAN); });
    [[6, 6], [-6, -6], [6, -6], [-6, 6]].forEach(([x, z], i) => pillar(x, z, 3, B.OBSIDIAN, i % 2 ? B.EMERALD : B.DIAMOND));
  } else { // Final: quatro torres de diamante e um feixe de luz
    [[10, 10], [-10, -10], [10, -10], [-10, 10]].forEach(([x, z]) => { for (let y = 0; y < 6; y++) put(x, top + y, z, y % 2 ? B.DIAMOND : B.EMERALD); put(x, top + 6, z, B.LAMP); });
    [[4, 0], [-4, 0], [0, 4], [0, -4]].forEach(([x, z]) => { put(x, top, z, B.GOLD); put(x, top + 1, z, B.LAMP); });
  }
  return out;
}
