// Física determinística contra o mundo de blocos (+ caixas móveis opcionais).
// Roda no servidor (autoridade) e no cliente (predição).
import { B } from './blocks.js';
export const CFG = { speed: 6.2, jump: 9.6, gravity: -28, halfW: 0.3, height: 1.8, maxFall: -50, accelGround: 140, accelAir: 80, coyote: 0.1 };
const EPS = 0.001;

function voxelOverlap(world, p) {
  const x0 = Math.floor(p.x - CFG.halfW), x1 = Math.floor(p.x + CFG.halfW - EPS);
  const z0 = Math.floor(p.z - CFG.halfW), z1 = Math.floor(p.z + CFG.halfW - EPS);
  const y0 = Math.floor(p.y), y1 = Math.floor(p.y + CFG.height - EPS);
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    if (world.solid(x, y, z)) return true;
  }
  return false;
}
function boxOverlap(p, b) {
  return p.x + CFG.halfW > b.minX && p.x - CFG.halfW < b.maxX &&
    p.z + CFG.halfW > b.minZ && p.z - CFG.halfW < b.maxZ &&
    p.y + CFG.height > b.minY && p.y < b.maxY;
}

export function newBody(pos) {
  return { x: pos.x, y: pos.y, z: pos.z, vy: 0, kx: 0, kz: 0, hx: 0, hz: 0, air: 0, onGround: false, ground: null };
}

// input: {mx,mz,jump}; boxes: caixas móveis [{minX..., vx, vz}]
export function stepPlayer(p, input, dt, world, boxes = []) {
  // Plataforma móvel carrega o jogador.
  if (p.onGround && p.ground != null && boxes[p.ground]) {
    p.x += boxes[p.ground].vx * dt;
    p.z += boxes[p.ground].vz * dt;
  }
  let mx = input.mx || 0, mz = input.mz || 0;
  const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }
  const SPD = CFG.speed * (p.spd || 1); // multiplicador (poção/capa de velocidade)

  // Velocidade horizontal chega ao alvo com aceleração (andar/parar sem tranco); no ar o controle é um pouco menor.
  p.hx = p.hx || 0; p.hz = p.hz || 0;
  const tx = mx * SPD, tz = mz * SPD, ex = tx - (p.hx || 0), ez = tz - (p.hz || 0), el = Math.hypot(ex, ez);
  if (el > 0) { const k = Math.min(el, (p.onGround ? CFG.accelGround : CFG.accelAir) * dt * (p.spd || 1)) / el; p.hx = (p.hx || 0) + ex * k; p.hz = (p.hz || 0) + ez * k; }
  // "Coyote time": ainda dá para pular um instante depois de sair da borda.
  p.air = p.onGround ? 0 : (p.air || 0) + dt;
  if (input.jump && (p.onGround || (p.air < CFG.coyote && p.vy <= 0 && !p.jumped))) { p.vy = CFG.jump; p.onGround = false; p.ground = null; p.air = CFG.coyote; p.jumped = true; }
  if (p.onGround) p.jumped = false;
  p.vy = Math.max(CFG.maxFall, p.vy + CFG.gravity * dt);
  const decay = Math.exp(-5 * dt);
  p.kx *= decay; p.kz *= decay;
  if (Math.abs(p.kx) < 0.01) p.kx = 0;
  if (Math.abs(p.kz) < 0.01) p.kz = 0;

  // X
  p.x += (p.hx + p.kx) * dt;
  if (voxelOverlap(world, p)) {
    const dir = p.hx + p.kx; p.hx = 0;
    p.x = dir > 0 ? Math.floor(p.x + CFG.halfW) - CFG.halfW - EPS : Math.floor(p.x - CFG.halfW) + 1 + CFG.halfW + EPS;
    p.kx = 0;
  }
  for (const b of boxes) if (!b.off && boxOverlap(p, b)) p.x = p.x >= (b.minX + b.maxX) / 2 ? b.maxX + CFG.halfW + EPS : b.minX - CFG.halfW - EPS;
  // Z
  p.z += (p.hz + p.kz) * dt;
  if (voxelOverlap(world, p)) {
    const dir = p.hz + p.kz; p.hz = 0;
    p.z = dir > 0 ? Math.floor(p.z + CFG.halfW) - CFG.halfW - EPS : Math.floor(p.z - CFG.halfW) + 1 + CFG.halfW + EPS;
    p.kz = 0;
  }
  for (const b of boxes) if (!b.off && boxOverlap(p, b)) p.z = p.z >= (b.minZ + b.maxZ) / 2 ? b.maxZ + CFG.halfW + EPS : b.minZ - CFG.halfW - EPS;
  // Y
  p.y += p.vy * dt;
  p.onGround = false; p.ground = null;
  if (voxelOverlap(world, p)) {
    if (p.vy <= 0) { p.y = Math.floor(p.y) + 1; p.onGround = true; }
    else p.y = Math.floor(p.y + CFG.height) - CFG.height - EPS;
    const hitPad = p.onGround && world.get(Math.floor(p.x), Math.floor(p.y) - 1, Math.floor(p.z)) === B.PAD;
    p.vy = hitPad ? CFG.jump * 1.9 : 0; if (hitPad) { p.onGround = false; }
  }
  for (const b of boxes) {
    if (!b.off && boxOverlap(p, b)) {
      if (p.vy <= 0) { p.y = b.maxY; p.onGround = true; p.ground = b.i; }
      else p.y = b.minY - CFG.height - EPS;
      p.vy = 0;
    }
  }
  return p;
}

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
    if (world.solid(x, y, z)) return { x, y, z, face, dist: t };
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
