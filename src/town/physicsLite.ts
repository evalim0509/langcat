import * as THREE from 'three';
import type { BodyLike, CharacterLike, PhysicsLike, PropBody, PropShape, Quat, Vec } from './physicsApi';

// A small JavaScript physics engine used when WebAssembly is unavailable.
// Static world: oriented boxes + upright cylinders in a grid. Props are
// approximated by spheres that bounce, slide and tumble. Good enough to knock
// a cup off a counter.

const G = 13.5;
const CELL = 2;

interface SBox { kind: 0; c: THREE.Vector3; h: THREE.Vector3; q: THREE.Quaternion; qi: THREE.Quaternion; tag: string; id: number }
interface SCyl { kind: 1; c: THREE.Vector3; hh: number; r: number; tag: string; id: number }
type Shape = SBox | SCyl;

let nextHandle = 1;
class LiteBody implements BodyLike {
  readonly handle = nextHandle++;
  pos = new THREE.Vector3();
  quat = new THREE.Quaternion();
  vel = new THREE.Vector3();
  ang = new THREE.Vector3();
  sleeping = true;
  still = 0;
  constructor(public m: number, public r: number, public bounce: number) {}
  translation() { return { x: this.pos.x, y: this.pos.y, z: this.pos.z }; }
  rotation() { return { x: this.quat.x, y: this.quat.y, z: this.quat.z, w: this.quat.w }; }
  linvel() { return { x: this.vel.x, y: this.vel.y, z: this.vel.z }; }
  mass() { return this.m; }
  isSleeping() { return this.sleeping; }
  wakeUp() { this.sleeping = false; this.still = 0; }
  sleep() { this.sleeping = true; this.vel.set(0, 0, 0); this.ang.set(0, 0, 0); }
  applyImpulse(v: Vec) { this.vel.x += v.x / this.m; this.vel.y += v.y / this.m; this.vel.z += v.z / this.m; this.wakeUp(); }
  applyTorqueImpulse(v: Vec) { const I = 0.4 * this.m * this.r * this.r; this.ang.x += v.x / I; this.ang.y += v.y / I; this.ang.z += v.z / I; this.wakeUp(); }
  setTranslation(v: Vec) { this.pos.set(v.x, v.y, v.z); }
  setRotation(q: Quat) { this.quat.set(q.x, q.y, q.z, q.w); }
  setLinvel(v: Vec) { this.vel.set(v.x, v.y, v.z); }
  setAngvel(v: Vec) { this.ang.set(v.x, v.y, v.z); }
}

export class LitePhysics implements PhysicsLike {
  readonly kind = 'lite' as const;
  props: PropBody[] = [];
  tags = new Map<number, string>();
  private shapes: Shape[] = [];
  private grid = new Map<string, number[]>();
  private big: number[] = []; // shapes too large for the grid
  private stamp = 0;
  private seen: number[] = [];
  private acc = 0;
  get alpha() { return this.acc / this.step; }
  private readonly step = 1 / 60;
  private bodies = new Map<number, { b: LiteBody; p: PropBody }>();
  private tmp = new THREE.Vector3();

  // ---- static world -------------------------------------------------------------
  private insert(s: Shape, min: THREE.Vector3, max: THREE.Vector3) {
    this.shapes.push(s);
    this.seen.push(0);
    const x0 = Math.floor(min.x / CELL), x1 = Math.floor(max.x / CELL), z0 = Math.floor(min.z / CELL), z1 = Math.floor(max.z / CELL);
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > 400) { this.big.push(s.id); return; }
    for (let i = x0; i <= x1; i++) for (let k = z0; k <= z1; k++) {
      const key = i + ',' + k;
      let a = this.grid.get(key);
      if (!a) this.grid.set(key, (a = []));
      a.push(s.id);
    }
  }

  box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, tag = '', yaw = 0, rot?: THREE.Quaternion) {
    const q = rot ? rot.clone() : new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const s: SBox = { kind: 0, c: new THREE.Vector3(cx, cy, cz), h: new THREE.Vector3(hx, hy, hz), q, qi: q.clone().invert(), tag, id: this.shapes.length };
    const box = new THREE.Box3();
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) box.expandByPoint(new THREE.Vector3(hx * sx, hy * sy, hz * sz).applyQuaternion(q).add(s.c));
    this.insert(s, box.min, box.max);
  }

  cylinder(cx: number, cy: number, cz: number, halfH: number, r: number, tag = '') {
    const s: SCyl = { kind: 1, c: new THREE.Vector3(cx, cy, cz), hh: halfH, r, tag, id: this.shapes.length };
    this.insert(s, new THREE.Vector3(cx - r, cy - halfH, cz - r), new THREE.Vector3(cx + r, cy + halfH, cz + r));
  }

  private near(x: number, z: number, rad: number, out: Shape[]) {
    out.length = 0;
    const st = ++this.stamp;
    for (const id of this.big) { this.seen[id] = st; out.push(this.shapes[id]); }
    const x0 = Math.floor((x - rad) / CELL), x1 = Math.floor((x + rad) / CELL), z0 = Math.floor((z - rad) / CELL), z1 = Math.floor((z + rad) / CELL);
    for (let i = x0; i <= x1; i++) for (let k = z0; k <= z1; k++) {
      const a = this.grid.get(i + ',' + k);
      if (!a) continue;
      for (const id of a) if (this.seen[id] !== st) { this.seen[id] = st; out.push(this.shapes[id]); }
    }
    return out;
  }

  /** Sphere vs shape: returns penetration depth and writes the push-out normal. */
  private contact(s: Shape, p: THREE.Vector3, r: number, n: THREE.Vector3): number {
    if (s.kind === 0) {
      const l = this.tmp.copy(p).sub(s.c).applyQuaternion(s.qi);
      const cx = Math.max(-s.h.x, Math.min(s.h.x, l.x)), cy = Math.max(-s.h.y, Math.min(s.h.y, l.y)), cz = Math.max(-s.h.z, Math.min(s.h.z, l.z));
      const dx = l.x - cx, dy = l.y - cy, dz = l.z - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > r * r) return 0;
      if (d2 > 1e-10) {
        const d = Math.sqrt(d2);
        n.set(dx / d, dy / d, dz / d).applyQuaternion(s.q);
        return r - d;
      }
      // centre inside: push out along the shallowest axis
      const px = s.h.x - Math.abs(l.x), py = s.h.y - Math.abs(l.y), pz = s.h.z - Math.abs(l.z);
      if (py <= px && py <= pz) { n.set(0, Math.sign(l.y) || 1, 0); return py + r; }
      if (px <= pz) { n.set(Math.sign(l.x) || 1, 0, 0); } else { n.set(0, 0, Math.sign(l.z) || 1); }
      n.applyQuaternion(s.q);
      return Math.min(px, pz) + r;
    }
    const dx = p.x - s.c.x, dz = p.z - s.c.z, dy = p.y - s.c.y;
    const rad = Math.hypot(dx, dz);
    const cr = Math.min(rad, s.r), cy = Math.max(-s.hh, Math.min(s.hh, dy));
    const ox = rad > 1e-6 ? (dx / rad) * (rad - cr) : 0, oz = rad > 1e-6 ? (dz / rad) * (rad - cr) : 0, oy = dy - cy;
    const d = Math.hypot(ox, oy, oz);
    if (d > r) return 0;
    if (d > 1e-6) { n.set(ox / d, oy / d, oz / d); return r - d; }
    if (s.hh - Math.abs(dy) < s.r - rad) { n.set(0, Math.sign(dy) || 1, 0); return s.hh - Math.abs(dy) + r; }
    n.set(dx / (rad || 1), 0, dz / (rad || 1)); return s.r - rad + r;
  }

  private resolve(p: THREE.Vector3, r: number, normals?: THREE.Vector3[]) {
    const list: Shape[] = [];
    const n = new THREE.Vector3();
    this.near(p.x, p.z, r + 0.5, list);
    for (let it = 0; it < 4; it++) {
      let any = false;
      for (const s of list) {
        const d = this.contact(s, p, r, n);
        if (d > 1e-5) { p.addScaledVector(n, d); any = true; normals?.push(n.clone()); }
      }
      if (!any) break;
    }
  }

  // ---- props --------------------------------------------------------------------------
  prop(mesh: THREE.Object3D, kind: string, shape: PropShape, mass: number) {
    let r: number, bounce = 0.15;
    if (shape.ball) { r = shape.ball; bounce = 0.5; }
    else if (shape.cyl) r = Math.max(shape.cyl[1], shape.cyl[0] * 0.7);
    else { const [x, y, z] = shape.box!; r = Math.max(Math.min(x, y, z), 0.35 * Math.max(x, y, z)); }
    const b = new LiteBody(mass, r, bounce);
    b.pos.copy(mesh.position);
    b.quat.copy(mesh.quaternion);
    const pb: PropBody = { body: b, mesh, kind, home: { p: mesh.position.clone(), q: mesh.quaternion.clone() }, touchedAt: -1e9, restY: mesh.position.y, settledFall: true, offFloorSince: 0 };
    this.props.push(pb);
    this.bodies.set(b.handle, { b, p: pb });
    return pb;
  }

  update(dt: number, beforeStep?: (h: number) => void) {
    this.acc = Math.min(this.acc + dt, this.step * 4);
    while (this.acc >= this.step) {
      beforeStep?.(this.step);
      this.simulate(this.step);
      this.acc -= this.step;
    }
    for (const pr of this.props) {
      const b = pr.body as LiteBody;
      if (b.sleeping) continue;
      pr.mesh.position.copy(b.pos);
      pr.mesh.quaternion.copy(b.quat);
    }
  }

  private simulate(h: number) {
    const normals: THREE.Vector3[] = [];
    const awake = this.props.map((p) => p.body as LiteBody).filter((b) => !b.sleeping);
    for (const b of awake) {
      b.vel.y -= G * h;
      b.pos.addScaledVector(b.vel, h);
      normals.length = 0;
      this.resolve(b.pos, b.r, normals);
      let onGround = false;
      for (const n of normals) {
        const vn = b.vel.dot(n);
        if (vn < 0) b.vel.addScaledVector(n, -(1 + b.bounce) * vn);
        if (n.y > 0.6) onGround = true;
      }
      if (onGround) {
        b.vel.x *= 1 - Math.min(1, 6 * h);
        b.vel.z *= 1 - Math.min(1, 6 * h);
        // roll along the ground
        b.ang.set(b.vel.z / b.r, b.ang.y * 0.9, -b.vel.x / b.r);
      } else b.ang.multiplyScalar(1 - 0.2 * h);
      const w = b.ang.length();
      if (w > 1e-4) b.quat.premultiply(new THREE.Quaternion().setFromAxisAngle(this.tmp.copy(b.ang).divideScalar(w), w * h));
      if (b.vel.length() < 0.06 && onGround) { if ((b.still += h) > 0.5) b.sleep(); } else b.still = 0;
      if (b.pos.y < -2) b.sleep();
    }
    // props bumping each other
    for (let i = 0; i < awake.length; i++) {
      const a = awake[i];
      for (const p of this.props) {
        const b = p.body as LiteBody;
        if (b === a) continue;
        const d = a.pos.distanceTo(b.pos), m = a.r + b.r;
        if (d >= m || d < 1e-6) continue;
        const n = b.pos.clone().sub(a.pos).divideScalar(d);
        const push = (m - d) / 2;
        a.pos.addScaledVector(n, -push);
        b.pos.addScaledVector(n, push);
        const rel = a.vel.dot(n) - b.vel.dot(n);
        if (rel > 0) { a.vel.addScaledVector(n, -rel * 0.6); b.vel.addScaledVector(n, rel * 0.6 * (a.m / b.m)); b.wakeUp(); }
      }
    }
  }

  resetProp(pr: PropBody) {
    const b = pr.body as LiteBody;
    b.pos.copy(pr.home.p);
    b.quat.copy(pr.home.q);
    b.sleep();
    pr.mesh.position.copy(pr.home.p);
    pr.mesh.quaternion.copy(pr.home.q);
    pr.restY = pr.home.p.y;
  }

  // ---- queries --------------------------------------------------------------------------
  private rayShape(s: Shape, o: THREE.Vector3, d: THREE.Vector3, max: number): number {
    if (s.kind === 0) {
      const lo = o.clone().sub(s.c).applyQuaternion(s.qi), ld = d.clone().applyQuaternion(s.qi);
      let t0 = 0, t1 = max;
      for (const a of ['x', 'y', 'z'] as const) {
        const h = s.h[a];
        if (Math.abs(ld[a]) < 1e-9) { if (lo[a] < -h || lo[a] > h) return Infinity; continue; }
        let ta = (-h - lo[a]) / ld[a], tb = (h - lo[a]) / ld[a];
        if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
        if (t0 > t1) return Infinity;
      }
      return t0;
    }
    // upright cylinder: side + caps
    let best = Infinity;
    const ox = o.x - s.c.x, oz = o.z - s.c.z;
    const a = d.x * d.x + d.z * d.z, bq = 2 * (ox * d.x + oz * d.z), c = ox * ox + oz * oz - s.r * s.r;
    if (c <= 0 && Math.abs(o.y - s.c.y) <= s.hh) return 0;
    if (a > 1e-9) {
      const disc = bq * bq - 4 * a * c;
      if (disc >= 0) {
        const t = (-bq - Math.sqrt(disc)) / (2 * a);
        if (t >= 0 && t <= max && Math.abs(o.y + d.y * t - s.c.y) <= s.hh) best = t;
      }
    }
    if (Math.abs(d.y) > 1e-9) for (const cap of [s.c.y + s.hh, s.c.y - s.hh]) {
      const t = (cap - o.y) / d.y;
      if (t >= 0 && t <= max) { const x = ox + d.x * t, z = oz + d.z * t; if (x * x + z * z <= s.r * s.r) best = Math.min(best, t); }
    }
    return best;
  }

  private cast(o: THREE.Vector3, d: THREE.Vector3, max: number) {
    const list: Shape[] = [];
    let best = Infinity, tag = '';
    const steps = Math.max(1, Math.ceil(max / CELL));
    const seen = new Set<number>();
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * max;
      this.near(o.x + d.x * t, o.z + d.z * t, 0.5, list);
      for (const s of list) {
        if (seen.has(s.id)) continue;
        seen.add(s.id);
        const hit = this.rayShape(s, o, d, max);
        if (hit < best) { best = hit; tag = s.tag; }
      }
    }
    return { t: best, tag };
  }

  groundBelow(x: number, y: number, z: number, maxDist = 5, onlyStatic = true) {
    const o = new THREE.Vector3(x, y, z), d = new THREE.Vector3(0, -1, 0);
    let { t, tag } = this.cast(o, d, maxDist);
    if (!onlyStatic) for (const p of this.props) {
      const b = p.body as LiteBody;
      const dx = b.pos.x - x, dz = b.pos.z - z;
      if (dx * dx + dz * dz > b.r * b.r || b.pos.y > y) continue;
      const tt = y - (b.pos.y + Math.sqrt(b.r * b.r - dx * dx - dz * dz));
      if (tt >= 0 && tt < t) { t = tt; tag = ''; }
    }
    return t <= maxDist ? { y: y - t, tag } : null;
  }

  rayStatic(from: THREE.Vector3, to: THREE.Vector3) {
    const d = to.clone().sub(from);
    const len = d.length();
    if (len < 1e-4) return len;
    d.divideScalar(len);
    return Math.min(len, this.cast(from, d, len).t);
  }

  // ---- the cat ---------------------------------------------------------------------------
  createCharacter(radius: number, at: Vec): CharacterLike {
    const pos = new THREE.Vector3(at.x, at.y, at.z);
    let r = radius;
    let grounded = false;
    const self = this;
    const STEP = 0.17;
    const blocked = (p: THREE.Vector3) => {
      const list: Shape[] = [];
      const n = new THREE.Vector3();
      self.near(p.x, p.z, r + 0.5, list);
      for (const s of list) if (self.contact(s, p, r * 0.98, n) > 1e-4) return true;
      return false;
    };
    return {
      setRadius(nr: number) { r = nr; },
      teleport(p: Vec) { pos.set(p.x, p.y, p.z); },
      position() { return { x: pos.x, y: pos.y, z: pos.z }; },
      move(want: Vec) {
        const start = pos.clone();
        const normals: THREE.Vector3[] = [];
        // horizontal
        pos.x += want.x; pos.z += want.z;
        self.resolve(pos, r, normals);
        const wantH = Math.hypot(want.x, want.z), gotH = Math.hypot(pos.x - start.x, pos.z - start.z);
        if (grounded && wantH > 1e-5 && gotH < wantH * 0.5) {
          // try stepping up a curb / low edge
          const p2 = start.clone();
          p2.y += STEP;
          if (!blocked(p2)) {
            p2.x += want.x; p2.z += want.z;
            if (!blocked(p2)) {
              const g = self.groundBelow(p2.x, p2.y, p2.z, STEP + r + 0.02);
              if (g && g.y + r >= start.y - 0.01) { pos.copy(p2); pos.y = g.y + r; }
            }
          }
        }
        // vertical
        normals.length = 0;
        pos.y += want.y;
        self.resolve(pos, r, normals);
        let g = normals.some((n) => n.y > 0.55);
        // snap down small drops while walking
        if (!g && grounded && want.y <= 0) {
          const gb = self.groundBelow(pos.x, pos.y, pos.z, r + 0.09);
          if (gb) { pos.y = gb.y + r; g = true; }
        }
        grounded = g;
        // push props out of the way
        const touched: PropBody[] = [];
        for (const p of self.props) {
          const b = p.body as LiteBody;
          const d = b.pos.distanceTo(pos), m = b.r + r;
          if (d >= m) continue;
          const n = b.pos.clone().sub(pos);
          n.y = Math.max(0, n.y);
          if (n.lengthSq() < 1e-8) n.set(0, 1, 0);
          n.normalize();
          b.pos.addScaledVector(n, m - d);
          const sp = Math.max(0.25, (want.x * n.x + want.z * n.z) * 60);
          b.vel.x += n.x * sp * 0.6; b.vel.z += n.z * sp * 0.6; b.vel.y += 0.3;
          b.wakeUp();
          touched.push(p);
        }
        return { m: { x: pos.x - start.x, y: pos.y - start.y, z: pos.z - start.z }, grounded, touched };
      },
    };
  }
}
