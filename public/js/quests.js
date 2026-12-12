// 每日任務：每天三個（依日期固定），完成領金幣，三個都完成再加碼
import { addCoins } from './wallet.js';

const KEY = 'mj.quests.v1';
const POOL = [
  { id: 'win3', text: '胡牌 3 次', m: 'win', n: 3, coins: 60 },
  { id: 'win5', text: '胡牌 5 次', m: 'win', n: 5, coins: 90 },
  { id: 'tsumo1', text: '自摸 1 次', m: 'tsumo', n: 1, coins: 50 },
  { id: 'tsumo2', text: '自摸 2 次', m: 'tsumo', n: 2, coins: 80 },
  { id: 'game2', text: '打完 2 場比賽', m: 'game', n: 2, coins: 60 },
  { id: 'first1', text: '比賽拿 1 次第一', m: 'first', n: 1, coins: 90 },
  { id: 'nodeal', text: '打完一場不放槍', m: 'noDealGame', n: 1, coins: 70 },
  { id: 'flush', text: '胡一把清一色或混一色', m: 'flush', n: 1, coins: 100 },
  { id: 'puzzle5', text: '何切答對 5 題（每日或練習）', m: 'puzzle', n: 5, coins: 50 },
  { id: 'star2', text: '雀神之路拿到 2 顆星', m: 'star', n: 2, coins: 80 },
  { id: 'sichuan', text: '打完一場四川血戰', m: 'rule:sichuan', n: 1, coins: 60 },
  { id: 'riichi', text: '打完一場日本立直', m: 'rule:riichi', n: 1, coins: 60 },
  { id: 'taiwan', text: '打完一場臺灣十六張', m: 'rule:taiwan', n: 1, coins: 60 },
  { id: 'efficiency', text: '一局牌效率 80 分以上', m: 'eff80', n: 1, coins: 70 },
];
const today = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };

function pickFor(date) {
  let h = 7;
  for (const ch of date) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const ids = [];
  while (ids.length < 3) { h = (h * 1103515245 + 12345) >>> 0; const q = POOL[h % POOL.length]; if (!ids.includes(q.id) && !ids.some(x => POOL.find(p => p.id === x).m === q.m)) ids.push(q.id); }
  return ids;
}

export function quests() {
  const t = today();
  let d;
  try { d = JSON.parse(localStorage.getItem(KEY)); } catch { d = null; }
  if (!d || d.date !== t) d = { date: t, items: pickFor(t).map(id => ({ id, prog: 0, claimed: false })), bonus: false };
  return d;
}
function save(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* 無痕模式 */ } }
export const questDef = id => POOL.find(q => q.id === id);

const listeners = new Set();
export function onQuest(fn) { listeners.add(fn); }

// 回報事件：metric 例如 'win'、'rule:sichuan'
export function questEvent(metric, n = 1) {
  const d = quests();
  let changed = false;
  for (const it of d.items) {
    const q = questDef(it.id);
    if (q.m === metric && it.prog < q.n) { it.prog = Math.min(q.n, it.prog + n); changed = true; if (it.prog >= q.n) listeners.forEach(fn => fn(q)); }
  }
  if (changed) save(d);
}

export function claimQuest(id) {
  const d = quests();
  const it = d.items.find(x => x.id === id), q = questDef(id);
  if (!it || it.claimed || it.prog < q.n) return 0;
  it.claimed = true; save(d);
  return addCoins(q.coins, `quest:${d.date}:${id}`);
}
export function claimBonus() {
  const d = quests();
  if (d.bonus || !d.items.every(x => x.claimed)) return 0;
  d.bonus = true; save(d);
  return addCoins(150, `questbonus:${d.date}`);
}
