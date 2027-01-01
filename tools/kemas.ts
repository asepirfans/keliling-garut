/**
 * Langkah akhir build: memadatkan model, peta, dan berkas biner di dist, lalu menulis daftar berkas (sidik dan ukuran) ke index.html.
 * Berkas 16-bit disimpan sebagai selisih antarangka dengan bita rendah dan tinggi dipisah; jauh lebih kecil daripada gzip saja.
 * Isi asli dikembalikan oleh src/core/berkas.ts.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

export const TANDA = 0x31534d4b; // "KMS1"
/** Selisih tiap `langkah` angka 16-bit, dizigzag, lalu bitanya dipisah. */
export function selisih(b: Uint8Array, langkah: number): Uint8Array {
  const n = b.length >> 1, out = new Uint8Array(b.length), at = (i: number) => b[i * 2] | (b[i * 2 + 1] << 8);
  for (let i = 0; i < n; i++) { const d = ((at(i) - (i >= langkah ? at(i - langkah) : 0)) << 16) >> 16, z = ((d << 1) ^ (d >> 15)) & 0xffff; out[i] = z & 255; out[n + i] = z >> 8; }
  if (b.length & 1) out[b.length - 1] = b[b.length - 1];
  return out;
}
/** Data ketinggian `lebar` x `lebar`: tiap titik ditebak dari tetangga kiri, atas, dan kiri atasnya; yang disimpan hanya melesetnya. */
export function bidang(b: Uint8Array, lebar: number): Uint8Array {
  const v = new Int16Array(b.slice().buffer), n = v.length, out = new Uint8Array(n * 2), at = (i: number, x: number, y: number) => (x < 0 || y < 0 ? 0 : v[i]);
  for (let i = 0; i < n; i++) { const x = i % lebar, y = (i / lebar) | 0, d = ((v[i] - at(i - 1, x - 1, y) - at(i - lebar, x, y - 1) + at(i - lebar - 1, x - 1, y - 1)) << 16) >> 16, z = ((d << 1) ^ (d >> 15)) & 0xffff; out[i] = z & 255; out[n + i] = z >> 8; }
  return out;
}
/** `langkah` positif = selisih, negatif = bidang selebar itu. */
export function padatkan(b: Uint8Array, langkah: number[]): Uint8Array {
  let best = new Uint8Array(gzipSync(b, { level: 9 }));
  for (const s of langkah) { const z = gzipSync(s < 0 ? bidang(b, -s) : selisih(b, s), { level: 9 }); if (z.length + 8 < best.length) { best = new Uint8Array(z.length + 8); new DataView(best.buffer).setUint32(0, TANDA, true); new DataView(best.buffer).setInt32(4, s, true); best.set(z, 8); } }
  return best.length < b.length * 0.97 ? best : b;
}
/**
 * jalur.bin berisi belasan deret dengan bentuk berlainan (lihat shared/padat.ts): tiap deret dipadatkan dengan cara terbaiknya sendiri.
 * Bentuk akhirnya: TANDA2, panjang daftar, daftar [mulai, panjang, bita, kolom], lalu semua deret dalam satu gzip.
 */
export const TANDA2 = 0x32534d4b; // "KMS2"
export function deret(raw: Uint8Array, bita: number, kolom: number): Uint8Array {
  const v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), n = raw.length / bita, baris = n / kolom, out = new Uint8Array(raw.length), at = (i: number) => (bita === 4 ? v.getInt32(i * 4, true) : v.getInt16(i * 2, true));
  for (let c = 0, p = 0; c < kolom; c++, p += baris) for (let r = 0, lama = 0; r < baris; r++) {
    const q = at(r * kolom + c), d = bita === 4 ? (q - lama) | 0 : ((q - lama) << 16) >> 16, z = bita === 4 ? ((d << 1) ^ (d >> 31)) >>> 0 : ((d << 1) ^ (d >> 15)) & 0xffff; lama = q;
    for (let b = 0; b < bita; b++) out[p * bita + b * baris + r] = (z >>> (b * 8)) & 255;
  }
  return out;
}
export function padatkanJalur(raw: Uint8Array): Uint8Array {
  const size = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true), start = (4 + size + 3) & ~3, { parts } = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + size))) as { parts: Record<string, [number, number]> };
  const BITA: Record<string, number> = { b32: 4, r32: 4, spots: 4, wires: 4, dash: 4, b8: 0 }, list: number[][] = [], isi: Uint8Array[] = []; let at = 0;
  const polos = (to: number) => { if (to > at) { list.push([at, to - at, 0, 0]); isi.push(raw.subarray(at, to)); at = to; } };
  for (const [k, [o, l]] of Object.entries(parts).sort((a, b) => a[1][0] - b[1][0])) {
    polos(start + o); const w = BITA[k] ?? 2, src = raw.slice(at, at + l); if (!w || !l) continue;
    let best = gzipSync(src, { level: 9 }).length, kol = 0, pilih: Uint8Array | null = null;
    for (const c of [1, 2, 3, 5, 6]) { if ((l / w) % c) continue; const z = deret(src, w, c), n = gzipSync(z, { level: 9 }).length; if (n < best) { best = n; kol = c; pilih = z; } }
    if (pilih) { list.push([at, l, w, kol]); isi.push(pilih); at += l; }
  }
  polos(raw.length);
  const z = gzipSync(Buffer.concat(isi), { level: 9 }), head = new Uint32Array([TANDA2, list.length, ...list.flat()]), out = new Uint8Array(head.byteLength + z.length); out.set(new Uint8Array(head.buffer)); out.set(z, head.byteLength); return out;
}
/** Lebar data kalau ukurannya persegi dan ganjil, seperti semua berkas ketinggian. */
const persegi = (b: Uint8Array): number[] => { const w = Math.sqrt(b.length / 2); return Number.isInteger(w) && w % 2 === 1 ? [-w] : []; };
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });

export function kemas(dist: string): void {
  const list: Record<string, [string, number]> = {}; let a = 0, b = 0;
  for (const p of walk(dist)) {
    const f = relative(dist, p).replaceAll('\\', '/'); if (!/^(map|models|textures|audio)\//.test(f) || f.endsWith('.md')) continue;
    const raw = new Uint8Array(readFileSync(p)); let out: Uint8Array = raw;
    if (/\.(bin|glb)$/.test(f)) { out = f === 'map/jalur.bin' && raw[0] !== 0x1f && new DataView(raw.buffer, raw.byteOffset).getUint32(0, true) !== TANDA2 ? padatkanJalur(raw) : padatkan(raw, f.endsWith('.bin') ? [...persegi(raw), 1, 2, 3, 4, 4440] : []); if (raw.length - out.length < 45000) out = raw; if (out !== raw) writeFileSync(p, out); } // yang untungnya kecil dibiarkan apa adanya
    a += raw.length; b += out.length; list[f] = [createHash('sha256').update(out).digest('hex').slice(0, 8), out.length];
  }
  const page = join(dist, 'index.html'), html = readFileSync(page, 'utf8'), put = html.replace(/(<script type="application\/json" id="berkas">)[^<]*/, (_, t: string) => t + JSON.stringify(list));
  if (put === html) throw new Error('index.html tidak punya tempat untuk daftar berkas'); writeFileSync(page, put);
  console.log(`kemas: ${Object.keys(list).length} berkas, ${(a / 1e6).toFixed(1)} -> ${(b / 1e6).toFixed(1)} MB`);
}
