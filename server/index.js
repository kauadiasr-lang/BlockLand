import express from 'express';
import compression from 'compression';
import { createServer } from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import colyseus from 'colyseus';
import transport from '@colyseus/ws-transport';
const { Server, matchMaker } = colyseus;
const { WebSocketTransport } = transport;
import { HubRoom, ObbyRoom, BedwarsRoom, StealPetRoom, flushSavesNow, topSaves } from './rooms.js';
import { MurderRoom } from './murder.js';
import { SkywarsRoom } from './skywars.js';
import { OneBlockRoom } from './oneblock.js';
import * as Admin from './admin.js';
import { MapEdits, MAP_LEVELS } from './mapedits.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = express();
app.set('trust proxy', 1); // atrás do proxy do Render: pega o IP real (limite de tentativas da conta de administrador)
Admin.init();
app.use(compression()); // gzip: acelera bastante o carregamento remoto (three.js tem ~1,2 MB)
app.use(express.static(path.join(root, 'public')));
app.use('/shared', express.static(path.join(root, 'shared')));
app.use('/vendor/three', express.static(path.join(root, 'node_modules/three'), { maxAge: '7d' })); // biblioteca com versão fixa: o navegador pode guardar em cache
// Quantidade de jogadores por modo, para o menu.
app.get('/healthz', (_, res) => res.type('text').send('ok'));
app.get('/api/top', (_, res) => res.json(topSaves(8)));
app.get('/api/modes', async (_, res) => {
  const count = async (name) => (await matchMaker.query({ name })).reduce((s, r) => s + r.clients, 0);
  res.json({ hub: await count('hub'), obby: await count('obby'), bedwars: await count('bedwars'), stealpet: await count('stealpet'), murder: await count('murder'), skywars: await count('skywars'), oneblock: await count('oneblock') });
});

// ---------- conta de administrador e editor de mapas ----------
const bearer = (req) => (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
const noStore = (_, res, next) => { res.set('Cache-Control', 'no-store'); next(); };
const needAdmin = (req, res, next) => (Admin.verify(bearer(req)) ? next() : res.status(401).json({ error: 'auth', message: 'Entre como administrador.' }));
app.use('/api/admin', noStore);
const smallJson = express.json({ limit: '2kb' }), bigJson = express.json({ limit: '8mb' }); // só a importação (já autenticada) aceita corpo grande
app.get('/api/admin/status', (_, res) => res.json(Admin.status()));
const reply = (res, r) => (r.error ? res.status(r.status).json({ error: r.error, message: r.message }) : res.json({ token: r.token }));
app.post('/api/admin/claim', smallJson, (req, res) => reply(res, Admin.claim(req.body || {}, req.ip)));
app.post('/api/admin/login', smallJson, (req, res) => reply(res, Admin.login(req.body || {}, req.ip)));
app.post('/api/admin/logout', smallJson, (req, res) => { Admin.logout(bearer(req)); res.json({ ok: true }); });
app.get('/api/admin/stats', needAdmin, (_, res) => res.json(Object.fromEntries(MAP_LEVELS.map((l) => [l, MapEdits.count(l)]))));
app.get('/api/admin/export', needAdmin, (_, res) => { res.set('Content-Disposition', 'attachment; filename="map-edits.json"'); res.json(MapEdits.exportAll()); });
app.post('/api/admin/import', needAdmin, bigJson, (req, res) => { try { MapEdits.importAll(req.body, true); res.json({ ok: true, total: MapEdits.total() }); } catch (e) { res.status(400).json({ error: 'import', message: String(e.message).slice(0, 200) }); } });
app.use('/api/admin', (err, _req, res, _next) => res.status(400).json({ error: 'bad', message: 'Requisição inválida.' })); // JSON quebrado/grande demais

const httpServer = createServer(app);
const gameServer = new Server({ transport: new WebSocketTransport({ server: httpServer }) });
gameServer.define('hub', HubRoom);
gameServer.define('obby', ObbyRoom);
gameServer.define('bedwars', BedwarsRoom);
gameServer.define('stealpet', StealPetRoom);
gameServer.define('murder', MurderRoom);
gameServer.define('skywars', SkywarsRoom);
gameServer.define('oneblock', OneBlockRoom);

const port = Number(process.env.PORT) || 2567;
httpServer.listen(port, () => console.log(`Servidor em http://localhost:${port}`));

// salva o progresso do Steal a Pet ao desligar
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { gameServer.gracefullyShutdown?.(false).catch(() => {}); flushSavesNow(); MapEdits.flush(); setTimeout(() => process.exit(0), 300); });
