import { Color, Group, Mesh, type MeshStandardNodeMaterial, type Scene } from 'three/webgpu';
import type { Physics } from '../core/physics.ts';
import { Mesher } from './buildings.ts';
import { Kit } from './landmarks.ts';
import type { Solids } from './solids.ts';

/** Keadaan rumah Udin: misi cerita sekarang, sudah tamat atau belum, dan berapa bagian kampung yang sudah dibangun (0-5). */
export interface Keadaan { m: number; tamat: boolean; bangun: number }
type Tempat = { x: number; z: number; yaw: number };
const C = (h: number) => new Color(h);
const KUNING = C(0xe2a21c), ITEM = C(0x23262a), BAMBU = C(0xb99a5a), KAYU = C(0x7a5233), MERAH = C(0xb3231b), PUTIH = C(0xeae6da), KRIM = C(0xffe9b8);
/** Rumah, teras, dan halaman dalam kerangka pintu rumah Asep: x ke samping, z ke depan. */
export const RUMAH = { x: -13.2, z: 2.2, w: 5, d: 4.6 }, ALAT = { x: -7.6, z: 13 }, TUMPUK = { x: -9.5, z: 5.2 }, KANDANG = { x: -18, z: 4 }, RONDA = { x: -19, z: 12 };

/**
 * Rumah Udin di tanah kosong sebelah rumah Asep. Bangunan ini karangan, bukan dari data peta.
 * Bentuknya mengikuti cerita: silang merah dan ekskavator, tumpukan barang yang diselamatkan, lalu kampung yang dibangun lagi.
 */
export class Imah {
  private readonly group = new Group();
  private readonly tembok: MeshStandardNodeMaterial;
  private readonly at: Tempat;
  private readonly y: number;
  private kunci = '';
  constructor(scene: Scene, city: MeshStandardNodeMaterial, at: Tempat, height: (x: number, z: number) => number, physics: Physics, solids: Solids) {
    this.tembok = city; this.at = at;
    const q = this.titik(RUMAH.x, 0.4); this.y = Math.max(height(q.x, q.z), height(at.x, at.z));
    scene.add(this.group);
    for (const [x, z, w, h, d] of [[RUMAH.x, RUMAH.z, RUMAH.w, 1.5, RUMAH.d], [ALAT.x, ALAT.z, 2.2, 1.2, 2.6]]) { const p = this.titik(x, z); physics.box(p.x, p.z, at.yaw, [w / 2, h, d / 2]); solids.add(p.x, p.z, at.yaw, w / 2, d / 2); }
  }
  /** Titik halaman di dunia. */
  titik(x: number, z: number): { x: number; z: number; yaw: number } { const { at } = this, c = Math.cos(at.yaw), s = Math.sin(at.yaw); return { x: at.x + x * c + z * s, z: at.z - x * s + z * c, yaw: at.yaw }; }

  set(k: Keadaan): void {
    const kunci = `${k.m}|${k.tamat}|${k.bangun}`; if (kunci === this.kunci) return; this.kunci = kunci;
    for (const o of this.group.children) (o as Mesh).geometry.dispose(); this.group.clear();
    const g = new Mesher(), a = new Kit(g, this.at.x, this.y, this.at.z, this.at.yaw);
    this.rumah(a, k); this.papan(a, k); this.alat(g, k); if (!k.tamat) this.tumpuk(a, Math.min(1 + k.m, 7));
    if (k.bangun > 0) this.pagar(a); if (k.bangun > 2) this.warung(a); if (k.bangun > 3) this.kandang(a); if (k.bangun > 4) this.ronda(a);
    const m = new Mesh(g.geometry(), this.tembok); m.castShadow = m.receiveShadow = true; this.group.add(m);
  }

  private rumah(k: Kit, s: Keadaan): void {
    const { x, z, w, d } = RUMAH, baru = s.bangun > 1, f = z + d / 2, b = z - d / 2, h = 2.7, cat = baru ? C(0x6fb3c9) : C(0xd9d2b8), l = baru ? 'polos' : 'lumut', p = f + 1.5, tinggi = h + 1.15;
    k.box(x, -0.4, z, w, 0.52, d, 'polos', C(0x8f8b80)); k.box(x, -0.4, f + 0.75, w, 0.5, 1.5, 'keramik', C(0xc9b79a));
    k.box(x, 0.1, z, w, h - 0.1, d, l, cat);
    // Segitiga di bawah atap
    for (const q of [-1, 1]) { const e = x + (q * w) / 2; k.both([[e, h, b], [e, h, f], [e, tinggi, z]], l, cat); }
    const gen = baru ? 'genteng' : 'genteng_lumut', warna = baru ? C(0xc4633f) : C(0x9a8272), u = w / 2 + 0.35, nt = h - 0.42;
    k.both([[x - u, nt, p + 0.1], [x + u, nt, p + 0.1], [x + u, tinggi, z], [x - u, tinggi, z]], gen, warna); k.both([[x + u, h - 0.22, b - 0.5], [x - u, h - 0.22, b - 0.5], [x - u, tinggi, z], [x + u, tinggi, z]], gen, warna);
    for (const q of [-1, 1]) k.beam([x + q * (w / 2 - 0.15), 0.1, p - 0.12], [x + q * (w / 2 - 0.15), nt + 0.06, p - 0.12], 0.12, baru ? PUTIH : KAYU, 'kayu');
    // Pintunya sudah "diselamatkan": selama cerita lubangnya cuma ditutup sarung.
    const front = f + 0.02; if (s.tamat) k.quad([[x + 0.95, 0.1, front], [x + 1.85, 0.1, front], [x + 1.85, 2.15, front], [x + 0.95, 2.15, front]], 'pintu', baru ? C(0xd98f4a) : C(0xa9825c), 1, 2.05);
    else { k.quad([[x + 0.95, 0.1, front], [x + 1.85, 0.1, front], [x + 1.85, 2.15, front], [x + 0.95, 2.15, front]], 'polos', C(0x15120f)); for (let i = 0; i < 6; i++) k.quad([[x + 0.95 + i * 0.15, 0.32, front + 0.05], [x + 1.1 + i * 0.15, 0.32, front + 0.05], [x + 1.1 + i * 0.15, 2.1, front + 0.05], [x + 0.95 + i * 0.15, 2.1, front + 0.05]], 'polos', i % 2 ? C(0x7b2f4e) : C(0xa9567a)); }
    k.quad([[x - 1.9, 0.8, front], [x - 0.3, 0.8, front], [x - 0.3, 2.1, front], [x - 1.9, 2.1, front]], 'jendela', C(0xffffff), 1, 1.6);
    // Kursi di pojok teras: tidak pernah dipindahkan siapa pun.
    this.kursi(k, x - 2.05, f + 0.6, C(0x8a4b2a));
    if (!s.tamat) { const r = front + 0.03; k.beam([x - 2.2, 0.55, r], [x + 0.7, 2.45, r], 0.24, MERAH, 'polos', 0.03); k.beam([x - 2.2, 2.45, r], [x + 0.7, 0.55, r], 0.24, MERAH, 'polos', 0.03); }
  }
  private kursi(k: Kit, x: number, z: number, t: Color): void { k.box(x, 0.5, z, 0.44, 0.05, 0.42, 'kayu', t); k.box(x, 0.55, z - 0.19, 0.44, 0.48, 0.04, 'kayu', t); for (const a of [-0.18, 0.18]) for (const b of [-0.17, 0.17]) k.box(x + a, 0.1, z + b, 0.05, 0.4, 0.05, 'kayu', t); }

  private papan(k: Kit, s: Keadaan): void {
    const x = -17.6, z = 9.4; for (const q of [-1, 1]) k.beam([x + q * 1.05, -0.2, z], [x + q * 1.05, 2, z], 0.09, KAYU, 'kayu');
    k.box(x, 0.85, z + 0.02, 2.4, 1.15, 0.06, 'polos', s.tamat ? C(0x1f5b3c) : PUTIH, 0, 1, false);
    const t = (a: string, y: number, h: number, w: Color) => k.text(a, x, y, z + 0.065, h, 0.02, w, 0.22);
    if (s.tamat) { t('IMAH UDIN', 1.5, 0.27, KRIM); t('TEU JADI DIGUSUR', 1.1, 0.12, KRIM); } else { t('TANAH INI AKAN', 1.72, 0.12, ITEM); t('DIGUSUR', 1.28, 0.33, MERAH); t('VILA JURAGAN IWAN', 0.98, 0.1, ITEM); }
  }

  /** Ekskavator. Setelah tamat ditinggal Juragan, lalu jadi tempat jemuran. */
  private alat(g: Mesher, s: Keadaan): void {
    const p = this.titik(ALAT.x, ALAT.z), k = new Kit(g, p.x, this.y, p.z, this.at.yaw - Math.PI * 0.8);
    for (const q of [-1, 1]) { k.box(q * 0.82, 0, 0, 0.5, 0.62, 2.9, 'polos', ITEM, 0, 0.94); for (let i = -3; i <= 3; i++) k.box(q * 0.82, 0.56, i * 0.4, 0.52, 0.08, 0.16, 'polos', C(0x3a3e42)); }
    k.box(0, 0.5, 0, 1.2, 0.3, 1.5, 'polos', ITEM); k.box(0, 0.78, -0.3, 2.1, 0.95, 2.2, 'polos', KUNING, 0, 0.97); k.box(0, 0.8, -1.5, 2, 0.8, 0.5, 'polos', C(0x3a3e42));
    k.box(0.58, 0.8, 0.55, 0.9, 1.55, 1.05, 'polos', KUNING, 0, 0.93); k.quad([[0.2, 1.35, 1.09], [0.96, 1.35, 1.09], [0.94, 2.2, 1.06], [0.22, 2.2, 1.06]], 'kaca', C(0xbfd4dd), 1, 1); k.quad([[1.04, 1.35, 1], [1.04, 1.35, 0.15], [1.02, 2.2, 0.17], [1.02, 2.2, 0.98]], 'kaca', C(0xbfd4dd), 1, 1);
    k.beam([-0.35, 1.3, 0.6], [-0.35, 3.5, 2.2], 0.28, KUNING, 'polos', 0.42); k.beam([-0.35, 3.45, 2.1], [-0.35, 3.1, 3.5], 0.26, KUNING, 'polos', 0.38); k.beam([-0.35, 3.2, 3.45], [-0.35, 1.15, 4], 0.22, KUNING, 'polos', 0.32); k.beam([-0.35, 1.7, 1.3], [-0.35, 3, 2.15], 0.1, C(0xb9bfc4));
    k.box(-0.35, 0.55, 4.05, 1, 0.62, 0.62, 'polos', C(0x4a4e52), 0, 1.15);
    if (s.tamat) {
      // Jemuran Udin: sarung, kaus, dan handuk; embernya jadi pot bunga.
      k.beam([-0.35, 2.55, 3.55], [-3.6, 2.4, 1.4], 0.025, ITEM); k.beam([-3.6, 0, 1.4], [-3.6, 2.45, 1.4], 0.08, BAMBU);
      [[0xa9567a, 0.8], [0x2d4f86, 0.55], [0xf0d27a, 0.7], [0xe9e4d6, 0.5], [0x4f9a5c, 0.6]].forEach(([c, h], i) => { const a = 0.14 + i * 0.17, b = a + 0.12, q = (t: number, y: number): [number, number, number] => [-0.35 - 3.25 * t, 2.55 - 0.15 * t - y, 3.55 - 2.15 * t]; k.both([q(a, h), q(b, h), q(b, 0), q(a, 0)], 'polos', C(c)); });
      for (const [x, z, c] of [[-0.6, 3.9, 0xd8432f], [-0.1, 4.15, 0xf2c14e], [-0.35, 4.2, 0xe58bb0]]) { k.lathe(x, z, [[0.03, 1.1], [0.03, 1.5]], 4, 'polos', C(0x3f7a3a)); k.lathe(x, z, [[0.02, 1.48], [0.13, 1.58], [0.02, 1.68]], 7, 'polos', C(c)); }
    }
  }

  /** Barang yang diselamatkan Udin, bertambah tiap misi. */
  private tumpuk(k: Kit, n: number): void {
    const { x, z } = TUMPUK, isi: (() => void)[] = [
      () => { k.lathe(x, z + 0.5, [[0.2, 0], [0.16, 0.18], [0.25, 0.4], [0.27, 0.43]], 12, 'polos', PUTIH, 0, true); k.box(x, 0.38, z + 0.2, 0.42, 0.42, 0.18, 'polos', PUTIH); }, // kloset
      () => k.beam([x - 0.9, 0, z + 0.35], [x - 0.75, 2, z - 0.35], 0.86, C(0xa9825c), 'kayu', 0.05), // pintu
      () => { k.box(x + 0.85, 0, z - 0.1, 0.62, 1.5, 0.6, 'polos', C(0xd5dde0)); k.box(x + 1.1, 0.9, z + 0.22, 0.04, 0.35, 0.04, 'polos', ITEM); }, // kulkas
      () => this.kursi(k, x + 0.2, z + 1.3, C(0xc77d3c)),
      () => { for (const q of [-0.2, 0.2]) k.beam([x + 1.55 + q, 0, z + 0.6], [x + 1.55 + q, 2.5, z - 0.2], 0.06, BAMBU); for (let i = 1; i < 8; i++) { const t = i / 8; k.beam([x + 1.35, 2.5 * t, z + 0.6 - 0.8 * t], [x + 1.75, 2.5 * t, z + 0.6 - 0.8 * t], 0.04, BAMBU); } }, // tangga
      () => { k.lathe(x - 0.55, z + 1.25, [[0.24, 0], [0.24, 0.5]], 12, 'polos', C(0xc94f4f), 0, true); k.lathe(x - 0.55, z + 1.25, [[0.26, 0.5], [0.3, 0.56], [0.1, 0.62]], 12, 'polos', C(0xe8b4c8), 0, true); }, // ember
      () => { k.box(x + 0.85, 1.5, z - 0.1, 0.5, 0.36, 0.34, 'polos', ITEM); k.quad([[x + 0.66, 1.56, z + 0.075], [x + 1.04, 1.56, z + 0.075], [x + 1.04, 1.8, z + 0.075], [x + 0.66, 1.8, z + 0.075]], 'kaca', C(0x8fb4c4), 1, 1); }, // TV di atas kulkas
    ];
    for (const f of isi.slice(0, n)) f();
  }

  private pagar(k: Kit): void {
    const seg = (x0: number, z0: number, x1: number, z1: number): void => { const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.16); for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; k.box(x, -0.2, z, 0.05, 1.05 + (i % 2) * 0.09, 0.05, 'kayu', BAMBU); } for (const y of [0.3, 0.72]) k.beam([x0, y, z0], [x1, y, z1], 0.045, C(0x9c7f45), 'kayu'); };
    const { x } = RUMAH, z = 8.3; seg(x - 3, z, x - 0.9, z); seg(x + 0.9, z, x + 3.2, z); seg(x + 3.2, z, x + 3.2, 5.2); seg(x - 3, z, x - 3, 5.2);
    for (const q of [-0.9, 0.9]) k.beam([x + q, -0.2, z], [x + q, 2.15, z], 0.12, KAYU, 'kayu'); k.beam([x - 1.2, 2.15, z], [x + 1.2, 2.15, z], 0.12, KAYU, 'kayu');
  }
  private warung(k: Kit): void {
    const { x } = RUMAH, f = RUMAH.z + RUMAH.d / 2;
    k.box(x - 0.35, 0.1, f + 1.05, 1.9, 0.85, 0.5, 'kayu', C(0xc98f4f)); k.box(x - 0.35, 0.95, f + 1.05, 2, 0.05, 0.6, 'kayu', KAYU);
    for (const [i, c] of [0xd8432f, 0xf2c14e, 0x3f8f5b, 0xe9e4d6, 0x7a4a26].entries()) k.lathe(x - 1.1 + i * 0.36, f + 1.05, [[0.08, 1], [0.08, 1.22], [0.05, 1.26]], 8, 'polos', C(c), 0, true); // toples
    k.box(x, 2.28, f + 1.66, 3.5, 0.46, 0.06, 'polos', C(0x6a3a1e), 0, 1, false); k.text('WARUNG DUA SOBAT', x, 2.42, f + 1.7, 0.19, 0.03, KRIM, 0.22);
    this.kursi(k, x - 1.5, f + 0.6, C(0x8a4b2a));
  }
  private kandang(k: Kit): void {
    const { x, z } = KANDANG; for (const [a, b] of [[-1.1, -0.8], [1.1, -0.8], [1.1, 0.8], [-1.1, 0.8]]) k.beam([x + a, -0.2, z + b], [x + a, b < 0 ? 1.5 : 1.25, z + b], 0.08, BAMBU);
    k.both([[x - 1.35, 1.22, z + 1.05], [x + 1.35, 1.22, z + 1.05], [x + 1.35, 1.6, z - 1.05], [x - 1.35, 1.6, z - 1.05]], 'seng', C(0xb9bfc4)); k.box(x - 0.5, 0.45, z - 0.35, 1, 0.5, 0.7, 'kayu', C(0xc08a4e));
    for (const [a, b, c, d] of [[-1.1, -0.8, 1.1, -0.8], [-1.1, -0.8, -1.1, 0.8], [1.1, -0.8, 1.1, 0.8]]) for (const y of [0.2, 0.5, 0.8]) k.beam([x + a, y, z + b], [x + c, y, z + d], 0.035, BAMBU);
  }
  private ronda(k: Kit): void {
    const { x, z } = RONDA; for (const a of [-1, 1]) for (const b of [-0.9, 0.9]) k.beam([x + a, -0.2, z + b], [x + a, 2.35, z + b], 0.11, KAYU, 'kayu');
    k.box(x, 0.3, z, 2.1, 0.1, 1.9, 'kayu', C(0xb98a55)); k.box(x, 0.4, z - 0.9, 2.1, 0.9, 0.06, 'polos', C(0x3f8f5b)); for (const a of [-1, 1]) k.box(x + a, 0.4, z, 0.06, 0.9, 1.8, 'polos', C(0x3f8f5b));
    const e = 1.35, p = 1.25; k.both([[x - e, 2.25, z + p], [x + e, 2.25, z + p], [x + e, 3, z], [x - e, 3, z]], 'genteng', C(0xc4633f)); k.both([[x + e, 2.25, z - p], [x - e, 2.25, z - p], [x - e, 3, z], [x + e, 3, z]], 'genteng', C(0xc4633f));
    k.box(x, 2, z + 0.98, 1.7, 0.34, 0.05, 'polos', C(0x1f5b3c), 0, 1, false); k.text('POS RONDA', x, 2.1, z + 1.015, 0.16, 0.02, KRIM, 0.22); k.lathe(x + 0.75, z + 0.75, [[0.09, 1.25], [0.1, 1.9]], 8, 'kayu', KAYU, 0, true); // kentongan
  }
}
