// Tipos de bloco. `tex` = [topo, base, lateral] (nomes do atlas de texturas do cliente).
export const B = {
  AIR: 0, GRASS: 1, DIRT: 2, STONE: 3, PLANKS: 4, LOG: 5, LEAVES: 6, SAND: 7,
  WOOL_WHITE: 8, WOOL_RED: 9, WOOL_BLUE: 10, WOOL_GREEN: 11, WOOL_YELLOW: 12, WOOL_ORANGE: 13, WOOL_PURPLE: 14,
  OBSIDIAN: 15, GOLD: 16, IRON: 17, DIAMOND: 18,
  BED_RED: 19, BED_BLUE: 20, BED_GREEN: 21, BED_YELLOW: 22,
  CHECKPOINT: 23, FINISH: 24, GLASS: 25, BRICK: 26, COBBLE: 27,
  STONE_BRICK: 28, PATH: 29, FENCE: 30, LAMP: 31, BLOSSOM: 32, WATER: 33, FLOWER_RED: 34, FLOWER_YELLOW: 35, FLOWER_BLUE: 36, TALL_GRASS: 37, TNT: 38, EMERALD: 39, LAVA: 40, PAD: 41, ICE: 42, CHEST: 43,
  BED_RED_HEAD: 44, BED_BLUE_HEAD: 45, BED_GREEN_HEAD: 46, BED_YELLOW_HEAD: 47, // cabeceira de cada cama (os ids BED_* antigos são o pé)
  // One Block (sobrevivência): bancada, fornalha, tocha, terra arada, plantações em estágios, muda, minérios e mato alto
  CRAFTING: 48, FURNACE: 49, FURNACE_LIT: 50, TORCH: 51, FARMLAND: 52,
  WHEAT_0: 53, WHEAT_1: 54, WHEAT_2: 55, WHEAT_3: 56, CARROT_0: 57, CARROT_1: 58, CARROT_2: 59, POTATO_0: 60, POTATO_1: 61, POTATO_2: 62,
  SAPLING: 63, COAL_ORE: 64, IRON_ORE: 65, GOLD_ORE: 66, DIAMOND_ORE: 67, TUFT: 68,
};

export const BLOCKS = {
  [B.GRASS]: { name: 'Grama', tex: ['grass_top', 'dirt', 'grass_side'] },
  [B.DIRT]: { name: 'Terra', tex: ['dirt', 'dirt', 'dirt'] },
  [B.STONE]: { name: 'Pedra', tex: ['stone', 'stone', 'stone'] },
  [B.PLANKS]: { name: 'Madeira', tex: ['planks', 'planks', 'planks'] },
  [B.LOG]: { name: 'Tronco', tex: ['log_top', 'log_top', 'log_side'] },
  [B.LEAVES]: { name: 'Folhas', tex: ['leaves', 'leaves', 'leaves'], transparent: true },
  [B.SAND]: { name: 'Areia', tex: ['sand', 'sand', 'sand'] },
  [B.WOOL_WHITE]: { name: 'Lã branca', tex: ['wool_white', 'wool_white', 'wool_white'] },
  [B.WOOL_RED]: { name: 'Lã vermelha', tex: ['wool_red', 'wool_red', 'wool_red'] },
  [B.WOOL_BLUE]: { name: 'Lã azul', tex: ['wool_blue', 'wool_blue', 'wool_blue'] },
  [B.WOOL_GREEN]: { name: 'Lã verde', tex: ['wool_green', 'wool_green', 'wool_green'] },
  [B.WOOL_YELLOW]: { name: 'Lã amarela', tex: ['wool_yellow', 'wool_yellow', 'wool_yellow'] },
  [B.WOOL_ORANGE]: { name: 'Lã laranja', tex: ['wool_orange', 'wool_orange', 'wool_orange'] },
  [B.WOOL_PURPLE]: { name: 'Lã roxa', tex: ['wool_purple', 'wool_purple', 'wool_purple'] },
  [B.OBSIDIAN]: { name: 'Obsidiana', tex: ['obsidian', 'obsidian', 'obsidian'] },
  [B.GOLD]: { name: 'Ouro', tex: ['gold', 'gold', 'gold'] },
  [B.IRON]: { name: 'Ferro', tex: ['iron', 'iron', 'iron'] },
  [B.DIAMOND]: { name: 'Diamante', tex: ['diamond', 'diamond', 'diamond'] },
  [B.BED_RED]: { name: 'Cama vermelha', tex: ['bed_red', 'planks', 'bed_red_side'], low: 0.5625, nonSolid: true, pickable: true, transparent: true },
  [B.BED_BLUE]: { name: 'Cama azul', tex: ['bed_blue', 'planks', 'bed_blue_side'], low: 0.5625, nonSolid: true, pickable: true, transparent: true },
  [B.BED_GREEN]: { name: 'Cama verde', tex: ['bed_green', 'planks', 'bed_green_side'], low: 0.5625, nonSolid: true, pickable: true, transparent: true },
  [B.BED_YELLOW]: { name: 'Cama amarela', tex: ['bed_yellow', 'planks', 'bed_yellow_side'], low: 0.5625, nonSolid: true, pickable: true, transparent: true },
  [B.CHECKPOINT]: { name: 'Checkpoint', tex: ['checkpoint', 'checkpoint', 'checkpoint'] },
  [B.FINISH]: { name: 'Chegada', tex: ['finish', 'finish', 'finish'] },
  [B.GLASS]: { name: 'Vidro', tex: ['glass', 'glass', 'glass'], transparent: true },
  [B.BRICK]: { name: 'Tijolo', tex: ['brick', 'brick', 'brick'] },
  [B.COBBLE]: { name: 'Pedregulho', tex: ['cobble', 'cobble', 'cobble'] },
  [B.STONE_BRICK]: { name: 'Tijolo de pedra', tex: ['stone_brick', 'stone_brick', 'stone_brick'] },
  [B.PATH]: { name: 'Caminho', tex: ['path_top', 'dirt', 'dirt'] },
  [B.FENCE]: { name: 'Cerca', tex: ['planks_dark', 'planks_dark', 'planks_dark'] },
  [B.LAMP]: { name: 'Lâmpada', tex: ['lamp', 'lamp', 'lamp'], emissive: true },
  [B.BLOSSOM]: { name: 'Cerejeira', tex: ['blossom', 'blossom', 'blossom'], transparent: true },
  [B.WATER]: { name: 'Água', tex: ['water', 'water', 'water'], transparent: true, water: true, nonSolid: true },
  [B.FLOWER_RED]: { name: 'Flor vermelha', tex: ['flower_red', 'flower_red', 'flower_red'], transparent: true, cross: true, nonSolid: true },
  [B.FLOWER_YELLOW]: { name: 'Flor amarela', tex: ['flower_yellow', 'flower_yellow', 'flower_yellow'], transparent: true, cross: true, nonSolid: true },
  [B.FLOWER_BLUE]: { name: 'Flor azul', tex: ['flower_blue', 'flower_blue', 'flower_blue'], transparent: true, cross: true, nonSolid: true },
  [B.LAVA]: { name: 'Lava', tex: ['lava', 'lava', 'lava'], emissive: true, nonSolid: true },
  [B.PAD]: { name: 'Trampolim', tex: ['pad', 'pad_side', 'pad_side'] },
  [B.ICE]: { name: 'Gelo', tex: ['ice', 'ice', 'ice'] },
  [B.CHEST]: { name: 'Baú', tex: ['chest_top', 'chest_top', 'chest_side'] },
  [B.EMERALD]: { name: 'Esmeralda', tex: ['emerald', 'emerald', 'emerald'] },
  [B.TNT]: { name: 'TNT', tex: ['tnt_top', 'tnt_top', 'tnt'] },
  // Camas: modelo baixo (9/16 de bloco), de 2 blocos (pé + cabeceira). Dá para andar por cima ("nonSolid"), mas o raio da mira as
  // enxerga ("pickable") e o servidor as quebra. As texturas de cima são giradas por cor, pois cada time tem a cama num sentido.
  [B.BED_RED_HEAD]: { name: 'Cabeceira vermelha', tex: ['bed_red_head', 'planks', 'bed_red_side'], low: 0.5625, nonSolid: true, pickable: true, transparent: true },
  [B.BED_BLUE_HEAD]: { name: 'Cabeceira azul', tex: ['bed_blue_head', 'planks', 'bed_blue_side'], low: 0.5625, nonSolid: true, pickable: true, transparent: true },
  [B.BED_GREEN_HEAD]: { name: 'Cabeceira verde', tex: ['bed_green_head', 'planks', 'bed_green_side'], low: 0.5625, nonSolid: true, pickable: true, transparent: true },
  [B.BED_YELLOW_HEAD]: { name: 'Cabeceira amarela', tex: ['bed_yellow_head', 'planks', 'bed_yellow_side'], low: 0.5625, nonSolid: true, pickable: true, transparent: true },
  [B.TALL_GRASS]: { name: 'Mato', tex: ['tall_grass', 'tall_grass', 'tall_grass'], transparent: true, cross: true, nonSolid: true },
  // ---- One Block (sobrevivência) ----
  [B.CRAFTING]: { name: 'Bancada de trabalho', tex: ['crafting_top', 'planks', 'crafting_side'] },
  [B.FURNACE]: { name: 'Fornalha', tex: ['furnace_top', 'furnace_top', 'furnace_side'] },
  [B.FURNACE_LIT]: { name: 'Fornalha acesa', tex: ['furnace_top', 'furnace_top', 'furnace_side_lit'], emissive: true },
  [B.TORCH]: { name: 'Tocha', tex: ['torch', 'torch', 'torch'], shape: 'torch', transparent: true, nonSolid: true, pickable: true, emissive: true },
  [B.FARMLAND]: { name: 'Terra arada', tex: ['farmland_top', 'dirt', 'dirt'], low: 0.9375, transparent: true },
  [B.WHEAT_0]: { name: 'Trigo (broto)', tex: ['wheat_0', 'wheat_0', 'wheat_0'], transparent: true, cross: true, nonSolid: true, pickable: true },
  [B.WHEAT_1]: { name: 'Trigo (jovem)', tex: ['wheat_1', 'wheat_1', 'wheat_1'], transparent: true, cross: true, nonSolid: true, pickable: true },
  [B.WHEAT_2]: { name: 'Trigo (crescendo)', tex: ['wheat_2', 'wheat_2', 'wheat_2'], transparent: true, cross: true, nonSolid: true, pickable: true },
  [B.WHEAT_3]: { name: 'Trigo maduro', tex: ['wheat_3', 'wheat_3', 'wheat_3'], transparent: true, cross: true, nonSolid: true, pickable: true },
  [B.CARROT_0]: { name: 'Cenoura (broto)', tex: ['carrot_0', 'carrot_0', 'carrot_0'], transparent: true, cross: true, nonSolid: true, pickable: true },
  [B.CARROT_1]: { name: 'Cenoura (crescendo)', tex: ['carrot_1', 'carrot_1', 'carrot_1'], transparent: true, cross: true, nonSolid: true, pickable: true },
  [B.CARROT_2]: { name: 'Cenoura madura', tex: ['carrot_2', 'carrot_2', 'carrot_2'], transparent: true, cross: true, nonSolid: true, pickable: true },
  [B.POTATO_0]: { name: 'Batata (broto)', tex: ['potato_0', 'potato_0', 'potato_0'], transparent: true, cross: true, nonSolid: true, pickable: true },
  [B.POTATO_1]: { name: 'Batata (crescendo)', tex: ['potato_1', 'potato_1', 'potato_1'], transparent: true, cross: true, nonSolid: true, pickable: true },
  [B.POTATO_2]: { name: 'Batata madura', tex: ['potato_2', 'potato_2', 'potato_2'], transparent: true, cross: true, nonSolid: true, pickable: true },
  [B.SAPLING]: { name: 'Muda', tex: ['sapling', 'sapling', 'sapling'], transparent: true, cross: true, nonSolid: true, pickable: true },
  [B.COAL_ORE]: { name: 'Minério de carvão', tex: ['coal_ore', 'coal_ore', 'coal_ore'] },
  [B.IRON_ORE]: { name: 'Minério de ferro', tex: ['iron_ore', 'iron_ore', 'iron_ore'] },
  [B.GOLD_ORE]: { name: 'Minério de ouro', tex: ['gold_ore', 'gold_ore', 'gold_ore'] },
  [B.DIAMOND_ORE]: { name: 'Minério de diamante', tex: ['diamond_ore', 'diamond_ore', 'diamond_ore'] },
  [B.TUFT]: { name: 'Mato alto', tex: ['tall_grass', 'tall_grass', 'tall_grass'], transparent: true, cross: true, nonSolid: true, pickable: true },
};
// cerca: poste com travessas que se ligam às cercas e blocos vizinhos (a colisão continua sendo o bloco inteiro)
BLOCKS[B.FENCE].shape = 'fence'; BLOCKS[B.FENCE].transparent = true;
// variantes de textura (escolhidas por posição para quebrar a repetição)
export const VARIANTS = { grass_top: 3, dirt: 2, stone: 3, sand: 2, leaves: 2, cobble: 2, blossom: 2 };

export const isBed = (id) => (id >= B.BED_RED && id <= B.BED_YELLOW) || (id >= B.BED_RED_HEAD && id <= B.BED_YELLOW_HEAD);
export const bedColor = (id) => (id >= B.BED_RED_HEAD ? id - B.BED_RED_HEAD + B.BED_RED : id); // id do pé da cama da mesma cor
export const isSolidBlock = (id) => id !== B.AIR && !BLOCKS[id]?.nonSolid;
export const isTransparent = (id) => id === B.AIR || !!BLOCKS[id]?.transparent;
