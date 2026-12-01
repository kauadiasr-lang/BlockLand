import * as THREE from 'three';
import { OB_PHASES } from '/shared/oneblock.js';
import { RECIPES, SMELT, SMELT_TIME, IT, HOTBAR, HUNGER, skyFactor, isNight, itemName } from '/shared/survival.js';
import { iconOf } from './icons.js';
import { labelSprite } from './avatar.js';
import { sfx } from './sfx.js';
import { makeMob, MOB_BOX } from './mobmodels.js';
import { ST } from '/shared/mobs.js';
import { B } from '/shared/blocks.js';

const esc = (s) => String(s).replace(/</g, '&lt;');
const phaseIdx = (name) => Math.max(0, OB_PHASES.findIndex((p) => p.name === name));
export const parseInv = (s) => (s ? s.split(',').map((e) => { const [id, n] = e.split(':').map(Number); return { id, n }; }) : []);
const NIGHT_SKY = { top: '#04060e', horizon: '#121a34', fog: '#0c1226' };
const mixHex = (a, b, t) => { const A = new THREE.Color(a), Bc = new THREE.Color(b); return A.lerp(Bc, t); };

// Cliente do One Block (sobrevivência): hotbar e inventário, vida e fome, mineração (barra e rachaduras), itens recebidos, pilhas no chão,
// dia e noite (céu, estrelas, escurecimento) e a luz por bloco (tochas). Os mobs, a bancada e a fornalha entram em módulos próprios.
export function createOneBlock(ctx) {
  const { G, $, banner, burst, camera, aim, raycast, rayBox, heartIcon } = ctx;
  const S = { group: null, piles: new Map(), sky: null, skyOn: false, skyT: 0, stars: null, crack: null, crackTex: [], pending: [], lightT: 0, invOpen: false, lastSwing: 0, gotList: [], clock: 0, mobs: new Map(), dying: [] };
  G.obSel = 0; G.skyUniform = G.skyUniform || { value: 1 };

  function reset() {
    S.piles.forEach((e) => disposeTree(e.obj)); S.mobs.forEach((e) => e.mm.dispose()); S.dying.forEach((d) => d.e.mm.dispose());
    S.group = null; S.piles.clear(); S.mobs.clear(); S.dying = []; S.crack = null; S.stars = null; S.pending = []; S.gotList = []; closeInv();
    $('obMine')?.classList.add('hidden'); $('obGot') && ($('obGot').innerHTML = '');
    if (S.skyOn) { S.skyOn = false; S.sky = null; G.skyUniform.value = 1; G.seaMat?.color.setScalar(1); if (G.lights) { G.lights.amb.intensity = G.lights.ambBase; G.lights.dl.intensity = G.lights.dlBase; } G.paintSky(G.skyDefault.top, G.skyDefault.horizon, G.skyDefault.fog); } // sai do modo: tudo volta ao normal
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
    const box = $('obGot'); if (!box) return;
    const old = [...box.children].find((c) => c.dataset.id === String(id)); // mesmo item em sequência: soma na mesma linha em vez de empilhar várias
    if (old) { const tot = Number(old.dataset.n) + n; old.dataset.n = tot; old.querySelector('b').textContent = `+${tot}`; clearTimeout(old._t); old._t = setTimeout(() => old.remove(), 2400); return; }
    const d = document.createElement('div'); d.className = 'gotrow'; d.dataset.id = id; d.dataset.n = n; d.innerHTML = `<img src="${iconOf(id)}" alt=""><b>+${n}</b> ${esc(itemName(id))}`; box.appendChild(d);
    while (box.children.length > 4) box.firstChild.remove(); d._t = setTimeout(() => d.remove(), 2400);
  }
  function attach(room) {
    room.onMessage('got', (m) => { gotPopup(m.id, m.n); sfx.coin(); });
    room.onMessage('obBreak', (m) => { burst(m.x, m.y, m.z, '#ffffff', 10, 4, 3.5, 0.6); sfx.breakBlock(); });
    room.onMessage('obPhase', (m) => { banner(`Fase ${m.n}: ${m.name}`, 2800); sfx.event(); });
    room.onMessage('obDay', (m) => { banner(m.night ? '🌙 Anoiteceu' : '☀ Amanheceu', 2400); (m.night ? sfx.alarm : sfx.win)?.(); });
    room.onMessage('ate', () => sfx.heal?.());
    room.onMessage('ui', (m) => { if (m.kind === 'furnace') { S.furn = null; S.mode = 'furnace'; } else S.mode = 'craft'; openInv(room); });
    room.onMessage('furn', (m) => { const nOut = m.out ? Object.values(m.out).reduce((a, b) => a + b, 0) : 0; if (nOut > (S.furnOut || 0)) sfx.coin(); S.furnOut = nOut; const fsig = JSON.stringify(m); if (fsig === S.furnSig) return; S.furnSig = fsig; if (m.closed) { if (S.mode === 'furnace') { S.mode = ''; if (S.invOpen) renderInv(room); } return; } S.furn = m; if (S.invOpen) renderInv(room); });
    room.onMessage('crafted', () => { sfx.coin(); setTimeout(() => S.invOpen && renderInv(room), 120); });
    room.onMessage('died', () => { sfx.lose(); closeInv(); });
    room.onMessage('respawned', () => { G.obSel = 0; sfx.portal?.(); });
    room.onMessage('sleep', () => { const d = $('damage'); d.style.background = '#000'; d.style.opacity = 1; setTimeout(() => { d.style.opacity = 0; d.style.background = ''; }, 900); });
    room.state.mobs.onAdd((mob, id) => addMob(mob, id)); room.state.mobs.onRemove((mob, id) => removeMob(id));
    room.onMessage('mobHit', (m) => { const e = S.mobs.get(m.id); if (e) { burst(e.pos.x, e.pos.y + 0.9, e.pos.z, '#d83a3a', 8, 3.4, 3, 0.5); e.barT = 4; sfx.mob(e.mob.type, 'hit'); } sfx.hit(); });
    room.onMessage('mobDie', (m) => { burst(m.x, m.y + 0.6, m.z, '#dddddd', 16, 4.2, 3.5, 0.8); sfx.mob(m.type, 'die'); });
    room.onMessage('boom', (m) => { burst(m.x, m.y, m.z, '#ffb030', 40, 9, 7, 1.1); burst(m.x, m.y, m.z, '#4a4a4a', 30, 7, 6, 1.3); sfx.boom?.(); G.shakeT = 0.5; });
    room.state.piles.onAdd((pile, id) => addPile(pile, id)); room.state.piles.onRemove((pile, id) => { const e = S.piles.get(id); if (e) { e.obj.parent?.remove(e.obj); disposeTree(e.obj); S.piles.delete(id); } });
  }
  function addPile(pile, id) {
    if (!S.group) return; const obj = new THREE.Group(), death = pile.kind === 'death';
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 0.4), new THREE.MeshBasicMaterial({ color: death ? '#7a4a2a' : '#caa24a' })); const lid = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.12, 0.44), new THREE.MeshBasicMaterial({ color: death ? '#5a3418' : '#e8c468' })); lid.position.y = 0.26; obj.add(bag, lid);
    if (death) { const l = labelSprite('Seus itens', { size: 0.34, color: '#ffd24a', depth: false }); l.position.y = 0.95; obj.add(l); const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.04, 6, 24), new THREE.MeshBasicMaterial({ color: '#ffd24a', transparent: true, opacity: 0.7 })); ring.rotation.x = Math.PI / 2; ring.position.y = -0.1; obj.add(ring); }
    S.group.add(obj); S.piles.set(id, { obj, pile });
  }

  // libera GPU de um objeto que sai da cena (geometria, material e a textura do rótulo, se houver)
  function disposeTree(root) { root.traverse((o) => { if (!o.isSprite) o.geometry?.dispose(); (Array.isArray(o.material) ? o.material : o.material ? [o.material] : []).forEach((m) => { m.map?.dispose(); m.dispose(); }); }); }

  // ---- mobs ----
  const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
  function addMob(mob, id) {
    if (!S.group || S.mobs.has(id)) return; const mm = makeMob(mob.type); S.group.add(mm.group);
    const back = new THREE.Sprite(new THREE.SpriteMaterial({ color: '#1a1020', depthTest: false, transparent: true })), fill = new THREE.Sprite(new THREE.SpriteMaterial({ color: '#e8382e', depthTest: false, transparent: true }));
    back.scale.set(0.74, 0.1, 1); fill.center.set(0, 0.5); fill.scale.set(0.68, 0.06, 1); fill.position.x = -0.34; back.renderOrder = 30; fill.renderOrder = 31; const bar = new THREE.Group(); bar.add(back, fill); bar.position.y = mm.height + 0.3; bar.visible = false; mm.group.add(bar);
    S.mobs.set(id, { mob, mm, pos: new THREE.Vector3(mob.x, mob.y, mob.z), last: new THREE.Vector3(mob.x, mob.y, mob.z), ry: mob.ry, bar, fill, barT: 0, lastHp: mob.hp, max: mob.hp });
  }
  function removeMob(id) { const e = S.mobs.get(id); if (!e) return; S.mobs.delete(id); if (e.mob.hp > 0 && e.mob.sw >= 0.99) { e.mm.group.parent?.remove(e.mm.group); e.mm.dispose(); return; } S.dying.push({ e, t: 0 }); }
  function updateMobs(dt, clock) {
    S.mobs.forEach((e) => {
      const m = e.mob, k = 1 - Math.exp(-dt * 14); e.pos.x += (m.x - e.pos.x) * k; e.pos.y += (m.y - e.pos.y) * k; e.pos.z += (m.z - e.pos.z) * k;
      const sp = Math.hypot(e.pos.x - e.last.x, e.pos.z - e.last.z) / Math.max(dt, 1e-3), vy = (e.pos.y - e.last.y) / Math.max(dt, 1e-3); e.last.copy(e.pos); e.ry += angDiff(e.ry, m.ry) * Math.min(1, dt * 12);
      e.mm.group.position.copy(e.pos); e.mm.group.rotation.y = e.ry;
      const dxp = G.body.x - e.pos.x, dzp = G.body.z - e.pos.z, near = Math.hypot(dxp, dzp) < 7;
      e.mm.tick(dt, { moving: (m.st & ST.MOVING) !== 0, hurt: (m.st & ST.HURT) !== 0, burn: (m.st & ST.BURN) !== 0, eat: (m.st & ST.EAT) !== 0, sw: m.sw, speed: sp, air: vy < -1.2, look: near ? angDiff(e.ry, Math.atan2(-dxp, -dzp)) : 0, t: clock });
      const fz = (m.st & ST.FUSE) !== 0; if (fz && !e.fuzed) sfx.fuse?.(); e.fuzed = fz;
      if (m.hp !== e.lastHp) { e.lastHp = m.hp; e.barT = 4; } e.barT = Math.max(0, e.barT - dt); e.bar.visible = e.barT > 0 && m.hp < e.max; if (e.bar.visible) e.fill.scale.x = 0.68 * Math.max(0, m.hp / e.max);
    });
    S.dying = S.dying.filter((d) => { d.t += dt; const g = d.e.mm.group; g.rotation.z = Math.min(1.5, d.t * 4); g.position.y -= dt * 0.25; d.e.bar.visible = false; if (d.t > 0.55) { g.parent?.remove(g); d.e.mm.dispose(); return false; } return true; });
  }

  // ---- mouse: esquerdo quebra (segurando), direito usa (coloca, planta, interage ou come) ----
  const selId = (me) => parseInv(me.inv)[G.obSel]?.id || 0;
  function act(button, room, me, blk) {
    const now = performance.now();
    if (button === 0) {
      if (rayBox && S.mobs.size) { // mobs primeiro: se a mira acerta um bicho mais perto que o bloco, o clique é um ataque
        const { dir, eye } = aim(); let best = null; S.mobs.forEach((e, key) => { const [hw, h] = MOB_BOX[e.mob.type], t = rayBox(eye, dir, [e.pos.x - hw, e.pos.y, e.pos.z - hw], [e.pos.x + hw, e.pos.y + h, e.pos.z + hw], 4.3); if (t !== null && (!best || t < best.t)) best = { key, t }; });
        if (best && (!blk || best.t < blk.dist)) { room.send('hitMob', { id: best.key }); if (now - S.lastSwing > 280) { S.lastSwing = now; G.swingT = 0.22; G.myAvatar?.userData.attack(); sfx.swing(); } return; }
      }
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
  function closeInv(room) { if (!S.invOpen) return; document.body.classList.remove('obpanel'); S.invOpen = false; G.shopOpen = false; if (S.mode === 'furnace') G.room?.send('uiClose'); S.mode = ''; S.furn = null; $('obInv')?.classList.add('hidden'); }
  function openInv(room) { document.body.classList.add('obpanel'); S.invSig = null; S.invOpen = true; G.shopOpen = true; G.keys = {}; document.exitPointerLock?.(); renderInv(room); $('obInv').classList.remove('hidden'); }
  function toggleInv(room) { if (S.invOpen) { closeInv(); return; } S.mode = ''; openInv(room); }
  const nearTable = (me) => { const w = G.world; if (!w || !me) return false; const cx = Math.floor(me.x), cy = Math.floor(me.y), cz = Math.floor(me.z); for (let x = cx - 5; x <= cx + 5; x++) for (let y = cy - 3; y <= cy + 3; y++) for (let z = cz - 5; z <= cz + 5; z++) if (w.get(x, y, z) === B.CRAFTING) return true; return false; };
  const cell = (id, n, extra = '') => `<div class="obitem ${extra}" title="${esc(itemName(id))}"><img src="${iconOf(id)}" alt=""><small>${n}</small></div>`;
  const HAMMER = '<svg class="hammer" viewBox="0 0 12 12" width="13" height="13" aria-hidden="true"><path d="M1 1h7v3H6v1l-1 1v5H3V6L2 5V4H1z" fill="currentColor"/></svg>';
  const catOf = (r) => (/^(pickaxe|axe|shovel|sword|hoe)_/.test(r.id) ? 'Ferramentas' : ['planks', 'sticks', 'crafting', 'torch_coal', 'torch_charcoal'].includes(r.id) ? 'Básico' : r.id === 'bread' ? 'Comida' : 'Construção');
  function renderInv(room) {
    const me = room.state.players.get(room.sessionId), el = $('obInv'); if (!me || !el) return; const list = parseInv(me.inv), have = (id) => list.find((e) => e.id === id)?.n || 0, table = nearTable(me);
    const sec = (t, note = '') => `<div class="obsec"><span>${t}</span>${note ? `<small>${note}</small>` : ''}</div>`;
    let html = `<div class="obhead"><div class="obtitle">Inventário</div><div class="obhint" id="obHint">Clique num item para levá-lo ao slot ${G.obSel + 1} da barra · E fecha</div></div>`;
    html += `<div class="obgrid">${list.map((it, i) => `<div class="obitem ${i < HOTBAR ? 'hot' : ''}" data-id="${it.id}" data-hint="${esc(itemName(it.id))} ×${it.n}"><img src="${iconOf(it.id)}" alt=""><small>${it.n}</small></div>`).join('') || '<div class="obempty">Nada por aqui ainda. Quebre o bloco mágico.</div>'}</div>`;
    if (S.mode === 'furnace') {
      const f = S.furn, can = SMELT.filter((r) => have(r.in) > 0);
      html += sec('Fornalha', f ? `combustível ${f.fuel} · ${f.q.reduce((a, e) => a + e.n, 0)} na fila · ${SMELT_TIME}s cada` : '...');
      html += `<div class="obcraft">${can.map((r) => `<button class="obrec" data-smelt="${r.in}" data-hint="Fundir ${esc(itemName(r.in))} em ${esc(itemName(r.out))} (Shift = 16)">${cell(r.in, have(r.in))}<span>→</span>${cell(r.out, 1)}</button>`).join('') || '<div class="obempty">Nada para fundir: minério, areia, pedregulho, lenha, carne crua ou batata.</div>'}</div>`;
      const out = f ? Object.entries(f.out) : []; if (out.length) html += `<button class="obrec take" data-collect="1">Coletar: ${out.map(([id, n]) => `${esc(itemName(Number(id)))} ×${n}`).join(', ')}</button>`;
    }
    html += sec('Criar', table ? `${HAMMER} bancada por perto` : `receitas com ${HAMMER} pedem uma bancada a até 5 blocos`);
    const rec = RECIPES.map((r) => ({ r, ok: r.in.every(([it, k]) => have(it) >= k), locked: r.table && !table, cat: catOf(r) }));
    for (const cat of ['Básico', 'Construção', 'Comida', 'Ferramentas']) {
      const rows = rec.filter((x) => x.cat === cat).sort((a, b) => (b.ok && !b.locked) - (a.ok && !a.locked)); if (!rows.length) continue;
      html += `<div class="obcat">${cat}</div><div class="obcraft">${rows.map(({ r, ok, locked }) => `<button class="obrec ${ok && !locked ? 'ok' : 'no'}" data-craft="${r.id}" data-hint="${esc(itemName(r.out[0]))} ×${r.out[1]}: ${esc(r.in.map(([it, k]) => `${k} ${itemName(it)} (você tem ${have(it)})`).join(' + '))}${locked ? ' · precisa de bancada' : ''}">${r.in.map(([it, k]) => cell(it, k)).join('<span>+</span>')}<span>→</span>${cell(r.out[0], r.out[1], 'res')}${r.table ? `<i class="need">${HAMMER}</i>` : ''}</button>`).join('')}</div>`;
    }
    const keep = el.scrollTop; el.innerHTML = html; el.scrollTop = keep;
    const hint = $('obHint'), idle = hint.textContent; el.querySelectorAll('[data-hint]').forEach((d) => { d.onmouseenter = () => { hint.textContent = d.dataset.hint; hint.classList.add('on'); }; d.onmouseleave = () => { hint.textContent = idle; hint.classList.remove('on'); }; });
    el.querySelectorAll('.obgrid .obitem').forEach((d) => (d.onclick = () => { room.send('invMove', { id: Number(d.dataset.id), to: G.obSel }); setTimeout(() => renderInv(room), 140); sfx.click(); }));
    el.querySelectorAll('[data-craft]').forEach((d) => (d.onclick = (e) => { room.send('craft', { id: d.dataset.craft, n: e.shiftKey ? 8 : 1 }); sfx.click(); setTimeout(() => S.invOpen && renderInv(room), 180); }));
    el.querySelectorAll('[data-smelt]').forEach((d) => (d.onclick = (e) => { room.send('smelt', { id: Number(d.dataset.smelt), n: e.shiftKey ? 16 : 1 }); sfx.click(); }));
    el.querySelectorAll('[data-collect]').forEach((d) => (d.onclick = () => { room.send('collect'); sfx.coin(); }));
  }

  // ---- dia e noite: céu, estrelas e escurecimento (o servidor manda a hora; a luz dos blocos vem do mapa de luz) ----
  function updateSky(dt, st) {
    const tod = st.tod, f = skyFactor(tod); G.skyUniform.value = f;
    if (S.stars) { S.stars.position.copy(camera.position); S.stars.material.opacity = Math.max(0, Math.min(1, (0.62 - f) / 0.3)); }
    S.skyT += dt; if (S.skyT < 0.1) return; S.skyT = 0; S.skyOn = true;
    const k = Math.max(0, Math.min(1, (f - 0.3) / 0.7)), D = G.skyDefault, dusk = Math.max(0, 1 - Math.abs(f - 0.62) / 0.3) * (k > 0.02 && k < 0.98 ? 1 : 0);
    const top = mixHex(NIGHT_SKY.top, D.top, k), hor = mixHex(NIGHT_SKY.horizon, D.horizon, k).lerp(new THREE.Color('#ff8a4a'), dusk * 0.5), fog = mixHex(NIGHT_SKY.fog, D.fog, k).lerp(new THREE.Color('#ff9a60'), dusk * 0.35);
    G.paintSky('#' + top.getHexString(), '#' + hor.getHexString(), '#' + fog.getHexString()); G.seaMat?.color.setScalar(0.16 + 0.84 * k); // o mar escurece junto
    if (G.lights) { G.lights.amb.intensity = G.lights.ambBase * (0.28 + 0.72 * k); G.lights.dl.intensity = G.lights.dlBase * (0.12 + 0.88 * k); } // e os mobs, que usam a luz da cena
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
    updateMobs(dt, clock);
    S.piles.forEach((e) => { e.obj.position.set(e.pile.x, e.pile.y + 0.25 + Math.sin(clock * 3 + e.pile.x) * 0.06, e.pile.z); e.obj.rotation.y += dt * 1.2; });
    if (S.invOpen) { const sig = me.inv + '|' + me.sel + '|' + G.obSel; if (sig !== S.invSig) { S.invSig = sig; renderInv(room); } } // só redesenha quando o inventário muda (antes refazia várias vezes por segundo e engolia cliques)
  }

  // ---- interface ----
  function hud(room, me) {
    const st = room.state, idx = phaseIdx(st.info), ph = OB_PHASES[idx], hour = Math.floor((st.tod * 24 + 6) % 24), min = Math.floor((st.tod * 24 * 60) % 60), clk = `${isNight(st.tod) ? 'Noite' : 'Dia'} ${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    if (!me.alive) return { txt: 'Você morreu', sub: 'Reaparecendo... seus itens ficaram no chão onde você morreu' };
    let pileTxt = ''; { let best = null; room.state.piles.forEach((pl) => { if (pl.kind !== 'death') return; const d = Math.hypot(pl.x - me.x, pl.z - me.z); if (!best || d < best.d) best = { d, dx: pl.x - me.x, dz: pl.z - me.z, ttl: pl.ttl }; }); if (best && best.d > 3) { const dir = Math.abs(best.dx) > Math.abs(best.dz) * 2 ? (best.dx > 0 ? 'leste' : 'oeste') : Math.abs(best.dz) > Math.abs(best.dx) * 2 ? (best.dz > 0 ? 'sul' : 'norte') : `${best.dz > 0 ? 'sul' : 'norte'}-${best.dx > 0 ? 'leste' : 'oeste'}`; pileTxt = ` · itens caídos: ${Math.round(best.d)} m ao ${dir} (${Math.ceil(best.ttl / 60)} min)`; } }
    return { txt: `Fase ${idx + 1}/5: ${ph.name}`, sub: `${clk} · Quebras ${st.timer}${idx < 4 ? `/${ph.until}` : ''}${isNight(st.tod) ? ' · use tochas!' : ''}${pileTxt}` };
  }
  function sidebar(room, me) {
    const st = room.state, idx = phaseIdx(st.info), ph = OB_PHASES[idx], lo = idx ? OB_PHASES[idx - 1].until : 0, n = st.timer, pct = idx >= 4 ? 100 : Math.min(100, ((n - lo) / (ph.until - lo)) * 100);
    const top = [...st.players.values()].sort((a, b) => b.score - a.score).slice(0, 5).map((q, i) => `<div class="bwrow stat">${i + 1}. ${esc(q.name)} <b>${q.score}</b></div>`).join('');
    return `<div class="bwhead">ONE BLOCK</div><div class="qrow"><span>${idx >= 4 ? 'Fase final' : 'Próxima fase'}</span><i><u style="width:${pct.toFixed(0)}%"></u></i><small>${n}${idx < 4 ? `/${ph.until}` : ''}</small></div>${top}`;
  }
  // vida, fome e hotbar (usa os mesmos elementos do Bedwars)
  function showSelName(room, me) {
    const id = selId(me), el = $('obSelName'); if (!el || id === S.lastSel) return; S.lastSel = id;
    if (!id) { el.classList.remove('on'); return; } el.textContent = itemName(id); el.classList.add('on'); clearTimeout(S.selT); S.selT = setTimeout(() => el.classList.remove('on'), 1700);
  }
  function bars(room, me, setHtml) {
    showSelName(room, me);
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
