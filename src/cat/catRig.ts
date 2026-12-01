import * as THREE from 'three';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast, MeshBVH } from 'three-mesh-bvh';
import {
  BONES, PRIMS, REGIONS, EYE_CENTER, EYE_RADIUS, EAR_BASE, EAR_TIP, TAIL_BASE, TAIL_DIR, TAIL_LENGTH,
  TAIL_SEGMENTS, FRONT, BACK, NOSE_POINT, MOUTH_POINT, WHISKER_ROOT, BROW_ROOT,
} from './anatomy';
import { meshField, primInfluence, RawMesh } from './mesher';
import { makeFurMaterial, makeOutlineMaterial, makeSharedUniforms, SharedUniforms } from './materials';
import { CatParams, defaultParams, num, col } from './params';
import { CatParts } from './parts';
import { V3, vnorm, vsub } from './sdf';

(THREE.BufferGeometry.prototype as any).computeBoundsTree = computeBoundsTree;
(THREE.BufferGeometry.prototype as any).disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

export const CELL = 0.0085;
export const R = REGIONS.length;
export const regionIndex = (name: string) => REGIONS.indexOf(name as any);

export interface Layers {
  color: Float32Array; // rgb per vertex (linear)
  pattern: Float32Array; // tabby mask
  fur: Float32Array; // fur length multiplier
  comb: Float32Array; // comb direction xyz
  sculpt: Float32Array; // displacement along normal
}

interface Morph { idx: Uint32Array; d: Float32Array }

export interface EffParams {
  size: number; head: number; ear: number; earPoint: number; earTilt: number; eye: number; muzzle: number;
  legF: number; legB: number; bodyLength: number; neckLength: number; tail: number; tailThick: number;
  belly: number; chest: number; haunches: number; legThick: number; paw: number; cheeks: number; neckThick: number;
  eyeSpacing: number; eyeHeight: number;
}

export function effective(p: CatParams): EffParams {
  const k = 1 - num(p, 'age');
  return {
    size: num(p, 'size') * (1 - 0.3 * k),
    head: num(p, 'headSize') * (1 + 0.3 * k),
    ear: num(p, 'earSize') * (1 + 0.1 * k),
    earPoint: num(p, 'earPoint'),
    earTilt: num(p, 'earTilt'),
    eye: num(p, 'eyeSize') * (1 + 0.24 * k),
    muzzle: num(p, 'muzzle') - 0.55 * k,
    legF: num(p, 'frontLegLength') - 0.5 * k,
    legB: num(p, 'backLegLength') - 0.5 * k,
    bodyLength: num(p, 'bodyLength') - 0.45 * k,
    neckLength: num(p, 'neckLength') - 0.4 * k,
    tail: num(p, 'tailLength') * (1 - 0.22 * k),
    tailThick: num(p, 'tailThick') * (1 + 0.12 * k),
    belly: num(p, 'belly') + 0.35 * k,
    chest: num(p, 'chest'),
    haunches: num(p, 'haunches'),
    legThick: num(p, 'legThick') * (1 + 0.06 * k),
    paw: num(p, 'pawSize') * (1 + 0.14 * k),
    cheeks: num(p, 'cheeks') + 0.35 * k,
    neckThick: num(p, 'neckThick'),
    eyeSpacing: num(p, 'eyeSpacing'),
    eyeHeight: num(p, 'eyeHeight'),
  };
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class CatRig {
  root = new THREE.Group();
  geometry = new THREE.BufferGeometry();
  vcount = 0;
  P0!: Float32Array;
  N0!: Float32Array;
  regionW!: Float32Array;
  regionId!: Uint8Array;
  layers!: Layers;
  bones: THREE.Bone[] = [];
  boneByName: Record<string, THREE.Bone> = {};
  skeleton!: THREE.Skeleton;
  base!: THREE.SkinnedMesh;
  outline!: THREE.SkinnedMesh;
  shells: THREE.SkinnedMesh[] = [];
  shellGroup = new THREE.Group();
  shared: SharedUniforms = makeSharedUniforms();
  parts!: CatParts;
  params: CatParams = defaultParams();
  eff: EffParams = effective(defaultParams());
  /** proxy used for ray picking in the bind pose */
  pickMesh!: THREE.Mesh;
  jointsNow: THREE.Vector3[] = [];
  G: THREE.Matrix4[] = [];
  headScale = 1;

  private skinIdx!: Uint16Array;
  private skinW!: Float32Array;
  private morphs: Record<string, Morph> = {};
  private work!: Float32Array;
  private anchors: Record<string, number> = {};
  eyeSocketW!: Float32Array;
  private bvhDirty = true;

  static async build(shellCount: number, onProgress?: (p: number, label: string) => void): Promise<CatRig> {
    const rig = new CatRig();
    onProgress?.(0.02, 'Sculpting the kitten');
    await tick();
    const mesh = await cachedMesh(() => meshField(PRIMS, CELL));
    onProgress?.(0.55, 'Growing whiskers');
    await tick();
    rig.init(mesh, shellCount);
    onProgress?.(1, 'Ready');
    return rig;
  }

  private init(m: RawMesh, shellCount: number) {
    const N = (this.vcount = m.vertexCount);
    this.P0 = m.positions;
    this.N0 = m.normals;
    this.work = new Float32Array(N * 3);

    // --- skin + region weights -----------------------------------------
    const nb = BONES.length;
    const boneAcc = new Float32Array(N * nb);
    const regAcc = new Float32Array(N * R);
    const primBone = PRIMS.map((p) => BONES.findIndex((b) => b.name === p.bone));
    const primReg = PRIMS.map((p) => regionIndex(p.region));
    const subNear = new Int16Array(N).fill(-1);
    primInfluence(PRIMS, this.P0, 0.05, (v, p, w) => {
      boneAcc[v * nb + primBone[p]] += w;
      regAcc[v * R + primReg[p]] += w;
      if (PRIMS[p].sub && w > 0.88) subNear[v] = primReg[p];
    });
    this.skinIdx = new Uint16Array(N * 4);
    this.skinW = new Float32Array(N * 4);
    const order = new Array(nb).fill(0).map((_, i) => i);
    for (let v = 0; v < N; v++) {
      order.sort((a, b) => boneAcc[v * nb + b] - boneAcc[v * nb + a]);
      let s = 0;
      for (let j = 0; j < 4; j++) s += boneAcc[v * nb + order[j]];
      for (let j = 0; j < 4; j++) {
        this.skinIdx[v * 4 + j] = order[j];
        this.skinW[v * 4 + j] = s > 0 ? boneAcc[v * nb + order[j]] / s : j === 0 ? 1 : 0;
      }
    }
    this.regionW = new Float32Array(N * R);
    this.regionId = new Uint8Array(N);
    for (let v = 0; v < N; v++) {
      let s = 0, best = 0, bi = 0;
      for (let r = 0; r < R; r++) {
        const w = regAcc[v * R + r];
        s += w;
        if (w > best) { best = w; bi = r; }
      }
      for (let r = 0; r < R; r++) this.regionW[v * R + r] = s > 0 ? regAcc[v * R + r] / s : 0;
      this.regionId[v] = subNear[v] >= 0 ? subNear[v] : bi;
    }

    // --- static attributes ------------------------------------------------
    const g = this.geometry;
    g.setIndex(new THREE.BufferAttribute(m.indices, 1));
    g.setAttribute('position', new THREE.BufferAttribute(this.P0.slice(), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.N0.slice(), 3));
    g.setAttribute('aRest', new THREE.BufferAttribute(this.P0, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.skinIdx, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.skinW, 4));
    const regionF = new Float32Array(N);
    for (let v = 0; v < N; v++) regionF[v] = this.regionId[v];
    g.setAttribute('aRegion', new THREE.BufferAttribute(regionF, 1));
    const breath = new Float32Array(N);
    const stripe = new Float32Array(N * 2);
    this.computeStatic(breath, stripe);
    g.setAttribute('aBreath', new THREE.BufferAttribute(breath, 1));
    g.setAttribute('aStripe', new THREE.BufferAttribute(stripe, 2));

    // --- editable layers --------------------------------------------------
    this.layers = {
      color: new Float32Array(N * 3).fill(0.9),
      pattern: new Float32Array(N),
      fur: new Float32Array(N).fill(1),
      comb: new Float32Array(N * 3),
      sculpt: new Float32Array(N),
    };
    g.setAttribute('color', new THREE.BufferAttribute(this.layers.color, 3));
    g.setAttribute('aPattern', new THREE.BufferAttribute(this.layers.pattern, 1));
    g.setAttribute('aFur', new THREE.BufferAttribute(this.layers.fur, 1));
    g.setAttribute('aComb', new THREE.BufferAttribute(this.layers.comb, 3));
    for (const name of ['position', 'normal', 'color', 'aPattern', 'aFur', 'aComb']) {
      (g.getAttribute(name) as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    }

    this.buildMorphs();
    this.findAnchors();

    // --- skeleton -----------------------------------------------------------
    for (const b of BONES) {
      const bone = new THREE.Bone();
      bone.name = b.name;
      this.bones.push(bone);
      this.boneByName[b.name] = bone;
    }
    BONES.forEach((b, i) => {
      if (b.parent) this.boneByName[b.parent].add(this.bones[i]);
      else this.root.add(this.bones[i]);
    });
    this.skeleton = new THREE.Skeleton(this.bones);

    // --- meshes ---------------------------------------------------------------
    this.base = new THREE.SkinnedMesh(g, makeFurMaterial(this.shared));
    this.base.castShadow = true;
    this.base.frustumCulled = false;
    this.base.renderOrder = 0;
    this.root.add(this.base);

    this.outline = new THREE.SkinnedMesh(g, makeOutlineMaterial(this.shared));
    this.outline.frustumCulled = false;
    this.root.add(this.outline);

    this.root.add(this.shellGroup);
    this.setShellCount(shellCount);

    this.pickMesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ visible: false }));
    this.pickMesh.visible = false;
    this.root.add(this.pickMesh);

    this.parts = new CatParts(this);
    this.boneByName['head'].add(this.parts.headGroup);

    for (let i = 0; i < BONES.length; i++) {
      this.jointsNow.push(new THREE.Vector3());
      this.G.push(new THREE.Matrix4());
    }
    this.apply(true);
  }

  setShellCount(n: number) {
    for (const s of this.shells) {
      this.shellGroup.remove(s);
      (s.material as THREE.Material).dispose();
    }
    this.shells = [];
    for (let i = 0; i < n; i++) {
      const h = (i + 1) / n;
      const s = new THREE.SkinnedMesh(this.geometry, makeFurMaterial(this.shared, { shell: h }));
      s.frustumCulled = false;
      s.renderOrder = 1 + i;
      if (this.skeleton) s.bind(this.skeleton, this.base.bindMatrix);
      this.shells.push(s);
      this.shellGroup.add(s);
    }
  }

  // -------------------------------------------------------------------------
  private rw(v: number, region: string) {
    return this.regionW[v * R + regionIndex(region)];
  }

  private computeStatic(breath: Float32Array, stripe: Float32Array) {
    const P = this.P0;
    const N = this.vcount;
    const ri = (n: string) => regionIndex(n);
    const iBelly = ri('belly'), iChest = ri('chest'), iTail = ri('tail'), iFL = ri('frontLegs'), iBL = ri('backLegs');
    const iHead = ri('head'), iCheek = ri('cheeks'), iMuz = ri('muzzle'), iEar = ri('ears'), iEarIn = ri('earInner');
    const iPaw = ri('paws'), iNeck = ri('neck'), iBack = ri('back'), iHaunch = ri('haunches');
    for (let v = 0; v < N; v++) {
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      const w = (i: number) => this.regionW[v * R + i];
      breath[v] = (w(iBelly) + w(iChest) * 0.7) * 0.006;
      // stripe coordinate per body area
      const torso = w(iBelly) + w(iChest) + w(iBack) + w(iNeck) + w(iHaunch);
      const legs = w(iFL) + w(iBL) + w(iPaw);
      const tail = w(iTail);
      const head = w(iHead) + w(iCheek) + w(iMuz);
      const ears = w(iEar) + w(iEarIn);
      const along = (x - TAIL_BASE[0]) * TAIL_DIR[0] + (y - TAIL_BASE[1]) * TAIL_DIR[1] + (z - TAIL_BASE[2]) * TAIL_DIR[2];
      // head: forehead lines run front-to-back (coordinate x), cheek lines horizontal
      // (never blend the two coordinates: that packs many thin lines into the
      // transition; fade the stripes out across it instead)
      const fore = smooth(0.8, 0.87, y);
      const headC = fore > 0.5 ? x * 1.15 : y * 1.2 + Math.abs(x) * 0.6 + 0.3;
      const headFade = Math.abs(fore - 0.5) * 2;
      const torsoC = z * 0.95 + (y - 0.5) * 0.25;
      const legC = y * 1.05;
      const tailC = along * 0.8 + 1.7;
      let best = torso, c = torsoC;
      if (legs > best) { best = legs; c = legC; }
      if (tail > best) { best = tail; c = tailC; }
      let hf = 1;
      if (head > best) { best = head; c = headC; hf = headFade * headFade; }
      const total = torso + legs + tail + head + ears + 1e-6;
      let fade = Math.min(1, Math.max(0, (best / total - 0.55) / 0.3));
      fade *= hf;
      if (ears > best) fade = 0;
      // muzzle and chin stay plain, belly underside lighter
      fade *= 1 - 0.85 * w(iMuz);
      const under = smooth(-0.2, -0.75, this.N0[v * 3 + 1]);
      fade *= 1 - 0.6 * under * (w(iBelly) + w(iChest));
      stripe[v * 2] = c;
      stripe[v * 2 + 1] = fade;
    }
  }

  private buildMorphs() {
    const N = this.vcount, P = this.P0, Nn = this.N0;
    const add = (name: string, fn: (v: number, out: number[]) => number) => {
      const idx: number[] = [], d: number[] = [];
      const o = [0, 0, 0];
      for (let v = 0; v < N; v++) {
        o[0] = o[1] = o[2] = 0;
        const w = fn(v, o);
        if (w <= 1e-4) continue;
        if (Math.abs(o[0]) + Math.abs(o[1]) + Math.abs(o[2]) < 1e-7) continue;
        idx.push(v);
        d.push(o[0] * w, o[1] * w, o[2] * w);
      }
      this.morphs[name] = { idx: new Uint32Array(idx), d: new Float32Array(d) };
    };
    const nx = (v: number) => Nn[v * 3], ny = (v: number) => Nn[v * 3 + 1], nz = (v: number) => Nn[v * 3 + 2];

    add('belly', (v, o) => {
      const w = this.rw(v, 'belly') + 0.35 * this.rw(v, 'chest') * smooth(0.55, 0.42, P[v * 3 + 1]);
      const under = Math.max(0, -ny(v));
      o[0] = nx(v) * (0.55 + 0.3 * under);
      o[1] = ny(v) * 0.35 - 0.75 * under;
      o[2] = nz(v) * 0.4;
      return w * 0.066;
    });
    add('chest', (v, o) => {
      o[0] = nx(v); o[1] = ny(v) * 0.6; o[2] = nz(v) + 0.25;
      return this.rw(v, 'chest') * 0.034;
    });
    add('haunches', (v, o) => {
      o[0] = nx(v) * 1.2; o[1] = ny(v) * 0.6; o[2] = nz(v);
      return this.rw(v, 'haunches') * 0.03;
    });
    add('cheeks', (v, o) => {
      const x = P[v * 3];
      o[0] = nx(v) + Math.sign(x) * 0.5; o[1] = ny(v) * 0.5 - 0.2; o[2] = nz(v) * 0.5;
      return this.rw(v, 'cheeks') * 0.026;
    });
    add('neckThick', (v, o) => {
      o[0] = nx(v); o[1] = ny(v); o[2] = nz(v);
      return this.rw(v, 'neck') * 0.03;
    });
    add('muzzle', (v, o) => {
      o[0] = 0; o[1] = -0.08; o[2] = 1;
      const z = P[v * 3 + 2];
      return (this.rw(v, 'muzzle') + 0.3 * this.rw(v, 'cheeks')) * smooth(0.5, 0.6, z) * 0.032;
    });
    // radial thickness around limb / tail axes
    const segs: { a: V3; b: V3; region: string }[] = [];
    for (const s of [1, -1]) {
      const m = (p: V3): V3 => [p[0] * s, p[1], p[2]];
      segs.push({ a: m(FRONT.shoulder), b: m(FRONT.elbow), region: 'frontLegs' });
      segs.push({ a: m(FRONT.elbow), b: m(FRONT.wrist), region: 'frontLegs' });
      segs.push({ a: m(BACK.hip), b: m(BACK.knee), region: 'backLegs' });
      segs.push({ a: m(BACK.knee), b: m(BACK.hock), region: 'backLegs' });
      segs.push({ a: m(BACK.hock), b: m(BACK.paw), region: 'backLegs' });
    }
    const closest = (v: number, list: typeof segs) => {
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      let best = 1e9, cx = 0, cy = 0, cz = 0;
      for (const sg of list) {
        const ab = vsub(sg.b, sg.a);
        const l2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
        let t = ((x - sg.a[0]) * ab[0] + (y - sg.a[1]) * ab[1] + (z - sg.a[2]) * ab[2]) / l2;
        t = Math.max(0, Math.min(1, t));
        const px = sg.a[0] + ab[0] * t, py = sg.a[1] + ab[1] * t, pz = sg.a[2] + ab[2] * t;
        const d = (x - px) ** 2 + (y - py) ** 2 + (z - pz) ** 2;
        if (d < best) { best = d; cx = px; cy = py; cz = pz; }
      }
      return [x - cx, y - cy, z - cz];
    };
    add('legThick', (v, o) => {
      const w = this.rw(v, 'frontLegs') + this.rw(v, 'backLegs');
      if (w < 1e-3) return 0;
      const r = closest(v, segs);
      o[0] = r[0]; o[1] = r[1]; o[2] = r[2];
      return w;
    });
    add('tailThick', (v, o) => {
      const w = this.rw(v, 'tail');
      if (w < 1e-3) return 0;
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      let t = (x - TAIL_BASE[0]) * TAIL_DIR[0] + (y - TAIL_BASE[1]) * TAIL_DIR[1] + (z - TAIL_BASE[2]) * TAIL_DIR[2];
      t = Math.max(0, Math.min(TAIL_LENGTH, t));
      o[0] = x - (TAIL_BASE[0] + TAIL_DIR[0] * t);
      o[1] = y - (TAIL_BASE[1] + TAIL_DIR[1] * t);
      o[2] = z - (TAIL_BASE[2] + TAIL_DIR[2] * t);
      return w * smooth(-0.02, 0.06, t);
    });
    // paws scale from the ground contact point
    const paws: V3[] = [];
    for (const s of [1, -1]) {
      paws.push([FRONT.paw[0] * s, 0, FRONT.paw[2] + 0.01]);
      paws.push([BACK.paw[0] * s, 0, BACK.paw[2] + 0.01]);
    }
    add('paw', (v, o) => {
      const w = this.rw(v, 'paws');
      if (w < 1e-3) return 0;
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      let best = 1e9, bp = paws[0];
      for (const p of paws) {
        const d = (x - p[0]) ** 2 + (z - p[2]) ** 2;
        if (d < best) { best = d; bp = p; }
      }
      o[0] = x - bp[0]; o[1] = y - bp[1]; o[2] = z - bp[2];
      return w * smooth(0.12, 0.05, y);
    });
    // eye sockets follow the eyeballs
    this.eyeSocketW = new Float32Array(N);
    const RE = EYE_RADIUS;
    for (let v = 0; v < N; v++) {
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      const ex = Math.sign(x) * EYE_CENTER[0];
      const d = Math.sqrt((x - ex) ** 2 + (y - EYE_CENTER[1]) ** 2 + (z - EYE_CENTER[2]) ** 2);
      this.eyeSocketW[v] = smooth(RE * 2.0, RE * 1.08, d) * (1 - this.rw(v, 'ears') - this.rw(v, 'earInner'));
    }
    add('eyeSize', (v, o) => {
      const w = this.eyeSocketW[v];
      if (w < 1e-3) return 0;
      const x = P[v * 3];
      o[0] = x - Math.sign(x) * EYE_CENTER[0]; o[1] = P[v * 3 + 1] - EYE_CENTER[1]; o[2] = P[v * 3 + 2] - EYE_CENTER[2];
      return w;
    });
    add('eyeSpacing', (v, o) => {
      o[0] = Math.sign(P[v * 3]); return this.eyeSocketW[v] * 0.012;
    });
    add('eyeHeight', (v, o) => {
      o[1] = 1; return this.eyeSocketW[v] * 0.012;
    });
  }

  private findAnchors() {
    const find = (pt: V3) => {
      let best = 1e9, bi = 0;
      for (let v = 0; v < this.vcount; v++) {
        const d = (this.P0[v * 3] - pt[0]) ** 2 + (this.P0[v * 3 + 1] - pt[1]) ** 2 + (this.P0[v * 3 + 2] - pt[2]) ** 2;
        if (d < best) { best = d; bi = v; }
      }
      return bi;
    };
    this.anchors.nose = find(NOSE_POINT);
    this.anchors.mouth = find(MOUTH_POINT);
    this.anchors.whiskerL = find(WHISKER_ROOT);
    this.anchors.whiskerR = find([-WHISKER_ROOT[0], WHISKER_ROOT[1], WHISKER_ROOT[2]]);
    this.anchors.browL = find(BROW_ROOT);
    this.anchors.browR = find([-BROW_ROOT[0], BROW_ROOT[1], BROW_ROOT[2]]);
  }

  /** Current bind-pose position + normal of an anchor vertex. */
  anchor(name: string, pos: THREE.Vector3, nrm: THREE.Vector3) {
    const v = this.anchors[name];
    const p = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    const n = this.geometry.getAttribute('normal') as THREE.BufferAttribute;
    pos.set(p.getX(v), p.getY(v), p.getZ(v));
    nrm.set(n.getX(v), n.getY(v), n.getZ(v)).normalize();
  }

  // -------------------------------------------------------------------------
  setParams(p: CatParams, full = false) {
    this.params = p;
    this.apply(full);
  }

  /** Bone-space customisation matrices for the current proportions. */
  private computeBones(e: EffParams) {
    const nb = BONES.length;
    const off: THREE.Vector3[] = BONES.map(() => new THREE.Vector3());
    const local: THREE.Matrix4[] = BONES.map(() => new THREE.Matrix4());
    const v3 = (a: V3) => new THREE.Vector3(a[0], a[1], a[2]);
    const dir = (a: V3, b: V3) => v3(b).sub(v3(a)).normalize();

    const eF = e.legF * 0.075, eB = e.legB * 0.075;
    const dU = dir(FRONT.shoulder, FRONT.elbow), dL = dir(FRONT.elbow, FRONT.wrist);
    const dT = dir(BACK.hip, BACK.knee), dS = dir(BACK.knee, BACK.hock);
    const vf = -(dU.y + dL.y) * eF * 0.5;
    const vb = -(dT.y + dS.y) * eB * 0.5;
    const bi = (n: string) => BONES.findIndex((b) => b.name === n);
    off[bi('pelvis')].set(0, vb, 0);
    off[bi('spine')].set(0, (vf - vb) * 0.5, e.bodyLength * 0.025);
    off[bi('chest')].set(0, (vf - vb) * 0.5, e.bodyLength * 0.055);
    const nd = dir([0, 0.585, 0.3], [0, 0.735, 0.415]);
    off[bi('head')].copy(nd).multiplyScalar(e.neckLength * 0.05);
    for (const s of ['L', 'R']) {
      const sg = s === 'L' ? 1 : -1;
      const mU = dU.clone().setX(dU.x * sg), mL = dL.clone().setX(dL.x * sg);
      const mT = dT.clone().setX(dT.x * sg), mS = dS.clone().setX(dS.x * sg);
      off[bi('frontLower' + s)].copy(mU).multiplyScalar(eF * 0.5);
      off[bi('frontPaw' + s)].copy(mL).multiplyScalar(eF * 0.5);
      off[bi('backShin' + s)].copy(mT).multiplyScalar(eB * 0.5);
      off[bi('backFoot' + s)].copy(mS).multiplyScalar(eB * 0.5);
    }
    const seg = TAIL_LENGTH / TAIL_SEGMENTS;
    const td = v3(TAIL_DIR);
    for (let i = 1; i < TAIL_SEGMENTS; i++) off[bi('tail' + i)].copy(td).multiplyScalar(seg * (e.tail - 1));

    // local customisation: T(J + o) * Rot * Scale * T(-J)
    const tmp = new THREE.Matrix4(), S = new THREE.Matrix4(), Rm = new THREE.Matrix4();
    this.headScale = e.head;
    for (let i = 0; i < nb; i++) {
      const b = BONES[i];
      const J = v3(b.joint);
      S.identity();
      Rm.identity();
      if (b.name === 'head') S.makeScale(e.head, e.head, e.head);
      if (b.name === 'earL' || b.name === 'earR') {
        const sg = b.name === 'earL' ? 1 : -1;
        const u = new THREE.Vector3(EAR_TIP[0] * sg - EAR_BASE[0] * sg, EAR_TIP[1] - EAR_BASE[1], EAR_TIP[2] - EAR_BASE[2]).normalize();
        // scale e.ear uniformly, stretch along u by earPoint
        const a = e.earPoint - 1;
        const m = new THREE.Matrix4().set(
          1 + a * u.x * u.x, a * u.x * u.y, a * u.x * u.z, 0,
          a * u.y * u.x, 1 + a * u.y * u.y, a * u.y * u.z, 0,
          a * u.z * u.x, a * u.z * u.y, 1 + a * u.z * u.z, 0,
          0, 0, 0, 1,
        );
        S.makeScale(e.ear, e.ear, e.ear).multiply(m);
        Rm.makeRotationZ(-sg * e.earTilt * 0.38);
      }
      if (b.name.startsWith('tail') && e.tail < 1) {
        const i0 = Number(b.name.slice(4));
        const sc = 1 - (1 - e.tail) * 0.1 * (i0 / TAIL_SEGMENTS);
        S.makeScale(sc, sc, sc);
      }
      local[i].makeTranslation(J.x + off[i].x, J.y + off[i].y, J.z + off[i].z).multiply(Rm).multiply(S).multiply(tmp.makeTranslation(-J.x, -J.y, -J.z));
    }
    for (let i = 0; i < nb; i++) {
      const p = BONES[i].parent;
      if (p) this.G[i].multiplyMatrices(this.G[bi(p)], local[i]);
      else this.G[i].copy(local[i]);
      this.jointsNow[i].set(BONES[i].joint[0], BONES[i].joint[1], BONES[i].joint[2]).applyMatrix4(this.G[i]);
    }
  }

  /** Recompute the customised bind shape from params + sculpt layer. */
  apply(full = false) {
    const e = (this.eff = effective(this.params));
    this.computeBones(e);
    const N = this.vcount, P = this.P0, Nn = this.N0, s = this.layers.sculpt, w = this.work;
    for (let v = 0; v < N; v++) {
      const d = s[v];
      w[v * 3] = P[v * 3] + Nn[v * 3] * d;
      w[v * 3 + 1] = P[v * 3 + 1] + Nn[v * 3 + 1] * d;
      w[v * 3 + 2] = P[v * 3 + 2] + Nn[v * 3 + 2] * d;
    }
    const am: Record<string, number> = {
      belly: e.belly, chest: e.chest, haunches: e.haunches, cheeks: e.cheeks, neckThick: e.neckThick,
      muzzle: e.muzzle, legThick: e.legThick - 1, tailThick: e.tailThick - 1, paw: e.paw - 1,
      eyeSize: e.eye - 1, eyeSpacing: e.eyeSpacing, eyeHeight: e.eyeHeight,
    };
    for (const k in am) {
      const a = am[k];
      if (Math.abs(a) < 1e-5) continue;
      const m = this.morphs[k];
      const idx = m.idx, d = m.d;
      for (let i = 0; i < idx.length; i++) {
        const v = idx[i] * 3;
        w[v] += d[i * 3] * a; w[v + 1] += d[i * 3 + 1] * a; w[v + 2] += d[i * 3 + 2] * a;
      }
    }
    // linear blend skinning with the customisation matrices
    const pos = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    const out = pos.array as Float32Array;
    const Ge = this.G.map((m) => m.elements);
    const si = this.skinIdx, sw = this.skinW;
    for (let v = 0; v < N; v++) {
      const x = w[v * 3], y = w[v * 3 + 1], z = w[v * 3 + 2];
      let ox = 0, oy = 0, oz = 0;
      for (let j = 0; j < 4; j++) {
        const wt = sw[v * 4 + j];
        if (wt === 0) continue;
        const m = Ge[si[v * 4 + j]];
        ox += wt * (m[0] * x + m[4] * y + m[8] * z + m[12]);
        oy += wt * (m[1] * x + m[5] * y + m[9] * z + m[13]);
        oz += wt * (m[2] * x + m[6] * y + m[10] * z + m[14]);
      }
      out[v * 3] = ox; out[v * 3 + 1] = oy; out[v * 3 + 2] = oz;
    }
    pos.needsUpdate = true;
    this.geometry.computeVertexNormals();
    this.bvhDirty = true;

    // rebind skeleton at the new joints
    for (let i = 0; i < BONES.length; i++) {
      const b = this.bones[i];
      const p = BONES[i].parent;
      const pj = p ? this.jointsNow[BONES.findIndex((x) => x.name === p)] : new THREE.Vector3();
      b.position.copy(this.jointsNow[i]).sub(pj);
      b.quaternion.identity();
      b.scale.set(1, 1, 1);
    }
    this.root.scale.setScalar(e.size);
    this.root.updateMatrixWorld(true);
    this.base.bind(this.skeleton);
    this.outline.bind(this.skeleton, this.base.bindMatrix);
    for (const sh of this.shells) sh.bind(this.skeleton, this.base.bindMatrix);

    this.applyLook();
    this.parts.update(e, this.params);
  }

  /** Non-geometric look settings (fur, colours, outline). */
  applyLook() {
    const p = this.params, u = this.shared;
    const fl = num(p, 'furLength');
    u.uFurLength.value = 0.004 + fl * fl * 0.07 + fl * 0.012;
    u.uDensity.value = 190 + num(p, 'furDensity') * 330;
    u.uSoft.value = num(p, 'furSoft');
    u.uClump.value = num(p, 'furClump');
    u.uTip.value = num(p, 'furTip');
    u.uGravity.value = num(p, 'furGravity') * 1.2;
    const ol = num(p, 'outline');
    u.uOutline.value = ol * 0.0075;
    this.outline.visible = ol > 0.01;
    u.uPatternColor.value.set(col(p, 'patternColor'));
    u.uPatternType.value = Math.round(num(p, 'patternType'));
    u.uPatternScale.value = num(p, 'patternScale');
    u.uPatternContrast.value = num(p, 'patternContrast');
    this.shellGroup.visible = fl > 0.02 && this.shells.length > 0;
  }

  // ---- layer helpers --------------------------------------------------------
  /** Cheap per-stroke update: re-upload the touched attributes. */
  touchLayers(which: (keyof Layers)[]) {
    const g = this.geometry;
    for (const w of which) {
      const name = w === 'color' ? 'color' : w === 'pattern' ? 'aPattern' : w === 'fur' ? 'aFur' : w === 'comb' ? 'aComb' : '';
      if (name) g.getAttribute(name).needsUpdate = true;
    }
  }

  markLayers(which: (keyof Layers)[]) {
    const g = this.geometry;
    for (const w of which) {
      if (w === 'color') g.getAttribute('color').needsUpdate = true;
      if (w === 'pattern') g.getAttribute('aPattern').needsUpdate = true;
      if (w === 'fur') g.getAttribute('aFur').needsUpdate = true;
      if (w === 'comb') g.getAttribute('aComb').needsUpdate = true;
    }
    if (which.includes('sculpt')) this.apply();
    if (which.includes('color')) this.parts.updateColors();
  }

  ensureBVH() {
    if (!this.bvhDirty) return;
    const g = this.geometry as any;
    if (g.boundsTree) (g.boundsTree as MeshBVH).refit();
    else g.computeBoundsTree();
    this.bvhDirty = false;
  }

  /** Average layer colour of vertices around a point (for eyelids etc). */
  averageColor(region: string[], near: THREE.Vector3 | null, radius: number, out: THREE.Color) {
    const ids = region.map(regionIndex);
    let r = 0, g = 0, b = 0, n = 0;
    const P = this.P0, C = this.layers.color;
    for (let v = 0; v < this.vcount; v++) {
      if (!ids.includes(this.regionId[v])) continue;
      if (near) {
        const d = (P[v * 3] - near.x) ** 2 + (P[v * 3 + 1] - near.y) ** 2 + (P[v * 3 + 2] - near.z) ** 2;
        if (d > radius * radius) continue;
      }
      r += C[v * 3]; g += C[v * 3 + 1]; b += C[v * 3 + 2]; n++;
    }
    if (n) out.setRGB(r / n, g / n, b / n, THREE.LinearSRGBColorSpace);
    return out;
  }
}

function tick() {
  return new Promise((r) => setTimeout(r, 16));
}

// ---- IndexedDB cache of the generated base mesh -----------------------------
const MESH_KEY = (() => {
  // any change to the anatomy invalidates the cached mesh
  const s = JSON.stringify(PRIMS.map((p) => [p.type, p.k, p.c, p.r, p.b, p.ear, p.ax, p.az, p.sub]));
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return 'catmesh-v2-' + CELL + '-' + (h >>> 0).toString(36);
})();
async function cachedMesh(make: () => RawMesh): Promise<RawMesh> {
  return cachedMeshKey(MESH_KEY, make);
}

/** Generate a mesh once and keep it in IndexedDB under `key`. */
export async function cachedMeshKey(key: string, make: () => RawMesh): Promise<RawMesh> {
  const MESH_KEY = key;
  try {
    const hit = await idbGet(MESH_KEY);
    if (hit && hit.positions && hit.indices) {
      return {
        positions: new Float32Array(hit.positions),
        normals: new Float32Array(hit.normals),
        indices: new Uint32Array(hit.indices),
        vertexCount: hit.vertexCount,
      };
    }
  } catch { /* no cache available */ }
  const m = make();
  try {
    await idbSet(MESH_KEY, {
      positions: m.positions.buffer.slice(0), normals: m.normals.buffer.slice(0),
      indices: m.indices.buffer.slice(0), vertexCount: m.vertexCount,
    });
  } catch { /* ignore */ }
  return m;
}
function idbOpen(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open('langcat', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbGet(key: string): Promise<any> {
  const db = await idbOpen();
  return new Promise((res, rej) => {
    const t = db.transaction('kv', 'readonly').objectStore('kv').get(key);
    t.onsuccess = () => res(t.result);
    t.onerror = () => rej(t.error);
  });
}
async function idbSet(key: string, val: any): Promise<void> {
  const db = await idbOpen();
  return new Promise((res, rej) => {
    const t = db.transaction('kv', 'readwrite').objectStore('kv').put(val, key);
    t.onsuccess = () => res();
    t.onerror = () => rej(t.error);
  });
}
