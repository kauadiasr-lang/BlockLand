// Ícones em pixel art desenhados no código (nada de emoji): matrizes de caracteres -> canvas -> dataURL.
const PAL = {
  k: '#171326', w: '#ffffff', r: '#ff4d5e', R: '#b81f3a', D: '#3a2a4a', d: '#2a2038', y: '#ffd23f', Y: '#d99a1f', o: '#ff9b21', O: '#c26a10',
  g: '#58d44b', G: '#2b8a2b', b: '#43a4ff', B: '#2268c9', c: '#8ff4ff', C: '#2fb8d0', s: '#d7dce8', S: '#8a93aa', n: '#9a6b35', N: '#5a3515',
  p: '#ff7ad6', P: '#c2409e', u: '#a06bff', U: '#5a2fb0', e: '#f4e8c8', E: '#bfae88', m: '#6a7090', M: '#454a68',
};
const ART = {
  heart: ['..kkk.kkk..', '.krrrkrrrk.', 'krwwrrrrrRk', 'krwrrrrrrRk', 'krrrrrrrrRk', '.krrrrrrRk.', '..krrrrRk..', '...krrRk...', '....kRk....', '.....k.....'],
  coin: ['...kkkk...', '..kyyyyk..', '.kywyyyYk.', 'kywyyoyyYk', 'kywyyoyyYk', 'kyyyyoyyYk', 'kyyyyoyyYk', '.kyyyyyYk.', '..kYYYYk..', '...kkkk...'],
  iron: ['..kkkkkkkk..', '.kwwwwwwwsk.', 'kwsssssssSSk', 'kssssssSSSSk', 'kSSSSSSSSSSk', '.kkkkkkkkkk.'],
  gem: ['..kkkkkkk..', '.kcwwcCCck.', 'kcwcccCCCCk', 'kkkkkkkkkkk', '.kcwccCCCk.', '..kcwcCCk..', '...kcwCk...', '....kCk....', '.....k.....'],
  wool: ['kkkkkkkkkk', 'kwwssswwsk', 'kwsswwsswk', 'kswwsssswk', 'kwwssswwsk', 'kwsswwsswk', 'kswwsssswk', 'kwwssswwsk', 'kwsswwsswk', 'kkkkkkkkkk'],
  sword0: ['..........kk', '.........knnk', '........knnNk', '.......knnNk.', '......knnNk..', '.....knnNk...', '..kk.knNk....', '..kNkknk.....', '...kNkk......', '..kNnk.......', '.kNnk........', '.kkk.........'],
  sword1: ['..........kk', '.........kssk', '........kssSk', '.......kssSk.', '......kssSk..', '.....kssSk...', '..kk.kssk....', '..kNkkSk.....', '...kNkk......', '..kNnk.......', '.kNnk........', '.kkk.........'],
  sword2: ['..........kk', '.........kwwk', '........kwsSk', '.......kwsSk.', '......kwsSk..', '.....kwsSk...', '..kk.kwsk....', '..kokksk.....', '...kokk......', '..kOnk.......', '.kNnk........', '.kkk.........'],
  sword3: ['..........kk', '.........kcck', '........kcwCk', '.......kcwCk.', '......kcwCk..', '.....kcwCk...', '..kk.kcwk....', '..kykkCk.....', '...kykk......', '..kYnk.......', '.kNnk........', '.kkk.........'],
  fist: ['..kkkkkk....', '.kssssssk...', 'kswssssssk..', 'ksskkkksk...', 'kssssssssk..', 'kssskkkssk..', '.ksssssssk..', '.kSsssssSk..', '..kSSSSSk...', '...kkkkk....'],
  shield0: ['kkkkkkkkkk', 'kSSSSSSSSk', 'kSddddddSk', 'kSdSSSSdSk', 'kSdSddSdSk', '.kSdSSdSk.', '.kSddddSk.', '..kSSSSk..', '...kSSk...', '....kk....'],
  shield1: ['kkkkkkkkkk', 'kswwwwwwsk', 'ksmmmmmmsk', 'ksmsssssmk', 'ksmsmmsmk.', '.ksmsssmk.', '.ksmmmmsk.', '..ksssmk..', '...kssk...', '....kk....'],
  shield2: ['kkkkkkkkkk', 'kwcccccCCk', 'kcCCCCCCCk', 'kcCwwwwCCk', 'kcCwccwCCk', '.kCwccwCk.', '.kCCwwCCk.', '..kCCCCk..', '...kCCk...', '....kk....'],
  bed: ['...kkkkkkkkkk.', '..kwwwwkrrrrrk.', '.kwwwwwkrrrrrRk', 'krrrrrrrrrrrrRk', 'krrrrrrrrrrrrRk', 'kRRRRRRRRRRRRRk', 'knNkkkkkkkkkNnk', 'knk.........knk', 'kk...........kk'],
  paw: ['..kk..kk....', '.kssk.kssk..', '.kssk.kssk..', '..kk.kk.kk..', 'kk..kssk.kk.', 'kssk.kk.kssk', '.kk.kssssk.k', '...kssssssk.', '..kssssssssk', '..kssssssssk', '...kssk.kssk', '....kk...kk.'],
  lock: ['...kkkkkk...', '..kSSSSSSk..', '..kS....Sk..', '..kS....Sk..', '.kkkkkkkkkk.', 'kyyyyyyyyyYk', 'kyyyykkyyyYk', 'kyyyykkyyyYk', 'kyyyyyyyyyYk', 'kYYYYYYYYYYk', '.kkkkkkkkkk.'],
  egg: ['...kkkk...', '..kwwwwk..', '.kwwwsssk.', '.kwsswwsk.', 'kwwwssswsk', 'kwswwwwsSk', 'kwwwwssSSk', 'kwwsswSSSk', '.kwwwSSSk.', '.kkSSSSkk..', '...kkkk...'],
  play: ['kk........', 'kwkk......', 'kwwwkk....', 'kwwwwwkk..', 'kwwwwwwwkk', 'kwwwwwwwkk', 'kwwwwwkk..', 'kwwwkk....', 'kwkk......', 'kk........'],
  modes: ['..kk....kk..', '.kssk..kssk.', 'kssSk..kSssk', 'ksSk.kk.kSsk', '.kk.kssk.kk.', '...kssSSk...', '..kssSSSSk..', '.kssSkkSSsk.', 'kssSk..kSssk', '.kkk....kkk.'],
  bag: ['....kkkk....', '...k....k...', '..k......k..', '.kkkkkkkkkk.', 'kyyyyyyyyyYk', 'kyyykkkyyyYk', 'kyyyyyyyyyYk', 'kyyyykyyyyYk', 'kyyyyyyyyyYk', 'kYYYYYYYYYYk', '.kkkkkkkkkk.'],
  gear: ['....kkkk....', '.kk.kssk.kk.', 'kssk.ssk.kssk'.slice(0, 12), '.kssssssssk.', '..kssSSssk..', 'kkssk..kssk.'.slice(0, 12), 'kssk....kssk', '.kssSSSSssk.', '.kk.kssk.kk.', '....kkkk....'],
  help: ['...kkkkkk...', '..kbbbbbbk..', '.kbbwwwwbbk.', '.kbwkkkkwbk.', '.kbbbbbkwbk.', '..kbbbkwbk..', '...kbkwbk...', '...kbbbbk...', '...kbwwbk...', '...kbbbbk...', '....kkkk....'],
  star: ['....kk....', '....kyk...', '...kyyyk..', 'kkkyyyyykk', 'kyyyyyyyYk', '.kyyyyyYk.', '..kyyYYk..', '..kyYkYk..', '.kyYk.kYk.', '.kkk..kkk.'],
  trophy: ['kkkkkkkkkkkk', 'kyyyyyyyyyYk', 'kyk.yyyy.kYk', '.kk.yyyy.kk.', '....kyyYk...', '.....kYk....', '....kkkkk...', '...kyyyYYk..', '...kkkkkkk..'],
};

// ícones desenhados por função (formas geométricas simples ficam mais limpas que matrizes à mão)
function mk(w, h, fn) { const rows = []; for (let y = 0; y < h; y++) { let r = ''; for (let x = 0; x < w; x++) r += fn(x, y) || '.'; rows.push(r); } return rows; }
function outlined(w, h, inside, fill) { return mk(w, h, (x, y) => { if (!inside(x, y)) return ''; const edge = !inside(x + 1, y) || !inside(x - 1, y) || !inside(x, y - 1) || !inside(x, y + 1); return edge ? 'k' : fill(x, y); }); }
{
  const tri = (y) => Math.min(y, 13 - y) * 1.5 + 0.5;
  ART.play = outlined(13, 14, (x, y) => y >= 0 && y <= 13 && x >= 0 && x <= tri(y), (x, y) => (x < 3 || y < 2 ? 'w' : 'y'));
  const gearIn = (x, y) => { const dx = x - 7.5, dy = y - 7.5, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx); const tooth = Math.floor(((a + Math.PI) / (Math.PI * 2)) * 16) % 2 === 0; return r >= 2.6 && r <= (tooth ? 7.4 : 5.6); };
  ART.gear = outlined(16, 16, gearIn, (x, y) => (x + y < 14 ? 's' : 'S'));
  const tile = (x0, y0, x, y) => x >= x0 && x < x0 + 6 && y >= y0 && y < y0 + 6;
  ART.fist = outlined(12, 12, (x, y) => x >= 1 && x <= 10 && y >= 1 && y <= 10 && !((x === 1 || x === 10) && (y === 1 || y === 10)), (x, y) => (y <= 4 && x % 3 === 1 && x > 1 && x < 10 ? 'S' : y > 7 && x < 4 ? 'w' : 's'));
  const tiles = [[1, 1, 'r', 'R'], [8, 1, 'b', 'B'], [1, 8, 'g', 'G'], [8, 8, 'y', 'Y']];
  ART.modes = mk(15, 15, (x, y) => { for (const [x0, y0, c, d] of tiles) { if (!tile(x0, y0, x, y)) continue; const edge = x === x0 || x === x0 + 5 || y === y0 || y === y0 + 5; return edge ? 'k' : (x < x0 + 3 && y < y0 + 3 ? c : d); } return ''; });
}
ART.heartHalf = ART.heart.map((row) => row.split('').map((c, x) => (x >= 6 && 'rwR'.includes(c) ? (c === 'R' ? 'd' : 'D') : c)).join(''));
ART.heartEmpty = ART.heart.map((row) => row.replace(/[rwR]/g, (c) => (c === 'R' ? 'd' : 'D')));
ART.apple = ['....kg.....', '...kgGk....', '..kk.kkkk..', '.krrrkrrrk.', 'krwrrrrrrRk', 'krwrrrrrrRk', 'krrrrrrrrRk', 'krrrrrrrRRk', '.krrrrrRRk.', '..kkkkkk...'].map((r) => r.replace(/[rwRgG]/g, (c) => ({ r: 'y', w: 'w', R: 'Y', g: 'g', G: 'G' }[c])));
ART.tnt = ['..kkkkkkkk..', '.kRrrrrrrRk.', 'kRrrrrrrrrRk', 'kRrrrrrrrrRk', 'kwwwwwwwwwwk', 'kwkkwkkwkkwk', 'kwwwwwwwwwwk', 'kRrrrrrrrrRk', 'kRrrrrrrrrRk', '.kkkkkkkkkk.'];
const cache = new Map();
export function icon(name, over = {}, scale = 4) {
  const key = name + JSON.stringify(over) + scale;
  if (cache.has(key)) return cache.get(key);
  const rows = ART[name]; if (!rows) return '';
  const W = Math.max(...rows.map((r) => r.length)), H = rows.length;
  const pal = { ...PAL, ...over };
  const cv = document.createElement('canvas'); cv.width = W * scale; cv.height = H * scale; const g = cv.getContext('2d');
  rows.forEach((row, y) => { for (let x = 0; x < W; x++) { const ch = row[x] || '.'; const col = pal[ch]; if (ch !== '.' && col) { g.fillStyle = col; g.fillRect(x * scale, y * scale, scale, scale); } } });
  const url = cv.toDataURL('image/png'); cache.set(key, url); return url;
}
// versões coloridas
export const woolIcon = (hex) => icon('wool', { w: lighten(hex, 1.25), s: hex }, 4);
export function lighten(hex, k) { const n = parseInt(hex.slice(1), 16); const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.min(255, Math.round(v * k))); return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join(''); }
export const heartIcon = (state) => icon(state === 'full' ? 'heart' : state === 'half' ? 'heartHalf' : 'heartEmpty');
export const goldIcon = () => icon('iron', { w: '#fff6b0', s: '#ffd23f', S: '#d99a1f' });
export const ic = (name, cls = '', over) => `<img class="ic ${cls}" src="${icon(name, over)}" alt="">`;
export const icUrl = icon;
// troca <img data-ic="nome"> por pixel art (menu estático)
export function hydrateIcons(root = document) { root.querySelectorAll('img[data-ic]').forEach((i) => { i.src = icon(i.dataset.ic); i.classList.add('ic'); }); }
