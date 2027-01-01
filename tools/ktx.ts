/**
 * Mengubah gambar di dalam model dan tekstur menjadi KTX2 (Basis ETC1S): tetap terpadatkan di dalam memori GPU, 4-8 kali lebih kecil
 * daripada WebP yang dibuka. Dijalankan sekali tiap asetnya berubah: node tools/ktx.ts <folder public> [saring] [bagian/jumlah]
 */
import { readdirSync, readFileSync, statSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { encodeToKTX2 } from 'ktx2-encoder';

const [, , root, only = '', part = '0/1'] = process.argv, [bagian, jumlah] = part.split('/').map(Number);
const imageDecoder = async (b: Uint8Array) => { const { data, info } = await sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data: new Uint8Array(data), width: info.width, height: info.height }; };
/** `warna` = sRGB; selainnya normal dan kasar (linear). Sisi dibulatkan ke kelipatan 4. */
export async function ktx(src: Uint8Array, warna: boolean, mutu: number): Promise<Uint8Array> {
  const m = await sharp(src).metadata(), w = Math.ceil(m.width! / 4) * 4, h = Math.ceil(m.height! / 4) * 4, rapi = w === m.width && h === m.height ? src : new Uint8Array(await sharp(src).resize(w, h, { fit: 'fill' }).png().toBuffer());
  const log = console.log; console.log = () => undefined;
  try { return await encodeToKTX2(rapi, { isUASTC: false, qualityLevel: mutu, compressionLevel: 2, generateMipmap: true, isPerceptual: warna, isSetKTX2SRGBTransferFunc: warna, isNormalMap: !warna, imageDecoder } as never); } finally { console.log = log; }
}
interface View { buffer: number; byteOffset?: number; byteLength: number; extensions?: { EXT_meshopt_compression?: { buffer: number; byteOffset?: number; byteLength: number } } }
/** Ganti gambar di dalam GLB tanpa menyentuh geometrinya. */
async function model(path: string): Promise<string> {
  const d = readFileSync(path), n = d.readUInt32LE(12), j = JSON.parse(d.subarray(20, 20 + n).toString()) as { images?: { bufferView?: number; mimeType?: string; name?: string }[]; textures?: { source?: number; extensions?: Record<string, unknown> }[]; materials?: { normalTexture?: { index: number } }[]; bufferViews: View[]; buffers: { byteLength: number }[]; extensionsUsed?: string[]; extensionsRequired?: string[] }, bin = d.subarray(20 + n + 8);
  if (!j.images?.length || j.images[0].mimeType === 'image/ktx2') return 'lewat';
  const normal = new Set((j.materials ?? []).flatMap((m) => (m.normalTexture ? [j.textures![m.normalTexture.index].source ?? (Object.values(j.textures![m.normalTexture.index].extensions ?? {})[0] as { source: number }).source] : [])));
  const baru = new Map<number, Uint8Array>(); let a = 0, b = 0;
  for (const [i, im] of j.images.entries()) { const v = j.bufferViews[im.bufferView!], src = new Uint8Array(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)), out = await ktx(src, !normal.has(i), normal.has(i) ? 170 : 200); baru.set(im.bufferView!, out); im.mimeType = 'image/ktx2'; a += src.length; b += out.length; }
  for (const t of j.textures ?? []) { const s = t.source ?? (Object.values(t.extensions ?? {})[0] as { source: number } | undefined)?.source; delete t.source; t.extensions = { KHR_texture_basisu: { source: s } }; }
  const ganti = (l?: string[]) => [...new Set([...(l ?? []).filter((e) => e !== 'EXT_texture_webp'), 'KHR_texture_basisu'])]; j.extensionsUsed = ganti(j.extensionsUsed); j.extensionsRequired = ganti(j.extensionsRequired);
  const isi: Uint8Array[] = []; let at = 0;
  j.bufferViews.forEach((v, i) => { const e = v.extensions?.EXT_meshopt_compression, q = e ?? (v.buffer === 0 ? v : null); if (!q) return; const data = baru.get(i) ?? bin.subarray(q.byteOffset ?? 0, (q.byteOffset ?? 0) + q.byteLength); q.byteOffset = at; q.byteLength = data.length; const pad = new Uint8Array((data.length + 7) & ~7); pad.set(data); isi.push(pad); at += pad.length; });
  j.buffers[0].byteLength = at; const text = Buffer.from(JSON.stringify(j)), t = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 32)]), head = Buffer.alloc(20), mid = Buffer.alloc(8);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + t.length + at, 8); head.writeUInt32LE(t.length, 12); head.writeUInt32LE(0x4e4f534a, 16); mid.writeUInt32LE(at, 0); mid.writeUInt32LE(0x004e4942, 4);
  writeFileSync(path, Buffer.concat([head, t, mid, ...isi])); return `${(a / 1e3) | 0} -> ${(b / 1e3) | 0} kB`;
}
/** Beberapa KTX2 dalam satu berkas: jumlah, panjang tiap bagian, lalu isinya. */
export const gabung = (l: Uint8Array[]): Uint8Array => { const h = new Uint32Array([l.length, ...l.map((q) => q.length)]), out = new Uint8Array(h.byteLength + l.reduce((s, q) => s + ((q.length + 7) & ~7), 0) + 8); out.set(new Uint8Array(h.buffer)); let at = (h.byteLength + 7) & ~7; for (const q of l) { out.set(q, at); at += (q.length + 7) & ~7; } return out.subarray(0, at); };
/** Versi setengah ukuran, tampil lebih dulu selagi yang tajam masih diunduh. */
async function kecil(name: string, data: Uint8Array, size: number, n: number, warna: boolean): Promise<void> {
  const l: Uint8Array[] = [], s = size * size * 4, h = size / 2;
  for (let i = 0; i < n; i++) {
    const src = data.subarray(i * s, (i + 1) * s), out = new Uint8Array(h * h * 4); // dirata-rata tanpa mengalikan alfa: alfanya bukan tembus pandang
    for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) for (let c = 0; c < 4; c++) { const p = (y * 2 * size + x * 2) * 4 + c; out[(y * h + x) * 4 + c] = (src[p] + src[p + 4] + src[p + size * 4] + src[p + size * 4 + 4] + 2) >> 2; }
    l.push(await ktx(new Uint8Array(await sharp(out, { raw: { width: h, height: h, channels: 4 } }).png().toBuffer()), warna, 150));
  }
  const out = gabung(l); writeFileSync(join(root, `textures/kota-${name}-kecil.bin`), out); console.log(`kota-${name}-kecil: ${h}, ${(out.length / 1e6).toFixed(2)} MB`);
}
/** Susunan permukaan kota; olahannya sama dengan yang dulu dikerjakan di browser. */
async function kota(): Promise<void> {
  const px = async (f: string) => { const { data, info } = await sharp(join('tools/tekstur', f)).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, size: info.width, n: info.height / info.width }; };
  const [a, d, m] = await Promise.all([px('kota-warna.webp'), px('kota-detail.webp'), px('kota-masker.png')]), k = m.size / d.size, n = a.n, color = new Uint8Array(a.data), detail = new Uint8Array(d.data);
  for (let i = 0; i < a.size * a.size * n; i++) { const mx = Math.floor((i % a.size) * m.size / a.size), my = Math.floor(Math.floor(i / a.size) * m.size / a.size), q = (my * m.size + mx) * 4; color[i * 4 + 3] = 128 + (m.data[q] - m.data[q + 1]) * 0.498; }
  for (let y = 0; y < d.size * n; y++) for (let x = 0; x < d.size; x++) detail[(y * d.size + x) * 4 + 3] = m.data[(y * k * m.size + x * k) * 4 + 2];
  const seal = (data: Uint8Array, size: number) => { const row = size * 4; for (let l = 0; l < n; l++) for (const [to, from] of [[0, 2], [1, 2], [size - 1, size - 3], [size - 2, size - 3]]) data.copyWithin((l * size + to) * row, (l * size + from) * row, (l * size + from + 1) * row); };
  seal(color, a.size); seal(detail, d.size);
  for (const [name, data, size, warna] of [['warna', color, a.size, true], ['detail', detail, d.size, false]] as const) {
    const l: Uint8Array[] = []; for (let i = 0; i < n; i++) { const s = size * size * 4; l.push(await ktx(new Uint8Array(await sharp(data.subarray(i * s, (i + 1) * s), { raw: { width: size, height: size, channels: 4 } }).png().toBuffer()), warna, warna ? 190 : 220)); }
    const out = gabung(l); writeFileSync(join(root, `textures/kota-${name}.bin`), out); console.log(`kota-${name}: ${n} lapis ${size}, ${(out.length / 1e6).toFixed(2)} MB`);
    await kecil(name, data, size, n, warna);
  }
}
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
if (root) {
  const all = walk(join(root, 'models')).filter((f) => f.includes(only) && (f.endsWith('.glb') || /models.warga.*\.webp$/.test(f))).filter((_, i) => i % jumlah === bagian);
  for (const f of all) {
    if (f.endsWith('.glb')) { const r = await model(f); if (r !== 'lewat') console.log(f.slice(root.length), r); continue; }
    const src = new Uint8Array(readFileSync(f)), out = await ktx(src, !f.endsWith('_n.webp'), f.endsWith('_n.webp') ? 150 : 180); writeFileSync(f.replace('.webp', '.ktx2'), out); rmSync(f); console.log(f.slice(root.length), `${(src.length / 1e3) | 0} -> ${(out.length / 1e3) | 0} kB`);
  }
  if (!only || only === 'kota') if (bagian === 0) await kota();
}
