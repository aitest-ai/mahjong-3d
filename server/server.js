// 連線伺服器：靜態檔＋WebSocket 房間
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room } from '../shared/room.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +process.env.PORT || 8818;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.md': 'text/markdown; charset=utf-8' };

const ROUTES = [
  ['/shared/', path.join(ROOT, 'shared')],
  ['/vendor/three/', path.join(ROOT, 'node_modules/three')],
  ['/docs/', path.join(ROOT, 'docs')],
  ['/', path.join(ROOT, 'public')],
];

const server = http.createServer((req, res) => {
  let url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/') url = '/index.html';
  if (url === '/health') { res.end('ok'); return; }
  for (const [prefix, dir] of ROUTES) {
    if (!url.startsWith(prefix)) continue;
    const file = path.join(dir, url.slice(prefix.length));
    if (!file.startsWith(dir)) break;
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(data);
    });
    return;
  }
  res.writeHead(404); res.end();
});

const rooms = new Map();      // code → Room
const clients = new Map();    // token → { ws, room }

function newCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c;
  do { c = Array.from({ length: 4 }, () => A[Math.floor(Math.random() * A.length)]).join(''); } while (rooms.has(c));
  return c;
}

function send(token, msg) {
  const c = clients.get(token);
  if (c?.ws?.readyState === 1) c.ws.send(JSON.stringify(msg));
}

const wss = new WebSocketServer({ server, path: '/ws' });
wss.on('connection', ws => {
  let token = null;
  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'hello') {
      token = String(m.token || Math.random().toString(36).slice(2)).slice(0, 40);
      const prev = clients.get(token);
      clients.set(token, { ws, room: prev?.room || null });
      const room = prev?.room && rooms.get(prev.room);
      if (room && room.isSpectator(token)) {
        send(token, { t: 'joined', code: room.code, seat: -1, spectator: true, room: room.lobbyInfo() });
        room.reconnect(token, token);
      } else if (room && room.seatOf(token) >= 0) {
        room.reconnect(token, token);
        send(token, { t: 'joined', code: room.code, seat: room.seatOf(token), room: room.lobbyInfo() });
      } else send(token, { t: 'welcome' });
      return;
    }
    if (!token) return;
    const me = clients.get(token);
    if (m.t === 'create') {
      leave(token);
      const code = newCode();
      const room = new Room({ code, opts: m.opts, send });
      rooms.set(code, room);
      me.room = code;
      const seat = room.addHuman(token, m.name, m.avatar);
      send(token, { t: 'joined', code, seat, room: room.lobbyInfo() });
      return;
    }
    if (m.t === 'join') {
      const room = rooms.get(String(m.code || '').toUpperCase());
      if (!room) return send(token, { t: 'error', msg: '找不到這個房間代碼' });
      leave(token);
      const full = room.seats.every(s => s && s.type === 'human');
      if (m.spectate || room.game || full) {
        if (!room.addSpectator(token, m.name, m.avatar)) return send(token, { t: 'error', msg: '觀眾太多了' });
        me.room = room.code;
        send(token, { t: 'joined', code: room.code, seat: -1, spectator: true, room: room.lobbyInfo() });
        return;
      }
      const seat = room.addHuman(token, m.name, m.avatar);
      if (seat < 0) return send(token, { t: 'error', msg: '房間滿了' });
      me.room = room.code;
      send(token, { t: 'joined', code: room.code, seat, room: room.lobbyInfo() });
      return;
    }
    if (m.t === 'leave') { leave(token); send(token, { t: 'left' }); return; }
    if (m.t === 'list') {
      const list = [...rooms.values()].filter(r => r.seats.some(s => s?.type === 'human' && s.connected !== false)).slice(0, 20).map(r => ({ code: r.code, variant: r.opts.variant, players: r.seats.filter(Boolean).length, started: !!r.game, watchers: r.spectators.size, host: r.seats.find(s => s?.id === r.host)?.name }));
      send(token, { t: 'rooms', list });
      return;
    }
    const room = me.room && rooms.get(me.room);
    if (room) room.handle(token, m);
  });
  ws.on('close', () => {
    if (!token) return;
    const c = clients.get(token);
    if (c?.ws !== ws) return;
    const room = c.room && rooms.get(c.room);
    if (room) {
      room.disconnect(token);
      cleanup(room);
    }
  });
});

function leave(token) {
  const c = clients.get(token);
  const room = c?.room && rooms.get(c.room);
  if (!room) return;
  room.disconnect(token);
  if (!room.game) room.seats = room.seats.map(s => (s?.id === token ? null : s));
  c.room = null;
  cleanup(room);
}

function cleanup(room) {
  const live = room.seats.some(s => s?.type === 'human' && s.connected !== false);
  if (!live) {
    // 給斷線的人兩分鐘回來
    setTimeout(() => {
      if (!room.seats.some(s => s?.type === 'human' && s.connected !== false)) { room.destroy(); rooms.delete(room.code); }
    }, 120000);
  }
}

server.listen(PORT, () => console.log(`麻將伺服器 http://localhost:${PORT}`));
