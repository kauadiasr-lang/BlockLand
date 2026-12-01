// One Block (sobrevivência): as fases do bloco mágico e as recompensas dos baús. A ilha NÃO cresce sozinha: quem a constrói é o jogador,
// com os blocos que o bloco mágico solta (como no One Block do Minecraft). As fases só mudam o que o bloco mágico mostra e solta.
import { B } from './blocks.js';
import { IT } from './survival.js';

export const OB_TOP = 20;                 // altura do chão da ilha inicial (o bloco mágico fica em (0, OB_TOP, 0))
// pool = blocos que o bloco mágico mostra (peso); o jogador recebe o próprio bloco (cultivos e mato soltam sementes e comida)
export const OB_PHASES = [
  { name: 'Planície', until: 40, pool: [[B.GRASS, 5], [B.DIRT, 4], [B.LOG, 4], [B.LEAVES, 3], [B.SAND, 1.5], [B.SAPLING, 1.6], [B.TUFT, 2], [B.CHEST, 0.5]] },
  { name: 'Mina', until: 90, pool: [[B.STONE, 5], [B.COBBLE, 4], [B.COAL_ORE, 2.2], [B.IRON_ORE, 1.3], [B.DIRT, 1.5], [B.LOG, 2], [B.PLANKS, 1.2], [B.SAND, 1], [B.CHEST, 0.8]] },
  { name: 'Campo', until: 145, pool: [[B.GRASS, 3], [B.DIRT, 2], [B.WHEAT_3, 2.2], [B.CARROT_2, 1.8], [B.POTATO_2, 1.8], [B.LOG, 2], [B.LEAVES, 2], [B.WOOL_WHITE, 1.8], [B.IRON_ORE, 1], [B.GOLD_ORE, 0.6], [B.SAPLING, 1], [B.CHEST, 0.9]] },
  { name: 'Abismo', until: 195, pool: [[B.OBSIDIAN, 2.5], [B.STONE, 3], [B.COAL_ORE, 2], [B.IRON_ORE, 2], [B.GOLD_ORE, 1.2], [B.DIAMOND_ORE, 0.8], [B.GLASS, 1], [B.CHEST, 1]] },
  { name: 'Final', until: 240, pool: [[B.DIAMOND_ORE, 1.5], [B.GOLD_ORE, 1.5], [B.OBSIDIAN, 2], [B.EMERALD, 0.6], [B.STONE_BRICK, 1.5], [B.LOG, 1], [B.CHEST, 1.5]] },
];
export const phaseIndexOf = (breaks) => { const i = OB_PHASES.findIndex((p) => breaks < p.until); return i < 0 ? OB_PHASES.length - 1 : i; };

// recompensas do baú (o bloco mágico às vezes vira um baú): [item, mínimo, máximo, peso]; cada baú dá 4 pilhas sorteadas
export const LOOT = [
  [[B.LOG, 2, 4, 3], [B.DIRT, 3, 6, 2], [IT.APPLE, 1, 2, 2], [B.SAPLING, 1, 2, 2], [IT.SEEDS, 2, 4, 3], [B.WOOL_WHITE, 1, 2, 1.5], [IT.STICK, 2, 4, 2]],
  [[B.COBBLE, 6, 12, 3], [IT.COAL, 2, 5, 3], [B.IRON_ORE, 1, 3, 2], [IT.STICK, 3, 6, 2], [B.SAND, 3, 6, 1.5], [IT.BREAD, 1, 2, 2], [B.TORCH, 2, 4, 2]],
  [[IT.CARROT, 2, 4, 2], [IT.POTATO, 2, 4, 2], [IT.GOLD_INGOT, 1, 2, 1.5], [B.WOOL_WHITE, 3, 4, 2], [IT.IRON_INGOT, 1, 3, 2], [IT.STEAK, 1, 2, 2], [IT.COAL, 2, 4, 2]],
  [[IT.DIAMOND, 1, 2, 1.5], [IT.GOLD_INGOT, 2, 4, 2], [B.OBSIDIAN, 2, 4, 2], [IT.IRON_INGOT, 2, 4, 2.5], [IT.GUNPOWDER, 1, 3, 1.5], [IT.STEAK, 2, 3, 2]],
  [[IT.DIAMOND, 2, 4, 2], [IT.EMERALD, 1, 3, 1.5], [B.OBSIDIAN, 3, 6, 2], [IT.GOLD_INGOT, 3, 6, 2], [IT.IRON_INGOT, 3, 6, 2], [IT.STEAK, 3, 5, 2]],
];
