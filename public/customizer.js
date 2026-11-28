import * as THREE from 'three';
import { makeAvatar } from './avatar.js';
import { avatarIcon } from './dioramas.js';
import { icon, ic } from './ui-icons.js';
import { HAIR, FACES, TOPS, BOTTOMS, HEAD_ITEMS, FACE_ITEMS, BACK_ITEMS, SKIN_TONES, HAIR_COLORS, CLOTH_COLORS, EYE_COLORS, PRESETS, sanitizeLook, DEFAULT_LOOK, itemPrice } from '/shared/looks.js';

// Editor de personagem: prévia 3D ao vivo + abas com miniaturas 3D, paletas e seletor de cor livre.
export function createCustomizer(ctx) {
  const { $, toast } = ctx;
  let look = sanitizeLook(ctx.getLook()), tab = 'corpo', av = null, spin = 0.6, drag = null, running = false, renderer = null, scene = null, cam = null, last = performance.now();
  const TABS = [['corpo', 'Corpo e cabelo'], ['rosto', 'Rosto'], ['roupa', 'Roupa'], ['extras', 'Extras']];

  const owned = () => ctx.getOwned();
  const isOwned = (slot, idx) => itemPrice(slot, idx) === 0 || owned().has(slot + idx);
  function set(patch) { look = sanitizeLook({ ...look, ...patch }); ctx.setLook(look); rebuildAvatar(); renderOpts(); }
  function buy(slot, idx, apply) {
    if (isOwned(slot, idx)) return apply();
    const price = itemPrice(slot, idx);
    if (ctx.getCoins() < price) { toast(`Faltam moedas: custa ${price}`, 2200); return; }
    ctx.setCoins(ctx.getCoins() - price); owned().add(slot + idx); ctx.saveProfile(); toast('Item desbloqueado!', 1800); apply();
  }

  // ---------- prévia 3D ----------
  function init() {
    if (renderer) return;
    const cv = $('lookCanvas');
    renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }); renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    scene = new THREE.Scene(); scene.add(new THREE.AmbientLight(0xffffff, 1.6)); const d = new THREE.DirectionalLight(0xffffff, 2.2); d.position.set(2, 4, 3); scene.add(d);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.0, 0.12, 36), new THREE.MeshLambertMaterial({ color: 0x38427a })); base.position.y = -0.06; scene.add(base);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.04, 8, 40), new THREE.MeshBasicMaterial({ color: 0xff9b21 })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.01; scene.add(ring);
    cam = new THREE.PerspectiveCamera(32, 1, 0.1, 50); cam.position.set(0, 1.3, 6.4); cam.lookAt(0, 1.02, 0);
    cv.addEventListener('pointerdown', (e) => { drag = e.clientX; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', (e) => { if (drag !== null) { spin += (e.clientX - drag) * 0.012; drag = e.clientX; } });
    cv.addEventListener('pointerup', () => (drag = null));
    rebuildAvatar();
  }
  function rebuildAvatar() { if (!scene) return; if (av) scene.remove(av); av = makeAvatar({ name: '', look }); av.rotation.y = spin; scene.add(av); }
  function loop(now) {
    if (!running) return; requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    const cv = $('lookCanvas'), w = cv.clientWidth, h = cv.clientHeight;
    if (w && (cv.width !== Math.round(w * renderer.getPixelRatio()) || cv.height !== Math.round(h * renderer.getPixelRatio()))) { renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
    if (drag === null) spin += dt * 0.7;
    av.rotation.y = spin; av.userData.animate(dt, 0, true, 0); av.position.y = Math.sin(now / 600) * 0.012;
    renderer.render(scene, cam);
  }
  function start() { init(); if (!running) { running = true; last = performance.now(); requestAnimationFrame(loop); } renderTabs(); renderPresets(); renderOpts(); }
  function stop() { running = false; }

  // ---------- controles ----------
  function renderTabs() {
    const el = $('lookTabs'); el.innerHTML = '';
    TABS.forEach(([id, label]) => { const b = document.createElement('button'); b.className = 'ltab' + (id === tab ? ' on' : ''); b.textContent = label; b.onclick = () => { tab = id; renderTabs(); renderOpts(); }; el.append(b); });
  }
  function renderPresets() {
    const el = $('lookPresets'); el.innerHTML = '';
    PRESETS.forEach((p) => {
      const b = document.createElement('button'); b.className = 'preset'; b.title = p.name; b.innerHTML = `<img src="${avatarIcon(p.look, 70, 'full', 0.4)}" alt=""><span>${p.name}</span>`;
      b.onclick = () => { const l = { ...p.look }; let lost = false; [['hd', 'hd'], ['fa', 'fa'], ['bk', 'bk']].forEach(([k, slot]) => { if (!isOwned(slot, l[k])) { l[k] = 0; lost = true; } }); look = sanitizeLook(l); ctx.setLook(look); rebuildAvatar(); renderOpts(); if (lost) toast('Itens premium do estilo precisam ser comprados em Extras', 2600); };
      el.append(b);
    });
  }
  const section = (title) => { const h = document.createElement('div'); h.className = 'osec'; h.textContent = title; return h; };
  function colors(title, palette, key) {
    const wrap = document.createElement('div'); wrap.append(section(title));
    const row = document.createElement('div'); row.className = 'swatches';
    palette.forEach((c) => { const s = document.createElement('button'); s.className = 'sw' + (look[key] === c ? ' on' : ''); s.style.background = c; s.title = c; s.onclick = () => set({ [key]: c }); row.append(s); });
    const custom = document.createElement('label'); custom.className = 'sw custom' + (palette.includes(look[key]) ? '' : ' on'); custom.title = 'Cor personalizada'; custom.style.background = palette.includes(look[key]) ? '' : look[key];
    const inp = document.createElement('input'); inp.type = 'color'; inp.value = look[key]; inp.oninput = (e) => set({ [key]: e.target.value }); custom.append(inp); row.append(custom);
    wrap.append(row); return wrap;
  }
  function grid(title, names, key, focus, slot = null) {
    const wrap = document.createElement('div'); wrap.append(section(title));
    const g = document.createElement('div'); g.className = 'ogrid';
    names.forEach((n, i) => {
      const name = typeof n === 'string' ? n : n.name, price = slot ? itemPrice(slot, i) : 0, have = !slot || isOwned(slot, i);
      const b = document.createElement('button'); b.className = 'opt' + (look[key] === i ? ' on' : '') + (have ? '' : ' locked');
      b.innerHTML = `<img alt=""><span>${name}</span>${have ? '' : `<em>${ic('coin')}${price}</em>`}`;
      const img = b.querySelector('img'); img.dataset.i = i; img.dataset.key = key; img.dataset.focus = focus; pending.push([img, { ...look, [key]: i }, focus]);
      b.onclick = () => (slot ? buy(slot, i, () => set({ [key]: i })) : set({ [key]: i }));
      g.append(b);
    });
    wrap.append(g); return wrap;
  }
  let pending = [];
  function fillThumbs() { // miniaturas 3D geradas aos poucos para não travar a interface
    const list = pending; pending = []; let i = 0;
    const step = () => { const t0 = performance.now(); while (i < list.length && performance.now() - t0 < 14) { const [img, lk, focus] = list[i++]; if (img.isConnected) img.src = avatarIcon(lk, 88, focus, 0.35); } if (i < list.length) setTimeout(step, 0); };
    step();
  }
  function renderOpts() {
    const el = $('lookOpts'); el.innerHTML = ''; pending = [];
    if (tab === 'corpo') { el.append(colors('Tom de pele', SKIN_TONES, 'sk'), grid('Estilo do cabelo', HAIR, 'hs', 'head'), colors('Cor do cabelo', HAIR_COLORS, 'hc')); }
    else if (tab === 'rosto') { el.append(grid('Expressão', FACES, 'fc', 'head'), colors('Cor dos olhos', EYE_COLORS, 'ey'), grid('Óculos e máscaras', FACE_ITEMS, 'fa', 'head', 'fa')); }
    else if (tab === 'roupa') { el.append(grid('Parte de cima', TOPS, 'tp', 'torso'), colors('Cor principal', CLOTH_COLORS, 'tc'), colors('Cor secundária', CLOTH_COLORS, 't2'), grid('Parte de baixo', BOTTOMS, 'bt', 'legs'), colors('Cor da parte de baixo', CLOTH_COLORS, 'bc'), colors('Cor dos sapatos', CLOTH_COLORS, 'sh')); }
    else { el.append(grid('Cabeça', HEAD_ITEMS, 'hd', 'head', 'hd'), grid('Costas', BACK_ITEMS, 'bk', 'back', 'bk')); }
    fillThumbs();
  }
  function randomize() {
    const pick = (a) => a[Math.floor(Math.random() * a.length)], free = (slot, arr) => { const ok = arr.map((_, i) => i).filter((i) => isOwned(slot, i)); return pick(ok); };
    look = sanitizeLook({ sk: pick(SKIN_TONES), hs: Math.floor(Math.random() * HAIR.length), hc: pick(HAIR_COLORS), ey: pick(EYE_COLORS), fc: Math.floor(Math.random() * FACES.length), tp: Math.floor(Math.random() * TOPS.length), tc: pick(CLOTH_COLORS), t2: pick(CLOTH_COLORS), bt: Math.floor(Math.random() * BOTTOMS.length), bc: pick(CLOTH_COLORS), sh: pick(CLOTH_COLORS), hd: free('hd', HEAD_ITEMS), fa: free('fa', FACE_ITEMS), bk: free('bk', BACK_ITEMS) });
    ctx.setLook(look); rebuildAvatar(); renderOpts();
  }
  $('lookRandom').onclick = randomize;
  $('lookReset').onclick = () => { look = { ...DEFAULT_LOOK }; ctx.setLook(look); rebuildAvatar(); renderOpts(); };
  return { start, stop, refresh: () => { look = sanitizeLook(ctx.getLook()); if (scene) { rebuildAvatar(); renderOpts(); } } };
}
