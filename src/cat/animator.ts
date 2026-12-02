import * as THREE from 'three';
import { BONES, TAIL_SEGMENTS } from './anatomy';
import type { CatRig } from './catRig';
import { num } from './params';

export type PoseName = 'edit' | 'idle' | 'walk' | 'sit' | 'loaf' | 'stretch' | 'happy' | 'run' | 'air' | 'roll' | 'sleep' | 'crouch';
export type ActionName = 'meow' | 'twitch' | 'purr' | 'shake' | 'swat';

type Euler3 = [number, number, number];
type Pose = { rot: Record<string, Euler3>; lift: number; pivot?: number };

const nb = BONES.length;

/** Procedural animation: poses blend smoothly; life layers add on top. */
export class Animator {
  pose: PoseName = 'idle';
  lookTarget: THREE.Vector3 | null = null;
  lookWeight = 1;
  time = 0;
  speed = 1;
  private cur: THREE.Quaternion[] = [];
  private tgt: THREE.Quaternion[] = [];
  private lift = 0;
  private nextBlink = 1.5;
  private blinkT = -1;
  private twitch: { ear: string; t: number }[] = [];
  private nextTwitch = 3;
  private action: { name: ActionName; t: number; dur: number } | null = null;
  private headLook = new THREE.Vector2();
  private walkPhase = 0;
  /** set by a controller: gait cycles per second (null = automatic) */
  phaseRate: number | null = null;
  /** vertical velocity for the in-air pose */
  vy = 0;
  /** turning rate (rad/s) for a little spine bend */
  turnRate = 0;
  private pivot = 0;
  /** a controller can drive the gait phase (0..1) so body sway matches the paws */
  externalPhase: number | null = null;
  /** -1 startled .. 0 neutral .. 1 happy; null = use the studio's tail mood */
  mood: number | null = null;
  /** 0 = trot, 1 = gallop (for the run pose's body motion) */
  gallop = 0;
  private e = new THREE.Euler();
  private q = new THREE.Quaternion();
  private tmpV = new THREE.Vector3();
  private tmpM = new THREE.Matrix4();
  onMeow?: () => void;

  constructor(private rig: CatRig) {
    for (let i = 0; i < nb; i++) {
      this.cur.push(new THREE.Quaternion());
      this.tgt.push(new THREE.Quaternion());
    }
  }

  setPose(p: PoseName) {
    this.pose = p;
  }

  play(a: ActionName) {
    const dur = a === 'meow' ? 1.25 : a === 'twitch' ? 0.5 : a === 'shake' ? 0.9 : a === 'swat' ? 0.5 : 2.2;
    this.action = { name: a, t: 0, dur };
    if (a === 'meow') this.onMeow?.();
  }

  get isEditing() {
    return this.pose === 'edit';
  }

  private basePose(t: number): Pose {
    const p = this.rig.params;
    const mood = this.mood === null ? num(p, 'tailMood') : Math.max(0, this.mood);
    const startled = this.mood !== null && this.mood < -0.3;
    const energy = num(p, 'energy');
    const rot: Record<string, Euler3> = {};
    const set = (b: string, x: number, y = 0, z = 0) => (rot[b] = [x, y, z]);
    let lift = 0;

    const tailCurve = (base: number, curl: number, sway: number, swaySpeed: number) => {
      for (let i = 0; i < TAIL_SEGMENTS; i++) {
        const f = i / (TAIL_SEGMENTS - 1);
        const s = Math.sin(t * swaySpeed - i * 0.55) * sway * (0.25 + f);
        set('tail' + i, i === 0 ? base : curl * (0.4 + f * f * 1.6), s, 0);
      }
    };

    switch (this.pose) {
      case 'edit': {
        break;
      }
      case 'idle': {
        const tb = startled ? 0.12 : 0.35 + mood * 1.05;
        tailCurve(tb, 0.05 + mood * 0.08, startled ? 0.2 : 0.06 + energy * 0.08, startled ? 8 : 1.4 + energy * 1.6);
        set('head', 0.05);
        break;
      }
      case 'happy': {
        tailCurve(1.45, 0.11, 0.05, 6);
        set('head', -0.08);
        set('earL', 0, 0, -0.08);
        set('earR', 0, 0, 0.08);
        break;
      }
      case 'walk': {
        // body motion of a real cat walk (the paws themselves are placed by IK in town):
        // gentle hip sway, shoulders rolling, head held level and steady
        const w = this.walkPhase * Math.PI * 2;
        const legs: [string, number, boolean][] = [['L', 0.0, false], ['L', 0.25, true], ['R', 0.5, false], ['R', 0.75, true]];
        for (const [side, off, front] of legs) {
          const u = (this.walkPhase - off + 1) % 1;
          const stance = u < 0.62;
          const s = stance ? u / 0.62 : (u - 0.62) / 0.38;
          const a = stance ? -0.28 + s * 0.56 : 0.28 - (s * s * (3 - 2 * s)) * 0.56;
          const liftK = stance ? 0 : Math.sin(s * Math.PI);
          if (front) { set('frontUpper' + side, a * 0.85); set('frontLower' + side, liftK * 0.7); set('frontPaw' + side, liftK * 0.8); }
          else { set('backThigh' + side, a * 0.75); set('backShin' + side, -liftK * 0.5); set('backFoot' + side, liftK * 0.8); }
        }
        const sway = Math.sin(w);
        lift = -0.006 + Math.abs(Math.sin(w * 2)) * 0.004;
        set('pelvis', 0, sway * 0.045, sway * 0.03);
        set('spine', 0, -sway * 0.02, 0);
        set('chest', 0, -sway * 0.04, -Math.sin(w + 1.57) * 0.025);
        set('neck', 0.02, sway * 0.02, 0);
        set('head', 0.06, -sway * 0.025, 0);
        if (startled) tailCurve(0.12, 0.01, 0.22, 9);
        else tailCurve(0.3 + mood * 1.05, mood > 0.55 ? 0.13 : 0.04, 0.05 + 0.04 * (1 - mood), Math.PI * 2 * 0.5);
        break;
      }
      case 'crouch': {
        // gathering for a jump, or absorbing a landing
        set('pelvis', 0.12);
        set('chest', -0.06);
        set('head', 0.1);
        for (const s of ['L', 'R']) {
          set('frontUpper' + s, -0.35); set('frontLower' + s, 0.75); set('frontPaw' + s, -0.25);
          set('backThigh' + s, -0.55); set('backShin' + s, 0.75); set('backFoot' + s, -0.2);
        }
        set('earL', -0.15, 0, 0); set('earR', -0.15, 0, 0);
        tailCurve(0.15, 0.02, 0.06, 6);
        lift = -0.07;
        break;
      }
      case 'sit': {
        const pit = -0.82;
        set('pelvis', pit);
        set('spine', -0.12);
        set('chest', -0.1);
        set('neck', 0.35);
        set('head', 0.62);
        for (const s of ['L', 'R']) {
          set('frontUpper' + s, 1.05, 0, 0);
          set('frontLower' + s, -0.02);
          set('frontPaw' + s, -0.08);
          set('backThigh' + s, -0.55, 0, s === 'L' ? -0.12 : 0.12);
          set('backShin' + s, 2.2);
          set('backFoot' + s, -0.9);
        }
        // tail wraps around the feet
        for (let i = 0; i < TAIL_SEGMENTS; i++) set('tail' + i, i === 0 ? 0.55 : -0.04, i === 0 ? 0.5 : 0.28, 0);
        rot['tail0'] = [0.85, 0.35, 0];
        lift = -0.165;
        break;
      }
      case 'loaf': {
        set('pelvis', 0.02);
        set('neck', -0.15);
        set('head', 0.12);
        for (const s of ['L', 'R']) {
          set('frontUpper' + s, -1.35);
          set('frontLower' + s, 2.45);
          set('frontPaw' + s, 0.6);
          set('backThigh' + s, -1.2, 0, s === 'L' ? -0.08 : 0.08);
          set('backShin' + s, 2.5);
          set('backFoot' + s, -1.1);
        }
        for (let i = 0; i < TAIL_SEGMENTS; i++) set('tail' + i, i === 0 ? 0.25 : 0, i === 0 ? 0.6 : 0.3 - i * 0.012, 0);
        lift = -0.3;
        break;
      }
      case 'run': {
        // trot: diagonal pairs alternate (front-left with back-right), one leg forward, one back
        const w = this.walkPhase * Math.PI * 2;
        const legs: [string, number, boolean][] = [['L', 0, true], ['R', Math.PI, false], ['R', Math.PI, true], ['L', 0, false]];
        for (const [s, off, front] of legs) {
          const ph = w + off;
          const swing = Math.sin(ph); // + = leg reaching back
          const lift = Math.max(0, Math.cos(ph)); // paw in the air while moving forward
          if (front) {
            set('frontUpper' + s, swing * 0.7 - 0.05);
            set('frontLower' + s, lift * 1.0);
            set('frontPaw' + s, lift * 0.9);
          } else {
            set('backThigh' + s, swing * 0.65);
            set('backShin' + s, -lift * 0.6);
            set('backFoot' + s, lift * 0.85);
          }
        }
        const bob = Math.abs(Math.sin(w));
        const g = this.gallop;
        // gallop: the back bunches and stretches; trot: small diagonal sway
        set('pelvis', Math.sin(w) * 0.16 * g, Math.sin(w) * 0.04 * (1 - g), 0);
        set('spine', -Math.sin(w) * 0.1 * g);
        set('chest', Math.sin(w + Math.PI) * 0.12 * g, -Math.sin(w) * 0.05 * (1 - g), 0);
        set('head', 0.12 - bob * 0.02 + Math.sin(w) * 0.08 * g);
        lift = 0.008 + bob * 0.012 * (1 - g) + Math.max(0, Math.sin(w + 1.0)) * 0.035 * g;
        for (let i = 0; i < TAIL_SEGMENTS; i++) set('tail' + i, i === 0 ? (startled ? 0.15 : 0.4 + mood * 0.35) : 0.04 + Math.sin(w * 0.5 - i * 0.6) * 0.03, Math.sin(w * 0.5 - i * 0.5) * 0.05);
        set('earL', 0.15, 0, -0.06);
        set('earR', 0.15, 0, 0.06);
        break;
      }
      case 'sleep': {
        // curled up on its side, eyes shut, tail wrapped round
        const br = Math.sin(t * 1.6) * 0.02;
        set('root', 0, 0, 1.5);
        set('spine', 0.1, 0.18, 0);
        set('chest', 0.12 + br, 0.25, 0);
        set('neck', 0.35, 0.3, 0);
        set('head', 0.25, 0.25, 0.1);
        for (const s of ['L', 'R']) {
          set('frontUpper' + s, -0.75);
          set('frontLower' + s, 1.25);
          set('frontPaw' + s, 0.6);
          set('backThigh' + s, -0.7);
          set('backShin' + s, 1.5);
          set('backFoot' + s, -0.4);
        }
        for (let i = 0; i < TAIL_SEGMENTS; i++) set('tail' + i, 0.05, i === 0 ? 0.4 : 0.28, 0);
        lift = -0.36;
        return { rot, lift, pivot: 0.48 };
      }
      case 'air': {
        const up = Math.max(-1, Math.min(1, this.vy / 3));
        const rise = Math.max(0, up), fall = Math.max(0, -up);
        for (const s of ['L', 'R']) {
          set('frontUpper' + s, -0.55 * rise - 0.95 * fall);
          set('frontLower' + s, 0.9 * rise - 0.05 * fall);
          set('frontPaw' + s, 0.5 * rise + 0.25 * fall);
          set('backThigh' + s, 0.75 * rise - 0.35 * fall);
          set('backShin' + s, -0.25 * rise + 0.5 * fall);
          set('backFoot' + s, 0.35 * rise - 0.2 * fall);
        }
        set('pelvis', -0.12 * rise + 0.12 * fall);
        set('head', 0.15 * rise + 0.3 * fall);
        for (let i = 0; i < TAIL_SEGMENTS; i++) set('tail' + i, i === 0 ? 0.7 : 0.05 * (1 - fall), 0);
        break;
      }
      case 'roll': {
        // on its back, wiggling side to side with paws in the air
        const wig = Math.sin(t * 2.6);
        set('root', 0, 0, 2.2 + wig * 0.55);
        for (const s of ['L', 'R']) {
          const k = Math.sin(t * 5 + (s === 'L' ? 0 : 1.6));
          set('frontUpper' + s, -1.1 + k * 0.2);
          set('frontLower' + s, 1.4 + k * 0.25);
          set('frontPaw' + s, 0.9);
          set('backThigh' + s, -0.9 - k * 0.15);
          set('backShin' + s, 1.1);
          set('backFoot' + s, -0.3);
        }
        set('spine', 0, 0, wig * 0.15);
        set('head', -0.2, 0.3 * wig, 0.25);
        for (let i = 0; i < TAIL_SEGMENTS; i++) set('tail' + i, 0.1, Math.sin(t * 3 - i * 0.5) * 0.25, 0);
        lift = -0.34;
        return { rot, lift, pivot: 0.48 };
      }
      case 'stretch': {
        // play bow: chest down, rear up, front legs reaching forward
        set('pelvis', 0.28);
        set('spine', 0.12);
        set('chest', 0.05);
        set('neck', -0.5);
        set('head', -0.25);
        for (const s of ['L', 'R']) {
          set('frontUpper' + s, -1.05);
          set('frontLower' + s, 0.15);
          set('frontPaw' + s, 0.75);
          set('backThigh' + s, -0.25);
          set('backShin' + s, 0.08);
          set('backFoot' + s, 0.0);
        }
        tailCurve(1.25, 0.1, 0.12, 3);
        lift = -0.03;
        break;
      }
    }
    return { rot, lift };
  }

  update(dt: number, camera: THREE.Camera) {
    const rig = this.rig;
    const p = rig.params;
    const energy = num(p, 'energy');
    this.time += dt;
    const t = this.time;
    if (this.externalPhase !== null) this.walkPhase = this.externalPhase;
    else if (this.pose === 'walk' || this.pose === 'run') this.walkPhase = (this.walkPhase + dt * (this.phaseRate ?? (this.pose === 'run' ? 2.2 : 0.75 + energy * 0.6))) % 1;

    const pose = this.basePose(t);

    // life layers ---------------------------------------------------------
    const add = (b: string, x: number, y = 0, z = 0) => {
      const r = pose.rot[b] ?? [0, 0, 0];
      pose.rot[b] = [r[0] + x, r[1] + y, r[2] + z];
    };
    const editing = this.pose === 'edit';
    // ear twitches
    this.nextTwitch -= dt;
    if (this.nextTwitch < 0) {
      this.twitch.push({ ear: Math.random() < 0.5 ? 'earL' : 'earR', t: 0 });
      this.nextTwitch = 2.5 + Math.random() * 5 * (1.2 - energy);
    }
    this.twitch = this.twitch.filter((tw) => {
      tw.t += dt;
      const k = Math.sin(Math.min(1, tw.t / 0.35) * Math.PI);
      const s = tw.ear === 'earL' ? 1 : -1;
      add(tw.ear, -0.25 * k, 0.35 * k * s, -0.2 * k * s);
      return tw.t < 0.35;
    });

    // head tracking (curiosity)
    const curiosity = num(p, 'curiosity');
    let lx = 0, ly = 0;
    if (this.lookTarget && !editing && this.pose !== 'loaf' && this.pose !== 'sleep' && this.pose !== 'roll') {
      const head = rig.boneByName['head'];
      const chest = rig.boneByName['chest'];
      chest.updateWorldMatrix(true, false);
      this.tmpM.copy(chest.matrixWorld).invert();
      const hp = head.getWorldPosition(this.tmpV.set(0, 0, 0)).applyMatrix4(this.tmpM);
      const tp = this.lookTarget.clone().applyMatrix4(this.tmpM);
      const d = tp.sub(hp);
      const yaw = Math.atan2(d.x, d.z);
      const pitch = -Math.atan2(d.y - 0.05, Math.hypot(d.x, d.z));
      lx = THREE.MathUtils.clamp(yaw, -1.0, 1.0) * curiosity * this.lookWeight;
      ly = THREE.MathUtils.clamp(pitch, -0.55, 0.45) * curiosity * this.lookWeight;
    } else if (!editing && this.pose !== 'sleep') {
      lx = Math.sin(t * 0.37) * 0.25 + Math.sin(t * 0.11) * 0.2;
      ly = Math.sin(t * 0.29) * 0.06;
    }
    const lk = 1 - Math.pow(0.02, dt);
    this.headLook.x += (lx - this.headLook.x) * lk;
    this.headLook.y += (ly - this.headLook.y) * lk;
    add('neck', this.headLook.y * 0.3, this.headLook.x * 0.4, 0);
    add('head', this.headLook.y * 0.7, this.headLook.x * 0.6, -this.headLook.x * 0.12);
    rig.parts.look.set(this.headLook.x * 0.1, -this.headLook.y * 0.1);

    if (this.turnRate && (this.pose === 'walk' || this.pose === 'run')) {
      const tb = THREE.MathUtils.clamp(this.turnRate * 0.12, -0.35, 0.35);
      add('chest', 0, tb, 0);
      add('neck', 0, tb * 0.8, 0);
      add('pelvis', 0, -tb * 0.4, 0);
    }
    // actions
    let mouth = 0, squint = 0;
    if (this.action) {
      const a = this.action;
      a.t += dt;
      const k = Math.sin(Math.min(1, a.t / a.dur) * Math.PI);
      if (a.name === 'meow') {
        add('neck', -0.25 * k);
        add('head', -0.35 * k);
        mouth = Math.max(0, Math.sin(Math.min(1, (a.t - 0.1) / 0.8) * Math.PI));
        squint = k * 0.8;
        add('earL', 0, 0, 0.12 * k);
        add('earR', 0, 0, -0.12 * k);
      } else if (a.name === 'purr') {
        squint = k;
        add('head', 0.1 * k, 0, Math.sin(a.t * 3) * 0.12 * k);
      } else if (a.name === 'swat') {
        // raise the right paw, then strike forward
        const u = a.t / a.dur;
        const raise = Math.sin(Math.min(1, u / 0.4) * Math.PI * 0.5) * (u < 0.4 ? 1 : Math.max(0, 1 - (u - 0.4) / 0.6));
        const strike = u > 0.35 ? Math.sin(Math.min(1, (u - 0.35) / 0.4) * Math.PI) : 0;
        add('frontUpperR', -1.7 * raise - 0.6 * strike, 0, 0.25 * raise);
        add('frontLowerR', 0.9 * raise - 0.6 * strike);
        add('frontPawR', 0.4 * raise);
        add('chest', -0.12 * raise + 0.15 * strike);
        add('head', 0.15 * strike);
        add('earL', 0.2, 0, -0.1);
        add('earR', 0.2, 0, 0.1);
      } else if (a.name === 'shake') {
        add('head', 0, Math.sin(a.t * 38) * 0.35 * k, Math.sin(a.t * 38) * 0.15 * k);
        add('earL', 0, 0, Math.sin(a.t * 38 + 1) * 0.4 * k);
        add('earR', 0, 0, Math.sin(a.t * 38 + 1) * 0.4 * k);
      }
      if (a.t >= a.dur) this.action = null;
    }

    // blink
    const blinkRate = num(p, 'blinkRate');
    this.nextBlink -= dt;
    if (this.nextBlink < 0 && this.blinkT < 0) {
      this.blinkT = 0;
      this.nextBlink = 1.2 + Math.random() * 5 * (1.3 - blinkRate);
    }
    let blink = 0;
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      blink = Math.sin(Math.min(1, this.blinkT / 0.16) * Math.PI);
      if (this.blinkT > 0.16) this.blinkT = -1;
    }
    rig.parts.blink = this.pose === 'sleep' ? 1 : blink;
    rig.parts.squint += ((squint) - rig.parts.squint) * Math.min(1, dt * 10);
    rig.parts.animate(num(p, 'eyeOpen'));
    const mo = rig.parts.mouthOpen;
    const ms = mouth * 0.012 * rig.headScale;
    mo.scale.set(Math.max(0.0001, ms * 1.25), Math.max(0.0001, ms * 0.9), Math.max(0.0001, ms * 0.6));

    // breathing
    rig.shared.uBreath.value = (Math.sin(t * (Math.PI * 2) / (editing ? 3.6 : 2.6 - energy)) * 0.5 + 0.5) * (editing ? 0.5 : 1);

    // blend toward target --------------------------------------------------
    const blend = 1 - Math.pow(editing ? 0.0005 : 0.004, dt);
    for (let i = 0; i < nb; i++) {
      const r = pose.rot[BONES[i].name];
      if (r) this.e.set(r[0], r[1], r[2], 'YXZ');
      else this.e.set(0, 0, 0);
      this.tgt[i].setFromEuler(this.e);
      this.cur[i].slerp(this.tgt[i], blend);
      rig.bones[i].quaternion.copy(this.cur[i]);
    }
    this.lift += (pose.lift - this.lift) * blend;
    this.pivot += ((pose.pivot ?? this.pivot) - this.pivot) * blend;
    if (!pose.pivot && Math.abs(this.cur[0].w) > 0.9999) this.pivot = 0;
    const rootBone = rig.boneByName['root'];
    // rotate around a point inside the body (for rolling over)
    const P = this.tmpV.set(0, this.pivot, 0);
    const rp = P.clone().applyQuaternion(rootBone.quaternion);
    rootBone.position.set(0, this.lift, 0).add(P).sub(rp);
  }

  /** true while the cat still moves toward the edit pose */
  settled() {
    let m = 0;
    for (let i = 0; i < nb; i++) m = Math.max(m, 1 - Math.abs(this.cur[i].w));
    return m < 0.002 && Math.abs(this.lift) < 0.002;
  }
}
