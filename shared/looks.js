// Visual do personagem (customização). Compartilhado: o servidor só valida/sanitiza e repassa aos outros jogadores.
export const HAIR = ['Careca', 'Curto', 'Espetado', 'Longo', 'Moicano', 'Rabo de cavalo', 'Coque', 'Black power'];
export const FACES = ['Sorriso', 'Feliz', 'Piscadinha', 'Surpreso', 'Sério'];
export const TOPS = ['Camiseta', 'Listrada', 'Moletom', 'Camisa de time', 'Armadura', 'Macacão'];
export const BOTTOMS = ['Calça', 'Bermuda', 'Saia'];
// Acessórios por espaço. price 0 = liberado desde o início.
export const HEAD_ITEMS = [{ name: 'Nenhum', price: 0 }, { name: 'Boné', price: 0 }, { name: 'Fones', price: 90 }, { name: 'Coroa', price: 250 }, { name: 'Halo', price: 300 }, { name: 'Gorro', price: 40 }];
export const FACE_ITEMS = [{ name: 'Nenhum', price: 0 }, { name: 'Óculos', price: 0 }, { name: 'Óculos escuros', price: 60 }, { name: 'Máscara ninja', price: 80 }];
export const BACK_ITEMS = [{ name: 'Nenhum', price: 0 }, { name: 'Mochila', price: 40 }, { name: 'Capa', price: 150 }, { name: 'Asas', price: 350 }];

export const SKIN_TONES = ['#ffe0c2', '#f1c9a0', '#e0ac7e', '#c68c64', '#a8683f', '#7a4a2b', '#4f2f1b', '#ffe9b0', '#d9f0ff', '#b9ffc9'];
export const HAIR_COLORS = ['#1a1220', '#4a3020', '#8a5a2b', '#d9a441', '#f5e08a', '#c2402a', '#ff7ac8', '#a06bff', '#43a4ff', '#58d44b', '#e8eef7', '#ff9b21'];
export const CLOTH_COLORS = ['#ff4d5e', '#ff9b21', '#ffd23f', '#58d44b', '#2fbf9a', '#43a4ff', '#2f5fd6', '#a06bff', '#ff7ac8', '#ffffff', '#8a93aa', '#2a2f45', '#171326', '#8a5a2b'];
export const EYE_COLORS = ['#2a2f5a', '#2b7a3a', '#5a3515', '#2fb8d0', '#8a2fc2', '#171326', '#c26a10'];

const HEX = /^#[0-9a-fA-F]{6}$/;
const hex = (v, d) => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : d);
const int = (v, lo, hi, d) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };

export const DEFAULT_LOOK = { sk: '#f1c9a0', hs: 1, hc: '#4a3020', ey: '#2a2f5a', fc: 0, tp: 0, tc: '#43a4ff', t2: '#ffffff', bt: 0, bc: '#2f5fd6', sh: '#2a2f45', hd: 0, fa: 0, bk: 0 };

// Garante um visual válido (usado no servidor e no cliente; nunca confia no que veio de fora).
export function sanitizeLook(l) {
  const o = l && typeof l === 'object' ? l : {}, d = DEFAULT_LOOK;
  return {
    sk: hex(o.sk, d.sk), hs: int(o.hs, 0, HAIR.length - 1, d.hs), hc: hex(o.hc, d.hc), ey: hex(o.ey, d.ey), fc: int(o.fc, 0, FACES.length - 1, d.fc),
    tp: int(o.tp, 0, TOPS.length - 1, d.tp), tc: hex(o.tc, d.tc), t2: hex(o.t2, d.t2), bt: int(o.bt, 0, BOTTOMS.length - 1, d.bt), bc: hex(o.bc, d.bc), sh: hex(o.sh, d.sh),
    hd: int(o.hd, 0, HEAD_ITEMS.length - 1, 0), fa: int(o.fa, 0, FACE_ITEMS.length - 1, 0), bk: int(o.bk, 0, BACK_ITEMS.length - 1, 0),
  };
}
export function parseLook(s) { try { return sanitizeLook(JSON.parse(s)); } catch { return { ...DEFAULT_LOOK }; } }
export const lookKey = (l) => JSON.stringify(sanitizeLook(l));

// Estilos prontos (pontos de partida)
export const PRESETS = [
  { name: 'Clássico', look: { ...DEFAULT_LOOK } },
  { name: 'Aventureiro', look: { sk: '#c68c64', hs: 2, hc: '#1a1220', ey: '#2b7a3a', fc: 1, tp: 2, tc: '#58d44b', t2: '#2a2f45', bt: 0, bc: '#8a5a2b', sh: '#5a3515', hd: 1, fa: 0, bk: 1 } },
  { name: 'Ninja', look: { sk: '#f1c9a0', hs: 5, hc: '#171326', ey: '#171326', fc: 4, tp: 0, tc: '#2a2f45', t2: '#171326', bt: 0, bc: '#171326', sh: '#171326', hd: 0, fa: 3, bk: 0 } },
  { name: 'Chiclete', look: { sk: '#ffe0c2', hs: 3, hc: '#ff7ac8', ey: '#8a2fc2', fc: 1, tp: 1, tc: '#ff7ac8', t2: '#ffffff', bt: 2, bc: '#a06bff', sh: '#ffffff', hd: 0, fa: 0, bk: 0 } },
  { name: 'Craque', look: { sk: '#a8683f', hs: 1, hc: '#1a1220', ey: '#5a3515', fc: 0, tp: 3, tc: '#ffd23f', t2: '#2f5fd6', bt: 1, bc: '#2f5fd6', sh: '#ffffff', hd: 0, fa: 0, bk: 0 } },
  { name: 'Gelo', look: { sk: '#d9f0ff', hs: 4, hc: '#e8eef7', ey: '#2fb8d0', fc: 0, tp: 2, tc: '#8fd8ff', t2: '#ffffff', bt: 0, bc: '#43a4ff', sh: '#e8eef7', hd: 5, fa: 1, bk: 0 } },
  { name: 'Lava', look: { sk: '#e0ac7e', hs: 2, hc: '#c2402a', ey: '#c26a10', fc: 2, tp: 4, tc: '#3a2a30', t2: '#ff9b21', bt: 0, bc: '#3a2a30', sh: '#ff4d5e', hd: 0, fa: 0, bk: 2 } },
  { name: 'Mago', look: { sk: '#ffe0c2', hs: 3, hc: '#e8eef7', ey: '#8a2fc2', fc: 4, tp: 2, tc: '#5a2fb0', t2: '#ffd23f', bt: 2, bc: '#5a2fb0', sh: '#2a2f45', hd: 5, fa: 1, bk: 2 } },
  { name: 'Rockstar', look: { sk: '#f1c9a0', hs: 4, hc: '#ff4d5e', ey: '#171326', fc: 2, tp: 0, tc: '#171326', t2: '#ffffff', bt: 0, bc: '#2a2f45', sh: '#171326', hd: 2, fa: 2, bk: 0 } },
  { name: 'Realeza', look: { sk: '#e0ac7e', hs: 6, hc: '#d9a441', ey: '#2b7a3a', fc: 1, tp: 3, tc: '#a06bff', t2: '#ffd23f', bt: 0, bc: '#ffffff', sh: '#ffd23f', hd: 3, fa: 0, bk: 2 } },
  { name: 'Fantasma', look: { sk: '#ffffff', hs: 0, hc: '#e8eef7', ey: '#171326', fc: 3, tp: 0, tc: '#e8eef7', t2: '#ffffff', bt: 0, bc: '#cfd6e8', sh: '#e8eef7', hd: 4, fa: 0, bk: 3 } },
  { name: 'Neon', look: { sk: '#f1c9a0', hs: 7, hc: '#2fe8c0', ey: '#171326', fc: 2, tp: 5, tc: '#ff2e9a', t2: '#2fe8c0', bt: 0, bc: '#2a2f45', sh: '#ff2e9a', hd: 2, fa: 2, bk: 1 } },
].map((p) => ({ ...p, look: sanitizeLook(p.look) }));

// preço para equipar um item de acessório (0 = grátis)
export const itemPrice = (slot, idx) => (slot === 'hd' ? HEAD_ITEMS : slot === 'fa' ? FACE_ITEMS : BACK_ITEMS)[idx]?.price ?? 0;
