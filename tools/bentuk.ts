import { signedArea, type Point } from './osm.ts';
import { segmentDistance } from './raster.ts';

/** Buang titik kembar dan titik yang segaris (simpangan < 5 cm). */
export function clean(ring: Point[]): Point[] {
  const pts = ring.filter((p, i) => { const q = ring[(i + 1) % ring.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05; });
  return pts.filter((p, i) => segmentDistance(p, pts[(i + pts.length - 1) % pts.length], pts[(i + 1) % pts.length]) > 0.05);
}
export function centroid(ring: Point[]): Point {
  const a = signedArea(ring) * 6;
  let x = 0, z = 0;
  const [ox, oz] = ring[0];
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const ax = ring[j][0] - ox, az = ring[j][1] - oz, bx = ring[i][0] - ox, bz = ring[i][1] - oz, c = ax * bz - bx * az;
    x += (ax + bx) * c;
    z += (az + bz) * c;
  }
  return [ox + x / a, oz + z / a];
}
/** Segi empat yang hampir siku-siku. */
export const isRect = (r: Point[]): boolean => r.length === 4 && r.every((p, i) => {
  const a = r[(i + 3) % 4], b = r[(i + 1) % 4];
  const u = [a[0] - p[0], a[1] - p[1]], v = [b[0] - p[0], b[1] - p[1]];
  return Math.abs(u[0] * v[0] + u[1] * v[1]) / (Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1])) < 0.17;
});
