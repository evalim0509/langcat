import * as THREE from 'three';
import { Builder, canvasTex, envRamp, FONT, noiseTex, signTex, tiledPlane, toon, withCutout } from './builder';
import type { PhysicsLike as Physics, PropBody } from './physicsApi';

// Ground levels (metres): road 0, sidewalks / floors / park 0.12
export const SIDEWALK = 0.12;

export interface Spot { x: number; z: number; yaw?: number; seat?: number }
export interface Zone { id: string; x0: number; z0: number; x1: number; z1: number }

export interface TownLayout {
  group: THREE.Group;
  spots: Record<string, Spot>;
  graph: Record<string, string[]>;
  zones: Zone[];
  props: PropBody[];
  doors: { mesh: THREE.Object3D; panels: THREE.Object3D[]; x: number; z: number; open: number }[];
  pigeons: THREE.Object3D[];
  signs: { x: number; y: number; z: number; word: string }[];
  ball: PropBody | null;
  /** tappable things: boxes that name what they are */
  names: { box: THREE.Box3; word: string }[];
  /** night lighting */
  glow: { mat: THREE.MeshToonMaterial | THREE.MeshBasicMaterial; color: THREE.Color; k: number }[];
  pools: THREE.Mesh[];
  points: { light: THREE.PointLight; max: number }[];
}

/** Register a tappable thing (axis-aligned box) with its vocabulary word. */
function nm(out: TownLayout, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, word: string) {
  out.names.push({ box: new THREE.Box3(new THREE.Vector3(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), new THREE.Vector3(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1))), word });
}

const C = {
  asphalt: '#7b8086', line: '#f4f1ea', curb: '#c9c2b6', paver: '#ddd5c8',
  cream: '#f3e6d1', wood: '#8a5a3c', woodLight: '#d7b089', woodDark: '#6a4330', floorWood: '#c99d6e',
  white: '#f6f6f2', grey: '#a9adb2', darkGrey: '#55595e', glass: '#bfe3f2',
  grass: '#8cc46a', path: '#e4d4b0', trunk: '#7a5a40', leaf: '#5fa65a', leaf2: '#74b866', sakura: '#f5b6c9',
  roof: '#6b7c8f', roof2: '#9b5c48', konbini: '#f4f6f6', orange: '#f08a3a', green: '#3aa36b',
};

export function buildTown(phys: Physics): TownLayout {
  const b = new Builder(phys);
  const out: TownLayout = {
    group: b.group, spots: {}, graph: {}, zones: [], props: [], doors: [], pigeons: [], signs: [], ball: null,
    names: [], glow: [], pools: [], points: [],
  };
  const S = SIDEWALK;

  // ---- ground ---------------------------------------------------------------
  phys.box(0, -0.25, 0, 60, 0.25, 60); // world slab, top at y=0
  const asphalt = noiseTex(C.asphalt, ['#757a80', '#83888e', '#6e7379'], 256, 0.7);
  b.mesh(tiledPlane(60, 7, 1.5), toon('#ffffff', { map: asphalt }), new THREE.Vector3(0, 0.001, 0));
  // road lines: centre dashes + "とまれ" (stop) marking
  const lineMat = toon(C.line);
  for (let x = -28; x < 28; x += 3) b.box(x, 0.004, 0, 1.6, 0.006, 0.12, lineMat, { cast: false });
  const tomare = canvasTex(512, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#f4f1ea';
    ctx.font = `800 170px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('とまれ', w / 2, h / 2);
  });
  const tm = new THREE.MeshToonMaterial({ map: tomare, transparent: true, depthWrite: false });
  b.plane(2.4, 1.2, tm, new THREE.Vector3(-4, 0.008, 1.3), 0, -Math.PI / 2);
  out.signs.push({ x: -4, y: 0.1, z: 1.3, word: 'tomare' });
  // crosswalk
  for (let i = 0; i < 6; i++) b.box(-10.3 + (i - 2.5) * 0.55, 0.004, 0, 0.32, 0.006, 5.6, lineMat, { cast: false });
  for (let i = 0; i < 6; i++) b.box(7.6 + (i - 2.5) * 0.55, 0.004, 0, 0.32, 0.006, 5.6, lineMat, { cast: false });

  // sidewalks with curbs
  const paver = noiseTex(C.paver, ['#cfc6b8', '#e8e1d6'], 256, 0.5, { line: '#c3b9aa', every: 4 });
  const paverMat = toon('#ffffff', { map: paver });
  for (const zc of [-4.3, 4.3]) {
    b.mesh(tiledPlane(60, 2.6, 1.2), paverMat, new THREE.Vector3(0, S + 0.001, zc));
    phys.box(0, S / 2, zc, 30, S / 2, 1.3);
    b.box(0, S / 2, zc > 0 ? 3.05 : -3.05, 60, S, 0.12, toon(C.curb), { cast: false });
    // invisible ramp over the curb so a small cat can trot up onto the pavement:
    // its top face runs from the road (|z| 2.6, y 0) to the pavement edge (|z| 3.0, y 0.12)
    const sg = zc > 0 ? 1 : -1;
    const run = 0.4, ang = Math.atan2(S, run), half = Math.hypot(run, S) / 2, th = 0.04;
    const ny = Math.cos(ang), nz = -sg * Math.sin(ang);
    phys.box(0, S / 2 + 0.004 - th * ny, sg * (2.6 + run / 2) - th * nz, 30, th, half, undefined, 0, new THREE.Quaternion().setFromEuler(new THREE.Euler(-sg * ang, 0, 0)));
  }
  // lots behind the north sidewalk (building floors) and the park
  phys.box(0, S / 2, -18, 30, S / 2, 12.4);
  phys.box(0, S / 2, 16, 30, S / 2, 10.4);
  b.mesh(tiledPlane(60, 25, 1), toon(C.paver), new THREE.Vector3(0, S - 0.002, -18));
  const grass = noiseTex(C.grass, ['#7db35d', '#9bd078', '#6fa851'], 256, 1.4);
  b.mesh(tiledPlane(40, 20.4, 2.5), toon('#ffffff', { map: grass }), new THREE.Vector3(0, S + 0.001, 15.8));

  // ---- café "ひだまり" ------------------------------------------------------
  cafe(b, phys, out);
  // ---- konbini "まねきマート" ----------------------------------------------
  konbini(b, phys, out);
  // ---- alley between them ---------------------------------------------------
  alley(b, phys, out);
  // ---- park ------------------------------------------------------------------
  park(b, phys, out);
  // ---- street furniture & surroundings ------------------------------------
  street(b, phys, out);
  surroundings(b, phys, out);

  b.finish();

  // ---- navigation graph ------------------------------------------------------
  const sp = out.spots;
  Object.assign(sp, {
    nW: { x: -21, z: -4.3 }, nCafe: { x: -10.25, z: -4.3 }, nAlley: { x: -1.6, z: -4.3 }, nKon: { x: 7.6, z: -4.3 }, nE: { x: 21, z: -4.3 },
    sW: { x: -21, z: 4.3 }, sParkW: { x: -10.3, z: 4.3 }, sMid: { x: -1.6, z: 4.3 }, sParkE: { x: 7.6, z: 4.3 }, sE: { x: 21, z: 4.3 },
    cDoor: { x: -10.25, z: -6.4 }, cMid: { x: -10.25, z: -8.7 }, cOrder: { x: -9.4, z: -10.15, yaw: Math.PI },
    cSeat1: { x: -13.3, z: -8.28, yaw: 0, seat: 0.47 }, cSeat2: { x: -6.9, z: -8.28, yaw: 0, seat: 0.47 },
    cBarista: { x: -9.4, z: -12.05, yaw: 0 }, cMachine: { x: -12.5, z: -12.6, yaw: Math.PI }, cBehind: { x: -11.2, z: -12.1, yaw: 0 },
    kDoor: { x: 7.6, z: -6.5 }, kMid: { x: 7.6, z: -7.8 }, kReg: { x: 4.55, z: -8.0, yaw: -Math.PI / 2 }, kAisle: { x: 8.25, z: -10.6 },
    kFridge: { x: 8.25, z: -13.0, yaw: Math.PI }, kClerk: { x: 2.75, z: -8.0, yaw: Math.PI / 2 },
    pEntW: { x: -10.3, z: 6.6 }, pEntE: { x: 7.6, z: 6.6 }, pCenter: { x: -1, z: 11 }, pBench1: { x: -5.0, z: 9.92, yaw: Math.PI, seat: 0.5 },
    pBench1b: { x: -4.0, z: 9.92, yaw: Math.PI, seat: 0.5 }, pBench2: { x: 5.5, z: 14.92, yaw: Math.PI, seat: 0.5 },
    pFront1: { x: -4.5, z: 8.2 }, pKid: { x: 5, z: 17 }, pKid2: { x: 1, z: 16 }, pSakura: { x: -1, z: 13.2 },
  });
  const link = (a: string, c: string) => {
    (out.graph[a] ??= []).push(c);
    (out.graph[c] ??= []).push(a);
  };
  ['nW-nCafe', 'nCafe-nAlley', 'nAlley-nKon', 'nKon-nE', 'sW-sParkW', 'sParkW-sMid', 'sMid-sParkE', 'sParkE-sE',
    'nCafe-sParkW', 'nKon-sParkE', 'nAlley-sMid',
    'nCafe-cDoor', 'cDoor-cMid', 'cMid-cOrder', 'cMid-cSeat1', 'cMid-cSeat2',
    'cBarista-cBehind', 'cBehind-cMachine',
    'nKon-kDoor', 'kDoor-kMid', 'kMid-kReg', 'kMid-kAisle', 'kAisle-kFridge',
    'sParkW-pEntW', 'sParkE-pEntE', 'pEntW-pFront1', 'pFront1-pBench1', 'pFront1-pBench1b', 'pEntW-pCenter', 'pEntE-pCenter',
    'pCenter-pSakura', 'pCenter-pBench2', 'pEntE-pBench2', 'pBench2-pKid', 'pKid-pKid2', 'pCenter-pKid2', 'pFront1-pCenter',
  ].forEach((s) => { const [a, c] = s.split('-'); link(a, c); });

  out.zones.push(
    { id: 'cafe', x0: -15, z0: -14, x1: -5, z1: -5.6 },
    { id: 'konbini', x0: 2, z0: -14, x1: 13, z1: -5.6 },
    { id: 'park', x0: -19, z0: 5.6, x1: 19, z1: 26 },
    { id: 'street', x0: -30, z0: -5.6, x1: 30, z1: 5.6 },
  );
  return out;
}

// =============================================================================
interface ShellOpts {
  x0: number; z0: number; x1: number; z1: number; H: number;
  outside: THREE.Material; inside: THREE.Material; ceiling: THREE.Material; frame: THREE.Material;
  doorX0: number; doorX1: number; sillH: number; headY: number; posts: number[];
}

/**
 * A shop building: solid side/back walls, a glazed front with a door gap,
 * interior "wallpaper" planes and a ceiling. No two visible faces overlap, so
 * nothing flickers. The glass has invisible full-height colliders.
 */
function shell(b: Builder, o: ShellOpts) {
  const S = SIDEWALK, t = 0.2;
  const { x0, z0, x1, z1, H } = o;
  b.aabb(x0, S, z0, x1, S + H, z0 + t, o.outside, true, true);
  b.aabb(x0, S, z0 + t, x0 + t, S + H, z1, o.outside, true, true);
  b.aabb(x1 - t, S, z0 + t, x1, S + H, z1, o.outside, true, true);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, iw = x1 - x0 - 2 * t, idp = z1 - z0 - t;
  b.plane(iw, H, o.inside, new THREE.Vector3(cx, S + H / 2, z0 + t + 0.004));
  b.plane(idp, H, o.inside, new THREE.Vector3(x0 + t + 0.004, S + H / 2, z0 + t + idp / 2), Math.PI / 2);
  b.plane(idp, H, o.inside, new THREE.Vector3(x1 - t - 0.004, S + H / 2, z0 + t + idp / 2), -Math.PI / 2);
  b.plane(iw, idp, o.ceiling, new THREE.Vector3(cx, S + H - 0.012, z0 + t + idp / 2), 0, Math.PI / 2);
  // glazed front: invisible colliders, then frame pieces that never overlap
  b.phys.box((x0 + o.doorX0) / 2, S + H / 2, z1 - t / 2, (o.doorX0 - x0) / 2, H / 2, t / 2);
  b.phys.box((o.doorX1 + x1) / 2, S + H / 2, z1 - t / 2, (x1 - o.doorX1) / 2, H / 2, t / 2);
  b.aabb(x0, S, z1 - t, o.doorX0, S + o.sillH, z1, o.frame, false);
  b.aabb(o.doorX1, S, z1 - t, x1, S + o.sillH, z1, o.frame, false);
  b.aabb(x0, S + o.headY, z1 - t, x1, S + H, z1, o.outside, false);
  for (const x of o.posts) b.box(x, S + o.sillH + (o.headY - o.sillH) / 2, z1 - t / 2, 0.1, o.headY - o.sillH - 0.002, t * 0.9, o.frame, { collide: false });
  const glass = toon('#d9f1fb', { opacity: 0.14, side: THREE.DoubleSide });
  const pane = (a: number, c: number) => {
    b.plane(c - a, o.headY - o.sillH, glass, new THREE.Vector3((a + c) / 2, S + (o.sillH + o.headY) / 2, z1 - t / 2));
    b.box(a + (c - a) * 0.3, S + (o.sillH + o.headY) / 2 + 0.25, z1 - t / 2 + 0.006, 0.05, (o.headY - o.sillH) * 0.45, 0.004, toon('#ffffff', { opacity: 0.3 }), { collide: false, cast: false, rot: new THREE.Euler(0, 0, 0.5), sharp: true });
  };
  pane(x0 + t, o.doorX0);
  pane(o.doorX1, x1 - t);
}

function cafe(b: Builder, phys: Physics, out: TownLayout) {
  const S = SIDEWALK;
  const x0 = -15, x1 = -5, z0 = -14, z1 = -5.6, H = 3;
  const wallOut = toon(C.cream), wallIn = toon('#f7ecdc'), trim = toon(C.wood);
  // floor
  const planks = canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = C.floorWood; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 ? '#c2946455' : '#d3a87a55';
      ctx.fillRect(0, (i * h) / 8, w, h / 8);
      ctx.fillStyle = '#9a6e4a'; ctx.fillRect(0, (i * h) / 8, w, 2);
      ctx.fillRect(((i * 97) % w), (i * h) / 8, 2, h / 8);
    }
  }, true);
  b.mesh(tiledPlane(x1 - x0 - 0.4, z1 - z0 - 0.4, 1.6), toon('#ffffff', { map: planks }), new THREE.Vector3((x0 + x1) / 2, S + 0.003, (z0 + z1) / 2));
  shell(b, { x0, z0, x1, z1, H, outside: wallOut, inside: wallIn, ceiling: toon('#efe2cf', { side: THREE.DoubleSide }), frame: trim, doorX0: -10.9, doorX1: -9.6, sillH: 0.55, headY: 2.25, posts: [-12.9, -11.0, -9.5, -7.3] });
  nm(out, x0, S + 0.55, z1 - 0.3, -10.9, S + 2.25, z1 + 0.1, 'mado');
  nm(out, -9.6, S + 0.55, z1 - 0.3, x1, S + 2.25, z1 + 0.1, 'mado');
  // inner window sill: a perfect cat seat
  b.aabb(x0 + 0.3, S, z1 - 0.55, -11.1, S + 0.62, z1 - 0.2, toon(C.woodLight), 'windowSill');
  b.aabb(-9.4, S, z1 - 0.55, x1 - 0.3, S + 0.62, z1 - 0.2, toon(C.woodLight), 'windowSill');
  // roof
  b.aabb(x0 - 0.3, S + H, z0 - 0.3, x1 + 0.3, S + H + 0.35, z1 + 0.5, toon(C.roof2));
  nm(out, x0, S, z0, x1, S + H + 0.4, z1 - 0.3, 'kafe');
  // awning
  const awn = canvasTex(256, 64, (ctx, w, h) => {
    for (let i = 0; i < 16; i++) { ctx.fillStyle = i % 2 ? '#f6efe0' : '#3f8a63'; ctx.fillRect((i * w) / 16, 0, w / 16 + 1, h); }
  });
  const awning = new THREE.Mesh(new THREE.PlaneGeometry(10.4, 1.3), toon('#ffffff', { map: awn, side: THREE.DoubleSide }));
  awning.position.set(-10, S + 2.55, z1 + 0.55);
  awning.rotation.x = -Math.PI / 2 + 0.45;
  awning.castShadow = true;
  b.group.add(awning);
  // sign
  const sign = b.plane(4.2, 0.9, toon('#ffffff', { map: signTex('カフェ ひだまり', 'CAFÉ HIDAMARI', '#fff7ea', '#5a3a28', 1024, 220) }), new THREE.Vector3(-10, S + 3.0, z1 + 0.06));
  sign.renderOrder = 2;
  out.signs.push({ x: -10, y: 2.4, z: -5.2, word: 'kafe' });
  nm(out, -12.1, S + 2.55, z1, -7.9, S + 3.45, z1 + 0.1, 'kanban');
  // chalkboard on the sidewalk
  const board = canvasTex(256, 384, (ctx, w, h) => {
    ctx.fillStyle = '#2f3a33'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f4efe2'; ctx.textAlign = 'center';
    ctx.font = `800 44px ${FONT}`; ctx.fillText('メニュー', w / 2, 62);
    ctx.font = `700 34px ${FONT}`;
    ctx.fillText('コーヒー 400えん', w / 2, 150);
    ctx.fillText('こうちゃ 350えん', w / 2, 215);
    ctx.fillText('ケーキ 450えん', w / 2, 280);
    ctx.fillStyle = '#f5b6c9'; ctx.font = `800 30px ${FONT}`; ctx.fillText('ようこそ！', w / 2, 345);
  });
  const bm = toon('#ffffff', { map: board });
  const boardMesh = b.plane(0.55, 0.82, bm, new THREE.Vector3(-8.6, S + 0.5, -4.6), 0.15, -0.12);
  boardMesh.castShadow = true;
  b.box(-8.6, S + 0.45, -4.66, 0.6, 0.9, 0.05, trim, { collide: true, yaw: 0.15 });
  out.signs.push({ x: -8.6, y: 0.6, z: -4.6, word: 'menyu' });

  // counter (L) and back counter
  const counterBody = toon(C.woodDark), counterTop = toon(C.woodLight);
  b.aabb(-14.6, S, -11.4, -8.4, S + 0.9, -10.8, counterBody, 'cafeCounter');
  b.aabb(-14.65, S + 0.9, -11.45, -8.35, S + 0.96, -10.75, counterTop, 'cafeCounter');
  nm(out, -14.6, S, -11.45, -8.4, S + 0.96, -10.75, 'kauntaa');
  b.aabb(-14.8, S, -13.8, -8.6, S + 0.9, -13.2, counterBody, 'cafeCounter');
  nm(out, -14.8, S, -13.85, -8.55, S + 0.96, -13.15, 'kauntaa');
  b.aabb(-14.85, S + 0.9, -13.85, -8.55, S + 0.96, -13.15, counterTop, 'cafeCounter');
  // back shelves with jars & cups (decor)
  b.aabb(-14.8, S + 1.45, -13.8, -8.6, S + 1.5, -13.45, counterTop, false);
  b.aabb(-14.8, S + 1.95, -13.8, -8.6, S + 2.0, -13.45, counterTop, false);
  const jarCols = ['#e9d9b8', '#c98d5a', '#f3f0ea', '#7a4e33', '#e6c27a'];
  for (let i = 0; i < 12; i++) {
    const x = -14.5 + i * 0.5;
    b.cyl(x, S + 1.59, -13.62, 0.07, 0.07, 0.18, toon(jarCols[i % 5]), { seg: 10, cast: false });
    if (i % 2) b.cyl(x + 0.2, S + 2.07, -13.62, 0.05, 0.045, 0.1, toon('#ffffff'), { seg: 10, cast: false });
  }
  // espresso machine (static) & register
  b.aabb(-13.1, S + 0.96, -13.75, -11.9, S + 1.5, -13.25, toon('#9aa3aa'), 'machine');
  b.aabb(-13.0, S + 1.5, -13.7, -12.0, S + 1.58, -13.3, toon('#4b5258'), 'machine');
  b.aabb(-9.6, S + 0.96, -11.3, -9.1, S + 1.2, -10.9, toon('#3b3f44'), 'cafeCounter');
  nm(out, -9.6, S + 0.96, -11.3, -9.1, S + 1.2, -10.9, 'reji');
  // cake case
  b.aabb(-11.0, S + 0.96, -11.35, -10.1, S + 1.38, -10.85, toon('#e8f6fb', { opacity: 0.45 }), 'cafeCounter');
  for (let i = 0; i < 3; i++) b.box(-10.85 + i * 0.3, S + 1.04, -11.1, 0.16, 0.1, 0.16, toon(['#f3dfb0', '#e9a3b4', '#6a4330'][i]), { cast: false });
  // menu board on the wall
  const menu = canvasTex(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#2f3a33'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f4efe2'; ctx.font = `800 40px ${FONT}`; ctx.textAlign = 'left';
    ctx.fillText('メニュー', 30, 52);
    ctx.font = `700 32px ${FONT}`;
    ctx.fillText('コーヒー .......... 400えん', 30, 110);
    ctx.fillText('こうちゃ .......... 350えん', 30, 160);
    ctx.fillText('ケーキ .............. 450えん', 30, 210);
  });
  b.plane(2.2, 1.1, toon('#ffffff', { map: menu }), new THREE.Vector3(-9.9, S + 2.45, -13.77));
  nm(out, -11, S + 1.9, -13.8, -8.8, S + 3.0, -13.7, 'menyu');
  // pendant lamps
  const shade = withCutout(new THREE.MeshToonMaterial({ color: '#f2c46d', emissive: '#6b4a10' }));
  for (const x of [-13, -10, -7]) {
    b.cyl(x, S + 2.75, -9, 0.006, 0.006, 0.5, toon('#333333'), { cast: false });
    b.cyl(x, S + 2.45, -9, 0.08, 0.22, 0.18, shade, { seg: 32, cast: false });
    b.sphere(x, S + 2.36, -9, 0.06, new THREE.MeshBasicMaterial({ color: '#fff3c8' }), 1, 0.6, 1, false);
    nm(out, x - 0.22, S + 2.3, -9.22, x + 0.22, S + 2.6, -8.78, 'ranpu');
  }
  out.glow.push({ mat: shade, color: new THREE.Color('#ffb84a'), k: 0.9 });
  const cl = new THREE.PointLight('#ffd9a0', 0, 10, 1.6);
  cl.position.set(-10, S + 2.3, -9.5);
  b.group.add(cl);
  out.points.push({ light: cl, max: 8 });
  // tables & chairs
  const tables: [number, number][] = [[-13.3, -7.6], [-6.9, -7.6], [-6.9, -10.3]];
  for (const [x, z] of tables) {
    b.cyl(x, S + 0.71, z, 0.4, 0.4, 0.04, counterTop, { collide: 'table', seg: 24 });
    b.cyl(x, S + 0.36, z, 0.04, 0.04, 0.68, toon('#3a3a3a'), { seg: 8 });
    b.cyl(x, S + 0.02, z, 0.22, 0.24, 0.04, toon('#3a3a3a'), { seg: 16 });
    phys.cylinder(x, S + 0.36, z, 0.34, 0.05);
    nm(out, x - 0.4, S, z - 0.4, x + 0.4, S + 0.74, z + 0.4, 'teeburu');
    for (const dz of [-0.65, 0.65]) { chair(b, x, z + dz, dz > 0 ? Math.PI : 0); nm(out, x - 0.22, S, z + dz - 0.22, x + 0.22, S + 1.0, z + dz + 0.22, 'isu'); }
  }
  // wall clock & plants
  const clock = canvasTex(128, 128, (ctx, w) => {
    ctx.fillStyle = '#fffaf0'; ctx.beginPath(); ctx.arc(w / 2, w / 2, 60, 0, 7); ctx.fill();
    ctx.strokeStyle = '#5a3a28'; ctx.lineWidth = 6; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(64, 64); ctx.lineTo(64, 24); ctx.moveTo(64, 64); ctx.lineTo(92, 70); ctx.stroke();
  });
  b.plane(0.45, 0.45, toon('#ffffff', { map: clock, transparent: true }), new THREE.Vector3(-14.78, S + 2.2, -8.5), Math.PI / 2);
  nm(out, -14.8, S + 1.95, -8.75, -14.7, S + 2.45, -8.25, 'tokei');
  plant(b, -14.5, -6.3, 0.9);
  plant(b, -5.5, -12.8, 1.1);

  // dynamic props on the counter and tables
  const top = S + 0.96;
  out.props.push(cup(phys, b.group, -13.7, top, -11.05, 'coffeeCup'));
  out.props.push(cup(phys, b.group, -13.35, top, -11.12, 'coffeeCup'));
  out.props.push(sugar(phys, b.group, -12.3, top, -11.05));
  out.props.push(pottedPlant(phys, b.group, -14.35, top, -11.1, 0.7));
  out.props.push(menuStand(phys, b.group, -11.6, top, -11.0));
  out.props.push(glassCup(phys, b.group, -8.8, top, -11.05));
  const tt = S + 0.73;
  out.props.push(cup(phys, b.group, -13.2, tt, -7.5, 'coffeeCup'));
  out.props.push(cake(phys, b.group, -13.45, tt, -7.7));
  out.props.push(book(phys, b.group, -6.8, tt, -7.5));
  out.props.push(vase(phys, b.group, -6.9, tt, -10.3));
}

function chair(b: Builder, x: number, z: number, yaw: number) {
  const m = toon(C.wood);
  b.box(x, 0.12 + 0.45, z, 0.42, 0.05, 0.42, m, { collide: 'chair', yaw });
  const bz = z + Math.cos(yaw) * -0.19, bx = x + Math.sin(yaw) * -0.19;
  b.box(bx, 0.12 + 0.75, bz, 0.42, 0.55, 0.04, m, { collide: true, yaw });
  for (const [dx, dz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) b.box(x + dx, 0.12 + 0.22, z + dz, 0.035, 0.44, 0.035, m, { collide: false });
}

function plant(b: Builder, x: number, z: number, s: number) {
  b.cyl(x, 0.12 + 0.2 * s, z, 0.2 * s, 0.15 * s, 0.4 * s, toon('#b8673e'), { collide: true });
  b.sphere(x, 0.12 + 0.62 * s, z, 0.32 * s, toon(C.leaf), 1, 1.2, 1);
  b.sphere(x + 0.12 * s, 0.12 + 0.82 * s, z - 0.05, 0.2 * s, toon(C.leaf2));
}

// ---- dynamic prop factories ----------------------------------------------------
function place(group: THREE.Group, obj: THREE.Object3D, x: number, y: number, z: number) {
  obj.position.set(x, y, z);
  obj.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  group.add(obj);
  return obj;
}
function cup(phys: Physics, g: THREE.Group, x: number, y: number, z: number, kind: string) {
  const o = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.036, 0.08, 16), toon('#ffffff'));
  o.add(body);
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.04, 16), toon('#5a3420'));
  coffee.rotation.x = -Math.PI / 2; coffee.position.y = 0.035; o.add(coffee);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 6, 12, Math.PI), toon('#ffffff'));
  handle.position.set(0.045, 0, 0); handle.rotation.z = -Math.PI / 2; o.add(handle);
  const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.012, 18), toon('#f3eee6'));
  saucer.position.y = -0.045; o.add(saucer);
  place(g, o, x, y + 0.052, z);
  return phys.prop(o, kind, { cyl: [0.05, 0.06] }, 0.3);
}
function glassCup(phys: Physics, g: THREE.Group, x: number, y: number, z: number) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.1, 14), toon('#cdeaf3', { opacity: 0.6 }));
  const water = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.028, 0.06, 14), toon('#9fd3e8'));
  water.position.y = -0.015; o.add(water);
  place(g, o, x, y + 0.05, z);
  return phys.prop(o, 'koppu', { cyl: [0.05, 0.035] }, 0.2);
}
function sugar(phys: Physics, g: THREE.Group, x: number, y: number, z: number) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.09, 14), toon('#f2efe8'));
  const lid = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), toon('#d9a87a'));
  lid.position.y = 0.045; o.add(lid);
  place(g, o, x, y + 0.045, z);
  return phys.prop(o, 'satou', { cyl: [0.06, 0.045] }, 0.25);
}
function pottedPlant(phys: Physics, g: THREE.Group, x: number, y: number, z: number, s: number) {
  const o = new THREE.Group();
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * s, 0.06 * s, 0.13 * s, 14), toon('#c26d42'));
  o.add(pot);
  const leaves = new THREE.Mesh(new THREE.SphereGeometry(0.11 * s, 12, 8), toon(C.leaf));
  leaves.position.y = 0.13 * s; leaves.scale.set(1, 1.25, 1); o.add(leaves);
  place(g, o, x, y + 0.065 * s, z);
  return phys.prop(o, 'uekibachi', { cyl: [0.12 * s, 0.085 * s] }, 0.9);
}
function menuStand(phys: Physics, g: THREE.Group, x: number, y: number, z: number) {
  const tex = signTex('メニュー', 'コーヒー 400えん', '#fff7ea', '#5a3a28', 256, 160);
  const o = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.02), [toon('#7a4e33'), toon('#7a4e33'), toon('#7a4e33'), toon('#7a4e33'), toon('#ffffff', { map: tex }), toon('#7a4e33')]);
  place(g, o, x, y + 0.055, z);
  return phys.prop(o, 'menyu', { box: [0.08, 0.055, 0.012] }, 0.12);
}
function cake(phys: Physics, g: THREE.Group, x: number, y: number, z: number) {
  const o = new THREE.Group();
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.075, 0.012, 18), toon('#ffffff'));
  o.add(plate);
  const slice = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.06, 3, 1, false, 0, Math.PI / 2.6), toon('#f3dfb0'));
  slice.position.y = 0.035; o.add(slice);
  const berry = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), toon('#e2394f'));
  berry.position.set(0.02, 0.072, 0.02); o.add(berry);
  place(g, o, x, y + 0.008, z);
  return phys.prop(o, 'keeki', { box: [0.08, 0.04, 0.08] }, 0.25);
}
function book(phys: Physics, g: THREE.Group, x: number, y: number, z: number) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.025, 0.2), toon('#3b6aa8'));
  const pages = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, 0.19), toon('#f5f0e4'));
  pages.position.x = 0.006; o.add(pages);
  place(g, o, x, y + 0.013, z);
  return phys.prop(o, 'hon', { box: [0.075, 0.013, 0.1] }, 0.3);
}
function vase(phys: Physics, g: THREE.Group, x: number, y: number, z: number) {
  const o = new THREE.Group();
  const v = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.14, 12), toon('#7fb7c9'));
  o.add(v);
  for (let i = 0; i < 3; i++) {
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), toon(['#f5b6c9', '#ffd35a', '#f2f2f2'][i]));
    f.position.set((i - 1) * 0.03, 0.12 + (i % 2) * 0.02, 0); o.add(f);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.1, 4), toon('#4f8f4a'));
    st.position.set((i - 1) * 0.02, 0.08, 0); o.add(st);
  }
  place(g, o, x, y + 0.07, z);
  return phys.prop(o, 'hana', { cyl: [0.07, 0.045] }, 0.4);
}
function onigiri(phys: Physics, g: THREE.Group, x: number, y: number, z: number) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.035, 3), toon('#f7f4ec'));
  o.rotation.x = Math.PI / 2;
  const nori = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.036, 0.05), toon('#1f2a22'));
  nori.position.set(0, 0, 0.025); o.add(nori);
  place(g, o, x, y + 0.03, z);
  return phys.prop(o, 'onigiri', { box: [0.045, 0.018, 0.04] }, 0.1);
}
function bottle(phys: Physics, g: THREE.Group, x: number, y: number, z: number, col: string, kind = 'ocha') {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.033, 0.2, 12), toon(col));
  const label = new THREE.Mesh(new THREE.CylinderGeometry(0.0335, 0.0335, 0.07, 12), toon('#f4f1e6'));
  o.add(label);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.025, 8), toon('#2f6d3b'));
  cap.position.y = 0.11; o.add(cap);
  place(g, o, x, y + 0.1, z);
  return phys.prop(o, kind, { cyl: [0.11, 0.032] }, 0.5);
}
function can(phys: Physics, g: THREE.Group, x: number, y: number, z: number, col: string) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.033, 0.12, 12), toon(col));
  place(g, o, x, y + 0.06, z);
  return phys.prop(o, 'juusu', { cyl: [0.06, 0.033] }, 0.35);
}
function bread(phys: Physics, g: THREE.Group, x: number, y: number, z: number) {
  const o = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.08, 4, 8), toon('#d9a35e'));
  o.rotation.z = Math.PI / 2;
  place(g, o, x, y + 0.04, z);
  return phys.prop(o, 'pan', { box: [0.08, 0.04, 0.04] }, 0.12);
}
function snack(phys: Physics, g: THREE.Group, x: number, y: number, z: number, col: string) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.05), toon(col));
  place(g, o, x, y + 0.08, z);
  return phys.prop(o, 'okashi', { box: [0.06, 0.08, 0.025] }, 0.1);
}
function basket(phys: Physics, g: THREE.Group, x: number, y: number, z: number) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.3), toon('#e34b4b'));
  const inside = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.02, 0.26), toon('#a83232'));
  inside.position.y = 0.09; o.add(inside);
  place(g, o, x, y + 0.1, z);
  return phys.prop(o, 'kago', { box: [0.21, 0.1, 0.15] }, 0.6);
}

// =============================================================================
function konbini(b: Builder, phys: Physics, out: TownLayout) {
  const S = SIDEWALK;
  const x0 = 2, x1 = 13, z0 = -14, z1 = -5.6, H = 3;
  const wall = toon(C.konbini);
  const tiles = noiseTex('#eef0ef', ['#e2e5e4'], 128, 0.2, { line: '#d5d9d8', every: 2 });
  b.mesh(tiledPlane(x1 - x0 - 0.4, z1 - z0 - 0.4, 1), toon('#ffffff', { map: tiles }), new THREE.Vector3((x0 + x1) / 2, S + 0.003, (z0 + z1) / 2));
  shell(b, { x0, z0, x1, z1, H, outside: wall, inside: toon('#fbfcfc'), ceiling: toon('#ffffff', { side: THREE.DoubleSide }), frame: toon(C.grey), doorX0: 6.9, doorX1: 8.3, sillH: 0.35, headY: 2.3, posts: [4.5, 6.85, 8.35, 10.7] });
  nm(out, x0, S + 0.35, z1 - 0.3, 6.9, S + 2.3, z1 + 0.1, 'mado');
  nm(out, 8.3, S + 0.35, z1 - 0.3, x1, S + 2.3, z1 + 0.1, 'mado');
  nm(out, 6.9, S, z1 - 0.3, 8.3, S + 2.2, z1 + 0.2, 'doa');
  // stripe band + sign
  const band = canvasTex(1024, 128, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = C.orange; ctx.fillRect(0, 0, w, h * 0.3);
    ctx.fillStyle = C.green; ctx.fillRect(0, h * 0.72, w, h * 0.28);
  });
  const bandM = withCutout(new THREE.MeshToonMaterial({ color: '#ffffff', map: band, gradientMap: envRamp() }));
  b.plane(x1 - x0 + 0.1, 0.75, bandM, new THREE.Vector3((x0 + x1) / 2, S + 2.65, z1 + 0.03));
  const signM = withCutout(new THREE.MeshToonMaterial({ color: '#ffffff', map: signTex('まねきマート', '24じかん · OPEN 24h', '#ffffff', '#2b6a47', 1024, 180), gradientMap: envRamp() }));
  b.plane(3.6, 0.62, signM, new THREE.Vector3(7.6, S + 2.65, z1 + 0.05));
  bandM.emissiveMap = band; signM.emissiveMap = signM.map;
  out.glow.push({ mat: bandM, color: new THREE.Color('#ffffff'), k: 0.7 }, { mat: signM, color: new THREE.Color('#ffffff'), k: 0.85 });
  nm(out, 5.8, S + 2.3, z1, 9.4, S + 2.95, z1 + 0.1, 'kanban');
  out.signs.push({ x: 7.6, y: 2.4, z: -5.2, word: 'konbini' });
  b.aabb(x0 - 0.2, S + H, z0 - 0.2, x1 + 0.2, S + H + 0.3, z1 + 0.25, toon('#d7dcdd'));
  nm(out, x0, S, z0, x1, S + H + 0.3, z1 - 0.3, 'konbini');
  // bright ceiling panels + a cool interior light (on at night)
  const panel = new THREE.MeshBasicMaterial({ color: '#f4f8ff' });
  for (const px of [4.5, 7.6, 10.7]) for (const pz of [-8, -11.5]) b.plane(1.6, 0.3, panel, new THREE.Vector3(px, S + H - 0.02, pz), 0, Math.PI / 2);
  out.glow.push({ mat: panel, color: new THREE.Color('#ffffff'), k: 1 });
  const kl = new THREE.PointLight('#eef4ff', 0, 11, 1.6);
  kl.position.set(7.6, S + 2.6, -9.5);
  b.group.add(kl);
  out.points.push({ light: kl, max: 9 });
  // sliding doors (animated, no collider)
  const doorG = new THREE.Group();
  const panelMat = toon(C.glass, { opacity: 0.4 });
  const frame = toon(C.grey);
  const panels: THREE.Object3D[] = [];
  for (const s of [-1, 1]) {
    const p = new THREE.Group();
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 2.05), panelMat);
    const fr = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 0.05), frame);
    fr.position.y = -1.0; p.add(glass, fr);
    p.position.set(7.6 + s * 0.35, S + 1.05, z1 - 0.1);
    p.userData.base = 7.6 + s * 0.35;
    p.userData.side = s;
    panels.push(p);
    doorG.add(p);
  }
  b.group.add(doorG);
  out.doors.push({ mesh: doorG, panels, x: 7.6, z: z1, open: 0 });

  // register counter along the left wall
  b.aabb(3.3, S, -9.7, 3.95, S + 0.95, -6.5, toon('#e9ecec'), 'konbiniCounter');
  nm(out, 3.25, S, -9.75, 4.0, S + 1.0, -6.45, 'kauntaa');
  nm(out, 3.35, S + 1.0, -8.3, 3.85, S + 1.25, -7.8, 'reji');
  b.aabb(3.25, S + 0.95, -9.75, 4.0, S + 1.0, -6.45, toon('#7a8a8f'), 'konbiniCounter');
  b.aabb(3.35, S + 1.0, -8.3, 3.85, S + 1.25, -7.8, toon('#3b3f44'), 'konbiniCounter'); // register
  b.aabb(3.35, S + 1.0, -7.3, 3.9, S + 1.45, -6.6, toon('#f6e7c1', { opacity: 0.6 }), 'konbiniCounter'); // hot snack case
  b.aabb(2.2, S, -13.8, 2.6, S + 2.2, -6.0, toon('#e4e8e8'), false); // back of the clerk area
  // shelves (gondolas) with product rows
  const prodCols = ['#e85a4f', '#f2b134', '#4f9de8', '#5cb85c', '#f07fb0', '#ffffff', '#8b5e3c'];
  for (const sx of [6.6, 9.8]) {
    b.aabb(sx - 0.4, S, -12.6, sx + 0.4, S + 1.35, -8.4, toon('#f0f2f2'), 'shelf');
    nm(out, sx - 0.46, S, -12.6, sx + 0.46, S + 1.35, -8.4, 'tana');
    for (const lvl of [0.32, 0.72, 1.1]) {
      for (const side of [-1, 1]) {
        b.aabb(sx + side * 0.4 - (side > 0 ? 0 : 0.04), S + lvl - 0.03, -12.6, sx + side * 0.4 + (side > 0 ? 0.04 : 0), S + lvl, -8.4, toon('#c9cfd1'), false, false);
        for (let i = 0; i < 12; i++) {
          const zz = -12.4 + i * 0.34;
          b.box(sx + side * 0.43, S + lvl + 0.09, zz, 0.06, 0.16 + (i % 3) * 0.02, 0.24, toon(prodCols[(i + lvl * 10) % prodCols.length | 0]), { cast: false });
        }
      }
    }
  }
  // drink fridge along the back wall
  b.aabb(4.5, S, -13.8, 12.8, S + 2.0, -13.0, toon('#dfe5e6'), 'fridge');
  nm(out, 4.5, S, -13.8, 12.8, S + 2.0, -12.95, 'reizouko');
  for (let i = 0; i < 6; i++) b.plane(1.3, 1.7, toon('#cfeaf5', { opacity: 0.45 }), new THREE.Vector3(5.2 + i * 1.38, S + 1.0, -12.98));
  for (let r = 0; r < 4; r++) for (let i = 0; i < 24; i++) {
    b.cyl(4.85 + i * 0.33, S + 0.3 + r * 0.42, -13.25, 0.04, 0.04, 0.22, toon(['#3a8a4a', '#e8a33a', '#3b7bd6', '#e85a4f', '#f4f1e6'][(i + r) % 5]), { seg: 8, cast: false });
  }
  // magazine rack by the window
  b.aabb(9, S, -6.25, 12.7, S + 0.85, -5.85, toon('#d4d9da'), 'shelf');
  nm(out, 9, S, -6.25, 12.7, S + 1.06, -5.85, 'zasshi');
  for (let i = 0; i < 9; i++) b.box(9.2 + i * 0.4, S + 0.95, -6.0, 0.3, 0.2, 0.03, toon(prodCols[i % prodCols.length]), { cast: false });
  // drink crates (stepping stones up to the shelves)
  b.aabb(5.7, S, -12.0, 6.15, S + 0.32, -11.55, toon('#3b7bd6'), 'crate');
  b.aabb(5.7, S + 0.32, -12.0, 6.15, S + 0.64, -11.55, toon('#3b7bd6'), 'crate');
  nm(out, 5.7, S, -12.0, 6.15, S + 0.64, -11.55, 'hako');
  // low cooler near the register with onigiri on top
  b.aabb(4.6, S, -11.2, 5.6, S + 0.8, -10.4, toon('#e6eef0'), 'cooler');
  const ct = S + 0.8;
  for (let i = 0; i < 4; i++) out.props.push(onigiri(phys, b.group, 4.75 + i * 0.25, ct, -10.8));
  // products on top of the shelves (knockable)
  const top = S + 1.35;
  for (let i = 0; i < 3; i++) out.props.push(snack(phys, b.group, 6.6, top, -12.2 + i * 0.6, prodCols[i]));
  out.props.push(bread(phys, b.group, 6.6, top, -9.6));
  out.props.push(bread(phys, b.group, 6.6, top, -9.0));
  for (let i = 0; i < 3; i++) out.props.push(bottle(phys, b.group, 9.8, top, -12.2 + i * 0.5, ['#4f9a5a', '#e8a33a', '#7fc4e0'][i], ['ocha', 'juusu', 'mizu'][i]));
  out.props.push(can(phys, b.group, 9.8, top, -10.3, '#e85a4f'));
  out.props.push(can(phys, b.group, 9.8, top, -9.9, '#4f7be8'));
  // candy basket on the counter + baskets by the door
  out.props.push(snack(phys, b.group, 3.62, S + 1.0, -9.3, '#f07fb0'));
  out.props.push(basket(phys, b.group, 8.9, S, -6.6));
  out.props.push(basket(phys, b.group, 8.9, S + 0.2, -6.6));
}

// =============================================================================
function alley(b: Builder, phys: Physics, out: TownLayout) {
  const S = SIDEWALK;
  // café side wall exterior & konbini side wall are already walls; add a fence at the back
  b.aabb(-5, S, -14, 2, S + 1.6, -13.8, toon('#c8b89c'));
  // vending machine
  const vm = canvasTex(256, 460, (ctx, w, h) => {
    ctx.fillStyle = '#e8473e'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f5f2ea'; ctx.fillRect(14, 14, w - 28, h * 0.55);
    const cols = ['#3a8a4a', '#e8a33a', '#3b7bd6', '#8b5e3c', '#f4f1e6', '#e85a4f'];
    for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) {
      ctx.fillStyle = cols[(i + r) % 6];
      ctx.fillRect(24 + i * 37, 34 + r * 82, 26, 60);
      ctx.fillStyle = '#2b2b2b'; ctx.fillRect(26 + i * 37, 98 + r * 82, 22, 8);
    }
    ctx.fillStyle = '#ffffff'; ctx.font = `800 30px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText('つめた〜い', w / 2, h * 0.67);
    ctx.fillStyle = '#2b2b2b'; ctx.fillRect(40, h * 0.78, w - 80, 46);
  });
  b.box(-3.4, S + 0.9, -6.25, 1.0, 1.8, 0.75, toon('#e8473e'), { collide: 'vending' });
  const vmM = withCutout(new THREE.MeshToonMaterial({ color: '#ffffff', map: vm, emissiveMap: vm, gradientMap: envRamp() }));
  b.plane(0.92, 1.66, vmM, new THREE.Vector3(-3.4, S + 0.92, -5.86));
  out.glow.push({ mat: vmM, color: new THREE.Color('#ffffff'), k: 0.8 });
  nm(out, -3.9, S, -6.62, -2.9, S + 1.8, -5.85, 'jidouhanbaiki');
  out.signs.push({ x: -3.4, y: 1.0, z: -5.6, word: 'jidouhanbaiki' });
  // crate stack to climb up to the vending machine roof
  const crate = toon('#f2b134');
  b.aabb(-2.7, S, -6.5, -2.25, S + 0.32, -6.05, crate, 'crate');
  b.aabb(-2.7, S + 0.32, -6.5, -2.25, S + 0.64, -6.05, crate, 'crate');
  b.aabb(-2.7, S, -7.0, -2.25, S + 0.32, -6.55, crate, 'crate');
  nm(out, -2.7, S, -7.0, -2.25, S + 0.64, -6.05, 'hako');
  // AC units, pipes, plants
  b.aabb(-4.95, S + 0.0, -9.5, -4.4, S + 0.6, -8.7, toon('#e9ece9'), 'ac');
  b.aabb(1.45, S + 0.0, -11, 2.0, S + 0.6, -10.2, toon('#e9ece9'), 'ac');
  nm(out, -4.95, S, -9.5, -4.4, S + 0.6, -8.7, 'eakon');
  nm(out, 1.45, S, -11, 2.0, S + 0.6, -10.2, 'eakon');
  out.props.push(pottedPlant(phys, b.group, -4.6, S, -7.4, 1.2));
  out.props.push(pottedPlant(phys, b.group, 1.6, S, -7.0, 1.0));
  // bicycle (static)
  bicycle(b, 13.6, -4.9);
  nm(out, 13.4, S, -5.8, 13.8, S + 1.1, -4.0, 'jitensha');
  // recycling bins in front of the konbini
  b.box(12.4, S + 0.45, -6.0, 0.5, 0.9, 0.45, toon('#3b7bd6'), { collide: 'bin' });
  b.box(11.85, S + 0.45, -6.0, 0.5, 0.9, 0.45, toon('#f2b134'), { collide: 'bin' });
  nm(out, 11.6, S, -6.25, 12.65, S + 0.9, -5.75, 'gomibako');
}

function bicycle(b: Builder, x: number, z: number) {
  const m = toon('#4f9de8'), tire = toon('#2a2a2a');
  for (const dx of [-0.5, 0.5]) {
    const t = new THREE.TorusGeometry(0.3, 0.03, 8, 24);
    t.rotateY(Math.PI / 2);
    t.translate(x, 0.12 + 0.32, z + dx);
    b.geo(t, tire);
  }
  b.box(x, 0.12 + 0.52, z, 0.04, 0.04, 0.95, m, { collide: false, rot: new THREE.Euler(0.15, 0, 0) });
  b.box(x, 0.12 + 0.5, z - 0.1, 0.04, 0.5, 0.04, m, { collide: false, rot: new THREE.Euler(-0.4, 0, 0) });
  b.box(x, 0.12 + 0.8, z - 0.3, 0.1, 0.04, 0.22, tire, { collide: false });
  b.box(x, 0.12 + 0.85, z + 0.45, 0.5, 0.03, 0.03, m, { collide: false });
  b.box(x, 0.12 + 0.82, z + 0.58, 0.3, 0.2, 0.22, toon('#bfc4c8'), { collide: false });
  b.phys.box(x, 0.12 + 0.45, z, 0.15, 0.45, 0.8);
  b.phys.box(x, 0.12 + 0.92, z + 0.58, 0.15, 0.1, 0.11, 'basket');
}

// =============================================================================
function park(b: Builder, phys: Physics, out: TownLayout) {
  const S = SIDEWALK;
  const hedge = toon('#4f9a52');
  // hedges along the sidewalk with two entrances
  const segs: [number, number][] = [[-19, -11.6], [-9, 6.3], [8.9, 19]];
  for (const [a, c] of segs) b.aabb(a, S, 5.7, c, S + 0.7, 6.2, hedge, 'hedge');
  b.aabb(-19.2, S, 5.7, -18.8, S + 1.2, 26, toon('#8a6a50'));
  b.aabb(18.8, S, 5.7, 19.2, S + 1.2, 26, toon('#8a6a50'));
  b.aabb(-19.2, S, 25.6, 19.2, S + 1.2, 26, toon('#8a6a50'));
  // paths
  const pathMat = toon(C.path);
  b.mesh(tiledPlane(2.2, 8, 2), pathMat, new THREE.Vector3(-10.3, S + 0.004, 9.8));
  b.mesh(tiledPlane(2.2, 8, 2), pathMat, new THREE.Vector3(7.6, S + 0.004, 9.8));
  b.mesh(tiledPlane(20, 2.2, 2), pathMat, new THREE.Vector3(-1.4, S + 0.004, 13.4));
  // sign
  b.plane(2.6, 0.7, toon('#ffffff', { map: signTex('ひだまり こうえん', 'HIDAMARI PARK', '#fdf6e6', '#2f5e3a', 900, 240) }), new THREE.Vector3(-12.6, S + 1.2, 5.9));
  b.box(-12.6, S + 0.6, 5.86, 0.08, 1.2, 0.06, toon(C.wood), { collide: true });
  out.signs.push({ x: -12.6, y: 1.0, z: 6.2, word: 'kouen' });
  // benches
  bench(b, -4.5, 9.8, Math.PI);
  bench(b, 5.5, 14.8, Math.PI);
  bench(b, -12, 17, Math.PI / 2);
  nm(out, -5.3, S, 9.55, -3.7, S + 0.98, 10.05, 'benchi');
  nm(out, 4.7, S, 14.55, 6.3, S + 0.98, 15.05, 'benchi');
  nm(out, -12.25, S, 16.2, -11.75, S + 0.98, 17.8, 'benchi');
  nm(out, -19, S - 0.1, 6.2, 19, S + 0.02, 25.6, 'kusa');
  // trees
  tree(b, -15, 11, 1.1, C.leaf, false, out); tree(b, -9, 21, 1.3, C.leaf2, false, out); tree(b, 2, 22, 1.2, C.leaf, false, out);
  tree(b, 13, 19, 1.15, C.leaf2, false, out); tree(b, 15.5, 9.5, 1.0, C.leaf, false, out); tree(b, -1, 15.2, 1.15, C.sakura, true, out);
  tree(b, 10, 8.8, 0.9, C.leaf2, false, out);
  grassTufts(b.group);
  // flower bed
  b.aabb(-9.6, S, 14.6, -6.6, S + 0.25, 16, toon('#9b6b4a'), 'flowerbed');
  nm(out, -9.6, S, 14.6, -6.6, S + 0.45, 16, 'hana');
  for (let i = 0; i < 24; i++) {
    const x = -9.4 + (i % 8) * 0.37, z = 14.8 + Math.floor(i / 8) * 0.45;
    b.sphere(x, S + 0.34, z, 0.07, toon(['#f5b6c9', '#ffd35a', '#f26d6d', '#ffffff'][i % 4]));
    b.cyl(x, S + 0.28, z, 0.01, 0.01, 0.1, toon('#4f8f4a'), { seg: 4, cast: false });
  }
  // sandbox + slide
  b.aabb(8.5, S, 19.5, 11.5, S + 0.22, 22.5, toon(C.wood), 'sandbox');
  b.aabb(8.7, S, 19.7, 11.3, S + 0.18, 22.3, toon('#ecd9a8'), 'sandbox');
  nm(out, 8.5, S, 19.5, 11.5, S + 0.25, 22.5, 'sunaba');
  nm(out, 14.1, S, 13.3, 15.1, S + 1.6, 16.1, 'suberidai');
  b.box(14.6, S + 0.8, 14.6, 0.9, 0.06, 2.4, toon('#f2b134'), { collide: 'slide', rot: new THREE.Euler(0.62, 0, 0) });
  b.aabb(14.15, S, 15.6, 15.05, S + 1.55, 16.1, toon('#e85a4f'), 'slide');
  // fountain, trash can
  b.cyl(2.5, S + 0.45, 7.5, 0.18, 0.22, 0.9, toon('#bfc4c8'), { collide: true });
  b.cyl(-6.6, S + 0.4, 7.2, 0.25, 0.25, 0.8, toon('#4f7b62'), { collide: 'bin' });
  nm(out, -6.85, S, 6.95, -6.35, S + 0.8, 7.45, 'gomibako');
  // kid's ball
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 12), toon('#e8473e'));
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.012, 6, 24), toon('#ffffff'));
  ball.add(stripe);
  place(b.group, ball, 4.5, S + 0.11, 16.5);
  out.ball = phys.prop(ball, 'booru', { ball: 0.11 }, 0.35);
  out.props.push(out.ball);
  // newspaper on the bench + watering can
  const paper = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.02, 0.22), toon('#ecebe5'));
  place(b.group, paper, -3.7, S + 0.52, 9.75);
  out.props.push(phys.prop(paper, 'shinbun', { box: [0.15, 0.01, 0.11] }, 0.2));
  const jor = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.18, 12), toon('#4f9de8'));
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.2, 6), toon('#4f9de8'));
  spout.position.set(0.12, 0.04, 0); spout.rotation.z = -0.9; jor.add(spout);
  place(b.group, jor, -7.0, S + 0.25 + 0.09, 15.3);
  out.props.push(phys.prop(jor, 'jouro', { cyl: [0.09, 0.085] }, 0.5));
  // pigeons
  for (let i = 0; i < 5; i++) {
    const p = pigeon();
    p.position.set(-2 + i * 0.55 + (i % 2) * 0.2, S, 11.4 + (i % 3) * 0.4);
    p.rotation.y = i * 1.3;
    p.userData.home = p.position.clone();
    b.group.add(p);
    out.pigeons.push(p);
  }
}

function bench(b: Builder, x: number, z: number, yaw: number) {
  const wood = toon('#b07a4f'), iron = toon('#4a4d52');
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const at = (lx: number, lz: number) => [x + lx * c + lz * s, z - lx * s + lz * c] as const;
  const [sx, sz] = at(0, 0);
  b.box(sx, 0.12 + 0.46, sz, 1.6, 0.06, 0.45, wood, { collide: 'bench', yaw });
  const [bx, bz] = at(0, -0.22);
  b.box(bx, 0.12 + 0.78, bz, 1.6, 0.36, 0.05, wood, { collide: true, yaw });
  for (const lx of [-0.7, 0.7]) {
    const [lx2, lz2] = at(lx, 0);
    b.box(lx2, 0.12 + 0.23, lz2, 0.06, 0.46, 0.42, iron, { collide: false, yaw });
  }
}

/** Organic foliage: a lumpy, high-poly blob (displaced icosphere). */
function foliage(r: number, seed: number) {
  const g = new THREE.IcosahedronGeometry(r, 4);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = v.clone().normalize();
    const w = Math.sin(n.x * 5.1 + seed) * Math.sin(n.y * 4.3 + seed * 1.7) * Math.sin(n.z * 4.7 + seed * 0.6);
    const w2 = Math.sin(n.x * 11 + seed * 2) * Math.sin(n.z * 9 + seed) * 0.4;
    v.copy(n).multiplyScalar(r * (1 + 0.13 * w + 0.05 * w2));
    v.y *= 0.88;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function tree(b: Builder, x: number, z: number, s: number, leaf: string, sakura = false, out?: TownLayout) {
  // trunk with a couple of branches
  b.cyl(x, 0.12 + 1.1 * s, z, 0.1 * s, 0.17 * s, 2.2 * s, toon(C.trunk), { collide: true, seg: 24 });
  b.cyl(x + 0.25 * s, 0.12 + 2.0 * s, z, 0.04 * s, 0.07 * s, 0.9 * s, toon(C.trunk), { seg: 16, rot: new THREE.Euler(0, 0, -0.7) });
  b.cyl(x - 0.2 * s, 0.12 + 2.1 * s, z + 0.1 * s, 0.035 * s, 0.06 * s, 0.8 * s, toon(C.trunk), { seg: 16, rot: new THREE.Euler(0.3, 0, 0.75) });
  const m = toon(leaf), m2 = toon(new THREE.Color(leaf).multiplyScalar(0.86).getStyle());
  const blobs: [number, number, number, number][] = [[0, 2.65, 0, 1.0], [0.75, 2.35, 0.3, 0.72], [-0.65, 2.45, -0.2, 0.78], [0.2, 3.15, -0.35, 0.68], [-0.3, 2.25, 0.65, 0.62], [0.45, 2.9, 0.55, 0.55]];
  blobs.forEach(([dx, dy, dz, r], i) => {
    const g = foliage(r * s, x * 3.1 + z * 1.7 + i * 2.3);
    g.translate(x + dx * s, 0.12 + dy * s, z + dz * s);
    b.geo(g, i % 2 ? m2 : m);
  });
  if (sakura) for (let i = 0; i < 26; i++) {
    const a = i * 2.4;
    b.sphere(x + Math.cos(a) * (0.6 + (i % 3) * 0.3) * s, 0.13, z + Math.sin(a) * (0.6 + (i % 4) * 0.25) * s, 0.05, toon('#f8c9d6'), 1, 0.12, 1, false);
  }
  if (out) {
    nm(out, x - 1.2 * s, 0.12 + 1.6 * s, z - 1.2 * s, x + 1.2 * s, 0.12 + 3.8 * s, z + 1.2 * s, sakura ? 'sakura' : 'ki');
    nm(out, x - 0.2 * s, 0.12, z - 0.2 * s, x + 0.2 * s, 0.12 + 1.8 * s, z + 0.2 * s, sakura ? 'sakura' : 'ki');
  }
}

function mergeClump(list: THREE.BufferGeometry[]) {
  const geos = list.map((g) => g.toNonIndexed());
  let n = 0;
  for (const g of geos) n += g.getAttribute('position').count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  let o = 0;
  for (const g of geos) {
    pos.set(g.getAttribute('position').array as Float32Array, o * 3);
    nor.set(g.getAttribute('normal').array as Float32Array, o * 3);
    o += g.getAttribute('position').count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}

/** Instanced grass tufts and little flowers scattered over the lawn. */
function grassTufts(group: THREE.Group) {
  // a little clump of three thin blades
  const one = (ang: number, lean: number) => {
    const g = new THREE.ConeGeometry(0.009, 0.075, 4, 1);
    g.translate(0, 0.0375, 0);
    g.rotateZ(lean);
    g.rotateY(ang);
    return g;
  };
  const parts = [one(0, 0.15), one(2.1, -0.2), one(4.2, 0.25)];
  parts[1].translate(0.012, 0, 0.006);
  parts[2].translate(-0.01, 0, -0.008);
  const blade = mergeClump(parts);
  const n = 2600;
  const grass = new THREE.InstancedMesh(blade, toon('#6faf4f'), n);
  const flower = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 10, 8), toon('#ffffff'), 220);
  let s = 11;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const onPath = (x: number, z: number) => (Math.abs(x + 10.3) < 1.3 && z < 14) || (Math.abs(x - 7.6) < 1.3 && z < 14) || (Math.abs(z - 13.4) < 1.3 && x > -11.5 && x < 8.8) || (x > 8.3 && x < 11.7 && z > 19.3 && z < 22.7);
  let i = 0, guard = 0;
  while (i < n && guard++ < n * 4) {
    const x = -18.5 + rnd() * 37, z = 6.5 + rnd() * 18.8;
    if (onPath(x, z)) continue;
    e.set((rnd() - 0.5) * 0.4, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.4);
    const sc = 0.7 + rnd() * 0.8;
    m.compose(new THREE.Vector3(x, SIDEWALK, z), q.setFromEuler(e), new THREE.Vector3(sc, sc * (0.8 + rnd() * 0.8), sc));
    grass.setMatrixAt(i++, m);
  }
  grass.count = i;
  const fc = ['#ffffff', '#ffd35a', '#f5b6c9', '#b9d7ff'];
  for (let j = 0; j < 220; j++) {
    let x = 0, z = 0;
    do { x = -18 + rnd() * 36; z = 7 + rnd() * 18; } while (onPath(x, z));
    m.compose(new THREE.Vector3(x, SIDEWALK + 0.1, z), q.identity(), new THREE.Vector3(1, 0.7, 1));
    flower.setMatrixAt(j, m);
    flower.setColorAt(j, new THREE.Color(fc[j % 4]));
  }
  grass.receiveShadow = true;
  group.add(grass, flower);
}

function pigeon() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8), toon('#8d939c'));
  body.scale.set(0.8, 0.8, 1.25); body.position.y = 0.11; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), toon('#6d7380'));
  head.position.set(0, 0.2, 0.08); g.add(head);
  const neck = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), toon('#5f8a7a'));
  neck.position.set(0, 0.16, 0.06); g.add(neck);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.03, 6), toon('#e8b04a'));
  beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.2, 0.125); g.add(beak);
  for (const s of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 6), toon('#7a808a'));
    wing.scale.set(0.3, 0.6, 1.1); wing.position.set(s * 0.055, 0.12, -0.01); wing.name = 'wing';
    g.add(wing);
  }
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.015, 0.09), toon('#5d636c'));
  tail.position.set(0, 0.1, -0.12); g.add(tail);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  g.userData.state = 'peck';
  return g;
}

// =============================================================================
function street(b: Builder, phys: Physics, out: TownLayout) {
  const S = SIDEWALK;
  const concrete = toon('#c9c8c2'), wire = new THREE.LineBasicMaterial({ color: '#3a3a3a' });
  const poles: THREE.Vector3[] = [];
  for (const x of [-20, -1, 17]) {
    const z = -5.15;
    b.cyl(x, S + 4, z, 0.13, 0.17, 8, concrete, { collide: true, seg: 24 });
    nm(out, x - 0.2, S, z - 0.2, x + 0.2, S + 7.5, z + 0.2, 'denchuu');
    // yellow/black safety stripes at the bottom
    for (let i = 0; i < 6; i++) b.cyl(x, S + 0.9 + i * 0.14, z, 0.175, 0.175, 0.07, toon(i % 2 ? '#2a2a2a' : '#f2c230'), { seg: 12, cast: false });
    b.box(x, S + 7.2, z, 1.6, 0.1, 0.1, concrete, { collide: false });
    b.box(x, S + 6.4, z, 1.2, 0.08, 0.08, concrete, { collide: false });
    b.cyl(x + 0.35, S + 5.6, z + 0.25, 0.22, 0.22, 0.6, toon('#9aa0a3'), { seg: 12 });
    poles.push(new THREE.Vector3(x, S + 7.15, z));
  }
  // sagging wires between poles and off toward the edges
  const wires = new THREE.Group();
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i < poles.length - 1; i++) {
      const a = poles[i].clone().add(new THREE.Vector3(0, -k * 0.25, (k - 1.5) * 0.35));
      const c = poles[i + 1].clone().add(new THREE.Vector3(0, -k * 0.25, (k - 1.5) * 0.35));
      const pts: THREE.Vector3[] = [];
      for (let t = 0; t <= 20; t++) {
        const p = a.clone().lerp(c, t / 20);
        p.y -= Math.sin((t / 20) * Math.PI) * 0.6;
        pts.push(p);
      }
      wires.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wire));
    }
  }
  b.group.add(wires);
  // street lights: bulb, a soft pool of light on the ground, and real light for the two near the shops
  const bulb = new THREE.MeshBasicMaterial({ color: '#fff2c4' });
  out.glow.push({ mat: bulb, color: new THREE.Color('#fff2c4'), k: 1 });
  const poolTex = canvasTex(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,214,140,1)'); g.addColorStop(0.5, 'rgba(255,200,120,0.45)'); g.addColorStop(1, 'rgba(255,190,110,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
  const lampsAt: [number, number, boolean][] = [[-14, 5.1, true], [4, 5.1, true], [15, 5.1, false], [-8, -5.1, false], [11, -5.1, false]];
  for (const [x, z, real] of lampsAt) {
    const sg = z > 0 ? -1 : 1;
    b.cyl(x, S + 2.4, z, 0.05, 0.07, 4.8, toon('#5a5f64'), { collide: true, seg: 16 });
    b.box(x, S + 4.8, z + sg * 0.3, 0.2, 0.08, 0.7, toon('#5a5f64'), { collide: false });
    b.box(x, S + 4.74, z + sg * 0.55, 0.16, 0.04, 0.3, bulb, { collide: false, cast: false, sharp: true });
    const pool = new THREE.Mesh(new THREE.CircleGeometry(2.6, 40), new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(x, (Math.abs(z) > 3 ? S : 0) + 0.012, z + sg * 1.4);
    pool.renderOrder = 3;
    b.group.add(pool);
    out.pools.push(pool);
    nm(out, x - 0.15, S, z - 0.15, x + 0.15, S + 4.9, z + 0.15, 'gaitou');
    if (real) {
      const pl = new THREE.PointLight('#ffd89a', 0, 9, 1.5);
      pl.position.set(x, S + 4.5, z + sg * 0.6);
      b.group.add(pl);
      out.points.push({ light: pl, max: 10 });
    }
  }
  // manhole
  b.cyl(2, 0.004, 1.5, 0.35, 0.35, 0.008, toon('#5c6066'), { seg: 20, cast: false });
  // station direction sign
  b.plane(1.3, 0.45, toon('#ffffff', { map: signTex('えき →', 'STATION', '#2f5aa8', '#ffffff', 512, 180) }), new THREE.Vector3(19.5, S + 2.3, -5.0));
  b.cyl(19.5, S + 1.1, -5.05, 0.04, 0.04, 2.2, toon('#8a8f94'), { collide: true, seg: 12 });
  nm(out, 18.85, S + 2.05, -5.05, 20.15, S + 2.55, -4.95, 'kanban');
  out.signs.push({ x: 19.5, y: 1.6, z: -4.8, word: 'eki' });
  // street boundary: barriers at both ends
  for (const x of [-22.5, 22.5]) {
    phys.box(x, 1.5, 0, 0.3, 1.5, 6);
    for (let i = 0; i < 6; i++) b.box(x, S + 0.45, -5 + i * 2, 0.15, 0.9, 1.6, toon(i % 2 ? '#f2b134' : '#ffffff'), { collide: false });
  }
}

function surroundings(b: Builder, phys: Physics, out: TownLayout) {
  const S = SIDEWALK;
  const cols = ['#f2e3d0', '#e7efe9', '#f5d9c8', '#e8e0ef', '#f4ead2', '#dde8f0'];
  const roofs = [C.roof, C.roof2, '#6f8f6a', '#8a7a6a'];
  const winMat = withCutout(new THREE.MeshToonMaterial({ color: '#a9cfe3', gradientMap: envRamp() }));
  out.glow.push({ mat: winMat, color: new THREE.Color('#ffc978'), k: 0.85 });
  let k = 0;
  const house = (x: number, z: number, w: number, d: number, h: number) => {
    const col = toon(cols[k % cols.length]);
    b.aabb(x - w / 2, S, z - d / 2, x + w / 2, S + h, z + d / 2, col);
    nm(out, x - w / 2, S, z - d / 2, x + w / 2, S + h + 0.3, z + d / 2, h > 6.5 ? 'biru' : 'ie');
    b.aabb(x - w / 2 - 0.2, S + h, z - d / 2 - 0.2, x + w / 2 + 0.2, S + h + 0.3, z + d / 2 + 0.2, toon(roofs[k % roofs.length]), false);
    for (let fy = 1; fy < h - 0.5; fy += 2.6) for (let fx = -w / 2 + 1; fx < w / 2 - 0.6; fx += 1.8) {
      b.box(x + fx, S + fy + 0.6, z + d / 2 + 0.02, 0.9, 0.9, 0.04, winMat, { collide: false, cast: false });
      b.box(x + fx, S + fy + 0.6, z - d / 2 - 0.02, 0.9, 0.9, 0.04, winMat, { collide: false, cast: false });
    }
    k++;
  };
  // west & east of the shops (north side), behind barriers
  house(-19, -9.8, 7, 8, 5.4); house(18, -9.8, 9, 8, 6.2); house(-27, -9, 8, 7, 4.8); house(27, -9, 8, 7, 5);
  // across the park and beyond the fences
  house(-14, 30, 9, 7, 6); house(-3, 31, 8, 7, 5.2); house(9, 30, 10, 7, 7.5); house(21, 30, 8, 7, 5);
  house(-26, 12, 7, 10, 5); house(26, 13, 7, 10, 5.5); house(-26, 2, 7, 6, 4.5); house(26, 2, 7, 6, 4.8);
  // behind the shops
  house(-10, -20, 11, 8, 7); house(7.5, -20, 12, 8, 9); house(-1, -27, 10, 8, 12);
  // a tall tower in the distance, like a city on the horizon
  b.aabb(-6, 0, -45, 2, 26, -38, toon('#cfe0ec'), false);
  nm(out, -6, 0, -45, 2, 26, -38, 'biru');
  for (let y = 2; y < 25; y += 1.5) b.box(-2, y, -37.98, 7.2, 0.5, 0.05, toon('#9dc3dd'), { collide: false, cast: false });
  b.aabb(10, 0, -50, 18, 18, -42, toon('#e2e8ee'), false);
  phys.box(0, 2, -14.6, 30, 2, 0.3); // keep the cat out of the back lots
}
