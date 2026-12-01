import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { HUMAN_BONES, HumanMesh, outfitColors } from './human';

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
  stripes?: string;
  longSleeves?: boolean;
}

export type NpcMode = 'idle' | 'walk' | 'sit' | 'crouch';
export type Gesture = 'point' | 'wave' | 'bow' | 'nod' | 'give' | 'pay' | 'kick' | 'read' | 'wipe' | null;

let ramp: THREE.DataTexture | null = null;
function humanRamp() {
  if (ramp) return ramp;
  const n = 64, d = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1);
    const t = Math.min(1, Math.max(0, (x - 0.32) / 0.32));
    const v = 0.55 + 0.45 * t * t * (3 - 2 * t);
    const c = Math.round(v * 255);
    d.set([c, c, c, 255], i * 4);
  }
  ramp = new THREE.DataTexture(d, n, 1, THREE.RGBAFormat);
  ramp.minFilter = ramp.magFilter = THREE.LinearFilter;
  ramp.needsUpdate = true;
  return ramp;
}

const matCache = new Map<string, THREE.MeshToonMaterial>();
function mat(color: string | null, opts: { vertexColors?: boolean; side?: THREE.Side; rim?: boolean } = {}) {
  const key = `${color}|${opts.vertexColors}|${opts.side}|${opts.rim}`;
  let m = matCache.get(key);
  if (m) return m;
  m = new THREE.MeshToonMaterial({ color: color ?? '#ffffff', vertexColors: !!opts.vertexColors, gradientMap: humanRamp(), side: opts.side ?? THREE.FrontSide });
  if (opts.rim !== false) {
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `{
        vec3 lcV = normalize(vViewPosition);
        float lcRim = pow(1.0 - clamp(dot(normalize(vNormal), lcV), 0.0, 1.0), 3.0);
        outgoingLight += vec3(1.0, 0.96, 0.9) * lcRim * 0.22;
      }
      #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => 'lc-human-rim';
  }
  matCache.set(key, m);
  return m;
}

/** A sculpted, skinned townsperson animated procedurally. */
export class NpcModel {
  root = new THREE.Group();
  head: THREE.Bone;
  handR = new THREE.Group();
  private bones: Record<string, THREE.Bone> = {};
  private hips: THREE.Bone;
  private spine: THREE.Bone;
  private neck: THREE.Bone;
  private sh: THREE.Bone[];
  private el: THREE.Bone[];
  private hp: THREE.Bone[];
  private kn: THREE.Bone[];
  private eyes: THREE.Mesh[] = [];
  private mouth!: THREE.Mesh;
  private phase = 0;
  private blinkT = 2;
  private k: number;
  private cur = new Map<THREE.Object3D, THREE.Euler>();
  private tgt = new Map<THREE.Object3D, number[]>();
  talking = 0;
  gesture: Gesture = null;
  gestureT = 0;
  lookAt: THREE.Vector3 | null = null;
  /** seat height above the floor (metres) */
  seatY = 0.47;

  constructor(public look: NpcLook, hm: HumanMesh) {
    this.k = look.height / 1.65;
    const g = new THREE.BufferGeometry();
    g.setIndex(hm.index);
    g.setAttribute('position', hm.positions);
    g.setAttribute('normal', hm.normals);
    g.setAttribute('skinIndex', hm.skinIndex);
    g.setAttribute('skinWeight', hm.skinWeight);
    g.setAttribute('color', outfitColors(hm, { skin: look.skin, top: look.top, bottom: look.bottom, shoes: look.shoes ?? '#3a3330', longSleeves: look.longSleeves, skirt: look.skirt, apron: look.apron, stripes: look.stripes }));
    const list: THREE.Bone[] = [];
    for (const b of HUMAN_BONES) {
      const bone = new THREE.Bone();
      bone.name = b.name;
      const p = b.parent ? HUMAN_BONES.find((x) => x.name === b.parent)!.joint : [0, 0, 0];
      bone.position.set(b.joint[0] - p[0], b.joint[1] - p[1], b.joint[2] - p[2]);
      this.bones[b.name] = bone;
      list.push(bone);
      if (b.parent) this.bones[b.parent].add(bone);
    }
    const mesh = new THREE.SkinnedMesh(g, mat(null, { vertexColors: true }));
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    this.root.add(this.bones.root, mesh);
    this.root.scale.set(this.k * (look.build ?? 1), this.k, this.k * Math.sqrt(look.build ?? 1));
    this.root.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(list));
    const B = this.bones;
    this.hips = B.hips; this.spine = B.spine; this.neck = B.neck; this.head = B.head;
    this.sh = [B.upperArmL, B.upperArmR]; this.el = [B.forearmL, B.forearmR];
    this.hp = [B.thighL, B.thighR]; this.kn = [B.shinL, B.shinR];
    this.handR.position.set(-0.006, -0.07, 0.025);
    B.handR.add(this.handR);
    // children have relatively bigger heads
    if (look.height < 1.35) this.head.scale.setScalar(1.22);
    this.addFace(look);
    this.addHair(look);
    this.addExtras(look);
  }

  private part(geo: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, cast = true) {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = cast;
    parent.add(mesh);
    return mesh;
  }

  private addFace(look: NpcLook) {
    const h = this.head;
    const eyeM = mat('#2a1f1f', { rim: false }), white = mat('#ffffff', { rim: false });
    for (const s of [1, -1]) {
      const e = this.part(new THREE.SphereGeometry(0.019, 24, 16), eyeM, h, 0.04 * s, 0.126, 0.096, false);
      e.scale.set(1, 1.3, 0.55);
      this.eyes.push(e);
      const hl = this.part(new THREE.SphereGeometry(0.005, 10, 8), white, e, -0.006 * s + 0.004, 0.006, 0.016, false);
      hl.scale.set(1, 1 / 1.3, 1 / 0.55);
      const browCol = look.hair === '#d8d4cc' ? '#a9a49c' : look.hair;
      const brow = this.part(new THREE.CapsuleGeometry(0.004, 0.024, 4, 8), mat(browCol, { rim: false }), h, 0.042 * s, 0.163, 0.1, false);
      brow.rotation.z = Math.PI / 2 + 0.12 * s;
      const blush = this.part(new THREE.CircleGeometry(0.016, 20), new THREE.MeshBasicMaterial({ color: '#f29a94', transparent: true, opacity: 0.35, depthWrite: false }), h, 0.06 * s, 0.084, 0.108, false);
      blush.rotation.y = 0.55 * s;
    }
    this.mouth = this.part(new THREE.TorusGeometry(0.014, 0.0032, 8, 24, Math.PI), mat('#7a3a3a', { rim: false }), h, 0, 0.058, 0.106, false);
    this.mouth.rotation.z = Math.PI;
    if (look.glasses) {
      const gm = mat('#3a3030', { rim: false });
      for (const s of [1, -1]) this.part(new THREE.TorusGeometry(0.026, 0.0034, 10, 40), gm, h, 0.04 * s, 0.127, 0.112, false);
      this.part(new THREE.CapsuleGeometry(0.003, 0.024, 4, 8), gm, h, 0, 0.13, 0.116, false).rotation.z = Math.PI / 2;
    }
  }

  private addHair(look: NpcLook) {
    const h = this.head, m = mat(look.hair);
    const C = new THREE.Vector3(0, 0.135, -0.006); // skull centre in head space
    const cap = (theta = 0.58, tilt = -0.36) => {
      const mesh = this.part(new THREE.SphereGeometry(0.124, 48, 32, 0, Math.PI * 2, 0, Math.PI * theta), m, h, C.x, C.y + 0.004, C.z - 0.006);
      mesh.rotation.x = tilt;
      mesh.scale.set(1.03, 1.05, 1.06);
      return mesh;
    };
    const fringe = () => {
      const f = this.part(new THREE.SphereGeometry(0.082, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.5), m, h, 0, C.y + 0.07, C.z + 0.062);
      f.scale.set(1.42, 0.55, 0.85);
      f.rotation.x = 0.55;
    };
    const hood = (theta: number) => {
      // hair around the sides and back, open at the face
      const mesh = this.part(new THREE.SphereGeometry(0.132, 48, 32, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9, 0, Math.PI * theta), m, h, C.x, C.y - 0.005, C.z - 0.01);
      mesh.scale.set(1.06, 1.0, 1.04);
      return mesh;
    };
    switch (look.hairStyle) {
      case 'bald': {
        const ring = this.part(new THREE.TorusGeometry(0.105, 0.022, 16, 48, Math.PI * 1.25), m, h, 0, C.y - 0.02, C.z - 0.01);
        ring.rotation.set(Math.PI / 2, 0, Math.PI * 1.875);
        ring.scale.set(1.08, 1.08, 0.9);
        break;
      }
      case 'cap': {
        cap(0.52, -0.2);
        const cm = mat(look.capColor ?? '#3b6aa8');
        const top = this.part(new THREE.SphereGeometry(0.132, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.5), cm, h, C.x, C.y + 0.02, C.z);
        top.scale.set(1, 0.9, 1.04);
        const brim = this.part(new THREE.CylinderGeometry(0.09, 0.095, 0.012, 40, 1, false, -Math.PI / 2, Math.PI), cm, h, 0, C.y + 0.03, C.z + 0.09);
        brim.scale.set(1, 1, 1.15);
        brim.rotation.x = 0.12;
        break;
      }
      case 'bob':
        cap(); fringe(); hood(0.68);
        break;
      case 'long': {
        cap(); fringe(); hood(0.64);
        const back = this.part(new RoundedBoxGeometry(0.22, 0.3, 0.07, 4, 0.03), m, h, 0, C.y - 0.17, C.z - 0.08);
        back.rotation.x = 0.12;
        break;
      }
      case 'bun':
        cap(); fringe();
        this.part(new THREE.SphereGeometry(0.058, 32, 24), m, h, 0, C.y + 0.12, C.z - 0.07);
        break;
      case 'pony': {
        cap(); fringe();
        this.part(new THREE.SphereGeometry(0.035, 24, 16), m, h, 0, C.y + 0.03, C.z - 0.125);
        const tail = this.part(new THREE.CapsuleGeometry(0.034, 0.15, 8, 16), m, h, 0, C.y - 0.07, C.z - 0.15);
        tail.rotation.x = 0.25;
        break;
      }
      default:
        cap(); fringe();
    }
  }

  private addExtras(look: NpcLook) {
    if (look.skirt) {
      const sk = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.27, 0.42, 48, 4, true), mat(look.bottom, { side: THREE.DoubleSide }));
      sk.position.set(0, 0.05 - 0.21, -0.008);
      sk.castShadow = true;
      this.hips.add(sk);
    }
    if (look.backpack) {
      const bp = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.36, 0.15, 4, 0.045), mat(look.backpack));
      bp.position.set(0, 0.04, -0.17);
      bp.castShadow = true;
      this.bones.chest.add(bp);
    }
  }

  private target(o: THREE.Object3D, x: number, y = 0, z = 0) {
    if (!this.cur.has(o)) this.cur.set(o, new THREE.Euler());
    this.tgt.set(o, [x, y, z]);
  }

  /** Animate. speed = m/s along the ground. */
  update(dt: number, mode: NpcMode, speed: number) {
    const k = this.k;
    for (const o of [this.hips, this.spine, this.neck, this.head, ...this.sh, ...this.el, ...this.hp, ...this.kn]) this.target(o, 0, 0, 0);
    let hipY = 0.93;
    const t = performance.now() / 1000;
    if (mode === 'walk') {
      this.phase += ((dt * speed) / (0.62 * k)) * Math.PI;
      const s = Math.sin(this.phase), c = Math.cos(this.phase);
      this.target(this.hp[0], s * 0.45);
      this.target(this.hp[1], -s * 0.45);
      this.target(this.kn[0], Math.max(0, -c) * 0.7 + 0.05);
      this.target(this.kn[1], Math.max(0, c) * 0.7 + 0.05);
      this.target(this.sh[0], -s * 0.35, 0, -0.08);
      this.target(this.sh[1], s * 0.35, 0, 0.08);
      this.target(this.el[0], -0.25);
      this.target(this.el[1], -0.25);
      this.target(this.spine, 0.03, s * 0.05);
      hipY += Math.abs(c) * 0.02 - 0.008;
    } else if (mode === 'sit') {
      // hips rest on the seat; thighs forward, shins down to the floor
      hipY = (this.seatY + 0.12) / k;
      for (let i = 0; i < 2; i++) {
        this.target(this.hp[i], -1.5, 0, i ? 0.06 : -0.06);
        this.target(this.kn[i], 1.42);
        this.target(this.sh[i], -0.42, 0, i ? 0.12 : -0.12);
        this.target(this.el[i], -0.6);
      }
      this.target(this.spine, -0.04 + Math.sin(t * 1.1) * 0.01);
    } else if (mode === 'crouch') {
      hipY = 0.46;
      for (let i = 0; i < 2; i++) {
        this.target(this.hp[i], -1.25, 0, i ? 0.25 : -0.25);
        this.target(this.kn[i], 2.1);
      }
      this.target(this.spine, 0.55);
      this.target(this.neck, -0.25);
      this.target(this.head, -0.2);
      this.target(this.sh[1], -1.05 + Math.sin(t * 6) * 0.1, 0, 0.12);
      this.target(this.el[1], -0.3);
      this.target(this.sh[0], -0.2, 0, -0.1);
    } else {
      this.target(this.spine, Math.sin(t * 1.3) * 0.012, Math.sin(t * 0.4) * 0.035);
      this.target(this.sh[0], 0.02, 0, -0.09);
      this.target(this.sh[1], 0.02, 0, 0.09);
      this.target(this.el[0], -0.15);
      this.target(this.el[1], -0.15);
    }
    if (this.gesture) {
      this.gestureT += dt;
      const g = this.gesture, gt = this.gestureT;
      const env = Math.min(1, gt / 0.3) * Math.min(1, Math.max(0, (2.4 - gt) / 0.5));
      if (g === 'point') { this.target(this.sh[1], -1.4 * env, 0.45 * env, 0.25 * env); this.target(this.el[1], -0.05); }
      else if (g === 'wave') { this.target(this.sh[1], -2.5 * env, 0, 0.3 * env); this.target(this.el[1], -0.6 + Math.sin(gt * 10) * 0.35 * env); }
      else if (g === 'bow') { const e = Math.sin(Math.min(1, gt / 1.2) * Math.PI); this.target(this.spine, 0.45 * e); this.target(this.neck, 0.2 * e); }
      else if (g === 'nod') { this.target(this.head, Math.sin(Math.min(1, gt / 0.6) * Math.PI) * 0.3); }
      else if (g === 'give' || g === 'pay') { this.target(this.sh[0], -0.95 * env); this.target(this.sh[1], -0.95 * env); this.target(this.el[0], -0.5 * env); this.target(this.el[1], -0.5 * env); }
      else if (g === 'kick') { const e = Math.sin(Math.min(1, gt / 0.45) * Math.PI); this.target(this.hp[1], -1.0 * e); this.target(this.kn[1], 0.3 * e); }
      else if (g === 'read') { this.target(this.sh[0], -1.05, 0, -0.2); this.target(this.sh[1], -1.05, 0, 0.2); this.target(this.el[0], -0.95); this.target(this.el[1], -0.95); this.target(this.head, 0.32); }
      else if (g === 'wipe') { this.target(this.sh[1], -0.9, Math.sin(gt * 5) * 0.35, 0.2); this.target(this.el[1], -0.6); this.target(this.spine, 0.18); }
      if ((g !== 'read' && g !== 'wipe' && gt > 2.5) || gt > 30) this.gesture = null;
    }
    if (this.lookAt) {
      const hw = this.head.getWorldPosition(new THREE.Vector3());
      const d = this.lookAt.clone().sub(hw);
      d.applyQuaternion(this.root.getWorldQuaternion(new THREE.Quaternion()).invert());
      const yaw = THREE.MathUtils.clamp(Math.atan2(d.x, d.z), -1.1, 1.1);
      const pitch = THREE.MathUtils.clamp(-Math.atan2(d.y, Math.hypot(d.x, d.z)), -0.5, 0.75);
      const e = this.tgt.get(this.head)!;
      this.target(this.head, e[0] + pitch * 0.7, yaw * 0.7);
      const n = this.tgt.get(this.neck)!;
      this.target(this.neck, n[0] + pitch * 0.3, yaw * 0.3);
    }
    const a = 1 - Math.pow(0.002, dt);
    for (const [o, e] of this.cur) {
      const tg = this.tgt.get(o)!;
      e.x += (tg[0] - e.x) * a;
      e.y += (tg[1] - e.y) * a;
      e.z += (tg[2] - e.z) * a;
      o.rotation.set(e.x, e.y, e.z, 'YXZ');
    }
    this.hips.position.y += (hipY - this.hips.position.y) * a;
    this.blinkT -= dt;
    let bl = 1;
    if (this.blinkT < 0) {
      bl = 0.1;
      if (this.blinkT < -0.12) this.blinkT = 2 + Math.random() * 3;
    }
    for (const e of this.eyes) e.scale.y = 1.3 * bl;
    const open = this.talking > 0 ? 0.5 + 0.5 * Math.abs(Math.sin(t * 12)) : 0;
    this.mouth.scale.set(1, 1 + open * 1.6, 1 + open);
    this.talking = Math.max(0, this.talking - dt);
  }

  setGesture(g: Gesture) {
    this.gesture = g;
    this.gestureT = 0;
  }

  headWorld(out = new THREE.Vector3()) {
    return this.head.getWorldPosition(out).add(new THREE.Vector3(0, 0.13 * this.k, 0));
  }
}
