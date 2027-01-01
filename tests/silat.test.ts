import { expect, it } from 'vitest';
import { DAERAH } from '../src/game/daerah.ts';
import { JURUS, cocok } from '../src/game/fight.ts';
import { KUBU, sikap } from '../src/game/jawara.ts';
import { PELAJARAN, nilai, terbuka } from '../src/game/silat.ts';

it('jurus hanya keluar kalau sudah dipelajari', () => {
  expect(cocok('JJJ', () => false)).toBeNull();
  expect(cocok('KJJK', () => true)?.id).toBe('sapuan');
  expect(cocok('JKKJ', () => true)?.id).toBe('bareng');
  for (const j of JURUS) expect(PELAJARAN.some((p) => p.id === j.id), j.id).toBe(true);
});
it('pelajaran terbuka seiring cap daerah', () => {
  expect(terbuka(0)).toBe(1); expect(terbuka(3)).toBe(4); expect(terbuka(5)).toBe(PELAJARAN.length);
  for (const p of PELAJARAN) { expect(p.pola).toHaveLength(4); for (const w of p.pola) expect(w).toMatch(/^[TSK-]{4}$/); }
  expect([nilai(0.05), nilai(-0.18), nilai(0.3)]).toEqual([1, 0.6, 0]);
});
it('tiap daerah punya satu kubu, dan jagoannya bukan anak atau orang tua', async () => {
  const { PEOPLE } = await import('../src/city/crowd.ts');
  expect(KUBU.map((k) => k.id).sort()).toEqual(DAERAH.map((d) => d.id).sort());
  for (const k of KUBU) { const p = PEOPLE.find((q) => q.model === k.model)!; expect(p, k.model).toBeDefined(); expect(p.child || p.old, k.nama).toBeFalsy(); }
  expect([sikap(0), sikap(25), sikap(50), sikap(80)]).toEqual(['Orang asing', 'Mulai dikenal', 'Dihormati', 'Jawara di sini']);
});
