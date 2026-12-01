import * as THREE from 'three';
import { toon } from './builder';

export interface NpcLook {
  skin: string;
  hair: string;
  hairStyle: 'short' | 'bob' | 'long' | 'bun' | 'bald' | 'cap' | 'pony';
  top: string;
  bottom: string;
  skirt?: boolean;
  apron?: string;
  glasses?: boolean;
  height: number; // metres
  build?: number; // width multiplier
  shoes?: string;
  capColor?: string;
  backpack?: string;
  stripes?: string; // konbini uniform stripe colour
}

export type NpcMode = 'idle' | 'walk' | 'sit' | 'crouch';
export type Gesture = 'point' | 'wave' | 'bow' | 'nod' | 'give' | 'pay' | 'kick' | 'read' | 'wipe' | null;

const capsule = (r: number, len: number, col: string, sx = 1, sz = 1) => {
  const g = new THREE.CapsuleGeometry(r, len, 4, 12);
  g.translate(0, -len / 2 - r * 0.6, 0);
  g.scale(sx, 1, sz);
  const m = new THREE.Mesh(g, toon(col));
  m.castShadow = true;
  return m;
};

/** A stylised townsperson built from simple shapes, animated procedurally. */
export class NpcModel {
  root = new THREE.Group();
  private hips = new THREE.Group();
  private spine = new THREE.Group();
  private neck = new THREE.Group();
  head = new THREE.Group();
  private sh: THREE.Group[] = [new THREE.Group(), new THREE.Group()];
  private el: THREE.Group[] = [new THREE.Group(), new THREE.Group()];
  private hp: THREE.Group[] = [new THREE.Group(), new THREE.Group()];
  private kn: THREE.Group[] = [new THREE.Group(), new THREE.Group()];
  handR = new THREE.Group();
  private eyes: THREE.Mesh[] = [];
  private mouth: THREE.Mesh;
  private phase = 0;
  private blinkT = 2;
  private hipH: number;
  private thigh: number;
  private shin: number;
  // smoothed pose state
  private cur = new Map<THREE.Object3D, THREE.Euler>();
  private tgt = new Map<THREE.Object3D, number[]>();
  talking = 0;
  gesture: Gesture = null;
  gestureT = 0;
  lookAt: THREE.Vector3 | null = null;
  seatY = 0.47;

  constructor(public look: NpcLook) {
    const h = look.height, k = h / 1.65, b = look.build ?? 1;
    this.hipH = 0.86 * k;
    this.thigh = 0.42 * k;
    this.shin = 0.4 * k;
    this.root.add(this.hips);
    this.hips.position.y = this.hipH;
    // legs
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? 1 : -1;
      const hip = this.hp[i], knee = this.kn[i];
      hip.position.set(0.09 * s * b, -0.02, 0);
      this.hips.add(hip);
      hip.add(look.skirt ? capsule(0.055 * b, this.thigh - 0.06, look.skin) : capsule(0.075 * b, this.thigh - 0.08, look.bottom));
      knee.position.y = -this.thigh;
      hip.add(knee);
      knee.add(look.skirt ? capsule(0.05 * b, this.shin - 0.06, look.skin) : capsule(0.065 * b, this.shin - 0.08, look.bottom));
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.1 * b, 0.07, 0.24), toon(look.shoes ?? '#3a3330'));
      shoe.position.set(0, -this.shin - 0.03, 0.05);
      shoe.castShadow = true;
      knee.add(shoe);
    }
    // pelvis / skirt
    const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.16 * b, 14, 10), toon(look.bottom));
    pelvis.scale.set(1.05, 0.7, 0.75);
    pelvis.castShadow = true;
    this.hips.add(pelvis);
    if (look.skirt) {
      const sk = new THREE.Mesh(new THREE.CylinderGeometry(0.15 * b, 0.27 * b, 0.42 * k, 18, 1, true), toon(look.bottom, { side: THREE.DoubleSide }));
      sk.position.y = -0.18 * k;
      sk.castShadow = true;
      this.hips.add(sk);
    }
    // torso
    this.hips.add(this.spine);
    this.spine.position.y = 0.05;
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.15 * b, 0.32 * k, 4, 14), toon(look.top));
    torso.position.y = 0.26 * k;
    torso.scale.set(1.05, 1, 0.72);
    torso.castShadow = true;
    this.spine.add(torso);
    if (look.stripes) {
      for (const y of [0.12, 0.2]) {
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.162 * b, 0.162 * b, 0.025, 16, 1, true), toon(look.stripes));
        band.scale.set(1.05, 1, 0.74);
        band.position.y = y * k + 0.06;
        this.spine.add(band);
      }
    }
    if (look.apron) {
      const ap = new THREE.Mesh(new THREE.BoxGeometry(0.28 * b, 0.62 * k, 0.02), toon(look.apron));
      ap.position.set(0, 0.06 * k, 0.12 * b);
      ap.castShadow = true;
      this.spine.add(ap);
    }
    if (look.backpack) {
      const bp = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.16), toon(look.backpack));
      bp.position.set(0, 0.3 * k, -0.16);
      bp.castShadow = true;
      this.spine.add(bp);
    }
    // arms
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? 1 : -1;
      const sh = this.sh[i], el = this.el[i];
      sh.position.set(0.19 * s * b, 0.48 * k, 0);
      this.spine.add(sh);
      sh.add(capsule(0.05, 0.22 * k, look.top));
      el.position.y = -0.3 * k;
      sh.add(el);
      el.add(capsule(0.042, 0.2 * k, look.skin));
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), toon(look.skin));
      hand.position.y = -0.29 * k;
      el.add(hand);
      if (i === 1) {
        this.handR.position.y = -0.3 * k;
        el.add(this.handR);
      }
    }
    // neck & head
    this.neck.position.y = 0.58 * k;
    this.spine.add(this.neck);
    const nk = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.1, 10), toon(look.skin));
    nk.position.y = 0.04;
    this.neck.add(nk);
    this.head.position.y = 0.17;
    this.neck.add(this.head);
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.115, 20, 16), toon(look.skin));
    face.scale.set(1, 1.1, 1.02);
    face.castShadow = true;
    this.head.add(face);
    for (const s of [1, -1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), toon('#231c1c'));
      e.position.set(0.042 * s, 0.01, 0.104);
      e.scale.set(1, 1.35, 0.6);
      this.head.add(e);
      this.eyes.push(e);
      const blush = new THREE.Mesh(new THREE.CircleGeometry(0.018, 10), toon('#f2a5a0', { opacity: 0.55 }));
      blush.position.set(0.06 * s, -0.025, 0.1);
      blush.rotation.y = 0.5 * s;
      this.head.add(blush);
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 8), toon(look.skin));
      ear.position.set(0.112 * s, 0, 0);
      ear.scale.set(0.5, 1, 0.8);
      this.head.add(ear);
    }
    this.mouth = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 0.01), toon('#7a3a3a'));
    this.mouth.position.set(0, -0.045, 0.108);
    this.head.add(this.mouth);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), toon(look.skin));
    nose.position.set(0, -0.012, 0.117);
    this.head.add(nose);
    this.addHair(look);
    if (look.glasses) {
      for (const s of [1, -1]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.027, 0.004, 6, 16), toon('#3a3030'));
        ring.position.set(0.043 * s, 0.01, 0.112);
        this.head.add(ring);
      }
      const br = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.004, 0.004), toon('#3a3030'));
      br.position.set(0, 0.012, 0.118);
      this.head.add(br);
    }
    this.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).receiveShadow = false; });
  }

  private addHair(look: NpcLook) {
    const m = toon(look.hair);
    const add = (g: THREE.BufferGeometry, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      mesh.castShadow = true;
      this.head.add(mesh);
      return mesh;
    };
    const cap = () => add(new THREE.SphereGeometry(0.126, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), 0, 0.012, -0.008, 1, 1.12, 1.04);
    switch (look.hairStyle) {
      case 'bald':
        add(new THREE.SphereGeometry(0.118, 14, 10, 0, Math.PI * 2, Math.PI * 0.42, Math.PI * 0.25), 0, 0.0, -0.01, 1.02, 1.1, 1.02);
        break;
      case 'cap': {
        cap();
        const c = toon(look.capColor ?? '#3b6aa8');
        const top = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), c);
        top.position.y = 0.03;
        top.scale.set(1, 0.9, 1.05);
        this.head.add(top);
        const brim = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.012, 0.11), c);
        brim.position.set(0, 0.04, 0.14);
        this.head.add(brim);
        break;
      }
      default: {
        cap();
        // fringe
        add(new THREE.SphereGeometry(0.07, 12, 8), 0, 0.1, 0.075, 1.45, 0.38, 0.55);
        if (look.hairStyle === 'bob') add(new THREE.SphereGeometry(0.13, 14, 10), 0, -0.02, -0.02, 1.08, 0.95, 1.0);
        if (look.hairStyle === 'long') add(new THREE.BoxGeometry(0.24, 0.32, 0.08), 0, -0.13, -0.08);
        if (look.hairStyle === 'bun') add(new THREE.SphereGeometry(0.06, 12, 10), 0, 0.14, -0.06);
        if (look.hairStyle === 'pony') {
          add(new THREE.SphereGeometry(0.04, 10, 8), 0, 0.06, -0.13);
          add(new THREE.CapsuleGeometry(0.035, 0.14, 4, 8), 0, -0.04, -0.15);
        }
        break;
      }
    }
  }

  private target(o: THREE.Object3D, x: number, y = 0, z = 0) {
    if (!this.cur.has(o)) this.cur.set(o, new THREE.Euler());
    this.tgt.set(o, [x, y, z]);
  }

  /** Animate. speed = m/s along the ground. */
  update(dt: number, mode: NpcMode, speed: number) {
    const k = this.look.height / 1.65;
    // reset targets
    for (const o of [this.hips, this.spine, this.neck, this.head, ...this.sh, ...this.el, ...this.hp, ...this.kn]) this.target(o, 0, 0, 0);
    let hipY = this.hipH;
    const t = performance.now() / 1000;
    if (mode === 'walk') {
      this.phase += dt * speed / (0.62 * k) * Math.PI;
      const s = Math.sin(this.phase), c = Math.cos(this.phase);
      this.target(this.hp[0], s * 0.5);
      this.target(this.hp[1], -s * 0.5);
      this.target(this.kn[0], Math.max(0, -c) * 0.75 + 0.05);
      this.target(this.kn[1], Math.max(0, c) * 0.75 + 0.05);
      this.target(this.sh[0], -s * 0.4, 0, -0.06);
      this.target(this.sh[1], s * 0.4, 0, 0.06);
      this.target(this.el[0], -0.25);
      this.target(this.el[1], -0.25);
      this.target(this.spine, 0.04, s * 0.06);
      hipY += Math.abs(c) * 0.025 - 0.01;
    } else if (mode === 'sit') {
      hipY = this.seatY + 0.08;
      for (let i = 0; i < 2; i++) {
        this.target(this.hp[i], -1.5, 0, i ? 0.05 : -0.05);
        this.target(this.kn[i], 1.5);
        this.target(this.sh[i], -0.35, 0, i ? 0.1 : -0.1);
        this.target(this.el[i], -0.7);
      }
      this.target(this.spine, -0.05 + Math.sin(t * 1.1) * 0.01);
    } else if (mode === 'crouch') {
      hipY = 0.42 * k;
      for (let i = 0; i < 2; i++) {
        this.target(this.hp[i], -1.25, 0, i ? 0.25 : -0.25);
        this.target(this.kn[i], 2.1);
      }
      this.target(this.spine, 0.55);
      this.target(this.neck, -0.25);
      this.target(this.head, -0.2);
      this.target(this.sh[1], -1.05 + Math.sin(t * 7) * 0.12, 0, 0.12);
      this.target(this.el[1], -0.3);
      this.target(this.sh[0], -0.2, 0, -0.1);
    } else {
      // idle breathing + weight shift
      this.target(this.spine, Math.sin(t * 1.3) * 0.015, Math.sin(t * 0.4) * 0.04);
      this.target(this.sh[0], 0.02, 0, -0.07);
      this.target(this.sh[1], 0.02, 0, 0.07);
      this.target(this.el[0], -0.12);
      this.target(this.el[1], -0.12);
    }
    // gestures
    if (this.gesture) {
      this.gestureT += dt;
      const g = this.gesture, gt = this.gestureT;
      const env = Math.min(1, gt / 0.25) * Math.min(1, Math.max(0, (2.2 - gt) / 0.4));
      if (g === 'point') { this.target(this.sh[1], -1.45 * env, 0.5 * env, 0.25 * env); this.target(this.el[1], -0.05); }
      else if (g === 'wave') { this.target(this.sh[1], -2.6 * env, 0, 0.3 * env); this.target(this.el[1], -0.6 + Math.sin(gt * 12) * 0.4 * env); }
      else if (g === 'bow') { const e = Math.sin(Math.min(1, gt / 1.1) * Math.PI); this.target(this.spine, 0.5 * e); this.target(this.neck, 0.2 * e); }
      else if (g === 'nod') { this.target(this.head, Math.sin(Math.min(1, gt / 0.6) * Math.PI) * 0.35); }
      else if (g === 'give' || g === 'pay') { this.target(this.sh[0], -1.0 * env); this.target(this.sh[1], -1.0 * env); this.target(this.el[0], -0.5 * env); this.target(this.el[1], -0.5 * env); }
      else if (g === 'kick') { const e = Math.sin(Math.min(1, gt / 0.45) * Math.PI); this.target(this.hp[1], -1.1 * e); this.target(this.kn[1], 0.3 * e); }
      else if (g === 'read') { this.target(this.sh[0], -1.1, 0, -0.2); this.target(this.sh[1], -1.1, 0, 0.2); this.target(this.el[0], -0.9); this.target(this.el[1], -0.9); this.target(this.head, 0.35); }
      else if (g === 'wipe') { this.target(this.sh[1], -0.9, Math.sin(gt * 6) * 0.4, 0.2); this.target(this.el[1], -0.6); this.target(this.spine, 0.2); }
      if ((g !== 'read' && g !== 'wipe' && gt > 2.3) || gt > 30) this.gesture = null;
    }
    // look at
    if (this.lookAt) {
      const hw = this.head.getWorldPosition(new THREE.Vector3());
      const d = this.lookAt.clone().sub(hw);
      const inv = new THREE.Quaternion().copy(this.root.getWorldQuaternion(new THREE.Quaternion())).invert();
      d.applyQuaternion(inv);
      const yaw = THREE.MathUtils.clamp(Math.atan2(d.x, d.z), -1.1, 1.1);
      const pitch = THREE.MathUtils.clamp(-Math.atan2(d.y, Math.hypot(d.x, d.z)), -0.5, 0.7);
      const e = this.tgt.get(this.head)!;
      this.target(this.head, e[0] + pitch * 0.7, yaw * 0.7);
      const n = this.tgt.get(this.neck)!;
      this.target(this.neck, n[0] + pitch * 0.3, yaw * 0.3);
    }
    // apply with smoothing
    const a = 1 - Math.pow(0.0008, dt);
    for (const [o, e] of this.cur) {
      const tgt = this.tgt.get(o)!;
      e.x += (tgt[0] - e.x) * a;
      e.y += (tgt[1] - e.y) * a;
      e.z += (tgt[2] - e.z) * a;
      o.rotation.set(e.x, e.y, e.z, 'YXZ');
    }
    this.hips.position.y += (hipY - this.hips.position.y) * a;
    // face: blink + talk
    this.blinkT -= dt;
    let bl = 1;
    if (this.blinkT < 0) {
      bl = 0.1;
      if (this.blinkT < -0.12) this.blinkT = 2 + Math.random() * 3;
    }
    for (const e of this.eyes) e.scale.y = 1.35 * bl;
    const open = this.talking > 0 ? 0.5 + 0.5 * Math.abs(Math.sin(t * 13)) : 0;
    this.mouth.scale.set(1, 1 + open * 3, 1);
    this.talking = Math.max(0, this.talking - dt);
  }

  setGesture(g: Gesture) {
    this.gesture = g;
    this.gestureT = 0;
  }

  headWorld(out = new THREE.Vector3()) {
    return this.head.getWorldPosition(out);
  }
}
