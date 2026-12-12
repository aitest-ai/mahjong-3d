// 闖關模式「雀神之路」：七章、每章三關（第三關是 BOSS），每關三顆星
import { VARIANTS } from '../shared/variants.js';
import { TRAITS } from '../shared/ai.js';

const KEY = 'mj.campaign.v1';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// 目標：place 名次以內、wins 胡幾把、tsumo 自摸幾次、noDeal 不放槍、item 胡到某些牌型、points 結束分數、bigwin 單把贏多少
export function goalText(g) {
  switch (g.t) {
    case 'place': return g.n === 1 ? '拿第一名' : `拿前 ${g.n} 名`;
    case 'wins': return `胡牌 ${g.n} 次`;
    case 'tsumo': return `自摸 ${g.n} 次`;
    case 'noDeal': return '整場不放槍';
    case 'item': return `胡到「${g.any.join('／')}」`;
    case 'points': return `結束時分數 ≥ ${g.n.toLocaleString()}`;
    case 'bigwin': return `單把贏 ≥ ${g.n.toLocaleString()}`;
  }
  return '';
}

export function goalDone(g, t, final = false) {
  switch (g.t) {
    case 'place': return final && t.place <= g.n;
    case 'wins': return t.wins >= g.n;
    case 'tsumo': return t.tsumo >= g.n;
    case 'noDeal': return final ? t.dealIns === 0 : t.dealIns === 0 ? null : false;
    case 'item': return g.any.some(k => [...t.items].some(n => n.includes(k)));
    case 'points': return final && t.points >= g.n;
    case 'bigwin': return t.maxWin >= g.n;
  }
  return false;
}

const B = (name, avatar, trait, difficulty, lines, extra = {}) => ({ name, avatar, trait, difficulty, lines, ...extra });
const MOB = {
  kid: B('村裡小孩', '🧒', 'chaos', 'easy', { win: ['耶！我贏了！'], lose: ['嗚嗚…'] }),
  auntie: B('雜貨店阿姨', '👩‍🦱', 'defense', 'easy', { win: ['阿姨也會打喔'], lose: ['哎呀'] }),
  farmer: B('種田阿伯', '👨‍🌾', 'balanced', 'easy', { win: ['跟種田一樣，要有耐心'], lose: ['今年收成不好'] }),
  vendor: B('雞排攤老闆', '🍗', 'speed', 'normal', { win: ['加辣！'], lose: ['今天生意不好'] }),
  student: B('大學生', '🧑‍🎓', 'balanced', 'normal', { win: ['期末都沒這麼認真'], lose: ['明天還要上課…'] }),
  taxi: B('計程車大哥', '🚕', 'defense', 'normal', { win: ['抄捷徑啦'], lose: ['塞車了'] }),
  teaguest: B('喝茶大叔', '🍵', 'balanced', 'normal', { win: ['巴適得很！'], lose: ['莫得事'] }),
  spicy: B('火鍋妹', '🌶️', 'speed', 'normal', { win: ['安逸！'], lose: ['辣到了'] }),
  salary: B('上班族田中', '👔', 'defense', 'normal', { win: ['ロン！'], lose: ['すみません'] }),
  idol: B('偶像美咲', '🎤', 'value', 'normal', { win: ['ツモ♪'], lose: ['えー！'] }),
  dimsum: B('點心阿伯', '🥟', 'balanced', 'normal', { win: ['食咗飯未呀？胡！'], lose: ['唔緊要'] }),
  cabbie: B('的士佬', '🚖', 'speed', 'normal', { win: ['碰！快啲啦'], lose: ['冇計'] }),
  fisher: B('漁船阿嬸', '🎣', 'defense', 'normal', { win: ['今日大豐收'], lose: ['魚跑掉了'] }),
  tea: B('茶行少爺', '🫖', 'value', 'normal', { win: ['金都在我這'], lose: ['再泡一壺'] }),
  pro1: B('省隊選手', '🏅', 'balanced', 'hard', { win: ['基本功而已'], lose: ['大意了'] }),
  pro2: B('職業棋士', '🧠', 'defense', 'hard', { win: ['計算之內'], lose: ['有意思'] }),
};
const BOSS = {
  cat: B('貓咪村長', '🐈‍⬛', 'speed', 'normal', { win: ['喵哈哈！村長不是當假的', '這就是村長的實力喵'], lose: ['喵…你有點本事', '村長…認輸了喵'], call: ['喵！給我！'], riichi: ['尾巴豎起來了喵'] }, { boss: true, intro: '新來的？想離開新手村，先打贏本村長喵！' }),
  dragon: B('夜市之王 阿龍', '🐲', 'value', 'hard', { win: ['整條夜市都是我的！', '這把大台啦'], lose: ['少年仔，你有料', '下次再來夜市找我'], call: ['這張剛好給我做大牌'], riichi: ['聽了，等著吧'] }, { boss: true, intro: '在夜市混了三十年，我只胡大牌。你有辦法擋住我嗎？' }),
  chen: B('茶館陳掌櫃', '🧔‍♂️', 'defense', 'hard', { win: ['血戰到底，老子最後一個站著', '慢慢來，比較快'], lose: ['巴適，你這個娃兒可以'], call: ['碰'] }, { boss: true, intro: '在我茶館裡，沒人能從我手上胡走一張牌。' }),
  oni: B('雀鬼 鬼塚', '👹', 'speed', 'hard', { win: ['ロン。終わりだ', '甘い'], lose: ['…面白い', '次は本気だ'], call: ['ポン'], riichi: ['リーチ'] }, { boss: true, intro: '東京地下雀莊的傳說。他出手又快又狠。' }),
  may: B('梅姐', '💅', 'value', 'hard', { win: ['十三番都唔怕呀！', '多謝晒'], lose: ['後生仔好嘢'], call: ['碰！'] }, { boss: true, intro: '茶樓裡沒人敢跟梅姐打，她專做三元、混一色。' }),
  lin: B('金爺 林伯', '🧓', 'balanced', 'hard', { win: ['金，是要等的', '遊金！'], lose: ['老了老了'], call: ['來'] }, { boss: true, intro: '福州最會「遊金」的老前輩，據說他從不放槍。' }),
  god: B('雀神', '👑', 'value', 'hard', { win: ['這就是雀神的境界', '你還差得遠'], lose: ['……你，就是下一位雀神嗎', '好！'], call: ['善'], riichi: ['聽'] }, { boss: true, intro: '傳說中的雀神。打贏他，你就是新的雀神。' }),
};

export const CHAPTERS = [
  { id: 1, name: '新手村', icon: '🏡', variant: 'pushdown', story: '一切從村口的牌桌開始。', stages: [
    { name: '第一次上桌', bots: [MOB.kid, MOB.auntie, MOB.farmer], clear: { t: 'place', n: 3 }, stars: [{ t: 'wins', n: 1 }, { t: 'noDeal' }], story: '村裡的大家都很友善，先熟悉怎麼摸牌、打牌吧！' },
    { name: '癩子的魔法', bots: [MOB.auntie, MOB.farmer, MOB.kid], clear: { t: 'place', n: 2 }, stars: [{ t: 'tsumo', n: 1 }, { t: 'item', any: ['硬胡'] }], story: '紅中可以當任何牌，但不用它胡牌（硬胡）分數更高。' },
    { name: 'BOSS：貓咪村長', bots: [BOSS.cat, MOB.farmer, MOB.auntie], clear: { t: 'place', n: 1 }, stars: [{ t: 'wins', n: 2 }, { t: 'item', any: ['七對', '碰碰胡', '清一色'] }], hands: 2, boss: true },
  ] },
  { id: 2, name: '台北夜市', icon: '🏮', variant: 'taiwan', story: '夜市的燈亮了，十六張的戰場等著你。', stages: [
    { name: '夜市初體驗', bots: [MOB.vendor, MOB.student, MOB.taxi], clear: { t: 'place', n: 2 }, stars: [{ t: 'tsumo', n: 1 }, { t: 'noDeal' }], story: '台灣十六張：吃上家、碰槓、算台，莊家贏了可以連莊。' },
    { name: '花牌滿天飛', bots: [MOB.student, MOB.taxi, MOB.vendor], clear: { t: 'place', n: 2 }, stars: [{ t: 'item', any: ['正花', '春夏秋冬', '梅蘭竹菊'] }, { t: 'bigwin', n: 300 }], story: '摸到自己座位的花有台數，湊滿一整套更多！' },
    { name: 'BOSS：夜市之王 阿龍', bots: [BOSS.dragon, MOB.vendor, MOB.taxi], clear: { t: 'place', n: 1 }, stars: [{ t: 'item', any: ['門清自摸'] }, { t: 'noDeal' }], hands: 2, boss: true },
  ] },
  { id: 3, name: '成都茶館', icon: '🍵', variant: 'sichuan', story: '血戰到底，胡了別人還要繼續打。', stages: [
    { name: '定缺入門', bots: [MOB.teaguest, MOB.spicy, MOB.teaguest], clear: { t: 'place', n: 2 }, stars: [{ t: 'wins', n: 1 }, { t: 'noDeal' }], story: '開局換三張、定缺一門，缺門的牌要先打光。' },
    { name: '刮風下雨', bots: [MOB.spicy, MOB.teaguest, MOB.spicy], clear: { t: 'place', n: 2 }, stars: [{ t: 'item', any: ['根'] }, { t: 'item', any: ['清一色', '對對胡'] }], story: '槓牌會馬上收錢（刮風下雨），手上四張一樣叫「根」，番數翻倍。' },
    { name: 'BOSS：茶館陳掌櫃', bots: [BOSS.chen, MOB.teaguest, MOB.spicy], clear: { t: 'place', n: 1 }, stars: [{ t: 'tsumo', n: 1 }, { t: 'item', any: ['清一色'] }], hands: 2, boss: true },
  ] },
  { id: 4, name: '東京雀莊', icon: '🗼', variant: 'riichi', story: '在這裡，沒有役就不能胡。', stages: [
    { name: '立直初陣', bots: [MOB.salary, MOB.idol, MOB.salary], clear: { t: 'place', n: 2 }, stars: [{ t: 'item', any: ['立直'] }, { t: 'noDeal' }], story: '門清聽牌就喊「立直」，這是最簡單的役。' },
    { name: '役之道', bots: [MOB.idol, MOB.salary, MOB.idol], clear: { t: 'place', n: 2 }, stars: [{ t: 'item', any: ['斷么九', '役牌', '平和'] }, { t: 'points', n: 30000 }], story: '斷么九、役牌、平和……多學幾個役，就不怕吃碰後胡不了。' },
    { name: 'BOSS：雀鬼 鬼塚', bots: [BOSS.oni, MOB.salary, MOB.idol], clear: { t: 'place', n: 1 }, stars: [{ t: 'bigwin', n: 8000 }, { t: 'noDeal' }], hands: 2, boss: true },
  ] },
  { id: 5, name: '香港茶樓', icon: '🥟', variant: 'hongkong', story: '飲茶打牌，三番起糊。', stages: [
    { name: '三番起糊', bots: [MOB.dimsum, MOB.cabbie, MOB.dimsum], clear: { t: 'place', n: 2 }, stars: [{ t: 'wins', n: 1 }, { t: 'noDeal' }], story: '要湊到 3 番才能胡：門前清、無花、平糊、三元牌都是好幫手。' },
    { name: '一色點心', bots: [MOB.cabbie, MOB.dimsum, MOB.cabbie], clear: { t: 'place', n: 2 }, stars: [{ t: 'item', any: ['混一色', '清一色', '對對糊'] }, { t: 'tsumo', n: 1 }], story: '混一色 3 番、清一色 7 番，往一色做就容易過三番。' },
    { name: 'BOSS：梅姐', bots: [BOSS.may, MOB.dimsum, MOB.cabbie], clear: { t: 'place', n: 1 }, stars: [{ t: 'item', any: ['三元牌', '混一色', '小三元', '大三元'] }, { t: 'noDeal' }], hands: 2, boss: true },
  ] },
  { id: 6, name: '福州金港', icon: '🪙', variant: 'fuzhou', story: '開局翻金，金就是萬能牌。', stages: [
    { name: '開金', bots: [MOB.fisher, MOB.tea, MOB.fisher], clear: { t: 'place', n: 2 }, stars: [{ t: 'item', any: ['金'] }, { t: 'tsumo', n: 1 }], story: '金可以當任何牌，但有金只能自摸，不能胡別人打的牌。' },
    { name: '遊金之術', bots: [MOB.tea, MOB.fisher, MOB.tea], clear: { t: 'place', n: 2 }, stars: [{ t: 'item', any: ['遊金', '金雀', '三金倒', '搶金'] }, { t: 'noDeal' }], story: '拿金單吊、摸什麼都胡，叫「遊金」，倍數很高！' },
    { name: 'BOSS：金爺 林伯', bots: [BOSS.lin, MOB.tea, MOB.fisher], clear: { t: 'place', n: 1 }, stars: [{ t: 'bigwin', n: 600 }, { t: 'tsumo', n: 2 }], hands: 2, boss: true },
  ] },
  { id: 7, name: '國標大賽', icon: '🏆', variant: 'guobiao', story: '全國最強的對手都在這裡，8 番起和。', stages: [
    { name: '預賽', bots: [MOB.pro1, MOB.pro2, MOB.student], clear: { t: 'place', n: 2 }, stars: [{ t: 'wins', n: 1 }, { t: 'noDeal' }], story: '國標要 8 番才能胡。卡關時，試試清一色、混一色、碰碰和。' },
    { name: '複賽', bots: [MOB.pro2, MOB.pro1, MOB.pro2], clear: { t: 'place', n: 2 }, stars: [{ t: 'bigwin', n: 30 }, { t: 'item', any: ['清一色', '混一色', '碰碰和', '三色三同順', '清龍', '花龍'] }], story: '對手都是選手等級，別輕易放槍。' },
    { name: '決賽：雀神', bots: [BOSS.god, MOB.pro1, MOB.pro2], clear: { t: 'place', n: 1 }, stars: [{ t: 'wins', n: 2 }, { t: 'noDeal' }], hands: 4, boss: true },
  ] },
];

export function stageById(id) {
  const [c, s] = id.split('-').map(Number);
  const ch = CHAPTERS.find(x => x.id === c);
  return ch && ch.stages[s - 1] ? { ch, st: ch.stages[s - 1], id } : null;
}

export function loadProgress() { try { return JSON.parse(localStorage.getItem(KEY)) || { stars: {} }; } catch { return { stars: {} }; } }
function saveProgress(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* 無痕模式 */ } }
export function totalStars() { return Object.values(loadProgress().stars).reduce((a, s) => a + s.filter(Boolean).length, 0); }
const maxStars = () => CHAPTERS.length * 9;

function unlocked(id, prog) {
  const [c, s] = id.split('-').map(Number);
  if (c === 1 && s === 1) return true;
  const prev = s > 1 ? `${c}-${s - 1}` : `${c - 1}-3`;
  return !!prog.stars[prev]?.[0];
}

// 開打用的設定
export function stageOpts(id) {
  const { ch, st } = stageById(id);
  return {
    variant: ch.variant, hands: st.hands || 1, difficulty: 'normal', botTrait: 'mix',
    botList: st.bots, campaign: id,
    fun: { coach: !st.boss, skills: false, wheel: false, speed: false },
    minFan: 3, gbMinFan: 8,
  };
}

// 結束後判定星星，回傳新拿到的星數
export function finishStage(id, track) {
  const { st } = stageById(id);
  const goals = [st.clear, ...st.stars];
  const got = goals.map((g, i) => (i === 0 ? goalDone(g, track, true) : goalDone(st.clear, track, true) && goalDone(g, track, true)));
  const prog = loadProgress();
  const old = prog.stars[id] || [false, false, false];
  const merged = old.map((v, i) => v || !!got[i]);
  const newOnes = merged.map((v, i) => v && !old[i]);
  prog.stars[id] = merged;
  saveProgress(prog);
  return { got, merged, newOnes, cleared: !!got[0] };
}

export function openCampaign({ openModal, start }) {
  const prog = loadProgress();
  const html = `<div class="camp"><h2>🗺️ 雀神之路　<small>⭐ ${totalStars()} / ${maxStars()}</small></h2>
    <p class="note">每章三關，第三關是 BOSS。過關（★1）才能往下走；另外兩顆星要完成額外目標，第一次拿到星星有金幣。</p>
    ${CHAPTERS.map(ch => {
      const open = unlocked(`${ch.id}-1`, prog);
      return `<div class="camp-ch ${open ? '' : 'locked'}"><div class="camp-ch-h"><span class="camp-ic">${ch.icon}</span><div><b>第 ${ch.id} 章　${ch.name}</b><small>${esc(VARIANTS[ch.variant].name)}・${esc(ch.story)}</small></div></div>
        <div class="camp-stages">${ch.stages.map((st, i) => {
          const id = `${ch.id}-${i + 1}`, ok = unlocked(id, prog), stars = prog.stars[id] || [];
          return `<button class="camp-st ${st.boss ? 'boss' : ''} ${ok ? '' : 'locked'}" data-st="${id}" ${ok ? '' : 'disabled'}>
            <span class="camp-av">${ok ? (st.boss ? st.bots[0].avatar : `${ch.id}-${i + 1}`) : '🔒'}</span><b>${esc(st.name)}</b>
            <span class="camp-stars">${[0, 1, 2].map(k => (stars[k] ? '⭐' : '☆')).join('')}</span></button>`;
        }).join('')}</div></div>`;
    }).join('')}</div>`;
  openModal(html);
  document.querySelectorAll('.camp-st[data-st]').forEach(b => { b.onclick = () => brief(b.dataset.st); });

  function brief(id) {
    const { ch, st } = stageById(id);
    const stars = loadProgress().stars[id] || [];
    const bossLine = st.boss ? `<div class="boss-intro"><span class="boss-av">${st.bots[0].avatar}</span><div><b>${esc(st.bots[0].name)}</b><p>「${esc(st.bots[0].intro || '')}」</p></div></div>` : '';
    openModal(`<div class="camp"><p class="note">第 ${ch.id} 章 ${ch.name}・${esc(VARIANTS[ch.variant].name)}</p><h2>${st.boss ? '⚔️ ' : ''}${esc(st.name)}</h2>
      ${bossLine}${st.story ? `<p>${esc(st.story)}</p>` : ''}
      <h3>對手</h3><div class="camp-foes">${st.bots.map(b => `<div><span>${b.avatar}</span><b>${esc(b.name)}</b><small>${TRAITS[b.trait]?.icon || ''}${TRAITS[b.trait]?.name || ''}・${({ easy: '新手', normal: '普通', hard: '高手' })[b.difficulty]}</small></div>`).join('')}</div>
      <h3>目標</h3><ul class="camp-goals">${[st.clear, ...st.stars].map((g, i) => `<li class="${stars[i] ? 'done' : ''}">${stars[i] ? '⭐' : '☆'} ${i === 0 ? '<b>過關：</b>' : ''}${goalText(g)}${i > 0 ? '<small>（要同時過關）</small>' : ''}</li>`).join('')}</ul>
      <p class="note">${st.boss ? 'BOSS 戰沒有教練提示。' : '有教練提示幫你。'}長度：${st.hands > 1 ? `${st.hands} 輪莊` : '一輪莊'}</p>
      <p><button class="primary big" id="campGo">${st.boss ? '⚔️ 挑戰' : '▶ 開始'}</button> <button id="campBack">← 地圖</button></p></div>`);
    document.querySelector('#campGo').onclick = () => start(stageOpts(id));
    document.querySelector('#campBack').onclick = () => openCampaign({ openModal, start });
  }
}
