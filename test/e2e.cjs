// Teste de fumaça no navegador (opcional): abre cada modo e falha se aparecer erro de JavaScript no cliente.
// Uso: npm run e2e   (precisa do Playwright e do Chromium instalados)
const { spawn } = require('node:child_process');
const path = require('node:path');
let chromium; try { ({ chromium } = require('playwright')); } catch { console.log('Playwright não instalado: pulando o teste de navegador.'); process.exit(0); }
const port = 2688;
(async () => {
  const srv = spawn('node', ['server/index.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: String(port), CRATE_NOW: '1', SAVE_FILE: '/tmp/e2e-saves.json' }, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 2500));
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = [];
  try {
    const p = await (await b.newContext({ viewport: { width: 1100, height: 700 } })).newPage();
    p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 160)); });
    await p.goto(`http://localhost:${port}/`); await p.waitForTimeout(2500);
    await p.fill('#nameIn', 'Teste');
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
