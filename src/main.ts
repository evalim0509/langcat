import './styles.css';
import { App } from './app/app';
import { initStorage } from './app/storage';
import { CatRig } from './cat/catRig';
import { PRESETS } from './cat/presets';
import { Stage } from './scene/stage';
import { pawIcon } from './ui/dom';
import { Overlays } from './ui/overlays';
import { StudioUI } from './ui/studio';

async function boot() {
  const root = document.getElementById('app')!;
  const canvas = document.getElementById('gl') as HTMLCanvasElement;
  const loading = document.getElementById('loading')!;
  const bar = document.getElementById('load-bar')!;
  const msg = document.getElementById('load-msg')!;
  const paws = document.getElementById('paws')!;
  for (let i = 0; i < 4; i++) paws.appendChild(pawIcon());

  try {
    const stage = new Stage({ canvas });
    const storageReady = initStorage();
    const rig = await CatRig.build(stage.lowPower ? 12 : 18, (p) => {
      bar.style.width = Math.round(p * 100) + '%';
    });
    const app = new App(stage, rig);
    app.loadPreset(PRESETS[0]);
    const studio = new StudioUI(app, root);
    const overlays = new Overlays(app, studio, root);
    app.start();
    await storageReady;
    bar.style.width = '100%';
    loading.style.opacity = '0';
    setTimeout(() => loading.remove(), 500);
    if (!new URLSearchParams(location.search).has('studio')) overlays.title();
    (window as any).__app = app;
    (window as any).__ready = true;
  } catch (err) {
    console.error(err);
    msg.textContent = 'Sorry, this device could not start the 3D studio (WebGL is needed).';
    bar.parentElement?.remove();
  }
}
boot();
