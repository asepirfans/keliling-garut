import { describe, expect, it } from 'vitest';
import { ORIGIN, bearing, toGeo, toLocal } from '../shared/geo.ts';
import { insideRing, joinRings, parseOsm, type OsmElement, type Point } from '../tools/osm.ts';
import { DistanceMask } from '../tools/raster.ts';
import { buildingHeight, buildingType, roadWidth } from '../tools/rules.ts';

/** Jarak haversine sebagai pembanding independen untuk proyeksi. */
function haversine(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

describe('proyeksi', () => {
  it('titik nol, arah sumbu, dan bolak-balik', () => {
    expect(toLocal(ORIGIN.lat, ORIGIN.lon).x).toBeCloseTo(0);
    expect(toLocal(ORIGIN.lat + 0.001, ORIGIN.lon).z).toBeLessThan(0);
    expect(toLocal(ORIGIN.lat, ORIGIN.lon + 0.001).x).toBeGreaterThan(0);
    const g = toGeo(321, -456), p = toLocal(g.lat, g.lon);
    expect(p.x).toBeCloseTo(321, 6);
    expect(p.z).toBeCloseTo(-456, 6);
  });
  it('1 unit = 1 meter (selisih < 0,7% terhadap bola)', () => {
    for (const [lat, lon] of [[-7.2, 107.9], [-7.216139, 107.95], [-7.32, 107.72]]) {
      const p = toLocal(lat, lon);
      expect(Math.hypot(p.x, p.z) / haversine(ORIGIN, { lat, lon })).toBeCloseTo(1, 1.8);
    }
  });
  it('azimut kompas', () => {
    expect(bearing(0, -1)).toBeCloseTo(0);
    expect(bearing(1, 0)).toBeCloseTo(90);
    expect(bearing(-1, 0)).toBeCloseTo(270);
  });
});

describe('OSM', () => {
  it('menyambung cincin dari potongan dengan arah acak', () => {
    const rings = joinRings([[1, 2, 3], [5, 4, 3], [5, 1]])!;
    expect(rings).toHaveLength(1);
    expect([...rings[0]].sort()).toEqual([1, 2, 3, 4, 5]);
    expect(joinRings([[1, 2, 3]])).toBeNull();
  });
  it('multipolygon mempertahankan halaman dalam dan melaporkan relasi rusak', () => {
    const at = (id: number, x: number, z: number): OsmElement => ({ type: 'node', id, ...toGeo(x, z) });
    const g = parseOsm([
      at(1, 0, 0), at(2, 20, 0), at(3, 20, 20), at(4, 0, 20), at(5, 5, 5), at(6, 10, 5), at(7, 10, 10),
      { type: 'way', id: 10, nodes: [1, 2, 3, 4, 1] }, { type: 'way', id: 11, nodes: [5, 6, 7, 5] },
      { type: 'relation', id: 20, tags: { type: 'multipolygon', building: 'yes' }, members: [{ type: 'way', ref: 10, role: 'outer' }, { type: 'way', ref: 11, role: 'inner' }] },
      { type: 'relation', id: 21, tags: { type: 'multipolygon', building: 'yes' }, members: [{ type: 'way', ref: 99, role: 'outer' }] },
    ]);
    expect(g.areas).toHaveLength(1);
    expect(g.areas[0].holes).toHaveLength(1);
    expect(g.incomplete).toEqual(['relation/21']);
  });
  it('perkiraan selalu ditandai, tag selalu menang', () => {
    expect(buildingHeight({ height: '12 m' }, 'yes', 100, false)).toMatchObject({ h: 12, hSource: 'height' });
    expect(buildingHeight({ 'building:levels': '3' }, 'yes', 100, false)).toMatchObject({ levels: 3, hSource: 'levels' });
    for (const type of ['yes', 'house', 'hotel']) {
      const e = buildingHeight({}, type, 100, false);
      expect(e.hSource).toBe('estimate');
      expect(e.levels).toBeGreaterThanOrEqual(1);
      expect(e.levels).toBeLessThanOrEqual(3);
    }
    expect(buildingType({ building: 'yes', amenity: 'place_of_worship', religion: 'muslim' })).toBe('mosque');
    expect(roadWidth({ width: '6' }, 'residential')).toEqual({ width: 6, widthSource: 'width' });
    expect(roadWidth({}, 'residential')?.widthSource).toBe('estimate');
  });
});

it('masker jarak: di dalam jalan > 128, di luar < 128', () => {
  const m = new DistanceMask(64, 32, 8);
  m.line([[-20, 0], [20, 0]], 3);
  const at = (x: number, z: number) => m.byte(Math.floor(z + 32) * 64 + Math.floor(x + 32));
  expect(at(0, 0)).toBeGreaterThan(128);
  expect(at(0, 6)).toBeLessThan(128);
  expect(at(0, 25)).toBeLessThanOrEqual(1);
  const square: Point[] = [[0, 0], [4, 0], [4, 4], [0, 4]];
  expect(insideRing([2, 2], square)).toBe(true);
  expect(insideRing([5, 2], square)).toBe(false);
});
