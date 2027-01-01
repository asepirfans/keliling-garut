import { expect, test } from 'vitest';
import { nilai } from '../src/core/denyut.ts';
import { Nav } from '../src/city/nav.ts';

test('denyut yang tertinggal dibaca sebagai jatuh, kecuali sudah lama', () => {
  expect(nilai(null, 1e6)).toBe(0); expect(nilai({ t: 1e6, kali: 0 }, 1e6 + 20e3)).toBe(1); expect(nilai({ t: 1e6, kali: 1 }, 1e6 + 20e3)).toBe(2); expect(nilai({ t: 1e6, kali: 1 }, 1e6 + 3600e3)).toBe(0);
});
test('pencarian jalur dengan catatan hemat tetap ketemu dan tidak menembus bangunan', () => {
  const kotak = (x: number, z: number, h: number) => ({ id: 'a', ring: [x - h, z - h, x + h, z - h, x + h, z + h, x - h, z + h], area: 4 * h * h }) as never;
  const jalan = { pts: [-90, 0, 90, 0], width: 6, foot: false } as never, n = new Nav({ roads: [jalan], buildings: [kotak(0, 14, 8), kotak(20, 20, 9), kotak(-20, 22, 9)] }, { within: () => undefined } as never, 95);
  for (const limit of [14000, 400000]) for (let k = 0; k < 6; k++) { const p = n.path(-40 + k, 3.9, 45, -3.9 - k * 0.2, limit); expect(p.length).toBeGreaterThan(1); expect(Math.hypot(p[p.length - 1].x - 45, p[p.length - 1].z + 3.9)).toBeLessThan(2); for (let i = 1; i < p.length; i++) for (let t = 0; t <= 1; t += 0.05) expect(n.blocked(p[i - 1].x + (p[i].x - p[i - 1].x) * t, p[i - 1].z + (p[i].z - p[i - 1].z) * t)).toBe(false); }
});
