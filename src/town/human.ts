import * as THREE from 'three';
import { cachedMeshKey } from '../cat/catRig';
import { meshField, primInfluence } from '../cat/mesher';
import { ellipsoid, Prim, roundCone, V3 } from '../cat/sdf';

// A smooth, sculpted townsperson: soft primitives blended into one surface,
// meshed once, skinned to a skeleton. Units: metres for a 1.65 m adult, +Z forward.

export interface HumanBone { name: string; parent: string | null; joint: V3 }

export const HUMAN_BONES: HumanBone[] = [];
const B = (name: string, parent: string | null, joint: V3) => HUMAN_BONES.push({ name, parent, joint });
B('root', null, [0, 0, 0]);
B('hips', 'root', [0, 0.93, 0]);
B('spine', 'hips', [0, 1.06, 0]);
B('chest', 'spine', [0, 1.24, 0]);
B('neck', 'chest', [0, 1.43, 0]);
B('head', 'neck', [0, 1.52, 0.005]);
const ARM = { sh: [0.16, 1.385, 0] as V3, el: [0.2, 1.12, -0.012] as V3, wr: [0.214, 0.885, 0.018] as V3 };
const LEG = { hip: [0.088, 0.9, 0] as V3, knee: [0.095, 0.49, 0.015] as V3, ankle: [0.095, 0.088, -0.006] as V3 };
for (const s of [1, -1]) {
  const S = s > 0 ? 'L' : 'R';
  const m = (v: V3): V3 => [v[0] * s, v[1], v[2]];
  B('upperArm' + S, 'chest', m(ARM.sh));
  B('forearm' + S, 'upperArm' + S, m(ARM.el));
  B('hand' + S, 'forearm' + S, m(ARM.wr));
  B('thigh' + S, 'hips', m(LEG.hip));
  B('shin' + S, 'thigh' + S, m(LEG.knee));
  B('foot' + S, 'shin' + S, m(LEG.ankle));
}

export type HumanRegion = 'skin' | 'top' | 'sleeve' | 'forearm' | 'bottom' | 'shin' | 'shoe';
const REG: HumanRegion[] = ['skin', 'top', 'sleeve', 'forearm', 'bottom', 'shin', 'shoe'];

function prims(): Prim[] {
  const P: Prim[] = [];
  P.push(ellipsoid('pelvis', 'hips', 'bottom', 0, [0, 0.925, 0], [0.152, 0.12, 0.108]));
  P.push(ellipsoid('seat', 'hips', 'bottom', 0.05, [0, 0.89, -0.045], [0.145, 0.1, 0.09]));
  P.push(ellipsoid('waist', 'spine', 'top', 0.07, [0, 1.07, 0.006], [0.132, 0.12, 0.094]));
  P.push(ellipsoid('chest', 'chest', 'top', 0.07, [0, 1.25, 0.002], [0.163, 0.15, 0.104]));
  P.push(roundCone('yoke', 'chest', 'top', 0.05, [-0.145, 1.365, -0.005], [0.145, 1.365, -0.005], 0.055, 0.055));
  P.push(roundCone('neck', 'neck', 'skin', 0.04, [0, 1.38, -0.006], [0, 1.535, 0.006], 0.052, 0.046));
  P.push(ellipsoid('skull', 'head', 'skin', 0.03, [0, 1.655, 0], [0.112, 0.128, 0.118]));
  P.push(ellipsoid('jaw', 'head', 'skin', 0.045, [0, 1.6, 0.035], [0.084, 0.07, 0.084]));
  for (const s of [1, -1]) P.push(ellipsoid('cheek' + s, 'head', 'skin', 0.03, [0.045 * s, 1.598, 0.07], [0.05, 0.04, 0.05]));
  P.push(ellipsoid('nose', 'head', 'skin', 0.012, [0, 1.632, 0.116], [0.016, 0.024, 0.02]));
  for (const s of [1, -1]) P.push(ellipsoid('ear' + s, 'head', 'skin', 0.01, [0.112 * s, 1.635, -0.006], [0.018, 0.035, 0.026]));
  for (const s of [1, -1]) {
    const S = s > 0 ? 'L' : 'R';
    const m = (v: V3): V3 => [v[0] * s, v[1], v[2]];
    P.push(roundCone('upperArm' + S, 'upperArm' + S, 'sleeve', 0.045, m(ARM.sh), m(ARM.el), 0.052, 0.042));
    P.push(roundCone('forearm' + S, 'forearm' + S, 'forearm', 0.025, m(ARM.el), m(ARM.wr), 0.04, 0.031));
    P.push(ellipsoid('hand' + S, 'hand' + S, 'skin', 0.02, m([0.219, 0.82, 0.024]), [0.019, 0.06, 0.036]));
    P.push(roundCone('thumb' + S, 'hand' + S, 'skin', 0.008, m([0.214, 0.86, 0.045]), m([0.208, 0.81, 0.062]), 0.012, 0.01));
    P.push(roundCone('thigh' + S, 'thigh' + S, 'bottom', 0.05, m(LEG.hip), m(LEG.knee), 0.085, 0.058));
    P.push(roundCone('shin' + S, 'shin' + S, 'shin', 0.03, m(LEG.knee), m(LEG.ankle), 0.055, 0.038));
    P.push(ellipsoid('calf' + S, 'shin' + S, 'shin', 0.04, m([0.095, 0.33, -0.022]), [0.05, 0.11, 0.05]));
    P.push(ellipsoid('foot' + S, 'foot' + S, 'shoe', 0.03, m([0.095, 0.046, 0.045]), [0.048, 0.046, 0.115]));
  }
  return P;
}

export interface HumanMesh {
  positions: THREE.BufferAttribute;
  normals: THREE.BufferAttribute;
  index: THREE.BufferAttribute;
  skinIndex: THREE.BufferAttribute;
  skinWeight: THREE.BufferAttribute;
  region: Uint8Array; // index into REG
  front: Float32Array; // normal z (for aprons)
  pos: Float32Array;
}

let cache: Promise<HumanMesh> | null = null;
/** Build (once) the shared human mesh. */
export function humanMesh(): Promise<HumanMesh> {
  if (cache) return cache;
  cache = (async () => {
    const P = prims();
    const raw = await cachedMeshKey('human-v1-0.0105', () => meshField(P, 0.0105));
    const N = raw.vertexCount, nb = HUMAN_BONES.length;
    const boneAcc = new Float32Array(N * nb), regAcc = new Float32Array(N * REG.length);
    const pb = P.map((p) => HUMAN_BONES.findIndex((b) => b.name === p.bone));
    const pr = P.map((p) => REG.indexOf(p.region as HumanRegion));
    primInfluence(P, raw.positions, 0.045, (v, p, w) => {
      boneAcc[v * nb + pb[p]] += w;
      regAcc[v * REG.length + pr[p]] += w;
    });
    const si = new Uint16Array(N * 4), sw = new Float32Array(N * 4), region = new Uint8Array(N);
    const order = HUMAN_BONES.map((_, i) => i);
    for (let v = 0; v < N; v++) {
      order.sort((a, b) => boneAcc[v * nb + b] - boneAcc[v * nb + a]);
      let s = 0;
      for (let j = 0; j < 4; j++) s += boneAcc[v * nb + order[j]];
      for (let j = 0; j < 4; j++) { si[v * 4 + j] = order[j]; sw[v * 4 + j] = s > 0 ? boneAcc[v * nb + order[j]] / s : j === 0 ? 1 : 0; }
      let best = 0, bi = 0;
      for (let r = 0; r < REG.length; r++) if (regAcc[v * REG.length + r] > best) { best = regAcc[v * REG.length + r]; bi = r; }
      region[v] = bi;
    }
    const front = new Float32Array(N);
    for (let v = 0; v < N; v++) front[v] = raw.normals[v * 3 + 2];
    return {
      positions: new THREE.BufferAttribute(raw.positions, 3),
      normals: new THREE.BufferAttribute(raw.normals, 3),
      index: new THREE.BufferAttribute(raw.indices, 1),
      skinIndex: new THREE.Uint16BufferAttribute(si, 4),
      skinWeight: new THREE.Float32BufferAttribute(sw, 4),
      region, front, pos: raw.positions,
    };
  })();
  return cache;
}

export interface Outfit {
  skin: string; top: string; bottom: string; shoes: string;
  longSleeves?: boolean; skirt?: boolean; apron?: string; stripes?: string;
}

/** Per-person vertex colours for the shared mesh. */
export function outfitColors(m: HumanMesh, o: Outfit) {
  const N = m.region.length;
  const out = new Float32Array(N * 3);
  const c = (h: string) => new THREE.Color(h);
  const skin = c(o.skin), top = c(o.top), bottom = c(o.bottom), shoes = c(o.shoes);
  const apron = o.apron ? c(o.apron) : null, stripes = o.stripes ? c(o.stripes) : null;
  const lips = skin.clone().lerp(c('#c96f6f'), 0.25);
  for (let v = 0; v < N; v++) {
    const x = m.pos[v * 3], y = m.pos[v * 3 + 1], z = m.pos[v * 3 + 2];
    let col: THREE.Color;
    switch (REG[m.region[v]]) {
      case 'skin': col = skin; break;
      case 'top': col = top; break;
      case 'sleeve': col = top; break;
      case 'forearm': col = o.longSleeves ? top : skin; break;
      case 'bottom': col = o.skirt && y < 0.86 ? skin : bottom; break;
      case 'shin': col = o.skirt ? skin : bottom; break;
      case 'shoe': col = shoes; break;
      default: col = skin;
    }
    if (stripes && REG[m.region[v]] === 'top' && (Math.abs(y - 1.16) < 0.012 || Math.abs(y - 1.2) < 0.012)) col = stripes;
    if (apron && m.front[v] > 0.2 && Math.abs(x) < 0.14 && y > 0.62 && y < 1.36 && z > 0) col = apron;
    // a hint of colour on the lips area
    if (REG[m.region[v]] === 'skin' && y > 1.565 && y < 1.585 && z > 0.1 && Math.abs(x) < 0.025) col = lips;
    out[v * 3] = col.r; out[v * 3 + 1] = col.g; out[v * 3 + 2] = col.b;
  }
  return new THREE.BufferAttribute(out, 3);
}
