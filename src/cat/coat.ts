import * as THREE from 'three';
import type { CatRig } from './catRig';
import { regionIndex, R } from './catRig';
import { CatParams, col } from './params';

export type CoatKind = 'solid' | 'tuxedo' | 'bicolor' | 'van' | 'calico' | 'tortie' | 'colorpoint' | 'mitted';

export interface CoatRecipe {
  kind: CoatKind;
  base: string;
  second?: string; // patches / points
  white?: string;
  tabby?: number; // tabby mask on coloured fur
  seed?: number;
}

export const COAT_KINDS: { kind: CoatKind; label: string; hint: string }[] = [
  { kind: 'solid', label: 'Solid', hint: 'one colour' },
  { kind: 'tuxedo', label: 'Tuxedo', hint: 'white bib & socks' },
  { kind: 'mitted', label: 'Mitted', hint: 'white mittens' },
  { kind: 'bicolor', label: 'Bicolour', hint: 'white with patches' },
  { kind: 'van', label: 'Van', hint: 'mostly white' },
  { kind: 'calico', label: 'Calico', hint: 'three colours' },
  { kind: 'tortie', label: 'Tortie', hint: 'black & ginger' },
  { kind: 'colorpoint', label: 'Point', hint: 'dark face & legs' },
];

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function hash(x: number, y: number, z: number, s: number) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647 + s * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
export function noise3(x: number, y: number, z: number, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(hash(xi, yi, zi, seed), hash(xi + 1, yi, zi, seed), u), l(hash(xi, yi + 1, zi, seed), hash(xi + 1, yi + 1, zi, seed), u), v),
    l(l(hash(xi, yi, zi + 1, seed), hash(xi + 1, yi, zi + 1, seed), u), l(hash(xi, yi + 1, zi + 1, seed), hash(xi + 1, yi + 1, zi + 1, seed), u), v),
    w,
  );
}
const fbm = (x: number, y: number, z: number, s: number) =>
  noise3(x, y, z, s) * 0.62 + noise3(x * 2.1 + 5, y * 2.1, z * 2.1, s + 1) * 0.28 + noise3(x * 4.3, y * 4.3 + 3, z * 4.3, s + 2) * 0.1;

/** Paint the colour / pattern / fur layers from a coat recipe. */
export function applyCoat(rig: CatRig, recipe: CoatRecipe, params: CatParams) {
  const N = rig.vcount, P = rig.P0, Nn = rig.N0, RW = rig.regionW;
  const L = rig.layers;
  const c = (hex: string) => new THREE.Color(hex);
  const base = c(recipe.base), second = c(recipe.second ?? '#d9893f'), white = c(recipe.white ?? '#f7f3ec');
  const tabby = recipe.tabby ?? 0;
  const seed = recipe.seed ?? 3;
  const ri = (n: string) => regionIndex(n);
  const idx = {
    head: ri('head'), cheeks: ri('cheeks'), muzzle: ri('muzzle'), ears: ri('ears'), earInner: ri('earInner'),
    neck: ri('neck'), chest: ri('chest'), belly: ri('belly'), back: ri('back'), haunches: ri('haunches'),
    fl: ri('frontLegs'), bl: ri('backLegs'), paws: ri('paws'), tail: ri('tail'),
  };
  const tmp = new THREE.Color();
  for (let v = 0; v < N; v++) {
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
    const ny = Nn[v * 3 + 1], nz = Nn[v * 3 + 2];
    const w = (i: number) => RW[v * R + i];
    const torso = w(idx.chest) + w(idx.belly) + w(idx.back) + w(idx.haunches) + w(idx.neck);
    const head = w(idx.head) + w(idx.cheeks) + w(idx.muzzle);
    const legs = w(idx.fl) + w(idx.bl) + w(idx.paws);
    const tail = w(idx.tail);
    const ears = w(idx.ears) + w(idx.earInner);

    // building-block masks (0..1)
    const under = smooth(0.0, -0.55, ny) * smooth(0.62, 0.45, y);
    const bib = smooth(0.15, 0.3, z) * smooth(0.25, 0.7, nz) * smooth(0.6, 0.42, y) * (w(idx.chest) + w(idx.neck));
    const belly = Math.max(under * torso, bib);
    const muzzleW = Math.max(w(idx.muzzle) * smooth(0.81, 0.775, y), w(idx.cheeks) * smooth(0.765, 0.745, y) * smooth(0.52, 0.58, z));
    const blaze = head * smooth(0.035 + (0.86 - y) * 0.75, 0.012 + (0.86 - y) * 0.6, Math.abs(x)) * smooth(0.5, 0.56, z) * smooth(0.9, 0.84, y);
    const socksF = smooth(0.14, 0.1, y) * (w(idx.fl) + w(idx.paws)) * (z > 0 ? 1 : 0);
    const socksB = smooth(0.2, 0.15, y) * (w(idx.bl) + w(idx.paws)) * (z < 0 ? 1 : 0);
    const socks = Math.max(socksF, socksB);
    const patchN = fbm(x * 5.5, y * 5.5, z * 5.5, seed);

    let col = base.clone();
    let pat = tabby;
    let whiteAmt = 0;
    switch (recipe.kind) {
      case 'solid':
        break;
      case 'tuxedo':
        whiteAmt = Math.max(belly * 1.2, muzzleW, socks);
        break;
      case 'mitted':
        whiteAmt = Math.max(smooth(0.07, 0.05, y) * legs, muzzleW * 0.9, belly * 0.6 * smooth(0.45, 0.4, y));
        break;
      case 'bicolor': {
        // mostly white with a coloured cap, ears, saddle patches and tail
        const cap = head * smooth(0.79, 0.83, y) * (1 - blaze);
        const eyeMask = head * smooth(0.035, 0.07, Math.abs(x)) * smooth(0.77, 0.8, y);
        const saddle = torso * smooth(0.5, 0.62, y + (patchN - 0.5) * 0.35) * smooth(0.25, 0.05, z) * smooth(-0.42, -0.25, z);
        const tailC = tail * smooth(0.05, 0.12, -z - 0.32);
        const colored = Math.max(cap, eyeMask * 0.95, ears, saddle, tailC);
        whiteAmt = 1 - Math.min(1, colored * 1.25);
        break;
      }
      case 'van': {
        const cap = head * smooth(0.84, 0.88, y) * (1 - blaze) * smooth(0.25, 0.45, patchN + 0.2);
        const tailC = tail * smooth(0.1, 0.2, -z - 0.32);
        whiteAmt = 1 - Math.min(1, Math.max(cap, ears * 0.9, tailC) * 1.3);
        break;
      }
      case 'calico': {
        const n2 = fbm(x * 4.5 + 9, y * 4.5, z * 4.5, seed + 7);
        col = n2 > 0.5 ? base.clone() : second.clone();
        const edge = smooth(0.46, 0.54, n2);
        col = second.clone().lerp(base, edge);
        whiteAmt = Math.max(belly * 1.3, muzzleW, socks * 1.2, smooth(0.42, 0.3, patchN) * (torso + legs) * 0.9, smooth(0.4, 0.3, y) * legs);
        break;
      }
      case 'tortie': {
        const n2 = fbm(x * 9, y * 9, z * 9, seed + 5);
        const mix = smooth(0.42, 0.62, n2);
        col = base.clone().lerp(second, mix * 0.95);
        break;
      }
      case 'colorpoint': {
        const face = head * Math.max(smooth(0.06, 0.03, Math.abs(x)) * smooth(0.83, 0.79, y), w(idx.muzzle), smooth(0.08, 0.04, Math.hypot(Math.abs(x) - 0.062, y - 0.814)) * 0.8);
        const lowLeg = legs * smooth(0.38, 0.18, y);
        const tailP = tail * smooth(-0.35, -0.75, z);
        const pts = Math.max(face, ears, lowLeg, tailP);
        col = base.clone().lerp(second, Math.min(1, pts * 1.1));
        // slightly shaded back
        col.lerp(second, torso * smooth(0.55, 0.66, y) * 0.18);
        pat = tabby * pts;
        break;
      }
    }
    whiteAmt = Math.min(1, Math.max(0, whiteAmt));
    col.lerp(white, whiteAmt);
    pat *= 1 - smooth(0.2, 0.6, whiteAmt);
    L.color[v * 3] = col.r; L.color[v * 3 + 1] = col.g; L.color[v * 3 + 2] = col.b;
    L.pattern[v] = pat;

    // fur: a little longer on cheeks, chest ruff & tail, short on face/paws, ear tufts
    let f = 1;
    f += 0.35 * w(idx.cheeks) * smooth(0.55, 0.5, z) + 0.3 * w(idx.neck) + 0.25 * bib + 0.35 * tail;
    f -= 0.55 * w(idx.muzzle) + 0.45 * w(idx.paws) + 0.62 * ears;
    f -= 0.4 * smooth(0.8, 0.86, y) * head * smooth(0.5, 0.6, z); // short on the forehead
    const ex = Math.sign(x) * 0.062, ed = Math.hypot(x - ex, y - 0.814, z - 0.549);
    f *= smooth(0.062, 0.115, ed);
    L.fur[v] = Math.max(0.0, f);
    L.comb[v * 3] = L.comb[v * 3 + 1] = L.comb[v * 3 + 2] = 0;
    L.sculpt[v] = 0;
  }
  // default comb: fur lies backwards along the body and down the legs/tail
  for (let v = 0; v < N; v++) {
    const y = P[v * 3 + 1];
    const w = (i: number) => RW[v * R + i];
    const legs = w(idx.fl) + w(idx.bl);
    const tail = w(idx.tail);
    const dx = 0, dy = -0.35 * legs - 0.2 - 0.25 * smooth(0.5, 0.3, y), dz = -0.6 * (1 - legs) - 0.4 * tail;
    L.comb[v * 3] = dx; L.comb[v * 3 + 1] = dy; L.comb[v * 3 + 2] = dz;
  }
  paintFixedRegions(rig, params);
  rig.markLayers(['color', 'pattern', 'fur', 'comb', 'sculpt']);
}

/** Inner ears and toe beans take their colours from params. */
export function paintFixedRegions(rig: CatRig, params: CatParams) {
  const N = rig.vcount, P = rig.P0, Nn = rig.N0;
  const ear = new THREE.Color(col(params, 'earInnerColor'));
  const pad = new THREE.Color(col(params, 'padColor'));
  const iIn = regionIndex('earInner'), iPaw = regionIndex('paws');
  const L = rig.layers;
  for (let v = 0; v < N; v++) {
    const wIn = rig.regionW[v * R + iIn];
    if (rig.regionId[v] === iIn || wIn > 0.45) {
      const t = rig.regionId[v] === iIn ? 0.92 : smooth(0.45, 0.6, wIn) * 0.6;
      L.color[v * 3] += (ear.r - L.color[v * 3]) * t;
      L.color[v * 3 + 1] += (ear.g - L.color[v * 3 + 1]) * t;
      L.color[v * 3 + 2] += (ear.b - L.color[v * 3 + 2]) * t;
      L.pattern[v] = 0;
      L.fur[v] = Math.min(L.fur[v], 0.5);
    }
    if (rig.regionId[v] === iPaw && Nn[v * 3 + 1] < -0.6 && P[v * 3 + 1] < 0.02) {
      L.color[v * 3] = pad.r; L.color[v * 3 + 1] = pad.g; L.color[v * 3 + 2] = pad.b;
      L.fur[v] = 0.1;
      L.pattern[v] = 0;
    }
  }
}
