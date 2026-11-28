// Skywars: cada jogador começa na sua ilha com baús; junte equipamento, faça pontes de lã e derrube os outros no vazio. Último vivo vence.
// Reaproveita o combate, os blocos e a TNT do Bedwars (SkywarsRoom herda de BedwarsRoom, sem camas, equipes ou loja).
import { BedwarsRoom, Player, BW } from './rooms.js';
import { Brain } from './bots.js';
import { PRESETS, sanitizeLook } from '../shared/looks.js';
import { newBody } from '../shared/physics.js';
import { B } from '../shared/blocks.js';

export const SW = { refill: [150, 300, 450], wait: 15, solo: 22, ended: 10, timeLimit: 600, bots: 6, protect: 4, startWool: 12, chestReach: 4.2 };
const NAMES = ['Zeca Bot', 'Lia Bot', 'Beto Bot', 'Nina Bot', 'Tito Bot', 'Duda Bot', 'Caio Bot'];
const TABLE = {
  1: [['wool', 16, 4], ['stone_sword', 1, 2], ['chain_armor', 1, 2], ['apple', 1, 2], ['tnt', 1, 1], ['obsidian', 4, 1]],
  2: [['iron_sword', 2, 3], ['diamond_sword', 3, 1], ['iron_armor', 2, 3], ['diamond_armor', 3, 1], ['tnt', 2, 2], ['apple', 2, 2], ['wool', 24, 3], ['obsidian', 4, 1]],
};
const LABEL = { wool: 'Lã', stone_sword: 'Espada de pedra', iron_sword: 'Espada de ferro', diamond_sword: 'Espada de diamante', chain_armor: 'Armadura de malha', iron_armor: 'Armadura de ferro', diamond_armor: 'Armadura de diamante', apple: 'Maçã dourada', tnt: 'TNT', obsidian: 'Obsidiana' };

class SkyBrain extends Brain {
  constructor(room, id, idx) { super(room, id, idx); this.mode = 'loot'; this.chestT = 0; }
  nearestChest(p) {
    const r = this.room; let best = null, bd = 1e9;
    r.world.meta.chests.forEach((c) => { const k = `${c.x},${c.y},${c.z}`; if (r.opened.has(k)) return; const d = Math.hypot(c.x + 0.5 - p.x, c.z + 0.5 - p.z); const reach = d < 8 || (p.wool >= d * 0.9 && ((r.elapsed > 22 && c.tier === 2) || r.elapsed > 75)); if (reach && d < bd) { bd = d; best = c; } });
    return best && [best, bd];
  }
  think(dt) {
    const r = this.room, p = r.state.players.get(this.id), b = r.bodies.get(this.id), inp = r.inputs.get(this.id);
    if (!p || !b || !inp) return;
    if (!p.alive || p.spectator) { inp.mx = inp.mz = 0; inp.jump = false; return; }
    this.hitT -= dt; this.placeT -= dt; this.modeT += dt; this.buyT -= dt;
    if (this.buyT <= 0) { this.buyT = 1; if (p.hp < 10 && p.apples > 0) r.onEat(this.fake); }
    const foes = []; r.state.players.forEach((q, id) => { if (id !== this.id && q.alive && !q.spectator) foes.push([id, q, Math.hypot(q.x - p.x, q.z - p.z)]); });
    foes.sort((a, c) => a[2] - c[2]);
    const close = foes[0] && foes[0][2] < 6 && Math.abs(foes[0][1].y - p.y) < 3 ? foes[0] : null;
    if (close && r.elapsed > 16) { // luta quando alguém chega perto
      const d = this.attack(p, close[0], close[1], inp); if (d > 1.7) this.go(p, b, inp, close[1].x, close[1].z, p.wool > 0); else inp.mx = inp.mz = 0; if (d < 3 && this.rnd() < 0.02) inp.jump = true; this.last = [p.x, p.z]; return;
    }
    const ch = this.nearestChest(p), home = r.meta.spawns[r.island.get(this.id)];
    // migalhas do caminho: sem lã e sem baú ao alcance, volta pela própria ponte até a ilha de origem
    if (b.onGround && home && Math.hypot(p.x - home.x, p.z - home.z) > 6 && (!this.trail.length || Math.hypot(this.trail[this.trail.length - 1][0] - p.x, this.trail[this.trail.length - 1][1] - p.z) > 1.3)) { this.trail.push([p.x, p.z]); if (this.trail.length > 300) this.trail.shift(); }
    if (home && Math.hypot(p.x - home.x, p.z - home.z) < 5) this.trail.length = 0;
    if (!ch && p.wool < 4 && this.trail.length) { const tp = this.trail[this.trail.length - 1]; if (Math.hypot(tp[0] - p.x, tp[1] - p.z) < 0.9) this.trail.pop(); this.go(p, b, inp, tp[0], tp[1], false); this.last = [p.x, p.z]; return; }
    if (ch && (this.mode === 'loot' || r.elapsed < 45 + this.idx * 6)) {
      const [c, d] = ch; const tx = c.x + 0.5, tz = c.z + 0.5;
      if (d < 2.6) { inp.mx = inp.mz = 0; inp.ay = Math.atan2(-(tx - p.x), -(tz - p.z)); inp.ap = 0.3; if (this.placeT <= 0) { this.placeT = 0.3; r.openChest(this.fake, { x: c.x, y: c.y, z: c.z }); } }
      else this.go(p, b, inp, tx, tz, p.wool > 0);
    } else if (r.elapsed < 28) { inp.mx = inp.mz = 0; // espera abrir a hora: ninguém sai caçando nos primeiros segundos
    } else { // caça o jogador mais próximo (faz ponte de lã)
      this.mode = 'hunt'; const t = foes[0]; if (!t) { inp.mx = inp.mz = 0; return; }
      const d = this.attack(p, t[0], t[1], inp); if (d > 1.7) this.go(p, b, inp, t[1].x, t[1].z, p.wool > 0); else inp.mx = inp.mz = 0;
    }
    this.last = [p.x, p.z];
  }
}

export class SkywarsRoom extends BedwarsRoom {
  levelId = 'skywars';
  maxClients = 8;
  onCreate(o) {
    super.onCreate(o);
    this.opened = new Set(); this.island = new Map(); this.refillIdx = 0;
    this.onMessage('openChest', (c, m) => this.openChest(c, m));
  }
  onBuy() {} onUpgrade() {} // sem loja
  spawnFor(p) { if (this.state.phase === 'playing' && this.island.has(this.sessionKey(p))) return this.world.meta.spawns[this.island.get(this.sessionKey(p))]; return this.lobbySpawn(); }
  sessionKey(p) { for (const [id, q] of this.state.players) if (q === p) return id; return ''; }
  afterJoin(client, p) { if (this.state.phase === 'playing') { p.spectator = true; p.alive = false; this.teleport(client.sessionId, { x: 0.5, y: 42, z: 0.5 }); } }

  startGame() {
    this.clearBots(); this.world = this.level.build(); this.edits.clear(); this.placed.clear(); this.meta = this.world.meta; this.opened.clear(); this.island.clear(); this.fuses = []; this.lastHit.clear();
    this.broadcast('reset', {}); this.state.teams.clear();
    const humans = [...this.state.players.keys()];
    if (humans.length === 1) this.fillBots();
    const ids = [...this.state.players.keys()].sort(() => Math.random() - 0.5);
    ids.forEach((id, i) => {
      const p = this.state.players.get(id); this.island.set(id, i);
      Object.assign(p, { team: `p${i}`, hp: 20, alive: true, spectator: false, iron: 0, gold: 0, diamond: 0, emerald: 0, obsidian: 0, wool: SW.startWool, apples: 0, tnt: 0, sword: 0, armor: 0, kills: 0, finals: 0, bedsBroken: 0, shield: 0 });
    });
    this.state.winner = ''; this.state.info = ''; this.state.bwEvent = ''; this.elapsed = 0; this.refillIdx = 0; this.humanDeadAt = undefined;
    this.setPhase('playing', SW.timeLimit);
    ids.forEach((id) => { this.teleport(id, this.world.meta.spawns[this.island.get(id)]); this.state.players.get(id).shield = SW.protect; });
    if (this.brains.size) this.broadcast('chat', { from: '*', text: `Treino solo: ${this.brains.size} robôs entraram na partida.` });
  }
  fillBots() {
    const want = Math.max(0, SW.bots - this.state.players.size), base = this.brains.size;
    for (let i = 0; i < want; i++) {
      const id = `bot-${base + i + 1}`, p = new Player();
      p.name = NAMES[(base + i) % NAMES.length]; p.skin = 0; p.look = JSON.stringify(sanitizeLook(PRESETS[(base + i) * 3 % PRESETS.length].look));
      Object.assign(p, { ry: 0, pitch: 0, team: '', hp: 20, alive: true, spectator: false, iron: 0, diamond: 0, emerald: 0, obsidian: 0, wool: 0, sword: 0, armor: 0, kills: 0, swing: 0, cp: 0, finished: false, finishTime: 0, score: 0, coins: 0, plot: -1, lockLeft: 0, holding: '', income: 0, gold: 0, apples: 0, tnt: 0, finals: 0, bedsBroken: 0, shield: 0, rebirths: 0, boost: 0, cloak: 0, stolenBy: '', quests: '', dex: '', stun: 0, role: '', gun: 0 });
      const sp = this.world.meta.spawn; p.x = sp.x; p.y = sp.y; p.z = sp.z;
      this.state.players.set(id, p); this.bodies.set(id, newBody(sp)); this.inputs.set(id, { mx: 0, mz: 0, jump: false, down: false, ry: 0, ay: 0, ap: 0 });
      this.brains.set(id, new SkyBrain(this, id, base + i));
    }
  }

  // ---- baús ----
  openChest(c, m) {
    const p = this.playerOk(c); if (!p) return;
    const x = Math.floor(m?.x), y = Math.floor(m?.y), z = Math.floor(m?.z), k = `${x},${y},${z}`;
    if (![x, y, z].every(Number.isFinite) || this.world.get(x, y, z) !== B.CHEST || this.opened.has(k)) return;
    if (Math.hypot(p.x - (x + 0.5), p.y + 1.6 - (y + 0.5), p.z - (z + 0.5)) > SW.chestReach) { c.send('deny', { text: 'Chegue mais perto do baú.' }); return; }
    const cd = this.meta.chests.find((q) => q.x === x && q.y === y && q.z === z), tier = cd?.tier || 1, tbl = TABLE[tier], got = [];
    for (let i = 0; i < 3; i++) {
      const tot = tbl.reduce((s, e) => s + e[2], 0); let r = Math.random() * tot, pick = tbl[0]; for (const e of tbl) { if ((r -= e[2]) < 0) { pick = e; break; } }
      const [it, n] = pick;
      if (it === 'wool') p.wool = Math.min(256, p.wool + n); else if (it === 'apple') p.apples = Math.min(5, p.apples + n); else if (it === 'tnt') p.tnt = Math.min(6, p.tnt + n); else if (it === 'obsidian') p.obsidian = Math.min(24, p.obsidian + n);
      else if (it.endsWith('sword')) { if (p.sword >= n) { p.wool = Math.min(256, p.wool + 8); got.push('Lã'); continue; } p.sword = n; } else if (it.endsWith('armor')) { if (p.armor >= n) { p.apples = Math.min(5, p.apples + 1); got.push('Maçã dourada'); continue; } p.armor = n; }
      got.push(LABEL[it]);
    }
    this.opened.add(k); this.setBlock(x, y, z, B.AIR); c.send('loot', { items: got }); this.broadcast('chestOpened', { x: x + 0.5, y: y + 0.5, z: z + 0.5, by: c.sessionId });
  }

  // ---- fim de jogo: último vivo ----
  checkWin() {
    if (this.state.phase !== 'playing') return;
    const alive = []; this.state.players.forEach((p, id) => { if (p.alive && !p.spectator) alive.push(id); });
    let humanAlive = false; alive.forEach((id) => { if (!this.brains.has(id)) humanAlive = true; });
    if (alive.length <= 1 || (this.brains.size && !humanAlive && this.elapsed - (this.humanDeadAt ??= this.elapsed) > 25)) this.endGame(alive[0] || '');
  }
  endGame(winnerId) {
    const w = this.state.players.get(winnerId); this.state.winner = winnerId || '';
    this.state.players.forEach((p, id) => { const win = id === winnerId; this.clients.find((c) => c.sessionId === id)?.send('coins', { amount: (win ? 60 : 10) + p.kills * 8, why: win ? 'Vitória' : 'Participação' }); });
    this.broadcast('chat', { from: '*', text: w ? `${w.name} venceu a partida!` : 'Tempo esgotado — empate!' });
    this.broadcast('results', { solo: true, winner: winnerId || '', winnerName: w?.name || '' });
    this.fuses = []; this.setPhase('ended', SW.ended);
  }

  update(dt) {
    const st = this.state, n = this.humanCount();
    if (st.phase === 'waiting') {
      st.info = n < 2 ? `Treino solo com robôs em ${Math.max(0, Math.ceil(SW.solo - this.soloTimer))}s` : '';
      if (n === 0) { st.timer = SW.wait; this.soloTimer = 0; return; }
      if (n >= 2) { st.timer = Math.max(0, st.timer - dt); this.soloTimer = 0; if (st.timer === 0) this.startGame(); }
      else { this.soloTimer += dt; st.timer = SW.wait; if (this.soloTimer >= SW.solo) this.startGame(); }
      return;
    }
    if (st.phase === 'ended') { st.timer = Math.max(0, st.timer - dt); if (st.timer === 0) this.resetToLobby(); return; }
    st.timer = Math.max(0, st.timer - dt); this.elapsed += dt;
    this.brains.forEach((br) => { try { br.think(dt); } catch (e) { if (!this.botErr) { this.botErr = true; console.error('erro no robô:', e); } } });
    st.players.forEach((p) => { if (p.shield > 0) p.shield = Math.max(0, p.shield - dt); });
    if (this.refillIdx < SW.refill.length && this.elapsed >= SW.refill[this.refillIdx]) { this.refillIdx++; this.opened.clear(); this.meta.chests.forEach((c) => this.setBlock(c.x, c.y, c.z, B.CHEST)); this.broadcast('refill', {}); this.broadcast('chat', { from: '*', text: 'Os baús foram reabastecidos!' }); }
    for (let i = this.fuses.length - 1; i >= 0; i--) { const f = this.fuses[i]; f.t -= dt; if (f.t <= 0) { this.fuses.splice(i, 1); this.explode(f); } }
    if (st.timer === 0) this.endGame(''); else this.checkWin();
  }
}
void BW;
