// 牌的編碼：m1-m9 萬、p1-p9 筒、s1-s9 條、z1-z7 東南西北中發白、f1-f8 春夏秋冬梅蘭竹菊
// 34 種一般牌的索引：m 0-8、p 9-17、s 18-26、z 27-33

export const SUITS = ['m', 'p', 's'];
export const HONORS = ['z1', 'z2', 'z3', 'z4', 'z5', 'z6', 'z7'];
export const FLOWERS = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8'];

const NUM_CN = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const HONOR_CN = ['東', '南', '西', '北', '中', '發', '白'];
const FLOWER_CN = ['春', '夏', '秋', '冬', '梅', '蘭', '竹', '菊'];
const SUIT_CN = { m: '萬', p: '筒', s: '條' };

export function idx(code) {
  const s = code[0], n = +code.slice(1);
  if (s === 'm') return n - 1;
  if (s === 'p') return 8 + n;
  if (s === 's') return 17 + n;
  if (s === 'z') return 26 + n;
  return -1;
}

export function codeOf(i) {
  if (i < 9) return 'm' + (i + 1);
  if (i < 18) return 'p' + (i - 8);
  if (i < 27) return 's' + (i - 17);
  return 'z' + (i - 26);
}

export const isHonor = c => c[0] === 'z';
export const isFlower = c => c[0] === 'f';
export const isTerminal = c => !isHonor(c) && !isFlower(c) && (c[1] === '1' || c[1] === '9');
export const isYaochu = c => isHonor(c) || isTerminal(c);
export const isDragon = c => c === 'z5' || c === 'z6' || c === 'z7';
export const isWind = c => ['z1', 'z2', 'z3', 'z4'].includes(c);
export const suitOf = c => c[0];
export const numOf = c => +c.slice(1);

export function tileName(code) {
  if (!code) return '？';
  const s = code[0], n = +code.slice(1);
  if (s === 'z') return HONOR_CN[n - 1];
  if (s === 'f') return FLOWER_CN[n - 1];
  return NUM_CN[n - 1] + SUIT_CN[s];
}

export function sortKey(code) {
  if (code[0] === 'f') return 100 + +code.slice(1);
  return idx(code);
}

export function sortTiles(tiles, wildCodes = []) {
  return tiles.slice().sort((a, b) => {
    const wa = wildCodes.includes(a.c) ? -1 : 0, wb = wildCodes.includes(b.c) ? -1 : 0;
    if (wa !== wb) return wa - wb;
    return sortKey(a.c) - sortKey(b.c) || (a.red ? -1 : 0) - (b.red ? -1 : 0) || a.id - b.id;
  });
}

// 依變體設定產生整副牌（洗牌後才給 id，id 不會洩漏牌面）
export function buildTileSet(cfg, rng) {
  const codes = [];
  const reds = [];
  for (const s of cfg.suits) for (let n = 1; n <= 9; n++) for (let k = 0; k < 4; k++) {
    codes.push(s + n);
    reds.push(cfg.redFives && n === 5 && k === 0);
  }
  if (cfg.honors) for (const h of HONORS) for (let k = 0; k < 4; k++) { codes.push(h); reds.push(false); }
  if (cfg.flowers) for (const f of FLOWERS) { codes.push(f); reds.push(false); }
  const order = codes.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order.map((o, i) => ({ id: i, c: codes[o], ...(reds[o] ? { red: true } : {}) }));
}

export function toCounts(tiles) {
  const cnt = new Array(34).fill(0);
  for (const t of tiles) { const i = idx(t.c ?? t); if (i >= 0) cnt[i]++; }
  return cnt;
}

// 可重現的亂數
export function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

// 寶牌指示牌 → 寶牌
export function doraFromIndicator(c) {
  const s = c[0], n = +c.slice(1);
  if (s === 'z') {
    if (n <= 4) return 'z' + (n % 4 + 1);
    return 'z' + ((n - 5 + 1) % 3 + 5);
  }
  return s + (n % 9 + 1);
}
