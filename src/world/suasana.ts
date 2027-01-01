import type { MapData } from '../../shared/map-types.ts';
import { chunkKey } from '../../shared/map-types.ts';
import { LAPAK } from '../city/models.ts';
import { pushOut } from '../player/collide.ts';

const FORM = new Map<string, number>();
/** Cocokkan lagi nomor bentuk lapak setelah ada lapak yang disingkirkan dari peta. */
export function label(map: MapData): void { const d = map.decor.lapak ?? []; LAPAK.length = 0; for (let i = 0; i < d.length; i += 3) LAPAK.push(FORM.get(`${d[i]},${d[i + 1]}`) ?? 0); }

/**
 * Suasana jalan menurut pengamatan citra satelit dan foto pengunjung (2020-2026): Jl. Ahmad Yani dan alun-alun dinaungi
 * pohon besar, trotoar pertokoannya penuh rak baju, motor berjejer, dan becak mangkal. Letak tiap benda perkiraan.
 */
export function enliven(map: MapData): void {
  const d = map.decor, cell = (x: number, z: number) => `${Math.floor(x / 60)},${Math.floor(z / 60)}`;
  d.becak ??= []; d.rakbaju ??= []; d.lapak = []; LAPAK.length = 0;
  const lanes = new Map<string, number[][]>(), used = new Map<string, number[]>();
  for (const r of map.roads) if (!r.foot) for (let i = 2; i < r.pts.length; i += 2) {
    const s = [...r.pts.slice(i - 2, i + 2), r.width / 2], [ax, az, bx, bz] = s;
    for (let x = Math.floor((Math.min(ax, bx) - 12) / 60); x <= Math.floor((Math.max(ax, bx) + 12) / 60); x++) for (let z = Math.floor((Math.min(az, bz) - 12) / 60); z <= Math.floor((Math.max(az, bz) + 12) / 60); z++) { const k = `${x},${z}`, a = lanes.get(k); if (a) a.push(s); else lanes.set(k, [s]); }
  }
  const mark = (x: number, z: number, r: number) => { const k = cell(x, z), a = used.get(k); if (a) a.push(x, z, r); else used.set(k, [x, z, r]); };
  for (const [k, r] of [['tenda', 2], ['gerobak', 1.3], ['dodol', 1.2], ['tiang', 0.3], ['lampu', 0.3], ['lampu_emas', 0.3], ['bangku', 1], ['pot', 0.4], ['tong', 0.4], ['motor', 0.7], ['mobil', 2.2], ['pohon', 0.6], ['ngobrol', 0.8]] as const) for (let i = 0; i < (d[k]?.length ?? 0); i += 3) if (Math.hypot(d[k][i], d[k][i + 1]) < 1500) mark(d[k][i], d[k][i + 1], r);
  const homes = (x: number, z: number) => { const o = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) o.push(...(map.chunks[chunkKey(x + i * 100, z + j * 100)]?.buildings ?? [])); return o; };
  const free = (x: number, z: number, r: number): boolean => {
    for (const [ax, az, bx, bz, h] of lanes.get(cell(x, z)) ?? []) { const dx = bx - ax, dz = bz - az, t = Math.min(Math.max(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0), 1); if (Math.hypot(x - ax - t * dx, z - az - t * dz) < h + Math.min(r, 0.75)) return false; }
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = used.get(cell(x + i * 60, z + j * 60)) ?? []; for (let k = 0; k < a.length; k += 3) if (Math.hypot(a[k] - x, a[k + 1] - z) < a[k + 2] + r) return false; }
    const [px, pz] = pushOut(x, z, r, homes(x, z));
    return Math.hypot(px - x, pz - z) < 1e-6;
  };
  // Kanstin di dalam lingkaran bundaran digambar oleh pulau bundarannya sendiri
  const rounds = map.luar?.rounds ?? [], kerb: number[] = [];
  for (let i = 0; i < d.kerb.length; i += 3) if (!rounds.some((q) => Math.abs(q.x - d.kerb[i]) < q.r && Math.hypot(q.x - d.kerb[i], q.z - d.kerb[i + 1]) < q.r - 0.5)) kerb.push(d.kerb[i], d.kerb[i + 1], d.kerb[i + 2]);
  d.kerb = kerb;
  let seed = 90210;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const put = (k: 'pohon' | 'becak' | 'rakbaju' | 'motor', x: number, z: number, rot: number, r: number): boolean => { if (!free(x, z, r)) return false; d[k].push(x, z, rot); mark(x, z, r); return true; };
  const tree = (x: number, z: number, size: number) => put('pohon', x, z, rnd() * 6.2 + size * 10, 0.75);

  // Beringin di belakang tribun dan deret pohon sepanjang Jl. Dewi Sartika
  for (const [x, z, s] of [[108.5, 6, 3], [107, 19, 4], [105.5, 32, 3], [109.5, -9, 2], [103, 45, 2], [101, 57, 2], [111, -21, 2]] as const) tree(x, z, s);
  // Sisi utara alun-alun; bagian tengah dibiarkan terbuka ke arah jalan
  for (const x of [24, 33, 42, 50, 88, 97, 106, 115]) tree(x, -34.5 + rnd() * 2, 2);
  // Sisi barat dan selatan, sekeliling Babancong
  for (const [x, z] of [[14, 20], [12, 40], [18, 64], [30, 72], [44, 78], [84, 78], [98, 92], [97, 110], [95, 130], [93, 150], [34, 96], [30, 118]]) tree(x, z, 2);
  // Peneduh di kiri kanan Jl. Ahmad Yani depan kompleks perkantoran, dan Jl. Kiansantang
  const along = (name: string, x0: number, x1: number, z0: number, z1: number, gap: number, run: (x: number, z: number, yaw: number, side: number, half: number) => void) => {
    for (const r of map.roads) if ((name ? r.name === name : r.width >= 5 && r.width < 13 && !r.bridge) && !r.foot) for (let i = 2, rest = 0; i < r.pts.length; i += 2) {
      const [ax, az, bx, bz] = r.pts.slice(i - 2, i + 2), l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / (l || 1), uz = (bz - az) / (l || 1);
      let t = rest;
      for (; t < l; t += gap * (0.8 + rnd() * 0.4)) { const x = ax + ux * t, z = az + uz * t; if (x > x0 && x < x1 && z > z0 && z < z1) for (const s of [1, -1]) run(x + uz * s * (r.width / 2), z - ux * s * (r.width / 2), Math.atan2(-uz * s, ux * s), s, r.width / 2); }
      rest = t - l;
    }
  };
  const out = (x: number, z: number, yaw: number, o: number): [number, number] => [x - Math.sin(yaw) * o, z - Math.cos(yaw) * o];
  along('Jalan Jenderal Ahmad Yani', -170, 210, -1e4, 1e4, 13, (x, z, yaw) => { const p = out(x, z, yaw, 1.9); if (!(p[0] > 53 && p[0] < 76 && p[1] > -46)) tree(...p, 2); });
  along('Jalan Kiansantang', -1e4, 1e4, 60, 420, 14, (x, z, yaw) => tree(...out(x, z, yaw, 1.7), 1));
  along('Jalan Pramuka', -1e4, 1e4, -260, -50, 15, (x, z, yaw) => tree(...out(x, z, yaw, 1.6), 1));
  // Pertokoan Pengkolan: rak baju di depan toko, motor berjejer miring, becak menunggu penumpang
  for (const [name, x0, x1] of [['Jalan Jenderal Ahmad Yani', 205, 1300], ['Jalan Ciledug', 300, 700], ['Jalan Siliwangi', 150, 600], ['Jalan Pasar Baru', 500, 900], ['Jalan Mandalagiri', 200, 800]] as const) {
    along(name, x0, x1, -900, 500, 4.4, (x, z, yaw) => {
      const q = rnd();
      if (q < 0.30) put('rakbaju', ...out(x, z, yaw, 1.75), yaw, 0.85);
      else if (q < 0.78) for (let k = 0; k < 5; k++) { const o = (k - 2) * 0.82; put('motor', ...out(x + Math.cos(yaw) * o, z - Math.sin(yaw) * o, yaw, 1.05), yaw + 0.35 + rnd() * 0.12, 0.36); }
      else if (q < 0.86) put('becak', ...out(x, z, yaw, 1.3), yaw + Math.PI / 2 + (rnd() < 0.5 ? Math.PI : 0), 1.0);
    });
  }
  // Lapak pinggir jalan yang ada di mana-mana di Garut: bensin eceran, tambal ban dan cukur di bawah pohon, warkop.
  const ROOM = [0.95, 2.25, 2.25, 2.35], BACK = [1.15, 2.5, 2.5, 2.45], TREE: ([number, number] | null)[] = [null, [1.25, -1.55], [-1.55, -1.4], null];
  let last = 0;
  along('', -1e5, 1e5, -1e5, 1e5, 120, (x, z, yaw, side) => {
    if (side !== (last ? 1 : -1) || LAPAK.length >= 240 || Math.hypot(x - 60, z - 10) < 75) return;
    last ^= 1;
    const first = Math.floor(rnd() * 4);
    for (const f of [first, (first + 1) % 4, ...(rnd() < 0.4 ? [0] : [])]) {
      const [px, pz] = out(x, z, yaw, BACK[f]);
      if (!free(px, pz, ROOM[f])) continue;
      d.lapak!.push(px, pz, yaw); LAPAK.push(f); FORM.set(`${px},${pz}`, f); mark(px, pz, ROOM[f]);
      const t = TREE[f]; if (t) d.pohon.push(px + Math.cos(yaw) * t[0] + Math.sin(yaw) * t[1], pz - Math.sin(yaw) * t[0] + Math.cos(yaw) * t[1], rnd() * 6.2 + 10);
      return;
    }
  });
}
