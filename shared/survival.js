// One Block (sobrevivência, inspirado no One Block do Minecraft): itens, ferramentas, dureza dos blocos, o que cada bloco solta, receitas,
// fundição, combustíveis, tempo (dia e noite), fome e luz. Tudo dados puros, compartilhados entre servidor, cliente e testes.
import { B, BLOCKS } from './blocks.js';

// ---------------- itens ----------------
// Itens com id < 256 são blocos (o id do item é o id do bloco). Os de 256 para cima são materiais, comidas e ferramentas.
export const IT = {
  STICK: 256, COAL: 257, CHARCOAL: 258, IRON_INGOT: 259, GOLD_INGOT: 260, DIAMOND: 261, EMERALD: 262, LEATHER: 263, FEATHER: 264, ROTTEN: 265,
  GUNPOWDER: 266, SEEDS: 267, WHEAT: 268, CARROT: 269, POTATO: 270, BREAD: 271, APPLE: 272, BEEF: 273, STEAK: 274, CHICKEN: 275, CHICKEN_COOKED: 276,
  MUTTON: 277, MUTTON_COOKED: 278, EGG: 279, BAKED_POTATO: 280,
};
export const TOOL_TYPES = ['pickaxe', 'axe', 'shovel', 'sword', 'hoe'];
export const TOOL_NAMES = { pickaxe: 'Picareta', axe: 'Machado', shovel: 'Pá', sword: 'Espada', hoe: 'Enxada' };
export const TIERS = ['Madeira', 'Pedra', 'Ferro', 'Diamante'];
export const toolId = (type, tier) => 300 + TOOL_TYPES.indexOf(type) * 4 + tier;
export const TOOL_SPEED = [2.2, 4, 6, 8];            // multiplicador de velocidade ao usar a ferramenta CERTA
export const SWORD_DMG = [4, 5, 6, 7], AXE_DMG = [3, 4, 5, 6], HAND_DMG = 1;

const FOOD = { // [fome restaurada, saturação]
  [IT.APPLE]: [4, 2.4], [IT.BREAD]: [5, 6], [IT.CARROT]: [3, 3.6], [IT.POTATO]: [1, 0.6], [IT.BAKED_POTATO]: [5, 6], [IT.BEEF]: [3, 1.8], [IT.STEAK]: [8, 12.8],
  [IT.CHICKEN]: [2, 1.2], [IT.CHICKEN_COOKED]: [6, 7.2], [IT.MUTTON]: [2, 1.2], [IT.MUTTON_COOKED]: [6, 9.6], [IT.ROTTEN]: [2, 0.4],
};
const MATERIALS = {
  [IT.STICK]: 'Graveto', [IT.COAL]: 'Carvão', [IT.CHARCOAL]: 'Carvão vegetal', [IT.IRON_INGOT]: 'Barra de ferro', [IT.GOLD_INGOT]: 'Barra de ouro', [IT.DIAMOND]: 'Diamante', [IT.EMERALD]: 'Esmeralda',
  [IT.LEATHER]: 'Couro', [IT.FEATHER]: 'Pena', [IT.ROTTEN]: 'Carne podre', [IT.GUNPOWDER]: 'Pólvora', [IT.SEEDS]: 'Sementes de trigo', [IT.WHEAT]: 'Trigo', [IT.CARROT]: 'Cenoura', [IT.POTATO]: 'Batata',
  [IT.BREAD]: 'Pão', [IT.APPLE]: 'Maçã', [IT.BEEF]: 'Carne crua', [IT.STEAK]: 'Bife', [IT.CHICKEN]: 'Frango cru', [IT.CHICKEN_COOKED]: 'Frango assado', [IT.MUTTON]: 'Carneiro cru', [IT.MUTTON_COOKED]: 'Carneiro assado',
  [IT.EGG]: 'Ovo', [IT.BAKED_POTATO]: 'Batata assada',
};
export const ITEMS = {};
for (const id of Object.keys(BLOCKS)) ITEMS[id] = { id: +id, name: BLOCKS[id].name, kind: 'block' };
for (const [id, name] of Object.entries(MATERIALS)) ITEMS[id] = { id: +id, name, kind: FOOD[id] ? 'food' : 'mat', food: FOOD[id]?.[0] || 0, sat: FOOD[id]?.[1] || 0 };
TOOL_TYPES.forEach((type) => TIERS.forEach((tn, tier) => { const id = toolId(type, tier); ITEMS[id] = { id, name: `${TOOL_NAMES[type]} de ${tn.toLowerCase()}`, kind: 'tool', type, tier }; }));
export const itemName = (id) => ITEMS[id]?.name || `Item ${id}`;
export const isBlockItem = (id) => id > 0 && id < 256 && !!BLOCKS[id];
export const MAX_STACK = 999, MAX_TYPES = 36, HOTBAR = 9;

// item que PLANTA um bloco, e onde ele pode ser colocado
export const PLANT = {
  [IT.SEEDS]: { block: B.WHEAT_0, on: [B.FARMLAND] }, [IT.CARROT]: { block: B.CARROT_0, on: [B.FARMLAND] }, [IT.POTATO]: { block: B.POTATO_0, on: [B.FARMLAND] },
  [B.SAPLING]: { block: B.SAPLING, on: [B.GRASS, B.DIRT, B.FARMLAND] },
};
// blocos com os quais se "interage" (botão direito)
export const INTERACTIVE = new Set([B.CRAFTING, B.FURNACE, B.FURNACE_LIT, B.CHEST, B.BED_RED, B.BED_RED_HEAD]);
export const isCrop = (id) => (id >= B.WHEAT_0 && id <= B.POTATO_2);
// estágios das plantações: [bloco do estágio 0, ..., maduro]
export const CROPS = { wheat: [B.WHEAT_0, B.WHEAT_1, B.WHEAT_2, B.WHEAT_3], carrot: [B.CARROT_0, B.CARROT_1, B.CARROT_2], potato: [B.POTATO_0, B.POTATO_1, B.POTATO_2] };
export const cropNext = (id) => { for (const st of Object.values(CROPS)) { const i = st.indexOf(id); if (i >= 0) return i < st.length - 1 ? st[i + 1] : 0; } return 0; };

// ---------------- dureza e ferramentas ----------------
// hard = segundos para quebrar com a mão; tool = ferramenta que acelera; tier = nível mínimo da ferramenta para SOLTAR o item (-1 = qualquer um)
const D = {};
const def = (ids, hard, tool, tier = -1) => ids.forEach((id) => { D[id] = { hard, tool, tier }; });
def([B.GRASS, B.DIRT, B.SAND, B.FARMLAND, B.PATH], 0.6, 'shovel');
def([B.LOG, B.PLANKS, B.FENCE, B.CRAFTING, B.CHEST], 2.0, 'axe');
def([B.STONE, B.COBBLE, B.STONE_BRICK, B.BRICK, B.FURNACE, B.FURNACE_LIT, B.PAD, B.ICE], 3.0, 'pickaxe', 0);
def([B.COAL_ORE], 3.4, 'pickaxe', 0); def([B.IRON_ORE], 3.6, 'pickaxe', 1); def([B.GOLD_ORE, B.DIAMOND_ORE, B.EMERALD], 3.8, 'pickaxe', 2);
def([B.GOLD, B.IRON, B.DIAMOND], 4.2, 'pickaxe', 2); def([B.OBSIDIAN], 12, 'pickaxe', 3);
def([B.LEAVES, B.BLOSSOM], 0.3, 'hoe'); def([B.GLASS], 0.4, null);
def([B.WOOL_WHITE, B.WOOL_RED, B.WOOL_BLUE, B.WOOL_GREEN, B.WOOL_YELLOW, B.WOOL_ORANGE, B.WOOL_PURPLE], 0.9, null);
def([B.BED_RED, B.BED_RED_HEAD], 0.4, null);
def([B.TORCH, B.TUFT, B.SAPLING, B.TNT, B.FLOWER_RED, B.FLOWER_YELLOW, B.FLOWER_BLUE, B.TALL_GRASS, B.WHEAT_0, B.WHEAT_1, B.WHEAT_2, B.WHEAT_3, B.CARROT_0, B.CARROT_1, B.CARROT_2, B.POTATO_0, B.POTATO_1, B.POTATO_2], 0.05, null);
export const MAGIC_HARD = 0.55; // o bloco mágico sempre quebra rápido (é o motor do jogo)
export const toolOf = (itemId) => { const it = ITEMS[itemId]; return it?.kind === 'tool' ? it : null; };
// segundos para o jogador `tool` (item ou null) quebrar o bloco `id`; e se vai soltar o item
export function mineInfo(id, toolItem, magic = false) {
  const d = D[id] || { hard: 1.2, tool: null, tier: -1 }, t = toolOf(toolItem), right = !!(t && d.tool && t.type === d.tool);
  const can = d.tier < 0 || (right && t.tier >= d.tier);                    // pode soltar o item?
  const mult = right ? TOOL_SPEED[t.tier] : 1;
  if (magic) return { time: MAGIC_HARD / (right ? Math.min(2.2, mult) : 1), drops: true };
  return { time: Math.max(0.05, d.hard / mult), drops: can, need: d.tier >= 0 && !can ? d : null };
}
export function attackDamage(toolItem) { const t = toolOf(toolItem); return !t ? HAND_DMG : t.type === 'sword' ? SWORD_DMG[t.tier] : t.type === 'axe' ? AXE_DMG[t.tier] : 2; }

// o que cada bloco solta ao ser quebrado (com a ferramenta certa). `rnd` torna os testes determinísticos
export function dropsOf(id, rnd = Math.random) {
  const one = (it, n = 1) => [[it, n]], pick = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  switch (id) {
    case B.GRASS: case B.FARMLAND: case B.PATH: return one(B.DIRT);
    case B.STONE: return one(B.COBBLE);
    case B.COAL_ORE: return one(IT.COAL);
    case B.DIAMOND_ORE: return one(IT.DIAMOND);
    case B.EMERALD: return one(IT.EMERALD);
    case B.LEAVES: case B.BLOSSOM: { const r = rnd(); return r < 0.14 ? one(B.SAPLING) : r < 0.3 ? one(IT.STICK, pick(1, 2)) : r < 0.35 ? one(IT.APPLE) : []; }
    case B.TUFT: case B.TALL_GRASS: return rnd() < 0.5 ? one(IT.SEEDS) : [];
    case B.WHEAT_3: return [[IT.WHEAT, 1], [IT.SEEDS, pick(1, 3)]];
    case B.WHEAT_0: case B.WHEAT_1: case B.WHEAT_2: return one(IT.SEEDS);
    case B.CARROT_2: return one(IT.CARROT, pick(2, 4)); case B.CARROT_0: case B.CARROT_1: return one(IT.CARROT);
    case B.POTATO_2: return one(IT.POTATO, pick(2, 4)); case B.POTATO_0: case B.POTATO_1: return one(IT.POTATO);
    case B.FURNACE_LIT: return one(B.FURNACE);
    case B.BED_RED_HEAD: return one(B.BED_RED);
    case B.FLOWER_RED: case B.FLOWER_YELLOW: case B.FLOWER_BLUE: return one(id);
    default: return BLOCKS[id] ? one(id) : [];
  }
}

// ---------------- receitas, fundição e combustível ----------------
// table = exige uma bancada de trabalho por perto (a 5 blocos); sem table, dá para fazer de qualquer lugar
export const RECIPES = [
  { id: 'planks', out: [B.PLANKS, 4], in: [[B.LOG, 1]], table: false },
  { id: 'sticks', out: [IT.STICK, 4], in: [[B.PLANKS, 2]], table: false },
  { id: 'crafting', out: [B.CRAFTING, 1], in: [[B.PLANKS, 4]], table: false },
  { id: 'torch_coal', out: [B.TORCH, 4], in: [[IT.COAL, 1], [IT.STICK, 1]], table: false },
  { id: 'torch_charcoal', out: [B.TORCH, 4], in: [[IT.CHARCOAL, 1], [IT.STICK, 1]], table: false },
  { id: 'furnace', out: [B.FURNACE, 1], in: [[B.COBBLE, 8]], table: true },
  { id: 'chest', out: [B.CHEST, 1], in: [[B.PLANKS, 8]], table: true },
  { id: 'fence', out: [B.FENCE, 3], in: [[B.PLANKS, 4], [IT.STICK, 2]], table: true },
  { id: 'bed', out: [B.BED_RED, 1], in: [[B.WOOL_WHITE, 3], [B.PLANKS, 3]], table: true },
  { id: 'bread', out: [IT.BREAD, 1], in: [[IT.WHEAT, 3]], table: true },
  { id: 'stonebrick', out: [B.STONE_BRICK, 4], in: [[B.STONE, 4]], table: true },
  { id: 'lamp', out: [B.LAMP, 1], in: [[IT.GOLD_INGOT, 1], [B.GLASS, 4]], table: true },
];
const MATS = [B.PLANKS, B.COBBLE, IT.IRON_INGOT, IT.DIAMOND], COUNTS = { pickaxe: [3, 2], axe: [3, 2], shovel: [1, 2], sword: [2, 1], hoe: [2, 2] };
TOOL_TYPES.forEach((type) => TIERS.forEach((tn, tier) => RECIPES.push({ id: `${type}_${tier}`, out: [toolId(type, tier), 1], in: [[MATS[tier], COUNTS[type][0]], [IT.STICK, COUNTS[type][1]]], table: true })));
export const SMELT = [ // entrada -> saída (cada fundição leva SMELT_TIME segundos)
  { in: B.IRON_ORE, out: IT.IRON_INGOT }, { in: B.GOLD_ORE, out: IT.GOLD_INGOT }, { in: B.SAND, out: B.GLASS }, { in: B.COBBLE, out: B.STONE },
  { in: B.LOG, out: IT.CHARCOAL }, { in: IT.BEEF, out: IT.STEAK }, { in: IT.CHICKEN, out: IT.CHICKEN_COOKED }, { in: IT.MUTTON, out: IT.MUTTON_COOKED }, { in: IT.POTATO, out: IT.BAKED_POTATO },
];
export const SMELT_TIME = 3;
export const FUEL = { [IT.COAL]: 8, [IT.CHARCOAL]: 8, [B.LOG]: 1.5, [B.PLANKS]: 1, [IT.STICK]: 0.5 }; // quantas fundições cada combustível alimenta
export const MAX_SMELT = 16;

// ---------------- tempo, fome, vida ----------------
export const DAY = { len: 420, start: 0.04, nightFrom: 0.62, nightTo: 0.94 };   // segundos por dia; fração do dia em que a noite começa e acaba
export const skyFactor = (tod) => { // 1 de dia, 0.3 de noite, com o crepúsculo suave
  const f = DAY.nightFrom, t = DAY.nightTo, k = 0.07;
  if (tod >= f - k && tod < f) return 1 - 0.7 * ((tod - (f - k)) / k);
  if (tod >= f && tod < t) return 0.3;
  if (tod >= t && tod < t + k) return 0.3 + 0.7 * ((tod - t) / k);
  return 1;
};
export const isNight = (tod) => tod >= DAY.nightFrom && tod < DAY.nightTo;
export const skyLevel = (tod) => Math.round(4 + 11 * ((skyFactor(tod) - 0.3) / 0.7)); // nível de luz do céu: 15 de dia, 4 de noite
export const HUNGER = { max: 20, tick: 55, regenFood: 18, regenEvery: 4, starveEvery: 4, minHp: 1 }; // 1 de fome a cada 55 s; com fome >= 18 regenera 1 de vida a cada 4 s
export const DEATH_PILE_SECS = 300;

// ---------------- luz ----------------
export const EMIT = { [B.TORCH]: 14, [B.LAMP]: 15, [B.LAVA]: 15, [B.FURNACE_LIT]: 13 };
export const MOB_LIGHT_MAX_SPAWN = 7;   // monstros só nascem com luz <= 7; animais, com luz >= 9
export const PASSIVE_MIN_LIGHT = 9;

// ---------------- mapa de luz (usado pelo servidor para nascer mobs e pelo cliente para escurecer o mundo) ----------------
const opaque = (w, x, y, z) => { const id = w.get(x, y, z); return id !== 0 && !BLOCKS[id]?.nonSolid && !BLOCKS[id]?.transparent; };
export class LightMap {
  constructor(world) { this.w = world; this.n = world.size[0] * world.size[1] * world.size[2]; this.block = new Uint8Array(this.n); this.top = new Int16Array(world.size[0] * world.size[2]); this.dirty = true; this.version = 0; }
  // recalcula a luz dos blocos (inundação a partir das fontes) e a altura do 1º bloco opaco de cada coluna (para o céu)
  update() {
    const w = this.w, [sx, sy, sz] = w.size, [mx, my, mz] = w.min; this.block.fill(0); const q = [];
    this.top.fill(-1000);
    for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
      const i = x + sx * (z + sz * y), id = w.data[i]; if (!id) continue;
      if (!BLOCKS[id]?.nonSolid && !BLOCKS[id]?.transparent && y + my > this.top[x + sx * z]) this.top[x + sx * z] = y + my;
      const e = EMIT[id]; if (e) { this.block[i] = e; q.push(i); }
    }
    for (let h = 0; h < q.length; h++) {
      const i = q[h], l = this.block[i]; if (l <= 1) continue;
      const x = i % sx, z = Math.floor(i / sx) % sz, y = Math.floor(i / (sx * sz));
      for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
        const nx = x + dx, ny = y + dy, nz = z + dz; if (nx < 0 || ny < 0 || nz < 0 || nx >= sx || ny >= sy || nz >= sz) continue;
        const j = nx + sx * (nz + sz * ny); if (this.block[j] >= l - 1) continue;
        const nid = w.data[j]; if (nid && !BLOCKS[nid]?.nonSolid && !BLOCKS[nid]?.transparent) { if (this.block[j] < l - 1) this.block[j] = l - 1; continue; } // bloco sólido recebe a luz mas não a repassa
        this.block[j] = l - 1; q.push(j);
      }
    }
    this.dirty = false; this.version++;
  }
  blockLight(x, y, z) { const w = this.w; if (!w.inBounds(x, y, z)) return 0; return this.block[(x - w.min[0]) + w.size[0] * ((z - w.min[2]) + w.size[2] * (y - w.min[1]))]; }
  exposed(x, y, z) { const w = this.w; if (x < w.min[0] || z < w.min[2] || x >= w.min[0] + w.size[0] || z >= w.min[2] + w.size[2]) return true; return y >= this.top[(x - w.min[0]) + w.size[0] * (z - w.min[2])]; }
  // luz total em (x,y,z): o maior entre a luz do céu (se a coluna está aberta) e a dos blocos
  at(x, y, z, sky) { if (this.dirty) this.update(); return Math.max(this.blockLight(x, y, z), this.exposed(x, y, z) ? sky : 0); }
}
