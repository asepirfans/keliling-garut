import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { FRIENDS } from '../src/game/cerita.ts';
import { DAERAH, ISI, daerahAt, isiBuku, kunci, PENUH } from '../src/game/daerah.ts';
import { renew } from '../src/game/state.ts';

it('tiap sahabat Bapa punya satu daerah, dan titik pusatnya masuk daerahnya sendiri', () => {
  expect(DAERAH.map((d) => d.friend).sort()).toEqual(FRIENDS.map((_, i) => i));
  for (const d of DAERAH) expect(daerahAt(d.x, d.z).id).toBe(d.id);
});
it('alun-alun cocok dengan peta', () => {
  const m = JSON.parse(readFileSync(new URL('../public/map/map.json', import.meta.url), 'utf8')) as { places: { id: string; x: number; z: number }[] };
  for (const id of ['alun']) { const p = m.places.find((q) => q.id === id)!, d = DAERAH.find((q) => q.id === id)!; expect(Math.hypot(p.x - d.x, p.z - d.z)).toBeLessThan(5); }
});
it('simpanan lama yang sudah tamat mendapat cap semua daerah', () => {
  const s = renew({ m: 12, s: 0, f: { v: 3 } });
  expect(['alun', 'kadungora', 'leles', 'tarogong', 'sukaregang'].every((id) => s.f[`cap.${id}`])).toBe(true); expect(renew({ m: 5, s: 0, f: { v: 3 } }).f['cap.alun']).toBeUndefined();
  expect(renew(s).f).toEqual(s.f);
});
it('buku penuh berisi 20', () => { const f: Record<string, number> = {}; for (const d of DAERAH) for (const i of ISI) f[kunci(i.id, d.id)] = 1; expect(isiBuku(f)).toBe(PENUH); });
