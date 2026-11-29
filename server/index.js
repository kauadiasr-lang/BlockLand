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

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = express();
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
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { gameServer.gracefullyShutdown?.(false).catch(() => {}); flushSavesNow(); setTimeout(() => process.exit(0), 300); });
