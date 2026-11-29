// Consultas ao mundo de blocos (raycast e acerto em caixas). O movimento do personagem agora vive em movement.js.
export { MOVE, CFG, STATE, FLY, newBody, stepPlayer, advance, stepFly, advanceFly, overlapsWorld } from './movement.js';

// Raycast de voxels (DDA). Retorna {x,y,z, face:[nx,ny,nz], dist} do primeiro bloco sólido.
export function raycast(world, o, d, maxDist) {
  let x = Math.floor(o[0]), y = Math.floor(o[1]), z = Math.floor(o[2]);
  const sx = Math.sign(d[0]), sy = Math.sign(d[1]), sz = Math.sign(d[2]);
  const inv = (v) => (v === 0 ? Infinity : Math.abs(1 / v));
  const dx = inv(d[0]), dy = inv(d[1]), dz = inv(d[2]);
  let tx = d[0] === 0 ? Infinity : (sx > 0 ? x + 1 - o[0] : o[0] - x) * dx;
  let ty = d[1] === 0 ? Infinity : (sy > 0 ? y + 1 - o[1] : o[1] - y) * dy;
  let tz = d[2] === 0 ? Infinity : (sz > 0 ? z + 1 - o[2] : o[2] - z) * dz;
  let face = [0, 0, 0], t = 0;
  for (let i = 0; i < 200 && t <= maxDist; i++) {
    if (world.pick ? world.pick(x, y, z) : world.solid(x, y, z)) return { x, y, z, face, dist: t };
    if (tx < ty && tx < tz) { x += sx; t = tx; tx += dx; face = [-sx, 0, 0]; }
    else if (ty < tz) { y += sy; t = ty; ty += dy; face = [0, -sy, 0]; }
    else { z += sz; t = tz; tz += dz; face = [0, 0, -sz]; }
  }
  return null;
}

// Distância do raio ao AABB de um jogador (para acertos). Retorna t ou null.
export function rayBox(o, d, min, max, maxDist) {
  let t0 = 0, t1 = maxDist;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < min[i] || o[i] > max[i]) return null; continue; }
    let a = (min[i] - o[i]) / d[i], b = (max[i] - o[i]) / d[i];
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return null;
  }
  return t0;
}
