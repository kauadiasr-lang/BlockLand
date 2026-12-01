// One Block: os mobs (criaturas). Definições compartilhadas entre servidor (IA, física, drops) e cliente (modelos e animação).
// Começa com 5: vaca, ovelha e galinha (passivos, cada um com um comportamento) e zumbi e creeper (hostis, bem diferentes entre si).
import { B } from './blocks.js';
import { IT } from './survival.js';

export const MOB = { COW: 0, SHEEP: 1, CHICKEN: 2, ZOMBIE: 3, CREEPER: 4 };
// st (estado enviado ao cliente): bits
export const ST = { MOVING: 1, HURT: 2, FUSE: 4, BURN: 8, EAT: 16 };
// drops: [item, mínimo, máximo]; rare: [item, chance]
export const MOBS = [
  { id: MOB.COW, name: 'Vaca', hp: 10, speed: 2.0, hostile: false, drops: [[IT.LEATHER, 0, 2], [IT.BEEF, 1, 3]], weight: 3 },
  { id: MOB.SHEEP, name: 'Ovelha', hp: 8, speed: 2.1, hostile: false, drops: [[B.WOOL_WHITE, 1, 2], [IT.MUTTON, 1, 2]], weight: 4 },
  { id: MOB.CHICKEN, name: 'Galinha', hp: 4, speed: 2.4, hostile: false, drops: [[IT.FEATHER, 0, 2], [IT.CHICKEN, 1, 1]], weight: 3 },
  { id: MOB.ZOMBIE, name: 'Zumbi', hp: 20, speed: 2.9, hostile: true, dmg: 3, drops: [[IT.ROTTEN, 0, 2]], rare: [[IT.IRON_INGOT, 0.05], [IT.CARROT, 0.06], [IT.POTATO, 0.06]], weight: 65 },
  { id: MOB.CREEPER, name: 'Creeper', hp: 20, speed: 2.6, hostile: true, drops: [[IT.GUNPOWDER, 1, 2]], weight: 35 },
];
export const CREEPER = { fuse: 1.5, trigger: 2.4, cancel: 6.5, radius: 2.6, maxDmg: 18 };
export const ZOMBIE = { sight: 18, reach: 1.45, cooldown: 1.1, burn: 1, burnEvery: 1 };
export const MOB_CAPS = { total: 18, passiveMax: 9, hostileBase: 2 };
export const SPAWN = { every: 1.2, minDist: 7, maxDist: 28, passiveMinDist: 4 };
export const mobDef = (type) => MOBS[type];
