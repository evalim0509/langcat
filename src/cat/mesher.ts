// Surface-nets mesher with block culling, surface projection and relaxation.
// Deterministic (see sdf.ts note).

import { fieldEval, Prim, primDist } from './sdf';

export interface RawMesh {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  vertexCount: number;
}

export function meshField(prims: Prim[], cell: number, onProgress?: (p: number) => void): RawMesh {
  // domain = union of primitive AABBs + margin
  let mnx = 1e9, mny = 1e9, mnz = 1e9, mxx = -1e9, mxy = -1e9, mxz = -1e9;
  for (const p of prims) {
    if (p.sub) continue;
    mnx = Math.min(mnx, p.min[0]); mny = Math.min(mny, p.min[1]); mnz = Math.min(mnz, p.min[2]);
    mxx = Math.max(mxx, p.max[0]); mxy = Math.max(mxy, p.max[1]); mxz = Math.max(mxz, p.max[2]);
  }
  const pad = cell * 3;
  const ox = mnx - pad, oy = mny - pad, oz = mnz - pad;
  const nx = Math.ceil((mxx + pad - ox) / cell) + 1;
  const ny = Math.ceil((mxy + pad - oy) / cell) + 1;
  const nz = Math.ceil((mxz + pad - oz) / cell) + 1;
  const N = nx * ny * nz;
  const field = new Float32Array(N);
  const idx = (i: number, j: number, k: number) => i + nx * (j + ny * k);

  let kmax = 0;
  for (const p of prims) kmax = Math.max(kmax, p.k);
  const margin = kmax + cell * 2;

  // block culling
  const B = 8;
  const bx = Math.ceil(nx / B), by = Math.ceil(ny / B), bz = Math.ceil(nz / B);
  const subset: Prim[] = [];
  for (let kb = 0; kb < bz; kb++) {
    for (let jb = 0; jb < by; jb++) {
      for (let ib = 0; ib < bx; ib++) {
        const i0 = ib * B, j0 = jb * B, k0 = kb * B;
        const i1 = Math.min(nx, i0 + B), j1 = Math.min(ny, j0 + B), k1 = Math.min(nz, k0 + B);
        const x0 = ox + i0 * cell - margin, x1 = ox + (i1 - 1) * cell + margin;
        const y0 = oy + j0 * cell - margin, y1 = oy + (j1 - 1) * cell + margin;
        const z0 = oz + k0 * cell - margin, z1 = oz + (k1 - 1) * cell + margin;
        subset.length = 0;
        let anyAdd = false;
        for (const p of prims) {
          if (p.max[0] < x0 || p.min[0] > x1 || p.max[1] < y0 || p.min[1] > y1 || p.max[2] < z0 || p.min[2] > z1) continue;
          subset.push(p);
          if (!p.sub) anyAdd = true;
        }
        let fill = anyAdd ? 0 : 1;
        if (anyAdd) {
          // conservative test at the block centre: no surface can cross this block
          const hx = (i1 - 1 - i0) * cell * 0.5, hy = (j1 - 1 - j0) * cell * 0.5, hz = (k1 - 1 - k0) * cell * 0.5;
          const fc = fieldEval(subset, ox + i0 * cell + hx, oy + j0 * cell + hy, oz + k0 * cell + hz);
          const rad = Math.sqrt(hx * hx + hy * hy + hz * hz);
          if (Math.abs(fc) > rad * 1.6 + cell * 2) fill = fc > 0 ? 1 : -1;
        }
        if (fill !== 0) {
          for (let k = k0; k < k1; k++) for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) field[idx(i, j, k)] = fill;
          continue;
        }
        for (let k = k0; k < k1; k++) {
          const z = oz + k * cell;
          for (let j = j0; j < j1; j++) {
            const y = oy + j * cell;
            for (let i = i0; i < i1; i++) {
              field[idx(i, j, k)] = fieldEval(subset, ox + i * cell, y, z);
            }
          }
        }
      }
    }
    onProgress?.((kb + 1) / bz * 0.6);
  }

  // surface nets: one vertex per sign-changing cell
  const cx = nx - 1, cy = ny - 1, cz = nz - 1;
  const cellVert = new Int32Array(cx * cy * cz).fill(-1);
  const cidx = (i: number, j: number, k: number) => i + cx * (j + cy * k);
  const pos: number[] = [];
  const corner = new Float32Array(8);
  const EDGES = [
    [0, 1], [2, 3], [4, 5], [6, 7], // x edges
    [0, 2], [1, 3], [4, 6], [5, 7], // y edges
    [0, 4], [1, 5], [2, 6], [3, 7], // z edges
  ];
  const coff = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const nxy = nx * ny;
  const cofs = [0, 1, nx, nx + 1, nxy, nxy + 1, nxy + nx, nxy + nx + 1];
  for (let k = 0; k < cz; k++) {
    for (let j = 0; j < cy; j++) {
      const rowBase = nx * (j + ny * k);
      for (let i = 0; i < cx; i++) {
        const base = rowBase + i;
        const s0 = field[base] < 0;
        // fast reject: all eight corners on the same side
        if (
          (field[base + 1] < 0) === s0 && (field[base + nx] < 0) === s0 && (field[base + nx + 1] < 0) === s0 &&
          (field[base + nxy] < 0) === s0 && (field[base + nxy + 1] < 0) === s0 &&
          (field[base + nxy + nx] < 0) === s0 && (field[base + nxy + nx + 1] < 0) === s0
        ) continue;
        for (let c = 0; c < 8; c++) corner[c] = field[base + cofs[c]];
        let sx = 0, sy = 0, sz = 0, n = 0;
        for (const [a, b] of EDGES) {
          const va = corner[a], vb = corner[b];
          if (va < 0 === vb < 0) continue;
          const t = va / (va - vb);
          sx += coff[a][0] + (coff[b][0] - coff[a][0]) * t;
          sy += coff[a][1] + (coff[b][1] - coff[a][1]) * t;
          sz += coff[a][2] + (coff[b][2] - coff[a][2]) * t;
          n++;
        }
        cellVert[cidx(i, j, k)] = pos.length / 3;
        pos.push(ox + (i + sx / n) * cell, oy + (j + sy / n) * cell, oz + (k + sz / n) * cell);
      }
    }
  }
  onProgress?.(0.7);

  // quads across sign-changing grid edges
  const tris: number[] = [];
  const P = pos;
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    // choose shorter diagonal
    const d1 = dist2(P, a, c), d2 = dist2(P, b, d);
    if (flip) {
      const t = b; b = d; d = t;
    }
    if (d1 <= d2) tris.push(a, b, c, a, c, d);
    else tris.push(a, b, d, b, c, d);
  };
  for (let k = 1; k < cz; k++) {
    for (let j = 1; j < cy; j++) {
      for (let i = 0; i < cx; i++) {
        // x-edge from (i,j,k) to (i+1,j,k)
        const v0 = field[idx(i, j, k)], v1 = field[idx(i + 1, j, k)];
        if (v0 < 0 === v1 < 0) continue;
        quad(cellVert[cidx(i, j - 1, k - 1)], cellVert[cidx(i, j, k - 1)], cellVert[cidx(i, j, k)], cellVert[cidx(i, j - 1, k)], v0 >= 0);
      }
    }
  }
  for (let k = 1; k < cz; k++) {
    for (let j = 0; j < cy; j++) {
      for (let i = 1; i < cx; i++) {
        const v0 = field[idx(i, j, k)], v1 = field[idx(i, j + 1, k)];
        if (v0 < 0 === v1 < 0) continue;
        quad(cellVert[cidx(i - 1, j, k - 1)], cellVert[cidx(i - 1, j, k)], cellVert[cidx(i, j, k)], cellVert[cidx(i, j, k - 1)], v0 >= 0);
      }
    }
  }
  for (let k = 0; k < cz; k++) {
    for (let j = 1; j < cy; j++) {
      for (let i = 1; i < cx; i++) {
        const v0 = field[idx(i, j, k)], v1 = field[idx(i, j, k + 1)];
        if (v0 < 0 === v1 < 0) continue;
        quad(cellVert[cidx(i - 1, j - 1, k)], cellVert[cidx(i, j - 1, k)], cellVert[cidx(i, j, k)], cellVert[cidx(i - 1, j, k)], v0 >= 0);
      }
    }
  }
  onProgress?.(0.75);

  const vcount = pos.length / 3;
  const positions = new Float32Array(pos);
  const indices = new Uint32Array(tris);

  // neighbours for relaxation
  const adjStart = new Int32Array(vcount + 1);
  const deg = new Int32Array(vcount);
  for (let t = 0; t < indices.length; t += 3) {
    deg[indices[t]] += 2; deg[indices[t + 1]] += 2; deg[indices[t + 2]] += 2;
  }
  for (let v = 0; v < vcount; v++) adjStart[v + 1] = adjStart[v] + deg[v];
  const adj = new Int32Array(adjStart[vcount]);
  const fill = new Int32Array(vcount);
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t], b = indices[t + 1], c = indices[t + 2];
    adj[adjStart[a] + fill[a]++] = b; adj[adjStart[a] + fill[a]++] = c;
    adj[adjStart[b] + fill[b]++] = a; adj[adjStart[b] + fill[b]++] = c;
    adj[adjStart[c] + fill[c]++] = a; adj[adjStart[c] + fill[c]++] = b;
  }

  // relevant prim subsets per vertex region would be faster; use spatial culling
  const near = (x: number, y: number, z: number, out: Prim[]) => {
    out.length = 0;
    const m = margin;
    for (const p of prims) {
      if (p.max[0] < x - m || p.min[0] > x + m || p.max[1] < y - m || p.min[1] > y + m || p.max[2] < z - m || p.min[2] > z + m) continue;
      out.push(p);
    }
    return out;
  };
  const tmp: Prim[] = [];
  const e = cell * 0.25;
  const project = (iters: number) => {
    for (let v = 0; v < vcount; v++) {
      let x = positions[v * 3], y = positions[v * 3 + 1], z = positions[v * 3 + 2];
      const ps = near(x, y, z, tmp);
      for (let it = 0; it < iters; it++) {
        const f = fieldEval(ps, x, y, z);
        const gx = fieldEval(ps, x + e, y, z) - fieldEval(ps, x - e, y, z);
        const gy = fieldEval(ps, x, y + e, z) - fieldEval(ps, x, y - e, z);
        const gz = fieldEval(ps, x, y, z + e) - fieldEval(ps, x, y, z - e);
        const g2 = (gx * gx + gy * gy + gz * gz) / (4 * e * e);
        if (g2 < 1e-10) break;
        let sx = (f * gx) / (2 * e) / g2, sy = (f * gy) / (2 * e) / g2, sz = (f * gz) / (2 * e) / g2;
        const sl = Math.sqrt(sx * sx + sy * sy + sz * sz);
        const lim = cell * 0.5;
        if (sl > lim) { sx *= lim / sl; sy *= lim / sl; sz *= lim / sl; }
        x -= sx; y -= sy; z -= sz;
      }
      positions[v * 3] = x; positions[v * 3 + 1] = y; positions[v * 3 + 2] = z;
    }
  };
  const relax = (amount: number) => {
    const copy = positions.slice();
    for (let v = 0; v < vcount; v++) {
      const s = adjStart[v], en = adjStart[v + 1];
      if (en === s) continue;
      let ax = 0, ay = 0, az = 0;
      for (let q = s; q < en; q++) {
        const u = adj[q];
        ax += copy[u * 3]; ay += copy[u * 3 + 1]; az += copy[u * 3 + 2];
      }
      const n = en - s;
      positions[v * 3] = copy[v * 3] + (ax / n - copy[v * 3]) * amount;
      positions[v * 3 + 1] = copy[v * 3 + 1] + (ay / n - copy[v * 3 + 1]) * amount;
      positions[v * 3 + 2] = copy[v * 3 + 2] + (az / n - copy[v * 3 + 2]) * amount;
    }
  };
  relax(0.5);
  project(2);
  onProgress?.(0.85);
  relax(0.35);
  project(2);
  onProgress?.(0.95);

  // normals from the field gradient
  const normals = new Float32Array(vcount * 3);
  for (let v = 0; v < vcount; v++) {
    const x = positions[v * 3], y = positions[v * 3 + 1], z = positions[v * 3 + 2];
    const ps = near(x, y, z, tmp);
    const gx = fieldEval(ps, x + e, y, z) - fieldEval(ps, x - e, y, z);
    const gy = fieldEval(ps, x, y + e, z) - fieldEval(ps, x, y - e, z);
    const gz = fieldEval(ps, x, y, z + e) - fieldEval(ps, x, y, z - e);
    const l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
    normals[v * 3] = gx / l; normals[v * 3 + 1] = gy / l; normals[v * 3 + 2] = gz / l;
  }
  onProgress?.(1);
  return { positions, normals, indices, vertexCount: vcount };
}

function dist2(P: number[], a: number, b: number) {
  const dx = P[a * 3] - P[b * 3], dy = P[a * 3 + 1] - P[b * 3 + 1], dz = P[a * 3 + 2] - P[b * 3 + 2];
  return dx * dx + dy * dy + dz * dz;
}

/** Per-primitive "closeness" for every vertex: used for skin weights and region masks. */
export function primInfluence(prims: Prim[], positions: Float32Array, falloff: number, cb: (v: number, prim: number, w: number) => void) {
  const vcount = positions.length / 3;
  const ds = new Float64Array(prims.length);
  for (let v = 0; v < vcount; v++) {
    const x = positions[v * 3], y = positions[v * 3 + 1], z = positions[v * 3 + 2];
    let dmin = 1e9;
    for (let p = 0; p < prims.length; p++) {
      const pr = prims[p];
      if (pr.max[0] < x - falloff * 2 || pr.min[0] > x + falloff * 2 || pr.max[1] < y - falloff * 2 || pr.min[1] > y + falloff * 2 || pr.max[2] < z - falloff * 2 || pr.min[2] > z + falloff * 2) {
        ds[p] = 1e9;
        continue;
      }
      let d = primDist(pr, x, y, z);
      if (pr.sub) d = Math.abs(d);
      else if (d < 0) d = 0; // inside a primitive -> fully belongs to it
      ds[p] = d;
      if (d < dmin) dmin = d;
    }
    for (let p = 0; p < prims.length; p++) {
      const rel = ds[p] - dmin;
      if (rel >= falloff) continue;
      const t = 1 - rel / falloff;
      cb(v, p, t * t * t);
    }
  }
}
