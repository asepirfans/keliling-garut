import type { PerspectiveCamera } from 'three/webgpu';
import { Vector3 } from 'three/webgpu';
import { byId } from './hud.ts';

type P = [number, number, number];
/** Gerak kamera halaman depan: dari, ke, dan titik yang dilihat. */
const SHOTS: { from: P; to: P; look: P; look2?: P }[] = [
  { from: [96, 5.2, -51], to: [34, 6.4, -50], look: [66, 4.5, -8], look2: [48, 6, -4] },
  { from: [0, 0, 0], to: [0, 0, 0], look: [0, 0, 0] }, // delman di pangkalan, diisi aim()
  { from: [58, 2.6, 24], to: [44, 13, 16], look: [-16, 13, 0], look2: [-16, 15, 0] },
  { from: [70, 30, 128], to: [68, 21, 100], look: [58, 0, 10], look2: [56, 2, -10] },
];
const SECONDS = 15;

/** Halaman depan: kamera melayang di atas kota yang hidup, menu di atasnya. */
export class Title {
  shown = false;
  private clock = 0;
  private shot = -1;
  private readonly at = new Vector3();
  private readonly look = new Vector3();
  /** Titik pusat kota yang harus dimuat dan dihidupkan. */
  readonly focus = new Vector3(60, 0, 0);

  open(): void { this.shown = true; document.body.classList.add('judul'); byId('judul').hidden = false; }
  close(): void { this.shown = false; document.body.classList.remove('judul'); byId('judul').hidden = true; }

  /** true kalau baru berpindah gambar; pemanggil memuat bangunan di sekitar `focus`. */
  /** Arahkan gambar kedua ke delman yang mangkal. */
  aim(c: { x: number; z: number; yaw: number }): void {
    const s = SHOTS[1], fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), at = (a: number, r: number, y: number): P => [c.x + fx * a - fz * r, y, c.z + fz * a + fx * r];
    s.from = at(5.6, 2.6, 1.35); s.to = at(4, 4.6, 1.7); s.look = at(0.4, -0.2, 1.3); s.look2 = at(0, 0, 1.35);
  }

  update(dt: number, camera: PerspectiveCamera, height: (x: number, z: number) => number): boolean {
    this.clock = Math.max(this.clock + dt, 0);
    const n = Math.floor(this.clock / SECONDS) % SHOTS.length, s = SHOTS[n], t = (this.clock % SECONDS) / SECONDS, k = t * t * (3 - 2 * t) * 0.6 + t * 0.4, cut = n !== this.shot;
    this.shot = n;
    this.at.set(...s.from).lerp(this.look.set(...s.to), k);
    this.at.y += height(this.at.x, this.at.z);
    const a = this.look.set(...s.look).lerp(new Vector3(...(s.look2 ?? s.look)), k);
    a.y += height(a.x, a.z);
    camera.position.copy(this.at);
    camera.fov = innerWidth < innerHeight ? 62 : 46;
    // Pada layar lebar, isi gambar digeser ke kanan supaya tidak tertutup menu.
    const wide = innerWidth > innerHeight ? 0.13 : 0;
    camera.setViewOffset(innerWidth, innerHeight, -innerWidth * wide, 0, innerWidth, innerHeight);
    camera.lookAt(a);
    camera.updateMatrixWorld();
    this.focus.set((this.at.x + a.x) / 2, 0, (this.at.z + a.z) / 2);
    this.focus.y = height(this.focus.x, this.focus.z);
    const edge = Math.min(t, 1 - t) * SECONDS;
    byId('gelap').style.opacity = this.clock < 1 ? '' : edge < 0.5 ? String(1 - edge / 0.5) : '';
    return cut;
  }
  leave(camera: PerspectiveCamera): void { camera.clearViewOffset(); byId('gelap').style.opacity = ''; this.shot = -1; this.close(); }
}
