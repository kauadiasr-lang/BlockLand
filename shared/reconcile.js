// Reconciliação cliente x servidor tolerante a atraso.
//
// O servidor sempre informa a posição de alguns instantes atrás (latência + intervalo de envio). Comparar essa posição com a
// posição ATUAL do cliente faz parecer que há erro mesmo quando as duas simulações estão idênticas, e corrigir esse "erro"
// puxa o personagem para trás/para cima (era a "paradinha no ar" ao pular). Aqui guardamos o trajeto recente do cliente e
// medimos a distância da posição do servidor até esse trajeto: se ela cai sobre o caminho que o cliente já percorreu, estão
// em acordo; só o desvio real do caminho vira correção.

export function makeHistory(maxAge = 0.9) { return { maxAge, t: [], p: [] }; }
export function clearHistory(h) { h.t.length = 0; h.p.length = 0; }
export function record(h, now, x, y, z) {
  h.t.push(now); h.p.push([x, y, z]);
  while (h.t.length > 2 && now - h.t[0] > h.maxAge) { h.t.shift(); h.p.shift(); }
}

// Ponto do trajeto mais próximo de (sx,sy,sz). Devolve { dx, dy, dz, dist }: vetor do ponto do trajeto até o servidor.
export function deviation(h, sx, sy, sz) {
  const n = h.p.length; if (!n) return { dx: 0, dy: 0, dz: 0, dist: 0 };
  let best = Infinity, bx = 0, by = 0, bz = 0;
  for (let i = 0; i < n; i++) {
    const a = h.p[i], b = h.p[Math.min(n - 1, i + 1)];
    const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2], len2 = abx * abx + aby * aby + abz * abz;
    let u = len2 > 1e-12 ? ((sx - a[0]) * abx + (sy - a[1]) * aby + (sz - a[2]) * abz) / len2 : 0; u = Math.max(0, Math.min(1, u));
    const qx = a[0] + abx * u, qy = a[1] + aby * u, qz = a[2] + abz * u, d = (sx - qx) ** 2 + (sy - qy) ** 2 + (sz - qz) ** 2;
    if (d < best) { best = d; bx = qx; by = qy; bz = qz; }
  }
  return { dx: sx - bx, dy: sy - by, dz: sz - bz, dist: Math.sqrt(best) };
}

export const RECON = { tolerance: 0.3, idleTolerance: 0.15, snap: 2.5, pull: 0.1, pullIdle: 0.15 };

// Decide o que fazer. Devolve { snap:true } | { k, dx, dy, dz } (fração do desvio a aplicar) | null (em acordo).
export function decide(h, server, idle) {
  const e = deviation(h, server.x, server.y, server.z);
  if (e.dist > RECON.snap) return { snap: true };
  if (idle ? e.dist > RECON.idleTolerance : e.dist > RECON.tolerance) return { k: idle ? RECON.pullIdle : RECON.pull, dx: e.dx, dy: e.dy, dz: e.dz };
  return null;
}

// Aplica a correção sem empurrar o personagem para dentro de um bloco (isso faria a colisão jogá-lo para a borda do bloco: um
// "tranco"). Se a correção completa bater em algo, tenta só o plano horizontal; se ainda assim bater, não corrige agora.
// `overlaps(b)` diz se o corpo está dentro de um bloco. Devolve o quanto o corpo andou [dx,dy,dz] (para ajustar a interpolação).
export function applyCorrection(b, d, overlaps) {
  const x0 = b.x, y0 = b.y, z0 = b.z;
  b.x += d.dx * d.k; b.y += d.dy * d.k; b.z += d.dz * d.k;
  if (overlaps(b)) {
    b.x = x0; b.y = y0; b.z = z0; b.x += d.dx * d.k; b.z += d.dz * d.k;
    if (overlaps(b)) { b.x = x0; b.z = z0; return [0, 0, 0]; }
  }
  return [b.x - x0, b.y - y0, b.z - z0];
}
