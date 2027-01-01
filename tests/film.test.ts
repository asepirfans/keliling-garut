import { expect, it } from 'vitest';
import { MODES, PANGKAT, TINGKAT } from '../src/game/aksi.ts';
import { MISSIONS } from '../src/game/cerita.ts';
import { FILM } from '../src/game/film.ts';
import { LAWAN, total } from '../src/game/kriya.ts';

it('tiap misi punya film pembuka yang dimulai di suatu tempat', () => {
  expect(FILM.length).toBe(MISSIONS.length);
  for (const f of FILM) { expect(f.length).toBeGreaterThanOrEqual(2); expect(f[0].at).toBeTypeOf('function'); expect(f.slice(0, -1).every((s) => s.teks)).toBe(true); expect(f.reduce((a, s) => a + s.t, 0)).toBeLessThan(16); }
});
it('tiap mode punya lima tingkat yang makin sulit', () => {
  expect(PANGKAT.length).toBe(5);
  for (const m of MODES) { const g = TINGKAT[m.id].map((q) => q.goal); expect(g.length).toBe(5); expect([...g].sort((a, b) => a - b)).toEqual(g); }
});
it('lawan domba makin kuat dan yang terakhir masih bisa dikalahkan', () => {
  const s = LAWAN.map((q) => q.score); expect([...s].sort((a, b) => a - b)).toEqual(s); expect(total(5)).toBeGreaterThan(s[4]);
});
