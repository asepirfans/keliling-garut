import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { by, PEOPLE } from '../src/city/crowd.ts';
import { spokenOf, textOf } from '../src/core/voice.ts';
import { FRIENDS, GUESTS, MISSIONS } from '../src/game/cerita.ts';
import { judge, RIVAL, total } from '../src/game/kriya.ts';
import { PARENT, ROOMS, SIZE, type RoomId } from '../src/game/rooms.ts';
import { fresh, renew } from '../src/game/state.ts';
import { compute } from '../src/ui/hp.ts';
import { strokes } from '../src/world/letters.ts';
import { MALL, inYard, mallAt } from '../src/world/mall.ts';

test('dua belas misi punya tujuan, langkah, dan hadiah, serta kalimat pembukanya', () => {
  expect(MISSIONS).toHaveLength(12);
  MISSIONS.forEach((m, i) => {
    expect(m.goal.length, m.title).toBeGreaterThan(20);
    expect(m.steps.length).toBeGreaterThan(0);
    expect(m.money + m.rep).toBeGreaterThan(0);
    expect(textOf('asep', `m${i}`), m.title).not.toBe('');
    // Tiap langkah bisa selesai: lewat tombol di penanda, syarat, atau adegan saat masuk.
    for (const s of m.steps) expect(!!s.act || !!s.done || !!s.enter, m.title).toBe(true);
    for (const s of m.steps) if (s.act) expect(!!s.spot, m.title).toBe(true);
  });
});

test('semua kalimat yang dipanggil cerita ada naskahnya', () => {
  const calls = [...readFileSync('src/game/cerita.ts', 'utf8').matchAll(/say\('(\w+)', '([\w.]+)'\)/g)].map((m) => [m[1], m[2]]);
  expect(calls.length).toBeGreaterThan(70);
  for (const [who, key] of [...calls, ...GUESTS.map(([m]) => [m, 'm12']), ['maman', 'm0.1'], ['maman', 'm0.2'], ...FRIENDS.flatMap((f) => [[f.model, 'k'], ['iwan', f.lie]]), ['iwan', 'm9'], ['iwan', 'm9.pitak'], ['yayan', 'm8.dedi'], ['yayan', 'm8.rizki'], ['euis', 'm2.ok3'], ['euis', 'm2.ok1'], ['pardi', 'm7.bener'], ...['cecep', 'pns', 'iwan'].flatMap((m) => [[m, 'm6'], [m, 'm6.ok']]), ['cecep', 'm6.salah'], ['pns', 'm6.salah'], ['iwan', 'm6.pitak'], ['asep', 'tamat.1'], ['asep', 'tamat.2'], ['asep', 'tamat.3']]) {
    expect(spokenOf(who, key), `${who} ${key}`).not.toBe('');
    if (who !== 'asep') expect(by(who), who).toBeGreaterThanOrEqual(0);
  }
});

test('setiap orang punya badan, tekstur tajam, dan foto kontak seperlunya', () => {
  for (const p of [...PEOPLE.map((q) => q.model), 'asep']) for (const f of [`${p}.glb`, `${p}.ktx2`, `${p}_n.ktx2`]) expect(existsSync(`public/models/warga/${f}`), f).toBe(true);
  for (const m of Object.keys(fresh().hp.chat)) expect(existsSync(`public/foto/${m}.webp`), m).toBe(true);
});

test('ruangan mal terhubung, dan halamannya bisa dicapai', () => {
  for (const id of Object.keys(ROOMS) as RoomId[]) expect(SIZE[id], id).toHaveLength(3);
  for (const up of Object.values(PARENT)) expect(up).toBe('ciplaz');
  const door = mallAt(0, 6.6);
  expect(inYard(door.x, door.z)).toBe(true);
  expect(inYard(MALL.x, MALL.z - 5)).toBe(false);
  for (const t of ['CIPLAZ', 'RAMAYANA', 'ROBINSON', 'XXI', 'PLAY ZONE', '50%']) expect(strokes(t).lines.length, t).toBeGreaterThan(t.replace(' ', '').length - 1);
});

test('kalkulator HP menghitung dengan urutan yang benar', () => {
  expect(compute('2+3×4')).toBe('14');
  expect(compute('(2+3)×4')).toBe('20');
  expect(compute('7,5÷3')).toBe('2,5');
  expect(compute('−5+2')).toBe('−3');
  expect(compute('5÷0')).toBe('Tidak bisa dihitung');
  expect(compute('2+')).toBe('Tidak bisa dihitung');
});

test('lima kuitansi, masing-masing diberikan sekali, dan jumlahnya sama dengan yang ditagih', () => {
  const src = readFileSync('src/game/cerita.ts', 'utf8');
  expect(FRIENDS).toHaveLength(5);
  for (let i = 1; i <= 5; i++) expect(src.split(`c.receipt(${i},`), `kuitansi ${i}`).toHaveLength(2);
  expect(new Set(FRIENDS.map((f) => f.clue)).size).toBe(5);
  for (const f of FRIENDS) expect(GUESTS.some(([m]) => m === f.model), f.name).toBe(true);
});

test('simpanan cerita lama mulai lagi dari stasiun, yang sudah tamat tetap tamat', () => {
  for (const c of [{ m: 5, s: 1, f: {} }, { m: 5, s: 1, f: { v: 2, k1: 1 } }, { m: 9, s: 2, f: { v: 3, k5: 1, 'film.0': 1 } }]) { const r = renew(c as never); expect(r).toMatchObject({ m: 0, s: 0, f: { v: 4 } }); expect(r.f['film.0']).toBeUndefined(); expect(r.f.k1).toBeUndefined(); }
  for (const c of [{ m: 13, s: 0, f: { akhir: 3 } }, { m: 11, s: 0, f: { v: 2 } }, { m: 12, s: 0, f: { v: 3, akhir: 2 } }]) expect(renew(c as never)).toMatchObject({ m: MISSIONS.length, f: { v: 4 } });
  // Simpanan versi sekarang tidak diutak-atik.
  expect(renew({ m: 6, s: 1, f: { v: 4, k1: 1, buku: 1 } })).toMatchObject({ m: 6, s: 1, f: { v: 4, k1: 1 } });
});

test('ketangkasan domba dimenangkan dengan tiga aba-aba yang pas', () => {
  expect(judge(5).every((q) => q.got <= q.max)).toBe(true);
  expect(judge(0).reduce((a, q) => a + q.max, 0)).toBe(100);
  expect(total(3)).toBeGreaterThan(RIVAL);
  expect(total(2)).toBeLessThanOrEqual(RIVAL);
});
