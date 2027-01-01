import { expect, it } from 'vitest';
import { COURSES } from '../src/game/aksi.ts';
import { JALANAN, potong, upahGaya } from '../src/game/upah.ts';

it('uang iseng di jalan dibatasi per hari: penuh, separuh, lalu habis', () => {
  expect(potong(8000, 0)).toBe(8000); expect(potong(8000, JALANAN.penuh)).toBe(4000); expect(potong(8000, JALANAN.habis)).toBe(0);
  let hari = 0; for (let i = 0; i < 200; i++) hari += potong(8000, hari);
  expect(hari).toBeLessThanOrEqual(JALANAN.habis); expect(hari).toBeGreaterThan(JALANAN.penuh);
});
it('combo pendek tidak dibayar, combo panjang cuma uang jajan', () => { expect(upahGaya(2)).toBe(0); expect(upahGaya(3)).toBe(500); expect(upahGaya(12)).toBe(3000); });
it('hadiah balapan naik bertahap', () => { for (let i = 1; i < COURSES.length; i++) expect(COURSES[i].prize).toBeGreaterThan(COURSES[i - 1].prize); expect(COURSES[0].prize).toBeLessThanOrEqual(20000); });
