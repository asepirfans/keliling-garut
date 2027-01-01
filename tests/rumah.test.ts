import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { PEOPLE } from '../src/city/crowd.ts';
import { SONGS } from '../src/core/music.ts';
import { textOf, Voice } from '../src/core/voice.ts';
import { DISHES } from '../src/game/food.ts';
import { CHAT, DODGE, RAIN, direction, greeting } from '../src/game/lines.ts';
import { OUTFITS, slumber } from '../src/game/outfit.ts';
import { fresh } from '../src/game/state.ts';

test('semua warga bisa menyapa dan semua kalimat umum ada teksnya', () => {
  const lines = [...CHAT, ...DODGE, ...RAIN, ...[7, 13, 17, 21].map(greeting), direction(0, -50, 'a', 'b'), direction(50, 0, 'a', 'b'), direction(0, 50, 'a', 'b'), direction(-50, 0, 'a', 'b')];
  for (const p of PEOPLE) for (const [, text, key] of lines) { expect(textOf(p.model, key!), `${p.model} ${key}`).not.toBe(''); expect(text).not.toBe(''); }
  for (let i = 0; i < 12; i++) expect(textOf('asep', `m${i}`)).not.toBe('');
  for (const d of DISHES) expect(textOf('emak', `dagang.${d.id}`)).not.toBe('');
});

test('bicara tanpa sulih suara: lamanya mengikuti panjang kalimat dan tidak mengunduh apa pun', async () => {
  const v = new Voice(); let mouth = 0;
  const s = await v.say('asep', 'm0', null, (q) => { mouth = q; });
  expect(s).toBeGreaterThan(1.2); expect(mouth).toBe(s); expect(v.speaking).toBe(true);
  v.stop(); expect(v.speaking).toBe(false);
  expect(await v.say('asep', 'tidak-ada')).toBe(0);
  expect(existsSync('public/audio/suara')).toBe(false);
});

test('semua lagu dan baju ada berkasnya', () => {
  for (const s of Object.keys(SONGS)) expect(existsSync(`public/audio/${s}.mp3`), s).toBe(true);
  for (const o of OUTFITS) expect(existsSync(`public/models/warga/${o.id === 'asep' ? 'asep' : `asep_${o.id}`}.glb`), o.id).toBe(true);
  expect(fresh().lemari.every((id) => OUTFITS.some((o) => o.id === id && !o.price))).toBe(true);
});

test('perabot yang dipasang di ruangan ada modelnya', () => {
  const used = new Set([...readFileSync('src/game/rooms.ts', 'utf8').matchAll(/r\.put\('(\w+)'/g)].map((m) => m[1]));
  expect(used.size).toBeGreaterThan(30);
  for (const n of used) expect(existsSync(`public/models/perabot/${n}.glb`), n).toBe(true);
});

test('tidur memulihkan energi, mengosongkan perut, dan mengganti hari hanya kalau lewat tengah malam', () => {
  const a = { ...fresh(), energi: 0.2, lapar: 0.8 }, h = slumber(a, 21, 5);
  expect(h).toBe(8); expect(a.hari).toBe(2); expect(a.energi).toBe(1); expect(a.lapar).toBeLessThan(0.8);
  const b = fresh(); b.energi = 0.3; slumber(b, 13, 15);
  expect(b.hari).toBe(1); expect(b.energi).toBeGreaterThan(0.5); expect(b.energi).toBeLessThan(0.7);
});
