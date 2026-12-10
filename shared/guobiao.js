// 中國國標麻將（MCR）計番：8 番起和，花牌另計。
// 依「不重複原則」：算了大番，就不再算它必然包含的小番（見 EXCLUDE）。
import { idx, toCounts } from './tiles.js';
import { isSevenPairs, isKokushi, isQuanbukao, zuhelongPerm, waits as waitsOf, splitWild } from './hand.js';

export const FAN = {
  大四喜: 88, 大三元: 88, 綠一色: 88, 九蓮寶燈: 88, 四槓: 88, 連七對: 88, 十三么: 88,
  清么九: 64, 小四喜: 64, 小三元: 64, 字一色: 64, 四暗刻: 64, 一色雙龍會: 64,
  一色四同順: 48, 一色四節高: 48,
  一色四步高: 32, 三槓: 32, 混么九: 32,
  七對: 24, 七星不靠: 24, 全雙刻: 24, 清一色: 24, 一色三同順: 24, 一色三節高: 24, 全大: 24, 全中: 24, 全小: 24,
  清龍: 16, 三色雙龍會: 16, 一色三步高: 16, 全帶五: 16, 三同刻: 16, 三暗刻: 16,
  全不靠: 12, 組合龍: 12, 大於五: 12, 小於五: 12, 三風刻: 12,
  花龍: 8, 推不倒: 8, 三色三同順: 8, 三色三節高: 8, 無番和: 8, 妙手回春: 8, 海底撈月: 8, 槓上開花: 8, 搶槓和: 8,
  碰碰和: 6, 混一色: 6, 三色三步高: 6, 五門齊: 6, 全求人: 6, 雙暗槓: 6, 雙箭刻: 6,
  全帶么: 4, 不求人: 4, 雙明槓: 4, 和絕張: 4,
  箭刻: 2, 圈風刻: 2, 門風刻: 2, 門前清: 2, 平和: 2, 四歸一: 2, 雙同刻: 2, 雙暗刻: 2, 暗槓: 2, 斷么: 2,
  一般高: 1, 喜相逢: 1, 連六: 1, 老少副: 1, 么九刻: 1, 明槓: 1, 缺一門: 1, 無字: 1, 邊張: 1, 嵌張: 1, 單釣將: 1, 自摸: 1,
};

const EXCLUDE = {
  大四喜: ['三風刻', '碰碰和', '圈風刻', '門風刻', '么九刻', '小四喜'],
  大三元: ['雙箭刻', '箭刻', '小三元'],
  綠一色: ['混一色'],
  九蓮寶燈: ['清一色', '不求人', '門前清', '無字', '么九刻', '缺一門'],
  四槓: ['三槓', '雙明槓', '雙暗槓', '明槓', '暗槓', '單釣將', '碰碰和'],
  連七對: ['清一色', '七對', '不求人', '門前清', '無字', '單釣將', '缺一門', '一般高', '連六'],
  十三么: ['五門齊', '不求人', '門前清', '單釣將', '混么九'],
  清么九: ['混么九', '碰碰和', '雙同刻', '無字', '么九刻', '全帶么', '三同刻'],
  小四喜: ['三風刻', '么九刻'],
  小三元: ['雙箭刻', '箭刻'],
  字一色: ['混么九', '碰碰和', '全帶么', '么九刻', '缺一門'],
  四暗刻: ['碰碰和', '不求人', '門前清', '三暗刻', '雙暗刻'],
  一色雙龍會: ['平和', '七對', '清一色', '一般高', '老少副', '無字', '缺一門'],
  一色四同順: ['一色三同順', '一般高', '四歸一', '一色三節高'],
  一色四節高: ['一色三同順', '一色三節高', '碰碰和'],
  一色四步高: ['一色三步高', '連六', '老少副'],
  三槓: ['雙明槓', '雙暗槓', '明槓', '暗槓'],
  混么九: ['碰碰和', '么九刻', '全帶么'],
  七對: ['不求人', '門前清', '單釣將'],
  七星不靠: ['五門齊', '不求人', '門前清', '全不靠', '單釣將'],
  全雙刻: ['碰碰和', '斷么', '無字'],
  清一色: ['無字', '缺一門'],
  一色三同順: ['一色三節高', '一般高'],
  一色三節高: ['一色三同順'],
  全大: ['大於五', '無字'], 全中: ['斷么', '無字'], 全小: ['小於五', '無字'],
  清龍: ['連六', '老少副'],
  三色雙龍會: ['喜相逢', '老少副', '無字', '平和'],
  全帶五: ['斷么'],
  三同刻: ['雙同刻'],
  三暗刻: ['雙暗刻'],
  全不靠: ['五門齊', '不求人', '門前清', '單釣將'],
  大於五: ['無字'], 小於五: ['無字'],
  推不倒: ['缺一門'],
  三色三同順: ['喜相逢'],
  妙手回春: ['自摸'],
  槓上開花: ['自摸'],
  搶槓和: ['和絕張'],
  全求人: ['單釣將'],
  雙暗槓: ['暗槓', '雙暗刻'],
  雙箭刻: ['箭刻'],
  不求人: ['自摸', '門前清'],
  雙明槓: ['明槓'],
  平和: ['無字'],
  斷么: ['無字'],
};

const YAO = i => i >= 27 || i % 9 === 0 || i % 9 === 8;
const suitOf = i => Math.floor(i / 9);
const num = i => i % 9; // 0..8
const isPung = x => x.t === 'pung' || x.t === 'kong';
const GREEN = new Set([19, 20, 21, 23, 25, 32]);
const TUIBUDAO = new Set([9, 10, 11, 12, 13, 16, 17, 19, 21, 22, 24, 25, 26, 33]);

function patternFans(G, ctx) {
  const F = [];
  const add = (n, k = 1) => { for (let j = 0; j < k; j++) F.push(n); };
  const sets = G.filter(x => x.t !== 'pair');
  const pair = G.find(x => x.t === 'pair');
  const chows = sets.filter(x => x.t === 'chow');
  const pungs = sets.filter(isPung);
  const kongs = sets.filter(x => x.t === 'kong');
  const winds = pungs.filter(x => x.i >= 27 && x.i <= 30);
  const dragons = pungs.filter(x => x.i >= 31);
  const concealedP = pungs.filter(x => !x.open).length;

  if (winds.length === 4) add('大四喜');
  else if (winds.length === 3 && pair && pair.i >= 27 && pair.i <= 30) add('小四喜');
  else if (winds.length === 3) add('三風刻');
  if (dragons.length === 3) add('大三元');
  else if (dragons.length === 2 && pair && pair.i >= 31) add('小三元');
  else if (dragons.length === 2) add('雙箭刻');
  else if (dragons.length === 1) add('箭刻');
  if (kongs.length === 4) add('四槓');
  else if (kongs.length === 3) add('三槓');
  else {
    const ck = kongs.filter(x => !x.open).length, ok = kongs.length - ck;
    if (ck === 2) add('雙暗槓');
    else if (ok === 2) add('雙明槓');
    else if (ck === 1 && ok === 1) { add('暗槓'); add('明槓'); }
    else if (ck === 1) add('暗槓');
    else if (ok === 1) add('明槓');
  }
  if (concealedP === 4) add('四暗刻');
  else if (concealedP === 3) add('三暗刻');
  else if (concealedP === 2) add('雙暗刻');
  if (pungs.length === 4) add('碰碰和');

  // 順子組合
  const cs = chows.map(x => x.i).sort((a, b) => a - b);
  const bySuit = [0, 1, 2].map(s => cs.filter(i => suitOf(i) === s).map(num));
  const cnt = a => { const m = {}; a.forEach(v => { m[v] = (m[v] || 0) + 1; }); return m; };
  bySuit.forEach((a, s) => {
    const m = cnt(a);
    const max = Math.max(0, ...Object.values(m));
    if (max === 4) add('一色四同順');
    else if (max === 3) add('一色三同順');
    else if (max === 2) add('一般高', Object.values(m).filter(v => v === 2).length);
    const u = [...new Set(a)].sort((x, y) => x - y);
    const so = a.slice().sort((x, y) => x - y);
    const d = so[1] - so[0];
    if (so.length === 4 && (d === 1 || d === 2) && so[2] - so[1] === d && so[3] - so[2] === d) add('一色四步高');
    else if ([1, 2].some(k => u.some(v => u.includes(v + k) && u.includes(v + 2 * k)))) add('一色三步高');
    if (u.includes(0) && u.includes(3) && u.includes(6)) add('清龍');
    if (m[0] >= 2 && m[6] >= 2 && pair && pair.i === s * 9 + 4) add('一色雙龍會');
    if (u.some(v => u.includes(v + 3))) add('連六');
    if (u.includes(0) && u.includes(6)) add('老少副');
  });
  // 跨門順子
  const allNums = [...new Set(cs.map(num))];
  for (const n of allNums) {
    const suits = new Set(cs.filter(i => num(i) === n).map(suitOf));
    if (suits.size === 3) add('三色三同順');
    else if (suits.size === 2) add('喜相逢');
  }
  const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  if (perms.some(([a, b, c]) => bySuit[a].includes(0) && bySuit[b].includes(3) && bySuit[c].includes(6))) add('花龍');
  if (perms.some(([a, b, c]) => [0, 1, 2, 3, 4].some(n => bySuit[a].includes(n) && bySuit[b].includes(n + 1) && bySuit[c].includes(n + 2)))) add('三色三步高');
  // 三色雙龍會
  for (const s of [0, 1, 2]) {
    const o = [0, 1, 2].filter(x => x !== s);
    if (o.every(x => bySuit[x].includes(0) && bySuit[x].includes(6)) && pair && pair.i === s * 9 + 4 && chows.length === 4) add('三色雙龍會');
  }
  // 刻子組合
  const sp = pungs.filter(x => x.i < 27);
  const pn = {};
  sp.forEach(x => { (pn[num(x.i)] ||= new Set()).add(suitOf(x.i)); });
  for (const n in pn) { if (pn[n].size === 3) add('三同刻'); else if (pn[n].size === 2) add('雙同刻'); }
  for (const s of [0, 1, 2]) {
    const ns = sp.filter(x => suitOf(x.i) === s).map(x => num(x.i)).sort((a, b) => a - b);
    if (ns.some(n => ns.includes(n + 1) && ns.includes(n + 2) && ns.includes(n + 3))) add('一色四節高');
    else if (ns.some(n => ns.includes(n + 1) && ns.includes(n + 2))) add('一色三節高');
  }
  for (let n = 0; n <= 6; n++) {
    const ok = [0, 1, 2].some(a => [0, 1, 2].some(b => [0, 1, 2].some(c => a !== b && b !== c && a !== c && sp.some(x => x.i === a * 9 + n) && sp.some(x => x.i === b * 9 + n + 1) && sp.some(x => x.i === c * 9 + n + 2))));
    if (ok) { add('三色三節高'); break; }
  }
  // 么九刻
  for (const x of pungs) {
    if (x.i >= 31) continue;
    if (x.i >= 27) {
      if (x.i === ctx.seatWind) add('門風刻');
      if (x.i === ctx.roundWind) add('圈風刻');
      if (x.i !== ctx.seatWind && x.i !== ctx.roundWind && winds.length < 3) add('么九刻');
    } else if (YAO(x.i)) add('么九刻');
  }
  // 整手
  const groupsHave = f => G.every(x => (x.t === 'chow' ? [0, 1, 2].some(d => f(x.i + d)) : f(x.i)));
  if (sets.every(x => x.t === 'chow') && pair && pair.i < 27) add('平和');
  if (groupsHave(i => i < 27 && num(i) === 4)) add('全帶五');
  if (groupsHave(YAO) && chows.length) add('全帶么');
  if (pungs.length === 4 && G.every(x => x.i < 27 && num(x.i) % 2 === 1)) add('全雙刻');
  return F;
}

function tileFans(codes) {
  const F = [];
  const I = codes.map(idx);
  const suits = new Set(I.filter(i => i < 27).map(suitOf));
  const honors = I.some(i => i >= 27);
  if (I.every(i => GREEN.has(i))) F.push('綠一色');
  if (I.every(i => i >= 27)) F.push('字一色');
  else if (I.every(i => YAO(i) && i < 27)) F.push('清么九');
  else if (I.every(YAO)) F.push('混么九');
  if (suits.size === 1 && !honors) F.push('清一色');
  else if (suits.size === 1 && honors) F.push('混一色');
  if (!honors) {
    if (I.every(i => num(i) >= 6)) F.push('全大');
    else if (I.every(i => num(i) >= 3 && num(i) <= 5)) F.push('全中');
    else if (I.every(i => num(i) <= 2)) F.push('全小');
    else if (I.every(i => num(i) >= 5)) F.push('大於五');
    else if (I.every(i => num(i) <= 3)) F.push('小於五');
  }
  if (I.every(i => TUIBUDAO.has(i))) F.push('推不倒');
  const has = [0, 1, 2].map(s => I.some(i => i < 27 && suitOf(i) === s));
  if (has.every(Boolean) && I.some(i => i >= 27 && i <= 30) && I.some(i => i >= 31)) F.push('五門齊');
  if (has.filter(Boolean).length === 2) F.push('缺一門');
  if (!honors) F.push('無字');
  if (I.every(i => !YAO(i))) F.push('斷么');
  return F;
}

function applyExclusions(list) {
  const sorted = list.slice().sort((a, b) => FAN[b] - FAN[a]);
  const banned = new Set();
  const keep = [];
  for (const n of sorted) {
    if (banned.has(n)) continue;
    keep.push(n);
    (EXCLUDE[n] || []).forEach(x => banned.add(x));
  }
  return keep;
}

export function guobiaoScore(g, seat, ctx, interp) {
  const P = g.seats[seat];
  const { res, tiles, cnt } = interp;
  const allTiles = tiles.concat(P.melds.flatMap(m => m.tiles));
  const codes = allTiles.map(t => t.c);
  const menzen = P.melds.every(m => m.type === 'ankan');
  const ctxW = { seatWind: idx(g.seatWind(seat)), roundWind: idx(g.roundWind()) };
  const situ = [];
  if (ctx.haitei) situ.push(ctx.tsumo ? '妙手回春' : '海底撈月');
  if (ctx.rinshan) situ.push('槓上開花');
  if (ctx.chankan) situ.push('搶槓和');
  if (ctx.lastOfKind) situ.push('和絕張');
  if (menzen && ctx.tsumo) situ.push('不求人');
  else if (menzen) situ.push('門前清');
  else if (ctx.tsumo) situ.push('自摸');
  if (!menzen && P.melds.length === 4 && !ctx.tsumo) situ.push('全求人');
  // 四歸一：四張一樣但沒有開槓
  const allCnt = toCounts(allTiles);
  const kongIdx = new Set(P.melds.filter(m => m.type === 'kan' || m.type === 'ankan' || m.type === 'kakan').map(m => idx(m.tiles[0].c)));
  for (let i = 0; i < 34; i++) if (allCnt[i] === 4 && !kongIdx.has(i)) situ.push('四歸一');

  const tf = tileFans(codes);
  const handBefore = ctx.tsumo ? P.hand.filter(t => t.id !== ctx.tile?.id) : P.hand;
  const singleWait = waitsOf(handBefore, g.hr, P.melds.length).length === 1;
  const cands = [];
  // 特殊牌型
  if (P.melds.length === 0 && isKokushi(cnt, 0)) cands.push(['十三么', ...situ]);
  if (P.melds.length === 0 && isSevenPairs(cnt, 0, false)) {
    const seq = (() => { for (let s = 0; s < 3; s++) for (let n = 0; n <= 2; n++) if ([0, 1, 2, 3, 4, 5, 6].every(k => cnt[s * 9 + n + k] === 2)) return true; return false; })();
    cands.push([seq ? '連七對' : '七對', ...situ, ...tf]);
  }
  if (P.melds.length === 0 && isQuanbukao(cnt)) {
    const seven = [27, 28, 29, 30, 31, 32, 33].every(i => cnt[i] === 1);
    const list = [seven ? '七星不靠' : '全不靠', ...situ, ...tf.filter(n => ['五門齊'].includes(n))];
    // 全不靠裡剛好有完整 147/258/369 也算組合龍
    const { cnt: c2 } = splitWild(tiles, []);
    if (KNIT_FULL(c2)) list.push('組合龍');
    cands.push(list);
  }
  const zl = zuhelongPerm(cnt, 4 - P.melds.length);
  if (zl) cands.push(['組合龍', ...situ, ...tf.filter(n => ['五門齊', '缺一門', '無字'].includes(n))]);
  // 九蓮寶燈
  if (menzen && P.melds.length === 0) {
    const hb = toCounts(handBefore);
    for (let s = 0; s < 3; s++) {
      const ok = hb.every((n, i) => (suitOf(i) === s && i < 27 ? n === [3, 1, 1, 1, 1, 1, 1, 1, 3][num(i)] : n === 0));
      if (ok) cands.push(['九蓮寶燈', ...situ]);
    }
  }
  for (const r of res) {
    const list = [...situ, ...tf, ...patternFans(r.groups, ctxW)];
    if (singleWait) {
      if (r.wait === 'penchan') list.push('邊張');
      else if (r.wait === 'kanchan') list.push('嵌張');
      else if (r.wait === 'tanki') list.push('單釣將');
    }
    cands.push(list);
  }
  let best = null;
  for (const raw of cands) {
    let kept = applyExclusions(raw);
    let fan = kept.reduce((a, n) => a + FAN[n], 0);
    if (fan === 0) { kept = ['無番和']; fan = 8; }
    if (!best || fan > best.fan) best = { fan, kept };
  }
  if (!best) return null;
  const flowers = P.flowers.length;
  const tally = {};
  best.kept.forEach(n => { tally[n] = (tally[n] || 0) + 1; });
  const items = Object.entries(tally).map(([n, k]) => [k > 1 ? `${n}×${k}` : n, FAN[n] * k]);
  if (flowers) items.push(['花牌', flowers]);
  const total = best.fan + flowers;
  const minFan = g.hr.minFan ?? 8;
  if (best.fan < minFan) return { units: best.fan, items, belowMin: true };
  const v = total * (g.rules.perUnit || 1);
  const base = 8 * (g.rules.perUnit || 1);
  return {
    units: total, items, label: `${total} 番`, total: v + base,
    pay: ctx.tsumo ? { tsumoDealer: v + base, tsumoOther: v + base } : { ron: v + base, ronOthers: base },
  };
}

function KNIT_FULL(c) {
  const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  return perms.some(p => p.every((s, k) => [k, k + 3, k + 6].every(n => c[s * 9 + n] > 0)));
}
