// 用 canvas 畫牌面（不需要任何圖檔）
const W = 256, H = 352;
const cache = new Map();
const NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const FONT = '"Noto Serif TC","Noto Serif CJK TC","PMingLiU","MingLiU","Songti TC",serif';

function dot(ctx, x, y, r, color) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
  ctx.beginPath(); ctx.arc(x, y, r * 0.72, 0, Math.PI * 2); ctx.fillStyle = '#fbf8ef'; ctx.fill();
  ctx.beginPath(); ctx.arc(x, y, r * 0.5, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
  ctx.beginPath(); ctx.arc(x, y, r * 0.18, 0, Math.PI * 2); ctx.fillStyle = '#fbf8ef'; ctx.fill();
}

function stick(ctx, x, y, h, color) {
  const w = 22;
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, 9); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  ctx.fillRect(x - 2, y - h / 2 + 8, 4, h - 16);
  ctx.fillStyle = color;
  ctx.fillRect(x - w / 2 - 2, y - 3, w + 4, 6);
}

const DOT_POS = {
  1: [[.5, .5]], 2: [[.5, .27], [.5, .73]], 3: [[.25, .22], [.5, .5], [.75, .78]],
  4: [[.3, .28], [.7, .28], [.3, .72], [.7, .72]], 5: [[.28, .25], [.72, .25], [.5, .5], [.28, .75], [.72, .75]],
  6: [[.3, .2], [.7, .2], [.3, .5], [.7, .5], [.3, .8], [.7, .8]],
  7: [[.22, .15], [.5, .25], [.78, .35], [.3, .6], [.7, .6], [.3, .85], [.7, .85]],
  8: [[.3, .14], [.7, .14], [.3, .38], [.7, .38], [.3, .62], [.7, .62], [.3, .86], [.7, .86]],
  9: [[.22, .2], [.5, .2], [.78, .2], [.22, .5], [.5, .5], [.78, .5], [.22, .8], [.5, .8], [.78, .8]],
};
const DOT_COL = n => (i => {
  if (n === 1) return '#c62828';
  if (n === 5 && i === 2) return '#c62828';
  if (n === 7) return i < 3 ? '#2e7d32' : '#c62828';
  if (n === 9) return i % 3 === 1 ? '#c62828' : '#1565c0';
  if (n === 3) return ['#1565c0', '#c62828', '#2e7d32'][i];
  if (n === 6) return i < 2 ? '#2e7d32' : '#c62828';
  return i % 2 ? '#2e7d32' : '#1565c0';
});
const STICK_POS = {
  2: [[.5, .28], [.5, .72]], 3: [[.5, .28], [.3, .72], [.7, .72]],
  4: [[.3, .28], [.7, .28], [.3, .72], [.7, .72]], 5: [[.25, .28], [.75, .28], [.5, .5], [.25, .72], [.75, .72]],
  6: [[.22, .28], [.5, .28], [.78, .28], [.22, .72], [.5, .72], [.78, .72]],
  7: [[.5, .17], [.22, .5], [.5, .5], [.78, .5], [.22, .83], [.5, .83], [.78, .83]],
  8: [[.2, .28], [.4, .28], [.6, .28], [.8, .28], [.2, .72], [.4, .72], [.6, .72], [.8, .72]],
  9: [[.22, .17], [.5, .17], [.78, .17], [.22, .5], [.5, .5], [.78, .5], [.22, .83], [.5, .83], [.78, .83]],
};

export function drawFace(code, red = false) {
  const key = code + (red ? 'r' : '');
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fbf8ef';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (!code) { cache.set(key, c); return c; }
  const s = code[0], n = +code.slice(1);
  const pad = 26, iw = W - pad * 2, ih = H - pad * 2;
  if (s === 'm') {
    ctx.fillStyle = red ? '#c62828' : '#1a1a40';
    ctx.font = `bold 130px ${FONT}`;
    ctx.fillText(NUM[n - 1], W / 2, 108);
    ctx.fillStyle = '#c62828';
    ctx.font = `bold 140px ${FONT}`;
    ctx.fillText('萬', W / 2, 252);
  } else if (s === 'p') {
    const r = n === 1 ? 82 : n <= 4 ? 40 : n <= 6 ? 34 : 29;
    DOT_POS[n].forEach(([x, y], i) => dot(ctx, pad + x * iw, pad + y * ih, r, red ? '#c62828' : DOT_COL(n)(i)));
  } else if (s === 's') {
    if (n === 1) {
      ctx.font = `150px "Noto Color Emoji","Apple Color Emoji","Segoe UI Emoji",sans-serif`;
      ctx.fillText('🦚', W / 2, H / 2 + 6);
    } else {
      const h = n >= 7 ? 82 : 110;
      STICK_POS[n].forEach(([x, y], i) => {
        let col = '#2e7d32';
        if (red || (n === 5 && i === 2) || (n === 7 && i === 0) || (n === 9 && i % 3 === 1)) col = '#c62828';
        if (n === 8 && (i === 1 || i === 6)) col = '#1565c0';
        stick(ctx, pad + x * iw, pad + y * ih, h, col);
      });
    }
  } else if (s === 'z') {
    if (n === 7) {
      ctx.strokeStyle = '#1565c0'; ctx.lineWidth = 14;
      ctx.strokeRect(58, 72, W - 116, H - 144);
      ctx.lineWidth = 4; ctx.strokeRect(78, 92, W - 156, H - 184);
    } else {
      const ch = ['東', '南', '西', '北', '中', '發', '白'][n - 1];
      ctx.fillStyle = n === 5 ? '#c62828' : n === 6 ? '#2e7d32' : '#1a1a40';
      ctx.font = `bold 190px ${FONT}`;
      ctx.fillText(ch, W / 2, H / 2 + 8);
    }
  } else if (s === 'f') {
    const ch = ['春', '夏', '秋', '冬', '梅', '蘭', '竹', '菊'][n - 1];
    const em = ['🌱', '☀️', '🍁', '❄️', '🌸', '🌿', '🎋', '🌼'][n - 1];
    ctx.globalAlpha = 0.25;
    ctx.font = `170px "Noto Color Emoji","Apple Color Emoji","Segoe UI Emoji",sans-serif`;
    ctx.fillText(em, W / 2, H / 2 + 10);
    ctx.globalAlpha = 1;
    ctx.fillStyle = n <= 4 ? '#ad1457' : '#1b5e20';
    ctx.font = `bold 150px ${FONT}`;
    ctx.fillText(ch, W / 2, H / 2 + 8);
    ctx.font = `bold 50px sans-serif`;
    ctx.fillStyle = '#6d4c41';
    ctx.fillText(String((n - 1) % 4 + 1), 40, 42);
  }
  cache.set(key, c);
  return c;
}

// 小圖（HUD 用）
const urlCache = new Map();
export function faceURL(code, red) {
  const k = code + (red ? 'r' : '');
  if (!urlCache.has(k)) urlCache.set(k, drawFace(code, red).toDataURL());
  return urlCache.get(k);
}

export function tileImg(code, red, cls = '') {
  return `<img class="timg ${cls}" src="${faceURL(code, red)}" alt="">`;
}
