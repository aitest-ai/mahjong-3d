// 房間：座位、計時、電腦玩家、聊天。伺服器和單機模式共用。
import { Game } from './game.js';
import { decide, hint } from './ai.js';

export const BOT_PROFILES = [
  { name: '阿嬤', avatar: '👵', style: 'normal', trait: 'defense', lines: { win: ['阿嬤年輕時是麻將社社長喔', '呵呵，胡了胡了'], lose: ['唉唷，老花眼看錯了', '阿嬤不跟你們計較'], call: ['這張阿嬤要了！', '等這張很久了'], riichi: ['嘿嘿，要小心囉'] } },
  { name: '雀神小明', avatar: '😎', style: 'hard', trait: 'speed', lines: { win: ['就這？', '雀神不是叫假的'], lose: ['運氣而已啦', '下一把讓你看看'], call: ['謝啦！', '碰碰碰'], riichi: ['我要開始認真了'] } },
  { name: '機器貓', avatar: '🤖', style: 'normal', trait: 'balanced', lines: { win: ['計算完畢，胡牌機率 100%', '嗶嗶，勝利'], lose: ['錯誤：對手太強', '重新計算中……'], call: ['偵測到有用的牌', '嗶！'], riichi: ['進入聽牌模式'] } },
  { name: '新手小美', avatar: '🐣', style: 'easy', trait: 'chaos', lines: { win: ['咦？我胡了嗎？！', '哇真的胡了！'], lose: ['嗚嗚怎麼又是我', '我還在學啦'], call: ['這樣可以碰嗎？', '我碰！應該對吧'], riichi: ['我好像快胡了'] } },
  { name: '麻將王阿德', avatar: '🧔', style: 'hard', trait: 'value', lines: { win: ['老江湖了啦', '牌桌如人生'], lose: ['這把讓你', '少年仔不錯喔'], call: ['來來來', '這張剛好'], riichi: ['聽了，各位保重'] } },
  { name: '貓咪喵喵', avatar: '🐱', style: 'easy', trait: 'speed', lines: { win: ['喵！', '喵喵喵～（得意）'], lose: ['喵嗚……', '（舔爪子）'], call: ['喵！（伸爪）'], riichi: ['（尾巴豎起來）'] } },
];

const rand = a => a[Math.floor(Math.random() * a.length)];

export class Room {
  constructor({ code = 'LOCAL', opts = {}, send, botDelay = 650 }) {
    this.code = code;
    this.opts = { variant: 'taiwan', hands: 4, fun: {}, difficulty: 'normal', turnTime: 25, ...opts };
    this.send = send; // (clientId, msg)
    this.seats = [null, null, null, null];
    this.host = null;
    this.game = null;
    this.timer = null;
    this.botDelay = botDelay;
    this.deadline = 0;
    this.usedProfiles = new Set();
    this.spectators = new Map(); // id → { name, avatar, follow, connected }
  }

  lobbyInfo() {
    return {
      code: this.code, opts: this.opts, host: this.host, started: !!this.game,
      seats: this.seats.map(s => s && { name: s.name, avatar: s.avatar, bot: s.type === 'bot', connected: s.connected !== false, difficulty: s.difficulty, trait: s.trait }),
      spectators: [...this.spectators.values()].filter(v => v.connected).map(v => ({ name: v.name, avatar: v.avatar })),
    };
  }
  broadcastLobby() {
    for (const s of this.seats) if (s?.type === 'human') this.send(s.id, { t: 'lobby', room: this.lobbyInfo() });
    for (const [id, v] of this.spectators) if (v.connected) this.send(id, { t: 'lobby', room: this.lobbyInfo() });
  }

  // ---------- 觀戰 ----------
  addSpectator(id, name, avatar) {
    if (this.spectators.size >= 20 && !this.spectators.has(id)) return false;
    this.spectators.set(id, { name: name || '觀眾', avatar: avatar || '👀', follow: 0, connected: true });
    this.broadcastLobby();
    if (this.game) this.sendSpectatorState(id, []);
    return true;
  }
  isSpectator(id) { return this.spectators.has(id); }
  spectatorView(v) {
    // 預設看不到手牌（避免場外報牌）；房主開了「觀戰可看手牌」或全電腦對打才全攤
    const all = !!this.opts.spectatorHands || !this.humans().length;
    const view = this.game.view(all ? v.follow : -1, this.names(), all);
    return { ...view, seat: v.follow, spectator: true, spectatorHands: all, spectatorCount: this.spectators.size };
  }
  // 看得到手牌又有真人在打時延遲送出，讓場外報牌來不及
  spectatorDelayMs() {
    const all = !!this.opts.spectatorHands || !this.humans().length;
    return all && this.humans().length ? Math.max(0, +this.opts.spectatorDelay || 0) * 1000 : 0;
  }
  sendSpectatorState(id, events) {
    const v = this.spectators.get(id);
    if (!v?.connected || !this.game) return;
    const view = { ...this.spectatorView(v), spectatorDelay: this.spectatorDelayMs() / 1000 };
    const msg = { t: 'state', view, events, timeLeft: 0 };
    const ms = this.spectatorDelayMs();
    if (ms) setTimeout(() => { if (this.spectators.get(id)?.connected) this.send(id, msg); }, ms);
    else this.send(id, msg);
  }

  addHuman(id, name, avatar) {
    const i = this.seats.findIndex(s => !s);
    if (i < 0) return -1;
    this.seats[i] = { type: 'human', id, name: name || `玩家${i + 1}`, avatar: avatar || '🙂', connected: true };
    if (!this.host) this.host = id;
    this.broadcastLobby();
    return i;
  }

  addBot(difficulty) {
    const i = this.seats.findIndex(s => !s);
    if (i < 0) return -1;
    // 闖關模式可以指定對手（含 BOSS）
    const custom = this.opts.botList?.[this.botListIdx || 0];
    if (custom) {
      this.botListIdx = (this.botListIdx || 0) + 1;
      const lines = { ...BOT_PROFILES[2].lines, ...(custom.lines || {}) };
      let name = custom.name;
      if (this.usedProfiles.has(name)) name += ' Ⅱ';
      this.usedProfiles.add(name);
      this.seats[i] = { type: 'bot', name, avatar: custom.avatar, profile: { ...custom, lines }, trait: custom.trait || 'balanced', difficulty: custom.difficulty || difficulty || this.opts.difficulty || 'normal', boss: !!custom.boss };
      this.broadcastLobby();
      return i;
    }
    const pool = BOT_PROFILES.filter(p => !this.usedProfiles.has(p.name));
    const p = rand(pool.length ? pool : BOT_PROFILES);
    this.usedProfiles.add(p.name);
    this.seats[i] = { type: 'bot', name: p.name, avatar: p.avatar, profile: p, trait: this.opts.botTrait && this.opts.botTrait !== 'mix' ? this.opts.botTrait : p.trait || 'balanced', difficulty: difficulty || this.opts.difficulty || p.style };
    this.broadcastLobby();
    return i;
  }

  removeSeat(i) {
    const s = this.seats[i];
    if (!s || this.game) return;
    if (s.type === 'bot') this.usedProfiles.delete(s.name);
    this.seats[i] = null;
    this.broadcastLobby();
  }

  seatOf(id) { return this.seats.findIndex(s => s?.type === 'human' && s.id === id); }
  humans() { return this.seats.map((s, i) => (s?.type === 'human' ? i : -1)).filter(i => i >= 0); }
  names() { return this.seats.map(s => s && { name: s.name, avatar: s.avatar, bot: s.type === 'bot', connected: s.connected !== false, trait: s.trait }); }

  start() {
    while (this.seats.some(s => !s)) this.addBot();
    const seed = this.opts.seed;
    this.game = new Game({ variant: this.opts.variant, hands: this.opts.hands, fun: this.opts.fun, minFan: this.opts.minFan, gbMinFan: this.opts.gbMinFan, ...(seed != null ? { seed } : {}) });
    // 每日牌局：同一天大家的牌牆、莊家都一樣
    this.game.dealer = seed != null ? seed % 4 : Math.floor(Math.random() * 4);
    this.game.startHand();
    this.step();
  }

  // 是否由電腦代打（電腦或斷線的真人）
  isAuto(i) { const s = this.seats[i]; return s.type === 'bot' || s.connected === false; }

  step() {
    const g = this.game;
    const events = g.takeLog();
    this.reactToEvents(events);
    this.record(events);
    clearTimeout(this.timer);
    const pending = [0, 1, 2, 3].filter(i => g.actions(i).length);
    const autoPending = pending.filter(i => this.isAuto(i));
    const humanPending = pending.filter(i => !this.isAuto(i));
    const fun = this.opts.fun || {};
    let limit = (fun.speed ? 6 : this.opts.turnTime) * 1000;
    if (g.phase === 'end') limit = 30000;
    if (g.phase === 'exchange' || g.phase === 'dingque') limit = Math.max(limit, 20000);
    if (g.phase === 'qiangjin') limit = Math.max(limit, 10000);
    const startEvent = events.find(e => e.type === 'handStart');
    const extra = startEvent ? (startEvent.event ? 4200 : 1400) : 0;
    // 同一個決策點不重設倒數（電腦先回應時不會延長真人的時間）
    const key = [g.handNo, g.phase, g.turn, g.claim?.tile?.id ?? '', g.turnCount?.join(), g.drawnId ?? '', humanPending.join()].join('|');
    if (!humanPending.length) this.deadline = 0;
    else if (key !== this.deadlineKey || !this.deadline) this.deadline = Date.now() + limit + extra;
    this.deadlineKey = key;
    this.broadcastState(events);

    if (g.phase === 'end') {
      // 電腦自動準備；所有真人按下一局或時間到
      for (const i of autoPending) g.act(i, { type: 'next' });
      if (g.allReady(this.humans().filter(i => !this.isAuto(i)))) {
        this.timer = setTimeout(() => this.nextHand(), this.humans().length ? 400 : 2500);
      } else this.timer = setTimeout(() => this.nextHand(), limit);
      return;
    }
    if (autoPending.length) {
      const i = autoPending[0];
      let delay = this.botDelay * (0.7 + Math.random() * 0.6) + extra;
      if (g.phase === 'claim') delay *= 0.6;
      if (humanPending.length && g.phase === 'claim') delay = Math.min(delay, 500);
      this.timer = setTimeout(() => {
        const a = decide(g, i, this.seats[i].difficulty || 'normal', this.seats[i].trait || 'balanced');
        if (a) g.act(i, a);
        this.step();
      }, delay);
      return;
    }
    if (humanPending.length) {
      this.timer = setTimeout(() => {
        for (const i of humanPending) {
          const acts = g.actions(i);
          if (!acts.length) continue;
          let a;
          const pass = acts.find(x => x.type === 'pass');
          const disc = acts.filter(x => x.type === 'discard');
          if (pass) a = pass;
          else if (disc.length) a = disc.find(x => x.id === g.drawnId) || disc[disc.length - 1];
          else a = decide(g, i, 'normal');
          g.act(i, a);
        }
        this.step();
      }, this.deadline - Date.now());
    }
  }

  nextHand() {
    const g = this.game;
    clearTimeout(this.timer);
    if (g.over) {
      const final = g.players.map((p, i) => ({ seat: i, points: p.points, name: this.seats[i].name, avatar: this.seats[i].avatar })).sort((a, b) => b.points - a.points);
      for (const i of this.humans()) this.send(this.seats[i].id, { t: 'gameOver', final });
      for (const [id, v] of this.spectators) if (v.connected) this.send(id, { t: 'gameOver', final, spectator: true });
      this.game = null;
      this.broadcastLobby();
      return;
    }
    g.startHand();
    this.step();
  }

  // 回放：每一步存一份全知視角（只在有人要看時才傳出去）
  record(events) {
    const g = this.game;
    if (events.some(e => e.type === 'handStart')) this.history = [];
    const key = events.filter(e => ['draw', 'discard', 'call', 'flower', 'win', 'exhaust', 'skill', 'gold', 'exchangeDone', 'queDone', 'riichi', 'handStart', 'handEnd'].includes(e.type));
    if (!key.length) return;
    const lite = key.map(e => ({ type: e.type, seat: e.seat, call: e.call, tile: e.tile, skill: e.skill, tsumo: e.tsumo, from: e.from, results: e.results?.map(r => ({ seat: r.seat, label: r.label, tsumo: r.tsumo })) }));
    (this.history ||= []).push({ view: g.view(0, this.names(), true), events: lite });
    if (this.history.length > 600) this.history.shift();
  }

  sendReplay(id) {
    const g = this.game;
    // 分段送（點對點連線一則訊息太大會失敗）
    const frames = this.history || [];
    const total = Math.max(1, Math.ceil(frames.length / 10));
    for (let k = 0; k < total; k++) this.send(id, { t: 'replay', part: k, total, frames: frames.slice(k * 10, k * 10 + 10) });
    // 正在看回放就多給兩分鐘再開下一局
    if (g && !this.isSpectator(id) && g.phase === 'end' && !g.allReady(this.humans().filter(i => !this.isAuto(i)))) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.nextHand(), 120000);
      this.deadline = Date.now() + 120000;
      this.broadcastState([]);
    }
  }

  broadcastState(events) {
    const names = this.names();
    for (const i of this.humans()) {
      const s = this.seats[i];
      if (s.connected === false) continue;
      this.send(s.id, { t: 'state', view: this.game.view(i, names), events, timeLeft: this.deadline ? this.deadline - Date.now() : 0 });
    }
    for (const id of this.spectators.keys()) this.sendSpectatorState(id, events);
  }

  reactToEvents(events) {
    for (const e of events) {
      if (e.type === 'win') {
        for (const r of e.results) this.botSay(r.seat, 'win', 0.8);
        if (e.from != null) this.botSay(e.from, 'lose', 0.6);
      } else if (e.type === 'call' && ['pon', 'kan', 'chi'].includes(e.call)) this.botSay(e.seat, 'call', 0.25);
      else if (e.type === 'riichi') this.botSay(e.seat, 'riichi', 0.6);
    }
  }

  botSay(i, kind, p) {
    const s = this.seats[i];
    if (s?.type !== 'bot' || Math.random() > p) return;
    const text = rand(s.profile.lines[kind] || ['…']);
    setTimeout(() => this.broadcast({ t: 'chat', seat: i, name: s.name, avatar: s.avatar, text }), 700 + Math.random() * 800);
  }

  broadcast(msg) {
    for (const i of this.humans()) if (this.seats[i].connected !== false) this.send(this.seats[i].id, msg);
    for (const [id, v] of this.spectators) if (v.connected) this.send(id, msg);
  }

  handle(id, m) {
    const i = this.seatOf(id);
    if (m.t === 'addBot' && id === this.host && !this.game) return this.addBot(m.difficulty);
    if (m.t === 'removeSeat' && id === this.host && !this.game) return this.removeSeat(m.seat);
    if (m.t === 'setOpts' && id === this.host && !this.game) { this.opts = { ...this.opts, ...m.opts }; return this.broadcastLobby(); }
    if (m.t === 'start' && id === this.host && !this.game) return this.start();
    if (this.isSpectator(id)) {
      const v = this.spectators.get(id);
      if (m.t === 'follow') { v.follow = ((+m.seat % 4) + 4) % 4; this.sendSpectatorState(id, []); }
      else if (m.t === 'chat') this.broadcast({ t: 'chat', seat: null, name: '👀' + v.name, avatar: v.avatar, text: String(m.text).slice(0, 80) });
      else if (m.t === 'replay') this.sendReplay(id);
      return;
    }
    if (i < 0) return;
    if (m.t === 'act' && this.game) {
      if (this.game.act(i, m.action)) this.step();
      else this.send(id, { t: 'error', msg: '這個動作現在不行' });
    } else if (m.t === 'chat') {
      this.broadcast({ t: 'chat', seat: i, name: this.seats[i].name, avatar: this.seats[i].avatar, text: String(m.text).slice(0, 80) });
    } else if (m.t === 'emote') {
      this.broadcast({ t: 'emote', seat: i, emoji: String(m.emoji).slice(0, 4), target: m.target });
      // 被丟東西的電腦有時會回嘴
      const tg = this.seats[m.target];
      if (tg?.type === 'bot' && Math.random() < 0.5) setTimeout(() => this.broadcast({ t: 'emote', seat: m.target, emoji: rand(['😤', '🍅', '💢', '😂', '🌹']), target: i }), 900);
    } else if (m.t === 'replay') {
      this.sendReplay(id);
    } else if (m.t === 'hint' && this.game) {
      const h = hint(this.game, i);
      this.send(id, { t: 'hint', id: h?.id ?? null });
    }
  }

  disconnect(id) {
    if (this.spectators.has(id)) { this.spectators.delete(id); this.broadcastLobby(); return; }
    const i = this.seatOf(id);
    if (i < 0) return;
    if (!this.game) { this.seats[i] = null; if (this.host === id) this.host = this.seats.find(s => s?.type === 'human')?.id || null; this.broadcastLobby(); return; }
    this.seats[i].connected = false;
    this.broadcast({ t: 'chat', seat: i, name: '系統', avatar: '📢', text: `${this.seats[i].name} 斷線了，先由電腦代打` });
    this.step();
  }

  reconnect(oldId, newId) {
    const i = this.seatOf(oldId);
    if (i < 0 && this.spectators.has(oldId)) { const v = this.spectators.get(oldId); this.spectators.delete(oldId); this.spectators.set(newId, { ...v, connected: true }); if (this.game) this.sendSpectatorState(newId, []); else this.broadcastLobby(); return -2; }
    if (i < 0) return -1;
    this.seats[i].id = newId;
    this.seats[i].connected = true;
    if (this.host === oldId) this.host = newId;
    this.broadcast({ t: 'chat', seat: i, name: '系統', avatar: '📢', text: `${this.seats[i].name} 回來了` });
    if (this.game) this.step(); else this.broadcastLobby();
    return i;
  }

  destroy() { clearTimeout(this.timer); }
}
