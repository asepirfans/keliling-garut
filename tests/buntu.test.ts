import { expect, test } from 'vitest';
import { jalanBuntu } from '../src/city/buntu.ts';
import { RoadGraph } from '../src/city/roads.ts';

const jalan = (...pts: number[]) => ({ id: 'x', kind: 'residential', pts, width: 6, foot: false, oneway: false, bridge: false }) as never;
test('gang buntu ditandai sampai dekat simpangnya, jalan tembus tidak', () => {
  // Lingkaran tembus 200 x 200 dengan satu gang buntu 60 m di sisi bawah.
  const g = new RoadGraph([jalan(0, 0, 100, 0, 200, 0, 200, 200, 0, 200, 0, 0), jalan(100, 0, 100, 30, 100, 60)], () => true), b = jalanBuntu(g.nodes);
  expect(b(100, 60)).toBe(true); expect(b(100, 32)).toBe(true); expect(b(100, 0)).toBe(false); expect(b(40, 0)).toBe(false); expect(b(200, 100)).toBe(false);
});
