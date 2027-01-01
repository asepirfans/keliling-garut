import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const src = readFileSync(new URL('../src/game/fight.ts', import.meta.url), 'utf8');
it('anak-anak dan orang tua tidak pernah bisa kena pukul', () => {
  // Dua penjaga: sebelum mengayun, dan saat memilih siapa yang kena.
  expect(src).toMatch(/near\.info\.child \|\| near\.info\.old\)[^\n]*this\.spare\(near\); return;/);
  expect(src).toMatch(/!q\.info\.child && !q\.info\.old\) \{ best = q;/);
});
