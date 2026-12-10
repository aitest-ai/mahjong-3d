// 麻將引擎：純邏輯，前後端共用。房間（room.js）負責計時、電腦玩家與傳送。
import { buildTileSet, makeRng, sortTiles, idx, isFlower, isHonor, tileName, toCounts } from './tiles.js';
import { winShapes, waits, shanten, splitWild, isStandardWin } from './hand.js';
import { buildRules, WHEEL_EVENTS, SKILLS } from './variants.js';
import { scoreWin } from './scoring.js';

const WINDS = ['z1', 'z2', 'z3', 'z4'];
const SKILL_KEYS = Object.keys(SKILLS);

export class Game {
  constructor(opts) {
    this.opts = {
      variant: 'taiwan', hands: 4, fun: {}, seed: Date.now() & 0xffffffff, ...opts,
    };
    this.rules = buildRules(this.opts.variant, this.opts);
    this.rng = makeRng(this.opts.seed);
    this.players = [0, 1, 2, 3].map(i => ({ points: this.rules.startPoints }));
    this.dealer = 0;
    this.renchan = 0;
    this.passes = 0;
    this.handNo = 0;
    this.riichiPot = 0;
    this.phase = 'idle';
    this.log = [];
    this.over = false;
  }

  emit(e) { this.log.push({ ...e, t: this.log.length }); }
  takeLog() { const l = this.log; this.log = []; return l; }

  seatWindIndex(s) { return (s - this.dealer + 4) % 4; }
  seatWind(s) { return WINDS[this.seatWindIndex(s)]; }
  roundWind() { return WINDS[Math.floor(this.passes / 4) % 4]; }
  doraIndicators() { return (this.doraInd || []).map(i => this.deadWall[i]).filter(Boolean); }
  uraIndicators() { return (this.doraInd || []).map(i => this.deadWall[i + 1]).filter(Boolean); }
  isFlowerTile(t) { return isFlower(t.c) || (this.rules.honorsAreFlowers && isHonor(t.c)); }
  active(s) { return !this.seats[s].done; }
  activeSeats() { return [0, 1, 2, 3].filter(s => this.active(s)); }
  liveCount() { return this.wall.length - (this.rules.reserve || 0); }

  // ================= 開局 =================
  startHand() {
    const R = this.rules;
    this.handNo++;
    this.phase = 'deal';
    const ev = this.opts.fun.wheel ? WHEEL_EVENTS[Math.floor(this.rng() * WHEEL_EVENTS.length)] : null;
    this.event = ev ? ev.key : null;
    this.hr = { ...R, wildCodes: [...R.wildCodes] };
    if (this.event === 'redWild') {
      if (R.honors && !R.honorsAreFlowers && !R.knitted && !this.hr.wildCodes.includes('z5')) this.hr.wildCodes.push('z5');
      else this.event = 'calm';
    }
    const tiles = buildTileSet(R, this.rng);
    this.wall = tiles;
    this.deadWall = [];
    this.doraInd = null;
    if (R.deadWall) {
      this.deadWall = this.wall.splice(this.wall.length - R.deadWall, R.deadWall);
      this.doraInd = [4];
      this.kanCount = 0;
    }
    this.seats = [0, 1, 2, 3].map(() => ({
      hand: [], melds: [], discards: [], flowers: [], riichi: false, ippatsu: false,
      que: null, done: false, furitenTemp: false, skills: [], peek: null, mind: null,
      luckyNext: false, stealthNext: false, usedSkillThisTurn: false, winInfo: null,
    }));
    this.turnCount = [0, 0, 0, 0];
    this.noCallsYet = true;
    this.lastDiscard = null;
    this.claim = null;
    this.drawnId = null;
    this.results = [];
    this.kanPay = [0, 0, 0, 0];
    this.handDeltas = [0, 0, 0, 0];
    this.gold = null;
    this.goldTile = null;
    this.afterKan = false;
    this.ready = new Set();
    if (this.opts.fun.skills) {
      const n = 2 + (this.event === 'gift' ? 1 : 0);
      for (const P of this.seats) for (let k = 0; k < n; k++) P.skills.push(this.randSkill());
    } else if (this.event === 'gift') this.event = 'calm';

    for (let r = 0; r < R.handSize; r++) for (let k = 0; k < 4; k++) this.seats[(this.dealer + k) % 4].hand.push(this.wall.shift());
    this.emit({ type: 'handStart', handNo: this.handNo, dealer: this.dealer, event: this.event });
    for (let k = 0; k < 4; k++) this.replaceFlowers((this.dealer + k) % 4, true);
    if (R.gold) this.revealGold();
    for (const P of this.seats) P.hand = sortTiles(P.hand, this.hr.wildCodes);

    if (R.exchange3) { this.phase = 'exchange'; this.exDir = 1 + Math.floor(this.rng() * 3); this.exPicks = {}; return; }
    if (R.dingque) { this.phase = 'dingque'; return; }
    this.beginPlay();
  }

  randSkill() { return SKILL_KEYS[Math.floor(this.rng() * SKILL_KEYS.length)]; }

  // 技能卡模式：槓牌多拿一張（最多 4 張）
  kanBonus(s) {
    const P = this.seats[s];
    if (!this.opts.fun.skills || P.skills.length >= 4) return;
    const k = this.randSkill();
    P.skills.push(k);
    this.emit({ type: 'skillGain', seat: s, skill: k });
  }

  revealGold() {
    while (true) {
      const t = this.wall.pop();
      if (this.isFlowerTile(t)) { this.seats[this.dealer].flowers.push(t); this.emit({ type: 'flower', seat: this.dealer, tile: t }); continue; }
      this.goldTile = t;
      this.gold = t.c;
      this.hr.wildCodes.push(t.c);
      this.emit({ type: 'gold', tile: t });
      break;
    }
  }

  replaceFlowers(s, initial = false) {
    const P = this.seats[s];
    let found = true;
    while (found) {
      found = false;
      for (const t of P.hand.slice()) {
        if (this.isFlowerTile(t)) {
          P.hand = P.hand.filter(x => x !== t);
          P.flowers.push(t);
          const r = this.wall.pop();
          if (!r) return;
          P.hand.push(r);
          if (!initial) this.drawnId = r.id;
          this.emit({ type: 'flower', seat: s, tile: t });
          found = true;
        }
      }
    }
  }

  beginPlay() {
    this.phase = 'play';
    this.turn = this.dealer;
    // 福州：搶金
    if (this.rules.gold && this.goldTile) {
      const cand = [];
      for (let s = 0; s < 4; s++) {
        if (s === this.dealer) continue;
        const P = this.seats[s];
        if (winShapes(P.hand.concat([this.goldTile]), this.hr, 0).length) cand.push(s);
      }
      if (cand.length) {
        this.phase = 'qiangjin';
        this.claim = { opts: Object.fromEntries(cand.map(s => [s, [{ type: 'qiangjin' }, { type: 'pass' }]])), resp: {} };
        return;
      }
    }
    // 莊家已有手牌，直接摸第一張
    this.draw(this.dealer);
  }

  // ================= 摸牌 =================
  draw(s, fromBack = false) {
    const P = this.seats[s];
    this.turn = s;
    this.phase = 'turn';
    P.usedSkillThisTurn = false;
    if (!P.riichi) P.furitenTemp = false;
    if ((!fromBack && this.liveCount() <= 0) || this.wall.length === 0) return this.exhaust();
    if (!fromBack && P.luckyNext && this.liveCount() >= 3) {
      P.luckyNext = false;
      this.phase = 'lucky';
      this.lucky = { seat: s, choices: this.wall.splice(0, 3) };
      this.emit({ type: 'lucky', seat: s });
      return;
    }
    let t;
    if (fromBack) {
      if (this.rules.deadWall) {
        t = this.deadWall.shift();
        if (this.wall.length) this.deadWall.push(this.wall.pop());
        this.doraInd = this.doraInd.map(i => i - 1);
        if (this.doraInd.length < 5) this.doraInd.push(this.doraInd[this.doraInd.length - 1] + 2);
      } else t = this.wall.pop();
    } else t = this.wall.shift();
    this.giveDrawn(s, t, fromBack);
  }

  giveDrawn(s, t, fromBack) {
    const P = this.seats[s];
    if (this.isFlowerTile(t)) {
      P.flowers.push(t);
      this.emit({ type: 'flower', seat: s, tile: t });
      if (this.rules.key === 'taiwan') {
        if (P.flowers.filter(x => isFlower(x.c)).length === 8) return this.win([s], { tsumo: true, special: 'baxian', tile: null });
        if (P.flowers.length === 7) {
          const o = [0, 1, 2, 3].find(x => x !== s && this.seats[x].flowers.length === 1);
          if (o != null) return this.win([s], { tsumo: true, special: 'qiqiangyi', tile: null });
        }
      }
      return this.draw(s, true);
    }
    P.hand.push(t);
    this.drawnId = t.id;
    this.rinshan = fromBack;
    this.emit({ type: 'draw', seat: s, id: t.id, fromBack });
    if (P.peek) P.peek = null;
  }

  // ================= 合法動作 =================
  actions(s) {
    const P = this.seats?.[s];
    if (!P) return [];
    const R = this.rules;
    if (this.phase === 'end') return this.ready.has(s) ? [] : [{ type: 'next' }];
    if (this.phase === 'exchange') {
      if (this.exPicks[s]) return [];
      return [{ type: 'exchange' }];
    }
    if (this.phase === 'dingque') return P.que ? [] : [{ type: 'que', suit: 'm' }, { type: 'que', suit: 'p' }, { type: 'que', suit: 's' }];
    if (this.phase === 'lucky') return this.lucky.seat === s ? this.lucky.choices.map(t => ({ type: 'pick', id: t.id })) : [];
    if (this.phase === 'claim' || this.phase === 'qiangjin') {
      if (!this.claim.opts[s] || this.claim.resp[s]) return [];
      return this.claim.opts[s];
    }
    if (this.phase !== 'turn' || this.turn !== s) return [];
    const acts = [];
    const drawn = this.drawnId != null;
    // 自摸
    if (drawn) {
      const tile = P.hand.find(t => t.id === this.drawnId);
      const w = this.checkWin(s, tile, { tsumo: true });
      if (w) acts.push({ type: 'tsumo', label: w.label });
    }
    if (R.gold && P.hand.filter(t => t.c === this.gold).length >= 3) {
      if (!acts.some(a => a.type === 'tsumo')) acts.push({ type: 'tsumo', sanjin: true, label: '三金倒' });
    }
    // 打牌
    let discardable = P.hand;
    if (P.riichi) discardable = P.hand.filter(t => t.id === this.drawnId);
    else if (P.que && P.hand.some(t => t.c[0] === P.que)) discardable = P.hand.filter(t => t.c[0] === P.que);
    if (R.gold) { const ng = discardable.filter(t => t.c !== this.gold); if (ng.length) discardable = ng; }
    for (const t of discardable) acts.push({ type: 'discard', id: t.id });
    // 槓
    const canKan = (R.deadWall ? this.kanCount < 4 : true) && this.liveCount() > 0;
    if (canKan && drawn) {
      const cnt = {};
      for (const t of P.hand) cnt[t.c] = (cnt[t.c] || 0) + 1;
      for (const c in cnt) {
        if (cnt[c] === 4 && !this.hr.wildCodes.includes(c) && c[0] !== P.que) {
          if (P.riichi) {
            const d = P.hand.find(t => t.id === this.drawnId);
            if (d.c !== c) continue;
          }
          acts.push({ type: 'ankan', code: c });
        }
      }
      if (!P.riichi) for (const m of P.melds) if (m.type === 'pon') {
        const t = P.hand.find(x => x.c === m.tiles[0].c);
        if (t) acts.push({ type: 'kakan', id: t.id });
      }
    }
    // 立直
    if (R.riichi && !P.riichi && drawn && P.melds.every(m => m.type === 'ankan') && this.players[s].points >= 1000 && this.liveCount() >= 4) {
      for (const t of discardable) {
        const rest = P.hand.filter(x => x !== t);
        if (shanten(rest, this.hr, P.melds.length) === 0) acts.push({ type: 'riichi', id: t.id });
      }
    }
    // 技能
    if (this.opts.fun.skills && !P.usedSkillThisTurn && !P.riichi) {
      for (const k of new Set(P.skills)) acts.push({ type: 'skill', skill: k });
    }
    return acts;
  }

  // 胡牌檢查（包含規則限制與計分門檻）
  checkWin(s, tile, ctx) {
    const P = this.seats[s];
    const R = this.rules;
    if (P.done || !tile) return null;
    const tiles = ctx.tsumo ? P.hand : P.hand.concat([tile]);
    if (P.que && (tiles.some(t => t.c[0] === P.que) || P.melds.some(m => m.tiles[0].c[0] === P.que))) return null;
    if (!winShapes(tiles, this.hr, P.melds.length).length) return null;
    if (!ctx.tsumo && R.goldNoRon && P.hand.some(t => t.c === this.gold)) return null;
    if (!ctx.tsumo && R.furiten) {
      const wl = waits(P.hand, this.hr, P.melds.length);
      if (P.furitenTemp || P.discards.some(d => wl.includes(d.c))) return null;
    }
    const full = { ...ctx, tile, haitei: this.liveCount() <= 0, rinshan: ctx.tsumo && this.rinshan };
    if (ctx.tsumo && R.gold) full.youjin = this.isYoujin(s, tile);
    if (!ctx.tsumo && this.afterKan) full.afterKanDiscard = true;
    if (R.key === 'guobiao') {
      let seen = 0;
      for (const Q of this.seats) { seen += Q.discards.filter(d => d.c === tile.c && d.id !== tile.id).length; for (const m of Q.melds) seen += m.tiles.filter(t => t.c === tile.c && t.id !== tile.id).length; }
      full.lastOfKind = seen >= 3;
    }
    const sc = scoreWin(this, s, full);
    if (!sc || sc.belowMin) return null;
    return sc;
  }

  isYoujin(s, drawn) {
    const P = this.seats[s];
    const before = P.hand.filter(t => t !== drawn);
    const gi = before.findIndex(t => t.c === this.gold);
    if (gi < 0) return false;
    const rest = before.filter((_, i) => i !== gi);
    const { cnt, w } = splitWild(rest, this.hr.wildCodes);
    cnt[27] += 2;
    return isStandardWin(cnt, w, this.hr.setsNeeded - P.melds.length);
  }

  // ================= 執行動作 =================
  act(s, a) {
    const legal = this.actions(s);
    const ok = legal.some(l => l.type === a.type && (l.id == null || l.id === a.id) && (l.code == null || l.code === a.code) && (l.suit == null || l.suit === a.suit) && (l.skill == null || l.skill === a.skill) && (l.ids == null || (a.ids && l.ids.join() === a.ids.join())));
    if (!ok) return false;
    const P = this.seats[s];
    switch (a.type) {
      case 'next': this.ready.add(s); return true;
      case 'exchange': return this.doExchange(s, a.ids);
      case 'que':
        P.que = a.suit;
        this.emit({ type: 'que', seat: s, suit: a.suit });
        if (this.seats.every(x => x.que)) { this.emit({ type: 'queDone', ques: this.seats.map(x => x.que) }); this.beginPlay(); }
        return true;
      case 'pick': {
        const t = this.lucky.choices.find(x => x.id === a.id);
        const others = this.lucky.choices.filter(x => x !== t);
        this.wall.unshift(...others);
        this.lucky = null;
        this.phase = 'turn';
        this.giveDrawn(s, t, false);
        return true;
      }
      case 'discard': return this.doDiscard(s, a.id, false);
      case 'riichi': return this.doDiscard(s, a.id, true);
      case 'tsumo': {
        const tile = P.hand.find(t => t.id === this.drawnId);
        if (legal.find(l => l.type === 'tsumo').sanjin && !this.checkWin(s, tile, { tsumo: true })) return this.win([s], { tsumo: true, tile, sanjin: true });
        return this.win([s], { tsumo: true, tile });
      }
      case 'ankan': return this.doAnkan(s, a.code);
      case 'kakan': return this.doKakan(s, a.id);
      case 'skill': return this.useSkill(s, a.skill, a);
      case 'ron': case 'pon': case 'kan': case 'chi': case 'pass': case 'qiangjin':
        this.claim.resp[s] = a;
        if (a.type === 'pass' && this.claim.opts[s].some(o => o.type === 'ron')) this.seats[s].furitenTemp = true;
        this.tryResolveClaim();
        return true;
    }
    return false;
  }

  doExchange(s, ids) {
    const P = this.seats[s];
    if (!ids || ids.length !== 3) return false;
    const ts = ids.map(id => P.hand.find(t => t.id === id));
    if (ts.some(t => !t) || new Set(ts.map(t => t.c[0])).size !== 1) return false;
    this.exPicks[s] = ts;
    this.emit({ type: 'exchangePick', seat: s });
    if (Object.keys(this.exPicks).length === 4) {
      for (let k = 0; k < 4; k++) this.seats[k].hand = this.seats[k].hand.filter(t => !this.exPicks[k].includes(t));
      for (let k = 0; k < 4; k++) {
        const to = (k + this.exDir) % 4;
        this.seats[to].hand.push(...this.exPicks[k]);
        this.seats[to].received = this.exPicks[k].map(t => t.id);
      }
      for (const Q of this.seats) Q.hand = sortTiles(Q.hand);
      this.emit({ type: 'exchangeDone', dir: this.exDir });
      this.phase = this.rules.dingque ? 'dingque' : 'play';
      if (this.phase === 'play') this.beginPlay();
    }
    return true;
  }

  doDiscard(s, id, riichi) {
    const P = this.seats[s];
    const t = P.hand.find(x => x.id === id);
    P.hand = sortTiles(P.hand.filter(x => x !== t), this.hr.wildCodes);
    if (P.riichi) P.ippatsu = false;
    const d = { ...t };
    if (riichi) { d.riichi = true; P.pendingRiichi = true; P.doubleRiichi = this.turnCount[s] === 0 && this.noCallsYet; }
    const stealth = P.stealthNext;
    if (stealth) { d.stealth = true; P.stealthNext = false; }
    P.discards.push(d);
    this.turnCount[s]++;
    this.drawnId = null;
    this.lastDiscard = { seat: s, tile: t };
    this.emit({ type: 'discard', seat: s, tile: t, riichi, stealth });
    // 收集其他人的宣告
    const opts = {};
    if (!stealth) {
      for (const o of this.activeSeats()) {
        if (o === s) continue;
        const list = this.claimOptions(o, s, t);
        if (list.length) opts[o] = list.concat([{ type: 'pass' }]);
      }
    }
    if (Object.keys(opts).length) {
      this.phase = 'claim';
      this.claim = { from: s, tile: t, opts, resp: {} };
      return true;
    }
    this.afterDiscardNoClaim(s);
    return true;
  }

  claimOptions(o, from, t) {
    const P = this.seats[o];
    const R = this.rules;
    const list = [];
    const w = this.checkWin(o, t, { tsumo: false, from });
    if (w) list.push({ type: 'ron', label: w.label });
    if (P.riichi || this.liveCount() <= 0) return list;
    if (this.hr.wildCodes.includes(t.c) || t.c[0] === P.que) return list;
    const same = P.hand.filter(x => x.c === t.c);
    if (same.length >= 3 && this.liveCount() > 0 && (!R.deadWall || this.kanCount < 4)) list.push({ type: 'kan' });
    if (same.length >= 2) list.push({ type: 'pon' });
    if (R.chi && this.event !== 'noChi' && o === (from + 1) % 4 && t.c[0] !== 'z') {
      const n = +t.c[1], su = t.c[0];
      for (const [a, b] of [[n - 2, n - 1], [n - 1, n + 1], [n + 1, n + 2]]) {
        if (a < 1 || b > 9) continue;
        const ta = P.hand.find(x => x.c === su + a && !this.hr.wildCodes.includes(x.c));
        const tb = P.hand.find(x => x.c === su + b && !this.hr.wildCodes.includes(x.c));
        if (ta && tb) list.push({ type: 'chi', ids: [ta.id, tb.id] });
      }
    }
    return list;
  }

  tryResolveClaim() {
    const C = this.claim;
    const pending = Object.keys(C.opts).filter(k => !C.resp[k]);
    if (this.phase === 'qiangjin') {
      if (pending.length) return;
      const takers = Object.keys(C.resp).filter(k => C.resp[k].type === 'qiangjin').map(Number);
      this.claim = null;
      if (takers.length) {
        const s = takers[0];
        this.seats[s].hand.push(this.goldTile);
        this.drawnId = this.goldTile.id;
        return this.win([s], { tsumo: true, tile: this.goldTile, qiangjin: true });
      }
      this.phase = 'play';
      return this.draw(this.dealer);
    }
    // 胡優先：若有人選胡，等待所有可胡者回應即可
    const rons = Object.keys(C.resp).filter(k => C.resp[k].type === 'ron').map(Number);
    const ronPending = pending.filter(k => C.opts[k].some(o => o.type === 'ron'));
    if (ronPending.length) return;
    if (rons.length) {
      const order = [1, 2, 3].map(d => (C.from + d) % 4).filter(x => rons.includes(x));
      const winners = this.rules.multiRon ? order : [order[0]];
      this.claim = null;
      return this.win(winners, { tsumo: false, tile: C.tile, from: C.from, chankan: C.chankan });
    }
    if (C.chankan) { if (pending.length) return; this.claim = null; return this.finishKakan(C.kakanSeat); }
    const pk = Object.keys(C.resp).find(k => ['pon', 'kan'].includes(C.resp[k].type));
    const pkPending = pending.filter(k => C.opts[k].some(o => o.type === 'pon' || o.type === 'kan'));
    if (pk != null) { this.claim = null; return this.doCall(+pk, C.resp[pk], C); }
    if (pkPending.length) return;
    const ch = Object.keys(C.resp).find(k => C.resp[k].type === 'chi');
    if (pending.length) return;
    this.claim = null;
    if (ch != null) return this.doCall(+ch, C.resp[ch], C);
    this.afterDiscardNoClaim(C.from);
  }

  afterDiscardNoClaim(s) {
    const P = this.seats[s];
    this.afterKan = false;
    if (P.pendingRiichi) {
      P.pendingRiichi = false;
      P.riichi = true; P.ippatsu = true;
      this.players[s].points -= 1000; this.riichiPot++;
      this.emit({ type: 'riichi', seat: s });
    }
    this.nextTurn(s);
  }

  nextTurn(from) {
    if (this.activeSeats().length <= 1) return this.endHand();
    let n = (from + 1) % 4;
    while (!this.active(n)) n = (n + 1) % 4;
    this.draw(n);
  }

  takeFromRiver(C) {
    const D = this.seats[C.from];
    const d = D.discards[D.discards.length - 1];
    d.called = true;
    if (D.pendingRiichi) { D.pendingRiichi = false; D.riichi = true; this.players[C.from].points -= 1000; this.riichiPot++; this.emit({ type: 'riichi', seat: C.from }); }
    this.noCallsYet = false;
    for (const Q of this.seats) Q.ippatsu = false;
  }

  doCall(s, a, C) {
    const P = this.seats[s];
    this.takeFromRiver(C);
    const t = C.tile;
    let used;
    if (a.type === 'chi') used = a.ids.map(id => P.hand.find(x => x.id === id));
    else used = P.hand.filter(x => x.c === t.c).slice(0, a.type === 'kan' ? 3 : 2);
    P.hand = P.hand.filter(x => !used.includes(x));
    const meld = { type: a.type, tiles: sortTiles(used.concat([t])), from: C.from, calledId: t.id };
    P.melds.push(meld);
    this.emit({ type: 'call', seat: s, call: a.type, meld, from: C.from });
    this.turn = s;
    if (a.type === 'kan') {
      this.kanPayment(s, 'kan', C.from);
      this.kanBonus(s);
      if (this.rules.deadWall) this.kanCount++;
      this.afterKan = true;
      return this.draw(s, true);
    }
    this.phase = 'turn';
    this.drawnId = null;
    P.usedSkillThisTurn = false;
    return true;
  }

  doAnkan(s, code) {
    const P = this.seats[s];
    const used = P.hand.filter(x => x.c === code);
    P.hand = P.hand.filter(x => x.c !== code);
    P.melds.push({ type: 'ankan', tiles: used });
    this.emit({ type: 'call', seat: s, call: 'ankan', meld: P.melds[P.melds.length - 1] });
    this.noCallsYet = false;
    for (const Q of this.seats) Q.ippatsu = false;
    this.kanPayment(s, 'ankan');
    this.kanBonus(s);
    if (this.rules.deadWall) this.kanCount++;
    this.afterKan = true;
    this.draw(s, true);
    return true;
  }

  doKakan(s, id) {
    const P = this.seats[s];
    const t = P.hand.find(x => x.id === id);
    P.hand = P.hand.filter(x => x !== t);
    const m = P.melds.find(m => m.type === 'pon' && m.tiles[0].c === t.c);
    m.type = 'kakan';
    m.tiles.push(t);
    this.emit({ type: 'call', seat: s, call: 'kakan', meld: m });
    this.drawnId = null;
    // 搶槓
    const opts = {};
    for (const o of this.activeSeats()) {
      if (o === s) continue;
      const w = this.checkWin(o, t, { tsumo: false, from: s, chankan: true });
      if (w) opts[o] = [{ type: 'ron', label: w.label }, { type: 'pass' }];
    }
    if (Object.keys(opts).length) {
      this.phase = 'claim';
      this.claim = { from: s, tile: t, opts, resp: {}, chankan: true, kakanSeat: s };
      return true;
    }
    return this.finishKakan(s);
  }

  finishKakan(s) {
    this.kanPayment(s, 'kakan');
    this.kanBonus(s);
    if (this.rules.deadWall) this.kanCount++;
    for (const Q of this.seats) Q.ippatsu = false;
    this.afterKan = true;
    this.draw(s, true);
    return true;
  }

  // 四川刮風下雨
  kanPayment(s, kind, from) {
    if (this.rules.key !== 'sichuan') return;
    const b = this.rules.base;
    const deltas = [0, 0, 0, 0];
    if (kind === 'kan') { deltas[from] -= 2 * b; deltas[s] += 2 * b; }
    else for (const o of this.activeSeats()) if (o !== s) { const v = kind === 'ankan' ? 2 * b : b; deltas[o] -= v; deltas[s] += v; }
    this.applyDeltas(deltas);
    this.emit({ type: 'kanPay', seat: s, kind: kind === 'ankan' ? '下雨' : '刮風', deltas });
  }

  applyDeltas(d) {
    for (let k = 0; k < 4; k++) { this.players[k].points += d[k]; this.handDeltas[k] += d[k]; }
  }

  // ================= 技能 =================
  useSkill(s, key, a) {
    const P = this.seats[s];
    const i = P.skills.indexOf(key);
    if (i < 0) return false;
    if (key === 'swap') {
      const t = P.hand.find(x => x.id === a.id);
      if (!t || this.wall.length < 2) return false;
      const j = Math.floor(this.rng() * Math.max(1, this.liveCount()));
      const w = this.wall[j];
      this.wall[j] = t;
      P.hand = P.hand.map(x => (x === t ? w : x));
      if (this.drawnId === t.id) this.drawnId = w.id;
      P.hand = sortTiles(P.hand, this.hr.wildCodes);
      if (this.isFlowerTile(w)) this.replaceFlowers(s);
    } else if (key === 'peek') {
      P.peek = this.wall.slice(0, 3).map(t => t.c);
    } else if (key === 'mind') {
      const o = (s + 1) % 4;
      const hand = this.seats[o].hand.slice();
      const pick = [];
      while (pick.length < Math.min(4, hand.length)) pick.push(hand.splice(Math.floor(this.rng() * hand.length), 1)[0].c);
      P.mind = { seat: o, codes: pick };
    } else if (key === 'lucky') P.luckyNext = true;
    else if (key === 'stealth') P.stealthNext = true;
    P.skills.splice(i, 1);
    P.usedSkillThisTurn = true;
    this.emit({ type: 'skill', seat: s, skill: key });
    return true;
  }

  // ================= 胡牌與結算 =================
  win(winners, ctx) {
    const R = this.rules;
    let total = [0, 0, 0, 0];
    const results = [];
    for (const s of winners) {
      const P = this.seats[s];
      let sc;
      if (ctx.special) sc = scoreWin(this, s, { ...ctx });
      else if (ctx.sanjin) sc = scoreWin(this, s, { ...ctx, haitei: false });
      else sc = this.checkWin(s, ctx.tile, ctx) || scoreWin(this, s, { ...ctx });
      if (!sc) continue;
      let mult = 1;
      if (this.event === 'double') mult *= 2;
      if (this.event === 'tsumo3' && ctx.tsumo) mult *= 3;
      if (this.event === 'lastX5' && this.liveCount() <= 0) mult *= 5;
      const d = [0, 0, 0, 0];
      const honba = R.key === 'riichi' ? this.renchan : 0;
      if (ctx.tsumo) {
        for (const o of this.activeSeats()) if (o !== s) {
          const v = ((o === this.dealer ? sc.pay.tsumoDealer : sc.pay.tsumoOther) + honba * 100) * mult;
          d[o] -= v; d[s] += v;
        }
      } else {
        const v = (sc.pay.ron + honba * 300) * mult;
        d[ctx.from] -= v; d[s] += v;
        if (sc.pay.ronOthers) for (const o of this.activeSeats()) if (o !== s && o !== ctx.from) { d[o] -= sc.pay.ronOthers * mult; d[s] += sc.pay.ronOthers * mult; }
      }
      if (R.key === 'riichi' && this.riichiPot && s === winners[0]) { d[s] += this.riichiPot * 1000; this.riichiPot = 0; }
      if (R.key === 'sichuan' && ctx.afterKanDiscard && !ctx.tsumo) {
        // 呼叫轉移：槓的收入轉給胡牌者
        const k = this.handDeltas[ctx.from] > 0 ? Math.min(this.handDeltas[ctx.from], R.base * 6) : 0;
        d[ctx.from] -= k; d[s] += k;
      }
      this.applyDeltas(d);
      for (let k = 0; k < 4; k++) total[k] += d[k];
      if (!ctx.tsumo && ctx.tile && !P.hand.includes(ctx.tile)) P.hand.push(ctx.tile);
      P.hand = sortTiles(P.hand, this.hr.wildCodes);
      const info = { seat: s, tsumo: ctx.tsumo, from: ctx.from, tile: ctx.tile, items: sc.items, label: sc.label, units: sc.units, deltas: d, mult, hand: P.hand.slice(), melds: P.melds, flowers: P.flowers };
      P.winInfo = info;
      results.push(info);
      if (R.bloody) P.done = true;
    }
    this.results.push(...results);
    this.emit({ type: 'win', results, tsumo: ctx.tsumo, from: ctx.from });
    if (ctx.from != null) {
      const D = this.seats[ctx.from];
      const last = D.discards[D.discards.length - 1];
      if (last && last.id === ctx.tile?.id) last.called = true;
    }
    if (R.bloody && this.activeSeats().length > 1 && this.liveCount() > 0) {
      const last = ctx.tsumo ? winners[0] : winners[winners.length - 1];
      if (ctx.chankan) {
        // 搶槓：被搶的人不補牌，輪到下家
      }
      this.claim = null;
      this.nextTurn(last);
      return true;
    }
    return this.endHand();
  }

  exhaust() {
    const R = this.rules;
    this.emit({ type: 'exhaust' });
    const tenpai = this.seats.map((P, s) => !P.done && shanten(P.hand, this.hr, P.melds.length) === 0 && (!P.que || !P.hand.some(t => t.c[0] === P.que)));
    this.tenpaiAtDraw = tenpai;
    const d = [0, 0, 0, 0];
    if (R.key === 'riichi') {
      const n = tenpai.filter(Boolean).length;
      if (n > 0 && n < 4) for (let s = 0; s < 4; s++) d[s] += tenpai[s] ? 3000 / n : -3000 / (4 - n);
    }
    if (R.key === 'sichuan') {
      const act = this.activeSeats();
      for (const s of act) {
        const P = this.seats[s];
        if (P.hand.some(t => t.c[0] === P.que)) { // 查花豬
          for (const o of act) if (o !== s && !this.seats[o].hand.some(t => t.c[0] === this.seats[o].que)) { const v = R.base * Math.pow(2, R.maxFan); d[s] -= v; d[o] += v; }
        } else if (!tenpai[s]) { // 查大叫
          for (const o of act) if (tenpai[o]) {
            const wl = waits(this.seats[o].hand, this.hr, this.seats[o].melds.length);
            let best = R.base;
            for (const c of wl) { const sc = scoreWin(this, o, { tsumo: false, tile: { id: -9, c } }); if (sc && sc.total > best) best = sc.total; }
            d[s] -= best; d[o] += best;
          }
        }
      }
    }
    this.applyDeltas(d);
    this.drawDeltas = d;
    return this.endHand();
  }

  endHand() {
    const R = this.rules;
    this.phase = 'end';
    this.claim = null;
    const first = this.results[0];
    const dealerWon = this.results.some(r => r.seat === this.dealer);
    const drawn = !this.results.length;
    let stay;
    if (R.key === 'sichuan') {
      if (first) {
        const nd = this.results.filter(r => r.from != null && r.from === first.from).length > 1 ? first.from : first.seat;
        stay = nd === this.dealer;
        if (!stay) { this.dealer = nd; this.passes++; }
      } else stay = true;
    } else {
      stay = !R.alwaysRotate && (dealerWon || (drawn && R.dealerStaysOnDraw && (R.key !== 'riichi' || this.tenpaiAtDraw?.[this.dealer])));
      if (!stay) { this.dealer = (this.dealer + 1) % 4; this.passes++; }
    }
    this.renchan = stay ? this.renchan + 1 : (R.key === 'riichi' && drawn ? this.renchan + 1 : 0);
    if (!stay && R.key !== 'riichi') this.renchan = 0;
    const bust = this.players.some(p => p.points < 0);
    const limit = R.key === 'sichuan' ? this.handNo >= this.opts.hands : this.passes >= this.opts.hands;
    this.over = bust || limit || this.handNo >= this.opts.hands * 4;
    this.ready = new Set();
    this.emit({
      type: 'handEnd', results: this.results, draw: drawn, deltas: this.handDeltas.slice(),
      points: this.players.map(p => p.points), over: this.over, tenpai: this.tenpaiAtDraw || null,
      hands: this.seats.map(P => P.hand), bust,
    });
    return true;
  }

  allReady(humanSeats) { return humanSeats.every(s => this.ready.has(s)); }

  // ================= 給某位玩家看的畫面 =================
  view(s, names, all = false) {
    const R = this.rules;
    const reveal = this.phase === 'end' || this.event === 'open' || all;
    const seats = (this.seats || []).map((P, k) => {
      const mine = k === s;
      const show = mine || reveal || P.done || this.opts.spectatorAll;
      return {
        hand: show ? P.hand : P.hand.map(t => ({ id: t.id })),
        melds: P.melds.map(m => (m.type === 'ankan' && !mine && !reveal ? { ...m, tiles: m.tiles.map((t, i) => (i === 1 || i === 2 ? t : { id: t.id })) } : m)),
        discards: P.discards, flowers: P.flowers, riichi: P.riichi, que: P.que, done: P.done,
        skills: mine ? P.skills : P.skills.length, winInfo: P.winInfo,
        peek: mine ? P.peek : null, mind: mine ? P.mind : null, luckyNext: mine ? P.luckyNext : false, stealthNext: mine ? P.stealthNext : false,
        received: mine ? P.received : null,
      };
    });
    const v = {
      seat: s, variant: R.key, variantName: R.name, unitName: R.unitName,
      phase: this.phase, turn: this.turn, dealer: this.dealer, renchan: this.renchan,
      roundWind: this.wall ? this.roundWind() : 'z1', handNo: this.handNo, hands: this.opts.hands,
      wallCount: this.wall ? Math.max(0, this.liveCount()) : 0, wallTotal: this.wall ? this.wall.length : 0,
      deadCount: this.deadWall?.length || 0,
      dora: R.deadWall ? this.doraIndicators() : [], gold: this.goldTile, wildCodes: this.hr?.wildCodes || [],
      event: this.event, drawnId: all || this.turn === s ? this.drawnId : null,
      lastDiscard: this.lastDiscard, riichiPot: this.riichiPot,
      points: this.players.map(p => p.points), seats, names,
      actions: all ? [] : this.actions(s), over: this.over, results: this.phase === 'end' ? this.results : this.results,
      exDir: this.exDir, fun: this.opts.fun,
      lucky: this.phase === 'lucky' && this.lucky.seat === s ? this.lucky.choices : null,
      claimTile: this.claim?.tile || null,
      handDeltas: this.handDeltas, drawDeltas: this.drawDeltas, tenpai: this.phase === 'end' ? this.tenpaiAtDraw : null,
    };
    if (all) v.replay = true;
    if (!all && this.opts.fun.coach && this.seats && this.seats[s]) {
      const P = this.seats[s];
      const need = R.setsNeeded - P.melds.length;
      const full = P.hand.length === need * 3 + 2;
      v.coach = {
        shanten: shanten(P.hand, this.hr, P.melds.length),
        waits: full ? [] : waits(P.hand, this.hr, P.melds.length).filter(c => !this.rules.allowed || this.rules.allowed(c)),
      };
    }
    return v;
  }
}

export { tileName };
