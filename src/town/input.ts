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
  private runChip: HTMLButtonElement;
  private runBadge: HTMLElement;
  private tray: HTMLElement;
  enabled = true;
  /** true while a finger is looking around (camera waits before gliding back) */
  looking = false;
  lookEnded = -1e9;
  onPoseMenu?: (open: boolean) => void;

  get run() {
    return this.runToggle || this.runHeld;
  }

  constructor(private surface: HTMLElement, root: HTMLElement) {
    // a fixed, always-visible joystick in the bottom-left corner
    this.base = h('div', { class: 'joy fixed' }, (this.knob = h('div', { class: 'joy-knob' })));
    this.runBadge = h('div', { class: 'run-badge', hidden: true }, 'はしる ON');
    const btn = (label: string, en: string, cls: string, onDown: () => void) => {
      const b = h('button', { class: 'act-btn ' + cls, 'aria-label': en }, h('b', null, label), h('span', null, en)) as HTMLButtonElement;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); onDown(); b.classList.add('down'); });
      const up = () => b.classList.remove('down');
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('pointerleave', up);
      return b;
    };
    this.tray = h('div', { class: 'pose-tray', hidden: true });
    const chip = (ja: string, en: string, cls: string, fn: () => void) => {
      const b = h('button', { class: 'pose-chip ' + cls }, h('b', null, ja), h('span', null, en)) as HTMLButtonElement;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); fn(); });
      return b;
    };
    this.runChip = chip('はしる', 'Run: off', 'run', () => { this.setRun(!this.runToggle); });
    this.tray.append(this.runChip, chip('にゃー', 'Meow', 'meow', () => { this.pressed.add('meow'); this.showTray(false); }));
    for (const p of POSE_BUTTONS) {
      const b = h('button', { class: 'pose-chip', 'data-pose': p.pose }, h('b', null, p.ja), h('span', null, p.en));
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.poseReq = p.pose; this.showTray(false); });
      this.tray.append(b);
    }
    const moreBtn = btn('•••', 'More', 'more', () => this.showTray(this.tray.hidden));
    this.el = h('div', { class: 'town-input' },
      this.base,
      this.runBadge,
      this.tray,
      h('div', { class: 'act-pad lean' },
        moreBtn,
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
    this.runChip.setAttribute('aria-pressed', String(on));
    this.runChip.querySelector('span')!.textContent = on ? 'Run: on' : 'Run: off';
    this.runBadge.hidden = !on;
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
    // only touches on the joystick move the cat; everywhere else looks around
    const jr = this.base.getBoundingClientRect();
    const cx = jr.left + jr.width / 2, cy = jr.top + jr.height / 2;
    const onStick = Math.hypot(e.clientX - cx, e.clientY - cy) < jr.width * 0.85;
    if (onStick && !this.joy) {
      this.joy = { id: e.pointerId, x0: cx, y0: cy, t0: performance.now(), moved: false };
      this.base.classList.add('active');
      this.moveH(e);
    } else {
      this.cam.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now() });
      if (this.cam.size === 2) this.pinch0 = this.pinchDist();
      this.looking = true;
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
      if (l > 8) this.joy.moved = true;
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
      this.joy = null;
      this.base.classList.remove('active');
      this.knob.style.transform = 'translate(-50%, -50%)';
      this.move.x = this.move.y = 0;
    }
    const c = this.cam.get(e.pointerId);
    if (c) {
      if (this.cam.size === 1 && now - c.t0 < 300 && Math.hypot(e.clientX - c.x0, e.clientY - c.y0) < 10) this.taps.push({ x: e.clientX, y: e.clientY });
      this.cam.delete(e.pointerId);
      if (!this.cam.size) { this.looking = false; this.lookEnded = now; }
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
