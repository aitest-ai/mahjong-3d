// 檢查電腦個性真的有差：勝率、每次胡牌平均得分、放槍率、副露次數、清混一色比例
import { Game } from '../shared/game.js';
import { decide } from '../shared/ai.js';
const variant = process.argv[2] || 'taiwan';
const N = +process.argv[3] || 200;
const TR = ['balanced', 'value', 'speed', 'defense'];
const st = Object.fromEntries(TR.map(t => [t, { hands: 0, wins: 0, gain: 0, dealIn: 0, calls: 0, flush: 0 }]));
for (let k = 0; k < N; k++) {
  const traits = TR.map((_, i) => TR[(i + k) % 4]);
  const g = new Game({ variant, hands: 1, fun: {}, seed: 5000 + k });
  g.startHand();
  let steps = 0;
  while (g.phase !== 'end' && steps++ < 5000) {
    for (let s = 0; s < 4; s++) {
      const a = decide(g, s, 'hard', traits[s]);
      if (a) { if (['pon', 'chi', 'kan'].includes(a.type)) st[traits[s]].calls++; g.act(s, a); break; }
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
console.log('個性      胡牌率  平均每胡  放槍率  每局副露  清混一色');
for (const t of TR) { const x = st[t]; console.log(t.padEnd(9), pct(x.wins, x.hands).padStart(6), String(Math.round(x.gain / (x.wins || 1))).padStart(8), pct(x.dealIn, x.hands).padStart(7), (x.calls / x.hands).toFixed(2).padStart(8), pct(x.flush, x.wins).padStart(8)); }
