// 電腦玩家：向聽數＋進張數，困難難度會防守
import { shanten, waits } from './hand.js';
import { scoreWin } from './scoring.js';
import { idx, codeOf, toCounts, isHonor } from './tiles.js';

function visibleCounts(g, s) {
  const cnt = new Array(34).fill(0);
  const add = t => { const i = idx(t.c); if (i >= 0) cnt[i]++; };
  for (const P of g.seats) { P.discards.forEach(add); P.melds.forEach(m => m.tiles.forEach(add)); }
  g.seats[s].hand.forEach(add);
  if (g.goldTile) add(g.goldTile);
  g.doraIndicators().forEach(add);
  return cnt;
}

function evalHand(g, s, tiles, meldCount, vis) {
  const sh = shanten(tiles, g.hr, meldCount);
  let uke = 0;
  const allowed = g.rules.allowed;
  for (let i = 0; i < 34; i++) {
    const c = codeOf(i);
    if (allowed && !allowed(c)) continue;
    if (!g.rules.honors && i >= 27) continue;
    const left = 4 - vis[i];
    if (left <= 0) continue;
    if (shanten(tiles.concat([{ id: -1, c }]), g.hr, meldCount) < sh) uke += left;
  }
  return { sh, uke };
}

function tileValue(g, s, c) {
  // 越小越該打：孤張字牌、么九先打
  const P = g.seats[s];
  let v = 0;
  if (g.hr.wildCodes.includes(c)) return 1000;
  if (P.que && c[0] === P.que) return -1000;
  if (isHonor(c)) {
    const n = P.hand.filter(t => t.c === c).length;
    const yakuhai = ['z5', 'z6', 'z7', g.seatWind(s), g.roundWind()].includes(c);
    v += n >= 2 ? 6 : yakuhai ? 1 : -1;
  } else {
    const n = +c[1];
    v += n === 1 || n === 9 ? 0 : n === 2 || n === 8 ? 1 : 2;
  }
  if (g.doraIndicators().length) { /* 寶牌稍微留著 */ }
  return v;
}

function dangerOf(g, s, c, threats) {
  if (!threats.length) return 0;
  let d = 0;
  const vis = visibleCounts(g, s)[idx(c)];
  for (const t of threats) {
    const T = g.seats[t];
    if (T.discards.some(x => x.c === c)) continue; // 現物
    if (isHonor(c)) d += vis >= 3 ? 0.5 : vis === 2 ? 2 : 5;
    else {
      const n = +c[1];
      d += n === 1 || n === 9 ? 4 : n === 2 || n === 8 ? 6 : 8;
    }
  }
  return d;
}

function threatsFor(g, s) {
  return [0, 1, 2, 3].filter(o => o !== s && !g.seats[o].done && (g.seats[o].riichi || g.seats[o].melds.length >= (g.rules.setsNeeded >= 5 ? 3 : 3)));
}

// 有起和門檻的規則（國標 8 番、港式起糊、立直副露後要有役）
function needsValue(g, s) {
  const R = g.hr;
  if (R.key === 'guobiao' || R.key === 'hongkong') return (R.minFan ?? 0) > 0;
  if (R.key === 'riichi') return g.seats[s].melds.some(m => m.type !== 'ankan');
  return false;
}

// 聽牌時，只算「真的能胡（夠番／有役）」的進張
function validUke(g, s, rest, vis) {
  const P = g.seats[s];
  const saved = P.hand;
  let uke = 0;
  try {
    for (const c of waits(rest, g.hr, P.melds.length)) {
      const left = 4 - vis[idx(c)];
      if (left <= 0) continue;
      const t = { id: -7, c };
      P.hand = rest;
      let sc = scoreWin(g, s, { tsumo: false, tile: t, from: (s + 1) % 4 });
      let ok = sc && !sc.belowMin;
      if (!ok) {
        P.hand = rest.concat([t]);
        sc = scoreWin(g, s, { tsumo: true, tile: t });
        ok = sc && !sc.belowMin;
        if (ok) uke += left * 0.5; // 只能自摸才夠，算一半
      } else uke += left;
    }
  } finally { P.hand = saved; }
  return uke;
}

// 國標／港式：牌偏向某一門時往混一色、清一色做
function flushSuit(g, s) {
  if (g.hr.key !== 'guobiao') return null;
  const P = g.seats[s];
  const n = { m: 0, p: 0, s: 0 };
  for (const t of P.hand.concat(P.melds.flatMap(m => m.tiles))) if (n[t.c[0]] != null) n[t.c[0]]++;
  const best = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
  const total = n.m + n.p + n.s;
  const others = total - n[best];
  return n[best] >= 8 && others <= 4 && P.melds.every(m => m.tiles[0].c[0] === best || m.tiles[0].c[0] === 'z') ? best : null;
}

export function chooseDiscard(g, s, candidates, difficulty = 'normal') {
  const P = g.seats[s];
  const vis = visibleCounts(g, s);
  const byCode = new Map();
  for (const a of candidates) {
    const t = P.hand.find(x => x.id === a.id);
    if (!byCode.has(t.c)) byCode.set(t.c, a);
  }
  if (difficulty === 'easy' && Math.random() < 0.35) {
    const list = [...byCode.values()];
    return list[Math.floor(Math.random() * list.length)];
  }
  const threats = difficulty === 'hard' ? threatsFor(g, s) : [];
  const value = difficulty !== 'easy' && needsValue(g, s);
  const flush = difficulty !== 'easy' ? flushSuit(g, s) : null;
  let best = null;
  for (const [c, a] of byCode) {
    const rest = P.hand.filter(x => x.id !== a.id);
    const e = evalHand(g, s, rest, P.melds.length, vis);
    if (value && e.sh === 0) {
      const vu = validUke(g, s, rest, vis);
      if (vu > 0) e.uke = vu;
      else { e.sh = 1; e.uke *= 0.3; } // 聽了也胡不了，當作還差一步
    }
    let score = -e.sh * 1000 + e.uke * 10 + -tileValue(g, s, c);
    if (flush && e.sh >= 1) score += c[0] !== flush && c[0] !== 'z' ? 40 : 0;
    if (threats.length && e.sh >= 1) score -= dangerOf(g, s, c, threats) * (e.sh >= 2 ? 400 : 60);
    if (!best || score > best.score) best = { score, a };
  }
  return best.a;
}

function callImproves(g, s, removeIds, extraMelds = 1) {
  const P = g.seats[s];
  const vis = visibleCounts(g, s);
  const before = shanten(P.hand, g.hr, P.melds.length);
  const rest = P.hand.filter(t => !removeIds.includes(t.id));
  let bestAfter = 99;
  for (const t of rest) {
    const r = rest.filter(x => x !== t);
    const sh = shanten(r, g.hr, P.melds.length + extraMelds);
    if (sh < bestAfter) bestAfter = sh;
  }
  if (!rest.length) bestAfter = -1;
  return bestAfter < before;
}

export function decide(g, s, difficulty = 'normal') {
  const acts = g.actions(s);
  if (!acts.length) return null;
  const P = g.seats[s];
  const has = t => acts.find(a => a.type === t);
  const R = g.rules;
  if (has('next')) return has('next');
  if (has('qiangjin')) return has('qiangjin');
  if (has('exchange')) {
    const bySuit = { m: [], p: [], s: [] };
    for (const t of P.hand) bySuit[t.c[0]]?.push(t);
    const suit = Object.keys(bySuit).filter(k => bySuit[k].length >= 3).sort((a, b) => bySuit[a].length - bySuit[b].length)[0];
    const ids = bySuit[suit].slice().sort((a, b) => tileValue(g, s, a.c) - tileValue(g, s, b.c)).slice(0, 3).map(t => t.id);
    return { type: 'exchange', ids };
  }
  if (has('que')) {
    const n = { m: 0, p: 0, s: 0 };
    for (const t of P.hand) n[t.c[0]]++;
    const suit = Object.keys(n).sort((a, b) => n[a] - n[b])[0];
    return { type: 'que', suit };
  }
  if (has('pick')) {
    let best = null;
    for (const a of acts) {
      const t = g.lucky.choices.find(x => x.id === a.id);
      const sh = shanten(P.hand.concat([t]), g.hr, P.melds.length);
      if (!best || sh < best.sh) best = { sh, a };
    }
    return best.a;
  }
  if (has('ron')) return difficulty === 'easy' && Math.random() < 0.1 ? has('pass') : has('ron');
  if (has('tsumo')) return has('tsumo');
  if (has('pass')) {
    // 宣告階段
    const tile = g.claim.tile;
    const threats = threatsFor(g, s);
    const defensive = difficulty === 'hard' && threats.length && shanten(P.hand, g.hr, P.melds.length) >= 2;
    const yakuhai = ['z5', 'z6', 'z7', g.seatWind(s), g.roundWind()].includes(tile.c);
    const riichiStrict = R.key === 'riichi' && P.melds.length === 0 && !yakuhai;
    if (difficulty === 'easy') {
      const pick = acts.filter(a => a.type !== 'pass');
      return Math.random() < 0.5 ? pick[Math.floor(Math.random() * pick.length)] : has('pass');
    }
    if (has('kan') && !riichiStrict && (R.key === 'sichuan' || !defensive)) {
      const ids = P.hand.filter(t => t.c === tile.c).map(t => t.id);
      if (R.key === 'sichuan' || callImproves(g, s, ids, 1) || shanten(P.hand, g.hr, P.melds.length) <= 1) return has('kan');
    }
    if (has('pon') && !riichiStrict && !defensive) {
      const ids = P.hand.filter(t => t.c === tile.c).slice(0, 2).map(t => t.id);
      if (callImproves(g, s, ids)) return has('pon');
    }
    const chis = acts.filter(a => a.type === 'chi');
    if (chis.length && !riichiStrict && !defensive && R.key !== 'riichi') {
      for (const c of chis) if (callImproves(g, s, c.ids)) return c;
    }
    return has('pass');
  }
  // 自己的回合
  const an = has('ankan');
  if (an) {
    const rest = P.hand.filter(t => t.c !== an.code);
    if (shanten(rest, g.hr, P.melds.length + 1) <= shanten(P.hand.slice(0, -1), g.hr, P.melds.length)) return an;
  }
  if (has('kakan') && difficulty !== 'easy') return has('kakan');
  const skills = acts.filter(a => a.type === 'skill');
  if (skills.length && Math.random() < 0.3) {
    const sk = skills[Math.floor(Math.random() * skills.length)];
    if (sk.skill === 'swap') {
      const d = chooseDiscard(g, s, acts.filter(a => a.type === 'discard'), difficulty);
      return { type: 'skill', skill: 'swap', id: d.id };
    }
    return sk;
  }
  const riichis = acts.filter(a => a.type === 'riichi');
  if (riichis.length && difficulty !== 'easy') {
    return { ...chooseDiscard(g, s, riichis, difficulty), type: 'riichi' };
  }
  const discards = acts.filter(a => a.type === 'discard');
  return chooseDiscard(g, s, discards, difficulty);
}

// 給玩家的提示：建議打哪張
export function hint(g, s) {
  const acts = g.actions(s).filter(a => a.type === 'discard');
  if (!acts.length) return null;
  return chooseDiscard(g, s, acts, 'hard');
}
