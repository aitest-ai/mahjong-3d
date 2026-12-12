// 何切練習：無限題，看連對紀錄
import { practicePuzzle, advancedPuzzles } from '../shared/puzzle.js';
import { tileName } from '../shared/tiles.js';
import { tileImg } from './textures.js';
import { addCoins } from './wallet.js';
import { questEvent } from './quests.js';

const KEY = 'mj.practice.v1';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const MODES = {
  basic: { name: '13 張基本', desc: '日式 13 張，比牌效率（可做七對）' },
  big: { name: '16 張台式', desc: '台式 16 張，比牌效率' },
  adv: { name: '進階：算役算番', desc: '立直要有役、港式起糊、國標 8 番、臺灣期望台數，隨機出' },
};
const VN = { riichi: '日本立直', hongkong: '香港廣東牌', guobiao: '中國國標', taiwan: '臺灣十六張' };
const ADV_PROMPT = {
  riichi: '你已經<b>吃了一組</b>，不能立直，要靠別的役才能胡。<b>打哪張，能胡的「有役」牌最多？</b>',
  hongkong: '門清、沒有花，<b>起糊 3 番</b>（無花、門前清各 1 番）。<b>打哪張，能胡的「夠 3 番」牌最多？</b>',
  guobiao: '門清，要<b>至少 8 番</b>。<b>打哪張，能胡的「夠 8 番」牌最多？</b>',
  taiwan: '門清、閒家、沒有花。<b>打哪張，「能胡張數 × 台數」最多？</b>',
};

function load() { try { return { best: {}, total: 0, correct: 0, ...(JSON.parse(localStorage.getItem(KEY)) || {}) }; } catch { return { best: {}, total: 0, correct: 0 }; } }
function save(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* 無痕模式 */ } }

export function openPractice({ openModal }) {
  const d = load();
  let mode = null, streak = 0, sessionOk = 0, sessionN = 0, cur = null;

  function menu() {
    openModal(`<div class="daily"><h2>🧠 何切練習</h2><p>不限題數，答對連續加一，答錯歸零。答案標準和每日何切一樣。</p>
      <div class="daily-cards">${Object.entries(MODES).map(([k, m]) => `<div class="dcard"><h3>${m.name}</h3><p>${m.desc}</p><p class="note">最高連對：${d.best[k] || 0}</p><button class="primary" data-m="${k}">開始</button></div>`).join('')}</div>
      <p class="note">累計作答 ${d.total} 題、答對 ${d.correct} 題${d.total ? `（${Math.round(d.correct / d.total * 100)}%）` : ''}</p></div>`);
    document.querySelectorAll('[data-m]').forEach(b => { b.onclick = () => { mode = b.dataset.m; streak = 0; sessionOk = 0; sessionN = 0; next(); }; });
  }

  function gen() {
    const key = 'prac-' + Date.now() + '-' + Math.random();
    if (mode === 'adv') {
      const v = ['riichi', 'hongkong', 'guobiao', 'taiwan'][Math.floor(Math.random() * 4)];
      return { adv: true, ...advancedPuzzles(key, 1, v)[0] };
    }
    return { adv: false, ...practicePuzzle(key, mode === 'big') };
  }

  const hand = (p, clickable, mark) => {
    let a = false, w = false;
    return `${p.melds?.length ? `<div class="dmeld">副露：${p.melds.map(m => m.tiles.map(t => tileImg(t.c, false, 'lg')).join('')).join(' ')}</div>` : ''}<div class="dhand">${p.tiles.map(t => {
      const ans = mark && t.c === mark.answer && !a && (a = true);
      const wrong = mark && t.c === mark.pick && mark.pick !== mark.answer && !w && (w = true);
      return `<button class="dt ${ans ? 'ans' : ''} ${wrong ? 'wrong' : ''}" data-c="${t.c}" ${clickable ? '' : 'disabled'}>${tileImg(t.c, false, 'lg')}</button>`;
    }).join('')}</div>`;
  };

  const head = () => `<p class="note">${MODES[mode].name}・本次 ${sessionOk}/${sessionN}・連對 <b>${streak}</b>（最高 ${d.best[mode] || 0}）</p>`;

  function next() {
    openModal('<div class="daily"><p>出題中…</p></div>');
    setTimeout(() => {
      cur = gen();
      const p = cur;
      const prompt = p.adv ? `<small>${VN[p.variant]}</small>　${ADV_PROMPT[p.variant]}` : `${p.size} 張手牌、門清。<b>打哪一張最好？</b>（向聽最少、進張最多）`;
      openModal(`<div class="daily">${head()}<p>${prompt}</p>${hand(p, true)}<p><button id="pMenu">回練習選單</button></p></div>`);
      document.querySelectorAll('.dhand .dt').forEach(b => { b.onclick = () => answer(b.dataset.c); });
      document.querySelector('#pMenu').onclick = menu;
    }, 30);
  }

  function answer(pick) {
    const p = cur;
    const ok = pick === p.answer || (!p.adv && (() => { const b = p.analysis[0], m = p.analysis.find(x => x.c === pick); return m && m.sh === b.sh && m.total === b.total; })());
    sessionN++; d.total++;
    if (ok) { sessionOk++; d.correct++; streak++; if (streak > (d.best[mode] || 0)) d.best[mode] = streak; addCoins(streak % 5 === 0 ? 12 : 2); questEvent('puzzle'); } else streak = 0;
    save(d);
    let table;
    if (p.adv) {
      const rows = p.analysis.filter(a => a.sh === 0 || a.c === pick || a.c === p.answer);
      table = `<tr><th>打</th><th>聽</th><th>能胡</th><th>${p.variant === 'taiwan' ? '期望台數' : '能胡張數'}</th></tr>` + rows.map(a => `<tr class="${a.c === p.answer ? 'best' : ''} ${a.c === pick ? 'mine' : ''}"><td>${tileImg(a.c, false, 'sm')}</td><td>${a.sh === 0 ? a.waits.map(c => tileImg(c, false, 'sm')).join('') + `（${a.total}）` : `${a.sh} 向聽`}</td><td>${a.validWaits.map(c => tileImg(c, false, 'sm')).join('') || (a.sh === 0 ? '<span class="neg">都不行</span>' : '—')}</td><td><b>${p.variant === 'taiwan' ? a.ev : a.valid}</b> ${esc(a.bestLabel || '')}</td></tr>`).join('');
    } else {
      const top = p.analysis.slice(0, 6);
      const mine = p.analysis.find(a => a.c === pick);
      const rows = mine && !top.includes(mine) ? top.concat([mine]) : top;
      table = `<tr><th>打</th><th>之後</th><th>進張</th><th>等這些牌</th></tr>` + rows.map(a => `<tr class="${a.c === p.answer ? 'best' : ''} ${a.c === pick ? 'mine' : ''}"><td>${tileImg(a.c, false, 'sm')}</td><td>${a.sh === 0 ? '聽牌' : `${a.sh} 向聽`}</td><td>${a.total} 張</td><td>${a.accept.map(c => tileImg(c, false, 'sm')).join('')}</td></tr>`).join('');
    }
    openModal(`<div class="daily">${head()}<h2>${ok ? '⭕ 答對！' : '❌ 差一點'}</h2>${hand(p, false, { answer: p.answer, pick })}
      <p>你打 ${tileImg(pick)} ${tileName(pick)}　最佳 ${tileImg(p.answer)} ${tileName(p.answer)}</p>
      <table class="deltas dtable">${table}</table>
      <p><button class="primary" id="pNext">下一題 ▶</button> <button id="pMenu">回練習選單</button></p></div>`);
    document.querySelector('#pNext').onclick = next;
    document.querySelector('#pMenu').onclick = menu;
  }

  menu();
}
