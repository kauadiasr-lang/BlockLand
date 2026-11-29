// Conta de administrador (editor de mapas): uma única conta, criada uma única vez.
//
// Como a conta nasce ("só o primeiro login entra"):
//  1. Se não existe administrador, o servidor gera um CÓDIGO DE CRIAÇÃO e o escreve no log (console). Quem tem acesso ao
//     log do servidor (você, no painel do Render) lê o código e, na página Admin do jogo, escolhe a senha e cria a conta.
//  2. Depois de criada, o cadastro fecha para sempre: ninguém mais consegue criar nem tomar a conta. Só entra quem sabe a senha.
//  3. A senha NUNCA é guardada: só um hash scrypt com sal. Tentativas erradas são limitadas por IP.
//
// Persistência: o hash fica em data/admin.json. Em hospedagem com disco que se apaga (Render grátis) esse arquivo some a cada
// reinício; aí o servidor gera um código novo no log e só quem lê o log consegue recriar a conta. Para a conta sobreviver a
// reinícios sem disco, defina a variável de ambiente ADMIN_PASSWORD_HASH (gere com `npm run admin:hash`, na SUA máquina).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = process.env.ADMIN_FILE || path.join(root, 'data', 'admin.json');
const SESSION_MS = 12 * 3600 * 1000;
const MAX_FAILS = 5, LOCK_MS = 15 * 60 * 1000;
export const MIN_PASSWORD = 10;

// ---------- hash de senha (scrypt) ----------
export function hashPassword(password) {
  const salt = crypto.randomBytes(16), N = 16384, r = 8, p = 1;
  const h = crypto.scryptSync(password, salt, 32, { N, r, p });
  return `scrypt$${N}$${r}$${p}$${salt.toString('hex')}$${h.toString('hex')}`;
}
export function checkPassword(password, stored) {
  try {
    const [alg, N, r, p, saltHex, hashHex] = String(stored).split('$');
    if (alg !== 'scrypt') return false;
    const want = Buffer.from(hashHex, 'hex');
    const got = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), want.length, { N: +N, r: +r, p: +p });
    return got.length === want.length && crypto.timingSafeEqual(got, want);
  } catch { return false; }
}
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// ---------- estado ----------
let hash = null;          // hash da senha do administrador (null = ainda não existe conta)
let fromEnv = false;
let claimCode = null;     // código de criação (só na memória e no log)
const sessions = new Map(); // token -> expira em
const fails = new Map();    // ip -> { n, until }

function load() {
  if (process.env.ADMIN_PASSWORD_HASH) { hash = process.env.ADMIN_PASSWORD_HASH.trim(); fromEnv = true; return; }
  try { const j = JSON.parse(fs.readFileSync(FILE, 'utf8')); if (typeof j.hash === 'string' && j.hash.startsWith('scrypt$')) hash = j.hash; } catch { /* sem conta ainda */ }
}
function save() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ hash, createdAt: new Date().toISOString() }), { mode: 0o600 });
  fs.renameSync(tmp, FILE);
}
const newCode = () => { const a = crypto.randomBytes(10).toString('hex').toUpperCase(); return `${a.slice(0, 5)}-${a.slice(5, 10)}-${a.slice(10, 15)}-${a.slice(15, 20)}`; };

export function init() {
  load();
  if (hash) { console.log(`[admin] conta de administrador ${fromEnv ? 'definida por ADMIN_PASSWORD_HASH' : 'carregada'}; criação de conta fechada.`); return; }
  claimCode = process.env.ADMIN_SETUP_CODE?.trim() || newCode();
  console.log('[admin] Nenhum administrador existe ainda.');
  console.log(`[admin] CÓDIGO DE CRIAÇÃO (só este log mostra): ${claimCode}`);
  console.log('[admin] Abra o jogo com #admin no endereço, entre em "Admin", digite este código e escolha a sua senha. Só a primeira conta criada vale.');
}

// ---------- limitação de tentativas ----------
function locked(ip) { const f = fails.get(ip); return f && f.until > Date.now() ? Math.ceil((f.until - Date.now()) / 1000) : 0; }
function fail(ip) { const f = fails.get(ip) || { n: 0, until: 0 }; f.n += 1; if (f.n >= MAX_FAILS) { f.until = Date.now() + LOCK_MS; f.n = 0; } fails.set(ip, f); }
function ok(ip) { fails.delete(ip); }

function newSession() {
  for (const [t, exp] of sessions) if (exp < Date.now()) sessions.delete(t);
  if (sessions.size >= 5) sessions.delete(sessions.keys().next().value);
  const token = crypto.randomBytes(32).toString('base64url');
  sessions.set(token, Date.now() + SESSION_MS);
  return token;
}

// ---------- API usada pelo servidor HTTP e pelas salas ----------
export const status = () => ({ claimed: !!hash });

export function claim({ code, password }, ip) {
  if (hash) return { error: 'closed', status: 403, message: 'A conta de administrador já foi criada.' };
  const wait = locked(ip); if (wait) return { error: 'locked', status: 429, message: `Muitas tentativas. Tente de novo em ${wait}s.` };
  if (typeof password !== 'string' || password.length < MIN_PASSWORD || password.length > 128) return { error: 'weak', status: 400, message: `A senha precisa ter de ${MIN_PASSWORD} a 128 caracteres.` };
  if (typeof code !== 'string' || !claimCode || !safeEq(code.trim().toUpperCase(), claimCode)) { fail(ip); return { error: 'code', status: 401, message: 'Código de criação incorreto.' }; }
  hash = hashPassword(password); claimCode = null; ok(ip);
  try { save(); } catch (e) { console.warn('[admin] não consegui gravar admin.json:', e.message); }
  console.log('[admin] conta de administrador criada.');
  return { token: newSession() };
}

export function login({ password }, ip) {
  if (!hash) return { error: 'none', status: 409, message: 'Ainda não existe administrador.' };
  const wait = locked(ip); if (wait) return { error: 'locked', status: 429, message: `Muitas tentativas. Tente de novo em ${wait}s.` };
  if (typeof password !== 'string' || password.length > 128 || !checkPassword(password, hash)) { fail(ip); return { error: 'bad', status: 401, message: 'Senha incorreta.' }; }
  ok(ip);
  return { token: newSession() };
}

export function verify(token) {
  if (typeof token !== 'string' || !token) return false;
  const exp = sessions.get(token);
  if (!exp) return false;
  if (exp < Date.now()) { sessions.delete(token); return false; }
  return true;
}
export const logout = (token) => { sessions.delete(token); };
