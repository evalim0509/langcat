// Saved cat designs.
// - Inside a claude.ai artifact the designs go to the artifact's shared
//   database (collection "cats"), so they survive across devices and can be
//   read back to bake them into the game as starter cats.
// - Anywhere else (local dev, self-hosting) they live in localStorage.

import type { Layers } from '../cat/catRig';
import type { CoatRecipe } from '../cat/coat';
import type { CatParams } from '../cat/params';

export interface CatDesign {
  id: string;
  name: string;
  nameJa: string;
  meaning: string;
  params: CatParams;
  coat: CoatRecipe | null;
  inLineup: boolean;
  thumb: string; // small jpeg data URL
  vertexCount: number;
  layers: string; // encoded per-vertex layers
  createdAt: number;
  updatedAt: number;
}

export type DesignMeta = Omit<CatDesign, 'layers'>;

// ---- per-vertex layer codec ------------------------------------------------
// 9 bytes / vertex, delta coded along vertex order (neighbours are spatially
// close), then deflated with CompressionStream when available.

export async function encodeLayers(L: Layers): Promise<string> {
  const n = L.fur.length;
  const ch = 9;
  const raw = new Uint8Array(n * ch);
  for (let v = 0; v < n; v++) {
    const o = v * ch;
    raw[o] = q8(Math.pow(clamp01(L.color[v * 3]), 1 / 2.2));
    raw[o + 1] = q8(Math.pow(clamp01(L.color[v * 3 + 1]), 1 / 2.2));
    raw[o + 2] = q8(Math.pow(clamp01(L.color[v * 3 + 2]), 1 / 2.2));
    raw[o + 3] = q8(L.pattern[v]);
    raw[o + 4] = q8(L.fur[v] / 2);
    raw[o + 5] = s8(L.comb[v * 3]);
    raw[o + 6] = s8(L.comb[v * 3 + 1]);
    raw[o + 7] = s8(L.comb[v * 3 + 2]);
    raw[o + 8] = s8(L.sculpt[v] / 0.04);
  }
  // planar + delta
  const planar = new Uint8Array(n * ch);
  for (let c = 0; c < ch; c++) {
    let prev = 0;
    for (let v = 0; v < n; v++) {
      const x = raw[v * ch + c];
      planar[c * n + v] = (x - prev) & 255;
      prev = x;
    }
  }
  const packed = await deflate(planar);
  return (packed.compressed ? 'z1:' : 'r1:') + n + ':' + toB64(packed.data);
}

export async function decodeLayers(s: string, L: Layers): Promise<boolean> {
  const [tag, nStr, b64] = s.split(':');
  const n = Number(nStr);
  if (n !== L.fur.length) return false; // made with a different mesh
  let planar = fromB64(b64);
  if (tag === 'z1') planar = await inflate(planar);
  const ch = 9;
  if (planar.length !== n * ch) return false;
  for (let c = 0; c < ch; c++) {
    let prev = 0;
    for (let v = 0; v < n; v++) {
      prev = (prev + planar[c * n + v]) & 255;
      const x = prev;
      switch (c) {
        case 0: case 1: case 2: L.color[v * 3 + c] = Math.pow(x / 255, 2.2); break;
        case 3: L.pattern[v] = x / 255; break;
        case 4: L.fur[v] = (x / 255) * 2; break;
        case 5: case 6: case 7: L.comb[v * 3 + (c - 5)] = u8s(x) / 127; break;
        case 8: L.sculpt[v] = (u8s(x) / 127) * 0.04; break;
      }
    }
  }
  return true;
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const q8 = (x: number) => Math.round(clamp01(x) * 255);
const s8 = (x: number) => (Math.round(Math.max(-1, Math.min(1, x)) * 127) + 256) & 255;
const u8s = (x: number) => (x > 127 ? x - 256 : x);

async function deflate(data: Uint8Array): Promise<{ data: Uint8Array; compressed: boolean }> {
  if (typeof CompressionStream === 'undefined') return { data, compressed: false };
  try {
    const cs = new CompressionStream('deflate-raw');
    const out = await new Response(new Blob([data as BlobPart]).stream().pipeThrough(cs)).arrayBuffer();
    return { data: new Uint8Array(out), compressed: true };
  } catch {
    return { data, compressed: false };
  }
}
async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const out = await new Response(new Blob([data as BlobPart]).stream().pipeThrough(ds)).arrayBuffer();
  return new Uint8Array(out);
}
function toB64(u: Uint8Array) {
  let s = '';
  const step = 0x8000;
  for (let i = 0; i < u.length; i += step) s += String.fromCharCode(...u.subarray(i, i + step));
  return btoa(s);
}
function fromB64(s: string) {
  const bin = atob(s);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

// ---- backends -------------------------------------------------------------
interface Backend {
  kind: 'cloud' | 'local';
  list(): Promise<DesignMeta[]>;
  get(id: string): Promise<CatDesign | null>;
  put(d: CatDesign): Promise<void>;
  remove(id: string): Promise<void>;
  setLineup(id: string, on: boolean): Promise<void>;
}

const LS_INDEX = 'langcat:designs';
const lsGet = (k: string) => {
  try { return localStorage.getItem(k); } catch { return null; }
};
const lsSet = (k: string, v: string) => {
  try { localStorage.setItem(k, v); return true; } catch { return false; }
};
const lsDel = (k: string) => {
  try { localStorage.removeItem(k); } catch { /* ignore */ }
};

const memory = new Map<string, CatDesign>();

const localBackend: Backend = {
  kind: 'local',
  async list() {
    const idx = JSON.parse(lsGet(LS_INDEX) ?? '[]') as DesignMeta[];
    const mem = [...memory.values()].map(({ layers, ...m }) => m);
    const ids = new Set(idx.map((d) => d.id));
    return [...idx, ...mem.filter((m) => !ids.has(m.id))];
  },
  async get(id) {
    const raw = lsGet('langcat:design:' + id);
    if (raw) return JSON.parse(raw) as CatDesign;
    return memory.get(id) ?? null;
  },
  async put(d) {
    const ok = lsSet('langcat:design:' + d.id, JSON.stringify(d));
    if (!ok) memory.set(d.id, d);
    const idx = (JSON.parse(lsGet(LS_INDEX) ?? '[]') as DesignMeta[]).filter((x) => x.id !== d.id);
    const { layers, ...meta } = d;
    idx.push(meta);
    if (!lsSet(LS_INDEX, JSON.stringify(idx))) memory.set(d.id, d);
  },
  async remove(id) {
    lsDel('langcat:design:' + id);
    memory.delete(id);
    const idx = (JSON.parse(lsGet(LS_INDEX) ?? '[]') as DesignMeta[]).filter((x) => x.id !== id);
    lsSet(LS_INDEX, JSON.stringify(idx));
  },
  async setLineup(id, on) {
    const d = await this.get(id);
    if (d) await this.put({ ...d, inLineup: on });
  },
};

// claude.ai artifact database (window.claude.use('db'))
const CHUNK = 180_000;
function cloudBackend(db: any): Backend {
  const meta = () => db.collection('cats');
  return {
    kind: 'cloud',
    async list() {
      const snap = await meta().get();
      return snap.docs.map((d: any) => d.data() as DesignMeta).sort((a: DesignMeta, b: DesignMeta) => a.createdAt - b.createdAt);
    },
    async get(id) {
      const m = await meta().doc(id).get();
      if (!m.exists) return null;
      const md = m.data() as DesignMeta & { chunks: number };
      let layers = '';
      for (let i = 0; i < (md.chunks ?? 0); i++) {
        const c = await db.collection('catLayers').doc(id + '_' + i).get();
        if (c.exists) layers += (c.data() as any).s;
      }
      return { ...md, layers } as CatDesign;
    },
    async put(d) {
      const { layers, ...m } = d;
      const chunks = Math.ceil(layers.length / CHUNK);
      for (let i = 0; i < chunks; i++) {
        await db.collection('catLayers').doc(d.id + '_' + i).set({ s: layers.slice(i * CHUNK, (i + 1) * CHUNK) });
      }
      await meta().doc(d.id).set({ ...m, chunks });
    },
    async remove(id) {
      const m = await meta().doc(id).get();
      const n = m.exists ? ((m.data() as any).chunks ?? 0) : 0;
      await meta().doc(id).delete();
      for (let i = 0; i < n; i++) await db.collection('catLayers').doc(id + '_' + i).delete();
    },
    async setLineup(id, on) {
      await meta().doc(id).update({ inLineup: on });
    },
  };
}

let backend: Backend = localBackend;
let readyPromise: Promise<Backend> | null = null;

export function initStorage(): Promise<Backend> {
  if (readyPromise) return readyPromise;
  readyPromise = (async () => {
    const claude = (window as any).claude;
    if (claude && typeof claude.use === 'function') {
      try {
        const db = await Promise.race([claude.use('db'), new Promise((r) => setTimeout(() => r(null), 6000))]);
        if (db) {
          const cb = cloudBackend(db);
          await cb.list(); // probe
          backend = cb;
        }
      } catch {
        backend = localBackend;
      }
    }
    return backend;
  })();
  return readyPromise;
}

export const storage = {
  get kind() { return backend.kind; },
  list: () => backend.list(),
  get: (id: string) => backend.get(id),
  put: (d: CatDesign) => backend.put(d),
  remove: (id: string) => backend.remove(id),
  setLineup: (id: string, on: boolean) => backend.setLineup(id, on),
};

export const newId = () => 'cat-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
