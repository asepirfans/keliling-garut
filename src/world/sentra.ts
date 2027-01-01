import type { MapData } from '../../shared/map-types.ts';
import { LAPAK } from '../city/models.ts';
import { RING, type Sentra, type Titik } from './singgah.ts';

interface Ask { height(x: number, z: number): number; clear(x: number, z: number, r: number): boolean; road(x: number, z: number): boolean; side(x: number, z: number): { x: number; z: number; yaw: number }; dodol: { x: number; z: number; yaw: number } }

/** Cari tempat untuk pamidangan dan kandang di Leles, lapak cukur di Tarogong, lapak jaket di Sukaregang, dan kawah dodol di alun-alun. */
export function findSentra(map: MapData, q: Ask): Sentra {
  const flat = (x: number, z: number, r: number) => { let lo = 1e9, hi = -1e9; for (let i = 0; i < 8; i++) { const h = q.height(x + Math.sin(i * 0.785) * r, z + Math.cos(i * 0.785) * r); lo = Math.min(lo, h); hi = Math.max(hi, h); } return hi - lo; };
  const open = (x: number, z: number, r: number) => { if (!q.clear(x, z, 1.2) || q.road(x, z)) return false; for (let d = 2; d <= r; d += 2) for (let i = 0, n = Math.ceil((d * 6.28) / 2.2); i < n; i++) { const a = (i / n) * 6.28319, u = x + Math.sin(a) * d, v = z + Math.cos(a) * d; if (!q.clear(u, v, 1.1) || q.road(u, v)) return false; } return true; };
  const hub = (id: string) => map.places.find((p) => p.id === id) ?? { x: 65, z: 14 }, leles = hub('leles'), taro = hub('tarogong');
  // Lapangan datar terdekat dari Alun-alun Leles yang memuat gelanggang dan kandangnya.
  let field: { x: number; z: number; yaw: number } | null = null, pen: { x: number; z: number; yaw: number } | null = null;
  for (let r = 60; r < 1100 && !field; r += 9) for (let i = 0, n = Math.ceil((r * 6.28) / 11); i < n && !field; i++) {
    const a = (i / n) * 6.28319, x = leles.x + Math.sin(a) * r, z = leles.z + Math.cos(a) * r;
    if (!q.clear(x, z, 3) || flat(x, z, RING) > 0.7 || !open(x, z, RING + 2.6)) continue;
    const s = q.side(x, z); if (Math.hypot(s.x - x, s.z - z) > 70) continue;
    for (let k = 0; k < 16; k++) { const b = (k / 16) * 6.28319, u = x + Math.sin(b) * (RING + 8), v = z + Math.cos(b) * (RING + 8); if (flat(u, v, 2.4) < 0.5 && open(u, v, 4)) { field = { x, z, yaw: b }; pen = { x: u, z: v, yaw: b + Math.PI }; break; } }
  }
  field ??= { x: 65, z: 14, yaw: 0 }; pen ??= { x: 65, z: 28, yaw: Math.PI };
  // Kawah di samping lapak dodol.
  const d = q.dodol; let kawah = { x: d.x + Math.cos(d.yaw) * 2.6, z: d.z - Math.sin(d.yaw) * 2.6, yaw: d.yaw };
  search: for (const front of [0.3, 0.9, -0.3, 1.5]) for (const u of [2.1, -2.1, 2.5, -2.5, 3, -3, 3.6, -3.6, 4.4, -4.4]) { const x = d.x + Math.cos(d.yaw) * u + Math.sin(d.yaw) * front, z = d.z - Math.sin(d.yaw) * u + Math.cos(d.yaw) * front, bx = x - Math.sin(d.yaw) * 0.95, bz = z - Math.cos(d.yaw) * 0.95; if (q.clear(x, z, 0.72) && q.clear(bx, bz, 0.4) && !q.road(x, z)) { kawah = { x, z, yaw: d.yaw }; break search; } }
  // Sukaregang ada di Jalan Ahmad Yani sebelah timur; titik persisnya perkiraan.
  const props = (['rakbaju', 'becak', 'motor', 'pot'] as const).flatMap((k) => { const d = map.decor[k] ?? [], o: [number, number][] = []; for (let i = 0; i < d.length; i += 3) if (Math.abs(d[i] - 1120) < 260) o.push([d[i], d[i + 1]]); return o; });
  let jaket = q.side(1120, -30);
  for (let i = 0; i < 50; i++) { const s = q.side(1120 + (i % 2 ? -1 : 1) * i * 4, -30), x = s.x - Math.sin(s.yaw) * 1.1, z = s.z - Math.cos(s.yaw) * 1.1; if ([-1.5, 0, 1.5].every((u) => q.clear(x + Math.cos(s.yaw) * u, z - Math.sin(s.yaw) * u, 0.75)) && props.every(([u, v]) => Math.hypot(u - x, v - z) > 2.9)) { jaket = { x, z, yaw: s.yaw }; break; } }
  let best = 1e9, cukur = { x: 65, z: 14, yaw: 0 };
  const l = map.decor.lapak ?? [];
  LAPAK.forEach((f, i) => { const g = Math.hypot(l[i * 3] - taro.x, l[i * 3 + 1] - taro.z); if (f === 2 && g < best) { best = g; cukur = { x: l[i * 3], z: l[i * 3 + 1], yaw: l[i * 3 + 2] }; } });
  // Bengkel di tepi jalan raya Kadungora, dengan ruang untuk bangunannya di belakang.
  const kd = hub('kadungora'), rt = map.luar?.route ?? []; let bengkel: { x: number; z: number; yaw: number } | null = null, near = 1e9;
  for (let i = 0; i < rt.length; i += 2) {
    const g = Math.abs(rt[i + 1] - kd.z); if (g < 60 || g > 700 || g >= near) continue;
    for (const w of [1, -1]) { const s = q.side(rt[i] + w * 9, rt[i + 1]), b = (u: number, v: number) => q.clear(s.x + Math.cos(s.yaw) * u + Math.sin(s.yaw) * v, s.z - Math.sin(s.yaw) * u + Math.cos(s.yaw) * v, 0.7);
      if (Math.hypot(s.x - rt[i], s.z - rt[i + 1]) > 12 || ![-3, -1.5, 0, 1.5, 3].every((u) => [-1.6, -3, -4.6].every((v) => b(u, v))) || flat(s.x - Math.sin(s.yaw) * 3, s.z - Math.cos(s.yaw) * 3, 3) > 0.9) continue;
      near = g; bengkel = { x: s.x - Math.sin(s.yaw) * 2.3, z: s.z - Math.cos(s.yaw) * 2.3, yaw: s.yaw }; }
  }
  bengkel ??= q.side(kd.x, kd.z);
  // Pos ronda di tepi jalan dekat alun-alun.
  let ronda = q.side(130, 60);
  search2: for (let r = 24; r < 130; r += 8) for (let i = 0; i < 16; i++) {
    const a = i * 0.3927, s = q.side(90 + Math.sin(a) * r, 30 + Math.cos(a) * r), c = { x: s.x - Math.sin(s.yaw) * 1.2, z: s.z - Math.cos(s.yaw) * 1.2, yaw: s.yaw };
    if (Math.hypot(s.x - d.x, s.z - d.z) < 16) continue;
    if ([-1.6, 0, 1.6].every((u) => [0.3, -1, -2.2].every((v) => q.clear(c.x + Math.cos(c.yaw) * u + Math.sin(c.yaw) * v, c.z - Math.sin(c.yaw) * u + Math.cos(c.yaw) * v, 0.55))) && flat(c.x, c.z, 2) < 0.5) { ronda = c; break search2; }
  }
  // Bengkel modif di kota dan apotek di alun-alun, Tarogong, serta Kadungora: petak kosong di tepi jalan untuk bangunan selebar `w`.
  const taken: { x: number; z: number }[] = [d, ronda, bengkel, cukur, jaket, { x: 65, z: 14 }], petak = (c: { x: number; z: number }, r0: number, r1: number, w: number, deep: number, tol: number): Titik | null => {
    for (let r = r0; r < r1; r += 9) for (let i = 0, n = Math.max(Math.ceil((r * 6.28) / 16), 8); i < n; i++) {
      const a = (i / n) * 6.28319 + r, s = q.side(c.x + Math.sin(a) * r, c.z + Math.cos(a) * r), o = { x: s.x - Math.sin(s.yaw) * 1.1, z: s.z - Math.cos(s.yaw) * 1.1, yaw: s.yaw };
      if (Math.hypot(o.x - c.x, o.z - c.z) > r1 + 30 || Math.hypot(o.x - c.x, o.z - c.z) < r0 - 12 || taken.some((t) => Math.hypot(t.x - o.x, t.z - o.z) < 17)) continue;
      const at = (u: number, v: number) => [o.x + Math.cos(o.yaw) * u + Math.sin(o.yaw) * v, o.z - Math.sin(o.yaw) * u + Math.cos(o.yaw) * v] as const;
      let ok = true; for (let v = 0.5; ok && v >= -deep; v -= 1.15) for (let u = -w / 2; ok && u <= w / 2 + 0.01; u += w / Math.ceil(w / 1.15)) { const [x, z] = at(u, v); ok = q.clear(x, z, 0.6) && !q.road(x, z); }
      if (!ok || flat(...at(0, -deep / 2), Math.max(w, deep) / 2) > tol) continue;
      taken.push(o); return o;
    }
    return null;
  };
  // Kawasan Alun-alun, Masjid Agung, dan Babancong asli: tidak boleh diisi bangunan karangan.
  const town = { x: 60, z: 30 }, modif = petak(town, 135, 620, 6.8, 5.8, 0.35) ?? petak(town, 135, 900, 6.8, 5.8, 0.8) ?? { ...bengkel, x: bengkel.x + Math.cos(bengkel.yaw) * 9, z: bengkel.z - Math.sin(bengkel.yaw) * 9 };
  const apotek = [petak(town, 125, 420, 4.7, 3.4, 0.45) ?? petak(town, 125, 800, 4.7, 3.4, 0.9), petak(taro, 60, 420, 4.7, 3.4, 0.6), petak(kd, 20, 520, 4.7, 3.4, 0.6)].filter((o) => !!o);
  return { ronda, modif, apotek, bengkel, pamidangan: field, kandang: pen, kawah, jaket, cukur };
}
