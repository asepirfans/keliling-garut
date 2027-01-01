/** Pegas redam kritis untuk laju 2D: respons cepat tanpa loncatan percepatan. `half` = waktu paruh (detik). */
export class Glide {
  x = 0; z = 0;
  private ax = 0; private az = 0;
  reset(x = 0, z = 0): void { this.x = x; this.z = z; this.ax = this.az = 0; }
  toward(gx: number, gz: number, half: number, dt: number): void {
    const y = (2 * Math.LN2) / half, e = Math.exp(-y * dt);
    const jx = this.x - gx, jz = this.z - gz, kx = this.ax + jx * y, kz = this.az + jz * y;
    this.x = e * (jx + kx * dt) + gx; this.z = e * (jz + kz * dt) + gz;
    this.ax = e * (this.ax - kx * y * dt); this.az = e * (this.az - kz * y * dt);
  }
  get speed(): number { return Math.hypot(this.x, this.z); }
}
export const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
export const damp = (a: number, b: number, k: number, dt: number): number => a + (b - a) * (1 - Math.exp(-k * dt));
export const clamp = (v: number, a: number, b: number): number => Math.min(Math.max(v, a), b);
