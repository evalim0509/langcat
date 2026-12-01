import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

export type R = typeof RAPIER;

export interface PropBody {
  body: RAPIER.RigidBody;
  mesh: THREE.Object3D;
  kind: string; // vocabulary id of the object
  home: { p: THREE.Vector3; q: THREE.Quaternion };
  touchedAt: number; // last time the cat disturbed it
  restY: number; // height it was resting at before being disturbed
  settledFall: boolean;
  offFloorSince: number;
}

let ready: Promise<R> | null = null;
export function loadRapier(): Promise<R> {
  if (!ready) ready = RAPIER.init().then(() => RAPIER);
  return ready;
}

/** Thin wrapper around a Rapier world: static boxes, dynamic props, queries. */
export class Physics {
  world: RAPIER.World;
  props: PropBody[] = [];
  /** collider handle -> surface tag ("cafeCounter", "bench"...) */
  tags = new Map<number, string>();
  private acc = 0;
  readonly step = 1 / 60;

  constructor(public R: R) {
    this.world = new R.World({ x: 0, y: -13.5, z: 0 });
    this.world.timestep = this.step;
  }

  /** Static axis-aligned (optionally yaw-rotated) box. */
  box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, tag?: string, yaw = 0, friction = 0.8) {
    const R = this.R;
    const desc = R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(cx, cy, cz).setFriction(friction);
    if (yaw) {
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      desc.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    }
    const c = this.world.createCollider(desc);
    if (tag) this.tags.set(c.handle, tag);
    return c;
  }

  cylinder(cx: number, cy: number, cz: number, halfH: number, r: number, tag?: string) {
    const c = this.world.createCollider(this.R.ColliderDesc.cylinder(halfH, r).setTranslation(cx, cy, cz));
    if (tag) this.tags.set(c.handle, tag);
    return c;
  }

  /** A dynamic prop whose mesh follows its body. Shape is inferred from `shape`. */
  prop(mesh: THREE.Object3D, kind: string, shape: { box?: [number, number, number]; cyl?: [number, number]; ball?: number }, mass: number) {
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
    const pb: PropBody = {
      body, mesh, kind, home: { p: p.clone(), q: q.clone() }, touchedAt: -1e9, restY: p.y, settledFall: true, offFloorSince: 0,
    };
    this.props.push(pb);
    return pb;
  }

  /** Fixed-step simulation; returns interpolation-free sync of prop meshes. */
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
    pr.body.setTranslation({ x: pr.home.p.x, y: pr.home.p.y, z: pr.home.p.z }, true);
    pr.body.setRotation({ x: pr.home.q.x, y: pr.home.q.y, z: pr.home.q.z, w: pr.home.q.w }, true);
    pr.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    pr.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    pr.mesh.position.copy(pr.home.p);
    pr.mesh.quaternion.copy(pr.home.q);
    pr.restY = pr.home.p.y;
    pr.body.sleep();
  }

  /** Height of the first static surface below a point (or null). */
  groundBelow(x: number, y: number, z: number, maxDist = 5, onlyStatic = true, exclude?: RAPIER.Collider) {
    const ray = new this.R.Ray({ x, y, z }, { x: 0, y: -1, z: 0 });
    const hit = this.world.castRay(ray, maxDist, true, onlyStatic ? this.R.QueryFilterFlags.EXCLUDE_DYNAMIC | this.R.QueryFilterFlags.EXCLUDE_KINEMATIC : this.R.QueryFilterFlags.EXCLUDE_SENSORS, undefined, exclude);
    if (!hit) return null;
    return { y: y - hit.timeOfImpact, tag: this.tags.get(hit.collider.handle) ?? '' };
  }

  /** Distance from `from` toward `to` before hitting static geometry. */
  rayStatic(from: THREE.Vector3, to: THREE.Vector3) {
    const d = to.clone().sub(from);
    const len = d.length();
    if (len < 1e-4) return len;
    d.divideScalar(len);
    const ray = new this.R.Ray(from, d);
    const hit = this.world.castRay(ray, len, true, this.R.QueryFilterFlags.EXCLUDE_DYNAMIC | this.R.QueryFilterFlags.EXCLUDE_KINEMATIC | this.R.QueryFilterFlags.EXCLUDE_SENSORS);
    return hit ? hit.timeOfImpact : len;
  }
}
