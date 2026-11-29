// Small sound effects, synthesised with Web Audio so there are no audio files
// to download and everything works offline. Off switch is remembered.

let ctx = null;
let on = true;
try { on = localStorage.getItem('duo.sound') !== 'off'; } catch {}

export const soundOn = () => on;
export function setSound(v) {
  on = v;
  try { localStorage.setItem('duo.sound', v ? 'on' : 'off'); } catch {}
  if (v) unlock();
}

// iOS only allows audio after a tap, so we create/resume on the first touch.
function unlock() {
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
  } catch {}
}
addEventListener('pointerdown', unlock, { passive: true });

function tone(freq, start, dur, { type = 'sine', vol = 0.18, slide = 0 } = {}) {
  const t = ctx.currentTime + start;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(start, dur, vol = 0.12, freq = 2500) {
  const t = ctx.currentTime + start;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(t);
}

const SOUNDS = {
  card: () => { noise(0, 0.07, 0.25, 3200); tone(240, 0, 0.05, { type: 'triangle', vol: 0.05 }); },
  tap: () => tone(660, 0, 0.08, { type: 'triangle', vol: 0.12 }),
  turn: () => { tone(880, 0, 0.12, { vol: 0.1 }); tone(1320, 0.09, 0.16, { vol: 0.08 }); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.1, 0.25, { type: 'triangle', vol: 0.14 })),
  lose: () => { tone(392, 0, 0.22, { type: 'triangle', vol: 0.1 }); tone(311, 0.18, 0.35, { type: 'triangle', vol: 0.1 }); },
  connect: () => { tone(660, 0, 0.1); tone(990, 0.08, 0.18); },
};

export function sfx(name) {
  if (!on || !ctx || !SOUNDS[name]) return;
  try { if (ctx.state === 'suspended') ctx.resume(); SOUNDS[name](); } catch {}
}
