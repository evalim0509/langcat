import * as THREE from 'three';
import type { LanguagePack, Line, OneLiner } from '../lang/types';
import { h } from '../ui/dom';

export interface Speaker {
  id: string;
  label: string;
  voice: { pitch: number; rate: number };
  headWorld(): THREE.Vector3;
}

export interface SpeechSettings { romaji: boolean; english: boolean; voice: boolean }

interface Bubble { el: HTMLElement; who: Speaker; until: number; offset: number }

/** Speech bubbles over heads + spoken audio, and word collection. */
export class Speech {
  settings: SpeechSettings;
  private bubbles = new Map<string, Bubble>();
  private voice: SpeechSynthesisVoice | null = null;
  onHeard?: (ids: string[]) => void;
  hearRange = 9;
  showRange = 14;

  constructor(private layer: HTMLElement, private camera: THREE.Camera, private pack: LanguagePack, private catPos: THREE.Vector3) {
    let s: SpeechSettings = { romaji: true, english: true, voice: true };
    try { s = { ...s, ...JSON.parse(localStorage.getItem('langcat:speech') ?? '{}') }; } catch { /* default */ }
    this.settings = s;
    const pickVoice = () => {
      try {
        const vs = speechSynthesis.getVoices();
        this.voice = vs.find((v) => v.lang === pack.voiceLang) ?? vs.find((v) => v.lang.startsWith(pack.voiceLang.slice(0, 2))) ?? null;
      } catch { /* no speech */ }
    };
    pickVoice();
    try { speechSynthesis.addEventListener('voiceschanged', pickVoice); } catch { /* ignore */ }
  }

  saveSettings() {
    try { localStorage.setItem('langcat:speech', JSON.stringify(this.settings)); } catch { /* ignore */ }
  }

  get canSpeak() {
    return typeof speechSynthesis !== 'undefined';
  }

  /** Show a line over `who`. Returns how long to wait before the next line. */
  say(who: Speaker, line: OneLiner | Line, opts: { offset?: number } = {}): number {
    const head = who.headWorld();
    const dist = head.distanceTo(this.catPos);
    const len = [...line.text].length;
    const dur = Math.max(2.0, 1.1 + len * 0.16);
    if (dist > this.showRange) return Math.min(dur, 1.6);
    let b = this.bubbles.get(who.id);
    if (!b) {
      b = { el: h('div', { class: 'tbubble' }), who, until: 0, offset: opts.offset ?? 0.32 };
      this.layer.appendChild(b.el);
      this.bubbles.set(who.id, b);
    }
    const kids: HTMLElement[] = [h('div', { class: 'who' }, who.label), h('div', { class: 'jp' }, line.text)];
    if (this.settings.romaji) kids.push(h('div', { class: 'ro' }, line.romaji));
    if (this.settings.english) kids.push(h('div', { class: 'en' }, line.en));
    b.el.replaceChildren(...kids);
    b.el.classList.remove('out');
    b.el.classList.toggle('far', dist > this.hearRange);
    b.until = performance.now() + (dur + 0.8) * 1000;
    b.el.onclick = () => this.speak(line.text, who, true);
    if (dist <= this.hearRange) {
      this.speak(line.text, who);
      if (line.words?.length) this.onHeard?.(line.words);
    }
    return dur;
  }

  speak(text: string, who: { voice: { pitch: number; rate: number } }, force = false) {
    if (!this.settings.voice && !force) return;
    try {
      const u = new SpeechSynthesisUtterance(text.replace(/[…]/g, '、'));
      u.lang = this.pack.voiceLang;
      if (this.voice) u.voice = this.voice;
      u.pitch = who.voice.pitch;
      u.rate = 0.85 * who.voice.rate;
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch { /* speech unavailable */ }
  }

  update() {
    const now = performance.now();
    const el = this.layer;
    const w = el.clientWidth, hgt = el.clientHeight;
    const v = new THREE.Vector3();
    for (const [id, b] of this.bubbles) {
      if (now > b.until) {
        if (!b.el.classList.contains('out')) b.el.classList.add('out');
        if (now > b.until + 400) { b.el.remove(); this.bubbles.delete(id); }
        continue;
      }
      v.copy(b.who.headWorld());
      v.y += b.offset;
      v.project(this.camera);
      const hidden = v.z > 1 || v.z < -1;
      b.el.style.visibility = hidden ? 'hidden' : 'visible';
      // keep the whole bubble on screen, below the top HUD (heads are often above the frame at cat height)
      const bw = b.el.offsetWidth || 200, bh = b.el.offsetHeight || 80;
      const x = Math.max(bw / 2 + 8, Math.min(w - bw / 2 - 8, (v.x * 0.5 + 0.5) * w));
      const y = Math.max(bh + 64, Math.min(hgt - 170, (-v.y * 0.5 + 0.5) * hgt));
      b.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    }
  }

  clear() {
    for (const b of this.bubbles.values()) b.el.remove();
    this.bubbles.clear();
  }
}
