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
