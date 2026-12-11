// 合成音效＋語音喊牌（不需要音檔）
let ctx = null;
export const audio = { muted: false, voice: true };

function ac() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function noise(dur, freq, q, gain) {
  const c = ac();
  const buf = c.createBuffer(1, c.sampleRate * dur, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 4);
  const src = c.createBufferSource(); src.buffer = buf;
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain(); g.gain.value = gain;
  src.connect(f).connect(g).connect(c.destination);
  src.start();
}

function tone(freq, dur, type = 'sine', gain = 0.15, when = 0) {
  const c = ac();
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.value = freq;
  const t = c.currentTime + when;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t); o.stop(t + dur + 0.05);
}

export function sfx(kind) {
  if (audio.muted) return;
  try {
    switch (kind) {
      case 'discard': noise(0.12, 2400, 1.2, 0.9); noise(0.06, 900, 2, 0.5); break;
      case 'draw': noise(0.05, 3200, 2, 0.35); break;
      case 'call': noise(0.18, 1600, 1, 1.0); tone(520, 0.15, 'triangle', 0.08); break;
      case 'win': [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.5, 'triangle', 0.12, i * 0.09)); break;
      case 'riichi': tone(220, 0.8, 'sine', 0.2); tone(440, 0.6, 'sine', 0.08, 0.05); break;
      case 'skill': [880, 1320, 1760].forEach((f, i) => tone(f, 0.25, 'sine', 0.07, i * 0.05)); break;
      case 'tick': tone(1200, 0.05, 'square', 0.03); break;
      case 'wheel': tone(700 + Math.random() * 300, 0.04, 'square', 0.03); break;
      case 'lose': [400, 330, 260].forEach((f, i) => tone(f, 0.35, 'sawtooth', 0.05, i * 0.15)); break;
      case 'emote': tone(990, 0.08, 'sine', 0.06); break;
    }
  } catch { /* 瀏覽器不支援就算了 */ }
}

export function say(text) {
  if (audio.muted || !audio.voice || !window.speechSynthesis) return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'zh-TW'; u.rate = 1.15; u.pitch = 1.1;
    const v = speechSynthesis.getVoices().find(v => /zh[-_]TW/i.test(v.lang)) || speechSynthesis.getVoices().find(v => /zh/i.test(v.lang));
    if (v) u.voice = v;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch { /* 忽略 */ }
}

// ================= 背景音樂（即時合成，五聲音階） =================
const BGM = { on: false, timer: null, next: 0, step: 0, gain: null, deg: 0 };
const SCALE = [0, 2, 4, 7, 9]; // 宮商角徵羽
const ROOT = 220; // A3
const freq = (deg, oct = 0) => ROOT * Math.pow(2, (SCALE[((deg % 5) + 5) % 5] + 12 * (Math.floor(deg / 5) + oct)) / 12);
const CHORDS = [[0, 2, 4], [3, 0, 2], [4, 1, 3], [2, 4, 1]];

function pluck(c, f, t, len, vol) {
  const o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain();
  o.type = 'triangle'; o.frequency.value = f;
  o2.type = 'sine'; o2.frequency.value = f * 2.01;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0008, t + len);
  o.connect(g); o2.connect(g); g.connect(BGM.gain);
  o.start(t); o2.start(t); o.stop(t + len + 0.05); o2.stop(t + len + 0.05);
}
function pad(c, f, t, len, vol) {
  const o = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter();
  o.type = 'sawtooth'; o.frequency.value = f; lp.type = 'lowpass'; lp.frequency.value = 600;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.8); g.gain.linearRampToValueAtTime(0, t + len);
  o.connect(lp).connect(g).connect(BGM.gain); o.start(t); o.stop(t + len + 0.1);
}
function wood(c, t, vol) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = 'square'; o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(500, t + 0.05);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.06);
  o.connect(g).connect(BGM.gain); o.start(t); o.stop(t + 0.08);
}

function schedule() {
  const c = ac();
  const beat = 60 / 84 / 2; // 八分音符
  while (BGM.next < c.currentTime + 0.4) {
    const t = BGM.next, s = BGM.step;
    const bar = Math.floor(s / 8) % CHORDS.length, chord = CHORDS[bar];
    if (s % 8 === 0) { for (const d of chord) pad(c, freq(d, -1), t, beat * 8, 0.018); pluck(c, freq(chord[0], -1), t, 1.6, 0.05); }
    // 旋律：在和弦音附近隨機走
    if (Math.random() < 0.62) {
      BGM.deg += [-2, -1, -1, 0, 1, 1, 2][Math.floor(Math.random() * 7)];
      if (s % 8 === 0) BGM.deg = chord[Math.floor(Math.random() * 3)] + 5;
      BGM.deg = Math.max(2, Math.min(12, BGM.deg));
      pluck(c, freq(BGM.deg), t, 0.9, 0.06);
    }
    if (s % 4 === 2) wood(c, t, 0.025);
    BGM.next += beat * (s % 2 ? 0.92 : 1.08); // 一點搖擺感
    BGM.step++;
  }
}

export function bgm(on) {
  BGM.on = on;
  try {
    const c = ac();
    if (!BGM.gain) { BGM.gain = c.createGain(); BGM.gain.gain.value = 0; BGM.gain.connect(c.destination); }
    const t = c.currentTime;
    BGM.gain.gain.cancelScheduledValues(t);
    BGM.gain.gain.setValueAtTime(BGM.gain.gain.value, t);
    BGM.gain.gain.linearRampToValueAtTime(on && !audio.muted ? 0.9 : 0, t + 1.2);
    if (on && !BGM.timer) { BGM.next = c.currentTime + 0.1; BGM.timer = setInterval(schedule, 120); }
    if (!on && BGM.timer) setTimeout(() => { if (!BGM.on) { clearInterval(BGM.timer); BGM.timer = null; } }, 1400);
  } catch { /* 不支援就算了 */ }
}
export function bgmOn() { return BGM.on; }

// 開場與升級音效
export function jingle(kind = 'start') {
  if (audio.muted) return;
  try {
    const notes = kind === 'levelup' ? [0, 2, 4, 5, 7, 9] : kind === 'coin' ? [7, 9] : [0, 4, 7, 9, 12];
    notes.forEach((d, i) => tone(ROOT * 2 * Math.pow(2, [0, 2, 4, 7, 9, 12, 14, 16, 19, 21][d % 10] / 12), kind === 'coin' ? 0.18 : 0.45, 'triangle', 0.12, i * (kind === 'coin' ? 0.07 : 0.11)));
  } catch { /* 忽略 */ }
}
