import * as THREE from 'three';
import type { CatRig } from '../cat/catRig';

// Procedural cat locomotion with 2-bone IK.
// Each paw is planted on the ground while it bears weight and swings in an arc
// to its next spot, so feet never slide. Footfall patterns follow real cats:
//   walk   : back-left, front-left, back-right, front-right (lateral sequence)
//   trot   : diagonal pairs together
//   gallop : rotary - back-left, back-right, front-right, front-left, with a float

export type Gait = 'walk' | 'trot' | 'gallop';

interface Leg {
  id: 'FL' | 'FR' | 'BL' | 'BR';
  front: boolean;
  upper: THREE.Bone;
  lower: THREE.Bone;
  end: THREE.Bone;
  parent: THREE.Bone;
  sole: THREE.Vector3; // end-bone joint -> sole, in rest (parent) space
  pos: THREE.Vector3; // current foot world position
  planted: THREE.Vector3;
  from: THREE.Vector3;
  stance: boolean;
  swing: number; // 0..1 progress of the current swing (for paw curl)
}

const PATTERN: Record<Gait, { off: Record<Leg['id'], number>; duty: number; lift: number; stride: number; fmin: number; fmax: number }> = {
  walk: { off: { BL: 0, FL: 0.25, BR: 0.5, FR: 0.75 }, duty: 0.62, lift: 0.028, stride: 0.27, fmin: 0.9, fmax: 2.6 },
  trot: { off: { FL: 0, BR: 0.02, FR: 0.5, BL: 0.52 }, duty: 0.48, lift: 0.04, stride: 0.5, fmin: 1.6, fmax: 3.2 },
  gallop: { off: { BL: 0, BR: 0.1, FR: 0.44, FL: 0.54 }, duty: 0.3, lift: 0.06, stride: 0.95, fmin: 2.2, fmax: 3.6 },
};

export class CatGait {
  phase = 0;
  weight = 0; // 0 = animator pose only, 1 = full IK
  gait: Gait = 'walk';
  freq = 0;
  onStep?: (front: boolean) => void;
  private legs: Leg[] = [];
  private inv = new THREE.Matrix4();
  private v = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();

  constructor(private rig: CatRig) {
    const B = rig.boneByName;
    const mk = (id: Leg['id'], front: boolean, s: 'L' | 'R'): Leg => ({
      id, front,
      upper: B[(front ? 'frontUpper' : 'backThigh') + s],
      lower: B[(front ? 'frontLower' : 'backShin') + s],
      end: B[(front ? 'frontPaw' : 'backFoot') + s],
      parent: B[front ? 'chest' : 'pelvis'],
      sole: front ? new THREE.Vector3(0, -0.072, 0.03) : new THREE.Vector3(0, -0.118, 0.035),
      pos: new THREE.Vector3(), planted: new THREE.Vector3(), from: new THREE.Vector3(), stance: true, swing: 0,
    });
    this.legs = [mk('FL', true, 'L'), mk('FR', true, 'R'), mk('BL', false, 'L'), mk('BR', false, 'R')];
  }

  /** Where a paw would rest under the body right now (world). */
  private home(l: Leg, groundY: number, out: THREE.Vector3) {
    // the joint's rest spot in root space, a little narrower (cats walk on a line)
    const j = l.upper.parent ? l.upper.position : l.upper.position;
    const parentRest = l.parent === this.rig.boneByName['chest'] ? this.rest('chest') : this.rest('pelvis');
    out.set((parentRest.x + j.x) * 0.72, 0, parentRest.z + j.z + (l.front ? 0.035 : -0.035));
    out.applyMatrix4(this.rig.root.matrixWorld);
    out.y = groundY;
    return out;
  }

  private restCache: Record<string, THREE.Vector3> = {};
  private rest(name: string) {
    // accumulated rest offset of a body bone from the root (rest rotations are identity)
    let b: THREE.Object3D | null = this.rig.boneByName[name];
    const p = new THREE.Vector3();
    while (b && b !== this.rig.boneByName['root']) { p.add(b.position); b = b.parent; }
    return (this.restCache[name] = p);
  }

  /** Reset paws to their resting spots (e.g. after a teleport or a jump). */
  reset(groundY: number) {
    for (const l of this.legs) {
      this.home(l, groundY, l.pos);
      l.planted.copy(l.pos);
      l.stance = true;
    }
  }

  /**
   * Advance the gait. speed in m/s along the ground, vel = world velocity,
   * turn = rad/s (paws keep stepping when turning on the spot).
   */
  update(dt: number, speed: number, vel: THREE.Vector3, turn: number, groundY: number, gait: Gait, k: number, active: boolean) {
    const target = active ? 1 : 0;
    this.weight += (target - this.weight) * Math.min(1, dt * (active ? 8 : 6));
    this.gait = gait;
    const P = PATTERN[gait];
    const stepping = speed > 0.03 || Math.abs(turn) > 0.25;
    const stride = P.stride * k;
    this.freq = stepping ? THREE.MathUtils.clamp(speed / stride, P.fmin * (speed > 0.03 ? 1 : 0.7), P.fmax) : 0;
    this.phase = (this.phase + this.freq * dt) % 1;
    if (this.weight < 0.01) { this.reset(groundY); return; }
    const home = this.v;
    for (const l of this.legs) {
      this.home(l, groundY, home);
      if (!stepping) {
        // standing: settle paws gently back under the body
        l.pos.lerp(home, Math.min(1, dt * 4));
        l.pos.y = groundY;
        l.planted.copy(l.pos);
        l.stance = true;
        continue;
      }
      const u = (this.phase - P.off[l.id] + 1) % 1;
      const stance = u < P.duty;
      if (stance) {
        if (!l.stance) {
          l.planted.set(l.pos.x, groundY, l.pos.z);
          this.onStep?.(l.front);
        }
        l.planted.y = groundY;
        // a paw left far behind (sharp turn) is quietly re-placed
        if (l.planted.distanceTo(home) > 0.16 * k) l.planted.lerp(home, Math.min(1, dt * 6));
        l.pos.copy(l.planted);
        l.swing = 0;
      } else {
        const s = (u - P.duty) / (1 - P.duty);
        if (l.stance) l.from.copy(l.pos);
        const remain = ((1 - s) * (1 - P.duty)) / Math.max(this.freq, 0.1);
        const half = (P.duty / Math.max(this.freq, 0.1)) * 0.5;
        const tx = home.x + vel.x * (remain + half), tz = home.z + vel.z * (remain + half);
        const e = s * s * (3 - 2 * s);
        l.pos.set(l.from.x + (tx - l.from.x) * e, groundY + Math.sin(Math.PI * s) * P.lift * k * (l.front ? 1 : 1.15), l.from.z + (tz - l.from.z) * e);
        l.swing = s;
      }
      l.stance = stance;
    }
  }

  /** Solve the legs after the animator has posed the body. */
  apply() {
    if (this.weight < 0.01) return;
    this.rig.root.updateMatrixWorld(true);
    for (const l of this.legs) this.solve(l);
  }

  private solve(l: Leg) {
    const { upper, lower, end, parent } = l;
    this.inv.copy(parent.matrixWorld).invert();
    // foot target in the parent's space, then the joint (wrist / hock) above it
    const t = l.pos.clone().applyMatrix4(this.inv).sub(l.sole).sub(upper.position);
    const A = lower.position, Bv = end.position;
    const a = A.length(), b = Bv.length();
    let d = Math.hypot(t.z, t.y);
    d = THREE.MathUtils.clamp(d, Math.abs(a - b) + 1e-3, (a + b) * 0.995);
    const phiT = Math.atan2(t.z, -t.y);
    const cosA = THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
    const alpha = Math.acos(cosA);
    // front: elbow points back; hind: knee points forward
    const phiU = l.front ? phiT - alpha : phiT + alpha;
    const ez = Math.sin(phiU) * a, ey = -Math.cos(phiU) * a;
    const tz = Math.sin(phiT) * d, ty = -Math.cos(phiT) * d;
    const phiL = Math.atan2(tz - ez, -(ty - ey));
    const restU = Math.atan2(A.z, -A.y), restL = Math.atan2(Bv.z, -Bv.y);
    const thU = restU - phiU;
    const thL = restL - phiL - thU;
    // paw stays level on the ground; it curls a little while swinging
    const curl = Math.sin(Math.PI * l.swing) * (l.front ? 0.9 : 0.6);
    const thE = -(thU + thL) + curl;
    const roll = Math.atan2(t.x, Math.max(0.05, -t.y)) * 0.8;
    const w = this.weight;
    this.e.set(thU, 0, roll, 'ZYX');
    upper.quaternion.slerp(this.q.setFromEuler(this.e), w);
    this.e.set(thL, 0, 0);
    lower.quaternion.slerp(this.q.setFromEuler(this.e), w);
    this.e.set(thE, 0, 0);
    end.quaternion.slerp(this.q.setFromEuler(this.e), w);
  }
}
