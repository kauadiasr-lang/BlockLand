// Regressão dos robôs do Bedwars: partidas aceleradas com sementes fixas precisam TERMINAR com vencedor.
// (Antes, um robô ficava oscilando na frente da própria casa e outros dois se encaravam do outro lado do vazio.)
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
const root = new URL('..', import.meta.url).pathname;
for (const seed of [6, 3]) {
  const r = spawnSync(process.execPath, ['tools/simbots.mjs', '12'], { cwd: root, env: { ...process.env, BOT_SEED: String(seed) }, encoding: 'utf8', timeout: 240000 });
  const last = (r.stdout || '').trim().split('\n').pop() || '';
  assert.match(last, /fase final: ended vencedor: \w+/, `semente ${seed}: a partida precisa terminar com vencedor (saída: ${last} ${r.stderr?.slice(-200) || ''})`);
  console.log(`ok bedwars simulado (semente ${seed}): ${last.replace('fase final: ', '')}`);
}
