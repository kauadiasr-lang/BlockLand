// Verificação pré-exportação: sintaxe de todos os arquivos JS e presença dos arquivos que o navegador precisa.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const root = path.resolve(import.meta.dirname, '..'); let bad = 0;
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (['node_modules', 'prints', 'data', 'dist', '.git'].includes(e.name) ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
for (const f of walk(root).filter((x) => /\.(m?js|cjs)$/.test(x))) { try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); } catch (e) { bad++; console.error('ERRO de sintaxe:', path.relative(root, f), String(e.stderr).split('\n')[0]); } }
for (const f of ['public/index.html', 'public/game.js', 'public/vendor/colyseus.js', 'node_modules/three/build/three.module.js', 'server/index.js']) if (!fs.existsSync(path.join(root, f))) { bad++; console.error('FALTA:', f); }
console.log(bad ? `${bad} problema(s)` : 'check ok: sintaxe e arquivos essenciais'); process.exit(bad ? 1 : 0);
