import type { CatRig, Layers } from '../cat/catRig';
import type { CatParams } from '../cat/params';

type LayerKey = keyof Layers;
const KEYS: LayerKey[] = ['color', 'pattern', 'fur', 'comb', 'sculpt'];

interface Entry {
  params: CatParams;
  layers: Record<LayerKey, Float32Array>;
}

/** Undo/redo. Unchanged layers are shared between entries to keep memory low. */
export class History {
  private stack: Entry[] = [];
  private index = -1;
  private limit = 30;
  onChange?: () => void;

  constructor(private rig: CatRig) {}

  reset() {
    this.stack = [];
    this.index = -1;
    this.commit(KEYS);
  }

  commit(changed: LayerKey[] = []) {
    const prev = this.stack[this.index];
    const layers = {} as Record<LayerKey, Float32Array>;
    for (const k of KEYS) {
      layers[k] = !prev || changed.includes(k) ? this.rig.layers[k].slice() : prev.layers[k];
    }
    this.stack = this.stack.slice(0, this.index + 1);
    this.stack.push({ params: { ...this.rig.params }, layers });
    if (this.stack.length > this.limit) this.stack.shift();
    this.index = this.stack.length - 1;
    this.onChange?.();
  }

  /** true if params differ from the current entry (used to commit after slider drags) */
  paramsDirty() {
    const cur = this.stack[this.index];
    if (!cur) return true;
    const a = cur.params, b = this.rig.params;
    for (const k in b) if (a[k] !== b[k]) return true;
    return false;
  }

  get canUndo() { return this.index > 0; }
  get canRedo() { return this.index < this.stack.length - 1; }

  undo() { if (this.canUndo) this.restore(--this.index); }
  redo() { if (this.canRedo) this.restore(++this.index); }

  private restore(i: number) {
    const e = this.stack[i];
    const changed: LayerKey[] = [];
    for (const k of KEYS) {
      const cur = this.rig.layers[k];
      if (!sameArray(cur, e.layers[k])) {
        cur.set(e.layers[k]);
        changed.push(k);
      }
    }
    this.rig.params = { ...e.params };
    this.rig.markLayers(changed.filter((k) => k !== 'sculpt'));
    this.rig.apply();
    this.onChange?.();
  }
}

function sameArray(a: Float32Array, b: Float32Array) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 7) if (a[i] !== b[i]) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
