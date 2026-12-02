import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { PhysicsLike } from './physicsApi';

let envRampTex: THREE.DataTexture | null = null;
/** Three-tone ramp for the painterly town look. */
export function envRamp() {
  if (envRampTex) return envRampTex;
  const n = 64;
  const d = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1);
    const s1 = smooth(0.36, 0.46, x), s2 = smooth(0.62, 0.72, x);
    const v = 0.56 + 0.3 * s1 + 0.14 * s2;
    const c = Math.round(Math.min(1, v) * 255);
    d.set([c, c, c, 255], i * 4);
  }
  envRampTex = new THREE.DataTexture(d, n, 1, THREE.RGBAFormat);
  envRampTex.minFilter = envRampTex.magFilter = THREE.LinearFilter;
  envRampTex.needsUpdate = true;
  return envRampTex;
}
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Shared uniforms: anything between the camera and the cat turns see-through. */
export const CUT = {
  uCutCam: { value: new THREE.Vector3() },
  uCutCat: { value: new THREE.Vector3(0, -100, 0) },
  uCutFloor: { value: -100 },
  uCutOn: { value: 0 },
};

export function withCutout<T extends THREE.Material>(m: T): T {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    Object.assign(sh.uniforms, CUT);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLcW;')
      .replace('#include <project_vertex>', `#include <project_vertex>
      #ifdef USE_INSTANCING
        vLcW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
      #else
        vLcW = (modelMatrix * vec4(transformed, 1.0)).xyz;
      #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
      uniform vec3 uCutCam; uniform vec3 uCutCat; uniform float uCutFloor; uniform float uCutOn; varying vec3 vLcW;`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (uCutOn > 0.5) {
        vec3 lcD = uCutCat - uCutCam; float lcL = length(lcD); vec3 lcDir = lcD / max(lcL, 1e-4);
        vec3 lcP = vLcW - uCutCam; float lcT = dot(lcP, lcDir);
        if (lcT > 0.02 && lcT < lcL - 0.22 && vLcW.y > uCutFloor) {
          float lcDist = length(lcP - lcDir * lcT);
          float lcR = mix(0.32, 0.7, clamp(lcT / lcL, 0.0, 1.0));
          // fully open in the middle, a soft dithered rim at the edge
          float lcK = 1.0 - smoothstep(lcR * 0.78, lcR, lcDist);
          float lcN = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (lcN < lcK) discard;
        }
      }`);
  };
  const key = m.customProgramCacheKey?.bind(m);
  m.customProgramCacheKey = () => (key ? key() : '') + '|lc-cut';
  return m;
}

const matCache = new Map<string, THREE.Material>();
export function toon(color: string | number, opts: { map?: THREE.Texture; transparent?: boolean; opacity?: number; emissive?: string; side?: THREE.Side } = {}) {
  const key = `${color}|${opts.map?.uuid ?? ''}|${opts.opacity ?? 1}|${opts.emissive ?? ''}|${opts.side ?? 0}`;
  let m = matCache.get(key);
  if (!m) {
    const mm = new THREE.MeshToonMaterial({ color, gradientMap: envRamp(), map: opts.map ?? null, side: opts.side ?? THREE.FrontSide });
    if (opts.transparent || (opts.opacity ?? 1) < 1) {
      mm.transparent = true;
      mm.opacity = opts.opacity ?? 0.5;
      mm.depthWrite = false;
    }
    if (opts.emissive) mm.emissive.set(opts.emissive);
    m = withCutout(mm);
    matCache.set(key, m);
  }
  return m;
}

// ---- canvas textures ----------------------------------------------------------
export const FONT = '"M PLUS Rounded 1c", "Hiragino Maru Gothic ProN", "Yu Gothic", sans-serif';

export function canvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, repeat = false) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function signTex(text: string, sub: string, bg: string, fg: string, w = 1024, h = 256, accent?: string) {
  return canvasTex(w, h, (ctx) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    if (accent) {
      ctx.fillStyle = accent;
      ctx.fillRect(0, h - h * 0.12, w, h * 0.12);
    }
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(h * (sub ? 0.46 : 0.58))}px ${FONT}`;
    ctx.fillText(text, w / 2, sub ? h * 0.4 : h * 0.5, w * 0.92);
    if (sub) {
      ctx.font = `700 ${Math.round(h * 0.17)}px ${FONT}`;
      ctx.globalAlpha = 0.8;
      ctx.fillText(sub, w / 2, h * 0.76, w * 0.9);
      ctx.globalAlpha = 1;
    }
  });
}

export function noiseTex(base: string, spots: string[], size = 256, density = 0.5, tile?: { line: string; every: number }) {
  return canvasTex(size, size, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const n = Math.round(w * h * 0.02 * density);
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = spots[Math.floor(rnd() * spots.length)];
      ctx.globalAlpha = 0.18 + rnd() * 0.3;
      const r = 0.5 + rnd() * 1.6;
      ctx.beginPath();
      ctx.arc(rnd() * w, rnd() * h, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (tile) {
      ctx.strokeStyle = tile.line;
      ctx.lineWidth = 2;
      for (let i = 0; i <= w; i += w / tile.every) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
      }
    }
  }, true);
}

// ---- builder ---------------------------------------------------------------------
interface StaticPart { geo: THREE.BufferGeometry; mat: THREE.Material; cast: boolean }

/** Collects static meshes (merged per material at the end) and their colliders. */
export class Builder {
  group = new THREE.Group();
  private parts: StaticPart[] = [];

  constructor(public phys: PhysicsLike) {}

  /** Box by centre + full size. `collide` = true or a surface tag. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, mat: THREE.Material, opts: { collide?: boolean | string; yaw?: number; cast?: boolean; rot?: THREE.Euler; sharp?: boolean } = {}) {
    // soft bevelled edges everywhere (catches light like real objects); tiny or huge boxes stay plain
    const mn = Math.min(w, h, d), mx = Math.max(w, h, d);
    const g = !opts.sharp && mn >= 0.03 && mx < 40
      ? new RoundedBoxGeometry(w, h, d, 2, Math.min(0.03, mn * 0.22))
      : new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    if (opts.rot) q.setFromEuler(opts.rot);
    else if (opts.yaw) q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), opts.yaw);
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(m);
    this.parts.push({ geo: g, mat, cast: opts.cast ?? true });
    if (opts.collide) this.phys.box(x, y, z, w / 2, h / 2, d / 2, typeof opts.collide === 'string' ? opts.collide : undefined, opts.yaw ?? 0, opts.rot ? q : undefined);
  }

  /** Box by min/max corners (axis aligned). */
  aabb(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, mat: THREE.Material, collide: boolean | string = true, cast = true) {
    this.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, mat, { collide, cast });
  }

  cyl(x: number, y: number, z: number, rTop: number, rBot: number, h: number, mat: THREE.Material, opts: { collide?: boolean | string; seg?: number; cast?: boolean; rot?: THREE.Euler } = {}) {
    const g = new THREE.CylinderGeometry(rTop, rBot, h, opts.seg ?? 32);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(opts.rot ?? new THREE.Euler()), new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(m);
    this.parts.push({ geo: g, mat, cast: opts.cast ?? true });
    if (opts.collide) this.phys.cylinder(x, y, z, h / 2, Math.max(rTop, rBot), typeof opts.collide === 'string' ? opts.collide : undefined);
  }

  sphere(x: number, y: number, z: number, r: number, mat: THREE.Material, sx = 1, sy = 1, sz = 1, cast = true) {
    const g = new THREE.SphereGeometry(r, 28, 20);
    g.scale(sx, sy, sz);
    g.translate(x, y, z);
    this.parts.push({ geo: g, mat, cast });
  }

  /** Arbitrary geometry already in world space. */
  geo(g: THREE.BufferGeometry, mat: THREE.Material, cast = true) {
    this.parts.push({ geo: g, mat, cast });
  }

  /** Separate (non merged) mesh, e.g. textured signs or animated parts. */
  mesh(g: THREE.BufferGeometry, mat: THREE.Material, pos: THREE.Vector3, rotY = 0, cast = false) {
    const m = new THREE.Mesh(g, mat);
    m.position.copy(pos);
    m.rotation.y = rotY;
    m.castShadow = cast;
    m.receiveShadow = true;
    this.group.add(m);
    return m;
  }

  /** Flat textured plane (sign, poster, window). Faces +Z after yaw. */
  plane(w: number, h: number, mat: THREE.Material, pos: THREE.Vector3, rotY = 0, rotX = 0) {
    const g = new THREE.PlaneGeometry(w, h);
    const m = new THREE.Mesh(g, mat);
    m.position.copy(pos);
    m.rotation.set(rotX, rotY, 0, 'YXZ');
    m.receiveShadow = true;
    this.group.add(m);
    return m;
  }

  finish() {
    const buckets = new Map<THREE.Material, { cast: THREE.BufferGeometry[]; nocast: THREE.BufferGeometry[] }>();
    for (const p of this.parts) {
      let b = buckets.get(p.mat);
      if (!b) buckets.set(p.mat, (b = { cast: [], nocast: [] }));
      const g = p.geo.index ? p.geo : p.geo;
      if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
      (p.cast ? b.cast : b.nocast).push(g.index ? g : g);
    }
    for (const [mat, b] of buckets) {
      for (const [list, cast] of [[b.cast, true], [b.nocast, false]] as const) {
        if (!list.length) continue;
        const norm = list.map((g) => (g.index ? g.toNonIndexed() : g));
        for (const g of norm) for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
        const merged = mergeGeometries(norm, false);
        if (!merged) continue;
        const m = new THREE.Mesh(merged, mat);
        m.castShadow = cast;
        m.receiveShadow = true;
        m.matrixAutoUpdate = false;
        m.updateMatrix();
        this.group.add(m);
      }
    }
    this.parts = [];
  }
}

/** Plane with UVs scaled so a texture tiles every `tile` metres. */
export function tiledPlane(w: number, d: number, tile: number) {
  const g = new THREE.PlaneGeometry(w, d);
  g.rotateX(-Math.PI / 2);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / tile), uv.getY(i) * (d / tile));
  return g;
}
