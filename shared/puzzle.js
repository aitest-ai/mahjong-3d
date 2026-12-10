// 每日何切：依日期產生固定題目，答案以「向聽數最小、進張最多」為準
import { makeRng, codeOf, idx, sortTiles } from './tiles.js';
import { shanten } from './hand.js';

export function dateSeed(dateStr) {
  let h = 2166136261;
  for (const ch of dateStr) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function todayStr(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// 分析每一種打法
export function analyze(tiles, rules) {
  const cnt = new Array(34).fill(0);
  tiles.forEach(t => cnt[idx(t.c)]++);
  const res = [];
  for (const c of [...new Set(tiles.map(t => t.c))]) {
    const rest = tiles.slice();
    rest.splice(rest.findIndex(t => t.c === c), 1);
    const sh = shanten(rest, rules, 0);
    const accept = [];
    let total = 0;
    for (let i = 0; i < 34; i++) {
      const left = 4 - cnt[i];
      if (left <= 0) continue;
      if (shanten(rest.concat([{ id: -1, c: codeOf(i) }]), rules, 0) < sh) { accept.push(codeOf(i)); total += left; }
    }
    res.push({ c, sh, accept, total });
  }
  res.sort((a, b) => a.sh - b.sh || b.total - a.total || idx(a.c) - idx(b.c));
  return res;
}

// 先湊一副胡牌，再換掉幾張，做出接近聽牌、答案明確的題目
function makeHand(rng, rules) {
  const need = rules.setsNeeded;
  const pool = new Array(34).fill(4);
  const out = [];
  const take = i => { if (pool[i] <= 0) return false; pool[i]--; out.push(codeOf(i)); return true; };
  const pick = n => Math.floor(rng() * n);
  for (let k = 0; k < need; k++) {
    for (let tries = 0; tries < 20; tries++) {
      if (rng() < 0.65) {
        const s = pick(3) * 9 + pick(7);
        if (pool[s] && pool[s + 1] && pool[s + 2]) { take(s); take(s + 1); take(s + 2); break; }
      } else {
        const i = rules.honors === false ? pick(27) : pick(34);
        if (pool[i] >= 3) { take(i); take(i); take(i); break; }
      }
    }
  }
  for (let tries = 0; tries < 20; tries++) { const i = pick(rules.honors === false ? 27 : 34); if (pool[i] >= 2) { take(i); take(i); break; } }
  // 換掉 2～3 張
  const swaps = 2 + (rng() < 0.4 ? 1 : 0);
  for (let k = 0; k < swaps; k++) {
    const j = pick(out.length);
    pool[idx(out[j])]++;
    let i;
    do { i = pick(rules.honors === false ? 27 : 34); } while (pool[i] <= 0);
    pool[i]--;
    out[j] = codeOf(i);
  }
  return out;
}

export function practicePuzzle(key, big = false) {
  return dailyPuzzles(key, 1, big)[0];
}

export function dailyPuzzles(dateStr, count = 5, forceBig = null) {
  const rng = makeRng(dateSeed(dateStr) || 1);
  const list = [];
  let guard = 0;
  while (list.length < count && guard++ < 4000) {
    // 前三題 13 張（日式），後兩題 16 張（台式）
    const big = forceBig != null ? forceBig : list.length >= 3;
    const rules = { setsNeeded: big ? 5 : 4, sevenPairs: !big, kokushi: false, honors: true, wildCodes: [] };
    const codes = makeHand(rng, rules);
    if (codes.length !== rules.setsNeeded * 3 + 2) continue;
    const tiles = sortTiles(codes.map((c, i) => ({ id: i, c })));
    const before = shanten(tiles, rules, 0);
    if (before < 0) continue; // 已經胡了
    const a = analyze(tiles, rules);
    const best = a[0], second = a[1];
    if (best.sh > 1) continue;
    // 答案要明確：比第二好的選項多至少 2 張進張（或向聽更少）
    if (second && second.sh === best.sh && best.total - second.total < 2) continue;
    list.push({ tiles, rules, answer: best.c, analysis: a, size: tiles.length });
  }
  return list;
}

// ---------- 進階何切：要算役／番 ----------
import { Game } from './game.js';
import { scoreWin } from './scoring.js';
import { waits } from './hand.js';

// 準備一個乾淨的局面：自己是 0 號（閒家），沒有寶牌、不是第一巡
function puzzleGame(variant) {
  const g = new Game({ variant, hands: 1, fun: {}, seed: 1 });
  g.startHand();
  g.dealer = 1;
  g.doraInd = [];
  g.noCallsYet = false;
  g.turnCount = [6, 6, 6, 6];
  g.seats.forEach(P => { P.discards = []; P.flowers = []; P.melds = []; P.riichi = false; });
  g.wall = g.wall.concat(new Array(40).fill({ id: -99, c: 'm1' })); // 避免被當成海底
  return g;
}

export function analyzeValue(variant, tiles, melds = []) {
  const g = puzzleGame(variant);
  const P = g.seats[0];
  P.melds = melds;
  const seen = new Array(34).fill(0);
  tiles.concat(melds.flatMap(m => m.tiles)).forEach(t => seen[idx(t.c)]++);
  const res = [];
  for (const c of [...new Set(tiles.map(t => t.c))]) {
    const rest = tiles.slice();
    rest.splice(rest.findIndex(t => t.c === c), 1);
    const sh = shanten(rest, g.hr, melds.length);
    const wl = sh === 0 ? waits(rest, g.hr, melds.length) : [];
    let total = 0, valid = 0, ev = 0, bestLabel = '', bestVal = -1;
    const validWaits = [];
    for (const w of wl) {
      const left = Math.max(0, 4 - seen[idx(w)]);
      total += left;
      P.hand = rest;
      const sc = scoreWin(g, 0, { tsumo: false, tile: { id: -5, c: w }, from: 1 });
      if (sc && !sc.belowMin) {
        valid += left; validWaits.push(w);
        ev += left * (sc.units || 0);
        if (sc.total > bestVal) { bestVal = sc.total; bestLabel = sc.label; }
      }
    }
    res.push({ c, sh, waits: wl, validWaits, total, valid, ev, bestLabel });
  }
  // 臺灣沒有起胡門檻：比「張數 × 台數」（期望台數）；其他規則比能胡的張數
  if (variant === 'taiwan') res.sort((a, b) => a.sh - b.sh || b.ev - a.ev || b.total - a.total || idx(a.c) - idx(b.c));
  else res.sort((a, b) => b.valid - a.valid || a.sh - b.sh || b.total - a.total || idx(a.c) - idx(b.c));
  return res;
}

function completeHand(rng, sets, honors = true) {
  const pool = new Array(34).fill(4);
  const out = [];
  const pick = n => Math.floor(rng() * n);
  const take = i => { pool[i]--; out.push(codeOf(i)); };
  let guard = 0;
  while (out.length < sets * 3 && guard++ < 200) {
    if (rng() < 0.6) { const st = pick(3) * 9 + pick(7); if (pool[st] && pool[st + 1] && pool[st + 2]) { take(st); take(st + 1); take(st + 2); } }
    else { const i = pick(honors ? 34 : 27); if (pool[i] >= 3) { take(i); take(i); take(i); } }
  }
  for (let k = 0; k < 50; k++) { const i = pick(honors ? 34 : 27); if (pool[i] >= 2) { take(i); take(i); break; } }
  return { codes: out, pool };
}

export function advancedPuzzles(dateStr, count = 5, only = null) {
  const rng = makeRng(dateSeed('adv:' + dateStr) || 7);
  const list = [];
  let guard = 0;
  while (list.length < count && guard++ < 3000) {
    const variant = only || ['riichi', 'riichi', 'hongkong', 'guobiao', 'taiwan'][list.length] || 'riichi';
    let melds = [];
    let codes;
    if (variant === 'riichi') {
      // 副露一組順子（不能立直），手上 11 張
      const s0 = Math.floor(rng() * 3) * 9 + Math.floor(rng() * 7);
      melds = [{ type: 'chi', tiles: [0, 1, 2].map(k => ({ id: 900 + k, c: codeOf(s0 + k) })), from: 3, calledId: 900 }];
      const h = completeHand(rng, 3);
      codes = h.codes;
      if (codes.length !== 11) continue;
    } else {
      const sets = variant === 'taiwan' ? 5 : 4;
      const h = completeHand(rng, sets);
      codes = h.codes;
      if (codes.length !== sets * 3 + 2) continue;
    }
    // 換掉一張，做成「摸了一張要打」的局面
    const j = Math.floor(rng() * codes.length);
    codes[j] = codeOf(Math.floor(rng() * 34));
    const cnt = {};
    codes.concat(melds.flatMap(m => m.tiles.map(t => t.c))).forEach(c => { cnt[c] = (cnt[c] || 0) + 1; });
    if (Object.values(cnt).some(n => n > 4)) continue;
    const tiles = sortTiles(codes.map((c, i) => ({ id: i, c })));
    const a = analyzeValue(variant, tiles, melds);
    const tenpaiOpts = a.filter(x => x.sh === 0);
    if (tenpaiOpts.length < 2) continue;
    const best = a[0];
    if (!best.valid) continue;
    const key = variant === 'taiwan' ? 'ev' : 'valid';
    const rawBest = tenpaiOpts.slice().sort((x, y) => y.total - x.total)[0];
    const trap = rawBest.c !== best.c && rawBest[key] < best[key];
    // 優先收「進張最多的那張其實胡不了／比較差」的題目；後段放寬
    if (!trap && guard < 2000) continue;
    if (a[1] && a[1][key] === best[key]) continue;
    list.push({ variant, tiles, melds, answer: best.c, analysis: a, trap });
  }
  return list;
}
