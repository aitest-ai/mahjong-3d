// 每日挑戰：何切五題＋每日牌局（同一天大家同一副牌）
import { dailyPuzzles, todayStr, dateSeed } from '../shared/puzzle.js';
import { VARIANTS } from '../shared/variants.js';
import { tileName } from '../shared/tiles.js';
import { tileImg } from './textures.js';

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
  const d = load();
  const rec = (d.puzzles[date] ||= { answers: [] });
  const go = dailyGameOpts(date);
  const gameRec = d.games[date];

  function results() { return rec.answers.map((a, i) => a === puzzles[i].answer); }
  function shareText() {
    const r = results();
    return `雀神大亂鬥 每日何切 ${date}　${r.filter(Boolean).length}/5 ${r.map(x => (x ? '🟩' : '🟥')).join('')}${gameRec ? `\n每日牌局（${VARIANTS[go.variant].name}）最佳 ${gameRec.best.toLocaleString()} 分・第 ${gameRec.place} 名` : ''}\n${location.origin}${location.pathname}`;
  }

  function home() {
    const r = results();
    const done = rec.answers.length >= puzzles.length;
    let h = `<div class="daily"><h2>📅 每日挑戰　<small>${date}</small></h2>`;
    h += `<div class="daily-cards">
      <div class="dcard"><h3>🧩 每日何切</h3><p>${puzzles.length} 道「這手打哪張」，看你和最佳解差多少。</p>
        <p class="dots">${puzzles.map((_, i) => (i < r.length ? (r[i] ? '🟩' : '🟥') : '⬜')).join('')}</p>
        <button class="primary" id="dPlay">${done ? '看解析' : rec.answers.length ? '繼續作答' : '開始作答'}</button>
        <p class="note">連續完成：${streak(d)} 天</p></div>
      <div class="dcard"><h3>🀄 每日牌局</h3><p>今天的規則：<b>${esc(VARIANTS[go.variant].name)}</b>。同一天每個人拿到的牌牆和莊家都一樣，打一圈比分數。沒有技能卡、轉盤和提示。</p>
        <p>${gameRec ? `今天最佳：<b>${gameRec.best.toLocaleString()}</b> 分（第 ${gameRec.place} 名，打了 ${gameRec.tries} 次）` : '今天還沒打'}</p>
        <button class="primary" id="dGame">${gameRec ? '再挑戰一次' : '開始'}</button></div>
    </div>`;
    if (done || gameRec) h += `<p><button id="dShare">📋 複製成績分享</button></p>`;
    h += `</div>`;
    openModal(h);
    document.querySelector('#dPlay').onclick = () => (done ? review(0) : ask(rec.answers.length));
    document.querySelector('#dGame').onclick = () => startDailyGame(go);
    const sh = document.querySelector('#dShare');
    if (sh) sh.onclick = () => { navigator.clipboard?.writeText(shareText()).then(() => toast('已複製，可以貼給朋友')).catch(() => toast('無法複製，請手動選取')); };
  }

  function handHTML(p, clickable, mark) {
    return `<div class="dhand">${p.tiles.map(t => `<button class="dt ${mark && t.c === mark.answer ? 'ans' : ''} ${mark && t.c === mark.pick && mark.pick !== mark.answer ? 'wrong' : ''}" data-c="${t.c}" ${clickable ? '' : 'disabled'}>${tileImg(t.c, false, 'lg')}</button>`).join('')}</div>`;
  }

  function ask(i) {
    const p = puzzles[i];
    openModal(`<div class="daily"><h2>🧩 第 ${i + 1} / ${puzzles.length} 題</h2>
      <p>${p.size} 張手牌，門清、沒有副露。<b>打哪一張最好？</b>（以進張數最多為準，不考慮役和番；${p.size === 14 ? '七對也算一種做法' : '台式十六張'}）</p>
      ${handHTML(p, true)}</div>`);
    document.querySelectorAll('.dhand .dt').forEach(b => { b.onclick = () => { rec.answers[i] = b.dataset.c; save(d); review(i); }; });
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

  home();
}

export function dailyShareAfterGame(date, variant, points, place) {
  return `雀神大亂鬥 每日牌局 ${date}（${VARIANTS[variant].name}）${points.toLocaleString()} 分・第 ${place} 名\n${location.origin}${location.pathname}`;
}
