import { expect, test } from 'vitest';
import { Penjaga, TANGGA } from '../src/core/ringan.ts';

/** Perangkat tiruan: lama menggambar tiap anak tangga (ms). */
const main = (p: Penjaga, berat: (i: number) => number, detik: number, target = 60) => { let t = 0, ganti = 0; while (t < detik) { const dt = Math.max(berat(p.at) / 1000, 1 / target); t += dt; if (p.catat(dt, target)) ganti++; } return ganti; };

test('perangkat lemah turun sampai lancar, lalu diam', () => {
  const ms = [60, 48, 34, 25, 19, 15, 11], p = new Penjaga(0); main(p, (i) => ms[i], 30); expect(ms[p.at]).toBeLessThan(20); const at = p.at; expect(main(p, (i) => ms[i], 120)).toBeLessThanOrEqual(3); expect(Math.abs(p.at - at)).toBeLessThanOrEqual(1);
});
test('perangkat kuat naik pelan sampai atas dan tidak bolak-balik', () => {
  const p = new Penjaga(3); main(p, () => 8, 200); expect(p.at).toBe(0);
  const r = new Penjaga(2, 4); expect(r.at).toBe(4); main(r, () => 8, 200); expect(r.at).toBe(4);
  const q = new Penjaga(3), ms = [40, 30, 26, 12, 9, 8, 7]; expect(main(q, (i) => ms[i], 400)).toBeLessThanOrEqual(6); expect(q.at).toBe(3);
});
test('jeda panjang karena memuat atau pindah tab tidak dihitung', () => {
  const p = new Penjaga(0); for (let k = 0; k < 20; k++) { for (let i = 0; i < 60; i++) p.catat(1 / 60, 60); p.catat(2.5, 60); } expect(p.at).toBe(0);
  expect(TANGGA.every((q, i) => !i || ['medium', 'low', 'ringan'].indexOf(q.q) >= ['medium', 'low', 'ringan'].indexOf(TANGGA[i - 1].q))).toBe(true);
});
