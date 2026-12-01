import * as THREE from 'three';

// Uniforms shared by every cat material (base skin, fur shells, outline).
export function makeSharedUniforms() {
  return {
    uFurLength: { value: 0.03 },
    uDensity: { value: 420 },
    uClump: { value: 0.35 },
    uSoft: { value: 0.5 },
    uTip: { value: 0.35 },
    uGravity: { value: 0.3 },
    uBreath: { value: 0 },
    uSelRegion: { value: -1 },
    uSelGlow: { value: 0 },
    uPatternColor: { value: new THREE.Color('#3a2a22') },
    uPatternType: { value: 0 }, // 0 mackerel, 1 classic, 2 spotted, 3 ticked
    uPatternScale: { value: 1 },
    uPatternContrast: { value: 0.85 },
    uRim: { value: 0.35 },
    uRimColor: { value: new THREE.Color('#fff1dc') },
    uOutline: { value: 0.0045 },
    uOutlineAlpha: { value: 1 },
    uBrushPos: { value: new THREE.Vector3(0, -10, 0) },
    uBrushRadius: { value: 0 },
    uBrushColor: { value: new THREE.Color('#ffffff') },
    uTime: { value: 0 },
  };
}
export type SharedUniforms = ReturnType<typeof makeSharedUniforms>;

let rampTex: THREE.DataTexture | null = null;
/** Soft two-tone ramp for the toon shading. */
export function toonRamp() {
  if (rampTex) return rampTex;
  const n = 256;
  const data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1);
    const s = smooth(0.3, 0.66, x);
    const v = 0.46 + 0.54 * s + 0.05 * smooth(0.8, 1.0, x);
    const c = Math.min(255, Math.round(v * 235));
    data.set([c, c, c, 255], i * 4);
  }
  rampTex = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat);
  rampTex.minFilter = THREE.LinearFilter;
  rampTex.magFilter = THREE.LinearFilter;
  rampTex.needsUpdate = true;
  return rampTex;
}
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const NOISE_GLSL = /* glsl */ `
float lc_hash(vec3 p){ p = fract(p*0.3183099 + vec3(0.71,0.113,0.419)); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float lc_noise(vec3 x){
  vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(lc_hash(i+vec3(0,0,0)), lc_hash(i+vec3(1,0,0)), f.x),
                 mix(lc_hash(i+vec3(0,1,0)), lc_hash(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(lc_hash(i+vec3(0,0,1)), lc_hash(i+vec3(1,0,1)), f.x),
                 mix(lc_hash(i+vec3(0,1,1)), lc_hash(i+vec3(1,1,1)), f.x), f.y), f.z);
}
float lc_fbm(vec3 p){ return lc_noise(p)*0.6 + lc_noise(p*2.03+7.1)*0.3 + lc_noise(p*4.1+3.3)*0.1; }
`;

const PATTERN_GLSL = /* glsl */ `
uniform vec3 uPatternColor;
uniform float uPatternType;
uniform float uPatternScale;
uniform float uPatternContrast;
float lc_pattern(vec3 rest, vec2 stripe){
  float sc = uPatternScale;
  float warp = lc_fbm(rest*7.0*sc) - 0.5;
  float coord = stripe.x * 34.0 * sc + warp * 2.6;
  float band = 0.5 + 0.5*sin(coord);
  float s;
  if (uPatternType < 0.5) {            // mackerel: crisp narrow stripes
    s = smoothstep(0.62, 0.78, band);
  } else if (uPatternType < 1.5) {     // classic: wide swirled blotches
    float c2 = stripe.x * 17.0 * sc + (lc_fbm(rest*4.0*sc)-0.5)*6.0;
    float b2 = 0.5 + 0.5*sin(c2);
    s = smoothstep(0.42, 0.58, b2) * (0.65 + 0.35*smoothstep(0.75, 0.85, b2));
    s = max(s - smoothstep(0.86, 0.97, b2), 0.0);
  } else if (uPatternType < 2.5) {     // spotted: broken stripes
    float br = lc_noise(rest*vec3(26.0,30.0,26.0)*sc);
    s = smoothstep(0.55, 0.7, band) * smoothstep(0.45, 0.6, br);
  } else {                              // ticked: faint agouti mottling
    s = smoothstep(0.35, 0.95, lc_noise(rest*70.0*sc)) * 0.55;
  }
  return s * stripe.y * uPatternContrast;
}
`;

export interface FurMaterialOptions {
  shell?: number; // shell height 0..1 (undefined = base skin)
}

/** Base skin + fur shells share this material builder (MeshToonMaterial + injected code). */
export function makeFurMaterial(shared: SharedUniforms, opts: FurMaterialOptions = {}) {
  const isShell = opts.shell !== undefined;
  const mat = new THREE.MeshToonMaterial({
    color: 0xffffff,
    vertexColors: true,
    gradientMap: toonRamp(),
  });
  if (isShell) {
    mat.transparent = true;
    mat.depthWrite = false;
    mat.alphaTest = 0.01;
  }
  const shellUniform = { value: opts.shell ?? 0 };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, { uShell: shellUniform });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
attribute vec3 aRest; attribute float aFur; attribute vec3 aComb; attribute float aPattern;
attribute float aRegion; attribute float aBreath; attribute vec2 aStripe;
uniform float uShell; uniform float uFurLength; uniform float uGravity; uniform float uBreath;
uniform float uSelRegion;
varying vec3 vRest; varying float vPattern; varying vec2 vStripe; varying float vSel; varying float vFurLen; varying float vShellH;
varying vec3 vViewN; varying vec3 vObjPos; varying vec3 vCombV;`,
      )
      .replace(
        '#include <skinning_vertex>',
        /* glsl */ `#include <skinning_vertex>
{
  vec3 lcN = normalize(objectNormal);
  float lcLen = uFurLength * aFur;
  vFurLen = lcLen;
  vShellH = uShell;
  ${isShell ? /* glsl */ `
  vec3 lcComb = aComb;
  #ifdef USE_SKINNING
    lcComb = (skinMatrix * vec4(aComb, 0.0)).xyz;
  #endif
  float h = uShell;
  transformed += lcN * lcLen * h + lcComb * lcLen * h * h * 0.9 + vec3(0.0, -1.0, 0.0) * lcLen * h * h * uGravity;
  vCombV = normalize((modelViewMatrix * vec4(lcComb + lcN * 0.35 + vec3(0.0, -0.2, 0.0), 0.0)).xyz);
  ` : 'vCombV = vec3(0.0, 1.0, 0.0);'}
  transformed += lcN * uBreath * aBreath;
  vRest = aRest; vPattern = aPattern; vStripe = aStripe;
  vSel = (uSelRegion >= 0.0 && abs(aRegion - uSelRegion) < 0.5) ? 1.0 : 0.0;
  vObjPos = transformed;
}`,
      )
      .replace(
        '#include <fog_vertex>',
        /* glsl */ `#include <fog_vertex>
vViewN = normalize(normalMatrix * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
uniform float uShell; uniform float uDensity; uniform float uClump; uniform float uSoft; uniform float uTip;
uniform float uRim; uniform vec3 uRimColor; uniform float uSelGlow; uniform float uTime;
uniform vec3 uBrushPos; uniform float uBrushRadius; uniform vec3 uBrushColor;
varying vec3 vRest; varying float vPattern; varying vec2 vStripe; varying float vSel; varying float vFurLen; varying float vShellH;
varying vec3 vViewN; varying vec3 vObjPos; varying vec3 vCombV;
${NOISE_GLSL}
${PATTERN_GLSL}`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
{
  float pat = lc_pattern(vRest, vStripe) * vPattern;
  diffuseColor.rgb = mix(diffuseColor.rgb, uPatternColor, pat);
  ${isShell ? /* glsl */ `
  if (vFurLen < 0.0012) discard;
  float lcD = uDensity;
  float n1 = lc_noise(vRest * lcD);
  float n2 = lc_noise(vRest * lcD * 0.23 + 11.0);
  float strand = mix(n1, n2, uClump) ;
  strand = mix(strand, strand*0.6 + 0.4, uSoft*0.5);
  float h = vShellH;
  float lcA = clamp((strand - h) * (2.2 + 5.0*(1.0-uSoft)) + 0.1, 0.0, 1.0) * (1.0 - h*0.35);
  if (lcA < 0.01) discard;
  diffuseColor.a = lcA;
  // per-strand colour variation, depth toward the roots, lighter tips
  float lcSv = lc_hash(floor(vRest * lcD * 0.5));
  diffuseColor.rgb *= 0.93 + 0.14 * lcSv;
  diffuseColor.rgb *= mix(0.8, 1.0, smoothstep(0.0, 0.7, h));
  diffuseColor.rgb = mix(diffuseColor.rgb, min(diffuseColor.rgb*1.45 + 0.06, vec3(1.0)), h*h*uTip);
  ` : /* glsl */ `
  diffuseColor.rgb *= 0.86;
  `}
}`,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `{
  vec3 lcV = normalize(vViewPosition);
  float lcRim = pow(1.0 - clamp(dot(normalize(vViewN), lcV), 0.0, 1.0), 2.6);
  outgoingLight += uRimColor * lcRim * uRim * (0.4 + 0.6*diffuseColor.rgb);
  ${isShell ? /* glsl */ `
  #if NUM_DIR_LIGHTS > 0
  {
    vec3 lcL = directionalLights[0].direction;
    vec3 lcH = normalize(lcL + lcV);
    float lcTH = dot(normalize(vCombV), lcH);
    float lcSheen = pow(sqrt(max(0.0, 1.0 - lcTH * lcTH)), 48.0);
    outgoingLight += directionalLights[0].color * lcSheen * 0.07 * vShellH * (0.5 + diffuseColor.rgb);
  }
  #endif
  ` : ''}
  float lcSel = vSel * uSelGlow;
  outgoingLight = mix(outgoingLight, outgoingLight*0.75 + vec3(1.0,0.62,0.35)*0.45, lcSel*0.55);
  if (uBrushRadius > 0.0) {
    float bd = distance(vObjPos, uBrushPos);
    float ring = smoothstep(uBrushRadius*0.86, uBrushRadius*0.94, bd) * (1.0 - smoothstep(uBrushRadius*0.98, uBrushRadius*1.04, bd));
    float inner = 1.0 - smoothstep(0.0, uBrushRadius, bd);
    outgoingLight = mix(outgoingLight, uBrushColor, ring*0.85 + inner*0.08);
  }
}
#include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => (isShell ? 'lc-fur-shell' : 'lc-fur-base');
  (mat as any).lcShell = shellUniform;
  return mat;
}

/** Inverted-hull outline: back faces pushed out along the normal, tinted from the coat colour. */
export function makeOutlineMaterial(shared: SharedUniforms) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, side: THREE.BackSide });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
uniform float uOutline; uniform float uBreath; attribute float aBreath;`)
      .replace(
        '#include <skinning_vertex>',
        `#include <skinning_vertex>
#ifdef USE_SKINNING
  vec3 lcON = normalize((skinMatrix * vec4(normal, 0.0)).xyz);
#else
  vec3 lcON = normalize(normal);
#endif
transformed += lcON * (uOutline + uBreath * aBreath);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uOutlineAlpha;`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
diffuseColor.rgb = mix(vec3(0.16,0.11,0.13), diffuseColor.rgb*0.28 + vec3(0.05,0.03,0.05), 0.55);`,
      );
  };
  mat.customProgramCacheKey = () => 'lc-outline';
  return mat;
}

// ---------------------------------------------------------------------------
// Eyes: procedural iris, slit pupil, glints and eyelids, all in one shader.
export function makeEyeMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uIris: { value: new THREE.Color('#c9b42c') },
      uIris2: { value: new THREE.Color('#6f8a1e') },
      uPupil: { value: 0.5 },
      uSlit: { value: 0.6 },
      uLidTop: { value: 0.55 },
      uLidBottom: { value: 0.62 },
      uTilt: { value: 0.12 },
      uLidColor: { value: new THREE.Color('#ffffff') },
      uShine: { value: 1 },
      uSide: { value: 1 },
      uLook: { value: new THREE.Vector2() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocal; varying vec3 vViewN; varying vec3 vViewPos;
      void main(){
        vLocal = position;
        vViewN = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uIris; uniform vec3 uIris2; uniform float uPupil; uniform float uSlit;
      uniform float uLidTop; uniform float uLidBottom; uniform float uTilt; uniform vec3 uLidColor; uniform float uShine; uniform float uSide; uniform vec2 uLook;
      varying vec3 vLocal; varying vec3 vViewN; varying vec3 vViewPos;
      ${NOISE_GLSL}
      void main(){
        vec3 p = normalize(vLocal);
        float ct = cos(uTilt*uSide), st = sin(uTilt*uSide);
        vec2 q = vec2(ct*p.x - st*p.y, st*p.x + ct*p.y);
        vec2 ip = p.xy - uLook;
        float r = length(ip);
        float front = step(0.0, p.z);
        // iris
        float irisR = 0.95;
        float ang = atan(ip.y, ip.x);
        float fib = lc_noise(vec3(ang*9.0, r*14.0, 3.0));
        vec3 iris = mix(uIris, uIris2, smoothstep(0.08, irisR, r) * 0.85);
        iris = mix(iris, iris*1.35 + 0.05, smoothstep(0.5, 0.0, r) * 0.45);
        iris *= 0.82 + 0.36*fib;
        iris = mix(iris, iris*0.35, smoothstep(irisR-0.16, irisR, r));          // limbal ring
        vec3 col = mix(iris, vec3(0.94,0.9,0.82), smoothstep(irisR, irisR+0.02, r) * front);
        // pupil (slit <-> round)
        float pw = mix(0.36, 0.1, uSlit) * (0.45 + 0.9*uPupil);
        float ph = mix(0.36, 0.7, uSlit) * (0.75 + 0.4*uPupil);
        vec2 pp = vec2(ip.x/pw, ip.y/ph);
        float pd = length(pp);
        float pupil = (1.0 - smoothstep(0.92, 1.04, pd)) * front;
        col = mix(col, vec3(0.02,0.015,0.02), pupil);
        col = mix(col, col*0.6, smoothstep(1.5, 1.0, pd) * (1.0-pupil) * 0.5 * front);
        // fake lighting + glints (view space)
        vec3 N = normalize(vViewN);
        vec3 V = normalize(-vViewPos);
        vec3 R = reflect(-V, N);
        float g1 = pow(max(dot(R, normalize(vec3(-0.45, 0.6, 0.65))), 0.0), 140.0);
        float g2 = pow(max(dot(R, normalize(vec3(0.5, -0.25, 0.8))), 0.0), 90.0);
        float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        col *= 0.78 + 0.32*max(dot(N, normalize(vec3(-0.3,0.6,0.7))), 0.0);
        col += vec3(1.0) * (g1*1.6 + g2*0.5) * uShine + fres*0.18*uShine;
        // eyelids
        float top = uLidTop - 0.32*q.x*q.x;
        float bot = -uLidBottom + 0.22*q.x*q.x;
        float lidT = smoothstep(top - 0.015, top + 0.015, q.y);
        float lidB = 1.0 - smoothstep(bot - 0.015, bot + 0.015, q.y);
        float lid = max(lidT, lidB);
        float lash = (1.0 - smoothstep(0.0, 0.06, abs(q.y - top))) * (1.0 - lidT*0.4) + (1.0 - smoothstep(0.0, 0.035, abs(q.y - bot)))*0.7;
        vec3 lidCol = uLidColor * (0.72 + 0.32*max(dot(N, normalize(vec3(-0.3,0.7,0.6))), 0.0));
        col = mix(col, vec3(0.08,0.05,0.06), clamp(lash,0.0,1.0)*0.85*front);
        col = mix(col, lidCol, lid);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}
