import { audio } from './audio';

/** The familiar konbini door chime (a short rising melody). */
export function chime() {
  const notes = [659, 554, 440, 554, 659, 880];
  notes.forEach((f, i) => audio.tone(f, i * 0.16, 0.5, { gain: 0.07 }));
}

export function swoosh() {
  const c = audio.ctx;
  if (!c) return;
  const t = c.currentTime, len = 0.18;
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * len), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.setValueAtTime(800, t);
  f.frequency.exponentialRampToValueAtTime(3000, t + len);
  const g = c.createGain();
  g.gain.value = 0.2;
  src.connect(f).connect(g).connect(audio.sfx);
  src.start(t);
}

export function clink(kind: string) {
  const hard = ['coffeeCup', 'koppu', 'satou', 'hana', 'uekibachi', 'juusu'].includes(kind);
  if (hard) {
    audio.tone(1800 + Math.random() * 600, 0, 0.25, { type: 'triangle', gain: 0.09 });
    audio.tone(2600 + Math.random() * 500, 0.03, 0.18, { gain: 0.05 });
  } else audio.tone(140 + Math.random() * 60, 0, 0.12, { gain: 0.18 });
}

export function pop() {
  audio.tone(520, 0, 0.12, { gain: 0.08 });
  audio.tone(780, 0.08, 0.18, { gain: 0.06 });
}

export function flap() {
  for (let i = 0; i < 6; i++) audio.tone(180 + Math.random() * 80, i * 0.05, 0.05, { type: 'square', gain: 0.025 });
}

/** A small synthesized "nyā": a formant-filtered pitch glide. */
export function meow() {
  const c = audio.ctx;
  if (!c) return;
  const t = c.currentTime;
  const o = c.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(520, t);
  o.frequency.linearRampToValueAtTime(820, t + 0.18);
  o.frequency.linearRampToValueAtTime(700, t + 0.42);
  o.frequency.linearRampToValueAtTime(460, t + 0.7);
  const f1 = c.createBiquadFilter();
  f1.type = 'bandpass';
  f1.Q.value = 6;
  f1.frequency.setValueAtTime(900, t);
  f1.frequency.linearRampToValueAtTime(1500, t + 0.2);
  f1.frequency.linearRampToValueAtTime(1100, t + 0.7);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.3, t + 0.06);
  g.gain.setValueAtTime(0.26, t + 0.45);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
  o.connect(f1).connect(g).connect(audio.sfx);
  o.start(t);
  o.stop(t + 0.8);
}
