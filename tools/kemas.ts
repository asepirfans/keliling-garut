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
export function padatkan(b: Uint8Array, langkah: number[]): Uint8Array {
  let best = new Uint8Array(gzipSync(b, { level: 9 }));
  for (const s of langkah) { const z = gzipSync(selisih(b, s), { level: 9 }); if (z.length + 8 < best.length) { best = new Uint8Array(z.length + 8); new DataView(best.buffer).setUint32(0, TANDA, true); new DataView(best.buffer).setUint32(4, s, true); best.set(z, 8); } }
  return best.length < b.length * 0.97 ? best : b;
}
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });

export function kemas(dist: string): void {
  const list: Record<string, [string, number]> = {}; let a = 0, b = 0;
  for (const p of walk(dist)) {
    const f = relative(dist, p).replaceAll('\\', '/'); if (!/^(map|models|textures|audio)\//.test(f) || f.endsWith('.md')) continue;
    const raw = new Uint8Array(readFileSync(p)); let out: Uint8Array = raw;
    if (/\.(bin|glb)$/.test(f)) { out = padatkan(raw, f.endsWith('.bin') ? [1, 2, 3, 4, 1025, 4440] : []); if (raw.length - out.length < 45000) out = raw; if (out !== raw) writeFileSync(p, out); } // yang untungnya kecil dibiarkan apa adanya
    a += raw.length; b += out.length; list[f] = [createHash('sha256').update(out).digest('hex').slice(0, 8), out.length];
  }
  const page = join(dist, 'index.html'), html = readFileSync(page, 'utf8'), put = html.replace(/(<script type="application\/json" id="berkas">)[^<]*/, (_, t: string) => t + JSON.stringify(list));
  if (put === html) throw new Error('index.html tidak punya tempat untuk daftar berkas'); writeFileSync(page, put);
  console.log(`kemas: ${Object.keys(list).length} berkas, ${(a / 1e6).toFixed(1)} -> ${(b / 1e6).toFixed(1)} MB`);
}
