import * as THREE from 'three';
import { B, BLOCKS, VARIANTS, isTransparent } from '/shared/blocks.js';
import { uvRect, waterTexture } from './textures.js';

const CS = 16;
// n = normal; c = cantos (CCW visto de fora); uv por canto; sh = sombra da face
const FACES = [
  { n: [1, 0, 0], c: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], uv: [[0, 0], [0, 1], [1, 1], [1, 0]], sh: 0.8, t: 2 },
  { n: [-1, 0, 0], c: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], uv: [[0, 0], [0, 1], [1, 1], [1, 0]], sh: 0.8, t: 2 },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]], sh: 1.0, t: 0 },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], uv: [[0, 0], [1, 0], [1, 1], [0, 1]], sh: 0.5, t: 1 },
  { n: [0, 0, 1], c: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]], uv: [[0, 0], [0, 1], [1, 1], [1, 0]], sh: 0.7, t: 2 },
  { n: [0, 0, -1], c: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]], uv: [[0, 0], [0, 1], [1, 1], [1, 0]], sh: 0.7, t: 2 },
];
const AO = [0.55, 0.7, 0.85, 1.0];
const uvCache = {};
const rect = (n) => (uvCache[n] ||= uvRect(n));
const hash3 = (x, y, z) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 0;
// escolhe a variante da textura pela posição (quebra a repetição de padrões)
function texName(base, x, y, z) { const c = VARIANTS[base]; if (!c) return base; const i = hash3(x, y, z) % c; return i ? `${base}_${i}` : base; }

export class ChunkManager {
  constructor(scene, world, material) {
    this.scene = scene; this.world = world; this.material = material;
    this.waterMat = new THREE.MeshBasicMaterial({ map: waterTexture(), vertexColors: true, transparent: true, opacity: 0.78, depthWrite: false });
    this.meshes = new Map(); this.dirty = new Set();
    this.group = new THREE.Group(); scene.add(this.group);
    world.onChange = (x, y, z) => this.markDirty(x, y, z);
  }
  key(cx, cy, cz) { return `${cx},${cy},${cz}`; }
  markDirty(x, y, z) {
    const w = this.world;
    const cx = Math.floor((x - w.min[0]) / CS), cy = Math.floor((y - w.min[1]) / CS), cz = Math.floor((z - w.min[2]) / CS);
    this.dirty.add(this.key(cx, cy, cz));
    const lx = (x - w.min[0]) % CS, ly = (y - w.min[1]) % CS, lz = (z - w.min[2]) % CS;
    if (lx === 0) this.dirty.add(this.key(cx - 1, cy, cz)); if (lx === CS - 1) this.dirty.add(this.key(cx + 1, cy, cz));
    if (ly === 0) this.dirty.add(this.key(cx, cy - 1, cz)); if (ly === CS - 1) this.dirty.add(this.key(cx, cy + 1, cz));
    if (lz === 0) this.dirty.add(this.key(cx, cy, cz - 1)); if (lz === CS - 1) this.dirty.add(this.key(cx, cy, cz + 1));
  }
  // refaz só os pedaços do mapa que cruzam a caixa (luz que mudou perto de um bloco)
  markBox(x0, y0, z0, x1, y1, z1) {
    const w = this.world, f = (v, a) => Math.floor((v - w.min[a]) / CS);
    for (let cy = Math.max(0, f(y0, 1)); cy <= f(y1, 1); cy++) for (let cz = Math.max(0, f(z0, 2)); cz <= f(z1, 2); cz++) for (let cx = Math.max(0, f(x0, 0)); cx <= f(x1, 0); cx++) this.dirty.add(this.key(cx, cy, cz));
  }
  buildAll() {
    const w = this.world;
    for (let cy = 0; cy < Math.ceil(w.size[1] / CS); cy++) for (let cz = 0; cz < Math.ceil(w.size[2] / CS); cz++) for (let cx = 0; cx < Math.ceil(w.size[0] / CS); cx++) this.dirty.add(this.key(cx, cy, cz));
    this.flush(1e9);
  }
  flush(max = 6) {
    let n = 0;
    for (const k of this.dirty) {
      this.dirty.delete(k);
      const [cx, cy, cz] = k.split(',').map(Number);
      this.build(cx, cy, cz);
      if (++n >= max) break;
    }
  }
  build(cx, cy, cz) {
    const w = this.world, key = this.key(cx, cy, cz);
    const old = this.meshes.get(key);
    if (old) { old.forEach((m) => { this.group.remove(m); m.geometry.dispose(); }); this.meshes.delete(key); }
    const x0 = w.min[0] + cx * CS, y0 = w.min[1] + cy * CS, z0 = w.min[2] + cz * CS;
    if (x0 >= w.min[0] + w.size[0] || y0 >= w.min[1] + w.size[1] || z0 >= w.min[2] + w.size[2] || cx < 0 || cy < 0 || cz < 0) return;
    const pos = [], uvs = [], cols = [], idx = [], bls = []; // bls: luz do bloco (0..1) por vértice, para a tocha iluminar de noite
    const lm = w.lightMap, lightOf = (x, y, z) => (lm ? Math.min(1, lm.blockLight(x, y, z) / 15) : 1);
    const wpos = [], wuv = [], wcol = [], widx = [];
    const opaque = (x, y, z) => { const id = w.get(x, y, z); return id !== 0 && !isTransparent(id); };
    // caixa livre (tocha, cerca): b = [x0,y0,z0,x1,y1,z1] em coordenadas do bloco; `map` recorta a textura: por padrão usa as mesmas coordenadas do bloco
    let boxLight = 1;
    const box = (x, y, z, b, tex, map) => {
      const [u0, v0, u1, v1] = rect(tex), [X0, Y0, Z0, X1, Y1, Z1] = b, tu = (a) => u0 + (u1 - u0) * a, tv = (a) => v0 + (v1 - v0) * a;
      const faces = [
        [[[X1, Y0, Z0], [X1, Y1, Z0], [X1, Y1, Z1], [X1, Y0, Z1]], [[Z0, Y0], [Z0, Y1], [Z1, Y1], [Z1, Y0]], 0.8],
        [[[X0, Y0, Z1], [X0, Y1, Z1], [X0, Y1, Z0], [X0, Y0, Z0]], [[Z1, Y0], [Z1, Y1], [Z0, Y1], [Z0, Y0]], 0.8],
        [[[X0, Y1, Z1], [X1, Y1, Z1], [X1, Y1, Z0], [X0, Y1, Z0]], [[X0, Z1], [X1, Z1], [X1, Z0], [X0, Z0]], 1],
        [[[X0, Y0, Z0], [X1, Y0, Z0], [X1, Y0, Z1], [X0, Y0, Z1]], [[X0, Z0], [X1, Z0], [X1, Z1], [X0, Z1]], 0.5],
        [[[X1, Y0, Z1], [X1, Y1, Z1], [X0, Y1, Z1], [X0, Y0, Z1]], [[X1, Y0], [X1, Y1], [X0, Y1], [X0, Y0]], 0.7],
        [[[X0, Y0, Z0], [X0, Y1, Z0], [X1, Y1, Z0], [X1, Y0, Z0]], [[X0, Y0], [X0, Y1], [X1, Y1], [X1, Y0]], 0.7],
      ];
      faces.forEach(([cs, uv, k], fi) => {
        const base = pos.length / 3;
        cs.forEach((c, i) => { pos.push(x + c[0], y + c[1], z + c[2]); const m = map ? map(fi, uv[i]) : uv[i]; uvs.push(tu(m[0]), tv(m[1])); cols.push(k, k, k); bls.push(boxLight); });
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      });
    };

    for (let y = y0; y < Math.min(y0 + CS, w.min[1] + w.size[1]); y++) for (let z = z0; z < Math.min(z0 + CS, w.min[2] + w.size[2]); z++) for (let x = x0; x < Math.min(x0 + CS, w.min[0] + w.size[0]); x++) {
      const id = w.get(x, y, z); if (!id) continue;
      const def = BLOCKS[id]; if (!def) continue;

      boxLight = def.emissive ? 1 : lightOf(x, y, z);
      if (def.shape === 'torch') { // poste fino de 2/16 com a chama no topo; a textura inteira (cabo + chama) é esticada nele
        box(x, y, z, [0.4375, 0, 0.4375, 0.5625, 0.625, 0.5625], def.tex[0], (fi, [a, b]) => (fi === 2 || fi === 3 ? [0.4375 + (a - 0.4375), 0.8 + (b - 0.4375) * 0.8] : [0.4375 + (a - (fi < 2 ? 0.4375 : 0.4375)) * 1, b / 0.625 * 0.92]));
        continue;
      }
      if (def.shape === 'fence') { // poste + travessas até as cercas e blocos sólidos vizinhos
        box(x, y, z, [0.375, 0, 0.375, 0.625, 1, 0.625], def.tex[0]);
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nid = w.get(x + dx, y, z + dz); if (!(nid === B.FENCE || (nid && !isTransparent(nid)))) continue;
          for (const [ya, yb] of [[0.375, 0.5625], [0.75, 0.9375]]) box(x, y, z, dx ? [dx > 0 ? 0.625 : 0, ya, 0.4375, dx > 0 ? 1 : 0.375, yb, 0.5625] : [0.4375, ya, dz > 0 ? 0.625 : 0, 0.5625, yb, dz > 0 ? 1 : 0.375], def.tex[0]);
        }
        continue;
      }
      if (def.cross) { // plantas em cruz (duas faces diagonais), levemente deslocadas por posição
        const [u0, v0, u1, v1] = rect(def.tex[0]), h = hash3(x, y, z), ox = ((h & 15) / 15 - 0.5) * 0.3, oz = (((h >> 4) & 15) / 15 - 0.5) * 0.3, base = pos.length / 3;
        const quads = [[[0, 0, 0], [1, 0, 1], [1, 1, 1], [0, 1, 0]], [[0, 0, 1], [1, 0, 0], [1, 1, 0], [0, 1, 1]]];
        quads.forEach((q, qi) => { const b = base + qi * 4; q.forEach((c, i) => { pos.push(x + c[0] + ox, y + c[1], z + c[2] + oz); uvs.push(i === 0 || i === 3 ? u0 : u1, i < 2 ? v0 : v1); cols.push(1, 1, 1); bls.push(lightOf(x, y, z)); }); idx.push(b, b + 1, b + 2, b, b + 2, b + 3, b, b + 2, b + 1, b, b + 3, b + 2); });
        continue;
      }
      if (def.water) { // superfície de água: um pouco abaixo do topo do bloco
        const above = w.get(x, y + 1, z) === B.WATER;
        for (const f of FACES) {
          const nb = w.get(x + f.n[0], y + f.n[1], z + f.n[2]);
          if (nb === B.WATER || (nb !== 0 && !BLOCKS[nb]?.transparent)) continue;
          const base = wpos.length / 3, k = f.n[1] === 1 ? 1 : f.sh;
          for (let i = 0; i < 4; i++) { const c = f.c[i]; wpos.push(x + c[0], y + (c[1] === 1 ? (above ? 1 : 0.875) : 0), z + c[2]); wuv.push(f.uv[i][0], f.uv[i][1]); wcol.push(k, k, k); }
          widx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
        continue;
      }
      for (const f of FACES) {
        const nb = w.get(x + f.n[0], y + f.n[1], z + f.n[2]);
        if (nb !== 0 && (!isTransparent(nb) || nb === id)) continue;
        const [u0, v0, u1, v1] = rect(texName(def.tex[f.t], x, y, z));
        const base = pos.length / 3, ao = [], low = def.low || 1; // low = altura do bloco (camas: 9/16)
        for (let i = 0; i < 4; i++) {
          const c = f.c[i];
          pos.push(x + c[0], y + c[1] * low, z + c[2]);
          // laterais de um bloco baixo mostram só a parte de baixo da textura
          uvs.push(f.uv[i][0] ? u1 : u0, f.uv[i][1] ? (f.n[1] === 0 && low < 1 ? v0 + (v1 - v0) * low : v1) : v0);
          let a = 3;
          if (!def.emissive) { // oclusão ambiente por vértice
            const axes = [0, 1, 2].filter((q) => f.n[q] === 0), [a1, a2] = axes;
            const d1 = c[a1] * 2 - 1, d2 = c[a2] * 2 - 1, bx = x + f.n[0], by = y + f.n[1], bz = z + f.n[2];
            const o1 = [0, 0, 0], o2 = [0, 0, 0]; o1[a1] = d1; o2[a2] = d2;
            const s1 = opaque(bx + o1[0], by + o1[1], bz + o1[2]), s2 = opaque(bx + o2[0], by + o2[1], bz + o2[2]);
            const cn = opaque(bx + o1[0] + o2[0], by + o1[1] + o2[1], bz + o1[2] + o2[2]);
            a = s1 && s2 ? 0 : 3 - (s1 + s2 + cn);
          }
          ao.push(a);
          const k = def.emissive ? 1.08 : f.sh * AO[a];
          cols.push(k, k, k); bls.push(def.emissive ? 1 : lightOf(x + f.n[0], y + f.n[1], z + f.n[2]));
        }
        if (ao[0] + ao[2] < ao[1] + ao[3]) idx.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
        else idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    const made = [];
    const mesh = (p, u, c, i, m) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); if (m === this.material) g.setAttribute('bl', new THREE.Float32BufferAttribute(bls, 1)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(i); g.computeBoundingSphere(); const o = new THREE.Mesh(g, m); this.group.add(o); made.push(o); return o; };
    if (idx.length) mesh(pos, uvs, cols, idx, this.material);
    if (widx.length) { const o = mesh(wpos, wuv, wcol, widx, this.waterMat); o.renderOrder = 2; }
    if (made.length) this.meshes.set(key, made);
  }
  dispose() {
    this.meshes.forEach((l) => l.forEach((m) => { this.group.remove(m); m.geometry.dispose(); }));
    this.meshes.clear(); this.scene.remove(this.group); this.waterMat.dispose();
    this.world.onChange = null;
  }
}
