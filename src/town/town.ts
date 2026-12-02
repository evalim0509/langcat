import * as THREE from 'three';
import type { Animator, PoseName } from '../cat/animator';
import type { CatRig } from '../cat/catRig';
import { JA } from '../lang/ja';
import type { LanguagePack, Word } from '../lang/types';
import { humanMesh, HumanMesh } from './human';
import { CatPose, TownInput } from './input';
import { buildTown, TownLayout } from './layout';
import { CatInfo, Director } from './npcs';
import { loadRapier, Physics } from './physics';
import type { CharacterLike, PhysicsLike, PropBody } from './physicsApi';
import { LitePhysics } from './physicsLite';
import { chime, clink, flap, meow, swoosh } from './sfx';
import { audio } from './audio';
import { CUT } from './builder';
import { CatGait, Gait } from './catGait';
import { Speech } from './speech';
import { skyMaterial, TimeOfDay, TOD } from './timeOfDay';
import { TownUI } from './townUI';
import { WordBook } from './wordbook';

/** World scale of the cat (the studio cat is ~1 unit tall). */
export const TOWN_CAT_SCALE = 0.42;
const G = 13.5;
const WALK = 0.5; // m/s: an unhurried cat walk
const TROT = 1.25;
const RUN = 2.4; // gallop

interface JumpTarget { land: THREE.Vector3; up: boolean }

export class Town {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(52, 1, 0.03, 160);
  phys!: PhysicsLike;
  char!: CharacterLike;
  layout!: TownLayout;
  director!: Director;
  speech!: Speech;
  book: WordBook;
  ui!: TownUI;
  input!: TownInput;
  tod!: TimeOfDay;
  pack: LanguagePack = JA;
  private hm!: HumanMesh;
  private sun = new THREE.DirectionalLight('#fff1d6', 2.25);
  private hemi = new THREE.HemisphereLight('#d6ecff', '#e9d6b6', 1.15);
  private fill = new THREE.DirectionalLight('#fff4e6', 0.75);
  private sky = skyMaterial();
  private skyMesh!: THREE.Mesh;
  private catHolder = new THREE.Group();
  private catScale = new THREE.Group();
  private radius = 0.11;
  private vel = new THREE.Vector3();
  private grounded = true;
  private coyote = 0;
  private jumpBuf = 0;
  private leap: { t: number; T: number } | null = null;
  private yaw = Math.PI;
  private turnRate = 0;
  private hold: CatPose | null = null;
  private swatT = -1;
  private swatDir = new THREE.Vector3();
  private idle = 0;
  private cam = { yaw: 0.2, pitch: 0.42, dist: 2.7, lookYaw: 0, lookPitch: 0, lastDrag: -10 };
  private camPos = new THREE.Vector3();
  private camVel = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camGroundY = 0;
  private angVel = 0;
  private runTime = 0;
  private gait: CatGait | null = null;
  private jumpPhase: { kind: 'crouch' | 'land'; t: number; dur: number } | null = null;
  private prevPos = new THREE.Vector3();
  private currPos = new THREE.Vector3();
  private renderPos = new THREE.Vector3();
  private happy = 0;
  private startle = 0;
  private vig = 0;
  private landY = 0;
  private lastSafe = new THREE.Vector3(-2.6, 0.2, 1.6);
  private cat: CatInfo = { pos: new THREE.Vector3(), speed: 0, surface: '', rolling: false, sitting: false, idleTime: 0, pose: '' };
  private zone = '';
  private signCool = new Map<number, number>();
  private time = 0;
  private paused = false;
  private kNow = 1;
  private jumpTarget: JumpTarget | null = null;
  private probeT = 0;
  private swatTarget: PropBody | null = null;
  private marker!: THREE.Group;
  private swatMarker!: THREE.Mesh;
  active = false;
  rig: CatRig | null = null;
  anim: Animator | null = null;
  catName = { text: 'ねこ', romaji: 'neko' };
  private wasDoorOpen = false;

  constructor(private root: HTMLElement, private canvas: HTMLCanvasElement, private renderer: THREE.WebGLRenderer) {
    this.book = new WordBook(this.pack);
  }

  async init(onProgress?: (p: number) => void) {
    let phys: PhysicsLike;
    try {
      if (new URLSearchParams(location.search).has('lite')) throw new Error('lite physics requested');
      phys = new Physics(await loadRapier());
    } catch (err) {
      console.warn('LangCat: using lite physics', err);
      phys = new LitePhysics();
    }
    this.phys = phys;
    onProgress?.(0.25);
    try { await (document as any).fonts?.load?.('800 40px "M PLUS Rounded 1c"'); } catch { /* fallback font */ }
    this.hm = await humanMesh();
    onProgress?.(0.55);
    this.layout = buildTown(phys);
    this.scene.add(this.layout.group);
    onProgress?.(0.8);
    this.setupScene();
    this.catHolder.add(this.catScale);
    this.scene.add(this.catHolder);
    this.char = phys.createCharacter(this.radius, { x: -2.6, y: 0.4, z: 1.6 });
    phys.update(1 / 60);
    onProgress?.(1);
  }

  private setupScene() {
    const s = this.scene;
    s.background = new THREE.Color('#d9f0ff');
    s.fog = new THREE.Fog('#dcefff', 28, 80);
    s.add(this.hemi);
    this.fill.position.set(-3, 6, 10);
    s.add(this.fill);
    const sun = this.sun;
    sun.castShadow = true;
    const low = matchMedia('(pointer: coarse)').matches;
    sun.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);
    const sc = sun.shadow.camera;
    sc.left = -8; sc.right = 8; sc.top = 8; sc.bottom = -8; sc.near = 1; sc.far = 40;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    s.add(sun, sun.target);
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(140, 48, 24), this.sky);
    s.add(this.skyMesh);
    this.tod = new TimeOfDay({
      sun, hemi: this.hemi, fill: this.fill, sky: this.sky, scene: s, renderer: this.renderer,
      glow: this.layout.glow, pools: this.layout.pools, points: this.layout.points,
    });
    // landing marker for assisted jumps: a soft ring with a paw print
    this.marker = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.075, 0.095, 40), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    const pawMat = new THREE.MeshBasicMaterial({ color: '#ff7438', transparent: true, opacity: 0.9, depthWrite: false });
    const pad = new THREE.Mesh(new THREE.CircleGeometry(0.03, 24), pawMat);
    pad.rotation.x = -Math.PI / 2; pad.position.z = 0.008;
    this.marker.add(ring, pad);
    for (let i = 0; i < 4; i++) {
      const toe = new THREE.Mesh(new THREE.CircleGeometry(0.012, 16), pawMat);
      toe.rotation.x = -Math.PI / 2;
      toe.position.set((i - 1.5) * 0.02, 0, -0.03 - (i === 1 || i === 2 ? 0.008 : 0));
      this.marker.add(toe);
    }
    this.marker.renderOrder = 10;
    this.marker.visible = false;
    s.add(this.marker);
    // a little bobbing arrow over whatever a swat would hit
    this.swatMarker = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.06, 20), new THREE.MeshBasicMaterial({ color: '#ff7438', transparent: true, opacity: 0.95, depthWrite: false }));
    this.swatMarker.rotation.x = Math.PI;
    this.swatMarker.renderOrder = 10;
    this.swatMarker.visible = false;
    s.add(this.swatMarker);
  }

  setTimeOfDay(t: TOD, instant = false) {
    this.tod.set(t, instant);
    audio.setMood(t);
    if (this.director) this.director.timeOfDay = t;
    if (this.ui && this.ui.tod !== t) { this.ui.tod = t; this.ui.refresh(); }
    const w = this.word(t === 'day' ? 'hiru' : t === 'evening' ? 'yuugata' : 'yoru');
    if (w && !instant) this.book.hear([w.id]);
  }

  // ---- enter / leave --------------------------------------------------------------
  enter(rig: CatRig, anim: Animator, name?: { text: string; romaji: string }) {
    this.rig = rig;
    this.anim = anim;
    this.active = true;
    this.paused = false;
    if (name) this.catName = name;
    this.catScale.add(rig.root);
    this.kNow = rig.root.scale.x;
    this.catScale.scale.setScalar(TOWN_CAT_SCALE);
    this.radius = 0.27 * TOWN_CAT_SCALE * this.kNow;
    this.char.setRadius(this.radius);
    this.char.teleport({ x: -2.6, y: this.radius + 0.03, z: 1.6 });
    this.vel.set(0, 0, 0);
    this.yaw = Math.PI - 0.35;
    this.cam.pitch = 0.42;
    this.cam.dist = 2.7;
    this.camPos.set(0, 0, 0);
    this.hold = null;
    this.leap = null;
    anim.setPose('idle');
    anim.lookWeight = 1;
    this.jumpPhase = null;
    this.angVel = 0;
    this.runTime = 0;
    const p0 = this.char.position();
    this.prevPos.set(p0.x, p0.y, p0.z); this.currPos.copy(this.prevPos); this.renderPos.copy(this.prevPos);
    this.camGroundY = p0.y - this.radius;
    this.cam.yaw = this.yaw + Math.PI;
    this.cam.lookYaw = this.cam.lookPitch = 0;
    if (!this.gait) {
      this.gait = new CatGait(rig);
      this.gait.onStep = (front) => audio.step(front, this.cat.surface);
    }
    this.gait.reset(this.camGroundY);
    audio.unlock();
    audio.setMood(this.tod.tod);
    audio.start();

    this.speech = new Speech(this.root, this.camera, this.pack, this.cat.pos);
    this.ui = new TownUI(this.root, this.pack, this.book, this.speech, this.camera);
    (this.speech as any).layer = this.ui.bubbleLayer;
    this.speech.onHeard = (ids) => this.book.hear(ids);
    this.book.onNew = (w) => this.ui.newWord(w);
    this.book.onGoal = (id) => this.ui.goalDone(id);
    this.ui.onPause = (p) => (this.paused = p);
    this.ui.onTime = (t) => this.setTimeOfDay(t);
    this.ui.tod = this.tod.tod;
    if (!this.director) this.director = new Director(this.layout, this.phys, this.pack, this.speech, this.cat, this.scene, this.hm);
    else this.director.speech = this.speech;
    this.director.timeOfDay = this.tod.tod;
    this.director.onGoal = (id) => this.book.goal(id);
    (this.director as any).onPet = () => {
      anim.play('purr');
      this.happy = 1;
      audio.purr(true);
      setTimeout(() => audio.purr(false), 3200);
    };
    this.input = new TownInput(this.canvas, this.root);
    this.zone = '';
    this.onResize();
    let seen = false;
    try { seen = localStorage.getItem('langcat:townHelp3') === '1'; localStorage.setItem('langcat:townHelp3', '1'); } catch { /* ignore */ }
    if (!seen) this.ui.help(matchMedia('(pointer: coarse)').matches);
  }

  leave() {
    this.active = false;
    this.input?.dispose();
    this.ui?.dispose();
    this.speech?.clear();
    try { speechSynthesis.cancel(); } catch { /* ignore */ }
    if (this.rig) this.catScale.remove(this.rig.root);
    if (this.anim) { this.anim.phaseRate = null; this.anim.turnRate = 0; this.anim.externalPhase = null; this.anim.mood = null; this.anim.gallop = 0; }
    this.renderer.toneMappingExposure = 1.05;
    CUT.uCutOn.value = 0;
    audio.stop();
  }

  onResize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 0.8 ? 54 : 46;
    this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  // ---- per frame -------------------------------------------------------------------
  update(dt: number) {
    if (!this.active || !this.rig || !this.anim) return;
    this.time += dt;
    const anim = this.anim, inp = this.input;
    inp.poll();
    this.tod.update(dt);
    audio.update(dt);
    this.sky.uniforms.uTime.value += dt;
    if (this.paused) {
      inp.consumeCam();
      this.syncCat();
      this.updateCamera(dt);
      this.ui.update(); this.speech.update();
      return;
    }

    // looking around: drag anywhere except the joystick
    const cd = inp.consumeCam();
    if (cd.x || cd.y) {
      this.cam.lookYaw = THREE.MathUtils.clamp(this.cam.lookYaw - cd.x * 0.0035, -2.6, 2.6);
      this.cam.lookPitch = THREE.MathUtils.clamp(this.cam.lookPitch + cd.y * 0.0025, -0.3, 0.55);
      this.cam.lastDrag = this.time;
    }
    if (cd.z) this.cam.dist = THREE.MathUtils.clamp(this.cam.dist * Math.exp(cd.z), 1.2, 4.5);

    for (const tp of inp.taps.splice(0)) this.nameAt(tp.x, tp.y);

    // poses, held until the cat is asked to move
    const mv = inp.move;
    const mag = Math.min(1, Math.hypot(mv.x, mv.y));
    if (inp.poseReq) {
      this.hold = this.hold === inp.poseReq && inp.poseReq !== 'roll' ? null : inp.poseReq;
      inp.poseReq = null;
      this.idle = 0;
    }
    if (mag > 0.15 && this.hold) this.hold = null;

    // actions
    if (inp.take('jump') && this.grounded && !this.jumpPhase && !this.leap) {
      this.hold = null;
      this.jumpPhase = { kind: 'crouch', t: 0, dur: this.jumpTarget ? 0.17 : 0.1 };
    }
    if (inp.take('meow')) {
      anim.play('meow');
      meow();
      this.director.meow();
      const w = this.word('nyaa');
      if (w) this.ui.label(this.cat.pos.clone().add(new THREE.Vector3(0, 0.45 * this.kNow, 0)), w, 1400);
      this.idle = 0;
    }
    if (inp.take('swat') && this.swatT < 0 && this.grounded && !this.jumpPhase) this.startSwat();
    if (this.swatT >= 0) {
      this.swatT += dt;
      if (this.swatT > 0.2 && this.swatT - dt <= 0.2) this.doSwat();
      if (this.swatT > 0.5) this.swatT = -1;
    }
    if (this.jumpPhase) {
      this.jumpPhase.t += dt;
      if (this.jumpPhase.t >= this.jumpPhase.dur) {
        if (this.jumpPhase.kind === 'crouch') { this.jumpBuf = 0.2; }
        this.jumpPhase = null;
      }
    }

    // steering: up = forward, sides = turn gently, down = turn round slowly
    const posing = !!this.hold || this.swatT >= 0 || this.jumpPhase?.kind === 'crouch';
    const fwdIn = Math.max(0, mv.y);
    let turnIn = mv.x;
    if (mv.y < -0.35 && Math.abs(mv.x) < 0.4) turnIn = mv.x >= 0 ? 0.8 : -0.8;
    const running = inp.run && fwdIn > 0.3 && !posing;
    this.runTime = running ? this.runTime + dt : 0;
    const speed = posing ? 0 : running ? (this.runTime < 1.0 ? TROT : RUN) : WALK * Math.min(1, fwdIn / 0.85);
    const maxTurn = posing ? 0 : running ? 1.0 : fwdIn > 0.1 ? 1.5 : 1.3;
    const wantTurn = -turnIn * maxTurn;
    this.angVel += (wantTurn - this.angVel) * Math.min(1, dt * 5);
    if (!this.leap && this.grounded) this.yaw += this.angVel * dt;
    const wish = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    if (mag > 0.05 || this.jumpBuf > 0) this.idle = 0;
    this.phys.update(dt, (h) => this.stepCat(h, wish, speed));
    this.jumpBuf -= dt;
    const a = Math.min(1, this.phys.alpha);
    this.renderPos.lerpVectors(this.prevPos, this.currPos, a);

    const hv = Math.hypot(this.vel.x, this.vel.z);
    this.turnRate = this.angVel;

    // assists
    this.probeT -= dt;
    if (this.probeT <= 0) {
      this.probeT = 0.08;
      this.jumpTarget = this.grounded && !this.hold && !this.leap ? this.findJumpTarget() : null;
      this.swatTarget = this.grounded && hv < 1.0 ? this.findSwatTarget() : null;
    }
    this.updateMarkers();

    // body animation (legs are placed by the gait solver afterwards)
    this.idle += dt;
    const gaitKind: Gait = hv > 1.9 ? 'gallop' : hv > 0.9 ? 'trot' : 'walk';
    const stepping = this.grounded && !this.hold && !this.jumpPhase && !this.leap && (hv > 0.03 || Math.abs(this.angVel) > 0.25);
    const pose: PoseName = !this.grounded || this.leap ? 'air'
      : this.jumpPhase ? 'crouch'
      : this.hold === 'roll' ? 'roll'
      : this.hold ? (this.hold as PoseName)
      : hv > 0.9 ? 'run'
      : stepping ? 'walk'
      : this.idle > 30 ? 'loaf' : this.idle > 12 ? 'sit' : 'idle';
    anim.setPose(pose);
    if (pose === 'air') anim.vy = this.vel.y;
    anim.gallop += ((gaitKind === 'gallop' ? 1 : 0) - anim.gallop) * Math.min(1, dt * 3);
    anim.turnRate = this.angVel * 0.6;
    const talker = this.director.npcs.find((n) => n.model.talking > 0 && n.pos.distanceTo(this.cat.pos) < 4);
    anim.lookTarget = talker ? talker.headWorld() : new THREE.Vector3(this.renderPos.x + Math.sin(this.yaw) * 3, this.renderPos.y + 0.15, this.renderPos.z + Math.cos(this.yaw) * 3);

    // tail mood: up when happy, low walking alone, tucked when startled
    this.happy = Math.max(0, this.happy - dt / 25);
    this.startle = Math.max(0, this.startle - dt);
    const friendly = this.director.npcs.some((n) => !n.busy && n.pos.distanceTo(this.cat.pos) < 2.5);
    if (friendly) this.happy = Math.min(1, this.happy + dt * 0.08);
    anim.mood = this.startle > 0 ? -1 : Math.min(1, 0.08 + this.happy * 0.95);

    this.syncCat();
    this.cat.speed = hv;
    this.cat.rolling = this.hold === 'roll';
    this.cat.pose = this.hold ?? '';
    this.cat.sitting = this.grounded && hv < 0.05 && (this.idle > 1.0 || this.hold === 'sit' || this.hold === 'loaf');
    this.cat.idleTime = this.hold ? Math.max(this.idle, 1.3) : this.idle;

    const g = this.gait!;
    g.update(dt, hv, this.vel, this.angVel, this.cat.pos.y, gaitKind, this.kNow * TOWN_CAT_SCALE / 0.363, stepping);
    anim.externalPhase = g.weight > 0.02 ? g.phase : null;
    anim.update(dt, this.camera);
    g.apply();
    this.rig.shared.uTime.value += dt;
    this.director.update(dt);
    this.world(dt);
    this.updateCamera(dt);
    // gentle vignette while turning or moving fast (motion comfort)
    const vt = Math.min(0.75, Math.abs(this.angVel) * 0.32 + (hv / RUN) * 0.45);
    this.vig += (vt - this.vig) * Math.min(1, dt * 3);
    this.ui.setVignette(this.vig);
    audio.setPlace(this.zone);
    this.speech.update();
    this.ui.update();
  }

  private stepCat(h: number, wish: THREE.Vector3, speed: number) {
    const v = this.vel;
    const p = this.char.position();
    this.prevPos.set(p.x, p.y, p.z);
    if (this.leap) {
      this.leap.t += h;
    } else {
      const accel = this.grounded ? 7 : 3;
      v.x += (wish.x * speed - v.x) * Math.min(1, accel * h);
      v.z += (wish.z * speed - v.z) * Math.min(1, accel * h);
    }
    if (this.grounded) this.coyote = 0.12; else this.coyote -= h;
    if (this.jumpBuf > 0 && this.coyote > 0 && !this.leap) {
      this.launch();
      this.jumpBuf = 0;
      this.coyote = 0;
      this.grounded = false;
    }
    v.y = Math.max(v.y - G * h, -14);
    const res = this.char.move({ x: v.x * h, y: v.y * h, z: v.z * h });
    const m = res.m;
    const r = this.radius;
    let cy = p.y + m.y;
    // safety net: never let the cat sink into the floor (the solver can slip on hard landings)
    const gb = this.phys.groundBelow(p.x + m.x, cy + r * 0.6, p.z + m.z, r * 1.8, true, true);
    if (gb && gb.y > cy - r + 0.012 && gb.y < cy + r * 0.5) {
      cy = gb.y + r + 0.006;
      this.char.teleport({ x: p.x + m.x, y: cy, z: p.z + m.z });
      res.grounded = true;
      if (v.y < 0) v.y = 0;
    }
    if (cy < -2.5) {
      // fell out of the world somehow: back to the last safe spot
      const s = this.lastSafe;
      this.char.teleport({ x: s.x, y: s.y + 0.05, z: s.z });
      v.set(0, 0, 0);
      this.prevPos.copy(s); this.currPos.copy(s);
      this.leap = null;
      return;
    }
    this.currPos.set(p.x + m.x, cy, p.z + m.z);
    const was = this.grounded;
    this.grounded = res.grounded;
    if (this.grounded && !this.leap) this.lastSafe.copy(this.currPos);
    if (this.grounded && v.y < 0) v.y = -0.15; // light press: snapping keeps it down, slopes stay climbable
    if (v.y > 0 && m.y < v.y * h * 0.4) v.y = 0;
    if (!this.leap) {
      if (Math.abs(m.x) < Math.abs(v.x * h) * 0.5) v.x *= 0.5;
      if (Math.abs(m.z) < Math.abs(v.z * h) * 0.5) v.z *= 0.5;
    }
    for (const pr of res.touched) this.touch(pr);
    if (this.leap && ((this.grounded && this.leap.t > 0.12) || this.leap.t > this.leap.T + 0.6)) {
      this.leap = null;
      v.x *= 0.15; v.z *= 0.15;
    }
    if (!was && this.grounded) this.landed();
  }

  /** Jump: toward the marked spot if there is one, otherwise a little hop. */
  private launch() {
    const v = this.vel;
    const t = this.jumpTarget;
    const c = this.char.position();
    this.landY = c.y - this.radius;
    if (t) {
      const dx = t.land.x - c.x, dz = t.land.z - c.z;
      const D = Math.max(0.01, Math.hypot(dx, dz));
      const dy = t.land.y + this.radius - c.y;
      const apex = Math.max(dy, 0) + 0.22;
      const vy = Math.sqrt(2 * G * apex);
      const T = vy / G + Math.sqrt((2 * Math.max(0.02, apex - dy)) / G);
      v.set((dx / D) * (D / T), vy, (dz / D) * (D / T));
      this.yaw = Math.atan2(dx, dz);
      this.leap = { t: 0, T };
      this.landY = t.land.y;
    } else {
      v.y = Math.sqrt(2 * G * 0.35);
    }
    this.idle = 0;
  }

  /** Look ahead for a surface the cat could leap up (or down) onto. */
  private findJumpTarget(): JumpTarget | null {
    const c = this.char.position();
    const feet = c.y - this.radius;
    const f = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const r = new THREE.Vector3(f.z, 0, -f.x);
    const k = Math.max(0.8, this.kNow);
    let down: JumpTarget | null = null;
    for (const d of [0.32, 0.45, 0.6, 0.75, 0.9, 1.05, 1.2]) {
      for (const sd of [0, -0.16, 0.16]) {
        const x = c.x + f.x * d * k + r.x * sd, z = c.z + f.z * d * k + r.z * sd;
        const g = this.phys.groundBelow(x, feet + 1.6, z, 3.5);
        if (!g) continue;
        const dh = g.y - feet;
        if (dh > 0.18 && dh < 1.3) {
          // enough room to land: same surface a little further on, and nothing in the way
          const g2 = this.phys.groundBelow(x + f.x * 0.12, feet + 1.6, z + f.z * 0.12, 3.5);
          if (!g2 || Math.abs(g2.y - g.y) > 0.05) continue;
          const from = new THREE.Vector3(c.x, g.y + 0.2, c.z);
          const to = new THREE.Vector3(x, g.y + 0.2, z);
          if (this.phys.rayStatic(from, to) < from.distanceTo(to) - 0.02) continue;
          const head = this.phys.rayStatic(new THREE.Vector3(x, g.y + 0.05, z), new THREE.Vector3(x, g.y + 0.4, z));
          if (head < 0.3) continue;
          return { land: new THREE.Vector3(x + f.x * 0.08, g.y, z + f.z * 0.08), up: true };
        }
        if (!down && dh < -0.35 && dh > -2.2 && d > 0.5) {
          const from = new THREE.Vector3(c.x, feet + 0.15, c.z), to = new THREE.Vector3(x, feet + 0.15, z);
          if (this.phys.rayStatic(from, to) >= from.distanceTo(to) - 0.02) down = { land: new THREE.Vector3(x, g.y, z), up: false };
        }
      }
    }
    return down;
  }

  private findSwatTarget(): PropBody | null {
    const c = this.char.position();
    const feet = c.y - this.radius;
    const f = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    let best: PropBody | null = null, bs = 1e9;
    const reach = 0.42 * this.kNow + 0.14;
    for (const p of this.phys.props) {
      const bp = p.body.translation();
      const vx = bp.x - c.x, vz = bp.z - c.z;
      const dist = Math.hypot(vx, vz);
      const dy = bp.y - feet;
      if (dist > reach || dy < -0.1 || dy > 0.55) continue;
      const ang = Math.acos(Math.max(-1, Math.min(1, (vx * f.x + vz * f.z) / (dist || 1))));
      if (ang > 1.25) continue;
      const score = dist + ang * 0.2;
      if (score < bs) { bs = score; best = p; }
    }
    return best;
  }

  private updateMarkers() {
    const jt = this.jumpTarget;
    this.marker.visible = !!jt && !this.leap;
    if (jt) {
      this.marker.position.set(jt.land.x, jt.land.y + 0.012, jt.land.z);
      this.marker.rotation.y = this.yaw;
      const s = 1 + Math.sin(this.time * 5) * 0.08;
      this.marker.scale.setScalar(s * (jt.up ? 1 : 0.8));
      (this.marker.children[0] as THREE.Mesh).material = (this.marker.children[0] as THREE.Mesh).material;
    }
    const st = this.swatTarget;
    this.swatMarker.visible = !!st && this.swatT < 0;
    if (st) {
      const p = st.mesh.position;
      this.swatMarker.position.set(p.x, p.y + 0.16 + Math.sin(this.time * 6) * 0.015, p.z);
    }
  }

  private startSwat() {
    const st = this.swatTarget;
    if (st) {
      const c = this.char.position(), p = st.body.translation();
      this.swatDir.set(p.x - c.x, 0, p.z - c.z).normalize();
      this.yaw = Math.atan2(this.swatDir.x, this.swatDir.z);
    } else this.swatDir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.swatT = 0;
    this.anim!.play('swat');
    swoosh();
    this.idle = 0;
    this.hold = null;
  }

  private doSwat() {
    const targets = this.swatTarget ? [this.swatTarget] : [];
    if (!targets.length) {
      // whiff: still nudge anything right in front
      const t = this.findSwatTarget();
      if (t) targets.push(t);
    }
    for (const p of targets) {
      const m = p.body.mass();
      p.body.wakeUp();
      const vh = p === this.layout.ball ? 3.0 : 2.3, vu = p === this.layout.ball ? 1.3 : 1.05;
      const d = this.swatDir;
      p.body.applyImpulse({ x: d.x * vh * m, y: vu * m, z: d.z * vh * m }, true);
      const tq = 0.02 * m;
      p.body.applyTorqueImpulse({ x: d.z * tq, y: (Math.random() - 0.5) * tq, z: -d.x * tq }, true);
      this.touch(p, true);
    }
    this.swatTarget = null;
  }

  private landed() {
    const fall = Math.max(0, this.landY - this.cat.pos.y);
    this.jumpPhase = { kind: 'land', t: 0, dur: 0.16 };
    audio.land(Math.max(0.2, fall + 0.3));
    this.gait?.reset(this.char.position().y - this.radius);
    const t = this.char.position();
    const g = this.phys.groundBelow(t.x, t.y, t.z, 0.6, false, true);
    if (g && (g.tag === 'cafeCounter' || g.tag === 'konbiniCounter')) this.book.goal('counter');
  }

  private syncCat() {
    const t = this.char.position();
    this.cat.pos.set(t.x, t.y - this.radius, t.z);
    this.catHolder.position.set(this.renderPos.x, this.renderPos.y - this.radius, this.renderPos.z);
    this.catHolder.rotation.y = this.yaw;
    const g = this.phys.groundBelow(t.x, t.y, t.z, this.radius + 0.12, false, true);
    this.cat.surface = g?.tag ?? '';
  }

  private word(id: string): Word | undefined {
    return this.pack.words.find((w) => w.id === id);
  }

  private touch(p: PropBody | null, swatted = false) {
    if (!p) return;
    const fresh = this.time - p.touchedAt > 8;
    p.touchedAt = this.time;
    p.settledFall = false;
    if (fresh || swatted) {
      const w = this.word(p.kind);
      if (w) {
        this.book.hear([w.id]);
        if (fresh) this.ui.label(p.mesh.position.clone().add(new THREE.Vector3(0, 0.18, 0)), w);
      }
      if (p === this.layout.ball) this.director.ballTaken();
    }
  }

  // ---- "what is that?" ----------------------------------------------------------
  private nameAt(sx: number, sy: number) {
    const r = this.canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((sx - r.left) / r.width) * 2 - 1, -((sy - r.top) / r.height) * 2 + 1), this.camera);
    const R = ray.ray;
    let best: { d: number; word: string; at: THREE.Vector3; extra?: string } | null = null;
    const consider = (d: number, word: string, at: THREE.Vector3, extra?: string) => {
      if (d > 0 && d < 40 && (!best || d < best.d)) best = { d, word, at, extra };
    };
    // props
    for (const hit of ray.intersectObjects(this.phys.props.map((p) => p.mesh), true)) {
      let o: THREE.Object3D | null = hit.object;
      while (o && !this.phys.props.some((p) => p.mesh === o)) o = o.parent;
      const p = this.phys.props.find((pp) => pp.mesh === o);
      if (p) { consider(hit.distance - 0.05, p.kind, p.mesh.position.clone().add(new THREE.Vector3(0, 0.16, 0))); break; }
    }
    // people: a soft capsule around each
    for (const n of this.director.npcs) {
      const c = n.pos;
      const box = new THREE.Box3(new THREE.Vector3(c.x - 0.28, c.y, c.z - 0.28), new THREE.Vector3(c.x + 0.28, c.y + n.height, c.z + 0.28));
      const hp = R.intersectBox(box, new THREE.Vector3());
      if (hp) consider(hp.distanceTo(R.origin), n.word, n.headWorld().add(new THREE.Vector3(0, 0.25, 0)), n.label);
    }
    // the cat itself
    const cc = this.cat.pos.clone().add(new THREE.Vector3(0, this.radius * 1.3, 0));
    const sp = new THREE.Sphere(cc, this.radius * 2.2);
    const cp = R.intersectSphere(sp, new THREE.Vector3());
    if (cp) consider(cp.distanceTo(R.origin) - 0.2, 'neko', cc.clone().add(new THREE.Vector3(0, 0.3, 0)), `${this.catName.text} · ${this.catName.romaji}`);
    // pigeons
    for (const p of this.layout.pigeons) {
      if (!p.visible) continue;
      const hp = R.intersectSphere(new THREE.Sphere(p.position.clone().add(new THREE.Vector3(0, 0.12, 0)), 0.2), new THREE.Vector3());
      if (hp) consider(hp.distanceTo(R.origin), 'hato', p.position.clone().add(new THREE.Vector3(0, 0.35, 0)));
    }
    // fixed things in the town
    for (const nmx of this.layout.names) {
      const hp = R.intersectBox(nmx.box, new THREE.Vector3());
      if (hp) consider(hp.distanceTo(R.origin), nmx.word, hp.clone().add(new THREE.Vector3(0, 0.2, 0)));
    }
    // the sky: sun, moon, stars
    if (!best && R.direction.y > 0.02) {
      const ang = R.direction.angleTo(this.tod.sunDir);
      const night = this.tod.tod === 'night';
      const word = ang < 0.09 ? (night ? 'tsuki' : 'taiyou') : night ? 'hoshi' : 'sora';
      consider(30, word, R.origin.clone().addScaledVector(R.direction, 8));
    }
    if (!best) return;
    const b = best as { d: number; word: string; at: THREE.Vector3; extra?: string };
    const w = this.word(b.word);
    if (!w) return;
    this.ui.label(b.at, w, 3000, b.extra);
    this.speech.speak(w.text, { voice: { pitch: 1, rate: 0.95 } }, true);
    this.book.hear([w.id]);
  }

  // ---- the living world ----------------------------------------------------------
  private world(dt: number) {
    const now = this.time;
    const cat = this.cat.pos;
    for (const p of this.phys.props) {
      if (p.settledFall) continue;
      const tr = p.body.translation();
      const v = p.body.linvel();
      const sp = Math.hypot(v.x, v.y, v.z);
      if (now - p.touchedAt > 10) { p.settledFall = true; p.restY = tr.y; continue; }
      if (sp < 0.25 && tr.y < p.restY - 0.25) {
        p.settledFall = true;
        p.restY = tr.y;
        clink(p.kind);
        if (Math.hypot(tr.x - cat.x, tr.z - cat.z) < 2.5) this.startle = 2.2;
        const w = this.word(p.kind);
        if (w) {
          const reacted = this.director.knocked(w);
          if (!reacted) this.ui.label(new THREE.Vector3(tr.x, tr.y + 0.18, tr.z), w);
          this.book.hear([w.id]);
        }
        this.book.goal('knock');
      }
    }
    if (Math.floor(now) !== Math.floor(now - dt)) {
      for (const p of this.phys.props) {
        if (now - p.touchedAt < 40) continue;
        const tr = p.body.translation();
        const off = Math.hypot(tr.x - p.home.p.x, tr.y - p.home.p.y, tr.z - p.home.p.z);
        if (off > 0.4 && Math.hypot(tr.x - cat.x, tr.z - cat.z) > 6 && Math.hypot(p.home.p.x - cat.x, p.home.p.z - cat.z) > 6) this.phys.resetProp(p);
      }
    }
    let z = '';
    for (const zn of this.layout.zones) if (cat.x > zn.x0 && cat.x < zn.x1 && cat.z > zn.z0 && cat.z < zn.z1) { z = zn.id; break; }
    if (z && z !== this.zone) {
      const first = this.zone !== '';
      this.zone = z;
      const pl = this.pack.places[z];
      if (pl && first) this.ui.place(pl);
      const wid = z === 'cafe' ? 'kafe' : z === 'konbini' ? 'konbini' : z === 'park' ? 'kouen' : '';
      if (wid) this.book.hear([wid]);
    }
    this.layout.signs.forEach((s, i) => {
      if (Math.hypot(cat.x - s.x, cat.z - s.z) > 2.0) return;
      if (now - (this.signCool.get(i) ?? -1e9) < 40) return;
      this.signCool.set(i, now);
      const w = this.word(s.word);
      if (w) { this.ui.label(new THREE.Vector3(s.x, s.y + 0.5, s.z), w, 3000); this.book.hear([w.id]); }
    });
    for (const d of this.layout.doors) {
      const near = (p: THREE.Vector3) => Math.hypot(p.x - d.x, p.z - d.z) < 1.7;
      const open = near(cat) || this.director.npcs.some((n) => near(n.pos));
      d.open += ((open ? 1 : 0) - d.open) * Math.min(1, dt * 5);
      for (const p of d.panels) p.position.x = p.userData.base + p.userData.side * 0.68 * d.open;
      if (open && !this.wasDoorOpen) { chime(); this.director.greetAtDoor(); }
      this.wasDoorOpen = open;
    }
    for (const p of this.layout.pigeons) this.pigeon(p, dt);
    const sd = this.tod.sunDir;
    this.sun.position.set(cat.x + sd.x * 14, cat.y + sd.y * 14, cat.z + sd.z * 14);
    this.sun.target.position.copy(cat);
    this.skyMesh.position.copy(this.camera.position);
  }

  private pigeon(p: THREE.Object3D, dt: number) {
    const st = p.userData;
    const cat = this.cat;
    const d = Math.hypot(p.position.x - cat.pos.x, p.position.z - cat.pos.z);
    const wings = p.children.filter((c) => c.name === 'wing');
    if (st.state === 'peck') {
      st.t = (st.t ?? Math.random() * 3) + dt;
      const head = p.children[1];
      head.position.z = 0.08 + Math.max(0, Math.sin(st.t * 5)) * 0.03;
      head.position.y = 0.2 - Math.max(0, Math.sin(st.t * 5)) * 0.06;
      if (Math.random() < dt * 0.4) p.rotation.y += (Math.random() - 0.5) * 1.5;
      if (Math.random() < dt * 0.3) p.position.addScaledVector(new THREE.Vector3(Math.sin(p.rotation.y), 0, Math.cos(p.rotation.y)), 0.08);
      if (d < 0.6 || (d < 1.5 && cat.speed > 1.0)) {
        st.state = 'flee';
        st.t = 0;
        const away = new THREE.Vector3(p.position.x - cat.pos.x, 0, p.position.z - cat.pos.z).normalize();
        st.vel = away.multiplyScalar(3 + Math.random()).setY(3.2 + Math.random());
        p.rotation.y = Math.atan2(st.vel.x, st.vel.z);
        flap();
        this.book.goal('pigeons');
        this.book.hear(['hato']);
        this.director.pigeonsFled();
      }
    } else if (st.state === 'flee') {
      st.t += dt;
      p.position.addScaledVector(st.vel, dt);
      st.vel.y -= 0.6 * dt;
      for (const w of wings) w.rotation.z = Math.sin(st.t * 30) * 0.9 * (w.position.x > 0 ? 1 : -1);
      if (st.t > 3) { st.state = 'away'; st.t = 0; p.visible = false; }
    } else if (st.state === 'away') {
      st.t += dt;
      if (st.t > 8 && Math.hypot(st.home.x - cat.pos.x, st.home.z - cat.pos.z) > 4) {
        st.state = 'land';
        st.t = 0;
        p.visible = true;
        p.position.copy(st.home).add(new THREE.Vector3(0, 5, -4));
      }
    } else if (st.state === 'land') {
      st.t += dt;
      const k = Math.min(1, st.t / 2.2);
      p.position.lerpVectors(st.home.clone().add(new THREE.Vector3(0, 5, -4)), st.home, 1 - (1 - k) * (1 - k));
      for (const w of wings) w.rotation.z = Math.sin(st.t * 26) * 0.8 * (1 - k) * (w.position.x > 0 ? 1 : -1);
      if (k >= 1) { st.state = 'peck'; for (const w of wings) w.rotation.z = 0; }
    }
  }

  // ---- camera: behind the cat, rock steady -------------------------------------
  private updateCamera(dt: number) {
    const k = this.kNow;
    const c = this.cam;
    // look-around offsets glide back a moment after the finger lifts
    if (!this.input.looking && performance.now() - this.input.lookEnded > 1000 && this.time - c.lastDrag > 1.0) {
      const back = 1 - Math.pow(0.12, dt);
      c.lookYaw += (0 - c.lookYaw) * back;
      c.lookPitch += (0 - c.lookPitch) * back;
    }
    // follow the cat's heading, only as fast as the cat turns (never spins by itself)
    let d = this.yaw + Math.PI - c.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    // ...and never faster than a gentle 1.5 rad/s, even when the cat snaps round to leap
    c.yaw += THREE.MathUtils.clamp(d * (1 - Math.pow(0.02, dt)), -1.5 * dt, 1.5 * dt);
    const yaw = c.yaw + c.lookYaw;
    const pitch = THREE.MathUtils.clamp(c.pitch + c.lookPitch, 0.12, 1.0);
    // height follows the ground the cat stands on, not every bounce or jump arc
    const groundNow = this.leap ? this.landY : this.renderPos.y - this.radius;
    this.camGroundY += (groundNow - this.camGroundY) * (1 - Math.pow(this.leap ? 0.25 : 0.06, dt));
    const target = new THREE.Vector3(this.renderPos.x, this.camGroundY + 0.24 * k, this.renderPos.z);
    const off = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const want = target.clone().addScaledVector(off, c.dist);
    if (this.camPos.lengthSq() === 0) { this.camPos.copy(want); this.camLook.copy(target); this.camVel.set(0, 0, 0); }
    // critically damped follow: smooth, no jitter, no overshoot
    const w = 7;
    const diff = this.camPos.clone().sub(want);
    const acc = diff.multiplyScalar(-w * w).addScaledVector(this.camVel, -2 * w);
    this.camVel.addScaledVector(acc, dt);
    this.camPos.addScaledVector(this.camVel, dt);
    this.camLook.lerp(target, 1 - Math.pow(0.0015, dt));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook.x, this.camLook.y + 0.06, this.camLook.z);
    // anything between the camera and the cat turns see-through
    CUT.uCutOn.value = 1;
    CUT.uCutCam.value.copy(this.camera.position);
    CUT.uCutCat.value.set(this.renderPos.x, this.renderPos.y + 0.05, this.renderPos.z);
    CUT.uCutFloor.value = this.renderPos.y - this.radius + 0.04;
  }

  render(renderer: THREE.WebGLRenderer) {
    renderer.render(this.scene, this.camera);
  }
}
