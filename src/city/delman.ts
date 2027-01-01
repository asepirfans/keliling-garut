import { BufferAttribute, BufferGeometry, Line, LineBasicNodeMaterial, Quaternion, Vector3, type Group, type Scene } from 'three/webgpu';
import type { Actor } from '../actor/actor.ts';
import type { Vehicle } from '../vehicle/vehicle.ts';
import { Horse } from './horse.ts';

const p = new Vector3(), pole = new Vector3(), side = new Vector3(), turn = new Quaternion(), UP = new Vector3(0, 1, 0);
/** Tinggi pinggul pose duduk, dalam satuan tinggi pinggul berdiri. */
const SIT = 0.655;

/** Dudukkan orang di bangku kendaraan; `face` = arah hadap terhadap kendaraan. */
export function seat(a: Actor, v: Vehicle, x: number, y: number, z: number, face: number, dt: number, far = false): void {
  a.rig ??= new Quaternion();
  v.body.getWorldQuaternion(a.rig).multiply(turn.setFromAxisAngle(UP, face));
  a.yaw = v.yaw + face;
  a.root.position.copy(v.point(x, y + 0.075 - SIT * a.hip, z, p));
  a.speed = 0;
  a.update(dt, far);
}

/** Kuda, kusir, dan tali kendali. Dipasang Traffic sebagai "pengendara" kendaraan jenis delman. */
export class DelmanCrew {
  readonly horse: Horse;
  readonly driver: Actor;
  private readonly reins: Line[] = [];
  private readonly scene: Scene;
  private last = 0;

  constructor(horse: Group, driver: Actor, scene: Scene, onStep: (v: Vector3) => void) {
    this.scene = scene;
    this.horse = new Horse(horse);
    this.driver = driver;
    driver.play('sit', false, 0.01);
    this.horse.onStep = () => onStep(this.horse.root.getWorldPosition(new Vector3()));
    const m = new LineBasicNodeMaterial({ color: 0x1c120b });
    for (let i = 0; i < 2; i++) { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(9 * 3), 3)); const l = new Line(g, m); l.frustumCulled = false; this.reins.push(l); scene.add(l); }
    scene.add(driver.root);
  }

  sync(v: Vehicle, dt: number, far = false): void {
    if (this.horse.root.parent !== v.body) { v.body.add(this.horse.root); this.horse.root.position.set(0, 0, 1.12); }
    this.last += ((v.speed > 0.2 ? v.spin / Math.max(v.speed, 0.8) : 0) - this.last) * Math.min(dt * 4, 1);
    this.horse.update(dt, v.speed, Math.max(Math.min(this.last * 2.4, 1), -1), far);
    seat(this.driver, v, 0.2, 1.06, -0.2, 0, dt, far);
    side.set(Math.cos(v.yaw), 0, -Math.sin(v.yaw));
    if (!far) {
      this.driver.fist();
      for (const s of [1, -1] as const) { pole.copy(side).multiplyScalar(s * 0.8); pole.y = -0.6; this.driver.reach(`${s > 0 ? 'Left' : 'Right'}Arm`, v.point(0.2 + s * 0.13, 1.33, 0.2, p), pole); pole.copy(side).multiplyScalar(s * 0.3).addScaledVector(v.forward, 1); this.driver.reach(`${s > 0 ? 'Left' : 'Right'}UpLeg`, v.point(0.2 + s * 0.14, 0.72, 0.22, p), pole); }
    }
    this.reins.forEach((l, i) => {
      l.visible = !far;
      if (far) return;
      const s = i ? -1 : 1, a = this.driver.bones[`${s > 0 ? 'Left' : 'Right'}Hand`].getWorldPosition(new Vector3()), b = this.horse.bit(s, new Vector3()), pos = l.geometry.getAttribute('position') as BufferAttribute;
      for (let k = 0; k < 9; k++) { const t = k / 8; p.lerpVectors(a, b, t).y -= Math.sin(t * Math.PI) * 0.14; pos.setXYZ(k, p.x, p.y, p.z); }
      pos.needsUpdate = true;
    });
  }

  dispose(): void { this.driver.dispose(); this.horse.root.removeFromParent(); for (const l of this.reins) { l.geometry.dispose(); this.scene.remove(l); } }
}
