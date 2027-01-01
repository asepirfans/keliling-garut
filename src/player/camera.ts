import { Vector3, type PerspectiveCamera } from 'three/webgpu';
import type { Mover, Physics } from '../core/physics.ts';

const damp = (a: number, b: number, k: number, dt: number): number => a + (b - a) * (1 - Math.exp(-k * dt));
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const dir = new Vector3(), side = new Vector3(), from = new Vector3(), pivot = new Vector3();

export interface Subject { position: Vector3; heading: number; speed: number; lean: number; spin: number; kind: 'kaki' | 'motor' | 'mobil'; body: Mover; idleLook: number; reverse: boolean }
/** Di dalam ruangan kamera lebih dekat dan lensanya lebih lebar. */
const ROOM_RIG = { height: 1.5, far: 2.5, shoulder: 0.34, lag: 12, pitch: 0.16 };
const RIGS = {
  kaki: { height: 1.46, far: 3.5, shoulder: 0.46, lag: 11, pitch: 0.13 },
  motor: { height: 1.42, far: 4.5, shoulder: 0.12, lag: 18, pitch: 0.2 },
  mobil: { height: 1.7, far: 7, shoulder: 0, lag: 18, pitch: 0.22 },
};

/**
 * Kamera bahu orang ketiga. Pegas di titik fokus, tongkat yang memendek sebelum menabrak dinding
 * (kumis kiri-kanan mendahului), dan kembali ke belakang pemain kalau pandangan tidak digeser.
 */
export class ChaseCamera {
  yaw = Math.PI / 2;
  pitch = 0.13;
  zoom = 1;
  shake = 0;
  fov = 55;
  /** Panjang tongkat saat ini; badan disembunyikan kalau terlalu pendek. */
  distance = 3.5;
  indoors = false;
  /** Turbo 0-1: lensa melebar dan kamera sedikit tertinggal. */
  rush = 0;
  private shoulder = 0.46;
  private back = 0;
  private tilt = 0;
  private peek = 0;
  private swing = 0;
  private readonly focus = new Vector3();
  private readonly camera: PerspectiveCamera;
  private readonly physics: Physics;
  private readonly height: (x: number, z: number) => number;

  constructor(camera: PerspectiveCamera, physics: Physics, height: (x: number, z: number) => number) { this.camera = camera; this.physics = physics; this.height = height; }

  snap(p: Vector3): void { this.focus.copy(p).setY(p.y + RIGS.kaki.height); }

  /** Jarak bebas untuk kamera dari titik ini. */
  free(from: Vector3, way: Vector3, max: number, body: Mover): number { return this.physics.clear(from, way, max, body, 0.12); }

  look(dx: number, dy: number, zoom: number): void {
    this.yaw -= dx;
    this.pitch = Math.min(Math.max(this.pitch + dy, -0.55), 1.2);
    this.zoom = Math.min(Math.max(this.zoom * 1.12 ** zoom, 0.5), 2);
  }

  update(s: Subject, dt: number): void {
    const r = this.indoors && s.kind === 'kaki' ? ROOM_RIG : RIGS[s.kind], c = this.camera;
    if (s.idleLook > (s.kind === 'kaki' ? 1.4 : 1) && s.speed > 0.6) {
      this.back = s.reverse && s.speed > 1 ? this.back + dt : 0;
      const off = wrap(s.heading + (this.back > 1.2 ? Math.PI : 0) - this.yaw);
      // Jalan kaki: hanya ikut berbelok pelan; jalan ke arah kamera tidak memutar pandangan.
      if (s.kind === 'kaki') { if (Math.abs(off) < 2.1) this.yaw += Math.sin(off) * Math.min(s.speed * 0.42, 1.5) * dt; } else { this.swing = damp(this.swing, Math.min(Math.max(off * 2.8, -2.4), 2.4), 7, dt); this.yaw += this.swing * dt; }
      this.pitch = damp(this.pitch, r.pitch, 0.7, dt);
    }
    else this.swing = damp(this.swing, 0, 10, dt);
    pivot.copy(s.position).setY(s.position.y + r.height);
    // Jarak pegas dibatasi supaya teleportasi atau kendaraan cepat tidak meninggalkan kamera.
    if (this.focus.distanceToSquared(pivot) > 36) this.focus.copy(pivot);
    this.focus.x = damp(this.focus.x, pivot.x, r.lag, dt);
    this.focus.z = damp(this.focus.z, pivot.z, r.lag, dt);
    this.focus.y = damp(this.focus.y, pivot.y, 9, dt);
    const back = (yaw: number, out: Vector3): Vector3 => { const cp = Math.cos(this.pitch); return out.set(-Math.sin(yaw) * cp, Math.sin(this.pitch), -Math.cos(yaw) * cp); };
    const far = (r.far + Math.min(s.speed, 20) * (s.kind === 'kaki' ? 0.1 : 0.07) + this.rush * 0.5) * this.zoom;
    // Bahu kanan, atau kiri kalau di kanan ada dinding.
    side.set(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    let want = r.shoulder;
    if (want > 0.05) {
      const room = this.physics.clear(this.focus, side, want + 0.15, s.body);
      if (room < want) { side.negate(); const other = this.physics.clear(this.focus, side, want + 0.15, s.body); side.negate(); want = other > room + 0.15 ? -Math.min(other, r.shoulder) : Math.max(room - 0.02, 0); }
    }
    this.shoulder = damp(this.shoulder, want, 5, dt);
    if (Math.abs(this.shoulder) > Math.abs(want) && Math.sign(this.shoulder) === Math.sign(want)) this.shoulder = damp(this.shoulder, want, 14, dt);
    from.copy(this.focus).addScaledVector(side, this.shoulder);
    const free = this.physics.clear(from, back(this.yaw, dir), far, s.body);
    let soft = free;
    for (const w of [-0.32, 0.32]) soft = Math.min(soft, Math.max(this.physics.clear(from, back(this.yaw + w, dir), far, s.body, 0.12) * 1.25, free * 0.62));
    this.distance = damp(this.distance, soft, soft < this.distance ? 9 : 2.6, dt);
    this.distance = Math.max(Math.min(this.distance, free), 0.15);
    c.position.copy(from).addScaledVector(back(this.yaw, dir), this.distance);
    c.position.y = Math.max(c.position.y, this.height(c.position.x, c.position.z) + 0.28);
    this.shake = damp(this.shake, 0, 7, dt);
    // Di motor, pandangan ikut rebah sedikit dan mengintip ke arah belokan.
    this.tilt = damp(this.tilt, s.lean * 0.3, 4.5, dt); this.peek = damp(this.peek, s.kind === 'motor' ? Math.min(Math.max(s.spin * 0.16, -0.16), 0.16) : 0, 3, dt);
    c.rotation.set(-this.pitch + (Math.random() - 0.5) * (this.shake + this.rush * 0.012) * 0.3, this.yaw + Math.PI + this.peek, this.tilt + (Math.random() - 0.5) * this.shake * 0.2, 'YXZ');
    const fov = this.fov + (this.indoors ? 9 : 0) + (s.kind === 'kaki' ? (s.speed > 3 ? 4 : 0) : Math.min(s.speed * 0.7, 12) + this.rush * 11);
    if (Math.abs(c.fov - fov) > 0.05) { c.fov = damp(c.fov, fov, 3, dt); c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
  }
}
