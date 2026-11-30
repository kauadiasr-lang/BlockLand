// Corrida Obby: TORRE temática (inspirada em Tower of Hell). Cada andar é um percurso com tema próprio; o andar 1 (neutro) é sempre o primeiro e
// os outros 7 são embaralhados a cada rodada. Servidor e cliente calculam a mesma torre a partir da ORDEM dos andares.
//
// COMO TODOS OS TEMAS SE CONECTAM ENTRE SI (interface padrão): cada andar ocupa a mesma faixa (x de -11 a 11, z de -8 a 8, altura H=12) e
// começa e termina numa PLATAFORMA DE CHECKPOINT de tamanho fixo (9x4) nas pontas de trás/da frente da torre. A plataforma onde um andar
// termina é exatamente onde o próximo começa (os andares ímpares são espelhados em z). Por isso qualquer tema pode ficar em cima de qualquer outro.
import { B } from './blocks.js';

export const TOWER = { base: 10, H: 12, half: 12, floors: 8, jw: 9, jd: 4 }; // base = altura do chão do andar 1; half = meia largura do vão interno
export const OBBY_TIME = 480;
const pf = (x0, z0, w, d, top, block, extra = {}) => ({ x0, z0, w, d, top, block, ...extra });

// ---------- temas ----------
// stepLen = distância entre os centros das plataformas ao longo do caminho; pattern = formato do caminho; kind = comportamento de cada parada.
// mix = plataformas PRÓPRIAS do tema: a primeira regra cujo `every` divide o índice da pedra vale (a 1ª e a última pedras de cada andar são sempre fixas,
// para entrar e sair com segurança). Tipos: 'move' (desliza), 'blink' (some e volta), 'belt' (esteira que empurra). `mech` é o texto mostrado no HUD.
export const OBBY_THEMES = [
  { id: 'neutro', name: 'Entrada', mech: 'pedras fixas (aquecimento)', color: '#cfd6e8', wall: B.STONE_BRICK, trim: B.WOOL_WHITE, lamp: B.LAMP, pattern: 'zigzag3', w: 2, blocks: [B.STONE_BRICK, B.COBBLE], mix: [] },
  { id: 'campina', name: 'Campina', mech: 'balsas de madeira que deslizam', color: '#58d44b', wall: B.PLANKS, trim: B.LOG, lamp: B.LAMP, pattern: 'zigzag5', w: 2, blocks: [B.WOOL_GREEN, B.WOOL_YELLOW, B.WOOL_WHITE, B.WOOL_ORANGE, B.WOOL_BLUE], flora: true,
    mix: [{ every: 3, kind: 'move', color: '#b07a3c', amp: 0.9, speed: 0.8 }] },
  { id: 'vulcao', name: 'Vulcão', mech: 'brasas que somem e pedras que deslizam', color: '#ff6a2a', wall: B.OBSIDIAN, trim: B.BRICK, lamp: B.LAMP, pattern: 'zigzag5', w: 2, gap: 2.2, blocks: [B.STONE_BRICK, B.OBSIDIAN, B.BRICK], lava: true,
    mix: [{ every: 3, kind: 'blink', color: '#ff7a2a', period: 4.6, on: 3.2 }, { every: 5, kind: 'move', color: '#ff9d3c', amp: 0.8, speed: 1.0 }] },
  { id: 'gelo', name: 'Gelo', mech: 'gelo escorregadio e icebergs que deslizam', color: '#8fd8ff', wall: B.GLASS, trim: B.ICE, lamp: B.LAMP, pattern: 'zig3a', w: 2, blocks: [B.ICE],
    mix: [{ every: 4, kind: 'move', color: '#bfeaff', amp: 0.8, speed: 0.8 }] },
  { id: 'neon', name: 'Neon', mech: 'plataformas que piscam e algumas que deslizam', color: '#ff2e9a', wall: B.OBSIDIAN, trim: B.LAMP, lamp: B.LAMP, pattern: 'zigzag5', w: 2, blocks: [B.WOOL_PURPLE, B.WOOL_BLUE],
    mix: [{ every: 4, kind: 'move', color: '#2fe8ff', amp: 0.8, speed: 1.0 }, { every: 1, kind: 'blink', period: 4, on: 2.8 }] },
  { id: 'deserto', name: 'Deserto', mech: 'esteiras de areia e areia movediça que some', color: '#f2cf3c', wall: B.SAND, trim: B.COBBLE, lamp: B.LAMP, pattern: 'zigzag3', w: 2, gap: 1.4, blocks: [B.SAND, B.COBBLE, B.WOOL_YELLOW], cactus: true,
    mix: [{ every: 3, kind: 'belt', speed: 1.8, color: '#7a6a3a' }, { every: 5, kind: 'blink', color: '#e0c070', period: 4.6, on: 3.4 }] },
  { id: 'ceu', name: 'Céu', mech: 'nuvens que flutuam', color: '#bfe3ff', wall: B.GLASS, trim: B.WOOL_WHITE, lamp: B.LAMP, pattern: 'zigzag3', w: 2, blocks: [B.WOOL_WHITE, B.WOOL_BLUE],
    mix: [{ every: 2, kind: 'move', color: '#ffffff', amp: 1.0, speed: 0.6 }] },
  { id: 'engrenagens', name: 'Engrenagens', mech: 'esteiras e plataformas que deslizam', color: '#b0b8c8', wall: B.IRON, trim: B.GOLD, lamp: B.LAMP, pattern: 'zig3b', w: 2, gap: 1.6, blocks: [B.IRON, B.STONE_BRICK],
    mix: [{ every: 3, kind: 'belt', speed: 2.0, color: '#5a6272' }, { every: 2, kind: 'move', color: '#9fb0c8', amp: 0.8, speed: 0.9 }] },
];
export const NEUTRAL = 0;

// ordem dos andares: o andar 1 (neutro) é fixo; os outros são embaralhados (rng opcional, para ser determinístico em testes)
export function shuffleOrder(rng = Math.random) {
  const rest = OBBY_THEMES.map((_, i) => i).filter((i) => i !== NEUTRAL);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  return [NEUTRAL, ...rest];
}
export const DEFAULT_ORDER = OBBY_THEMES.map((_, i) => i);
export const parseOrder = (s) => { const a = String(s || '').split(',').map(Number); const ok = a.length === OBBY_THEMES.length && new Set(a).size === a.length && a.every((i) => Number.isInteger(i) && i >= 0 && i < OBBY_THEMES.length) && a[0] === NEUTRAL; return ok ? a : DEFAULT_ORDER; };

// ---------- caminhos (em coordenadas locais; entrada perto de (0,-7), saída perto de (0,7)) ----------
// REGRA DE INTERFACE: todo caminho sai da plataforma de entrada indo para +x e chega à de saída vindo de -x. Assim as últimas pedras de um andar
// nunca ficam no mesmo lugar das primeiras do andar seguinte (elas ficam a poucos blocos de altura umas das outras).
const PATTERNS = {
  zigzag3: () => [[0, -6.5], [8, -6.5], [8, 0], [-8, 0], [-8, 6], [0, 6]],
  zigzag5: () => [[0, -6], [8, -6], [8, -3], [-8, -3], [-8, 0], [8, 0], [8, 3], [-8, 3], [-8, 6], [0, 6]],
  scurve: () => { const pts = []; for (let i = 0; i <= 80; i++) { const u = i / 80; pts.push([8 * Math.sin(u * Math.PI * 2 * 3), -6 + 12 * u]); } return pts; },
  zig3a: () => [[0, -6], [8, -6], [8, 2], [-8, 2], [-8, 6], [0, 6]],
  zig3b: () => [[0, -6], [8, -6], [8, -2], [-8, -2], [-8, 6], [0, 6]],
};
// pontos do caminho a intervalos finos
function fine(pts, step = 0.05) {
  const out = [];
  for (let i = 1; i < pts.length; i++) { const [x0, z0] = pts[i - 1], [x1, z1] = pts[i], len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(len / step)); for (let k = i === 1 ? 0 : 1; k <= n; k++) out.push([x0 + (x1 - x0) * (k / n), z0 + (z1 - z0) * (k / n)]); }
  return out;
}
// coloca paradas ao longo do caminho de modo que a DISTÂNCIA REAL entre centros seja `s` (também nas quinas); devolve os centros (sem o começo nem o fim)
function place(pts, s) {
  const f = fine(pts), out = []; let last = f[0];
  for (let i = 1; i < f.length - 1; i++) { if (Math.hypot(f[i][0] - last[0], f[i][1] - last[1]) >= s - 1e-9) { out.push(f[i]); last = f[i]; } }
  const end = f[f.length - 1]; if (out.length && Math.hypot(end[0] - last[0], end[1] - last[1]) < s * 0.55) out.pop(); // não deixa a última colada na saída
  return out;
}
// ---------- layout da torre ----------
// Devolve tudo que o servidor, o cliente e os testes precisam: plataformas fixas (P), plataformas móveis/que piscam (M), lava, a ordem das paradas
// (stops, com a sequência de saltos de ponta a ponta), os checkpoints e a chegada.
export function obbyLayout(order = DEFAULT_ORDER) {
  const { base, H, floors: NF, jw, jd } = TOWER;
  const P = [], M = [], lava = [], stops = [], floorInfo = [];
  const hw = jw / 2;
  const jz0 = (j) => (j % 2 === 0 ? -12 : 8);                // plataforma de checkpoint: atrás (j par) ou na frente (j ímpar)
  const topOf = (j) => base + j * H;
  const junction = (j) => {
    const fin = j === NF;
    const p = pf(-Math.floor(hw), jz0(j), jw, jd, topOf(j), fin ? B.FINISH : j === 0 ? B.GRASS : B.CHECKPOINT, fin ? { finish: true } : { cp: j });
    P.push(p); stops.push({ kind: 'static', j, cx: p.x0 + p.w / 2, cz: p.z0 + p.d / 2, hw: p.w / 2, hd: p.d / 2, top: p.top, junction: true });
    return p;
  };
  junction(0);
  for (let k = 0; k < NF; k++) {
    const th = OBBY_THEMES[order[k]], y0 = topOf(k), mirror = k % 2 === 1;
    const mz = (z0, d) => (mirror ? -z0 - d : z0), mzc = (z) => (mirror ? -z : z);
    const raw = PATTERNS[th.pattern](); let gap = th.gap ?? 2.0, line = place(raw, th.w + gap);
    while (line.length < H - 1 && gap > 0.8) { gap -= 0.1; line = place(raw, th.w + gap); } // precisa de pelo menos H-1 pedras para subir H blocos (no máximo 1 por passo)
    const n = line.length + 1; // passos entre as plataformas de checkpoint (incluindo os dois do começo e do fim)
    const info = { slot: k, theme: order[k], name: th.name, id: th.id, mech: th.mech, color: th.color, y0, mirror, count: line.length, gap: +gap.toFixed(2) };
    const w = th.w, d = th.w;
    for (let i = 1; i <= line.length; i++) {
      const top = y0 + Math.round((i * H) / n); // reparte os H blocos de subida: 0 ou 1 por passo
      const [px, pz] = line[i - 1];
      let x0 = Math.round(px - w / 2), z0 = Math.round(pz - d / 2);
      let block = th.blocks[i % th.blocks.length], extra = {};
      const rule = i > 1 && i < line.length ? (th.mix || []).find((r) => i % r.every === 0) : null; // 1ª e última pedras: sempre fixas
      const kind = rule ? rule.kind : 'static';
      if (kind === 'static') {
        const p = pf(x0, mz(z0, d), w, d, top, block, extra); P.push(p);
        stops.push({ kind: 'static', cx: p.x0 + p.w / 2, cz: p.z0 + p.d / 2, hw: p.w / 2, hd: p.d / 2, top, floor: k, i });
      } else if (kind === 'blink') {
        const m = { kind: 'blink', x: x0 + w / 2, z: mzc(z0 + d / 2), w, d, top, color: rule.color || (th.id === 'neon' ? (i % 2 ? '#ff2e9a' : '#2fe8ff') : '#5be7ff'), period: rule.period ?? 4, on: rule.on ?? 2.8, phase: i * 1.1 };
        M.push(m); stops.push({ kind: 'blink', cx: m.x, cz: m.z, hw: w / 2, hd: d / 2, top, floor: k, i });
      } else if (kind === 'belt') { // esteira: carrega quem pisa nela; a direção alterna (x e z, para lá e para cá) entre as esteiras do andar
        const n2 = Math.floor(i / rule.every), alongX = n2 % 2 === 1, sgn = Math.floor(n2 / 2) % 2 === 0 ? 1 : -1;
        const m = { kind: 'belt', x: x0 + w / 2, z: mzc(z0 + d / 2), w, d, top, color: rule.color || '#5a6272', vx: alongX ? sgn * rule.speed : 0, vz: alongX ? 0 : sgn * rule.speed, phase: 0 };
        M.push(m); stops.push({ kind: 'belt', cx: m.x, cz: m.z, hw: w / 2, hd: d / 2, top, floor: k, i, vx: m.vx, vz: m.vz });
      } else {
        // desliza ao longo do caminho (em direção às pedras vizinhas da mesma fileira, onde há folga), nunca de lado para dentro da fileira ao lado
        const pv = line[i - 2] ?? line[i - 1], nx = line[i] ?? line[i - 1], axis = rule.axis ?? (Math.abs(nx[0] - pv[0]) >= Math.abs(nx[1] - pv[1]) ? 'x' : 'z');
        const m = { x: x0 + w / 2, z: mzc(z0 + d / 2), w, d, top, color: rule.color || '#9fb0c8', axis, amp: rule.amp ?? 0.8, speed: rule.speed ?? 0.9, phase: i * 0.9 };
        M.push(m); stops.push({ kind: 'move', cx: m.x, cz: m.z, hw: w / 2, hd: d / 2, top, floor: k, axis, amp: m.amp, i });
      }
    }
    if (th.lava) info.lava = true;
    floorInfo.push(info);
    junction(k + 1);
  }
  // poças de lava sob as pedras do Vulcão (só onde não atrapalha outra plataforma)
  floorInfo.forEach((fi) => {
    if (!fi.lava) return;
    stops.filter((q) => q.floor === fi.slot && q.kind !== 'junction').forEach((q) => {
      const r = { x0: Math.floor(q.cx - q.hw) - 1, z0: Math.floor(q.cz - q.hd) - 1, w: Math.ceil(q.hw * 2) + 2, d: Math.ceil(q.hd * 2) + 2, y: q.top - 3 };
      // só põe a poça onde NINGUÉM anda nem respira: nenhuma parada (de qualquer andar) pode ter pedra ou ar de pé (top-2 .. top+2) na altura da lava
      const clash = stops.some((q2) => q2 !== q && r.x0 - 0.5 < q2.cx + q2.hw + (q2.amp || 0) && r.x0 + r.w + 0.5 > q2.cx - q2.hw - (q2.amp || 0) && r.z0 - 0.5 < q2.cz + q2.hd + (q2.amp || 0) && r.z0 + r.d + 0.5 > q2.cz - q2.hd - (q2.amp || 0) && q2.top - 2 <= r.y && q2.top + 3 >= r.y - 1);
      if (!clash) lava.push(r);
    });
  });
  const cps = P.filter((p) => p.cp != null).map((p) => ({ cp: p.cp, stage: p.cp, x0: p.x0, x1: p.x0 + p.w, z0: p.z0, z1: p.z0 + p.d, top: p.top }));
  const f = P.find((p) => p.finish);
  return { P, M, lava, stops, floors: floorInfo, cps, finish: { x0: f.x0, x1: f.x0 + f.w, z0: f.z0, z1: f.z0 + f.d, top: f.top }, order: [...order] };
}

// ---------- pintura da torre (blocos): plataformas, lava, paredes e decoração de cada andar ----------
export function paintObby(w, order = DEFAULT_ORDER) {
  const L = obbyLayout(order), { base, H, floors: NF, half } = TOWER;
  // chão e paredes
  const hallTop = base - 1;
  for (let x = -half - 1; x <= half + 1; x++) for (let z = -half - 1; z <= half + 1; z++) { w.set(x, hallTop - 1, z, B.STONE_BRICK); w.set(x, hallTop - 2, z, B.STONE); }
  L.lava.forEach((l) => { for (let y = l.y - 1; y <= l.y; y++) w.fill(l.x0, y, l.z0, l.x0 + l.w - 1, y, l.z0 + l.d - 1, B.LAVA); });
  L.P.forEach((p) => { const thick = p.cp != null || p.finish ? 2 : 1; for (let k = 0; k < thick; k++) w.fill(p.x0, p.top - 1 - k, p.z0, p.x0 + p.w - 1, p.top - 1 - k, p.z0 + p.d - 1, k === 0 ? p.block : B.STONE); });
  for (let k = 0; k < NF; k++) {
    const th = OBBY_THEMES[order[k]], y0 = base + k * H, ring = (x, z) => Math.abs(x) === half + 1 || Math.abs(z) === half + 1;
    for (let y = y0 - 2; y < y0 + H - 2; y++) for (let x = -half - 1; x <= half + 1; x++) for (let z = -half - 1; z <= half + 1; z++) {
      if (!ring(x, z)) continue;
      const corner = Math.abs(x) === half + 1 && Math.abs(z) === half + 1, band = (y - (y0 - 2)) % H;
      const window = !corner && band >= 4 && band <= 7 && ((Math.abs(x) === half + 1 ? z : x) % 4 !== 0);
      w.set(x, y, z, corner ? th.trim : window && th.wall !== B.GLASS ? B.GLASS : band === 0 || band === H - 1 ? th.trim : th.wall);
    }
    // faixa de luz/tema na base de cada andar e luminárias nos cantos
    [[-half, -half], [half, -half], [-half, half], [half, half]].forEach(([x, z]) => { for (let y = 0; y < 3; y++) w.set(x, y0 + y, z, y === 2 ? th.lamp : th.trim); });
    // decoração por tema
    if (th.flora) for (let y = 1; y < H - 2; y += 3) for (const s2 of [-1, 1]) { w.set(s2 * (half + 1), y0 + y, 0, B.LEAVES); w.set(0, y0 + y, s2 * (half + 1), B.LEAVES); w.set(s2 * (half + 1), y0 + y, 5, B.LEAVES); w.set(5, y0 + y, s2 * (half + 1), B.LEAVES); }
    if (th.cactus) for (let y = 1; y < H - 2; y += 4) for (const s of [-1, 1]) { w.set(s * (half + 1), y0 + y, -4, B.LEAVES); w.set(s * (half + 1), y0 + y + 1, -4, B.LEAVES); w.set(-4, y0 + y, s * (half + 1), B.LEAVES); }
    if (th.id === 'gelo') for (let y = 2; y < H - 2; y += 2) for (let x = -half; x <= half; x += 6) { w.set(x, y0 + y, half + 1, B.ICE); w.set(x, y0 + y, -half - 1, B.ICE); }
    if (th.id === 'neon') for (let y = 3; y < H - 2; y += 3) for (let x = -half; x <= half; x++) { w.set(x, y0 + y, half + 1, B.LAMP); w.set(x, y0 + y, -half - 1, B.LAMP); }
    if (th.id === 'engrenagens') for (let y = 2; y < H - 2; y += 3) for (let x = -half; x <= half; x += 3) { w.set(x, y0 + y, half + 1, B.GOLD); w.set(-x, y0 + y, -half - 1, B.GOLD); }
    if (th.id === 'ceu') for (let y = 1; y < H - 2; y += 3) for (let x = -half + 1; x <= half - 1; x += 5) { w.set(x, y0 + y, half + 1, B.WOOL_WHITE); w.set(x + 1, y0 + y, half + 1, B.WOOL_WHITE); }
    if (th.id === 'vulcao') for (let y = 1; y < H - 2; y += 4) for (let x = -half; x <= half; x += 4) { w.set(x, y0 + y, half + 1, B.OBSIDIAN === 0 ? 0 : B.LAVA); w.set(x, y0 + y, -half - 1, B.LAVA); }
  }
  // pilares de luz nas plataformas de checkpoint
  L.cps.forEach((c) => { if (c.cp > 0) { w.set(c.x0, c.top, c.z0, B.LAMP); w.set(c.x1 - 1, c.top, c.z0, B.LAMP); w.set(c.x0, c.top, c.z1 - 1, B.LAMP); w.set(c.x1 - 1, c.top, c.z1 - 1, B.LAMP); } });
  return L;
}
