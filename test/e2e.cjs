// Teste de fumaça no navegador (opcional): abre cada modo e falha se aparecer erro de JavaScript no cliente.
// Uso: npm run e2e   (precisa do Playwright e do Chromium instalados)
const { spawn } = require('node:child_process');
const path = require('node:path');
let chromium; try { ({ chromium } = require('playwright')); } catch { console.log('Playwright não instalado: pulando o teste de navegador.'); process.exit(0); }
const port = 2688;
(async () => {
  const srv = spawn('node', ['server/index.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: String(port), CRATE_NOW: '1', SAVE_FILE: '/tmp/e2e-saves.json' }, stdio: 'ignore' });
  await new Promise((r) => { setTimeout(r, 2500); });
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = [];
  try {
    const p = await (await b.newContext({ viewport: { width: 1100, height: 700 } })).newPage();
    p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 160)); });
    await p.goto(`http://localhost:${port}/`); await p.waitForTimeout(2500);
    await p.fill('#nameIn', 'Teste');
    // modelos de pets: todos os tipos e mutações precisam ser construídos sem exceção (pega referência a variável removida, etc.)
    const petBad = await p.evaluate(async () => { const M = await import('/petmodels.js'), P = await import('/shared/pets.js'), bad = []; for (let i = 0; i < P.PETS.length; i++) for (const mut of [0, 1, 2]) { try { if (!M.makePet(i, { mut })) bad.push(`${i}:${mut} vazio`); } catch (e) { bad.push(`${i}:${mut} ${e.message}`); } } return bad; });
    if (petBad.length) errs.push('pets que não constroem: ' + petBad.slice(0, 6).join('; '));
    // texturas: blocos opacos não podem ter pixels transparentes (buracos); só vidro, flores, mato e folhagem são vazados de propósito
    const holes = await p.evaluate(async () => {
      const T = await import('/textures.js'), BL = await import('/shared/blocks.js'), c = T.makeAtlas().image, g = c.getContext('2d');
      const allowed = new Set(); Object.values(BL.BLOCKS).forEach((b) => { if (b.transparent || b.cross) b.tex.forEach((n) => allowed.add(n)); });
      const bad = []; T.TEX_NAMES.forEach((n, i) => { const base = n.replace(/_\d$/, ''); if (allowed.has(n) || allowed.has(base)) return;
        const d = g.getImageData((i % T.GRID) * T.TILE, Math.floor(i / T.GRID) * T.TILE, T.TILE, T.TILE).data; let k = 0; for (let j = 3; j < d.length; j += 4) if (d[j] < 250) k++; if (k) bad.push(`${n}:${k}`); });
      return bad;
    });
    if (holes.length) errs.push('texturas opacas com buracos transparentes: ' + holes.join(', '));
    console.log(`  texturas opacas sem buracos: ${holes.length ? 'FALHOU ' + holes.join(', ') : 'ok'}`);
    // roupas: a estampa da frente não pode ser clonada nas costas (moletom, camisa de time, armadura e macacão têm costas próprias); as laterais também são separadas
    const cloned = await p.evaluate(async () => {
      const A = await import('/avatar.js'), LK = await import('/shared/looks.js'), bad = [];
      for (const tp of [2, 3, 4, 5]) { const L = { ...LK.DEFAULT_LOOK, tp, tc: '#43a4ff', t2: '#ffffff' }, f = A.torsoTexture(L, 'front').image.toDataURL(), b = A.torsoTexture(L, 'back').image.toDataURL(), sd = A.torsoTexture(L, 'side').image.toDataURL(); if (f === b) bad.push(`${LK.TOPS[tp]}: costas iguais à frente`); if (f === sd) bad.push(`${LK.TOPS[tp]}: lateral igual à frente`); }
      return bad;
    });
    if (cloned.length) errs.push('roupas com a frente clonada: ' + cloned.join('; '));
    console.log(`  roupas com costas e laterais próprias: ${cloned.length ? 'FALHOU ' + cloned.join('; ') : 'ok'}`);
    for (const mode of ['hub', 'obby', 'bedwars', 'stealpet', 'murder', 'skywars', 'oneblock']) {
      await p.evaluate((m) => __game.connect(m), mode); await p.waitForTimeout(3500);
      await p.evaluate(() => { __game.inGame = true; });
      if (mode === 'stealpet') { await p.keyboard.press('KeyP'); await p.waitForTimeout(500); await p.evaluate(() => document.querySelector('[data-tab=dex]')?.click()); await p.waitForTimeout(500); await p.keyboard.press('KeyP'); }
      if (mode === 'hub') { await p.keyboard.press('Digit1'); }
      await p.waitForTimeout(1200);
      const ok = await p.evaluate(() => !!(__game.room && __game.world && __game.levelId));
      if (!ok) errs.push(`modo ${mode} não carregou`);
      console.log(`  ${mode}: ${ok ? 'ok' : 'FALHOU'}`);
    }
  } finally { await b.close(); srv.kill('SIGKILL'); }
  if (errs.length) { console.error('ERROS NO CLIENTE:\n' + errs.join('\n')); process.exit(1); }
  console.log('e2e do navegador: sem erros');
})().catch((e) => { console.error('E2E falhou', e); process.exit(1); });
