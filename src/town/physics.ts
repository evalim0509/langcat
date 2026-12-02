import type RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { CharacterLike, PhysicsLike, PropBody, PropShape, Vec } from './physicsApi';
export type { PropBody } from './physicsApi';

type R = typeof RAPIER;

let ready: Promise<R> | null = null;
/** Load Rapier lazily (the WebAssembly is embedded in the bundle). */
export function loadRapier(): Promise<R> {
  if (!ready) {
    ready = import('@dimforge/rapier3d-compat').then(async (m) => {
      const lib = (m as any).default ?? m;
      await Promise.race([lib.init(), new Promise((_, rej) => setTimeout(() => rej(new Error('rapier init timeout')), 8000))]);
      return lib as R;
    });
  }
  return ready;
}

/** Rapier (WebAssembly) physics. */
export class Physics implements PhysicsLike {
  readonly kind = 'rapier' as const;
  world: RAPIER.World;
  props: PropBody[] = [];
  tags = new Map<number, string>();
  private acc = 0;
  get alpha() { return this.acc / this.step; }
  readonly step = 1 / 60;
  private charCollider: RAPIER.Collider | null = null;

  constructor(public R: R) {
    this.world = new R.World({ x: 0, y: -13.5, z: 0 });
    this.world.timestep = this.step;
  }

  box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, tag?: string, yaw = 0, rot?: THREE.Quaternion) {
    const desc = this.R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(cx, cy, cz).setFriction(0.8);
    const q = rot ?? (yaw ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw) : null);
    if (q) desc.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    const c = this.world.createCollider(desc);
    if (tag) this.tags.set(c.handle, tag);
  }

  cylinder(cx: number, cy: number, cz: number, halfH: number, r: number, tag?: string) {
    const c = this.world.createCollider(this.R.ColliderDesc.cylinder(halfH, r).setTranslation(cx, cy, cz));
    if (tag) this.tags.set(c.handle, tag);
  }

  prop(mesh: THREE.Object3D, kind: string, shape: PropShape, mass: number) {
    const R = this.R;
    const p = mesh.position, q = mesh.quaternion;
    const bd = R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
      .setLinearDamping(0.15).setAngularDamping(0.35).setCcdEnabled(true).setCanSleep(true);
    const body = this.world.createRigidBody(bd);
    let cd: RAPIER.ColliderDesc;
    if (shape.ball) cd = R.ColliderDesc.ball(shape.ball).setRestitution(0.55);
    else if (shape.cyl) cd = R.ColliderDesc.cylinder(shape.cyl[0], shape.cyl[1]).setRestitution(0.2);
    else cd = R.ColliderDesc.cuboid(...shape.box!).setRestitution(0.15);
    cd.setFriction(0.6).setMass(mass);
    this.world.createCollider(cd, body);
    body.sleep();
    const pb: PropBody = { body, mesh, kind, home: { p: p.clone(), q: q.clone() }, touchedAt: -1e9, restY: p.y, settledFall: true, offFloorSince: 0 };
    this.props.push(pb);
    return pb;
  }

  update(dt: number, beforeStep?: (h: number) => void) {
    this.acc = Math.min(this.acc + dt, this.step * 4);
    while (this.acc >= this.step) {
      beforeStep?.(this.step);
      this.world.step();
      this.acc -= this.step;
    }
    for (const pr of this.props) {
      if (pr.body.isSleeping()) continue;
      const t = pr.body.translation(), r = pr.body.rotation();
      pr.mesh.position.set(t.x, t.y, t.z);
      pr.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }

  resetProp(pr: PropBody) {
    const { p, q } = pr.home;
    pr.body.setTranslation({ x: p.x, y: p.y, z: p.z }, true);
    pr.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    pr.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    pr.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    pr.mesh.position.copy(p);
    pr.mesh.quaternion.copy(q);
    pr.restY = p.y;
    pr.body.sleep();
  }

  groundBelow(x: number, y: number, z: number, maxDist = 5, onlyStatic = true, excludeCharacter = false) {
    const F = this.R.QueryFilterFlags;
    const ray = new this.R.Ray({ x, y, z }, { x: 0, y: -1, z: 0 });
    const hit = this.world.castRay(ray, maxDist, true, onlyStatic ? F.EXCLUDE_DYNAMIC | F.EXCLUDE_KINEMATIC : F.EXCLUDE_SENSORS, undefined, excludeCharacter ? this.charCollider ?? undefined : undefined);
    if (!hit) return null;
    return { y: y - hit.timeOfImpact, tag: this.tags.get(hit.collider.handle) ?? '' };
  }

  rayStatic(from: THREE.Vector3, to: THREE.Vector3) {
    const d = to.clone().sub(from);
    const len = d.length();
    if (len < 1e-4) return len;
    d.divideScalar(len);
    const F = this.R.QueryFilterFlags;
    const hit = this.world.castRay(new this.R.Ray(from, d), len, true, F.EXCLUDE_DYNAMIC | F.EXCLUDE_KINEMATIC | F.EXCLUDE_SENSORS);
    return hit ? hit.timeOfImpact : len;
  }

  createCharacter(radius: number, at: Vec): CharacterLike {
    const R = this.R, world = this.world;
    const body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(at.x, at.y, at.z));
    let collider = world.createCollider(R.ColliderDesc.ball(radius).setFriction(0), body);
    this.charCollider = collider;
    const kcc = world.createCharacterController(0.01);
    kcc.setUp({ x: 0, y: 1, z: 0 });
    kcc.enableAutostep(0.16, 0.06, false);
    kcc.enableSnapToGround(0.08);
    kcc.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    kcc.setMinSlopeSlideAngle((60 * Math.PI) / 180);
    kcc.setApplyImpulsesToDynamicBodies(true);
    kcc.setCharacterMass(4);
    const self = this;
    return {
      setRadius(r: number) {
        world.removeCollider(collider, false);
        collider = world.createCollider(R.ColliderDesc.ball(r).setFriction(0), body);
        self.charCollider = collider;
      },
      teleport(p: Vec) {
        body.setTranslation(p, true);
        body.setNextKinematicTranslation(p);
        world.propagateModifiedBodyPositionsToColliders();
      },
      position() {
        return body.translation();
      },
      move(want: Vec) {
        kcc.computeColliderMovement(collider, want);
        const m = kcc.computedMovement();
        const t = body.translation();
        body.setNextKinematicTranslation({ x: t.x + m.x, y: t.y + m.y, z: t.z + m.z });
        const touched: PropBody[] = [];
        for (let i = 0; i < kcc.numComputedCollisions(); i++) {
          const c = kcc.computedCollision(i);
          const b = c?.collider?.parent();
          if (b && b.isDynamic()) {
            const p = self.props.find((x) => (x.body as any).handle === b.handle);
            if (p) touched.push(p);
          }
        }
        return { m: { x: m.x, y: m.y, z: m.z }, grounded: kcc.computedGrounded(), touched };
      },
    };
  }
}
