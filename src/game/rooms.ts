import { Color } from 'three/webgpu';
import type { RoomBuild } from '../world/room.ts';

/** Yang bisa dilakukan di dalam ruangan; diisi oleh Indoor. */
export interface Acts {
  sleep(): void; wardrobe(): void; cook(): void; eat(): void; bath(): void; tv(): void; guitar(): void; drink(): void; pray(): void; rest(): void; laptop(): void;
  shop(): void; clothes(): void; host(): void; schedule(): void; look(text: string): void;
  go(id: RoomId): void; shelf(kind: Shelf): void; till(): void; fashion(): void; gift(): void; film(): void; claw(): void; coffee(): void;
}
export type RoomId = 'rumah' | 'warga' | 'toko' | 'distro' | 'masjid' | 'stasiun' | 'pendopo' | 'ciplaz' | 'robinson' | 'ramayana' | 'swalayan' | 'xxi';
export const SIZE: Record<RoomId, [number, number, number]> = { rumah: [9, 8, 2.9], warga: [6.6, 6, 2.8], toko: [7, 7, 3], distro: [7, 6.4, 3], masjid: [26, 22, 7.5], stasiun: [24, 13, 6], pendopo: [22, 17, 5.2], ciplaz: [34, 26, 9.5], robinson: [24, 18, 3.7], ramayana: [26, 19, 4.1], swalayan: [18, 14, 3.5], xxi: [15, 17, 6.5] };
/** Ruang di dalam mal: keluar dari sini kembali ke atrium. */
export const PARENT: Partial<Record<RoomId, RoomId>> = { robinson: 'ciplaz', ramayana: 'ciplaz', xxi: 'ciplaz' };
/** Yang bisa dimasukkan ke keranjang di swalayan. */
export type Shelf = 'pokok' | 'camilan' | 'dingin' | 'segar' | 'rumah';
export const NAMES: Record<RoomId, string> = { rumah: 'Rumah Asep', warga: 'rumah warga', toko: 'toko kelontong', distro: 'toko baju', masjid: 'Masjid Agung', stasiun: 'Stasiun Garut', pendopo: 'Pendopo', ciplaz: 'Ciplaz Garut', robinson: 'Robinson Mart', ramayana: 'Ramayana', swalayan: 'swalayan', xxi: 'Bioskop XXI' };
const hex = (h: number) => new Color(h), PI = Math.PI;

export const ROOMS: Record<RoomId, (r: RoomBuild, a: Acts, seed: number) => void> = {
  // Ruang tamu di depan, kamar di kiri belakang, dapur di tengah, kamar mandi di kanan belakang.
  rumah(r, a) {
    const wall = hex(0xf0e6cf), { k } = r;
    r.shell('keramik', wall, { open: { s: [{ at: -2.7, w: 1.5, y0: 0.85, y1: 2.05, glass: true }, { at: 2.7, w: 1.5, y0: 0.85, y1: 2.05, glass: true }], w: [{ at: -2.3, w: 1.4, y0: 0.85, y1: 2.05, glass: true }], n: [{ at: -1.0, w: 1.2, y0: 1.25, y1: 2.05, glass: true }], e: [{ at: 2.9, w: 0.7, y0: 1.6, y1: 2.1, glass: true }] } });
    // Sekat
    r.wall([-4.5, -0.6], [-0.5, -0.6], 2.9, hex(0xdfe6d8), [{ at: 1.15, w: 0.95, y0: 0, y1: 2.1 }]);
    r.wall([-0.5, -4], [-0.5, -0.6], 2.9, hex(0xdfe6d8));
    r.wall([2.4, -4], [2.4, -1.7], 2.9, hex(0xd6e4e6), [{ at: 0.55, w: 0.85, y0: 0, y1: 2.05 }]);
    r.wall([2.4, -1.7], [4.5, -1.7], 2.9, hex(0xd6e4e6));
    // Kamar
    r.put('kasur', -3.45, -2.98, 0, { solid: [0.82, 0.3, 0.98] }); r.put('nakas', -2.3, -3.72, 0, { solid: [0.25, 0.28, 0.2] }); r.put('lampu_meja', -2.3, -3.72, 0, { y: 0.55 }); r.lamp(-2.3, 1.05, -3.5, 3.2, 0xffd9a0);
    r.put('lemari', -0.82, -2.95, -PI / 2, { solid: [0.58, 0.97, 0.27] }); r.put('cermin', -4.1, -0.98, PI * 0.78, { solid: [0.25, 0.8, 0.15] }); r.put('tirai', -4.36, -2.3, PI / 2, { y: 0.6, size: 1.02 });
    r.cloth(-2.0, -1.75, 0.72, 1.2, 0x2f6b4a, 0xd9c27a, 0.35); r.put('kipas', -2.6, -2.2, 0, { y: 2.42 }); r.bulb(-1.6, -2.4, 5);
    r.hot(-2.35, -2.75, 'Tidur', () => a.sleep()); r.hot(-1.35, -2.95, 'Ganti baju', () => a.wardrobe(), 0.95); r.hot(-1.95, -1.55, 'Salat', () => a.pray(), 0.6);
    // Ruang tamu
    r.put('rak_tv', -4.18, 1.7, PI / 2, { solid: [0.85, 0.25, 0.24] }); r.put('tv', -4.2, 1.7, PI / 2, { y: 0.5, size: 1.15 }); r.telly(-4.135, 0.905, 1.7, 0.93, 0.5, PI / 2);
    r.put('sofa', -1.55, 1.7, -PI / 2, { solid: [1.0, 0.38, 0.42] }); r.cloth(-2.8, 1.7, 1.5, 2.1, 0x7a2f2a, 0xe4cf9a);
    r.put('lukisan', -3.2, -0.565, 0, { y: 1.45 }); r.put('jam_dinding', -4.44, 2.75, PI / 2, { y: 1.95 }); r.put('gitar', -4.15, 3.35, PI * 0.72, { y: 0.02 }); r.put('palem_pot', 4.05, 3.45, 0.6, { solid: [0.25, 0.4, 0.25] });
    r.put('rak_sepatu', 1.45, 3.68, PI, { size: 0.9, solid: [0.42, 0.2, 0.24] }); r.put('helm', 1.3, 3.68, 2.7, { y: 0.39 }); r.put('tirai', -2.7, 3.86, PI, { y: 0.6, size: 1.02 }); r.put('tirai', 2.7, 3.86, PI, { y: 0.6, size: 1.02 });
    r.bulb(-1.6, 1.7, 8);
    r.hot(-2.35, 1.7, 'Nonton TV', () => a.tv(), 1.1); r.hot(-3.75, 3.1, 'Main gitar', () => a.guitar(), 0.85);
    // Ruang makan
    const stool = (x: number, z: number) => { k.box(x, 0.4, z, 0.36, 0.045, 0.36, 'kayu', hex(0xb07a4a)); for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.box(x + u * 0.14, 0, z + v * 0.14, 0.04, 0.4, 0.04, 'kayu', hex(0x8a5a34)); r.block(x, 0.2, z, 0.17, 0.2, 0.17, 0, true); };
    stool(2.13, 0.95); stool(3.32, 2.47);
    r.put('meja_makan', 3.0, 0.95, 0, { size: 0.84, solid: [0.55, 0.38, 0.5] }); r.put('nasi', 2.95, 1.2, 0.4, { y: 0.757 }); r.put('teko', 3.15, 0.75, 1, { y: 0.757 }); r.bulb(3.0, 0.95, 7);
    r.hot(2.05, 1.4, 'Makan', () => a.eat());
    r.put('meja_belajar', 3.95, 2.55, -PI / 2, { solid: [0.6, 0.38, 0.33] }); r.put('laptop', 3.98, 2.45, -PI / 2, { y: 0.775, size: 1.05 }); r.hot(3.0, 2.75, 'Buka laptop', () => a.laptop(), 0.85);
    // Dapur
    r.put('kompor', 0.02, -3.6, 0, { solid: [0.35, 0.46, 0.33] }); r.put('kabinet', 0.83, -3.62, 0, { solid: [0.43, 0.45, 0.32] }); r.put('kabinet', 1.68, -3.62, 0, { solid: [0.43, 0.45, 0.32] }); r.put('wastafel', 0.85, -3.62, 0, { y: 0.79, size: 1.1 }); r.put('magicom', 1.93, -3.62, 0.2, { y: 0.83 }); r.put('gas', 2.12, -2.95, 0.4, { solid: [0.13, 0.2, 0.13] });
    r.put('kulkas', -0.1, -1.55, PI / 2, { solid: [0.36, 0.8, 0.38] });
    k.box(0.85, 1.75, -3.86, 2.5, 0.62, 0.28, 'kayu', hex(0xb98d62)); for (const x of [0.02, 0.85, 1.68]) k.box(x, 2.03, -3.71, 0.03, 0.1, 0.03, 'polos', hex(0x4a4a4a));
    for (let i = 0; i < 9; i++) k.box(-0.3 + i * 0.3, 1.0, -3.99, 0.29, 0.29, 0.01, 'polos', i % 2 ? hex(0xe8e4da) : hex(0x9cc0b4));
    r.bulb(0.9, -2.3, 7);
    r.hot(0.4, -2.85, 'Masak', () => a.cook()); r.hot(0.62, -1.5, 'Ambil minum di kulkas', () => a.drink(), 0.85);
    // Kamar mandi
    k.quad([[2.46, 0.008, -1.78], [4.5, 0.008, -1.78], [4.5, 0.008, -4], [2.46, 0.008, -4]], 'keramik', hex(0xffffff), 0.8);
    r.put('kloset', 4.1, -2.25, -PI / 2, { solid: [0.2, 0.36, 0.33] });
    k.box(4.02, 0, -3.55, 0.95, 0.75, 0.9, 'keramik', hex(0xffffff)); k.quad([[3.62, 0.76, -3.17], [4.42, 0.76, -3.17], [4.42, 0.76, -3.93], [3.62, 0.76, -3.93]], 'polos', hex(0x4f93b8)); r.block(4.02, 0.37, -3.55, 0.48, 0.37, 0.45, 0, true); r.put('ember', 3.3, -3.65, 0.5);
    r.bulb(3.4, -2.8, 5); r.hot(3.35, -3.0, 'Mandi', () => a.bath(), 0.9);
  },

  warga(r, a, seed) {
    const tone = [0xeadfc6, 0xd8e4dc, 0xf0dcc8, 0xdde2ea][seed % 4], flip = seed % 2 ? 1 : -1;
    r.shell('keramik', hex(tone), { open: { s: [{ at: -2, w: 1.3, y0: 0.85, y1: 2, glass: true }], [flip > 0 ? 'e' : 'w']: [{ at: 0, w: 1.4, y0: 0.85, y1: 2, glass: true }] } });
    r.put('sofa', 0, -2.4, 0, { solid: [1, 0.38, 0.42] }); r.cloth(0, -1.05, 2.4, 1.5, [0x7a2f2a, 0x2d4f7a, 0x3e6b45, 0x7a5a2d][seed % 4], 0xe4cf9a); r.put('nakas', 0, -1.05, 0, { solid: [0.25, 0.27, 0.2] }); r.put('teko', 0.1, -1.05, 0.5, { y: 0.55 });
    r.put('rak_tv', 2.95 * flip, 1.2, -PI / 2 * flip, { solid: [0.85, 0.25, 0.24] }); r.put('tv', 2.97 * flip, 1.2, -PI / 2 * flip, { y: 0.5 }); r.screen(2.92 * flip, 0.86, 1.2, 0.8, 0.43, -PI / 2 * flip, [0x8fb8e8, 0xe8b48f, 0xa6e88f][seed % 3]);
    r.put('rak_buku', -2.3 * flip, -2.78, 0, { solid: [0.42, 0.9, 0.18] }); r.put('lukisan', 1.4, -2.96, 0, { y: 1.5 }); r.put('jam_dinding', -0.9, -2.95, 0, { y: 1.95 }); r.put('palem_pot', 2.75, 2.4, 1, { solid: [0.25, 0.4, 0.25] });
    if (seed % 3 === 0) r.put('jahit', -2.8 * flip, 0.6, PI / 2 * flip, { y: 0.55 }), r.put('nakas', -2.85 * flip, 0.6, PI / 2 * flip, { solid: [0.25, 0.27, 0.2] }); else r.put('kulkas', -2.8 * flip, 0.4, PI / 2 * flip, { solid: [0.36, 0.8, 0.38] });
    r.bulb(0, 0, 8);
    r.guest([6, 7, 0, 2][seed % 4], 0.5, -2.28, 0, 'sit', 0.0);
    r.hot(0.3, -1.6, 'Ngobrol', () => a.host(), 1.3);
  },

  toko(r, a, seed) {
    r.shell('keramik', hex(0xf2efe6), { floorTint: hex(0xffffff), open: { s: [{ at: -2.2, w: 1.9, y0: 0.5, y1: 2.3, glass: true }, { at: 2.2, w: 1.9, y0: 0.5, y1: 2.3, glass: true }] } });
    for (const [x, z, t] of [[-2.0, -0.4, PI / 2], [0.15, -0.4, PI / 2]]) r.put('rak_toko', x, z, t, { solid: [1.27, 0.85, 0.46] });
    r.put('rak_toko', -1.6, -3.0, 0, { solid: [1.27, 0.85, 0.46] }); r.put('kulkas_toko', 0.6, -3.05, 0, { solid: [0.44, 0.92, 0.38] }); r.put('kulkas_toko', 1.5, -3.05, 0, { solid: [0.44, 0.92, 0.38] });
    r.put('meja_kasir', 2.35, 0.9, -PI / 2, { solid: [1.05, 0.5, 0.35] }); r.put('kasir', 2.3, 0.6, -PI / 2, { y: 0.78, size: 0.9 }); r.put('jam_dinding', 3.45, -0.6, -PI / 2, { y: 2.1 });
    for (const [x, z] of [[-1.7, 1.4], [1.5, 1.4], [0, -1.9]]) r.bulb(x, z, 7);
    r.guest(seed % 2 ? 6 : 7, 3.0, 0.9, -PI / 2, null); r.hot(1.35, 0.9, 'Belanja', () => a.shop(), 1.3); r.music = 'jelajah';
  },

  distro(r, a) {
    r.shell('kayu', hex(0xe9e6df), { floorTint: hex(0xc99a6a), open: { s: [{ at: -2.2, w: 1.9, y0: 0.4, y1: 2.4, glass: true }, { at: 2.2, w: 1.9, y0: 0.4, y1: 2.4, glass: true }] } });
    const { k } = r, C = [0x9a2d2a, 0x2b4a7a, 0x3d3f45, 0xd8d2c2, 0x4d6b48, 0xb98a3c, 0x6a3f5a, 0x86929c];
    // Rel baju: gantungan berisi kemeja
    for (const [cx, cz, along] of [[-3.1, -0.6, 1], [-0.4, -2.85, 0]] as const) {
      for (const s of [-1, 1]) { const x = along ? cx : cx + s * 1.2, z = along ? cz + s * 1.2 : cz; k.beam([x, 0, z], [x, 1.55, z], 0.035, hex(0x2a2c30)); }
      k.beam(along ? [cx, 1.55, cz - 1.2] : [cx - 1.2, 1.55, cz], along ? [cx, 1.55, cz + 1.2] : [cx + 1.2, 1.55, cz], 0.03, hex(0x2a2c30));
      for (let i = 0; i < 16; i++) { const t = -1.08 + i * 0.144, x = along ? cx : cx + t, z = along ? cz + t : cz, c = hex(C[(i * 5 + (along ? 0 : 3)) % C.length]); k.box(x, 0.78, z, along ? 0.42 : 0.05, 0.66, along ? 0.05 : 0.42, 'polos', c, (i % 3 - 1) * 0.08, 0.9); k.box(x, 1.44, z, along ? 0.2 : 0.02, 0.09, along ? 0.02 : 0.2, 'polos', hex(0x6d6f73)); }
      r.block(cx, 0.75, cz, along ? 0.24 : 1.2, 0.75, along ? 1.2 : 0.24);
    }
    r.put('manekin', -2.4, 2.3, 0.5, { solid: [0.25, 0.9, 0.25] }); r.put('manekin', 1.35, -2.6, 0.2, { solid: [0.25, 0.9, 0.25] }); r.put('cermin', 3.1, -2.3, -PI * 0.3, { solid: [0.25, 0.8, 0.2] });
    r.put('meja_kasir', 2.5, 0.8, -PI / 2, { solid: [1.05, 0.5, 0.35] }); r.put('kasir', 2.45, 0.5, -PI / 2, { y: 0.78, size: 0.9 }); r.put('jahit', 2.5, 1.3, -PI / 2, { y: 0.78 }); r.put('palem_pot', 3.1, 2.7, 0, { solid: [0.25, 0.4, 0.25] });
    r.cloth(0, 0.4, 2.6, 1.8, 0x3a4a5c, 0xcbb98f); for (const [x, z] of [[-1.7, 0.8], [1.6, 0.8], [0, -1.8]]) r.bulb(x, z, 7);
    r.guest(9, 3.1, 0.8, -PI / 2, null); r.hot(1.5, 0.8, 'Beli baju', () => a.clothes(), 1.3); r.music = 'jelajah';
  },

  // Ruang salat utama: tiang, karpet bersaf, mihrab, dan lampu gantung. Tata letaknya perkiraan.
  masjid(r, a) {
    const { k, glow } = r, green = hex(0x1f7a54), cream = hex(0xf6f1e2), gold = hex(0xd6a63a), high = [-9, -5.4, -1.8, 1.8, 5.4, 9].map((at) => ({ at, w: 1.5, y0: 1.1, y1: 5, glass: true }));
    r.shell('keramik', cream, { skirt: green, open: { e: high.slice(1, 5), w: high.slice(1, 5), s: [{ at: -7, w: 3, y0: 0.3, y1: 4, glass: true }, { at: 7, w: 3, y0: 0.3, y1: 4, glass: true }] } });
    r.dado(0.1, 0.26, green, gold); r.dado(5.7, 6.15, green, gold);
    r.cloth(0, -2, 24.4, 16.5, 0x1f6a4a, 0xc9a85a);
    for (let i = 0; i < 11; i++) k.quad([[-11.6, 0.02, -9 + i * 1.45], [11.6, 0.02, -9 + i * 1.45], [11.6, 0.02, -9.09 + i * 1.45], [-11.6, 0.02, -9.09 + i * 1.45]], 'polos', gold);
    for (const x of [-7.2, 7.2]) for (const z of [-6, 0, 6]) { k.box(x, 0, z, 0.95, 0.9, 0.95, 'keramik', hex(0xffffff)); k.box(x, 0.9, z, 0.72, 5.9, 0.72, 'polos', cream); k.box(x, 5.4, z, 1.0, 0.25, 1.0, 'polos', green); k.box(x, 6.7, z, 1.2, 0.8, 1.2, 'polos', cream); r.block(x, 3, z, 0.48, 3, 0.48); }
    for (const x of [-7.2, 7.2]) k.box(x, 6.9, 0, 0.6, 0.6, 21.5, 'polos', cream); for (const z of [-6, 0, 6]) k.box(0, 6.9, z, 25.5, 0.6, 0.6, 'polos', cream);
    // Mihrab
    k.box(0, 0, -10.85, 7.4, 6.4, 0.3, 'polos', green); k.box(0, 0, -10.66, 3.0, 4.6, 0.12, 'polos', gold);
    const arch: V3[] = [[-1.2, 0, -10.58], [1.2, 0, -10.58]]; for (let i = 0; i <= 14; i++) { const t = (i / 14) * PI; arch.push([Math.cos(t) * 1.2, 2.9 + Math.sin(t) * 1.3, -10.58]); } k.quad(arch, 'polos', hex(0x0f3d2a));
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { k.beam([s * (1.9 + i * 0.19), 0.6, -10.68], [s * (1.9 + i * 0.19), 5.8, -10.68], 0.04, gold); }
    k.box(2.9, 0, -9.7, 1.3, 1.1, 1.0, 'kayu', hex(0x7a4f2e)); k.box(2.9, 1.1, -9.35, 1.3, 0.7, 0.1, 'kayu', hex(0x7a4f2e)); r.block(2.9, 0.8, -9.7, 0.65, 0.8, 0.5); r.block(0, 3, -10.85, 3.7, 3, 0.3);
    r.put('lampu_gantung', 0, -1, 0, { y: 4.6, size: 1.7 }); r.lamp(0, 5, -1, 16, 0xffe2b0); for (const [x, z] of [[-9.6, -4], [9.6, -4], [0, -8]]) { glow.lathe(x, z, [[0.02, 5.4], [0.2, 5.2], [0.22, 5], [0.05, 4.8]], 12, 'polos', hex(0xfff1d4)); k.beam([x, 5.4, z], [x, 7.4, z], 0.02, gold); r.lamp(x, 4.9, z, 9); }
    r.put('rak_buku', -12.6, 8.3, PI / 2, { solid: [0.42, 0.9, 0.18] }); r.put('rak_buku', -12.6, 9.2, PI / 2, { solid: [0.42, 0.9, 0.18] }); r.put('rak_sepatu', 2.2, 10.4, PI, { solid: [0.46, 0.2, 0.28] }); r.put('jam_dinding', 4.8, -10.65, 0, { y: 3.4, size: 2 });
    r.guest(2, -3, -7.4, PI, null); r.hot(0, -5, 'Salat', () => a.pray(), 2.2); r.hot(4, 3, 'Duduk tenang', () => a.rest(), 2.2); r.hot(-11.7, 8.7, 'Lihat rak', () => a.look('Mushaf dan buku agama tersusun rapi di rak.'), 1.2); r.music = 'malam';
  },

  stasiun(r, a) {
    const { k, glow } = r, band = hex(0x7c858c), win = [-9, -5, 5, 9].map((at) => ({ at, w: 3, y0: 0.6, y1: 4.2, glass: true }));
    r.shell('keramik', hex(0xf5f5f2), { skirt: band, open: { s: win, n: [-8, 0, 8].map((at) => ({ at, w: 4, y0: 0.4, y1: 3.8, glass: true })) } });
    r.dado(0.1, 0.36, band, hex(0xf0a030)); r.dado(4.75, 5.0, band, hex(0xf0a030));
    for (const x of [-8, 0, 8]) for (const z of [-3.6]) { k.box(x + 4, 0, z, 0.6, 6, 0.6, 'polos', hex(0xe6e6e4)); k.box(x + 4, 4.3, z, 0.7, 0.3, 0.7, 'polos', band); r.block(x + 4, 3, z, 0.3, 3, 0.3); }
    for (const x of [-7.5, -5.6, -3.7]) for (const z of [0.4, 2.2]) r.put('bangku_kayu', x, z, 0, { size: 1.15, solid: [0.72, 0.24, 0.24] });
    r.put('mesin_tiket', 6.2, 5.6, PI, { solid: [0.36, 0.8, 0.36] }); r.put('mesin_tiket', 7.6, 5.6, PI, { solid: [0.36, 0.8, 0.36] }); for (const x of [-1.2, 0.4, 2.0]) r.put('gerbang_tiket', x, -4.4, 0, { solid: [0.5, 0.5, 0.15] });
    r.put('meja_kasir', 8.8, -2.2, -PI / 2, { solid: [1.05, 0.5, 0.35] }); r.put('meja_kasir', 8.8, -0.1, -PI / 2, { solid: [1.05, 0.5, 0.35] }); for (const [x, z] of [[-11, 5.4], [11, 5.4]]) r.put('palem_pot', x, z, x, { size: 1.3, solid: [0.35, 0.5, 0.35] });
    // Papan jadwal dan garis kuning peron
    k.box(0, 4.2, -6.3, 7, 1.3, 0.12, 'polos', hex(0x1c2126)); glow.text('CIBATU', -2.1, 4.95, -6.2, 0.26, 0.03, hex(0xffc04d)); glow.text('PADALARANG', 1.6, 4.95, -6.2, 0.26, 0.03, hex(0xffc04d)); glow.text('GARUT', 0, 4.4, -6.2, 0.3, 0.03, hex(0xfff2cc)); k.box(0, 0.01, -5.2, 23.5, 0.01, 0.3, 'polos', hex(0xe8c53a));
    for (const x of [-8, -2.6, 2.6, 8]) { glow.box(x, 5.75, 0, 2.4, 0.06, 0.24, 'polos', hex(0xf4f8ff)); r.lamp(x, 5.2, 0, 11, 0xf2f6ff); }
    r.guest(9, 9.5, -1.1, -PI / 2, null); r.guest(4, -5.6, 2.24, PI, 'sit', 0.02); r.guest(11, -7.4, 0.5, 0, 'sit', 0.0); r.guest(1, -3.6, 0.46, 0, 'sit2', 0.02); r.hot(7.7, -1.1, 'Tanya jadwal', () => a.schedule(), 1.5); r.music = 'jelajah';
  },

  pendopo(r, a) {
    const { k, glow } = r, wood = hex(0x7a4a2a), gold = hex(0xc9a24a);
    r.shell('keramik', hex(0xf4ecd8), { skirt: wood, floorTint: hex(0xffffff), ceiling: hex(0xe8dcc0), open: { s: [-7, 7].map((at) => ({ at, w: 3.4, y0: 0.6, y1: 3.4, glass: true })), e: [-4, 2].map((at) => ({ at, w: 2.2, y0: 0.7, y1: 3.2, glass: true })), w: [-2, 4].map((at) => ({ at, w: 2.2, y0: 0.7, y1: 3.2, glass: true })) } });
    r.dado(0.1, 0.55, wood, gold, 'kayu'); r.dado(3.75, 3.95, wood, gold, 'kayu');
    // Soko guru jati, balok, dan panggung kecil
    for (const x of [-4, 4]) for (const z of [-3, 3]) { k.box(x, 0, z, 0.7, 0.35, 0.7, 'dak', hex(0x8d877c)); k.box(x, 0.35, z, 0.4, 4.6, 0.4, 'kayu', wood); k.box(x, 3.9, z, 0.52, 0.14, 0.52, 'polos', gold); r.block(x, 2, z, 0.3, 2, 0.3); }
    for (const z of [-3, 3]) k.box(0, 4.55, z, 8.6, 0.32, 0.32, 'kayu', wood); for (const x of [-4, 4]) k.box(x, 4.55, 0, 0.32, 0.32, 6.6, 'kayu', wood);
    for (let i = -4; i <= 4; i++) k.box(i * 2.3, 5.05, 0, 0.1, 0.12, 16.6, 'kayu', wood);
    k.box(0, 0, -7, 10, 0.3, 2.6, 'kayu', hex(0x9a6b43)); r.block(0, 0.15, -7, 5, 0.15, 1.3, 0, true); k.box(0, 0.3, -8.3, 9, 3.2, 0.1, 'kayu', wood); for (let i = -5; i <= 5; i++) k.beam([i * 0.85, 0.4, -8.22], [i * 0.85, 3.4, -8.22], 0.05, gold);
    r.cloth(0, 0, 7, 5.2, 0x7a2f2a, 0xd9b85a); r.put('lampu_gantung', 0, 0, 0, { y: 3.1, size: 1.2 }); r.lamp(0, 3.6, 0, 14, 0xffe0ae); for (const [x, z] of [[-8.4, 0], [8.4, 0]]) { glow.lathe(x, z, [[0.02, 3.9], [0.16, 3.7], [0.05, 3.4]], 12, 'polos', hex(0xfff1d4)); r.lamp(x, 3.6, z, 8); }
    for (const x of [-9, 9]) for (const z of [-5, -3.2]) r.put('bangku_kayu', x, z, PI / 2, { size: 1.15, solid: [0.72, 0.24, 0.24] }); for (const [x, z] of [[-10, 7.4], [10, 7.4], [-5.6, -7], [5.6, -7]]) r.put('palem_pot', x, z, x, { size: 1.25, solid: [0.32, 0.5, 0.32] });
    r.guest(0, 2.2, -4.6, 0.2, null); r.hot(0, -4.6, 'Lihat panggung', () => a.look('Aula tempat bupati menerima tamu. Tiang jatinya empat, disebut soko guru.'), 2); r.music = 'malam';
  },

  // Atrium mal: lantai mengilap, dua lantai galeri, toko di kiri kanan, eskalator. Tata letaknya perkiraan; nama penyewa kecil fiktif.
  ciplaz(r, a) {
    const { k, glow } = r, white = hex(0xf4f2ec), red = hex(0xb3202a), dark = hex(0x2f353b), glass = hex(0x9dbcc6);
    r.shell('keramik', white, { floorTint: hex(0xf7f3ea), skirt: dark, ceiling: hex(0xf6f4ef), open: { s: [-11, 11].map((at) => ({ at, w: 7, y0: 0.3, y1: 4.6, glass: true })) } });
    // Pola lantai dan lampu langit-langit
    for (const [w, d, c] of [[13, 10, 0xc8402f], [12, 9, 0xefe9dc], [5, 3.8, 0xd9a93f], [4.2, 3, 0xefe9dc]] as const) k.quad([[-w / 2, 0.006 + (13 - w) * 0.0006, d / 2 + 1], [w / 2, 0.006 + (13 - w) * 0.0006, d / 2 + 1], [w / 2, 0.006 + (13 - w) * 0.0006, -d / 2 + 1], [-w / 2, 0.006 + (13 - w) * 0.0006, -d / 2 + 1]], 'keramik', hex(c));
    for (const [w, d] of [[14, 10], [10, 6.4]]) for (const [x, z, a1, b1] of [[0, d / 2, w, 0.16], [0, -d / 2, w, 0.16], [w / 2, 0, 0.16, d], [-w / 2, 0, 0.16, d]]) glow.box(x, 9.3, z, a1, 0.08, b1, 'polos', hex(0xfff3da));
    // Toko di kiri kanan: rolling glass, papan nama menyala, isi rak
    const shops: [number, string, number, number][] = [[-8.4, 'KOPI FAJAR', 0x6b3f24, 0xffe2b0], [-1.6, 'SEPATU KITA', 0x243b6b, 0xffffff], [5.2, 'ROTI NENG', 0xd9862c, 0xfff6e0], [-8.4, 'PULSA & HP', 0x1f7a54, 0xffffff], [-1.6, 'BATIK TARAJU', 0x6a2230, 0xf2cf7a], [5.2, 'TOKO BUKU', 0x3b3f46, 0xffffff]];
    shops.forEach(([z, name, tone, ink], i) => {
      const s = i < 3 ? -1 : 1, x = s * 13.2, face = s * -1;
      k.box(s * 15.1, 3.1, z, 3.9, 0.9, 6.2, 'polos', hex(tone)); r.block(s * 15.1, 1.7, z, 1.9, 1.7, 3.1);
      for (const e of [-3.05, 3.05]) k.box(x, 0, z + e, 0.3, 4, 0.34, 'polos', dark);
      k.box(x + s * 0.02, 0, z, 0.04, 3.1, 5.8, 'polos', glass); k.box(x + s * 0.4, 0.45, z, 0.5, 0.06, 5.4, 'kayu', hex(0xb98d62)); k.box(x + s * 0.4, 1.45, z, 0.5, 0.05, 5.4, 'kayu', hex(0xb98d62));
      for (let q = 0; q < 14; q++) for (const y of [0.51, 1.5]) k.box(x - s * 0.02 + face * 0.03, y, z - 2.5 + q * 0.385, 0.06, 0.26 + ((q * 7 + i) % 4) * 0.09, 0.27, 'polos', new Color().setHSL(((q * 5 + i * 3) % 16) / 16, 0.45, 0.5));
      const t = r.turned(glow, x + face * 0.13, z, s < 0 ? PI / 2 : -PI / 2); t.text(name, 0, 3.32, 0, 0.44, 0.05, hex(ink), 0.24);
      glow.box(x + s * 0.3, 2.95, z, 0.12, 0.05, 5.2, 'polos', hex(0xfff1d6));
    });
    // Galeri lantai atas
    for (const s of [-1, 1]) { k.box(s * 14.2, 4.3, 0, 5.6, 0.35, 26, 'polos', white); k.box(s * 11.45, 4.65, 0, 0.05, 1.0, 26, 'polos', glass); k.box(s * 11.45, 5.62, 0, 0.09, 0.07, 26, 'polos', dark); for (let i = -2; i <= 2; i++) { k.box(s * 16.8, 4.65, i * 5, 0.2, 3.2, 4.4, 'polos', new Color().setHSL(((i + 5) * 0.17 + (s > 0 ? 0.1 : 0)) % 1, 0.35, 0.42)); glow.box(s * 16.6, 7.2, i * 5, 0.1, 0.4, 3.2, 'polos', hex(0xffe9c4)); } }
    k.box(0, 4.3, -11.7, 23, 0.35, 2.6, 'polos', white); k.box(0, 4.65, -10.45, 23, 1.0, 0.05, 'polos', glass); k.box(0, 5.62, -10.45, 23, 0.07, 0.09, 'polos', dark);
    for (const x of [-11.2, 11.2]) for (const z of [-10, 0, 10]) { k.box(x, 0, z, 0.62, 9.5, 0.62, 'polos', white); k.box(x, 0, z, 0.68, 0.5, 0.68, 'polos', dark); r.block(x, 4, z, 0.33, 4, 0.33); }
    // Eskalator naik (kanan) dan turun (kiri)
    for (const s of [-1, 1]) {
      const x = s * 2.2;
      for (const e of [-0.62, 0.62]) { k.beam([x + e, 0.55, -1.6], [x + e, 4.9, -9.6], 0.09, dark); k.quad(e * s > 0 === s > 0 ? [[x + e, 0, -1.6], [x + e, 4.3, -9.6], [x + e, 4.9, -9.6], [x + e, 0.55, -1.6]] : [[x + e, 0.55, -1.6], [x + e, 4.9, -9.6], [x + e, 4.3, -9.6], [x + e, 0, -1.6]], 'polos', hex(0xb9c4c9)); }
      for (let i = 0; i < 24; i++) k.box(x, (i / 24) * 4.3 - 0.12, -1.7 - (i / 24) * 7.9, 1.1, 0.2, 0.36, 'polos', i % 2 ? hex(0x54595f) : hex(0x6b7178));
      k.box(x, -0.02, -1.0, 1.3, 0.04, 0.9, 'polos', hex(0x868c92)); r.block(x, 2, -5.8, 0.75, 2, 4.1);
    }
    const sign = (t: string, x: number, y: number, z: number, size: number, c: number) => glow.text(t, x, y, z, size, 0.05, hex(c), 0.25);
    k.box(0, 6.4, -12.85, 15, 2.2, 0.15, 'polos', red); sign('RAMAYANA', 0, 6.95, -12.72, 1.15, 0xffffff); k.box(-5.4, 2.55, -12.8, 6, 0.9, 0.15, 'polos', hex(0xf07a1e)); sign('ROBINSON', -5.4, 2.75, -12.7, 0.5, 0xffffff); k.box(5.8, 2.55, -12.8, 5, 0.9, 0.15, 'polos', hex(0x1d1a16)); sign('XXI', 5.8, 2.72, -12.7, 0.55, 0xe5bd5a);
    for (const [x, w] of [[-5.4, 5], [5.8, 3.6]]) { k.box(x, 0, -12.88, w, 2.5, 0.1, 'polos', hex(0x1a1d20)); glow.box(x, 2.3, -12.8, w - 0.4, 0.08, 0.06, 'polos', hex(0xfff1d6)); }
    // Zona main: mesin capit
    for (const [x, c] of [[9.3, 0xe0457a], [10.4, 0x39a0e0]] as const) { k.box(x, 0, 9.3, 0.95, 0.85, 0.95, 'polos', hex(c)); k.box(x, 1.75, 9.3, 0.95, 0.35, 0.95, 'polos', hex(c)); for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.box(x + u * 0.45, 0.85, 9.3 + v * 0.45, 0.05, 0.9, 0.05, 'polos', dark); for (let i = 0; i < 9; i++) glow.lathe(x - 0.28 + (i % 3) * 0.28, 9.02 + Math.floor(i / 3) * 0.28, [[0.02, 0.85], [0.12, 0.95], [0.1, 1.06], [0.001, 1.12]], 7, 'polos', new Color().setHSL((i * 0.23) % 1, 0.6, 0.42)); r.block(x, 1, 9.3, 0.5, 1, 0.5); }
    r.put('meja_kasir', -9.6, 9.6, PI / 2, { solid: [1.05, 0.5, 0.35] }); r.put('kasir', -9.6, 9.3, PI / 2, { y: 0.78, size: 0.9 });
    for (const [x, z, t] of [[-6.2, 4.6, PI / 2], [6.2, 4.6, -PI / 2], [-6.2, 0.6, PI / 2], [6.2, 0.6, -PI / 2]]) r.put('bangku_kayu', x, z, t, { size: 1.15, solid: [0.72, 0.24, 0.24] }); for (const [x, z] of [[-6.4, 2.6], [6.4, 2.6], [-7.5, 11.6], [4.2, 11.6]]) r.put('palem_pot', x, z, x, { size: 1.35, solid: [0.35, 0.5, 0.35] });
    for (const [x, z] of [[-8, 6], [8, 6], [-8, -6], [8, -6], [0, 2]]) r.lamp(x, 6.8, z, 22, 0xfff1dc);
    r.guest(17, 2.6, 10.9, PI * 0.9, null); r.guest(6, -6.1, 4.2, PI / 2, 'sit3'); r.guest(8, -6.1, 5.0, PI / 2, 'sit6'); r.guest(9, 6.1, 1.0, -PI / 2, 'text'); r.guest(13, -10.4, 9.6, PI / 2, null); r.guest(4, 4.6, -4, 2, 'talk'); r.guest(11, 5.3, -4.4, -1.1, 'laugh'); r.guest(22, 9.0, 8.2, 0.1, 'sorak');
    r.walker(7, [[-9.8, -8], [-9.8, 6.5], [-3, 8.5]]); r.walker(0, [[9.6, 6.4], [9.6, -8.4], [4.6, -10.2]]); r.walker(18, [[-4, 9], [8, 6.8], [9.4, -2]]); r.walker(15, [[-9.4, 3], [3, 6.4], [-3, 10]]); r.walker(20, [[0, 6.4], [5, 7.6], [-8.8, -4]]);
    r.hot(2.2, -0.6, 'Naik eskalator ke Ramayana', () => a.go('ramayana'), 1.5); r.hot(-5.4, -11.9, 'Masuk Robinson', () => a.go('robinson'), 2); r.hot(-2.2, -0.6, 'Turun ke Robinson', () => a.go('robinson'), 1.4); r.hot(5.8, -11.9, 'Masuk bioskop XXI', () => a.go('xxi'), 2); r.hot(9.9, 8.1, 'Main mesin capit', () => a.claw(), 1.3); r.hot(-8.6, 9.5, 'Beli kopi', () => a.coffee(), 1.2);
    r.music = 'jelajah';
  },

  robinson(r, a) { market(r, a, 24, 18, 'ROBINSON', 0xf07a1e); },
  swalayan(r, a, seed) { market(r, a, 18, 14, seed % 2 ? 'SWALAYAN' : 'SWALAYAN', 0x2f8f4e); },

  // Lantai toko serba ada: rel baju berlabel diskon, manekin, konter kasir.
  ramayana(r, a) {
    const { k, glow } = r, red = hex(0xc8202c), C = [0x9a2d2a, 0x2b4a7a, 0x3d3f45, 0xe2dccb, 0x4d6b48, 0xc99a3c, 0x7a4a6a, 0x8f9ba5, 0xd98f86, 0x2f6f73];
    r.shell('keramik', hex(0xf6f3ec), { floorTint: hex(0xf3ece0), skirt: red, ceiling: hex(0xf7f5f0) });
    r.dado(3.35, 3.6, red, hex(0xffffff));
    k.quad([[-2, 0.008, 9], [2, 0.008, 9], [2, 0.008, -8.5], [-2, 0.008, -8.5]], 'keramik', hex(0xd8cbb4));
    const rack = (x: number, z: number, n: number) => {
      for (const s of [-1, 1]) k.beam([x, 0, z + s * 1.05], [x, 1.42, z + s * 1.05], 0.035, hex(0x9da2a7)); k.beam([x, 1.42, z - 1.05], [x, 1.42, z + 1.05], 0.03, hex(0x9da2a7));
      for (let i = 0; i < 17; i++) { const q = z - 0.96 + i * 0.12, c = hex(C[(i * 3 + n * 7) % C.length]); k.box(x, 0.66 + (i % 3) * 0.03, q, 0.46, 0.68 - (i % 3) * 0.03, 0.05, 'polos', c, (i % 3 - 1) * 0.07, 0.86); }
      k.box(x, 1.55, z, 0.03, 0.42, 0.62, 'polos', hex(0xf2c21e)); for (const f of [PI / 2, -PI / 2]) r.turned(k, x + Math.sin(f) * 0.02, z, f).text('50%', 0, 1.67, 0, 0.2, 0.02, red, 0.28);
      r.block(x, 0.75, z, 0.26, 0.75, 1.1);
    };
    [[-10, 4], [-7.4, 4], [-4.8, 4], [-10, 0], [-7.4, 0], [-4.8, 0], [4.8, 4], [7.4, 4], [4.8, 0], [7.4, 0], [10, 0]].forEach(([x, z], n) => rack(x, z, n));
    // Rak dinding berisi lipatan baju dan sepatu
    for (const [x, z, t] of [[-6.5, -9.1, 0], [6.5, -9.1, 0], [-12.6, -4.5, PI / 2], [12.6, -4.5, -PI / 2]] as const) { const q = r.turned(k, x, z, t); q.box(0, 0, 0.18, 7, 2.6, 0.1, 'kayu', hex(0xcfa77a)); for (const y of [0.4, 1.05, 1.7]) { q.box(0, y, 0.42, 7, 0.05, 0.44, 'kayu', hex(0xb98d62)); for (let i = 0; i < 16; i++) q.box(-3.25 + i * 0.43, y + 0.05, 0.42, 0.34, 0.1 + ((i * 7 + y * 10) % 4) * 0.06, 0.32, 'polos', hex(C[(i * 5 + Math.round(y * 9)) % C.length])); } }
    for (const [x, z, t] of [[-2.7, 6.4, 0.4], [2.7, 6.4, -0.4], [-2.7, -3.2, 0.3], [2.7, -3.2, -0.3]]) { k.box(x, 0, z, 0.9, 0.14, 0.9, 'polos', hex(0xffffff)); r.put('manekin', x, z, t, { y: 0.14, solid: [0.3, 0.9, 0.3] }); }
    glow.text('PAKAIAN PRIA', -7.4, 2.75, -9.2, 0.42, 0.04, hex(0xffe9c4)); glow.text('PAKAIAN WANITA', 7, 2.75, -9.2, 0.42, 0.04, hex(0xffe9c4)); glow.text('RAMAYANA', 0, 2.55, -9.28, 0.62, 0.05, red, 0.28);
    r.put('meja_kasir', 9.9, 4.4, -PI / 2, { solid: [1.05, 0.5, 0.35] }); r.put('kasir', 9.85, 4.1, -PI / 2, { y: 0.78, size: 0.9 }); r.put('cermin', -12.2, 6.8, PI * 0.6, { solid: [0.25, 0.8, 0.2] }); r.put('meja_belajar', 0, -7.6, 0, { solid: [0.6, 0.4, 0.33] });
    for (let i = 0; i < 6; i++) { const x = -0.5 + (i % 3) * 0.5, y = 0.78 + Math.floor(i / 3) * 0.24; k.box(x, y, -7.6, 0.34, 0.22, 0.34, 'polos', hex([0xc8402f, 0x2f6f73, 0xd9a93f, 0x7a4a6a, 0x4d6b48, 0xd98f86][i])); k.box(x, y, -7.6, 0.07, 0.225, 0.35, 'polos', hex(0xfaf3df)); }
    for (const x of [-8.5, 0, 8.5]) for (const z of [-5, 3]) { glow.box(x, 3.98, z, 2.4, 0.05, 0.3, 'polos', hex(0xffffff)); r.lamp(x, 3.4, z, 13, 0xfff6e8); }
    r.guest(20, 1.2, 5.2, 0.4, null); r.guest(21, 10.7, 4.4, -PI / 2, null); r.guest(6, -8.7, 2.3, 2.6, 'look'); r.guest(8, -8.0, 1.8, 1.2, 'wait'); r.guest(5, 6.1, 2.2, -2, 'text'); r.walker(4, [[-3.4, 7.4], [-3.4, -6.2], [3.4, -6]]); r.walker(13, [[3.4, 7.6], [3.5, -1.6], [0.6, 2.4]]); r.walker(19, [[8.8, -6], [-9, -6.4], [-3.2, 1.8]]);
    r.hot(-6.1, 2, 'Lihat baju', () => a.fashion(), 2.1); r.hot(8.8, 4.4, 'Kasir Ramayana', () => a.fashion(), 1.3); r.hot(0, -6.6, 'Pilih kado', () => a.gift(), 1.4); r.music = 'jelajah';
  },

  // Bioskop kecil: undakan kursi menghadap layar.
  xxi(r, a) {
    const { k, glow } = r, seat = hex(0x8f1f28), wall = hex(0x2b2226);
    r.shell('kayu', wall, { floorTint: hex(0x3a2f33), skirt: hex(0xc9a24a), ceiling: hex(0x1a1618) });
    r.screen(0, 3.5, -8.1, 11, 4.6, 0, 0x9fc4ff); k.box(0, 1.0, -8.3, 11.6, 5, 0.1, 'polos', hex(0x0d0b0c));
    for (let row = 0; row < 5; row++) for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
      const x = s * (1.5 + i * 0.82), z = -3.4 + row * 1.7;
      k.box(x, 0, z, 0.66, 0.42, 0.6, 'polos', seat); k.box(x, 0.42, z + 0.3, 0.66, 0.72, 0.14, 'polos', seat); for (const e of [-0.37, 0.37]) k.box(x + e, 0.3, z, 0.08, 0.34, 0.56, 'polos', hex(0x1c1a1c));
      r.block(x, 0.55, z + 0.3, 0.33, 0.55, 0.08, 0, true); r.seat(x, z, 0.42, PI);
    }
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { k.box(s * 7.35, 1.4, -5 + i * 3.6, 0.12, 2.6, 1.5, 'polos', hex(0x5a2a30)); glow.box(s * 7.25, 4.1, -5 + i * 3.6, 0.1, 0.5, 0.2, 'polos', hex(0xffc98a)); }
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) glow.box(s * 0.95, 0.01, -5 + i * 2, 0.1, 0.03, 0.1, 'polos', hex(0xffd9a0));
    r.lamp(0, 3, -6, 14, 0xaecbff); r.lamp(0, 4.4, 4, 7, 0xffca90);
    r.guest(7, 1.5, -1.72, PI, 'sit3'); r.guest(9, 2.32, -1.72, PI, 'sit6'); r.guest(11, -3.14, 0, PI, 'sit4'); r.guest(18, -1.5, 1.68, PI, 'sit2');
    r.hot(0, 5.6, 'Nonton film', () => a.film(), 1.6); r.music = 'rumah';
  },
};
/** Swalayan: lorong rak, lemari pendingin, meja sayur, dan kasir. */
function market(r: RoomBuild, a: Acts, w: number, d: number, name: string, tone: number): void {
  const { k, glow } = r, brand = hex(tone), x = w / 2, z = d / 2, aisle = Math.floor((w - 9) / 3.1);
  r.shell('keramik', hex(0xf7f6f1), { floorTint: hex(0xffffff), skirt: brand, ceiling: hex(0xf6f6f3) });
  r.dado(2.75, 3.05, brand, hex(0xffffff));
  for (let i = 0; i < aisle; i++) { const cx = -x + 4 + i * 3.1; for (const cz of [-z + 5.1, -z + 7.7]) r.put('rak_toko', cx, cz, PI / 2, { solid: [1.27, 0.85, 0.46] }); k.box(cx, 2.35, -z + 6.4, 0.06, 0.45, 1.7, 'polos', brand); for (const f of [PI / 2, -PI / 2]) r.turned(k, cx + Math.sin(f) * 0.06, -z + 6.4, f).text(['BERAS', 'MINYAK', 'MI', 'CAMILAN', 'SABUN'][i % 5], 0, 2.48, 0, 0.2, 0.02, hex(0xffffff), 0.26); }
  for (let i = 0; i < Math.floor(w / 1.05) - 3; i++) r.put('kulkas_toko', -x + 1.9 + i * 0.95, -z + 0.45, 0, { solid: [0.46, 0.92, 0.38] });
  // Meja buah dan sayur
  for (let j = 0; j < 2; j++) { const cx = x - 2.4, cz = -z + 4 + j * 3.1; k.box(cx, 0, cz, 1.9, 0.72, 2.3, 'kayu', hex(0xa77b50)); r.block(cx, 0.5, cz, 0.95, 0.5, 1.15); for (let u = 0; u < 6; u++) { const c = [0xd9402c, 0xf0a52a, 0x6aa03a, 0xe8d24a, 0x8a4a8f, 0xd9743a][(u + j * 2) % 6], bx = cx - 0.45 + (u % 2) * 0.9, bz = cz - 0.75 + Math.floor(u / 2) * 0.75; k.box(bx, 0.72, bz, 0.82, 0.14, 0.68, 'kayu', hex(0xc49a68)); for (let q = 0; q < 12; q++) k.lathe(bx - 0.28 + (q % 4) * 0.19, bz - 0.2 + Math.floor(q / 4) * 0.2, [[0.03, 0.84], [0.095, 0.92], [0.06, 1.0], [0.001, 1.02]], 6, 'polos', hex(c)); } }
  for (let i = 0; i < Math.floor(w / 6); i++) { const cx = -x + 3.6 + i * 3.2; r.put('meja_kasir', cx, z - 4.4, PI / 2, { solid: [1.05, 0.5, 0.35] }); r.put('kasir', cx, z - 4.8, PI / 2, { y: 0.78, size: 0.9 }); k.box(cx, 2.3, z - 4.4, 0.7, 0.5, 0.06, 'polos', brand); glow.text(`${i + 1}`, cx, 2.38, z - 4.33, 0.24, 0.03, hex(0xffffff)); }
  glow.text(name, 0, 2.72, -z + 0.12, 0.4, 0.04, hex(0xffffff), 0.27);
  // Tumpukan karung beras dan minyak promo di depan
  for (let i = 0; i < 9; i++) k.box(x - 3.2 + (i % 3) * 0.62, Math.floor(i / 3) * 0.2, z - 3, 0.58, 0.19, 0.85, 'polos', i % 2 ? hex(0xe9dfc4) : hex(0xdcd0ae)); r.block(x - 2.6, 0.4, z - 3, 0.95, 0.4, 0.45);
  for (const cx of [-x / 2, 0, x / 2]) for (const cz of [-z / 2, z / 2.6]) { glow.box(cx, r.h - 0.1, cz, 2.6, 0.05, 0.26, 'polos', hex(0xffffff)); r.lamp(cx, r.h - 0.6, cz, 12, 0xf8fbff); }
  r.guest(21, -x + 4.5, z - 4.4, -PI / 2, null); r.guest(7, -x + 7.7, z - 4.4, -PI / 2, null); r.guest(18, -x + 5.6, -z + 9.6, PI * 0.8, 'look'); r.guest(6, x - 4, -z + 5.5, PI / 2, 'work'); r.guest(8, x - 4.1, -z + 6.4, 1.2, 'wait');
  r.walker(5, [[-x + 2.4, -z + 2.6], [x - 5, -z + 2.4], [x - 5, z - 6.4], [-x + 2.4, z - 6.6]]); r.walker(0, [[x - 4, z - 1.6], [-x + 2, z - 2.4], [-x + 2, -z + 3]]);
  r.hot(-x + 3.0, -z + 6.4, 'Ambil bahan pokok', () => a.shelf('pokok'), 1.5); r.hot(-x + 8.7, -z + 6.4, 'Ambil camilan', () => a.shelf('camilan'), 1.6); r.hot(-1, -z + 1.7, 'Ambil minuman dingin', () => a.shelf('dingin'), 2.4); r.hot(x - 4, -z + 5.4, 'Ambil buah dan sayur', () => a.shelf('segar'), 1.6);
  r.hot(-x + 5.4, z - 4.2, 'Bayar di kasir', () => a.till(), 1.4); r.music = 'jelajah';
}
type V3 = [number, number, number];
