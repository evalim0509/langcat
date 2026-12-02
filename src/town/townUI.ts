import * as THREE from 'three';
import type { LanguagePack, Word } from '../lang/types';
import { clear, h, icon } from '../ui/dom';
import type { Speech } from './speech';
import type { WordBook } from './wordbook';
import { pop } from './sfx';
import { audio } from './audio';
import type { TOD } from './timeOfDay';

const TOD_LABEL: Record<TOD, [string, string]> = { day: ['ひる', 'Day'], evening: ['ゆうがた', 'Evening'], night: ['よる', 'Night'] };
const TOD_ICON: Record<TOD, string> = {
  day: '<circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/>',
  evening: '<path d="M3 17h18M6 17a6 6 0 0 1 12 0M12 5v2.5M4.6 9.6l1.7 1.2M19.4 9.6l-1.7 1.2M7 21h10"/>',
  night: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
};

interface Label { el: HTMLElement; pos: THREE.Vector3; until: number }

const PLACE_TITLES: Record<string, [string, string]> = {
  cafe: ['カフェ', 'Café'], konbini: ['コンビニ', 'Konbini'], park: ['こうえん', 'Park'], town: ['まち', 'Town'], cat: ['ねこ', 'Cat words'], phrase: ['よく つかう ことば', 'Everyday phrases'],
};

/** Everything drawn over the town: HUD, toasts, floating word labels, sheets. */
export class TownUI {
  el: HTMLElement;
  private banner: HTMLElement;
  private wordBtn: HTMLElement;
  private goalBtn: HTMLElement;
  private labels: Label[] = [];
  private labelLayer: HTMLElement;
  bubbleLayer: HTMLElement;
  onExit?: () => void;
  onChooseCat?: () => void;
  onPause?: (paused: boolean) => void;
  onTime?: (t: TOD) => void;
  tod: TOD = 'day';
  private todBtn: HTMLButtonElement;
  private queue: HTMLElement[] = [];
  private showing: HTMLElement | null = null;
  private vignette: HTMLElement;
  private vigShown = -1;

  constructor(root: HTMLElement, private pack: LanguagePack, private book: WordBook, private speech: Speech, private camera: THREE.Camera) {
    this.labelLayer = h('div', { class: 'tlayer' });
    this.vignette = h('div', { class: 'comfort-vignette' });
    this.bubbleLayer = h('div', { class: 'tlayer' });
    this.banner = h('div', { class: 'place-banner' });
    this.wordBtn = h('button', { class: 'hud-pill glass', onclick: () => this.wordSheet() });
    this.goalBtn = h('button', { class: 'hud-pill glass', onclick: () => this.goalSheet() });
    this.todBtn = h('button', { class: 'icon-btn glass tod-btn', 'aria-label': 'Time of day', onclick: () => this.cycleTime() }) as HTMLButtonElement;
    const top = h('div', { class: 'town-top' },
      h('button', { class: 'icon-btn glass', 'aria-label': 'Menu', onclick: () => this.menu() }, icon('menu')),
      this.todBtn,
      h('div', { class: 'grow' }),
      this.goalBtn,
      this.wordBtn,
    );
    this.el = h('div', { class: 'town-ui' }, this.vignette, this.labelLayer, this.bubbleLayer, top, this.banner);
    root.appendChild(this.el);
    this.refresh();
  }

  private cycleTime() {
    const order: TOD[] = ['day', 'evening', 'night'];
    this.setTime(order[(order.indexOf(this.tod) + 1) % 3]);
  }

  setTime(t: TOD) {
    this.tod = t;
    this.onTime?.(t);
    this.refresh();
    const [ja, en] = TOD_LABEL[t];
    this.place({ text: ja, romaji: { day: 'hiru', evening: 'yūgata', night: 'yoru' }[t], en });
  }

  refresh() {
    this.todBtn.innerHTML = `<svg viewBox="0 0 24 24" class="icon" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${TOD_ICON[this.tod]}</svg>`;
    clear(this.wordBtn);
    this.wordBtn.append(h('b', { class: 'ja' }, 'ことば'), h('span', null, `${this.book.heard.size}/${this.pack.words.length}`));
    clear(this.goalBtn);
    this.goalBtn.append(h('b', { class: 'ja' }, 'やること'), h('span', null, `${this.book.goals.size}/${this.pack.goals.length}`));
  }

  place(p: { text: string; romaji: string; en: string }) {
    this.banner.replaceChildren(h('div', { class: 'jp' }, p.text), h('div', { class: 'sub' }, `${p.romaji} · ${p.en}`));
    this.banner.classList.remove('show');
    void this.banner.offsetWidth;
    this.banner.classList.add('show');
  }

  newWord(w: Word) {
    pop();
    this.toast(h('div', { class: 'wtoast', onclick: () => this.speech.speak(w.text, { voice: { pitch: 1, rate: 1 } }, true) },
      h('small', null, this.pack.ui.newWord + ' New word'),
      h('div', null, h('b', null, w.text), h('span', null, `${w.romaji} · ${w.en}`)),
    ));
    this.refresh();
  }

  goalDone(id: string) {
    const g = this.pack.goals.find((x) => x.id === id);
    if (!g) return;
    this.toast(h('div', { class: 'wtoast goal' }, h('small', null, 'やること クリア！ Done'), h('div', null, h('b', null, g.text), h('span', null, g.en))));
    this.refresh();
  }

  /** Notifications come one at a time, never stacked. */
  private toast(el: HTMLElement) {
    if (this.queue.length > 3) this.queue.shift();
    this.queue.push(el);
    if (!this.showing) this.nextToast();
  }
  private nextToast() {
    const el = this.queue.shift();
    this.showing = el ?? null;
    if (!el) return;
    el.style.top = 'calc(var(--safe-t) + 66px)';
    this.el.appendChild(el);
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => { el.remove(); this.nextToast(); }, 350);
    }, 2400);
  }

  /** A small floating word over a thing in the world. */
  label(pos: THREE.Vector3, w: Word, ms = 2600, extra?: string) {
    // keep it calm: at most two labels on screen
    while (this.labels.length >= 2) this.labels.shift()!.el.remove();
    const el = h('div', { class: 'wlabel', onclick: () => this.speech.speak(w.text, { voice: { pitch: 1, rate: 1 } }, true) },
      h('b', null, w.text), h('span', null, `${w.romaji} · ${w.en}`), extra ? h('em', null, extra) : null);
    this.labelLayer.appendChild(el);
    this.labels.push({ el, pos: pos.clone(), until: performance.now() + ms });
  }

  /** Soft dark edges while moving or turning: steadies the eyes (0..1). */
  setVignette(v: number) {
    const q = Math.round(v * 50) / 50;
    if (q === this.vigShown) return;
    this.vigShown = q;
    this.vignette.style.opacity = String(q);
  }

  /** Small speech-bubble over the cat ("にゃー"). */
  update() {
    const now = performance.now();
    const w = this.el.clientWidth, hh = this.el.clientHeight;
    const v = new THREE.Vector3();
    this.labels = this.labels.filter((l) => {
      if (now > l.until) { l.el.remove(); return false; }
      v.copy(l.pos).project(this.camera);
      l.el.style.visibility = v.z > 1 ? 'hidden' : 'visible';
      l.el.style.opacity = String(Math.min(1, (l.until - now) / 400));
      l.el.style.transform = `translate(${(v.x * 0.5 + 0.5) * w}px, ${(-v.y * 0.5 + 0.5) * hh}px) translate(-50%, -100%)`;
      return true;
    });
  }

  // ---- sheets -------------------------------------------------------------------
  private sheet(title: string, sub: string, body: HTMLElement) {
    this.closeSheets();
    this.onPause?.(true);
    const close = () => { this.closeSheets(); this.onPause?.(false); };
    const scrim = h('div', { class: 'scrim', onclick: close });
    const m = h('div', { class: 'modal tsheet', role: 'dialog' },
      h('div', { class: 'grab' }),
      h('div', { class: 'tsheet-h' }, h('h2', null, title, h('small', null, sub)), h('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: close }, icon('close'))),
      h('div', { class: 'scroll' }, body),
    );
    this.el.append(scrim, m);
  }
  closeSheets() {
    this.el.querySelectorAll('.scrim, .modal').forEach((e) => e.remove());
  }

  wordSheet() {
    const body = h('div');
    body.append(h('p', { class: 'lead' }, `You have heard ${this.book.heard.size} of ${this.pack.words.length} words. Get close to people and things to hear more. Tap a word to hear it.`));
    for (const place of ['cafe', 'konbini', 'park', 'town', 'cat', 'phrase'] as const) {
      const list = this.pack.words.filter((w) => w.place === place);
      const got = list.filter((w) => this.book.heard.has(w.id)).length;
      const [ja, en] = PLACE_TITLES[place];
      body.append(h('div', { class: 'sec-h', style: { marginTop: '14px' } }, h('h3', null, ja, h('small', null, en)), h('small', { class: 'muted tiny' }, `${got}/${list.length}`)));
      const grid = h('div', { class: 'wgrid' });
      for (const w of list) {
        const n = this.book.heard.get(w.id) ?? 0;
        grid.append(n
          ? h('button', { class: 'wcard', onclick: () => this.speech.speak(w.text, { voice: { pitch: 1, rate: 1 } }, true) }, h('b', null, w.text), h('span', null, w.romaji), h('em', null, w.en), h('i', null, '×' + n))
          : h('div', { class: 'wcard locked' }, h('b', null, '？？？'), h('span', null, ' '), h('em', null, 'not heard yet')));
      }
      body.append(grid);
    }
    this.sheet(this.pack.ui.wordbook, this.pack.ui.wordbookEn, body);
  }

  goalSheet() {
    const body = h('div');
    for (const g of this.pack.goals) {
      const done = this.book.goals.has(g.id);
      body.append(h('div', { class: 'goal-row' + (done ? ' done' : '') }, h('i', null, done ? '✓' : ''), h('div', null, h('b', null, g.text), h('span', null, `${g.romaji} · ${g.en}`))));
    }
    this.sheet(this.pack.ui.goals, this.pack.ui.goalsEn, body);
  }

  menu() {
    const s = this.speech.settings;
    const sw = (label: string, sub: string, val: boolean, set: (v: boolean) => void) => {
      const b = h('button', { class: 'switch', role: 'switch', 'aria-checked': String(val), 'aria-label': label });
      b.addEventListener('click', () => { const v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', String(v)); set(v); this.speech.saveSettings(); });
      return h('div', { class: 'toggle-row' }, h('div', null, h('b', null, label), h('div', { class: 'tiny muted' }, sub)), b);
    };
    const body = h('div', null,
      h('div', { class: 'tmenu-btns' },
        h('button', { class: 'pill soft', onclick: () => this.wordSheet() }, 'ことばノート · Word book'),
        h('button', { class: 'pill soft', onclick: () => this.goalSheet() }, 'やること · Things to do'),
        h('button', { class: 'pill soft', onclick: () => { this.closeSheets(); this.onPause?.(false); this.onChooseCat?.(); } }, 'ほかの ねこ · Choose another cat'),
        h('button', { class: 'pill soft', onclick: () => { this.closeSheets(); this.onPause?.(false); this.onExit?.(); } }, 'ねこを つくる · Back to the cat studio'),
      ),
      h('div', { class: 'sec', style: { marginTop: '10px' } },
        sw('Romaji', 'Show how to say each line', s.romaji, (v) => (s.romaji = v)),
        sw('English', 'Show translations', s.english, (v) => (s.english = v)),
        sw('Voices', this.speech.canSpeak ? 'People speak Japanese out loud' : 'Not supported in this browser', s.voice, (v) => (s.voice = v)),
      ),
      h('div', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h3', null, 'Sound', h('small', null, 'おと'))), this.volumes()),
      h('div', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h3', null, 'Time of day', h('small', null, 'じかん'))), this.timeSeg()),
      h('div', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h3', null, 'Town', h('small', null, 'まち'))),
        h('div', { class: 'town-pick' },
          h('div', { class: 'tp on' }, h('b', null, `${this.pack.townName}`), h('span', null, `${this.pack.townNameEn} · ${this.pack.name} ${this.pack.nameEn}`)),
          h('div', { class: 'tp' }, h('b', null, 'More towns'), h('span', null, 'Other languages coming later')),
        )),
    );
    this.sheet('メニュー', 'Menu', body);
  }

  private volumes() {
    audio.unlock();
    const v = audio.vol;
    const row = (label: string, ja: string, key: 'music' | 'sfx' | 'voice', test: () => void) => {
      const r = h('input', { type: 'range', min: '0', max: '100', step: '1', value: String(Math.round(v[key] * 100)), 'aria-label': label + ' volume' }) as HTMLInputElement;
      let last = 0;
      r.style.setProperty('--p', r.value + '%');
      r.addEventListener('input', () => {
        v[key] = Number(r.value) / 100;
        r.style.setProperty('--p', r.value + '%');
        audio.applyVolumes();
        const now = performance.now();
        if (now - last > 350) { last = now; test(); }
      });
      return h('label', { class: 'vol-row' }, h('div', null, h('b', null, label), h('small', null, ja)), r);
    };
    const mute = h('button', { class: 'switch', role: 'switch', 'aria-checked': String(!v.muted), 'aria-label': 'Sound on' });
    mute.addEventListener('click', () => {
      v.muted = !v.muted;
      mute.setAttribute('aria-checked', String(!v.muted));
      audio.applyVolumes();
    });
    return h('div', null,
      h('div', { class: 'toggle-row' }, h('div', null, h('b', null, 'Sound'), h('div', { class: 'tiny muted' }, 'Music, town sounds and voices')), mute),
      row('Music', 'おんがく', 'music', () => {}),
      row('Sounds', 'こうかおん', 'sfx', () => pop()),
      row('Voices', 'こえ', 'voice', () => this.speech.speak('こんにちは', { voice: { pitch: 1, rate: 1 } }, true)),
    );
  }

  private timeSeg() {
    const seg = h('div', { class: 'seg' });
    for (const t of ['day', 'evening', 'night'] as TOD[]) {
      const [ja, en] = TOD_LABEL[t];
      seg.append(h('button', { 'aria-pressed': String(this.tod === t), onclick: (e: Event) => {
        this.setTime(t);
        for (const b of seg.children) b.setAttribute('aria-pressed', 'false');
        (e.currentTarget as HTMLElement).setAttribute('aria-pressed', 'true');
      } }, `${ja} · ${en}`));
    }
    return seg;
  }

  help(touch: boolean) {
    const body = h('div', { class: 'help' },
      h('p', { class: 'lead' }, 'You are a cat in a small Japanese town. Wander into the café, the convenience store and the park. Listen to people talk, and knock things over to hear what they are called.'),
      touch
        ? h('ul', null,
          h('li', null, h('b', null, 'Walk: '), 'use the stick in the bottom-left corner. Up walks forward, left and right turn, down turns around.'),
          h('li', null, h('b', null, 'Look around: '), 'drag anywhere else. The camera glides back behind your cat when you let go. Pinch to zoom.'),
          h('li', null, h('b', null, 'ジャンプ Jump: '), 'when a paw mark appears, the cat leaps right there'),
          h('li', null, h('b', null, 'パンチ Swat: '), 'hits whatever the little arrow points at'),
          h('li', null, h('b', null, '••• More: '), 'run on/off, meow, sit, loaf, lie down, stretch, roll'),
          h('li', null, h('b', null, 'Tap anything '), 'to hear what it is called'))
        : h('ul', null,
          h('li', null, h('b', null, 'Walk: '), 'W / ↑ forward, A D / ← → turn, S / ↓ turn around. Hold Shift to run.'),
          h('li', null, h('b', null, 'Look around: '), 'drag with the mouse, scroll to zoom'),
          h('li', null, h('b', null, 'Space '), 'jump to the paw mark · ', h('b', null, 'F '), 'swat · ', h('b', null, 'M '), 'meow'),
          h('li', null, h('b', null, '1–5 '), 'sit, loaf, lie down, stretch, roll'),
          h('li', null, h('b', null, 'Click anything '), 'to hear what it is called')),
      h('p', { class: 'lead' }, 'Sit still next to someone and they might pet you. The sun button changes day, evening and night. Sound and volume are in the menu.'),
      h('button', { class: 'pill primary', style: { width: '100%', marginTop: '8px' }, onclick: () => { this.closeSheets(); this.onPause?.(false); } }, 'いってきます！ Let’s go'),
    );
    this.sheet('ようこそ！', `Welcome to ${this.pack.townNameEn}`, body);
  }

  dispose() {
    this.el.remove();
  }
}
