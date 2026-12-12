// 每日挑戰：何切五題＋每日牌局（同一天大家同一副牌）
import { dailyPuzzles, advancedPuzzles, todayStr, dateSeed } from '../shared/puzzle.js';
import { VARIANTS } from '../shared/variants.js';
import { tileName } from '../shared/tiles.js';
import { tileImg } from './textures.js';
import { addCoins } from './wallet.js';
import { questEvent } from './quests.js';

const KEY = 'mj.daily.v1';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const DAILY_VARIANTS = ['taiwan', 'riichi', 'fuzhou', 'sichuan', 'hongkong', 'guobiao', 'pushdown'];

function load() { try { return { puzzles: {}, games: {}, ...(JSON.parse(localStorage.getItem(KEY)) || {}) }; } catch { return { puzzles: {}, games: {} }; } }
function save(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* 無痕模式 */ } }

export function dailyGameOpts(date = todayStr()) {
  const seed = dateSeed('game:' + date);
  return { variant: DAILY_VARIANTS[seed % DAILY_VARIANTS.length], seed, hands: 4, difficulty: 'normal', botTrait: 'balanced', fun: { coach: false, skills: false, wheel: false, speed: false }, daily: date };
}

export function recordDailyGame(date, points, place, variant) {
  const d = load();
  const prev = d.games[date];
  if (!prev || points > prev.best) d.games[date] = { best: points, place, variant, tries: (prev?.tries || 0) + 1 };
  else prev.tries = (prev.tries || 0) + 1;
  save(d);
  return d.games[date];
}

function streak(d) {
  // 連續幾天完成何切（今天還沒做就從昨天往回算）
  const done = k => d.puzzles[k]?.answers?.filter(Boolean).length >= 5;
  const day = new Date();
  if (!done(todayStr(day))) day.setDate(day.getDate() - 1);
  let n = 0;
  while (done(todayStr(day))) { n++; day.setDate(day.getDate() - 1); }
  return n;
}

// 解析表：前 8 名，再補上自己選的那張（如果不在前面）
function rows(p, pick) {
  const top = p.analysis.slice(0, 8);
  const mine = p.analysis.find(a => a.c === pick);
  return mine && !top.includes(mine) ? top.concat([mine]) : top;
}

export function openDaily({ openModal, toast, startDailyGame }) {
  const date = todayStr();
  const puzzles = dailyPuzzles(date);
  const adv = advancedPuzzles(date);
  const d = load();
  const rec = (d.puzzles[date] ||= { answers: [] });
  // 題組版本變了（例如從 3 題變 4 題）就重來，避免舊答案對到新題目
  if (rec.advV !== 3) { rec.adv = []; rec.advV = 3; }
  rec.adv ||= [];
  const go = dailyGameOpts(date);
  const gameRec = d.games[date];

  function results() { return rec.answers.map((a, i) => a === puzzles[i].answer); }
  function advResults() { return rec.adv.map((a, i) => a === adv[i].answer); }
  function shareText() {
    const r = results(), ar = advResults();
    return `雀神大亂鬥 每日何切 ${date}　${r.filter(Boolean).length}/5 ${r.map(x => (x ? '🟩' : '🟥')).join('')}${ar.length ? `\n進階何切 ${ar.filter(Boolean).length}/${adv.length} ${ar.map(x => (x ? '🟨' : '🟥')).join('')}` : ''}${gameRec ? `\n每日牌局（${VARIANTS[go.variant].name}）最佳 ${gameRec.best.toLocaleString()} 分・第 ${gameRec.place} 名` : ''}\n${location.origin}${location.pathname}`;
  }

  function home() {
    const r = results();
    const done = rec.answers.length >= puzzles.length;
    const ar = advResults();
    const advDone = rec.adv.length >= adv.length;
    let h = `<div class="daily"><h2>📅 每日挑戰　<small>${date}</small></h2>`;
    h += `<div class="daily-cards">
      <div class="dcard"><h3>🧩 每日何切</h3><p>${puzzles.length} 道「這手打哪張」，看你和最佳解差多少。</p>
        <p class="dots">${puzzles.map((_, i) => (i < r.length ? (r[i] ? '🟩' : '🟥') : '⬜')).join('')}</p>
        <button class="primary" id="dPlay">${done ? '看解析' : rec.answers.length ? '繼續作答' : '開始作答'}</button>
        <p class="note">連續完成：${streak(d)} 天</p></div>
      <div class="dcard"><h3>🎯 進階何切</h3><p>要算役、算番的 ${adv.length} 題（立直、港式、國標、台數）：進張最多的那張，不一定胡得了。</p>
        <p class="dots">${adv.map((_, i) => (i < ar.length ? (ar[i] ? '🟨' : '🟥') : '⬜')).join('')}</p>
        <button class="primary" id="dAdv">${advDone ? '看解析' : rec.adv.length ? '繼續作答' : '開始作答'}</button></div>
      <div class="dcard"><h3>🀄 每日牌局</h3><p>今天的規則：<b>${esc(VARIANTS[go.variant].name)}</b>。同一天每個人拿到的牌牆和莊家都一樣，打一圈比分數。沒有技能卡、轉盤和提示。</p>
        <p>${gameRec ? `今天最佳：<b>${gameRec.best.toLocaleString()}</b> 分（第 ${gameRec.place} 名，打了 ${gameRec.tries} 次）` : '今天還沒打'}</p>
        <button class="primary" id="dGame">${gameRec ? '再挑戰一次' : '開始'}</button></div>
    </div>`;
    if (done || advDone || gameRec) h += `<p><button id="dShare">📋 複製成績分享</button></p>`;
    h += `</div>`;
    openModal(h);
    document.querySelector('#dPlay').onclick = () => (done ? review(0) : ask(rec.answers.length));
    document.querySelector('#dGame').onclick = () => startDailyGame(go);
    document.querySelector('#dAdv').onclick = () => (advDone ? reviewAdv(0) : askAdv(rec.adv.length));
    const sh = document.querySelector('#dShare');
    if (sh) sh.onclick = () => { navigator.clipboard?.writeText(shareText()).then(() => toast('已複製，可以貼給朋友')).catch(() => toast('無法複製，請手動選取')); };
  }

  function handHTML(p, clickable, mark) {
    // 同一種牌只框一張
    let ansDone = false, pickDone = false;
    return `<div class="dhand">${p.tiles.map(t => {
      const ans = mark && t.c === mark.answer && !ansDone && (ansDone = true);
      const wrong = mark && t.c === mark.pick && mark.pick !== mark.answer && !pickDone && (pickDone = true);
      return `<button class="dt ${ans ? 'ans' : ''} ${wrong ? 'wrong' : ''}" data-c="${t.c}" ${clickable ? '' : 'disabled'}>${tileImg(t.c, false, 'lg')}</button>`;
    }).join('')}</div>`;
  }

  function ask(i) {
    const p = puzzles[i];
    openModal(`<div class="daily"><h2>🧩 第 ${i + 1} / ${puzzles.length} 題</h2>
      <p>${p.size} 張手牌，門清、沒有副露。<b>打哪一張最好？</b>（以進張數最多為準，不考慮役和番；${p.size === 14 ? '七對也算一種做法' : '台式十六張'}）</p>
      ${handHTML(p, true)}</div>`);
    document.querySelectorAll('.dhand .dt').forEach(b => { b.onclick = () => { rec.answers[i] = b.dataset.c; save(d); if (b.dataset.c === p.answer) { addCoins(5, `daily:${date}:${i}`); questEvent('puzzle'); } review(i); }; });
  }

  function review(i) {
    const p = puzzles[i];
    const pick = rec.answers[i];
    const ok = pick === p.answer;
    const row = a => `<tr class="${a.c === p.answer ? 'best' : ''} ${a.c === pick ? 'mine' : ''}"><td>${tileImg(a.c, false, 'sm')}</td><td>${a.sh < 0 ? '胡' : a.sh === 0 ? '聽牌' : `${a.sh} 向聽`}</td><td>${a.total} 張</td><td>${a.accept.map(c => tileImg(c, false, 'sm')).join('')}</td></tr>`;
    const next = i + 1 < puzzles.length;
    openModal(`<div class="daily"><h2>${ok ? '⭕ 答對了！' : '❌ 差一點'}　<small>第 ${i + 1} 題</small></h2>
      ${handHTML(p, false, { answer: p.answer, pick })}
      <p>你打：${pick ? tileImg(pick) + ' ' + tileName(pick) : '—'}　最佳：${tileImg(p.answer)} ${tileName(p.answer)}</p>
      <table class="deltas dtable"><tr><th>打</th><th>之後</th><th>進張</th><th>等這些牌</th></tr>${rows(p, pick).map(row).join('')}</table>
      <p>${next ? `<button class="primary" id="dNext">${rec.answers[i + 1] ? '下一題解析' : '下一題'} ▶</button>` : ''} <button id="dHome">回每日挑戰</button></p></div>`);
    const n = document.querySelector('#dNext');
    if (n) n.onclick = () => (rec.answers[i + 1] ? review(i + 1) : ask(i + 1));
    document.querySelector('#dHome').onclick = home;
  }

  // ---- 進階題 ----
  const meldHTML = p => p.melds.length ? `<div class="dmeld">副露：${p.melds.map(m => m.tiles.map(t => tileImg(t.c, false, 'lg')).join('')).join(' ')}</div>` : '';
  const advPrompt = p => ({
    riichi: '日本立直。你已經<b>吃了一組</b>，所以不能立直，胡牌要靠別的役（斷么九、役牌、混一色…）。<b>打哪張，能胡的「有役」牌最多？</b>',
    hongkong: '香港廣東牌，門清，<b>起糊 3 番</b>。你手上沒有花（無花 1 番）、門前清放槍也有 1 番，所以還要再 1 番（平糊、三元牌、門風圈風、混一色…）。<b>打哪張，能胡的「夠 3 番」牌最多？</b>',
    guobiao: '中國國標，門清。胡牌要<b>至少 8 番</b>（花不算）。<b>打哪張，能胡的「夠 8 番」牌最多？</b>',
    taiwan: '臺灣十六張，門清、閒家、沒有花。臺灣沒有起胡門檻，聽什麼都能胡，但台數不同。<b>打哪張，「每張能胡的牌 × 台數」加起來最多（期望台數最高）？</b>',
  }[p.variant]);
  const VN = { riichi: '日本立直', hongkong: '香港廣東牌', guobiao: '中國國標', taiwan: '臺灣十六張' };

  function askAdv(i) {
    const p = adv[i];
    openModal(`<div class="daily"><h2>🎯 進階第 ${i + 1} / ${adv.length} 題　<small>${VN[p.variant]}</small></h2>
      <p>${advPrompt(p)}</p>${meldHTML(p)}${handHTML(p, true)}<p class="note">以放槍胡牌計算；沒有寶牌、不是第一巡、你是閒家、東風場北家。</p></div>`);
    document.querySelectorAll('.dhand .dt').forEach(b => { b.onclick = () => { rec.adv[i] = b.dataset.c; save(d); if (b.dataset.c === p.answer) { addCoins(8, `adv:${date}:${i}`); questEvent('puzzle'); } reviewAdv(i); }; });
  }

  function reviewAdv(i) {
    const p = adv[i];
    const pick = rec.adv[i];
    const ok = pick === p.answer;
    const list = p.analysis.filter(a => a.sh === 0 || a.c === pick || a.c === p.answer);
    const row = a => `<tr class="${a.c === p.answer ? 'best' : ''} ${a.c === pick ? 'mine' : ''}"><td>${tileImg(a.c, false, 'sm')}</td><td>${a.sh === 0 ? `聽 ${a.waits.map(c => tileImg(c, false, 'sm')).join('')}（${a.total} 張）` : `${a.sh} 向聽`}</td><td>${a.validWaits.length ? a.validWaits.map(c => tileImg(c, false, 'sm')).join('') : a.sh === 0 ? '<span class="neg">都沒役／不夠番</span>' : '—'}</td><td><b>${a.valid}</b> 張${p.variant === 'taiwan' && a.valid ? `<br><small>期望 ${a.ev} 台</small>` : ''}</td><td>${esc(a.bestLabel || '')}</td></tr>`;
    const next = i + 1 < adv.length;
    openModal(`<div class="daily"><h2>${ok ? '⭕ 答對了！' : '❌ 差一點'}　<small>進階第 ${i + 1} 題</small></h2>
      ${meldHTML(p)}${handHTML(p, false, { answer: p.answer, pick })}
      <p>你打：${pick ? tileImg(pick) + ' ' + tileName(pick) : '—'}　最佳：${tileImg(p.answer)} ${tileName(p.answer)}${p.trap ? '　<small>（陷阱：進張最多的打法反而胡不了或胡得少）</small>' : ''}</p>
      <table class="deltas dtable"><tr><th>打</th><th>之後</th><th>能胡的牌</th><th>能胡張數</th><th>最大牌型</th></tr>${list.map(row).join('')}</table>
      <p>${next ? `<button class="primary" id="dNext">${rec.adv[i + 1] ? '下一題解析' : '下一題'} ▶</button>` : ''} <button id="dHome">回每日挑戰</button></p></div>`);
    const n = document.querySelector('#dNext');
    if (n) n.onclick = () => (rec.adv[i + 1] ? reviewAdv(i + 1) : askAdv(i + 1));
    document.querySelector('#dHome').onclick = home;
  }

  home();
}

export function dailyShareAfterGame(date, variant, points, place) {
  return `雀神大亂鬥 每日牌局 ${date}（${VARIANTS[variant].name}）${points.toLocaleString()} 分・第 ${place} 名\n${location.origin}${location.pathname}`;
}
