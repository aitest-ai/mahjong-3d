import { Game } from '../shared/game.js';
import { decide } from '../shared/ai.js';
const variants = process.argv[2] ? [process.argv[2]] : ['taiwan','riichi','fuzhou','sichuan','hongkong','guobiao','pushdown'];
const N = +process.argv[3] || 20;
for (const v of variants) {
  const stats = { hands: 0, wins: 0, draws: 0, tsumo: 0, steps: 0, items: {} };
  const t0 = Date.now();
  for (let k = 0; k < N; k++) {
    const g = new Game({ variant: v, hands: 1, fun: { skills: k%2==0, wheel: k%3==0, coach: true }, seed: (+process.env.SEED || 1000) + k });
    g.startHand();
    let steps = 0;
    while (true) {
      if (++steps > 5000) { console.log('STALL', v, k, g.phase, g.turn, JSON.stringify(g.claim?.opts)); process.exit(1); }
      if (g.phase === 'end') {
        stats.hands++;
        if (g.results.length) { stats.wins++; for (const r of g.results) { if (r.tsumo) stats.tsumo++; for (const [n] of r.items) stats.items[n] = (stats.items[n]||0)+1; } } else stats.draws++;
        const sum = g.players.reduce((a,p)=>a+p.points,0) + g.riichiPot*1000;
        if (sum !== g.rules.startPoints*4) { console.log('POINT LEAK', v, sum); }
        if (g.over) break;
        for (let s=0;s<4;s++) g.act(s,{type:'next'});
        g.startHand(); continue;
      }
      let acted = false;
      for (let s = 0; s < 4; s++) {
        const a = decide(g, s, ['easy','normal','hard'][s%3]);
        if (a) { const ok = g.act(s, a); if (!ok) { console.log('ILLEGAL', v, s, JSON.stringify(a), g.phase); process.exit(1);} acted = true; break; }
      }
      if (!acted) { console.log('NOACT', v, g.phase, g.turn); process.exit(1); }
      g.view(0, []);
    }
    stats.steps += steps;
  }
  const top = Object.entries(stats.items).sort((a,b)=>b[1]-a[1]).slice(0,10).map(([n,c])=>n+':'+c).join(' ');
  console.log(v, `hands=${stats.hands} wins=${stats.wins} draws=${stats.draws} tsumo=${stats.tsumo} ms=${Date.now()-t0}`, '\n   ', top);
}
