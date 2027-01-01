import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { bidang, padatkan, padatkanJalur, selisih } from '../tools/kemas.ts';
import { buka, pulihkan } from '../src/core/berkas.ts';

test('berkas yang dipadatkan kembali persis seperti aslinya', async () => {
  for (const [f, s] of [['map/near.bin', 1], ['map/langit.bin', 4], ['models/warga/asep.glb', 0], ['map/terrain.json', 0]] as const) {
    const raw = new Uint8Array(readFileSync(new URL(`../public/${f}`, import.meta.url))), z = padatkan(raw, s ? [s] : []), back = new Uint8Array(await buka(z.slice().buffer as ArrayBuffer));
    expect(Buffer.compare(back, raw), f).toBe(0); if (s) { expect(z.length).toBeLessThan(raw.length * 0.75); expect(Buffer.compare(pulihkan(selisih(raw, s), s), raw)).toBe(0); }
  }
  const ganjil = new Uint8Array([1, 2, 3, 255, 9]); expect([...pulihkan(selisih(ganjil, 1), 1)]).toEqual([...ganjil]);
});

test('data ketinggian yang ditebak per bidang kembali persis, termasuk lompatan paling curam', async () => {
  for (const [f, w] of [['map/far.bin', 1025], ['map/mid.bin', 721], ['map/near.bin', 401]] as const) {
    const raw = new Uint8Array(readFileSync(new URL(`../public/${f}`, import.meta.url))), z = padatkan(raw, [1, -w]);
    expect(Buffer.compare(new Uint8Array(await buka(z.slice().buffer as ArrayBuffer)), raw), f).toBe(0); expect(new DataView(z.buffer, z.byteOffset).getInt32(4, true)).toBe(-w);
  }
  const curam = new Uint8Array(new Int16Array([32767, -32768, 5, -32768, 32767, -1, 0, 32767, -32768]).buffer); expect([...pulihkan(bidang(curam, 3), -3)]).toEqual([...curam]);
});

test('semua berkas yang diunduh lebih dulu memang ada', () => {
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8'), list = [...main.slice(main.indexOf('const AWAL'), main.indexOf('];', main.indexOf('const AWAL'))).matchAll(/'((?:map|textures|models)\/[^'$]+)'/g)].map((m) => m[1]);
  expect(list.length).toBeGreaterThan(9); for (const f of list) expect(existsSync(new URL(`../public/${f}`, import.meta.url)), f).toBe(true);
});

test('peta luar kota kembali persis seperti aslinya dan jauh lebih kecil', async () => {
  const raw = new Uint8Array(readFileSync(new URL('../public/map/jalur.bin', import.meta.url))), z = padatkanJalur(raw);
  expect(Buffer.compare(new Uint8Array(await buka(z.slice().buffer as ArrayBuffer)), raw)).toBe(0); expect(z.length).toBeLessThan(raw.length * 0.47);
});
