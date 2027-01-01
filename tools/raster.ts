import { insideRing, type Point } from './osm.ts';

/** Kanal jarak bertanda: < 0 di dalam bentuk. Dipotong pada +-range meter. */
export class DistanceMask {
  readonly size: number;
  readonly half: number;
  readonly range: number;
  readonly data: Float32Array;

  constructor(size: number, half: number, range: number) {
    this.size = size;
    this.half = half;
    this.range = range;
    this.data = new Float32Array(size * size).fill(range);
  }

  private each(box: [number, number, number, number], fn: (p: Point) => number): void {
    const cell = (2 * this.half) / this.size;
    const lo = (v: number) => Math.max(0, Math.floor((v - this.range + this.half) / cell));
    const hi = (v: number) => Math.min(this.size - 1, Math.ceil((v + this.range + this.half) / cell));
    for (let j = lo(box[1]); j <= hi(box[3]); j++) {
      for (let i = lo(box[0]); i <= hi(box[2]); i++) {
        const d = fn([(i + 0.5) * cell - this.half, (j + 0.5) * cell - this.half]);
        const at = j * this.size + i;
        if (d < this.data[at]) this.data[at] = Math.max(d, -this.range);
      }
    }
  }

  line(pts: Point[], halfWidth: number): void {
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1], b = pts[k];
      const box: [number, number, number, number] = [
        Math.min(a[0], b[0]) - halfWidth, Math.min(a[1], b[1]) - halfWidth, Math.max(a[0], b[0]) + halfWidth, Math.max(a[1], b[1]) + halfWidth,
      ];
      this.each(box, (p) => segmentDistance(p, a, b) - halfWidth);
    }
  }

  area(outer: Point[], holes: Point[][]): void {
    const xs = outer.map((p) => p[0]), zs = outer.map((p) => p[1]);
    const rings = [outer, ...holes];
    this.each([Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], (p) => {
      let d = Infinity;
      for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) d = Math.min(d, segmentDistance(p, ring[j], ring[i]));
      return insideRing(p, outer) && !holes.some((h) => insideRing(p, h)) ? -d : d;
    });
  }

  /** 128 = tepi, lebih besar = di dalam. */
  byte(i: number): number {
    return Math.round(Math.min(Math.max(128 - (this.data[i] / this.range) * 127, 0), 255));
  }
}

export function segmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const l2 = dx * dx + dz * dz;
  const t = l2 ? Math.min(Math.max(((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2, 0), 1) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
}
