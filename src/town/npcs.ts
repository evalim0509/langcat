import * as THREE from 'three';
import type { LanguagePack, Line, OneLiner } from '../lang/types';
import type { TownLayout } from './layout';
import { Gesture, NpcLook, NpcModel } from './npcModel';
import type { PhysicsLike as Physics, PropBody } from './physicsApi';
import { toon } from './builder';
import type { HumanMesh } from './human';

export interface CatInfo {
  pos: THREE.Vector3;
  speed: number;
  surface: string; // tag of what the cat stands on
  rolling: boolean;
  sitting: boolean;
  idleTime: number;
  pose: string;
}

export interface SpeechSink {
  say(npc: Npc, line: OneLiner | Line, opts?: { owner?: string; react?: boolean }): number; // seconds to wait (0 = not shown)
  floorFree(owner: string): boolean;
  near(who: Npc): boolean;
}

type Task = Generator<unknown, void, number>;

export class Npc {
  model: NpcModel;
  pos = new THREE.Vector3();
  yaw = 0;
  node: string;
  mode: 'idle' | 'walk' | 'sit' | 'crouch' = 'idle';
  speed = 0;
  routine: Task | null = null;
  busy = false; // in a conversation
  cool = new Map<string, number>();
  holding: THREE.Object3D | null = null;
  petting = 0;
  /** vocabulary id for tap-to-name */
  word = '';
  height: number;
  constructor(public id: string, public label: string, public role: string, look: NpcLook, public voice: { pitch: number; rate: number }, start: string, public layout: TownLayout, hm: HumanMesh) {
    this.model = new NpcModel(look, hm);
    this.height = look.height;
    this.node = start;
    const s = layout.spots[start];
    this.pos.set(s.x, 0.12, s.z);
    this.yaw = s.yaw ?? 0;
  }
  headWorld() {
    return this.model.headWorld();
  }
  ready(key: string, now: number, cooldown: number) {
    const t = this.cool.get(key) ?? -1e9;
    if (now - t < cooldown) return false;
    this.cool.set(key, now);
    return true;
  }
  hold(obj: THREE.Object3D | null) {
    if (this.holding) this.model.handR.remove(this.holding);
    this.holding = obj;
    if (obj) this.model.handR.add(obj);
  }
}

/** Runs everyone's routines, conversations and reactions to the cat. */
export class Director {
  npcs: Npc[] = [];
  time = 0;
  private locks = new Map<string, Npc | null>();
  private jobs: { customer: Npc; done: boolean }[] = [];
  onGoal?: (id: string) => void;
  onKick?: (ball: PropBody) => void;
  heardConv = new Set<string>();
  timeOfDay: 'day' | 'evening' | 'night' = 'day';
  private lastReact = -1e9;

  constructor(public layout: TownLayout, public phys: Physics, public pack: LanguagePack, public speech: SpeechSink, public cat: CatInfo, scene: THREE.Object3D, hm: HumanMesh) {
    const L = layout;
    const add = (n: Npc, word: string) => { n.word = word; this.npcs.push(n); scene.add(n.model.root); return n; };
    const barista = add(new Npc('barista', 'マスター · café owner', 'staff', { skin: '#f1cdb0', hair: '#3b2d28', hairStyle: 'short', top: '#f4f1ea', bottom: '#3d3a3f', apron: '#6a4a36', glasses: true, height: 1.72, longSleeves: true }, { pitch: 0.85, rate: 0.9 }, 'cBarista', L, hm), 'masutaa');
    const clerk = add(new Npc('clerk', 'てんいん · shop clerk', 'staff', { skin: '#f3d3b8', hair: '#1f1a1c', hairStyle: 'pony', top: '#e8f1f8', bottom: '#2f3b52', stripes: '#3b7bd6', height: 1.6, longSleeves: true }, { pitch: 1.25, rate: 0.95 }, 'kClerk', L, hm), 'tenin');
    const yui = add(new Npc('yui', 'ゆい · Yui', 'customer', { skin: '#f6d6bf', hair: '#5a3a2a', hairStyle: 'bob', top: '#f5b6c9', bottom: '#f4efe4', skirt: true, height: 1.58, shoes: '#c97b5a' }, { pitch: 1.3, rate: 0.95 }, 'nW', L, hm), 'oneesan');
    const kenji = add(new Npc('kenji', 'けんじ · Kenji', 'customer', { skin: '#e9c3a3', hair: '#1e1a1a', hairStyle: 'short', top: '#3c4a63', bottom: '#2f3a4f', height: 1.76, build: 1.08, longSleeves: true, shoes: '#2a2224' }, { pitch: 0.8, rate: 0.95 }, 'nE', L, hm), 'sarariiman');
    const grandpa = add(new Npc('grandpa', 'おじいさん · grandpa', 'local', { skin: '#ecc7a8', hair: '#d8d4cc', hairStyle: 'bald', top: '#7a8a5a', bottom: '#5b5048', glasses: true, height: 1.62, longSleeves: true }, { pitch: 0.7, rate: 0.82 }, 'pBench1', L, hm), 'ojiisan');
    const tourist = add(new Npc('tourist', 'りょこうしゃ · traveller', 'tourist', { skin: '#f2d2bd', hair: '#b8803e', hairStyle: 'cap', capColor: '#3aa36b', top: '#f2b134', bottom: '#4a5a6a', backpack: '#3b6aa8', height: 1.7 }, { pitch: 1.05, rate: 0.85 }, 'nE', L, hm), 'ryokousha');
    const kid = add(new Npc('kid', 'こども · kid', 'kid', { skin: '#f7d8c2', hair: '#2a1f1c', hairStyle: 'short', top: '#4f9de8', bottom: '#f2b134', height: 1.15, build: 0.95 }, { pitch: 1.7, rate: 1.05 }, 'pKid', L, hm), 'kodomo');

    barista.routine = this.staffRoutine(barista, 'cBarista');
    clerk.routine = this.staffRoutine(clerk, 'kClerk');
    yui.routine = this.yuiRoutine(yui, barista, clerk);
    kenji.routine = this.kenjiRoutine(kenji, barista, clerk);
    grandpa.routine = this.grandpaRoutine(grandpa);
    tourist.routine = this.touristRoutine(tourist, grandpa, clerk);
    kid.routine = this.kidRoutine(kid);
    for (const n of this.npcs) this.snap(n);
  }

  get(id: string) {
    return this.npcs.find((n) => n.id === id)!;
  }

  // ---- movement --------------------------------------------------------------
  private route(from: string, to: string): string[] {
    const g = this.layout.graph;
    const prev = new Map<string, string>();
    const q = [from];
    const seen = new Set([from]);
    while (q.length) {
      const c = q.shift()!;
      if (c === to) break;
      for (const n of g[c] ?? []) if (!seen.has(n)) { seen.add(n); prev.set(n, c); q.push(n); }
    }
    const path: string[] = [];
    let c: string | undefined = to;
    while (c && c !== from) { path.unshift(c); c = prev.get(c); }
    return path;
  }

  private snap(n: Npc) {
    // people walk on floors only (never on top of benches, chairs or tables)
    const gnd = this.phys.groundBelow(n.pos.x, 2.0, n.pos.z, 3);
    if (gnd && gnd.y < 0.25) n.pos.y = gnd.y;
    else if (!gnd) n.pos.y = 0.12;
  }

  private *walkTo(n: Npc, to: string, speed = 1.15): Task {
    if (n.mode === 'sit') yield* this.stand(n);
    const path = this.route(n.node, to);
    for (const node of path) {
      const s = this.layout.spots[node];
      const target = new THREE.Vector3(s.x, 0, s.z);
      for (;;) {
        const dt: number = yield;
        const d = target.clone().sub(n.pos.clone().setY(0));
        const dist = d.length();
        if (dist < 0.06) break;
        const step = Math.min(dist, speed * dt);
        d.normalize();
        n.pos.x += d.x * step;
        n.pos.z += d.z * step;
        this.snap(n);
        n.yaw = turn(n.yaw, Math.atan2(d.x, d.z), dt * 8);
        n.mode = 'walk';
        n.speed = speed;
      }
      n.node = node;
    }
    n.mode = 'idle';
    n.speed = 0;
    const end = this.layout.spots[to];
    if (end.yaw !== undefined) yield* this.face(n, end.yaw);
  }

  private *face(n: Npc, yaw: number): Task {
    for (let t = 0; t < 0.5; ) {
      const dt: number = yield;
      t += dt;
      n.yaw = turn(n.yaw, yaw, dt * 8);
    }
  }

  private *sit(n: Npc, spot: string): Task {
    const s = this.layout.spots[spot];
    yield* this.face(n, s.yaw ?? 0);
    n.model.seatY = s.seat ?? 0.47;
    n.mode = 'sit';
    yield* this.wait(0.5);
  }

  private *stand(n: Npc): Task {
    n.mode = 'idle';
    yield* this.wait(0.5);
  }

  private *wait(sec: number): Task {
    for (let t = 0; t < sec; ) t += yield;
  }

  private *acquire(key: string, n: Npc): Task {
    while (this.locks.get(key) && this.locks.get(key) !== n) yield;
    this.locks.set(key, n);
  }
  private release(key: string) {
    this.locks.set(key, null);
  }

  /** Play a scripted conversation; roles map line.who -> npc. */
  private *converse(id: string, roles: Record<string, Npc>): Task {
    const conv = this.pack.conversations[id];
    const people = Object.values(roles);
    people.forEach((p) => (p.busy = true));
    for (const line of conv.lines) {
      const sp = roles[line.who];
      // wait our turn so only one person talks on screen at a time
      if (this.speech.near(sp)) while (!this.speech.floorFree(id)) yield;
      const others = people.filter((p) => p !== sp);
      if (others[0]) sp.model.lookAt = others[0].headWorld();
      for (const o of others) o.model.lookAt = sp.headWorld();
      if (line.gesture) sp.model.setGesture(line.gesture as Gesture);
      const dur = this.speech.say(sp, line, { owner: id });
      sp.model.talking = Math.min(dur, 2.2);
      yield* this.wait(dur);
    }
    people.forEach((p) => { p.busy = false; p.model.lookAt = null; });
    if (this.cat.pos.distanceTo(people[0].pos) < 10) {
      this.heardConv.add(id);
      if (id.startsWith('cafe_coffee') || id === 'cafe_cake') this.onGoal?.('order');
      if (id === 'konbini_bento') this.onGoal?.('atatame');
      if (id.startsWith('park_')) this.onGoal?.('directions');
    }
  }

  // ---- routines ------------------------------------------------------------------
  private *staffRoutine(n: Npc, home: string): Task {
    const isBarista = n.id === 'barista';
    for (;;) {
      const job = isBarista ? this.jobs.find((j) => !j.done) : undefined;
      if (job) {
        yield* this.walkTo(n, 'cBehind');
        yield* this.walkTo(n, 'cMachine');
        n.model.setGesture('wipe');
        yield* this.wait(2.6);
        n.model.gesture = null;
        const cup = new THREE.Group();
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.036, 0.09, 12), toon('#ffffff'));
        cup.add(c);
        cup.position.set(0, -0.03, 0.04);
        n.hold(cup);
        yield* this.walkTo(n, home);
        yield* this.converse('cafe_serve', { staff: n, customer: job.customer });
        n.hold(null);
        job.customer.hold(cup);
        job.done = true;
        continue;
      }
      // idle behind the counter, now and then wipe it
      yield* this.wait(3 + Math.random() * 4);
      if (!n.busy && Math.random() < 0.4) {
        n.model.setGesture('wipe');
        yield* this.wait(2.5);
        n.model.gesture = null;
      }
    }
  }

  private *cafeVisit(n: Npc, barista: Npc, conv: string, seat: string): Task {
    yield* this.walkTo(n, 'nCafe');
    yield* this.walkTo(n, 'cMid');
    yield* this.acquire('cafeRegister', n);
    yield* this.walkTo(n, 'cOrder');
    while (barista.busy || barista.node !== 'cBarista') yield;
    yield* this.converse(conv, { customer: n, staff: barista });
    this.release('cafeRegister');
    const job = { customer: n, done: false };
    this.jobs.push(job);
    yield* this.walkTo(n, 'cMid');
    while (!job.done) yield;
    this.jobs.splice(this.jobs.indexOf(job), 1);
    yield* this.acquire(seat, n);
    yield* this.walkTo(n, seat);
    yield* this.sit(n, seat);
    yield* this.wait(10 + Math.random() * 6);
    n.hold(null);
    yield* this.stand(n);
    this.release(seat);
    yield* this.walkTo(n, 'cMid');
    yield* this.converse('cafe_bye', { customer: n, staff: barista });
    yield* this.walkTo(n, 'cDoor');
  }

  private *konbiniVisit(n: Npc, clerk: Npc, conv: string): Task {
    yield* this.walkTo(n, 'nKon');
    yield* this.walkTo(n, 'kAisle');
    yield* this.walkTo(n, 'kFridge');
    yield* this.wait(1.5);
    yield* this.walkTo(n, 'kMid');
    yield* this.acquire('konbiniRegister', n);
    yield* this.walkTo(n, 'kReg');
    while (clerk.busy) yield;
    yield* this.converse(conv, { customer: n, staff: clerk });
    this.release('konbiniRegister');
    yield* this.walkTo(n, 'kDoor');
  }

  private *yuiRoutine(n: Npc, barista: Npc, clerk: Npc): Task {
    yield* this.wait(2);
    for (;;) {
      yield* this.cafeVisit(n, barista, 'cafe_coffee', 'cSeat1');
      yield* this.konbiniVisit(n, clerk, 'konbini_onigiri');
      yield* this.walkTo(n, 'pBench2');
      yield* this.acquire('pBench2', n);
      yield* this.sit(n, 'pBench2');
      yield* this.wait(14);
      this.release('pBench2');
      yield* this.walkTo(n, 'sParkE');
    }
  }

  private *kenjiRoutine(n: Npc, barista: Npc, clerk: Npc): Task {
    yield* this.wait(6);
    for (;;) {
      yield* this.konbiniVisit(n, clerk, 'konbini_bento');
      yield* this.cafeVisit(n, barista, 'cafe_cake', 'cSeat2');
      yield* this.walkTo(n, 'pCenter');
      yield* this.wait(6);
      yield* this.walkTo(n, 'sE');
      yield* this.wait(8);
    }
  }

  private *grandpaRoutine(n: Npc): Task {
    yield* this.sit(n, 'pBench1');
    for (;;) {
      if (!n.busy) n.model.setGesture('read');
      yield* this.wait(6 + Math.random() * 6);
    }
  }

  private *touristRoutine(n: Npc, local: Npc, clerk: Npc): Task {
    let alt = false;
    yield* this.wait(4);
    for (;;) {
      yield* this.walkTo(n, 'pFront1');
      yield* this.acquire('grandpa', n);
      local.model.gesture = null;
      yield* this.face(n, 0);
      yield* this.converse(alt ? 'park_konbini' : 'park_eki', { tourist: n, local });
      this.release('grandpa');
      if (alt) {
        yield* this.konbiniVisit(n, clerk, 'konbini_onigiri');
        yield* this.walkTo(n, 'nE');
      } else {
        yield* this.walkTo(n, 'sE');
      }
      yield* this.wait(10);
      // reappear from the other end of the street
      const s = this.layout.spots[alt ? 'nW' : 'nE'];
      n.pos.set(s.x, 0.12, s.z);
      n.node = alt ? 'nW' : 'nE';
      alt = !alt;
    }
  }

  private *kidRoutine(n: Npc): Task {
    const ball = this.layout.ball!;
    for (;;) {
      const bp = ball.body.translation();
      const inPark = bp.z > 6.5 && bp.z < 25 && Math.abs(bp.x) < 18;
      if (!inPark) { yield* this.wait(1); continue; }
      // run to the ball
      const target = new THREE.Vector3(bp.x, 0, bp.z);
      let tries = 0;
      for (;;) {
        const dt: number = yield;
        tries += dt;
        const b2 = ball.body.translation();
        target.set(b2.x, 0, b2.z);
        const d = target.clone().sub(n.pos.clone().setY(0));
        if (d.length() < 0.35 || tries > 12) break;
        d.normalize();
        n.pos.x += d.x * 1.9 * dt;
        n.pos.z += d.z * 1.9 * dt;
        this.snap(n);
        n.yaw = turn(n.yaw, Math.atan2(d.x, d.z), dt * 10);
        n.mode = 'walk';
        n.speed = 1.9;
      }
      n.mode = 'idle';
      n.speed = 0;
      if (tries > 12) continue;
      // kick it toward the middle of the park
      n.model.setGesture('kick');
      if (Math.random() < 0.2) this.remark(n, pick(this.pack.reactions.kidBall), 14);
      yield* this.wait(0.25);
      const b3 = ball.body.translation();
      const aim = new THREE.Vector3(-1 + Math.random() * 10 - 4, 0, 12 + Math.random() * 8).sub(new THREE.Vector3(b3.x, 0, b3.z)).normalize();
      ball.body.wakeUp();
      ball.body.applyImpulse({ x: aim.x * 1.1, y: 0.6, z: aim.z * 1.1 }, true);
      this.onKick?.(ball);
      yield* this.wait(1.5 + Math.random() * 2);
    }
  }

  // ---- per frame ---------------------------------------------------------------
  update(dt: number) {
    this.time += dt;
    for (const n of this.npcs) {
      if (n.routine) {
        const r = n.routine.next(dt);
        if (r.done) n.routine = null;
      }
      this.react(n);
      const m = n.model;
      const mode = n.petting > 0 ? 'crouch' : n.mode;
      if (n.petting > 0) n.petting -= dt;
      m.update(dt, mode, n.speed);
      m.root.position.copy(n.pos);
      m.root.rotation.y = n.yaw;
    }
  }

  /** A one-off remark, throttled so the town never chatters over itself. */
  private remark(n: Npc, line: OneLiner, gap = 9) {
    if (this.time - this.lastReact < gap) return false;
    const shown = this.speech.say(n, line, { react: true }) > 0;
    if (shown) this.lastReact = this.time;
    return shown;
  }

  /** Comment on what the cat is doing. */
  private react(n: Npc) {
    const cat = this.cat, now = this.time;
    const d = n.pos.distanceTo(cat.pos);
    const R = this.pack.reactions;
    if (n.busy) return;
    // the cat on a counter or shelf near staff
    if (n.id === 'barista' && cat.surface === 'cafeCounter' && d < 5 && n.ready('counter', now, 14)) {
      n.model.lookAt = cat.pos.clone();
      n.model.setGesture('point');
      this.remark(n, pick(R.counterCafe), 3);
      this.onGoal?.('counter');
      return;
    }
    if (n.id === 'clerk' && (cat.surface === 'konbiniCounter' || cat.surface === 'shelf' || cat.surface === 'cooler') && d < 7 && n.ready('shelf', now, 14)) {
      n.model.lookAt = cat.pos.clone();
      this.remark(n, pick(R.shelf), 3);
      if (cat.surface === 'konbiniCounter') this.onGoal?.('counter');
      return;
    }
    // petting: the cat sits right next to an idle person
    if (cat.sitting && cat.idleTime > 1.2 && d < 1.25 && n.mode !== 'walk' && n.ready('pet', now, 18)) {
      if (n.mode === 'idle') n.petting = 3.2;
      n.model.lookAt = cat.pos.clone();
      this.remark(n, pick(R.pet), 2);
      this.onGoal?.('petted');
      (this as any).onPet?.(n);
      return;
    }
    if (cat.rolling && d < 4.5 && n.ready('roll', now, 25)) {
      n.model.lookAt = cat.pos.clone();
      this.remark(n, pick(R.roll));
      return;
    }
    if (cat.speed > 3 && d < 3 && n.ready('fast', now, 30)) {
      this.remark(n, pick(R.fast));
      return;
    }
    if (cat.pose === 'sleep' && d < 3 && n.ready('sleepy', now, 60)) {
      this.remark(n, pick(R.sleepy));
      return;
    }
    if (d < 2.3 && n.ready('see', now, 90)) {
      n.model.lookAt = cat.pos.clone();
      const hello = R['hello_' + this.timeOfDay];
      this.remark(n, pick(Math.random() < 0.6 && hello ? hello : R.seeCat));
      setTimeout(() => { if (!n.busy) n.model.lookAt = null; }, 2500);
    }
  }

  /** The cat meowed. */
  meow() {
    const near = this.nearest(3.8);
    if (near && near.ready('meow', this.time, 8)) {
      near.model.lookAt = this.cat.pos.clone();
      this.remark(near, pick(this.pack.reactions.meow), 3);
    }
  }

  /** Something the cat disturbed fell or flew. */
  knocked(word: { text: string; romaji: string; en: string; id: string }) {
    const near = this.nearest(11, true);
    if (!near || !near.ready('knock', this.time, 3.5)) return false;
    const tpl = pick(this.pack.knocked);
    const line: OneLiner = {
      text: tpl.text.replace('{obj}', word.text),
      romaji: tpl.romaji.replace('{romaji}', word.romaji),
      en: tpl.en.replace('{en}', word.en),
      words: [word.id, ...(tpl.words ?? [])],
    };
    near.model.lookAt = this.cat.pos.clone();
    return this.remark(near, line, 2);
  }

  pigeonsFled() {
    const g = this.get('grandpa');
    if (g.pos.distanceTo(this.cat.pos) < 12 && g.ready('pigeons', this.time, 40)) this.remark(g, pick(this.pack.reactions.pigeons));
  }

  ballTaken() {
    const k = this.get('kid');
    if (k.pos.distanceTo(this.cat.pos) < 8 && k.ready('ball', this.time, 20)) this.remark(k, pick(this.pack.reactions.ballTaken), 4);
  }

  greetAtDoor() {
    const c = this.get('clerk');
    if (!c.busy && c.ready('greet', this.time, 25)) this.remark(c, pick(this.pack.reactions.greet), 4);
  }

  nearest(maxD: number, includeBusy = false) {
    let best: Npc | null = null, bd = maxD;
    for (const n of this.npcs) {
      if (n.busy && !includeBusy) continue;
      const d = n.pos.distanceTo(this.cat.pos);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }
}

function turn(a: number, b: number, k: number) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * Math.min(1, k);
}

export function pick<T>(a: T[]): T {
  return a[Math.floor(Math.random() * a.length)];
}
