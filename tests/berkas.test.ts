import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { padatkan, selisih } from '../tools/kemas.ts';
import { buka, pulihkan } from '../src/core/berkas.ts';

test('berkas yang dipadatkan kembali persis seperti aslinya', async () => {
  for (const [f, s] of [['map/near.bin', 1], ['map/langit.bin', 4], ['models/warga/asep.glb', 0], ['map/terrain.json', 0]] as const) {
    const raw = new Uint8Array(readFileSync(new URL(`../public/${f}`, import.meta.url))), z = padatkan(raw, s ? [s] : []), back = new Uint8Array(await buka(z.slice().buffer as ArrayBuffer));
    expect(Buffer.compare(back, raw), f).toBe(0); if (s) { expect(z.length).toBeLessThan(raw.length * 0.75); expect(Buffer.compare(pulihkan(selisih(raw, s), s), raw)).toBe(0); }
  }
  const ganjil = new Uint8Array([1, 2, 3, 255, 9]); expect([...pulihkan(selisih(ganjil, 1), 1)]).toEqual([...ganjil]);
});
