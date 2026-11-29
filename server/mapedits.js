// Edições de mapa feitas pelo administrador. São a "diferença" em relação ao mapa gerado por código (shared/world.js):
// por modo, uma lista de blocos "x,y,z" -> id (0 = ar, isto é, bloco removido).
//
// Elas valem para TODAS as salas do modo (as já abertas recebem na hora, as novas já nascem com elas) e para todo recomeço
// de partida. Ficam no arquivo data/map-edits.json (gravação atômica). Se esse arquivo não existe, o servidor usa a cópia
// versionada maps/map-edits.json (se houver): é assim que as edições sobrevivem a hospedagem com disco que se apaga —
// exporte pela página Admin e guarde o arquivo em maps/map-edits.json no repositório.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EventEmitter } from 'node:events';
import { BLOCKS } from '../shared/blocks.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = process.env.MAPS_FILE || path.join(root, 'data', 'map-edits.json');
const SEED = path.join(root, 'maps', 'map-edits.json');
export const MAP_LEVELS = ['hub', 'obby', 'bedwars', 'skywars', 'murder', 'oneblock', 'stealpet'];
export const MAX_EDITS = 300000; // por modo
const key = (x, y, z) => `${x},${y},${z}`;
export const validBlock = (id) => Number.isInteger(id) && (id === 0 || !!BLOCKS[id]);

class Store extends EventEmitter {
  constructor() { super(); this.setMaxListeners(200); this.levels = new Map(MAP_LEVELS.map((l) => [l, new Map()])); this.timer = null; this.dirty = false; }

  load() {
    for (const f of [FILE, SEED]) {
      try {
        const j = JSON.parse(fs.readFileSync(f, 'utf8'));
        this.importAll(j, false);
        this.dirty = false; if (this.timer) { clearTimeout(this.timer); this.timer = null; }
        console.log(`[mapas] edições carregadas de ${path.relative(root, f)}: ${this.total()} blocos`);
        return;
      } catch (e) { if (e.code !== 'ENOENT') console.warn(`[mapas] não consegui ler ${f}: ${e.message}`); }
    }
  }
  total() { let n = 0; this.levels.forEach((m) => { n += m.size; }); return n; }
  count(level) { return this.levels.get(level)?.size || 0; }

  // aplica as edições de um modo a um mundo recém-construído
  apply(level, world) { const m = this.levels.get(level); if (m) for (const [k, id] of m) { const [x, y, z] = k.split(',').map(Number); world.set(x, y, z, id); } }
  flat(level) { const out = []; const m = this.levels.get(level); if (m) for (const [k, id] of m) { const [x, y, z] = k.split(',').map(Number); out.push(x, y, z, id); } return out; }

  // list = [x,y,z,id, x,y,z,id, ...] (já validada pela sala). Devolve quantos blocos foram aceitos.
  setMany(level, list) {
    const m = this.levels.get(level); if (!m) return 0;
    const done = [];
    for (let i = 0; i + 3 < list.length; i += 4) {
      const [x, y, z, id] = [list[i], list[i + 1], list[i + 2], list[i + 3]];
      if (![x, y, z].every(Number.isInteger) || !validBlock(id)) continue;
      const k = key(x, y, z);
      if (!m.has(k) && m.size >= MAX_EDITS) continue;
      m.set(k, id); done.push(x, y, z, id);
    }
    if (done.length) { this.markDirty(); this.emit('change', { type: 'set', level, list: done }); }
    return done.length / 4;
  }
  reset(level) {
    const m = this.levels.get(level); if (!m || !m.size) return 0;
    const keys = [...m.keys()]; m.clear(); this.markDirty();
    this.emit('change', { type: 'reset', level, keys });
    return keys.length;
  }

  // formato de arquivo: { version:1, levels:{ hub:[x,y,z,id,...], ... } }
  exportAll() { const levels = {}; for (const l of MAP_LEVELS) { const f = this.flat(l); if (f.length) levels[l] = f; } return { version: 1, levels }; }
  importAll(obj, replace = true) {
    if (!obj || typeof obj !== 'object' || typeof obj.levels !== 'object') throw new Error('arquivo inválido');
    for (const l of MAP_LEVELS) {
      const arr = obj.levels[l]; if (arr === undefined) continue;
      if (!Array.isArray(arr) || arr.length % 4 || arr.length > MAX_EDITS * 4) throw new Error(`lista inválida em ${l}`);
      for (let i = 0; i < arr.length; i += 4) if (![arr[i], arr[i + 1], arr[i + 2]].every(Number.isInteger) || !validBlock(arr[i + 3])) throw new Error(`bloco inválido em ${l} (posição ${i / 4})`);
    }
    for (const l of MAP_LEVELS) {
      const arr = obj.levels[l]; if (arr === undefined) continue;
      if (replace) this.reset(l);
      this.setMany(l, arr);
    }
  }

  // ---------- gravação (atômica e adiada) ----------
  markDirty() { this.dirty = true; if (!this.timer) this.timer = setTimeout(() => { this.timer = null; this.flush(); }, 1500); }
  flush() {
    if (!this.dirty) return; this.dirty = false;
    try { fs.mkdirSync(path.dirname(FILE), { recursive: true }); const tmp = FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(this.exportAll())); fs.renameSync(tmp, FILE); }
    catch (e) { console.warn('[mapas] não consegui gravar as edições:', e.message); this.dirty = true; }
  }
}
export const MapEdits = new Store();
MapEdits.load();
