import type { App } from '../app/app';
import { DesignMeta, storage } from '../app/storage';
import { Preset, PRESETS, JP_NAMES } from '../cat/presets';
import type { Layers } from '../cat/catRig';
import type { CatParams } from '../cat/params';
import { clear, h, icon, toast } from './dom';
import { meowSound, StudioUI } from './studio';

interface Snapshot {
  params: CatParams;
  layers: Record<keyof Layers, Float32Array>;
  design: App['design'];
  history: unknown;
}

function snapshot(app: App): Snapshot {
  const L = app.rig.layers;
  return {
    params: { ...app.rig.params },
    layers: { color: L.color.slice(), pattern: L.pattern.slice(), fur: L.fur.slice(), comb: L.comb.slice(), sculpt: L.sculpt.slice() },
    design: { ...app.design },
    history: null,
  };
}
function restore(app: App, s: Snapshot) {
  const L = app.rig.layers;
  (Object.keys(s.layers) as (keyof Layers)[]).forEach((k) => L[k].set(s.layers[k]));
  app.rig.params = { ...s.params };
  app.rig.markLayers(['color', 'pattern', 'fur', 'comb']);
  app.rig.apply(true);
  app.design = { ...s.design };
  app.onDesignChange.forEach((f) => f());
}

const presetThumbs = new Map<string, string>();
let thumbJob: Promise<void> | null = null;
/** Render starter-cat thumbnails one at a time (calls onEach as each is ready). */
function thumbsForPresets(app: App, onEach?: (id: string, url: string) => void) {
  for (const [id, url] of presetThumbs) onEach?.(id, url);
  const missing = PRESETS.filter((p) => !presetThumbs.has(p.id));
  if (!missing.length) return Promise.resolve();
  if (thumbJob) return thumbJob.then(() => { for (const [id, url] of presetThumbs) onEach?.(id, url); });
  thumbJob = (async () => {
    const { applyCoat } = await import('../cat/coat');
    const pose = app.anim.pose;
    for (const p of missing) {
      await new Promise((r) => setTimeout(r, 30));
      const snap = snapshot(app);
      app.rig.params = { ...p.params };
      applyCoat(app.rig, p.coat, app.rig.params);
      app.rig.apply(true);
      const url = app.thumbnail(256);
      presetThumbs.set(p.id, url);
      restore(app, snap);
      app.setPose(pose);
      onEach?.(p.id, url);
    }
    thumbJob = null;
  })();
  return thumbJob;
}

export class Overlays {
  layer: HTMLElement;
  private fpsEl: HTMLElement | null = null;

  constructor(private app: App, private studio: StudioUI, root: HTMLElement) {
    this.layer = root;
    studio.onMenu = () => this.menu();
    studio.onSave = () => this.saveSheet();
    studio.onPlay = () => this.player();
    app.onModeChange.push((m) => {
      if (m === 'studio') { this.studio.el.hidden = false; this.studio.setTab(this.studio.tab); this.studio.refreshValues(); }
      else this.studio.el.hidden = true;
    });
  }

  private close() {
    this.layer.querySelectorAll('.scrim, .modal, .drawer').forEach((e) => e.remove());
  }

  private scrim() {
    const s = h('div', { class: 'scrim', onclick: () => this.close() });
    this.layer.append(s);
    return s;
  }

  // ---- menu -----------------------------------------------------------------
  menu() {
    this.close();
    this.scrim();
    const app = this.app;
    const nav = (ic: string, title: string, sub: string, fn: () => void) =>
      h('button', { class: 'navitem', onclick: () => { this.close(); fn(); } }, icon(ic), h('div', null, h('b', null, title), h('span', null, sub)));
    const quality = h('div', { class: 'seg' });
    const q = [['Low', 6], ['Medium', 12], ['High', 20]] as const;
    for (const [label, n] of q) {
      quality.append(h('button', { 'aria-pressed': String(app.rig.shells.length === n), onclick: (e: Event) => {
        app.rig.setShellCount(n);
        app.rig.apply();
        for (const b of quality.children) b.setAttribute('aria-pressed', 'false');
        (e.currentTarget as HTMLElement).setAttribute('aria-pressed', 'true');
      } }, label));
    }
    const d = h('div', { class: 'drawer' },
      h('div', { class: 'brand' }, h('div', { class: 'logo' }, icon('cat')), h('div', null, h('b', null, 'LangCat'), h('span', null, 'ねこのまち · learn Japanese as a cat'))),
      nav('cat', 'Cat studio', 'Sculpt, paint and groom', () => {}),
      nav('grid', 'My cats', 'Saved designs and starters', () => this.gallery()),
      nav('town', 'Play in town', 'Choose a cat and explore ひだまり ちょう', () => this.player()),
      h('div', { class: 'sec', style: { marginTop: '8px' } },
        h('div', { class: 'sec-h' }, h('h3', null, 'Fur quality'), h('small', { class: 'muted tiny' }, 'lower = smoother on older phones')),
        quality,
        this.fpsToggle(),
      ),
      h('div', { class: 'roadmap' },
        h('h4', null, 'Build plan'),
        step('done', '1', 'Cat studio', 'Shape, paint, fur, eyes, poses, save'),
        step('done', '2', 'Town · まち', 'Café, konbini and park to explore'),
        step('done', '3', 'People & dialogue', 'Ordering, shopping, directions, in Japanese'),
        step('done', '4', 'Objects', 'Knock things over, hear their names'),
        step('now', '5', 'Next', 'More places, lessons, other towns & languages'),
      ),
    );
    this.layer.append(d);
  }

  private fpsToggle() {
    const on = !!this.fpsEl;
    const sw = h('button', { class: 'switch', role: 'switch', 'aria-checked': String(on), 'aria-label': 'Show frame rate' });
    sw.addEventListener('click', () => {
      const v = sw.getAttribute('aria-checked') !== 'true';
      sw.setAttribute('aria-checked', String(v));
      if (v) {
        this.fpsEl = h('div', { class: 'fps' });
        this.layer.append(this.fpsEl);
        const tick = () => {
          if (!this.fpsEl) return;
          this.fpsEl.textContent = `${this.app.fps} fps · ${this.app.rig.vcount.toLocaleString()} verts · ${this.app.rig.shells.length} fur layers`;
          setTimeout(tick, 500);
        };
        tick();
      } else {
        this.fpsEl?.remove();
        this.fpsEl = null;
      }
    });
    return h('div', { class: 'toggle-row' }, h('div', null, h('b', null, 'Show frame rate')), sw);
  }

  // ---- save -------------------------------------------------------------------
  saveSheet() {
    this.close();
    this.scrim();
    const app = this.app;
    const d = app.design;
    const name = h('input', { type: 'text', value: d.name, maxlength: '24', id: 'cat-name', autocomplete: 'off' }) as HTMLInputElement;
    const ja = h('input', { type: 'text', value: d.nameJa, maxlength: '16', id: 'cat-name-ja', autocomplete: 'off', placeholder: 'e.g. もち' }) as HTMLInputElement;
    let meaning = d.meaning;
    let lineup = d.inLineup;
    const picks = h('div', { class: 'namepicks' });
    for (const n of JP_NAMES) {
      picks.append(h('button', { class: 'namepick', 'aria-pressed': String(n.ja === d.nameJa), onclick: (e: Event) => {
        name.value = n.romaji; ja.value = n.ja; meaning = n.meaning;
        for (const b of picks.children) b.setAttribute('aria-pressed', 'false');
        (e.currentTarget as HTMLElement).setAttribute('aria-pressed', 'true');
      } }, h('b', null, n.ja), h('span', null, `${n.romaji} · ${n.meaning}`)));
    }
    const sw = h('button', { class: 'switch', role: 'switch', 'aria-checked': String(lineup), 'aria-label': 'Show in player lineup' });
    sw.addEventListener('click', () => { lineup = !lineup; sw.setAttribute('aria-checked', String(lineup)); });
    const status = h('div', { class: 'tiny muted', style: { marginTop: '10px' } },
      storage.kind === 'cloud' ? 'Saved to this artifact, so it is there on every device.' : 'Saved in this browser.');
    const doSave = async (asNew: boolean, btn: HTMLButtonElement) => {
      btn.disabled = true;
      btn.textContent = 'Saving…';
      try {
        if (ja.value !== d.nameJa && !JP_NAMES.some((n) => n.ja === ja.value)) meaning = '';
        const saved = await app.save({ name: name.value, nameJa: ja.value, meaning, inLineup: lineup, asNew });
        this.close();
        toast(this.layer, `Saved ${saved.name}${saved.nameJa ? ' · ' + saved.nameJa : ''}`);
      } catch (err) {
        btn.disabled = false;
        btn.textContent = 'Try again';
        status.textContent = 'Could not save: ' + (err instanceof Error ? err.message : String(err));
      }
    };
    const saveBtn = h('button', { class: 'pill primary' }, d.id ? 'Save changes' : 'Save cat') as HTMLButtonElement;
    saveBtn.addEventListener('click', () => doSave(false, saveBtn));
    const asNewBtn = h('button', { class: 'pill soft' }, 'Save as new') as HTMLButtonElement;
    asNewBtn.addEventListener('click', () => doSave(true, asNewBtn));
    const m = h('div', { class: 'modal', role: 'dialog', 'aria-label': 'Save cat' },
      h('div', { class: 'grab' }),
      h('h2', null, 'Name your cat', h('small', null, 'なまえ')),
      h('div', { class: 'scroll' },
        h('div', { class: 'field' }, h('label', { for: 'cat-name' }, 'Name'), name),
        h('div', { class: 'field' }, h('label', { for: 'cat-name-ja' }, 'In Japanese'), ja),
        h('div', { class: 'field' }, h('label', null, 'Or pick a Japanese name'), picks),
        h('div', { class: 'toggle-row' }, h('div', null, h('b', null, 'Show in player lineup'), h('div', { class: 'tiny muted' }, 'Players can choose this cat at the start')), sw),
        status,
      ),
      h('div', { class: 'row-btns' }, d.id ? asNewBtn : null, saveBtn),
    );
    this.layer.append(m);
  }

  // ---- gallery ----------------------------------------------------------------
  async gallery() {
    const app = this.app;
    const g = h('div', { class: 'gallery' });
    const body = h('div', { class: 'scroll' }, h('p', { class: 'muted' }, 'Loading…'));
    g.append(
      h('header', null,
        h('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: () => g.remove() }, icon('close')),
        h('h2', null, 'My cats', h('small', null, 'ねこ')),
        h('button', { class: 'pill sky', onclick: () => { g.remove(); this.player(); } }, icon('play'), 'Preview'),
      ),
      body,
    );
    this.layer.append(g);
    const render = async () => {
      const list = await storage.list();
      clear(body);
      body.append(h('div', { class: 'gal-sub' }, 'Saved designs', h('small', null, storage.kind === 'cloud' ? 'synced to this artifact' : 'in this browser')));
      if (!list.length) {
        body.append(h('div', { class: 'empty' }, h('b', null, 'No saved cats yet'), 'Design a cat in the studio and tap Save. Saved cats can be offered to players at the start of the game.'));
      } else {
        const grid = h('div', { class: 'catgrid' });
        for (const d of list.sort((a, b) => b.updatedAt - a.updatedAt)) grid.append(this.catCard(d, g, render));
        body.append(grid);
      }
      body.append(h('div', { class: 'gal-sub' }, 'Start from a starter cat', h('small', null, 'each name is a Japanese word')));
      const sg = h('div', { class: 'catgrid' });
      for (const p of PRESETS) {
        sg.append(h('button', { class: 'catcard', onclick: () => {
          app.loadPreset(p);
          g.remove();
          toast(this.layer, `New cat from ${p.name} · ${p.nameJa}`);
        } },
        h('img', { class: 'thumb', 'data-preset': p.id, src: presetThumbs.get(p.id) ?? EMPTY_IMG, alt: '' }),
        h('div', { class: 'meta' }, h('b', null, `${p.nameJa} ${p.name}`), h('span', null, `“${p.meaning}”`))));
      }
      body.append(sg);
      thumbsForPresets(app, (id, url) => {
        const img = sg.querySelector(`img[data-preset="${id}"]`) as HTMLImageElement | null;
        if (img) img.src = url;
      });
    };
    render();
  }

  private catCard(d: DesignMeta, g: HTMLElement, rerender: () => void) {
    const app = this.app;
    const card = h('div', { class: 'catcard' });
    const open = async () => {
      if (await app.loadDesign(d.id)) {
        g.remove();
        toast(this.layer, `Editing ${d.name}`);
      }
    };
    const menuBtn = h('button', { class: 'more', 'aria-label': 'More' }, icon('more'));
    menuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      card.querySelector('.catmenu')?.remove();
      let confirmDel = false;
      const del = h('button', { class: 'danger' }, 'Delete');
      del.addEventListener('click', async () => {
        if (!confirmDel) { confirmDel = true; del.textContent = 'Tap again to delete'; return; }
        await storage.remove(d.id);
        if (app.design.id === d.id) app.design.id = null;
        rerender();
      });
      const menu = h('div', { class: 'catmenu' },
        h('button', { onclick: open }, 'Edit in studio'),
        h('button', { onclick: async () => { await storage.setLineup(d.id, !d.inLineup); rerender(); } }, d.inLineup ? 'Remove from lineup' : 'Add to player lineup'),
        h('button', { onclick: async () => {
          const full = await storage.get(d.id);
          if (full) {
            const { newId } = await import('../app/storage');
            await storage.put({ ...full, id: newId(), name: full.name + ' 2', createdAt: Date.now(), updatedAt: Date.now() });
            rerender();
          }
        } }, 'Duplicate'),
        del,
      );
      card.append(menu);
      const off = (ev: Event) => { if (!menu.contains(ev.target as Node)) { menu.remove(); removeEventListener('pointerdown', off, true); } };
      setTimeout(() => addEventListener('pointerdown', off, true), 0);
    });
    card.append(
      h('button', { onclick: open, style: { display: 'contents' } },
        h('img', { class: 'thumb', src: d.thumb, alt: d.name }),
        h('div', { class: 'meta' }, h('b', null, `${d.nameJa ? d.nameJa + ' ' : ''}${d.name}`), h('span', null, d.meaning ? `“${d.meaning}”` : new Date(d.updatedAt).toLocaleDateString()))),
      menuBtn,
    );
    if (d.inLineup) card.append(h('span', { class: 'lineup' }, 'In game'));
    return card;
  }

  // ---- player preview ---------------------------------------------------------
  async player() {
    const app = this.app;
    const snap = snapshot(app);
    const prevPose = app.anim.pose;
    const prevTurn = app.turntable;
    app.mode = 'player';
    app.editable = false;
    this.studio.el.hidden = true;
    this.studio.updateInsets();
    app.stage.insets = { right: 0, bottom: 250 };
    app.turntable = false;
    app.setPose('happy');

    const saved = (await storage.list()).filter((d) => d.inLineup).sort((a, b) => b.updatedAt - a.updatedAt);
    await thumbsForPresets(app);
    type Option = { kind: 'saved'; d: DesignMeta } | { kind: 'preset'; p: Preset };
    // your own cats first, then the starter cats
    const options: Option[] = [...saved.map((d) => ({ kind: 'saved' as const, d })), ...PRESETS.map((p) => ({ kind: 'preset' as const, p }))];
    const startAt = Math.max(0, options.findIndex((o) => o.kind === 'saved' && o.d.id === app.design.id));

    const ui = h('div', { class: 'player' });
    const speakBtn = h('button', { class: 'say', 'aria-label': 'Hear it in Japanese' }, icon('speaker'));
    speakBtn.addEventListener('click', () => speak('どの ねこ に する？'));
    const q = h('div', { class: 'npcq' },
      h('div', { class: 'who' }, 'Café owner · カフェのマスター'),
      h('div', { class: 'jp' }, 'どの ねこ に する？'),
      h('div', { class: 'ro', style: { color: '#ffcfae', fontSize: '13px', fontWeight: '700' } }, 'Dono neko ni suru?'),
      h('div', { class: 'en' }, 'Which cat will you be?'),
      speakBtn,
    );
    const carousel = h('div', { class: 'carousel' });
    const nameLine = h('div', { style: { textAlign: 'center', fontWeight: '800', fontSize: '22px', color: '#2f2420', textShadow: '0 1px 0 #fff' } });
    const choose = async (i: number) => {
      const o = options[i];
      const cards = carousel.querySelectorAll('.pcard:not(.make)');
      cards.forEach((b) => b.setAttribute('aria-pressed', 'false'));
      cards[i]?.setAttribute('aria-pressed', 'true');
      (cards[i] as HTMLElement)?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      if (o.kind === 'saved') await app.loadDesign(o.d.id);
      else app.loadPreset(o.p);
      app.setPose('happy');
      const nm = o.kind === 'saved' ? o.d : o.p;
      nameLine.textContent = `${nm.nameJa ? nm.nameJa + ' · ' : ''}${nm.name}`;
      app.anim.play('meow');
    };
    options.forEach((o, i) => {
      const nm = o.kind === 'saved' ? o.d : o.p;
      const src = o.kind === 'saved' ? o.d.thumb : presetThumbs.get(o.p.id) ?? '';
      carousel.append(h('button', { class: 'pcard', onclick: () => choose(i) }, h('img', { src, alt: '' }), h('b', null, nm.nameJa || nm.name), h('span', null, nm.name)));
    });
    const exit = () => {
      ui.remove();
      app.mode = 'studio';
      this.studio.el.hidden = false;
      restore(app, snap);
      app.turntable = prevTurn;
      this.studio.setTab(this.studio.tab);
      app.setPose(prevPose);
      this.studio.refreshValues();
    };
    const pick = h('button', { class: 'pill primary', onclick: async () => {
      meowSound();
      ui.remove();
      app.turntable = prevTurn;
      app.mode = 'studio';
      await this.playTown();
    } }, 'この こ に する！ This one');
    const make = h('button', { class: 'pcard make', onclick: () => { exit(); } }, h('div', { class: 'plus' }, icon('plus')), h('b', null, 'つくる'), h('span', null, 'Make your own'));
    carousel.prepend(make);
    ui.append(
      h('div', { class: 'top' }, h('button', { class: 'icon-btn glass', 'aria-label': 'Back to studio', onclick: exit }, icon('close')), q),
      h('div', { class: 'spacer' }),
      h('div', { class: 'bottom' }, nameLine, carousel, h('div', { class: 'cta' }, pick)),
    );
    this.layer.append(ui);
    const THREE = await import('three');
    app.stage.focus(new THREE.Vector3(0, 0.45, -0.05), app.stage.fitDistance(0.66), new THREE.Vector3(0.45, 0.2, 0.87).normalize());
    choose(startAt);
  }

  /** Drop the current cat into the town (with a short loading card the first time). */
  async playTown() {
    const app = this.app;
    this.studio.el.hidden = true;
    const card = h('div', { class: 'loading', style: { opacity: '1' } },
      h('h1', null, 'まちへ いこう'),
      h('div', { class: 'sub' }, `${'ひだまり ちょう'} · heading into town`),
      h('div', { class: 'bar' }, h('i', { style: { width: '10%' } })),
    );
    this.layer.append(card);
    const bar = card.querySelector('.bar i') as HTMLElement;
    try {
      await app.enterTown((p) => (bar.style.width = Math.round(10 + p * 90) + '%'));
    } catch (err) {
      console.error(err);
      card.remove();
      this.studio.el.hidden = false;
      toast(this.layer, 'Sorry, the town could not load on this device.');
      return;
    }
    card.style.opacity = '0';
    setTimeout(() => card.remove(), 500);
    const town = app.town!;
    town.ui.onExit = () => app.exitTown();
    town.ui.onChooseCat = () => { app.exitTown(); this.player(); };
  }

  /** Title screen shown after loading. */
  title() {
    const t = h('div', { class: 'title' },
      h('div', { class: 'title-card' },
        h('h1', null, 'LangCat'),
        h('p', { class: 'tag' }, h('span', { class: 'ja' }, 'ねこに なって、にほんごを きこう'), h('span', null, 'Be a cat in a little Japanese town. Learn by listening.')),
        h('button', { class: 'pill primary big', onclick: () => { t.remove(); this.player(); } }, icon('play'), 'あそぶ · Play'),
        h('button', { class: 'pill soft big', onclick: () => { t.remove(); this.studio.el.hidden = false; this.studio.setTab('shape'); } }, icon('paint'), 'ねこを つくる · Make your cat'),
        h('div', { class: 'town-chip' }, h('b', null, 'ひだまり ちょう'), h('span', null, 'Japanese · more towns and languages later')),
      ),
    );
    this.studio.el.hidden = true;
    this.layer.append(t);
  }
}

const EMPTY_IMG = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

function step(state: string, n: string, title: string, sub: string) {
  return h('div', { class: 'step ' + state }, h('i', null, state === 'done' ? '✓' : n), h('div', null, h('b', null, title), h('span', null, sub)));
}

function speak(text: string) {
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ja-JP';
    u.rate = 0.85;
    const v = speechSynthesis.getVoices().find((v) => v.lang.startsWith('ja'));
    if (v) u.voice = v;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch {
    /* speech not available */
  }
}
