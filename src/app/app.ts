import * as THREE from 'three';
import { Animator, PoseName } from '../cat/animator';
import { CatRig, Layers } from '../cat/catRig';
import { applyCoat, CoatRecipe, paintFixedRegions } from '../cat/coat';
import { CatParams, defaultParams } from '../cat/params';
import { Preset, PRESETS } from '../cat/presets';
import { Stage } from '../scene/stage';
import { History } from './history';
import { CatDesign, decodeLayers, encodeLayers, newId, storage } from './storage';
import { ToolController } from './tools';
import type { Town } from '../town/town';

export interface DesignState {
  id: string | null; // null = unsaved
  name: string;
  nameJa: string;
  meaning: string;
  coat: CoatRecipe | null;
  inLineup: boolean;
  createdAt: number;
}

export type Mode = 'studio' | 'player' | 'town';
export interface RegionInfo { label: string; ja: string; values: { key: string; label: string; t: number }[]; x: number; y: number }

/** Glue between the 3D cat, the tools and the UI. */
export class App {
  stage: Stage;
  rig: CatRig;
  anim: Animator;
  tools: ToolController;
  history: History;
  design: DesignState = { id: null, name: 'Mochi', nameJa: 'もち', meaning: 'rice cake', coat: null, inLineup: true, createdAt: Date.now() };
  mode: Mode = 'studio';
  editable = false; // set by the studio depending on the tab
  turntable = false;
  dirty = false;
  followPointer = true;
  onFrame: ((dt: number) => void)[] = [];
  /** UI hooks for direct manipulation feedback */
  hooks: {
    onRegion?: (region: string | null, info?: RegionInfo) => void;
    onTap?: (region: string | null) => void;
    onParams?: () => void;
    onCommit?: () => void;
  } = {};
  onDesignChange: (() => void)[] = [];
  private pointer = new THREE.Vector3(0, 0.7, 2);
  private pointerActive = 0;
  private last = performance.now();
  private fpsAcc = 0;
  private fpsN = 0;
  fps = 60;

  constructor(stage: Stage, rig: CatRig) {
    this.stage = stage;
    this.rig = rig;
    stage.catHolder.add(rig.root);
    this.anim = new Animator(rig);
    this.history = new History(rig);
    this.tools = new ToolController(stage, rig, {
      onParams: () => { this.markDirty(); this.hooks.onParams?.(); },
      onLayers: () => this.markDirty(),
      onCommit: (keys) => { this.history.commit(keys); this.hooks.onCommit?.(); },
      onRegion: (r, info) => this.hooks.onRegion?.(r, info),
      onTap: (r) => this.hooks.onTap?.(r),
      isEditable: () => this.editable && this.mode === 'studio',
    });
    // track the finger / mouse for head-follow
    const el = stage.renderer.domElement;
    const track = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const ndc = new THREE.Vector3(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1, 0.5);
      ndc.unproject(stage.camera);
      const dir = ndc.sub(stage.camera.position).normalize();
      this.pointer.copy(stage.camera.position).addScaledVector(dir, stage.camera.position.distanceTo(stage.controls.target));
      this.pointerActive = 2.5;
    };
    el.addEventListener('pointermove', track);
    el.addEventListener('pointerdown', track);
    addEventListener('resize', () => { stage.resize(); this.town?.onResize(); });
    stage.resize();
  }

  start() {
    const loop = () => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.fpsAcc += dt;
      this.fpsN++;
      if (this.fpsAcc > 0.5) {
        this.fps = Math.round(this.fpsN / this.fpsAcc);
        this.fpsAcc = 0;
        this.fpsN = 0;
      }
      if (this.mode === 'town' && this.town?.active) {
        this.town.update(dt);
        this.town.render(this.stage.renderer);
        requestAnimationFrame(loop);
        return;
      }
      this.pointerActive -= dt;
      this.anim.lookTarget = this.followPointer && this.pointerActive > 0 ? this.pointer : this.stage.camera.position;
      if (this.turntable && !this.anim.isEditing) this.stage.catHolder.rotation.y += dt * 0.35;
      this.tools.frame();
      this.anim.update(dt, this.stage.camera);
      this.rig.shared.uTime.value += dt;
      this.rig.shared.uSelGlow.value = 0.6 + 0.4 * Math.sin(this.rig.shared.uTime.value * 6);
      this.stage.update(dt);
      for (const f of this.onFrame) f(dt);
      this.stage.render();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  markDirty() {
    this.dirty = true;
  }

  // ---- town -----------------------------------------------------------------------
  town: Town | null = null;
  onModeChange: ((m: Mode) => void)[] = [];
  private townLoading: Promise<Town> | null = null;

  /** Build the town once (lazy), then drop the current cat into it. */
  async enterTown(onProgress?: (p: number) => void) {
    if (!this.townLoading) {
      this.townLoading = (async () => {
        const { Town } = await import('../town/town');
        const t = new Town(this.stage.renderer.domElement.parentElement!, this.stage.renderer.domElement, this.stage.renderer);
        await t.init(onProgress);
        return t;
      })();
    }
    const town = (this.town = await this.townLoading);
    this.editable = false;
    this.tools.hideRing();
    this.rig.shared.uSelRegion.value = -1;
    this.stage.controls.enabled = false;
    this.mode = 'town';
    this.rig.root.position.set(0, 0, 0);
    town.enter(this.rig, this.anim, { text: this.design.nameJa || this.design.name, romaji: this.design.name });
    this.onModeChange.forEach((f) => f('town'));
  }

  exitTown() {
    if (!this.town) return;
    this.town.leave();
    this.stage.catHolder.add(this.rig.root);
    this.rig.root.position.set(0, 0, 0);
    this.rig.root.rotation.set(0, 0, 0);
    this.stage.controls.enabled = true;
    this.mode = 'studio';
    this.anim.setPose('idle');
    this.onModeChange.forEach((f) => f('studio'));
  }

  setPose(p: PoseName) {
    this.anim.setPose(p);
  }

  // ---- designs ---------------------------------------------------------------
  loadPreset(p: Preset, asNew = true) {
    this.rig.params = { ...defaultParams(), ...p.params };
    applyCoat(this.rig, p.coat, this.rig.params);
    this.rig.apply(true);
    this.design = {
      id: asNew ? null : this.design.id,
      name: p.name, nameJa: p.nameJa, meaning: p.meaning, coat: p.coat, inLineup: true, createdAt: Date.now(),
    };
    this.history.reset();
    this.dirty = false;
    this.onDesignChange.forEach((f) => f());
  }

  applyCoatRecipe(recipe: CoatRecipe) {
    this.design.coat = recipe;
    applyCoat(this.rig, recipe, this.rig.params);
    this.history.commit(['color', 'pattern', 'fur', 'comb', 'sculpt']);
    this.markDirty();
  }

  repaintFixed() {
    paintFixedRegions(this.rig, this.rig.params);
    this.rig.markLayers(['color', 'pattern', 'fur']);
  }

  async loadDesign(id: string) {
    const d = await storage.get(id);
    if (!d) return false;
    this.rig.params = { ...defaultParams(), ...d.params };
    const ok = await decodeLayers(d.layers, this.rig.layers);
    if (!ok && d.coat) applyCoat(this.rig, d.coat, this.rig.params);
    this.rig.markLayers(['color', 'pattern', 'fur', 'comb']);
    this.rig.apply(true);
    this.design = { id: d.id, name: d.name, nameJa: d.nameJa, meaning: d.meaning, coat: d.coat, inLineup: d.inLineup, createdAt: d.createdAt };
    this.history.reset();
    this.dirty = false;
    this.onDesignChange.forEach((f) => f());
    return true;
  }

  async save(opts: { name: string; nameJa: string; meaning: string; inLineup: boolean; asNew: boolean }) {
    const now = Date.now();
    const id = opts.asNew || !this.design.id ? newId() : this.design.id;
    const thumb = this.thumbnail();
    const d: CatDesign = {
      id,
      name: opts.name.trim() || 'Neko',
      nameJa: opts.nameJa.trim(),
      meaning: opts.meaning.trim(),
      params: { ...this.rig.params },
      coat: this.design.coat,
      inLineup: opts.inLineup,
      thumb,
      vertexCount: this.rig.vcount,
      layers: await encodeLayers(this.rig.layers),
      createdAt: opts.asNew || !this.design.id ? now : this.design.createdAt,
      updatedAt: now,
    };
    await storage.put(d);
    this.design = { id, name: d.name, nameJa: d.nameJa, meaning: d.meaning, coat: d.coat, inLineup: d.inLineup, createdAt: d.createdAt };
    this.dirty = false;
    this.onDesignChange.forEach((f) => f());
    return d;
  }

  /** Render the cat from a flattering 3/4 view into a small JPEG. */
  thumbnail(size = 320) {
    const { renderer, scene } = this.stage;
    const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
    const holderRot = this.stage.catHolder.rotation.y;
    this.stage.catHolder.rotation.y = 0;
    const s = this.rig.root.scale.x;
    cam.position.set(1.05 * s, 0.95 * s, 1.85 * s);
    cam.lookAt(0, 0.5 * s, 0.05);
    this.rig.root.updateMatrixWorld(true);
    const rt = new THREE.WebGLRenderTarget(size, size, { samples: 4, colorSpace: THREE.SRGBColorSpace });
    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(rt);
    renderer.render(scene, cam);
    const buf = new Uint8Array(size * size * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
    renderer.setRenderTarget(prevTarget);
    rt.dispose();
    this.stage.catHolder.rotation.y = holderRot;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      const src = (size - 1 - y) * size * 4;
      img.data.set(buf.subarray(src, src + size * 4), y * size * 4);
    }
    ctx.putImageData(img, 0, 0);
    return c.toDataURL('image/jpeg', 0.84);
  }

  /** Screen position of a point near the cat's head (for speech bubbles). */
  headScreen(out: { x: number; y: number }) {
    const head = this.rig.boneByName['head'];
    const p = new THREE.Vector3(0, 0.2, 0.05);
    head.localToWorld(p);
    p.project(this.stage.camera);
    const el = this.stage.renderer.domElement;
    out.x = (p.x * 0.5 + 0.5) * el.clientWidth;
    out.y = (-p.y * 0.5 + 0.5) * el.clientHeight;
    return out;
  }

  presetById(id: string) {
    return PRESETS.find((p) => p.id === id)!;
  }

  setParams(p: CatParams) {
    this.rig.params = p;
    this.rig.apply();
    this.markDirty();
  }

  commitLayers(keys: (keyof Layers)[]) {
    this.history.commit(keys);
  }
}
