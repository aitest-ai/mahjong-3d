// 檢查電腦個性真的有差：勝率、每次胡牌平均得分、放槍率、副露次數、清混一色比例
import { Game } from '../shared/game.js';
import { decide } from '../shared/ai.js';
const variant = process.argv[2] || 'taiwan';
const N = +process.argv[3] || 200;
const TR = ['balanced', 'value', 'speed', 'defense'];
// 輪流所有 24 種座位排列，避免「誰坐誰下家」造成偏差
const PERMS = [];
(function perm(a, b = []) { if (!a.length) PERMS.push(b); a.forEach((x, i) => perm(a.filter((_, j) => j !== i), b.concat([x]))); })(TR);
const st = Object.fromEntries(TR.map(t => [t, { hands: 0, wins: 0, gain: 0, dealIn: 0, calls: 0, flush: 0, disc: 0 }]));
for (let k = 0; k < N; k++) {
  const traits = PERMS[k % PERMS.length];
  const g = new Game({ variant, hands: 1, fun: {}, seed: 5000 + k });
  g.startHand();
  let steps = 0;
  while (g.phase !== 'end' && steps++ < 5000) {
    for (let s = 0; s < 4; s++) {
      const a = decide(g, s, 'hard', traits[s]);
      if (a) { if (['pon', 'chi', 'kan'].includes(a.type)) st[traits[s]].calls++; if (a.type === 'discard' || a.type === 'riichi') st[traits[s]].disc++; g.act(s, a); break; }
    }
  }
  for (let s = 0; s < 4; s++) st[traits[s]].hands++;
  for (const r of g.results) {
    const t = st[traits[r.seat]];
    t.wins++; t.gain += r.deltas[r.seat];
    if (r.items.some(([n]) => /清一色|混一色/.test(n))) t.flush++;
    if (!r.tsumo) st[traits[r.from]].dealIn++;
  }
}
const pct = (a, b) => (b ? (a / b * 100).toFixed(1) + '%' : '-');
console.log(`${variant} ×${N}`);
console.log('個性      胡牌率  平均每胡  放槍率  每局副露  清混一色  每百張放槍');
for (const t of TR) { const x = st[t]; console.log(t.padEnd(9), pct(x.wins, x.hands).padStart(6), String(Math.round(x.gain / (x.wins || 1))).padStart(8), pct(x.dealIn, x.hands).padStart(7), (x.calls / x.hands).toFixed(2).padStart(8), pct(x.flush, x.wins).padStart(8), (x.dealIn / (x.disc || 1) * 100).toFixed(2).padStart(9)); }
