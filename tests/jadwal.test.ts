import { expect, it } from 'vitest';
import { BLOK, blokAt } from '../src/game/jadwal.ts';

it('tiap jam masuk tepat satu blok, termasuk lewat tengah malam', () => {
  for (let h = 0; h < 24; h += 0.25) expect(BLOK.filter((b) => blokAt(h) === b)).toHaveLength(1);
  expect(['belajar', 'uang', 'nongkrong', 'bebas', 'malam', 'malam'].map((_, i) => blokAt([6, 12, 17, 20, 23, 3][i]).id)).toEqual(['belajar', 'uang', 'nongkrong', 'bebas', 'malam', 'malam']);
});
it('empat blok punya tugas dan blok malam tidak', () => { expect(BLOK.filter((b) => b.need)).toHaveLength(4); expect(blokAt(23.5).need).toBe(0); });
