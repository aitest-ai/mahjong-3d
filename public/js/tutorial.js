// 新手教學：七課互動小練習。題目隨機產生，對錯由遊戲引擎判斷。
import { codeOf, idx, tileName, sortTiles } from '../shared/tiles.js';
import { winShapes, waits, decompose, splitWild } from '../shared/hand.js';
import { dailyPuzzles } from '../shared/puzzle.js';
import { VARIANTS } from '../shared/variants.js';
import { Game } from '../shared/game.js';
import { scoreWin } from '../shared/scoring.js';
import { tileImg } from './textures.js';
import { addCoins } from './wallet.js';

const KEY = 'mj.tutorial.v1';
const R13 = { setsNeeded: 4, sevenPairs: true, kokushi: false, wildCodes: [] };
const rnd = n => Math.floor(Math.random() * n);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const T = codes => codes.map((c, i) => ({ id: i, c }));
const imgs = (codes, cls = '') => codes.map(c => tileImg(c, false, cls)).join('');

// 舊版進度存的是單元序號：7 單元版第 7 課是「各地規則」，8 單元版第 7 課是「算台數」、第 8 課是「各地規則」
const ORDER7 = ['tiles', 'sets', 'win', 'waits', 'discard', 'calls', 'rules'];
const ORDER8 = ['tiles', 'sets', 'win', 'waits', 'discard', 'calls', 'tai', 'rules'];
function loadP() {
  let p;
  try { p = JSON.parse(localStorage.getItem(KEY)) || { done: [] }; } catch { p = { done: [] }; }
  let done = p.done || [];
  if (done.some(x => typeof x === 'number')) {
    // 有第 7 課（索引 6）卻沒有第 8 課（索引 7）→ 來自 7 單元版
    const order = done.includes(6) && !done.includes(7) ? ORDER7 : ORDER8;
    done = done.map(x => (typeof x === 'number' ? order[x] : x));
  } else if (!p.v && done.includes('tai') && !done.includes('rules') && !done.includes('yaku') && !done.includes('gb8')) {
    // 上一版把 7 單元版的「各地規則」誤轉成「算台數」並存了起來：改回來
    done = done.map(x => (x === 'tai' ? 'rules' : x));
  }
  p.done = [...new Set(done.filter(Boolean))];
  p.v = 2;
  return p;
}
function saveP(p) { try { localStorage.setItem(KEY, JSON.stringify({ ...p, v: 2 })); } catch { /* 無痕模式 */ } }
export function tutorialDone() { const d = loadP().done; return LESSONS.filter(l => !l.adv).every(l => d.includes(l.id)); }
export function tutorialStarted() { return loadP().done.length > 0; }

// 隨機湊一副 4 組＋1 對的胡牌
function winningHand(sets = 4) {
  const pool = new Array(34).fill(4), out = [];
  const take = i => { pool[i]--; out.push(codeOf(i)); };
  while (out.length < sets * 3) {
    if (Math.random() < 0.65) { const s = rnd(3) * 9 + rnd(7); if (pool[s] && pool[s + 1] && pool[s + 2]) { take(s); take(s + 1); take(s + 2); } }
    else { const i = rnd(34); if (pool[i] >= 3) { take(i); take(i); take(i); } }
  }
  for (;;) { const i = rnd(34); if (pool[i] >= 2) { take(i); take(i); break; } }
  return out;
}

// 臺灣台數題：用真正的計分程式算答案
function taiwanQuestion() {
  const g = new Game({ variant: 'taiwan', hands: 1, fun: {}, seed: rnd(1e9) + 1 });
  g.startHand();
  const dealerMe = Math.random() < 0.4;
  g.dealer = dealerMe ? 0 : 1;
  g.renchan = 0; g.doraInd = []; g.noCallsYet = false; g.turnCount = [6, 6, 6, 6];
  g.seats.forEach(P => { P.discards = []; P.flowers = []; P.melds = []; });
  g.wall = g.wall.concat(new Array(40).fill({ id: -99, c: 'm1' })); // 不是海底
  const codes = winningHand(5);
  const tiles = sortTiles(T(codes));
  const win = tiles[rnd(tiles.length)];
  const tsumo = Math.random() < 0.5;
  const P = g.seats[0];
  P.hand = tsumo ? tiles : tiles.filter(t => t !== win);
  const sc = scoreWin(g, 0, { tsumo, tile: win, from: tsumo ? null : 2 });
  return { sc, tiles, win, tsumo, dealerMe };
}

// 立直／國標計分題：自己是北家閒家、東風場、沒寶牌、沒立直
function scoringQuestion(variant) {
  const g = new Game({ variant, hands: 1, fun: {}, seed: rnd(1e9) + 1 });
  g.startHand();
  g.dealer = 1; g.renchan = 0; g.doraInd = []; g.noCallsYet = false; g.turnCount = [6, 6, 6, 6];
  g.seats.forEach(P => { P.discards = []; P.flowers = []; P.melds = []; P.riichi = false; });
  g.wall = g.wall.concat(new Array(40).fill({ id: -99, c: 'm1' }));
  const open = (variant === 'riichi' || variant === 'hongkong') && Math.random() < 0.5;
  let codes = winningHand(4), melds = [];
  if (open) {
    // 把一組順子變成吃來的
    for (let i = 0; i + 2 < 12; i++) {
      const [a, b, c] = [codes[i], codes[i + 1], codes[i + 2]];
      if (a[0] !== 'z' && a[0] === b[0] && b[0] === c[0] && +b[1] === +a[1] + 1 && +c[1] === +a[1] + 2) {
        melds = [{ type: 'chi', tiles: [a, b, c].map((x, k) => ({ id: 900 + k, c: x })), from: 3, calledId: 900 }];
        codes = codes.filter((_, j) => j < i || j > i + 2);
        break;
      }
    }
  }
  const tiles = sortTiles(T(codes));
  const win = tiles[rnd(tiles.length)];
  const tsumo = Math.random() < 0.3;
  const P = g.seats[0];
  P.melds = melds;
  P.hand = tsumo ? tiles : tiles.filter(t => t !== win);
  const sc = scoreWin(g, 0, { tsumo, tile: win, from: tsumo ? null : 2 });
  const hand = tiles.filter(t => t !== win).map(t => t.c);
  const meldHTML = melds.length ? `<span style="width:14px"></span><small>吃：</small>${imgs(melds[0].tiles.map(t => t.c), 'lg')}` : '';
  return {
    sc, open: !!melds.length,
    text: `你是<b>閒家（北家）、東風場</b>，${melds.length ? '<b>吃過一組</b>' : '<b>門清</b>'}，${tsumo ? '<b>自摸</b>' : '<b>胡別人打的牌</b>'}${variant === 'riichi' ? '，沒立直、沒寶牌' : variant === 'hongkong' ? '，<b>沒有花牌</b>' : ''}。`,
    html: `<div class="tut-hand">${imgs(hand, 'lg')}<span style="width:14px"></span>${tileImg(win.c, false, 'lg')}${meldHTML}</div><small class="note">手牌後面單獨那張是胡的牌</small>`,
  };
}

const LESSONS = [
  {
    id: 'tiles',
    title: '認識麻將牌',
    intro: `<p>麻將牌分成三種<b>數字牌</b>，每種 1 到 9、每張各 4 張：</p>
      <p><b>萬子</b> ${imgs(['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9'], 'sm')}<br><b>筒子</b> ${imgs(['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9'], 'sm')}<br><b>條子</b> ${imgs(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9'], 'sm')}<small>（一條通常畫成一隻鳥）</small></p>
      <p><b>字牌</b>：東南西北（風牌）、中發白（三元牌）${imgs(['z1', 'z2', 'z3', 'z4', 'z5', 'z6', 'z7'], 'sm')}</p>
      <p><b>花牌</b>（台式、港式、福州、國標才有）：摸到就放旁邊、再補一張 ${imgs(['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8'], 'sm')}</p>`,
    count: 4,
    make() {
      const target = codeOf(rnd(34));
      const opts = new Set([target]);
      while (opts.size < 8) opts.add(codeOf(rnd(34)));
      return { kind: 'pick', prompt: `點出「<b>${tileName(target)}</b>」`, options: shuffle([...opts]).map(c => ({ html: tileImg(c, false, 'lg'), ok: c === target })), explain: `${tileName(target)}長這樣：${tileImg(target, false, 'lg')}` };
    },
  },
  {
    id: 'sets',
    title: '順子、刻子、對子',
    intro: `<p>胡牌要把手牌組成幾個「<b>面子</b>」和一個「<b>對子</b>」（也叫眼、將、雀頭）。</p>
      <p><b>順子</b>：同一種數字牌連續三張 ${imgs(['p3', 'p4', 'p5'], 'sm')}。字牌不能組順子。<br>
      <b>刻子</b>：三張一樣 ${imgs(['z5', 'z5', 'z5'], 'sm')}　<b>槓子</b>：四張一樣<br>
      <b>對子</b>：兩張一樣 ${imgs(['s7', 's7'], 'sm')}</p>`,
    count: 4,
    make() {
      const want = ['順子', '刻子', '對子'][rnd(3)];
      const s = rnd(3) * 9, n = rnd(7);
      const chow = [codeOf(s + n), codeOf(s + n + 1), codeOf(s + n + 2)];
      const t = codeOf(rnd(34)); const pung = [t, t, t];
      const u = codeOf(rnd(34)); const pair = [u, u];
      const fake = [
        [codeOf(s + n), codeOf(s + n + 1), codeOf(((s / 9 + 1) % 3) * 9 + n + 2)], // 不同花色
        ['z1', 'z2', 'z3'],                                                       // 字牌不能順
        [codeOf(s + n), codeOf(s + n + 2), codeOf(Math.min(s + 8, s + n + 4))],   // 不連續
      ];
      const real = { 順子: chow, 刻子: pung, 對子: pair }[want];
      const others = shuffle([...fake, ...(want !== '順子' ? [chow] : []), ...(want !== '刻子' ? [pung] : []), ...(want !== '對子' ? [pair] : [])]).slice(0, 3);
      return { kind: 'pick', prompt: `哪一組是<b>${want}</b>？`, options: shuffle([real, ...others]).map(g => ({ html: imgs(g), ok: g === real })), explain: `${want}：${imgs(real)}${want === '順子' ? '（同一種、連續三張；東南西這種字牌不算順子）' : ''}` };
    },
  },
  {
    id: 'win',
    title: '怎樣才算胡牌',
    intro: `<p>最基本的胡牌：<b>4 組面子＋1 個對子</b>，共 14 張（台式、福州是 5 組＋1 對、17 張）。</p>
      <p>例：${imgs(['m1', 'm2', 'm3'], 'sm')} ${imgs(['p4', 'p5', 'p6'], 'sm')} ${imgs(['s7', 's8', 's9'], 'sm')} ${imgs(['z5', 'z5', 'z5'], 'sm')} ${imgs(['p2', 'p2'], 'sm')}</p>
      <p>另外常見的特殊胡法：<b>七對子</b>（七個不同的對子）。</p>`,
    count: 4,
    make() {
      let codes = winningHand();
      if (Math.random() < 0.5) { const j = rnd(14); codes[j] = codeOf(rnd(34)); }
      const tiles = sortTiles(T(codes));
      const win = winShapes(tiles, R13, 0).length > 0;
      let explain = win ? '胡了！' : '還沒胡：怎麼分都湊不成 4 組＋1 對。';
      if (win) {
        const { cnt } = splitWild(tiles, []);
        const dec = decompose(cnt, 0, 4, 1)[0];
        if (dec) explain += '可以這樣分：' + dec.map(g => imgs(g.t === 'chow' ? [g.i, g.i + 1, g.i + 2].map(codeOf) : new Array(g.t === 'pair' ? 2 : 3).fill(codeOf(g.i)), 'sm')).join('　');
        else explain += '（七對子）';
      }
      return { kind: 'pick', prompt: `這手牌胡了嗎？<div class="tut-hand">${imgs(tiles.map(t => t.c), 'lg')}</div>`, options: [{ html: '胡了', ok: win }, { html: '還沒', ok: !win }], explain };
    },
  },
  {
    id: 'waits',
    title: '聽牌：等哪幾張',
    intro: `<p>只差一張就胡，叫做<b>聽牌</b>。聽的牌可能不只一張：</p>
      <p>${imgs(['m2', 'm3'], 'sm')} 聽 ${imgs(['m1'], 'sm')} 或 ${imgs(['m4'], 'sm')}（兩面）　${imgs(['p4', 'p6'], 'sm')} 聽 ${imgs(['p5'], 'sm')}（嵌張）　${imgs(['s8', 's9'], 'sm')} 聽 ${imgs(['s7'], 'sm')}（邊張）</p>`,
    count: 3,
    make() {
      let tiles, wl;
      for (let k = 0; k < 200; k++) {
        const codes = winningHand();
        codes.splice(rnd(14), 1);
        tiles = sortTiles(T(codes));
        wl = waits(tiles, R13, 0);
        if (wl.length >= 1 && wl.length <= 3) break;
      }
      const cand = new Set(wl);
      while (cand.size < Math.min(9, wl.length + 6)) cand.add(codeOf(rnd(34)));
      return { kind: 'multi', prompt: `這手聽哪些牌？<b>全部選起來</b>再按確定。<div class="tut-hand">${imgs(tiles.map(t => t.c), 'lg')}</div>`, options: [...cand].sort((a, b) => idx(a) - idx(b)).map(c => ({ html: tileImg(c, false, 'lg'), ok: wl.includes(c) })), explain: `聽：${imgs(wl, 'lg')}` };
    },
  },
  {
    id: 'discard',
    title: '打哪一張',
    intro: `<p>摸牌後手上多一張，要打出一張。基本原則：</p>
      <ul><li>先打<b>用不到的孤張</b>，特別是孤立的字牌和 1、9。</li><li>留下<b>能連起來的牌</b>（例如 ${imgs(['p3', 'p4'], 'sm')}），等的牌越多越好。</li><li>這叫「牌效率」。開「教練提示」時，右上角會告訴你還差幾步聽牌。</li></ul>`,
    count: 3,
    make() {
      const p = dailyPuzzles('tut-' + Math.random(), 1)[0];
      const best = p.analysis[0];
      const goodSet = new Set(p.analysis.filter(a => a.sh === best.sh && a.total === best.total).map(a => a.c));
      const seen = new Set();
      return {
        kind: 'pick', wide: true,
        prompt: '打哪一張最好？（讓手牌最快聽牌、能等的牌最多）',
        options: p.tiles.map(t => ({ html: tileImg(t.c, false, 'lg'), ok: goodSet.has(t.c), dup: seen.has(t.c) || !seen.add(t.c) })),
        explain: `最好打 ${[...goodSet].map(c => tileImg(c, false, 'lg')).join(' ')}：打完${best.sh === 0 ? '就聽牌' : `還差 ${best.sh} 步聽牌`}，有 ${best.total} 張牌能讓手牌更好（${imgs(best.accept, 'sm')}）。`,
      };
    },
  },
  {
    id: 'calls',
    title: '吃、碰、槓',
    intro: `<p>別人打出的牌，有時可以拿來用：</p>
      <ul><li><b>吃</b>：只能吃<b>上家</b>（坐你左邊、在你前一個出牌的人）的牌，湊成順子。四川、推倒胡、日麻部分場合不能吃。</li>
      <li><b>碰</b>：手上有兩張一樣的，任何人打出第三張都能碰。</li>
      <li><b>槓</b>：手上有三張一樣的，別人打出第四張可以槓；槓完要補一張牌。</li>
      <li>有人能<b>胡</b>的時候，胡優先；碰槓優先於吃。</li></ul>`,
    count: 4,
    make() {
      const fromLeft = Math.random() < 0.6;
      const codes = winningHand().slice(0, 13);
      const t = codes[rnd(13)];
      if (Math.random() < 0.5) codes[rnd(13)] = t;
      const hand = sortTiles(T(codes));
      const same = hand.filter(x => x.c === t).length;
      let chi = false;
      if (fromLeft && t[0] !== 'z') {
        const n = +t[1], su = t[0], has = k => k >= 1 && k <= 9 && hand.some(x => x.c === su + k);
        chi = (has(n - 2) && has(n - 1)) || (has(n - 1) && has(n + 1)) || (has(n + 1) && has(n + 2));
      }
      const ans = { 吃: chi, 碰: same >= 2, 槓: same >= 3 };
      return {
        kind: 'multi', prompt: `<b>${fromLeft ? '上家（左邊）' : '對家（對面）'}</b>打出 ${tileImg(t, false, 'lg')}，你可以做哪些？（可以複選；都不行就直接按確定）<div class="tut-hand">${imgs(hand.map(x => x.c), 'lg')}</div>`,
        options: ['吃', '碰', '槓'].map(k => ({ html: k, ok: ans[k] })),
        explain: Object.entries(ans).filter(([, v]) => v).map(([k]) => k).join('、') ? `可以：${Object.entries(ans).filter(([, v]) => v).map(([k]) => k).join('、')}。` + (fromLeft ? '' : '對家打的牌不能吃。') : `都不行。${fromLeft ? '' : '對家打的牌不能吃；'}手上一樣的牌不夠兩張就不能碰。`,
      };
    },
  },
  {
    id: 'rules',
    title: '各地規則差在哪',
    intro: `<table class="deltas"><tr><th>規則</th><th>手牌</th><th>特色</th></tr>${Object.values(VARIANTS).map(v => `<tr><td>${v.name}</td><td>${v.handSize} 張</td><td><small>${v.blurb}</small></td></tr>`).join('')}</table>
      <p>建議從<b>新手推倒胡</b>開始：能胡就胡，四張紅中是萬能牌。</p>`,
    count: 1,
    make() {
      return { kind: 'pick', prompt: '哪一種規則有「血戰到底」（有人胡了其他人繼續打）？', options: shuffle(Object.values(VARIANTS).slice(0, 5)).map(v => ({ html: v.name, ok: v.key === 'sichuan' })), explain: '四川麻將：定缺一門、不能吃，胡了的人離場，其他人繼續打。' };
    },
  },
  {
    id: 'tai', adv: true,
    title: '算台數（臺灣十六張）',
    intro: `<p>胡牌後要算「<b>台</b>」，台數越多贏越多。本遊戲：<b>底 100 ＋ 每台 50</b>；放槍的人付，自摸三家都付。</p>
      <table class="deltas"><tr><th>常見台</th><th>台數</th><th>說明</th></tr>
      <tr><td>莊家</td><td>1</td><td>胡的人是莊家，或放槍的是莊家</td></tr>
      <tr><td>門清／自摸／門清自摸</td><td>1／1／3</td><td>沒吃碰叫門清；自己摸到叫自摸；兩個都有算 3 台</td></tr>
      <tr><td>三元牌、門風、圈風刻子</td><td>各 1</td><td>中發白，或自己的風、這一圈的風湊成刻子</td></tr>
      <tr><td>平胡</td><td>2</td><td>全部順子、沒字牌、沒花、胡別人打的、不是單聽</td></tr>
      <tr><td>碰碰胡</td><td>4</td><td>全部刻子</td></tr>
      <tr><td>三暗刻／四暗刻</td><td>2／5</td><td>沒碰、自己摸成的刻子</td></tr>
      <tr><td>混一色／清一色</td><td>4／8</td><td>一種花色加字牌／只有一種花色</td></tr>
      <tr><td>獨聽</td><td>1</td><td>只聽一張</td></tr></table>`,
    count: 3,
    make() {
      let q;
      for (let k = 0; k < 30; k++) { q = taiwanQuestion(); if (q.sc) break; }
      const ans = q.sc.units;
      const opts = new Set([ans]);
      for (const d of shuffle([1, -1, 2, -2, 3, 4])) { if (opts.size >= 4) break; if (ans + d >= 0) opts.add(ans + d); }
      const hand = q.tiles.filter(t => t !== q.win).map(t => t.c);
      return {
        kind: 'pick',
        prompt: `你是<b>${q.dealerMe ? '莊家' : '閒家（北風位，東風圈）'}</b>，<b>${q.tsumo ? '自摸' : '胡別人打的牌（放槍的不是莊家）'}</b>。沒吃碰、沒花。這把幾台？
          <div class="tut-hand">${imgs(hand, 'lg')}<span style="width:14px"></span>${tileImg(q.win.c, false, 'lg')}</div><small class="note">最右邊那張是胡的牌</small>`,
        options: [...opts].sort((a, b) => a - b).map(n => ({ html: `${n} 台`, ok: n === ans })),
        explain: `${ans} 台：${q.sc.items.map(([n, v]) => `${n} ${v}`).join('、') || '沒有台（只拿底）'}。${q.tsumo ? `三家各付 ${q.sc.total}` : `放槍的人付 ${q.sc.total}`}。`,
      };
    },
  },
  {
    id: 'yaku', adv: true,
    title: '日麻：要有役才能胡',
    intro: `<p>日本立直麻將最重要的規則：<b>手牌湊好了也要有「役」才能胡</b>。寶牌不算役。</p>
      <table class="deltas"><tr><th>常見役</th><th>翻</th><th>說明</th></tr>
      <tr><td>立直</td><td>1</td><td>門清聽牌時宣告（本題都沒立直）</td></tr>
      <tr><td>門前清自摸和</td><td>1</td><td>沒吃碰、自己摸到</td></tr>
      <tr><td>斷么九</td><td>1</td><td>全部 2～8，沒有 1、9 和字牌（吃碰後也算）</td></tr>
      <tr><td>役牌</td><td>1</td><td>中發白、自風、場風的刻子</td></tr>
      <tr><td>平和</td><td>1</td><td>門清、全順子、雀頭不是役牌、兩面聽</td></tr>
      <tr><td>一盃口／三色同順／一氣通貫</td><td>1／2／2</td><td>後兩個吃碰後少 1 翻</td></tr>
      <tr><td>對對和／混一色／清一色</td><td>2／3／6</td><td>一色牌吃碰後少 1 翻</td></tr></table>
      <p><b>常見陷阱</b>：吃了一組以後，就不能立直、也沒有門清自摸，這時手上沒有斷么九、役牌之類的役，就算湊好了也不能胡。</p>`,
    count: 3,
    make() {
      const want = Math.random() < 0.5;
      let q;
      for (let k = 0; k < 60; k++) { q = scoringQuestion('riichi'); if (!!q.sc === want) break; }
      const han = q.sc ? q.sc.units : 0;
      const opt = han === 0 ? 0 : han >= 3 ? 3 : han;
      return {
        kind: 'pick',
        prompt: `${q.text}能胡嗎？幾翻？${q.html}`,
        options: [[0, '不能胡（沒有役）'], [1, '1 翻'], [2, '2 翻'], [3, '3 翻以上']].map(([n, h]) => ({ html: h, ok: n === opt })),
        explain: q.sc ? `可以胡：${q.sc.items.map(([n, v]) => `${n} ${v} 翻`).join('、')}，共 ${han} 翻（${q.sc.label}）。` : `不能胡：牌是湊好了，但${q.open ? '吃過牌，不能立直也沒有門清自摸，' : ''}手上找不到任何役。`,
      };
    },
  },
  {
    id: 'gb8', adv: true,
    title: '國標：夠不夠 8 番',
    intro: `<p>中國國標麻將（比賽規則）要<b>至少 8 番</b>才能胡，花牌不算在 8 番裡。</p>
      <ul><li>大番：清一色 24、七對 24、清龍 16、三暗刻 16、全不靠 12、組合龍 12。</li>
      <li>8 番：花龍、推不倒、三色三同順、三色三節高、妙手回春、海底撈月、槓上開花、搶槓和。</li>
      <li>小番：碰碰和 6、混一色 6、五門齊 6、雙箭刻 6、全帶么 4、不求人 4、門前清 2、平和 2、斷么 2、箭刻 2……</li>
      <li><b>不重複原則</b>：算了大番，就不再算它包含的小番（例如清一色不再算缺一門、無字）。</li></ul>
      <p>如果完全沒有番，反而算「無番和」8 番，可以胡。</p>`,
    count: 3,
    make() {
      const want = Math.random() < 0.5;
      let q;
      for (let k = 0; k < 80; k++) { q = scoringQuestion('guobiao'); if (q.sc && !q.sc.belowMin === want) break; }
      const ok = q.sc && !q.sc.belowMin;
      const items = (q.sc?.items || []).filter(([n]) => n !== '花牌');
      return {
        kind: 'pick',
        prompt: `${q.text}這把夠 8 番嗎？${q.html}`,
        options: [{ html: '夠，可以胡', ok }, { html: '不夠，不能胡', ok: !ok }],
        explain: `${items.map(([n, v]) => `${n} ${v}`).join('、') || '沒有番'}，共 ${q.sc?.units ?? 0} 番：${ok ? '夠 8 番。' : '不到 8 番，不能胡。'}`,
      };
    },
  },
  {
    id: 'hk3', adv: true,
    title: '港式：夠不夠起糊 3 番',
    intro: `<p>香港廣東牌通常要<b>至少 3 番</b>才能胡（本遊戲大廳可以改成 0、1、3 番）。</p>
      <table class="deltas"><tr><th>常見番</th><th>番</th><th>說明</th></tr>
      <tr><td>無花／正花</td><td>1</td><td>一張花都沒有；或摸到自己座位的花</td></tr>
      <tr><td>門前清／自摸</td><td>1／1</td><td>沒吃碰；自己摸到</td></tr>
      <tr><td>平糊</td><td>1</td><td>全部順子</td></tr>
      <tr><td>三元牌、門風、圈風刻子</td><td>各 1</td><td>中發白、自己的風、這一圈的風</td></tr>
      <tr><td>對對糊／混一色／清一色</td><td>3／3／7</td><td>全刻子／一色加字／只有一色</td></tr>
      <tr><td>小三元／大三元</td><td>5／8</td><td>…最多 10 番（爆棚）</td></tr></table>
      <p>沒有任何番叫「雞糊」，起糊 3 番時不能胡。</p>`,
    count: 3,
    make() {
      const want = Math.random() < 0.5;
      let q;
      for (let k = 0; k < 80; k++) { q = scoringQuestion('hongkong'); if (q.sc && !q.sc.belowMin === want) break; }
      const ok = q.sc && !q.sc.belowMin;
      return {
        kind: 'pick',
        prompt: `${q.text}起糊 3 番，這把能胡嗎？${q.html}`,
        options: [{ html: '夠 3 番，可以胡', ok }, { html: '不夠，不能胡', ok: !ok }],
        explain: `${(q.sc?.items || []).map(([n, v]) => `${n} ${v}`).join('、') || '沒有番（雞糊）'}，共 ${q.sc?.units ?? 0} 番：${ok ? '夠起糊，可以胡。' : '不到 3 番，不能胡。'}`,
      };
    },
  },
];

export function openTutorial({ openModal, toast, startPractice }) {
  const prog = loadP();
  let L = 0, q = 0, item = null, picked = new Set(), answered = false;

  function menu() {
    const done = new Set(prog.done);
    const btn = (l, i) => `<button data-l="${i}" class="${done.has(l.id) ? 'done' : ''}">${done.has(l.id) ? '✅' : `${i + 1}.`} ${l.title}</button>`;
    const basics = LESSONS.map((l, i) => [l, i]).filter(([l]) => !l.adv), adv = LESSONS.map((l, i) => [l, i]).filter(([l]) => l.adv);
    const coreDone = basics.every(([l]) => done.has(l.id));
    const nextIdx = LESSONS.findIndex(l => !done.has(l.id));
    openModal(`<div class="tut"><h2>🎓 新手教學</h2><p>每單元幾題小練習，答對才往下。基礎篇約 10 分鐘。</p>
      <h3>基礎篇</h3><div class="tut-list">${basics.map(([l, i]) => btn(l, i)).join('')}</div>
      <h3>進階篇：算分</h3><div class="tut-list">${adv.map(([l, i]) => btn(l, i)).join('')}</div>
      <p><button class="primary" id="tutGo">${nextIdx < 0 ? '從頭複習' : done.size ? (coreDone ? '繼續進階篇' : '繼續') : '開始'}</button> <button id="tutPractice">🀄 直接開一局練習（推倒胡＋教練提示）</button></p></div>`);
    document.querySelectorAll('.tut-list button').forEach(b => { b.onclick = () => start(+b.dataset.l); });
    document.querySelector('#tutGo').onclick = () => start(nextIdx < 0 ? 0 : nextIdx);
    document.querySelector('#tutPractice').onclick = startPractice;
  }

  function start(i) { L = i; q = 0; showIntro(); }

  function showIntro() {
    const l = LESSONS[L];
    openModal(`<div class="tut"><p class="note">第 ${L + 1} / ${LESSONS.length} 單元</p><h2>${l.title}</h2>${l.intro}<p><button class="primary" id="tutQ">練習看看 ▶</button> <button id="tutMenu">目錄</button></p></div>`);
    document.querySelector('#tutQ').onclick = () => ask();
    document.querySelector('#tutMenu').onclick = menu;
  }

  function ask() {
    const l = LESSONS[L];
    item = l.make(); picked = new Set(); answered = false;
    window.__tutItem = item; // 方便自動測試讀取
    const optHTML = item.options.map((o, i) => `<button class="tut-opt ${item.kind === 'multi' ? 'multi' : ''}" data-i="${i}">${o.html}</button>`).join('');
    openModal(`<div class="tut"><p class="note">${l.title}・第 ${q + 1} / ${l.count} 題</p><div class="tut-q">${item.prompt}</div>
      <div class="tut-opts ${item.wide ? 'wide' : ''}">${optHTML}</div>
      ${item.kind === 'multi' ? '<p><button class="primary" id="tutOk">確定</button></p>' : ''}
      <div id="tutFb" class="tut-fb"></div></div>`);
    document.querySelectorAll('.tut-opt').forEach(b => {
      b.onclick = () => {
        if (answered) return;
        const i = +b.dataset.i;
        if (item.kind === 'multi') { picked.has(i) ? picked.delete(i) : picked.add(i); b.classList.toggle('on'); }
        else judge(item.options[i].ok, b);
      };
    });
    const ok = document.querySelector('#tutOk');
    if (ok) ok.onclick = () => judge(item.options.every((o, i) => o.ok === picked.has(i)));
  }

  function judge(ok, btn) {
    const fb = document.querySelector('#tutFb');
    if (!ok) {
      if (btn) btn.classList.add('bad');
      fb.innerHTML = `<p>❌ 再想想看。</p><p class="note">${item.explain}</p><button id="tutRetry">換一題</button>`;
      document.querySelector('#tutRetry').onclick = ask;
      return;
    }
    answered = true;
    if (btn) btn.classList.add('good');
    document.querySelectorAll('.tut-opt').forEach((b, i) => { if (item.options[i].ok) b.classList.add('good'); });
    const l = LESSONS[L];
    const last = q + 1 >= l.count;
    const endOfSection = L + 1 >= LESSONS.length || !!LESSONS[L + 1].adv !== !!l.adv;
    fb.innerHTML = `<p>⭕ 答對了！</p><p class="note">${item.explain}</p><button class="primary" id="tutNext">${last ? (endOfSection ? '完成！' : '下一單元 ▶') : '下一題 ▶'}</button>`;
    document.querySelector('#tutNext').onclick = () => {
      if (!last) { q++; ask(); return; }
      if (!prog.done.includes(l.id)) { prog.done.push(l.id); saveP(prog); }
      addCoins(20, 'tut:' + l.id);
      if (!endOfSection) { L++; q = 0; showIntro(); return; }
      if (l.adv) finishAdv(); else finish();
    };
  }

  function finishAdv() {
    openModal(`<div class="tut"><h2>🏅 進階篇完成！</h2><p>你已經會算臺灣台數、知道日麻要有役、國標要 8 番、港式要夠起糊番數。</p>
      <p>想練算番，可以試試大廳的「📅 每日挑戰 → 🎯 進階何切」。</p><p><button id="tutMenu">回目錄</button></p></div>`);
    toast('🏅 進階篇完成！');
    document.querySelector('#tutMenu').onclick = menu;
  }

  function finish() {
    openModal(`<div class="tut"><h2>🎉 恭喜完成新手教學！</h2><p>你已經會認牌、組面子、看聽牌、選打牌和吃碰槓了。</p>
      <p>接下來開一局<b>新手推倒胡</b>試試：電腦是新手難度，右上角的教練會提示你還差幾步聽牌、聽什麼牌，不知道打哪張就按 💡。</p>
      <p><button class="primary big" id="tutPractice">🀄 開始練習局</button> <button id="tutAdv">📐 繼續進階篇：算分</button> <button id="tutMenu">回目錄</button></p></div>`);
    toast('🎓 新手教學基礎篇完成！');
    document.querySelector('#tutAdv').onclick = () => start(LESSONS.findIndex(x => x.adv));
    document.querySelector('#tutPractice').onclick = startPractice;
    document.querySelector('#tutMenu').onclick = menu;
  }

  menu();
}
