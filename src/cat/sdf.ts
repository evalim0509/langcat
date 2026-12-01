// Signed distance primitives used to build the cat body.
//
// IMPORTANT: everything in this file (and anatomy.ts / mesher.ts) only uses
// + - * / Math.sqrt Math.abs Math.min Math.max Math.sign, which are exactly
// rounded by IEEE-754 on every JS engine. That makes the generated mesh
// bit-identical on every device, so per-vertex layers (paint, fur, sculpt)
// saved on a phone load correctly on a laptop.

export type V3 = [number, number, number];

export const enum PrimType {
  Ellipsoid = 0,
  RoundCone = 1,
  Ear = 2,
  Sphere = 3,
}

export interface Prim {
  name: string;
  type: PrimType;
  sub: boolean; // smooth subtraction instead of union
  k: number; // smoothing radius
  bone: string;
  region: string;
  // shape data (meaning depends on type)
  c: V3; // centre / origin
  r: V3; // radii (ellipsoid) | [r1, r2, _] (round cone) | [halfWidth, height, _] (ear)
  // local frame rows (world -> local): ax, ay, az
  ax: V3;
  ay: V3;
  az: V3;
  // round cone
  b: V3;
  // ear extras: thickness at tip, thickness at base, rounding, cup
  ear: [number, number, number, number];
  // AABB
  min: V3;
  max: V3;
  // precomputed round-cone terms
  _ba: V3;
  _l2: number;
  _rr: number;
  _a2: number;
  _il2: number;
}

export const vlen = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z);
export function vnorm(v: V3): V3 {
  const l = vlen(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
}
export function vcross(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
export const vsub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const vadd = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const vscale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const vdot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const vlerp = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

function blank(name: string, type: PrimType, bone: string, region: string, k: number, sub = false): Prim {
  return {
    name, type, sub, k, bone, region,
    c: [0, 0, 0], r: [0, 0, 0], ax: [1, 0, 0], ay: [0, 1, 0], az: [0, 0, 1], b: [0, 0, 0],
    ear: [0, 0, 0, 0], min: [0, 0, 0], max: [0, 0, 0],
    _ba: [0, 0, 0], _l2: 0, _rr: 0, _a2: 0, _il2: 0,
  };
}

/** Orthonormal frame from a primary axis (becomes local Y) and a hint for local Z. */
export function frameFromY(yAxis: V3, zHint: V3): { ax: V3; ay: V3; az: V3 } {
  const ay = vnorm(yAxis);
  let ax = vcross(ay, zHint);
  ax = vnorm(ax);
  const az = vnorm(vcross(ax, ay));
  return { ax, ay, az };
}

export function ellipsoid(
  name: string, bone: string, region: string, k: number,
  c: V3, r: V3, yAxis?: V3, zHint?: V3, sub = false,
): Prim {
  const p = blank(name, PrimType.Ellipsoid, bone, region, k, sub);
  p.c = c;
  p.r = r;
  if (yAxis) {
    const f = frameFromY(yAxis, zHint ?? [0, 0, 1]);
    p.ax = f.ax; p.ay = f.ay; p.az = f.az;
  }
  const m = Math.max(r[0], r[1], r[2]);
  p.min = [c[0] - m, c[1] - m, c[2] - m];
  p.max = [c[0] + m, c[1] + m, c[2] + m];
  return p;
}

export function sphere(name: string, bone: string, region: string, k: number, c: V3, r: number, sub = false): Prim {
  const p = blank(name, PrimType.Sphere, bone, region, k, sub);
  p.c = c;
  p.r = [r, r, r];
  p.min = [c[0] - r, c[1] - r, c[2] - r];
  p.max = [c[0] + r, c[1] + r, c[2] + r];
  return p;
}

export function roundCone(name: string, bone: string, region: string, k: number, a: V3, b: V3, r1: number, r2: number): Prim {
  const p = blank(name, PrimType.RoundCone, bone, region, k);
  p.c = a;
  p.b = b;
  p.r = [r1, r2, 0];
  const ba = vsub(b, a);
  p._ba = ba;
  p._l2 = vdot(ba, ba);
  p._rr = r1 - r2;
  p._a2 = p._l2 - p._rr * p._rr;
  p._il2 = 1 / p._l2;
  const m = Math.max(r1, r2);
  p.min = [Math.min(a[0], b[0]) - m, Math.min(a[1], b[1]) - m, Math.min(a[2], b[2]) - m];
  p.max = [Math.max(a[0], b[0]) + m, Math.max(a[1], b[1]) + m, Math.max(a[2], b[2]) + m];
  return p;
}

/**
 * Cat ear: an isosceles triangle (apex = tip) extruded with tapering thickness,
 * rounded and cupped. `front` is the direction the ear opening faces.
 */
export function ear(
  name: string, bone: string, region: string, k: number,
  tip: V3, baseCentre: V3, front: V3,
  halfWidth: number, tTip: number, tBase: number, round: number, cup: number, extraHeight: number,
  sub = false,
): Prim {
  const p = blank(name, PrimType.Ear, bone, region, k, sub);
  const down = vsub(baseCentre, tip);
  const h = vlen(down[0], down[1], down[2]);
  const ay = vnorm(down);
  const ax = vnorm(vcross(ay, front));
  const az = vnorm(vcross(ax, ay));
  p.c = tip;
  p.ax = ax; p.ay = ay; p.az = az;
  p.r = [halfWidth, h + extraHeight, 0];
  p.ear = [tTip, tBase, round, cup];
  const m = h + extraHeight + halfWidth + tBase + round;
  p.min = [tip[0] - m, tip[1] - m, tip[2] - m];
  p.max = [tip[0] + m, tip[1] + m, tip[2] + m];
  return p;
}

// ---------------------------------------------------------------------------

function sdTriIso(px: number, py: number, qx: number, qy: number): number {
  px = Math.abs(px);
  const qq = qx * qx + qy * qy;
  let t = (px * qx + py * qy) / qq;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ax = px - qx * t, ay = py - qy * t;
  let u = px / qx;
  u = u < 0 ? 0 : u > 1 ? 1 : u;
  const bx = px - qx * u, by = py - qy;
  const s = -Math.sign(qy);
  const d1x = ax * ax + ay * ay, d1y = s * (px * qy - py * qx);
  const d2x = bx * bx + by * by, d2y = s * (py - qy);
  const dx = Math.min(d1x, d2x);
  const dy = Math.min(d1y, d2y);
  return -Math.sqrt(dx) * Math.sign(dy);
}

export function primDist(p: Prim, x: number, y: number, z: number): number {
  switch (p.type) {
    case PrimType.Sphere: {
      const dx = x - p.c[0], dy = y - p.c[1], dz = z - p.c[2];
      return Math.sqrt(dx * dx + dy * dy + dz * dz) - p.r[0];
    }
    case PrimType.Ellipsoid: {
      const dx = x - p.c[0], dy = y - p.c[1], dz = z - p.c[2];
      const lx = dx * p.ax[0] + dy * p.ax[1] + dz * p.ax[2];
      const ly = dx * p.ay[0] + dy * p.ay[1] + dz * p.ay[2];
      const lz = dx * p.az[0] + dy * p.az[1] + dz * p.az[2];
      const rx = p.r[0], ry = p.r[1], rz = p.r[2];
      const k0 = Math.sqrt((lx / rx) * (lx / rx) + (ly / ry) * (ly / ry) + (lz / rz) * (lz / rz));
      const k1 = Math.sqrt(
        (lx / (rx * rx)) * (lx / (rx * rx)) + (ly / (ry * ry)) * (ly / (ry * ry)) + (lz / (rz * rz)) * (lz / (rz * rz)),
      );
      if (k1 < 1e-12) return -Math.min(rx, ry, rz);
      return (k0 * (k0 - 1)) / k1;
    }
    case PrimType.RoundCone: {
      const pax = x - p.c[0], pay = y - p.c[1], paz = z - p.c[2];
      const ba = p._ba, l2 = p._l2, rr = p._rr, a2 = p._a2, il2 = p._il2;
      const yy = pax * ba[0] + pay * ba[1] + paz * ba[2];
      const zz = yy - l2;
      const qx = pax * l2 - ba[0] * yy, qy = pay * l2 - ba[1] * yy, qz = paz * l2 - ba[2] * yy;
      const x2 = qx * qx + qy * qy + qz * qz;
      const y2 = yy * yy * l2;
      const z2 = zz * zz * l2;
      const k = Math.sign(rr) * rr * rr * x2;
      if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - p.r[1];
      if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - p.r[0];
      return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - p.r[0];
    }
    case PrimType.Ear: {
      const dx = x - p.c[0], dy = y - p.c[1], dz = z - p.c[2];
      const lx = dx * p.ax[0] + dy * p.ax[1] + dz * p.ax[2];
      const ly = dx * p.ay[0] + dy * p.ay[1] + dz * p.ay[2];
      let lz = dx * p.az[0] + dy * p.az[1] + dz * p.az[2];
      const [tTip, tBase, round, cup] = p.ear;
      const h = p.r[1];
      lz = lz - cup * lx * lx; // cupped shell: edges curl forward
      const d2 = sdTriIso(lx, ly, p.r[0], h);
      let f = ly / h;
      f = f < 0 ? 0 : f > 1 ? 1 : f;
      const t = tTip + (tBase - tTip) * f;
      const wx = d2, wy = Math.abs(lz) - t;
      const mx = wx > 0 ? wx : 0, my = wy > 0 ? wy : 0;
      return Math.min(Math.max(wx, wy), 0) + Math.sqrt(mx * mx + my * my) - round;
    }
  }
  return 1e9;
}

export function smin(a: number, b: number, k: number): number {
  if (k <= 0) return Math.min(a, b);
  const d = k - Math.abs(a - b);
  if (d <= 0) return Math.min(a, b);
  const h = d / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

export function smaxSub(f: number, d: number, k: number): number {
  // smooth subtraction: max(f, -d)
  return -smin(-f, d, k);
}

/** Evaluate the blended field over a list of primitives (in order). */
export function fieldEval(prims: Prim[], x: number, y: number, z: number): number {
  let f = 1e9;
  let first = true;
  for (let i = 0; i < prims.length; i++) {
    const p = prims[i];
    const d = primDist(p, x, y, z);
    if (p.sub) {
      if (!first) f = smaxSub(f, d, p.k);
    } else if (first) {
      f = d;
      first = false;
    } else {
      f = smin(f, d, p.k);
    }
  }
  return f;
}
