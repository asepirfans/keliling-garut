import { expect, test } from 'vitest';
import { JURUS, LAPANG, Otak, petarung, Tarung, WATAK, type Niat, type Watak } from '../src/game/tarung.ts';

const acak = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const diam: Niat = { maju: 0, samping: 0 }, dt = 1 / 60;
const baru = (jarak = 1.6) => new Tarung(petarung(0, -jarak / 2, 0), petarung(0, jarak / 2, Math.PI), acak(7));
const main = (t: Tarung, n: Niat, s: number, o: Niat = diam) => { for (let k = 0; k < s * 60; k++) t.langkah(dt, [k ? { ...n, sundul: false, sabet: false, kelit: false, ngamuk: false } : n, o]); };

/** Pemain tiruan dengan watak tertentu melawan kelima domba. */
const adu = (w: Watak, lv: number, n = 30) => { let menang = 0, lama = 0, patah = 0; for (let k = 0; k < n; k++) { const r = acak(1000 + k * 77 + lv), q = WATAK[lv], t = new Tarung(petarung(0, -2.4, 0), petarung(0, 2.4, Math.PI, q), r), a = new Otak(w, r), b = new Otak(q, r); while (t.menang === null) { t.langkah(1 / 30, [a.pilih(t, 0, 1 / 30), b.pilih(t, 1, 1 / 30)]); for (const p of t.a) { expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(LAPANG + 0.5); expect(Number.isFinite(p.x + p.z + p.nyawa)).toBe(true); } } menang += t.menang === 0 ? 1 : 0; lama += t.waktu; patah += t.peristiwa.some((e) => e.id === 'patah') ? 1 : 0; } return { menang: menang / n, lama: lama / n, patah: patah / n }; };

test('lawan makin sulit, tarungnya selesai dalam waktu wajar, dan tanduk bisa patah', () => {
  const pemula: Watak = { sigap: 0.3, tahan: 0.15, kelit: 0.05, seruduk: 0.25, rangkai: 0.15, jeda: 1 }, mahir: Watak = { sigap: 0.12, tahan: 0.5, kelit: 0.2, seruduk: 0.3, rangkai: 0.75, jeda: 0.3 };
  const a = WATAK.map((_, i) => adu(pemula, i)), b = WATAK.map((_, i) => adu(mahir, i));
  console.log('pemula', a.map((q) => `${(q.menang * 100).toFixed(0)}% ${q.lama.toFixed(0)}dtk patah ${(q.patah * 100).toFixed(0)}%`).join(' | ')); console.log('mahir', b.map((q) => `${(q.menang * 100).toFixed(0)}% ${q.lama.toFixed(0)}dtk patah ${(q.patah * 100).toFixed(0)}%`).join(' | '));
  expect(a[0].menang).toBeGreaterThan(0.7); expect(a[4].menang).toBeLessThan(0.25); expect(b[4].menang).toBeGreaterThan(0.3);
  for (const q of [...a, ...b]) { expect(q.lama).toBeGreaterThan(12); expect(q.lama).toBeLessThan(100); }
  expect(Math.max(...b.map((q) => q.patah))).toBeGreaterThan(0.2);
}, 20000);

test('jurus gabungan dikenali dan lebih sakit', () => {
  const t = baru(), luka: [string | null, number][] = [];
  for (const g of ['sundul', 'sundul', 'sabet'] as const) { main(t, { ...diam, maju: 1, [g]: true }, 0.8); for (const e of t.peristiwa.splice(0)) if (e.id === 'kena') luka.push([e.jurus, e.luka]); }
  expect(luka.map((q) => q[0])).toEqual([null, null, JURUS[0].nama]); expect(luka[2][1]).toBeGreaterThan(luka[0][1] * 2);
});

test('menahan pas waktunya memantulkan serangan, menahan lama hanya mengurangi', () => {
  const pas = baru(); main(pas, diam, 0.1, { ...diam, sundul: true }); main(pas, { ...diam, tahan: true }, 0.4); expect(pas.peristiwa.some((e) => e.id === 'kelid')).toBe(true); expect(pas.a[0].nyawa).toBe(100);
  const lama = baru(); main(lama, { ...diam, tahan: true }, 0.5); for (let k = 0; k < 40; k++) lama.langkah(dt, [{ ...diam, tahan: true }, { ...diam, sundul: !k }]);
  const kena = lama.peristiwa.find((e) => e.id === 'kena'); expect(kena && kena.id === 'kena' && kena.tahan).toBe(true); expect(lama.a[0].nyawa).toBeGreaterThan(98);
});

test('seruduk butuh ancang-ancang, bisa dikelit, dan yang luput menabrak pagar', () => {
  const kuat = (isi: number) => { const t = baru(3.6); main(t, { ...diam, isi: true }, isi); main(t, diam, 1.5); const e = t.peristiwa.find((q) => q.id === 'kena'); return e && e.id === 'kena' ? e.luka : 0; };
  expect(kuat(1)).toBeGreaterThan(kuat(0.25) * 1.3);
  const t = new Tarung(petarung(0, -1, 0), petarung(0, 2.6, Math.PI), acak(3)); main(t, { ...diam, isi: true }, 1);
  for (let k = 0; k < 120; k++) t.langkah(dt, [diam, { ...diam, samping: 1, kelit: k === 16 }]);
  expect(t.a[1].nyawa).toBe(100); expect(t.peristiwa.some((e) => e.id === 'pagar')).toBe(true); expect(t.a[0].nyawa).toBeLessThan(100);
});

test('tanduk patah melemahkan, dan amarah penuh melepas Guntur Ngamuk', () => {
  const t = baru(1.6); t.a[1].tanduk = [0.05, 1]; t.a[0].amarah = 1; main(t, { ...diam, ngamuk: true }, 1);
  const e = t.peristiwa.find((q) => q.id === 'kena'); expect(e && e.id === 'kena' && e.gerak).toBe('ngamuk'); expect(t.a[1].nyawa).toBeLessThan(82); expect(t.a[0].amarah).toBeLessThan(0.5);
});
