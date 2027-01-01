import { toLocal } from '../shared/geo.ts';

export type Tags = Record<string, string>;
interface OsmNode { type: 'node'; id: number; lat: number; lon: number; tags?: Tags; timestamp?: string }
interface OsmWay { type: 'way'; id: number; nodes: number[]; tags?: Tags; timestamp?: string }
interface OsmRelation {
  type: 'relation'; id: number; tags?: Tags; timestamp?: string;
  members: { type: string; ref: number; role: string }[];
}
export type OsmElement = OsmNode | OsmWay | OsmRelation;

export type Point = [number, number];
export interface Area { id: string; tags: Tags; outer: Point[]; holes: Point[][] }
export interface Line { id: string; tags: Tags; pts: Point[] }
export interface Spot { id: string; tags: Tags; at: Point }
export interface OsmGeometry { areas: Area[]; lines: Line[]; spots: Spot[]; incomplete: string[]; newest: string }

/** Sambung potongan way menjadi cincin tertutup. null kalau tidak bisa ditutup. */
export function joinRings(parts: number[][]): number[][] | null {
  const pool = parts.map((p) => [...p]);
  const rings: number[][] = [];
  while (pool.length) {
    const ring = pool.pop()!;
    while (ring[0] !== ring[ring.length - 1]) {
      const end = ring[ring.length - 1];
      const i = pool.findIndex((p) => p[0] === end || p[p.length - 1] === end);
      if (i < 0) return null;
      const [next] = pool.splice(i, 1);
      if (next[0] !== end) next.reverse();
      ring.push(...next.slice(1));
    }
    if (ring.length >= 4) rings.push(ring.slice(0, -1));
  }
  return rings;
}

export function insideRing([x, z]: Point, ring: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export function signedArea(ring: Point[]): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  return a / 2;
}

const AREA_KEYS = ['building', 'building:part', 'landuse', 'leisure', 'amenity', 'natural', 'place', 'shop', 'tourism', 'office', 'area:highway'];

export function parseOsm(elements: OsmElement[]): OsmGeometry {
  const points = new Map<number, Point>();
  const ways = new Map<number, OsmWay>();
  const out: OsmGeometry = { areas: [], lines: [], spots: [], incomplete: [], newest: '' };
  for (const e of elements) {
    if (e.timestamp && e.timestamp > out.newest) out.newest = e.timestamp;
    if (e.type === 'node') {
      const p = toLocal(e.lat, e.lon);
      points.set(e.id, [p.x, p.z]);
      if (e.tags) out.spots.push({ id: `node/${e.id}`, tags: e.tags, at: [p.x, p.z] });
    } else if (e.type === 'way') ways.set(e.id, e);
  }
  const resolve = (ids: number[]): Point[] | null => {
    const pts = ids.map((id) => points.get(id));
    return pts.every((p) => p !== undefined) ? (pts as Point[]) : null;
  };
  for (const way of ways.values()) {
    if (!way.tags) continue;
    const id = `way/${way.id}`, tags = way.tags;
    const pts = resolve(way.nodes);
    if (!pts) { out.incomplete.push(id); continue; }
    const closed = way.nodes.length > 3 && way.nodes[0] === way.nodes[way.nodes.length - 1];
    const linear = (tags.highway || tags.railway || tags.waterway || tags.barrier) && tags.area !== 'yes';
    if (closed && !linear && (tags.area === 'yes' || AREA_KEYS.some((k) => tags[k]))) {
      out.areas.push({ id, tags, outer: pts.slice(0, -1), holes: [] });
    } else out.lines.push({ id, tags, pts });
  }
  for (const e of elements) {
    if (e.type !== 'relation' || e.tags?.type !== 'multipolygon') continue;
    const id = `relation/${e.id}`;
    const members = e.members.filter((m) => m.type === 'way');
    const parts = (inner: boolean) => members.filter((m) => (m.role === 'inner') === inner).map((m) => ways.get(m.ref)?.nodes);
    const outerParts = parts(false), innerParts = parts(true);
    if ([...outerParts, ...innerParts].some((p) => !p)) { out.incomplete.push(id); continue; }
    const outers = joinRings(outerParts as number[][])?.map(resolve);
    const inners = joinRings(innerParts as number[][])?.map(resolve);
    if (!outers || !inners || [...outers, ...inners].some((r) => !r)) { out.incomplete.push(id); continue; }
    for (const outer of outers as Point[][]) {
      out.areas.push({ id, tags: e.tags, outer, holes: (inners as Point[][]).filter((h) => insideRing(h[0], outer)) });
    }
  }
  return out;
}
