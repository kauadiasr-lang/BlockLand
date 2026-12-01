import * as THREE from 'three';
import { VARIANTS } from '/shared/blocks.js';

// Atlas de texturas 32x32 em pixel art gerada por código: ruído periódico (sem emendas), cores por paleta,
// relevo/biséis, rachaduras, veios e variantes por bloco para quebrar a repetição.
export const TILE = 32, GRID = 12; // 144 tiles
const BASE = [
  'grass_top', 'dirt', 'grass_side', 'stone', 'planks', 'planks_dark', 'log_side', 'log_top', 'leaves', 'blossom', 'sand', 'cobble', 'stone_brick', 'brick', 'path_top', 'obsidian',
  'wool_white', 'wool_red', 'wool_blue', 'wool_green', 'wool_yellow', 'wool_orange', 'wool_purple',
  'gold', 'iron', 'diamond', 'emerald', 'lava', 'pad', 'pad_side', 'ice', 'chest_top', 'chest_side', 'bed_red', 'bed_blue', 'bed_green', 'bed_yellow', 'bed_red_side', 'bed_blue_side', 'bed_green_side', 'bed_yellow_side', 'bed_red_head', 'bed_blue_head', 'bed_green_head', 'bed_yellow_head',
  'checkpoint', 'finish', 'glass', 'lamp', 'flower_red', 'flower_yellow', 'flower_blue', 'tall_grass', 'tnt', 'tnt_top',
  // One Block (sobrevivência)
  'coal_ore', 'iron_ore', 'gold_ore', 'diamond_ore', 'crafting_top', 'crafting_side', 'furnace_top', 'furnace_side', 'furnace_side_lit', 'torch', 'farmland_top',
  'wheat_0', 'wheat_1', 'wheat_2', 'wheat_3', 'carrot_0', 'carrot_1', 'carrot_2', 'potato_0', 'potato_1', 'potato_2', 'sapling',
];
export const TEX_NAMES = [...BASE];
Object.entries(VARIANTS).forEach(([n, c]) => { for (let i = 1; i < c; i++) TEX_NAMES.push(`${n}_${i}`); });

// ---------- utilitários ----------
function mulberry(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const clamp = (v, a = 0, b = 255) => Math.max(a, Math.min(b, v));
const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const add = (c, k) => [c[0] + k, c[1] + k, c[2] + k];

// ruído de valor periódico (tileável): grade `cells` x `cells` com interpolação suave
function makeNoise(seed, cells) {
  const r = mulberry(seed), g = Array.from({ length: cells * cells }, () => r());
  const sm = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const fx = (x / TILE) * cells, fy = (y / TILE) * cells, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = sm(fx - x0), ty = sm(fy - y0);
    const at = (i, j) => g[(((j % cells) + cells) % cells) * cells + (((i % cells) + cells) % cells)];
    return at(x0, y0) * (1 - tx) * (1 - ty) + at(x0 + 1, y0) * tx * (1 - ty) + at(x0, y0 + 1) * (1 - tx) * ty + at(x0 + 1, y0 + 1) * tx * ty;
  };
}

class Tile {
  constructor(seed) { this.d = new Uint8ClampedArray(TILE * TILE * 4); this.r = mulberry(seed); this.seed = seed; }
  put(x, y, c, a = 255) { x = ((x % TILE) + TILE) % TILE; y = ((y % TILE) + TILE) % TILE; const i = (y * TILE + x) * 4; if (a < 255 && this.d[i + 3] === 255) { // sobre um pixel já opaco: MISTURA (rachaduras, brilhos), em vez de gravar o alpha e abrir um buraco no bloco
      const k = a / 255; this.d[i] = clamp(this.d[i] + (c[0] - this.d[i]) * k); this.d[i + 1] = clamp(this.d[i + 1] + (c[1] - this.d[i + 1]) * k); this.d[i + 2] = clamp(this.d[i + 2] + (c[2] - this.d[i + 2]) * k); return;
    }
    this.d[i] = clamp(c[0]); this.d[i + 1] = clamp(c[1]); this.d[i + 2] = clamp(c[2]); this.d[i + 3] = a; }
  get(x, y) { x = ((x % TILE) + TILE) % TILE; y = ((y % TILE) + TILE) % TILE; const i = (y * TILE + x) * 4; return [this.d[i], this.d[i + 1], this.d[i + 2], this.d[i + 3]]; }
  fill(fn) { for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) { const c = fn(x, y); if (c) this.put(x, y, c, c[3] ?? 255); } }
  rect(x, y, w, h, c, a = 255) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.put(x + i, y + j, c, a); }
  clear(x, y) { x = ((x % TILE) + TILE) % TILE; y = ((y % TILE) + TILE) % TILE; this.d[(y * TILE + x) * 4 + 3] = 0; }
  walk(x, y, steps, c, a = 255) { for (let i = 0; i < steps; i++) { this.put(x, y, c, a); const t = this.r(); if (t < 0.4) x += 1; else if (t < 0.7) x -= 1; y += 1; } }
  bevel(light, dark, w = 2) { for (let k = 0; k < w; k++) for (let i = k; i < TILE - k; i++) { this.put(i, k, mix(this.get(i, k), light, 0.55)); this.put(k, i, mix(this.get(k, i), light, 0.55)); this.put(i, TILE - 1 - k, mix(this.get(i, TILE - 1 - k), dark, 0.55)); this.put(TILE - 1 - k, i, mix(this.get(TILE - 1 - k, i), dark, 0.55)); } }
}

// ---------- pintores de cada textura ----------
const P = {
  grass_top(t, v) {
    const n1 = makeNoise(t.seed, 4), n2 = makeNoise(t.seed + 9, 8), lo = rgb('#3d8a33'), hi = rgb('#78d44f');
    t.fill((x, y) => mix(lo, hi, clamp(0.25 + n1(x, y) * 0.5 + n2(x, y) * 0.3, 0, 1)));
    for (let i = 0; i < 70; i++) { const x = Math.floor(t.r() * TILE), y = Math.floor(t.r() * TILE), c = t.r() < 0.5 ? rgb('#2f7a2c') : rgb('#9be66a'); t.put(x, y, c); t.put(x, y + 1, mul(c, 0.9)); if (t.r() < 0.5) t.put(x, y + 2, mul(c, 0.82)); }
    if (v === 2) for (let i = 0; i < 4; i++) t.put(Math.floor(t.r() * TILE), Math.floor(t.r() * TILE), rgb('#d9e86a'));
  },
  dirt(t, v) {
    const n1 = makeNoise(t.seed, 4), n2 = makeNoise(t.seed + 5, 8), lo = rgb('#6e4527'), hi = rgb('#a2714a');
    t.fill((x, y) => mix(lo, hi, clamp(n1(x, y) * 0.6 + n2(x, y) * 0.5 - 0.05, 0, 1)));
    for (let i = 0; i < 16; i++) { const x = Math.floor(t.r() * TILE), y = Math.floor(t.r() * TILE), c = t.r() < 0.5 ? rgb('#c29a72') : rgb('#4e2e18'); t.rect(x, y, 2, 2, c); t.put(x + 1, y + 1, mul(c, 0.8)); }
    for (let i = 0; i < 3; i++) t.walk(Math.floor(t.r() * TILE), Math.floor(t.r() * 20), 9, rgb('#5a3a22'), 160);
  },
  grass_side(t) {
    P.dirt(t, 0);
    const n = makeNoise(t.seed + 2, 8);
    for (let x = 0; x < TILE; x++) {
      const len = 7 + Math.floor(n(x, 0) * 4) + (t.r() < 0.3 ? 1 : 0);
      for (let y = 0; y < len; y++) { const k = y / len; t.put(x, y, mix(rgb('#6cc84a'), rgb('#3a8a30'), k * 0.8 + (t.r() - 0.5) * 0.15)); }
      t.put(x, len, rgb('#2f6e2a')); if (t.r() < 0.4) t.put(x, len + 1, rgb('#3a8a30'));
    }
  },
  stone(t, v) {
    const n1 = makeNoise(t.seed, 4), n2 = makeNoise(t.seed + 7, 8), lo = rgb('#6c6d76'), hi = rgb('#9a9ba4');
    t.fill((x, y) => mix(lo, hi, clamp(n1(x, y) * 0.55 + n2(x, y) * 0.5, 0, 1)));
    for (let i = 0; i < 26; i++) t.put(Math.floor(t.r() * TILE), Math.floor(t.r() * TILE), t.r() < 0.5 ? rgb('#b4b5be') : rgb('#585961'));
    for (let i = 0; i < 2 + v; i++) t.walk(Math.floor(t.r() * TILE), Math.floor(t.r() * 18), 12 + Math.floor(t.r() * 6), rgb('#4a4b52'), 200);
  },
  cobble(t, v) {
    const pts = Array.from({ length: 11 }, () => [t.r() * TILE, t.r() * TILE, 0.82 + t.r() * 0.3]);
    t.fill((x, y) => {
      let d1 = 1e9, d2 = 1e9, k = 0, kk = 1;
      for (const [px, py, l] of pts) for (const ox of [-TILE, 0, TILE]) for (const oy of [-TILE, 0, TILE]) { const d = Math.hypot(x - px - ox, y - py - oy); if (d < d1) { d2 = d1; d1 = d; kk = l; k = d; } else if (d < d2) d2 = d; }
      const edge = d2 - d1; const base = mul(rgb('#8d8e96'), kk); const lit = (x + y) % 5 === 0 ? 8 : 0;
      return edge < 1.7 ? rgb('#4a4a52') : add(base, lit + (edge < 3 ? -10 : 6) + (t.r() - 0.5) * 8);
    });
  },
  stone_brick(t) {
    t.fill((x, y) => { const row = Math.floor(y / 8), off = row % 2 ? 8 : 0, bx = (x + off) % 16, by = y % 8; const bi = Math.floor((x + off) / 16) + row * 3;
      if (by === 7 || bx === 15) return rgb('#4f5058'); const base = mul(rgb('#8d8e97'), 0.9 + ((bi * 37) % 10) / 55); return add(base, (by === 0 ? 14 : 0) + (bx === 0 ? 8 : 0) + (by === 6 || bx === 14 ? -12 : 0) + (t.r() - 0.5) * 8); });
  },
  brick(t) {
    t.fill((x, y) => { const row = Math.floor(y / 8), off = row % 2 ? 8 : 0, bx = (x + off) % 16, by = y % 8; const bi = Math.floor((x + off) / 16) + row * 5;
      if (by === 7 || bx === 15) return rgb('#cfc8bc'); const base = mul(rgb('#b9503c'), 0.86 + ((bi * 53) % 10) / 40); return add(base, (by === 0 ? 18 : 0) + (by === 6 ? -16 : 0) + (t.r() - 0.5) * 12); });
  },
  planks(t, v, dark = false) {
    // tábuas limpas: tom quase uniforme por tábua, uma junta escura e um brilho no topo; sem pregos nem veios pesados
    const pal = dark ? ['#7d5a36', '#765332', '#836139', '#7a5734'] : ['#c79a62', '#c0935b', '#cca169', '#c39760'];
    const seam = rgb(dark ? '#523820' : '#9a6f3e');
    for (let b = 0; b < 4; b++) {
      const base = rgb(pal[b]), y0 = b * 8, n = makeNoise(t.seed + b, 3);
      for (let y = 0; y < 8; y++) for (let x = 0; x < TILE; x++) {
        let c = mul(base, 0.97 + n(x * 1.5, y * 8) * 0.06);
        if (y === 0) c = add(c, 9); if (y === 6) c = add(c, -5); if (y === 7) c = seam;
        t.put(x, y0 + y, c);
      }
      const sx = (b * 13 + 6) % 30; t.rect(sx, y0, 1, 7, seam, 150); // junta vertical entre tábuas
      const gy = y0 + 2 + (b % 3); for (let k = 0; k < 9; k++) t.put((sx + 5 + k) % TILE, gy, mul(base, 0.93), 120); // um único veio suave
    }
  },
  planks_dark(t, v) { P.planks(t, v, true); },
  log_side(t) {
    const n = makeNoise(t.seed, 8), lo = rgb('#5d4024'), hi = rgb('#8f693c');
    t.fill((x, y) => { const g = 0.5 + 0.5 * Math.sin(x * 0.8 + n(x * 2, y * 0.5) * 3); return mix(lo, hi, clamp(g * 0.75 + 0.1, 0, 1)); });
    for (let i = 0; i < 4; i++) { const x = Math.floor(t.r() * TILE); for (let y = 0; y < TILE; y++) if (t.r() < 0.35) t.put(x, y, rgb('#4a3119'), 150); }
  },
  log_top(t) {
    t.fill((x, y) => { const d = Math.hypot(x - 15.5, y - 15.5), a = Math.atan2(y - 15.5, x - 15.5); if (d > 13.5) return mul(rgb('#5a3d20'), 0.9 + (t.r() - 0.5) * 0.2);
      const ring = 0.5 + 0.5 * Math.sin(d * 1.3 + Math.sin(a * 3) * 0.6); return mix(rgb('#a47a44'), rgb('#cfa468'), ring * 0.8 + (t.r() - 0.5) * 0.1); });
    for (let i = 0; i < 2; i++) { const a = t.r() * 6.28; for (let d = 2; d < 13; d++) t.put(Math.round(15.5 + Math.cos(a) * d), Math.round(15.5 + Math.sin(a) * d), rgb('#7a5530'), 190); }
  },
  leaves(t, v, pink = false) {
    const pal = (pink ? ['#d84a8a', '#ee6aa6', '#ff94c2', '#b83a74'] : ['#2f7d32', '#3f9a3a', '#5cbd4c', '#226b28']).map(rgb), bg = rgb(pink ? '#9a2a62' : '#1c5a22');
    t.fill(() => bg);
    for (let i = 0; i < 90; i++) { const x = Math.floor(t.r() * TILE), y = Math.floor(t.r() * TILE), c = pal[Math.floor(t.r() * 4)], s = t.r() < 0.5 ? 2 : 3;
      for (let a = -s; a <= s; a++) for (let b = -s; b <= s; b++) if (Math.abs(a) + Math.abs(b) <= s) t.put(x + a, y + b, add(c, (a + b < 0 ? 10 : -6))); }
    for (let i = 0; i < 20; i++) t.clear(Math.floor(t.r() * TILE), Math.floor(t.r() * TILE));
  },
  blossom(t, v) { P.leaves(t, v, true); },
  sand(t, v) {
    const n1 = makeNoise(t.seed, 4), n2 = makeNoise(t.seed + 3, 16), lo = rgb('#d6c184'), hi = rgb('#efe0aa');
    t.fill((x, y) => mix(lo, hi, clamp(n1(x, y) * 0.5 + n2(x, y) * 0.55, 0, 1)));
    for (let i = 0; i < 40; i++) t.put(Math.floor(t.r() * TILE), Math.floor(t.r() * TILE), t.r() < 0.5 ? rgb('#bba566') : rgb('#fbf0c8'));
    if (v === 1) for (let y = 4; y < TILE; y += 8) for (let x = 0; x < TILE; x++) t.put(x, y + Math.round(Math.sin(x * 0.4) * 1.5), rgb('#c8b476'), 150);
  },
  path_top(t) {
    const n1 = makeNoise(t.seed, 4), n2 = makeNoise(t.seed + 1, 8), lo = rgb('#9c7a4c'), hi = rgb('#c8a672');
    t.fill((x, y) => mix(lo, hi, clamp(n1(x, y) * 0.6 + n2(x, y) * 0.5 - 0.05, 0, 1)));
    for (let i = 0; i < 22; i++) { const x = Math.floor(t.r() * TILE), y = Math.floor(t.r() * TILE); t.rect(x, y, 2, 1, rgb('#e0c9a0')); t.put(x, y + 1, rgb('#7e5f38')); }
  },
  obsidian(t) {
    const n = makeNoise(t.seed, 4); t.fill((x, y) => mix(rgb('#0f0a1a'), rgb('#2a1a48'), n(x, y) * 0.8));
    for (let i = 0; i < 5; i++) t.walk(Math.floor(t.r() * TILE), Math.floor(t.r() * 16), 16, rgb('#7a3ad8'), 220);
    for (let i = 0; i < 20; i++) t.put(Math.floor(t.r() * TILE), Math.floor(t.r() * TILE), rgb('#a98af0'));
    for (let i = 0; i < 12; i++) t.put(i + 4, 18 - i, rgb('#ffffff'), 90);
  },
  wool(t, base) {
    const c = rgb(base), n = makeNoise(t.seed, 8);
    t.fill((x, y) => { const w = ((x >> 1) + (y >> 1)) % 2 ? 1.07 : 0.93; return mul(c, w * (0.95 + n(x, y) * 0.1)); });
    for (let i = 0; i < 70; i++) t.put(Math.floor(t.r() * TILE), Math.floor(t.r() * TILE), mul(c, 0.86 + t.r() * 0.3));
    t.bevel(add(c, 40), mul(c, 0.7), 1);
  },
  metal(t, light, dark, accent) {
    const l = rgb(light), d = rgb(dark);
    t.fill((x, y) => mix(l, d, (x + y) / (TILE * 2 - 2)));
    t.rect(5, 5, 22, 22, [0, 0, 0], 0);
    for (let y = 5; y < 27; y++) for (let x = 5; x < 27; x++) { const k = (x - 5 + y - 5) / 42; t.put(x, y, mix(mix(l, d, 0.15), mix(l, d, 0.75), k)); }
    t.bevel([255, 255, 255], mul(d, 0.5), 2);
    for (let i = 0; i < 20; i++) { t.put(8 + i, 26 - i, [255, 255, 255], 160); t.put(9 + i, 26 - i, [255, 255, 255], 90); }
    for (const [x, y] of [[3, 3], [27, 3], [3, 27], [27, 27]]) { t.rect(x, y, 2, 2, mul(d, 0.7)); t.put(x, y, rgb(accent)); }
    t.rect(13, 13, 6, 6, mix(l, [255, 255, 255], 0.3), 120);
  },
  // Cama: 3 telas. "head" = cabeceira vista de cima (travesseiro + cabeceira de madeira), "foot" = pé (cobertor + pé de madeira),
  // "side" = laterais (só a parte de baixo da textura aparece, pois a cama é baixa: cobertor caído e armação de madeira).
  // Desenhadas com a cabeceira para CIMA e giradas depois (ver paint()), pois cada cor de time tem a cama virada para um lado.
  bed(t, color, kind) {
    const c = rgb(color), n = makeNoise(t.seed, 8), wood = rgb('#8a5a2b'), woodDark = rgb('#5e3b1a'), sheet = rgb('#f3efe6');
    const blanket = (x, y) => { const q = (((x + y) % 8) + 8) % 8, r = (((x - y) % 8) + 8) % 8; return mul(c, 0.93 + n(x, y) * 0.1 + (q === 0 || r === 0 ? 0.09 : 0)); }; // acolchoado em losangos
    if (kind === 'side') {
      t.fill((x, y) => { if (y < 14) return mul(c, 0.9); if (y < 16) return mul(sheet, 0.95); if (y < 26) return mul(c, 0.82 + n(x, y) * 0.12 - (y > 22 ? 0.08 : 0)); return mul(wood, 0.88 + n(x, y) * 0.2); });
      t.rect(0, 26, TILE, 1, woodDark); t.rect(0, 31, TILE, 1, woodDark); for (let x = 0; x < TILE; x += 8) t.rect(x, 27, 1, 4, woodDark); // tábuas
      t.rect(0, 16, TILE, 1, mul(c, 0.62));
      return;
    }
    // base de cima: bordas de lençol branco nas laterais, cobertor no meio
    t.fill((x, y) => (x < 2 || x > TILE - 3 ? mul(sheet, 0.96 + n(x, y) * 0.06) : blanket(x, y)));
    if (kind === 'head') {
      t.fill((x, y) => { const pillow = y >= 4 && y <= 14 && x >= 3 && x <= TILE - 4; if (y < 4) return mul(wood, 0.85 + n(x, y) * 0.25) ; if (pillow) { const edge = y === 4 || y === 14 || x === 3 || x === TILE - 4; const k = 0.97 + n(x, y) * 0.06 - (edge ? 0.12 : 0) - (y > 11 ? 0.04 : 0); return mul(sheet, k); } return t.get(x, y).slice(0, 3); });
      t.rect(0, 3, TILE, 1, woodDark); // base da cabeceira
      t.rect(4, 15, TILE - 8, 1, mul(c, 0.6)); // dobra do cobertor sob o travesseiro
    } else { // pé: pé da cama de madeira na ponta de baixo
      t.fill((x, y) => (y >= TILE - 4 ? mul(wood, 0.85 + n(x, y) * 0.25) : t.get(x, y).slice(0, 3)));
      t.rect(0, TILE - 5, TILE, 1, woodDark); t.rect(0, 5, TILE, 1, mul(c, 0.68)); // dobra do cobertor perto da cabeceira
    }
    t.bevel(mul(sheet, 1.0), mul(c, 0.55), 1);
  },
  checkpoint(t) {
    t.fill((x, y) => mix(rgb('#35b857'), rgb('#7be09a'), makeNoise(t.seed, 4)(x, y) * 0.5));
    t.rect(6, 6, 20, 20, rgb('#b8ffcc')); t.rect(9, 9, 14, 14, rgb('#e8fff0')); t.rect(14, 5, 4, 22, rgb('#3cc861')); t.rect(5, 14, 22, 4, rgb('#3cc861'));
    t.bevel([255, 255, 255], rgb('#1f7a38'), 2);
  },
  finish(t) {
    t.fill((x, y) => (((x >> 3) + (y >> 3)) % 2 ? rgb('#ffd23f') : rgb('#fffdf0')));
    t.bevel([255, 255, 255], rgb('#a07010'), 2);
  },
  glass(t) {
    t.fill(() => [0, 0, 0, 0]); for (let i = 0; i < TILE; i++) for (let k = 0; k < 2; k++) { t.put(i, k, rgb('#d8f2ff')); t.put(k, i, rgb('#d8f2ff')); t.put(i, TILE - 1 - k, rgb('#9cc8e4')); t.put(TILE - 1 - k, i, rgb('#9cc8e4')); }
    for (let i = 0; i < 10; i++) { t.put(5 + i, 12 - i + 8, [255, 255, 255]); t.put(6 + i, 12 - i + 8, [255, 255, 255]); }
  },
  lamp(t) {
    const pts = Array.from({ length: 9 }, () => [t.r() * TILE, t.r() * TILE]);
    t.fill((x, y) => { let d1 = 1e9, d2 = 1e9, w = 0; pts.forEach(([px, py], i) => { for (const ox of [-TILE, 0, TILE]) for (const oy of [-TILE, 0, TILE]) { const d = Math.hypot(x - px - ox, y - py - oy); if (d < d1) { d2 = d1; d1 = d; w = i; } else if (d < d2) d2 = d; } });
      const e = d2 - d1; return e < 1.6 ? rgb('#d9861c') : mix(rgb('#ffe27a'), rgb('#fff6c8'), ((w * 37) % 10) / 12 + (1 - d1 / 12) * 0.3); });
  },
  flower(t, petal, center) {
    t.fill(() => [0, 0, 0, 0]); const pc = rgb(petal), st = rgb('#3d8a33');
    for (let y = 14; y < 32; y++) { const x = 15 + Math.round(Math.sin(y * 0.3) * 1); t.put(x, y, st); t.put(x + 1, y, mul(st, 0.8)); }
    [[10, 24, -1], [20, 21, 1]].forEach(([x, y, s]) => { for (let i = 0; i < 6; i++) { t.put(x + i * s * -0.0 + (s > 0 ? i : -i) * 0 + (s < 0 ? i : -i) + 5, y - Math.floor(i / 2), rgb('#4aa83a')); t.put(x + (s < 0 ? i : -i) + 5, y - Math.floor(i / 2) + 1, rgb('#3a8a30')); } });
    for (let a = 0; a < 6; a++) { const cx = 16 + Math.cos(a * 1.047) * 5, cy = 10 + Math.sin(a * 1.047) * 5; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (i * i + j * j <= 5) t.put(Math.round(cx + i), Math.round(cy + j), add(pc, (a % 2 ? -14 : 8))); }
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (i * i + j * j <= 5) t.put(16 + i, 10 + j, rgb(center));
  },
  tnt(t) {
    t.fill((x, y) => mix(rgb('#d23a2e'), rgb('#ea5a3a'), makeNoise(t.seed, 4)(x, y) * 0.5));
    for (let x = 0; x < TILE; x += 6) t.rect(x, 0, 1, TILE, rgb('#8a1d18'), 140);
    t.rect(0, 11, TILE, 10, rgb('#f1ece0')); t.rect(0, 11, TILE, 1, rgb('#bdb6a4')); t.rect(0, 20, TILE, 1, rgb('#bdb6a4'));
    const L = { T: [[0,0],[1,0],[2,0],[1,1],[1,2],[1,3],[1,4]], N: [[0,0],[0,1],[0,2],[0,3],[0,4],[1,1],[2,2],[3,3],[4,0],[4,1],[4,2],[4,3],[4,4]] };
    const put = (ox, pts, w) => pts.forEach(([a, b]) => t.rect(ox + a * 2 - (w || 0), 12 + b * 1.6 | 0, 2, 2, rgb('#2a1a18')));
    put(5, L.T); put(13, L.N.map(([a, b]) => [a * 0.6, b])); put(23, L.T);
    t.bevel(add(rgb('#ff8a6a'), 0), rgb('#6e1510'), 1);
  },
  chest_top(t) {
    t.fill((x, y) => mix(rgb('#a8742f'), rgb('#c48a3c'), makeNoise(t.seed, 4)(x, y) * 0.6));
    for (let k = 0; k < 4; k++) t.rect(0, k * 8 + 7, TILE, 1, rgb('#5a3a14'));
    t.rect(0, 0, TILE, 2, rgb('#3a2410')); t.rect(0, TILE - 2, TILE, 2, rgb('#3a2410')); t.rect(0, 0, 2, TILE, rgb('#3a2410')); t.rect(TILE - 2, 0, 2, TILE, rgb('#3a2410'));
  },
  chest_side(t) {
    t.fill((x, y) => mix(rgb('#9a6a2a'), rgb('#bd8638'), makeNoise(t.seed, 4)(x, y) * 0.6));
    for (let k = 0; k < 4; k++) t.rect(0, k * 8 + 7, TILE, 1, rgb('#5a3a14'));
    t.rect(0, 0, TILE, 3, rgb('#3a2410')); t.rect(0, TILE - 3, TILE, 3, rgb('#3a2410')); t.rect(0, 0, 2, TILE, rgb('#3a2410')); t.rect(TILE - 2, 0, 2, TILE, rgb('#3a2410'));
    t.rect(0, 12, TILE, 2, rgb('#3a2410')); t.rect(13, 10, 6, 8, rgb('#ffd23f')); t.rect(13, 10, 6, 1, rgb('#fff6b0')); t.rect(15, 13, 2, 3, rgb('#3a2410'));
  },
  lava(t) {
    const n1 = makeNoise(t.seed, 4), n2 = makeNoise(t.seed + 7, 8), a = rgb('#c21d0a'), b = rgb('#ff8a1c'), c = rgb('#ffe27a');
    t.fill((x, y) => { const v = n1(x, y) * 0.65 + n2(x, y) * 0.5; return v > 0.78 ? mix(b, c, clamp((v - 0.78) * 4, 0, 1)) : mix(a, b, clamp(v * 1.1, 0, 1)); });
    for (let i = 0; i < 18; i++) { const x = Math.floor(t.r() * TILE), y = Math.floor(t.r() * TILE); t.rect(x, y, 2, 2, rgb('#3a0d06'), 200); }
  },
  pad(t) {
    t.fill(() => rgb('#2b3a5e')); t.bevel(rgb('#5a7ac0'), rgb('#141c33'), 2);
    for (let k = 0; k < 3; k++) { const y0 = 20 - k * 7; for (let i = 0; i < 12; i++) { const w = 12 - i; t.rect(16 - w, y0 + (i < 6 ? i : 12 - i) - 8 + 4, 2, 2, rgb('#7ff0ff')); t.rect(16 + w - 2, y0 + (i < 6 ? i : 12 - i) - 8 + 4, 2, 2, rgb('#7ff0ff')); } }
  },
  pad_side(t) { t.fill((x, y) => mix(rgb('#1b2540'), rgb('#2b3a5e'), y / TILE)); t.rect(0, 0, TILE, 4, rgb('#7ff0ff')); t.rect(0, 5, TILE, 1, rgb('#29a8c4')); t.bevel(rgb('#5a7ac0'), rgb('#0b1020'), 1); },
  ice(t) {
    const n1 = makeNoise(t.seed, 4), n2 = makeNoise(t.seed + 3, 8);
    t.fill((x, y) => mix(rgb('#9fd8f5'), rgb('#e6f8ff'), clamp(n1(x, y) * 0.7 + n2(x, y) * 0.4, 0, 1)));
    for (let i = 0; i < 4; i++) t.walk(Math.floor(t.r() * TILE), Math.floor(t.r() * 14), 12, rgb('#ffffff'), 190);
    t.bevel(rgb('#ffffff'), rgb('#6aa6c8'), 1);
  },
  tnt_top(t) {
    t.fill((x, y) => mix(rgb('#c43a2e'), rgb('#dc5a3a'), makeNoise(t.seed, 4)(x, y) * 0.5));
    t.rect(13, 13, 6, 6, rgb('#2a1a18')); t.rect(15, 2, 2, 11, rgb('#6a5a3a')); t.rect(14, 1, 4, 2, rgb('#ffd23f'));
    t.bevel(rgb('#ff9a7a'), rgb('#6e1510'), 1);
  },
  tall_grass(t) {
    t.fill(() => [0, 0, 0, 0]);
    for (let b = 0; b < 9; b++) { const x0 = 3 + b * 3 + Math.floor(t.r() * 2), h = 14 + Math.floor(t.r() * 14), lean = (t.r() - 0.5) * 0.35, c = mix(rgb('#2f7a2c'), rgb('#7ad44f'), t.r());
      for (let y = 0; y < h; y++) { const x = Math.round(x0 + lean * y); t.put(x, 31 - y, mul(c, 0.8 + (y / h) * 0.4)); if (y < h - 3) t.put(x + 1, 31 - y, mul(c, 0.7 + (y / h) * 0.3)); } }
  },
};

// ---------- One Block (sobrevivência): minérios, bancada, fornalha, tocha, terra arada, plantações e muda ----------
const oreTile = (t, main, hi) => {
  P.stone(t, 0); const mc = rgb(main), hc = rgb(hi);
  for (let k = 0; k < 8; k++) { const cx = 3 + Math.floor(t.r() * 26), cy = 3 + Math.floor(t.r() * 26); for (let i = 0; i < 6; i++) { const x = cx + Math.floor((t.r() - 0.5) * 5), y = cy + Math.floor((t.r() - 0.5) * 5); t.put(x, y, mc); t.put(x + 1, y, mul(mc, 0.82)); t.put(x, y + 1, mul(mc, 0.7)); if (t.r() < 0.45) t.put(x - 1, y - 1, hc); } }
};
const cropTile = (t, kind, stage) => {
  t.fill(() => [0, 0, 0, 0]);
  const heights = kind === 'wheat' ? [6, 12, 19, 26] : [5, 11, 17], h = heights[stage], n = kind === 'wheat' ? 8 : 5;
  const greens = ['#4fa83a', '#5db83e', '#86b83a', '#d4b441'], g0 = rgb(kind === 'wheat' ? greens[stage] : ['#4fa83a', '#5db83e', '#3f9a36'][stage]);
  for (let b = 0; b < n; b++) {
    const x0 = kind === 'wheat' ? 3 + b * 3.4 : 4 + b * 5.4 + (b % 2) * 1.5, lean = (t.r() - 0.5) * (kind === 'wheat' ? 0.3 : 0.9), hh = h - (b % 3) * (kind === 'wheat' ? 2 : 1.5);
    for (let y = 0; y < hh; y++) { const x = Math.round(x0 + lean * y), c = mul(g0, 0.78 + (y / hh) * 0.4); t.put(x, 31 - y, c); if (kind !== 'wheat' && y > hh * 0.4) { t.put(x - 1, 31 - y, mul(c, 0.9)); t.put(x + 1, 31 - y, mul(c, 0.8)); } }
    if (kind === 'wheat' && stage >= 2) { const x = Math.round(x0 + lean * hh), c = rgb(stage === 3 ? '#e8c74c' : '#a9bf45'); for (let k = 0; k < 5; k++) { t.put(x, 31 - hh - k, mul(c, 0.9 + (k % 2) * 0.12)); t.put(x + 1, 31 - hh - k + 1, mul(c, 0.8)); } }
  }
  if (kind === 'carrot' && stage === 2) for (let b = 0; b < 3; b++) { const x = 8 + b * 8; t.rect(x, 28, 3, 2, rgb('#f08a1c')); t.rect(x + 1, 30, 1, 2, rgb('#e0701a')); }
  if (kind === 'potato' && stage === 2) for (let b = 0; b < 4; b++) { const x = 5 + b * 6 + (b % 2) * 2, y = 13 + (b % 3) * 3; t.rect(x, y, 2, 2, rgb('#f4f1d8')); t.put(x + 1, y + 1, rgb('#f2c23a')); }
};
Object.assign(P, {
  coal_ore(t) { oreTile(t, '#2a2a30', '#5a5a64'); },
  iron_ore(t) { oreTile(t, '#d8b496', '#f6dcc4'); },
  gold_ore(t) { oreTile(t, '#ffd23f', '#fff2a0'); },
  diamond_ore(t) { oreTile(t, '#46dde0', '#d8ffff'); },
  crafting_top(t) {
    P.planks(t, 0, false); const dk = rgb('#5a3a1c'), lt = rgb('#e0b684');
    t.rect(4, 4, 24, 24, dk); t.rect(6, 6, 20, 20, lt); for (const k of [12, 19]) { t.rect(k, 6, 2, 20, dk); t.rect(6, k, 20, 2, dk); }
    for (let i = 0; i < 40; i++) t.put(6 + Math.floor(t.r() * 20), 6 + Math.floor(t.r() * 20), mul(lt, 0.92 + t.r() * 0.1));
  },
  crafting_side(t) {
    P.planks(t, 0, false); const dk = rgb('#4a2e14'); t.rect(0, 0, TILE, 4, dk); t.rect(0, TILE - 3, TILE, 3, rgb('#7a5430'));
    t.rect(4, 10, 12, 5, rgb('#c9ced8')); for (let i = 0; i < 6; i++) t.put(4 + i * 2, 15, rgb('#9aa0ae')); t.rect(15, 9, 5, 7, rgb('#8a5a2a')); t.rect(15, 9, 5, 1, rgb('#a8763a')); // serra
    t.rect(23, 8, 3, 17, rgb('#7a4f24')); t.rect(19, 8, 11, 5, rgb('#8a909c')); t.rect(19, 8, 11, 1, rgb('#c9ced8')); // martelo
    t.rect(5, 19, 10, 3, rgb('#7a4f24')); t.rect(5, 17, 4, 7, rgb('#8a909c')); // machadinha
  },
  furnace_top(t) { P.cobble(t, 0); t.rect(7, 7, 18, 18, rgb('#4c4d55')); t.rect(9, 9, 14, 14, rgb('#2a2a30')); t.rect(9, 9, 14, 1, rgb('#17171b')); },
  furnace_side(t, lit) {
    P.cobble(t, 0); t.rect(7, 11, 18, 15, rgb('#17171b')); t.rect(7, 11, 18, 1, rgb('#3a3a42')); t.rect(7, 25, 18, 1, rgb('#5a5b64'));
    for (let k = 0; k < 3; k++) t.rect(8, 14 + k * 4, 16, 1, rgb('#3a3a42'));
    t.rect(10, 5, 12, 3, rgb('#2a2a30')); for (let i = 0; i < 4; i++) t.rect(11 + i * 3, 5, 1, 3, rgb('#17171b'));
    if (lit) { t.rect(9, 17, 14, 8, rgb('#d9561a')); t.rect(10, 19, 12, 6, rgb('#ff8a1c')); t.rect(12, 21, 8, 4, rgb('#ffd24a')); t.rect(14, 23, 4, 2, rgb('#fff6c0')); for (let i = 0; i < 6; i++) t.put(10 + Math.floor(t.r() * 12), 16 + Math.floor(t.r() * 3), rgb('#ff6a1a')); }
  },
  furnace_side_lit(t) { P.furnace_side(t, true); },
  torch(t) {
    t.fill(() => [0, 0, 0, 0]);
    for (let y = 12; y < 32; y++) { t.put(15, y, rgb(y % 5 === 0 ? '#5a3c18' : '#7a5328')); t.put(16, y, rgb(y % 4 === 0 ? '#8a622b' : '#a07434')); }
    t.rect(14, 5, 4, 7, rgb('#ff8c1a')); t.rect(15, 3, 2, 3, rgb('#ff6a1a')); t.rect(15, 6, 2, 5, rgb('#ffd24a')); t.rect(15, 8, 2, 2, rgb('#fff6c0')); t.put(14, 5, rgb('#ffb020')); t.put(17, 6, rgb('#ffb020'));
  },
  farmland_top(t) {
    const n = makeNoise(t.seed, 4); t.fill((x, y) => mix(rgb('#4a2e1a'), rgb('#6e4829'), clamp(n(x, y) * 0.8, 0, 1)));
    for (let k = 0; k < 4; k++) { t.rect(0, k * 8 + 2, TILE, 2, rgb('#35200f')); t.rect(0, k * 8 + 5, TILE, 1, rgb('#7a5430')); }
    for (let i = 0; i < 30; i++) t.put(Math.floor(t.r() * TILE), Math.floor(t.r() * TILE), rgb('#3a2412'));
  },
  sapling(t) {
    t.fill(() => [0, 0, 0, 0]); for (let y = 16; y < 32; y++) { t.put(15, y, rgb('#6b4a1e')); t.put(16, y, rgb('#8a622b')); }
    for (const [cx, cy, r] of [[16, 12, 6], [10, 17, 4], [22, 17, 4], [16, 7, 4]]) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r) t.put(cx + dx, cy + dy, mix(rgb('#2f7a2c'), rgb('#7ad44f'), clamp(0.5 + (dy < 0 ? 0.3 : -0.1) + t.r() * 0.25, 0, 1)));
  },
});
for (let s = 0; s < 4; s++) P['wheat_' + s] = (t) => cropTile(t, 'wheat', s);
for (let s = 0; s < 3; s++) { P['carrot_' + s] = (t) => cropTile(t, 'carrot', s); P['potato_' + s] = (t) => cropTile(t, 'potato', s); }

// gira o tile em quartos de volta no sentido horário
function rotateTile(t, turns) {
  for (let k = 0; k < ((turns % 4) + 4) % 4; k++) { const src = t.d.slice(); for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) { const from = (y * TILE + x) * 4, to = (x * TILE + (TILE - 1 - y)) * 4; for (let q = 0; q < 4; q++) t.d[to + q] = src[from + q]; } }
}

function paint(name) {
  const [baseName, vs] = name.match(/^(.*?)(?:_(\d))?$/).slice(1), variant = vs ? +vs : 0;
  const base = VARIANTS[baseName] && vs ? baseName : name;
  const t = new Tile(hash(name));
  const colors = { wool_white: '#f1f1f6', wool_red: '#d93a3a', wool_blue: '#3a6ce0', wool_green: '#46bd50', wool_yellow: '#f2cf3c', wool_orange: '#ee8228', wool_purple: '#9650d2' };
  if (base.startsWith('wool_')) P.wool(t, colors[base]);
  else if (base === 'gold') P.metal(t, '#ffe27a', '#d4961a', '#fff6c0');
  else if (base === 'iron') P.metal(t, '#f4f6fc', '#9aa2b8', '#ffffff');
  else if (base === 'diamond') P.metal(t, '#b6fbff', '#28aac4', '#ffffff');
  else if (base === 'emerald') P.metal(t, '#8dfba8', '#17a04a', '#eafff0');
  else if (base.startsWith('bed_')) {
    const [, cname, part] = base.split('_'), col = { red: '#d93a3a', blue: '#3a6ce0', green: '#46bd50', yellow: '#f2cf3c' }[cname];
    P.bed(t, col, part === 'side' ? 'side' : part === 'head' ? 'head' : 'foot');
    // sentido da cama no mapa: a cabeceira fica na ponta de fora da ilha. Vermelho +z (embaixo da textura), azul -z (em cima), verde +x (direita), amarelo -x (esquerda)
    if (part !== 'side') rotateTile(t, { red: 2, blue: 0, green: 1, yellow: 3 }[cname]);
  }
  else if (base.startsWith('flower_')) { const m = { red: ['#ff4d5e', '#ffd23f'], yellow: ['#ffd23f', '#ff8a1c'], blue: ['#4d8dff', '#ffffff'] }[base.split('_')[1]]; P.flower(t, m[0], m[1]); }
  else (P[base] || P.stone)(t, variant);
  return t;
}

// Suaviza o ruído: aproxima cada pixel da cor média do bloco e tira um pouco da saturação, para o terreno não cansar a vista.
const NATURAL = /^(grass_top|grass_side|dirt|stone|cobble|stone_brick|sand|leaves|blossom|planks|planks_dark|log_side|log_top|path_top|brick|obsidian)/;
function soften(t, name) {
  const k = NATURAL.test(name) ? 0.42 : 0.12, sat = NATURAL.test(name) ? 0.82 : 0.95;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < t.d.length; i += 4) if (t.d[i + 3] > 200) { r += t.d[i]; g += t.d[i + 1]; b += t.d[i + 2]; n++; }
  if (!n) return;
  const m = [r / n, g / n, b / n];
  for (let i = 0; i < t.d.length; i += 4) {
    if (t.d[i + 3] < 200) continue;
    let c = [t.d[i], t.d[i + 1], t.d[i + 2]]; c = mix(c, m, k);
    const l = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11; c = mix([l, l, l], c, sat);
    t.d[i] = clamp(c[0]); t.d[i + 1] = clamp(c[1]); t.d[i + 2] = clamp(c[2]);
  }
}

export function makeAtlas() {
  const c = document.createElement('canvas'); c.width = c.height = TILE * GRID;
  const g = c.getContext('2d');
  TEX_NAMES.forEach((n, i) => { const t = paint(n); soften(t, n); g.putImageData(new ImageData(t.d, TILE, TILE), (i % GRID) * TILE, Math.floor(i / GRID) * TILE); });
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function uvRect(name) {
  const i = TEX_NAMES.indexOf(name), col = i % GRID, row = Math.floor(i / GRID), s = 1 / GRID, e = 0.0003;
  return [col * s + e, 1 - (row + 1) * s + e, (col + 1) * s - e, 1 - row * s - e];
}

// água: textura própria repetível (rola com o tempo)
let _water = null;
export function waterTexture() {
  if (_water) return _water;
  const t = new Tile(77), n1 = makeNoise(5, 4), n2 = makeNoise(9, 8);
  t.fill((x, y) => { const w = Math.sin((x + n1(x, y) * 14) * 0.5 + y * 0.35) * 0.5 + 0.5; return mix(rgb('#2b7fd2'), rgb('#6fc2f4'), clamp(n2(x, y) * 0.55 + w * 0.35, 0, 1)); });
  for (let i = 0; i < 14; i++) { const x = Math.floor(t.r() * TILE), y = Math.floor(t.r() * TILE); t.rect(x, y, 4 + Math.floor(t.r() * 4), 1, [255, 255, 255], 140); }
  const c = document.createElement('canvas'); c.width = c.height = TILE; c.getContext('2d').putImageData(new ImageData(t.d, TILE, TILE), 0, 0);
  _water = new THREE.CanvasTexture(c); _water.wrapS = _water.wrapT = THREE.RepeatWrapping; _water.magFilter = THREE.NearestFilter; _water.minFilter = THREE.NearestFilter; _water.colorSpace = THREE.SRGBColorSpace;
  return _water;
}
export function animateWater(t) { const w = waterTexture(); w.offset.set(t * 0.035, t * 0.02); }
