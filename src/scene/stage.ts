import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export interface StageOptions {
  canvas: HTMLCanvasElement;
}

/** Renderer, camera, lights, sky and the round studio platform. */
export class Stage {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  catHolder = new THREE.Group();
  sun: THREE.DirectionalLight;
  platform: THREE.Group;
  sky: THREE.Mesh;
  skyUniforms = {
    uTop: { value: new THREE.Color('#5fb0f0') },
    uMid: { value: new THREE.Color('#a9dcff') },
    uBottom: { value: new THREE.Color('#fff4df') },
    uTime: { value: 0 },
  };
  private camTarget = new THREE.Vector3(0, 0.48, 0);
  private camGoal: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
  /** screen area covered by UI panels (px); the camera centres the cat in what is left */
  insets = { right: 0, bottom: 0 };
  private curInsets = { right: 0, bottom: 0 };
  private size = { w: 1, h: 1 };
  lowPower: boolean;

  constructor(opts: StageOptions) {
    const isMobile = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 700;
    this.lowPower = isMobile;
    this.renderer = new THREE.WebGLRenderer({ canvas: opts.canvas, antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, isMobile ? 2 : 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.camera = new THREE.PerspectiveCamera(32, 1, 0.05, 80);
    this.camera.position.set(1.65, 1.05, 2.45);

    this.controls = new OrbitControls(this.camera, opts.canvas);
    this.controls.target.copy(this.camTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.minDistance = 0.55;
    this.controls.maxDistance = 5.5;
    this.controls.maxPolarAngle = Math.PI * 0.53;
    this.controls.enablePan = true;
    this.controls.panSpeed = 0.6;
    this.controls.rotateSpeed = 0.75;
    this.controls.zoomSpeed = 0.9;

    // lights: warm sun, cool sky fill, back rim
    const hemi = new THREE.HemisphereLight('#cfe9ff', '#f3d9b8', 1.25);
    this.scene.add(hemi);
    this.sun = new THREE.DirectionalLight('#fff0d6', 2.1);
    this.sun.position.set(2.2, 3.4, 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -1.4; sc.right = 1.4; sc.top = 1.4; sc.bottom = -1.4; sc.near = 0.5; sc.far = 9;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.sun.shadow.radius = 5;
    this.scene.add(this.sun);
    const rim = new THREE.DirectionalLight('#d8ecff', 0.9);
    rim.position.set(-2.5, 1.8, -2.8);
    this.scene.add(rim);

    // sky dome
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(40, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: this.skyUniforms,
        vertexShader: /* glsl */ `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uBottom; uniform float uTime; varying vec3 vP;
          float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
          float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
            return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
          void main(){
            float y = vP.y;
            vec3 c = mix(uBottom, uMid, smoothstep(-0.05, 0.25, y));
            c = mix(c, uTop, smoothstep(0.25, 0.85, y));
            // soft painterly clouds
            vec2 uv = vP.xz / (0.35 + max(y, 0.0)) * 1.4 + vec2(uTime*0.004, 0.0);
            float cl = n(uv*1.3)*0.6 + n(uv*2.7)*0.3 + n(uv*5.1)*0.1;
            cl = smoothstep(0.55, 0.78, cl) * smoothstep(0.03, 0.25, y);
            c = mix(c, vec3(1.0), cl*0.85);
            gl_FragColor = vec4(c, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.scene.add(this.sky);

    this.platform = makePlatform();
    this.scene.add(this.platform);
    this.scene.add(this.catHolder);
    this.scene.fog = new THREE.Fog('#fff1de', 9, 30);
  }

  resize() {
    const c = this.renderer.domElement;
    const w = c.clientWidth || window.innerWidth;
    const h = c.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.size = { w, h };
    this.applyView();
  }

  private applyView() {
    const { w, h } = this.size;
    const r = this.curInsets.right, b = this.curInsets.bottom;
    const fw = w + r, fh = h + b;
    this.camera.aspect = fw / fh;
    this.camera.fov = fw / fh < 0.75 ? 44 : 32;
    // render the lower-left part of a larger virtual view so the view centre
    // sits in the middle of the area not covered by panels
    this.camera.setViewOffset(fw, fh, r, b, w, h);
    this.camera.updateProjectionMatrix();
  }

  /** Distance at which a sphere of `radius` fits the visible (uncovered) area. */
  fitDistance(radius: number) {
    const { w, h } = this.size;
    const r = this.insets.right, b = this.insets.bottom;
    const fw = w + r, fh = h + b;
    const fov = fw / fh < 0.75 ? 44 : 32;
    const t = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    const tv = t * Math.max(0.2, (h - b) / fh);
    const th = t * Math.max(0.2, (w - r) / fh);
    return radius / Math.min(tv, th);
  }

  /** Smoothly move the camera to frame something. */
  focus(target: THREE.Vector3, distance: number, dir?: THREE.Vector3) {
    const d = dir ?? this.camera.position.clone().sub(this.controls.target).normalize();
    this.camGoal = { target: target.clone(), pos: target.clone().addScaledVector(d, distance) };
  }

  update(dt: number) {
    this.skyUniforms.uTime.value += dt;
    const ki = 1 - Math.pow(0.002, dt);
    const ci = this.curInsets;
    if (Math.abs(ci.right - this.insets.right) + Math.abs(ci.bottom - this.insets.bottom) > 0.5) {
      ci.right += (this.insets.right - ci.right) * ki;
      ci.bottom += (this.insets.bottom - ci.bottom) * ki;
      this.applyView();
    }
    if (this.camGoal) {
      const k = 1 - Math.pow(0.0015, dt);
      this.controls.target.lerp(this.camGoal.target, k);
      this.camera.position.lerp(this.camGoal.pos, k);
      if (this.camera.position.distanceTo(this.camGoal.pos) < 0.003) this.camGoal = null;
    }
    this.controls.update();
  }

  cancelFocus() {
    this.camGoal = null;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}

function makePlatform() {
  const g = new THREE.Group();
  // round tatami-like cushion with a wooden rim
  const top = new THREE.Mesh(
    new THREE.CylinderGeometry(1.25, 1.25, 0.05, 96, 1),
    new THREE.MeshToonMaterial({ color: '#efe2c4' }),
  );
  top.position.y = -0.025;
  top.receiveShadow = true;
  g.add(top);
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(1.25, 0.035, 12, 96),
    new THREE.MeshToonMaterial({ color: '#c99a6b' }),
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = -0.02;
  g.add(rim);
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(1.3, 1.36, 0.12, 96, 1),
    new THREE.MeshToonMaterial({ color: '#b98457' }),
  );
  base.position.y = -0.11;
  g.add(base);
  // woven mat lines
  const lines = new THREE.Mesh(
    new THREE.RingGeometry(0.0, 1.2, 96, 1),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {},
      vertexShader: `varying vec2 vUv; varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
      fragmentShader: `varying vec3 vP; void main(){
        float l = abs(fract(vP.x*16.0)-0.5);
        float a = smoothstep(0.47,0.5,l)*0.10;
        float r = length(vP.xy);
        a *= smoothstep(1.2,1.1,r);
        gl_FragColor = vec4(0.55,0.45,0.28,a);
      }`,
    }),
  );
  lines.rotation.x = -Math.PI / 2;
  lines.position.y = 0.0015;
  g.add(lines);
  // shadow catcher
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.24, 64), new THREE.ShadowMaterial({ opacity: 0.22, color: '#5a3a2a' }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.002;
  shadow.receiveShadow = true;
  g.add(shadow);
  return g;
}
