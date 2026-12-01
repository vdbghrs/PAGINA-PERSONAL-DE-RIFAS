const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DB_FILE = path.join(ROOT, 'data.json');
const PORT = Number(process.env.PORT || 4173);
const HOST = '127.0.0.1'; // Private, local-only dashboard by default.
const SESSION_TTL = 12 * 60 * 60 * 1000;
const sessions = new Map();
const loginAttempts = new Map();
let mutationTail = Promise.resolve();
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };

function readDb() {
  if (!fs.existsSync(DB_FILE)) { const initial = { admin: null, raffles: [] }; writeDb(initial); return initial; }
  try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); }
  catch { throw new Error('No se pudo leer data.json. Conservé el archivo para que puedas restaurarlo desde un respaldo.'); }
}
function writeDb(db) {
  const temp = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(db, null, 2), { mode: 0o600 });
  fs.renameSync(temp, DB_FILE);
}
function send(res, status, data, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(JSON.stringify(data));
}
function cookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map(x => x.trim().split('=').map(decodeURIComponent)).filter(x => x.length === 2));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = ''; req.on('data', chunk => { body += chunk; if (body.length > 64_000) reject(new Error('Solicitud demasiado grande')); });
    req.on('end', () => { try { resolve(JSON.parse(body || '{}')); } catch { reject(new Error('Datos no válidos')); } });
    req.on('error', reject);
  });
}
function sessionFor(req) { const s = sessions.get(cookies(req).rifa_session); return s && s.expires > Date.now() ? s : null; }
function requireAdmin(req, res) {
  const session = sessionFor(req);
  if (!session) { send(res, 401, { error: 'Inicia sesión para continuar.' }); return null; }
  const csrf = req.headers['x-csrf-token'];
  if (req.method !== 'GET' && csrf !== session.csrf) { send(res, 403, { error: 'Sesión vencida. Vuelve a iniciar sesión.' }); return null; }
  session.expires = Date.now() + SESSION_TTL;
  return session;
}
function passwordHash(password, salt = crypto.randomBytes(16).toString('hex')) {
  return new Promise((resolve, reject) => crypto.scrypt(password, salt, 64, (err, key) => err ? reject(err) : resolve({ salt, hash: key.toString('hex') })));
}
function safeRaffle(r) {
  const { winner, ...publicRaffle } = r;
  return { ...publicRaffle, winner: winner ? { number: winner.number, drawnAt: winner.drawnAt } : null, tickets: r.tickets.map(({ number, status }) => ({ number, status })) };
}
function validText(v, max = 120) { return typeof v === 'string' && v.trim().length > 0 && v.trim().length <= max; }
function validDate(v) { return v === '' || v === undefined || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(`${v}T12:00:00`).getTime())); }
function validPhone(v) { return typeof v === 'string' && /^[+\d][\d\s()-]{5,31}$/.test(v.trim()); }
const reservationAttempts = new Map();
function tooManyReservations(ip) {
  const now = Date.now(), list = (reservationAttempts.get(ip) || []).filter(t => now - t < 10 * 60 * 1000);
  list.push(now); reservationAttempts.set(ip, list);
  return list.length > 10;
}

async function api(req, res, url) {
  const db = readDb();
  if (req.method === 'GET' && url.pathname === '/api/state') {
    return send(res, 200, { setupRequired: !db.admin, raffles: db.raffles.map(safeRaffle) });
  }
  if (req.method === 'POST' && url.pathname === '/api/setup') {
    if (db.admin) return send(res, 409, { error: 'La cuenta ya está creada.' });
    const b = await readBody(req);
    if (!validText(b.username, 40) || !/^[\w.-]{3,40}$/.test(b.username.trim()) || typeof b.password !== 'string' || b.password.length < 12 || b.password.length > 200) return send(res, 400, { error: 'Usa un usuario válido y una contraseña de al menos 12 caracteres.' });
    db.admin = { username: b.username.trim(), ...(await passwordHash(b.password)) }; writeDb(db);
    return establishSession(res, db.admin.username);
  }
  if (req.method === 'POST' && url.pathname === '/api/login') {
    const ip = req.socket.remoteAddress || 'local', now = Date.now();
    let attempts = loginAttempts.get(ip);
    if (attempts?.blockedUntil > now) return send(res, 429, { error: 'Demasiados intentos. Espera 15 minutos y vuelve a intentarlo.' });
    if (!attempts || now - attempts.windowStart > 15 * 60 * 1000) { attempts = { count: 0, windowStart: now, blockedUntil: 0 }; loginAttempts.set(ip, attempts); }
    const b = await readBody(req);
    if (!db.admin || typeof b.username !== 'string' || typeof b.password !== 'string') { attempts.count++; if (attempts.count >= 5) attempts.blockedUntil = now + 15 * 60 * 1000; return send(res, 401, { error: 'Usuario o contraseña incorrectos.' }); }
    const attempted = await passwordHash(b.password, db.admin.salt);
    if (b.username.trim() !== db.admin.username || !crypto.timingSafeEqual(Buffer.from(attempted.hash, 'hex'), Buffer.from(db.admin.hash, 'hex'))) { attempts.count++; if (attempts.count >= 5) attempts.blockedUntil = now + 15 * 60 * 1000; return send(res, 401, { error: 'Usuario o contraseña incorrectos.' }); }
    loginAttempts.delete(ip);
    return establishSession(res, db.admin.username);
  }
  if (req.method === 'POST' && url.pathname === '/api/reservations') {
    if (tooManyReservations(req.socket.remoteAddress || 'local')) return send(res, 429, { error: 'Demasiadas solicitudes seguidas. Espera unos minutos y vuelve a intentarlo.' });
    const b = await readBody(req);
    if (validText(b.phone, 32) && !validPhone(b.phone)) return send(res, 400, { error: 'Escribe un teléfono válido (solo números, espacios, + o guiones).' });
    if (!validText(b.name, 80) || !validText(b.phone, 32) || !Array.isArray(b.selections) || !b.selections.length || b.selections.length > 20) return send(res, 400, { error: 'Completa tus datos y elige entre 1 y 20 números.' });
    const raffle = db.raffles.find(r => r.id === b.raffleId && r.status === 'active');
    if (!raffle) return send(res, 404, { error: 'Esta rifa ya no está disponible.' });
    const numbers = [...new Set(b.selections.map(Number))];
    const tickets = numbers.map(n => raffle.tickets.find(t => t.number === n));
    if (tickets.some(t => !t || t.status !== 'available')) return send(res, 409, { error: 'Uno o más números ya fueron reservados. Actualiza la página e inténtalo de nuevo.' });
    const reservationId = crypto.randomUUID();
    tickets.forEach(t => { t.status = 'reserved'; t.customer = b.name.trim(); t.phone = b.phone.trim(); t.reservedAt = new Date().toISOString(); t.reservationId = reservationId; });
    writeDb(db);
    return send(res, 201, { message: `Solicitud recibida para ${numbers.map(n => String(n).padStart(String(Math.max(raffle.count - 1, 10)).length, '0')).join(', ')}. El administrador confirmará el pago.` });
  }
  if (url.pathname.startsWith('/api/admin')) {
    const session = requireAdmin(req, res); if (!session) return;
    if (req.method === 'GET' && url.pathname === '/api/admin/backup') {
      const backup = { exportedAt: new Date().toISOString(), raffles: db.raffles };
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Disposition': `attachment; filename="rifas-respaldo-${new Date().toISOString().slice(0, 10)}.json"`, 'X-Content-Type-Options': 'nosniff' });
      return res.end(JSON.stringify(backup, null, 2));
    }
    if (req.method === 'GET' && url.pathname === '/api/admin') return send(res, 200, { username: session.username, csrf: session.csrf, raffles: db.raffles });
    if (req.method === 'POST' && url.pathname === '/api/admin/logout') {
      sessions.delete(cookies(req).rifa_session);
      return send(res, 200, { ok: true }, { 'Set-Cookie': 'rifa_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
    }
    if (req.method === 'POST' && url.pathname === '/api/admin/raffles') {
      const b = await readBody(req);
      if (!validText(b.name, 100) || !validText(b.prize, 160) || (b.description !== undefined && (typeof b.description !== 'string' || b.description.trim().length > 500)) || !Number.isInteger(Number(b.count)) || Number(b.count) < 10 || Number(b.count) > 1000 || !Number.isFinite(Number(b.price)) || Number(b.price) <= 0 || Number(b.price) > 100000) return send(res, 400, { error: 'Revisa los datos: usa de 10 a 1000 números y un precio entre S/ 0.01 y S/ 100 000.' });
      if (!validDate(b.drawDate)) return send(res, 400, { error: 'La fecha del sorteo no es válida.' });
      const raffle = { id: crypto.randomUUID(), name: b.name.trim(), prize: b.prize.trim(), description: (b.description || '').trim(), count: Number(b.count), price: Number(b.price), drawDate: b.drawDate || '', status: 'active', createdAt: new Date().toISOString(), tickets: Array.from({ length: Number(b.count) }, (_, i) => ({ number: i, status: 'available' })) };
      db.raffles.unshift(raffle); writeDb(db); return send(res, 201, { raffle });
    }
    const ticketMatch = url.pathname.match(/^\/api\/admin\/raffles\/([^/]+)\/tickets\/([^/]+)$/);
    if (req.method === 'PATCH' && ticketMatch) {
      const raffle = db.raffles.find(r => r.id === ticketMatch[1]); const ticket = raffle?.tickets.find(t => t.number === Number(ticketMatch[2]));
      if (!ticket) return send(res, 404, { error: 'Número no encontrado.' });
      if (raffle.winner) return send(res, 409, { error: 'El sorteo ya se realizó y sus números están cerrados.' });
      const b = await readBody(req);
      if (!['available', 'reserved', 'sold'].includes(b.status)) return send(res, 400, { error: 'Estado no válido.' });
      ticket.status = b.status; ticket.customer = b.status === 'available' ? '' : String(b.customer || ticket.customer || '').slice(0, 80); ticket.phone = b.status === 'available' ? '' : String(b.phone || ticket.phone || '').slice(0, 32); ticket.updatedAt = new Date().toISOString();
      if (b.status === 'available') { delete ticket.reservationId; delete ticket.reservedAt; }
      writeDb(db); return send(res, 200, { ticket });
    }
    const reservationMatch = url.pathname.match(/^\/api\/admin\/raffles\/([^/]+)\/reservations\/([^/]+)$/);
    if (req.method === 'POST' && reservationMatch) {
      const raffle = db.raffles.find(r => r.id === reservationMatch[1]);
      if (!raffle) return send(res, 404, { error: 'Rifa no encontrada.' });
      const b = await readBody(req);
      if (!['sold', 'available'].includes(b.status)) return send(res, 400, { error: 'Estado no válido.' });
      const tickets = raffle.tickets.filter(t => t.status === 'reserved' && t.reservationId === reservationMatch[2]);
      if (!tickets.length) return send(res, 404, { error: 'La reserva ya no está pendiente.' });
      tickets.forEach(t => {
        if (b.status === 'available') { t.status = 'available'; delete t.customer; delete t.phone; delete t.reservationId; delete t.reservedAt; }
        else { t.status = 'sold'; t.updatedAt = new Date().toISOString(); }
      });
      writeDb(db); return send(res, 200, { updated: tickets.length });
    }
    const drawMatch = url.pathname.match(/^\/api\/admin\/raffles\/([^/]+)\/draw$/);
    if (req.method === 'POST' && drawMatch) {
      const raffle = db.raffles.find(r => r.id === drawMatch[1]);
      if (!raffle) return send(res, 404, { error: 'Rifa no encontrada.' });
      if (raffle.status !== 'closed') return send(res, 409, { error: 'Cierra la rifa antes de realizar el sorteo.' });
      if (raffle.winner) return send(res, 409, { error: 'Esta rifa ya tiene un ganador registrado.' });
      if (raffle.tickets.some(t => t.status === 'reserved')) return send(res, 409, { error: 'Confirma o libera todas las reservas pendientes antes del sorteo.' });
      const eligible = raffle.tickets.filter(t => t.status === 'sold');
      if (!eligible.length) return send(res, 400, { error: 'Necesitas al menos un número vendido para sortear.' });
      const winningTicket = eligible[crypto.randomInt(eligible.length)];
      raffle.winner = { number: winningTicket.number, name: winningTicket.customer || 'Participante', drawnAt: new Date().toISOString(), eligibleCount: eligible.length };
      writeDb(db); return send(res, 200, { winner: raffle.winner });
    }
    const raffleMatch = url.pathname.match(/^\/api\/admin\/raffles\/([^/]+)$/);
    if (req.method === 'DELETE' && raffleMatch) {
      const index = db.raffles.findIndex(r => r.id === raffleMatch[1]);
      if (index === -1) return send(res, 404, { error: 'Rifa no encontrada.' });
      const raffle = db.raffles[index];
      if (raffle.tickets.some(t => t.status !== 'available') && !raffle.winner) return send(res, 409, { error: 'Solo puedes eliminar rifas sin números apartados o que ya fueron sorteadas. Descarga un respaldo antes.' });
      db.raffles.splice(index, 1); writeDb(db); return send(res, 200, { ok: true });
    }
    if (req.method === 'PATCH' && raffleMatch) {
      const raffle = db.raffles.find(r => r.id === raffleMatch[1]); if (!raffle) return send(res, 404, { error: 'Rifa no encontrada.' });
      const b = await readBody(req); if (!['active', 'closed'].includes(b.status)) return send(res, 400, { error: 'Estado no válido.' });
      if (raffle.winner && b.status === 'active') return send(res, 409, { error: 'No puedes reabrir una rifa que ya fue sorteada.' });
      raffle.status = b.status; writeDb(db); return send(res, 200, { raffle });
    }
  }
  return send(res, 404, { error: 'No encontrado.' });
}
function establishSession(res, username) {
  const token = crypto.randomBytes(32).toString('hex'); const csrf = crypto.randomBytes(24).toString('hex');
  sessions.set(token, { username, csrf, expires: Date.now() + SESSION_TTL });
  return send(res, 200, { username, csrf }, { 'Set-Cookie': `rifa_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL / 1000}` });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || HOST}`);
  if (url.pathname.startsWith('/api/')) {
    try {
      if (req.method === 'POST' || req.method === 'PATCH' || req.method === 'DELETE') {
        const previous = mutationTail; let release;
        mutationTail = new Promise(resolve => { release = resolve; });
        await previous;
        try { await api(req, res, url); } finally { release(); }
      } else await api(req, res, url);
    } catch (e) { if (!res.headersSent) send(res, 500, { error: 'No se pudo completar la operación.' }); console.error(e.message); }
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); return res.end(); }
  let requested;
  try { requested = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1)); }
  catch { res.writeHead(400); return res.end('Solicitud no válida'); }
  const file = path.resolve(PUBLIC, requested);
  if (!file.startsWith(PUBLIC + path.sep) && file !== path.join(PUBLIC, 'index.html')) return send(res, 403, { error: 'Prohibido.' });
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('No encontrado'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'Content-Security-Policy': "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'" }); res.end(data);
  });
});
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of sessions) if (v.expires < now) sessions.delete(k);
  for (const [k, v] of loginAttempts) if (v.blockedUntil < now && now - v.windowStart > 15 * 60 * 1000) loginAttempts.delete(k);
  for (const [k, v] of reservationAttempts) if (!v.some(t => now - t < 10 * 60 * 1000)) reservationAttempts.delete(k);
}, 30 * 60 * 1000).unref();
server.on('error', e => {
  if (e.code === 'EADDRINUSE') console.error(`El puerto ${PORT} ya está en uso. Puede que la web ya esté abierta: entra a http://${HOST}:${PORT} o cierra la otra ventana del servidor.`);
  else console.error(e.message);
  process.exit(1);
});
server.listen(PORT, HOST, () => console.log(`Rifas lista en http://${HOST}:${PORT}`));
