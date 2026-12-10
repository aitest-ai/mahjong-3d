// 各規則計分。scoreWin(g, seat, ctx) → { units, items:[[名稱, 值]], pay:{ron}|{tsumoDealer,tsumoOther}, limit? } 或 null（不成立）
import { idx, codeOf, isHonor, isDragon, isWind, doraFromIndicator, toCounts } from './tiles.js';
import { decompose, isSevenPairs, isKokushi, splitWild, waits as waitsOf } from './hand.js';
import { guobiaoScore } from './guobiao.js';

const YAO = i => i >= 27 || i % 9 === 0 || i % 9 === 8;
const TERM = i => i < 27 && (i % 9 === 0 || i % 9 === 8);
const suitIdx = i => (i < 27 ? Math.floor(i / 9) : 3);
const ceil100 = x => Math.ceil(x / 100) * 100;

// 把手牌整理成多種「解讀」
function interpretations(g, seat, ctx) {
  const P = g.seats[seat];
  const hr = g.hr;
  const tiles = ctx.tsumo ? P.hand.slice() : P.hand.concat([ctx.tile]);
  const { cnt, w } = splitWild(tiles, hr.wildCodes);
  const need = hr.setsNeeded - P.melds.length;
  const meldGroups = P.melds.map(m => {
    const i0 = Math.min(...m.tiles.map(t => idx(t.c)).filter(x => x >= 0));
    if (m.type === 'chi') return { t: 'chow', i: i0, open: true };
    if (m.type === 'pon') return { t: 'pung', i: i0, open: true };
    return { t: 'kong', i: i0, open: m.type !== 'ankan' };
  });
  const wi = ctx.tile ? idx(ctx.tile.c) : -1;
  const wildIdx = hr.wildCodes.length ? idx(hr.wildCodes[0]) : 31;
  const res = [];
  for (const dec of decompose(cnt, w, need, 48)) {
    const base = dec.map(gr => ({ ...gr, i: gr.i < 0 ? wildIdx : gr.i, open: false }));
    const cand = [];
    base.forEach((gr, k) => {
      if (wi < 0) return;
      if ((gr.t === 'pair' || gr.t === 'pung') && gr.i === wi) cand.push(k);
      if (gr.t === 'chow' && wi >= gr.i && wi <= gr.i + 2) cand.push(k);
    });
    if (!cand.length) cand.push(-1);
    for (const k of cand) {
      const groups = base.map((gr, j) => ({ ...gr, hasWin: j === k }));
      let wait = 'ryanmen';
      if (k >= 0) {
        const gr = groups[k];
        if (gr.t === 'pair') wait = 'tanki';
        else if (gr.t === 'pung') { wait = 'shanpon'; if (!ctx.tsumo) gr.open = true; }
        else {
          const d = wi - gr.i;
          if (d === 1) wait = 'kanchan';
          else if ((d === 0 && gr.i % 9 === 6) || (d === 2 && gr.i % 9 === 0)) wait = 'penchan';
        }
      }
      res.push({ groups: groups.concat(meldGroups), wait, kind: 'standard' });
    }
  }
  return { res, tiles, cnt, w };
}

function commonFacts(g, seat, ctx, tiles) {
  const P = g.seats[seat];
  const all = tiles.concat(P.melds.flatMap(m => m.tiles));
  const codes = all.map(t => t.c);
  const menzen = P.melds.every(m => m.type === 'ankan');
  const suits = new Set(codes.filter(c => !isHonor(c) && !g.hr.wildCodes.includes(c)).map(c => c[0]));
  const hasHonor = codes.some(c => isHonor(c) && !g.hr.wildCodes.includes(c));
  return { P, all, codes, menzen, suits, hasHonor };
}

function sameChows(groups) {
  const chows = groups.filter(x => x.t === 'chow').map(x => x.i).sort((a, b) => a - b);
  let pairs = 0;
  const used = new Array(chows.length).fill(false);
  for (let a = 0; a < chows.length; a++) {
    if (used[a]) continue;
    for (let b = a + 1; b < chows.length; b++) if (!used[b] && chows[a] === chows[b]) { used[a] = used[b] = true; pairs++; break; }
  }
  return pairs;
}

function hasSanshoku(groups) {
  const ch = groups.filter(x => x.t === 'chow');
  for (const c of ch) {
    const n = c.i % 9;
    if ([0, 1, 2].every(s => ch.some(x => x.i === s * 9 + n))) return true;
  }
  return false;
}
function hasIttsu(groups) {
  const ch = groups.filter(x => x.t === 'chow').map(x => x.i);
  return [0, 9, 18].some(s => ch.includes(s) && ch.includes(s + 3) && ch.includes(s + 6));
}
const pungLike = x => x.t === 'pung' || x.t === 'kong';

// ---------------- 日本立直 ----------------
function riichiScore(g, seat, ctx) {
  const { res, tiles, cnt, w } = interpretations(g, seat, ctx);
  const F = commonFacts(g, seat, ctx, tiles);
  const P = F.P;
  const dealer = g.dealer === seat;
  const seatWind = idx(g.seatWind(seat)), roundWind = idx(g.roundWind());
  const isYakuhai = i => i === 31 || i === 32 || i === 33 || i === seatWind || i === roundWind;
  const first = g.turnCount[seat] === 0 && g.noCallsYet;

  const situational = [];
  if (P.riichi) situational.push([P.doubleRiichi ? '兩立直' : '立直', P.doubleRiichi ? 2 : 1]);
  if (P.riichi && P.ippatsu) situational.push(['一發', 1]);
  if (ctx.tsumo && F.menzen) situational.push(['門前清自摸和', 1]);
  if (ctx.haitei) situational.push([ctx.tsumo ? '海底摸月' : '河底撈魚', 1]);
  if (ctx.rinshan) situational.push(['嶺上開花', 1]);
  if (ctx.chankan) situational.push(['搶槓', 1]);

  const allCodes = F.codes;
  const allIdx = allCodes.map(idx);
  const tanyao = allIdx.every(i => !YAO(i));
  const flush = F.suits.size === 1;

  const yakumanCommon = [];
  if (first && ctx.tsumo) yakumanCommon.push([dealer ? '天和' : '地和', 13]);
  if (allIdx.every(i => i >= 27)) yakumanCommon.push(['字一色', 13]);
  if (allIdx.every(i => TERM(i))) yakumanCommon.push(['清老頭', 13]);
  const green = new Set([19, 20, 21, 23, 25, 32]);
  if (allIdx.every(i => green.has(i))) yakumanCommon.push(['綠一色', 13]);

  const cands = [];
  // 七對子
  if (F.menzen && P.melds.length === 0 && isSevenPairs(cnt, w, true)) {
    const items = situational.slice();
    items.push(['七對子', 2]);
    if (tanyao) items.push(['斷么九', 1]);
    if (allIdx.every(i => YAO(i))) items.push(['混老頭', 2]);
    if (flush) items.push(F.hasHonor ? ['混一色', 3] : ['清一色', 6]);
    cands.push({ items, fu: 25, yakuman: yakumanCommon.slice() });
  }
  if (F.menzen && P.melds.length === 0 && isKokushi(cnt, w)) cands.push({ items: [], fu: 30, yakuman: [['國士無雙', 13]] });

  for (const it of res) {
    const G = it.groups;
    const items = situational.slice();
    const ym = yakumanCommon.slice();
    const pair = G.find(x => x.t === 'pair');
    const sets = G.filter(x => x.t !== 'pair');
    const ankou = sets.filter(x => pungLike(x) && !x.open).length;
    const dragonP = sets.filter(x => pungLike(x) && x.i >= 31).length;
    const windP = sets.filter(x => pungLike(x) && x.i >= 27 && x.i <= 30).length;
    if (ankou === 4) ym.push(['四暗刻', 13]);
    if (dragonP === 3) ym.push(['大三元', 13]);
    if (windP === 4) ym.push(['大四喜', 13]);
    else if (windP === 3 && pair && pair.i >= 27 && pair.i <= 30) ym.push(['小四喜', 13]);

    const allChow = sets.every(x => x.t === 'chow');
    const pinfu = F.menzen && allChow && pair && !isYakuhai(pair.i) && it.wait === 'ryanmen';
    if (tanyao) items.push(['斷么九', 1]);
    if (pinfu) items.push(['平和', 1]);
    if (F.menzen) {
      const sp = sameChows(G);
      if (sp === 2) items.push(['二盃口', 3]);
      else if (sp === 1) items.push(['一盃口', 1]);
    }
    for (const x of sets) if (pungLike(x)) {
      if (x.i >= 31) items.push(['役牌・' + ['白', '發', '中'][33 - x.i === 0 ? 0 : 33 - x.i === 1 ? 1 : 2], 1]);
      if (x.i === seatWind) items.push(['自風', 1]);
      if (x.i === roundWind) items.push(['場風', 1]);
    }
    if (hasSanshoku(G)) items.push(['三色同順', F.menzen ? 2 : 1]);
    if (hasIttsu(G)) items.push(['一氣通貫', F.menzen ? 2 : 1]);
    if (sets.every(pungLike)) items.push(['對對和', 2]);
    if (ankou === 3) items.push(['三暗刻', 2]);
    if (dragonP === 2 && pair && pair.i >= 31) items.push(['小三元', 2]);
    const allYaoGroups = G.every(x => (x.t === 'chow' ? (x.i % 9 === 0 || x.i % 9 === 6) : YAO(x.i)));
    if (allYaoGroups && sets.some(x => x.t === 'chow')) {
      if (F.hasHonor) items.push(['混全帶么九', F.menzen ? 2 : 1]);
      else items.push(['純全帶么九', F.menzen ? 3 : 2]);
    }
    if (allIdx.every(i => YAO(i)) && !allIdx.every(i => i >= 27)) items.push(['混老頭', 2]);
    if (flush) items.push(F.hasHonor ? ['混一色', F.menzen ? 3 : 2] : ['清一色', F.menzen ? 6 : 5]);

    // 符
    let fu = 20;
    if (pinfu && ctx.tsumo) fu = 20;
    else {
      if (F.menzen && !ctx.tsumo) fu += 10;
      if (ctx.tsumo) fu += 2;
      if (pair) {
        if (pair.i >= 31) fu += 2;
        if (pair.i === seatWind) fu += 2;
        if (pair.i === roundWind) fu += 2;
      }
      if (['kanchan', 'penchan', 'tanki'].includes(it.wait)) fu += 2;
      for (const x of sets) if (pungLike(x)) {
        let f = 2;
        if (!x.open) f *= 2;
        if (YAO(x.i)) f *= 2;
        if (x.t === 'kong') f *= 4;
        fu += f;
      }
      fu = Math.ceil(fu / 10) * 10;
      if (!F.menzen && fu < 30) fu = 30;
    }
    cands.push({ items, fu, yakuman: ym });
  }
  if (!cands.length) return null;

  // 寶牌
  const doraCodes = g.doraIndicators().map(t => doraFromIndicator(t.c));
  const uraCodes = P.riichi ? g.uraIndicators().map(t => doraFromIndicator(t.c)) : [];
  let dora = 0, ura = 0;
  for (const c of allCodes) { for (const d of doraCodes) if (c === d) dora++; for (const d of uraCodes) if (c === d) ura++; }
  const aka = F.all.filter(t => t.red).length;

  let best = null;
  for (const c of cands) {
    let han, items, limitName = '', basePts;
    if (c.yakuman.length) {
      const n = c.yakuman.reduce((a, b) => a + b[1], 0) / 13;
      items = c.yakuman; han = 13 * n; basePts = 8000 * n; limitName = n > 1 ? `${n}倍役滿` : '役滿';
    } else {
      items = c.items.slice();
      han = items.reduce((a, b) => a + b[1], 0);
      if (han === 0) continue;
      if (dora) items.push(['寶牌', dora]);
      if (ura) items.push(['裏寶牌', ura]);
      if (aka) items.push(['赤寶牌', aka]);
      han += dora + ura + aka;
      let b = c.fu * Math.pow(2, han + 2);
      if (han >= 13) { b = 8000; limitName = '累計役滿'; }
      else if (han >= 11) { b = 6000; limitName = '三倍滿'; }
      else if (han >= 8) { b = 4000; limitName = '倍滿'; }
      else if (han >= 6) { b = 3000; limitName = '跳滿'; }
      else if (han >= 5 || b > 2000) { b = 2000; limitName = '滿貫'; }
      basePts = b;
    }
    const total = dealer ? ceil100(basePts * 6) : ceil100(basePts * 4);
    if (!best || total > best.total) {
      best = {
        units: han, fu: c.fu, items, limit: limitName, total,
        label: limitName || `${c.fu}符${han}翻`,
        pay: ctx.tsumo
          ? (dealer ? { tsumoDealer: 0, tsumoOther: ceil100(basePts * 2) } : { tsumoDealer: ceil100(basePts * 2), tsumoOther: ceil100(basePts) })
          : { ron: total },
      };
    }
  }
  return best;
}

// ---------------- 臺灣十六張 ----------------
function taiwanScore(g, seat, ctx) {
  const { res, tiles } = interpretations(g, seat, ctx);
  const F = commonFacts(g, seat, ctx, tiles);
  const P = F.P;
  const R = g.rules;
  if (!res.length && !ctx.special) return null;
  const seatW = g.seatWindIndex(seat); // 0..3
  const dealerInvolved = g.dealer === seat || (!ctx.tsumo && ctx.from === g.dealer);
  const allIdx = F.codes.map(idx);
  const flowers = P.flowers.map(t => t.c);
  const situ = [];
  if (dealerInvolved) situ.push(['莊家', 1]);
  if (dealerInvolved && g.renchan > 0) situ.push([`連${g.renchan}拉${g.renchan}`, g.renchan * 2]);
  if (F.menzen && ctx.tsumo) situ.push(['門清自摸', 3]);
  else if (F.menzen) situ.push(['門清', 1]);
  else if (ctx.tsumo) situ.push(['自摸', 1]);
  // 花
  const own = [`f${seatW + 1}`, `f${seatW + 5}`];
  const ownCount = flowers.filter(c => own.includes(c)).length;
  if (ownCount) situ.push(['正花', ownCount]);
  if (['f1', 'f2', 'f3', 'f4'].every(c => flowers.includes(c))) situ.push(['春夏秋冬', 2]);
  if (['f5', 'f6', 'f7', 'f8'].every(c => flowers.includes(c))) situ.push(['梅蘭竹菊', 2]);
  if (ctx.special === 'baxian') situ.push(['八仙過海', 8]);
  if (ctx.special === 'qiqiangyi') situ.push(['七搶一', 8]);
  if (ctx.haitei) situ.push([ctx.tsumo ? '海底撈月' : '河底撈魚', 1]);
  if (ctx.rinshan) situ.push(['槓上開花', 1]);
  if (ctx.chankan) situ.push(['搶槓', 1]);
  const first = g.turnCount[seat] === 0 && g.noCallsYet;
  if (first && ctx.tsumo) situ.push([g.dealer === seat ? '天胡' : '地胡', g.dealer === seat ? 24 : 16]);
  if (ctx.special) return finishTai(g, seat, ctx, situ);

  const wl = waitsOf(ctx.tsumo ? P.hand.filter(t => t.id !== ctx.tile?.id) : P.hand, g.hr, P.melds.length);
  let best = null;
  for (const it of res) {
    const G = it.groups;
    const items = situ.slice();
    const sets = G.filter(x => x.t !== 'pair');
    const pair = G.find(x => x.t === 'pair');
    const dragonP = sets.filter(x => pungLike(x) && x.i >= 31).length;
    const windP = sets.filter(x => pungLike(x) && x.i >= 27 && x.i <= 30).length;
    for (const x of sets) if (pungLike(x)) {
      if (x.i >= 31 && dragonP < 3) items.push([['中', '發', '白'][x.i - 31], 1]);
      if (x.i === 27 + seatW && windP < 3) items.push(['門風', 1]);
      if (x.i === idx(g.roundWind()) && windP < 3) items.push(['圈風', 1]);
    }
    if (dragonP === 3) items.push(['大三元', 8]);
    else if (dragonP === 2 && pair && pair.i >= 31) items.push(['小三元', 4]);
    if (windP === 4) items.push(['大四喜', 16]);
    else if (windP === 3 && pair && pair.i >= 27 && pair.i <= 30) items.push(['小四喜', 8]);
    const allChow = sets.every(x => x.t === 'chow');
    if (allChow && !F.hasHonor && !P.flowers.length && !ctx.tsumo && wl.length >= 2) items.push(['平胡', 2]);
    if (sets.every(pungLike)) items.push(['碰碰胡', 4]);
    const ankou = sets.filter(x => pungLike(x) && !x.open).length;
    if (ankou >= 5) items.push(['五暗刻', 8]);
    else if (ankou === 4) items.push(['四暗刻', 5]);
    else if (ankou === 3) items.push(['三暗刻', 2]);
    if (P.melds.filter(m => m.type !== 'ankan').length === 5 && !ctx.tsumo) items.push(['全求人', 2]);
    if (allIdx.every(i => i >= 27)) items.push(['字一色', 16]);
    else if (F.suits.size === 1) items.push(F.hasHonor ? ['混一色', 4] : ['清一色', 8]);
    if (wl.length === 1) items.push(['獨聽', 1]);
    const tai = items.reduce((a, b) => a + b[1], 0);
    if (!best || tai > best.tai) best = { tai, items };
  }
  if (!best) return null;
  return finishTai(g, seat, ctx, best.items);
}
function finishTai(g, seat, ctx, items) {
  const R = g.rules;
  const tai = items.reduce((a, b) => a + b[1], 0);
  const v = R.base + R.perUnit * tai;
  return { units: tai, items, label: `${tai} 台`, total: v, pay: ctx.tsumo ? { tsumoDealer: v, tsumoOther: v } : { ron: v } };
}

// ---------------- 香港 ----------------
function hongkongScore(g, seat, ctx) {
  const { res, tiles, cnt, w } = interpretations(g, seat, ctx);
  const F = commonFacts(g, seat, ctx, tiles);
  const P = F.P;
  const R = g.hr;
  const seatW = g.seatWindIndex(seat);
  const flowers = P.flowers.map(t => t.c);
  const allIdx = F.codes.map(idx);
  const situ = [];
  if (ctx.tsumo) situ.push(['自摸', 1]);
  if (F.menzen) situ.push(['門前清', 1]);
  if (!flowers.length) situ.push(['無花', 1]);
  const ownN = flowers.filter(c => c === `f${seatW + 1}` || c === `f${seatW + 5}`).length;
  if (ownN) situ.push(['正花', ownN]);
  if (['f1', 'f2', 'f3', 'f4'].every(c => flowers.includes(c))) situ.push(['一台花', 2]);
  if (['f5', 'f6', 'f7', 'f8'].every(c => flowers.includes(c))) situ.push(['一台花', 2]);
  if (ctx.haitei) situ.push(['海底撈月', 1]);
  if (ctx.rinshan) situ.push(['槓上開花', 1]);
  if (ctx.chankan) situ.push(['搶槓', 1]);
  const first = g.turnCount[seat] === 0 && g.noCallsYet;
  const cands = [];
  if (first && ctx.tsumo) cands.push([[g.dealer === seat ? '天糊' : '地糊', 13]]);
  if (P.melds.length === 0 && isKokushi(cnt, w)) cands.push([['十三么', 13]]);
  if (P.melds.length === 0 && isSevenPairs(cnt, w, true)) {
    const it = situ.concat([['七對子', 4]]);
    if (F.suits.size === 1) it.push(F.hasHonor ? ['混一色', 3] : ['清一色', 7]);
    cands.push(it);
  }
  for (const r of res) {
    const G = r.groups;
    const items = situ.slice();
    const sets = G.filter(x => x.t !== 'pair');
    const pair = G.find(x => x.t === 'pair');
    const dragonP = sets.filter(x => pungLike(x) && x.i >= 31).length;
    const windP = sets.filter(x => pungLike(x) && x.i >= 27 && x.i <= 30).length;
    for (const x of sets) if (pungLike(x)) {
      if (x.i >= 31) items.push(['三元牌', 1]);
      if (x.i === 27 + seatW) items.push(['門風', 1]);
      if (x.i === idx(g.roundWind())) items.push(['圈風', 1]);
    }
    if (dragonP === 3) items.push(['大三元', 8]);
    else if (dragonP === 2 && pair && pair.i >= 31) items.push(['小三元', 5]);
    if (windP === 4) items.push(['大四喜', 13]);
    else if (windP === 3 && pair && pair.i >= 27 && pair.i <= 30) items.push(['小四喜', 10]);
    if (sets.every(x => x.t === 'chow')) items.push(['平糊', 1]);
    if (sets.every(pungLike)) items.push(['對對糊', 3]);
    if (allIdx.every(i => i >= 27)) items.push(['字一色', 10]);
    else if (F.suits.size === 1) items.push(F.hasHonor ? ['混一色', 3] : ['清一色', 7]);
    if (allIdx.every(i => YAO(i)) && !allIdx.every(i => i >= 27)) items.push(['么九', 4]);
    if (sets.filter(x => pungLike(x) && !x.open).length === 4) items.push(['坎坎糊', 8]);
    cands.push(items);
  }
  let best = null;
  for (const items of cands) {
    let fan = items.reduce((a, b) => a + b[1], 0);
    if (!best || fan > best.fan) best = { fan, items };
  }
  if (!best) return null;
  const fan = Math.min(best.fan, R.maxFan);
  if (fan < (R.minFan ?? 0)) return { units: fan, items: best.items, belowMin: true };
  const v = R.base * Math.pow(2, fan);
  const items = best.items.length ? best.items : [['雞糊', 0]];
  return { units: fan, items, label: `${fan} 番`, total: v, pay: ctx.tsumo ? { tsumoDealer: v / 2, tsumoOther: v / 2 } : { ron: v } };
}

// ---------------- 四川血戰 ----------------
function sichuanScore(g, seat, ctx) {
  const { res, tiles, cnt, w } = interpretations(g, seat, ctx);
  const F = commonFacts(g, seat, ctx, tiles);
  const P = F.P;
  const R = g.rules;
  const situ = [];
  if (ctx.tsumo) situ.push(['自摸', 1]);
  if (ctx.rinshan) situ.push(['槓上花', 1]);
  if (ctx.afterKanDiscard) situ.push(['槓上炮', 1]);
  if (ctx.chankan) situ.push(['搶槓胡', 1]);
  if (ctx.haitei) situ.push([ctx.tsumo ? '海底撈月' : '海底炮', 1]);
  const first = g.turnCount[seat] === 0 && g.noCallsYet;
  if (first && ctx.tsumo) situ.push([g.dealer === seat ? '天胡' : '地胡', 5]);
  const flush = F.suits.size === 1;
  // 根：四張一樣
  const allCnt = toCounts(F.all);
  const gen = allCnt.filter(n => n === 4).length;
  const cands = [];
  if (P.melds.length === 0 && isSevenPairs(cnt, w, false)) {
    const it = situ.slice();
    if (gen) { it.push(['龍七對', 3]); if (gen > 1) it.push(['根', gen - 1]); } else it.push(['七對', 2]);
    if (flush) it.push(['清一色', 2]);
    cands.push(it);
  }
  for (const r of res) {
    const it = situ.slice();
    const sets = r.groups.filter(x => x.t !== 'pair');
    if (sets.every(pungLike)) it.push(['對對胡', 1]);
    if (flush) it.push(['清一色', 2]);
    if (r.groups.every(x => (x.t === 'chow' ? (x.i % 9 === 0 || x.i % 9 === 6) : TERM(x.i)))) it.push(['全帶么', 2]);
    if (P.melds.length === 4) it.push(['金鉤釣', 2]);
    if (gen) it.push(['根', gen]);
    if (!it.some(x => !['自摸'].includes(x[0]))) it.unshift(['平胡', 0]);
    cands.push(it);
  }
  let best = null;
  for (const items of cands) {
    const fan = items.reduce((a, b) => a + b[1], 0);
    if (!best || fan > best.fan) best = { fan, items };
  }
  if (!best) return null;
  const fan = Math.min(best.fan, R.maxFan);
  const v = R.base * Math.pow(2, fan);
  return { units: fan, items: best.items, label: `${fan} 番`, total: v, pay: ctx.tsumo ? { tsumoDealer: v, tsumoOther: v } : { ron: v } };
}

// ---------------- 福州 ----------------
function fuzhouScore(g, seat, ctx) {
  const { res, tiles } = interpretations(g, seat, ctx);
  const F = commonFacts(g, seat, ctx, tiles);
  const P = F.P;
  const R = g.rules;
  const gold = g.gold;
  const golds = tiles.filter(t => t.c === gold).length;
  if (!res.length && !ctx.sanjin) return null;
  const items = [['底', 5]];
  if (P.flowers.length) items.push(['花', P.flowers.length]);
  if (golds) items.push(['金', golds]);
  const kanPts = P.melds.reduce((a, m) => a + (m.type === 'ankan' ? 2 : m.type === 'kan' || m.type === 'kakan' ? 1 : 0), 0);
  if (kanPts) items.push(['槓', kanPts]);
  if (g.dealer === seat && g.renchan) items.push(['連莊', g.renchan]);
  const basePts = items.reduce((a, b) => a + b[1], 0);
  let mult = 1, multName = '平胡';
  const set = (m, n) => { if (m > mult) { mult = m; multName = n; } };
  if (ctx.tsumo) set(2, '自摸');
  if (ctx.youjin) set(4, '遊金');
  if (!P.flowers.length && !kanPts) items.push(['無花無槓', 0]);
  if (ctx.qiangjin) set(4, '搶金');
  if (ctx.sanjin) set(3, '三金倒');
  const goldPair = res.some(r => r.groups.some(x => x.t === 'pair' && x.w === 2));
  if (goldPair && golds >= 2) set(3, '金雀');
  if (res.some(r => r.groups.some(x => x.t === 'pung' && x.w === 3)) && golds >= 3) set(5, '金龍');
  if (F.suits.size === 1) set(4, '清一色');
  const first = g.turnCount[seat] === 0 && g.noCallsYet;
  if (first && ctx.tsumo && g.dealer === seat) set(6, '天胡');
  if (ctx.rinshan) set(Math.max(mult, 2) + 1, multName + '＋槓上開花');
  if (!P.flowers.length && !kanPts) mult *= 2;
  items.push([`${multName} ×${mult}`, 0]);
  const v = basePts * mult * R.perUnit;
  return { units: basePts * mult, items, label: `${basePts}×${mult}`, total: v, pay: ctx.tsumo ? { tsumoDealer: v, tsumoOther: v } : { ron: v * 2 } };
}

// ---------------- 推倒胡 ----------------
function pushdownScore(g, seat, ctx) {
  const { res, tiles, cnt, w } = interpretations(g, seat, ctx);
  const F = commonFacts(g, seat, ctx, tiles);
  const P = F.P;
  const R = g.rules;
  const seven = P.melds.length === 0 && isSevenPairs(cnt, w, false);
  if (!res.length && !seven) return null;
  const items = [['胡牌', 1]];
  const noWild = !tiles.some(t => g.hr.wildCodes.includes(t.c));
  if (ctx.tsumo) items.push(['自摸', 1]);
  if (noWild) items.push(['硬胡（沒用癩子）', 1]);
  if (seven) items.push(['七對', 2]);
  else if (res.some(r => r.groups.filter(x => x.t !== 'pair').every(pungLike))) items.push(['碰碰胡', 2]);
  if (F.suits.size === 1) items.push(['清一色', 3]);
  if (ctx.rinshan) items.push(['槓上開花', 2]);
  if (ctx.haitei) items.push(['海底撈月', 1]);
  const pts = items.reduce((a, b) => a + b[1], 0);
  const v = R.base * pts;
  return { units: pts, items, label: `${pts} 分`, total: v, pay: ctx.tsumo ? { tsumoDealer: v, tsumoOther: v } : { ron: v * 2 } };
}

function gbScore(g, seat, ctx) { return guobiaoScore(g, seat, ctx, interpretations(g, seat, ctx)); }

const SCORERS = { guobiao: gbScore, riichi: riichiScore, taiwan: taiwanScore, hongkong: hongkongScore, sichuan: sichuanScore, fuzhou: fuzhouScore, pushdown: pushdownScore };

export function scoreWin(g, seat, ctx) {
  return SCORERS[g.rules.key](g, seat, ctx);
}

export { codeOf };
