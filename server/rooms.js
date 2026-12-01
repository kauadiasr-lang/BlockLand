import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import colyseus from 'colyseus';
import { Schema, MapSchema, defineTypes } from '@colyseus/schema';
import { B, isBed, bedColor } from '../shared/blocks.js';
import { LEVELS, TEAMS, getBoxes, buildObby } from '../shared/world.js';
import { DEFAULT_ORDER, shuffleOrder } from '../shared/obby.js';
import { BELT, beltPos, FACTORY, factoryCost, REBIRTH, rebirthCost, BIOMES, PETS, RARITIES, SIZES, MUTATIONS, EVENTS, rollEgg, petIncome, petValue, stealTime } from '../shared/pets.js';
import { advance, advanceFly, newBody, CFG, raycast } from '../shared/physics.js';
import { MapEdits, validBlock } from './mapedits.js';
import * as Admin from './admin.js';
import { sanitizeLook, PRESETS } from '../shared/looks.js';
import { Brain, BOT_NAMES } from './bots.js';
const { Room } = colyseus;

export class Player extends Schema {}
defineTypes(Player, {
  name: 'string', skin: 'number', look: 'string', x: 'number', y: 'number', z: 'number', ry: 'number', pitch: 'number',
  team: 'string', hp: 'number', alive: 'boolean', spectator: 'boolean',
  iron: 'number', diamond: 'number', emerald: 'number', obsidian: 'number', wool: 'number', sword: 'number', armor: 'number', kills: 'number', swing: 'number',
  cp: 'number', finished: 'boolean', finishTime: 'number', score: 'number',
  coins: 'number', plot: 'number', lockLeft: 'number', holding: 'string', income: 'number',
  gold: 'number', apples: 'number', tnt: 'number', finals: 'number', bedsBroken: 'number', shield: 'number',
  rebirths: 'number', boost: 'number', cloak: 'number', stolenBy: 'string', quests: 'string', dex: 'string', stun: 'number', upg: 'number', luck: 'number', role: 'string', gun: 'number', pick: 'number',
  inv: 'string', sel: 'number', food: 'number', mine: 'number', // One Block: inventário ("id:n,id:n"), slot da hotbar, fome e progresso de mineração (0..1)
});
export class Trap extends Schema {}
defineTypes(Trap, { x: 'number', z: 'number', owner: 'string' });
export class Orb extends Schema {}
defineTypes(Orb, { x: 'number', y: 'number', z: 'number', v: 'number' });
export class Offer extends Schema {}
defineTypes(Offer, { type: 'number', size: 'number', mut: 'number', price: 'number', born: 'number', big: 'number' });
export class Pet extends Schema {}
defineTypes(Pet, { type: 'number', size: 'number', mut: 'number', owner: 'string', slot: 'number', holder: 'string', fav: 'number' });
export class TeamState extends Schema {}
defineTypes(TeamState, { bed: 'boolean', alive: 'number', members: 'number', sharp: 'number', prot: 'number', forge: 'number' });
// One Block (sobrevivência): mobs (vaca, ovelha, galinha, zumbi, estourao) e pilhas de itens (morte, drops)
export class Mob extends Schema {}
defineTypes(Mob, { type: 'number', x: 'number', y: 'number', z: 'number', ry: 'number', hp: 'number', st: 'number', sw: 'number' }); // st: bits 1 andando, 2 machucado, 4 fusível (estourao), 8 pegando fogo, 16 comendo
export class Pile extends Schema {}
defineTypes(Pile, { x: 'number', y: 'number', z: 'number', kind: 'string', items: 'string', ttl: 'number' });
export class GameState extends Schema {
  constructor() { super(); this.players = new MapSchema(); this.teams = new MapSchema(); this.pets = new MapSchema(); this.offers = new MapSchema(); this.orbs = new MapSchema(); this.traps = new MapSchema(); this.mobs = new MapSchema(); this.piles = new MapSchema(); }
}
defineTypes(GameState, {
  players: { map: Player }, teams: { map: TeamState }, pets: { map: Pet }, offers: { map: Offer }, orbs: { map: Orb }, traps: { map: Trap }, mobs: { map: Mob }, piles: { map: Pile },
  phase: 'string', timer: 'number', serverTime: 'number', winner: 'string', info: 'string', order: 'string',
  event: 'string', eventLeft: 'number', bwEvent: 'string', bwEventIn: 'number', crateOn: 'number', crateX: 'number', crateZ: 'number',
  tod: 'number', // One Block: hora do dia (0..1)
});

const TICK = 30;
const clean = (s) => String(s || '').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 16) || 'Jogador';
const num = (v, lo, hi, d = 0) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const key = (x, y, z) => `${x},${y},${z}`;
const EYE = 1.6;

export class BaseRoom extends Room {
  levelId = 'hub';

  onCreate() {
    this.level = LEVELS[this.levelId];
    this.world = this.buildWorld();
    this.setState(new GameState());
    this.bodies = new Map();
    this.inputs = new Map();
    this.cooldown = new Map();
    this.edits = new Map();   // "x,y,z" -> id (diferença em relação ao mapa base)
    this.placed = new Set();  // blocos postos por jogadores
    this.roomTime = 0;

    // Comandos de movimento do cliente: cada quadro simulado vem com o seu dt e o servidor os repete na mesma ordem (deterministico, como o cliente).
    // Só quem envia 'cmds' usa esse caminho; robôs e clientes antigos continuam lendo o último 'input'.
    this.cmdQ = new Map(); this.cmdAt = new Map(); this.cmdBud = new Map();
    this.onMessage('cmds', (client, m) => {
      const list = Array.isArray(m?.c) ? m.c.slice(0, 16) : []; if (!list.length) return;
      let q = this.cmdQ.get(client.sessionId); if (!q) this.cmdQ.set(client.sessionId, (q = []));
      for (const c of list) { if (!Array.isArray(c) || q.length >= 90) continue; const dt = num(c[3], 0, 100) / 1000; if (!(dt > 0)) continue; q.push({ mx: num(c[0], -1, 1), mz: num(c[1], -1, 1), jump: !!(c[2] & 1), down: !!(c[2] & 2), press: !!(c[2] & 4), dt }); }
      this.cmdAt.set(client.sessionId, Date.now());
    });
    this.onMessage('input', (client, m) => {
      this.inputs.set(client.sessionId, {
        mx: num(m?.mx, -1, 1), mz: num(m?.mz, -1, 1), jump: !!m?.jump, down: !!m?.down, jc: Math.floor(num(m?.jc, 0, 1e9)),
        ry: num(m?.ry, -7, 7), ay: num(m?.ay, -7, 7), ap: num(m?.ap, -1.6, 1.6),
      });
    });
    this.onMessage('chat', (client, text) => {
      if (!this.rate(client.sessionId, 'chat', 700)) return;
      const msg = String(text || '').slice(0, 120).trim();
      const p = this.state.players.get(client.sessionId);
      if (msg && p) this.broadcast('chat', { from: p.name, text: msg, team: p.team || '', id: client.sessionId });
    });
    this.onMessage('emote', (client, m) => { const id = Math.floor(m?.id); if (!(id >= 0 && id <= 3) || !this.rate(client.sessionId, 'emote', 700)) return; this.broadcast('emote', { id, who: client.sessionId }); });
    this.onMessage('place', (c, m) => this.rate(c.sessionId, 'blk', 60) && this.onPlace(c, m));
    this.onMessage('break', (c, m) => this.rate(c.sessionId, 'blk', 60) && this.onBreak(c, m));
    // ---- editor de mapas (só administrador) ----
    this.admins = new Map(); this.flying = new Set(); this.authFails = new Map();
    this.mapListener = (ev) => this.onMapChange(ev);
    MapEdits.on('change', this.mapListener);
    this.onMessage('adminAuth', (c, m) => this.adminAuth(c, m));
    this.onMessage('adminFly', (c, m) => this.adminFly(c, m));
    this.onMessage('adminEdit', (c, m) => this.adminEdit(c, m));
    this.onMessage('adminReset', (c) => this.adminReset(c));
    this.onMessage('hit', (c, m) => this.onHit(c, m));
    this.onMessage('buy', (c, m) => this.onBuy(c, m));
    this.setSimulationInterval((ms) => this.tick(Math.min(ms, 100) / 1000), 1000 / TICK);
    this.setPatchRate(1000 / TICK); // manda o estado na mesma cadência da simulação (30/s) para o movimento dos outros ficar mais liso
  }

  rate(id, kind, ms) {
    const k = id + kind, now = Date.now();
    if (now - (this.cooldown.get(k) || 0) < ms) return false;
    this.cooldown.set(k, now);
    return true;
  }

  spawnFor() { return this.world.meta.spawn; }

  onJoin(client, options) {
    const p = new Player();
    p.name = clean(options?.name);
    p.skin = 0;
    p.look = JSON.stringify(sanitizeLook(options?.look)); // visual validado no servidor
    Object.assign(p, { ry: 0, pitch: 0, team: '', hp: 20, alive: true, spectator: false, iron: 0, diamond: 0, wool: 0, sword: 0, armor: 0, kills: 0, swing: 0, cp: 0, finished: false, finishTime: 0, score: 0, coins: 0, plot: -1, lockLeft: 0, holding: '', income: 0, rebirths: 0, boost: 0, cloak: 0, stolenBy: '', quests: '', dex: '', stun: 0, upg: 0, luck: 0, role: '', gun: 0, emerald: 0, obsidian: 0, gold: 0, apples: 0, tnt: 0, finals: 0, bedsBroken: 0, shield: 0 });
    const s = this.spawnFor(p);
    p.x = s.x; p.y = s.y; p.z = s.z;
    this.state.players.set(client.sessionId, p);
    this.bodies.set(client.sessionId, newBody(s));
    this.inputs.set(client.sessionId, { mx: 0, mz: 0, jump: false, down: false, ry: 0, ay: 0, ap: 0 });
    { const f = MapEdits.flat(this.levelId); for (let i = 0; i < f.length; i += 12000) client.send('mapEdits', { list: f.slice(i, i + 12000) }); } // edições do administrador (valem para todos)
    if (this.edits.size) client.send('blocks', { list: [...this.edits].flatMap(([k, id]) => [...k.split(',').map(Number), id]) });
    this.broadcast('chat', { from: '*', text: `${p.name} entrou` });
    this.afterJoin(client, p, options);
  }
  afterJoin() {}

  onLeave(client) {
    const p = this.state.players.get(client.sessionId);
    if (p) this.broadcast('chat', { from: '*', text: `${p.name} saiu` });
    this.beforeLeave(client, p); this.cmdQ.delete(client.sessionId); this.cmdAt.delete(client.sessionId); this.cmdBud.delete(client.sessionId); this.authFails.delete(client.sessionId); this.admins.delete(client.sessionId); this.flying.delete(client.sessionId); for (const k of [...this.cooldown.keys()]) if (k.startsWith(client.sessionId)) this.cooldown.delete(k); // sem isso o mapa de recarga crescia para sempre
    this.state.players.delete(client.sessionId);
    this.bodies.delete(client.sessionId);
    this.inputs.delete(client.sessionId);
    this.afterLeave();
  }
  afterLeave() {}
  beforeLeave() {}

  // constrói o mapa do modo e aplica por cima as edições do administrador (vale para toda sala e todo recomeço de partida)
  baseWorld() { return this.level.build(); }
  buildWorld() { const w = this.baseWorld(); MapEdits.apply(this.levelId, w); return w; }
  onDispose() { MapEdits.off('change', this.mapListener); }

  // alguém (qualquer sala do mesmo modo) editou o mapa: aplica aqui e avisa os jogadores desta sala
  onMapChange(ev) {
    if (ev.level !== this.levelId) return;
    if (ev.type === 'set') { for (let i = 0; i < ev.list.length; i += 4) this.world.set(ev.list[i], ev.list[i + 1], ev.list[i + 2], ev.list[i + 3]); this.broadcast('mb', { list: ev.list }); }
    else if (ev.type === 'reset') { // volta cada bloco editado ao valor do mapa original
      const base = this.baseWorld(), list = [];
      for (const k of ev.keys) { const [x, y, z] = k.split(',').map(Number); const id = base.get(x, y, z); this.world.set(x, y, z, id); list.push(x, y, z, id); }
      for (let i = 0; i < list.length; i += 3000) this.broadcast('mb', { list: list.slice(i, i + 3000), restore: true });
    }
  }
  isAdmin(c) { const t = this.admins.get(c.sessionId); if (t && Admin.verify(t)) return true; if (t) { this.admins.delete(c.sessionId); this.flying.delete(c.sessionId); c.send('adminOff', {}); } return false; }
  adminAuth(c, m) {
    const f = this.authFails.get(c.sessionId) || 0; if (f >= 5) return;
    const t = String(m?.token || '').slice(0, 100);
    if (Admin.verify(t)) { this.admins.set(c.sessionId, t); c.send('adminOk', { level: this.levelId, edits: MapEdits.count(this.levelId) }); }
    else { this.authFails.set(c.sessionId, f + 1); c.send('adminOff', {}); }
  }
  adminFly(c, m) {
    if (!this.isAdmin(c)) return;
    const p = this.state.players.get(c.sessionId), b = this.bodies.get(c.sessionId); if (!p || !b) return;
    if (m?.on) { this.flying.add(c.sessionId); p.spectator = true; }
    else { this.flying.delete(c.sessionId); p.spectator = false; Object.assign(b, newBody({ x: b.x, y: b.y, z: b.z })); }
  }
  // pincel cúbico de raio r (0 = 1 bloco; 3 = 7x7x7), id 0 = remover
  adminEdit(c, m) {
    if (!this.isAdmin(c) || !this.rate(c.sessionId, 'adminEdit', 60)) return;
    const x = Math.floor(m?.x), y = Math.floor(m?.y), z = Math.floor(m?.z), id = Math.floor(m?.id), r = Math.max(0, Math.min(3, Math.floor(m?.r) || 0));
    if (![x, y, z].every(Number.isFinite) || !validBlock(id)) return;
    const list = [];
    for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { if (this.world.inBounds(x + dx, y + dy, z + dz)) list.push(x + dx, y + dy, z + dz, id); }
    if (list.length) MapEdits.setMany(this.levelId, list);
  }
  adminReset(c) {
    if (!this.isAdmin(c) || !this.rate(c.sessionId, 'adminReset', 2000)) return;
    const n = MapEdits.reset(this.levelId); c.send('adminDone', { text: `Edições de ${this.levelId} desfeitas (${n} blocos).` });
  }

  setBlock(x, y, z, id) {
    if (!this.world.set(x, y, z, id)) return false;
    this.edits.set(key(x, y, z), id);
    this.broadcast('b', { x, y, z, id });
    return true;
  }


  teleport(id, pos) {
    const p = this.state.players.get(id), b = this.bodies.get(id);
    if (!p || !b) return;
    Object.assign(b, newBody(pos));
    p.x = pos.x; p.y = pos.y; p.z = pos.z;
  }

  tick(dt) {
    this.roomTime += dt;
    this.state.serverTime = this.roomTime;
    const boxes = getBoxes(this.world.meta, this.roomTime);
    this.state.players.forEach((p, id) => {
      const b = this.bodies.get(id); let inp = this.inputs.get(id);
      if (p.stun > 0) { p.stun = Math.max(0, p.stun - dt); inp = { mx: 0, mz: 0, jump: false, down: false, jc: inp.jc, ry: inp.ry, ay: inp.ay, ap: inp.ap }; }
      p.ry = inp.ry; p.pitch = inp.ap;
      if (this.flying.has(id)) p.spectator = true; // administrador em modo editor continua voando mesmo se a partida mexer no estado
      if (p.spectator) { // voa (sem colisão), com o mesmo passo fixo e a mesma suavização que o cliente usa para prever
        advanceFly(b, inp, dt);
        p.x = b.x; p.y = b.y; p.z = b.z;
        return;
      }
      if (!p.alive) return;
      if (p.boost > 0) p.boost = Math.max(0, p.boost - dt); if (p.cloak > 0) p.cloak = Math.max(0, p.cloak - dt); if (p.luck > 0) p.luck = Math.max(0, p.luck - dt);
      b.spd = (p.boost > 0 ? 1.6 : 1) * (p.holding ? 0.85 : 1); // carregando um pet roubado: um pouco mais lento (o cliente usa a mesma conta)
      // novo toque de pulo = contador do cliente mudou desde o último tick (não depende de pegar o instante exato)
      const press = b.jc !== undefined && inp.jc !== undefined && inp.jc !== b.jc; if (inp.jc !== undefined) b.jc = inp.jc;
      const q = this.cmdQ.get(id);
      if (q && Date.now() - (this.cmdAt.get(id) || 0) < 400) { // caminho por comandos: repete exatamente o que o cliente simulou
        let backlog = 0; for (const c of q) backlog += c.dt;
        let bud = Math.min(0.3, (this.cmdBud.get(id) || 0) + dt * (backlog > 0.2 ? 1.5 : 1)); // orçamento de tempo: ninguém anda mais depressa que o relógio
        while (q.length && bud >= q[0].dt - 1e-9) {
          const c = q.shift(); bud -= c.dt;
          const ci = p.stun > 0 ? { mx: 0, mz: 0, jump: false, down: false } : c;
          advance(b, c.press && p.stun <= 0 ? { ...ci, press: true } : ci, c.dt, this.world, boxes);
        }
        this.cmdBud.set(id, bud);
      } else {
        if (q && q.length) q.length = 0;
        advance(b, press ? { ...inp, press: true } : inp, dt, this.world, boxes);
      }
      p.x = b.x; p.y = b.y; p.z = b.z;
      if (b.y < this.world.meta.killY) { this.onVoid(id, p); return; }
      this.afterMove(id, p, b);
    });
    this.update(dt);
  }

  onVoid(id) { this.teleport(id, this.spawnFor(this.state.players.get(id))); }
  afterMove() {}
  update() {}
  // ações que só alguns modos implementam (a mensagem de um cliente nunca pode derrubar a conexão por falta do método)
  onHit() {} onBuy() {} onPlace() {} onBreak() {} onUpgrade() {}
}

// ---------------- HUB ----------------
export class HubRoom extends BaseRoom {
  levelId = 'hub';
  maxClients = 50;
  onCreate(o) {
    super.onCreate(o); this.state.phase = 'free'; this.state.timer = 0; this.sent = new Map(); this.orbRespawn = [];
    this.world.meta.orbs.forEach((q, i) => { const orb = new Orb(); Object.assign(orb, q); this.state.orbs.set(String(i), orb); });
  }
  update(dt) {
    for (let i = this.orbRespawn.length - 1; i >= 0; i--) { const r = this.orbRespawn[i]; r.t -= dt; if (r.t <= 0) { this.orbRespawn.splice(i, 1); const orb = new Orb(); Object.assign(orb, this.world.meta.orbs[r.i]); this.state.orbs.set(String(r.i), orb); } }
  }
  afterMove(id, p) {
    [...this.state.orbs.entries()].forEach(([k, o]) => {
      if (Math.hypot(p.x - o.x, p.z - o.z) < 1.3 && Math.abs(p.y + 0.9 - o.y) < 1.9) {
        this.state.orbs.delete(k); this.orbRespawn.push({ i: Number(k), t: o.v >= 25 ? 120 : 50 });
        this.clients.find((c) => c.sessionId === id)?.send('coins', { amount: o.v, why: o.v >= 25 ? 'moeda dourada!' : 'moeda coletada' });
      }
    });
    for (const portal of this.world.meta.portals) {
      if (!portal.room) continue;
      if (Math.hypot(p.x - (portal.x + 0.5), p.z - (portal.z - 0.5 * (portal.dir === 1 ? -1 : 1))) < 2.2 && p.y < 26) {
        if (Date.now() - (this.sent.get(id) || 0) < 3000) return;
        this.sent.set(id, Date.now());
        this.clients.find((c) => c.sessionId === id)?.send('goto', { room: portal.room });
      }
    }
  }
}

// ---------------- OBBY ----------------
const WAIT = 12, ENDED = 8;
const POINTS = [100, 70, 50, 35, 25, 15];
export class ObbyRoom extends BaseRoom {
  levelId = 'obby';
  maxClients = 16;
  order = DEFAULT_ORDER; // ordem dos andares desta rodada (o 1º é sempre o neutro; os outros mudam a cada rodada)
  baseWorld() { return buildObby(this.order); }
  onCreate(o) { super.onCreate(o); this.state.order = this.order.join(','); this.finishOrder = []; this.setPhase('waiting', WAIT); this.onMessage('respawn', (c) => { const p = this.state.players.get(c.sessionId); if (p && !p.finished && this.rate(c.sessionId, 'respawn', 1500)) this.teleport(c.sessionId, this.spawnFor(p)); }); }
  setPhase(phase, timer) { this.state.phase = phase; this.state.timer = timer; this.broadcast('phase', { phase }); }
  spawnFor(p) { return this.world.meta.cpSpawn[p?.cp || 0] || this.world.meta.spawn; }
  onVoid(id, p) { this.teleport(id, this.spawnFor(p)); }

  resetRound() {
    this.finishOrder = [];
    this.state.players.forEach((p, id) => { p.cp = 0; p.finished = false; p.finishTime = 0; this.teleport(id, this.spawnFor(p)); });
  }
  afterMove(id, p, b) {
    if (this.world.get(Math.floor(p.x), Math.floor(p.y + 0.3), Math.floor(p.z)) === B.LAVA) { this.clients.find((c) => c.sessionId === id)?.send('burn', {}); this.onVoid(id, p); return; }
    if (!b.onGround) return;
    const m = this.world.meta;
    for (const c of m.cps) {
      if (p.x >= c.x0 && p.x < c.x1 && p.z >= c.z0 && p.z < c.z1 && Math.abs(p.y - c.top) < 0.2 && c.cp > p.cp) p.cp = c.cp;
    }
    const f = m.finish;
    if (this.state.phase === 'playing' && !p.finished && p.x >= f.x0 && p.x < f.x1 && p.z >= f.z0 && p.z < f.z1 && Math.abs(p.y - f.top) < 0.2) this.finish(id, p);
  }
  finish(id, p) {
    p.finished = true;
    p.finishTime = this.level.timeLimit - this.state.timer;
    this.finishOrder.push(id);
    const rank = this.finishOrder.length, pts = POINTS[Math.min(rank - 1, POINTS.length - 1)];
    p.score += pts;
    this.clients.find((c) => c.sessionId === id)?.send('coins', { amount: Math.max(5, Math.round(pts / 4)), why: `${rank}º lugar` });
    this.broadcast('chat', { from: '*', text: `${p.name} terminou em ${rank}º lugar (+${pts}) — ${p.finishTime.toFixed(1)}s` });
  }
  update(dt) {
    const st = this.state, n = st.players.size;
    if (st.phase === 'waiting') {
      if (n === 0) { st.timer = WAIT; return; }
      st.timer = Math.max(0, st.timer - dt);
      if (st.timer === 0) { this.resetRound(); this.setPhase('playing', this.level.timeLimit); }
    } else if (st.phase === 'playing') {
      st.timer = Math.max(0, st.timer - dt);
      let all = n > 0; st.players.forEach((p) => { if (!p.finished) all = false; });
      if (st.timer === 0 || all || n === 0) {
        const results = this.finishOrder.map((id, i) => ({ name: st.players.get(id)?.name, rank: i + 1, time: st.players.get(id)?.finishTime })).filter((r) => r.name);
        this.broadcast('results', { results });
        this.setPhase('ended', ENDED);
      }
    } else if (st.phase === 'ended') {
      st.timer = Math.max(0, st.timer - dt);
      if (st.timer === 0) { this.shuffleTower(); this.resetRound(); this.setPhase('waiting', WAIT); }
    }
  }
  // o tempo acabou: os andares são embaralhados para a próxima rodada (só o andar 1, neutro, não muda de lugar)
  shuffleTower() {
    this.order = shuffleOrder(); this.state.order = this.order.join(',');
    this.world = this.buildWorld(); this.meta = this.world.meta;
    this.broadcast('reset', { order: this.state.order });
  }
}

// ---------------- BEDWARS ----------------
const SPEED = Number(process.env.BW_SPEED) || 1; // acelera os eventos (testes)
const BW = {
  wait: 15, solo: 30, ended: 10, respawn: 4, protect: 3, timeLimit: 840,
  swordDmg: [1, 4, 6, 8], armorRed: [0, 0.15, 0.3, 0.45],
  reach: 6, hitReach: 4.4, hitCd: 450,
  ironEvery: 1.2, goldEvery: 4.5, diamondEvery: [10, 6, 4], emeraldEvery: [22, 14, 9],
  events: [{ at: 240, id: 'dia2', name: 'Diamante II' }, { at: 330, id: 'em2', name: 'Esmeralda II' }, { at: 480, id: 'dia3', name: 'Diamante III' }, { at: 540, id: 'em3', name: 'Esmeralda III' }, { at: 600, id: 'beds', name: 'Camas destruídas' }, { at: 840, id: 'end', name: 'Fim de jogo' }],
  tnt: { fuse: 3, radius: 3.6, dmg: 9 }, apple: { heal: 8, cd: 1200 },
  shop: {
    wool: { cost: ['iron', 4], give: ['wool', 16], cap: 256 },
    stone_sword: { cost: ['iron', 10], need: ['sword', 0], give: ['sword', 1] },
    iron_sword: { cost: ['gold', 7], need: ['sword', 1], give: ['sword', 2] },
    diamond_sword: { cost: ['emerald', 4], need: ['sword', 2], give: ['sword', 3] },
    chain_armor: { cost: ['iron', 24], need: ['armor', 0], give: ['armor', 1] },
    iron_armor: { cost: ['gold', 12], need: ['armor', 1], give: ['armor', 2] },
    diamond_armor: { cost: ['emerald', 6], need: ['armor', 2], give: ['armor', 3] },
    apple: { cost: ['gold', 3], give: ['apples', 1], cap: 5 },
    tnt: { cost: ['gold', 6], give: ['tnt', 1], cap: 6 },
    obsidian: { cost: ['emerald', 4], give: ['obsidian', 4], cap: 24 },
  },
  upgrades: {
    sharp: { name: 'Afiação', max: 2, cost: [4, 8] },
    prot: { name: 'Proteção', max: 3, cost: [3, 6, 10] },
    forge: { name: 'Forja', max: 3, cost: [4, 8, 12] },
  },
};
export { BW };

export class BedwarsRoom extends BaseRoom {
  levelId = 'bedwars';
  maxClients = 8;

  onCreate(o) {
    super.onCreate(o);
    this.meta = this.world.meta;
    this.gen = new Map(); this.genDia = 0; this.diaLevel = 0; this.emLevel = 0; this.genEm = 0; this.elapsed = 0; this.eventIdx = 0; this.fuses = []; this.lastHit = new Map();
    this.soloTimer = 0; this.respawns = new Map(); this.startedTeams = new Set(); this.brains = new Map();
    this.onMessage('eat', (c) => this.onEat(c));
    this.onMessage('upgrade', (c, m) => this.onUpgrade(c, m));
    this.setPhase('waiting', BW.wait);
    this.state.bwEvent = ''; this.state.bwEventIn = 0;
  }
  setPhase(phase, timer) { this.state.phase = phase; this.state.timer = timer; this.broadcast('phase', { phase }); }
  // Lobby: jogadores em círculo ao redor do centro da ilha (sem sobreposição).
  lobbySpawn() {
    const i = (this.lobbyIdx = ((this.lobbyIdx ?? -1) + 1) % 8);
    const a = (i / 8) * Math.PI * 2;
    return { x: 0.5 + Math.cos(a) * 5.5, y: 30, z: 0.5 + Math.sin(a) * 5.5 };
  }
  spawnFor(p) {
    if (this.state.phase === 'playing' && p?.team) return this.meta.teams.find((t) => t.id === p.team)?.spawn || this.meta.lobby;
    return this.lobbySpawn();
  }
  afterJoin(client, p) {
    if (this.state.phase === 'playing') {
      p.spectator = true; p.alive = false;
      this.teleport(client.sessionId, { x: 0.5, y: 40, z: 0.5 });
    }
  }
  afterLeave() { if (this.brains.size && this.humanCount() === 0) { this.resetToLobby(); return; } if (this.state.phase === 'playing') this.checkWin(); }
  onVoid(id, p) {
    if (this.state.phase !== 'playing') { this.teleport(id, this.lobbySpawn()); return; }
    const lh = this.lastHit.get(id), killer = lh && Date.now() - lh.t < 8000 ? this.state.players.get(lh.by) : null; // crédito por queda
    this.kill(id, p, killer || null);
  }

  humanCount() { let n = 0; this.state.players.forEach((_, id) => { if (!this.brains.has(id)) n++; }); return n; }
  startGame() {
    const ids = [...this.state.players.keys()].filter((id) => !this.brains.has(id));
    const counts = Object.fromEntries(TEAMS.map((t) => [t.id, 0]));
    this.world = this.buildWorld(); this.edits.clear(); this.placed.clear(); this.meta = this.world.meta;
    this.broadcast('reset', {});
    this.state.teams.clear(); this.startedTeams.clear(); this.fuses = []; this.lastHit.clear(); this.gen.clear();
    ids.forEach((id) => {
      const p = this.state.players.get(id);
      const t = TEAMS.slice().sort((a, b) => counts[a.id] - counts[b.id] || TEAMS.indexOf(a) - TEAMS.indexOf(b))[0];
      counts[t.id]++; p.team = t.id;
      Object.assign(p, { hp: 20, alive: true, spectator: false, iron: 12, gold: 0, diamond: 0, emerald: 0, obsidian: 0, wool: 16, apples: 0, tnt: 0, sword: 0, armor: 0, kills: 0, finals: 0, bedsBroken: 0, shield: 0 });
    });
    if (ids.length === 1) this.fillBots(counts); // treino solo: um robô em cada time vazio
    TEAMS.forEach((t) => {
      const mt = this.meta.teams.find((x) => x.id === t.id);
      if (!counts[t.id]) { // time sem jogadores: remove a cama e o escudo
        mt.bed.forEach(([x, y, z]) => { this.world.set(x, y, z, B.AIR); this.edits.set(key(x, y, z), B.AIR); });
        mt.shield.forEach(([x, y, z]) => { this.world.set(x, y, z, B.AIR); this.edits.set(key(x, y, z), B.AIR); });
        return;
      }
      mt.shield.forEach(([x, y, z]) => this.placed.add(key(x, y, z))); // o escudo de lã é quebrável
      const ts = new TeamState(); ts.bed = true; ts.alive = counts[t.id]; ts.members = counts[t.id]; ts.sharp = 0; ts.prot = 0; ts.forge = 0;
      this.state.teams.set(t.id, ts); this.startedTeams.add(t.id); this.gen.set(t.id, { iron: 0, gold: 0 });
    });
    if (this.edits.size) this.broadcast('blocks', { list: [...this.edits].flatMap(([k, id]) => [...k.split(',').map(Number), id]) });
    this.broadcast('start', { teams: [...this.startedTeams] });
    this.state.winner = ''; this.state.info = '';
    this.elapsed = 0; this.eventIdx = 0; this.diaLevel = 0; this.genDia = 0; this.emLevel = 0; this.genEm = 0;
    this.setPhase('playing', BW.timeLimit / SPEED); // antes do teleporte: spawnFor depende da fase
    [...this.state.players.keys()].forEach((id) => { this.teleport(id, this.spawnFor(this.state.players.get(id))); this.state.players.get(id).shield = BW.protect; });
  }

  // ---- robôs (treino solo) ----
  fillBots(counts) {
    let i = 0;
    TEAMS.forEach((t) => {
      if (counts[t.id]) return;
      const id = `bot-${i + 1}`, p = new Player();
      p.name = BOT_NAMES[i % BOT_NAMES.length]; p.skin = 0; p.look = JSON.stringify(sanitizeLook(PRESETS[(i * 3 + 2) % PRESETS.length].look));
      Object.assign(p, { ry: 0, pitch: 0, team: t.id, hp: 20, alive: true, spectator: false, iron: 12, gold: 0, diamond: 0, emerald: 0, obsidian: 0, wool: 16, apples: 0, tnt: 0, sword: 0, armor: 0, kills: 0, swing: 0, cp: 0, finished: false, finishTime: 0, score: 0, coins: 0, plot: -1, lockLeft: 0, holding: '', income: 0, finals: 0, bedsBroken: 0, shield: 0, rebirths: 0, boost: 0, cloak: 0, stolenBy: '', quests: '', dex: '', stun: 0, role: '', gun: 0 });
      const sp = this.meta.teams.find((x) => x.id === t.id).spawn; p.x = sp.x; p.y = sp.y; p.z = sp.z;
      this.state.players.set(id, p); this.bodies.set(id, newBody(sp)); this.inputs.set(id, { mx: 0, mz: 0, jump: false, down: false, ry: 0, ay: 0, ap: 0 });
      this.brains.set(id, new Brain(this, id, i)); counts[t.id]++; i++;
    });
    if (i) this.broadcast('chat', { from: '*', text: `Treino solo: ${i} robôs entraram nos times vazios.` });
  }
  clearBots() { this.brains.forEach((_, id) => { this.state.players.delete(id); this.bodies.delete(id); this.inputs.delete(id); this.lastHit.delete(id); this.respawns.delete(id); }); this.brains.clear(); }

  endGame(winnerId) {
    this.state.winner = winnerId || '';
    const wt = TEAMS.find((t) => t.id === winnerId);
    this.state.players.forEach((p, id) => {
      const win = winnerId && p.team === winnerId;
      const amount = (win ? 60 : 10) + p.kills * 5 + p.finals * 8 + p.bedsBroken * 15;
      this.clients.find((c) => c.sessionId === id)?.send('coins', { amount, why: win ? 'Vitória' : 'Participação' });
    });
    this.broadcast('chat', { from: '*', text: wt ? `Time ${wt.name} venceu!` : 'Tempo esgotado — empate!' });
    this.broadcast('results', { winner: winnerId || '', winnerName: wt?.name || '' });
    this.fuses = [];
    this.setPhase('ended', BW.ended);
  }

  resetToLobby() {
    this.clearBots();
    this.world = this.buildWorld(); this.edits.clear(); this.placed.clear(); this.meta = this.world.meta; this.fuses = [];
    this.broadcast('reset', {});
    this.state.teams.clear(); this.state.winner = ''; this.state.bwEvent = ''; this.state.bwEventIn = 0;
    this.state.players.forEach((p, id) => {
      Object.assign(p, { team: '', hp: 20, alive: true, spectator: false, iron: 0, gold: 0, diamond: 0, emerald: 0, obsidian: 0, wool: 0, apples: 0, tnt: 0, sword: 0, armor: 0, shield: 0 });
      this.teleport(id, this.lobbySpawn());
    });
    this.setPhase('waiting', BW.wait); this.soloTimer = 0;
  }

  checkWin() {
    if (this.state.phase !== 'playing') return;
    const alive = [];
    this.startedTeams.forEach((id) => {
      const ts = this.state.teams.get(id);
      let members = 0; this.state.players.forEach((p) => { if (p.team === id && !p.spectator) members++; });
      ts.alive = members;
      if (members > 0) alive.push(id);
    });
    if (this.brains.size) { let humanAlive = false; this.state.players.forEach((p, id) => { if (!this.brains.has(id) && !p.spectator) humanAlive = true; }); if (!humanAlive) { this.endGame(alive[0] || ''); return; } }
    if (this.startedTeams.size >= 2 && alive.length <= 1) this.endGame(alive[0] || '');
  }

  // ---- ações dos jogadores ----
  playerOk(c) {
    const p = this.state.players.get(c.sessionId);
    return this.state.phase === 'playing' && p && p.alive && !p.spectator ? p : null;
  }
  // linha de visão: algum ponto do bloco tem que estar visível do olho do jogador sem outro bloco no meio
  canSee(p, x, y, z) {
    const eye = [p.x, p.y + 1.6, p.z];
    for (const [ox, oy, oz] of [[0.5, 0.5, 0.5], [0.5, 0.9, 0.5], [0.5, 0.1, 0.5], [0.1, 0.5, 0.5], [0.9, 0.5, 0.5], [0.5, 0.5, 0.1], [0.5, 0.5, 0.9]]) {
      const dx = x + ox - eye[0], dy = y + oy - eye[1], dz = z + oz - eye[2], d = Math.hypot(dx, dy, dz); if (d < 1e-6) return true;
      const hit = raycast(this.world, eye, [dx / d, dy / d, dz / d], d + 0.05);
      if (hit && hit.x === x && hit.y === y && hit.z === z) return true;
    }
    return false;
  }
  inReach(p, x, y, z, r = BW.reach) {
    return Math.hypot(p.x - (x + 0.5), p.y + EYE - (y + 0.5), p.z - (z + 0.5)) <= r;
  }
  nearShop(p) {
    const mt = this.meta.teams.find((t) => t.id === p.team); if (!mt) return false;
    return [mt.shop, mt.upg].some((n) => Math.hypot(p.x - n.x, p.z - n.z) <= 5 && Math.abs(p.y - n.y) <= 4);
  }
  teamOf(p) { return this.state.teams.get(p.team); }

  // dano unificado: respeita proteção de renascimento, aplica empurrão e registra quem bateu por último
  hurt(id, t, dmg, attacker, kb) {
    if (!t.alive || t.spectator || t.shield > 0 || dmg <= 0) return false;
    t.hp = Math.max(0, t.hp - dmg);
    if (attacker && attacker !== t) { const aid = [...this.state.players].find(([, q]) => q === attacker)?.[0]; if (aid) this.lastHit.set(id, { by: aid, t: Date.now() }); }
    if (kb) {
      const tb = this.bodies.get(id); if (tb) { tb.kx = kb.kx; tb.kz = kb.kz; tb.vy = kb.vy; tb.onGround = false; }
      this.clients.find((cl) => cl.sessionId === id)?.send('kb', kb);
    }
    this.broadcast('hurt', { id });
    if (t.hp <= 0) this.kill(id, t, attacker && attacker !== t ? attacker : null);
    return true;
  }

  onPlace(c, m) {
    const p = this.playerOk(c); if (!p) return;
    const kind = m?.kind === 'tnt' ? 'tnt' : m?.kind === 'obsidian' ? 'obsidian' : 'wool';
    if (kind === 'wool' && p.wool <= 0) return; if (kind === 'tnt' && p.tnt <= 0) return; if (kind === 'obsidian' && p.obsidian <= 0) return;
    const x = Math.floor(m?.x), y = Math.floor(m?.y), z = Math.floor(m?.z);
    if (![x, y, z].every(Number.isFinite) || !this.world.inBounds(x, y, z) || this.world.get(x, y, z) !== B.AIR) return;
    if (!this.inReach(p, x, y, z)) return;
    const nb = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    if (!nb.some(([dx, dy, dz]) => this.world.solid(x + dx, y + dy, z + dz))) return;
    let blocked = false; // não pode prender dentro de jogador
    this.state.players.forEach((q) => {
      if (!q.alive || q.spectator) return;
      if (q.x + CFG.halfW > x && q.x - CFG.halfW < x + 1 && q.z + CFG.halfW > z && q.z - CFG.halfW < z + 1 && q.y + CFG.height > y && q.y < y + 1) blocked = true;
    });
    if (blocked) return;
    this.placed.add(key(x, y, z));
    if (kind === 'tnt') {
      p.tnt--; this.setBlock(x, y, z, B.TNT);
      const owner = [...this.state.players].find(([, q]) => q === p)?.[0];
      this.fuses.push({ x, y, z, t: BW.tnt.fuse, owner }); this.broadcast('tnt', { x, y, z, t: BW.tnt.fuse });
    } else if (kind === 'obsidian') {
      p.obsidian--; this.setBlock(x, y, z, B.OBSIDIAN);
    } else {
      const SKY = [B.WOOL_RED, B.WOOL_BLUE, B.WOOL_GREEN, B.WOOL_YELLOW, B.WOOL_ORANGE, B.WOOL_PURPLE, B.WOOL_WHITE, B.WOOL_RED], team = TEAMS.find((t) => t.id === p.team);
      p.wool--; this.setBlock(x, y, z, team?.wool ?? (/^p\d$/.test(p.team) ? SKY[Number(p.team[1])] : B.WOOL_WHITE));
    }
  }

  explode(f) {
    const R = BW.tnt.radius, c = [f.x + 0.5, f.y + 0.5, f.z + 0.5], owner = this.state.players.get(f.owner);
    this.placed.delete(key(f.x, f.y, f.z)); this.setBlock(f.x, f.y, f.z, B.AIR);
    for (let dx = -4; dx <= 4; dx++) for (let dy = -4; dy <= 4; dy++) for (let dz = -4; dz <= 4; dz++) {
      if (Math.hypot(dx, dy, dz) > R) continue;
      const x = f.x + dx, y = f.y + dy, z = f.z + dz, k = key(x, y, z), id = this.world.get(x, y, z);
      if (id === B.AIR || id === B.OBSIDIAN || !this.placed.has(k)) continue; // obsidiana resiste à TNT; só blocos postos por jogadores (nem camas nem o mapa)
      if (id === B.TNT) { if (!this.fuses.some((q) => q.x === x && q.y === y && q.z === z)) this.fuses.push({ x, y, z, t: 0.35, owner: f.owner }); continue; }
      this.placed.delete(k); this.setBlock(x, y, z, B.AIR);
    }
    this.broadcast('boom', { x: c[0], y: c[1], z: c[2] });
    this.state.players.forEach((q, id) => {
      const d = Math.hypot(q.x - c[0], q.y + 0.9 - c[1], q.z - c[2]); if (d > R * 1.5) return;
      const dmg = BW.tnt.dmg * (1 - d / (R * 1.5)), h = Math.hypot(q.x - c[0], q.z - c[2]) || 1;
      this.hurt(id, q, dmg * (q === owner ? 0.5 : 1), owner, { kx: ((q.x - c[0]) / h) * 11, kz: ((q.z - c[2]) / h) * 11, vy: 9 });
    });
  }

  onBreak(c, m) {
    const p = this.playerOk(c); if (!p) return;
    const x = Math.floor(m?.x), y = Math.floor(m?.y), z = Math.floor(m?.z);
    if (![x, y, z].every(Number.isFinite)) return;
    const id = this.world.get(x, y, z);
    if (id === B.AIR || !this.inReach(p, x, y, z)) return;
    if (!this.canSee(p, x, y, z)) return; // não se quebra através de paredes: o escudo de lã em volta da cama precisa ser quebrado primeiro
    if (isBed(id)) {
      const owner = TEAMS.find((t) => t.bed === bedColor(id));
      if (!owner) return;
      if (owner.id === p.team) { c.send('deny', { text: 'Você não pode quebrar a própria cama!' }); return; }
      const mt = this.meta.teams.find((t) => t.id === owner.id);
      mt.bed.forEach(([bx, by, bz]) => { if (isBed(this.world.get(bx, by, bz))) this.setBlock(bx, by, bz, B.AIR); });
      const ts = this.state.teams.get(owner.id); if (ts) ts.bed = false;
      p.bedsBroken++;
      this.broadcast('chat', { from: '*', text: `A cama do time ${owner.name} foi destruída por ${p.name}!` });
      this.broadcast('bedBroken', { team: owner.id });
      return;
    }
    if (id === B.TNT) return; // TNT acesa não se quebra
    if (this.placed.has(key(x, y, z))) { this.placed.delete(key(x, y, z)); this.setBlock(x, y, z, B.AIR); }
    else c.send('deny', { text: 'Só dá para quebrar blocos postos por jogadores.' });
  }

  onHit(c, m) {
    const a = this.playerOk(c); if (!a) return;
    const tid = String(m?.id);
    const t = this.state.players.get(tid);
    if (!t || t === a || !t.alive || t.spectator || t.team === a.team) return;
    if (!this.rate(c.sessionId, 'hit', BW.hitCd)) return;
    const dx = t.x - a.x, dy = t.y + 0.9 - (a.y + EYE), dz = t.z - a.z, d = Math.hypot(dx, dy, dz);
    if (d > BW.hitReach) return;
    const inp = this.inputs.get(c.sessionId);
    const f = [-Math.sin(inp.ay) * Math.cos(inp.ap), Math.sin(inp.ap), -Math.cos(inp.ay) * Math.cos(inp.ap)];
    if ((f[0] * dx + f[1] * dy + f[2] * dz) / (d || 1) < 0.35) return;
    a.swing++;
    const at = this.teamOf(a), tt = this.teamOf(t);
    const raw = BW.swordDmg[a.sword] + (at?.sharp || 0) * 1.5, red = Math.min(0.8, BW.armorRed[t.armor] + (tt?.prot || 0) * 0.08);
    const h = Math.hypot(dx, dz) || 1;
    this.hurt(tid, t, raw * (1 - red), a, { kx: (dx / h) * 8, kz: (dz / h) * 8, vy: 6 });
  }

  onBuy(c, m) {
    const p = this.playerOk(c); if (!p) return;
    const item = Object.hasOwn(BW.shop, String(m?.item)) ? BW.shop[String(m.item)] : null; if (!item) return;
    if (!this.nearShop(p)) { c.send('deny', { text: 'Chegue perto do lojista do seu time.' }); return; }
    if (item.need && p[item.need[0]] !== item.need[1]) { c.send('deny', { text: 'Você já tem esse item ou precisa do anterior.' }); return; }
    if (item.cap && p[item.give[0]] >= item.cap) { c.send('deny', { text: 'Você já carrega o máximo desse item.' }); return; }
    if (p[item.cost[0]] < item.cost[1]) { c.send('deny', { text: 'Recursos insuficientes.' }); return; }
    p[item.cost[0]] -= item.cost[1];
    if (item.cap) p[item.give[0]] = Math.min(item.cap, p[item.give[0]] + item.give[1]); else p[item.give[0]] = item.give[1];
    c.send('bought', {});
  }

  onUpgrade(c, m) {
    const p = this.playerOk(c); if (!p) return;
    const up = Object.hasOwn(BW.upgrades, String(m?.id)) ? BW.upgrades[String(m.id)] : null, ts = this.teamOf(p); if (!up || !ts) return;
    if (!this.nearShop(p)) { c.send('deny', { text: 'Chegue perto do lojista do seu time.' }); return; }
    const lvl = ts[m.id]; if (lvl >= up.max) { c.send('deny', { text: 'Melhoria já está no máximo.' }); return; }
    const cost = up.cost[lvl]; if (p.diamond < cost) { c.send('deny', { text: `Precisa de ${cost} diamantes.` }); return; }
    p.diamond -= cost; ts[m.id] = lvl + 1;
    this.broadcast('chat', { from: '*', text: `${p.name} comprou ${up.name} ${lvl + 1} para o time ${TEAMS.find((t) => t.id === p.team)?.name}!` });
    c.send('bought', {});
  }

  onEat(c) {
    const p = this.playerOk(c); if (!p || p.apples <= 0 || p.hp >= 20 || !this.rate(c.sessionId, 'eat', BW.apple.cd)) return;
    p.apples--; p.hp = Math.min(20, p.hp + BW.apple.heal); c.send('healed', {});
  }

  kill(id, p, killer) {
    if (!p.alive) return;
    p.alive = false; p.hp = 0;
    const ts = this.state.teams.get(p.team), fin = !ts?.bed;
    if (killer) { killer.kills++; if (fin) killer.finals++; }
    this.broadcast('chat', { from: '*', text: `${p.name} ${killer ? `foi derrotado por ${killer.name}` : 'caiu no vazio'}${fin ? ' — ABATE FINAL!' : ''}` });
    this.broadcast('kill', { victim: p.name, vt: p.team, killer: killer?.name || '', kt: killer?.team || '', final: fin });
    p.sword = Math.min(p.sword, 1); p.armor = Math.min(p.armor, 1);
    if (ts?.bed) this.respawns.set(id, BW.respawn);
    else {
      p.spectator = true;
      const b = this.bodies.get(id); if (b) { b.y = Math.max(b.y, 36); p.y = b.y; }
      this.checkWin();
    }
  }

  runEvents() {
    const ev = BW.events[this.eventIdx]; if (!ev) return;
    if (this.elapsed < ev.at / SPEED) return;
    this.eventIdx++;
    if (ev.id === 'dia2') this.diaLevel = 1; else if (ev.id === 'dia3') this.diaLevel = 2; else if (ev.id === 'em2') this.emLevel = 1; else if (ev.id === 'em3') this.emLevel = 2;
    else if (ev.id === 'beds') {
      this.startedTeams.forEach((id) => {
        const mt = this.meta.teams.find((t) => t.id === id), ts = this.state.teams.get(id);
        mt.bed.forEach(([x, y, z]) => { if (isBed(this.world.get(x, y, z))) this.setBlock(x, y, z, B.AIR); }); if (ts) ts.bed = false;
      });
      this.broadcast('bedBroken', { team: '*' });
    } else if (ev.id === 'end') { this.endGame(''); return; }
    this.broadcast('bwEvent', { id: ev.id, name: ev.name });
    this.broadcast('chat', { from: '*', text: `${ev.name}!` });
  }

  update(dt) {
    const st = this.state, n = st.players.size;
    if (st.phase === 'waiting') {
      st.info = n < 2 ? `Aguardando jogadores (${n}/2)... treino solo com robôs em ${Math.max(0, Math.ceil(BW.solo - this.soloTimer))}s` : '';
      if (n === 0) { st.timer = BW.wait; this.soloTimer = 0; return; }
      if (n >= 2) { st.timer = Math.max(0, st.timer - dt); this.soloTimer = 0; if (st.timer === 0) this.startGame(); }
      else { this.soloTimer += dt; st.timer = BW.wait; if (this.soloTimer >= BW.solo) this.startGame(); }
      return;
    }
    if (st.phase === 'ended') {
      st.timer = Math.max(0, st.timer - dt);
      if (st.timer === 0) this.resetToLobby();
      return;
    }
    st.timer = Math.max(0, st.timer - dt); this.elapsed += dt;
    this.brains.forEach((br) => { try { br.think(dt); } catch (e) { if (!this.botErr) { this.botErr = true; console.error('erro no robô:', e); } } });
    this.runEvents(); if (st.phase !== 'playing') return;
    if (st.timer === 0) { this.endGame(''); return; }
    const next = BW.events[this.eventIdx]; st.bwEvent = next ? next.name : ''; st.bwEventIn = next ? Math.max(0, next.at / SPEED - this.elapsed) : 0;
    for (const [id, t] of this.respawns) {
      const left = t - dt;
      if (left <= 0) {
        this.respawns.delete(id);
        const p = st.players.get(id);
        if (p) { p.alive = true; p.hp = 20; p.shield = BW.protect; this.teleport(id, this.spawnFor(p)); }
      } else this.respawns.set(id, left);
    }
    st.players.forEach((p) => { if (p.shield > 0) p.shield = Math.max(0, p.shield - dt); });
    // TNT acesa
    for (let i = this.fuses.length - 1; i >= 0; i--) { const f = this.fuses[i]; f.t -= dt; if (f.t <= 0) { this.fuses.splice(i, 1); this.explode(f); } }
    // geradores por time (a Forja acelera) e de diamante no centro (sobe de nível com os eventos)
    this.gen.forEach((g, teamId) => {
      const ts = st.teams.get(teamId), mt = this.meta.teams.find((t) => t.id === teamId), k = 1 + 0.5 * (ts?.forge || 0);
      g.iron += dt; g.gold += dt;
      const gi = g.iron >= BW.ironEvery / k, gg = g.gold >= BW.goldEvery / k; if (gi) g.iron = 0; if (gg) g.gold = 0;
      if (!gi && !gg) return;
      st.players.forEach((p) => {
        if (!p.alive || p.spectator || p.team !== teamId) return;
        if (Math.hypot(p.x - mt.gen.x, p.z - mt.gen.z) < 3.8 && Math.abs(p.y - mt.gen.y) < 3) { if (gi) p.iron = Math.min(128, p.iron + 1); if (gg) p.gold = Math.min(64, p.gold + 1); }
      });
    });
    this.genDia += dt;
    if (this.genDia >= BW.diamondEvery[this.diaLevel]) {
      this.genDia = 0;
      st.players.forEach((p) => {
        if (!p.alive || p.spectator) return;
        if (this.meta.diamondGens.some((g) => Math.hypot(p.x - g.x, p.z - g.z) < 4 && Math.abs(p.y - g.y) < 3)) p.diamond = Math.min(32, p.diamond + 1);
      });
    }
    this.genEm += dt;
    if (this.genEm >= BW.emeraldEvery[this.emLevel]) {
      this.genEm = 0;
      st.players.forEach((p) => {
        if (!p.alive || p.spectator) return;
        if (this.meta.emeraldGens.some((g) => Math.hypot(p.x - g.x, p.z - g.z) < 4.5 && Math.abs(p.y - g.y) < 3)) p.emerald = Math.min(32, p.emerald + 1);
      });
    }
    this.checkWin();
  }
}

// ---------------- STEAL A PET ----------------
const SP = {
  rebirthMax: REBIRTH.max, rebirthBonus: REBIRTH.bonus,
  gears: { luck: { name: 'Poção da Sorte', cost: 2500, field: 'luck', time: 90 }, speed: { name: 'Capa de Velocidade', cost: 800, field: 'boost', time: 40 }, cloak: { name: 'Capa de Invisibilidade', cost: 1500, field: 'cloak', time: 25 } },
  divine: { every: 300, priceMul: 55 },
  belt: { life: BELT.life, every: 5, max: 10, buyRange: BELT.buyRange, priceMul: 80 }, // geometria da esteira em shared/pets.js
  crate: { every: 80, range: 2.6 },
  dexBonus: 0.05,
  offlineMax: 7200, offlineRate: 0.25,
  trap: { cost: 1200, max: 3, radius: 1.1, stun: 3.5 },
  pity: 12, upgMax: FACTORY.max, upgBonus: FACTORY.bonus,
  startCoins: 2000, slots: 15, baseSlots: 10, bonusSlots: 5, buyRange: 3.2, stealRange: 3.4, batRange: 3.8, batCd: 800, holdMax: 60, lockTime: 45, lockCd: 60, plotHalf: 7 };

// ---- Persistência do Steal a Pet: progresso salvo por "token" anônimo do navegador (arquivo JSON local) ----
const saveFile = () => process.env.SAVE_FILE || new URL('../data/stealpet-saves.json', import.meta.url).pathname;
let saves = null, saveTimer = null;
const MAX_SAVES = 5000; // limite de perfis guardados (tokens anônimos): evita crescimento infinito do arquivo
const loadSaves = () => {
  if (saves) return saves;
  try { saves = JSON.parse(fs.readFileSync(saveFile(), 'utf8')); }
  catch (e) { saves = {}; if (e.code !== 'ENOENT') { try { fs.renameSync(saveFile(), saveFile() + '.corrompido-' + Date.now()); } catch { /* ok */ } console.error('Arquivo de progresso ilegível; guardei uma cópia e comecei vazio.'); } } // nunca sobrescreve um arquivo corrompido sem guardar cópia
  return saves;
};
const flushSaves = () => {
  saveTimer = null;
  try {
    const keys = Object.keys(saves);
    if (keys.length > MAX_SAVES) keys.sort((a, b) => (saves[a].at || 0) - (saves[b].at || 0)).slice(0, keys.length - MAX_SAVES).forEach((k) => delete saves[k]); // descarta os mais antigos
    fs.mkdirSync(path.dirname(saveFile()), { recursive: true });
    const tmp = saveFile() + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(saves)); fs.renameSync(tmp, saveFile()); // escrita atômica: uma queda no meio não corrompe o arquivo
  } catch { /* disco indisponível: ignora */ }
};
const writeSaves = () => { if (!saveTimer) saveTimer = setTimeout(flushSaves, 1500); };
export const flushSavesNow = () => { if (saves) flushSaves(); };
export const _testSetSave = (t, o) => { loadSaves()[t] = o; }; // só para testes
// ---- backup do progresso no navegador (o disco do Render gratuito se apaga a cada reinício) ----
// O servidor assina o save de cada jogador (HMAC amarrado ao token dele) e o cliente guarda a cópia. Se o servidor não tem o save,
// aceita a cópia do cliente SE a assinatura bater: não dá para forjar moedas nem levar o progresso de outro jogador.
// A chave vem de SAVE_SECRET (ou, na falta, de ADMIN_PASSWORD_HASH): variáveis de ambiente que sobrevivem a reinícios. Sem nenhuma, o backup fica desligado.
const backupKey = () => { const s = process.env.SAVE_SECRET || process.env.ADMIN_PASSWORD_HASH; return s ? crypto.createHash('sha256').update('stealpet-backup:' + s).digest() : null; };
const signBackup = (token, json) => { const k = backupKey(); return k ? crypto.createHmac('sha256', k).update(token + '|' + json).digest('hex') : null; };
export const verifyBackup = (token, json, sig) => {
  if (!backupKey() || typeof json !== 'string' || typeof sig !== 'string' || json.length > 30000) return false;
  const exp = signBackup(token, json); return exp.length === sig.length && crypto.timingSafeEqual(Buffer.from(exp), Buffer.from(sig));
};

// Ranking histórico (placa na praça do Steal a Pet): renda por segundo de quem já jogou, a partir dos progressos salvos.
export function topSaves(n = 8) {
  return Object.values(loadSaves()).map((s) => {
    const pets = Array.isArray(s.pets) ? s.pets : [], dexB = typeof s.dex === 'string' && s.dex.length === PETS.length ? BIOMES.filter((b) => b.pets.every((t) => s.dex[t] === '1')).length : 0;
    const inc = pets.reduce((a, q) => (PETS[q?.type] && SIZES[q.size] && MUTATIONS[q.mut] ? a + petIncome(q.type, q.size, q.mut) : a), 0) * (1 + (s.rebirths || 0) * SP_RB + dexB * 0.05);
    return { name: String(s.name || '?').slice(0, 16), rebirths: s.rebirths || 0, income: Math.round(inc), pets: pets.length };
  }).filter((e) => e.income > 0).sort((a, b) => b.income - a.income).slice(0, n);
}
const SP_RB = 0.5;
const cleanToken = (t) => (typeof t === 'string' && /^[a-z0-9]{16,40}$/.test(t) ? t : '');

export class StealPetRoom extends BaseRoom {
  levelId = 'stealpet';
  maxClients = 8;

  onCreate(o) {
    super.onCreate(o);
    this.state.phase = 'free'; this.state.timer = 0;
    this.tokens = new Map(); this.tokenDay = new Map(); this.saveAcc = 0; this.questMap = new Map();
    this.nextPet = 1; this.steals = new Map(); this.heldAt = new Map(); this.lockCd = new Map(); this.tickAcc = 0;
    this.state.event = ''; this.state.eventLeft = 0;
    this.eventEvery = Number(process.env.EVENT_EVERY) || 240; this.eventTime = Number(process.env.EVENT_TIME) || 90;
    this.nextEventIn = process.env.EVENT_NOW ? 3 : this.eventEvery * (0.6 + Math.random() * 0.8); this.forcedEvent = process.env.EVENT_NOW || '';
    this.onMessage('buyEgg', (c, m) => this.buyEgg(c, m));
    this.onMessage('stealStart', (c, m) => this.stealStart(c, m));
    this.onMessage('steal', (c, m) => this.steal(c, m));
    this.onMessage('place', (c) => this.place(c));
    this.onMessage('drop', (c) => this.drop(c));
    this.onMessage('sell', (c, m) => this.sell(c, m));
    this.onMessage('lock', () => {}); // a trava agora é o botão da base; clientes antigos que ainda mandam 'lock' são ignorados
    this.onMessage('home', (c) => { const p = this.playerOf(c); if (!p || p.plot < 0 || p.holding || !this.rate(c.sessionId, 'home', 1500)) return; this.teleport(c.sessionId, this.spawnFor(p)); }); // B: volta para a própria base (não vale carregando um pet)
    this.onMessage('rebirth', (c) => this.rebirth(c));
    this.onMessage('factory', (c) => this.buyFactory(c));
    this.onMessage('sellCheap', (c) => this.sellCheap(c));
    this.onMessage('fav', (c, m) => { const q = this.state.pets.get(String(m?.id)); if (q && q.owner === c.sessionId && this.rate(c.sessionId, 'fav', 150)) q.fav = q.fav ? 0 : 1; });
    this.onMessage('buyOffer', (c, m) => this.buyOffer(c, m));
    this.onMessage('openCrate', (c) => this.openCrate(c));
    this.onMessage('fuse', (c, m) => this.fuse(c, m));
    this.onMessage('trap', (c) => this.placeTrap(c)); this.nextTrap = 1;
    this.tradeReqs = new Map(); this.trades = new Map(); this.tradeOf = new Map(); this.nextTrade = 1;
    this.onMessage('tradeReq', (c, m) => this.tradeReq(c, m)); this.onMessage('tradeAnswer', (c, m) => this.tradeAnswer(c, m)); this.onMessage('tradeOffer', (c, m) => this.tradeOffer(c, m)); this.onMessage('tradeReady', (c, m) => this.tradeReady(c, m)); this.onMessage('tradeCancel', (c) => this.cancelTrade(c.sessionId, 'cancelada'));
    this.thieves = new Map(); // ladrões ativos: id do jogador -> { left, loss, gain }
    this.state.crateOn = 0; this.crateIn = process.env.CRATE_NOW ? 4 : SP.crate.every * (0.5 + Math.random() * 0.6);
    this.nextOffer = 1; this.offerIn = 1.5;
    this.onMessage('gear', (c, m) => this.buyGear(c, m));
  }
  plotOf(p) { return this.world.meta.plots[p.plot]; }
  spawnFor(p) { return (p && p.plot >= 0 && this.plotOf(p)?.spawn) || this.world.meta.spawn; }
  afterJoin(client, p, options) {
    const used = new Set(); this.state.players.forEach((q) => { if (q !== p && q.plot >= 0) used.add(q.plot); });
    p.plot = [0, 1, 2, 3, 4, 5, 6, 7].find((i) => !used.has(i)) ?? 0;
    p.coins = SP.startCoins;
    this.restore(client, p, cleanToken(options?.token), options?.backup);
    // Modos de desenvolvimento (não usados em produção): DEV_COINS=<n> dá moedas; DEV_FILL=1 enche a base de pets.
    if (process.env.DEV_COINS) p.coins = Number(process.env.DEV_COINS);
    if (process.env.DEV_FILL) for (let i = 0; i < SP.baseSlots; i++) {
      const r = rollEgg(Math.floor(Math.random() * BIOMES.length)); const pet = new Pet();
      Object.assign(pet, { type: r.type, size: r.size, mut: process.env.DEV_MUT ? i % MUTATIONS.length : r.mut, owner: client.sessionId, slot: i, holder: '' }); this.state.pets.set(String(this.nextPet++), pet); this.discover(client.sessionId, r.type);
    }
    this.teleport(client.sessionId, this.spawnFor(p));
    const sv = this.tokens.get(client.sessionId) && loadSaves()[this.tokens.get(client.sessionId)]?.quests;
    const qs = Array.isArray(sv) && sv.length === 3 ? sv.map((q) => ({ k: String(q.k), name: String(q.name).slice(0, 60), goal: Number(q.goal) || 1, prog: Number(q.prog) || 0, reward: Number(q.reward) || 500 })).filter((q) => ['buy', 'earn', 'steal', 'rare'].includes(q.k)) : [];
    while (qs.length < 3) qs.push(this.newQuest(p, qs[qs.length - 1]?.k));
    this.setQuests(client.sessionId, qs);
  }
  restore(client, p, token, backup) {
    if (!token) return; this.tokens.set(client.sessionId, token);
    if (!loadSaves()[token] && backup && verifyBackup(token, backup.json, backup.sig)) { try { const b = JSON.parse(backup.json); if (b && typeof b === 'object') { loadSaves()[token] = b; writeSaves(); console.log('[progresso] backup do navegador aceito (o servidor não tinha o save)'); } } catch { /* backup ilegível: ignora */ } }
    const s = loadSaves()[token]; if (!s) { this.tokenDay.set(client.sessionId, { day: Math.floor(Date.now() / 86400000), streak: 1 }); return; }
    p.upg = Math.min(SP.upgMax, Math.max(0, Math.floor(s.upg) || 0));
    if (Number.isFinite(s.pity)) (this.pity ||= new Map()).set(client.sessionId, Math.min(SP.pity, Math.max(0, Math.floor(s.pity))));
    if (typeof s.dex === 'string' && /^[01]+$/.test(s.dex) && s.dex.length === PETS.length) p.dex = s.dex;
    p.coins = Math.max(0, Number(s.coins) || SP.startCoins); p.rebirths = Math.min(SP.rebirthMax, Math.max(0, Math.floor(s.rebirths) || 0));
    let inc = 0;
    (Array.isArray(s.pets) ? s.pets : []).slice(0, SP.slots).forEach((q, i) => {
      const type = Math.floor(q?.type), size = Math.floor(q?.size), mut = Math.floor(q?.mut);
      if (!(type >= 0 && type < PETS.length && size >= 0 && size < SIZES.length && mut >= 0 && mut < MUTATIONS.length)) return;
      const pet = new Pet(); Object.assign(pet, { type, size, mut, owner: client.sessionId, slot: i, holder: '', fav: q?.fav ? 1 : 0 }); this.state.pets.set(String(this.nextPet++), pet); inc += petIncome(type, size, mut);
      if (p.dex.length !== PETS.length) p.dex = '0'.repeat(PETS.length); if (p.dex[type] !== '1') p.dex = p.dex.slice(0, type) + '1' + p.dex.slice(type + 1);
    });
    // recompensa diária: dias seguidos aumentam o prêmio (até 7); perder um dia zera a sequência
    { const today = Math.floor(Date.now() / 86400000), last = Number.isFinite(s.day) ? s.day : null; if (last !== today) { const streak = last === today - 1 ? Math.min(7, (s.streak || 1) + 1) : 1, reward = Math.max(800, Math.floor(inc * this.incomeMul(p) * 90 * streak)); p.coins += reward; this.tokenDay.set(client.sessionId, { day: today, streak }); setTimeout(() => client.send('daily', { streak, reward }), 1500); } else this.tokenDay.set(client.sessionId, { day: today, streak: s.streak || 1 }); }
    const away = Math.min(SP.offlineMax, Math.max(0, (Date.now() - (s.at || Date.now())) / 1000));
    const gain = Math.floor(inc * this.incomeMul(p) * away * SP.offlineRate);
    if (gain > 0) { p.coins += gain; setTimeout(() => client.send('offline', { gain, secs: Math.floor(away) }), 800); }
  }
  snapshot(sid) {
    const token = this.tokens.get(sid), p = this.state.players.get(sid); if (!token || !p) return;
    const pets = []; this.state.pets.forEach((pt) => { if (pt.owner === sid) pets.push({ type: pt.type, size: pt.size, mut: pt.mut, slot: pt.slot, fav: pt.fav ? 1 : 0 }); });
    pets.sort((a, b) => a.slot - b.slot);
    loadSaves()[token] = { name: p.name, coins: Math.floor(p.coins), rebirths: p.rebirths, upg: p.upg, pity: this.pity?.get(sid) || 0, dex: this.dexOf(p), day: this.tokenDay.get(sid)?.day, streak: this.tokenDay.get(sid)?.streak || 1, pets, quests: this.questMap.get(sid) || [], at: Date.now() }; writeSaves();
    const c = this.clients.find((q) => q.sessionId === sid), json = JSON.stringify(loadSaves()[token]), sig = signBackup(token, json); if (c && sig) c.send('backup', { json, sig }); // cópia assinada para o navegador guardar
  }
  beforeLeave(client) { this.cancelTrade(client.sessionId, 'o outro jogador saiu'); this.snapshot(client.sessionId); this.lastQ?.delete(client.sessionId); this.lockCd.delete(client.sessionId); this.pity?.delete(client.sessionId); this.onLockBtn?.delete(client.sessionId); this.tokens.delete(client.sessionId); this.tokenDay.delete(client.sessionId); this.questMap.delete(client.sessionId); }
  afterLeave() {
    const present = new Set(this.state.players.keys());
    for (const [id, pet] of [...this.state.pets]) {
      if (!present.has(pet.owner)) { this.state.pets.delete(id); continue; }
      if (pet.holder && !present.has(pet.holder)) pet.holder = '';
    }
  }
  playerOf(c) { return this.state.players.get(c.sessionId); }
  ownedSlots(sid) { const used = new Set(); this.state.pets.forEach((pt) => { if (pt.owner === sid) used.add(pt.slot); }); return used; }
  capacity(sid) { const p = this.state.players.get(sid); return SP.baseSlots + (p && p.rebirths >= 1 ? SP.bonusSlots : 0); }
  freeSlot(sid) { const used = this.ownedSlots(sid), cap = this.capacity(sid); for (let i = 0; i < cap; i++) if (!used.has(i)) return i; return -1; }
  inOwnPlot(p) { const pl = this.plotOf(p); return pl && Math.abs(p.x - pl.cx) <= SP.plotHalf && Math.abs(p.z - pl.cz) <= SP.plotHalf; }
  petPad(pet) { const owner = this.state.players.get(pet.owner); const pl = owner && this.plotOf(owner); return pl?.slots[pet.slot]; }

  buyEgg(c, m) {
    const p = this.playerOf(c); if (!p || !this.rate(c.sessionId, 'egg', 400)) return;
    const b = Math.floor(m?.biome); const egg = this.world.meta.eggs[b], biome = BIOMES[b];
    if (!egg || !biome) return;
    if (Math.hypot(p.x - egg.x, p.z - egg.z) > SP.buyRange || Math.abs(p.y - (egg.y - 1)) > 3) { c.send('deny', { text: 'Chegue perto da banca do ovo.' }); return; }
    if (p.coins < biome.eggPrice) { c.send('deny', { text: 'Moedas insuficientes.' }); return; }
    const slot = this.freeSlot(c.sessionId);
    if (slot < 0) { c.send('deny', { text: 'Sua base está cheia! Venda um pet (P).' }); return; }
    p.coins -= biome.eggPrice;
    const ev = EVENTS.find((e) => e.id === this.state.event);
    // "pity": depois de 12 ovos sem pet Raro (raridade 3+), o próximo ovo garante um (se o bioma tiver)
    let r = rollEgg(b, Math.random, ev ? ev.mut : null); this.pity ||= new Map(); const miss = this.pity.get(c.sessionId) || 0;
    if (p.luck > 0) { const r2 = rollEgg(b, Math.random, ev ? ev.mut : null); if (PETS[r2.type].rarity > PETS[r.type].rarity || (PETS[r2.type].rarity === PETS[r.type].rarity && r2.mut > r.mut)) r = r2; } // sorte: sorteia duas vezes e fica com o melhor
    if (miss >= SP.pity && biome.pets.some((t) => PETS[t].rarity >= 3)) { for (let i = 0; i < 60 && PETS[r.type].rarity < 3; i++) r = rollEgg(b, Math.random, ev ? ev.mut : null); }
    this.pity.set(c.sessionId, PETS[r.type].rarity >= 3 ? 0 : miss + 1);
    const pet = new Pet(); pet.type = r.type; pet.size = r.size; pet.mut = r.mut; pet.owner = c.sessionId; pet.slot = slot; pet.holder = '';
    const id = String(this.nextPet++); this.state.pets.set(id, pet);
    c.send('hatched', { id, type: r.type, size: r.size, mut: r.mut });
    this.progress(c.sessionId, 'buy', 1); if (PETS[r.type].rarity >= 3) this.progress(c.sessionId, 'rare', 1); this.discover(c.sessionId, r.type);
    const mu = MUTATIONS[r.mut];
    if (PETS[r.type].rarity >= 4 || r.mut >= 2) this.broadcast('chat', { from: '*', text: `${p.name} chocou ${mu.name ? mu.name + ' ' : ''}${PETS[r.type].name} (${RARITIES[PETS[r.type].rarity].name})!` });
  }

  stealStart(c, m) {
    const p = this.playerOf(c), pet = this.state.pets.get(String(m?.id)); if (!p || !pet) return;
    this.steals.set(c.sessionId, { id: String(m.id), t0: Date.now() });
  }
  steal(c, m) {
    const p = this.playerOf(c), id = String(m?.id), pet = this.state.pets.get(id); if (!p || !pet || p.holding) return;
    const st = this.steals.get(c.sessionId); this.steals.delete(c.sessionId);
    if (!st || st.id !== id || (Date.now() - st.t0) / 1000 < stealTime(pet.type) * 0.85) { c.send('deny', { text: 'Segure E até completar a barra.' }); return; }
    const owner = this.state.players.get(pet.owner);
    if (!owner || pet.owner === c.sessionId || pet.holder) return;
    if (owner.lockLeft > 0) { c.send('deny', { text: 'Essa base está trancada!' }); return; }
    const pad = this.petPad(pet);
    if (!pad || Math.hypot(p.x - pad.x, p.z - pad.z) > SP.stealRange + 0.6 || Math.abs(p.y - pad.y) > 3) return;
    pet.holder = c.sessionId; p.holding = id; this.heldAt.set(id, Date.now()); this.progress(c.sessionId, 'steal', 1);
    owner.stolenBy = c.sessionId;
    this.clients.find((cl) => cl.sessionId === pet.owner)?.send('stolen', { name: PETS[pet.type].name, by: p.name, id: c.sessionId });
    this.broadcast('chat', { from: '*', text: `${p.name} roubou ${PETS[pet.type].name} de ${owner.name}!` });
  }
  returnPet(id, why) {
    const pet = this.state.pets.get(id); if (!pet) return;
    const th = this.state.players.get(pet.holder); if (th) th.holding = '';
    const ow = this.state.players.get(pet.owner); if (ow) ow.stolenBy = '';
    pet.holder = ''; this.heldAt.delete(id);
    this.clients.find((cl) => cl.sessionId === pet.owner)?.send('returned', { name: PETS[pet.type].name, why });
  }
  place(c) {
    const p = this.playerOf(c); if (!p || !p.holding) return;
    const pet = this.state.pets.get(p.holding); if (!pet) { p.holding = ''; return; }
    if (!this.inOwnPlot(p)) { c.send('deny', { text: 'Leve o pet até a sua base.' }); return; }
    const slot = this.freeSlot(c.sessionId);
    if (slot < 0) { c.send('deny', { text: 'Sua base está cheia!' }); return; }
    const old = pet.owner; { const oo = this.state.players.get(old); if (oo) oo.stolenBy = ''; }
    pet.owner = c.sessionId; pet.slot = slot; pet.holder = ''; p.holding = ''; this.discover(c.sessionId, pet.type); this.heldAt.delete(String(this.keyOf(pet)));
    this.clients.find((cl) => cl.sessionId === old)?.send('lost', { name: PETS[pet.type].name });
    c.send('chat', { from: '*', text: `Você guardou ${PETS[pet.type].name}!` });
  }
  keyOf(pet) { for (const [k, v] of this.state.pets) if (v === pet) return k; return ''; }
  drop(c) { const p = this.playerOf(c); if (p?.holding) this.returnPet(p.holding, 'solto'); }
  // vende de uma vez os pets comuns/incomuns sem mutação e não favoritos (libera vagas rápido)
  sellCheap(c) {
    const p = this.playerOf(c); if (!p || !this.rate(c.sessionId, 'sellCheap', 800)) return;
    if (!this.inOwnPlot(p)) { c.send('deny', { text: 'Fique na sua base para vender.' }); return; }
    let n = 0, gain = 0;
    [...this.state.pets.entries()].forEach(([id, q]) => { if (q.owner === c.sessionId && !q.holder && !q.fav && q.mut === 0 && PETS[q.type].rarity <= 1) { gain += petValue(q.type, q.size, q.mut); n++; this.state.pets.delete(id); } });
    if (!n) { c.send('deny', { text: 'Nenhum pet comum para vender (favoritos e mutantes ficam).' }); return; }
    p.coins += gain; c.send('sold', { name: `${n} pets comuns`, gain });
  }
  sell(c, m) {
    const p = this.playerOf(c), id = String(m?.id), pet = this.state.pets.get(id);
    if (!p || !pet || pet.owner !== c.sessionId || pet.holder || !this.inOwnPlot(p)) { if (p) c.send('deny', { text: 'Fique na sua base para vender.' }); return; }
    if (pet.fav) { c.send('deny', { text: 'Pet favorito: tire a estrela para vender.' }); return; }
    const gain = petValue(pet.type, pet.size, pet.mut); p.coins += gain; c.send('sold', { name: PETS[pet.type].name, gain }); this.state.pets.delete(id);
  }
  // Carrossel: o pet gira em anel ao redor do centro da praça; a posição é função do tempo do servidor.
  offerPos(o, t = this.roomTime) { return beltPos(o.born, t); }
  spawnOffer() {
    const ev = EVENTS.find((e) => e.id === this.state.event);
    const bi = Math.min(BIOMES.length - 1, Math.floor(Math.pow(Math.random(), 1.9) * BIOMES.length)); // mais comum nos biomas baixos
    const r = rollEgg(bi, Math.random, ev ? ev.mut : null), o = new Offer();
    Object.assign(o, { type: r.type, size: r.size, mut: r.mut, born: this.roomTime, price: Math.max(40, Math.round(petIncome(r.type, r.size, r.mut) * SP.belt.priceMul)) });
    this.state.offers.set(String(this.nextOffer++), o);
    if (PETS[o.type].rarity >= 5) this.broadcast('rareOffer', { name: `${MUTATIONS[o.mut].name ? MUTATIONS[o.mut].name + ' ' : ''}${PETS[o.type].name}`, rarity: PETS[o.type].rarity, price: o.price });
    if (PETS[o.type].rarity >= 5) this.broadcast('chat', { from: '*', text: `${RARITIES[PETS[o.type].rarity].name} na esteira: ${MUTATIONS[o.mut].name ? MUTATIONS[o.mut].name + ' ' : ''}${PETS[o.type].name}! Corra para pegar!` }); // mítico e secreto são anunciados
  }
  // oferta DIVINA: um pet dos 3 últimos biomas, grande, com preço alto; dura mais tempo e é anunciada para todos
  spawnDivine() {
    const bi = BIOMES.length - 1 - Math.floor(Math.random() * 3), r = rollEgg(bi, Math.random, null), size = Math.max(r.size, 1 + Math.floor(Math.random() * 2)), o = new Offer();
    const top = PETS.filter((q) => q.biome === bi).sort((a, b) => b.rarity - a.rarity)[0]; const type = Math.random() < 0.7 ? top.type : r.type;
    Object.assign(o, { type, size, mut: Math.max(r.mut, 1), born: this.roomTime, big: 1, price: Math.round(petIncome(type, size, Math.max(r.mut, 1)) * SP.divine.priceMul) });
    this.state.offers.set('d' + this.nextOffer++, o);
    this.broadcast('divine', { name: `${MUTATIONS[o.mut].name ? MUTATIONS[o.mut].name + ' ' : ''}${PETS[type].name}`, price: o.price });
    this.broadcast('chat', { from: '*', text: `Oferta DIVINA na esteira: ${PETS[type].name}! Corra!` });
  }
  buyOffer(c, m) {
    const p = this.playerOf(c), id = String(m?.id), o = this.state.offers.get(id); if (!p || !o || !this.rate(c.sessionId, 'offer', 300)) return;
    const pos = this.offerPos(o);
    if (Math.hypot(p.x - pos.x, p.z - pos.z) > SP.belt.buyRange || Math.abs(p.y - this.world.meta.top) > 3) { c.send('deny', { text: 'Chegue perto do pet na esteira.' }); return; }
    if (p.coins < o.price) { c.send('deny', { text: 'Moedas insuficientes.' }); return; }
    const slot = this.freeSlot(c.sessionId);
    if (slot < 0) { c.send('deny', { text: 'Sua base está cheia! Venda um pet (P).' }); return; }
    p.coins -= o.price;
    const pet = new Pet(); Object.assign(pet, { type: o.type, size: o.size, mut: o.mut, owner: c.sessionId, slot, holder: '' });
    this.state.pets.set(String(this.nextPet++), pet); this.state.offers.delete(id);
    c.send('hatched', { id, type: o.type, size: o.size, mut: o.mut });
    this.progress(c.sessionId, 'buy', 1); if (PETS[o.type].rarity >= 3) this.progress(c.sessionId, 'rare', 1); this.discover(c.sessionId, o.type);
    if (PETS[o.type].rarity >= 4 || o.mut >= 2) this.broadcast('chat', { from: '*', text: `${p.name} comprou ${MUTATIONS[o.mut].name ? MUTATIONS[o.mut].name + ' ' : ''}${PETS[o.type].name} (${RARITIES[PETS[o.type].rarity].name}) na esteira!` });
  }
  // ---- missões: 3 ativas por jogador; ao completar, paga a recompensa e sorteia outra ----
  newQuest(p, avoid = '') {
    const inc = Math.max(20, p.income), kinds = ['buy', 'earn', 'steal', 'rare'].filter((k) => k !== avoid), k = kinds[Math.floor(Math.random() * kinds.length)];
    const base = Math.max(400, Math.floor(inc * 120));
    if (k === 'buy') { const n = 2 + Math.floor(Math.random() * 3); return { k, name: `Compre ${n} pets`, goal: n, prog: 0, reward: base }; }
    if (k === 'earn') { const g = Math.max(2000, Math.round(inc * 240 / 100) * 100); return { k, name: `Ganhe ${g} moedas`, goal: g, prog: 0, reward: Math.floor(base * 1.5) }; }
    if (k === 'steal') return { k, name: 'Roube 1 pet de outro jogador', goal: 1, prog: 0, reward: base * 2 };
    return { k, name: 'Consiga 1 pet Raro ou melhor', goal: 1, prog: 0, reward: base * 2 };
  }
  setQuests(sid, arr) { const p = this.state.players.get(sid); if (!p) return; this.questMap.set(sid, arr); p.quests = JSON.stringify(arr.map((q) => [q.name, Math.min(q.goal, Math.floor(q.prog)), q.goal, q.reward])); }
  progress(sid, kind, n) {
    const p = this.state.players.get(sid), arr = this.questMap.get(sid); if (!p || !arr) return;
    let changed = false;
    arr.forEach((q, i) => {
      if (q.k !== kind) return; q.prog += n; changed = true;
      if (q.prog >= q.goal) {
        p.coins += q.reward; this.clients.find((c) => c.sessionId === sid)?.send('quest', { name: q.name, reward: q.reward });
        arr[i] = this.newQuest(p, kind);
      }
    });
    if (changed && (kind !== 'earn' || Math.floor(arr.reduce((s, q) => s + q.prog, 0)) !== this.lastQ?.get(sid))) { this.setQuests(sid, arr); (this.lastQ ||= new Map()).set(sid, Math.floor(arr.reduce((s, q) => s + q.prog, 0))); }
  }
  // ---- caixa misteriosa: aparece na praça; o primeiro a abrir leva o prêmio ----
  spawnCrate() {
    const side = Math.random() < 0.5 ? -1 : 1; // na praça comprida, ao lado da esteira
    this.state.crateX = side * (8 + Math.random() * 1.2) + 0.5; this.state.crateZ = (Math.random() * 2 - 1) * 30 + 0.5; this.state.crateOn = 1;
    this.broadcast('crate', { x: this.state.crateX, z: this.state.crateZ });
    this.broadcast('chat', { from: '*', text: 'Uma caixa misteriosa apareceu na praça! Corra e abra com E.' });
  }
  openCrate(c) {
    const p = this.playerOf(c); if (!p || !this.state.crateOn || !this.rate(c.sessionId, 'crate', 500)) return;
    if (Math.hypot(p.x - this.state.crateX, p.z - this.state.crateZ) > SP.crate.range || Math.abs(p.y - this.world.meta.top) > 3) { c.send('deny', { text: 'Chegue perto da caixa.' }); return; }
    this.state.crateOn = 0; this.crateIn = SP.crate.every * (0.7 + Math.random() * 0.8);
    const roll = Math.random(), base = Math.max(600, Math.floor(Math.max(p.income, 30) * 150));
    let text = '';
    if (roll < 0.5) { p.coins += base; text = `${base} moedas`; }
    else if (roll < 0.75) {
      const slot = this.freeSlot(c.sessionId);
      if (slot < 0) { p.coins += base * 2; text = `${base * 2} moedas (base cheia)`; }
      else { const bi = Math.min(BIOMES.length - 1, Math.floor(Math.pow(Math.random(), 1.5) * BIOMES.length)); const r = rollEgg(bi, Math.random, null); const pet = new Pet(); Object.assign(pet, { type: r.type, size: r.size, mut: r.mut, owner: c.sessionId, slot, holder: '' }); this.state.pets.set(String(this.nextPet++), pet); c.send('hatched', { id: 'crate', type: r.type, size: r.size, mut: r.mut }); text = `${PETS[r.type].name}!`; this.progress(c.sessionId, 'buy', 1); this.discover(c.sessionId, r.type); }
    } else if (roll < 0.88) { p.boost = 60; text = 'Velocidade por 60s'; }
    else if (roll < 0.96) { p.cloak = 40; text = 'Invisibilidade por 40s'; }
    else { p.coins += base * 6; text = `JACKPOT! ${base * 6} moedas`; }
    this.broadcast('crateOpened', { by: p.name });
    this.broadcast('chat', { from: '*', text: `${p.name} abriu a caixa misteriosa e ganhou ${text}` });
    c.send('crateReward', { text });
  }
  // ---- troca de pets: proponha, aceite, cada um escolhe até 3 pets, os dois confirmam ("Pronto") e a troca acontece ----
  tradeSend(tid) {
    const t = this.trades.get(tid); if (!t) return;
    const view = (ids) => ids.map((id) => { const q = this.state.pets.get(id); return q ? { id, type: q.type, size: q.size, mut: q.mut } : null; }).filter(Boolean);
    [[t.a, t.b], [t.b, t.a]].forEach(([me, other]) => this.clients.find((c) => c.sessionId === me)?.send('tradeState', { with: this.state.players.get(other)?.name || '?', mine: view(t.offer[me]), theirs: view(t.offer[other]), ready: [t.ready[me], t.ready[other]] }));
  }
  tradeReq(c, m) {
    const p = this.playerOf(c), to = String(m?.to), q = this.state.players.get(to);
    if (!p || !q || to === c.sessionId || !this.rate(c.sessionId, 'tradeReq', 1200)) return;
    if (p.holding || q.holding || this.tradeOf.has(c.sessionId) || this.tradeOf.has(to)) { c.send('deny', { text: 'Um dos dois já está em uma troca ou carregando um pet roubado.' }); return; }
    this.tradeReqs.set(`${c.sessionId}>${to}`, Date.now()); c.send('chat', { from: '*', text: `Pedido de troca enviado a ${q.name}.` });
    this.clients.find((cl) => cl.sessionId === to)?.send('tradeReq', { from: c.sessionId, name: p.name });
  }
  tradeAnswer(c, m) {
    const from = String(m?.from), key2 = `${from}>${c.sessionId}`, t0 = this.tradeReqs.get(key2); this.tradeReqs.delete(key2);
    if (!t0 || Date.now() - t0 > 25000 || !this.state.players.has(from)) { c.send('deny', { text: 'O pedido de troca expirou.' }); return; }
    if (!m?.ok) { this.clients.find((cl) => cl.sessionId === from)?.send('chat', { from: '*', text: `${this.state.players.get(c.sessionId)?.name} recusou a troca.` }); return; }
    if (this.tradeOf.has(from) || this.tradeOf.has(c.sessionId)) return;
    const tid = String(this.nextTrade++); this.trades.set(tid, { a: from, b: c.sessionId, offer: { [from]: [], [c.sessionId]: [] }, ready: { [from]: false, [c.sessionId]: false } });
    this.tradeOf.set(from, tid); this.tradeOf.set(c.sessionId, tid); this.tradeSend(tid);
  }
  tradeOffer(c, m) {
    const tid = this.tradeOf.get(c.sessionId), t = tid && this.trades.get(tid); if (!t || !Array.isArray(m?.pets) || !this.rate(c.sessionId, 'tradeOffer', 150)) return;
    const ids = [...new Set(m.pets.slice(0, 3).map(String))].filter((id) => { const q = this.state.pets.get(id); return q && q.owner === c.sessionId && !q.holder; });
    t.offer[c.sessionId] = ids; t.ready[t.a] = false; t.ready[t.b] = false; this.tradeSend(tid);
  }
  tradeReady(c, m) {
    const tid = this.tradeOf.get(c.sessionId), t = tid && this.trades.get(tid); if (!t) return;
    t.ready[c.sessionId] = !!m?.on; this.tradeSend(tid);
    if (t.ready[t.a] && t.ready[t.b]) this.executeTrade(tid);
  }
  executeTrade(tid) {
    const t = this.trades.get(tid); if (!t) return; const sides = [[t.a, t.b], [t.b, t.a]];
    const fail = (text) => { [t.a, t.b].forEach((sid) => this.clients.find((cl) => cl.sessionId === sid)?.send('deny', { text })); t.ready[t.a] = t.ready[t.b] = false; this.tradeSend(tid); };
    for (const [sid] of sides) for (const id of t.offer[sid]) { const q = this.state.pets.get(id); if (!q || q.owner !== sid || q.holder) { fail('Um dos pets da troca mudou. Confira de novo.'); return; } }
    for (const [sid, other] of sides) { let owned = 0; this.state.pets.forEach((q) => { if (q.owner === sid) owned++; }); if (owned - t.offer[sid].length + t.offer[other].length > this.capacity(sid)) { fail(`${this.state.players.get(sid)?.name} não tem vagas suficientes na base para essa troca.`); return; } }
    const moved = []; sides.forEach(([sid, other]) => t.offer[sid].forEach((id) => { const q = this.state.pets.get(id); q.owner = other; q.slot = -1; moved.push([id, other]); }));
    moved.forEach(([id, other]) => { const q = this.state.pets.get(id); q.slot = this.freeSlot(other); this.discover(other, q.type); });
    this.broadcast('chat', { from: '*', text: `${this.state.players.get(t.a)?.name} e ${this.state.players.get(t.b)?.name} fizeram uma troca!` });
    [t.a, t.b].forEach((sid) => { this.clients.find((cl) => cl.sessionId === sid)?.send('tradeDone', {}); this.tradeOf.delete(sid); }); this.trades.delete(tid);
  }
  cancelTrade(sid, why) {
    const tid = this.tradeOf.get(sid), t = tid && this.trades.get(tid); if (!t) return;
    [t.a, t.b].forEach((s) => { this.clients.find((cl) => cl.sessionId === s)?.send('tradeEnd', { why }); this.tradeOf.delete(s); }); this.trades.delete(tid);
  }
  // armadilhas: fique na sua base e coloque até 3; quem pisar (que não seja você) fica atordoado e solta o pet
  placeTrap(c) {
    const p = this.playerOf(c); if (!p || !this.rate(c.sessionId, 'trap', 600)) return;
    if (!this.inOwnPlot(p)) { c.send('deny', { text: 'Coloque armadilhas dentro da sua base.' }); return; }
    let mine = 0; this.state.traps.forEach((t) => { if (t.owner === c.sessionId) mine++; });
    if (mine >= SP.trap.max) { c.send('deny', { text: `Você já tem ${SP.trap.max} armadilhas ativas.` }); return; }
    if (p.coins < SP.trap.cost) { c.send('deny', { text: `Armadilha custa ${SP.trap.cost} moedas.` }); return; }
    p.coins -= SP.trap.cost; const t = new Trap(); Object.assign(t, { x: Math.floor(p.x) + 0.5, z: Math.floor(p.z) + 0.5, owner: c.sessionId });
    this.state.traps.set(String(this.nextTrap++), t); c.send('gear', { id: 'trap' });
  }
  checkTraps() {
    [...this.state.traps.entries()].forEach(([k, t]) => {
      if (!this.state.players.has(t.owner)) { this.state.traps.delete(k); return; }
      this.state.players.forEach((q, id) => {
        if (id === t.owner || q.stun > 0 || Math.hypot(q.x - t.x, q.z - t.z) > SP.trap.radius || Math.abs(q.y - this.world.meta.top) > 1.5 || !this.state.traps.has(k)) return;
        this.state.traps.delete(k); q.stun = SP.trap.stun;
        if (q.holding) this.returnPet(q.holding, 'armadilha');
        const ow = this.state.players.get(t.owner);
        this.broadcast('trapped', { x: t.x, z: t.z, by: ow?.name || '', victim: q.name, id });
        this.broadcast('chat', { from: '*', text: `${q.name} caiu na armadilha de ${ow?.name || '?'}!` });
      });
    });
  }
  // fusão: 3 pets iguais (tipo, tamanho e mutação) viram 1 de tamanho maior e mutação melhor, liberando 2 vagas
  fuse(c, m) {
    const p = this.playerOf(c), id = String(m?.id), pet = this.state.pets.get(id);
    if (!p || !pet || pet.owner !== c.sessionId || pet.holder || !this.inOwnPlot(p) || !this.rate(c.sessionId, 'fuse', 500)) return;
    if (pet.size >= SIZES.length - 1) { c.send('deny', { text: 'Esse pet já é do tamanho máximo.' }); return; }
    const mates = []; this.state.pets.forEach((q, k) => { if (k !== id && q.owner === c.sessionId && !q.holder && !q.fav && q.type === pet.type && q.size === pet.size && q.mut === pet.mut) mates.push(k); });
    if (mates.length < 2) { c.send('deny', { text: 'Precisa de 3 pets iguais (mesmo tamanho e mutação).' }); return; }
    mates.slice(0, 2).forEach((k) => this.state.pets.delete(k));
    pet.size++; if (pet.mut === 0) pet.mut = 2; else if (pet.mut > 0 && pet.mut < 4) pet.mut++; // sem mutação vira Diamante: a fusão nunca rende menos que os 3 pets juntos
    c.send('fused', { name: PETS[pet.type].name, size: pet.size, mut: pet.mut });
    this.broadcast('chat', { from: '*', text: `${p.name} fundiu 3 ${PETS[pet.type].name} em um ${SIZES[pet.size].name}${MUTATIONS[pet.mut].name ? ' ' + MUTATIONS[pet.mut].name : ''}!` });
  }
  rebirthCost(r) { return rebirthCost(r); }
  rebirth(c) {
    const p = this.playerOf(c); if (!p || p.holding) return;
    if (p.rebirths >= SP.rebirthMax) { c.send('deny', { text: 'Você já está no renascimento máximo!' }); return; }
    const cost = this.rebirthCost(p.rebirths);
    if (p.coins < cost) { c.send('deny', { text: `Renascer custa ${cost} moedas.` }); return; }
    p.rebirths++; p.upg = 0; p.luck = 0; p.coins = SP.startCoins; p.boost = 0; p.cloak = 0;
    this.broadcast('chat', { from: '*', text: `${p.name} renasceu! (x${p.rebirths}: renda +${p.rebirths * SP.rebirthBonus * 100}%)` });
    c.send('reborn', { n: p.rebirths });
  }
  buyGear(c, m) {
    const p = this.playerOf(c), g = Object.hasOwn(SP.gears, String(m?.id)) ? SP.gears[String(m.id)] : null; if (!p || !g) return;
    if (p.coins < g.cost) { c.send('deny', { text: `${g.name} custa ${g.cost} moedas.` }); return; }
    p.coins -= g.cost; p[g.field] = g.time; c.send('gear', { id: m.id });
  }
  // coleção: pets já obtidos (bitmap em string); cada bioma completo dá +5% de renda
  dexOf(p) { return p.dex.length === PETS.length ? p.dex : '0'.repeat(PETS.length); }
  dexBiomes(p) { const d = this.dexOf(p); return BIOMES.filter((b) => b.pets.every((t) => d[t] === '1')).length; }
  discover(sid, type) {
    const p = this.state.players.get(sid); if (!p) return; const d = this.dexOf(p);
    if (d[type] === '1') return; p.dex = d.slice(0, type) + '1' + d.slice(type + 1);
    this.clients.find((c) => c.sessionId === sid)?.send('discovered', { type, name: PETS[type].name, biomes: this.dexBiomes(p) });
  }
  incomeMul(p) { return 1 + p.rebirths * SP.rebirthBonus + this.dexBiomes(p) * SP.dexBonus + p.upg * SP.upgBonus; }
  upgCost(l) { return factoryCost(l); }
  buyFactory(c) {
    const p = this.playerOf(c); if (!p || !this.rate(c.sessionId, 'upg', 400)) return;
    if (p.upg >= SP.upgMax) { c.send('deny', { text: 'Fábrica no nível máximo!' }); return; }
    const cost = this.upgCost(p.upg); if (p.coins < cost) { c.send('deny', { text: `Melhorar a fábrica custa ${cost} moedas.` }); return; }
    p.coins -= cost; p.upg++; c.send('gear', { id: 'upg' });
  }
  // ---- ladrão: se você está longe da base destrancada, ele aparece; volte para a base (B) ou tranque pisando no botão vermelho dela, em 12 s ----
  // Espantar rende um bônus de moedas; falhar custa um pouco de moedas (nunca o pet).
  updateThieves(dt) {
    this.thiefIn = (this.thiefIn ?? (process.env.THIEF_NOW ? 3 : 90 * (0.7 + Math.random() * 0.6))) - dt;
    if (this.thiefIn <= 0) { this.thiefIn = 100 * (0.7 + Math.random() * 0.8); if (!process.env.THIEF_OFF) this.spawnThief(); } // THIEF_OFF: sem sorteio automático (testes)
    for (const [id, t] of this.thieves) {
      const p = this.state.players.get(id), c = this.clients.find((q) => q.sessionId === id);
      if (!p || !c) { this.thieves.delete(id); continue; }
      if (p.lockLeft > 0 || this.inOwnPlot(p)) { p.coins += t.gain; c.send('thiefEnd', { won: true, gain: t.gain }); this.thieves.delete(id); continue; }
      t.left -= dt;
      if (t.left <= 0) { const loss = Math.min(p.coins, t.loss); p.coins -= loss; c.send('thiefEnd', { won: false, loss }); this.thieves.delete(id); }
    }
  }
  spawnThief() {
    const cands = [...this.state.players.entries()].filter(([id, p]) => !this.thieves.has(id) && p.plot >= 0 && p.lockLeft <= 0 && !this.inOwnPlot(p) && p.income > 0
      && this.clients.some((c) => c.sessionId === id) && [...this.state.pets.values()].some((q) => q.owner === id && !q.holder));
    if (!cands.length) return false;
    const [id, p] = cands[Math.floor(Math.random() * cands.length)], t = { left: 12, loss: Math.round(p.income * 15), gain: Math.round(p.income * 8) + 25 };
    this.thieves.set(id, t); this.clients.find((c) => c.sessionId === id)?.send('thief', { secs: t.left, loss: t.loss, gain: t.gain });
    return true;
  }
  // pisar no botão vermelho do fundo da base a tranca (só ao ENTRAR no botão; custo e recarga como antes)
  updateLockButtons() {
    this.onLockBtn ||= new Set();
    this.state.players.forEach((p, id) => {
      const pl = p.plot >= 0 ? this.plotOf(p) : null, b = pl?.lockBtn;
      const on = !!b && Math.abs(p.x - b.x) < 0.7 && Math.abs(p.z - b.z) < 0.7 && Math.abs(p.y - b.y) < 0.5;
      if (on && !this.onLockBtn.has(id)) { this.onLockBtn.add(id); const c = this.clients.find((q) => q.sessionId === id); if (c) this.lockBase(c); }
      else if (!on) this.onLockBtn.delete(id);
    });
  }
  lockBase(c) {
    const p = this.playerOf(c); if (!p) return;
    if (p.lockLeft > 0) return;
    if (Date.now() < (this.lockCd.get(c.sessionId) || 0)) { c.send('deny', { text: 'A trava está em recarga.' }); return; }
    const cost = Math.max(250, Math.floor(p.income * 30));
    if (p.coins < cost) { c.send('deny', { text: `Trancar a base custa ${cost} moedas.` }); return; }
    p.coins -= cost; p.lockLeft = SP.lockTime; this.lockCd.set(c.sessionId, Date.now() + (SP.lockTime + SP.lockCd) * 1000);
    this.broadcast('chat', { from: '*', text: `${p.name} trancou a base por ${SP.lockTime}s!` });
  }

  onHit(c, m) { // taco: derruba o pet de quem estiver roubando e empurra
    const a = this.playerOf(c), t = this.state.players.get(String(m?.id));
    if (!a || !t || a === t || !this.rate(c.sessionId, 'bat', SP.batCd)) return;
    const dx = t.x - a.x, dz = t.z - a.z, d = Math.hypot(dx, dz);
    if (d > SP.batRange || Math.abs(t.y - a.y) > 2.5) return;
    a.swing++;
    const kb = { kx: (dx / (d || 1)) * 9, kz: (dz / (d || 1)) * 9, vy: 5 };
    const tb = this.bodies.get(String(m.id)); if (tb) { tb.kx = kb.kx; tb.kz = kb.kz; tb.vy = kb.vy; tb.onGround = false; }
    this.clients.find((cl) => cl.sessionId === String(m.id))?.send('kb', kb);
    this.broadcast('hurt', { id: String(m.id) });
    if (t.holding) { const nm = PETS[this.state.pets.get(t.holding)?.type]?.name; this.returnPet(t.holding, 'derrubado'); this.broadcast('chat', { from: '*', text: `${a.name} derrubou o ladrão ${t.name}! ${nm} voltou.` }); }
  }
  onVoid(id, p) { if (p.holding) this.returnPet(p.holding, 'caiu'); this.teleport(id, this.spawnFor(p)); }

  startEvent(id) {
    const ev = EVENTS.find((e) => e.id === id); if (!ev) return;
    this.state.event = id; this.state.eventLeft = this.eventTime;
    this.broadcast('eventStart', { id });
    this.broadcast('chat', { from: '*', text: `${ev.name}! ${ev.sub}` });
  }
  stopEvent() {
    if (!this.state.event) return;
    this.state.event = ''; this.state.eventLeft = 0; this.broadcast('eventEnd', {});
    this.broadcast('chat', { from: '*', text: 'O evento terminou.' });
  }
  update(dt) {
    if (this.state.event) { this.state.eventLeft = Math.max(0, this.state.eventLeft - dt); if (this.state.eventLeft === 0) this.stopEvent(); }
    else if (this.state.players.size > 0) {
      this.nextEventIn -= dt;
      if (this.nextEventIn <= 0) { this.startEvent(this.forcedEvent || EVENTS[Math.floor(Math.random() * EVENTS.length)].id); this.forcedEvent = ''; this.nextEventIn = this.eventEvery * (0.7 + Math.random() * 0.8); }
    }
    this.saveAcc += dt; if (this.saveAcc > 20) { this.saveAcc = 0; this.tokens.forEach((t, sid) => this.snapshot(sid)); }
    if (!this.state.crateOn && this.state.players.size > 0) { this.crateIn -= dt; if (this.crateIn <= 0) this.spawnCrate(); }
    this.checkTraps(); this.updateLockButtons(); this.updateThieves(dt);
    // esteira de pets
    this.divineIn = (this.divineIn ?? (process.env.DIVINE_NOW ? 5 : SP.divine.every * (0.6 + Math.random() * 0.5))) - dt;
    if (this.divineIn <= 0 && this.state.players.size > 0) { this.spawnDivine(); this.divineIn = SP.divine.every * (0.8 + Math.random() * 0.5); }
    this.offerIn -= dt;
    if (this.offerIn <= 0 && this.state.players.size > 0 && this.state.offers.size < SP.belt.max) { this.spawnOffer(); this.offerIn = SP.belt.every * (0.8 + Math.random() * 0.4); }
    [...this.state.offers.entries()].forEach(([id, o]) => { if (this.roomTime - o.born > SP.belt.life) this.state.offers.delete(id); });
    this.tickAcc += dt;
    if (this.tickAcc < 1) return;
    const sec = this.tickAcc; this.tickAcc = 0;
    const income = new Map();
    this.state.pets.forEach((pet, id) => {
      if (pet.holder) { if (Date.now() - (this.heldAt.get(id) || 0) > SP.holdMax * 1000) this.returnPet(id, 'tempo'); return; }
      income.set(pet.owner, (income.get(pet.owner) || 0) + petIncome(pet.type, pet.size, pet.mut));
    });
    this.state.players.forEach((p, id) => {
      const inc = (income.get(id) || 0) * this.incomeMul(p); p.income = Math.round(inc * 10) / 10; p.coins += inc * sec; if (inc > 0) this.progress(id, 'earn', inc * sec);
      if (p.lockLeft > 0) p.lockLeft = Math.max(0, p.lockLeft - sec);
    });
  }
}
