import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { SONGS } from '../src/core/music.ts';
import { awake, DROP, HEAVY, ILL, rested, YAWN } from '../src/game/kantuk.ts';

test('bangun jam 5: menguap malam, ambruk menjelang subuh, dan tidur penuh menyegarkan', () => {
  const s = { melek: 0, sakit: 0 };
  for (let h = 5; h < 20; h += 0.25) awake(s, 0.25, 0);
  expect(s.melek).toBeLessThan(YAWN);
  for (let h = 20; h < 24; h += 0.25) awake(s, 0.25, 0);
  expect(s.melek).toBeGreaterThan(HEAVY);
  expect(s.melek).toBeLessThan(DROP);
  for (let h = 0; h < 3.5; h += 0.25) awake(s, 0.25, 0);
  expect(s.melek).toBeGreaterThanOrEqual(DROP);
  rested(s, 7, true);
  expect(s.melek).toBe(0);
});

test('dua hari pertama di Garut tidak jatuh sakit dan tidak ambruk', () => {
  const s = { melek: 2, sakit: 0.9, hari: 1 }; awake(s, 23, 1); expect(s.sakit).toBe(0); expect(s.melek).toBeLessThan(DROP);
});
test('tidur di jalan bikin sakit, kasur menyembuhkan pelan-pelan', () => {
  const s = { melek: DROP, sakit: 0.1 };
  rested(s, 6, false);
  expect(s.sakit).toBeGreaterThan(ILL);
  rested(s, 8, true);
  expect(s.sakit).toBeLessThan(ILL);
  const dry = { melek: 3, sakit: 0 }, soaked = { melek: 3, sakit: 0 };
  awake(dry, 5, 0); awake(soaked, 5, 0.8);
  expect(dry.sakit).toBe(0);
  expect(soaked.sakit).toBeGreaterThan(0.1);
  const kuat = { melek: 3, sakit: 0 }; awake(kuat, 5, 0.8, true); expect(kuat.sakit).toBeLessThan(soaked.sakit * 0.4);
});

test('semua lagu ada berkasnya, dan layar muat tanpa kalimat', () => {
  for (const s of Object.keys(SONGS)) expect(existsSync(`public/audio/${s}.mp3`), s).toBe(true);
  const html = readFileSync('index.html', 'utf8'), at = html.indexOf('<div id="loading"'), part = html.slice(at, html.indexOf('<script type="module"', at));
  expect(part.replace(/<[^>]*>/g, '').trim()).toBe('');
  expect(existsSync('public/foto/muat.webp')).toBe(true);
});
