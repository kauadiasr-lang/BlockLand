// One Block (sobrevivência, como o One Block do Minecraft): um bloco mágico num pedaço de ilha. Você quebra, recebe o bloco, e CONSTRÓI a ilha
// com ele. Tem inventário por tipo, hotbar, mineração com ferramentas, dia e noite, luz, fome, morte que derruba os itens numa pilha, cama,
// bancada, fornalha, plantações, mobs... Cooperativo (até 8 jogadores).
import { BaseRoom, Pile as PileSchema } from './rooms.js';
import { B, BLOCKS } from '../shared/blocks.js';
import { CFG } from '../shared/physics.js';
import { OB_TOP, OB_PHASES, phaseIndexOf, LOOT } from '../shared/oneblock.js';
import { MobManager } from './obmobs.js';
import { CraftSystem } from './obcraft.js';
import { GrowthSystem } from './obgrow.js';
import { IT, ITEMS, MAX_STACK, MAX_TYPES, HOTBAR, PLANT, INTERACTIVE, mineInfo, dropsOf, itemName, isBlockItem, LightMap, DAY, isNight, skyLevel, HUNGER, DEATH_PILE_SECS } from '../shared/survival.js';

export const OB = { reach: 5.6, respawn: 3, goal: OB_PHASES.at(-1).until };
export const PHASES = OB_PHASES;
const key = (x, y, z) => `${x},${y},${z}`;
const wpick = (list, w = (e) => e[1], rnd = Math.random) => { const t = list.reduce((s, e) => s + w(e), 0); let r = rnd() * t; for (const e of list) { if ((r -= w(e)) < 0) return e; } return list[0]; };
const spawnAt = (top) => ({ x: 0.5 + (Math.random() - 0.5) * 2, y: top + 1, z: 0.5 + (Math.random() - 0.5) * 2 });

export class OneBlockRoom extends BaseRoom {
  levelId = 'oneblock';
  maxClients = 8;
  onCreate(o) {
    super.onCreate(o);
    Object.assign(this.state, { phase: 'playing', timer: 0, info: OB_PHASES[0].name, winner: '', tod: DAY.start });
    this.breaks = 0; this.ph = 0; this.time = DAY.start * DAY.len; this.night = false; this.pileN = 1;
    this.invs = new Map(); this.mining = new Map(); this.stat = new Map(); this.spawns = new Map(); this.dead = new Map(); this.sleepers = new Set();
    this.lm = new LightMap(this.world); this.lightT = 0;
    this.onMessage('use', (c, m) => this.rate(c.sessionId, 'use', 110) && this.onUse(c, m));
    this.onMessage('sel', (c, m) => { const p = this.state.players.get(c.sessionId); if (p) p.sel = Math.max(0, Math.min(HOTBAR - 1, Math.floor(m?.i) || 0)); });
    this.onMessage('invMove', (c, m) => this.invMove(c.sessionId, Math.floor(m?.id), Math.floor(m?.to)));
    this.mobs = new MobManager(this); this.craftSys = new CraftSystem(this);
    this.growth = new GrowthSystem(this); for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) for (let y = OB_TOP - 4; y <= OB_TOP + 1; y++) this.growth.track(x, y, z, this.world.get(x, y, z));
    this.onMessage('craft', (c, m) => this.rate(c.sessionId, 'craft', 80) && this.craftSys.craft(c.sessionId, String(m?.id), m?.n));
    this.onMessage('smelt', (c, m) => this.rate(c.sessionId, 'smelt', 80) && this.craftSys.smelt(c.sessionId, Math.floor(m?.id), m?.n));
    this.onMessage('collect', (c) => this.rate(c.sessionId, 'collect', 80) && this.craftSys.collect(c.sessionId));
    this.onMessage('uiClose', (c) => this.craftSys.close(c.sessionId));
    this.onMessage('hitMob', (c, m) => { const p = this.state.players.get(c.sessionId); if (p) this.mobs.hit(c.sessionId, p, String(m?.id)); });
    this.renew();
  }
  spawnFor(p) { return this.spawnOf(p); }
  afterJoin(client, p) {
    const sid = client.sessionId; this.invs.set(sid, new Map()); this.stat.set(sid, { hungerT: 0, regenT: 0, starveT: 0, sat: 5, eatCd: 0 });
    Object.assign(p, { cp: B.DIRT, wool: 0, score: 0, hp: 20, food: HUNGER.max, sel: 0, inv: '', mine: 0, alive: true });
    this.teleport(sid, spawnAt(this.world.meta.top));
  }
  afterLeave() {}
  beforeLeave(client) { const sid = client.sessionId; this.invs.delete(sid); this.mining.delete(sid); this.stat.delete(sid); this.dead.delete(sid); this.sleepers.delete(sid); this.craftSys?.close(sid); this.spawns.delete(sid); this.mobs?.hitCd.delete(sid); }
  onHit() {}

  // ---------------- inventário (por tipo de item; a hotbar são os 9 primeiros) ----------------
  inv(sid) { return this.invs.get(sid); }
  count(sid, id) { return this.invs.get(sid)?.get(id) || 0; }
  syncInv(sid) { const p = this.state.players.get(sid), inv = this.invs.get(sid); if (p && inv) p.inv = [...inv].map(([id, n]) => `${id}:${n}`).join(','); }
  // devolve quantos NÃO couberam (o servidor solta o que sobra numa pilha ao lado do jogador)
  give(sid, id, n = 1) {
    const inv = this.invs.get(sid), p = this.state.players.get(sid); if (!inv || !ITEMS[id] || n <= 0) return n;
    const have = inv.get(id) || 0; let room = MAX_STACK - have; if (!have && inv.size >= MAX_TYPES) room = 0;
    const add = Math.min(n, room); if (add > 0) { inv.set(id, have + add); this.syncInv(sid); this.clientOf(sid)?.send('got', { id, n: add }); }
    if (add < n && p) this.dropPile(p.x, p.y + 0.5, p.z, [[id, n - add]], 'drop');
    return n - add;
  }
  take(sid, id, n = 1) { const inv = this.invs.get(sid), have = inv?.get(id) || 0; if (have < n) return false; if (have === n) inv.delete(id); else inv.set(id, have - n); this.syncInv(sid); return true; }
  invMove(sid, id, to) { const inv = this.invs.get(sid); if (!inv?.has(id) || !Number.isFinite(to)) return; const keys = [...inv.keys()].filter((k) => k !== id); keys.splice(Math.max(0, Math.min(keys.length, to)), 0, id); const m = new Map(); keys.forEach((k) => m.set(k, inv.get(k))); this.invs.set(sid, m); this.syncInv(sid); }
  selId(sid) { const p = this.state.players.get(sid), keys = [...(this.invs.get(sid)?.keys() || [])]; return keys[Math.min(p?.sel | 0, HOTBAR - 1)] || 0; }
  clientOf(sid) { return this.clients.find((c) => c.sessionId === sid); }
  chat(text) { this.broadcast('chat', { from: '*', text }); }

  // ---------------- o bloco mágico ----------------
  renew() {
    const bl = this.world.meta.block, pool = OB_PHASES[this.ph].pool; this.magic = wpick(pool)[0];
    this.setBlock(bl.x, bl.y, bl.z, this.magic); this.state.info = OB_PHASES[this.ph].name;
  }
  magicDrops(shown) {
    const loot = (ph) => { const out = []; for (let i = 0; i < 4; i++) { const [id, a, b] = wpick(LOOT[ph], (e) => e[3]); out.push([id, a + Math.floor(Math.random() * (b - a + 1))]); } return out; };
    if (shown === B.CHEST) return loot(this.ph);
    if (BLOCKS[shown]?.cross && shown !== B.SAPLING) { const d = dropsOf(shown); return d.length ? d : [[IT.SEEDS, 1]]; } // cultivos e mato soltam o que dão (o mato sempre dá sementes)
    const out = [[shown, 1]]; if (shown === B.LEAVES) { const r = Math.random(); if (r < 0.14) out.push([B.SAPLING, 1]); else if (r < 0.2) out.push([IT.APPLE, 1]); }
    return out;
  }

  // ---------------- quebrar (segurando o botão): o tempo depende do bloco e da ferramenta ----------------
  inReach(p, x, y, z) { return Math.hypot(p.x - (x + 0.5), p.y + 1.6 - (y + 0.5), p.z - (z + 0.5)) <= OB.reach; }
  onBreak(c, m) {
    const sid = c.sessionId, p = this.state.players.get(sid); if (!p || !p.alive) return;
    const x = Math.floor(m?.x), y = Math.floor(m?.y), z = Math.floor(m?.z); if (![x, y, z].every(Number.isFinite)) return;
    const id = this.world.get(x, y, z); if (id === B.AIR || !this.inReach(p, x, y, z)) { this.mining.delete(sid); p.mine = 0; return; }
    const bl = this.world.meta.block, magic = x === bl.x && y === bl.y && z === bl.z, tool = this.selId(sid), info = mineInfo(id, tool, magic), k = key(x, y, z), now = Date.now();
    let st = this.mining.get(sid);
    if (!st || st.k !== k || now - st.last > 700) st = { k, t: 0, last: now, told: false }; else { st.t += Math.min(0.3, (now - st.last) / 1000); st.last = now; }
    this.mining.set(sid, st); p.mine = Math.min(1, st.t / info.time);
    if (st.t + 1e-6 < info.time && !(info.time <= 0.06)) return;
    this.mining.delete(sid); p.mine = 0;
    if (!info.drops && info.need && !st.told) c.send('deny', { text: info.need.tool === 'pickaxe' ? `Precisa de uma picareta melhor para soltar ${itemName(id)}` : 'Precisa da ferramenta certa' });
    this.breakBlock(sid, p, x, y, z, id, magic, info.drops);
  }
  breakBlock(sid, p, x, y, z, id, magic, drops) {
    this.setBlock(x, y, z, B.AIR); this.exhaust(sid, 0.015);
    let items = drops ? (magic ? this.magicDrops(this.magic) : dropsOf(id)) : [];
    if (id === B.FURNACE || id === B.FURNACE_LIT) items = items.concat(this.craftSys.broken(x, y, z));
    if (magic) { this.breaks++; this.state.timer = this.breaks; p.score++; const ph = phaseIndexOf(this.breaks); this.broadcast('obBreak', { x: x + 0.5, y: y + 0.5, z: z + 0.5, id, by: sid }); if (ph !== this.ph) { this.ph = ph; this.broadcast('obPhase', { n: ph + 1, name: OB_PHASES[ph].name }); this.chat(`Nova fase: ${OB_PHASES[ph].name}! O bloco mágico agora solta coisas novas.`); } this.renew(); }
    for (const [it, n] of items) this.give(sid, it, n);
    this.settle(x, y + 1, z); // o que estava em cima (tocha, planta) cai se perder o apoio
  }
  // plantas e tochas precisam de apoio embaixo; se o bloco de baixo some, elas se soltam (e soltam o item para o jogador mais perto)
  supported(id, below) {
    if (id === B.TORCH) return !!below.solid;
    if (id === B.SAPLING) return [B.GRASS, B.DIRT, B.FARMLAND].includes(below.id);
    if (id >= B.WHEAT_0 && id <= B.POTATO_2) return below.id === B.FARMLAND;
    return !!below.solid; // mato, flores
  }
  settle(x, y, z) {
    const id = this.world.get(x, y, z), d = BLOCKS[id]; if (!d || !(d.cross || d.shape === 'torch')) return;
    if (this.supported(id, { id: this.world.get(x, y - 1, z), solid: this.world.solid(x, y - 1, z) })) return;
    this.setBlock(x, y, z, B.AIR); const near = [...this.state.players.entries()].sort((a, b) => Math.hypot(a[1].x - x, a[1].z - z) - Math.hypot(b[1].x - x, b[1].z - z))[0];
    if (near) for (const [it, n] of dropsOf(id)) this.give(near[0], it, n);
  }

  // ---------------- botão direito: interagir, arar, colocar, plantar ou comer ----------------
  // m = { x,y,z: bloco mirado (ou nada), px,py,pz: célula vazia à frente desse bloco }
  onUse(c, m) {
    const sid = c.sessionId, p = this.state.players.get(sid); if (!p || !p.alive) return;
    const sel = this.selId(sid), item = ITEMS[sel], hit = [m?.x, m?.y, m?.z].every(Number.isFinite) ? [Math.floor(m.x), Math.floor(m.y), Math.floor(m.z)] : null;
    if (hit && this.inReach(p, ...hit)) {
      const hid = this.world.get(...hit);
      if (INTERACTIVE.has(hid)) { this.interact(c, p, hit, hid); return; }
      if (item?.kind === 'tool' && item.type === 'hoe' && (hid === B.GRASS || hid === B.DIRT) && this.world.get(hit[0], hit[1] + 1, hit[2]) === B.AIR) { this.setBlock(hit[0], hit[1], hit[2], B.FARMLAND); this.exhaust(sid, 0.01); return; }
    }
    const place = [m?.px, m?.py, m?.pz].every(Number.isFinite) ? [Math.floor(m.px), Math.floor(m.py), Math.floor(m.pz)] : null;
    if (place && (isBlockItem(sel) || PLANT[sel]) && this.inReach(p, ...place)) { this.placeItem(c, p, sel, ...place); return; }
    if (item?.kind === 'food') this.eat(c, p, sel);
  }
  interact(c, p, hit, id) {
    const sid = c.sessionId;
    if (id === B.CRAFTING) c.send('ui', { kind: 'craft', table: true });
    else if (id === B.FURNACE || id === B.FURNACE_LIT) { this.craftSys.open(sid, hit[0], hit[1], hit[2]); c.send('ui', { kind: 'furnace', x: hit[0], y: hit[1], z: hit[2] }); }
    else if (id === B.BED_RED || id === B.BED_RED_HEAD) this.useBed(c, p, hit, id);
    else if (id === B.CHEST) c.send('deny', { text: 'O baú é decoração: guarde os itens no seu inventário.' });
  }
  placeItem(c, p, sel, x, y, z) {
    const sid = c.sessionId, w = this.world, rule = PLANT[sel], block = rule ? rule.block : sel;
    if (!w.inBounds(x, y, z) || (w.get(x, y, z) !== B.AIR && !BLOCKS[w.get(x, y, z)]?.cross)) return;
    const bl = w.meta.block; if (x === bl.x && y === bl.y && z === bl.z) return;
    if (![[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(([dx, dy, dz]) => w.solid(x + dx, y + dy, z + dz))) return;
    const body = (q) => q.x + CFG.halfW > x && q.x - CFG.halfW < x + 1 && q.z + CFG.halfW > z && q.z - CFG.halfW < z + 1 && q.y + CFG.height > y && q.y < y + 1;
    if (!BLOCKS[block]?.nonSolid && [...this.state.players.values()].some((q) => q.alive && body(q))) return;
    const under = w.get(x, y - 1, z);
    if (rule && !rule.on.includes(under)) { c.send('deny', { text: sel === B.SAPLING ? 'A muda precisa de terra ou grama' : 'Plante em terra arada (use uma enxada na terra)' }); return; }
    if (block === B.TORCH && !w.solid(x, y - 1, z)) { c.send('deny', { text: 'A tocha precisa de um bloco embaixo' }); return; }
    if (block === B.BED_RED) { // cama de 2 blocos (pé e cabeceira em +z; é a orientação das texturas)
      if (w.get(x, y, z + 1) !== B.AIR || !w.solid(x, y - 1, z) || !w.solid(x, y - 1, z + 1)) { c.send('deny', { text: 'A cama precisa de 2 blocos livres, com chão' }); return; }
      if (!this.take(sid, sel, 1)) return; this.setBlock(x, y, z, B.BED_RED); this.setBlock(x, y, z + 1, B.BED_RED_HEAD); return;
    }
    if (!this.take(sid, sel, 1)) return;
    this.setBlock(x, y, z, block); this.exhaust(sid, 0.01);
  }
  eat(c, p, sel) {
    const sid = c.sessionId, st = this.stat.get(sid), it = ITEMS[sel]; if (!st || p.food >= HUNGER.max || Date.now() < st.eatCd) return;
    if (!this.take(sid, sel, 1)) return; st.eatCd = Date.now() + 900; p.food = Math.min(HUNGER.max, p.food + it.food); st.sat = Math.min(p.food, st.sat + it.sat); c.send('ate', { id: sel });
  }
  exhaust(sid, n) { const st = this.stat.get(sid); if (st) st.hungerT += n * HUNGER.tick; } // atividade gasta fome um pouco mais depressa

  // ---------------- cama: define o ponto de renascimento; à noite, se todos dormirem, amanhece ----------------
  useBed(c, p, hit, id) {
    const sid = c.sessionId, fx = hit[0], fz = id === B.BED_RED_HEAD ? hit[2] - 1 : hit[2];
    this.spawns.set(sid, { x: fx + 0.5, y: hit[1] + 1, z: fz + 0.5, bed: [fx, hit[1], fz] }); c.send('chat', { from: '*', text: 'Ponto de renascimento definido: sua cama.' });
    if (!isNight(this.state.tod)) { c.send('deny', { text: 'Você só consegue dormir à noite' }); return; }
    this.sleepers.add(sid); c.send('sleep', {});
    const alive = [...this.state.players.entries()].filter(([, q]) => q.alive).map(([i]) => i);
    if (alive.every((i) => this.sleepers.has(i))) { this.time = (Math.floor(this.time / DAY.len) + 1 + DAY.start) * DAY.len; this.sleepers.clear(); this.chat('Todos dormiram: amanheceu!'); }
    else this.chat(`${p.name} está dormindo (${alive.filter((i) => this.sleepers.has(i)).length}/${alive.length})`);
  }
  spawnOf(p) { const sid = [...this.state.players.entries()].find(([, q]) => q === p)?.[0], s = sid && this.spawns.get(sid); if (s && isBed(this.world, s.bed)) return s; return spawnAt(this.world.meta.top); }

  // ---------------- vida, fome, morte ----------------
  damage(sid, amount, kx = 0, kz = 0) {
    const p = this.state.players.get(sid); if (!p || !p.alive || amount <= 0) return;
    p.hp = Math.max(0, p.hp - amount); this.broadcast('hurt', { id: sid });
    const cl = this.clientOf(sid); if (cl && (kx || kz)) cl.send('kb', { kx, kz, vy: 5 });
    if (p.hp <= 0) this.kill(sid);
  }
  kill(sid, why = '') {
    const p = this.state.players.get(sid), inv = this.invs.get(sid); if (!p || !p.alive) return;
    p.alive = false; p.mine = 0; this.mining.delete(sid); this.sleepers.delete(sid);
    const items = inv ? [...inv] : []; if (inv) { inv.clear(); this.syncInv(sid); }
    const top = this.world.meta.top, void_ = p.y < this.world.meta.killY + 1 || !Number.isFinite(p.y), px = void_ ? 0.5 : p.x, py = void_ ? top + 1 : p.y + 0.4, pz = void_ ? 0.5 : p.z;
    if (items.length) this.dropPile(px, py, pz, items, 'death');
    this.chat(`${p.name} morreu${why ? ' ' + why : ''}${items.length ? ' e deixou os itens no chão (5 min para recuperar)' : ''}`);
    this.clientOf(sid)?.send('died', {}); this.dead.set(sid, OB.respawn);
  }
  respawn(sid) {
    const p = this.state.players.get(sid); if (!p) return;
    Object.assign(p, { hp: 20, food: HUNGER.max, alive: true, mine: 0 }); const st = this.stat.get(sid); if (st) Object.assign(st, { sat: 5, hungerT: 0, starveT: 0, regenT: 0 });
    this.teleport(sid, this.spawnOf(p)); this.clientOf(sid)?.send('respawned', {});
  }
  onVoid(id) { this.kill(id, 'no vazio'); }

  // pilhas de itens no chão: morte (5 min) e sobras; quem chega perto recolhe
  dropPile(x, y, z, items, kind) {
    const pile = new PileSchema(); Object.assign(pile, { x, y, z, kind, items: items.map(([id, n]) => `${id}:${n}`).join(','), ttl: DEATH_PILE_SECS });
    this.state.piles.set(String(this.pileN++), pile); return pile;
  }
  collectPiles() {
    this.state.piles.forEach((pile, k) => {
      this.state.players.forEach((p, sid) => {
        if (!p.alive || !this.state.piles.has(k) || Math.hypot(p.x - pile.x, p.z - pile.z) > 1.5 || Math.abs(p.y + 0.9 - pile.y) > 2.4) return;
        const left = []; for (const e of pile.items.split(',')) { const [id, n] = e.split(':').map(Number); const rest = this.giveNoDrop(sid, id, n); if (rest > 0) left.push(`${id}:${rest}`); }
        if (left.length) pile.items = left.join(','); else this.state.piles.delete(k);
      });
    });
  }
  giveNoDrop(sid, id, n) { const inv = this.invs.get(sid), have = inv?.get(id) || 0; if (!inv) return n; let room = MAX_STACK - have; if (!have && inv.size >= MAX_TYPES) room = 0; const add = Math.min(n, room); if (add > 0) { inv.set(id, have + add); this.syncInv(sid); this.clientOf(sid)?.send('got', { id, n: add }); } return n - add; }

  // ---------------- o mundo anda: relógio, luz, fome, renascimento, pilhas ----------------
  setBlock(x, y, z, id) { const r = super.setBlock(x, y, z, id); this.lm.dirty = true; if (r) this.growth?.track(x, y, z, id); return r; }
  update(dt) {
    this.time += dt; const tod = (this.time / DAY.len) % 1; this.state.tod = tod;
    const night = isNight(tod); if (night !== this.night) { this.night = night; this.broadcast('obDay', { night }); this.chat(night ? 'Anoiteceu... monstros aparecem no escuro. Use tochas!' : 'Amanheceu.'); if (!night) this.sleepers.clear(); }
    this.state.players.forEach((p, sid) => {
      const st = this.stat.get(sid); if (!st) return;
      if (this.dead.has(sid)) { const t = this.dead.get(sid) - dt; if (t <= 0) { this.dead.delete(sid); this.respawn(sid); } else this.dead.set(sid, t); return; }
      if (!p.alive) return;
      st.hungerT += dt; if (st.hungerT >= HUNGER.tick) { st.hungerT = 0; if (st.sat > 0) st.sat = Math.max(0, st.sat - 1); else if (p.food > 0) p.food--; }
      if (p.food >= HUNGER.regenFood && p.hp < 20) { st.regenT += dt; if (st.regenT >= HUNGER.regenEvery) { st.regenT = 0; p.hp = Math.min(20, p.hp + 1); st.hungerT += HUNGER.tick * 0.12; } } else st.regenT = 0;
      if (p.food <= 0) { st.starveT += dt; if (st.starveT >= HUNGER.starveEvery) { st.starveT = 0; if (p.hp > HUNGER.minHp) { p.hp--; this.broadcast('hurt', { id: sid }); } } } else st.starveT = 0;
      if (p.mine > 0 && Date.now() - (this.mining.get(sid)?.last || 0) > 400) p.mine = 0; // soltou o botão: a rachadura some
    });
    this.state.piles.forEach((pile, k) => { pile.ttl -= dt; if (pile.ttl <= 0) this.state.piles.delete(k); });
    this.collectPiles();
    this.lightT += dt; if (this.lightT > 0.5 && this.lm.dirty) { this.lightT = 0; this.lm.update(); }
    this.mobs.update(dt); this.craftSys.update(dt); this.growth.update(dt);
  }
  lightAt(x, y, z) { return this.lm.at(x, y, z, skyLevel(this.state.tod)); }
}
function isBed(world, bed) { return !!bed && (world.get(bed[0], bed[1], bed[2]) === B.BED_RED); }
