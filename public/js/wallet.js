// 金幣、每日登入獎勵、商店外觀。全部存在自己的瀏覽器，不能用真錢買。
const KEY = 'mj.wallet.v1';
const today = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };

export const SHOP = {
  back: {
    name: '牌背顏色', items: [
      { id: 'auto', name: '依規則', price: 0, color: null, swatch: 'linear-gradient(135deg,#1f7a4d,#e0a526,#c0392b)' },
      { id: 'jade', name: '翡翠綠', price: 0, color: 0x1f7a4d },
      { id: 'sky', name: '天空藍', price: 120, color: 0x2a62b8 },
      { id: 'cherry', name: '櫻桃紅', price: 120, color: 0xc0392b },
      { id: 'violet', name: '夜紫', price: 180, color: 0x6a3d9a },
      { id: 'ink', name: '墨黑', price: 250, color: 0x22252b },
      { id: 'gold', name: '黃金', price: 600, color: 0xd4a017 },
    ],
  },
  felt: {
    name: '桌布', items: [
      { id: 'green', name: '經典綠', price: 0, color: '#1d6b45' },
      { id: 'navy', name: '深海藍', price: 150, color: '#1b3f6b' },
      { id: 'wine', name: '酒紅', price: 150, color: '#6b1d2c' },
      { id: 'plum', name: '紫絨', price: 200, color: '#4a2463' },
      { id: 'teak', name: '柚木', price: 250, color: '#6b4423' },
      { id: 'night', name: '黑金', price: 500, color: '#1a1712' },
    ],
  },
  frame: {
    name: '頭像框', items: [
      { id: 'none', name: '無', price: 0, css: 'none' },
      { id: 'bronze', name: '銅框', price: 100, css: '0 0 0 3px #cd7f32' },
      { id: 'silver', name: '銀框', price: 250, css: '0 0 0 3px #d8d8d8, 0 0 10px #fff' },
      { id: 'gold', name: '金框', price: 500, css: '0 0 0 3px #ffd54f, 0 0 16px #ffca28' },
      { id: 'jade', name: '玉框', price: 650, css: '0 0 0 3px #4caf50, 0 0 16px #81c784' },
      { id: 'rainbow', name: '彩虹框', price: 900, css: '0 0 0 2px #e53935, 0 0 0 4px #fdd835, 0 0 0 6px #43a047, 0 0 0 8px #1e88e5, 0 0 18px #ab47bc' },
    ],
  },
  avatar: {
    name: '特別頭像', items: [
      { id: '🐉', name: '金龍', price: 300 }, { id: '🦁', name: '醒獅', price: 200 }, { id: '🦚', name: '孔雀', price: 180 },
      { id: '🧧', name: '紅包', price: 150 }, { id: '🀄', name: '紅中', price: 250 }, { id: '👑', name: '王冠', price: 500 },
      { id: '🥷', name: '忍者', price: 200 }, { id: '🧙‍♂️', name: '法師', price: 200 },
    ],
  },
};

function blank() { return { coins: 0, owned: ['back:auto', 'back:jade', 'felt:green', 'frame:none', 'avatar:🐼'], equip: { back: 'auto', felt: 'green', frame: 'none' }, claimed: {}, login: { last: null, streak: 0 } }; }
export function wallet() { try { const w = JSON.parse(localStorage.getItem(KEY)); return w ? { ...blank(), ...w, equip: { ...blank().equip, ...w.equip } } : blank(); } catch { return blank(); } }
function save(w) { try { localStorage.setItem(KEY, JSON.stringify(w)); } catch { /* 無痕模式 */ } }

const listeners = new Set();
export function onWallet(fn) { listeners.add(fn); }
function changed(w, gain) { listeners.forEach(fn => fn(w, gain)); }

// 加金幣；有 key 的同一件事只算一次
export function addCoins(n, key = null) {
  if (!n) return 0;
  const w = wallet();
  if (key) { if (w.claimed[key]) return 0; w.claimed[key] = 1; }
  w.coins += n;
  // claimed 只保留最近的紀錄，避免越存越大
  const ks = Object.keys(w.claimed); if (ks.length > 3000) for (const k of ks.slice(0, ks.length - 2000)) delete w.claimed[k];
  save(w); changed(w, n);
  return n;
}

// 每日登入：連續天數越多獎勵越多（最多 7 天循環）
export function claimLogin() {
  const w = wallet(), t = today();
  if (w.login.last === t) return null;
  const y = new Date(); y.setDate(y.getDate() - 1);
  const p = n => String(n).padStart(2, '0');
  const yest = `${y.getFullYear()}-${p(y.getMonth() + 1)}-${p(y.getDate())}`;
  const streak = w.login.last === yest ? w.login.streak + 1 : 1;
  const day = ((streak - 1) % 7) + 1;
  const amount = [30, 40, 50, 60, 80, 100, 200][day - 1];
  w.login = { last: t, streak };
  w.coins += amount;
  save(w); changed(w, amount);
  return { amount, streak, day };
}

export function buy(cat, id) {
  const w = wallet();
  const it = SHOP[cat].items.find(x => x.id === id);
  if (!it) return { ok: false, msg: '找不到這個商品' };
  const k = `${cat}:${id}`;
  if (w.owned.includes(k)) return { ok: true, already: true };
  if (w.coins < it.price) return { ok: false, msg: `金幣不夠，還差 ${it.price - w.coins}` };
  w.coins -= it.price; w.owned.push(k);
  save(w); changed(w, -it.price);
  return { ok: true };
}

export function equip(cat, id) {
  const w = wallet();
  if (!w.owned.includes(`${cat}:${id}`)) return false;
  if (cat !== 'avatar') w.equip[cat] = id;
  save(w); changed(w, 0);
  return true;
}

export function owns(cat, id) { return wallet().owned.includes(`${cat}:${id}`); }
export function equipped() {
  const w = wallet();
  const pick = cat => SHOP[cat].items.find(x => x.id === w.equip[cat]) || SHOP[cat].items[0];
  return { back: pick('back'), felt: pick('felt'), frame: pick('frame') };
}
