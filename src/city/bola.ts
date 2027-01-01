import { Quaternion, Vector3, type Object3D, type Scene } from 'three/webgpu';
import { barang } from '../actor/barang.ts';
import type { Crowd, Person } from './crowd.ts';

const spin = new Quaternion(), axis = new Vector3();
/** Anak-anak mengoper bola di lapangan. Pemain yang menyentuh bolanya ikut menendang. */
export class MainBola {
  private readonly ball: Object3D = barang('bola');
  private from = { x: 0, z: 0 };
  private to = { x: 0, z: 0 };
  private t = 1;
  private len = 1;
  private high = 0;
  private wait = 0;
  private at: Person | null = null;
  /** Dipanggil saat pemain berhasil menendang. */
  onKick: ((kid: Person) => void) | null = null;
  constructor(scene: Scene) { this.ball.visible = false; scene.add(this.ball); }

  update(dt: number, crowd: Crowd, p: Vector3, height: (x: number, z: number) => number, walking: boolean, thump: () => void): void {
    const kids = crowd.people.filter((q) => q.role === 'bola' && !q.puppet && !q.away && Math.hypot(q.x - p.x, q.z - p.z) < 48);
    this.ball.visible = kids.length > 1;
    if (!this.ball.visible) { this.at = null; return; }
    if (!this.at || !kids.includes(this.at)) { this.at = kids[0]; const s = Math.sin(this.at.actor.yaw), c = Math.cos(this.at.actor.yaw); this.from = this.to = { x: this.at.x + s * 0.45, z: this.at.z + c * 0.45 }; this.t = 1; this.wait = 0.6; }
    const b = this.ball.position;
    if (this.t < 1) {
      const was = this.t;
      this.t = Math.min(this.t + dt / this.len, 1);
      const k = 1 - (1 - this.t) ** 1.35, x = this.from.x + (this.to.x - this.from.x) * k, z = this.from.z + (this.to.z - this.from.z) * k, hop = Math.abs(Math.sin(this.t * Math.PI * 2)) * this.high * (1 - this.t);
      axis.set(this.to.z - this.from.z, 0, this.from.x - this.to.x).normalize();
      this.ball.quaternion.premultiply(spin.setFromAxisAngle(axis, Math.hypot(x - b.x, z - b.z) / 0.11));
      b.set(x, height(x, z) + 0.11 + hop, z);
      if (was < 1 && this.t === 1) this.wait = 0.25 + Math.random() * 0.5;
    } else {
      b.set(this.to.x, height(this.to.x, this.to.z) + 0.11, this.to.z);
      this.wait -= dt;
      const kid = this.at;
      kid.actor.turnTo(Math.atan2(b.x - kid.x, b.z - kid.z));
      if (this.wait < 0 && kid.busy <= 0) {
        const next = kids.filter((q) => q !== kid)[Math.floor(Math.random() * (kids.length - 1))];
        kid.actor.turnTo(Math.atan2(next.x - kid.x, next.z - kid.z));
        kid.actor.play('kick', true, 0.08);
        this.wait = 99;
        setTimeout(() => { if (kid.actor.posing === 'kick') kid.actor.play(null); }, 760);
        setTimeout(() => { thump(); this.pass(next, 1); }, 300);
      }
    }
    // Pemain menendang bola yang lewat.
    if (walking && this.wait < 90 && Math.hypot(b.x - p.x, b.z - p.z) < 0.55 && b.y - p.y < 0.6) {
      const kid = kids.sort((q, r) => Math.hypot(r.x - p.x, r.z - p.z) - Math.hypot(q.x - p.x, q.z - p.z))[0];
      thump(); this.pass(kid, 1.4); this.onKick?.(kid);
    }
    for (const k of kids) if (k !== this.at && !k.actor.posing && k.busy <= 0) k.actor.turnTo(Math.atan2(b.x - k.x, b.z - k.z));
  }
  private pass(to: Person, power: number): void {
    const b = this.ball.position, dx = to.x - b.x, dz = to.z - b.z, l = Math.hypot(dx, dz) || 1;
    this.from = { x: b.x, z: b.z }; this.to = { x: to.x - (dx / l) * 0.42, z: to.z - (dz / l) * 0.42 };
    this.len = Math.max(l / (5.2 * power), 0.45); this.high = 0.25 + Math.random() * 0.5 * power; this.t = 0; this.wait = 0; this.at = to;
  }
}
