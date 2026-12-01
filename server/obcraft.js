// One Block: criar itens (receitas, com bancada por perto) e fornalhas (fundição com combustível e tempo).
import { B } from '../shared/blocks.js';
import { RECIPES, SMELT, SMELT_TIME, FUEL, MAX_SMELT } from '../shared/survival.js';

const TABLE_REACH = 5, FURN_REACH = 6;
const FUELS = Object.keys(FUEL).map(Number).sort((a, b) => FUEL[b] - FUEL[a]); // melhores primeiro

export class CraftSystem {
  constructor(room) { this.room = room; this.furn = new Map(); this.viewers = new Map(); this.sendT = 0; }
  nearTable(p) {
    const w = this.room.world, cx = Math.floor(p.x), cy = Math.floor(p.y), cz = Math.floor(p.z);
    for (let x = cx - TABLE_REACH; x <= cx + TABLE_REACH; x++) for (let y = cy - 3; y <= cy + 3; y++) for (let z = cz - TABLE_REACH; z <= cz + TABLE_REACH; z++) if (w.get(x, y, z) === B.CRAFTING) return true;
    return false;
  }
  craft(sid, id, times) {
    const R = this.room, p = R.state.players.get(sid), c = R.clientOf(sid), r = RECIPES.find((q) => q.id === id); if (!p || !c || !r || !p.alive) return;
    if (r.table && !this.nearTable(p)) { c.send('deny', { text: 'Precisa de uma bancada de trabalho por perto.' }); return; }
    let n = Math.max(1, Math.min(64, Math.floor(times) || 1)), done = 0;
    for (; done < n; done++) { if (!r.in.every(([it, k]) => R.count(sid, it) >= k)) break; for (const [it, k] of r.in) R.take(sid, it, k); R.give(sid, r.out[0], r.out[1]); }
    if (!done) c.send('deny', { text: 'Faltam materiais.' }); else c.send('crafted', { id: r.out[0], n: done * r.out[1] });
  }
  key(x, y, z) { return `${x},${y},${z}`; }
  isFurnace(x, y, z) { const b = this.room.world.get(x, y, z); return b === B.FURNACE || b === B.FURNACE_LIT; }
  get(x, y, z) { const k = this.key(x, y, z); let f = this.furn.get(k); if (!f) { f = { x, y, z, q: [], fuel: 0, prog: 0, out: {} }; this.furn.set(k, f); } return f; }
  state(f) { return { x: f.x, y: f.y, z: f.z, q: f.q.map((e) => ({ out: e.out, n: e.n })), fuel: Math.round(f.fuel * 10) / 10, out: f.out, lit: f.q.length > 0 }; }
  open(sid, x, y, z) { this.viewers.set(sid, [x, y, z]); this.push(sid); }
  close(sid) { this.viewers.delete(sid); }
  push(sid) { const v = this.viewers.get(sid), c = this.room.clientOf(sid), p = this.room.state.players.get(sid); if (!v || !c || !p) return; if (!this.isFurnace(...v) || Math.hypot(p.x - v[0] - 0.5, p.z - v[2] - 0.5) > FURN_REACH + 1) { this.viewers.delete(sid); c.send('furn', { closed: true }); return; } c.send('furn', this.state(this.get(...v))); }
  smelt(sid, inId, want) {
    const R = this.room, p = R.state.players.get(sid), c = R.clientOf(sid), v = this.viewers.get(sid), rule = SMELT.find((s) => s.in === inId); if (!p || !c || !v || !rule || !this.isFurnace(...v)) return;
    const f = this.get(...v); let n = Math.min(MAX_SMELT - f.q.reduce((a, e) => a + e.n, 0), Math.max(1, Math.floor(want) || 1), R.count(sid, inId));
    if (n <= 0) { c.send('deny', { text: R.count(sid, inId) ? 'A fornalha está cheia.' : 'Você não tem esse item.' }); return; }
    // combustível: usa o que já queima + tira do inventário (o melhor primeiro) o que falta; se não houver, funde menos
    let have = f.fuel; const take = [];
    const avail = (fid) => R.count(sid, fid) - (fid === inId ? n : 0);
    for (const fid of FUELS) { if (have >= n) break; const k = Math.min(Math.max(0, avail(fid)), Math.ceil((n - have) / FUEL[fid])); if (k > 0) { take.push([fid, k]); have += k * FUEL[fid]; } }
    n = Math.min(n, Math.floor(have)); if (n <= 0) { c.send('deny', { text: 'Sem combustível (carvão, lenha, tábuas ou gravetos).' }); return; }
    let need = n - f.fuel; for (const [fid, k] of take) { if (need <= 0) break; const use = Math.min(k, Math.ceil(need / FUEL[fid])); R.take(sid, fid, use); f.fuel += use * FUEL[fid]; need -= use * FUEL[fid]; }
    if (!R.take(sid, inId, n)) return;
    const last = f.q[f.q.length - 1]; if (last && last.out === rule.out) last.n += n; else f.q.push({ out: rule.out, n });
    this.light(f); this.push(sid);
  }
  collect(sid) {
    const R = this.room, v = this.viewers.get(sid); if (!v || !this.isFurnace(...v)) return; const f = this.get(...v);
    for (const [id, n] of Object.entries(f.out)) R.give(sid, Number(id), n); f.out = {}; this.push(sid);
  }
  light(f) { const lit = f.q.length > 0, id = this.room.world.get(f.x, f.y, f.z); if (lit && id === B.FURNACE) this.room.setBlock(f.x, f.y, f.z, B.FURNACE_LIT); else if (!lit && id === B.FURNACE_LIT) this.room.setBlock(f.x, f.y, f.z, B.FURNACE); }
  // fornalha quebrada: o que estava dentro volta (matéria-prima não fundida e produtos)
  broken(x, y, z) {
    const k = this.key(x, y, z), f = this.furn.get(k); if (!f) return []; this.furn.delete(k);
    const items = Object.entries(f.out).map(([id, n]) => [Number(id), n]);
    for (const e of f.q) { const rule = SMELT.find((s) => s.out === e.out); if (rule) items.push([rule.in, e.n]); }
    return items;
  }
  update(dt) {
    for (const f of this.furn.values()) {
      if (!f.q.length) continue;
      if (!this.isFurnace(f.x, f.y, f.z)) { f.q = []; continue; }
      f.prog += dt; if (f.prog < SMELT_TIME) continue; f.prog = 0; f.fuel = Math.max(0, f.fuel - 1);
      const e = f.q[0]; f.out[e.out] = (f.out[e.out] || 0) + 1; if (--e.n <= 0) f.q.shift(); if (!f.q.length) this.light(f);
    }
    this.sendT += dt; if (this.sendT >= 1) { this.sendT = 0; for (const sid of [...this.viewers.keys()]) this.push(sid); }
  }
}
