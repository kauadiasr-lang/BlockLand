// Conta de administrador e editor de mapas (cliente).
// - Página "Admin" do menu: criar a conta (uma vez, com o código do log do servidor), entrar, sair, exportar/importar edições.
// - Dentro do jogo, com a conta aberta: F2 liga o modo editor (voo + paleta com TODOS os blocos + pincel).
// Toda a autorização é feita no servidor; este arquivo só envia o pedido. A senha nunca é guardada no navegador:
// só o token de sessão (sessionStorage, some ao fechar a aba).
import { BLOCKS } from '/shared/blocks.js';
import { TEX_NAMES, TILE, GRID } from './textures.js';

export function initAdmin({ G, $, toast, aim, raycast, atlas, lock }) {
  const A = { token: '', ok: false, editor: false, palette: false, sel: 3, r: 0, last: 0 };
  try { A.token = sessionStorage.getItem('adm') || ''; } catch { /* sem armazenamento */ }
  G.admin = A; G.editor = false;
  const setToken = (t) => { A.token = t || ''; try { if (t) sessionStorage.setItem('adm', t); else sessionStorage.removeItem('adm'); } catch { /* ok */ } };
  const api = async (path, opts = {}) => {
    const headers = { 'Content-Type': 'application/json' }; if (A.token) headers.Authorization = 'Bearer ' + A.token;
    const res = await fetch('/api/admin/' + path, { ...opts, headers });
    let data = null; try { data = await res.json(); } catch { /* sem corpo */ }
    return { ok: res.ok, status: res.status, data };
  };

  // O botão "Admin" do menu só aparece quando o endereço tem #admin (jogadores comuns nem veem), ou se já houver sessão.
  const nav = document.querySelector('.nav[data-page="admin"]');
  const reveal = () => { if (nav && (location.hash === '#admin' || A.token)) nav.classList.remove('hidden'); };
  reveal(); addEventListener('hashchange', reveal);

  // ---------------- página do menu ----------------
  const box = () => $('adminBox');
  const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); Object.assign(e, props); kids.forEach((k) => e.append(k)); return e; };
  const msg = (text, bad) => { const m = $('adminMsg'); if (m) { m.textContent = text || ''; m.className = bad ? 'bad' : 'good'; } };
  const field = (id, label, type = 'password') => el('label', { className: 'admfield' }, label, el('input', { id, type, autocomplete: type === 'password' ? 'new-password' : 'off', maxLength: 128 }));

  async function refreshPage() {
    const b = box(); if (!b) return; b.replaceChildren(el('p', { textContent: 'Carregando...' }));
    let st; try { st = await api('status'); } catch { b.replaceChildren(el('p', { textContent: 'Não consegui falar com o servidor.' })); return; }
    const msgEl = el('p', { id: 'adminMsg' });
    if (A.token && !(await api('stats')).ok) setToken('');
    if (A.token) {
      const stats = (await api('stats')).data || {};
      const total = Object.values(stats).reduce((a, n) => a + n, 0);
      const file = el('input', { type: 'file', accept: 'application/json,.json', className: 'hidden', id: 'admFile' });
      b.replaceChildren(
        el('p', { className: 'good', textContent: 'Você está logado como administrador.' }),
        el('p', { textContent: `Blocos editados: ${total} (${Object.entries(stats).filter(([, n]) => n).map(([l, n]) => `${l}: ${n}`).join(' · ') || 'nenhum'}).` }),
        el('p', { className: 'admhelp', textContent: 'Para editar: entre em qualquer modo e aperte F2. Clique esquerdo quebra, clique direito coloca o bloco escolhido, botão do meio copia o bloco, [ e ] mudam o tamanho do pincel. As mudanças valem para todos os jogadores e todas as salas do modo.' }),
        el('div', { className: 'admrow' },
          el('button', { className: 'btn blue', textContent: 'Exportar edições', onclick: exportEdits }),
          el('button', { className: 'btn dark', textContent: 'Importar edições', onclick: () => file.click() }),
          el('button', { className: 'btn dark', textContent: 'Sair', onclick: async () => { await api('logout', { method: 'POST' }); setToken(''); refreshPage(); } })),
        file, msgEl,
        el('p', { className: 'admhelp', textContent: 'Aviso: em hospedagem com disco que se apaga (Render grátis), as edições somem quando o servidor reinicia. Exporte e guarde o arquivo em maps/map-edits.json no repositório para que sobrevivam.' }));
      file.onchange = () => importEdits(file);
      return;
    }
    if (!st.data?.claimed) {
      b.replaceChildren(
        el('p', { textContent: 'Ainda não existe administrador. Para criar a conta você precisa do CÓDIGO DE CRIAÇÃO que o servidor escreve no log ao iniciar (no Render: painel do serviço > Logs). Só quem enxerga o log consegue criar a conta, e só a primeira conta criada vale.' }),
        field('admCode', 'Código de criação', 'text'), field('admPw', 'Escolha uma senha (mínimo 10 caracteres)'), field('admPw2', 'Repita a senha'),
        el('button', { className: 'btn green', textContent: 'Criar conta de administrador', onclick: claim }), msgEl);
    } else {
      b.replaceChildren(field('admPw', 'Senha do administrador'), el('button', { className: 'btn green', textContent: 'Entrar', onclick: login }), msgEl,
        el('p', { className: 'admhelp', textContent: 'Esta conta é única e já foi criada. Depois de 5 senhas erradas o acesso fica bloqueado por 15 minutos.' }));
      $('admPw').onkeydown = (e) => { if (e.key === 'Enter') login(); };
    }
  }
  async function claim() {
    const pw = $('admPw').value, pw2 = $('admPw2').value;
    if (pw !== pw2) return msg('As senhas não são iguais.', true);
    const r = await api('claim', { method: 'POST', body: JSON.stringify({ code: $('admCode').value, password: pw }) });
    if (!r.ok) return msg(r.data?.message || 'Não foi possível criar a conta.', true);
    setToken(r.data.token); reveal(); refreshPage(); toast('Conta de administrador criada', 3000);
  }
  async function login() {
    const r = await api('login', { method: 'POST', body: JSON.stringify({ password: $('admPw').value }) });
    if (!r.ok) return msg(r.data?.message || 'Não foi possível entrar.', true);
    setToken(r.data.token); reveal(); refreshPage();
  }
  async function exportEdits() {
    const res = await fetch('/api/admin/export', { headers: { Authorization: 'Bearer ' + A.token } });
    if (!res.ok) return msg('Não foi possível exportar.', true);
    const url = URL.createObjectURL(await res.blob()); const a = el('a', { href: url, download: 'map-edits.json' }); document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    msg('Arquivo exportado. Guarde-o em maps/map-edits.json no repositório para as edições sobreviverem a reinícios.');
  }
  async function importEdits(input) {
    const f = input.files[0]; input.value = ''; if (!f) return;
    if (!confirm('Importar substitui as edições dos modos que estão no arquivo. Continuar?')) return;
    let obj; try { obj = JSON.parse(await f.text()); } catch { return msg('Arquivo inválido.', true); }
    const r = await api('import', { method: 'POST', body: JSON.stringify(obj) });
    msg(r.ok ? `Importado. Total de blocos editados: ${r.data.total}.` : (r.data?.message || 'Falha ao importar.'), !r.ok); if (r.ok) refreshPage();
  }

  // ---------------- editor dentro do jogo ----------------
  // F2 liga/desliga o editor (voo + clique para editar). E abre/fecha o inventário de blocos: com ele aberto a mira some e
  // o mouse volta a aparecer para você escolher; ao escolher um bloco (ou Esc, ou clicar fora) ele fecha e a mira volta.
  const ids = Object.keys(BLOCKS).map(Number);
  const swatchCache = new Map();
  function swatch(id) {
    if (swatchCache.has(id)) return swatchCache.get(id);
    const c = document.createElement('canvas'); c.width = c.height = 40; const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
    const i = TEX_NAMES.indexOf(BLOCKS[id].tex[0]); const src = atlas?.image;
    if (i >= 0 && src) g.drawImage(src, (i % GRID) * TILE, Math.floor(i / GRID) * TILE, TILE, TILE, 0, 0, 40, 40);
    else { g.fillStyle = BLOCKS[id].water ? '#2b7fd2' : '#888'; g.fillRect(0, 0, 40, 40); }
    swatchCache.set(id, c); return c;
  }
  const copyCanvas = (src) => { const d = document.createElement('canvas'); d.width = d.height = 40; d.getContext('2d').drawImage(src, 0, 0); return d; };
  function buildPalette() {
    const pal = $('adminPal'); if (pal.dataset.built) return; pal.dataset.built = '1';
    const grid = el('div', { className: 'admgrid' });
    ids.forEach((id) => { const b = el('button', { className: 'admblk', title: BLOCKS[id].name }); b.dataset.id = id; b.append(copyCanvas(swatch(id))); b.onclick = () => { select(id); closePalette(); }; grid.append(b); });
    const brush = el('div', { className: 'admbrush' }, 'Pincel ', ...[0, 1, 2, 3].map((r) => { const b = el('button', { className: 'chip', textContent: String(2 * r + 1) }); b.dataset.r = r; b.onclick = () => setBrush(r); return b; }));
    pal.replaceChildren(el('div', { className: 'admtop' }, el('b', { textContent: 'BLOCOS' }), el('span', { id: 'admSel', textContent: '' }), brush,
      el('button', { className: 'chip', textContent: 'Desfazer edições deste modo', onclick: () => { if (confirm('Desfazer TODAS as edições do administrador neste modo, para todos os jogadores?')) G.room?.send('adminReset', {}); } }),
      el('button', { className: 'chip', textContent: 'Fechar (E)', onclick: () => closePalette() })), grid);
    select(A.sel); setBrush(A.r);
  }
  function refreshHud() {
    const h = $('adminHud'); if (!h) return;
    h.replaceChildren(copyCanvas(swatch(A.sel)), el('div', {}, el('b', { textContent: BLOCKS[A.sel]?.name || '' }), el('span', { textContent: `pincel ${2 * A.r + 1}` })), el('small', { textContent: 'E blocos · [ ] pincel · roda troca · F2 sair' }));
  }
  function select(id) {
    A.sel = id; document.querySelectorAll('.admblk').forEach((b) => b.classList.toggle('on', +b.dataset.id === id));
    const s = $('admSel'); if (s) s.textContent = `Bloco: ${BLOCKS[id]?.name || id}`; refreshHud();
  }
  function setBrush(r) { A.r = r; document.querySelectorAll('.admbrush .chip').forEach((b) => b.classList.toggle('on', +b.dataset.r === r)); refreshHud(); }
  function openPalette() {
    if (!A.editor || A.palette) return;
    buildPalette(); A.palette = true; G.paletteOpen = true; G.shopOpen = true; G.keys = {}; G.mouse = { 0: false, 2: false };
    $('adminPal').classList.remove('hidden'); $('adminHud')?.classList.add('hidden'); document.body.classList.add('palette');
    document.exitPointerLock?.();
  }
  function closePalette() {
    if (!A.palette) return;
    A.palette = false; G.paletteOpen = false; G.shopOpen = false;
    $('adminPal').classList.add('hidden'); if (A.editor) $('adminHud')?.classList.remove('hidden'); document.body.classList.remove('palette');
    if (G.inGame) lock?.();
  }
  function toggleEditor(on) {
    if (!A.ok || !G.room) return;
    const next = on === undefined ? !A.editor : !!on; if (next === A.editor) return;
    if (!next) closePalette();
    A.editor = next; G.editor = next; G.room.send('adminFly', { on: next });
    if (next) { buildPalette(); refreshHud(); toast('Editor ligado: WASD voa, Espaço sobe, Shift desce, E abre os blocos', 4000); }
    $('adminHud')?.classList.toggle('hidden', !next); document.body.classList.toggle('editing', next);
  }
  // clique no modo editor (chamado por act() do jogo)
  function act(button) {
    const now = performance.now(); if (now - A.last < 110) return; A.last = now;
    const { dir, eye } = aim(), hit = raycast(G.world, eye, dir, 40); if (!hit || !G.room) return;
    if (button === 0) G.room.send('adminEdit', { x: hit.x, y: hit.y, z: hit.z, id: 0, r: A.r });
    else if (button === 2) G.room.send('adminEdit', { x: hit.x + hit.face[0], y: hit.y + hit.face[1], z: hit.z + hit.face[2], id: A.sel, r: A.r });
  }
  const off = () => { A.ok = false; A.editor = false; G.editor = false; A.palette = false; G.paletteOpen = false; $('adminPal')?.classList.add('hidden'); $('adminHud')?.classList.add('hidden'); $('adminChip')?.classList.add('hidden'); document.body.classList.remove('editing', 'palette'); };
  function onJoin(room) {
    off();
    room.onMessage('adminOk', () => { A.ok = true; $('adminChip')?.classList.remove('hidden'); toast('Administrador: F2 liga o editor de mapas', 4000); });
    room.onMessage('adminOff', off);
    room.onMessage('adminDone', (m) => toast(m.text, 3500));
    if (A.token) room.send('adminAuth', { token: A.token });
  }
  addEventListener('keydown', (e) => {
    if (!G.inGame || G.chatOpen) return;
    if (e.code === 'F2') { e.preventDefault(); toggleEditor(); }
    else if (A.editor && e.code === 'KeyE' && !e.repeat) { e.preventDefault(); if (A.palette) closePalette(); else openPalette(); }
    else if (A.editor && e.code === 'BracketLeft') setBrush(Math.max(0, A.r - 1));
    else if (A.editor && e.code === 'BracketRight') setBrush(Math.min(3, A.r + 1));
  });
  // clicar fora do inventário fecha (como num inventário de verdade)
  addEventListener('mousedown', (e) => { if (A.palette && !e.target.closest?.('#adminPal')) closePalette(); }, true);
  addEventListener('mousedown', (e) => {
    if (!A.editor || A.palette || !G.inGame || e.button !== 1) return; e.preventDefault();
    const { dir, eye } = aim(), hit = raycast(G.world, eye, dir, 40);
    if (hit) { const id = G.world.get(hit.x, hit.y, hit.z); if (BLOCKS[id]) select(id); }
  });
  // roda do mouse troca o bloco escolhido (só no editor, com o inventário fechado)
  addEventListener('wheel', (e) => { if (!A.editor || A.palette || !G.inGame) return; const i = ids.indexOf(A.sel); select(ids[(i + (e.deltaY > 0 ? 1 : ids.length - 1)) % ids.length]); }, { passive: true });

  return { refreshPage, onJoin, act, toggleEditor, closePalette };
}
