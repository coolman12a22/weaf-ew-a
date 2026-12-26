// CIRCUT online server.
//
// The server is authoritative. Every room runs its own copy of the game (the same
// public/index.html, loaded headless with jsdom). A move is accepted only if the
// game engine changes state for it, so illegal moves are refused on the server.
// Accepted moves form the room's action log. Clients rebuild the board by replaying
// that log, which is how reconnecting and undo both work.

const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const WebSocket = require('ws');
const { JSDOM } = require('jsdom');

const PORT = process.env.PORT || 3000;
const PAGE_PATH = path.join(__dirname, 'public', 'index.html');
const ACTION_TYPES = ['build', 'card', 'target', 'ability', 'end'];
const BUILD_KEYS = ['wire', 'adaptor', 'battery', 'solar', 'wind', 'light', 'fan', 'fridge', 'computer'];
const DROP_GRACE_MS = 90 * 1000;

const server = http.createServer((req, res) => {
  fs.readFile(PAGE_PATH, (err, data) => {
    if (err) { res.writeHead(500); return res.end('Server error'); }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(data);
  });
});

const wss = new WebSocket.Server({ server });
const queues = { 2: [], 3: [] };
const rooms = new Map();    // code -> room
const clients = new Map();  // socket -> { code, seat }

// ---------- Engine ----------
function makeEngine() {
  const page = fs.readFileSync(PAGE_PATH, 'utf8');
  const dom = new JSDOM(page, { runScripts: 'dangerously', url: 'http://localhost/' });
  const w = dom.window;
  w.WebSocket = function () { this.readyState = 0; this.send = () => {}; };
  return w;
}

function startEngine(room) {
  room.engine = makeEngine();
  room.engine.newGame(room.count, room.code);
}

// Rebuild the board from the log (used after undo).
function rebuild(room) {
  startEngine(room);
  for (const entry of room.log) room.engine.dispatch(entry.action);
}

function checkShape(action) {
  if (!action || !ACTION_TYPES.includes(action.type)) return 'Unknown action.';
  const validCell = Number.isInteger(action.i) && action.i >= 0 && action.i < 81;
  if (action.type === 'build') return BUILD_KEYS.includes(action.key) && validCell ? null : 'Bad build.';
  if (action.type === 'card') return ['steal', 'surge'].includes(action.key) ? null : 'That card needs a target.';
  if (action.type === 'target') return ['cut', 'shut'].includes(action.key) && validCell ? null : 'Bad target.';
  if (action.type === 'ability') return validCell ? null : 'Bad ability.';
  return null;
}

// Returns null if the move is accepted (and applied), or the reason it was refused.
function applyChecked(room, seat, action) {
  const shape = checkShape(action);
  if (shape) return shape;
  const eng = room.engine;
  if (eng.eval('S.over')) return 'The game is over.';
  if (eng.eval('S.turn') !== seat) return 'It is not your turn.';
  const before = eng.eval('stateKey()');
  eng.dispatch(action);
  if (eng.eval('stateKey()') === before) return 'Illegal move.';
  return null;
}

// ---------- Rooms ----------
function send(ws, msg) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    let s = '';
    for (let i = 0; i < 4; i++) s += chars[Math.floor(Math.random() * chars.length)];
    code = `CIRC-${s}`;
  } while (rooms.has(code));
  return code;
}

function newRoom(count) {
  const room = { code: makeCode(), count, players: [], tokens: [], dropTimers: {}, log: [], started: false, engine: null };
  rooms.set(room.code, room);
  return room;
}

function seatInRoom(ws, room) {
  const seat = room.players.length;
  room.players.push(ws);
  room.tokens.push(crypto.randomBytes(16).toString('hex'));
  clients.set(ws, { code: room.code, seat });
  if (room.players.length === room.count) {
    room.started = true;
    startEngine(room);
    room.players.forEach((p, s) => send(p, { type: 'start', room: room.code, count: room.count, seat: s, token: room.tokens[s] }));
  } else {
    room.players.forEach(p => send(p, { type: 'waiting', have: room.players.length, need: room.count, room: room.code }));
  }
}

function removeFromQueues(ws) {
  for (const n of Object.keys(queues)) queues[n] = queues[n].filter(w => w !== ws);
}

wss.on('connection', ws => {
  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }

    switch (m.type) {
      case 'create': {
        if (![2, 3].includes(m.count) || clients.has(ws)) return;
        seatInRoom(ws, newRoom(m.count));
        break;
      }
      case 'join': {
        const room = rooms.get(String(m.code || '').trim().toUpperCase());
        if (!room || room.started || room.players.includes(ws) || clients.has(ws)) {
          return send(ws, { type: 'error', msg: 'Room not found, full, or already started.' });
        }
        seatInRoom(ws, room);
        break;
      }
      case 'queue': {
        if (![2, 3].includes(m.count) || clients.has(ws)) return;
        const q = queues[m.count];
        if (q.includes(ws)) return;
        q.push(ws);
        if (q.length >= m.count) {
          const group = q.splice(0, m.count);
          const room = newRoom(m.count);
          group.forEach(w => seatInRoom(w, room));
        } else {
          send(ws, { type: 'waiting', have: q.length, need: m.count });
        }
        break;
      }
      case 'rejoin': {
        const room = rooms.get(String(m.code || ''));
        if (!room || !room.started) return send(ws, { type: 'error', msg: 'That game is no longer available.' });
        const seat = room.tokens.indexOf(m.token);
        if (seat < 0) return send(ws, { type: 'error', msg: 'Could not find your seat in that game.' });
        clearTimeout(room.dropTimers[seat]);
        room.players[seat] = ws;
        clients.set(ws, { code: room.code, seat });
        send(ws, { type: 'start', room: room.code, count: room.count, seat, token: room.tokens[seat] });
        send(ws, { type: 'resync', log: room.log });
        room.players.forEach((p, s) => { if (p && p !== ws) send(p, { type: 'back', seat }); });
        break;
      }
      case 'action': {
        const c = clients.get(ws);
        if (!c) return;
        const room = rooms.get(c.code);
        if (!room || !room.started) return;
        const reason = applyChecked(room, c.seat, m.action);
        if (reason) return send(ws, { type: 'error', msg: reason });
        room.log.push({ action: m.action, seat: c.seat });
        room.players.forEach(p => send(p, { type: 'action', action: m.action, seat: c.seat }));
        break;
      }
      case 'undo': {
        const c = clients.get(ws);
        if (!c) return;
        const room = rooms.get(c.code);
        if (!room || !room.started) return;
        const last = room.log[room.log.length - 1];
        if (!last || last.seat !== c.seat || last.action.type === 'end' || room.engine.eval('S.over')) {
          return send(ws, { type: 'error', msg: 'Nothing to undo.' });
        }
        room.log.pop();
        rebuild(room);
        room.players.forEach(p => send(p, { type: 'resync', log: room.log }));
        break;
      }
    }
  });

  ws.on('close', () => {
    removeFromQueues(ws);
    const c = clients.get(ws);
    if (!c) return;
    clients.delete(ws);
    const room = rooms.get(c.code);
    if (!room) return;

    if (!room.started) {
      // Waiting room: nothing to keep, so close it.
      rooms.delete(room.code);
      room.players.forEach(p => { if (p !== ws) { send(p, { type: 'left' }); clients.delete(p); } });
      return;
    }

    // Started game: keep the seat for a while so the player can reconnect.
    room.players[c.seat] = null;
    room.players.forEach(p => { if (p) send(p, { type: 'away', seat: c.seat }); });
    room.dropTimers[c.seat] = setTimeout(() => {
      if (room.players[c.seat]) return;
      rooms.delete(room.code);
      room.players.forEach(p => { if (p) { send(p, { type: 'left' }); clients.delete(p); } });
    }, DROP_GRACE_MS);
  });
});

// Keeps idle connections alive through proxies (Render closes idle sockets).
setInterval(() => {
  wss.clients.forEach(ws => { if (ws.readyState === WebSocket.OPEN) ws.ping(); });
}, 25000);

server.listen(PORT, () => console.log(`CIRCUT server on port ${PORT}`));
