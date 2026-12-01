import * as THREE from 'three';
import type { LanguagePack, Word } from '../lang/types';
import { clear, h, icon } from '../ui/dom';
import type { Speech } from './speech';
import type { WordBook } from './wordbook';
import { pop } from './sfx';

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
  private toastQ: HTMLElement[] = [];
  onExit?: () => void;
  onChooseCat?: () => void;
  onPause?: (paused: boolean) => void;

  constructor(root: HTMLElement, private pack: LanguagePack, private book: WordBook, private speech: Speech, private camera: THREE.Camera) {
    this.labelLayer = h('div', { class: 'tlayer' });
    this.bubbleLayer = h('div', { class: 'tlayer' });
    this.banner = h('div', { class: 'place-banner' });
    this.wordBtn = h('button', { class: 'hud-pill glass', onclick: () => this.wordSheet() });
    this.goalBtn = h('button', { class: 'hud-pill glass', onclick: () => this.goalSheet() });
    const top = h('div', { class: 'town-top' },
      h('button', { class: 'icon-btn glass', 'aria-label': 'Menu', onclick: () => this.menu() }, icon('menu')),
      h('div', { class: 'grow' }),
      this.goalBtn,
      this.wordBtn,
    );
    this.el = h('div', { class: 'town-ui' }, this.labelLayer, this.bubbleLayer, top, this.banner);
    root.appendChild(this.el);
    this.refresh();
  }

  refresh() {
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

  private toast(el: HTMLElement) {
    this.el.appendChild(el);
    this.toastQ.push(el);
    this.layoutToasts();
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => { el.remove(); this.toastQ = this.toastQ.filter((t) => t !== el); this.layoutToasts(); }, 350);
    }, 3200);
  }
  private layoutToasts() {
    this.toastQ.forEach((t, i) => (t.style.top = `calc(var(--safe-t) + ${66 + i * 66}px)`));
  }

  /** A small floating word over a thing in the world. */
  label(pos: THREE.Vector3, w: Word, ms = 2600) {
    const el = h('div', { class: 'wlabel', onclick: () => this.speech.speak(w.text, { voice: { pitch: 1, rate: 1 } }, true) }, h('b', null, w.text), h('span', null, `${w.romaji} · ${w.en}`));
    this.labelLayer.appendChild(el);
    this.labels.push({ el, pos: pos.clone(), until: performance.now() + ms });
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
      h('div', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h3', null, 'Town', h('small', null, 'まち'))),
        h('div', { class: 'town-pick' },
          h('div', { class: 'tp on' }, h('b', null, `${this.pack.townName}`), h('span', null, `${this.pack.townNameEn} · ${this.pack.name} ${this.pack.nameEn}`)),
          h('div', { class: 'tp' }, h('b', null, 'More towns'), h('span', null, 'Other languages coming later')),
        )),
    );
    this.sheet('メニュー', 'Menu', body);
  }

  help(touch: boolean) {
    const body = h('div', { class: 'help' },
      h('p', { class: 'lead' }, 'You are a cat in a small Japanese town. Wander into the café, the convenience store and the park. Listen to people talk, and knock things over to hear what they are called.'),
      touch
        ? h('ul', null, h('li', null, h('b', null, 'Move: '), 'touch and drag on the left side'), h('li', null, h('b', null, 'Run: '), 'push the stick all the way'), h('li', null, h('b', null, 'Look around: '), 'drag on the right side, pinch to zoom'), h('li', null, h('b', null, 'Buttons: '), 'jump onto counters, swat things, roll, meow'))
        : h('ul', null, h('li', null, h('b', null, 'Move: '), 'WASD or arrow keys, Shift to run'), h('li', null, h('b', null, 'Look around: '), 'drag with the mouse, scroll to zoom'), h('li', null, h('b', null, 'Space '), 'jump · ', h('b', null, 'F '), 'swat · ', h('b', null, 'R '), 'roll · ', h('b', null, 'M '), 'meow')),
      h('p', { class: 'lead' }, 'Sit still next to someone and they might pet you.'),
      h('button', { class: 'pill primary', style: { width: '100%', marginTop: '8px' }, onclick: () => { this.closeSheets(); this.onPause?.(false); } }, 'いってきます！ Let’s go'),
    );
    this.sheet('ようこそ！', `Welcome to ${this.pack.townNameEn}`, body);
  }

  dispose() {
    this.el.remove();
  }
}
