import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { Animator } from '../cat/animator';
import type { CatRig } from '../cat/catRig';
import { JA } from '../lang/ja';
import type { LanguagePack, Word } from '../lang/types';
import { meowSound } from '../ui/studio';
import { TownInput } from './input';
import { buildTown, TownLayout } from './layout';
import { CatInfo, Director } from './npcs';
import { loadRapier, Physics, PropBody } from './physics';
import { chime, clink, flap, swoosh } from './sfx';
import { Speech } from './speech';
import { TownUI } from './townUI';
import { WordBook } from './wordbook';

/** World scale of the cat (the studio cat is ~1 unit tall). */
export const TOWN_CAT_SCALE = 0.42;
const G = 13.5;

export class Town {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(55, 1, 0.05, 160);
  phys!: Physics;
  layout!: TownLayout;
  director!: Director;
  speech!: Speech;
  book: WordBook;
  ui!: TownUI;
  input!: TownInput;
  pack: LanguagePack = JA;
  private sun = new THREE.DirectionalLight('#fff1d6', 2.25);
  private catHolder = new THREE.Group();
  private catScale = new THREE.Group();
  private body!: RAPIER.RigidBody;
  private collider!: RAPIER.Collider;
  private kcc!: RAPIER.KinematicCharacterController;
  private radius = 0.11;
  private vel = new THREE.Vector3();
  private grounded = true;
  private coyote = 0;
  private jumpBuf = 0;
  private yaw = Math.PI;
  private turnRate = 0;
  private rolling = 0;
  private swatT = -1;
  private idle = 0;
  private cam = { yaw: 0.2, pitch: 0.22, dist: 1.7, lastDrag: -10 };
  private camPos = new THREE.Vector3();
  private cat: CatInfo = { pos: new THREE.Vector3(), speed: 0, surface: '', rolling: false, sitting: false, idleTime: 0 };
  private zone = '';
  private signCool = new Map<number, number>();
  private time = 0;
  private paused = false;
  private catWord = new THREE.Vector3();
  private kNow = 1; // cat size factor
  active = false;
  rig: CatRig | null = null;
  anim: Animator | null = null;
  private wasDoorOpen = false;

  constructor(private root: HTMLElement, private canvas: HTMLCanvasElement) {
    this.book = new WordBook(this.pack);
  }

  async init(onProgress?: (p: number) => void) {
    const R = await loadRapier();
    onProgress?.(0.3);
    this.phys = new Physics(R);
    try { await (document as any).fonts?.load?.('800 40px "M PLUS Rounded 1c"'); } catch { /* fallback font */ }
    this.layout = buildTown(this.phys);
    this.scene.add(this.layout.group);
    onProgress?.(0.7);
    this.setupScene();
    // the cat
    this.catHolder.add(this.catScale);
    this.scene.add(this.catHolder);
    const bd = R.RigidBodyDesc.kinematicPositionBased().setTranslation(-7.6, 0.4, -4.0);
    this.body = this.phys.world.createRigidBody(bd);
    this.collider = this.phys.world.createCollider(R.ColliderDesc.ball(this.radius).setFriction(0), this.body);
    this.kcc = this.phys.world.createCharacterController(0.01);
    this.kcc.setUp({ x: 0, y: 1, z: 0 });
    this.kcc.enableAutostep(0.16, 0.06, false);
    this.kcc.enableSnapToGround(0.08);
    this.kcc.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    this.kcc.setMinSlopeSlideAngle((60 * Math.PI) / 180);
    this.kcc.setApplyImpulsesToDynamicBodies(true);
    this.kcc.setCharacterMass(4);
    this.phys.world.step();
    onProgress?.(1);
  }

  private setupScene() {
    const s = this.scene;
    s.background = new THREE.Color('#bfe3ff');
    s.fog = new THREE.Fog('#dcefff', 28, 75);
    s.add(new THREE.HemisphereLight('#d6ecff', '#e9d6b6', 1.15));
    // soft shadowless fill so shop interiors under the roofs are not murky
    const fill = new THREE.DirectionalLight('#fff4e6', 0.85);
    fill.position.set(-3, 6, 10);
    s.add(fill);
    const sun = this.sun;
    sun.position.set(6, 12, 8);
    sun.castShadow = true;
    const low = matchMedia('(pointer: coarse)').matches;
    sun.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);
    const sc = sun.shadow.camera;
    sc.left = -9; sc.right = 9; sc.top = 9; sc.bottom = -9; sc.near = 1; sc.far = 40;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    s.add(sun, sun.target);
    // sky dome with soft clouds
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(140, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { uTime: { value: 0 } },
        vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: `uniform float uTime; varying vec3 vP;
          float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
          float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
          void main(){
            float y = vP.y;
            vec3 c = mix(vec3(0.86,0.94,1.0), vec3(0.42,0.72,0.96), smoothstep(0.0, 0.6, y));
            vec2 uv = vP.xz/(0.3+max(y,0.0))*1.2 + vec2(uTime*0.003,0.0);
            float cl = n(uv*1.2)*0.6 + n(uv*2.6)*0.3 + n(uv*5.3)*0.1;
            cl = smoothstep(0.52, 0.75, cl)*smoothstep(0.02, 0.3, y);
            c = mix(c, vec3(1.0), cl*0.9);
            gl_FragColor = vec4(c, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    );
    sky.name = 'sky';
    s.add(sky);
  }

  // ---- enter / leave --------------------------------------------------------------
  enter(rig: CatRig, anim: Animator) {
    this.rig = rig;
    this.anim = anim;
    this.active = true;
    this.paused = false;
    this.catScale.add(rig.root);
    this.kNow = rig.root.scale.x;
    this.catScale.scale.setScalar(TOWN_CAT_SCALE);
    // collider size follows the cat's size
    this.radius = 0.27 * TOWN_CAT_SCALE * this.kNow;
    const R = this.phys.R;
    this.phys.world.removeCollider(this.collider, false);
    this.collider = this.phys.world.createCollider(R.ColliderDesc.ball(this.radius).setFriction(0), this.body);
    // spawn in the street: café on the left, konbini on the right, park behind
    this.body.setTranslation({ x: -2.6, y: this.radius + 0.03, z: 1.6 }, true);
    this.body.setNextKinematicTranslation({ x: -2.6, y: this.radius + 0.03, z: 1.6 });
    this.vel.set(0, 0, 0);
    this.yaw = Math.PI - 0.35;
    this.cam.yaw = -0.35;
    this.cam.pitch = 0.16;
    this.cam.dist = 1.8;
    this.camPos.set(0, 0, 0);
    anim.setPose('idle');
    anim.lookWeight = 1;

    this.speech = new Speech(this.root, this.camera, this.pack, this.cat.pos);
    this.ui = new TownUI(this.root, this.pack, this.book, this.speech, this.camera);
    // speech bubbles live in the UI layer
    (this.speech as any).layer = this.ui.bubbleLayer;
    this.speech.onHeard = (ids) => this.book.hear(ids);
    this.book.onNew = (w) => this.ui.newWord(w);
    this.book.onGoal = (id) => this.ui.goalDone(id);
    this.ui.onPause = (p) => (this.paused = p);
    if (!this.director) {
      this.director = new Director(this.layout, this.phys, this.pack, this.speech, this.cat, this.scene);
    } else {
      this.director.speech = this.speech;
    }
    this.director.onGoal = (id) => this.book.goal(id);
    (this.director as any).onPet = () => { anim.play('purr'); setTimeout(() => anim.setPose('happy'), 300); };
    this.input = new TownInput(this.canvas, this.root);
    this.zone = '';
    this.onResize();
    let seen = false;
    try { seen = localStorage.getItem('langcat:townHelp') === '1'; localStorage.setItem('langcat:townHelp', '1'); } catch { /* ignore */ }
    if (!seen) this.ui.help(matchMedia('(pointer: coarse)').matches);
  }

  leave() {
    this.active = false;
    this.input?.dispose();
    this.ui?.dispose();
    this.speech?.clear();
    try { speechSynthesis.cancel(); } catch { /* ignore */ }
    if (this.rig) this.catScale.remove(this.rig.root);
    if (this.anim) { this.anim.phaseRate = null; this.anim.turnRate = 0; }
  }

  onResize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 0.8 ? 62 : 52;
    this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  // ---- per frame -------------------------------------------------------------------
  update(dt: number) {
    if (!this.active || !this.rig || !this.anim) return;
    this.time += dt;
    const anim = this.anim;
    const inp = this.input;
    inp.poll();
    if (this.paused) { inp.consumeCam(); this.syncCat(dt); this.updateCamera(dt, true); this.ui.update(); this.speech.update(); return; }

    // camera input
    const cd = inp.consumeCam();
    if (cd.x || cd.y) {
      this.cam.yaw -= cd.x * 0.0065;
      this.cam.pitch = THREE.MathUtils.clamp(this.cam.pitch + cd.y * 0.0045, -0.08, 1.25);
      this.cam.lastDrag = this.time;
    }
    if (cd.z) this.cam.dist = THREE.MathUtils.clamp(this.cam.dist * Math.exp(cd.z), 0.7, 5);

    // actions
    if (inp.take('jump')) this.jumpBuf = 0.15;
    if (inp.take('meow')) {
      anim.play('meow');
      meowSound();
      this.director.meow();
      this.ui.label(this.cat.pos.clone().add(new THREE.Vector3(0, 0.45 * this.kNow, 0)), this.pack.words.find((w) => w.id === 'nyaa')!, 1400);
      this.idle = 0;
    }
    if (inp.take('roll') && this.grounded && this.rolling <= 0) { this.rolling = 2.8; this.idle = 0; }
    if (inp.take('swat') && this.swatT < 0 && this.rolling <= 0) { this.swatT = 0; anim.play('swat'); swoosh(); this.idle = 0; }
    if (this.swatT >= 0) {
      this.swatT += dt;
      if (this.swatT > 0.2 && this.swatT - dt <= 0.2) this.doSwat();
      if (this.swatT > 0.5) this.swatT = -1;
    }

    // physics (fixed step): the cat controller runs before each world step
    const mv = inp.move;
    const mag = Math.min(1, Math.hypot(mv.x, mv.y));
    const fwd = new THREE.Vector3(-Math.sin(this.cam.yaw), 0, -Math.cos(this.cam.yaw));
    const right = new THREE.Vector3(Math.cos(this.cam.yaw), 0, -Math.sin(this.cam.yaw));
    const wish = right.multiplyScalar(mv.x).add(fwd.multiplyScalar(mv.y));
    if (wish.lengthSq() > 1e-6) wish.normalize();
    const canMove = this.rolling <= 0;
    const speed = !canMove ? 0 : (inp.run ? 3.8 : 1.05) * mag;
    if (mag > 0.05 || this.jumpBuf > 0) this.idle = 0;
    this.phys.update(dt, (h) => this.stepCat(h, wish, speed));
    this.rolling -= dt;
    this.jumpBuf -= dt;

    // facing
    const hv = Math.hypot(this.vel.x, this.vel.z);
    if (hv > 0.08 && canMove) {
      const target = Math.atan2(this.vel.x, this.vel.z);
      let d = target - this.yaw;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      const step = d * Math.min(1, dt * (this.grounded ? 10 : 4));
      this.yaw += step;
      this.turnRate += (step / Math.max(dt, 1e-3) - this.turnRate) * Math.min(1, dt * 8);
    } else this.turnRate *= 0.9;

    // auto-follow camera when moving forward and not dragging
    if (hv > 0.3 && this.time - this.cam.lastDrag > 1.8 && this.grounded) {
      let d = this.yaw + Math.PI - this.cam.yaw;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      if (Math.abs(d) < 2.2) this.cam.yaw += d * Math.min(1, dt * 0.9 * Math.min(1, hv / 2));
    }

    // animation drive
    this.idle += dt;
    if (!this.grounded) { anim.setPose('air'); anim.vy = this.vel.y; }
    else if (this.rolling > 0) anim.setPose('roll');
    else if (hv > 2.0) { anim.setPose('run'); anim.phaseRate = hv / (0.95 * this.kNow); }
    else if (hv > 0.08) { anim.setPose('walk'); anim.phaseRate = Math.max(0.9, hv / (0.36 * this.kNow)); }
    else if (anim.pose !== 'happy' || this.idle < 0.3) anim.setPose(this.idle > 16 ? 'loaf' : this.idle > 2.5 ? 'sit' : anim.pose === 'happy' ? 'happy' : 'idle');
    anim.turnRate = this.turnRate;
    // look at whoever is talking nearby, else the camera
    const talker = this.director.npcs.filter((n) => n.model.talking > 0 && n.pos.distanceTo(this.cat.pos) < 4)[0];
    anim.lookTarget = talker ? talker.headWorld() : this.camera.position;

    this.syncCat(dt);
    this.cat.speed = hv;
    this.cat.rolling = this.rolling > 0;
    this.cat.sitting = this.grounded && hv < 0.05 && this.idle > 1.0;
    this.cat.idleTime = this.idle;

    anim.update(dt, this.camera);
    this.rig.shared.uTime.value += dt;
    this.director.update(dt);
    this.world(dt);
    this.updateCamera(dt);
    this.speech.update();
    this.ui.update();
  }

  private stepCat(h: number, wish: THREE.Vector3, speed: number) {
    const v = this.vel;
    const accel = this.grounded ? 16 : 4;
    const tx = wish.x * speed, tz = wish.z * speed;
    v.x += (tx - v.x) * Math.min(1, accel * h);
    v.z += (tz - v.z) * Math.min(1, accel * h);
    if (this.grounded) this.coyote = 0.12;
    else this.coyote -= h;
    if (this.jumpBuf > 0 && this.coyote > 0 && this.rolling <= 0) {
      v.y = Math.sqrt(2 * G * 1.18);
      this.jumpBuf = 0;
      this.coyote = 0;
      this.grounded = false;
    }
    v.y -= G * h;
    v.y = Math.max(v.y, -14);
    const want = { x: v.x * h, y: v.y * h, z: v.z * h };
    this.kcc.computeColliderMovement(this.collider, want);
    const m = this.kcc.computedMovement();
    const t = this.body.translation();
    this.body.setNextKinematicTranslation({ x: t.x + m.x, y: t.y + m.y, z: t.z + m.z });
    const wasGrounded = this.grounded;
    this.grounded = this.kcc.computedGrounded();
    if (this.grounded && v.y < 0) v.y = -0.6;
    if (v.y > 0 && m.y < want.y * 0.4) v.y = 0; // bumped the head
    // walls stop horizontal velocity
    if (Math.abs(m.x) < Math.abs(want.x) * 0.5) v.x *= 0.5;
    if (Math.abs(m.z) < Math.abs(want.z) * 0.5) v.z *= 0.5;
    // touched props?
    for (let i = 0; i < this.kcc.numComputedCollisions(); i++) {
      const c = this.kcc.computedCollision(i);
      const body = c?.collider?.parent();
      if (body && body.isDynamic()) this.touch(this.propOf(body));
    }
    if (!wasGrounded && this.grounded) this.landed();
  }

  private propOf(body: RAPIER.RigidBody) {
    return this.phys.props.find((p) => p.body.handle === body.handle) ?? null;
  }

  private landed() {
    const t = this.body.translation();
    const g = this.phys.groundBelow(t.x, t.y, t.z, 0.6, false, this.collider);
    if (g && (g.tag === 'cafeCounter' || g.tag === 'konbiniCounter')) this.book.goal('counter');
  }

  private syncCat(dt: number) {
    const t = this.body.translation();
    this.cat.pos.set(t.x, t.y - this.radius, t.z);
    this.catHolder.position.copy(this.cat.pos);
    this.catHolder.rotation.y = this.yaw;
    const g = this.phys.groundBelow(t.x, t.y, t.z, this.radius + 0.12, false, this.collider);
    this.cat.surface = g?.tag ?? '';
  }

  private word(id: string): Word | undefined {
    return this.pack.words.find((w) => w.id === id);
  }

  /** The cat bumped into or swatted a prop: name it. */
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

  private doSwat() {
    const t = this.body.translation();
    const f = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const reach = new THREE.Vector3(t.x, t.y - this.radius, t.z).addScaledVector(f, 0.2 * this.kNow);
    let hit = false;
    for (const p of this.phys.props) {
      const bp = p.body.translation();
      const dx = bp.x - reach.x, dz = bp.z - reach.z;
      const dy = bp.y - reach.y;
      if (Math.hypot(dx, dz) > 0.3 * this.kNow + 0.08 || dy < -0.12 || dy > 0.5) continue;
      const m = p.body.mass();
      p.body.wakeUp();
      const side = new THREE.Vector3(-f.z, 0, f.x).multiplyScalar((Math.random() - 0.5) * 0.6);
      const dir = f.clone().add(side).normalize();
      p.body.applyImpulse({ x: dir.x * (0.9 * m + 0.08), y: 0.35 * m + 0.02, z: dir.z * (0.9 * m + 0.08) }, true);
      p.body.applyTorqueImpulse({ x: (Math.random() - 0.5) * 0.004, y: (Math.random() - 0.5) * 0.004, z: (Math.random() - 0.5) * 0.004 }, true);
      this.touch(p, true);
      hit = true;
    }
    return hit;
  }

  // ---- the living world ----------------------------------------------------------
  private world(dt: number) {
    const now = this.time;
    const cat = this.cat.pos;
    // knocked-over objects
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
        const w = this.word(p.kind);
        if (w) {
          const reacted = this.director.knocked(w);
          if (!reacted) this.ui.label(new THREE.Vector3(tr.x, tr.y + 0.18, tr.z), w);
          this.book.hear([w.id]);
        }
        this.book.goal('knock');
      }
    }
    // tidy up: things knocked far away quietly go back home when nobody is looking
    if (Math.floor(now) !== Math.floor(now - dt)) {
      for (const p of this.phys.props) {
        if (now - p.touchedAt < 40) continue;
        const tr = p.body.translation();
        const off = Math.hypot(tr.x - p.home.p.x, tr.y - p.home.p.y, tr.z - p.home.p.z);
        if (off > 0.4 && Math.hypot(tr.x - cat.x, tr.z - cat.z) > 6 && Math.hypot(p.home.p.x - cat.x, p.home.p.z - cat.z) > 6) this.phys.resetProp(p);
      }
    }
    // zones
    let z = '';
    for (const zn of this.layout.zones) if (cat.x > zn.x0 && cat.x < zn.x1 && cat.z > zn.z0 && cat.z < zn.z1) { z = zn.id; break; }
    if (z && z !== this.zone) {
      this.zone = z;
      const pl = this.pack.places[z];
      if (pl) this.ui.place(pl);
      const wid = z === 'cafe' ? 'kafe' : z === 'konbini' ? 'konbini' : z === 'park' ? 'kouen' : '';
      if (wid) this.book.hear([wid]);
    }
    // signs
    this.layout.signs.forEach((s, i) => {
      if (Math.hypot(cat.x - s.x, cat.z - s.z) > 2.3) return;
      if (now - (this.signCool.get(i) ?? -1e9) < 25) return;
      this.signCool.set(i, now);
      const w = this.word(s.word);
      if (w) { this.ui.label(new THREE.Vector3(s.x, s.y + 0.5, s.z), w, 3200); this.book.hear([w.id]); }
    });
    // konbini door
    for (const d of this.layout.doors) {
      const near = (p: THREE.Vector3) => Math.hypot(p.x - d.x, p.z - d.z) < 1.7;
      const catNear = near(cat);
      const open = catNear || this.director.npcs.some((n) => near(n.pos));
      d.open += ((open ? 1 : 0) - d.open) * Math.min(1, dt * 5);
      for (const p of d.panels) p.position.x = p.userData.base + p.userData.side * 0.68 * d.open;
      if (open && !this.wasDoorOpen) { chime(); this.director.greetAtDoor(); }
      this.wasDoorOpen = open;
    }
    // pigeons
    for (const p of this.layout.pigeons) this.pigeon(p, dt);
    // sun & shadows follow the cat
    this.sun.position.set(cat.x + 6, cat.y + 12, cat.z + 8);
    this.sun.target.position.copy(cat);
    const sky = this.scene.getObjectByName('sky') as THREE.Mesh;
    sky.position.copy(this.camera.position);
    ((sky.material as THREE.ShaderMaterial).uniforms.uTime.value as number) += dt;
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
      if (d < 0.7 || (d < 1.6 && cat.speed > 0.6)) {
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

  private updateCamera(dt: number, slow = false) {
    const k = this.kNow;
    const target = this.cat.pos.clone().add(new THREE.Vector3(0, 0.24 * k, 0));
    const c = this.cam;
    const off = new THREE.Vector3(Math.sin(c.yaw) * Math.cos(c.pitch), Math.sin(c.pitch), Math.cos(c.yaw) * Math.cos(c.pitch));
    const desired = target.clone().addScaledVector(off, c.dist);
    const clear = this.phys.rayStatic(target, desired);
    const dist = Math.max(0.28, Math.min(c.dist, clear - 0.12));
    const want = target.clone().addScaledVector(off, dist);
    if (this.camPos.lengthSq() === 0) this.camPos.copy(want);
    const a = 1 - Math.pow(slow ? 0.2 : 0.0005, dt);
    this.camPos.lerp(want, a);
    // never let the smoothing pull the camera through a wall
    if (dist < c.dist - 0.01) this.camPos.copy(want);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(target.x, target.y + 0.06, target.z);
  }

  render(renderer: THREE.WebGLRenderer) {
    renderer.render(this.scene, this.camera);
  }
}
