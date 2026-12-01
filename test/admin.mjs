// Teste de ponta a ponta da conta de administrador e do editor de mapas, contra um servidor real (processo filho).
// Cobre: criação única da conta (código do log), bloqueio de nova criação, limite de tentativas, senha nunca em texto puro,
// permissões (jogador comum não edita), edição que chega a TODAS as salas do modo (e às salas novas), persistência e desfazer.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { Client } = require('colyseus.js');
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const until = async (fn, ms = 8000, what = '') => { const t = Date.now(); while (!(await fn())) { if (Date.now() - t > ms) throw new Error('timeout ' + what); await wait(50); } };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bl-admin-'));
const PORT = 2597, CODE = 'TESTE-CODIGO-1234', PW = 'senha-de-teste-bem-longa';
const env = { ...process.env, PORT: String(PORT), ADMIN_SETUP_CODE: CODE, ADMIN_FILE: path.join(dir, 'admin.json'), MAPS_FILE: path.join(dir, 'maps.json'), ADMIN_PASSWORD_HASH: '' };
delete env.ADMIN_PASSWORD_HASH;
let logs = '';
const child = spawn(process.execPath, ['server/index.js'], { env, cwd: new URL('..', import.meta.url).pathname });
child.stdout.on('data', (d) => { logs += d; }); child.stderr.on('data', (d) => { logs += d; });
const stop = () => { try { child.kill('SIGKILL'); } catch { /* já saiu */ } };
process.on('exit', stop);

const base = `http://localhost:${PORT}`;
const post = (p, body, token) => fetch(base + '/api/admin/' + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body) });
const get = (p, token) => fetch(base + '/api/admin/' + p, { headers: token ? { Authorization: 'Bearer ' + token } : {} });

try {
  await until(() => logs.includes('Servidor em'), 15000, 'servidor subir');
  assert.ok(logs.includes('CÓDIGO DE CRIAÇÃO'), 'o código de criação aparece no log do servidor');
  assert.ok(!logs.includes(PW), 'a senha nunca aparece no log');

  // ---- criação única da conta ----
  assert.equal((await (await get('status')).json()).claimed, false);
  assert.equal((await get('stats')).status, 401, 'sem login não vê dados do administrador');
  assert.equal((await post('claim', { code: 'ERRADO', password: PW })).status, 401, 'código errado não cria conta');
  assert.equal((await post('claim', { code: CODE, password: 'curta' })).status, 400, 'senha curta é recusada');
  const c = await post('claim', { code: CODE, password: PW }); assert.equal(c.status, 200, 'código certo cria a conta');
  const token = (await c.json()).token; assert.ok(token && token.length > 30);
  assert.equal((await post('claim', { code: CODE, password: 'outra-senha-bem-longa' })).status, 403, 'segunda criação é recusada: só o primeiro vale');
  assert.equal((await (await get('status')).json()).claimed, true);
  const saved = fs.readFileSync(env.ADMIN_FILE, 'utf8');
  assert.ok(saved.includes('scrypt$') && !saved.includes(PW), 'a senha não é guardada em texto puro (só hash scrypt)');
  assert.equal((fs.statSync(env.ADMIN_FILE).mode & 0o777), 0o600, 'arquivo da conta só legível pelo dono');
  console.log('ok conta única: criação só com o código do log, uma vez, senha só em hash');

  // ---- login e limite de tentativas ----
  assert.equal((await post('login', { password: 'errada-errada-1' })).status, 401);
  assert.equal((await post('login', { password: PW })).status, 200, 'senha certa entra');
  for (let i = 0; i < 5; i++) await post('login', { password: 'errada-errada-' + i });
  assert.equal((await post('login', { password: PW })).status, 429, 'depois de 5 erros fica bloqueado (até a senha certa é recusada)');
  assert.equal((await get('stats', token)).status, 200, 'sessão já aberta continua valendo');
  console.log('ok login: erro 401, bloqueio por tentativas 429');

  // ---- editor: permissões e propagação para todas as salas ----
  const client = new Client(`ws://localhost:${PORT}`);
  const attach = (room) => { room.got = []; ['mapEdits', 'mb', 'adminOk', 'adminOff', 'adminDone', 'chat', 'blocks', 'reset', 'b', 'goto', 'phase', 'coins', 'deny', 'start', 'results', 'kb', 'hurt', 'bedBroken', 'emote', 'burn'].forEach((k) => room.onMessage(k, (m) => room.got.push([k, m]))); return room; };
  const roomA = attach(await client.create('hub', { name: 'Admin' })), roomB = attach(await client.create('hub', { name: 'Outro' }));
  assert.notEqual(roomA.roomId, roomB.roomId, 'duas salas diferentes do mesmo modo');
  const X = 3, Y = 30, Z = 3; // ar acima do hub (o mundo do hub tem 48 de altura)
  // jogador comum: nada acontece
  roomB.send('adminAuth', { token: 'token-falso' }); roomB.send('adminEdit', { x: X, y: Y, z: Z, id: 3, r: 0 }); await wait(400);
  assert.ok(!roomA.got.some(([k]) => k === 'mb') && !roomB.got.some(([k]) => k === 'mb'), 'jogador comum não consegue editar o mapa');
  assert.ok(roomB.got.some(([k]) => k === 'adminOff'), 'token falso é recusado');
  // administrador
  roomA.send('adminAuth', { token }); await until(() => roomA.got.some(([k]) => k === 'adminOk'), 4000, 'adminOk');
  roomA.send('adminEdit', { x: X, y: Y, z: Z, id: 3, r: 1 }); // pincel 3x3x3 = 27 blocos
  await until(() => roomB.got.some(([k]) => k === 'mb'), 4000, 'edição chegar à outra sala');
  const mb = roomB.got.find(([k]) => k === 'mb')[1].list; assert.equal(mb.length, 27 * 4, 'pincel raio 1 edita 27 blocos');
  assert.ok(roomA.got.some(([k]) => k === 'mb'), 'a própria sala também recebe');
  roomA.send('adminEdit', { x: X, y: Y + 10, z: Z, id: 9999, r: 0 }); roomA.send('adminEdit', { x: X, y: Y + 10, z: Z, id: -1, r: 0 }); await wait(300);
  assert.equal(roomB.got.filter(([k]) => k === 'mb').length, 1, 'bloco inexistente é recusado');
  // sala nova do mesmo modo já nasce com a edição
  const roomC = attach(await client.create('hub', { name: 'Novo' })); await until(() => roomC.got.some(([k]) => k === 'mapEdits'), 4000, 'sala nova recebe edições');
  assert.equal(roomC.got.find(([k]) => k === 'mapEdits')[1].list.length, 27 * 4, 'sala nova do mesmo modo já tem as edições');
  // outro modo não é afetado
  const obby = attach(await client.create('obby', { name: 'Obby' })); await wait(500);
  assert.ok(!obby.got.some(([k]) => k === 'mapEdits'), 'edição do hub não vaza para outro modo');
  console.log('ok editor: só administrador edita; a edição chega a todas as salas do modo, inclusive as novas');

  // ---- persistência ----
  await until(() => fs.existsSync(env.MAPS_FILE), 5000, 'arquivo de edições gravado');
  const saved2 = JSON.parse(fs.readFileSync(env.MAPS_FILE, 'utf8'));
  assert.equal(saved2.levels.hub.length, 27 * 4, 'edições gravadas em disco');
  const exp = await (await get('export', token)).json(); assert.equal(exp.levels.hub.length, 27 * 4, 'exportação traz as edições');
  assert.equal((await post('import', { levels: { hub: [1, 2, 3, 9999] } }, token)).status, 400, 'importação com bloco inválido é recusada');
  assert.equal((await post('import', exp)).status, 401, 'importar exige administrador');
  assert.equal((await post('claim', { code: 'x'.repeat(5000), password: PW })).status, 400, 'corpo grande é recusado antes de qualquer autenticação');

  // ---- desfazer ----
  roomA.send('adminReset', {}); await until(() => roomB.got.some(([k, m]) => k === 'mb' && m.restore), 4000, 'desfazer chegar à outra sala');
  const roomD = attach(await client.create('hub', { name: 'Depois' })); await wait(500);
  assert.ok(!roomD.got.some(([k]) => k === 'mapEdits'), 'depois de desfazer, salas novas nascem sem as edições');

  // ---- sair: a sessão deixa de valer na hora ----
  assert.equal((await post('logout', {}, token)).status, 200);
  roomA.got.length = 0; roomA.send('adminEdit', { x: X, y: Y, z: Z, id: 3, r: 0 }); await wait(400);
  assert.ok(roomA.got.some(([k]) => k === 'adminOff') && !roomA.got.some(([k]) => k === 'mb'), 'depois de sair, a edição é recusada');
  assert.equal((await get('stats', token)).status, 401);
  [roomA, roomB, roomC, roomD, obby].forEach((r) => r.leave());
  // ---- sobreviver a reinício: conta por ADMIN_PASSWORD_HASH e edições carregadas do arquivo ----
  const { hashPassword } = await import('../server/admin.js');
  const maps2 = path.join(dir, 'maps2.json'); fs.writeFileSync(maps2, JSON.stringify({ version: 1, levels: { hub: [5, 30, 5, 3] } }));
  let logs2 = ''; const child2 = spawn(process.execPath, ['server/index.js'], { env: { ...env, PORT: String(PORT + 1), ADMIN_PASSWORD_HASH: hashPassword(PW), ADMIN_FILE: path.join(dir, 'nao-existe.json'), MAPS_FILE: maps2 }, cwd: new URL('..', import.meta.url).pathname });
  child2.stdout.on('data', (d) => { logs2 += d; }); child2.stderr.on('data', (d) => { logs2 += d; });
  try {
    await until(() => logs2.includes('Servidor em'), 15000, 'segundo servidor subir');
    const b2 = `http://localhost:${PORT + 1}/api/admin/`, j = (p2, body) => fetch(b2 + p2, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    assert.equal((await (await fetch(b2 + 'status')).json()).claimed, true, 'conta definida por ADMIN_PASSWORD_HASH já nasce criada');
    assert.ok(!logs2.includes('CÓDIGO DE CRIAÇÃO'), 'sem código de criação no log: não há conta para tomar');
    assert.equal((await j('claim', { code: CODE, password: 'qualquer-senha-bem-longa' })).status, 403, 'ninguém consegue criar outra conta');
    assert.equal((await j('login', { password: PW })).status, 200, 'a senha original entra depois do reinício');
    assert.ok(!logs2.includes(PW), 'a senha não aparece no log');
    const r2 = attach(await new Client(`ws://localhost:${PORT + 1}`).create('hub', { name: 'Reinicio' })); await until(() => r2.got.some(([k]) => k === 'mapEdits'), 4000, 'edições do arquivo');
    assert.deepEqual(r2.got.find(([k]) => k === 'mapEdits')[1].list, [5, 30, 5, 3], 'edições do arquivo são carregadas ao iniciar');
    r2.leave();
    console.log('ok reinício: conta por ADMIN_PASSWORD_HASH e edições recarregadas do arquivo');
  } finally { child2.kill('SIGKILL'); }
  console.log('ok persistência, desfazer e saída');
  console.log('ok administrador e editor de mapas');
} catch (e) {
  console.error('FALHOU:', e); console.error('--- log do servidor ---\n' + logs.slice(-1500)); stop(); process.exit(1);
}
stop(); process.exit(0);
