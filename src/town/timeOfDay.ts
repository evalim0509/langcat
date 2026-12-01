import * as THREE from 'three';

export type TOD = 'day' | 'evening' | 'night';

interface Preset {
  top: string; horizon: string; cloud: string;
  sun: string; sunI: number; sunDir: [number, number, number]; disc: number;
  hemiSky: string; hemiGround: string; hemiI: number;
  fill: string; fillI: number;
  fog: string; fogNear: number; fogFar: number;
  stars: number; lamps: number; exposure: number;
}

const PRESETS: Record<TOD, Preset> = {
  day: {
    top: '#4aa3ec', horizon: '#d9f0ff', cloud: '#ffffff',
    sun: '#fff1d6', sunI: 2.3, sunDir: [0.45, 0.8, 0.4], disc: 0.6,
    hemiSky: '#d6ecff', hemiGround: '#e9d6b6', hemiI: 1.15,
    fill: '#fff4e6', fillI: 0.75,
    fog: '#dcefff', fogNear: 28, fogFar: 80,
    stars: 0, lamps: 0, exposure: 1.05,
  },
  evening: {
    top: '#3b4d8f', horizon: '#ffb47a', cloud: '#ffc8a8',
    sun: '#ffa868', sunI: 1.65, sunDir: [-0.82, 0.2, 0.5], disc: 1.0,
    hemiSky: '#94a3d8', hemiGround: '#c99878', hemiI: 0.8,
    fill: '#ffd2b0', fillI: 0.35,
    fog: '#e3a587', fogNear: 20, fogFar: 72,
    stars: 0.2, lamps: 0.75, exposure: 1.0,
  },
  night: {
    top: '#0a1330', horizon: '#26385f', cloud: '#3e4c74',
    sun: '#b4c4ff', sunI: 0.55, sunDir: [-0.3, 0.75, -0.55], disc: 0.4,
    hemiSky: '#3d4e7c', hemiGround: '#1b2133', hemiI: 0.6,
    fill: '#8ea4ff', fillI: 0.12,
    fog: '#17223f', fogNear: 16, fogFar: 62,
    stars: 1, lamps: 1, exposure: 1.1,
  },
};

export interface Lights {
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  fill: THREE.DirectionalLight;
  sky: THREE.ShaderMaterial;
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  /** emissive materials that glow at night (windows, bulbs, signs) */
  glow: { mat: THREE.MeshToonMaterial | THREE.MeshBasicMaterial; color: THREE.Color; k: number }[];
  pools: THREE.Mesh[]; // fake light pools under lamps
  points: { light: THREE.PointLight; max: number }[];
}

/** Blends the town between day, evening and night. */
export class TimeOfDay {
  tod: TOD = 'day';
  private cur: any;
  private target: Preset;
  sunDir = new THREE.Vector3(0.45, 0.8, 0.4).normalize();

  constructor(private L: Lights) {
    this.target = PRESETS.day;
    this.cur = this.materialise(PRESETS.day);
    this.apply(1);
  }

  private materialise(p: Preset) {
    return {
      top: new THREE.Color(p.top), horizon: new THREE.Color(p.horizon), cloud: new THREE.Color(p.cloud),
      sun: new THREE.Color(p.sun), sunI: p.sunI, sunDir: new THREE.Vector3(...p.sunDir).normalize(), disc: p.disc,
      hemiSky: new THREE.Color(p.hemiSky), hemiGround: new THREE.Color(p.hemiGround), hemiI: p.hemiI,
      fill: new THREE.Color(p.fill), fillI: p.fillI,
      fog: new THREE.Color(p.fog), fogNear: p.fogNear, fogFar: p.fogFar,
      stars: p.stars, lamps: p.lamps, exposure: p.exposure,
    };
  }

  set(t: TOD, instant = false) {
    this.tod = t;
    this.target = PRESETS[t];
    if (instant) { this.cur = this.materialise(this.target); this.apply(1); }
  }

  update(dt: number) {
    this.apply(1 - Math.pow(0.15, dt));
  }

  private apply(a: number) {
    const c = this.cur, t: any = this.materialise(this.target), L = this.L;
    for (const k of Object.keys(c)) {
      if (c[k] instanceof THREE.Color) c[k].lerp(t[k], a);
      else if (c[k] instanceof THREE.Vector3) c[k].lerp(t[k], a).normalize();
      else c[k] += (t[k] - c[k]) * a;
    }
    this.sunDir.copy(c.sunDir);
    L.sun.color.copy(c.sun);
    L.sun.intensity = c.sunI;
    L.hemi.color.copy(c.hemiSky);
    L.hemi.groundColor.copy(c.hemiGround);
    L.hemi.intensity = c.hemiI;
    L.fill.color.copy(c.fill);
    L.fill.intensity = c.fillI;
    const fog = L.scene.fog as THREE.Fog;
    fog.color.copy(c.fog);
    fog.near = c.fogNear;
    fog.far = c.fogFar;
    (L.scene.background as THREE.Color).copy(c.horizon);
    L.renderer.toneMappingExposure = c.exposure;
    const u = L.sky.uniforms;
    u.uTop.value.copy(c.top);
    u.uHorizon.value.copy(c.horizon);
    u.uCloud.value.copy(c.cloud);
    u.uSunDir.value.copy(c.sunDir);
    u.uSunColor.value.copy(c.sun);
    u.uStars.value = c.stars;
    u.uDisc.value = c.disc;
    u.uNight.value = Math.max(0, c.stars);
    for (const g of L.glow) {
      const m = g.mat as any;
      if (m.emissive) m.emissive.copy(g.color).multiplyScalar(c.lamps * g.k);
      else (m.color as THREE.Color).copy(g.color).multiplyScalar(0.35 + 0.65 * c.lamps * g.k);
    }
    for (const p of L.pools) ((p.material as THREE.MeshBasicMaterial).opacity = 0.42 * c.lamps);
    for (const p of L.points) p.light.intensity = p.max * c.lamps;
  }
}

/** Sky dome shader with sun/moon disc, clouds and stars. */
export function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uTime: { value: 0 },
      uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uCloud: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color() },
      uStars: { value: 0 }, uDisc: { value: 0.6 }, uNight: { value: 0 },
    },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uCloud;
      uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uStars; uniform float uDisc; uniform float uNight;
      varying vec3 vP;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      void main(){
        vec3 d = normalize(vP);
        float y = d.y;
        vec3 c = mix(uHorizon, uTop, smoothstep(-0.02, 0.55, y));
        // glow around the sun / moon
        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        c += uSunColor * pow(sd, 18.0) * 0.35 * (1.0 - uNight * 0.6);
        float disc = smoothstep(0.9993 - uDisc * 0.0007, 0.9997 - uDisc * 0.0003, sd);
        c = mix(c, uSunColor * (1.4 - uNight * 0.3) + 0.1, disc);
        // stars
        if (uStars > 0.01) {
          vec2 sp = d.xz / (0.25 + max(y, 0.0)) * 60.0;
          float st = step(0.985, h(floor(sp))) * smoothstep(0.08, 0.35, y);
          float tw = 0.6 + 0.4 * sin(uTime * 2.0 + h(floor(sp) + 3.0) * 30.0);
          c += vec3(1.0, 0.97, 0.9) * st * tw * uStars * (1.0 - disc);
        }
        // soft painterly clouds
        vec2 uv = d.xz / (0.3 + max(y, 0.0)) * 1.2 + vec2(uTime * 0.003, 0.0);
        float cl = n(uv * 1.2) * 0.6 + n(uv * 2.6) * 0.3 + n(uv * 5.3) * 0.1;
        cl = smoothstep(0.55, 0.78, cl) * smoothstep(0.02, 0.3, y);
        c = mix(c, uCloud, cl * (0.85 - uNight * 0.45));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}
