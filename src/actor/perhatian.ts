import type { Vector3 } from 'three/webgpu';

/** Sesuatu yang menarik mata: letaknya, seberapa menarik (1 = orang lewat, 5 = tabrakan), dan sampai sejauh apa terasa. */
export interface Hal { x: number; y: number; z: number; power: number; reach: number;
  /** Pemilik letaknya kalau bergerak: matanya mengikuti. */
  who?: { x: number; z: number } }
interface Kejadian extends Hal { until: number }
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const events: Kejadian[] = [];
let now = 0;
/** Benda bergerak di sekitar pemain (kendaraan, hewan), diisi ulang oleh main. */
export const lewat: Hal[] = [];

/** Kabarkan kejadian: orang di sekitarnya menoleh. */
export function notice(x: number, y: number, z: number, power = 3, seconds = 2.2, reach = 18): void {
  if (events.length > 7) events.shift();
  events.push({ x, y, z, power, reach, until: now + seconds });
}
export function tick(dt: number): void { now += dt; for (let i = events.length - 1; i >= 0; i--) if (events[i].until < now) events.splice(i, 1); }

/** Nilai satu hal bagi orang di (x, z) yang menghadap `yaw`; 0 = tidak terlihat atau terlalu jauh. */
export function worth(h: Hal, x: number, z: number, yaw: number): number {
  const dx = h.x - x, dz = h.z - z, d = Math.hypot(dx, dz); if (d > h.reach || d < 0.35) return 0;
  const off = Math.abs(wrap(Math.atan2(dx, dz) - yaw)), wide = h.power >= 3 ? 2.1 : 1.45; if (off > wide) return 0;
  return h.power * (1 - d / h.reach) * (1 - 0.45 * (off / wide));
}

/**
 * Pandangan satu orang: melirik hal paling menarik sebentar, lalu kembali ke depan. Kejadian keras langsung memotong,
 * hal biasa menunggu giliran, jadi orang tidak menatap terus-menerus.
 */
export class Perhatian {
  private target: Hal | null = null;
  private left = Math.random() * 2;
  private loud = 0;
  /** Titik yang dilihat sekarang, atau null. `extra` = calon tambahan, mis. pemain atau teman di sebelah. */
  update(dt: number, x: number, z: number, yaw: number, extra: () => Hal[], out: Vector3): Vector3 | null {
    this.left -= dt; this.loud -= dt;
    for (const e of events) if (e.power >= 3 && this.target !== e && this.loud < 0 && worth(e, x, z, yaw) > 0.4) { this.target = e; this.left = 0.9 + Math.random() * 1.2; this.loud = 1.2; }
    if (this.left < 0) {
      if (this.target) { this.target = null; this.left = 0.5 + Math.random() * 2.2; } else {
        let best = 0.12; for (const h of [...extra(), ...events, ...lewat]) { const w = worth(h, x, z, yaw) * (0.7 + Math.random() * 0.6); if (w > best) { best = w; this.target = h; } }
        this.left = this.target ? 0.9 + Math.random() * 1.9 : 0.4 + Math.random() * 0.7;
      }
    }
    const t = this.target; if (!t) return null;
    if (t.who) { t.x = t.who.x; t.z = t.who.z; }
    if (worth(t, x, z, yaw) <= 0) { this.target = null; this.left = 0.3; return null; }
    return out.set(t.x, t.y, t.z);
  }
}
