import * as THREE from 'three';
import { OB_PHASES } from '/shared/oneblock.js';
import { ITEMS, IT, HOTBAR, HUNGER, DAY, skyFactor, isNight, LightMap, itemName, isBlockItem, PLANT } from '/shared/survival.js';
import { iconOf } from './icons.js';
import { labelSprite } from './avatar.js';
import { sfx } from './sfx.js';

const esc = (s) => String(s).replace(/</g, '&lt;');
const phaseIdx = (name) => Math.max(0, OB_PHASES.findIndex((p) => p.name === name));
export const parseInv = (s) => (s ? s.split(',').map((e) => { const [id, n] = e.split(':').map(Number); return { id, n }; }) : []);
const NIGHT_SKY = { top: '#04060e', horizon: '#121a34', fog: '#0c1226' };
const mixHex = (a, b, t) => { const A = new THREE.Color(a), Bc = new THREE.Color(b); return A.lerp(Bc, t); };

// Cliente do One Block (sobrevivência): hotbar e inventário, vida e fome, mineração (barra e rachaduras), itens recebidos, pilhas no chão,
// dia e noite (céu, estrelas, escurecimento) e a luz por bloco (tochas). Os mobs, a bancada e a fornalha entram em módulos próprios.
export function createOneBlock(ctx) {
  const { G, $, toast, banner, burst, scene, camera, aim, raycast, heartIcon } = ctx;
  const S = { group: null, piles: new Map(), sky: null, skyOn: false, skyT: 0, stars: null, crack: null, crackTex: [], pending: [], lightT: 0, invOpen: false, lastSwing: 0, gotList: [], clock: 0 };
  G.obSel = 0; G.skyUniform = G.skyUniform || { value: 1 };

  function reset() {
    S.group = null; S.piles.clear(); S.crack = null; S.stars = null; S.pending = []; S.gotList = []; closeInv();
    $('obMine')?.classList.add('hidden'); $('obGot') && ($('obGot').innerHTML = '');
    if (S.skyOn) { S.skyOn = false; S.sky = null; G.skyUniform.value = 1; G.seaMat?.color.setScalar(1); G.paintSky(G.skyDefault.top, G.skyDefault.horizon, G.skyDefault.fog); } // sai do modo: tudo volta ao normal
  }

  // ---- cenário: estrelas, rachadura sobre o bloco que você quebra, pilhas de itens ----
  function crackTextures() {
    if (S.crackTex.length) return S.crackTex;
    let seed = 7; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const lines = Array.from({ length: 16 }, () => { let x = 4 + r() * 24, y = 4 + r() * 24; const pts = [[x, y]]; for (let i = 0; i < 4; i++) { x += (r() - 0.5) * 13; y += (r() - 0.5) * 13; pts.push([x, y]); } return pts; });
    for (let s = 0; s < 10; s++) { // cada estágio desenha mais rachaduras que o anterior
      const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); g.strokeStyle = 'rgba(8,8,8,0.92)'; g.lineWidth = 1.5; g.lineCap = 'round';
      lines.slice(0, 2 + s + Math.floor(s / 2)).forEach((pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); });
      const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; S.crackTex.push(t);
    }
    return S.crackTex;
  }
  function buildDecor(meta, group) {
    S.group = group;
    const n = 260, pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, e = Math.random() * 1.35 + 0.1, r = 220; pos[i * 3] = Math.cos(a) * Math.cos(e) * r; pos[i * 3 + 1] = Math.sin(e) * r; pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    S.stars = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#ffffff', size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false })); S.stars.renderOrder = -4; S.stars.frustumCulled = false; group.add(S.stars);
    const crack = new THREE.Mesh(new THREE.BoxGeometry(1.006, 1.006, 1.006), new THREE.MeshBasicMaterial({ map: crackTextures()[0], transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); crack.visible = false; crack.renderOrder = 6; group.add(crack); S.crack = crack;
  }

  // ---- mensagens do servidor ----
  function gotPopup(id, n) {
    const box = $('obGot'); if (!box) return; const d = document.createElement('div'); d.className = 'gotrow'; d.innerHTML = `<img src="${iconOf(id)}" alt=""><b>+${n}</b> ${esc(itemName(id))}`; box.appendChild(d);
    while (box.children.length > 5) box.firstChild.remove(); setTimeout(() => d.remove(), 2600);
  }
  function attach(room) {
    room.onMessage('got', (m) => { gotPopup(m.id, m.n); sfx.coin(); });
    room.onMessage('obBreak', (m) => { burst(m.x, m.y, m.z, '#ffffff', 10, 4, 3.5, 0.6); sfx.breakBlock(); });
    room.onMessage('obPhase', (m) => { banner(`Fase ${m.n}: ${m.name}`, 2800); sfx.event(); });
    room.onMessage('obDay', (m) => { banner(m.night ? '🌙 Anoiteceu' : '☀ Amanheceu', 2400); (m.night ? sfx.alarm : sfx.win)?.(); });
    room.onMessage('ate', () => sfx.heal?.());
    room.onMessage('died', () => { sfx.lose(); closeInv(); });
    room.onMessage('respawned', () => { G.obSel = 0; sfx.portal?.(); });
    room.onMessage('sleep', () => { const d = $('damage'); d.style.background = '#000'; d.style.opacity = 1; setTimeout(() => { d.style.opacity = 0; d.style.background = ''; }, 900); });
    room.state.piles.onAdd((pile, id) => addPile(pile, id)); room.state.piles.onRemove((pile, id) => { const e = S.piles.get(id); if (e) { e.obj.parent?.remove(e.obj); S.piles.delete(id); } });
  }
  function addPile(pile, id) {
    if (!S.group) return; const obj = new THREE.Group(), death = pile.kind === 'death';
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 0.4), new THREE.MeshBasicMaterial({ color: death ? '#7a4a2a' : '#caa24a' })); const lid = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.12, 0.44), new THREE.MeshBasicMaterial({ color: death ? '#5a3418' : '#e8c468' })); lid.position.y = 0.26; obj.add(bag, lid);
    if (death) { const l = labelSprite('Seus itens', { size: 0.34, color: '#ffd24a', depth: false }); l.position.y = 0.95; obj.add(l); const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.04, 6, 24), new THREE.MeshBasicMaterial({ color: '#ffd24a', transparent: true, opacity: 0.7 })); ring.rotation.x = Math.PI / 2; ring.position.y = -0.1; obj.add(ring); }
    S.group.add(obj); S.piles.set(id, { obj, pile });
  }

  // ---- mouse: esquerdo quebra (segurando), direito usa (coloca, planta, interage ou come) ----
  const selId = (me) => parseInv(me.inv)[G.obSel]?.id || 0;
  function act(button, room, me, blk) {
    const now = performance.now();
    if (button === 0) {
      if (blk) { room.send('break', { x: blk.x, y: blk.y, z: blk.z }); if (now - S.lastSwing > 280) { S.lastSwing = now; G.swingT = 0.2; G.myAvatar?.userData.attack(); } }
      return;
    }
    const msg = blk ? { x: blk.x, y: blk.y, z: blk.z, px: blk.x + blk.face[0], py: blk.y + blk.face[1], pz: blk.z + blk.face[2] } : {};
    room.send('use', msg); if (now - S.lastSwing > 280) { S.lastSwing = now; G.swingT = 0.15; }
  }
  const select = (room, i) => { G.obSel = Math.max(0, Math.min(HOTBAR - 1, i)); room.send('sel', { i: G.obSel }); sfx.click(); };
  function onKey(code, room) {
    if (/^Digit[1-9]$/.test(code)) { select(room, Number(code.slice(5)) - 1); return true; }
    if (code === 'KeyE' || code === 'KeyI') { toggleInv(room); return true; }
    return false;
  }
  const onWheel = (dy, room) => select(room, (G.obSel + (dy > 0 ? 1 : HOTBAR - 1)) % HOTBAR);

  // ---- inventário (E ou I): clicar num item o leva para o slot selecionado da hotbar ----
  function closeInv() { if (!S.invOpen) return; S.invOpen = false; G.shopOpen = false; $('obInv')?.classList.add('hidden'); }
  function toggleInv(room) { if (S.invOpen) { closeInv(); return; } S.invOpen = true; G.shopOpen = true; G.keys = {}; document.exitPointerLock?.(); renderInv(room); $('obInv').classList.remove('hidden'); }
  function renderInv(room) {
    const me = room.state.players.get(room.sessionId), el = $('obInv'); if (!me || !el) return; const list = parseInv(me.inv);
    el.innerHTML = `<div class="obtitle">Inventário <small>(clique para levar ao slot ${G.obSel + 1} da hotbar · E fecha)</small></div><div class="obgrid">${list.map((it, i) => `<div class="obitem ${i < HOTBAR ? 'hot' : ''}" data-id="${it.id}" title="${esc(itemName(it.id))}"><img src="${iconOf(it.id)}" alt=""><small>${it.n}</small></div>`).join('') || '<div class="obempty">Vazio. Quebre o bloco mágico!</div>'}</div>`;
    el.querySelectorAll('.obitem').forEach((d) => (d.onclick = () => { room.send('invMove', { id: Number(d.dataset.id), to: G.obSel }); setTimeout(() => renderInv(room), 140); sfx.click(); }));
  }

  // ---- dia e noite: céu, estrelas e escurecimento (o servidor manda a hora; a luz dos blocos vem do mapa de luz) ----
  function updateSky(dt, st) {
    const tod = st.tod, f = skyFactor(tod); G.skyUniform.value = f;
    if (S.stars) { S.stars.position.copy(camera.position); S.stars.material.opacity = Math.max(0, Math.min(1, (0.62 - f) / 0.3)); }
    S.skyT += dt; if (S.skyT < 0.1) return; S.skyT = 0; S.skyOn = true;
    const k = Math.max(0, Math.min(1, (f - 0.3) / 0.7)), D = G.skyDefault, dusk = Math.max(0, 1 - Math.abs(f - 0.62) / 0.3) * (k > 0.02 && k < 0.98 ? 1 : 0);
    const top = mixHex(NIGHT_SKY.top, D.top, k), hor = mixHex(NIGHT_SKY.horizon, D.horizon, k).lerp(new THREE.Color('#ff8a4a'), dusk * 0.5), fog = mixHex(NIGHT_SKY.fog, D.fog, k).lerp(new THREE.Color('#ff9a60'), dusk * 0.35);
    G.paintSky('#' + top.getHexString(), '#' + hor.getHexString(), '#' + fog.getHexString()); G.seaMat?.color.setScalar(0.16 + 0.84 * k); // o mar escurece junto
  }
  // ---- luz por bloco: recalcula quando um bloco muda e refaz só as partes do mapa perto da mudança ----
  function blockChanged(x, y, z) { S.pending.push(x, y, z); }
  function updateLight(dt) {
    S.lightT += dt; if (!S.pending.length || S.lightT < 0.12 || !G.world?.lightMap) return; S.lightT = 0;
    let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9; for (let i = 0; i < S.pending.length; i += 3) { x0 = Math.min(x0, S.pending[i]); x1 = Math.max(x1, S.pending[i]); y0 = Math.min(y0, S.pending[i + 1]); y1 = Math.max(y1, S.pending[i + 1]); z0 = Math.min(z0, S.pending[i + 2]); z1 = Math.max(z1, S.pending[i + 2]); }
    S.pending = []; G.world.lightMap.update(); G.cm?.markBox(x0 - 15, y0 - 15, z0 - 15, x1 + 15, y1 + 15, z1 + 15);
  }

  // ---- por quadro ----
  function update(dt, clock, room, me) {
    S.clock = clock; const st = room.state; updateSky(dt, st); updateLight(dt);
    // barra e rachadura de mineração (sobre o bloco que a mira acerca)
    const mineEl = $('obMine'), mining = me.mine > 0 && me.alive; if (mineEl) { mineEl.classList.toggle('hidden', !mining); if (mining) mineEl.firstElementChild.style.width = Math.min(100, me.mine * 100).toFixed(0) + '%'; }
    if (S.crack) { const { dir, eye } = aim(), b = raycast(G.world, eye, dir, 6); if (mining && b) { S.crack.visible = true; S.crack.position.set(b.x + 0.5, b.y + 0.5, b.z + 0.5); const t = crackTextures()[Math.min(9, Math.floor(me.mine * 10))]; if (S.crack.material.map !== t) { S.crack.material.map = t; S.crack.material.needsUpdate = true; } } else S.crack.visible = false; }
    S.piles.forEach((e) => { e.obj.position.set(e.pile.x, e.pile.y + 0.25 + Math.sin(clock * 3 + e.pile.x) * 0.06, e.pile.z); e.obj.rotation.y += dt * 1.2; });
    if (S.invOpen && Math.floor(clock * 4) % 4 === 0 && !S.invDirty) { S.invDirty = true; setTimeout(() => { S.invDirty = false; if (S.invOpen) renderInv(room); }, 10); }
  }

  // ---- interface ----
  function hud(room, me) {
    const st = room.state, idx = phaseIdx(st.info), ph = OB_PHASES[idx], hour = Math.floor((st.tod * 24 + 6) % 24), min = Math.floor((st.tod * 24 * 60) % 60), clk = `${isNight(st.tod) ? '🌙' : '☀'} ${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    if (!me.alive) return { txt: 'Você morreu', sub: 'Reaparecendo... seus itens ficaram no chão onde você morreu' };
    return { txt: `Fase ${idx + 1}/5: ${ph.name}`, sub: `${clk} · Quebras ${st.timer}${idx < 4 ? `/${ph.until}` : ''}${isNight(st.tod) ? ' · use tochas!' : ''}` };
  }
  function sidebar(room, me) {
    const st = room.state, idx = phaseIdx(st.info), ph = OB_PHASES[idx], lo = idx ? OB_PHASES[idx - 1].until : 0, n = st.timer, pct = idx >= 4 ? 100 : Math.min(100, ((n - lo) / (ph.until - lo)) * 100);
    const top = [...st.players.values()].sort((a, b) => b.score - a.score).slice(0, 5).map((q, i) => `<div class="bwrow stat">${i + 1}. ${esc(q.name)} <b>${q.score}</b></div>`).join('');
    return `<div class="bwhead">ONE BLOCK</div><div class="qrow"><span>${idx >= 4 ? 'Fase final' : 'Próxima fase'}</span><i><u style="width:${pct.toFixed(0)}%"></u></i><small>${n}${idx < 4 ? `/${ph.until}` : ''}</small></div>${top}`;
  }
  // vida, fome e hotbar (usa os mesmos elementos do Bedwars)
  function bars(room, me, setHtml) {
    const full = Math.floor(me.hp / 2), half = me.hp % 2 >= 1 ? 1 : 0; let h = '';
    for (let i = 0; i < 10; i++) h += `<img src="${heartIcon(i < full ? 'full' : i < full + half ? 'half' : 'empty')}" alt="">`;
    setHtml($('hearts'), 'hearts', h);
    const fd = Math.max(0, Math.min(HUNGER.max, me.food)); let f = ''; const ic = iconOf(IT.CHICKEN_COOKED);
    for (let i = 0; i < 10; i++) f += `<img class="food ${fd >= 2 * i + 2 ? '' : fd === 2 * i + 1 ? 'half' : 'empty'}" src="${ic}" alt="">`;
    setHtml($('res'), 'res', f);
    const list = parseInv(me.inv); let hb = '';
    for (let i = 0; i < HOTBAR; i++) { const it = list[i]; hb += `<div class="slot ${G.obSel === i ? 'sel' : ''}" title="${it ? esc(itemName(it.id)) : ''}"><b class="key">${i + 1}</b>${it ? `<img src="${iconOf(it.id)}" alt=""><small>${it.n}</small>` : ''}</div>`; }
    setHtml($('hotbar'), 'hotbar', hb);
  }
  const selName = (me) => { const id = selId(me); return id ? itemName(id) : ''; };

  return { reset, buildDecor, attach, update, hud, sidebar, bars, act, onKey, onWheel, closeUi: closeInv, blockChanged, select, selId, selName, S };
}
