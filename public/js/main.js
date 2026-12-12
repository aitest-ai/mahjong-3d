import { TableScene } from './scene.js';
import { tileImg } from './textures.js';
import { sfx, say, audio, bgm, jingle } from './audio.js';
import { wallet, addCoins, claimLogin, onWallet, SHOP, buy, equip, owns, equipped } from './wallet.js';
import { VARIANTS, FUN_MODES, WHEEL_EVENTS, SKILLS, buildRules } from '../shared/variants.js';
import { evaluateDiscards, grade, VERDICT } from '../shared/review.js';
import { tileName, idx, sortTiles } from '../shared/tiles.js';
import { Room } from '../shared/room.js';
import { TRAITS } from '../shared/ai.js';
import { hostRoom, joinRoom } from './p2p.js';
import { recordHand, recordGame, recordEfficiency, statsHTML, resetStats, exportStats, importStats } from './stats.js';
import { openDaily, dailyGameOpts, recordDailyGame, dailyShareAfterGame } from './daily.js';
import { openTutorial, tutorialDone, tutorialStarted } from './tutorial.js';
import { openPractice } from './practice.js';
import { playerLevel } from './profile.js';
import { openCampaign, stageOpts, stageById, finishStage, goalText, goalDone, totalStars } from './campaign.js';
import { quests, questEvent, claimQuest, claimBonus, questDef, onQuest } from './quests.js';
import { faceURL } from './textures.js';
import { todayStr } from '../shared/puzzle.js';
import { load as loadStats } from './stats.js';

// 有 Node 伺服器就用 WebSocket；靜態網站（GitHub Pages）改用點對點
let HAS_SERVER = false;
const STATIC_SITE = location.protocol === 'file:' || !!document.querySelector('meta[name="mj-static"]');
const serverCheck = STATIC_SITE ? Promise.resolve(false)
  : fetch('health', { cache: 'no-store' }).then(r => r.ok ? r.text() : '').then(t => t.trim() === 'ok').catch(() => false);

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 無痕模式 */ } },
};

const BASE_AVATARS = ['🙂', '😎', '🐼', '🐯', '🦊', '🐸', '🐙', '🦄', '👻', '🤠', '🧙', '👸'];
const avatarList = () => BASE_AVATARS.concat(SHOP.avatar.items.filter(it => owns('avatar', it.id)).map(it => it.id));
const WIND_CN = { z1: '東', z2: '南', z3: '西', z4: '北' };
const SUIT_CN = { m: '萬', p: '筒', s: '條' };
const QUICK = ['快一點啦～', '這張我要！', '等等我要胡了', '你很會喔', '手氣不錯', '我聽牌了（騙你的）', '哈哈哈', '再來一把'];
const EMOTES = ['🍅', '🌹', '👍', '😂', '💢', '🎉', '🥚', '💩'];
const CALL_CN = { pon: '碰', chi: '吃', kan: '槓', ankan: '暗槓', kakan: '加槓' };

const S = {
  profile: store.get('mj.profile', { name: '', avatar: '🙂' }),
  token: store.get('mj.token', null) || Math.random().toString(36).slice(2) + Date.now().toString(36),
  variant: store.get('mj.variant', 'taiwan'),
  fun: store.get('mj.fun', { skills: true, wheel: true, coach: true, speed: false }),
  mode: null,       // 'local' | 'net'
  room: null,       // 本機 Room
  ws: null,
  view: null,
  lobby: null,
  selected: null,
  riichiMode: false,
  skillMode: null,
  multiSel: new Set(),
  deadline: 0,
  resultShownFor: 0,
  recorded: new Set(),
  review: {},
  spectator: false,
  watchBots: false,
};
store.set('mj.token', S.token);

// ================= 大廳 =================
function initLobby() {
  $('#nameInput').value = S.profile.name;
  $('#nameInput').oninput = e => { S.profile.name = e.target.value.trim(); store.set('mj.profile', S.profile); refreshHome(); };
  $('#avatarPick').innerHTML = avatarList().map(a => `<button data-a="${a}" class="${a === S.profile.avatar ? 'on' : ''}">${a}</button>`).join('');
  $('#avatarPick').onclick = e => {
    const a = e.target.closest('button')?.dataset.a; if (!a) return;
    S.profile.avatar = a; store.set('mj.profile', S.profile); refreshHome();
    [...$('#avatarPick').children].forEach(b => b.classList.toggle('on', b.dataset.a === a));
  };
  $('#variantGrid').innerHTML = Object.values(VARIANTS).map(v => `
    <button class="vcard ${v.key === S.variant ? 'on' : ''}" data-v="${v.key}">
      <img class="vtile" src="${faceURL(VTILE[v.key][0], VTILE[v.key][1])}" alt="">
      <i>${esc(v.region)}</i><b>${esc(v.name)}</b><p>${esc(v.blurb)}</p>
      <span class="more" data-rules="${v.key}">看完整規則</span>
    </button>`).join('');
  $('#variantGrid').onclick = e => {
    const r = e.target.closest('[data-rules]');
    if (r) { e.stopPropagation(); showRules(r.dataset.rules); return; }
    const v = e.target.closest('.vcard')?.dataset.v; if (!v) return;
    S.variant = v; store.set('mj.variant', v);
    [...$('#variantGrid').children].forEach(b => b.classList.toggle('on', b.dataset.v === v));
    $('#minFanWrap').classList.toggle('hidden', v !== 'hongkong');
    $('#gbMinWrap').classList.toggle('hidden', v !== 'guobiao');
  };
  $('#minFanWrap').classList.toggle('hidden', S.variant !== 'hongkong');
  $('#gbMinWrap').classList.toggle('hidden', S.variant !== 'guobiao');
  $('#funGrid').innerHTML = Object.entries(FUN_MODES).map(([k, f]) => `
    <label class="fun"><input type="checkbox" data-f="${k}" ${S.fun[k] ? 'checked' : ''}><div><b>${esc(f.name)}</b><span>${esc(f.desc)}</span></div></label>`).join('');
  $('#funGrid').onchange = e => { const k = e.target.dataset.f; if (k) { S.fun[k] = e.target.checked; store.set('mj.fun', S.fun); } };
  $('#btnSolo').onclick = () => startSolo(false);
  $('#btnCreate').onclick = () => (HAS_SERVER ? netSend({ t: 'create', name: myName(), avatar: S.profile.avatar, opts: gatherOpts() }) : p2pCreate());
  $('#btnJoin').onclick = () => {
    const c = $('#codeInput').value.trim().toUpperCase();
    if (c.length !== 4) return toast('請輸入 4 碼房號');
    if (HAS_SERVER) netSend({ t: 'join', code: c, name: myName(), avatar: S.profile.avatar }); else p2pJoin(c);
  };
  $('#btnSpectate').onclick = () => {
    const c = $('#codeInput').value.trim().toUpperCase();
    if (c.length !== 4) return toast('請輸入要觀戰的 4 碼房號');
    if (HAS_SERVER) netSend({ t: 'join', code: c, name: myName(), avatar: S.profile.avatar, spectate: true }); else p2pJoin(c, false, true);
  };
  $('#btnWatchBots').onclick = () => startSolo(true);
  $('#btnStats').onclick = showStats;
  $('#btnPractice').onclick = () => openPractice({ openModal });
  const practice = () => { closeModal(); startSolo(false, { variant: 'pushdown', difficulty: 'easy', hands: 1, botTrait: 'mix', fun: { coach: true, skills: false, wheel: false, speed: false } }); };
  $('#btnTutorial').onclick = () => openTutorial({ openModal, toast, startPractice: practice });
  if (!tutorialStarted() && !loadStats().hands && !new URLSearchParams(location.search).get('room')) setTimeout(() => toast('第一次玩麻將？可以先點「🎓 新手教學」', 5000), 1200);
  initMenu();
  $('#btnDaily').onclick = () => openDaily({ openModal, toast, startDailyGame: go => { closeModal(); startSolo(false, go); } });
  $('#btnRulesAll').onclick = () => showRules(S.variant);
  $('#btnHowTo').onclick = showHowTo;
  const q = new URLSearchParams(location.search).get('room');
  if (q) { $('#codeInput').value = q.toUpperCase(); goView('online'); toast('朋友邀請你加入房間，按「加入」'); }
  serverCheck.then(has => {
    HAS_SERVER = has;
    if (has) {
      setInterval(() => { if (!$('#lobby').classList.contains('hidden')) netSend({ t: 'list' }, true); }, 4000);
      if (store.get('mj.inNet', false)) netSend({ t: 'list' }, true);
    } else if (location.protocol === 'file:') {
      $('#netNote').textContent = '目前是直接開檔案，只能單機。用 npm start 啟動伺服器才能連線。';
    } else {
      $('#netNote').textContent = '連線方式：點對點（WebRTC）。房主的瀏覽器就是這桌的伺服器，開打後房主請不要關掉或重新整理頁面；其他人斷線重新整理可以回到座位。少數公司或學校網路會擋點對點連線。';
      const rejoin = store.get('mj.p2pRoom', null);
      if (rejoin) { $('#codeInput').value = rejoin; p2pJoin(rejoin, true); }
    }
  });
}

// ================= 主選單 =================
const VTILE = { taiwan: ['f5'], riichi: ['m5', true], fuzhou: ['p8'], sichuan: ['s1'], hongkong: ['z6'], guobiao: ['z1'], pushdown: ['z5'] };
const OPT_IDS = ['optHands', 'optDiff', 'optTrait', 'optSpeed', 'optMinFan', 'optGbMin', 'optSpectDelay'];
const HANDS_CN = { 1: '快速', 4: '一圈', 8: '半莊' };
const DIFF_CN = { easy: '新手', normal: '普通', hard: '高手' };

function goView(name) {
  const v = name.startsWith('setup') ? 'vSetup' : name === 'online' ? 'vOnline' : 'vHome';
  for (const id of ['vHome', 'vSetup', 'vOnline']) $('#' + id).classList.toggle('hidden', id !== v);
  if (v === 'vSetup') {
    const host = name === 'setup-host';
    $('#setupTitle').textContent = host ? '開房間：選規則' : '單機對戰：選規則';
    $('#btnSolo').classList.toggle('hidden', host);
    $('#btnWatchBots').classList.toggle('hidden', host);
    $('#btnCreate').classList.toggle('hidden', !host);
    document.querySelector('.spect-opt')?.classList.toggle('hidden', !host);
  }
  if (v === 'vHome') refreshHome();
  $('#lobby').scrollTop = 0;
}

function refreshHome() {
  if (!$('#pcard')) return;
  const L = playerLevel();
  $('#pcAvatar').textContent = S.profile.avatar || '🙂';
  const eq = equipped();
  $('#pcAvatar').style.boxShadow = eq.frame.css === 'none' ? '' : eq.frame.css;
  $('#coinNum').textContent = wallet().coins.toLocaleString();
  const lw = wallet().login;
  $('#loginBadge').textContent = lw.last === todayStr() ? `✔ 已領，連續 ${lw.streak} 天` : '🎁 今天的獎勵還沒領';
  $('#loginBadge').className = lw.last === todayStr() ? 'badge-done' : 'badge-new';
  $('#shopBadge').textContent = `${wallet().owned.length} 件收藏・牌背、桌布、頭像框`;
  $('#pcName').textContent = S.profile.name || '點我取名字';
  $('#pcTitle').textContent = `Lv.${L.lv}　${L.title}`;
  $('#pcXp').style.width = Math.min(100, Math.round(L.cur / L.span * 100)) + '%';
  $('#pcXpText').textContent = `經驗 ${L.cur} / ${L.span}`;
  $('#pcStats').innerHTML = `<span>🏆 成就 ${L.ach}/${L.achTotal}</span><span>🀄 ${L.games} 場</span>${L.winRate != null ? `<span>🎯 胡牌率 ${L.winRate}%</span>` : ''}`;
  $('#quickInfo').textContent = `${VARIANTS[S.variant].name}・${HANDS_CN[$('#optHands').value] || ''}・電腦${DIFF_CN[$('#optDiff').value] || ''}`;
  const dl = store.get('mj.daily.v1', {}), today = dl?.puzzles?.[todayStr()];
  const n = (today?.answers?.length || 0) + (today?.adv?.length || 0);
  const db = $('#dailyBadge');
  db.textContent = n >= 10 ? '✔ 今天的題目都做完了' : n ? `今天做了 ${n}/10 題` : '🔥 今天的題目還沒做';
  db.className = n >= 10 ? 'badge-done' : n ? '' : 'badge-new';
  const pr = store.get('mj.practice.v1', {});
  $('#practiceBadge').textContent = pr?.total ? `答對 ${pr.correct}/${pr.total} 題` : '不限題數，練牌效率';
  const tb = $('#tutBadge');
  tb.textContent = tutorialDone() ? '✔ 基礎篇完成，可複習' : tutorialStarted() ? '繼續上次的進度' : '10 分鐘學會';
  tb.className = tutorialDone() ? 'badge-done' : '';
  const st = loadStats();
  $('#statsBadge').textContent = st.hands ? `${st.games} 場・${st.hands} 局` : '勝率、牌效率、成就';
  $('#campBadge').textContent = totalStars() ? `⭐ ${totalStars()} / 63・七章闖關、挑戰各地 BOSS` : '七章闖關・挑戰各地 BOSS';
  const qd = quests();
  $('#questStrip').innerHTML = `<span class="qs-title">📜 今日任務</span>` + qd.items.map(it => {
    const q = questDef(it.id), done = it.prog >= q.n;
    return `<span class="qs ${it.claimed ? 'done' : done ? 'claim' : ''}"><span>${it.claimed ? '✔ ' : done ? '🎁 ' : ''}${q.text}</span><span class="qbar"><i style="width:${Math.round(it.prog / q.n * 100)}%"></i></span></span>`;
  }).join('');
}

// ---- 音樂、金幣、商店、登入、開場 ----
function toggleBgm() {
  const on = !store.get('mj.bgm', true);
  store.set('mj.bgm', on); bgm(on);
  for (const id of ['#btnBgm', '#btnBgmIn']) { const b = $(id); if (b) b.style.opacity = on ? 1 : .4; }
  toast(on ? '🎵 背景音樂開' : '🎵 背景音樂關');
}

function coinPop(n) {
  if (!n) return;
  const d = document.createElement('span');
  d.textContent = (n > 0 ? '+' : '') + n + ' 🪙';
  if (n < 0) d.style.color = '#ff8a80';
  $('#coinPop').append(d);
  setTimeout(() => d.remove(), 1700);
  const box = $('#coinBox'); if (box) { box.classList.remove('bump'); void box.offsetWidth; box.classList.add('bump'); }
  if (n > 0) jingle('coin');
}

function applyCosmetics() {
  const eq = equipped();
  scene.setCosmetics({ back: eq.back.color, felt: eq.felt.color });
}

function showShop(cat = 'back') {
  const w = wallet();
  const c = SHOP[cat];
  const items = c.items.map(it => {
    const has = w.owned.includes(`${cat}:${it.id}`);
    const on = cat === 'avatar' ? S.profile.avatar === it.id : w.equip[cat] === it.id;
    const hex = v => '#' + v.toString(16).padStart(6, '0');
    const sw = cat === 'back' ? `<div class="sw" style="background:${it.color == null ? it.swatch : `linear-gradient(160deg, #f4efe0 0 38%, ${hex(it.color)} 38%)`}"></div>`
      : cat === 'felt' ? `<div class="sw felt" style="background:radial-gradient(ellipse, ${it.color}, #000 140%)"></div>`
      : cat === 'frame' ? `<div class="sw av" style="box-shadow:${it.css === 'none' ? 'none' : it.css}">${esc(S.profile.avatar || '🙂')}</div>`
      : `<div class="sw av">${it.id}</div>`;
    const btn = on ? '<button disabled>使用中</button>' : has ? `<button data-eq="${it.id}">${cat === 'avatar' ? '換上' : '使用'}</button>` : `<button class="primary" data-buy="${it.id}" ${w.coins < it.price ? 'disabled' : ''}>🪙 ${it.price}</button>`;
    return `<div class="sitem ${on ? 'eq' : ''}">${sw}<b>${esc(it.name)}</b>${has ? '<small>已擁有</small>' : `<small class="price">🪙 ${it.price}</small>`}${btn}</div>`;
  }).join('');
  openModal(`<h2>🛍️ 商店　<small>🪙 ${w.coins.toLocaleString()}</small></h2>
    <p class="note">金幣靠打牌、做每日題目、練習、教學和每日登入取得，只能換外觀，不影響輸贏。</p>
    <div class="shop-tabs">${Object.entries(SHOP).map(([k, v]) => `<button data-tab="${k}" class="${k === cat ? 'on' : ''}">${v.name}</button>`).join('')}</div>
    <div class="shop-grid">${items}</div>`);
  $('#modalBody').onclick = e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.tab) { showShop(t.dataset.tab); return; }
    if (t.dataset.buy) {
      const r = buy(cat, t.dataset.buy);
      if (!r.ok) { toast(r.msg); return; }
      sfx('win'); toast('購買成功！');
      if (cat === 'avatar') { S.profile.avatar = t.dataset.buy; store.set('mj.profile', S.profile); } else equip(cat, t.dataset.buy);
      applyCosmetics(); refreshHome(); renderAvatarPick(); showShop(cat); return;
    }
    if (t.dataset.eq) {
      if (cat === 'avatar') { S.profile.avatar = t.dataset.eq; store.set('mj.profile', S.profile); } else equip(cat, t.dataset.eq);
      sfx('draw'); applyCosmetics(); refreshHome(); renderAvatarPick(); showShop(cat);
    }
  };
}

function renderAvatarPick() {
  $('#avatarPick').innerHTML = avatarList().map(a => `<button data-a="${a}" class="${a === S.profile.avatar ? 'on' : ''}">${a}</button>`).join('');
}

function showLogin(res) {
  const w = wallet();
  const day = res ? res.day : ((w.login.streak - 1) % 7) + 1;
  const amounts = [30, 40, 50, 60, 80, 100, 200];
  openModal(`<h2>🎁 每日登入獎勵</h2>
    <p>${res ? `今天領到 <b style="color:#ffd54f">🪙 ${res.amount}</b>！` : '今天已經領過了，明天再來。'}連續登入 <b>${w.login.streak}</b> 天，第 7 天有大獎。</p>
    <div class="login-days">${amounts.map((a, i) => `<div class="${i + 1 < day ? 'got' : i + 1 === day ? 'today' : ''}">第${i + 1}天<b>${a}</b>${i + 1 < day || (i + 1 === day) ? '✔' : ''}</div>`).join('')}</div>
    <p><button class="primary big" id="loginOk">好耶！</button></p>`);
  $('#loginOk').onclick = closeModal;
  if (res) { jingle('levelup'); }
}

function showSplash() {
  const sp = $('#splash');
  let seen = false;
  try { seen = sessionStorage.getItem('mj.splash') === '1'; } catch { /* 忽略 */ }
  const afterStart = () => {
    const res = claimLogin();
    refreshHome();
    if (res) setTimeout(() => showLogin(res), 400);
  };
  if (seen) { afterStart(); return; }
  sp.classList.remove('hidden');
  sp.onclick = () => {
    try { sessionStorage.setItem('mj.splash', '1'); } catch { /* 忽略 */ }
    jingle('start');
    if (store.get('mj.bgm', true)) bgm(true);
    sp.classList.add('out');
    setTimeout(() => sp.remove(), 700);
    afterStart();
  };
}

function showQuests() {
  const d = quests();
  const all = d.items.every(x => x.claimed);
  openModal(`<h2>📜 今日任務</h2><p class="note">每天換三個任務，完成後領金幣；三個都領完再送 150。</p>
    <div class="qlist">${d.items.map(it => {
      const q = questDef(it.id), done = it.prog >= q.n;
      return `<div class="qitem"><div><b>${q.text}</b><span class="qbar"><i style="width:${Math.round(it.prog / q.n * 100)}%"></i></span><small>${it.prog} / ${q.n}</small></div>
        ${it.claimed ? '<button disabled>已領取</button>' : `<button class="primary" data-q="${it.id}" ${done ? '' : 'disabled'}>🪙 ${q.coins}</button>`}</div>`;
    }).join('')}</div>
    <p style="text-align:center">${d.bonus ? '✔ 全部完成獎勵已領取' : `<button class="primary big" id="qBonus" ${all ? '' : 'disabled'}>🎁 全部完成：🪙 150</button>`}</p>`);
  $('#modalBody').onclick = e => {
    const q = e.target.closest('[data-q]')?.dataset.q;
    if (q) { claimQuest(q); showQuests(); refreshHome(); }
    if (e.target.id === 'qBonus') { claimBonus(); jingle('levelup'); showQuests(); refreshHome(); }
  };
}

function initMenu() {
  $('#btnCampaign').onclick = () => openCampaign({ openModal, start: o => { closeModal(); startSolo(false, o); } });
  $('#questStrip').onclick = showQuests;
  onQuest(q => setTimeout(() => toast(`📜 任務完成：${q.text}（回主選單領 🪙 ${q.coins}）`, 4000), 900));
  onWallet((w, gain) => { if ($('#coinNum')) $('#coinNum').textContent = w.coins.toLocaleString(); if (gain) coinPop(gain); });
  applyCosmetics();
  $('#btnShop').onclick = () => showShop();
  $('#coinBox').onclick = () => showShop();
  $('#btnLogin').onclick = () => { const r = claimLogin(); refreshHome(); showLogin(r); };
  $('#btnBgm').onclick = () => toggleBgm();
  const bOn = store.get('mj.bgm', true);
  for (const id of ['#btnBgm', '#btnBgmIn']) { const b = $(id); if (b) b.style.opacity = bOn ? 1 : .4; }
  // 已經看過開場（同一個分頁重新整理）：第一次點畫面時再開音樂
  addEventListener('pointerdown', () => { if (store.get('mj.bgm', true)) bgm(true); }, { once: true });
  showSplash();
  // 記住上次的設定（快速開始用）
  const saved = store.get('mj.opts', {});
  for (const id of OPT_IDS) {
    const el = $('#' + id); if (!el) continue;
    if (saved[id] != null && [...el.options].some(o => o.value === String(saved[id]))) el.value = saved[id];
    el.addEventListener('change', () => { const o = store.get('mj.opts', {}); o[id] = el.value; store.set('mj.opts', o); refreshHome(); });
  }
  $('#variantGrid').addEventListener('click', () => setTimeout(refreshHome, 0));
  $('#lobby').addEventListener('click', e => {
    const go = e.target.closest('[data-go]')?.dataset.go;
    if (go) { goView(go); sfx('draw'); }
  });
  $('#btnQuick').onclick = () => { sfx('call'); startSolo(false); };
  $('#pcard').onclick = e => { e.stopPropagation(); $('#profileBox').classList.toggle('hidden'); };
  $('#profileDone').onclick = () => $('#profileBox').classList.add('hidden');
  document.addEventListener('click', e => { if (!e.target.closest('#profileBox') && !e.target.closest('#pcard')) $('#profileBox')?.classList.add('hidden'); });
  $('#btnSoundHome').onclick = e => { audio.muted = !audio.muted; e.target.textContent = audio.muted ? '🔇' : '🔊'; $('#btnSound').textContent = e.target.textContent; };
  // 滑過按鈕的音效：使用者點過畫面後才播（瀏覽器規定）
  let armed = false;
  addEventListener('pointerdown', () => { armed = true; }, { once: true });
  document.querySelectorAll('.mbtn').forEach(b => b.addEventListener('mouseenter', () => { if (armed) sfx('tick'); }));
  // 背景飄浮的麻將牌
  const bg = $('#menuBg');
  const codes = ['m1', 'p5', 's7', 'z5', 'z6', 'z7', 'z1', 'm9', 'p1', 's1', 'f1', 'f5', 'z2', 'm5', 'p9', 's9'];
  bg.innerHTML = codes.map((c, i) => {
    const dur = 16 + Math.random() * 18, r0 = Math.round(Math.random() * 60 - 30), r1 = r0 + Math.round(Math.random() * 240 - 120);
    return `<img src="${faceURL(c)}" alt="" style="left:${(i / codes.length) * 100 + Math.random() * 4}%;animation-duration:${dur}s;animation-delay:-${Math.random() * dur}s;--r0:${r0}deg;--r1:${r1}deg">`;
  }).join('');
  goView(new URLSearchParams(location.search).get('room') ? 'online' : 'home');
}

function myName() { return S.profile.name || '我'; }
function gatherOpts() {
  return {
    variant: S.variant, hands: +$('#optHands').value, difficulty: $('#optDiff').value,
    minFan: +$('#optMinFan').value, gbMinFan: +$('#optGbMin').value, fun: { ...S.fun },
    botTrait: $('#optTrait').value, spectatorHands: $('#optSpectHands').checked, spectatorDelay: +$('#optSpectDelay').value,
  };
}

function show(id) {
  for (const s of ['#lobby', '#waiting', '#game']) $(s).classList.toggle('hidden', s !== id);
  if (id === '#lobby') goView('home');
  if (id === '#game') {
    setTimeout(() => scene.resize(), 30);
    if (innerHeight > innerWidth * 1.2) toast('📱 手機橫放玩起來更舒服', 3500);
  }
}

// ================= 傳輸 =================
function startSolo(watch = false, override = null) {
  closeNet();
  S.mode = 'local';
  S.spectator = watch;
  S.watchBots = watch;
  S.daily = override?.daily || null;
  S.campaign = override?.campaign || null;
  const opts = { ...gatherOpts(), ...(override || {}) };
  S.room = new Room({ code: 'SOLO', opts, send: (id, m) => setTimeout(() => onMsg(m), 0), botDelay: +$('#optSpeed').value });
  if (watch) {
    for (let i = 0; i < 4; i++) S.room.addBot(['easy', 'normal', 'hard', opts.difficulty][i]);
    S.room.addSpectator('me', myName(), S.profile.avatar);
  } else {
    S.room.addHuman('me', myName(), S.profile.avatar);
    for (let i = 0; i < 3; i++) S.room.addBot(opts.difficulty);
  }
  S.room.start();
  clearChat();
  if (S.daily) sysChat(`📅 每日牌局 ${S.daily}：${VARIANTS[opts.variant].name}，今天每個人的牌牆都一樣。`);
  else sysChat(watch ? `看電腦對打：${VARIANTS[opts.variant].name}。四家手牌全部攤開，下方可切換跟隨哪一家。` : `單機開始：${VARIANTS[opts.variant].name}。點牌兩下出牌，點頭像可以丟東西。`);
}

function closeNet() {
  if (S.ws) { S.ws.onclose = null; S.ws.close(); S.ws = null; }
  if (S.p2p) { S.p2p.close(); S.p2p = null; }
  store.set('mj.p2pRoom', null);
}

async function p2pCreate() {
  closeNet();
  if (S.room) { S.room.destroy(); S.room = null; }
  toast('開房中…');
  try {
    S.mode = 'p2p';
    S.p2p = await hostRoom({ token: S.token, name: myName(), avatar: S.profile.avatar, opts: gatherOpts(), onMsg, onError: e => toast('連線錯誤：' + (e.type || e.message)) });
  } catch (e) { S.mode = null; toast(e.message); }
}

async function p2pJoin(code, quiet, spectate = false) {
  closeNet();
  if (S.room) { S.room.destroy(); S.room = null; }
  if (!quiet) toast('連線中…');
  try {
    S.mode = 'p2p';
    S.p2p = await joinRoom({
      code, token: S.token, name: myName(), avatar: S.profile.avatar, spectate, onMsg,
      onError: e => { toast(e.message || String(e.type)); if (!S.view) { S.mode = null; store.set('mj.p2pRoom', null); } },
      onClose: () => { if (S.mode === 'p2p') { toast('和房主的連線斷了', 4000); } },
    });
    store.set('mj.p2pRoom', code);
  } catch (e) { S.mode = null; toast('連線失敗：' + (e.message || e.type)); }
}

let netQueue = [];
function netSend(m, quiet) {
  if (S.mode === 'local' && m.t !== 'create' && m.t !== 'join' && m.t !== 'list') { S.room.handle('me', m); return; }
  if (location.protocol === 'file:') { if (!quiet) toast('沒有伺服器，無法連線'); return; }
  if (m.t === 'create' || m.t === 'join') { if (S.room) { S.room.destroy(); S.room = null; } S.mode = 'net'; }
  if (!S.ws || S.ws.readyState > 1) {
    netQueue.push(m);
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    S.ws = ws;
    ws.onopen = () => { ws.send(JSON.stringify({ t: 'hello', token: S.token })); netQueue.forEach(x => ws.send(JSON.stringify(x))); netQueue = []; };
    ws.onmessage = e => onMsg(JSON.parse(e.data));
    ws.onclose = () => { if (S.mode === 'net') { toast('連線中斷，重新連線…'); setTimeout(() => { if (S.mode === 'net') netSend({ t: 'list' }, true); }, 1500); } };
    ws.onerror = () => { if (!quiet) toast('連不上伺服器'); };
    return;
  }
  if (S.ws.readyState === 0) netQueue.push(m); else S.ws.send(JSON.stringify(m));
}
function send(m) { if (S.mode === 'local') S.room.handle('me', m); else if (S.mode === 'p2p') S.p2p?.send(m); else netSend(m); }
// ---- 牌效率檢討：打牌當下評分 ----
function reviewDiscard(a) {
  const v = S.view;
  if (!v || v.spectator || v.phase !== 'turn' || v.turn !== v.seat) return;
  const P = v.seats[v.seat];
  const type = a.type;
  const legal = (v.actions || []).filter(x => x.type === type);
  if (legal.length <= 1) return; // 立直後只能摸打，不評
  try {
    const base = buildRules(v.variant, { minFan: v.minFan });
    const rules = { ...base, wildCodes: v.wildCodes || [] };
    const codes = legal.map(x => P.hand.find(t => t.id === x.id)?.c).filter(Boolean);
    const pick = P.hand.find(t => t.id === a.id)?.c;
    const list = evaluateDiscards(P.hand, P.melds.length, rules, visibleCount(v), codes);
    if (!pick || !list.length) return;
    const g = grade(pick, list);
    (S.review[v.handNo] ||= []).push({ hand: P.hand.map(t => t.c), melds: P.melds.map(m => m.tiles.map(t => t.c)), pick, best: g.best, mine: g.mine, ratio: g.ratio, verdict: g.verdict, alts: list.slice(0, 4) });
    if (g.verdict === 'miss' && store.get('mj.liveTips', true) && !S.daily) {
      const why = g.mine.sh > g.best.sh ? `會退一步（打完還差 ${g.mine.sh} 步聽牌）` : `進張 ${g.mine.uke} 張，打 ${tileImg(g.best.c, false, 'sm')} 有 ${g.best.uke} 張`;
      setTimeout(() => toast(`💡 剛才打 ${tileImg(pick, false, 'sm')} ${why}`, 3800), 300);
    }
  } catch (e) { console.warn('review', e); }
}

function reviewHTML(handNo) {
  const list = S.review[handNo] || [];
  if (!list.length) return '<p>這局沒有可以檢討的打牌（例如立直後只能摸打）。</p>';
  const avg = list.reduce((x, r) => x + r.ratio, 0) / list.length;
  const cnt = k => list.filter(r => r.verdict === k).length;
  let h = `<h2>📋 牌效率檢討　<small>第 ${handNo} 局</small></h2>
    <p>牌效率分數：<b>${Math.round(avg * 100)}</b> 分　${Object.keys(VERDICT).map(k => `${VERDICT[k].icon}${VERDICT[k].name} ${cnt(k)}`).join('　')}</p>
    <p class="note">只看牌效率（向聽數、看得到的牌算進去後的進張），不考慮役、番、台數和防守，所以「失誤」有時是故意做大牌或打安全牌。</p>
    <p class="note">點任一列可以看詳細：每種打法等哪些牌。</p>
    <table class="deltas dtable rv"><tr><th>#</th><th>當時手牌</th><th>你打</th><th>建議</th><th>評語</th></tr>`;
  list.forEach((r, i) => {
    const shTxt = x => (x.sh === 0 ? '聽牌' : `${x.sh} 向聽`);
    const det = (r.alts || []).concat(r.alts?.some(a => a.c === r.pick) ? [] : [r.mine]).map(a => `<div class="rv-alt ${a.c === r.pick ? 'mine' : ''} ${a.c === r.best.c ? 'best' : ''}">打 ${tileImg(a.c, false, 'sm')} → ${shTxt(a)}，進張 ${a.uke} 張：${a.accept.map(c => tileImg(c, false, 'sm')).join('') || '—'}${a.c === r.pick ? '　<b>← 你</b>' : a.c === r.best.c ? '　<b>← 建議</b>' : ''}</div>`).join('');
    h += `<tr class="rv-row ${r.verdict === 'miss' ? 'miss' : ''}" data-i="${i}"><td>${i + 1}</td><td class="rv-hand">${r.hand.map(c => tileImg(c, false, 'sm')).join('')}${r.melds.length ? `<small>　副露 ${r.melds.length} 組</small>` : ''}</td>
      <td>${tileImg(r.pick)}<br><small>${shTxt(r.mine)}・${r.mine.uke} 張</small></td>
      <td>${r.verdict === 'best' ? '—' : `${tileImg(r.best.c)}<br><small>${shTxt(r.best)}・${r.best.uke} 張</small>`}</td>
      <td>${VERDICT[r.verdict].icon} ${VERDICT[r.verdict].name} <small>▾</small></td></tr>
      <tr class="rv-detail hidden" data-d="${i}"><td colspan="5">${det}</td></tr>`;
  });
  return h + '</table>';
}

function openReview(handNo, backLabel, back) {
  openModal(reviewHTML(handNo) + `<p><button class="primary" id="btnRvBack">${backLabel}</button></p>`);
  $('#btnRvBack').onclick = back;
  document.querySelectorAll('.rv-row').forEach(tr => { tr.onclick = () => document.querySelector(`.rv-detail[data-d="${tr.dataset.i}"]`).classList.toggle('hidden'); });
}

function act(a) {
  if (a.type === 'discard' || a.type === 'riichi') reviewDiscard(a); S.selected = null; S.riichiMode = false; S.skillMode = null; S.multiSel.clear(); scene.selected = null; scene.multiSel.clear(); scene.hintId = null; send({ t: 'act', action: a }); }

// ================= 收訊息 =================
function onMsg(m) {
  switch (m.t) {
    case 'rooms': renderRoomList(m.list); break;
    case 'joined': S.mode = S.mode || 'net'; S.mySeat = m.seat; S.spectator = !!m.spectator; S.watchBots = false; if (m.spectator) toast(m.room.started ? '👀 以觀戰身分加入' : '👀 觀戰中，等房主開始'); S.lobby = m.room; renderWaiting(); if (!m.room.started) show('#waiting'); break;
    case 'lobby': S.lobby = m.room; if (!m.room.started && (S.mode === 'net' || S.mode === 'p2p') && $('#game').classList.contains('hidden')) { renderWaiting(); show('#waiting'); } else renderWaiting(); break;
    case 'state': onState(m); break;
    case 'chat': addChat(m); break;
    case 'emote': flyEmote(m.seat, m.target, m.emoji); break;
    case 'hint': scene.hintId = m.id; rerender(); if (m.id == null) toast('現在沒有建議'); break;
    case 'error': toast(m.msg); break;
    case 'gameOver': showGameOver(m.final); break;
    case 'replay':
      if (!m.part) RP.buf = [];
      RP.buf.push(...m.frames);
      if ((m.part || 0) >= (m.total || 1) - 1) { const f = RP.buf; RP.buf = []; startReplay(f); }
      break;
    case 'left': show('#lobby'); break;
  }
}

function renderRoomList(list) {
  $('#roomList').innerHTML = list.length ? '公開房間：' + list.map(r => `<button data-c="${r.code}" data-w="${r.started ? 1 : ''}">${r.started ? '👀 ' : ''}${r.code}・${esc(VARIANTS[r.variant]?.name || '')}・${r.started ? `對局中${r.watchers ? `・${r.watchers}人觀戰` : ''}` : `${r.players}/4`}・${esc(r.host || '')}</button>`).join('') : '';
  $('#roomList').onclick = e => { const b = e.target.closest('button'); const c = b?.dataset.c; if (c) { $('#codeInput').value = c; (b.dataset.w ? $('#btnSpectate') : $('#btnJoin')).click(); } };
}

function renderWaiting() {
  const R = S.lobby; if (!R) return;
  $('#roomCode').innerHTML = `<span class="room-code-tiles">${[...R.code].map(ch => `<span>${ch}</span>`).join('')}</span>`;
  $('#shareLink').value = `${location.origin}${location.pathname}?room=${R.code}`;
  const v = VARIANTS[R.opts.variant];
  const funs = Object.keys(R.opts.fun || {}).filter(k => R.opts.fun[k]).map(k => FUN_MODES[k].name).join('、') || '無';
  $('#waitRule').textContent = `規則：${v.name}｜長度 ${R.opts.hands} 莊｜趣味：${funs}`;
  const isHost = R.host === S.token;
  $('#seatList').innerHTML = R.seats.map((s, i) => s
    ? `<div class="seat"><span class="av">${s.avatar}</span><div><b>${esc(s.name)}</b><small>${s.bot ? '電腦・' + ({ easy: '新手', normal: '普通', hard: '高手' }[s.difficulty] || '') + (TRAITS[s.trait] ? `・${TRAITS[s.trait].icon}${TRAITS[s.trait].name}` : '') : i === S.mySeat ? '你' : '玩家'}</small></div>${isHost && s.bot ? `<button data-rm="${i}">移除</button>` : ''}</div>`
    : `<div class="seat empty"><span class="av">🪑</span><div><b>空位</b><small>等人加入，或開始時補電腦</small></div></div>`).join('');
  $('#seatList').onclick = e => { const i = e.target.dataset.rm; if (i != null) send({ t: 'removeSeat', seat: +i }); };
  $('#spectList').textContent = R.spectators?.length ? `👀 觀眾：${R.spectators.map(x => x.avatar + x.name).join('、')}` : '';
  if (S.spectator) $('#waitRule').textContent += '｜你是觀眾';
  $('#btnAddBot').classList.toggle('hidden', !isHost);
  $('#btnStart').classList.toggle('hidden', !isHost);
}

// ================= 遊戲畫面 =================
const scene = new TableScene($('#c3d'), {
  onTileClick: id => onTileClick(id),
  onEmptyClick: () => { if (S.selected != null) { S.selected = null; scene.selected = null; rerender(); } },
});

function onState(m) {
  if (!S.mode) S.mode = 'net';
  S.spectator = !!m.view.spectator;
  if ($('#game').classList.contains('hidden')) { show('#game'); }
  if (!RP.frames) $('#modal').classList.add('hidden');
  const prev = S.view;
  S.view = m.view;
  S.deadline = m.timeLeft ? Date.now() + m.timeLeft : 0;
  if (m.view.phase !== 'turn' || m.view.turn !== m.view.seat) { S.selected = null; S.riichiMode = false; S.skillMode = null; scene.selected = null; scene.hintId = null; }
  if (m.view.phase !== 'exchange') { S.multiSel.clear(); scene.multiSel.clear(); }
  if (RP.frames) return; // 回放中：先存著，結束回放再畫
  handleEvents(m.events || [], m.view, prev);
  rerender();
}

function rerender() {
  const v = S.view; if (!v) return;
  const acts = v.actions || [];
  const disabled = new Set();
  const myTurn = v.phase === 'turn' && v.turn === v.seat;
  if (myTurn) {
    const allowed = new Set(acts.filter(a => (S.riichiMode ? a.type === 'riichi' : a.type === 'discard')).map(a => a.id));
    if (S.skillMode === 'swap') v.seats[v.seat].hand.forEach(t => allowed.add(t.id));
    for (const t of v.seats[v.seat].hand) if (!allowed.has(t.id)) disabled.add(t.id);
  } else if (v.phase !== 'exchange') for (const t of v.seats[v.seat].hand) disabled.add(t.id);
  scene.update(v, { disabled: myTurn || v.phase === 'exchange' ? disabled : new Set() });
  renderInfo(v); renderPlates(v); renderActions(v); renderSkills(v); renderCoach(v); renderSpecial(v);
  renderSpect(v);
  renderGoals(v);
}

function renderGoals(v) {
  const el = $('#goalBar');
  const stg = S.campaign && !v.spectator && stageById(S.campaign);
  if (!stg || !S.track) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const goals = [stg.st.clear, ...stg.st.stars];
  el.innerHTML = `<b>🎯 ${esc(stg.st.name)}</b><br>` + goals.map((g, i) => {
    const d = goalDone(g, S.track, false);
    return `<span class="${d === true ? 'ok' : d === false && (g.t === 'noDeal') ? 'bad' : ''}">${i === 0 ? '過關' : '★'} ${goalText(g)}${d === true ? ' ✔' : ''}</span>`;
  }).join('<br>');
}

function renderSpect(v) {
  $('#hud').classList.toggle('spectating', !!v.spectator);
  const bar = $('#spectBar');
  bar.classList.toggle('hidden', !v.spectator);
  if (!v.spectator) return;
  const who = [0, 1, 2, 3].map(s => `<button data-f="${s}" class="${s === v.seat ? 'on' : ''}">${v.names[s]?.avatar || ''} ${esc(v.names[s]?.name || '')}</button>`).join('');
  bar.innerHTML = `<span>👀 ${S.watchBots ? '看電腦對打' : '觀戰中'}${v.spectatorHands ? '（手牌全開）' : '（看不到手牌）'}${v.spectatorDelay ? `・延遲 ${v.spectatorDelay} 秒` : ''}${v.spectatorCount > 1 ? `・${v.spectatorCount} 人在看` : ''}｜跟隨：</span>${who}<button data-f="quit">離開</button>`;
  bar.onclick = e => {
    const f = e.target.closest('button')?.dataset.f; if (f == null) return;
    if (f === 'quit') { quit(); return; }
    send({ t: 'follow', seat: +f });
  };
}

function onTileClick(id) {
  const v = S.view; if (!v || v.spectator) return;
  const acts = v.actions || [];
  if (v.phase === 'exchange' && acts.some(a => a.type === 'exchange')) {
    const t = v.seats[v.seat].hand.find(x => x.id === id);
    if (S.multiSel.has(id)) S.multiSel.delete(id);
    else {
      const suit = [...S.multiSel].map(i => v.seats[v.seat].hand.find(x => x.id === i)?.c[0])[0];
      if (suit && suit !== t.c[0]) { toast('換三張要同一種花色'); return; }
      if (S.multiSel.size >= 3) return;
      S.multiSel.add(id);
    }
    scene.multiSel = new Set(S.multiSel);
    rerender();
    return;
  }
  if (S.skillMode === 'swap') { act({ type: 'skill', skill: 'swap', id }); return; }
  const type = S.riichiMode ? 'riichi' : 'discard';
  const a = acts.find(x => x.type === type && x.id === id);
  if (!a) { if (v.phase === 'turn' && v.turn === v.seat) toast(S.riichiMode ? '打這張不會聽牌' : '這張現在不能打'); return; }
  if (S.selected === id || store.get('mj.oneClick', false)) { act({ type, id }); return; }
  S.selected = id; scene.selected = id;
  rerender();
}

function renderInfo(v) {
  const ev = v.event ? WHEEL_EVENTS.find(e => e.key === v.event) : null;
  const rw = WIND_CN[v.roundWind];
  let html = `<b>${esc(v.variantName)}</b>｜${rw}風圈 第${v.handNo}局｜莊：${esc(v.names[v.dealer]?.name || '')}${v.renchan ? `（連${v.renchan}）` : ''}`;
  if (v.gold) html += `｜金 ${tileImg(v.gold.c, false, 'sm')}`;
  if (v.wildCodes?.length && !v.gold) html += `｜百搭 ${v.wildCodes.map(c => tileImg(c, false, 'sm')).join('')}`;
  if (v.dora?.length) html += `｜寶牌指示 ${v.dora.map(t => tileImg(t.c, t.red, 'sm')).join('')}`;
  if (v.riichiPot) html += `｜供託 ${v.riichiPot}`;
  if (ev) html += `<br><span class="ev" style="background:${ev.color}">🎡 ${esc(ev.name)}</span> ${esc(ev.desc)}`;
  $('#info').innerHTML = html;
}

function renderPlates(v) {
  const el = $('#plates');
  if (el.children.length !== 4) el.innerHTML = [0, 1, 2, 3].map(r => `<div class="plate" data-r="${r}"></div>`).join('');
  for (let s = 0; s < 4; s++) {
    const r = (s - v.seat + 4) % 4;
    const P = v.seats[s], n = v.names[s] || {};
    const chips = [];
    chips.push(`<span class="chip w">${WIND_CN[['z1', 'z2', 'z3', 'z4'][(s - v.dealer + 4) % 4]]}</span>`);
    if (s === v.dealer) chips.push(`<span class="chip d">莊${v.renchan ? '+' + v.renchan : ''}</span>`);
    if (P.riichi) chips.push(`<span class="chip r">立直</span>`);
    if (P.que) chips.push(`<span class="chip q">缺${SUIT_CN[P.que]}</span>`);
    if (P.done) chips.push(`<span class="chip h">胡了</span>`);
    const sk = typeof P.skills === 'number' ? P.skills : P.skills.length;
    if (v.fun?.skills) chips.push(`<span class="chip">🃏${sk}</span>`);
    if (P.flowers.length) chips.push(`<span class="chip">🌸${P.flowers.length}</span>`);
    if (n.bot) chips.push(`<span class="chip" title="${esc(TRAITS[n.trait]?.desc || '')}">${TRAITS[n.trait] ? TRAITS[n.trait].icon + TRAITS[n.trait].name : 'AI'}</span>`);
    if (n.connected === false) chips.push(`<span class="chip off">斷線</span>`);
    const p = el.querySelector(`[data-r="${r}"]`);
    p.dataset.seat = s;
    const turn = (v.phase === 'turn' || v.phase === 'lucky') && v.turn === s;
    p.classList.toggle('turn', turn);
    const timer = s === v.seat && S.deadline && (v.actions || []).length ? `<div class="timer" id="myTimer"></div>` : '';
    const bubble = p.querySelector('.bubble');
    p.innerHTML = `<div class="av">${n.avatar || '🙂'}${timer}</div><div><div class="nm">${esc(n.name || '')}</div><div class="pt">${v.points[s].toLocaleString()}</div><div class="chips">${chips.join('')}</div></div>`;
    if (bubble) p.appendChild(bubble);
    p.onclick = e => { e.stopPropagation(); if (v.spectator) send({ t: 'follow', seat: s }); else if (s !== v.seat) openEmoteMenu(s, p); };
  }
}

function btn(label, cls, fn) { const b = document.createElement('button'); b.innerHTML = label; b.className = cls; b.onclick = fn; return b; }

function renderActions(v) {
  const bar = $('#actionbar'); bar.innerHTML = '';
  const acts = v.actions || [];
  const tip = $('#tip');
  tip.textContent = '';
  const has = t => acts.find(a => a.type === t);
  if (v.phase === 'claim' || v.phase === 'qiangjin') {
    const t = v.claimTile || v.gold;
    if (acts.length && t) tip.innerHTML = `${v.phase === 'qiangjin' ? '開金了！可以搶金：' : '別人打出'} ${tileImg(t.c, t.red)}`;
    for (const a of acts) {
      if (a.type === 'ron') bar.append(btn(`胡！<small> ${esc(a.label || '')}</small>`, 'act-ron', () => act(a)));
      if (a.type === 'qiangjin') bar.append(btn('搶金！', 'act-ron', () => act(a)));
      if (a.type === 'pon') bar.append(btn('碰', 'act-pon', () => act(a)));
      if (a.type === 'kan') bar.append(btn('槓', 'act-kan', () => act(a)));
      if (a.type === 'chi') {
        const hand = v.seats[v.seat].hand;
        const imgs = a.ids.map(id => hand.find(x => x.id === id)).map(x => tileImg(x.c, x.red)).join('');
        bar.append(btn(`吃 ${imgs}`, 'act-chi', () => act(a)));
      }
      if (a.type === 'pass') bar.append(btn('過', 'act-pass', () => act(a)));
    }
    return;
  }
  if (v.phase === 'exchange' && has('exchange')) {
    tip.textContent = `換三張：選 3 張同花色的牌（已選 ${S.multiSel.size}）`;
    const b = btn('確定交換', 'act-pon', () => act({ type: 'exchange', ids: [...S.multiSel] }));
    b.disabled = S.multiSel.size !== 3;
    bar.append(b);
    bar.append(btn('幫我選', 'act-pass', () => autoExchange(v)));
    return;
  }
  if (v.phase === 'exchange') { tip.textContent = '等其他人選牌…'; return; }
  if (v.phase === 'dingque' && acts.length) {
    tip.textContent = '定缺：選一門這局不要的花色（要先打光）';
    const n = { m: 0, p: 0, s: 0 };
    v.seats[v.seat].hand.forEach(t => n[t.c[0]]++);
    const best = Object.keys(n).sort((a, b) => n[a] - n[b])[0];
    for (const a of acts) bar.append(btn(`缺${SUIT_CN[a.suit]}（${n[a.suit]}張）${a.suit === best ? '⭐' : ''}`, 'act-chi', () => act(a)));
    return;
  }
  if (v.phase === 'dingque') { tip.textContent = '等其他人定缺…'; return; }
  if (v.phase === 'end') return;
  if (v.phase === 'turn' && v.turn === v.seat) {
    const ts = has('tsumo');
    if (ts) bar.append(btn(`${ts.sanjin ? '三金倒！' : '自摸！'}<small> ${esc(ts.label || '')}</small>`, 'act-ron', () => act(ts)));
    for (const a of acts.filter(a => a.type === 'ankan')) bar.append(btn(`暗槓 ${tileImg(a.code)}`, 'act-kan', () => act(a)));
    for (const a of acts.filter(a => a.type === 'kakan')) { const t = v.seats[v.seat].hand.find(x => x.id === a.id); bar.append(btn(`加槓 ${tileImg(t.c)}`, 'act-kan', () => act(a))); }
    if (has('riichi')) bar.append(btn(S.riichiMode ? '取消立直' : '立直', 'act-riichi', () => { S.riichiMode = !S.riichiMode; S.selected = null; scene.selected = null; rerender(); }));
    if (S.riichiMode) tip.textContent = '選一張打出並立直（亮的牌才會聽）';
    else if (S.skillMode === 'swap') tip.textContent = '乾坤挪移：點一張要換掉的手牌';
    else if (S.selected != null) tip.textContent = '再點一次打出這張';
    else tip.textContent = v.seats[v.seat].riichi ? '立直中：只能摸打' : '輪到你了：點牌選擇，再點一次打出';
  }
}

function autoExchange(v) {
  const hand = v.seats[v.seat].hand;
  const by = { m: [], p: [], s: [] };
  hand.forEach(t => by[t.c[0]].push(t));
  const suit = Object.keys(by).filter(k => by[k].length >= 3).sort((a, b) => by[a].length - by[b].length)[0];
  S.multiSel = new Set(by[suit].slice(0, 3).map(t => t.id));
  scene.multiSel = new Set(S.multiSel);
  rerender();
}

function renderSkills(v) {
  const bar = $('#skillbar'); bar.innerHTML = '';
  const P = v.seats[v.seat];
  if (!v.fun?.skills || !Array.isArray(P.skills)) return;
  const usable = new Set((v.actions || []).filter(a => a.type === 'skill').map(a => a.skill));
  P.skills.forEach(k => {
    const sk = SKILLS[k];
    const b = btn(`${sk.icon} <b>${sk.name}</b><br><small>${sk.desc}</small>`, 'skill', () => {
      if (k === 'swap') { S.skillMode = S.skillMode === 'swap' ? null : 'swap'; rerender(); return; }
      act({ type: 'skill', skill: k });
    });
    b.disabled = !usable.has(k);
    bar.append(b);
  });
  if (P.luckyNext) bar.append(btn('🧧 招財符生效中', 'skill', () => {}));
  if (P.stealthNext) bar.append(btn('🫥 下一張隱身', 'skill', () => {}));
}

function visibleCount(v) {
  const cnt = new Array(34).fill(0);
  const add = t => { if (t.c) { const i = idx(t.c); if (i >= 0) cnt[i]++; } };
  v.seats.forEach(P => { P.discards.forEach(add); P.melds.forEach(m => m.tiles.forEach(add)); });
  v.seats[v.seat].hand.forEach(add);
  (v.dora || []).forEach(add);
  if (v.gold) add(v.gold);
  return cnt;
}

function renderCoach(v) {
  const el = $('#coach');
  if (!v.coach || v.phase === 'end') { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const c = v.coach;
  let html = '';
  if (c.shanten < 0) html = '<b>可以胡了！</b>';
  else if (c.shanten === 0 && c.waits.length) {
    const vis = visibleCount(v);
    html = `<b>聽牌！</b>等：${c.waits.map(w => `<span class="w">${tileImg(w, false, 'sm')}${Math.max(0, 4 - vis[idx(w)])}張</span>`).join('')}`;
  } else html = `<b>${c.shanten === 0 ? '聽牌（打一張就聽）' : `向聽：${c.shanten}`}</b>　${c.shanten === 0 ? '' : `還差 ${c.shanten} 步聽牌`}`;
  el.innerHTML = html + (v.phase === 'turn' && v.turn === v.seat ? '<br><button id="btnHint">💡 提示打哪張</button>' : '');
  const b = $('#btnHint'); if (b) b.onclick = () => send({ t: 'hint' });
}

function renderSpecial(v) {
  const el = $('#special'); el.innerHTML = '';
  const P = v.seats[v.seat];
  if (v.lucky) {
    const box = document.createElement('div'); box.className = 'box';
    box.innerHTML = '🧧 招財符：挑一張<br>';
    v.lucky.forEach(t => box.append(btn(tileImg(t.c, t.red), '', () => act({ type: 'pick', id: t.id }))));
    el.append(box);
  }
  if (P.peek) el.insertAdjacentHTML('beforeend', `<div class="box">👁️ 牌牆接下來：${P.peek.map(c => tileImg(c)).join('')}</div>`);
  if (P.mind) el.insertAdjacentHTML('beforeend', `<div class="box">🧠 ${esc(v.names[P.mind.seat]?.name)} 手上有：${P.mind.codes.map(c => tileImg(c)).join('')}</div>`);
}

// ================= 事件特效 =================
function plateEl(seat) { const v = S.view; return document.querySelector(`.plate[data-r="${(seat - v.seat + 4) % 4}"]`); }
function callFx(seat, text) {
  const p = plateEl(seat); if (!p) return;
  const r = p.getBoundingClientRect();
  const d = document.createElement('div');
  d.className = 'callfx'; d.textContent = text;
  const rel = (seat - S.view.seat + 4) % 4;
  const pos = scene.seatScreen(rel);
  d.style.left = (rel === 0 ? innerWidth / 2 - 60 : pos.x - 60) + 'px';
  d.style.top = (rel === 0 ? innerHeight - 300 : pos.y - 40) + 'px';
  document.body.append(d);
  setTimeout(() => d.remove(), 1200);
}
function banner(text) { const b = $('#banner'); b.innerHTML = text; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }

function handleEvents(events, v, prev) {
  for (const e of events) {
    const me = e.seat === v.seat;
    const nm = s => v.names[s]?.name || '';
    switch (e.type) {
      case 'handStart':
        S.resultShownFor = 0;
        if (e.handNo === 1 || !S.gameKey) {
          S.gameKey = `${Date.now()}`; S.review = {}; S.gameWins = 0; S.lvAtStart = playerLevel();
          S.track = { wins: 0, tsumo: 0, dealIns: 0, items: new Set(), maxWin: 0, place: 4, points: 0 };
          const stg = S.campaign && stageById(S.campaign);
          if (stg?.st.boss) {
            setTimeout(() => { banner('⚔️ BOSS 戰'); scene.bump(0.5); sfx('riichi'); }, 300);
            setTimeout(() => addChat({ seat: v.seat === 0 ? 1 : 0, name: stg.st.bots[0].name, avatar: stg.st.bots[0].avatar, text: stg.st.bots[0].intro }), 1600);
          }
        }
        banner(`第 ${e.handNo} 局`);
        if (e.event) setTimeout(() => spinWheel(e.event), 900);
        break;
      case 'draw': if (me) sfx('draw'); break;
      case 'discard': sfx('discard'); if (e.riichi) { say('立直'); callFx(e.seat, '立直'); sfx('riichi'); } else if (store.get('mj.announce', false)) say(tileName(e.tile.c)); break;
      case 'call': sfx('call'); say(CALL_CN[e.call]); callFx(e.seat, CALL_CN[e.call]); scene.bump(0.25); break;
      case 'flower': if (me) toast(`補花 ${tileImg(e.tile.c, false, 'sm')}`); break;
      case 'gold': banner('開金！'); toast(`這局的金是 ${tileImg(e.tile.c)}（可當任何牌）`, 4000); break;
      case 'skill': sfx('skill'); toast(`${esc(nm(e.seat))} 使用了 ${SKILLS[e.skill].icon}${SKILLS[e.skill].name}`); break;
      case 'riichi': break;
      case 'skillGain': toast(`${esc(nm(e.seat))} 槓牌獲得一張技能卡 🃏`); break;
      case 'kanPay': toast(`${esc(nm(e.seat))} ${e.kind}！收 ${e.deltas[e.seat]}`); break;
      case 'exchangeDone': toast(`換三張：${['', '給下家', '給對家', '給上家'][e.dir]}`); break;
      case 'queDone': toast('定缺：' + e.ques.map((q, s) => `${esc(nm(s))}缺${SUIT_CN[q]}`).join('、')); break;
      case 'lucky': if (me) toast('🧧 招財符：挑一張想要的牌'); break;
      case 'win': {
        const self = e.results.some(r => r.seat === v.seat);
        const lost = e.from === v.seat;
        for (const r of e.results) callFx(r.seat, r.tsumo ? '自摸' : '胡');
        say(e.tsumo ? '自摸' : '胡了');
        sfx(lost ? 'lose' : 'win');
        scene.bump(0.6);
        if (self || !lost) scene.confetti(self ? 300 : 120);
        if (v.variant === 'sichuan' && v.phase !== 'end') {
          for (const r of e.results) toast(`${esc(nm(r.seat))} ${r.tsumo ? '自摸' : '胡'}了（${esc(r.label)}），血戰繼續！`, 3500);
        }
        break;
      }
      case 'exhaust': banner('流局'); break;
      case 'handEnd': {
        setTimeout(() => showResult(v), 1600);
        const key = `${S.gameKey}-${v.handNo}`;
        if (!v.spectator && !S.recorded.has(key)) {
          S.recorded.add(key);
          achToast(recordHand({ variant: v.variant, seat: v.seat, results: e.results, deltas: e.deltas, draw: e.draw, gameKey: S.gameKey }));
          const mine = e.results.filter(r => r.seat === v.seat);
          if (S.track) {
            S.track.wins += mine.length;
            S.track.tsumo += mine.filter(r => r.tsumo).length;
            S.track.dealIns += e.results.filter(r => !r.tsumo && r.from === v.seat).length;
            for (const r of mine) for (const [n] of r.items) S.track.items.add(String(n).replace(/×\d+$/, ''));
            if (e.deltas[v.seat] > S.track.maxWin && mine.length) S.track.maxWin = e.deltas[v.seat];
          }
          if (mine.length) questEvent('win', mine.length);
          const ts = mine.filter(r => r.tsumo).length; if (ts) questEvent('tsumo', ts);
          if (mine.some(r => r.items.some(([n]) => /清一色|混一色/.test(n)))) questEvent('flush');
          const mineWins = mine.length;
          S.gameWins = (S.gameWins || 0) + mineWins;
          if (mineWins) addCoins(10 * mineWins, `win:${S.gameKey}:${v.handNo}`);
          const rv = S.review[v.handNo] || [];
          if (rv.length && rv.reduce((x, r) => x + r.ratio, 0) / rv.length >= 0.8 && rv.length >= 4) questEvent('eff80');
          if (rv.length) recordEfficiency(rv.reduce((x, r) => x + r.ratio, 0), rv.length);
        }
        break;
      }
    }
  }
}

function spinWheel(key) {
  const W = $('#wheel'), cv = $('#wheelCanvas'), ctx = cv.getContext('2d');
  const evs = WHEEL_EVENTS, n = evs.length, k = evs.findIndex(e => e.key === key);
  W.classList.remove('hidden');
  $('#wheelText').innerHTML = '🎡 命運轉盤';
  const target = Math.PI * 2 * 5 + (Math.PI * 2 - (k + 0.5) * (Math.PI * 2 / n)) - Math.PI / 2;
  const t0 = performance.now(), dur = 2600;
  let lastSeg = -1;
  const draw = rot => {
    ctx.clearRect(0, 0, 420, 420);
    for (let i = 0; i < n; i++) {
      const a0 = rot + i * Math.PI * 2 / n, a1 = a0 + Math.PI * 2 / n;
      ctx.beginPath(); ctx.moveTo(210, 210); ctx.arc(210, 210, 190, a0, a1); ctx.closePath();
      ctx.fillStyle = evs[i].color; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
      ctx.save(); ctx.translate(210, 210); ctx.rotate((a0 + a1) / 2);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 22px "Noto Sans TC",sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillText(evs[i].name, 175, 0); ctx.restore();
    }
    ctx.beginPath(); ctx.arc(210, 210, 34, 0, Math.PI * 2); ctx.fillStyle = '#222'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(210, 6); ctx.lineTo(196, 36); ctx.lineTo(224, 36); ctx.closePath(); ctx.fillStyle = '#ffd740'; ctx.fill();
  };
  const step = now => {
    const k2 = Math.min(1, (now - t0) / dur);
    const e = 1 - Math.pow(1 - k2, 4);
    const rot = target * e;
    draw(rot);
    const seg = Math.floor(((-rot - Math.PI / 2) % (Math.PI * 2) + Math.PI * 4) % (Math.PI * 2) / (Math.PI * 2 / n));
    if (seg !== lastSeg) { lastSeg = seg; sfx('wheel'); }
    if (k2 < 1) requestAnimationFrame(step);
    else {
      const ev = evs[k];
      $('#wheelText').innerHTML = `${esc(ev.name)}<small>${esc(ev.desc)}</small>`;
      sfx('skill');
      setTimeout(() => W.classList.add('hidden'), 1500);
    }
  };
  requestAnimationFrame(step);
}

function handHTML(info, wild) {
  const h = sortTiles(info.hand.filter(t => !info.tile || t.id !== info.tile.id), wild).map(t => tileImg(t.c, t.red)).join('');
  const win = info.tile ? `<span class="gap"></span>${tileImg(info.tile.c, info.tile.red, 'lg')}` : '';
  const melds = info.melds.map(m => m.tiles.map(t => tileImg(t.c || 'x', t.red)).join('')).join('<span class="gap"></span>');
  const fl = info.flowers?.length ? `<span class="gap"></span>${info.flowers.map(t => tileImg(t.c, false, 'sm')).join('')}` : '';
  return `<div class="res-hand">${h}${win}${melds ? '<span class="gap"></span>' + melds : ''}${fl}</div>`;
}

function showResult(v) {
  if (!S.view || S.view.phase !== 'end' || S.resultShownFor === v.handNo) return;
  S.resultShownFor = v.handNo;
  const nm = s => `${v.names[s]?.avatar || ''} ${esc(v.names[s]?.name || '')}`;
  let html = '';
  if (v.results.length) {
    html += `<h2>${v.results.length > 1 ? '多家胡牌！' : '胡牌！'}</h2>`;
    for (const r of v.results) {
      html += `<div class="res-win"><h3>${nm(r.seat)}　${r.tsumo ? '自摸' : `胡 ${nm(r.from)} 打的牌`}</h3>
        ${handHTML(r, v.wildCodes)}
        <div class="items">${r.items.map(([n, x]) => `<div><span>${esc(n)}</span><span>${x ? x + ' ' + esc(v.unitName) : ''}</span></div>`).join('')}</div>
        <div class="total">${esc(r.label)}${r.mult > 1 ? `　🎡×${r.mult}` : ''}</div></div>`;
    }
  } else {
    html += `<h2>流局</h2>`;
    if (v.tenpai) html += `<p>聽牌：${v.tenpai.map((t, s) => (t ? nm(s) : '')).filter(Boolean).join('、') || '沒人聽牌'}</p>`;
  }
  html += `<table class="deltas">${[0, 1, 2, 3].map(s => {
    const d = v.handDeltas[s];
    return `<tr><td>${nm(s)}${s === v.seat ? '（你）' : ''}</td><td class="${d > 0 ? 'pos' : d < 0 ? 'neg' : ''}">${d > 0 ? '+' : ''}${d}</td><td>${v.points[s].toLocaleString()}</td></tr>`;
  }).join('')}</table>`;
  const ready = !(v.actions || []).some(a => a.type === 'next');
  const extra = ` <button class="big" id="btnReplay">🎬 回放這一局</button>${S.review[v.handNo]?.length ? ' <button class="big" id="btnReview">📋 牌效率檢討</button>' : ''}`;
  html += v.over
    ? `<p>比賽結束！</p><button class="primary big" id="btnNext" ${ready ? 'disabled' : ''}>${ready ? '等其他人…' : '看最終排名 ▶'}</button>${extra}`
    : `<button class="primary big" id="btnNext" ${ready ? 'disabled' : ''}>${ready ? '等其他人…' : '下一局 ▶'}</button>${extra}`;
  openModal(html, true);
  const b = $('#btnNext'); if (b) b.onclick = () => { act({ type: 'next' }); b.disabled = true; b.textContent = '等其他人…'; };
  const rb = $('#btnReplay'); if (rb) rb.onclick = () => send({ t: 'replay' });
  const rvb = $('#btnReview');
  if (rvb) rvb.onclick = () => openReview(v.handNo, '← 回結算', () => { S.resultShownFor = 0; showResult(S.view); });
  S.lastHandNo = v.handNo;
}

function achToast(list) {
  list.forEach((a, k) => setTimeout(() => { toast(`🏆 解鎖成就：${a.icon} <b>${esc(a.name)}</b>　${esc(a.desc)}`, 4500); const d = $('#toasts').lastElementChild; if (d) d.classList.add('ach-toast'); sfx('skill'); }, 2200 + k * 900));
}

function showStats() {
  openModal(statsHTML());
  const b = $('#btnResetStats');
  if (b) b.onclick = () => { if (confirm('確定清除這台裝置上的所有戰績和成就？清除後無法復原（建議先匯出備份）。')) { resetStats(); showStats(); } };
  const ex = $('#btnExportStats');
  if (ex) ex.onclick = () => {
    const url = URL.createObjectURL(new Blob([exportStats()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = `雀神戰績-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('已下載戰績備份檔');
  };
  const im = $('#btnImportStats'), file = $('#importFile');
  if (im) im.onclick = () => file.click();
  if (file) file.onchange = async () => {
    const f = file.files[0]; if (!f) return;
    if (f.size > 1_000_000) return toast('檔案太大，不像戰績備份');
    try {
      const text = await f.text();
      if (!confirm('匯入會取代這台裝置目前的戰績和成就，確定嗎？')) return;
      importStats(text);
      toast('匯入完成');
      showStats();
    } catch (e) { toast(e.message); }
  };
}

function showGameOver(final) {
  if (!S.spectator && S.view && !S.recorded.has('game-' + S.gameKey)) {
    S.recorded.add('game-' + S.gameKey);
    achToast(recordGame({ variant: S.view.variant, seat: S.view.seat, final, gameKey: S.gameKey, players: final.filter(f => f.seat !== S.view.seat).map(f => f.name) }));
  }
  const medal = ['🥇', '🥈', '🥉', '🎗️'];
  let campHTML = '';
  if (!S.spectator && S.view && !S.recorded.has('quest-' + S.gameKey)) {
    S.recorded.add('quest-' + S.gameKey);
    const place = final.findIndex(f => f.seat === S.view.seat);
    questEvent('game'); questEvent('rule:' + S.view.variant);
    if (place === 0) questEvent('first');
    if (S.track && S.track.dealIns === 0) questEvent('noDealGame');
    if (S.campaign && S.track) {
      S.track.place = place + 1; S.track.points = final[place].points;
      const res = finishStage(S.campaign, S.track);
      const stg = stageById(S.campaign);
      res.newOnes.forEach((v, k) => { if (v) addCoins(stg.st.boss ? 60 : 30, `star:${S.campaign}:${k}`); });
      const n = res.newOnes.filter(Boolean).length; if (n) questEvent('star', n);
      S.campResult = { id: S.campaign, ...res };
    }
  }
  if (S.campaign && S.campResult?.id === S.campaign) {
    const r = S.campResult, stg = stageById(S.campaign);
    const goals = [stg.st.clear, ...stg.st.stars];
    const [c, k] = S.campaign.split('-').map(Number);
    const nextId = k < 3 ? `${c}-${k + 1}` : stageById(`${c + 1}-1`) ? `${c + 1}-1` : null;
    campHTML = `<div class="camp-result"><b>${r.cleared ? (stg.st.boss ? '🏆 擊敗 BOSS！' : '🎉 過關！') : '😣 沒過關'}　${esc(stg.st.name)}</b>
      <div class="bigstars">${r.got.map(g => `<span>${g ? '⭐' : '☆'}</span>`).join('')}</div>
      <ul class="camp-goals">${goals.map((g, i) => `<li class="${r.got[i] ? 'done' : ''}">${r.got[i] ? '✔' : '✘'} ${goalText(g)}${r.newOnes[i] ? '　<b>新！+🪙</b>' : ''}</li>`).join('')}</ul>
      <p>${r.cleared && nextId ? `<button class="primary" id="campNext">下一關 ▶</button> ` : ''}<button id="campRetry">🔁 再挑戰</button> <button id="campMap">🗺️ 地圖</button></p></div>`;
  }
  // 獎勵：金幣（名次＋胡牌次數）與經驗、升級
  let rewardHTML = '';
  if (!S.spectator && S.view) {
    const place = final.findIndex(f => f.seat === S.view.seat);
    if (!S.rewardShown?.[S.gameKey]) {
      const coins = 50 + [100, 60, 30, 10][place] + (S.gameWins || 0) * 10;
      const got = addCoins(coins, 'game:' + S.gameKey);
      const after = playerLevel(), before = S.lvAtStart || after;
      S.rewardShown = { ...(S.rewardShown || {}), [S.gameKey]: { got, before, after } };
    }
    const r = S.rewardShown[S.gameKey];
    const up = r.after.lv > r.before.lv;
    rewardHTML = `<div class="reward"><div class="rcoins">🪙 +<span id="rwCoins">0</span></div>
      <div class="rxp"><small>經驗 +${Math.max(0, r.after.xp - r.before.xp)}　Lv.${r.after.lv} ${r.after.title}</small><span class="xpbar"><i id="rwXp" style="width:${up ? 0 : Math.round(r.before.cur / r.before.span * 100)}%"></i></span></div>
      ${up ? `<div class="lvup">升級！Lv.${r.after.lv}</div>${r.after.title !== r.before.title ? `<small>新稱號：${r.after.title}</small>` : ''}` : ''}</div>`;
    setTimeout(() => {
      const el = $('#rwCoins'); if (!el) return;
      let n = 0; const target = r.got; const step = Math.max(1, Math.ceil(target / 30));
      const iv = setInterval(() => { n = Math.min(target, n + step); el.textContent = n; if (n >= target) clearInterval(iv); }, 30);
      const xp = $('#rwXp'); if (xp) xp.style.width = Math.min(100, Math.round(r.after.cur / r.after.span * 100)) + '%';
      if (up && !r.celebrated) { r.celebrated = true; jingle('levelup'); scene.confetti(260); }
      else if (target) jingle('coin');
    }, 300);
  }
  let dailyLine = '';
  if (S.daily && !S.spectator && S.view) {
    const place = final.findIndex(f => f.seat === S.view.seat) + 1;
    const pts = final[place - 1].points;
    const dkey = 'daily-' + S.gameKey;
    const rec = S.recorded.has(dkey) ? (S.dailyRec || { best: pts }) : (S.dailyRec = recordDailyGame(S.daily, pts, place, S.view.variant));
    S.recorded.add(dkey);
    S.dailyShare = dailyShareAfterGame(S.daily, S.view.variant, pts, place);
    dailyLine = `<p>📅 每日牌局：這次 ${pts.toLocaleString()} 分，今天最佳 ${rec.best.toLocaleString()} 分。<button id="btnDailyShare">📋 複製成績</button></p>`;
  }
  const html = `<h2>最終排名</h2>${campHTML}${rewardHTML}${dailyLine}<table class="deltas rank">${final.map((f, i) => `<tr><td>${medal[i]}</td><td>${f.avatar} ${esc(f.name)}</td><td>${f.points.toLocaleString()}</td></tr>`).join('')}</table>
    <button class="primary big" id="btnAgain">再來一場</button> <button class="big" id="btnLastReplay">🎬 回放最後一局</button>${S.review[S.lastHandNo]?.length && !S.spectator ? ' <button class="big" id="btnLastReview">📋 最後一局檢討</button>' : ''} <button class="big" id="btnBack">回大廳</button>`;
  openModal(html, false);
  if (!S.spectator && final[0].seat === S.view?.seat) { scene.confetti(400); say('恭喜你拿第一'); }
  $('#btnAgain').onclick = () => { closeModal(); if (S.mode === 'local') startSolo(S.watchBots, S.daily ? dailyGameOpts(S.daily) : S.campaign ? stageOpts(S.campaign) : null); else { show('#waiting'); renderWaiting(); } };
  if ($('#campRetry')) $('#campRetry').onclick = () => { closeModal(); startSolo(false, stageOpts(S.campaign)); };
  if ($('#campMap')) $('#campMap').onclick = () => { quit(); setTimeout(() => $('#btnCampaign').click(), 100); };
  if ($('#campNext')) $('#campNext').onclick = () => {
    const [c, k] = S.campaign.split('-').map(Number);
    const nextId = k < 3 ? `${c}-${k + 1}` : `${c + 1}-1`;
    closeModal(); startSolo(false, stageOpts(nextId));
  };
  const ds = $('#btnDailyShare');
  if (ds) ds.onclick = () => navigator.clipboard?.writeText(S.dailyShare).then(() => toast('已複製')).catch(() => toast('無法複製'));
  $('#btnBack').onclick = () => { closeModal(); quit(); };
  $('#btnLastReplay').onclick = () => { RP.afterGameOver = final; send({ t: 'replay' }); };
  const lr = $('#btnLastReview');
  if (lr) lr.onclick = () => openReview(S.lastHandNo, '← 回最終排名', () => showGameOver(final));
}

// ================= 回放 =================
const RP = { frames: null, i: 0, timer: null, afterGameOver: null, buf: [] };

function startReplay(frames) {
  if (!frames?.length) { toast('這局沒有可以回放的紀錄'); return; }
  RP.frames = frames; RP.i = 0;
  closeModal();
  $('#hud').classList.add('replaying');
  $('#replayBar').classList.remove('hidden');
  $('#rpSlider').max = frames.length - 1;
  showFrame(0);
}

function frameCaption(f) {
  const v = f.view;
  const nm = s => esc(v.names[s]?.name || '');
  const parts = [];
  for (const e of f.events) {
    if (e.type === 'handStart') parts.push(`第 ${v.handNo} 局開始`);
    else if (e.type === 'draw') parts.push(`${nm(e.seat)} 摸牌`);
    else if (e.type === 'discard') parts.push(`${nm(e.seat)} 打出 ${tileImg(e.tile.c, e.tile.red)}`);
    else if (e.type === 'call') parts.push(`${nm(e.seat)} ${CALL_CN[e.call]}`);
    else if (e.type === 'flower') parts.push(`${nm(e.seat)} 補花`);
    else if (e.type === 'riichi') parts.push(`${nm(e.seat)} 立直`);
    else if (e.type === 'skill') parts.push(`${nm(e.seat)} 用了${SKILLS[e.skill].name}`);
    else if (e.type === 'gold') parts.push(`開金 ${tileImg(e.tile.c)}`);
    else if (e.type === 'exchangeDone') parts.push('換三張完成');
    else if (e.type === 'queDone') parts.push('定缺完成');
    else if (e.type === 'win') parts.push(e.results.map(r => `🎉 ${nm(r.seat)} ${r.tsumo ? '自摸' : '胡'}（${esc(r.label)}）`).join('、'));
    else if (e.type === 'exhaust') parts.push('流局');
  }
  return parts.slice(-3).join('　→　');
}

function showFrame(i) {
  RP.i = Math.max(0, Math.min(RP.frames.length - 1, i));
  const f = RP.frames[RP.i];
  const v = { ...f.view, seat: S.view?.seat ?? 0, actions: [] };
  scene.selected = null; scene.hintId = null; scene.multiSel = new Set();
  scene.update(v, { disabled: new Set() });
  renderInfo(v); renderPlates(v);
  $('#replayCap').innerHTML = frameCaption(f) || '　';
  $('#rpSlider').value = RP.i;
  $('#rpPos').textContent = `${RP.i + 1} / ${RP.frames.length}`;
}

function replayPlay(on) {
  clearInterval(RP.timer); RP.timer = null;
  $('#rpPlay').textContent = on ? '⏸ 暫停' : '▶ 播放';
  if (!on) return;
  RP.timer = setInterval(() => {
    if (RP.i >= RP.frames.length - 1) return replayPlay(false);
    showFrame(RP.i + 1);
    const e = RP.frames[RP.i].events;
    if (e.some(x => x.type === 'discard')) sfx('discard');
    if (e.some(x => x.type === 'call')) sfx('call');
    if (e.some(x => x.type === 'win')) sfx('win');
  }, 650);
}

function exitReplay() {
  replayPlay(false);
  RP.frames = null;
  $('#hud').classList.remove('replaying');
  $('#replayBar').classList.add('hidden');
  if (RP.afterGameOver) { const f = RP.afterGameOver; RP.afterGameOver = null; showGameOver(f); return; }
  rerender();
  if (S.view?.phase === 'end') { S.resultShownFor = 0; showResult(S.view); }
}

$('#replayBar').onclick = e => {
  const k = e.target.dataset.rp; if (!k || !RP.frames) return;
  if (k === 'first') showFrame(0);
  if (k === 'prev') { replayPlay(false); showFrame(RP.i - 1); }
  if (k === 'next') { replayPlay(false); showFrame(RP.i + 1); }
  if (k === 'last') showFrame(RP.frames.length - 1);
  if (k === 'play') replayPlay(!RP.timer);
  if (k === 'exit') exitReplay();
};
$('#rpSlider').oninput = e => { replayPlay(false); showFrame(+e.target.value); };
addEventListener('keydown', e => {
  if (!RP.frames || e.target.tagName === 'INPUT' && e.target.type !== 'range') return;
  if (e.key === 'ArrowRight') showFrame(RP.i + 1);
  if (e.key === 'ArrowLeft') showFrame(RP.i - 1);
});

// ================= 聊天與表情 =================
function clearChat() { $('#chatLog').innerHTML = ''; }
function sysChat(text) { $('#chatLog').insertAdjacentHTML('beforeend', `<div class="sys">📢 ${esc(text)}</div>`); }
function addChat(m) {
  const log = $('#chatLog');
  log.insertAdjacentHTML('beforeend', `<div>${m.avatar} <b>${esc(m.name)}</b>：${esc(m.text)}</div>`);
  log.scrollTop = log.scrollHeight;
  if (!S.view || m.seat == null) return;
  const p = plateEl(m.seat); if (!p) return;
  p.querySelector('.bubble')?.remove();
  const b = document.createElement('div'); b.className = 'bubble'; b.textContent = m.text;
  p.append(b);
  setTimeout(() => b.remove(), 3500);
}

function openEmoteMenu(target, plate) {
  const menu = $('#emoteMenu');
  menu.innerHTML = EMOTES.map(e => `<button data-e="${e}">${e}</button>`).join('');
  const r = plate.getBoundingClientRect();
  menu.style.left = Math.min(innerWidth - 300, Math.max(6, r.left)) + 'px';
  menu.style.top = (r.top > innerHeight / 2 ? r.top - 56 : r.bottom + 6) + 'px';
  menu.classList.remove('hidden');
  menu.onclick = e => { const em = e.target.dataset.e; if (em) { send({ t: 'emote', emoji: em, target }); menu.classList.add('hidden'); } };
}
document.addEventListener('click', e => { if (!e.target.closest('#emoteMenu') && !e.target.closest('.plate')) $('#emoteMenu').classList.add('hidden'); });

function flyEmote(from, to, emoji) {
  if (!S.view) return;
  const a = plateEl(from)?.getBoundingClientRect(), b = plateEl(to)?.getBoundingClientRect();
  if (!a || !b) return;
  const d = document.createElement('div');
  d.className = 'flying'; d.textContent = emoji;
  d.style.left = a.left + 20 + 'px'; d.style.top = a.top + 'px';
  document.body.append(d);
  sfx('emote');
  requestAnimationFrame(() => { d.style.transform = `translate(${b.left - a.left}px, ${b.top - a.top}px) rotate(720deg)`; });
  setTimeout(() => {
    d.remove();
    const s = document.createElement('div');
    s.className = 'splat'; s.textContent = emoji;
    s.style.left = b.left + 10 + 'px'; s.style.top = b.top - 10 + 'px';
    document.body.append(s);
    if (to === S.view.seat) scene.bump(0.3);
    setTimeout(() => s.remove(), 1200);
  }, 820);
}

// ================= 視窗與說明 =================
function openModal(html, closable = true) { $('#modalBody').onclick = null; $('#modalBody').innerHTML = html; $('#modalX').classList.toggle('hidden', !closable); $('#modal').classList.remove('hidden'); }
function closeModal() { $('#modal').classList.add('hidden'); }
$('#modalX').onclick = closeModal;

const RULE_DETAIL = {
  taiwan: `<ul><li>144 張（含 8 張花），手牌 16 張，胡牌 = 5 組面子＋1 對眼。</li><li>只能吃上家；碰、槓任何人。摸到花補花，留 16 張海底。</li><li>計分：底 100＋每台 50。放槍一人付，自摸三家付。</li><li>台數：莊家1、連莊拉莊 2n、門清1、自摸1、門清自摸3、正花1、花槓2、三元/風刻1、平胡2、全求人2、碰碰胡4、混一色4、清一色8、小三元4、大三元8、小四喜8、大四喜16、三暗刻2、四暗刻5、五暗刻8、獨聽1、海底1、槓上開花1、搶槓1、天胡24、地胡16、八仙過海8、七搶一8。</li></ul>`,
  riichi: `<ul><li>136 張＋赤五，手牌 13 張。<b>一定要有「役」才能胡</b>（寶牌不算役）。</li><li>門清聽牌可「立直」（押 1000 點）：之後只能摸打，胡了可翻裏寶牌、有機會一發。</li><li>振聽：自己打過的牌就不能榮和（只能自摸）；放過別人的胡牌，到自己摸牌前也不能胡。</li><li>役：立直、一發、門清自摸、斷么九、平和、一盃口、役牌、三色、一氣通貫、對對和、三暗刻、七對子、混全帶、純全帶、小三元、混老頭、混一色、清一色……役滿：國士無雙、四暗刻、大三元、大小四喜、字一色、清老頭、綠一色、天和地和。</li><li>點數：符×2^(翻+2) 為基本點，5 翻滿貫、6 跳滿、8 倍滿、11 三倍滿、13 役滿。流局時沒聽牌的人付 3000 罰符。</li></ul>`,
  fuzhou: `<ul><li>16 張；本遊戲採「字牌全當花」版本，手牌只有萬筒條。</li><li>開局翻一張「金」，其餘同樣的 3 張是萬能牌，金不能打出。</li><li><b>有金只能自摸</b>，沒金才可以胡別人打的牌。</li><li>計分（底5＋花＋金＋槓＋連莊）× 倍數：平胡×1、自摸×2、三金倒×3（手上 3 張金直接胡）、搶金×4（開金時剛好能胡就搶走那張金）、金雀×3（兩張金當眼）、遊金×4（拿金單吊、摸什麼都胡）、金龍×5、清一色×4、無花無槓再×2。</li></ul>`,
  sichuan: `<ul><li>108 張（只有萬筒條），<b>不能吃</b>。</li><li>開局換三張（同花色 3 張，隨機給下家/對家/上家），再「定缺」一門，那門牌要先打光，手上還有缺門不能胡。</li><li><b>血戰到底</b>：有人胡了，其他人繼續打，直到剩一人或摸完。一炮多響。</li><li>刮風下雨：直槓放槓的人付 2 倍、補槓每人付 1 倍、暗槓每人付 2 倍。槓後放炮「呼叫轉移」。</li><li>番：對對胡1、清一色2、七對2、龍七對3、帶么九2、金鉤釣2、每個根1、自摸1、槓上花1、槓上炮1、搶槓1、海底1，5 番封頂。流局查花豬、查大叫。</li></ul>`,
  hongkong: `<ul><li>144 張（含花），手牌 13 張，可吃碰槓。</li><li>起糊番數可設定（0/1/3 番）。</li><li>番：自摸1、門前清1、無花1、正花1、一台花2、三元牌1、門風/圈風1、平糊1、對對糊3、混一色3、清一色7、小三元5、大三元8、小四喜10、大四喜13、字一色10、十三么13、七對子4、坎坎糊8、海底/槓上開花/搶槓各1。10 番爆棚。</li></ul>`,
  guobiao: `<ul><li>中國麻將競賽規則（MCR）：144 張含花、13 張手牌、可吃碰槓。</li><li><b>8 番起和</b>（花牌每張 1 番，但不算在 8 番內）；大廳可改成 4 番或不限來練習。</li><li>計分：放槍者付「番數＋8」，另外兩家各付 8；自摸三家各付「番數＋8」。每局換莊，不連莊。</li><li>不重複原則：算了大番就不算它包含的小番（例如大三元不再算雙箭刻、箭刻）。</li><li>特殊牌型：十三么、七對、連七對、全不靠（147/258/369 加字牌各一張）、七星不靠（全不靠且七種字牌都有）、組合龍（147/258/369 三門＋一組面子＋一對）。</li><li>常見番：88 大四喜、大三元、綠一色、九蓮寶燈、四槓、連七對、十三么；64 清么九、小四喜、小三元、字一色、四暗刻、一色雙龍會；24 七對、清一色、全雙刻、一色三同順、一色三節高、全大/中/小；16 清龍、三色雙龍會、一色三步高、全帶五、三同刻、三暗刻；12 全不靠、組合龍、大於五、小於五、三風刻；8 花龍、推不倒、三色三同順、三色三節高、無番和、妙手回春、海底撈月、槓上開花、搶槓和；6 碰碰和、混一色、三色三步高、五門齊、全求人、雙暗槓、雙箭刻；4 全帶么、不求人、雙明槓、和絕張；2 箭刻、圈風刻、門風刻、門前清、平和、四歸一、雙同刻、雙暗刻、暗槓、斷么；1 一般高、喜相逢、連六、老少副、么九刻、明槓、缺一門、無字、邊張、嵌張、單釣將、自摸。</li></ul>`,
  pushdown: `<ul><li>最簡單入門：136 張、13 張手牌，<b>不能吃</b>、能碰槓。</li><li>4 張紅中是「癩子」，可以當任何牌（但不能拿去碰）。</li><li>什麼牌型都能胡（七對也行），不用算複雜番種。</li><li>分數：胡1、自摸1、硬胡（沒用癩子）1、七對2、碰碰胡2、清一色3、槓上開花2。</li></ul>`,
};

function showRules(key) {
  const v = VARIANTS[key];
  let html = `<div class="rules"><h2>${esc(v.name)}（${esc(v.region)}）</h2>${RULE_DETAIL[key]}`;
  html += `<h3>趣味模式</h3><ul>${Object.values(FUN_MODES).map(f => `<li><b>${f.name}</b>：${f.desc}</li>`).join('')}</ul>`;
  html += `<h3>技能卡</h3><ul>${Object.values(SKILLS).map(s => `<li>${s.icon} <b>${s.name}</b>：${s.desc}</li>`).join('')}</ul>`;
  html += `<h3>命運轉盤</h3><ul>${WHEEL_EVENTS.map(e => `<li><b>${e.name}</b>：${e.desc}</li>`).join('')}</ul>`;
  html += `<p><button class="link" id="btnDoc">📄 完整規則研究文件（臺、日、福州、四川、港、國標、各地與國外）</button></p>`;
  html += `<p>其他規則：${Object.values(VARIANTS).filter(x => x.key !== key).map(x => `<button class="link" data-r="${x.key}">${x.name}</button>`).join(' ')}</p></div>`;
  openModal(html);
  $('#modalBody').onclick = e => { const r = e.target.dataset.r; if (r) showRules(r); if (e.target.id === 'btnDoc') showResearch(); };
}

async function showResearch() {
  openModal('<p>載入中…</p>');
  try {
    if (!window.marked) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/marked/12.0.2/marked.min.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
    const md = await fetch('docs/RULES_RESEARCH.md').then(r => r.text());
    // 文件是本專案自己寫的，仍把原始 HTML 標籤轉成文字
    openModal(`<div class="rules doc">${window.marked.parse(md.replace(/</g, '&lt;'))}</div>`);
  } catch { openModal('<p>文件載入失敗</p>'); }
}

function showHowTo() {
  openModal(`<h2>怎麼操作</h2><ul>
    <li>輪到你時，<b>點一張牌選起來，再點一次打出</b>。不能打的牌會變暗。</li>
    <li>別人打牌時，畫面下方會跳出「胡／碰／槓／吃／過」按鈕。</li>
    <li>拖曳畫面可以旋轉視角，滾輪縮放，🎥 回到預設視角。</li>
    <li>開「教練提示」：右上角會告訴你向聽數、聽什麼牌、還剩幾張，按💡看建議。</li>
    <li>開「技能卡」：右下角的紫色卡片在你的回合可以用。</li>
    <li><b>點別人的頭像</b>可以丟番茄、送玫瑰。左下 💬 可以聊天。</li>
    <li>每個電腦角色有自己的打法（頭像下方的標籤）：${Object.values(TRAITS).map(t => `${t.icon}<b>${t.name}</b>：${t.desc}`).join('；')}。大廳可以把對手全部設成同一種。</li>
    <li>連線：按「開連線房間」拿到 4 碼房號，朋友輸入房號或打開連結就能加入，空位自動補電腦。斷線會先由電腦代打，重新整理頁面就會回到座位。</li>
  </ul><p><label><input type="checkbox" id="optOne" ${store.get('mj.oneClick', false) ? 'checked' : ''}> 點一下就出牌（不用點兩次）</label></p>
  <p><label><input type="checkbox" id="optAnn" ${store.get('mj.announce', false) ? 'checked' : ''}> 語音念出每張打出的牌</label></p>
  <p><label><input type="checkbox" id="optTips" ${store.get('mj.liveTips', true) ? 'checked' : ''}> 打出牌效率明顯較差的牌時，馬上提醒（每日牌局不提醒）</label></p>
  <p><label>畫質 <select id="optQuality"><option value="auto">自動（沒有顯示卡時降低）</option><option value="high">高（陰影、抗鋸齒）</option><option value="low">低（電腦較慢時用）</option></select></label>
  <br><small class="note">目前：${scene.qualityInfo.low ? '低畫質' : '高畫質'}（${esc(scene.qualityInfo.renderer || '')}）。更改後重新整理頁面生效。</small></p>`);
  $('#optQuality').value = store.get('mj.qualityPref', 'auto');
  $('#optQuality').onchange = e => { store.set('mj.qualityPref', e.target.value); try { localStorage.setItem('mj.quality', e.target.value); } catch { /* 忽略 */ } toast('重新整理頁面後生效'); };
  $('#optOne').onchange = e => store.set('mj.oneClick', e.target.checked);
  $('#optAnn').onchange = e => store.set('mj.announce', e.target.checked);
  $('#optTips').onchange = e => store.set('mj.liveTips', e.target.checked);
}

function toast(html, ms = 2400) {
  const d = document.createElement('div'); d.className = 'toast'; d.innerHTML = html;
  $('#toasts').append(d);
  setTimeout(() => d.remove(), ms);
}

function quit() {
  if (S.mode === 'local') { S.room?.destroy(); S.room = null; }
  else if (S.mode === 'p2p') closeNet();
  else netSend({ t: 'leave' });
  S.mode = null; S.view = null;
  show('#lobby');
}

// ================= 其他按鈕 =================
$('#btnView').onclick = () => scene.resetCamera();
$('#btnSound').onclick = e => { audio.muted = !audio.muted; e.target.textContent = audio.muted ? '🔇' : '🔊'; bgm(store.get('mj.bgm', true)); };
$('#btnBgmIn').onclick = () => toggleBgm();
$('#btnRules').onclick = () => showRules(S.view?.variant || S.variant);
$('#btnStatsIn').onclick = showStats;
$('#btnQuit').onclick = () => { if (confirm('確定離開這局？')) quit(); };
$('#chatToggle').onclick = () => $('#chat').classList.toggle('collapsed');
$('#quickPhrases').innerHTML = QUICK.map(q => `<button>${q}</button>`).join('');
$('#quickPhrases').onclick = e => { if (e.target.tagName === 'BUTTON') send({ t: 'chat', text: e.target.textContent }); };
$('#chatForm').onsubmit = e => { e.preventDefault(); const t = $('#chatInput').value.trim(); if (t) send({ t: 'chat', text: t }); $('#chatInput').value = ''; };
$('#btnAddBot').onclick = () => send({ t: 'addBot', difficulty: $('#optDiff').value });
$('#btnStart').onclick = () => send({ t: 'start' });
$('#btnLeave').onclick = () => { if (S.mode === 'p2p') closeNet(); else netSend({ t: 'leave' }); S.mode = null; show('#lobby'); };
$('#btnCopy').onclick = () => { navigator.clipboard?.writeText($('#shareLink').value); toast('已複製連結'); };
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === 'Escape') closeModal();
  if (e.key === ' ' && S.view) { const p = (S.view.actions || []).find(a => a.type === 'pass'); if (p) { e.preventDefault(); act(p); } }
});

// 倒數計時
setInterval(() => {
  const t = $('#myTimer'); if (!t || !S.deadline) return;
  const left = Math.max(0, Math.ceil((S.deadline - Date.now()) / 1000));
  t.textContent = left;
  if (left <= 5 && left > 0 && S.view?.fun?.speed) sfx('tick');
}, 250);

// 斷線重連：重新整理後若伺服器還記得座位就回去
addEventListener('beforeunload', () => store.set('mj.inNet', S.mode === 'net'));

initLobby();

// 有新版就提示重新整理（GitHub Pages 會快取舊頁面最多 10 分鐘）
const MY_VERSION = document.querySelector('meta[name="mj-version"]')?.content;
async function checkVersion() {
  if (!MY_VERSION) return;
  try {
    const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
    const { v } = await r.json();
    if (v && v !== MY_VERSION && !document.querySelector('.update-bar')) {
      const bar = document.createElement('div');
      bar.className = 'update-bar';
      bar.innerHTML = '🆕 有新版本了 <button>重新整理</button>';
      bar.querySelector('button').onclick = () => { const u = new URL(location.href); u.searchParams.set('v', v); location.replace(u); };
      document.body.append(bar);
      // 還在大廳、沒在打牌就直接更新
      // 還在大廳、沒在打牌就直接更新（同一版只自動跳一次，避免 CDN 還沒更新時一直重整）
      const already = new URL(location.href).searchParams.get('v') === v;
      if (!already && !S.view && !$('#lobby').classList.contains('hidden')) bar.querySelector('button').click();
    }
  } catch { /* 離線就算了 */ }
}
checkVersion();
setInterval(checkVersion, 5 * 60 * 1000);
window.__mj = S;
window.__scene = scene;
