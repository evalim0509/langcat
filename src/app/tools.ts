import * as THREE from 'three';
import { REGIONS, TAIL_DIR } from '../cat/anatomy';
import type { CatRig, Layers } from '../cat/catRig';
import { regionIndex } from '../cat/catRig';
import { paramDef } from '../cat/params';
import type { Stage } from '../scene/stage';

export type ToolId =
  | 'orbit' | 'drag'
  | 'inflate' | 'deflate' | 'sculptSmooth'
  | 'paint' | 'airbrush' | 'stripes' | 'unstripe' | 'smudge' | 'fill'
  | 'fluff' | 'trim' | 'comb' | 'furSmooth';

export const BRUSH_TOOLS: ToolId[] = ['inflate', 'deflate', 'sculptSmooth', 'paint', 'airbrush', 'stripes', 'unstripe', 'smudge', 'fluff', 'trim', 'comb', 'furSmooth'];

type Axis = 'normal' | 'earUp' | 'tail' | [number, number, number];
interface DragSpec { label: string; ja: string; group: string; params: { key: string; axis?: Axis }[] }

/** What dragging each body part changes. `ja` = the Japanese word for that part. */
export const REGION_DRAG: Record<string, DragSpec> = {
  head: { label: 'Head', ja: 'あたま', group: 'head', params: [{ key: 'headSize', axis: 'normal' }] },
  cheeks: { label: 'Cheeks', ja: 'ほっぺ', group: 'head', params: [{ key: 'cheeks', axis: 'normal' }] },
  muzzle: { label: 'Muzzle', ja: 'はな', group: 'head', params: [{ key: 'muzzle', axis: [0, 0, 1] }] },
  ears: { label: 'Ears', ja: 'みみ', group: 'head', params: [{ key: 'earSize', axis: 'earUp' }, { key: 'earTilt' }] },
  earInner: { label: 'Ears', ja: 'みみ', group: 'head', params: [{ key: 'earSize', axis: 'earUp' }, { key: 'earTilt' }] },
  neck: { label: 'Neck', ja: 'くび', group: 'body', params: [{ key: 'neckLength', axis: [0, 0.75, 0.65] }, { key: 'neckThick' }] },
  chest: { label: 'Chest', ja: 'むね', group: 'body', params: [{ key: 'chest', axis: 'normal' }] },
  belly: { label: 'Belly', ja: 'おなか', group: 'body', params: [{ key: 'belly', axis: 'normal' }] },
  back: { label: 'Body length', ja: 'せなか', group: 'body', params: [{ key: 'bodyLength', axis: [0, 0, -1] }] },
  haunches: { label: 'Hips', ja: 'おしり', group: 'body', params: [{ key: 'haunches', axis: 'normal' }] },
  frontLegs: { label: 'Front legs', ja: 'まえあし', group: 'legs', params: [{ key: 'frontLegLength', axis: [0, -1, 0] }, { key: 'legThick' }] },
  backLegs: { label: 'Back legs', ja: 'うしろあし', group: 'legs', params: [{ key: 'backLegLength', axis: [0, -1, 0] }, { key: 'legThick' }] },
  paws: { label: 'Paws', ja: 'にくきゅう', group: 'legs', params: [{ key: 'pawSize', axis: 'normal' }] },
  tail: { label: 'Tail', ja: 'しっぽ', group: 'tail', params: [{ key: 'tailLength', axis: 'tail' }, { key: 'tailThick' }] },
  eyes: { label: 'Eyes', ja: 'め', group: 'eyes', params: [{ key: 'eyeSize', axis: 'normal' }, { key: 'eyeSpacing' }] },
};

export interface ToolCallbacks {
  onParams(): void; // params changed live
  onLayers(keys: (keyof Layers)[]): void;
  onCommit(keys: (keyof Layers)[]): void;
  onRegion(region: string | null, info?: { label: string; ja: string; values: { key: string; label: string; t: number }[]; x: number; y: number }): void;
  onTap?(region: string | null): void;
  isEditable(): boolean;
}

/** Pointer handling for sculpting, painting and grooming directly on the cat. */
export class ToolController {
  tool: ToolId = 'drag';
  radius = 0.05; // local units
  strength = 0.6;
  color = new THREE.Color('#d9893f');
  symmetry = true;
  private ray = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private active: {
    id: number; mode: 'drag' | 'brush'; region?: string; x0: number; y0: number; moved: boolean;
    start: Record<string, number>; dirs: THREE.Vector2[]; last?: THREE.Vector3; lastScreen?: [number, number];
    changed: Set<keyof Layers>;
  } | null = null;
  private pending: { x: number; y: number } | null = null;
  private invRoot = new THREE.Matrix4();
  private hoverOn = false;

  constructor(private stage: Stage, private rig: CatRig, private cb: ToolCallbacks) {
    const el = stage.renderer.domElement;
    el.addEventListener('pointerdown', this.down, { capture: true });
    window.addEventListener('pointermove', this.move, { passive: false });
    window.addEventListener('pointerup', this.up);
    window.addEventListener('pointercancel', this.up);
    el.addEventListener('pointerleave', () => this.hideRing());
  }

  setTool(t: ToolId) {
    this.tool = t;
    this.hideRing();
  }

  get isBrush() {
    return BRUSH_TOOLS.includes(this.tool);
  }

  private pick(x: number, y: number) {
    const el = this.stage.renderer.domElement;
    const r = el.getBoundingClientRect();
    this.ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.stage.camera);
    this.rig.root.updateMatrixWorld(true);
    this.rig.ensureBVH();
    if (this.tool === 'drag') {
      const eh = this.ray.intersectObjects(this.rig.parts.eyes, false)[0];
      const bh = this.ray.intersectObject(this.rig.pickMesh, false)[0];
      if (eh && (!bh || eh.distance < bh.distance + 0.004)) return { hit: eh, region: 'eyes' };
      if (bh) return { hit: bh, region: REGIONS[this.rig.regionId[bh.face!.a]] as string };
      return null;
    }
    const bh = this.ray.intersectObject(this.rig.pickMesh, false)[0];
    if (!bh) return null;
    return { hit: bh, region: REGIONS[this.rig.regionId[bh.face!.a]] as string };
  }

  private down = (e: PointerEvent) => {
    if (this.active) {
      // a second finger: finish the stroke and let the camera have it
      this.finish();
      return;
    }
    if (!this.cb.isEditable() || this.tool === 'orbit') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const p = this.pick(e.clientX, e.clientY);
    if (!p) {
      this.cb.onRegion(null);
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    this.stage.controls.enabled = false;
    this.stage.cancelFocus();
    const local = this.toLocal(p.hit.point.clone());
    if (this.tool === 'drag') {
      const spec = REGION_DRAG[p.region];
      if (!spec) return;
      const start: Record<string, number> = {};
      for (const q of spec.params) start[q.key] = Number(this.rig.params[q.key]);
      this.active = {
        id: e.pointerId, mode: 'drag', region: p.region, x0: e.clientX, y0: e.clientY, moved: false,
        start, dirs: this.dragDirs(spec, p.hit, p.region), changed: new Set(),
      };
      this.rig.shared.uSelRegion.value = p.region === 'eyes' ? -1 : regionIndex(p.region === 'earInner' ? 'ears' : p.region);
      this.emitRegion(p.region, e.clientX, e.clientY);
    } else if (this.tool === 'fill') {
      this.fillRegion(p.hit.face!.a);
      this.rig.markLayers(['color']);
      this.cb.onCommit(['color', 'pattern']);
      this.stage.controls.enabled = true;
    } else {
      this.active = {
        id: e.pointerId, mode: 'brush', x0: e.clientX, y0: e.clientY, moved: false, start: {}, dirs: [],
        last: local, lastScreen: [e.clientX, e.clientY], changed: new Set(),
      };
      this.stamp(local, null);
      this.showRing(local);
    }
  };

  private move = (e: PointerEvent) => {
    const a = this.active;
    if (!a) {
      // desktop hover preview of the brush
      if (e.pointerType === 'mouse' && this.isBrush && this.cb.isEditable() && e.target === this.stage.renderer.domElement) {
        this.pending = { x: e.clientX, y: e.clientY };
      }
      return;
    }
    if (e.pointerId !== a.id) return;
    e.preventDefault();
    const dx = e.clientX - a.x0, dy = e.clientY - a.y0;
    if (Math.abs(dx) + Math.abs(dy) > 4) a.moved = true;
    if (a.mode === 'drag') {
      const spec = REGION_DRAG[a.region!];
      const span = 210;
      spec.params.forEach((q, i) => {
        const d = paramDef(q.key)!;
        const dir = a.dirs[i];
        const amt = (dx * dir.x + dy * dir.y) / span;
        const v = THREE.MathUtils.clamp(a.start[q.key] + amt * (d.max - d.min) * (i === 0 ? 1 : 0.7), d.min, d.max);
        this.rig.params[q.key] = d.step ? Math.round(v / d.step) * d.step : v;
      });
      this.rig.apply();
      this.cb.onParams();
      this.emitRegion(a.region!, e.clientX, e.clientY);
    } else {
      this.pending = { x: e.clientX, y: e.clientY };
    }
  };

  /** call once per frame: applies queued brush movement */
  frame() {
    const pnd = this.pending;
    if (!pnd) return;
    this.pending = null;
    const a = this.active;
    const p = this.pick(pnd.x, pnd.y);
    if (!a) {
      if (p) this.showRing(this.toLocal(p.hit.point.clone()));
      else this.hideRing();
      return;
    }
    if (!p || a.mode !== 'brush') return;
    const local = this.toLocal(p.hit.point.clone());
    // stamp along the path
    const from = a.last ?? local;
    const dist = from.distanceTo(local);
    const step = Math.max(this.radius * 0.3, 0.002);
    const n = Math.min(24, Math.max(1, Math.ceil(dist / step)));
    const dir = local.clone().sub(from);
    for (let i = 1; i <= n; i++) {
      this.stamp(from.clone().lerp(local, i / n), dist > 1e-5 ? dir : null);
    }
    a.last = local;
    this.showRing(local);
  }

  private up = (e: PointerEvent) => {
    if (!this.active || e.pointerId !== this.active.id) return;
    this.finish();
  };

  private finish() {
    const a = this.active;
    if (!a) return;
    this.active = null;
    this.stage.controls.enabled = true;
    if (a.mode === 'drag') {
      this.rig.shared.uSelRegion.value = -1;
      if (!a.moved) this.cb.onTap?.(a.region ?? null);
      this.cb.onRegion(null);
      if (a.moved) this.cb.onCommit([]);
    } else {
      this.frame();
      if (a.changed.has('sculpt')) this.rig.apply();
      this.rig.markLayers([...a.changed].filter((k) => k !== 'sculpt'));
      this.cb.onCommit([...a.changed]);
      if (!matchMedia('(pointer: fine)').matches) this.hideRing();
    }
  }

  private emitRegion(region: string, x: number, y: number) {
    const spec = REGION_DRAG[region];
    if (!spec) return;
    this.cb.onRegion(region, {
      label: spec.label,
      ja: spec.ja,
      x, y,
      values: spec.params.map((q) => {
        const d = paramDef(q.key)!;
        return { key: q.key, label: d.label, t: (Number(this.rig.params[q.key]) - d.min) / (d.max - d.min) };
      }),
    });
  }

  private toLocal(p: THREE.Vector3) {
    this.invRoot.copy(this.rig.root.matrixWorld).invert();
    return p.applyMatrix4(this.invRoot);
  }

  /** Screen-space directions that grow each parameter of a part. */
  private dragDirs(spec: DragSpec, hit: THREE.Intersection, region: string) {
    const cam = this.stage.camera;
    const el = this.stage.renderer.domElement;
    const w = el.clientWidth, h = el.clientHeight;
    const proj = (v: THREE.Vector3) => {
      const p = v.clone().project(cam);
      return new THREE.Vector2((p.x * 0.5 + 0.5) * w, (-p.y * 0.5 + 0.5) * h);
    };
    const p0 = hit.point.clone();
    const s0 = proj(p0);
    const localHit = this.toLocal(p0.clone());
    const side = Math.sign(localHit.x) || 1;
    const dirs: THREE.Vector2[] = [];
    const first = spec.params[0];
    let axis = new THREE.Vector3();
    const ax = first.axis ?? 'normal';
    if (ax === 'normal') {
      if (hit.face) axis.copy(hit.face.normal);
      else axis.copy(localHit).sub(new THREE.Vector3(0.062 * side, 0.814, 0.55)).normalize();
      if (region === 'eyes') axis.set(side * 0.7, 0.4, 0.6);
    } else if (ax === 'earUp') axis.set(0.3 * side, 1, 0);
    else if (ax === 'tail') axis.set(TAIL_DIR[0], TAIL_DIR[1], TAIL_DIR[2]);
    else axis.set(ax[0], ax[1], ax[2]);
    axis.transformDirection(this.rig.root.matrixWorld);
    let d = proj(p0.clone().addScaledVector(axis, 0.1)).sub(s0);
    if (d.length() < 12) {
      // axis points at the camera: use "away from the cat's centre" instead
      const c = proj(new THREE.Vector3(0, 0.45, 0).applyMatrix4(this.rig.root.matrixWorld));
      d = s0.clone().sub(c);
    }
    d.normalize();
    dirs.push(d);
    if (spec.params[1]) {
      let perp = new THREE.Vector2(-d.y, d.x);
      const c = proj(new THREE.Vector3(0, 0.5, 0.1).applyMatrix4(this.rig.root.matrixWorld));
      if (perp.dot(s0.clone().sub(c)) < 0) perp.multiplyScalar(-1);
      dirs.push(perp);
    }
    return dirs;
  }

  // ---- brushes ---------------------------------------------------------------
  private stamp(center: THREE.Vector3, strokeDir: THREE.Vector3 | null) {
    const a = this.active;
    this.applyAt(center, strokeDir, false);
    if (this.symmetry) {
      const m = center.clone();
      m.x = -m.x;
      if (Math.abs(center.x) > this.radius * 0.3) this.applyAt(m, strokeDir ? strokeDir.clone().setX(-strokeDir.x) : null, true);
    }
    const keys = this.layerKeysFor(this.tool);
    keys.forEach((k) => a?.changed.add(k));
    if (keys.includes('sculpt')) this.rig.apply();
    else this.rig.touchLayers(keys);
    this.cb.onLayers(keys);
  }

  private layerKeysFor(t: ToolId): (keyof Layers)[] {
    switch (t) {
      case 'paint': case 'airbrush': case 'smudge': return ['color'];
      case 'stripes': case 'unstripe': return ['pattern'];
      case 'fluff': case 'trim': case 'furSmooth': return ['fur'];
      case 'comb': return ['comb'];
      case 'inflate': case 'deflate': case 'sculptSmooth': return ['sculpt'];
      case 'fill': return ['color'];
      default: return [];
    }
  }

  private applyAt(c: THREE.Vector3, dir: THREE.Vector3 | null, mirrored: boolean) {
    const rig = this.rig;
    const pos = rig.geometry.getAttribute('position').array as Float32Array;
    const nrm = rig.geometry.getAttribute('normal').array as Float32Array;
    const L = rig.layers;
    const r = this.radius, r2 = r * r;
    const s = this.strength;
    const cx = c.x, cy = c.y, cz = c.z;
    const idx: number[] = [];
    const fall: number[] = [];
    for (let v = 0, n = rig.vcount; v < n; v++) {
      const dx = pos[v * 3] - cx;
      if (dx > r || dx < -r) continue;
      const dy = pos[v * 3 + 1] - cy;
      if (dy > r || dy < -r) continue;
      const dz = pos[v * 3 + 2] - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > r2) continue;
      const t = 1 - Math.sqrt(d2) / r;
      idx.push(v);
      fall.push(t * t * (3 - 2 * t));
    }
    if (!idx.length) return;
    const col = this.color;
    switch (this.tool) {
      case 'paint':
      case 'airbrush': {
        const k = this.tool === 'paint' ? 0.55 + s * 0.45 : 0.04 + s * 0.12;
        for (let i = 0; i < idx.length; i++) {
          const v = idx[i], f = Math.min(1, fall[i] * k * (this.tool === 'paint' ? 1.6 : 1));
          L.color[v * 3] += (col.r - L.color[v * 3]) * f;
          L.color[v * 3 + 1] += (col.g - L.color[v * 3 + 1]) * f;
          L.color[v * 3 + 2] += (col.b - L.color[v * 3 + 2]) * f;
        }
        break;
      }
      case 'smudge': {
        let ar = 0, ag = 0, ab = 0, w = 0;
        for (let i = 0; i < idx.length; i++) {
          const v = idx[i];
          ar += L.color[v * 3] * fall[i]; ag += L.color[v * 3 + 1] * fall[i]; ab += L.color[v * 3 + 2] * fall[i]; w += fall[i];
        }
        ar /= w; ag /= w; ab /= w;
        for (let i = 0; i < idx.length; i++) {
          const v = idx[i], f = fall[i] * (0.15 + s * 0.4);
          L.color[v * 3] += (ar - L.color[v * 3]) * f;
          L.color[v * 3 + 1] += (ag - L.color[v * 3 + 1]) * f;
          L.color[v * 3 + 2] += (ab - L.color[v * 3 + 2]) * f;
        }
        break;
      }
      case 'stripes':
      case 'unstripe': {
        const sg = this.tool === 'stripes' ? 1 : -1;
        for (let i = 0; i < idx.length; i++) {
          const v = idx[i];
          L.pattern[v] = Math.min(1, Math.max(0, L.pattern[v] + sg * fall[i] * (0.08 + s * 0.3)));
        }
        break;
      }
      case 'fluff':
      case 'trim': {
        const sg = this.tool === 'fluff' ? 1 : -1;
        for (let i = 0; i < idx.length; i++) {
          const v = idx[i];
          L.fur[v] = Math.min(2, Math.max(0, L.fur[v] + sg * fall[i] * (0.03 + s * 0.12)));
        }
        break;
      }
      case 'furSmooth':
      case 'sculptSmooth': {
        const arr = this.tool === 'furSmooth' ? L.fur : L.sculpt;
        let avg = 0, w = 0;
        for (let i = 0; i < idx.length; i++) { avg += arr[idx[i]] * fall[i]; w += fall[i]; }
        avg /= w;
        for (let i = 0; i < idx.length; i++) arr[idx[i]] += (avg - arr[idx[i]]) * fall[i] * (0.15 + s * 0.45);
        break;
      }
      case 'inflate':
      case 'deflate': {
        const sg = this.tool === 'inflate' ? 1 : -1;
        for (let i = 0; i < idx.length; i++) {
          const v = idx[i];
          L.sculpt[v] = Math.min(0.04, Math.max(-0.04, L.sculpt[v] + sg * fall[i] * (0.0006 + s * 0.0022) * (r / 0.05)));
        }
        break;
      }
      case 'comb': {
        if (!dir || dir.lengthSq() < 1e-10) break;
        const d = dir.clone().normalize();
        for (let i = 0; i < idx.length; i++) {
          const v = idx[i];
          const nx = nrm[v * 3], ny = nrm[v * 3 + 1], nz = nrm[v * 3 + 2];
          const dn = d.x * nx + d.y * ny + d.z * nz;
          let tx = d.x - dn * nx, ty = d.y - dn * ny, tz = d.z - dn * nz;
          const tl = Math.hypot(tx, ty, tz) || 1;
          tx /= tl; ty /= tl; tz /= tl;
          const f = fall[i] * (0.15 + s * 0.6);
          L.comb[v * 3] += (tx - L.comb[v * 3]) * f;
          L.comb[v * 3 + 1] += (ty - L.comb[v * 3 + 1]) * f;
          L.comb[v * 3 + 2] += (tz - L.comb[v * 3 + 2]) * f;
        }
        break;
      }
    }
    void mirrored;
  }

  private fillRegion(vertex: number) {
    const rig = this.rig;
    const r = rig.regionId[vertex];
    const L = rig.layers, c = this.color;
    const P = rig.geometry.getAttribute('position').array as Float32Array;
    const sideOf = Math.sign(P[vertex * 3]);
    for (let v = 0; v < rig.vcount; v++) {
      if (rig.regionId[v] !== r) continue;
      if (!this.symmetry && Math.sign(P[v * 3]) !== sideOf && Math.abs(P[v * 3]) > 0.01) continue;
      L.color[v * 3] = c.r; L.color[v * 3 + 1] = c.g; L.color[v * 3 + 2] = c.b;
    }
    this.cb.onLayers(['color']);
  }

  private showRing(local: THREE.Vector3) {
    if (!this.isBrush) return;
    this.rig.shared.uBrushPos.value.copy(local);
    this.rig.shared.uBrushRadius.value = this.radius;
    this.rig.shared.uBrushColor.value.copy(this.tool === 'paint' || this.tool === 'airbrush' ? this.color : new THREE.Color('#ffffff'));
    this.hoverOn = true;
  }

  hideRing() {
    this.rig.shared.uBrushRadius.value = 0;
    this.hoverOn = false;
  }
}
