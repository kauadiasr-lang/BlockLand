// One Block: um bloco no céu que se renova. Cada quebra rende um bloco do tipo que caiu; a cada fase o bloco muda de "bioma".
// Cooperativo (até 8 jogadores no mesmo bloco). Tesouros a cada 15 quebras; ao chegar em 240 quebras, vitória e recomeço.
import { BaseRoom } from './rooms.js';
import { B } from '../shared/blocks.js';
import { CFG } from '../shared/physics.js';

export const OB = { reach: 6, goal: 240, chestEvery: 15, ended: 10, maxBlocks: 999 };
export const PHASES = [
  { name: 'Planície', until: 40, pool: [[B.GRASS, 4], [B.DIRT, 4], [B.LOG, 3], [B.LEAVES, 2], [B.SAND, 1.5]] },
  { name: 'Mina', until: 90, pool: [[B.STONE, 5], [B.COBBLE, 4], [B.IRON, 1.5], [B.PLANKS, 2], [B.BRICK, 1]] },
  { name: 'Tesouros', until: 145, pool: [[B.GOLD, 1], [B.GLASS, 2], [B.BLOSSOM, 2], [B.STONE_BRICK, 3], [B.WOOL_PURPLE, 1.5], [B.WOOL_BLUE, 1.5], [B.ICE, 1]] },
  { name: 'Abismo', until: 195, pool: [[B.OBSIDIAN, 3], [B.DIAMOND, 1], [B.EMERALD, 1], [B.LAMP, 1], [B.TNT, 0.5], [B.PAD, 0.7]] },
  { name: 'Final', until: 240, pool: [[B.DIAMOND, 2], [B.EMERALD, 2], [B.GOLD, 2], [B.OBSIDIAN, 2], [B.LAMP, 1], [B.CHEST, 0.5]] },
];
const phaseOf = (n) => { const i = PHASES.findIndex((p) => n < p.until); return i < 0 ? PHASES.length - 1 : i; };
const pick = (pool) => { const t = pool.reduce((s, e) => s + e[1], 0); let r = Math.random() * t; for (const [id, w] of pool) { if ((r -= w) < 0) return id; } return pool[0][0]; };
const key = (x, y, z) => `${x},${y},${z}`;

export class OneBlockRoom extends BaseRoom {
  levelId = 'oneblock';
  maxClients = 8;
  onCreate(o) {
    super.onCreate(o);
    this.state.phase = 'playing'; this.state.timer = 0; this.state.info = PHASES[0].name; this.state.winner = '';
    this.breaks = 0; this.ending = 0;
  }
  spawnFor() { return this.world.meta.spawn; }
  afterJoin(client, p) { Object.assign(p, { cp: B.DIRT, wool: 8, score: 0 }); this.teleport(client.sessionId, { x: 0.5 + (Math.random() - 0.5) * 3, y: this.world.meta.top + 1, z: 0.5 + (Math.random() - 0.5) * 3 }); }
  onHit() {}

  inReach(p, x, y, z) { return Math.hypot(p.x - (x + 0.5), p.y + 1.6 - (y + 0.5), p.z - (z + 0.5)) <= OB.reach; }
  onBreak(c, m) {
    const p = this.state.players.get(c.sessionId); if (!p || this.state.phase !== 'playing') return;
    const x = Math.floor(m?.x), y = Math.floor(m?.y), z = Math.floor(m?.z); if (![x, y, z].every(Number.isFinite)) return;
    const id = this.world.get(x, y, z); if (id === B.AIR || !this.inReach(p, x, y, z)) return;
    const bl = this.world.meta.block;
    if (x === bl.x && y === bl.y && z === bl.z) { this.breakCenter(c, p, id); return; }
    if (this.placed.has(key(x, y, z))) { this.placed.delete(key(x, y, z)); this.setBlock(x, y, z, B.AIR); p.wool = Math.min(OB.maxBlocks, p.wool + 1); p.cp = id; }
    else c.send('deny', { text: 'Só dá para quebrar o bloco mágico e os blocos que você pôs.' });
  }
  breakCenter(c, p, id) {
    const bl = this.world.meta.block, before = phaseOf(this.breaks);
    this.breaks++; this.state.timer = this.breaks; p.score++; p.wool = Math.min(OB.maxBlocks, p.wool + 1); p.cp = id;
    const ph = phaseOf(this.breaks), pool = PHASES[ph].pool;
    this.broadcast('obBreak', { x: bl.x + 0.5, y: bl.y + 0.5, z: bl.z + 0.5, id, by: c.sessionId });
    if (this.breaks >= OB.goal) { this.win(); return; }
    this.setBlock(bl.x, bl.y, bl.z, pick(pool)); this.state.info = PHASES[ph].name;
    if (ph !== before) { this.broadcast('obPhase', { n: ph + 1, name: PHASES[ph].name }); this.broadcast('chat', { from: '*', text: `Nova fase: ${PHASES[ph].name}!` }); }
    if (this.breaks % OB.chestEvery === 0) this.treasure(c, p, ph);
  }
  treasure(c, p, ph) {
    const r = Math.random(); let text;
    if (r < 0.4) { const n = 10 + ph * 4; p.wool = Math.min(OB.maxBlocks, p.wool + n); text = `+${n} blocos`; }
    else if (r < 0.65) { p.boost = 40; text = 'Velocidade por 40s'; }
    else { const coins = 6 + ph * 5; c.send('coins', { amount: coins, why: 'tesouro do bloco' }); text = `${coins} moedas`; }
    c.send('treasure', { text }); this.broadcast('chat', { from: '*', text: `${p.name} achou um tesouro: ${text}` });
  }
  win() {
    this.state.phase = 'ended'; this.state.timer = this.breaks; this.state.winner = 'all'; this.ending = OB.ended;
    this.state.players.forEach((p, id) => { this.clients.find((c) => c.sessionId === id)?.send('coins', { amount: 40 + p.score, why: 'Vitória do One Block' }); });
    this.broadcast('results', { solo: true, winner: '', winnerName: 'Vocês zeraram o One Block', coop: true });
    this.broadcast('chat', { from: '*', text: 'Vitória! O bloco chegou ao fim. Recomeçando...' });
  }
  reset() {
    this.world = this.level.build(); this.edits.clear(); this.placed.clear(); this.breaks = 0; this.state.timer = 0; this.state.info = PHASES[0].name; this.state.winner = ''; this.state.phase = 'playing';
    this.broadcast('reset', {});
    this.state.players.forEach((p, id) => { Object.assign(p, { cp: B.DIRT, wool: 8, score: 0 }); this.teleport(id, { x: 0.5 + (Math.random() - 0.5) * 3, y: this.world.meta.top + 1, z: 0.5 + (Math.random() - 0.5) * 3 }); });
  }
  onPlace(c, m) {
    const p = this.state.players.get(c.sessionId); if (!p || this.state.phase !== 'playing' || p.wool <= 0) return;
    const x = Math.floor(m?.x), y = Math.floor(m?.y), z = Math.floor(m?.z); if (![x, y, z].every(Number.isFinite) || !this.world.inBounds(x, y, z) || this.world.get(x, y, z) !== B.AIR) return;
    if (!this.inReach(p, x, y, z)) return;
    const bl = this.world.meta.block; if (x === bl.x && y === bl.y && z === bl.z) return;
    if (![[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(([dx, dy, dz]) => this.world.solid(x + dx, y + dy, z + dz))) return;
    let blocked = false; this.state.players.forEach((q) => { if (q.x + CFG.halfW > x && q.x - CFG.halfW < x + 1 && q.z + CFG.halfW > z && q.z - CFG.halfW < z + 1 && q.y + CFG.height > y && q.y < y + 1) blocked = true; });
    if (blocked) return;
    const id = p.cp > 0 && p.cp !== B.LAVA ? p.cp : B.DIRT; this.placed.add(key(x, y, z)); p.wool--; this.setBlock(x, y, z, id === B.CHEST || id === B.TNT ? B.COBBLE : id);
  }
  onVoid(id) { const p = this.state.players.get(id); if (p) p.wool = Math.max(0, p.wool - 2); this.teleport(id, { x: 0.5, y: this.world.meta.top + 1, z: 0.5 }); }
  update(dt) {
    if (this.state.phase === 'ended') { this.ending -= dt; if (this.ending <= 0) this.reset(); }
  }
}
