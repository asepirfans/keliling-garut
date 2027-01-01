import { sekilas } from '../../shared/petak.ts';
import RAPIER from '@dimforge/rapier3d-compat';
import type { Building, MapData } from '../../shared/map-types.ts';
import type { Terrain } from '../../shared/heightfield.ts';

/** Kelompok tabrakan: 1 = badan dan kendaraan, 2 = kamera. Bawaan (dinding, tanah) mengenai keduanya. */
const BODY = 0x00010001, CAMERA = 0x00020002;
const HALF = 600, CELL = 10;
export type Collider = RAPIER.Collider;
let siap: Promise<void> | null = null;
/** Dipanggil paling awal supaya mesinnya terunduh bersama petanya. */
export const siapFisika = (): Promise<void> => (siap ??= (async () => { for (let i = 0; ; i++) try { await RAPIER.init(); return; } catch (e) { if (i >= 3) { siap = null; throw e; } await new Promise((ok) => { setTimeout(ok, 600 * 2 ** i); }); } })());

/** Dunia Rapier: tanah, dinding, dan benda tetap. Pemain dan kendaraan bergerak kinematis di dalamnya. */
export class Physics {
  readonly world: RAPIER.World;
  private readonly terrain: Terrain;

  private constructor(terrain: Terrain) {
    this.terrain = terrain;
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const n = (2 * HALF) / CELL, heights = new Float32Array((n + 1) ** 2);
    for (let col = 0; col <= n; col++) for (let row = 0; row <= n; row++) heights[col * (n + 1) + row] = terrain.height(col * CELL - HALF, row * CELL - HALF);
    this.world.createCollider(RAPIER.ColliderDesc.heightfield(n, n, heights, { x: 2 * HALF, y: 1, z: 2 * HALF }));
  }

  static async create(terrain: Terrain, map: MapData): Promise<Physics> {
    await siapFisika();
    const p = new Physics(terrain);
    for (const [k, c] of Object.entries(map.chunks)) p.pending.set(k, c);
    p.stream(0, 0, 620, 9999);
    return p;
  }

  private readonly pending = new Map<string, MapData['chunks'][string]>();
  private readonly built = new Map<string, RAPIER.Collider>();
  /** Dinding bangunan hanya ada di sekitar titik ini. */
  stream(x: number, z: number, r = 170, drop = 330, most = 999): void {
    for (const [k, c] of this.built) { const [a, b] = k.split(',').map(Number); if (Math.max(Math.abs(a * 100 + 50 - x), Math.abs(b * 100 + 50 - z)) > drop) { this.world.removeCollider(c, false); this.built.delete(k); } }
    for (let a = Math.floor((x - r) / 100); a <= Math.floor((x + r) / 100); a++) for (let b = Math.floor((z - r) / 100); b <= Math.floor((z + r) / 100); b++) { const k = `${a},${b}`, l = this.pending.get(k); if (l && !this.built.has(k)) { const b = sekilas(l); if (!b.length) { this.pending.delete(k); continue; } if (most-- <= 0) return; this.built.set(k, this.walls(b)); } }
  }

  private walls(buildings: Building[]): RAPIER.Collider {
    const v: number[] = [], t: number[] = [];
    for (const b of buildings) {
      const n = b.ring.length / 2, start = v.length / 3;
      for (let i = 0; i < n; i++) {
        const x = b.ring[i * 2], z = b.ring[i * 2 + 1], y = this.terrain.height(x, z);
        v.push(x, y - 1.5, z, x, y + b.h, z);
      }
      for (let i = 0; i < n; i++) {
        const a = start + i * 2, c = start + ((i + 1) % n) * 2;
        t.push(a, a + 1, c + 1, a, c + 1, c);
      }
    }
    return this.world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(v), new Uint32Array(t)));
  }

  /** Kotak tetap, y = tinggi di atas tanah. */
  box(x: number, z: number, rot: number, half: [number, number, number], lift = 0, small = false): Collider {
    const s = Math.sin(rot / 2), c = Math.cos(rot / 2);
    return this.world.createCollider(RAPIER.ColliderDesc.cuboid(...half).setCollisionGroups(small ? BODY : 0xffffffff).setTranslation(x, this.terrain.height(x, z) + half[1] + lift, z).setRotation({ x: 0, y: s, z: 0, w: c }));
  }

  /** Kotak bebas pada tinggi mutlak, untuk interior. */
  cuboid(x: number, y: number, z: number, rot: number, half: [number, number, number], small = false): Collider {
    return this.world.createCollider(RAPIER.ColliderDesc.cuboid(...half).setCollisionGroups(small ? BODY : 0xffffffff).setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(rot / 2), z: 0, w: Math.cos(rot / 2) }));
  }
  drop(c: Collider): void { this.world.removeCollider(c, false); }

  pole(x: number, z: number, radius: number, height: number): Collider {
    return this.world.createCollider(RAPIER.ColliderDesc.cylinder(height / 2, radius).setCollisionGroups(BODY).setTranslation(x, this.terrain.height(x, z) + height / 2, z));
  }

  /** Lembar tipis yang hanya menahan kamera: kanopi dan terpal. */
  veil(x: number, y: number, z: number, cos: number, sin: number, hx: number, hz: number): void {
    const a = Math.atan2(-sin, cos) / 2;
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, 0.12, hz).setCollisionGroups(CAMERA).setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) }));
  }

  body(half: [number, number, number]): Mover {
    return new Mover(this.world, RAPIER.ColliderDesc.roundCuboid(half[0] - 0.05, half[1] - 0.05, half[2] - 0.05, 0.05));
  }

  person(radius: number, halfHeight: number): Mover {
    return new Mover(this.world, RAPIER.ColliderDesc.capsule(halfHeight, radius));
  }

  step(dt: number): void {
    this.world.timestep = Math.min(Math.max(dt, 1 / 240), 1 / 15);
    this.world.step();
  }

  /** Jarak bebas dari `from` ke arah `dir` (satuan), untuk kamera. */
  clear(from: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, max: number, ignore: Mover | null, radius = 0.2): number {
    const hit = this.world.castShape(from, { x: 0, y: 0, z: 0, w: 1 }, dir, new RAPIER.Ball(radius), 0, max, true, undefined, CAMERA, undefined, ignore?.body);
    return hit ? hit.time_of_impact : max;
  }

  /** true kalau garis pandang tidak terhalang dinding. */
  sees(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): boolean {
    const d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
    return !this.world.castRay(new RAPIER.Ray(a, d), 0.98, true, RAPIER.QueryFilterFlags.ONLY_FIXED, BODY);
  }
}

/** Badan kinematis dengan pengendali gerak: meluncur di dinding, naik undakan, menempel ke tanah. */
export class Mover {
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  private readonly control: RAPIER.KinematicCharacterController;
  private readonly world: RAPIER.World;

  constructor(world: RAPIER.World, shape: RAPIER.ColliderDesc) {
    this.world = world;
    this.body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    this.collider = world.createCollider(shape, this.body);
    this.control = world.createCharacterController(0.02);
    this.control.setSlideEnabled(true);
    this.control.setMaxSlopeClimbAngle(Math.PI / 3.2);
  }

  set enabled(on: boolean) { this.collider.setEnabled(on); }

  place(x: number, y: number, z: number, yaw = 0): void {
    this.body.setTranslation({ x, y, z }, true);
    this.body.setNextKinematicTranslation({ x, y, z });
    this.turn(yaw);
  }

  /** Ubah tinggi saja. */
  lift(y: number): void {
    const p = this.body.translation(), n = { x: p.x, y, z: p.z };
    this.body.setTranslation(n, true);
    this.body.setNextKinematicTranslation(n);
  }

  turn(yaw: number): void {
    const r = { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
    this.body.setRotation(r, true);
    this.body.setNextKinematicRotation(r);
  }

  /** Coba bergerak; mengembalikan perpindahan yang benar-benar terjadi. */
  move(d: { x: number; y: number; z: number }): { x: number; y: number; z: number; grounded: boolean } {
    this.control.computeColliderMovement(this.collider, d, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, BODY);
    const m = this.control.computedMovement(), p = this.body.translation();
    const next = { x: p.x + m.x, y: p.y + m.y, z: p.z + m.z };
    this.body.setTranslation(next, true);
    this.body.setNextKinematicTranslation(next);
    return { x: m.x, y: m.y, z: m.z, grounded: this.control.computedGrounded() };
  }

  remove(): void {
    this.world.removeCharacterController(this.control);
    this.world.removeRigidBody(this.body);
  }
}
