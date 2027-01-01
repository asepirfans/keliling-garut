import { expect, test } from 'vitest';
import { JEDA, keadaan, OBAT, tunggu } from '../src/game/obat.ts';
import { rak, RAK, TAMBAH, type Bagian } from '../src/game/bengkel.ts';

test('obat demam dan batuk punya jeda minum, yang lain tidak', () => {
  const s = { hari: 3, jam: 0, minumObat: { hari: 3, jam: 9 } };
  expect(tunggu(s, 'demam', 9.5)).toBe(JEDA); expect(tunggu(s, 'flu', 13.1)).toBe(0); expect(tunggu(s, 'vitamin', 9.5)).toBe(0); expect(tunggu({ ...s, hari: 4 }, 'demam', 0.5)).toBe(0);
  expect(keadaan(0)).toBe('Sehat'); expect(keadaan(0.5)).toBe('Sakit'); expect(new Set(OBAT.map((o) => o.id)).size).toBe(OBAT.length);
});
test('pilihan bengkel: yang pertama selalu bawaan dan gratis', () => {
  for (const b of Object.keys(RAK) as Bagian[]) for (const m of [true, false]) { const l = rak(b, m); expect(l.length, b).toBeGreaterThan(1); expect(l[0].harga, b).toBe(0); expect(l.slice(1).every((q) => q.harga > 0), b).toBe(true); }
  expect(TAMBAH.motor).toHaveLength(4); expect(TAMBAH.mobil).toHaveLength(4);
});
