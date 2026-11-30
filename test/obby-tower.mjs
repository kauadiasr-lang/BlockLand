// Torre do Obby: interface padrão entre andares, ordem embaralhada (só o andar 1 fixo) e VIABILIDADE de cada salto, simulada com a física real.
import assert from 'node:assert/strict';
import { buildObby, getBoxes } from '../shared/world.js';
import { obbyLayout, shuffleOrder, parseOrder, TOWER, OBBY_THEMES, DEFAULT_ORDER, NEUTRAL } from '../shared/obby.js';
import { B } from '../shared/blocks.js';
import { newBody, stepPlayer } from '../shared/physics.js';

const rngSeed = (s) => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };

// ---- 1) ordem: o andar 1 (neutro) é fixo; os outros 7 são embaralhados, sem repetir ----
{
  const seen = new Set();
  for (let k = 0; k < 60; k++) {
    const o = shuffleOrder(rngSeed(k + 1));
    assert.equal(o[0], NEUTRAL, 'o andar 1 (neutro) é sempre o primeiro');
    assert.equal(new Set(o).size, OBBY_THEMES.length, 'todos os temas aparecem uma vez');
    seen.add(o.join(','));
  }
  assert.ok(seen.size > 30, `a ordem realmente muda de uma rodada para outra (${seen.size} ordens diferentes em 60)`);
  assert.deepEqual(parseOrder('0,1,2,3,4,5,6,7'), DEFAULT_ORDER); assert.deepEqual(parseOrder('1,0,2,3,4,5,6,7'), DEFAULT_ORDER, 'ordem sem o neutro em 1º é recusada'); assert.deepEqual(parseOrder('lixo'), DEFAULT_ORDER);
  console.log(`ok ordem dos andares: neutro fixo em 1º, os outros embaralhados (${seen.size} ordens em 60 sorteios)`);
}

// ---- 2) interface padrão: as plataformas de checkpoint ficam SEMPRE no mesmo lugar, qualquer que seja a ordem ----
{
  const ref = obbyLayout(DEFAULT_ORDER), key = (L) => JSON.stringify(L.P.filter((p) => p.cp != null || p.finish).map((p) => [p.x0, p.z0, p.w, p.d, p.top, p.cp ?? 'F']));
  for (let k = 0; k < 40; k++) assert.equal(key(obbyLayout(shuffleOrder(rngSeed(100 + k)))), key(ref), 'checkpoints e chegada no mesmo lugar em qualquer ordem');
  const n = TOWER.floors; assert.equal(ref.cps.length, n, `${n} checkpoints (um por andar, incluindo a entrada)`);
  ref.cps.forEach((c, j) => { assert.equal(c.top, TOWER.base + j * TOWER.H, 'cada andar sobe exatamente a altura padrão'); assert.equal(c.z0, j % 2 === 0 ? -12 : 8, 'saída de um andar = entrada do seguinte (espelhado)'); });
  assert.equal(ref.finish.top, TOWER.base + n * TOWER.H);
  console.log('ok interface padrão: o fim de um andar é o começo do próximo, em qualquer ordem');
}

// ---- 2b) nenhuma pedra fica "em cima" de outra com menos de 5 blocos de diferença (o teto bateria na cabeça de quem pula) ----
{
  for (const order of [DEFAULT_ORDER, [0, 7, 6, 5, 4, 3, 2, 1], shuffleOrder(rngSeed(31)), shuffleOrder(rngSeed(32))]) {
    const L = obbyLayout(order), st = L.stops, bad = [];
    for (let i = 0; i < st.length; i++) for (let j = i + 1; j < st.length; j++) {
      if (j === i + 1) continue; const a = st[i], b = st[j], m = 0.2 + (a.amp || 0) + (b.amp || 0);
      const overlap = Math.abs(a.cx - b.cx) < a.hw + b.hw + m && Math.abs(a.cz - b.cz) < a.hd + b.hd + m;
      if (overlap && Math.abs(a.top - b.top) < 5) bad.push(`${i}(${a.cx},${a.cz},y${a.top}) x ${j}(${b.cx},${b.cz},y${b.top})`);
    }
    assert.equal(bad.length, 0, `pedras sobrepostas com menos de 5 blocos de diferença (ordem ${order.join('')}): ` + bad.slice(0, 6).join('; '));
  }
  // todo andar sai para +x e chega por -x (as últimas pedras de um andar não ficam no lugar das primeiras do seguinte)
  const L = obbyLayout(DEFAULT_ORDER);
  L.floors.forEach((f) => { const s = L.stops.filter((q) => q.floor === f.slot); assert.ok(s.slice(0, 2).every((q) => q.cx > 2) && s.slice(-2).every((q) => q.cx < -1.5), `${f.name}: entra por +x e sai por -x`); });
  console.log('ok pedras sem sobreposição vertical e andares que entram por +x e saem por -x');
}

// ---- 3) viabilidade de cada salto, simulada com a física do jogo ----
function jumpOk(world, boxes, A, Bs) {
  const dx = Bs.cx - A.cx, dz = Bs.cz - A.cz, d = Math.hypot(dx, dz), ux = dx / d, uz = dz / d;
  // começa na ponta de A oposta a B (ganha embalo), em pé; se A for trampolim, deixa cair para ser lançado
  const back = Math.max(0.2, Math.min(A.hw / Math.max(Math.abs(ux), 1e-6), A.hd / Math.max(Math.abs(uz), 1e-6)) - 0.8); // margem para não começar dentro da parede
  const b = newBody({ x: A.cx - ux * back * (A.pad ? 0 : 1), y: A.top + (A.pad ? 0.3 : 0), z: A.cz - uz * back * (A.pad ? 0 : 1) });
  if (A.pad) b.vy = -1;
  const inA = (x, z, m = 0) => Math.abs(x - A.cx) <= A.hw + m && Math.abs(z - A.cz) <= A.hd + m;
  let landed = false, jumped = false, t = 0;
  for (let i = 0; i < 60 * 4; i++, t += 1 / 60) {
    const edge = b.onGround && !inA(b.x + ux * 0.25, b.z + uz * 0.25);   // vai pisar fora de A no próximo passo: pula
    const jump = !A.pad ? edge : false; if (jump) jumped = true;
    // no ar o jogador mira no centro de B (sem exagerar: só continua na direção de B)
    const tx = Bs.cx - b.x, tz = Bs.cz - b.z, td = Math.hypot(tx, tz) || 1;
    stepPlayer(b, { mx: tx / td, mz: tz / td, jump }, 1 / 60, world, boxes);
    if (b.y < Math.min(A.top, Bs.top) - 8) return false;
    if (b.onGround && Math.abs(b.y - Bs.top) < 0.05 && Math.abs(b.x - Bs.cx) <= Bs.hw + 0.01 && Math.abs(b.z - Bs.cz) <= Bs.hd + 0.01 && (jumped || A.pad || b.y >= A.top)) { landed = true; break; }
    if (jumped && b.onGround && i > 8 && !inA(b.x, b.z, 0.3) && !(Math.abs(b.x - Bs.cx) <= Bs.hw + 0.01 && Math.abs(b.z - Bs.cz) <= Bs.hd + 0.01)) return false; // pousou em outro lugar
  }
  return landed;
}
const orders = [DEFAULT_ORDER, [0, 7, 6, 5, 4, 3, 2, 1], shuffleOrder(rngSeed(7)), shuffleOrder(rngSeed(8)), shuffleOrder(rngSeed(9))];
let total = 0; const fails = [];
for (const order of orders) {
  const world = buildObby(order), L = obbyLayout(order);
  // plataformas móveis e que piscam entram como estão no instante 0, paradas (um jogador pode esperar o melhor momento)
  const still = { moving: world.meta.moving.map((m) => ({ ...m, amp: 0, speed: 0, phase: 0 })) }, boxes = getBoxes(still, 0);
  for (let i = 0; i + 1 < L.stops.length; i++) {
    const A = L.stops[i], Bs = L.stops[i + 1]; total++;
    if (!jumpOk(world, boxes, { ...A, pad: !!A.pad }, Bs)) fails.push(`ordem ${order.join('')}: ${L.floors[Math.min(A.floor ?? Bs.floor ?? 0, 7)]?.name}  salto ${i} (${A.cx.toFixed(1)},${A.cz.toFixed(1)},y${A.top}) -> (${Bs.cx.toFixed(1)},${Bs.cz.toFixed(1)},y${Bs.top}) ${A.kind}->${Bs.kind}`);
  }
}
assert.equal(fails.length, 0, `${fails.length} saltos impossíveis de ${total}:\n  ` + fails.slice(0, 25).join('\n  '));
console.log(`ok viabilidade: ${total} saltos simulados em ${orders.length} ordens diferentes, todos alcançáveis`);

// ---- 4) mundo: chão sob a entrada, spawn válido, sem plataformas sobrepostas ----
{
  const w = buildObby(DEFAULT_ORDER), m = w.meta, L = obbyLayout(DEFAULT_ORDER);
  assert.ok(w.solid(Math.floor(m.spawn.x), m.spawn.y - 1, Math.floor(m.spawn.z)) && !w.solid(Math.floor(m.spawn.x), m.spawn.y, Math.floor(m.spawn.z)), 'o spawn fica sobre a plataforma de entrada');
  const b = newBody({ x: m.spawn.x, y: m.spawn.y + 3, z: m.spawn.z }); for (let i = 0; i < 90; i++) stepPlayer(b, {}, 1 / 60, w); assert.ok(b.onGround && Math.abs(b.y - m.spawn.y) < 0.01, 'pousa no spawn');
  // quem cai do alto chega no chão do andar 1 (não atravessa o mundo)
  const f = newBody({ x: 0.5, y: 60, z: 0.5 }); for (let i = 0; i < 600; i++) stepPlayer(f, {}, 1 / 60, w); assert.ok(f.onGround && f.y > m.killY, 'queda na torre termina no chão, sem atravessar');
  const key = (p) => `${p.x0},${p.z0},${p.top}`; assert.equal(new Set(L.P.map(key)).size, L.P.length, 'sem plataformas repetidas');
  console.log(`ok mundo da torre: ${L.P.length} plataformas fixas, ${L.M.length} móveis/que piscam, ${L.lava.length} poças de lava`);
}
