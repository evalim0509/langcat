// All game audio, generated in the browser (no sound files).
// Phones only allow audio after a tap, so unlock() runs on the first touch.

type Mood = 'day' | 'evening' | 'night';

export interface Volumes { music: number; sfx: number; voice: number; muted: boolean }

class AudioEngine {
  ctx: AudioContext | null = null;
  master!: GainNode;
  music!: GainNode;
  sfx!: GainNode;
  amb!: GainNode;
  vol: Volumes = { music: 0.5, sfx: 0.8, voice: 0.9, muted: false };
  private unlocked = false;
  private mood: Mood = 'day';
  private place = 'street';
  private musicTimer = 0;
  private ambTimer = 0;
  private chatter: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private hum: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private purrNode: { osc: OscillatorNode; gain: GainNode; lfo: OscillatorNode } | null = null;
  playing = false;

  constructor() {
    try {
      const v = JSON.parse(localStorage.getItem('langcat:volumes') ?? '{}');
      this.vol = { ...this.vol, ...v };
    } catch { /* defaults */ }
  }

  /** Create / resume the audio context from a user gesture (required on phones). */
  unlock() {
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext();
        this.master = this.ctx.createGain();
        this.master.connect(this.ctx.destination);
        this.music = this.ctx.createGain();
        this.sfx = this.ctx.createGain();
        this.amb = this.ctx.createGain();
        this.music.connect(this.master);
        this.sfx.connect(this.master);
        this.amb.connect(this.master);
        this.applyVolumes();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      if (!this.unlocked && typeof speechSynthesis !== 'undefined') {
        // an empty utterance inside the tap unlocks speech on iOS
        const u = new SpeechSynthesisUtterance(' ');
        u.volume = 0;
        speechSynthesis.speak(u);
      }
      this.unlocked = true;
    } catch { /* no audio */ }
  }

  applyVolumes() {
    if (!this.ctx) return;
    const m = this.vol.muted ? 0 : 1;
    this.master.gain.value = m;
    this.music.gain.value = 0.22 * this.vol.music;
    this.sfx.gain.value = 0.9 * this.vol.sfx;
    this.amb.gain.value = 0.5 * this.vol.sfx;
    try { localStorage.setItem('langcat:volumes', JSON.stringify(this.vol)); } catch { /* ignore */ }
  }

  get voiceVolume() {
    return this.vol.muted ? 0 : this.vol.voice;
  }

  // ---- building blocks -----------------------------------------------------------
  private noise(seconds: number, brown = false) {
    const c = this.ctx!;
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return buf;
  }

  tone(freq: number, start: number, dur: number, opts: { type?: OscillatorType; gain?: number; out?: AudioNode; attack?: number; glide?: number; detune?: number } = {}) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + start;
    const o = c.createOscillator(), g = c.createGain();
    o.type = opts.type ?? 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (opts.glide) o.frequency.exponentialRampToValueAtTime(freq * opts.glide, t + dur);
    if (opts.detune) o.detune.value = opts.detune;
    const a = opts.attack ?? 0.01;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(opts.gain ?? 0.2, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(opts.out ?? this.sfx);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private burst(dur: number, freq: number, q: number, gain: number, out?: AudioNode, start = 0) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + start;
    const src = c.createBufferSource();
    src.buffer = this.noise(dur + 0.05);
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out ?? this.sfx);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  // ---- cat ---------------------------------------------------------------------------
  step(front: boolean, surface: string) {
    if (!this.ctx) return;
    const wood = surface === 'cafeCounter' || surface === 'table' || surface === 'bench';
    this.burst(0.05, wood ? 900 : front ? 520 : 420, 1.4, 0.05 + Math.random() * 0.02);
  }
  land(height: number) {
    if (!this.ctx) return;
    this.burst(0.12, 260, 0.9, Math.min(0.35, 0.12 + height * 0.15));
    this.tone(110, 0, 0.12, { gain: 0.08 });
  }
  purr(on: boolean) {
    const c = this.ctx;
    if (!c) return;
    if (on && !this.purrNode) {
      const osc = c.createOscillator(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = 26;
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 180;
      lfo.frequency.value = 1.6;
      lg.gain.value = 0.05;
      lfo.connect(lg).connect(g.gain);
      g.gain.value = 0.0001;
      g.gain.setTargetAtTime(0.09, c.currentTime, 0.3);
      osc.connect(f).connect(g).connect(this.sfx);
      osc.start(); lfo.start();
      this.purrNode = { osc, gain: g, lfo };
    } else if (!on && this.purrNode) {
      const p = this.purrNode;
      p.gain.gain.setTargetAtTime(0.0001, c.currentTime, 0.25);
      setTimeout(() => { try { p.osc.stop(); p.lfo.stop(); } catch { /* ignore */ } }, 1200);
      this.purrNode = null;
    }
  }

  // ---- background music: slow, gentle, generated from a pentatonic palette -------------
  setMood(m: Mood) { this.mood = m; }
  setPlace(p: string) {
    this.place = p;
    this.updateLoops();
  }

  start() {
    if (this.playing || !this.ctx) return;
    this.playing = true;
    this.musicTimer = 0;
    this.ambTimer = 0;
    this.updateLoops();
  }
  stop() {
    this.playing = false;
    this.purr(false);
    for (const n of [this.chatter, this.hum]) if (n) { try { n.src.stop(); } catch { /* ignore */ } }
    this.chatter = this.hum = null;
  }

  private loop(buf: AudioBuffer, gain: number, filter?: { type: BiquadFilterType; freq: number }) {
    const c = this.ctx!;
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = c.createGain();
    g.gain.value = 0.0001;
    g.gain.setTargetAtTime(gain, c.currentTime, 0.8);
    let node: AudioNode = src;
    if (filter) {
      const f = c.createBiquadFilter();
      f.type = filter.type;
      f.frequency.value = filter.freq;
      node = node.connect(f);
    }
    node.connect(g).connect(this.amb);
    src.start();
    return { src, gain: g };
  }

  private updateLoops() {
    if (!this.ctx || !this.playing) return;
    const c = this.ctx;
    // distant street hum outside, quiet café murmur inside
    if (!this.hum) this.hum = this.loop(this.noise(4, true), 0.18, { type: 'lowpass', freq: 380 });
    const inCafe = this.place === 'cafe';
    if (inCafe && !this.chatter) this.chatter = this.loop(this.noise(3), 0.06, { type: 'bandpass', freq: 650 });
    if (!inCafe && this.chatter) {
      const ch = this.chatter;
      ch.gain.gain.setTargetAtTime(0.0001, c.currentTime, 0.5);
      setTimeout(() => { try { ch.src.stop(); } catch { /* ignore */ } }, 2000);
      this.chatter = null;
    }
    this.hum.gain.gain.setTargetAtTime(this.place === 'konbini' ? 0.25 : this.mood === 'night' ? 0.08 : 0.16, c.currentTime, 1);
  }

  /** Call every frame. Schedules notes and ambient calls a little ahead. */
  update(dt: number) {
    if (!this.ctx || !this.playing) return;
    this.musicTimer -= dt;
    if (this.musicTimer <= 0) this.musicBar();
    this.ambTimer -= dt;
    if (this.ambTimer <= 0) this.ambientCall();
  }

  private bar = 0;
  private musicBar() {
    const m = this.mood;
    const beat = m === 'night' ? 0.95 : m === 'evening' ? 0.85 : 0.72; // seconds per beat
    const barLen = beat * 4;
    this.musicTimer = barLen;
    // chord progression (Imaj7 - vi7 - IVmaj7 - V6), F major-ish; lower and softer at night
    const prog = [[53, 57, 60, 64], [50, 53, 57, 60], [46, 50, 53, 57], [48, 52, 55, 57]];
    const ch = prog[this.bar % 4];
    const shift = m === 'night' ? -5 : m === 'evening' ? -2 : 0;
    const hz = (n: number) => 440 * Math.pow(2, (n + shift - 69) / 12);
    // soft pad
    for (const n of ch) this.tone(hz(n), 0, barLen * 1.05, { type: 'sine', gain: 0.05, out: this.music, attack: 0.6 });
    this.tone(hz(ch[0] - 12), 0, barLen, { type: 'triangle', gain: 0.06, out: this.music, attack: 0.05 });
    // a few sparse melody notes from the pentatonic scale, like a music box / soft piano
    const scale = [65, 67, 69, 72, 74, 77, 79, 81];
    const notes = m === 'night' ? 2 : m === 'evening' ? 3 : 4;
    for (let i = 0; i < notes; i++) {
      if (Math.random() < 0.3) continue;
      const n = scale[Math.floor(Math.random() * scale.length)];
      const at = Math.floor(Math.random() * 8) * beat * 0.5;
      this.tone(hz(n), at, beat * 2.2, { type: 'triangle', gain: 0.07, out: this.music, attack: 0.005 });
      this.tone(hz(n + 12), at, beat * 1.2, { type: 'sine', gain: 0.02, out: this.music, attack: 0.005 });
    }
    this.bar++;
  }

  private ambientCall() {
    const m = this.mood;
    const inside = this.place === 'cafe' || this.place === 'konbini';
    if (inside) {
      this.ambTimer = 2 + Math.random() * 4;
      if (this.place === 'cafe' && Math.random() < 0.6) this.tone(2400 + Math.random() * 900, 0, 0.25, { type: 'triangle', gain: 0.03, out: this.amb }); // cups
      return;
    }
    if (m === 'day') {
      // a bird: a few quick chirps
      this.ambTimer = 1.5 + Math.random() * 3.5;
      const base = 2400 + Math.random() * 1600;
      const n = 2 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) this.tone(base * (1 + Math.random() * 0.2), i * 0.11, 0.08, { gain: 0.05, out: this.amb, glide: 1.25 });
    } else if (m === 'evening') {
      // higurashi cicada "kana kana kana", the sound of summer evenings in Japan
      this.ambTimer = 6 + Math.random() * 6;
      const f = 4100 + Math.random() * 300;
      for (let i = 0; i < 12; i++) this.tone(f * (1 - i * 0.012), i * 0.13, 0.11, { gain: 0.035 * (1 - i / 14), out: this.amb, type: 'sine' });
    } else {
      // crickets
      this.ambTimer = 0.8 + Math.random() * 1.6;
      const f = 4600 + Math.random() * 400;
      for (let i = 0; i < 3; i++) this.tone(f, i * 0.05, 0.035, { gain: 0.02, out: this.amb, type: 'square' });
    }
  }
}

export const audio = new AudioEngine();

// unlock on the very first touch / click / key anywhere in the app
if (typeof window !== 'undefined') {
  const once = () => audio.unlock();
  window.addEventListener('pointerdown', once, { capture: true });
  window.addEventListener('keydown', once, { capture: true });
}
