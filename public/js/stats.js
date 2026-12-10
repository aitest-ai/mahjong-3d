// 戰績統計與成就：存在這個瀏覽器的 localStorage（只有自己看得到）
import { VARIANTS } from '../shared/variants.js';

const KEY = 'mj.stats.v1';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function blank() {
  return { hands: 0, wins: 0, tsumo: 0, dealIn: 0, draws: 0, games: 0, place: [0, 0, 0, 0], net: 0, byVariant: {}, fans: {}, best: {}, recent: [], ach: {}, streak: 0, bestStreak: 0, noDealInGames: 0, winVariants: [] };
}

export function load() {
  try { return { ...blank(), ...(JSON.parse(localStorage.getItem(KEY)) || {}) }; } catch { return blank(); }
}
function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 無痕模式就不存 */ } }

export const ACHIEVEMENTS = [
  { k: 'firstWin', icon: '🎉', name: '初次胡牌', desc: '第一次胡牌' },
  { k: 'tsumo10', icon: '✋', name: '自摸達人', desc: '累計自摸 10 次' },
  { k: 'win50', icon: '🏅', name: '老手', desc: '累計胡牌 50 次' },
  { k: 'firstPlace', icon: '🥇', name: '桌上第一', desc: '整場比賽拿第一' },
  { k: 'first5', icon: '👑', name: '雀神', desc: '拿第一 5 次' },
  { k: 'streak3', icon: '🔥', name: '手氣正旺', desc: '連續 3 局都胡牌' },
  { k: 'clean', icon: '🛡️', name: '銅牆鐵壁', desc: '整場比賽一次都沒放槍' },
  { k: 'bigHand', icon: '💎', name: '大牌', desc: '胡到滿貫以上／8 台以上／國標 24 番以上／四川 4 番以上' },
  { k: 'limit', icon: '🌟', name: '役滿級', desc: '胡到役滿、國標 88 番、港式爆棚或四川封頂' },
  { k: 'allRules', icon: '🌏', name: '走遍天下', desc: '七種規則都胡過' },
  { k: 'bloody', icon: '🩸', name: '血戰英雄', desc: '四川血戰第一個胡牌' },
  { k: 'gold', icon: '🪙', name: '金光閃閃', desc: '福州胡到搶金、三金倒或遊金' },
];

function isBig(variant, r) {
  const u = r.units ?? 0;
  if (variant === 'riichi') return /滿|役滿/.test(r.label);
  if (variant === 'taiwan') return u >= 8;
  if (variant === 'guobiao') return u >= 24;
  if (variant === 'sichuan') return u >= 4;
  if (variant === 'hongkong') return u >= 7;
  if (variant === 'fuzhou') return /×[4-9]|×1\d/.test(r.items.map(i => i[0]).join());
  return u >= 6;
}
function isLimit(variant, r) {
  const names = r.items.map(i => i[0]).join();
  if (variant === 'riichi') return /役滿/.test(r.label);
  if (variant === 'guobiao') return r.items.some(i => i[1] >= 88);
  if (variant === 'hongkong') return (r.units ?? 0) >= 10;
  if (variant === 'sichuan') return (r.units ?? 0) >= 5;
  if (variant === 'taiwan') return (r.units ?? 0) >= 16 || /天胡|地胡|大四喜|字一色/.test(names);
  return false;
}

function unlock(s, k, out) { if (!s.ach[k]) { s.ach[k] = Date.now(); out.push(ACHIEVEMENTS.find(a => a.k === k)); } }

// 一局結束：回傳新解鎖的成就
export function recordHand({ variant, seat, results, deltas, draw, gameKey }) {
  const s = load();
  const out = [];
  const v = (s.byVariant[variant] ||= { hands: 0, wins: 0, dealIn: 0, games: 0, net: 0, place: [0, 0, 0, 0] });
  s.hands++; v.hands++;
  const mine = results.filter(r => r.seat === seat);
  const dealt = results.some(r => !r.tsumo && r.from === seat);
  const d = deltas?.[seat] || 0;
  s.net += d; v.net += d;
  if (draw) s.draws++;
  if (dealt) { s.dealIn++; v.dealIn++; s.curGameDealIn = gameKey; }
  if (mine.length) {
    s.wins++; v.wins++;
    s.streak++; s.bestStreak = Math.max(s.bestStreak, s.streak);
    for (const r of mine) {
      if (r.tsumo) s.tsumo++;
      for (const [n, val] of r.items) if (val) { const k = n.replace(/×\d+$/, ''); s.fans[k] = (s.fans[k] || 0) + 1; }
      const prev = s.best[variant];
      if (!prev || d > prev.delta) s.best[variant] = { delta: d, label: r.label, items: r.items.slice(0, 12), at: Date.now() };
      if (isBig(variant, r)) unlock(s, 'bigHand', out);
      if (isLimit(variant, r)) unlock(s, 'limit', out);
      if (variant === 'fuzhou' && /搶金|三金倒|遊金/.test(r.items.map(i => i[0]).join())) unlock(s, 'gold', out);
    }
    if (variant === 'sichuan' && results[0]?.seat === seat) unlock(s, 'bloody', out);
    if (!s.winVariants.includes(variant)) s.winVariants.push(variant);
    unlock(s, 'firstWin', out);
    if (s.tsumo >= 10) unlock(s, 'tsumo10', out);
    if (s.wins >= 50) unlock(s, 'win50', out);
    if (s.streak >= 3) unlock(s, 'streak3', out);
    if (Object.keys(VARIANTS).every(k => s.winVariants.includes(k))) unlock(s, 'allRules', out);
  } else s.streak = 0;
  save(s);
  return out;
}

// 整場結束
export function recordGame({ variant, seat, final, gameKey, players }) {
  const s = load();
  const out = [];
  const place = final.findIndex(f => f.seat === seat);
  if (place < 0) return out;
  const v = (s.byVariant[variant] ||= { hands: 0, wins: 0, dealIn: 0, games: 0, net: 0, place: [0, 0, 0, 0] });
  s.games++; v.games++;
  s.place[place]++; v.place[place]++;
  s.recent.unshift({ at: Date.now(), variant, place: place + 1, points: final[place].points, players });
  s.recent = s.recent.slice(0, 15);
  if (place === 0) unlock(s, 'firstPlace', out);
  if (s.place[0] >= 5) unlock(s, 'first5', out);
  if (s.curGameDealIn !== gameKey) unlock(s, 'clean', out);
  save(s);
  return out;
}

// 備份：匯出成 JSON 檔、在別台裝置匯入
export function exportStats() {
  return JSON.stringify({ app: 'mahjong-3d', version: 1, exportedAt: new Date().toISOString(), stats: load() }, null, 1);
}

export function importStats(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('檔案不是有效的 JSON'); }
  const st = data?.stats;
  if (data?.app !== 'mahjong-3d' || !st || typeof st !== 'object') throw new Error('這不是雀神大亂鬥的戰績備份檔');
  const num = x => (Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0);
  const clean = { ...blank() };
  for (const k of ['hands', 'wins', 'tsumo', 'dealIn', 'draws', 'games', 'streak', 'bestStreak', 'noDealInGames', 'effN']) clean[k] = num(st[k]);
  clean.effSum = Number.isFinite(st.effSum) && st.effSum >= 0 ? st.effSum : 0;
  clean.net = Number.isFinite(st.net) ? Math.round(st.net) : 0;
  clean.place = Array.isArray(st.place) && st.place.length === 4 ? st.place.map(num) : [0, 0, 0, 0];
  for (const [k, v] of Object.entries(st.byVariant || {})) {
    if (!VARIANTS[k] || typeof v !== 'object') continue;
    clean.byVariant[k] = { hands: num(v.hands), wins: num(v.wins), dealIn: num(v.dealIn), games: num(v.games), net: Number.isFinite(v.net) ? Math.round(v.net) : 0, place: Array.isArray(v.place) && v.place.length === 4 ? v.place.map(num) : [0, 0, 0, 0] };
  }
  for (const [k, v] of Object.entries(st.fans || {})) if (typeof k === 'string' && k.length < 20) clean.fans[k] = num(v);
  for (const [k, b] of Object.entries(st.best || {})) {
    if (!VARIANTS[k] || typeof b !== 'object') continue;
    clean.best[k] = { delta: Number.isFinite(b.delta) ? b.delta : 0, label: String(b.label || '').slice(0, 30), items: Array.isArray(b.items) ? b.items.slice(0, 12).map(i => [String(i?.[0] || '').slice(0, 20), num(i?.[1])]) : [], at: num(b.at) };
  }
  clean.recent = (Array.isArray(st.recent) ? st.recent : []).slice(0, 15).filter(r => r && VARIANTS[r.variant]).map(r => ({ at: num(r.at), variant: r.variant, place: Math.min(4, Math.max(1, num(r.place) || 1)), points: Number.isFinite(r.points) ? r.points : 0, players: (Array.isArray(r.players) ? r.players : []).slice(0, 3).map(x => String(x).slice(0, 12)) }));
  for (const a of ACHIEVEMENTS) if (st.ach?.[a.k]) clean.ach[a.k] = num(st.ach[a.k]) || Date.now();
  clean.winVariants = (Array.isArray(st.winVariants) ? st.winVariants : []).filter(k => VARIANTS[k]);
  save(clean);
  return clean;
}

// 牌效率：累計每次打牌的分數（0～1）
export function recordEfficiency(sum, n) {
  const s = load();
  s.effSum = (s.effSum || 0) + sum;
  s.effN = (s.effN || 0) + n;
  save(s);
}

export function resetStats() { try { localStorage.removeItem(KEY); } catch { /* 忽略 */ } }

const pct = (a, b) => (b ? (a / b * 100).toFixed(1) + '%' : '—');
const avgPlace = p => { const n = p.reduce((a, b) => a + b, 0); return n ? (p.reduce((a, c, i) => a + c * (i + 1), 0) / n).toFixed(2) : '—'; };

export function statsHTML() {
  const s = load();
  const medal = ['🥇', '🥈', '🥉', '4️⃣'];
  let h = `<div class="stats"><h2>📊 我的戰績</h2>`;
  if (!s.hands) return h + '<p>還沒有紀錄，先去打幾局吧！（紀錄只存在這台裝置的瀏覽器）</p><button id="btnImportStats">⬆️ 從備份匯入</button><input type="file" id="importFile" accept="application/json,.json" hidden></div>';
  h += `<div class="stat-grid">
    <div><b>${s.games}</b><span>場</span></div><div><b>${s.hands}</b><span>局</span></div>
    <div><b>${pct(s.wins, s.hands)}</b><span>胡牌率</span></div><div><b>${pct(s.dealIn, s.hands)}</b><span>放槍率</span></div>
    <div><b>${pct(s.tsumo, s.wins)}</b><span>自摸比例</span></div><div><b>${avgPlace(s.place)}</b><span>平均名次</span></div>
    <div><b>${s.bestStreak}</b><span>最長連胡</span></div><div><b>${s.effN ? Math.round(s.effSum / s.effN * 100) : '—'}</b><span>平均牌效率</span></div><div><b class="${s.net >= 0 ? 'pos' : 'neg'}">${s.net >= 0 ? '+' : ''}${s.net.toLocaleString()}</b><span>累計輸贏</span></div>
  </div>`;
  h += `<p>名次分布：${s.place.map((n, i) => `${medal[i]} ${n}`).join('　')}</p>`;
  h += `<h3>各規則</h3><table class="deltas"><tr><th>規則</th><th>場</th><th>局</th><th>胡牌率</th><th>放槍率</th><th>平均名次</th><th>輸贏</th></tr>`;
  for (const [k, v] of Object.entries(s.byVariant)) {
    h += `<tr><td>${esc(VARIANTS[k]?.name || k)}</td><td>${v.games}</td><td>${v.hands}</td><td>${pct(v.wins, v.hands)}</td><td>${pct(v.dealIn, v.hands)}</td><td>${avgPlace(v.place)}</td><td class="${v.net >= 0 ? 'pos' : 'neg'}">${v.net >= 0 ? '+' : ''}${v.net}</td></tr>`;
  }
  h += `</table>`;
  const best = Object.entries(s.best);
  if (best.length) {
    h += `<h3>各規則最大一把</h3>`;
    for (const [k, b] of best) h += `<p><b>${esc(VARIANTS[k]?.name || k)}</b>：${esc(b.label)}（+${b.delta}）<br><small>${b.items.filter(i => i[1]).map(i => esc(i[0])).join('、')}</small></p>`;
  }
  const fans = Object.entries(s.fans).sort((a, b) => b[1] - a[1]).slice(0, 12);
  if (fans.length) h += `<h3>最常胡的牌型</h3><p>${fans.map(([n, c]) => `${esc(n)} ×${c}`).join('　')}</p>`;
  if (s.recent.length) {
    h += `<h3>最近比賽</h3><table class="deltas">${s.recent.map(r => `<tr><td>${new Date(r.at).toLocaleDateString('zh-TW')}</td><td>${esc(VARIANTS[r.variant]?.name || r.variant)}</td><td>${medal[r.place - 1]}</td><td>${r.points.toLocaleString()}</td><td><small>${esc((r.players || []).join('、'))}</small></td></tr>`).join('')}</table>`;
  }
  h += `<h3>成就（${Object.keys(s.ach).length}/${ACHIEVEMENTS.length}）</h3><div class="ach">${ACHIEVEMENTS.map(a => `<div class="${s.ach[a.k] ? 'on' : ''}" title="${esc(a.desc)}"><span>${a.icon}</span><b>${esc(a.name)}</b><small>${esc(a.desc)}</small></div>`).join('')}</div>`;
  h += `<p class="note">紀錄只存在這台裝置的這個瀏覽器。觀戰和看電腦對打不計入。</p><button id="btnExportStats">⬇️ 匯出備份</button> <button id="btnImportStats">⬆️ 匯入備份</button> <button id="btnResetStats">清除我的戰績</button><input type="file" id="importFile" accept="application/json,.json" hidden></div>`;
  return h;
}
