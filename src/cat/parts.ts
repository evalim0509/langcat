import * as THREE from 'three';
import { EYE_CENTER, EYE_RADIUS, BONES } from './anatomy';
import type { CatRig, EffParams } from './catRig';
import { makeEyeMaterial, toonRamp } from './materials';
import { CatParams, col, num } from './params';

/** Eyes, nose, mouth and whiskers: separate meshes riding on the head bone. */
export class CatParts {
  headGroup = new THREE.Group();
  eyes: THREE.Mesh[] = [];
  eyeMats: THREE.ShaderMaterial[] = [];
  nose: THREE.Mesh;
  mouth: THREE.Mesh;
  mouthOpen: THREE.Mesh;
  whiskers: THREE.Mesh;
  whiskerMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, vertexColors: true, depthWrite: false });
  noseMat = new THREE.MeshStandardMaterial({ color: '#e79a9f', roughness: 0.38, metalness: 0 });
  /** blink 0 = open, 1 = closed; look = iris offset */
  blink = 0;
  squint = 0;
  look = new THREE.Vector2();
  private eyeBase: THREE.Vector3[] = [new THREE.Vector3(), new THREE.Vector3()];
  private whiskerKey = '';
  private lidColor = new THREE.Color();

  constructor(private rig: CatRig) {
    for (const s of [1, -1]) {
      const m = makeEyeMaterial();
      m.uniforms.uSide.value = s;
      const e = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), m);
      e.name = s > 0 ? 'eyeL' : 'eyeR';
      this.eyes.push(e);
      this.eyeMats.push(m);
      this.headGroup.add(e);
    }
    this.nose = new THREE.Mesh(noseGeometry(), this.noseMat);
    this.headGroup.add(this.nose);
    const mouthMat = new THREE.MeshBasicMaterial({ color: '#3a2328' });
    this.mouth = new THREE.Mesh(mouthGeometry(), mouthMat);
    this.headGroup.add(this.mouth);
    this.mouthOpen = new THREE.Mesh(
      new THREE.SphereGeometry(1, 20, 14),
      new THREE.MeshToonMaterial({ color: '#7a3540', gradientMap: toonRamp() }),
    );
    this.mouthOpen.scale.set(0.001, 0.001, 0.001);
    this.headGroup.add(this.mouthOpen);
    this.whiskers = new THREE.Mesh(new THREE.BufferGeometry(), this.whiskerMat);
    this.whiskers.renderOrder = 50;
    this.headGroup.add(this.whiskers);
  }

  update(e: EffParams, p: CatParams) {
    const rig = this.rig;
    const hi = BONES.findIndex((b) => b.name === 'head');
    const G = rig.G[hi];
    const J = rig.jointsNow[hi];
    const hs = e.head;
    // eyes: rest centre + spacing/height offsets, then head customisation
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? 1 : -1;
      const c = new THREE.Vector3(EYE_CENTER[0] * s + s * e.eyeSpacing * 0.012, EYE_CENTER[1] + e.eyeHeight * 0.012, EYE_CENTER[2]);
      this.eyeBase[i].copy(c);
      c.applyMatrix4(G).sub(J);
      const eye = this.eyes[i];
      eye.position.copy(c);
      const r = EYE_RADIUS * e.eye * hs * 0.985;
      eye.scale.setScalar(r);
      const dir = new THREE.Vector3(0.3 * s, 0.05, 1).normalize();
      eye.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      const m = this.eyeMats[i];
      m.uniforms.uIris.value.set(col(p, i === 0 ? 'irisL' : 'irisR'));
      m.uniforms.uIris2.value.copy(m.uniforms.uIris.value).multiplyScalar(0.55).lerp(new THREE.Color('#3a4a10'), 0.25);
      m.uniforms.uSlit.value = num(p, 'pupilSlit');
      m.uniforms.uPupil.value = num(p, 'pupilSize');
      m.uniforms.uShine.value = num(p, 'eyeShine');
      m.uniforms.uTilt.value = num(p, 'eyeTilt');
    }
    // nose
    const pos = new THREE.Vector3(), nrm = new THREE.Vector3();
    rig.anchor('nose', pos, nrm);
    const ns = num(p, 'noseSize') * hs;
    this.nose.position.copy(pos).addScaledVector(nrm, 0.002 * ns).sub(J);
    this.nose.scale.setScalar(ns);
    this.nose.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0.45, 1).normalize());
    this.noseMat.color.set(col(p, 'noseColor'));
    // mouth
    rig.anchor('mouth', pos, nrm);
    this.mouth.position.copy(pos).addScaledVector(nrm, 0.0015).sub(J);
    this.mouth.scale.setScalar(hs);
    this.mouthOpen.position.copy(pos).addScaledVector(nrm, -0.006).sub(J);
    // whiskers
    const key = [num(p, 'whiskerCount'), num(p, 'whiskerLength'), num(p, 'whiskerDroop'), col(p, 'whiskerColor'), hs.toFixed(3)].join();
    const wpos: THREE.Vector3[] = [];
    for (const n of ['whiskerL', 'whiskerR', 'browL', 'browR']) {
      rig.anchor(n, pos, nrm);
      wpos.push(pos.clone().sub(J));
    }
    if (key !== this.whiskerKey || true) {
      this.whiskerKey = key;
      this.whiskers.geometry.dispose();
      this.whiskers.geometry = whiskerGeometry(
        wpos, Math.round(num(p, 'whiskerCount')), num(p, 'whiskerLength') * hs, num(p, 'whiskerDroop'), new THREE.Color(col(p, 'whiskerColor')),
      );
    }
    this.updateColors();
  }

  updateColors() {
    const rig = this.rig;
    // eyelid colour = fur colour around each eye
    for (let i = 0; i < 2; i++) {
      rig.averageColor(['head', 'cheeks', 'muzzle'], this.eyeBase[i], EYE_RADIUS * 2.1, this.lidColor);
      this.eyeMats[i].uniforms.uLidColor.value.copy(this.lidColor).multiplyScalar(0.9);
    }
  }

  /** per-frame: blink, squint, look */
  animate(eyeOpen: number) {
    for (const m of this.eyeMats) {
      m.uniforms.uLook.value.copy(this.look);
      const open = eyeOpen * (1 - this.blink) * (1 - this.squint * 0.55);
      m.uniforms.uLidTop.value = -0.18 + 1.08 * open;
      m.uniforms.uLidBottom.value = 0.3 + 0.5 * Math.min(1, open * 1.3) - this.squint * 0.18;
    }
  }
}

function noseGeometry() {
  // rounded inverted triangle
  const g = new THREE.SphereGeometry(1, 28, 18);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const w = 0.55 + 0.45 * (y * 0.5 + 0.5); // wider at the top
    x *= w * 0.0195;
    y *= 0.0125;
    z *= 0.0095;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

function mouthGeometry() {
  // the classic "ω" line under the nose
  const pts: THREE.Vector3[] = [];
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = (t - 0.5) * 0.034;
    const u = Math.abs(x) / 0.017;
    const y = -0.0045 * Math.sin(u * Math.PI) - 0.001 * (1 - u);
    pts.push(new THREE.Vector3(x, y - 0.002, -u * u * 0.004));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const g = new THREE.TubeGeometry(curve, 40, 0.0011, 5, false);
  // vertical philtrum line
  const ph = new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(0, 0.012, 0.002), new THREE.Vector3(0, -0.002, 0)), 2, 0.0009, 5, false);
  return mergeGeoms([g, ph]);
}

function whiskerGeometry(anchors: THREE.Vector3[], count: number, length: number, droop: number, color: THREE.Color) {
  const geoms: THREE.BufferGeometry[] = [];
  const addWhisker = (start: THREE.Vector3, dir: THREE.Vector3, len: number, curl: number, thick: number) => {
    const pts: THREE.Vector3[] = [];
    const n = 10;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = start.clone().addScaledVector(dir, len * t);
      p.y -= curl * len * t * t * 0.35;
      pts.push(p);
    }
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, thick, 4, false);
    // fade the tip
    const cnt = g.getAttribute('position').count;
    const c = new Float32Array(cnt * 4);
    const segs = 17, radial = 5;
    for (let i = 0; i < cnt; i++) {
      const t = Math.floor(i / radial) / (segs - 1);
      c[i * 4] = color.r; c[i * 4 + 1] = color.g; c[i * 4 + 2] = color.b; c[i * 4 + 3] = 1 - t * t * 0.85;
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 4));
    geoms.push(g);
  };
  for (let side = 0; side < 2; side++) {
    const s = side === 0 ? 1 : -1;
    const a = anchors[side];
    for (let i = 0; i < count; i++) {
      const f = count > 1 ? i / (count - 1) : 0.5;
      const start = a.clone().add(new THREE.Vector3(-s * 0.004 * f, -0.008 * f + 0.003, -0.003 * f));
      const dir = new THREE.Vector3(s * 1, 0.22 - f * 0.42, 0.25 - f * 0.12).normalize();
      addWhisker(start, dir, 0.17 * length * (1 - 0.15 * Math.abs(f - 0.4)), 0.35 + droop * 0.6, 0.0011);
    }
    // two short brow whiskers
    if (count > 0) {
      const b = anchors[2 + side];
      for (let i = 0; i < 2; i++) {
        const dir = new THREE.Vector3(s * 0.55, 1, 0.45 - i * 0.2).normalize();
        addWhisker(b.clone().add(new THREE.Vector3(s * i * 0.008, 0, 0)), dir, 0.045 * length, -0.2 + droop * 0.6, 0.0007);
      }
    }
  }
  if (!geoms.length) return new THREE.BufferGeometry();
  return mergeGeoms(geoms);
}

export function mergeGeoms(list: THREE.BufferGeometry[]) {
  // tiny merge (avoids importing BufferGeometryUtils)
  const nonIdx = list.map((g) => (g.index ? g.toNonIndexed() : g));
  let total = 0;
  for (const g of nonIdx) total += g.getAttribute('position').count;
  const out = new THREE.BufferGeometry();
  const names = Object.keys(nonIdx[0].attributes);
  for (const name of names) {
    const size = nonIdx[0].getAttribute(name).itemSize;
    const arr = new Float32Array(total * size);
    let o = 0;
    for (const g of nonIdx) {
      const a = g.getAttribute(name);
      if (!a) continue;
      arr.set(a.array as Float32Array, o);
      o += a.count * size;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  return out;
}
