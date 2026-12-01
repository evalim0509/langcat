// The base cat: a skeleton of joints and the soft primitives that wrap it.
// Units: the cat is about 1.0 tall to the ear tips, facing +Z, standing on y = 0.
// +X is the cat's left side.

import { ear, ellipsoid, Prim, roundCone, sphere, V3, vadd, vlerp, vnorm, vscale } from './sdf';

export interface BoneDef {
  name: string;
  parent: string | null;
  joint: V3;
}

export const REGIONS = [
  'head', 'cheeks', 'muzzle', 'ears', 'earInner', 'neck', 'chest', 'belly', 'back',
  'haunches', 'frontLegs', 'backLegs', 'paws', 'tail',
] as const;
export type Region = (typeof REGIONS)[number];

export const TAIL_SEGMENTS = 8;

const bones: BoneDef[] = [];
const prims: Prim[] = [];
const subs: Prim[] = [];

function bone(name: string, parent: string | null, joint: V3) {
  bones.push({ name, parent, joint });
}

// ---- spine ----------------------------------------------------------------
const PELVIS: V3 = [0, 0.5, -0.25];
const SPINE: V3 = [0, 0.505, -0.02];
const CHEST: V3 = [0, 0.515, 0.19];
const NECK: V3 = [0, 0.585, 0.3];
const HEAD: V3 = [0, 0.735, 0.415];

bone('root', null, [0, 0, 0]);
bone('pelvis', 'root', PELVIS);
bone('spine', 'pelvis', SPINE);
bone('chest', 'spine', CHEST);
bone('neck', 'chest', NECK);
bone('head', 'neck', HEAD);

// torso
prims.push(ellipsoid('ribcage', 'chest', 'chest', 0, [0, 0.52, 0.15], [0.132, 0.158, 0.2]));
prims.push(ellipsoid('breast', 'chest', 'chest', 0.07, [0, 0.47, 0.262], [0.108, 0.125, 0.095]));
prims.push(ellipsoid('belly', 'spine', 'belly', 0.09, [0, 0.488, -0.04], [0.124, 0.138, 0.2]));
prims.push(ellipsoid('rump', 'pelvis', 'back', 0.09, [0, 0.512, -0.258], [0.126, 0.138, 0.14]));

// neck & head
prims.push(roundCone('neck', 'neck', 'neck', 0.07, [0, 0.555, 0.265], [0, 0.7, 0.4], 0.106, 0.09));
prims.push(ellipsoid('cranium', 'head', 'head', 0.06, [0, 0.82, 0.455], [0.142, 0.128, 0.128]));
for (const s of [1, -1]) {
  prims.push(ellipsoid('cheek' + s, 'head', 'cheeks', 0.045, [0.074 * s, 0.768, 0.515], [0.084, 0.068, 0.074]));
}
prims.push(ellipsoid('muzzle', 'head', 'muzzle', 0.035, [0, 0.764, 0.562], [0.066, 0.052, 0.058]));
prims.push(ellipsoid('bridge', 'head', 'muzzle', 0.045, [0, 0.8, 0.555], [0.042, 0.038, 0.062]));
for (const s of [1, -1]) {
  prims.push(sphere('pad' + s, 'head', 'muzzle', 0.02, [0.026 * s, 0.752, 0.597], 0.03));
}
prims.push(ellipsoid('chin', 'head', 'muzzle', 0.028, [0, 0.721, 0.562], [0.034, 0.024, 0.034]));

// eyes (sockets are subtractions; the eyeballs are separate meshes)
export const EYE_CENTER: V3 = [0.062, 0.814, 0.549];
export const EYE_RADIUS = 0.043;
for (const s of [1, -1]) {
  subs.push(sphere('socket' + s, 'head', 'head', 0.014, [EYE_CENTER[0] * s, EYE_CENTER[1], EYE_CENTER[2]], EYE_RADIUS + 0.004, true));
}

// ears
export const EAR_BASE: V3 = [0.083, 0.915, 0.43];
export const EAR_TIP: V3 = [0.134, 1.045, 0.42];
for (const s of [1, -1]) {
  const side = s > 0 ? 'L' : 'R';
  const base: V3 = [EAR_BASE[0] * s, EAR_BASE[1], EAR_BASE[2]];
  const tip: V3 = [EAR_TIP[0] * s, EAR_TIP[1], EAR_TIP[2]];
  const front = vnorm([0.32 * s, 0.12, 1]);
  bone('ear' + side, 'head', base);
  prims.push(ear('ear' + side, 'ear' + side, 'ears', 0.03, tip, base, front, 0.066, 0.006, 0.02, 0.008, 2.2, 0.05));
  // inner ear cavity
  const down = vnorm([base[0] - tip[0], base[1] - tip[1], base[2] - tip[2]]);
  const ctip = vadd(vadd(tip, vscale(down, 0.032)), vscale(front, 0.019));
  const cbase = vadd(vadd(base, vscale(down, 0.01)), vscale(front, 0.019));
  subs.push(ear('earIn' + side, 'ear' + side, 'earInner', 0.012, ctip, cbase, front, 0.045, 0.004, 0.011, 0.006, 2.2, 0.02, true));
}

// ---- front legs -----------------------------------------------------------
export const FRONT = {
  shoulder: [0.08, 0.46, 0.215] as V3,
  elbow: [0.084, 0.28, 0.185] as V3,
  wrist: [0.08, 0.075, 0.215] as V3,
  paw: [0.08, 0.029, 0.25] as V3,
};
export const BACK = {
  hip: [0.082, 0.47, -0.255] as V3,
  knee: [0.088, 0.3, -0.165] as V3,
  hock: [0.084, 0.12, -0.325] as V3,
  paw: [0.084, 0.029, -0.285] as V3,
};

function toes(prefix: string, b: string, paw: V3, s: number) {
  const offs: [number, number][] = [[-0.028, 0.028], [-0.0095, 0.039], [0.0095, 0.039], [0.028, 0.028]];
  for (let i = 0; i < 4; i++) {
    prims.push(sphere(prefix + 'toe' + i, b, 'paws', 0.012, [paw[0] + offs[i][0] * s, 0.027, paw[2] + offs[i][1]], 0.019));
  }
}

for (const s of [1, -1]) {
  const side = s > 0 ? 'L' : 'R';
  const m = (v: V3): V3 => [v[0] * s, v[1], v[2]];
  const sh = m(FRONT.shoulder), el = m(FRONT.elbow), wr = m(FRONT.wrist), pw = m(FRONT.paw);
  bone('frontUpper' + side, 'chest', sh);
  bone('frontLower' + side, 'frontUpper' + side, el);
  bone('frontPaw' + side, 'frontLower' + side, wr);
  prims.push(ellipsoid('scapula' + side, 'frontUpper' + side, 'frontLegs', 0.05, [0.078 * s, 0.515, 0.215], [0.062, 0.108, 0.078], [0.15 * s, 1, -0.25]));
  prims.push(roundCone('upperArm' + side, 'frontUpper' + side, 'frontLegs', 0.05, sh, el, 0.062, 0.044));
  prims.push(roundCone('forearm' + side, 'frontLower' + side, 'frontLegs', 0.03, el, wr, 0.041, 0.031));
  prims.push(ellipsoid('fpaw' + side, 'frontPaw' + side, 'paws', 0.03, pw, [0.043, 0.029, 0.051]));
  toes('f' + side, 'frontPaw' + side, pw, s);
}

// ---- back legs ------------------------------------------------------------
for (const s of [1, -1]) {
  const side = s > 0 ? 'L' : 'R';
  const m = (v: V3): V3 => [v[0] * s, v[1], v[2]];
  const hp = m(BACK.hip), kn = m(BACK.knee), hk = m(BACK.hock), pw = m(BACK.paw);
  bone('backThigh' + side, 'pelvis', hp);
  bone('backShin' + side, 'backThigh' + side, kn);
  bone('backFoot' + side, 'backShin' + side, hk);
  prims.push(ellipsoid('haunch' + side, 'backThigh' + side, 'haunches', 0.065, [0.078 * s, 0.43, -0.235], [0.076, 0.128, 0.11], [0, 1, 0.45]));
  prims.push(roundCone('thigh' + side, 'backThigh' + side, 'backLegs', 0.04, hp, kn, 0.072, 0.048));
  prims.push(roundCone('shin' + side, 'backShin' + side, 'backLegs', 0.03, kn, hk, 0.044, 0.029));
  prims.push(roundCone('meta' + side, 'backFoot' + side, 'backLegs', 0.02, hk, [pw[0], 0.04, pw[2] - 0.012], 0.029, 0.029));
  prims.push(ellipsoid('bpaw' + side, 'backFoot' + side, 'paws', 0.025, pw, [0.041, 0.028, 0.05]));
  toes('b' + side, 'backFoot' + side, pw, s);
}

// ---- tail -----------------------------------------------------------------
export const TAIL_BASE: V3 = [0, 0.525, -0.37];
export const TAIL_DIR: V3 = vnorm([0, -0.3, -1]);
export const TAIL_LENGTH = 0.8;
const tailJoints: V3[] = [];
for (let i = 0; i <= TAIL_SEGMENTS; i++) tailJoints.push(vadd(TAIL_BASE, vscale(TAIL_DIR, (TAIL_LENGTH * i) / TAIL_SEGMENTS)));
for (let i = 0; i < TAIL_SEGMENTS; i++) {
  bone('tail' + i, i === 0 ? 'pelvis' : 'tail' + (i - 1), tailJoints[i]);
  const t0 = i / TAIL_SEGMENTS, t1 = (i + 1) / TAIL_SEGMENTS;
  const rad = (t: number) => 0.041 - 0.011 * t;
  prims.push(roundCone('tail' + i, 'tail' + i, 'tail', i === 0 ? 0.055 : 0.01, tailJoints[i], tailJoints[i + 1], rad(t0), rad(t1)));
}
export const TAIL_JOINTS = tailJoints;

export const BONES: BoneDef[] = bones;
export const PRIMS: Prim[] = [...prims, ...subs];

// nose & whisker anchors (rest space, refined onto the surface at build time)
export const NOSE_POINT: V3 = [0, 0.787, 0.64];
export const MOUTH_POINT: V3 = [0, 0.738, 0.625];
export const WHISKER_ROOT: V3 = [0.036, 0.756, 0.622];
export const BROW_ROOT: V3 = [0.062, 0.865, 0.56];

export const boneIndex = (name: string) => BONES.findIndex((b) => b.name === name);
export { vlerp };
