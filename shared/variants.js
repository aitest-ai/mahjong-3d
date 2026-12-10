// 各地規則設定。引擎只看這些旗標，計分在 scoring.js。
export const VARIANTS = {
  taiwan: {
    key: 'taiwan',
    name: '臺灣十六張',
    region: '臺灣',
    blurb: '十六張手牌、八張花牌、算台數。吃上家、碰槓、搶槓、連莊拉莊，海底留十六張。',
    handSize: 16, setsNeeded: 5,
    suits: ['m', 'p', 's'], honors: true, flowers: true,
    chi: true, sevenPairs: false, kokushi: false,
    multiRon: false, reserve: 16,
    startPoints: 5000, base: 100, perUnit: 50, unitName: '台',
    dealerStaysOnDraw: true,
  },
  riichi: {
    key: 'riichi',
    name: '日本立直麻將',
    region: '日本',
    blurb: '十三張、要有「役」才能胡。立直、一發、寶牌、裏寶牌、赤五、振聽。翻與符計點。',
    handSize: 13, setsNeeded: 4,
    suits: ['m', 'p', 's'], honors: true, flowers: false, redFives: true,
    chi: true, sevenPairs: true, sevenPairsDistinct: true, kokushi: true,
    multiRon: true, deadWall: 14, riichi: true, furiten: true,
    startPoints: 25000, unitName: '翻',
    dealerStaysOnDraw: true,
  },
  fuzhou: {
    key: 'fuzhou',
    name: '福州麻將',
    region: '福建福州',
    blurb: '十六張、字牌全當花。開局翻「金」當百搭：搶金、三金倒、金雀、遊金，有金只能自摸。',
    handSize: 16, setsNeeded: 5,
    suits: ['m', 'p', 's'], honors: true, flowers: true, honorsAreFlowers: true,
    gold: true, goldNoRon: true,
    chi: true, sevenPairs: false, kokushi: false,
    multiRon: false, reserve: 16,
    startPoints: 5000, base: 0, perUnit: 10, unitName: '分',
    dealerStaysOnDraw: true,
  },
  sichuan: {
    key: 'sichuan',
    name: '四川血戰到底',
    region: '四川成都',
    blurb: '只有萬筒條、不能吃。換三張、定缺一門。有人胡了其他人繼續打，直到剩一人或牌摸完。刮風下雨。',
    handSize: 13, setsNeeded: 4,
    suits: ['m', 'p', 's'], honors: false, flowers: false,
    chi: false, sevenPairs: true, sevenPairsDistinct: false, kokushi: false,
    multiRon: true, bloody: true, exchange3: true, dingque: true,
    startPoints: 5000, base: 10, unitName: '番', maxFan: 5,
  },
  hongkong: {
    key: 'hongkong',
    name: '香港廣東牌',
    region: '香港・廣東',
    blurb: '十三張、花牌、算番。可設起糊番數（預設三番），雞糊、對對糊、清一色、十三么。',
    handSize: 13, setsNeeded: 4,
    suits: ['m', 'p', 's'], honors: true, flowers: true,
    chi: true, sevenPairs: true, sevenPairsDistinct: true, kokushi: true,
    multiRon: false, minFan: 3,
    startPoints: 5000, base: 8, unitName: '番', maxFan: 10,
  },
  guobiao: {
    key: 'guobiao',
    name: '中國國標麻將',
    region: '中國（MCR 競賽規則）',
    blurb: '比賽用規則：81 種番、8 番起和、花牌另計。有全不靠、組合龍、七星不靠等特殊牌型。每局換莊，不連莊。',
    handSize: 13, setsNeeded: 4,
    suits: ['m', 'p', 's'], honors: true, flowers: true,
    chi: true, sevenPairs: true, sevenPairsDistinct: false, kokushi: true, knitted: true,
    multiRon: false, minFan: 8, alwaysRotate: true,
    startPoints: 2000, perUnit: 1, unitName: '番',
  },
  pushdown: {
    key: 'pushdown',
    name: '新手推倒胡（紅中癩子）',
    region: '湖北・廣東流行玩法',
    blurb: '最簡單：十三張，能胡就胡，七對也算。四張紅中是「癩子」可以當任何牌，只能碰槓不能吃。',
    handSize: 13, setsNeeded: 4,
    suits: ['m', 'p', 's'], honors: true, flowers: false,
    chi: false, sevenPairs: true, sevenPairsDistinct: false, kokushi: false,
    multiRon: false, wildCodes: ['z5'], noRonWithWild: false,
    startPoints: 5000, base: 20, unitName: '分',
    dealerStaysOnDraw: true,
  },
};

// 趣味模式（可與任何規則疊加）
export const FUN_MODES = {
  skills: { name: '技能卡', desc: '每人開局 2 張技能卡（透視、換牌、讀心、招財、隱身），槓牌再拿一張。' },
  wheel: { name: '命運轉盤', desc: '每局開始轉輪盤，抽出本局特殊規則：加倍、禁吃、全員明牌、紅中變百搭……' },
  speed: { name: '快打模式', desc: '每回合只有 6 秒，來不及就自動打出剛摸的牌。' },
  coach: { name: '教練提示', desc: '隨時顯示向聽數、聽什麼牌，按「提示」看建議打哪張。' },
};

export const WHEEL_EVENTS = [
  { key: 'double', name: '雙倍狂歡', desc: '本局得分 ×2', color: '#e74c3c' },
  { key: 'tsumo3', name: '自摸天堂', desc: '自摸得分 ×3', color: '#f39c12' },
  { key: 'noChi', name: '禁止吃牌', desc: '本局不能吃', color: '#8e44ad' },
  { key: 'open', name: '全員明牌', desc: '本局所有人手牌公開', color: '#16a085' },
  { key: 'redWild', name: '紅中百搭', desc: '本局「中」可以當任何牌', color: '#c0392b' },
  { key: 'lastX5', name: '海底大獎', desc: '最後一張胡牌 ×5', color: '#2980b9' },
  { key: 'gift', name: '天降好禮', desc: '每人多一張技能卡', color: '#27ae60' },
  { key: 'calm', name: '風平浪靜', desc: '什麼都沒發生', color: '#7f8c8d' },
];

export const SKILLS = {
  peek: { name: '透視眼', icon: '👁️', desc: '偷看牌牆接下來 3 張' },
  swap: { name: '乾坤挪移', icon: '🔄', desc: '選一張手牌和牌牆隨機一張交換' },
  mind: { name: '讀心術', icon: '🧠', desc: '偷看下家 4 張手牌' },
  lucky: { name: '招財符', icon: '🧧', desc: '下次摸牌從 3 張裡挑 1 張' },
  stealth: { name: '隱身斗篷', icon: '🫥', desc: '你下一張打出的牌沒人能吃碰胡' },
};

export function buildRules(variantKey, opts = {}) {
  const v = { ...VARIANTS[variantKey] };
  v.wildCodes = [...(v.wildCodes || [])];
  if (opts.minFan != null && v.key === 'hongkong') v.minFan = opts.minFan;
  if (opts.gbMinFan != null && v.key === 'guobiao') v.minFan = opts.gbMinFan;
  if (v.key === 'sichuan') v.allowed = c => c[0] !== 'z';
  return v;
}
