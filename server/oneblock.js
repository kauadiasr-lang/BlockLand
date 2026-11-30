// One Block: um bloco no céu que se renova. Cada quebra rende blocos do tipo que caiu; a cada fase o bloco muda de "bioma" e a ILHA CRESCE.
// Cooperativo (até 8 jogadores no mesmo bloco). Ao fim de cada fase aparece um CHEFE com vida compartilhada; derrotá-lo abre a próxima fase.
// Melhorias: ilha que cresce (shared/oneblock.js), chefes, picareta evolutiva (comprada com blocos), blocos especiais (dourado, surpresa, frenesi).
import { BaseRoom } from './rooms.js';
import { B } from '../shared/blocks.js';
import { CFG } from '../shared/physics.js';
import { OB_PHASES, PICKS, FRENZY, SPECIALS, islandBlocks } from '../shared/oneblock.js';

export const OB = { reach: 6, goal: OB_PHASES.at(-1).until, chestEvery: 15, ended: 10, maxBlocks: 999, special: { frenzy: 0.03, surprise: 0.06, gold: 0.1 } };
const POOLS = [
  [[B.GRASS, 4], [B.DIRT, 4], [B.LOG, 3], [B.LEAVES, 2], [B.SAND, 1.5]],
  [[B.STONE, 5], [B.COBBLE, 4], [B.IRON, 1.5], [B.PLANKS, 2], [B.BRICK, 1]],
  [[B.GOLD, 1], [B.GLASS, 2], [B.BLOSSOM, 2], [B.STONE_BRICK, 3], [B.WOOL_PURPLE, 1.5], [B.WOOL_BLUE, 1.5], [B.ICE, 1]],
  [[B.OBSIDIAN, 3], [B.DIAMOND, 1], [B.EMERALD, 1], [B.LAMP, 1], [B.TNT, 0.5], [B.PAD, 0.7]],
  [[B.DIAMOND, 2], [B.EMERALD, 2], [B.GOLD, 2], [B.OBSIDIAN, 2], [B.LAMP, 1], [B.CHEST, 0.5]],
];
export const PHASES = OB_PHASES.map((p, i) => ({ name: p.name, until: p.until, pool: POOLS[i] }));
const pick = (pool) => { const t = pool.reduce((s, e) => s + e[1], 0); let r = Math.random() * t; for (const [id, w] of pool) { if ((r -= w) < 0) return id; } return pool[0][0]; };
const key = (x, y, z) => `${x},${y},${z}`;
const spawnAt = (top) => ({ x: 0.5 + (Math.random() - 0.5) * 3, y: top + 1, z: 0.5 + (Math.random() - 0.5) * 3 });

export class OneBlockRoom extends BaseRoom {
  levelId = 'oneblock';
  maxClients = 8;
  onCreate(o) {
    super.onCreate(o);
    this.state.phase = 'playing'; this.state.timer = 0; this.state.info = PHASES[0].name; this.state.winner = '';
    this.breaks = 0; this.ending = 0; this.ph = 0; this.boss = null; this.special = ''; this.frenzyLeft = 0; this.nextSpecial = '';
    this.state.bossHp = 0; this.state.bossMax = 0; this.state.special = ''; this.state.frenzy = 0;
    this.onMessage('obUpgrade', (c) => this.upgrade(c));
    this.grow(0);
  }
  spawnFor() { return this.world.meta.spawn; }
  afterJoin(client, p) { Object.assign(p, { cp: B.DIRT, wool: 8, score: 0, pick: 0 }); this.teleport(client.sessionId, spawnAt(this.world.meta.top)); }
  onHit() {}

  // ---------- a ilha cresce a cada fase (os blocos do cenário são do mapa: não quebram) ----------
  grow(ph) {
    const list = islandBlocks(this.world, ph); if (!list.length) return 0;
    for (let i = 0; i < list.length; i += 4) { this.world.set(list[i], list[i + 1], list[i + 2], list[i + 3]); this.edits.set(key(list[i], list[i + 1], list[i + 2]), list[i + 3]); } // this.edits: quem entra depois recebe a ilha já crescida
    for (let i = 0; i < list.length; i += 4000) this.broadcast('blocks', { list: list.slice(i, i + 4000) });
    return list.length / 4;
  }

  inReach(p, x, y, z) { return Math.hypot(p.x - (x + 0.5), p.y + 1.6 - (y + 0.5), p.z - (z + 0.5)) <= OB.reach; }
  cdOf(p) { return PICKS[Math.min(p.pick | 0, PICKS.length - 1)].cd * (this.frenzyLeft > 0 ? FRENZY.cdMul : 1); } // ms entre quebras: a picareta e o frenesi aceleram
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
    if (!this.rate(c.sessionId, 'obhit', this.cdOf(p) * 0.75)) return; // limite do servidor (o cliente já respeita o mesmo intervalo)
    if (this.boss) { this.hitBoss(c, p); return; }
    const bl = this.world.meta.block, pk = PICKS[p.pick | 0], spec = this.special, frenzy = this.frenzyLeft > 0;
    const gain = pk.mult * (frenzy ? FRENZY.mult : 1) * (spec === 'gold' ? SPECIALS.gold.mult : 1);
    this.breaks++; this.state.timer = this.breaks; p.score++; p.wool = Math.min(OB.maxBlocks, p.wool + gain); p.cp = id;
    this.broadcast('obBreak', { x: bl.x + 0.5, y: bl.y + 0.5, z: bl.z + 0.5, id, by: c.sessionId, gain, special: spec });
    this.special = ''; this.state.special = '';
    if (spec === 'gold') c.send('coins', { amount: 4 + this.ph * 2, why: 'bloco dourado' });
    else if (spec === 'surprise') this.treasure(c, p, this.ph, 2);
    else if (spec === 'frenzy') this.startFrenzy(p);
    if (this.breaks % OB.chestEvery === 0) this.treasure(c, p, this.ph, 1);
    if (this.breaks >= OB_PHASES[this.ph].until) { this.startBoss(); return; } // fim da fase: o bloco vira um chefe
    this.renew();
  }

  // O bloco mágico se renova: normalmente um bloco do bioma; às vezes um bloco ESPECIAL (frenesi, surpresa, dourado) com aura no cliente.
  renew() {
    const bl = this.world.meta.block; let sp = this.nextSpecial; this.nextSpecial = '';
    if (!sp) { const r = Math.random(), s = OB.special; sp = r < s.frenzy ? 'frenzy' : r < s.frenzy + s.surprise ? 'surprise' : r < s.frenzy + s.surprise + s.gold ? 'gold' : ''; }
    this.special = sp; this.state.special = sp; this.state.info = PHASES[this.ph].name;
    this.setBlock(bl.x, bl.y, bl.z, sp ? SPECIALS[sp].block : pick(PHASES[this.ph].pool));
  }

  // ---------- chefe da fase ----------
  startBoss() {
    const def = OB_PHASES[this.ph].boss, bl = this.world.meta.block; let n = 0; this.state.players.forEach(() => n++);
    const hp = Math.round(def.hp * (1 + 0.3 * Math.max(0, n - 1))); // mais jogadores, chefe mais forte
    this.boss = { hp, max: hp, name: def.name }; this.special = ''; this.state.special = 'boss'; this.state.bossHp = hp; this.state.bossMax = hp;
    this.setBlock(bl.x, bl.y, bl.z, def.block);
    this.broadcast('obBoss', { name: def.name, hp, max: hp, n: this.ph + 1 });
    this.broadcast('chat', { from: '*', text: `${def.name} apareceu! Quebrem o bloco juntos para derrotá-lo.` });
  }
  hitBoss(c, p) {
    const bl = this.world.meta.block, b = this.boss, dmg = PICKS[p.pick | 0].mult * (this.frenzyLeft > 0 ? FRENZY.mult : 1);
    b.hp = Math.max(0, b.hp - dmg); this.state.bossHp = b.hp; p.score++; p.wool = Math.min(OB.maxBlocks, p.wool + 1);
    this.broadcast('obBossHit', { x: bl.x + 0.5, y: bl.y + 0.5, z: bl.z + 0.5, hp: b.hp, max: b.max, dmg, by: c.sessionId });
    if (b.hp <= 0) this.defeatBoss(c, p);
  }
  defeatBoss(c, p) {
    const b = this.boss, ph = this.ph; this.boss = null; this.state.bossHp = 0; this.state.bossMax = 0; this.state.special = '';
    this.broadcast('obBossDown', { name: b.name, by: c.sessionId });
    this.broadcast('chat', { from: '*', text: `${p.name} deu o golpe final em ${b.name}!` });
    this.state.players.forEach((q, id) => { const cl = this.clients.find((x) => x.sessionId === id); if (cl) this.treasure(cl, q, ph, 3); }); // baú grande para TODOS (é cooperativo)
    if (ph >= OB_PHASES.length - 1) { this.win(); return; }
    this.ph++; this.grow(this.ph); this.state.info = PHASES[this.ph].name;
    this.broadcast('obPhase', { n: this.ph + 1, name: PHASES[this.ph].name }); this.broadcast('chat', { from: '*', text: `Nova fase: ${PHASES[this.ph].name}! A ilha cresceu.` });
    this.renew();
  }

  // ---------- picareta evolutiva (U ou E): cada nível custa blocos e rende mais por quebra, mais dano no chefe e quebra mais rápida ----------
  upgrade(c) {
    const p = this.state.players.get(c.sessionId); if (!p || this.state.phase !== 'playing' || !this.rate(c.sessionId, 'obup', 250)) return;
    const lv = p.pick | 0; if (lv >= PICKS.length - 1) { c.send('deny', { text: 'Sua picareta já está no nível máximo!' }); return; }
    const nx = PICKS[lv + 1]; if (p.wool < nx.cost) { c.send('deny', { text: `Faltam ${nx.cost - p.wool} blocos para a picareta de ${nx.name}.` }); return; }
    p.wool -= nx.cost; p.pick = lv + 1;
    c.send('obPick', { level: p.pick, name: nx.name }); this.broadcast('chat', { from: '*', text: `${p.name} evoluiu a picareta para ${nx.name}!` });
  }

  // ---------- frenesi: por FRENZY.secs todos ganham em dobro, causam dano em dobro e quebram mais rápido ----------
  startFrenzy(p) {
    this.frenzyLeft = FRENZY.secs; this.state.frenzy = FRENZY.secs;
    this.broadcast('obFrenzy', { on: true, secs: FRENZY.secs }); this.broadcast('chat', { from: '*', text: `${p.name} ativou o FRENESI! Ganhos e dano em dobro por ${FRENZY.secs}s.` });
  }

  treasure(c, p, ph, mult = 1) {
    const r = Math.random(); let text;
    if (r < 0.4) { const n = (10 + ph * 4) * mult; p.wool = Math.min(OB.maxBlocks, p.wool + n); text = `+${n} blocos`; }
    else if (r < 0.65) { p.boost = 40; text = 'Velocidade por 40s'; }
    else { const coins = (6 + ph * 5) * mult; c.send('coins', { amount: coins, why: 'tesouro do bloco' }); text = `${coins} moedas`; }
    c.send('treasure', { text, big: mult > 1 }); this.broadcast('chat', { from: '*', text: `${p.name} achou um tesouro: ${text}` });
  }
  win() {
    this.state.phase = 'ended'; this.state.timer = this.breaks; this.state.winner = 'all'; this.ending = OB.ended; this.frenzyLeft = 0; this.state.frenzy = 0;
    this.state.players.forEach((p, id) => { this.clients.find((c) => c.sessionId === id)?.send('coins', { amount: 40 + p.score, why: 'Vitória do One Block' }); });
    this.broadcast('results', { solo: true, winner: '', winnerName: 'Vocês zeraram o One Block', coop: true });
    this.broadcast('chat', { from: '*', text: 'Vitória! O bloco chegou ao fim. Recomeçando...' });
  }
  reset() {
    this.world = this.buildWorld(); this.edits.clear(); this.placed.clear(); this.breaks = 0; this.ph = 0; this.boss = null; this.special = ''; this.frenzyLeft = 0; this.nextSpecial = '';
    Object.assign(this.state, { timer: 0, info: PHASES[0].name, winner: '', phase: 'playing', bossHp: 0, bossMax: 0, special: '', frenzy: 0 });
    this.broadcast('reset', {}); this.grow(0);
    this.state.players.forEach((p, id) => { Object.assign(p, { cp: B.DIRT, wool: 8, score: 0, pick: 0 }); this.teleport(id, spawnAt(this.world.meta.top)); });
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
    if (this.frenzyLeft > 0) { this.frenzyLeft = Math.max(0, this.frenzyLeft - dt); this.state.frenzy = Math.ceil(this.frenzyLeft); if (this.frenzyLeft === 0) this.broadcast('obFrenzy', { on: false }); }
  }
}
