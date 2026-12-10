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

export function dailyPuzzles(dateStr, count = 5) {
  const rng = makeRng(dateSeed(dateStr) || 1);
  const list = [];
  let guard = 0;
  while (list.length < count && guard++ < 4000) {
    // 前三題 13 張（日式），後兩題 16 張（台式）
    const big = list.length >= 3;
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
