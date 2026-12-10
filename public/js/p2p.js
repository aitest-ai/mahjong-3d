// 沒有伺服器時（例如 GitHub Pages）的連線方式：
// 房主的瀏覽器跑房間邏輯，其他人用 WebRTC（PeerJS 免費信令伺服器）連過來。
import { Room } from '../shared/room.js';

const PREFIX = 'jsqds3d-';
const LIB = 'https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.5/peerjs.min.js';

let libP = null;
function loadLib() {
  if (window.Peer) return Promise.resolve();
  if (!libP) libP = new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = LIB; s.onload = ok; s.onerror = () => fail(new Error('無法載入 PeerJS'));
    document.head.append(s);
  });
  return libP;
}

function newCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 4 }, () => A[Math.floor(Math.random() * A.length)]).join('');
}

// 房主：開房間並當「伺服器」
export async function hostRoom({ token, name, avatar, opts, onMsg, onError }) {
  await loadLib();
  for (let tries = 0; tries < 5; tries++) {
    const code = newCode();
    const peer = new window.Peer(PREFIX + code);
    const ok = await new Promise(res => {
      peer.on('open', () => res(true));
      peer.on('error', e => { if (e.type === 'unavailable-id') res(false); else { onError?.(e); res(false); } });
    });
    if (!ok) { peer.destroy(); continue; }
    const conns = new Map(); // token → conn
    const send = (t, m) => {
      if (t === token) setTimeout(() => onMsg(m), 0);
      else { const c = conns.get(t); if (c?.open) c.send(m); }
    };
    const room = new Room({ code, opts, send });
    room.addHuman(token, name, avatar);
    peer.on('connection', conn => {
      let tk = null;
      conn.on('data', m => {
        if (!m || typeof m !== 'object') return;
        if (m.t === 'hello') {
          tk = String(m.token || conn.peer).slice(0, 40);
          conns.set(tk, conn);
          if (room.isSpectator(tk)) { send(tk, { t: 'joined', code, seat: -1, spectator: true, room: room.lobbyInfo() }); room.reconnect(tk, tk); }
          else if (room.seatOf(tk) >= 0) { room.reconnect(tk, tk); send(tk, { t: 'joined', code, seat: room.seatOf(tk), room: room.lobbyInfo() }); }
          else send(tk, { t: 'welcome' });
          return;
        }
        if (!tk) return;
        if (m.t === 'join') {
          const full = room.seats.every(x => x && x.type === 'human');
          if (m.spectate || room.game || full) {
            if (!room.addSpectator(tk, m.name, m.avatar)) return send(tk, { t: 'error', msg: '觀眾太多了' });
            return send(tk, { t: 'joined', code, seat: -1, spectator: true, room: room.lobbyInfo() });
          }
          const seat = room.addHuman(tk, m.name, m.avatar);
          if (seat < 0) return send(tk, { t: 'error', msg: '房間滿了' });
          send(tk, { t: 'joined', code, seat, room: room.lobbyInfo() });
          return;
        }
        if (m.t === 'leave') { room.disconnect(tk); if (!room.game) room.seats = room.seats.map(s => (s?.id === tk ? null : s)); room.broadcastLobby(); return; }
        room.handle(tk, m);
      });
      conn.on('close', () => { if (tk && conns.get(tk) === conn) { conns.delete(tk); room.disconnect(tk); } });
    });
    peer.on('disconnected', () => { try { peer.reconnect(); } catch { /* 忽略 */ } });
    onMsg({ t: 'joined', code, seat: 0, room: room.lobbyInfo() });
    return {
      code,
      send: m => room.handle(token, m),
      close: () => { room.destroy(); peer.destroy(); },
    };
  }
  throw new Error('開房失敗，請再試一次');
}

// 玩家：連到房主
export async function joinRoom({ code, token, name, avatar, spectate, onMsg, onClose, onError }) {
  await loadLib();
  const peer = new window.Peer();
  await new Promise((res, rej) => { peer.on('open', res); peer.on('error', rej); });
  // 用預設的 binary 序列化：大訊息會自動切塊（json 模式超過約 16KB 會直接丟掉）
  const conn = peer.connect(PREFIX + code.toUpperCase(), { reliable: true });
  let opened = false;
  peer.on('error', e => onError?.(e.type === 'peer-unavailable' ? new Error('找不到這個房間（房主可能已離開）') : e));
  conn.on('open', () => { opened = true; conn.send({ t: 'hello', token }); });
  conn.on('data', m => {
    if (m.t === 'welcome') conn.send({ t: 'join', code, name, avatar, spectate });
    onMsg(m);
  });
  conn.on('close', () => onClose?.(opened));
  return {
    code,
    send: m => { if (conn.open) conn.send(m); },
    close: () => { try { conn.send({ t: 'leave' }); } catch { /* 忽略 */ } setTimeout(() => peer.destroy(), 200); },
  };
}
