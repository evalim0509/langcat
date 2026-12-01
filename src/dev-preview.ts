import * as THREE from 'three';
import { Stage } from './scene/stage';
import { CatRig } from './cat/catRig';
import { Animator, PoseName } from './cat/animator';
import { PRESETS } from './cat/presets';
import { applyCoat } from './cat/coat';

const q = new URLSearchParams(location.search);
const stage = new Stage({ canvas: document.getElementById('c') as HTMLCanvasElement });
stage.resize();
addEventListener('resize', () => stage.resize());
const rig = await CatRig.build(Number(q.get('shells') ?? 12));
stage.catHolder.add(rig.root);
const preset = PRESETS.find((p) => p.id === (q.get('cat') ?? 'mochi'))!;
rig.setParams({ ...preset.params, ...JSON.parse(q.get('p') ?? '{}') }, true);
applyCoat(rig, preset.coat, rig.params);
const anim = new Animator(rig);
anim.setPose((q.get('pose') ?? 'idle') as PoseName);
const view = q.get('view') ?? '34';
const views: Record<string, [number, number, number, number, number, number]> = {
  '34': [1.55, 1.0, 2.3, 0, 0.48, 0],
  front: [0, 0.8, 2.6, 0, 0.55, 0],
  side: [2.8, 0.6, 0, 0, 0.45, -0.1],
  face: [0.35, 0.86, 1.15, 0, 0.8, 0.45],
  back: [-1.6, 1.2, -2.2, 0, 0.45, 0],
  top: [0.01, 3.0, 0.4, 0, 0.4, 0],
};
function setView(name: string) {
  const v = views[name];
  stage.camera.position.set(v[0], v[1], v[2]);
  stage.controls.target.set(v[3], v[4], v[5]);
}
setView(view);
(window as any).__view = setView;
(window as any).__pose = (p: PoseName) => anim.setPose(p);
(window as any).__params = (o: any) => { rig.setParams({ ...rig.params, ...o }, true); };
anim.lookTarget = stage.camera.position;
let last = performance.now();
(window as any).__frames = 0;
function loop() {
  const now = performance.now();
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  anim.update(dt, stage.camera);
  stage.update(dt);
  rig.shared.uTime.value += dt;
  stage.render();
  (window as any).__frames++;
  requestAnimationFrame(loop);
}
loop();
(window as any).__ready = true;
(window as any).__rig = rig;
(window as any).__anim = anim;
