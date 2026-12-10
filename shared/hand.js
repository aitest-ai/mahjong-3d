// 手牌分析：胡牌判定（含百搭/金牌）、拆解、向聽數、聽牌
import { idx, codeOf, toCounts } from './tiles.js';

const isHonorIdx = i => i >= 27;
const posInSuit = i => i % 9;

// 列出所有拆法：組 = {t:'pung'|'chow'|'pair', i: 起始索引, w: 用了幾張百搭}
// cnt: 34 陣列（不含百搭），w: 百搭張數，need: 需要的面子數
export function decompose(cnt, w, need, limit = 64) {
  const out = [];
  const groups = [];
  const c = cnt.slice();
  function rec(start, wl, pairUsed) {
    if (out.length >= limit) return;
    let i = start;
    while (i < 34 && c[i] === 0) i++;
    if (i >= 34) {
      let rem = wl;
      const extra = [];
      if (!pairUsed) { if (rem < 2) return; rem -= 2; extra.push({ t: 'pair', i: -1, w: 2 }); }
      if (rem % 3) return;
      for (let k = 0; k < rem / 3; k++) extra.push({ t: 'pung', i: -1, w: 3 });
      const g = groups.concat(extra);
      if (g.filter(x => x.t !== 'pair').length !== need) return;
      out.push(g);
      return;
    }
    // 對子
    if (!pairUsed) {
      for (const use of [2, 1]) {
        const wn = 2 - use;
        if (c[i] >= use && wl >= wn) {
          c[i] -= use; groups.push({ t: 'pair', i, w: wn });
          rec(i, wl - wn, true);
          groups.pop(); c[i] += use;
        }
      }
    }
    // 刻子
    for (const use of [3, 2, 1]) {
      const wn = 3 - use;
      if (c[i] >= use && wl >= wn) {
        c[i] -= use; groups.push({ t: 'pung', i, w: wn });
        rec(i, wl - wn, pairUsed);
        groups.pop(); c[i] += use;
      }
    }
    // 順子：i 是剩下最小的牌，起點可為 i-2..i（低於 i 的位置只能用百搭補）
    if (!isHonorIdx(i)) {
      const p = posInSuit(i);
      for (let s = Math.max(i - p, i - 2); s <= i; s++) {
        if (posInSuit(s) > 6) continue;
        let wn = 0;
        const used = [];
        let ok = true;
        for (let k = s; k < s + 3; k++) {
          if (k < i) wn++;
          else if (k === i || c[k] > 0) used.push(k);
          else wn++;
        }
        if (!used.includes(i) || wn > wl) ok = false;
        if (!ok) continue;
        for (const k of used) c[k]--;
        groups.push({ t: 'chow', i: s, w: wn });
        rec(i, wl - wn, pairUsed);
        groups.pop();
        for (const k of used) c[k]++;
      }
    }
  }
  rec(0, w, false);
  return out;
}

export function isStandardWin(cnt, w, need) {
  const total = cnt.reduce((a, b) => a + b, 0) + w;
  if (total !== need * 3 + 2) return false;
  return decompose(cnt, w, need, 1).length > 0;
}

export function isSevenPairs(cnt, w, distinct = true) {
  const total = cnt.reduce((a, b) => a + b, 0) + w;
  if (total !== 14) return false;
  let singles = 0, pairs = 0;
  for (const n of cnt) {
    if (distinct && n > 2) return false;
    singles += n % 2;
    pairs += Math.floor(n / 2);
  }
  return w >= singles && (w - singles) % 2 === 0;
}

const YAOCHU = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
export function isKokushi(cnt, w) {
  const total = cnt.reduce((a, b) => a + b, 0) + w;
  if (total !== 14) return false;
  let missing = 0, dup = 0;
  for (let i = 0; i < 34; i++) {
    if (!YAOCHU.includes(i) && cnt[i] > 0) return false;
  }
  for (const i of YAOCHU) {
    if (cnt[i] === 0) missing++;
    else if (cnt[i] >= 2) dup += cnt[i] - 1;
  }
  if (dup > 1) return false;
  return w === missing + (dup ? 0 : 1);
}

// 拆出百搭：tiles 為牌物件陣列，wildCodes 為百搭牌面
export function splitWild(tiles, wildCodes) {
  const normal = [], wild = [];
  for (const t of tiles) (wildCodes.includes(t.c) ? wild : normal).push(t);
  return { cnt: toCounts(normal), w: wild.length };
}

// ---------- 國標：全不靠／七星不靠／組合龍 ----------
// 三門各取 147、258、369 的一種排列
export const KNIT_PERMS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]].map(p => {
  const set = [];
  p.forEach((suit, k) => { for (const n of [k, k + 3, k + 6]) set.push(suit * 9 + n); });
  return set;
});

export function isQuanbukao(cnt) {
  if (cnt.reduce((a, b) => a + b, 0) !== 14 || cnt.some(n => n > 1)) return false;
  const suited = [];
  for (let i = 0; i < 27; i++) if (cnt[i]) suited.push(i);
  return KNIT_PERMS.some(set => suited.every(i => set.includes(i)));
}

// 回傳組合龍用到的排列（找不到回傳 null）
export function zuhelongPerm(cnt, need) {
  const total = cnt.reduce((a, b) => a + b, 0);
  if (total !== 9 + (need - 3) * 3 + 2) return null;
  for (const set of KNIT_PERMS) {
    if (!set.every(i => cnt[i] > 0)) continue;
    const rest = cnt.slice();
    set.forEach(i => rest[i]--);
    if (isStandardWin(rest, 0, need - 3)) return set;
  }
  return null;
}

// 依規則判斷是否胡牌形
export function winShapes(tiles, rules, meldCount) {
  const { cnt, w } = splitWild(tiles, rules.wildCodes || []);
  const need = rules.setsNeeded - meldCount;
  const res = [];
  if (isStandardWin(cnt, w, need)) res.push('standard');
  if (meldCount === 0 && rules.sevenPairs && isSevenPairs(cnt, w, rules.sevenPairsDistinct !== false)) res.push('sevenPairs');
  if (meldCount === 0 && rules.kokushi && isKokushi(cnt, w)) res.push('kokushi');
  if (rules.knitted && !w) {
    if (meldCount === 0 && isQuanbukao(cnt)) res.push('quanbukao');
    if (need >= 3 && zuhelongPerm(cnt, need)) res.push('zuhelong');
  }
  return res;
}

// ---------- 向聽數 ----------
const memo = new Map();
function suitOpts(a, honor) {
  const key = (honor ? 'h' : 's') + a.join('');
  const hit = memo.get(key);
  if (hit) return hit;
  const res = new Set();
  const arr = a.slice();
  const len = arr.length;
  function rec(i, m, p, h) {
    while (i < len && arr[i] === 0) i++;
    if (i >= len) { res.add(m * 100 + p * 10 + h); return; }
    if (arr[i] >= 3) { arr[i] -= 3; rec(i, m + 1, p, h); arr[i] += 3; }
    if (!honor && i <= len - 3 && arr[i + 1] && arr[i + 2]) {
      arr[i]--; arr[i + 1]--; arr[i + 2]--; rec(i, m + 1, p, h);
      arr[i]++; arr[i + 1]++; arr[i + 2]++;
    }
    if (arr[i] >= 2) {
      arr[i] -= 2;
      if (!h) rec(i, m, p, 1);
      rec(i, m, p + 1, h);
      arr[i] += 2;
    }
    if (!honor && i <= len - 2 && arr[i + 1]) { arr[i]--; arr[i + 1]--; rec(i, m, p + 1, h); arr[i]++; arr[i + 1]++; }
    if (!honor && i <= len - 3 && arr[i + 2]) { arr[i]--; arr[i + 2]--; rec(i, m, p + 1, h); arr[i]++; arr[i + 2]++; }
    arr[i]--; rec(i + 1, m, p, h); arr[i]++;
  }
  rec(0, 0, 0, 0);
  const list = [...res].map(v => [Math.floor(v / 100), Math.floor(v / 10) % 10, v % 10]);
  memo.set(key, list);
  if (memo.size > 200000) memo.clear();
  return list;
}

export function standardShanten(cnt, need) {
  let opts = [[0, 0, 0]];
  const parts = [[cnt.slice(0, 9), false], [cnt.slice(9, 18), false], [cnt.slice(18, 27), false]];
  for (let k = 27; k < 34; k++) parts.push([[cnt[k]], true]);
  for (const [a, honor] of parts) {
    if (a.every(x => x === 0)) continue;
    const so = suitOpts(a, honor);
    const next = new Map();
    for (const [m1, p1, h1] of opts) for (const [m2, p2, h2] of so) {
      let m = m1 + m2, p = p1 + p2, h = h1 + h2;
      if (h > 1) { p += h - 1; h = 1; }
      if (m > need) m = need;
      const key = m * 1000 + Math.min(p, 20) * 10 + h;
      next.set(key, [m, Math.min(p, 20), h]);
    }
    opts = [...next.values()];
  }
  let best = 99;
  for (const [m, p, h] of opts) {
    const pp = Math.min(p, need - m);
    const s = 2 * (need - m) - pp - h;
    if (s < best) best = s;
  }
  return best;
}

export function shanten(tiles, rules, meldCount) {
  const { cnt, w } = splitWild(tiles, rules.wildCodes || []);
  const need = rules.setsNeeded - meldCount;
  let s = standardShanten(cnt, need) - w;
  if (meldCount === 0 && rules.sevenPairs && rules.setsNeeded === 4) {
    let pairs = 0, kinds = 0;
    for (const n of cnt) { if (n >= 2) pairs++; if (n > 0) kinds++; }
    const sp = 6 - pairs + Math.max(0, 7 - kinds) - w;
    if (sp < s) s = sp;
  }
  if (meldCount === 0 && rules.kokushi) {
    let kinds = 0, pair = 0;
    for (const i of YAOCHU) { if (cnt[i] > 0) kinds++; if (cnt[i] > 1) pair = 1; }
    const ks = 13 - kinds - pair - w;
    if (ks < s) s = ks;
  }
  return Math.max(s, -1);
}

// 聽哪些牌（回傳牌面陣列）
export function waits(tiles, rules, meldCount) {
  const res = [];
  for (let i = 0; i < 34; i++) {
    const code = codeOf(i);
    if (rules.allowed && !rules.allowed(code)) continue;
    const t = tiles.concat([{ id: -1, c: code }]);
    if (winShapes(t, rules, meldCount).length) res.push(code);
  }
  return res;
}

export { idx, codeOf };
