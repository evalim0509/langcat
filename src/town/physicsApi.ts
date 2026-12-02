import type * as THREE from 'three';

// The town talks to physics only through these interfaces, so it can run on
// Rapier (WebAssembly) or on the small built-in JavaScript fallback.

export interface Vec { x: number; y: number; z: number }
export interface Quat { x: number; y: number; z: number; w: number }

export interface BodyLike {
  readonly handle: number;
  translation(): Vec;
  rotation(): Quat;
  linvel(): Vec;
  mass(): number;
  isSleeping(): boolean;
  wakeUp(): void;
  sleep(): void;
  applyImpulse(v: Vec, wake: boolean): void;
  applyTorqueImpulse(v: Vec, wake: boolean): void;
  setTranslation(v: Vec, wake: boolean): void;
  setRotation(q: Quat, wake: boolean): void;
  setLinvel(v: Vec, wake: boolean): void;
  setAngvel(v: Vec, wake: boolean): void;
}

export interface PropBody {
  body: BodyLike;
  mesh: THREE.Object3D;
  kind: string;
  home: { p: THREE.Vector3; q: THREE.Quaternion };
  touchedAt: number;
  restY: number;
  settledFall: boolean;
  offFloorSince: number;
}

export interface CharacterLike {
  setRadius(r: number): void;
  teleport(p: Vec): void;
  position(): Vec;
  /** Move by `want` this physics step; returns what actually happened. */
  move(want: Vec): { m: Vec; grounded: boolean; touched: PropBody[] };
}

export type PropShape = { box?: [number, number, number]; cyl?: [number, number]; ball?: number };

export interface PhysicsLike {
  readonly kind: 'rapier' | 'lite';
  /** fraction of a physics step left over after update() (for smooth interpolation) */
  readonly alpha: number;
  props: PropBody[];
  tags: Map<number, string>;
  box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, tag?: string, yaw?: number, rot?: THREE.Quaternion): void;
  cylinder(cx: number, cy: number, cz: number, halfH: number, r: number, tag?: string): void;
  prop(mesh: THREE.Object3D, kind: string, shape: PropShape, mass: number): PropBody;
  update(dt: number, beforeStep?: (h: number) => void): void;
  resetProp(p: PropBody): void;
  groundBelow(x: number, y: number, z: number, maxDist?: number, onlyStatic?: boolean, excludeCharacter?: boolean): { y: number; tag: string } | null;
  rayStatic(from: THREE.Vector3, to: THREE.Vector3): number;
  createCharacter(radius: number, at: Vec): CharacterLike;
}
