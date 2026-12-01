import * as THREE from 'three';
import type { App, RegionInfo } from '../app/app';
import { BRUSH_TOOLS, REGION_DRAG, ToolId } from '../app/tools';
import type { PoseName, ActionName } from '../cat/animator';
import { COAT_KINDS, CoatKind, CoatRecipe } from '../cat/coat';
import {
  COAT_SWATCHES, COLOR_PARAMS, IRIS_SWATCHES, NOSE_SWATCHES, NUM_PARAMS, PATTERN_NAMES, PINK_SWATCHES, WHISKER_SWATCHES,
  col, num, NumParam, ParamGroup,
} from '../cat/params';
import { clear, h, icon } from './dom';

export type TabId = 'shape' | 'paint' | 'fur' | 'eyes' | 'face' | 'pose';

const TABS: { id: TabId; label: string; icon: string }[] = [
  { id: 'shape', label: 'Shape', icon: 'shape' },
  { id: 'paint', label: 'Paint', icon: 'paint' },
  { id: 'fur', label: 'Fur', icon: 'fur' },
  { id: 'eyes', label: 'Eyes', icon: 'eye' },
  { id: 'face', label: 'Face', icon: 'face' },
  { id: 'pose', label: 'Pose', icon: 'pose' },
];

const TOOL_INFO: Partial<Record<ToolId, { label: string; icon: string; hint: string }>> = {
  drag: { label: 'Drag parts', icon: 'hand', hint: 'Drag any body part to reshape it. Try pulling the belly down.' },
  inflate: { label: 'Inflate', icon: 'inflate', hint: 'Rub an area to puff it up' },
  deflate: { label: 'Deflate', icon: 'deflate', hint: 'Rub an area to slim it down' },
  sculptSmooth: { label: 'Smooth', icon: 'smooth', hint: 'Rub to smooth out bumps' },
  paint: { label: 'Brush', icon: 'brush', hint: 'Paint straight onto the fur' },
  airbrush: { label: 'Airbrush', icon: 'air', hint: 'Build colour up softly' },
  smudge: { label: 'Blend', icon: 'smudge', hint: 'Rub to blend colours together' },
  fill: { label: 'Fill part', icon: 'fill', hint: 'Tap a body part to fill it with colour' },
  stripes: { label: 'Stripes', icon: 'stripes', hint: 'Paint tabby stripes where you want them' },
  unstripe: { label: 'No stripes', icon: 'unstripe', hint: 'Rub stripes away' },
  fluff: { label: 'Fluff', icon: 'fluff', hint: 'Brush to grow longer, fluffier fur' },
  trim: { label: 'Trim', icon: 'trim', hint: 'Brush to trim fur short' },
  comb: { label: 'Comb', icon: 'comb', hint: 'Stroke the way the fur should lie' },
  furSmooth: { label: 'Even out', icon: 'smooth', hint: 'Even out fur length' },
};

const TAB_TOOLS: Partial<Record<TabId, ToolId[]>> = {
  shape: ['drag', 'inflate', 'deflate', 'sculptSmooth'],
  paint: ['paint', 'airbrush', 'smudge', 'fill', 'stripes', 'unstripe'],
  fur: ['fluff', 'trim', 'comb', 'furSmooth'],
};

const GROUP_TITLES: Record<string, [string, string]> = {
  body: ['Body', 'からだ'], head: ['Head', 'あたま'], legs: ['Legs', 'あし'], tail: ['Tail', 'しっぽ'],
  eyes: ['Eyes', 'め'], face: ['Face', 'かお'], fur: ['Fur', 'け'], coat: ['Stripes', 'しま'], motion: ['Personality', 'せいかく'],
};

export const POSES: { id: PoseName; ja: string; romaji: string; en: string }[] = [
  { id: 'idle', ja: 'たつ', romaji: 'tatsu', en: 'Stand' },
  { id: 'walk', ja: 'あるく', romaji: 'aruku', en: 'Walk' },
  { id: 'run', ja: 'はしる', romaji: 'hashiru', en: 'Run' },
  { id: 'sit', ja: 'すわる', romaji: 'suwaru', en: 'Sit' },
  { id: 'loaf', ja: 'こうばこずわり', romaji: 'kōbako-zuwari', en: 'Loaf' },
  { id: 'sleep', ja: 'ねる', romaji: 'neru', en: 'Lie down' },
  { id: 'stretch', ja: 'のび', romaji: 'nobi', en: 'Stretch' },
  { id: 'happy', ja: 'うれしい', romaji: 'ureshii', en: 'Happy' },
];
export const ACTIONS: { id: ActionName; ja: string; romaji: string; en: string }[] = [
  { id: 'meow', ja: 'にゃー', romaji: 'nyā', en: 'Meow' },
  { id: 'purr', ja: 'ゴロゴロ', romaji: 'goro goro', en: 'Purr' },
  { id: 'shake', ja: 'ブルブル', romaji: 'buru buru', en: 'Shake' },
];

const EYE_LOOKS: { label: string; p: Record<string, number> }[] = [
  { label: 'Kitten', p: { eyeSize: 1.3, eyeOpen: 1, pupilSize: 0.8, pupilSlit: 0.15, eyeTilt: -0.1, eyeShine: 1.3 } },
  { label: 'Curious', p: { eyeSize: 1.1, eyeOpen: 0.95, pupilSize: 0.55, pupilSlit: 0.45, eyeTilt: 0.1, eyeShine: 1.1 } },
  { label: 'Sleepy', p: { eyeSize: 1.0, eyeOpen: 0.42, pupilSize: 0.4, pupilSlit: 0.6, eyeTilt: 0.25, eyeShine: 0.8 } },
  { label: 'Hunter', p: { eyeSize: 0.95, eyeOpen: 0.8, pupilSize: 0.12, pupilSlit: 1, eyeTilt: 0.5, eyeShine: 1 } },
  { label: 'Round', p: { eyeSize: 1.15, eyeOpen: 0.9, pupilSize: 0.6, pupilSlit: 0, eyeTilt: -0.4, eyeShine: 1.2 } },
];

const STRIPE_SWATCHES = ['#2a2120', '#3b2c24', '#5a4130', '#7a4a26', '#9a4b1c', '#4b4a50', '#6d6f78', '#c49a6c'];

export class StudioUI {
  tab: TabId = 'shape';
  el: HTMLElement;
  private sheet!: HTMLElement;
  private toolsRow!: HTMLElement;
  private content!: HTMLElement;
  private tabbar!: HTMLElement;
  private rail!: HTMLElement;
  private hint!: HTMLElement;
  private chip!: HTMLElement;
  private bubble!: HTMLElement;
  private nameChip!: HTMLElement;
  private undoBtn!: HTMLButtonElement;
  private redoBtn!: HTMLButtonElement;
  private sliders = new Map<string, (v: number) => void>();
  private swatchSets: { key: string; refresh: () => void }[] = [];
  private toolByTab: Record<string, ToolId> = { shape: 'drag', paint: 'paint', fur: 'fluff' };
  private pose: PoseName = 'idle';
  private eyeTarget: 'both' | 'L' | 'R' = 'both';
  private bubbleUntil = 0;
  private hintTimer = 0;
  private focusRegion: string | null = null;
  onMenu?: () => void;
  onSave?: () => void;
  onPlay?: () => void;

  constructor(private app: App, root: HTMLElement) {
    this.el = h('div', { class: 'studio' });
    root.appendChild(this.el);
    this.build();
    this.setTab('shape');
    app.hooks.onRegion = (r, info) => this.showRegion(r, info);
    app.hooks.onTap = (r) => r && this.focusGroupFor(r);
    app.hooks.onParams = () => this.refreshValues();
    app.hooks.onCommit = () => this.refreshHistory();
    app.history.onChange = () => { this.refreshHistory(); this.refreshValues(); };
    app.onDesignChange.push(() => { this.refreshName(); this.refreshValues(); });
    app.onFrame.push(() => this.frame());
    app.anim.onMeow = () => this.say('にゃー！', 'nyā', 'meow');
    this.installPetting();
    this.installKeys();
    addEventListener('resize', () => setTimeout(() => this.frameCamera(this.tab === 'eyes' || this.tab === 'face' ? 'face' : 'body'), 50));
  }

  // ---------------------------------------------------------------------------
  private build() {
    const app = this.app;
    // top bar
    this.undoBtn = h('button', { class: 'icon-btn', 'aria-label': 'Undo', onclick: () => app.history.undo() }, icon('undo'));
    this.redoBtn = h('button', { class: 'icon-btn', 'aria-label': 'Redo', onclick: () => app.history.redo() }, icon('redo'));
    this.nameChip = h('button', { class: 'namechip glass', onclick: () => this.onSave?.(), 'aria-label': 'Rename cat' });
    const top = h('div', { class: 'topbar' },
      h('button', { class: 'icon-btn glass', 'aria-label': 'Menu', onclick: () => this.onMenu?.() }, icon('menu')),
      h('div', { class: 'grow' }, this.nameChip),
      h('div', { class: 'cluster glass' }, this.undoBtn, this.redoBtn),
      h('button', { class: 'pill sky playbtn', onclick: () => this.onPlay?.(), 'aria-label': 'Play in town' }, icon('play'), h('span', { class: 'savelbl' }, 'Play')),
      h('button', { class: 'pill primary', onclick: () => this.onSave?.() }, icon('save'), h('span', { class: 'savelbl' }, 'Save')),
    );
    this.hint = h('div', { class: 'hint glass' });
    this.chip = h('div', { class: 'regionchip', hidden: true });
    this.bubble = h('div', { class: 'speech', hidden: true });

    // brush rail
    this.rail = h('div', { class: 'rail glass', hidden: true });
    this.buildRail();

    // dock
    this.toolsRow = h('div', { class: 'tools', role: 'toolbar' });
    this.content = h('div', { class: 'content' });
    const handle = h('div', { class: 'handle', 'aria-label': 'Resize panel' }, h('i'));
    this.sheet = h('div', { class: 'sheet glass' }, handle, this.toolsRow, this.content);
    this.installSheetDrag(handle);
    this.tabbar = h('div', { class: 'tabbar', role: 'tablist' },
      TABS.map((t) => h('button', { class: 'tab', role: 'tab', 'data-tab': t.id, onclick: () => this.setTab(t.id) }, icon(t.icon), t.label)),
    );
    const dock = h('div', { class: 'dock' }, this.sheet, this.tabbar);
    this.el.append(top, this.hint, this.rail, dock, this.chip, this.bubble);
    this.refreshName();
    this.refreshHistory();
  }

  private installSheetDrag(handle: HTMLElement) {
    let y0 = 0, h0 = 0, dragging = false, moved = false;
    handle.addEventListener('pointerdown', (e) => {
      dragging = true; moved = false; y0 = e.clientY; h0 = this.sheet.getBoundingClientRect().height;
      handle.setPointerCapture(e.pointerId);
      this.sheet.style.transition = 'none';
    });
    handle.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dy = y0 - e.clientY;
      if (Math.abs(dy) > 4) moved = true;
      const hgt = Math.max(112, Math.min(innerHeight * 0.72, h0 + dy));
      this.sheet.classList.remove('collapsed');
      this.sheet.style.height = hgt + 'px';
    });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      this.sheet.style.transition = '';
      const hgt = this.sheet.getBoundingClientRect().height;
      this.sheet.style.height = '';
      if (!moved) this.sheet.classList.toggle('collapsed');
      else if (hgt < 170) this.sheet.classList.add('collapsed');
      else document.documentElement.style.setProperty('--sheet-h', Math.round(hgt) + 'px');
      setTimeout(() => this.updateInsets(), 320);
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }

  private buildRail() {
    const t = this.app.tools;
    const size = vslider((v) => { t.radius = 0.012 + v * 0.12; this.app.rig.shared.uBrushRadius.value = this.app.rig.shared.uBrushRadius.value ? t.radius : 0; }, (t.radius - 0.012) / 0.12);
    const str = vslider((v) => { t.strength = v; }, t.strength);
    const sym = h('button', { class: 'sym', 'aria-pressed': String(t.symmetry), 'aria-label': 'Mirror left and right', onclick: () => {
      t.symmetry = !t.symmetry;
      sym.setAttribute('aria-pressed', String(t.symmetry));
      this.flashHint(t.symmetry ? 'Mirror on: both sides change together' : 'Mirror off');
    } }, icon('sym'));
    this.rail.append(h('div', { class: 'lbl' }, 'Size'), size, h('div', { class: 'lbl' }, 'Strength'), str, sym);
  }

  // ---------------------------------------------------------------------------
  setTab(id: TabId) {
    this.tab = id;
    for (const b of this.tabbar.querySelectorAll('.tab')) b.setAttribute('aria-selected', String((b as HTMLElement).dataset.tab === id));
    const app = this.app;
    const editing = id === 'shape' || id === 'paint' || id === 'fur';
    app.editable = editing;
    app.setPose(editing ? 'edit' : id === 'pose' ? this.pose : 'idle');
    if (editing) this.setTool(this.toolByTab[id]);
    else {
      app.tools.setTool('orbit');
      this.rail.hidden = true;
    }
    this.frameCamera(id === 'eyes' || id === 'face' ? 'face' : 'body');
    this.renderTools();
    this.renderContent();
    const hints: Record<TabId, string> = {
      shape: TOOL_INFO[this.toolByTab.shape]!.hint,
      paint: TOOL_INFO[this.toolByTab.paint]!.hint,
      fur: TOOL_INFO[this.toolByTab.fur]!.hint,
      eyes: 'Pick eye colours. Odd eyes are allowed!',
      face: 'Nose, whiskers, inner ears and toe beans',
      pose: 'Tap the cat to pet it · drag to look around',
    };
    this.flashHint(hints[id]);
  }

  /** Tell the camera which part of the screen the panels cover. */
  updateInsets() {
    const st = this.app.stage;
    if (this.el.hidden || this.app.mode !== 'studio') { st.insets = { right: 0, bottom: 0 }; return; }
    const wide = matchMedia('(min-width: 900px) and (min-height: 560px)').matches;
    const dock = this.el.querySelector('.dock') as HTMLElement;
    const r = dock.getBoundingClientRect();
    if (wide) st.insets = { right: innerWidth - r.left + 8, bottom: 0 };
    else st.insets = { right: 0, bottom: Math.max(0, innerHeight - r.top - 6) };
  }

  frameCamera(kind: 'body' | 'face') {
    this.updateInsets();
    const st = this.app.stage;
    const s = this.app.rig.root.scale.x;
    if (kind === 'face') {
      const head = this.app.rig.boneByName['head'];
      const p = new THREE.Vector3(0, 0.05, 0.08);
      head.localToWorld(p);
      st.focus(p, st.fitDistance(0.24 * s), new THREE.Vector3(0.3, 0.12, 1).normalize());
    } else {
      const tall = this.tab === 'pose' && (this.pose === 'sit' || this.pose === 'happy');
      st.focus(new THREE.Vector3(0, (tall ? 0.56 : 0.48) * s, -0.08 * s), st.fitDistance(0.78 * s), new THREE.Vector3(0.62, 0.3, 0.72).normalize());
    }
  }

  setTool(t: ToolId) {
    const app = this.app;
    if (this.tab === 'shape' || this.tab === 'paint' || this.tab === 'fur') this.toolByTab[this.tab] = t;
    app.tools.setTool(t);
    this.rail.hidden = !BRUSH_TOOLS.includes(t);
    for (const b of this.toolsRow.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.tool === t));
    const info = TOOL_INFO[t];
    if (info) this.flashHint(info.hint);
  }

  private renderTools() {
    clear(this.toolsRow);
    const tools = TAB_TOOLS[this.tab];
    const app = this.app;
    if (tools) {
      for (const t of tools) {
        const info = TOOL_INFO[t]!;
        this.toolsRow.append(h('button', { class: 'tool', 'data-tool': t, 'aria-pressed': String(app.tools.tool === t), onclick: () => this.setTool(t) }, icon(info.icon), info.label));
      }
      this.toolsRow.append(h('div', { class: 'sep' }));
      const resetLabel = this.tab === 'shape' ? 'Reset shape' : this.tab === 'paint' ? 'Reset coat' : 'Reset fur';
      this.toolsRow.append(h('button', { class: 'tool warn', onclick: () => this.resetTab() }, icon('reset'), resetLabel));
    } else if (this.tab === 'pose') {
      for (const p of POSES) {
        this.toolsRow.append(h('button', { class: 'tool', style: { minWidth: '84px' }, 'aria-pressed': String(this.pose === p.id), 'data-pose': p.id, onclick: () => {
          this.pose = p.id;
          app.setPose(p.id);
          this.frameCamera('body');
          for (const b of this.toolsRow.querySelectorAll('[data-pose]')) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.pose === p.id));
          this.say(p.ja, p.romaji, p.en.toLowerCase());
        } }, h('span', { class: 'ja', style: { fontSize: '15px' } }, p.ja.length > 4 ? 'こうばこ' : p.ja), p.en));
      }
    } else if (this.tab === 'eyes') {
      for (const look of EYE_LOOKS) {
        this.toolsRow.append(h('button', { class: 'tool', onclick: () => {
          Object.assign(app.rig.params, look.p);
          app.rig.apply();
          app.history.commit([]);
          this.refreshValues();
        } }, icon('eye'), look.label));
      }
    }
    this.sheet.querySelector('.tools')!.toggleAttribute('hidden', !this.toolsRow.childElementCount);
  }

  private resetTab() {
    const app = this.app;
    if (this.tab === 'shape') {
      for (const p of NUM_PARAMS) if (['body', 'head', 'legs', 'tail'].includes(p.group) && p.key !== 'age') app.rig.params[p.key] = p.def;
      app.rig.layers.sculpt.fill(0);
      app.rig.apply();
      app.history.commit(['sculpt']);
      this.refreshValues();
      this.flashHint('Shape reset. Age kept.');
    } else if (this.tab === 'paint') {
      const recipe = app.design.coat ?? { kind: 'solid', base: '#9c8b7c' };
      app.applyCoatRecipe(recipe as CoatRecipe);
      this.flashHint('Coat repainted');
    } else if (this.tab === 'fur') {
      const recipe = app.design.coat ?? { kind: 'solid', base: '#9c8b7c' };
      const keep = app.rig.layers.color.slice(), keepP = app.rig.layers.pattern.slice();
      app.applyCoatRecipe(recipe as CoatRecipe);
      app.rig.layers.color.set(keep); app.rig.layers.pattern.set(keepP);
      app.rig.markLayers(['color', 'pattern']);
      app.history.commit(['color', 'pattern', 'fur', 'comb']);
      this.flashHint('Fur length and combing reset');
    }
  }

  // ---------------------------------------------------------------------------
  private renderContent() {
    clear(this.content);
    this.sliders.clear();
    this.swatchSets = [];
    const c = this.content;
    const app = this.app;
    switch (this.tab) {
      case 'shape': {
        c.append(h('p', { class: 'lead' }, 'Drag the belly, ears, legs or tail on the cat, or fine-tune here.'));
        for (const g of ['body', 'head', 'legs', 'tail'] as ParamGroup[]) c.append(this.section(g));
        break;
      }
      case 'paint': {
        const colorName = h('small');
        const sec = h('div', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h3', null, 'Colour', h('small', null, 'いろ')), colorName));
        const setColor = (hex: string, name: string) => {
          app.tools.color.set(hex);
          colorName.textContent = name;
          if (app.tools.tool === 'stripes' || app.tools.tool === 'unstripe' || app.tools.tool === 'smudge') this.setTool('paint');
        };
        sec.append(this.swatches(COAT_SWATCHES.map((s) => ({ hex: s.hex, name: s.name })), () => '#' + app.tools.color.getHexString(), (hex, name) => { setColor(hex, name); }, true));
        colorName.textContent = COAT_SWATCHES.find((s) => s.hex === '#' + app.tools.color.getHexString())?.name ?? 'Custom';
        c.append(sec);
        // coat patterns
        const cards = h('div', { class: 'cards' });
        for (const k of COAT_KINDS) {
          cards.append(h('button', { class: 'card', 'aria-pressed': String(app.design.coat?.kind === k.kind), onclick: (e: Event) => {
            app.applyCoatRecipe(this.recipeFor(k.kind));
            for (const b of cards.children) b.setAttribute('aria-pressed', 'false');
            (e.currentTarget as HTMLElement).setAttribute('aria-pressed', 'true');
          } }, h('i', { class: 'coatdot', style: { background: coatPreview(k.kind, '#' + app.tools.color.getHexString()) } }), h('b', null, k.label), h('span', null, k.hint)));
        }
        c.append(h('div', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h3', null, 'Coat pattern', h('small', null, 'もよう')), h('small', { class: 'muted tiny' }, 'uses the colour above')), cards));
        // stripes
        const seg = h('div', { class: 'seg' });
        PATTERN_NAMES.forEach((n, i) => seg.append(h('button', { 'aria-pressed': String(Math.round(num(app.rig.params, 'patternType')) === i), onclick: (e: Event) => {
          app.rig.params.patternType = i; app.rig.applyLook(); app.history.commit([]);
          for (const b of seg.children) b.setAttribute('aria-pressed', 'false');
          (e.currentTarget as HTMLElement).setAttribute('aria-pressed', 'true');
        } }, n)));
        const stripeSec = h('div', { class: 'sec' },
          h('div', { class: 'sec-h' }, h('h3', null, 'Tabby stripes', h('small', null, 'しま')),
            h('div', null,
              h('button', { class: 'act', onclick: () => this.allStripes(true) }, 'All over'), ' · ',
              h('button', { class: 'act', onclick: () => this.allStripes(false) }, 'None'))),
          seg,
          this.colorParam('patternColor', STRIPE_SWATCHES),
          this.slider(NUM_PARAMS.find((p) => p.key === 'patternScale')!),
          this.slider(NUM_PARAMS.find((p) => p.key === 'patternContrast')!),
        );
        c.append(stripeSec);
        break;
      }
      case 'fur': {
        c.append(h('p', { class: 'lead' }, 'Brush fluff onto the cheeks and tail, comb it, or set the whole coat here.'));
        c.append(this.section('fur'));
        break;
      }
      case 'eyes': {
        const seg = h('div', { class: 'seg' });
        for (const [k, l] of [['both', 'Both eyes'], ['L', 'Left'], ['R', 'Right']] as const) {
          seg.append(h('button', { 'aria-pressed': String(this.eyeTarget === k), onclick: (e: Event) => {
            this.eyeTarget = k;
            for (const b of seg.children) b.setAttribute('aria-pressed', 'false');
            (e.currentTarget as HTMLElement).setAttribute('aria-pressed', 'true');
            this.swatchSets.forEach((s) => s.refresh());
          } }, l));
        }
        const sw = this.swatches(IRIS_SWATCHES, () => col(app.rig.params, this.eyeTarget === 'R' ? 'irisR' : 'irisL'), (hex) => {
          if (this.eyeTarget !== 'R') app.rig.params.irisL = hex;
          if (this.eyeTarget !== 'L') app.rig.params.irisR = hex;
          app.rig.apply();
          app.history.commit([]);
        }, true);
        c.append(h('div', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h3', null, 'Eye colour', h('small', null, 'めのいろ'))), seg, sw));
        c.append(this.section('eyes'));
        break;
      }
      case 'face': {
        c.append(h('div', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h3', null, 'Nose', h('small', null, 'はな'))),
          this.colorParam('noseColor', NOSE_SWATCHES), this.slider(NUM_PARAMS.find((p) => p.key === 'noseSize')!)));
        c.append(h('div', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h3', null, 'Inner ears', h('small', null, 'みみ'))),
          this.colorParam('earInnerColor', PINK_SWATCHES, () => app.repaintFixed())));
        c.append(h('div', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h3', null, 'Toe beans', h('small', null, 'にくきゅう'))),
          this.colorParam('padColor', PINK_SWATCHES, () => app.repaintFixed())));
        const whisk = h('div', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h3', null, 'Whiskers', h('small', null, 'ひげ'))), this.colorParam('whiskerColor', WHISKER_SWATCHES));
        for (const k of ['whiskerCount', 'whiskerLength', 'whiskerDroop']) whisk.append(this.slider(NUM_PARAMS.find((p) => p.key === k)!));
        c.append(whisk);
        break;
      }
      case 'pose': {
        const acts = h('div', { class: 'cards' });
        for (const a of ACTIONS) {
          acts.append(h('button', { class: 'card', onclick: () => {
            app.anim.play(a.id);
            if (a.id !== 'meow') this.say(a.ja, a.romaji, a.en.toLowerCase());
            if (a.id === 'meow') meowSound();
          } }, h('span', { class: 'ja' }, a.ja), h('b', null, a.en), h('span', null, a.romaji)));
        }
        c.append(h('div', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h3', null, 'Actions', h('small', null, 'Japanese cat sounds'))), acts));
        c.append(this.section('motion'));
        c.append(h('div', { class: 'sec' },
          toggleRow('Look at my finger', 'The cat follows where you touch', app.followPointer, (v) => (app.followPointer = v)),
          toggleRow('Turntable', 'Slowly spin the stage', app.turntable, (v) => (app.turntable = v)),
        ));
        break;
      }
    }
  }

  private recipeFor(kind: CoatKind): CoatRecipe {
    const sel = '#' + this.app.tools.color.getHexString();
    const c = new THREE.Color(sel);
    const hsl = { h: 0, s: 0, l: 0 };
    c.getHSL(hsl);
    const isGinger = hsl.h > 0.03 && hsl.h < 0.12 && hsl.s > 0.4;
    switch (kind) {
      case 'calico': return { kind, base: isGinger ? '#272224' : sel, second: isGinger ? sel : '#de8c3e', white: '#f8f3ea', seed: 11 };
      case 'tortie': return { kind, base: isGinger ? '#272224' : sel, second: isGinger ? sel : '#c8702e', seed: 5 };
      case 'colorpoint': return { kind, base: '#f1e6d6', second: hsl.l > 0.7 ? '#5a4234' : sel, tabby: 0, seed: 2 };
      default: return { kind, base: sel, white: '#f7f3ec', tabby: this.app.design.coat?.tabby ?? 0, seed: 4 };
    }
  }

  private allStripes(on: boolean) {
    const app = this.app;
    const L = app.rig.layers;
    for (let v = 0; v < app.rig.vcount; v++) {
      const r = L.color[v * 3], g = L.color[v * 3 + 1], b = L.color[v * 3 + 2];
      const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      L.pattern[v] = on ? (light > 0.78 ? 0 : 1) : 0;
    }
    if (app.design.coat) app.design.coat = { ...app.design.coat, tabby: on ? 1 : 0 };
    app.repaintFixed();
    app.history.commit(['pattern']);
  }

  // ---- controls -------------------------------------------------------------
  private section(group: ParamGroup) {
    const [t, ja] = GROUP_TITLES[group];
    const s = h('div', { class: 'sec', 'data-group': group }, h('div', { class: 'sec-h' }, h('h3', null, t, h('small', null, ja))));
    for (const p of NUM_PARAMS.filter((p) => p.group === group)) {
      if (p.key === 'patternType') continue;
      s.append(this.slider(p));
    }
    return s;
  }

  private slider(p: NumParam) {
    const app = this.app;
    const val = h('span', { class: 'val' });
    const input = h('input', { type: 'range', min: p.min, max: p.max, step: p.step ?? (p.max - p.min) / 200, 'aria-label': p.label }) as HTMLInputElement;
    const fmt = (v: number) => {
      const t = (v - p.min) / (p.max - p.min);
      input.style.setProperty('--p', t * 100 + '%');
      val.textContent = p.step ? String(Math.round(v)) : Math.round(t * 100) + '%';
    };
    const set = (v: number) => { input.value = String(v); fmt(v); };
    set(num(app.rig.params, p.key));
    input.addEventListener('input', () => {
      const v = Number(input.value);
      app.rig.params[p.key] = v;
      fmt(v);
      if (['furLength', 'furDensity', 'furSoft', 'furClump', 'furTip', 'furGravity', 'outline', 'patternScale', 'patternContrast', 'energy', 'tailMood', 'curiosity', 'blinkRate'].includes(p.key)) app.rig.applyLook();
      else app.rig.apply();
      app.markDirty();
    });
    input.addEventListener('change', () => app.history.commit([]));
    this.sliders.set(p.key, set);
    const wrap = h('label', { class: 'slider', 'data-key': p.key },
      h('span', { class: 'name' }, p.label), val, input,
      p.ends ? h('span', { class: 'ends' }, h('span', null, p.ends[0]), h('span', null, p.ends[1])) : null,
    );
    return wrap;
  }

  private swatches(list: { hex: string; name: string }[], current: () => string, pick: (hex: string, name: string) => void, custom = false) {
    const box = h('div', { class: 'swatches' });
    const refresh = () => {
      const cur = current().toLowerCase();
      for (const b of box.querySelectorAll('.sw[data-hex]')) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.hex === cur));
    };
    for (const s of list) {
      box.append(h('button', { class: 'sw', 'data-hex': s.hex.toLowerCase(), title: s.name, 'aria-label': s.name, style: { background: s.hex }, onclick: () => { pick(s.hex, s.name); refresh(); } }));
    }
    if (custom) {
      const inp = h('input', { type: 'color', value: current(), 'aria-label': 'Custom colour' }) as HTMLInputElement;
      inp.addEventListener('input', () => { pick(inp.value, 'Custom'); refresh(); });
      box.append(h('label', { class: 'sw custom', title: 'Custom colour' }, inp));
    }
    refresh();
    this.swatchSets.push({ key: '', refresh });
    return box;
  }

  private colorParam(key: string, swatches: string[], after?: () => void) {
    const app = this.app;
    const def = COLOR_PARAMS.find((c) => c.key === key)!;
    return this.swatches(swatches.map((hex) => ({ hex, name: def.label })), () => col(app.rig.params, key), (hex) => {
      app.rig.params[key] = hex;
      app.rig.apply();
      app.rig.applyLook();
      after?.();
      app.history.commit(after ? ['color'] : []);
    }, true);
  }

  refreshValues() {
    for (const [k, set] of this.sliders) set(num(this.app.rig.params, k));
    this.swatchSets.forEach((s) => s.refresh());
  }

  private refreshHistory() {
    this.undoBtn.disabled = !this.app.history.canUndo;
    this.redoBtn.disabled = !this.app.history.canRedo;
  }

  refreshName() {
    const d = this.app.design;
    clear(this.nameChip);
    this.nameChip.append(
      h('span', { class: 'badge' }, (d.nameJa || d.name).slice(0, 1)),
      h('span', { class: 'txt' }, h('b', null, d.name), h('span', null, [d.nameJa, d.meaning].filter(Boolean).join(' · ') || 'tap to name')),
    );
  }

  private focusGroupFor(region: string) {
    const spec = REGION_DRAG[region];
    if (!spec) return;
    if (this.tab !== 'shape' && spec.group !== 'eyes') return;
    if (spec.group === 'eyes') { this.setTab('eyes'); return; }
    this.sheet.classList.remove('collapsed');
    const sec = this.content.querySelector(`[data-group="${spec.group}"]`) as HTMLElement | null;
    this.content.querySelectorAll('.slider.hot').forEach((e) => e.classList.remove('hot'));
    for (const q of spec.params) this.content.querySelector(`[data-key="${q.key}"]`)?.classList.add('hot');
    const first = this.content.querySelector(`[data-key="${spec.params[0].key}"]`) as HTMLElement | null;
    (first ?? sec)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    this.flashHint(`${spec.ja} · ${spec.label}: drag it on the cat or use the slider`);
  }

  // ---- feedback ---------------------------------------------------------------
  private showRegion(region: string | null, info?: RegionInfo) {
    if (!region || !info) {
      this.chip.hidden = true;
      return;
    }
    const r = this.el.getBoundingClientRect();
    this.chip.hidden = false;
    this.chip.style.left = Math.max(100, Math.min(r.width - 100, info.x - r.left)) + 'px';
    this.chip.style.top = Math.max(150, info.y - r.top) + 'px';
    clear(this.chip);
    this.chip.append(h('div', { class: 't' }, info.ja, h('small', null, info.label)));
    const rows = h('div', { class: 'row' });
    for (const v of info.values) rows.append(h('span', null, v.label), h('span', { class: 'bar' }, h('i', { style: { width: Math.round(v.t * 100) + '%' } })));
    this.chip.append(rows);
  }

  say(jp: string, romaji: string, en: string, ms = 2200) {
    clear(this.bubble);
    this.bubble.append(h('div', { class: 'jp' }, jp), h('div', { class: 'ro' }, romaji), h('div', { class: 'en' }, en));
    this.bubble.hidden = false;
    this.bubbleUntil = performance.now() + ms;
  }

  flashHint(msg: string) {
    this.hint.textContent = msg;
    this.hint.style.opacity = '1';
    clearTimeout(this.hintTimer);
    this.hintTimer = window.setTimeout(() => (this.hint.style.opacity = '0'), 4200);
  }

  private frame() {
    if (!this.bubble.hidden) {
      if (performance.now() > this.bubbleUntil) this.bubble.hidden = true;
      else {
        const p = this.app.headScreen({ x: 0, y: 0 });
        const r = this.el.getBoundingClientRect();
        const bw = this.bubble.offsetWidth;
        this.bubble.style.left = Math.max(12 + bw * 0.1, Math.min(r.width - bw * 0.9 - 12, p.x + 10)) + 'px';
        this.bubble.style.top = Math.max(120, p.y) + 'px';
      }
    }
  }

  private installPetting() {
    const el = this.app.stage.renderer.domElement;
    let t0 = 0, x0 = 0, y0 = 0;
    el.addEventListener('pointerdown', (e) => { t0 = performance.now(); x0 = e.clientX; y0 = e.clientY; });
    el.addEventListener('pointerup', (e) => {
      if (this.app.editable || this.app.mode !== 'studio') return;
      if (performance.now() - t0 > 350 || Math.hypot(e.clientX - x0, e.clientY - y0) > 8) return;
      const r = el.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.app.stage.camera);
      this.app.rig.ensureBVH();
      const hit = ray.intersectObject(this.app.rig.pickMesh, false)[0] || ray.intersectObjects(this.app.rig.parts.eyes, false)[0];
      if (hit) {
        this.app.anim.play('purr');
        this.say('ゴロゴロ…', 'goro goro', 'purr purr');
      }
    });
  }

  private installKeys() {
    addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' && (e.target as HTMLInputElement).type === 'text') return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) this.app.history.redo();
        else this.app.history.undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        this.app.history.redo();
      } else if (e.key === '[' || e.key === ']') {
        const t = this.app.tools;
        t.radius = THREE.MathUtils.clamp(t.radius * (e.key === ']' ? 1.15 : 0.87), 0.012, 0.132);
      }
    });
  }
}

// ---- small widgets -----------------------------------------------------------
function vslider(onChange: (v: number) => void, init: number) {
  const el = h('div', { class: 'vslider', role: 'slider', 'aria-valuemin': '0', 'aria-valuemax': '100' });
  const fil = h('div', { class: 'fil' });
  const knob = h('div', { class: 'knob' });
  el.append(h('div', { class: 'trk' }), fil, knob);
  const set = (v: number) => {
    v = Math.min(1, Math.max(0, v));
    const H = el.clientHeight || 132;
    const pct = 4 + v * (H - 8);
    fil.style.height = pct - 4 + 'px';
    knob.style.bottom = pct + 'px';
    el.setAttribute('aria-valuenow', String(Math.round(v * 100)));
    return v;
  };
  set(init);
  requestAnimationFrame(() => set(init));
  let last = init;
  new ResizeObserver(() => set(last)).observe(el);
  const fromEvent = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    return 1 - (e.clientY - r.top - 4) / (r.height - 8);
  };
  let on = false;
  el.addEventListener('pointerdown', (e) => { on = true; el.setPointerCapture(e.pointerId); onChange(last = set(fromEvent(e))); e.stopPropagation(); });
  el.addEventListener('pointermove', (e) => { if (on) onChange(last = set(fromEvent(e))); });
  el.addEventListener('pointerup', () => (on = false));
  el.addEventListener('pointercancel', () => (on = false));
  return el;
}

function toggleRow(title: string, sub: string, init: boolean, onChange: (v: boolean) => void) {
  const sw = h('button', { class: 'switch', role: 'switch', 'aria-checked': String(init), 'aria-label': title });
  sw.addEventListener('click', () => {
    const v = sw.getAttribute('aria-checked') !== 'true';
    sw.setAttribute('aria-checked', String(v));
    onChange(v);
  });
  return h('div', { class: 'toggle-row' }, h('div', null, h('b', null, title), h('div', { class: 'tiny muted' }, sub)), sw);
}

function coatPreview(kind: CoatKind, c: string) {
  const w = '#f7f3ec';
  switch (kind) {
    case 'solid': return c;
    case 'tuxedo': return `linear-gradient(90deg, ${c} 0 55%, ${w} 55% 75%, ${c} 75%)`;
    case 'mitted': return `linear-gradient(90deg, ${c} 0 80%, ${w} 80%)`;
    case 'bicolor': return `linear-gradient(90deg, ${w} 0 30%, ${c} 30% 55%, ${w} 55% 80%, ${c} 80%)`;
    case 'van': return `linear-gradient(90deg, ${c} 0 15%, ${w} 15% 85%, ${c} 85%)`;
    case 'calico': return `linear-gradient(90deg, #272224 0 30%, ${w} 30% 50%, #de8c3e 50% 75%, ${w} 75%)`;
    case 'tortie': return `repeating-linear-gradient(60deg, #272224 0 7px, #c8702e 7px 12px)`;
    case 'colorpoint': return `linear-gradient(90deg, ${c} 0 18%, #f1e6d6 30% 70%, ${c} 82%)`;
  }
}

let audio: AudioContext | null = null;
/** A tiny synthesized "nyā": a formant-filtered pitch glide. */
export function meowSound() {
  try {
    audio = audio ?? new AudioContext();
    const ctx = audio;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(520, t);
    o.frequency.linearRampToValueAtTime(820, t + 0.18);
    o.frequency.linearRampToValueAtTime(700, t + 0.42);
    o.frequency.linearRampToValueAtTime(460, t + 0.7);
    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.Q.value = 6;
    f1.frequency.setValueAtTime(900, t);
    f1.frequency.linearRampToValueAtTime(1500, t + 0.2);
    f1.frequency.linearRampToValueAtTime(1100, t + 0.7);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.06);
    g.gain.setValueAtTime(0.3, t + 0.45);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
    o.connect(f1).connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.8);
  } catch {
    /* audio unavailable */
  }
}
