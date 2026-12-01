let ctx: AudioContext | null = null;
function ac() {
  try {
    ctx = ctx ?? new AudioContext();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', gain = 0.15) {
  const c = ac();
  if (!c) return;
  const t = c.currentTime + start;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

/** The famous konbini door chime (a short rising melody). */
export function chime() {
  const notes = [659, 554, 440, 554, 659, 880];
  notes.forEach((f, i) => tone(f, i * 0.16, 0.5, 'sine', 0.08));
}

export function swoosh() {
  const c = ac();
  if (!c) return;
  const t = c.currentTime;
  const len = 0.18;
  const buf = c.createBuffer(1, c.sampleRate * len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.setValueAtTime(800, t);
  f.frequency.exponentialRampToValueAtTime(3000, t + len);
  const g = c.createGain();
  g.gain.value = 0.25;
  src.connect(f).connect(g).connect(c.destination);
  src.start(t);
}

export function clink(kind: string) {
  const hard = ['coffeeCup', 'koppu', 'satou', 'hana', 'uekibachi', 'juusu'].includes(kind);
  if (hard) {
    tone(1800 + Math.random() * 600, 0, 0.25, 'triangle', 0.09);
    tone(2600 + Math.random() * 500, 0.03, 0.18, 'sine', 0.05);
  } else {
    tone(140 + Math.random() * 60, 0, 0.12, 'sine', 0.18);
  }
}

export function pop() {
  tone(520, 0, 0.12, 'sine', 0.1);
  tone(780, 0.08, 0.18, 'sine', 0.08);
}

export function flap() {
  for (let i = 0; i < 6; i++) tone(180 + Math.random() * 80, i * 0.05, 0.05, 'square', 0.03);
}
