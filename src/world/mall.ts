import { Color } from 'three/webgpu';
import type { MapData } from '../../shared/map-types.ts';
import type { Kit, V } from './landmarks.ts';

/**
 * Ciplaz Garut (dulu Ramayana Mall), Jl. Guntur. Tapak dari OSM way/184516195; jumlah lantai dan penyewa utama dari berita.
 * Bentuk muka, warna, dan tulisannya PERKIRAAN: tidak ada foto acuan yang bisa dipakai.
 */
export const MALL = { x: -2.9, z: -518.7, yaw: 0.0373, w: 168, deep: 72, h: 15.5 };
/** Halaman mal ada di luar lingkaran main; pemain boleh sampai ke pintunya. */
export const inYard = (x: number, z: number): boolean => z < -430 && z > -514.2 && Math.abs(x - MALL.x) < 104;
/** Titik di depan mal: `side` ke arah timur, `front` ke arah jalan. */
export const mallAt = (side: number, front: number): { x: number; z: number } => ({ x: MALL.x + Math.cos(MALL.yaw) * side + Math.sin(MALL.yaw) * front, z: MALL.z - Math.sin(MALL.yaw) * side + Math.cos(MALL.yaw) * front });

const hex = (h: number) => new Color(h);
/** Motor parkir, pot, dan lampu di halaman; ditambahkan sebelum perabot jalan dibuat. */
export function mallYard(map: MapData): void {
  const d = map.decor, put = (k: 'motor' | 'pot' | 'lampu' | 'bangku' | 'mobil', side: number, front: number, turn = 0) => { const p = mallAt(side, front); d[k].push(p.x, p.z, MALL.yaw + turn); };
  for (let i = 0; i < 22; i++) if (i % 7 !== 3) put('motor', -74 + i * 1.25, 9.5 + (i % 2) * 0.12, Math.PI + 0.18);
  for (let i = 0; i < 16; i++) if (i % 6 !== 4) put('motor', -72 + i * 1.3, 13.6, 0.12);
  for (const s of [26, 32, 41, 47, 56]) put('mobil', s, 11.4, 0.08);
  for (const s of [-23, -15, 9, 17]) { put('pot', s, 7.4); put('pot', s + 1.1, 7.6); }
  for (const s of [-64, -36, 22, 50, 72]) put('lampu', s, 7);
  for (const s of [-19, 13]) put('bangku', s, 7.2);
}

/** Badan mal dalam koordinat muka: x ke timur, z ke jalan. `y0` = tinggi tanah di titik itu terhadap lantai lobi. */
export function mallBody(k: Kit, l: Kit, y0: (x: number, z: number) => number): void {
  const { w, deep, h } = MALL, W = hex(0xe9e7e1), G = hex(0x8f959a), D = hex(0x3a4046), R = hex(0xb3202a), glass = hex(0x31505e);
  // Pelataran mengikuti tanah
  for (let i = -14; i < 14; i++) for (let j = 0; j < 3; j++) { const x0 = i * 6, x1 = x0 + 6, z0 = j * 5, z1 = z0 + 5, p = (x: number, z: number): V => [x, y0(x, z) + 0.05, z]; k.quad([p(x0, z1), p(x1, z1), p(x1, z0), p(x0, z0)], Math.abs(x0 + 3) < 26 ? 'keramik' : 'dak', Math.abs(x0 + 3) < 26 ? hex(0xd9d4ca) : hex(0x7f8082)); }
  // Badan utama dan pondasi
  k.box(0, -7, -deep / 2, w, 7.2, deep, 'dak', G);
  for (const [a, b] of [[[-w / 2, 0], [w / 2, 0]], [[w / 2, 0], [w / 2, -deep]], [[w / 2, -deep], [-w / 2, -deep]], [[-w / 2, -deep], [-w / 2, 0]]]) k.tiles([[a[0], 0.2, a[1]], [b[0], 0.2, b[1]], [b[0], h, b[1]], [a[0], h, a[1]]], 'polos', W, 1, 4);
  k.box(0, h, -deep / 2, w + 0.8, 0.5, deep + 0.8, 'polos', D);
  for (const [x, z, a, b] of [[-50, -30, 16, 10], [30, -40, 20, 12], [58, -24, 9, 9]]) k.box(x, h + 0.5, z, a, 3.2, b, 'dak', G);
  // Sayap barat (toko serba ada) dan timur (bioskop): panel komposit bergaris
  for (const [x, wide, tone] of [[-52, 62, hex(0xd8d5cd)], [53, 60, hex(0xc9cdd0)]] as const) {
    k.box(x, 4.6, 0.24, wide, h - 4.6, 0.6, 'polos', tone); k.tiles([[x - wide / 2, 4.6, 0.56], [x + wide / 2, 4.6, 0.56], [x + wide / 2, h, 0.56], [x - wide / 2, h, 0.56]], 'polos', tone, 1, 3.6);
    for (let i = 0; i <= Math.round(wide / 4); i++) k.box(x - wide / 2 + (i * wide) / Math.round(wide / 4), 4.6, 0.62, 0.12, h - 4.6, 0.16, 'polos', G);
    for (const y of [8.2, 11.8]) k.box(x, y, 0.6, wide, 0.1, 0.12, 'polos', G);
    // Etalase lantai dasar
    for (let i = 0; i < Math.floor(wide / 6); i++) { const cx = x - wide / 2 + 3 + i * 6 + (wide % 6) / 2; k.box(cx, 0.2, 0.12, 5.3, 3.7, 0.12, 'polos', glass); l.box(cx, 3.35, 0.2, 5.1, 0.35, 0.1, 'polos', hex(0xfff0d0)); for (const o of [-1.75, 0, 1.75]) k.box(cx + o, 0.2, 0.22, 0.07, 3.7, 0.1, 'polos', D); k.box(cx + 3, 0, 0.3, 0.6, 4.6, 0.6, 'polos', W); }
    k.box(x, 4.1, 1.1, wide, 0.5, 2.2, 'polos', D);
  }
  // Lobi kaca di tengah, bingkai merah, dan kanopi
  k.box(0, 0.2, 2.2, 34, h + 1.6, 4.4, 'polos', D);
  for (let r = 0; r < 5; r++) for (let i = 0; i < 12; i++) { const x = -14.6 + i * 2.655, y = 4.7 + r * 2.15; if (y > h - 0.6) continue; k.quad([[x - 1.25, y, 4.44], [x + 1.25, y, 4.44], [x + 1.25, y + 2.02, 4.44], [x - 1.25, y + 2.02, 4.44]], 'polos', (i * 7 + r * 3) % 5 ? glass : hex(0x4a7180)); if ((i * 5 + r * 3) % 4 === 0) l.quad([[x - 1.1, y + 0.1, 4.47], [x + 1.1, y + 0.1, 4.47], [x + 1.1, y + 1.9, 4.47], [x - 1.1, y + 1.9, 4.47]], 'polos', hex(0x9a7f4c)); }
  for (const s of [-1, 1]) { k.box(s * 17.6, -2, 2.6, 1.6, h + 5.2, 5.4, 'polos', R); k.box(s * 17.6, h + 3.2, 2.6, 1.9, 0.25, 5.7, 'polos', D); }
  k.box(0, h + 1.8, 2.6, 34, 1.4, 5.2, 'polos', R);
  k.box(0, 3.9, 7.2, 24, 0.45, 5.8, 'polos', W); k.box(0, 3.85, 10.1, 24.4, 0.6, 0.2, 'polos', R); for (const s of [-10.5, -3.6, 3.6, 10.5]) k.lathe(s, 9.4, [[0.22, -2], [0.22, 3.9]], 12, 'polos', W);
  for (let i = -3; i <= 3; i++) l.box(i * 3.2, 3.82, 7, 1.5, 0.05, 0.3, 'polos', hex(0xfff2d8));
  // Pintu kaca
  for (const s of [-4.4, 0, 4.4]) { k.box(s, 0.15, 4.5, 3.6, 3.0, 0.1, 'polos', hex(0x5b7f8c)); for (const o of [-1.8, 0, 1.8]) k.box(s + o, 0.15, 4.58, 0.09, 3.05, 0.1, 'polos', hex(0xc7ccd0)); k.box(s - 0.25, 1.1, 4.68, 0.05, 0.6, 0.06, 'polos', W); k.box(s + 0.25, 1.1, 4.68, 0.05, 0.6, 0.06, 'polos', W); }
  k.box(0, -0.4, 7.4, 26, 0.55, 6, 'keramik', hex(0xcfc9bd));
  // Tulisan
  l.text('CIPLAZ', 0, h - 2.5, 4.62, 2.5, 0.28, hex(0xffffff), 0.26); l.text('GARUT', 0, h + 2.02, 5.32, 0.95, 0.12, hex(0xfff3da), 0.24);
  l.text('RAMAYANA', -52, 10.6, 0.92, 2.5, 0.26, hex(0xe02430), 0.27); l.text('ROBINSON', -52, 6.2, 0.92, 1.5, 0.2, hex(0xf07a1e), 0.26);
  l.text('XXI', 58, 10.4, 0.92, 2.7, 0.26, hex(0xd9b45a), 0.24); l.text('PLAY ZONE', 47, 6.2, 0.92, 1.45, 0.2, hex(0x39a0e0), 0.26);
  // Spanduk diskon tegak di sayap barat
  for (const [x, c, t] of [[-79, 0xf0b41e, 'DISKON'], [-25.5, 0xd8322c, 'OBRAL']] as const) { k.box(x, 5.4, 0.75, 3.4, 8.6, 0.08, 'polos', hex(c)); l.text(t, x, 11.4, 0.84, 0.72, 0.05, hex(0xffffff), 0.26); l.text('50%', x, 8.6, 0.84, 1.35, 0.05, hex(0xffffff), 0.28); l.text('AKHIR TAHUN', x, 6.6, 0.84, 0.32, 0.04, hex(0xffffff), 0.22); }
  // Totem di tepi jalan
  k.box(31, -4, 15.5, 2.8, 12.5, 0.9, 'polos', D); k.box(31, 5.2, 16, 2.5, 3, 0.06, 'polos', R); l.text('CIPLAZ', 31, 6.7, 16.08, 0.42, 0.05, hex(0xffffff), 0.26); l.text('GARUT', 31, 5.8, 16.08, 0.42, 0.05, hex(0xffffff), 0.26); for (const [y, t] of [[4.1, 'RAMAYANA'], [3.3, 'ROBINSON'], [2.5, 'XXI']] as const) l.text(t, 31, y, 15.99, 0.3, 0.04, hex(0xffffff), 0.22);
}
