// 玩家等級：從戰績、練習、每日挑戰、教學進度換算經驗值（都存在自己瀏覽器）
import { load as loadStats, ACHIEVEMENTS } from './stats.js';

const get = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
const TITLES = [[1, '麻將新手'], [3, '見習雀士'], [5, '雀士'], [8, '雀豪'], [12, '雀傑'], [16, '雀聖'], [20, '雀神']];
// 升到 L 級累計需要 50 × L × (L−1) 經驗
const need = L => 50 * L * (L - 1);

export function playerLevel() {
  const st = loadStats();
  const pr = get('mj.practice.v1');
  const dl = get('mj.daily.v1');
  const tu = get('mj.tutorial.v1');
  let dailyOk = 0;
  for (const d of Object.values(dl.puzzles || {})) dailyOk += (d.answers || []).length + (d.adv || []).length;
  const ach = Object.keys(st.ach || {}).length;
  const xp = (st.hands || 0) * 10 + (st.wins || 0) * 25 + (st.games || 0) * 40 + ach * 80
    + (pr.correct || 0) * 4 + dailyOk * 6 + (tu.done || []).length * 20;
  let lv = 1;
  while (need(lv + 1) <= xp) lv++;
  const title = TITLES.filter(([l]) => lv >= l).pop()[1];
  return { lv, title, xp, cur: xp - need(lv), span: need(lv + 1) - need(lv), ach, achTotal: ACHIEVEMENTS.length, games: st.games || 0, winRate: st.hands ? Math.round(st.wins / st.hands * 100) : null };
}
