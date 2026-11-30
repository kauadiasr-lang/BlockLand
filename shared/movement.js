// Controlador de movimento do Blocky Land (roda igual no servidor, que é a autoridade, e no cliente, que prevê).
//
// Arquitetura:
//   MOVE            parâmetros centralizados (todos os números de "sensação" ficam aqui).
//   newBody()       estado de um personagem.
//   stepPlayer()    UM passo de física (dt pequeno): intenção -> velocidade horizontal -> pulo -> gravidade -> colisão.
//   advance()       acumulador de passo fixo (1/60 s): independente do FPS; guarda a posição anterior para interpolar.
//
// Entrada: { mx, mz }  direção desejada no mundo, módulo 0..1 (analógico no joystick);
//          { jump }     pular está SEGURADO (segurar repete o pulo ao pousar);
//          { press }    houve um NOVO toque de pulo desde o último passo (alimenta o buffer de pulo).
import { B } from './blocks.js';

export const MOVE = {
  maxSpeed: 6.2,        // blocos/s no chão (poções multiplicam por body.spd)
  accelGround: 140,     // blocos/s² para chegar à velocidade desejada (~0,045 s até o máximo)
  decelGround: 120,     // blocos/s² ao soltar os controles (para em ~0,05 s, sem deslizar)
  accelAir: 80,         // controle no ar quando há direção desejada
  decelAir: 10,         // arrasto no ar sem direção: o impulso se mantém (não "trava" no ar)
  jumpSpeed: 10.0,       // velocidade vertical do pulo (≈ 1,8 bloco de altura)
  gravityUp: -28,       // gravidade na subida
  gravityDown: -31,     // gravidade na descida (queda um pouco mais firme que a subida)
  maxFall: -50,
  coyote: 0.1,          // s: ainda pula logo depois de sair da borda
  jumpBuffer: 0.13,     // s: pular um pouco antes de pousar já conta
  landTime: 0.12,       // s em que o estado "pousando" permanece (animação/depuração)
  iceAccel: 0.3, iceDecel: 0.09, // multiplicadores no gelo: acelera e freia bem mais devagar (desliza ~1,5 bloco ao soltar)
  step: 1 / 60,         // passo fixo da física
  halfW: 0.3, height: 1.8,
};
export const CFG = MOVE; // nome antigo, ainda usado pelas colisões entre jogadores e blocos
const EPS = 0.001;

export function overlapsWorld(world, p) { return voxelOverlap(world, p); } // usado para não empurrar o personagem para dentro de blocos
function voxelOverlap(world, p) {
  const x0 = Math.floor(p.x - MOVE.halfW), x1 = Math.floor(p.x + MOVE.halfW - EPS);
  const z0 = Math.floor(p.z - MOVE.halfW), z1 = Math.floor(p.z + MOVE.halfW - EPS);
  const y0 = Math.floor(p.y), y1 = Math.floor(p.y + MOVE.height - EPS);
  for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    if (world.solid(x, y, z)) return true;
  }
  return false;
}
function boxOverlap(p, b) {
  return p.x + MOVE.halfW > b.minX && p.x - MOVE.halfW < b.maxX &&
    p.z + MOVE.halfW > b.minZ && p.z - MOVE.halfW < b.maxZ &&
    p.y + MOVE.height > b.minY && p.y < b.maxY;
}

export const STATE = { IDLE: 0, WALK: 1, RISE: 2, FALL: 3, LAND: 4 };

export function newBody(pos) {
  return {
    x: pos.x, y: pos.y, z: pos.z, vy: 0,
    hx: 0, hz: 0,            // velocidade horizontal comandada pelo jogador
    kx: 0, kz: 0,            // empurrão externo (knockback), decai sozinho
    onGround: false, ground: null,
    air: 99, jbuf: 0, landT: 0, state: STATE.IDLE, // tempo no ar (99 = ainda não pisou no chão, então sem coyote), buffer de pulo, pousando, estado
    px: pos.x, py: pos.y, pz: pos.z, acc: 0,       // posição anterior e acumulador (interpolação/passo fixo)
  };
}

// Um passo de física. input: {mx,mz,jump,press}; boxes: caixas móveis [{minX..., vx, vz}].
export function stepPlayer(p, input, dt, world, boxes = []) {
  // plataforma móvel carrega quem está em cima dela
  if (p.onGround && p.ground != null && boxes[p.ground]) {
    p.x += boxes[p.ground].vx * dt;
    p.z += boxes[p.ground].vz * dt;
  }
  // 1) direção desejada -> velocidade horizontal (aceleração, nunca teletransporte)
  let mx = input.mx || 0, mz = input.mz || 0;
  const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; } // diagonal normalizada
  const spd = MOVE.maxSpeed * (p.spd || 1);
  const wantsMove = len > 0.001;
  // gelo (só em mundos com world.icy, o Obby): o chão responde devagar, então é preciso frear antes e o personagem desliza ao soltar
  const onIce = p.onGround && world.icy && world.get(Math.floor(p.x), Math.floor(p.y) - 1, Math.floor(p.z)) === B.ICE;
  const rate = p.onGround ? (wantsMove ? MOVE.accelGround * (onIce ? MOVE.iceAccel : 1) : MOVE.decelGround * (onIce ? MOVE.iceDecel : 1)) : (wantsMove ? MOVE.accelAir : MOVE.decelAir);
  const ex = mx * spd - p.hx, ez = mz * spd - p.hz, el = Math.hypot(ex, ez);
  if (el > 0) { const k = Math.min(el, rate * dt * (p.spd || 1)) / el; p.hx += ex * k; p.hz += ez * k; }

  // 2) pulo: buffer + coyote + repetição ao segurar
  if (input.press) p.jbuf = MOVE.jumpBuffer;
  p.air = p.onGround ? 0 : p.air + dt;
  const canJump = p.onGround || (p.air < MOVE.coyote && p.vy <= 0 && !p.jumped);
  if (canJump && (p.jbuf > 0 || input.jump)) {
    p.vy = MOVE.jumpSpeed; p.onGround = false; p.ground = null; p.air = MOVE.coyote; p.jumped = true; p.jbuf = 0;
  }
  if (p.jbuf > 0) p.jbuf = Math.max(0, p.jbuf - dt);
  if (p.onGround) p.jumped = false;

  // 3) gravidade (subida e descida diferentes)
  p.vy = Math.max(MOVE.maxFall, p.vy + (p.vy > 0 ? MOVE.gravityUp : MOVE.gravityDown) * dt);
  const decay = Math.exp(-5 * dt);
  p.kx *= decay; p.kz *= decay;
  if (Math.abs(p.kx) < 0.01) p.kx = 0;
  if (Math.abs(p.kz) < 0.01) p.kz = 0;
  const wasGround = p.onGround;

  // 4) colisão por eixo (X, Z, Y)
  p.x += (p.hx + p.kx) * dt;
  if (voxelOverlap(world, p)) {
    const dir = p.hx + p.kx; p.hx = 0;
    p.x = dir > 0 ? Math.floor(p.x + MOVE.halfW) - MOVE.halfW - EPS : Math.floor(p.x - MOVE.halfW) + 1 + MOVE.halfW + EPS;
    p.kx = 0;
  }
  for (const b of boxes) if (!b.off && boxOverlap(p, b)) p.x = p.x >= (b.minX + b.maxX) / 2 ? b.maxX + MOVE.halfW + EPS : b.minX - MOVE.halfW - EPS;
  p.z += (p.hz + p.kz) * dt;
  if (voxelOverlap(world, p)) {
    const dir = p.hz + p.kz; p.hz = 0;
    p.z = dir > 0 ? Math.floor(p.z + MOVE.halfW) - MOVE.halfW - EPS : Math.floor(p.z - MOVE.halfW) + 1 + MOVE.halfW + EPS;
    p.kz = 0;
  }
  for (const b of boxes) if (!b.off && boxOverlap(p, b)) p.z = p.z >= (b.minZ + b.maxZ) / 2 ? b.maxZ + MOVE.halfW + EPS : b.minZ - MOVE.halfW - EPS;
  p.y += p.vy * dt;
  p.onGround = false; p.ground = null;
  if (voxelOverlap(world, p)) {
    if (p.vy <= 0) { p.y = Math.floor(p.y) + 1; p.onGround = true; }
    else p.y = Math.floor(p.y + MOVE.height) - MOVE.height - EPS;
    const hitPad = p.onGround && world.get(Math.floor(p.x), Math.floor(p.y) - 1, Math.floor(p.z)) === B.PAD;
    p.vy = hitPad ? MOVE.jumpSpeed * 1.9 : 0; if (hitPad) { p.onGround = false; }
  }
  for (const b of boxes) {
    if (!b.off && boxOverlap(p, b)) {
      if (p.vy <= 0) { p.y = b.maxY; p.onGround = true; p.ground = b.i; }
      else p.y = b.minY - MOVE.height - EPS;
      p.vy = 0;
    }
  }

  // 5) estado (usado por animação, depuração e efeitos)
  if (p.landT > 0) p.landT = Math.max(0, p.landT - dt);
  if (p.onGround && !wasGround) p.landT = MOVE.landTime;
  const sp = Math.hypot(p.hx, p.hz);
  p.state = !p.onGround ? (p.vy > 0 ? STATE.RISE : STATE.FALL) : p.landT > 0 ? STATE.LAND : sp > 0.3 ? STATE.WALK : STATE.IDLE;
  return p;
}

// Passo fixo: gasta `dt` (variável, vindo do frame ou do tick do servidor) em passos de 1/60 s.
// Guarda a posição anterior (px,py,pz) e o resto do tempo (acc) para o cliente interpolar a câmera.
// `press` (novo toque de pulo) vale só para o primeiro passo desta chamada.
export function advance(p, input, dt, world, boxes = []) {
  p.acc += dt;
  if (input.press) p.jbuf = MOVE.jumpBuffer; // o toque não se perde nem se não houver passo neste frame
  let first = true, n = 0;
  while (p.acc >= MOVE.step - 1e-9 && n < 16) {
    p.px = p.x; p.py = p.y; p.pz = p.z;
    stepPlayer(p, first ? input : (input.press ? { ...input, press: false } : input), MOVE.step, world, boxes);
    p.acc -= MOVE.step; first = false; n++;
  }
  if (n === 16) p.acc = 0;
  return n;
}

// ---------- voo (administrador no editor e jogadores espectadores) ----------
// Sem colisão. A velocidade segue a direção desejada com suavização, então voar é fluido (e não "serrilhado").
export const FLY = { speed: 14, rate: 11 };
export function stepFly(p, input, dt) {
  let mx = input.mx || 0, mz = input.mz || 0; const len = Math.hypot(mx, mz); if (len > 1) { mx /= len; mz /= len; }
  const up = (input.jump ? 1 : 0) - (input.down ? 1 : 0), k = 1 - Math.exp(-FLY.rate * dt);
  p.hx = (p.hx || 0) + (mx * FLY.speed - (p.hx || 0)) * k; p.hz = (p.hz || 0) + (mz * FLY.speed - (p.hz || 0)) * k; p.vy += (up * FLY.speed - p.vy) * k;
  p.x += p.hx * dt; p.y += p.vy * dt; p.z += p.hz * dt;
  p.onGround = false; p.air = 99; p.ground = null; p.kx = p.kz = 0; p.state = STATE.FALL;
  return p;
}
// mesmo passo fixo do movimento normal (cliente e servidor andam juntos)
export function advanceFly(p, input, dt) {
  p.acc += dt; let n = 0;
  while (p.acc >= MOVE.step - 1e-9 && n < 16) { p.px = p.x; p.py = p.y; p.pz = p.z; stepFly(p, input, MOVE.step); p.acc -= MOVE.step; n++; }
  if (n === 16) p.acc = 0;
  return n;
}
