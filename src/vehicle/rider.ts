import { Quaternion, Vector3, type Scene } from 'three/webgpu';
import type { Actor } from '../actor/actor.ts';
import { rotateWorld } from '../actor/ik.ts';
import { grasp } from '../actor/laku.ts';
import type { Vehicle } from './vehicle.ts';

const inner = new Vector3(), bar = new Vector3(), top = new Vector3(), ahead = new Vector3();
const UP = new Vector3(0, 1, 0), tmp = new Vector3(), turn = new Quaternion();
const p = new Vector3(), pole = new Vector3(), side = new Vector3(), down = new Vector3(0, -0.6, 0);

/** Dudukkan orang di motor: pinggul di jok, tangan di setang yang berputar, kaki di dek. */
export function sitOnMotor(a: Actor, v: Vehicle, dt: number, passenger: boolean, detail: boolean): void {
  a.rig ??= new Quaternion();
  v.body.getWorldQuaternion(a.rig);
  const st = v.style, [, height, seat] = passenger ? st.bonceng : st.duduk, clip = passenger ? 'bonceng' : 'motor';
  if (a.posing !== clip) a.play(clip, false, 0.16);
  const hip = a.hipAt(clip, false);
  a.yaw = v.yaw;
  a.root.position.copy(v.point(0, height + 0.075 - hip.y, seat - hip.z, p));
  a.speed = 0;
  a.update(dt, !detail);
  // Badan atas menahan rebah, kepala tetap tegak dan menengok ke arah belokan; saat mengerem badan condong ke depan.
  const fw = v.forward.clone(), b = a.bones, look = Math.min(Math.max(v.spin * 0.55, -0.6), 0.6), brace = Math.min(Math.max(-v.surgeNow * 0.018, -0.1), 0.14);
  a.root.updateMatrixWorld(true);
  rotateWorld(b.Spine, turn.setFromAxisAngle(fw, v.lean * (passenger ? 0.12 : 0.22)));
  rotateWorld(b.Spine1, turn.setFromAxisAngle(tmp.set(Math.cos(v.yaw), 0, -Math.sin(v.yaw)), (passenger ? 0.02 : 0.10) + brace));
  rotateWorld(b.Neck, turn.setFromAxisAngle(fw, v.lean * 0.3)); rotateWorld(b.Head, turn.setFromAxisAngle(fw, v.lean * 0.34));
  if (!passenger) rotateWorld(b.Head, turn.setFromAxisAngle(UP, look));
  if (!passenger) a.fist();
  side.set(Math.cos(v.yaw), 0, -Math.sin(v.yaw));
  const f = v.forward.clone();
  for (const s of [1, -1] as const) {
    const L = s > 0 ? 'Left' : 'Right';
    if (!passenger) {
      pole.copy(side).multiplyScalar(s * 0.62).add(down).addScaledVector(f, -0.42);
      // Telapak menutup gagang dari atas, jari melingkar ke depan bawah; ikut setang yang berbelok.
      v.grip(s * st.pegang[0], st.pegang[1], st.pegang[2], p); v.grip(s * (st.pegang[0] - 0.1), st.pegang[1], st.pegang[2] + 0.035, inner);
      bar.copy(p).sub(inner).normalize(); // sumbu gagang, ke arah luar
      top.copy(v.point(0, 1, 0, top)).sub(v.point(0, 0, 0, inner)).normalize(); ahead.crossVectors(bar, top).multiplyScalar(-s).normalize(); if (ahead.dot(f) < 0) ahead.negate();
grasp(a, L, p.addScaledVector(top, 0.012).addScaledVector(ahead, -0.02), ahead.clone().multiplyScalar(0.8).addScaledVector(top, 0.42), ahead.clone().multiplyScalar(0.62).addScaledVector(top, -0.72), 1, pole.clone());
      const stop = Math.abs(v.speed) < 0.4 && s > 0; // kaki kiri turun saat berhenti
      pole.copy(f).addScaledVector(side, s * 0.55);
      a.reach(`${L}UpLeg`, stop ? v.point(0.30, 0.09, 0.05, p) : v.point(s * st.pijak[0], st.pijak[1] + 0.09, st.pijak[2] - 0.03, p), pole);
    } else {
      pole.copy(f).addScaledVector(side, s * 0.75);
      a.reach(`${L}UpLeg`, v.point(s * 0.25, 0.37, seat + 0.3, p), pole);
      pole.copy(side).multiplyScalar(s).add(down);
      a.reach(`${L}Arm`, v.point(s * 0.17, height + 0.17, seat + 0.36, p), pole);
    }
  }
}

/** Pengemudi mobil: pinggul di jok, kedua tangan di setir. */
export function sitInCar(a: Actor, v: Vehicle, dt: number, detail: boolean): void {
  a.rig ??= new Quaternion();
  v.body.getWorldQuaternion(a.rig);
  const st = v.style, [x, y, z] = st.duduk, hip = a.hipAt('setir', false);
  if (a.posing !== 'setir') a.play('setir', false, 0.16);
  a.yaw = v.yaw;
  a.root.position.copy(v.point(x - hip.x, y + 0.04 - hip.y, z - hip.z, p));
  a.speed = 0;
  a.update(dt, !detail);
  a.root.updateMatrixWorld(true);
  rotateWorld(a.bones.Head, turn.setFromAxisAngle(UP, Math.min(Math.max(v.spin * 0.5, -0.5), 0.5)));
  a.fist();
  side.set(Math.cos(v.yaw), 0, -Math.sin(v.yaw));
  // Tangan mengikuti lingkar setir saat berbelok.
  const mid = -0.406, r = Math.abs(st.pegang[0] - mid), t = v.steer * 1.6;
  for (const s of [1, -1] as const) { pole.copy(side).multiplyScalar(s * 0.6).add(down); a.reach(`${s > 0 ? 'Left' : 'Right'}Arm`, v.point(mid + s * r * Math.cos(t), st.pegang[1] + s * r * Math.sin(t) * 0.9, st.pegang[2] - 0.06, p), pole); }
}

export class Rider {
  readonly actor: Actor;
  constructor(actor: Actor, scene: Scene) {
    this.actor = actor;
    actor.play('motor', false, 0.01);
    scene.add(actor.root);
  }
  private n = Math.floor(Math.random() * 4);
  private late = 0;
  private readonly letak = new Vector3();
  private readonly arah = new Quaternion();
  /** Yang jauh cukup dihitung sendinya tiap empat gambar; di antaranya badannya ikut motor sebagai satu benda. */
  sync(v: Vehicle, dt: number, far = false): void {
    const r = this.actor.root; this.late += dt; v.body.getWorldQuaternion(turn);
    if (far && ++this.n % 4) { r.position.copy(this.letak).applyQuaternion(turn).add(v.body.getWorldPosition(p)); r.quaternion.copy(turn).multiply(this.arah); return; }
    sitOnMotor(this.actor, v, this.late, false, true); this.late = 0;
    v.body.getWorldQuaternion(turn).invert(); this.letak.copy(r.position).sub(v.body.getWorldPosition(p)).applyQuaternion(turn); this.arah.copy(turn).multiply(r.quaternion);
  }
  dispose(): void { this.actor.dispose(); }
}
