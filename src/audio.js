let ctx = null;

export function initAudio() {
  if (!ctx) {
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      ctx = null;
    }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
}

function tone(freq, dur, type = 'sine', vol = 0.12, delay = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise(dur, vol = 0.2, freq = 900) {
  if (!ctx) return;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(f).connect(g).connect(ctx.destination);
  src.start();
}

let engine = null;

export function setEngine(on, speed01 = 0) {
  if (!ctx) return;
  if (on && !engine) {
    const o = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = 'sawtooth';
    o2.type = 'square';
    f.type = 'lowpass';
    f.frequency.value = 420;
    g.gain.value = 0;
    o.connect(f);
    o2.connect(f);
    f.connect(g).connect(ctx.destination);
    o.start();
    o2.start();
    engine = { o, o2, g, f };
  }
  if (!engine) return;
  const t = ctx.currentTime;
  if (!on) {
    engine.g.gain.setTargetAtTime(0, t, 0.08);
    const e = engine;
    engine = null;
    setTimeout(() => {
      e.o.stop();
      e.o2.stop();
    }, 400);
    return;
  }
  engine.o.frequency.setTargetAtTime(38 + speed01 * 110, t, 0.1);
  engine.o2.frequency.setTargetAtTime(19 + speed01 * 55, t, 0.1);
  engine.f.frequency.setTargetAtTime(300 + speed01 * 900, t, 0.1);
  engine.g.gain.setTargetAtTime(0.025 + speed01 * 0.03, t, 0.1);
}

export const sfx = {
  horn() {
    tone(392, 0.35, 'square', 0.05);
    tone(494, 0.35, 'square', 0.04);
  },
  thud() {
    noise(0.25, 0.35, 300);
  },
  eat() {
    noise(0.08, 0.12, 2000);
    noise(0.08, 0.12, 1800);
    tone(660, 0.08, 'triangle', 0.08, 0.2);
  },
  alarm() {
    tone(880, 0.15, 'square', 0.05);
    tone(660, 0.15, 'square', 0.05, 0.18);
    tone(880, 0.15, 'square', 0.05, 0.36);
  },
  door() {
    noise(0.12, 0.2, 500);
  },
  coin() {
    tone(988, 0.08, 'square', 0.06);
    tone(1319, 0.14, 'square', 0.06, 0.07);
  },
  click() {
    tone(1200, 0.04, 'square', 0.04);
  },
  cast() {
    noise(0.25, 0.12, 2500);
  },
  splash() {
    noise(0.35, 0.25, 800);
  },
  bite() {
    tone(620, 0.08, 'triangle', 0.2);
    tone(930, 0.1, 'triangle', 0.2, 0.1);
  },
  success() {
    [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.16, 'triangle', 0.12, i * 0.08));
  },
  fail() {
    tone(320, 0.2, 'sawtooth', 0.06);
    tone(210, 0.3, 'sawtooth', 0.06, 0.15);
  },
  pickup() {
    tone(520, 0.08, 'triangle', 0.12);
    tone(780, 0.1, 'triangle', 0.12, 0.06);
  },
  quest() {
    [659, 784, 988, 1319].forEach((f, i) => tone(f, 0.2, 'sine', 0.12, i * 0.1));
  },
};
