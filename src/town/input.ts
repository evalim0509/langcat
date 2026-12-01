import { h } from '../ui/dom';

export type ActionKey = 'jump' | 'swat' | 'roll' | 'meow';

/** Floating joystick (left), camera drag (right), action buttons and keyboard. */
export class TownInput {
  move = { x: 0, y: 0 }; // x right, y forward, magnitude 0..1
  run = false;
  camDelta = { x: 0, y: 0 };
  zoomDelta = 0;
  private pressed = new Set<ActionKey>();
  private keys = new Set<string>();
  private joy: { id: number; x0: number; y0: number; x: number; y: number } | null = null;
  private cam = new Map<number, { x: number; y: number }>();
  private pinch0 = 0;
  el: HTMLElement;
  private base: HTMLElement;
  private knob: HTMLElement;
  buttons: Record<ActionKey, HTMLButtonElement>;
  enabled = true;

  constructor(private surface: HTMLElement, root: HTMLElement) {
    this.base = h('div', { class: 'joy', hidden: true }, (this.knob = h('div', { class: 'joy-knob' })));
    const btn = (k: ActionKey, ja: string, en: string, cls = '') => {
      const b = h('button', { class: 'act-btn ' + cls, 'aria-label': en }, h('b', null, ja), h('span', null, en)) as HTMLButtonElement;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.pressed.add(k); b.classList.add('down'); });
      const up = () => b.classList.remove('down');
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('pointerleave', up);
      return b;
    };
    this.buttons = {
      jump: btn('jump', 'ジャンプ', 'Jump', 'big'),
      swat: btn('swat', 'パンチ', 'Swat'),
      roll: btn('roll', 'ゴロン', 'Roll'),
      meow: btn('meow', 'にゃー', 'Meow'),
    };
    this.el = h('div', { class: 'town-input' },
      this.base,
      h('div', { class: 'act-pad' }, this.buttons.meow, this.buttons.roll, this.buttons.swat, this.buttons.jump),
    );
    root.appendChild(this.el);
    surface.addEventListener('pointerdown', this.down);
    addEventListener('pointermove', this.moveH, { passive: false });
    addEventListener('pointerup', this.up);
    addEventListener('pointercancel', this.up);
    surface.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomDelta += e.deltaY * 0.0015; }, { passive: false });
    addEventListener('keydown', this.kd);
    addEventListener('keyup', this.ku);
    addEventListener('blur', () => this.keys.clear());
  }

  private down = (e: PointerEvent) => {
    if (!this.enabled) return;
    const r = this.surface.getBoundingClientRect();
    const leftSide = e.clientX - r.left < r.width * 0.45 && e.pointerType !== 'mouse';
    if (leftSide && !this.joy) {
      this.joy = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
      this.base.hidden = false;
      this.base.style.left = e.clientX - r.left + 'px';
      this.base.style.top = e.clientY - r.top + 'px';
      this.knob.style.transform = 'translate(-50%, -50%)';
    } else {
      this.cam.set(e.pointerId, { x: e.clientX, y: e.clientY });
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
      this.joy.x = e.clientX;
      this.joy.y = e.clientY;
      const R = 52;
      let dx = this.joy.x - this.joy.x0, dy = this.joy.y - this.joy.y0;
      const l = Math.hypot(dx, dy);
      if (l > R) { dx *= R / l; dy *= R / l; }
      this.knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      this.move.x = dx / R;
      this.move.y = -dy / R;
      this.run = l > R * 0.92;
      this.base.classList.toggle('running', this.run);
      e.preventDefault();
      return;
    }
    const c = this.cam.get(e.pointerId);
    if (c) {
      if (this.cam.size === 2) {
        c.x = e.clientX; c.y = e.clientY;
        const d = this.pinchDist();
        this.zoomDelta += (this.pinch0 - d) * 0.006;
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
    if (this.joy && e.pointerId === this.joy.id) {
      this.joy = null;
      this.base.hidden = true;
      this.move.x = this.move.y = 0;
      this.run = false;
    }
    this.cam.delete(e.pointerId);
  };

  private kd = (e: KeyboardEvent) => {
    if (!this.enabled || (e.target as HTMLElement)?.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    this.keys.add(k);
    if (k === ' ') { this.pressed.add('jump'); e.preventDefault(); }
    if (k === 'f' || k === 'j') this.pressed.add('swat');
    if (k === 'r') this.pressed.add('roll');
    if (k === 'm' || k === 'e') this.pressed.add('meow');
    if (k.startsWith('arrow')) e.preventDefault();
  };
  private ku = (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase());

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
      this.run = k.has('shift');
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
    this.surface.removeEventListener('pointerdown', this.down);
  }
}
