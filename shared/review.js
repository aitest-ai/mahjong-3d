// 牌效率檢討：每次打牌時，比較你打的牌和「向聽最少、進張最多」的打法
import { codeOf, idx } from './tiles.js';
import { shanten } from './hand.js';

// visible：34 格陣列，打牌當下自己看得到的牌（自己手牌、所有牌河、副露、寶牌指示、金）
export function evaluateDiscards(hand, meldCount, rules, visible, candidates) {
  const allowed = rules.allowed;
  const res = [];
  for (const c of [...new Set(candidates)]) {
    const k = hand.findIndex(t => t.c === c);
    if (k < 0) continue;
    const rest = hand.slice(0, k).concat(hand.slice(k + 1));
    const sh = shanten(rest, rules, meldCount);
    let uke = 0;
    const accept = [];
    for (let i = 0; i < 34; i++) {
      const code = codeOf(i);
      if (allowed && !allowed(code)) continue;
      if (rules.honors === false && i >= 27) continue;
      const left = 4 - (visible[i] || 0);
      if (left <= 0) continue;
      if (shanten(rest.concat([{ id: -1, c: code }]), rules, meldCount) < sh) { uke += left; accept.push(code); }
    }
    res.push({ c, sh, uke, accept });
  }
  res.sort((a, b) => a.sh - b.sh || b.uke - a.uke || idx(a.c) - idx(b.c));
  return res;
}

// 評等：退向聽算失誤；同向聽看進張比例
export function grade(pick, list) {
  const best = list[0];
  const mine = list.find(x => x.c === pick) || best;
  let ratio, verdict;
  if (mine.sh > best.sh) { ratio = 0; verdict = 'miss'; }
  else {
    ratio = best.uke > 0 ? mine.uke / best.uke : 1;
    verdict = ratio >= 0.999 ? 'best' : ratio >= 0.85 ? 'good' : ratio >= 0.6 ? 'ok' : 'miss';
  }
  return { best, mine, ratio, verdict };
}

export const VERDICT = {
  best: { icon: '✅', name: '最佳' },
  good: { icon: '🙂', name: '不錯' },
  ok: { icon: '⚠️', name: '可以更好' },
  miss: { icon: '❌', name: '失誤' },
};
