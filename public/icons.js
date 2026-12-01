// Ícones dos itens do One Block (sobrevivência): blocos viram cubos isométricos feitos do atlas; materiais, comidas e ferramentas são pixel art
// gerada por código (16x16 ampliada para 32x32). Resultado: data URL em cache, usada nas <img> da hotbar e do inventário.
import { BLOCKS } from '/shared/blocks.js';
import { ITEMS, IT, TOOL_TYPES, TIERS, toolId } from '/shared/survival.js';
import { TEX_NAMES, TILE, GRID } from './textures.js';

const cache = new Map();
let atlasImg = null;
export const setAtlas = (img) => { atlasImg = img; cache.clear(); };

const tileXY = (name) => { const i = TEX_NAMES.indexOf(name); return [(i % GRID) * TILE, Math.floor(i / GRID) * TILE]; };
function blockIcon(id) {
  const def = BLOCKS[id], c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  if (!atlasImg || !def) return c.toDataURL();
  const [top, , side] = [def.tex[0], def.tex[1], def.tex[2]];
  if (def.cross || def.shape === 'torch') { const [sx, sy] = tileXY(top); g.drawImage(atlasImg, sx, sy, TILE, TILE, 2, 2, 28, 28); return c.toDataURL(); } // plantas e tocha: o desenho plano
  const draw = (tex, m, shade) => { const [sx, sy] = tileXY(tex); g.save(); g.setTransform(...m); g.drawImage(atlasImg, sx, sy, TILE, TILE, 0, 0, TILE, TILE); if (shade) { g.fillStyle = `rgba(0,0,0,${shade})`; g.fillRect(0, 0, TILE, TILE); } g.restore(); };
  const k = 14 / TILE, kk = 7 / TILE; // cubo isométrico: topo (losango), face esquerda e face direita (matrizes que levam o tile quadrado a cada paralelogramo)
  draw(side, [k, kk, 0, k, 2, 9], 0.2);        // esquerda: origem (2,9), u -> (+14,+7), v -> (0,+14)
  draw(side, [k, -kk, 0, k, 16, 16], 0.38);    // direita: origem (16,16), u -> (+14,-7), v -> (0,+14)
  draw(top, [k, kk, -k, kk, 16, 2], 0);        // topo: origem (16,2), u -> (+14,+7), v -> (-14,+7)
  return c.toDataURL();
}

// ---- pixel art dos itens (16x16) ----
const HEX = (s) => s;
const TIER_COL = [['#a8763a', '#7a5328'], ['#a2a4ac', '#6c6e78'], ['#eceef6', '#9aa0b4'], ['#6af0f0', '#22a8b8']];
function pixels(draw) {
  const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d');
  const px = (x, y, col) => { g.fillStyle = col; g.fillRect(x * 2, y * 2, 2, 2); }, line = (x0, y0, x1, y1, col) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1; for (let i = 0; i <= n; i++) px(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), col); };
  const rect = (x, y, w, h, col) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px(x + i, y + j, col); }, disc = (cx, cy, r, col) => { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + 0.5) px(cx + x, cy + y, col); };
  draw({ px, line, rect, disc });
  return c.toDataURL();
}
const toolIcon = (type, tier) => pixels(({ px, line, rect }) => {
  const [hi, lo] = TIER_COL[tier], wood = '#7a5328', woodHi = '#9a7038';
  line(3, 13, 11, 5, wood); line(4, 13, 12, 5, woodHi);                                  // cabo (diagonal)
  if (type === 'pickaxe') { line(5, 4, 12, 4, lo); line(4, 5, 5, 4, lo); line(11, 3, 13, 6, hi); line(5, 3, 11, 3, hi); line(3, 6, 4, 5, hi); line(12, 4, 13, 7, lo); rect(7, 3, 3, 2, hi); }
  else if (type === 'axe') { rect(8, 3, 5, 5, hi); rect(11, 4, 3, 3, hi); line(8, 8, 12, 8, lo); line(13, 4, 13, 7, lo); px(8, 3, lo); }
  else if (type === 'shovel') { rect(10, 2, 3, 5, hi); px(11, 1, hi); line(10, 7, 12, 7, lo); line(13, 3, 13, 6, lo); }
  else if (type === 'sword') { line(5, 11, 13, 3, hi); line(6, 11, 13, 4, hi); line(5, 10, 12, 3, lo); line(4, 12, 7, 9, wood); line(3, 11, 6, 14, wood); px(4, 13, woodHi); }
  else if (type === 'hoe') { rect(7, 3, 6, 2, hi); line(7, 5, 8, 6, lo); px(13, 3, lo); }
});
const P = {
  [IT.STICK]: ({ line }) => { line(3, 13, 12, 4, '#7a5328'); line(4, 13, 12, 5, '#9a7038'); },
  [IT.COAL]: ({ disc, px }) => { disc(8, 8, 4, '#26262c'); disc(7, 7, 2, '#3c3c46'); px(10, 6, '#5a5a66'); },
  [IT.CHARCOAL]: ({ disc, px }) => { disc(8, 8, 4, '#3a3028'); disc(7, 7, 2, '#52463a'); px(10, 6, '#6e6050'); },
  [IT.IRON_INGOT]: ({ rect, line }) => { rect(3, 6, 10, 5, '#e6e8f0'); rect(3, 6, 10, 1, '#ffffff'); rect(3, 10, 10, 1, '#9aa0b4'); line(13, 7, 13, 10, '#b0b6c8'); },
  [IT.GOLD_INGOT]: ({ rect, line }) => { rect(3, 6, 10, 5, '#ffd23f'); rect(3, 6, 10, 1, '#fff2a0'); rect(3, 10, 10, 1, '#c8901a'); line(13, 7, 13, 10, '#e0a82a'); },
  [IT.DIAMOND]: ({ px, rect }) => { rect(6, 4, 4, 1, '#c8ffff'); rect(5, 5, 6, 2, '#6af0f0'); rect(4, 7, 8, 2, '#3cd0e0'); rect(5, 9, 6, 1, '#22a8b8'); rect(6, 10, 4, 1, '#1a8aa0'); rect(7, 11, 2, 1, '#157890'); px(6, 5, '#ffffff'); },
  [IT.EMERALD]: ({ px, rect }) => { rect(6, 4, 4, 1, '#c8ffd8'); rect(5, 5, 6, 2, '#5af08a'); rect(4, 7, 8, 2, '#22c860'); rect(5, 9, 6, 1, '#169a48'); rect(6, 10, 4, 1, '#107a38'); px(6, 5, '#ffffff'); },
  [IT.LEATHER]: ({ rect, px }) => { rect(4, 4, 8, 8, '#9a5a2c'); rect(4, 4, 8, 1, '#b87038'); rect(4, 11, 8, 1, '#6e3e1c'); px(5, 6, '#7a4622'); px(9, 8, '#7a4622'); },
  [IT.FEATHER]: ({ line, px }) => { line(4, 12, 12, 4, '#f4f4f8'); line(5, 12, 12, 5, '#d8d8e4'); line(3, 13, 5, 11, '#9a9aa8'); px(11, 4, '#ffffff'); px(9, 5, '#e8e8f0'); px(7, 7, '#e8e8f0'); },
  [IT.ROTTEN]: ({ disc, px }) => { disc(8, 8, 4, '#7a8a3a'); disc(7, 7, 2, '#94a44a'); px(10, 9, '#5a6a28'); px(6, 10, '#5a6a28'); px(9, 6, '#b04a3a'); },
  [IT.GUNPOWDER]: ({ disc, px }) => { disc(8, 10, 4, '#5a5a62'); disc(8, 8, 3, '#74747e'); px(7, 6, '#9a9aa6'); px(10, 8, '#9a9aa6'); },
  [IT.SEEDS]: ({ px }) => { for (const [x, y] of [[5, 6], [8, 5], [10, 8], [6, 10], [9, 11], [4, 9]]) { px(x, y, '#5a8a2a'); px(x + 1, y, '#7ab83a'); } },
  [IT.WHEAT]: ({ line, px }) => { line(8, 14, 8, 6, '#c8a63a'); for (let i = 0; i < 4; i++) { px(7, 5 + i * 1.5, '#e8c74c'); px(9, 4 + i * 1.5, '#e8c74c'); } px(8, 3, '#f2d868'); line(6, 14, 7, 12, '#a88a2a'); },
  [IT.CARROT]: ({ line, px, rect }) => { line(5, 4, 11, 12, '#f08a1c'); line(6, 4, 12, 11, '#e0701a'); line(4, 4, 10, 12, '#ff9c34'); rect(3, 2, 2, 2, '#4fa83a'); px(5, 2, '#7ad44f'); px(2, 3, '#4fa83a'); },
  [IT.POTATO]: ({ disc, px }) => { disc(8, 8, 4, '#c8a064'); disc(7, 7, 2, '#dcb878'); px(9, 9, '#a07c44'); px(6, 10, '#a07c44'); },
  [IT.BAKED_POTATO]: ({ disc, px }) => { disc(8, 8, 4, '#d8a648'); disc(7, 7, 2, '#ecc468'); px(9, 9, '#a87828'); px(6, 6, '#fff0b8'); },
  [IT.BREAD]: ({ rect, px }) => { rect(3, 7, 10, 5, '#c8903c'); rect(4, 6, 8, 1, '#d8a04c'); rect(3, 11, 10, 1, '#9a6a24'); px(5, 8, '#e8b868'); px(8, 8, '#e8b868'); px(10, 9, '#e8b868'); },
  [IT.APPLE]: ({ disc, px, line }) => { disc(8, 9, 4, '#d8302e'); disc(7, 8, 2, '#f05a4a'); px(6, 7, '#ffb0a0'); line(8, 5, 9, 3, '#6b4a1e'); px(10, 3, '#4fa83a'); px(11, 4, '#4fa83a'); },
  [IT.BEEF]: ({ rect, px }) => { rect(3, 5, 10, 7, '#c8403c'); rect(3, 5, 10, 1, '#e0605a'); rect(5, 8, 3, 2, '#f4c8c0'); px(10, 7, '#f4c8c0'); rect(3, 11, 10, 1, '#8a2a28'); },
  [IT.STEAK]: ({ rect, px }) => { rect(3, 5, 10, 7, '#8a4a2a'); rect(3, 5, 10, 1, '#a8603a'); for (let i = 0; i < 3; i++) rect(4 + i * 3, 7, 1, 4, '#5a2c16'); px(11, 6, '#c88a58'); rect(3, 11, 10, 1, '#5a2c16'); },
  [IT.CHICKEN]: ({ disc, rect, px }) => { disc(8, 7, 4, '#f0b8a8'); disc(7, 6, 2, '#f8d0c4'); rect(7, 11, 2, 3, '#e8d8d0'); px(6, 14, '#e8d8d0'); px(9, 14, '#e8d8d0'); },
  [IT.CHICKEN_COOKED]: ({ disc, rect, px }) => { disc(8, 7, 4, '#c8802a'); disc(7, 6, 2, '#e0a048'); rect(7, 11, 2, 3, '#f0e8d8'); px(6, 14, '#f0e8d8'); px(9, 14, '#f0e8d8'); px(9, 8, '#8a5418'); },
  [IT.MUTTON]: ({ rect, px }) => { rect(3, 5, 10, 7, '#d4685c'); rect(3, 5, 10, 1, '#ec8478'); rect(5, 8, 3, 2, '#f8d8d0'); rect(3, 11, 10, 1, '#9a3e34'); px(10, 7, '#f8d8d0'); },
  [IT.MUTTON_COOKED]: ({ rect, px }) => { rect(3, 5, 10, 7, '#9a5a32'); rect(3, 5, 10, 1, '#b8784a'); for (let i = 0; i < 3; i++) rect(4 + i * 3, 7, 1, 4, '#623418'); rect(3, 11, 10, 1, '#623418'); px(11, 6, '#d09a68'); },
  [IT.EGG]: ({ disc, px }) => { disc(8, 9, 4, '#f4ecdc'); disc(8, 7, 3, '#fff8ec'); px(6, 7, '#ffffff'); px(10, 11, '#d8cdb8'); },
};
function itemIcon(id) {
  if (P[id]) return pixels(P[id]);
  const it = ITEMS[id]; if (it?.kind === 'tool') return toolIcon(it.type, it.tier);
  return pixels(({ rect }) => { rect(4, 4, 8, 8, '#8a8a96'); rect(5, 5, 6, 6, '#b0b0bc'); });
}
// data URL do ícone de um item (blocos: cubo isométrico do atlas)
export function iconOf(id) {
  let u = cache.get(id); if (u) return u;
  u = id < 256 ? blockIcon(id) : itemIcon(id); cache.set(id, u); return u;
}
export { TOOL_TYPES, TIERS, toolId };
