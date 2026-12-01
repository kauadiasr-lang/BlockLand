// Controles de toque (celular/tablet): joystick à esquerda, arrastar para olhar, botões à direita e toque na hotbar.
// Só entra em ação em dispositivos com tela de toque; no computador nada muda.
export function initTouch({ G, act, openMenu, S }) {
  const coarse = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  G.touch = coarse; G.joy = { x: 0, y: 0 };
  if (!coarse) return;
  document.body.classList.add('touch');
  const root = document.createElement('div'); root.id = 'touch'; root.className = 'hidden';
  root.innerHTML = `<div id="joyBase"><div id="joyThumb"></div></div>
    <button class="tb" id="tbMenu">☰</button>
    <button class="tb big" id="tbJump">PULAR</button><button class="tb big" id="tbAct">ATACAR</button><button class="tb" id="tbPlace">COLOCAR</button><button class="tb" id="tbE">AÇÃO</button>
    <button class="tb sm" id="tbEmote">EMOTE</button><button class="tb sm sp" id="tbQ">SOLTAR</button><button class="tb sm sp" id="tbP">PETS</button><button class="tb sm sp" id="tbB">BASE</button><button class="tb sm" id="tbCam">CÂMERA</button><button class="tb sm" id="tbR">VOLTAR</button>`;
  document.body.append(root);
  const rot = document.createElement('div'); rot.id = 'rotate'; rot.innerHTML = '<b>Gire o celular</b><span>O jogo funciona melhor na horizontal</span>'; document.body.append(rot);
  const $ = (id) => root.querySelector('#' + id);
  const press = (code) => { dispatchEvent(new KeyboardEvent('keydown', { code, key: code })); dispatchEvent(new KeyboardEvent('keyup', { code, key: code })); };
  const hold = (el, on, off) => { const d = (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add('on'); on(); }, u = (e) => { e.preventDefault(); el.classList.remove('on'); off?.(); }; el.addEventListener('touchstart', d, { passive: false }); el.addEventListener('touchend', u, { passive: false }); el.addEventListener('touchcancel', u, { passive: false }); };
  // botões
  hold($('tbJump'), () => { G.keys.Space = true; G.jc++; }, () => { G.keys.Space = false; });
  hold($('tbAct'), () => { G.mouse[0] = true; act(0, true); }, () => { G.mouse[0] = false; });
  hold($('tbPlace'), () => { G.mouse[2] = true; act(2, true); }, () => { G.mouse[2] = false; });
  hold($('tbE'), () => { press('KeyE'); G.keys.KeyE = true; }, () => { G.keys.KeyE = false; });
  hold($('tbQ'), () => press('KeyQ')); hold($('tbP'), () => press('KeyP')); hold($('tbB'), () => press('KeyB')); hold($('tbCam'), () => press('KeyV')); hold($('tbR'), () => press('KeyR'));
  let em = 0; hold($('tbEmote'), () => { press('Digit' + ((em++ % 4) + 1)); });
  hold($('tbMenu'), () => openMenu());
  // joystick + olhar
  const base = $('joyBase'), thumb = $('joyThumb'); let joyId = null, joyC = null, lookId = null, lookLast = null;
  const R = 56;
  const inButton = (t) => t.target?.closest?.('.tb, #hotbar, #shop, #petsPanel, #obInv');
  addEventListener('touchstart', (e) => {
    if (!G.inGame) return;
    for (const t of e.changedTouches) {
      if (inButton(t)) continue;
      if (t.clientX < innerWidth * 0.4 && joyId === null) { joyId = t.identifier; joyC = [t.clientX, t.clientY]; base.style.left = joyC[0] - 70 + 'px'; base.style.top = joyC[1] - 70 + 'px'; base.classList.add('active'); thumb.style.transform = 'translate(0,0)'; }
      else if (t.clientX >= innerWidth * 0.4 && lookId === null) { lookId = t.identifier; lookLast = [t.clientX, t.clientY]; }
    }
  }, { passive: true });
  addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyId) { let dx = t.clientX - joyC[0], dy = t.clientY - joyC[1]; const l = Math.hypot(dx, dy); if (l > R) { dx = (dx / l) * R; dy = (dy / l) * R; } thumb.style.transform = `translate(${dx}px,${dy}px)`; G.joy = { x: dx / R, y: -dy / R }; }
      else if (t.identifier === lookId) { const k = 0.0045 * (S.sens / 5); G.yaw -= (t.clientX - lookLast[0]) * k; G.pitch = Math.min(1.5, Math.max(-1.5, G.pitch - (t.clientY - lookLast[1]) * k)); lookLast = [t.clientX, t.clientY]; }
    }
    if (G.inGame && (joyId !== null || lookId !== null)) e.preventDefault();
  }, { passive: false });
  const end = (e) => { for (const t of e.changedTouches) { if (t.identifier === joyId) { joyId = null; G.joy = { x: 0, y: 0 }; base.classList.remove('active'); } if (t.identifier === lookId) lookId = null; } };
  addEventListener('touchend', end); addEventListener('touchcancel', end);
  // hotbar por toque
  document.getElementById('hotbar')?.addEventListener('touchstart', (e) => { const sl = e.target.closest('.slot'); if (!sl) return; const i = [...sl.parentElement.children].indexOf(sl); if (G.levelId === 'oneblock') { G.obSelect?.(i); e.preventDefault(); return; } if (i >= 0 && i < 5 && !sl.classList.contains('armor')) { G.slot = i; e.preventDefault(); } }, { passive: false });
  // mostra os controles só durante o jogo; botões de pets só no Steal a Pet; ocultar ATACAR/COLOCAR onde não servem
  setInterval(() => {
    const on = G.inGame && document.getElementById('menu').classList.contains('hidden');
    root.classList.toggle('hidden', !on);
    document.body.classList.toggle('playing', !!G.inGame);
    const lv = G.levelId; root.classList.toggle('lv-sp', lv === 'stealpet');
    $('tbR').style.display = lv === 'obby' ? '' : 'none';
    $('tbPlace').style.display = lv === 'bedwars' || lv === 'skywars' || lv === 'oneblock' ? '' : 'none';
    $('tbAct').textContent = lv === 'oneblock' ? 'QUEBRAR' : lv === 'murder' ? 'USAR' : lv === 'stealpet' ? 'TACO' : 'ATACAR';
    $('tbE').style.display = lv === 'hub' || lv === 'obby' || lv === 'murder' ? 'none' : ''; $('tbE').textContent = lv === 'oneblock' ? 'ITENS' : 'AÇÃO'; // no One Block o botão abre o inventário
  }, 250);
}
