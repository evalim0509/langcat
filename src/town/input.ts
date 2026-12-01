import { h } from '../ui/dom';

export type ActionKey = 'jump' | 'swat' | 'meow';
export type CatPose = 'sit' | 'loaf' | 'sleep' | 'stretch' | 'roll';

export const POSE_BUTTONS: { pose: CatPose; ja: string; en: string }[] = [
  { pose: 'sit', ja: 'すわる', en: 'Sit' },
  { pose: 'loaf', ja: 'こうばこ', en: 'Loaf' },
  { pose: 'sleep', ja: 'ねる', en: 'Lie down' },
  { pose: 'stretch', ja: 'のび', en: 'Stretch' },
  { pose: 'roll', ja: 'ゴロン', en: 'Roll' },
];

/** Gentle floating joystick (left), camera drag (right), buttons, taps, keyboard. */
export class TownInput {
  move = { x: 0, y: 0 }; // x right, y forward, eased magnitude 0..1
  runToggle = false;
  private runHeld = false;
  camDelta = { x: 0, y: 0 };
  zoomDelta = 0;
  taps: { x: number; y: number }[] = [];
  poseReq: CatPose | null = null;
  private pressed = new Set<ActionKey>();
  private keys = new Set<string>();
  private joy: { id: number; x0: number; y0: number; t0: number; moved: boolean } | null = null;
  private cam = new Map<number, { x: number; y: number; x0: number; y0: number; t0: number }>();
  private pinch0 = 0;
  el: HTMLElement;
  private base: HTMLElement;
  private knob: HTMLElement;
  private runBtn: HTMLButtonElement;
  private tray: HTMLElement;
  enabled = true;
  onPoseMenu?: (open: boolean) => void;

  get run() {
    return this.runToggle || this.runHeld;
  }

  constructor(private surface: HTMLElement, root: HTMLElement) {
    this.base = h('div', { class: 'joy', hidden: true }, (this.knob = h('div', { class: 'joy-knob' })));
    const btn = (label: string, en: string, cls: string, onDown: () => void) => {
      const b = h('button', { class: 'act-btn ' + cls, 'aria-label': en }, h('b', null, label), h('span', null, en)) as HTMLButtonElement;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); onDown(); b.classList.add('down'); });
      const up = () => b.classList.remove('down');
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('pointerleave', up);
      return b;
    };
    this.runBtn = btn('はしる', 'Run', 'run', () => this.setRun(!this.runToggle));
    this.runBtn.setAttribute('aria-pressed', 'false');
    this.tray = h('div', { class: 'pose-tray', hidden: true });
    for (const p of POSE_BUTTONS) {
      const b = h('button', { class: 'pose-chip', 'data-pose': p.pose }, h('b', null, p.ja), h('span', null, p.en));
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.poseReq = p.pose; this.showTray(false); });
      this.tray.append(b);
    }
    const poseBtn = btn('ポーズ', 'Poses', 'pose', () => this.showTray(this.tray.hidden));
    this.el = h('div', { class: 'town-input' },
      this.base,
      this.tray,
      h('div', { class: 'act-pad' },
        poseBtn,
        this.runBtn,
        btn('にゃー', 'Meow', 'meow', () => this.pressed.add('meow')),
        btn('パンチ', 'Swat', 'swat', () => this.pressed.add('swat')),
        btn('ジャンプ', 'Jump', 'big jump', () => this.pressed.add('jump')),
      ),
    );
    root.appendChild(this.el);
    surface.addEventListener('pointerdown', this.down);
    addEventListener('pointermove', this.moveH, { passive: false });
    addEventListener('pointerup', this.up);
    addEventListener('pointercancel', this.up);
    surface.addEventListener('wheel', this.wheel, { passive: false });
    addEventListener('keydown', this.kd);
    addEventListener('keyup', this.ku);
    addEventListener('blur', this.blur);
  }

  setRun(on: boolean) {
    this.runToggle = on;
    this.runBtn.setAttribute('aria-pressed', String(on));
  }

  showTray(open: boolean) {
    this.tray.hidden = !open;
    this.onPoseMenu?.(open);
  }

  private wheel = (e: WheelEvent) => { e.preventDefault(); this.zoomDelta += e.deltaY * 0.001; };
  private blur = () => { this.keys.clear(); this.runHeld = false; };

  private down = (e: PointerEvent) => {
    if (!this.enabled) return;
    if (!this.tray.hidden) this.showTray(false);
    const r = this.surface.getBoundingClientRect();
    const leftSide = e.clientX - r.left < r.width * 0.45 && e.pointerType !== 'mouse';
    if (leftSide && !this.joy) {
      this.joy = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), moved: false };
      this.base.style.left = e.clientX - r.left + 'px';
      this.base.style.top = e.clientY - r.top + 'px';
      this.knob.style.transform = 'translate(-50%, -50%)';
    } else {
      this.cam.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now() });
      if (this.cam.size === 2) this.pinch0 = this.pinchDist();
    }
    e.preventDefault();
  };

  private pinchDist() {
    const p = [...this.cam.values()];
    return Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
  }

  private moveH = (e: PointerEvent) => {
    if (this.joy && e.pointerId === this.joy.id) {
      const R = 64;
      let dx = e.clientX - this.joy.x0, dy = e.clientY - this.joy.y0;
      const l = Math.hypot(dx, dy);
      if (l > 8) { this.joy.moved = true; this.base.hidden = false; }
      if (l > R) { dx *= R / l; dy *= R / l; }
      this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      // dead zone + soft response curve: small pushes give a slow, careful walk
      const raw = Math.min(1, l / R);
      const dz = 0.16;
      const m = raw < dz ? 0 : Math.pow((raw - dz) / (1 - dz), 1.5);
      const dl = Math.hypot(dx, dy) || 1;
      this.move.x = (dx / dl) * m;
      this.move.y = (-dy / dl) * m;
      e.preventDefault();
      return;
    }
    const c = this.cam.get(e.pointerId);
    if (c) {
      if (this.cam.size === 2) {
        c.x = e.clientX; c.y = e.clientY;
        const d = this.pinchDist();
        this.zoomDelta += (this.pinch0 - d) * 0.004;
        this.pinch0 = d;
      } else {
        this.camDelta.x += e.clientX - c.x;
        this.camDelta.y += e.clientY - c.y;
        c.x = e.clientX; c.y = e.clientY;
      }
      e.preventDefault();
    }
  };

  private up = (e: PointerEvent) => {
    const now = performance.now();
    if (this.joy && e.pointerId === this.joy.id) {
      // a quick touch without dragging is a tap ("what is that?")
      if (!this.joy.moved && now - this.joy.t0 < 300) this.taps.push({ x: e.clientX, y: e.clientY });
      this.joy = null;
      this.base.hidden = true;
      this.move.x = this.move.y = 0;
    }
    const c = this.cam.get(e.pointerId);
    if (c) {
      if (this.cam.size === 1 && now - c.t0 < 300 && Math.hypot(e.clientX - c.x0, e.clientY - c.y0) < 10) this.taps.push({ x: e.clientX, y: e.clientY });
      this.cam.delete(e.pointerId);
    }
  };

  private kd = (e: KeyboardEvent) => {
    if (!this.enabled || (e.target as HTMLElement)?.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    this.keys.add(k);
    if (k === 'shift') this.runHeld = true;
    if (k === ' ') { this.pressed.add('jump'); e.preventDefault(); }
    if (k === 'f' || k === 'j') this.pressed.add('swat');
    if (k === 'm' || k === 'e') this.pressed.add('meow');
    if (k === 'r') this.poseReq = 'roll';
    const idx = ['1', '2', '3', '4', '5'].indexOf(k);
    if (idx >= 0) this.poseReq = POSE_BUTTONS[idx].pose;
    if (k.startsWith('arrow')) e.preventDefault();
  };
  private ku = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    this.keys.delete(k);
    if (k === 'shift') this.runHeld = false;
  };

  /** Call once per frame before reading. Merges keyboard into the move vector. */
  poll() {
    if (!this.joy) {
      const k = this.keys;
      let x = 0, y = 0;
      if (k.has('w') || k.has('arrowup')) y += 1;
      if (k.has('s') || k.has('arrowdown')) y -= 1;
      if (k.has('a') || k.has('arrowleft')) x -= 1;
      if (k.has('d') || k.has('arrowright')) x += 1;
      const l = Math.hypot(x, y) || 1;
      this.move.x = x / l;
      this.move.y = y / l;
    }
  }

  take(k: ActionKey) {
    const had = this.pressed.has(k);
    this.pressed.delete(k);
    return had;
  }

  consumeCam() {
    const d = { ...this.camDelta, z: this.zoomDelta };
    this.camDelta.x = this.camDelta.y = 0;
    this.zoomDelta = 0;
    return d;
  }

  dispose() {
    this.el.remove();
    removeEventListener('pointermove', this.moveH);
    removeEventListener('pointerup', this.up);
    removeEventListener('pointercancel', this.up);
    removeEventListener('keydown', this.kd);
    removeEventListener('keyup', this.ku);
    removeEventListener('blur', this.blur);
    this.surface.removeEventListener('pointerdown', this.down);
    this.surface.removeEventListener('wheel', this.wheel);
  }
}
