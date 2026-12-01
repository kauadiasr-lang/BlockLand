// One Block: o mundo vivo. A grama se espalha para terra com luz (e morre sem luz), plantações crescem, mudas viram árvores.
// Mantém uma lista dos blocos "que mudam" e dá a cada um uma chance por segundo (barato mesmo com ilha grande).
import { B } from '../shared/blocks.js';
import { cropNext } from '../shared/survival.js';

export const GROW = { every: 1, spread: 1 / 14, die: 1 / 4, crop: 1 / 22, sapling: 1 / 35, minLight: 9, trunk: [4, 5] };
const isCrop = (id) => id >= B.WHEAT_0 && id <= B.POTATO_2 && cropNext(id) !== 0;
const tickable = (id) => id === B.GRASS || id === B.DIRT || id === B.FARMLAND || id === B.SAPLING || isCrop(id);
const NB = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class GrowthSystem {
  constructor(room) { this.room = room; this.set = new Map(); this.t = 0; this.rnd = Math.random; }
  track(x, y, z, id) { const k = `${x},${y},${z}`; if (tickable(id)) this.set.set(k, [x, y, z]); else this.set.delete(k); }
  tallClear(x, y, z, h) { const w = this.room.world; for (let i = 1; i <= h; i++) if (w.solid(x, y + i, z)) return false; return true; }
  tree(x, y, z) { // y = muda; precisa de espaço livre em cima e em volta da copa
    const R = this.room, w = R.world, h = this.rnd() < 0.5 ? 4 : 5, top = y + h;
    for (let i = 0; i < h; i++) { const b = w.get(x, y + i, z); if (i > 0 && b !== B.AIR && b !== B.TALL_GRASS && b !== B.TUFT) return false; }
    for (let dy = h - 2; dy <= h + 1; dy++) { const r = dy >= h ? 1 : 2; for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) { if (dx === 0 && dz === 0 && dy < h) continue; if (Math.abs(dx) === r && Math.abs(dz) === r && (dy === h + 1 || this.rnd() < 0.4)) continue; if (w.get(x + dx, y + dy, z + dz) === B.AIR) R.setBlock(x + dx, y + dy, z + dz, B.LEAVES); } }
    for (let i = 0; i < h; i++) R.setBlock(x, y + i, z, B.LOG);
    return true;
  }
  step() {
    const R = this.room, w = R.world;
    for (const [k, [x, y, z]] of [...this.set]) {
      const id = w.get(x, y, z);
      if (!tickable(id)) { this.set.delete(k); continue; }
      const above = w.get(x, y + 1, z), cover = w.solid(x, y + 1, z) && above !== B.TORCH;
      if (id === B.GRASS) {
        if (cover && this.rnd() < GROW.die) R.setBlock(x, y, z, B.DIRT); // sem luz embaixo de um bloco, a grama morre
        continue;
      }
      if (id === B.DIRT) {
        if (cover || this.rnd() > GROW.spread) continue;
        const near = [-1, 0, 1].some((dy) => NB.some(([dx, dz]) => w.get(x + dx, y + dy, z + dz) === B.GRASS));
        if (near && R.lightAt(x, y + 1, z) >= GROW.minLight) R.setBlock(x, y, z, B.GRASS);
        continue;
      }
      if (id === B.FARMLAND) { if (cover) R.setBlock(x, y, z, B.DIRT); continue; }
      if (id === B.SAPLING) {
        if (this.rnd() < GROW.sapling && R.lightAt(x, y, z) >= GROW.minLight) { const below = w.get(x, y - 1, z); this.tree(x, y, z); if (w.get(x, y, z) === B.LOG && below === B.FARMLAND) R.setBlock(x, y - 1, z, B.DIRT); }
        continue;
      }
      if (this.rnd() < GROW.crop && R.lightAt(x, y, z) >= GROW.minLight) R.setBlock(x, y, z, cropNext(id)); // plantação
    }
  }
  update(dt) { this.t += dt; if (this.t >= GROW.every) { this.t = 0; this.step(); } }
}
