/** Peta luar kota dalam bentuk padat: 37 ribu bangunan sekitar 1,5 MB, bukan 13 MB JSON. */
import { Petak } from './petak.ts';
import type { Building, Decor, DecorKind, Filler, MapData, Road } from './map-types.ts';

export type Outside = Pick<MapData, 'chunks' | 'roads' | 'decor' | 'wires' | 'dashes' | 'places'> & NonNullable<MapData['luar']>;
interface Head { types: string[]; kinds: string[]; names: string[]; labels: [number, string][]; rest: Omit<Outside, 'chunks' | 'roads' | 'decor' | 'wires' | 'dashes'>; parts: Record<string, [at: number, bytes: number]>; decor: [DecorKind, number][]; count: number; roads: number }
const STOREY = 3.2, SRC = ['height', 'levels', 'estimate'] as const, WALL = 'bsf';

/** Geser z rumah isian supaya muat di 16 bit (desimeter). */
const FILL_Z = 4000;
/** Tapak rumah isian: titik 0-1 = muka. Searah positif, sama dengan bangunan lain. */
export function footprint({ x, z, rot, w, d }: Pick<Filler, 'x' | 'z' | 'rot' | 'w' | 'd'>): number[] {
  const c = Math.cos(rot), s = Math.sin(rot), p = (u: number, v: number) => [x + u * c + v * s, z - u * s + v * c].map((q) => Math.round(q * 100) / 100);
  return [...p(w / 2, d / 2), ...p(-w / 2, d / 2), ...p(-w / 2, -d / 2), ...p(w / 2, -d / 2)];
}

export function pack(o: Outside, key: (x: number, z: number) => string): Uint8Array {
  const types: string[] = [], kinds: string[] = [], names: string[] = [''], at = (l: string[], v: string) => { let i = l.indexOf(v); if (i < 0) i = l.push(v) - 1; return i; };
  const labels: Head['labels'] = [], b8: number[] = [], b32: number[] = [], b16: number[] = [], r32: number[] = [], r16: number[] = [], all = Object.values(o.chunks).flatMap((c) => c.buildings);
  all.forEach((b, i) => {
    const n = b.ring.length / 2, [kind, id] = b.id.split('/');
    if (b.name) labels.push([i, b.name]);
    b8.push(at(types, b.type), Math.min(b.levels, 255), (b.roof === 'hip' ? 1 : 0) | (b.shop ? 2 : 0) | (kind === 'relation' ? 4 : 0) | (SRC.indexOf(b.hSource) << 3), n);
    b32.push(Number(id), Math.round(b.ring[0] * 100), Math.round(b.ring[1] * 100));
    b16.push(Math.round(b.h * 100));
    let x = Math.round(b.ring[0] * 100), z = Math.round(b.ring[1] * 100);
    for (let k = 2; k < b.ring.length; k += 2) { const u = Math.round(b.ring[k] * 100), v = Math.round(b.ring[k + 1] * 100); if (Math.abs(u - x) > 32000 || Math.abs(v - z) > 32000) throw new Error(`${b.id}: sisi terlalu panjang`); b16.push(u - x, v - z); x = u; z = v; }
    for (let k = 0; k < n; k += 8) { let w = 0; for (let j = 0; j < 8 && k + j < n; j++) w |= WALL.indexOf(b.walls[k + j]) << (j * 2); b16.push(w > 32767 ? w - 65536 : w); }
  });
  for (const r of o.roads) {
    const [, id] = r.id.split('/'), part = Number(r.id.split('/')[2] ?? 0);
    r32.push(Number(id), Math.round(r.pts[0] * 100), Math.round(r.pts[1] * 100));
    r16.push(part, at(kinds, r.kind), at(names, r.name ?? ''), Math.round(r.width * 100), (r.oneway ? 1 : 0) | (r.foot ? 2 : 0) | (r.bridge ? 4 : 0), r.pts.length / 2);
    let x = Math.round(r.pts[0] * 100), z = Math.round(r.pts[1] * 100);
    for (let k = 2; k < r.pts.length; k += 2) { const u = Math.round(r.pts[k] * 100), v = Math.round(r.pts[k + 1] * 100); if (Math.abs(u - x) > 32000 || Math.abs(v - z) > 32000) throw new Error(`${r.id}: ruas terlalu panjang`); r16.push(u - x, v - z); x = u; z = v; }
  }
  const spots: number[] = [], turns: number[] = [], decor: Head['decor'] = [];
  for (const k of Object.keys(o.decor) as DecorKind[]) { const d = o.decor[k]; decor.push([k, d.length / 3]); for (let i = 0; i < d.length; i += 3) { spots.push(Math.round(d[i] * 100), Math.round(d[i + 1] * 100)); turns.push(Math.round(Math.atan2(Math.sin(d[i + 2]), Math.cos(d[i + 2])) * 10000)); } }
  const dash: number[] = [], dashTurn: number[] = [];
  for (let i = 0; i < o.dashes.length; i += 3) { dash.push(Math.round(o.dashes[i] * 100), Math.round(o.dashes[i + 1] * 100)); dashTurn.push(Math.round(Math.atan2(Math.sin(o.dashes[i + 2]), Math.cos(o.dashes[i + 2])) * 10000)); }
  const fill: number[] = [];
  for (const f of o.isi ?? []) fill.push(Math.round(f.x * 10), Math.round(f.z * 10) + FILL_Z, Math.round(Math.atan2(Math.sin(f.rot), Math.cos(f.rot)) * 10000), Math.round(f.w * 10) * 256 + Math.round(f.d * 10) - 32768, f.levels | (f.shop ? 8 : 0));
  const parts: [string, ArrayBufferView][] = [['isi', new Int16Array(fill)], ['b32', new Uint32Array(b32.map((v) => v >>> 0))], ['r32', new Uint32Array(r32.map((v) => v >>> 0))], ['spots', new Int32Array(spots)], ['wires', new Int32Array(o.wires.map((v) => Math.round(v * 100)))], ['dash', new Int32Array(dash)], ['b16', new Int16Array(b16)], ['r16', new Int16Array(r16)], ['turns', new Int16Array(turns)], ['dashTurn', new Int16Array(dashTurn)], ['b8', new Uint8Array(b8)]];
  const { chunks: _c, roads: _r, decor: _d, wires: _w, dashes: _s, isi: _i, ...rest } = o;
  void key;
  const head: Head = { types, kinds, names, labels, rest, parts: {}, decor, count: all.length, roads: o.roads.length };
  let pos = 0;
  for (const [k, a] of parts) { head.parts[k] = [pos, a.byteLength]; pos += (a.byteLength + 3) & ~3; }
  const text = new TextEncoder().encode(JSON.stringify(head)), start = (4 + text.length + 3) & ~3, out = new Uint8Array(start + pos);
  new DataView(out.buffer).setUint32(0, text.length, true);
  out.set(text, 4);
  for (const [k, a] of parts) out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), start + head.parts[k][0]);
  return out;
}

export function unpack(buffer: ArrayBuffer, key: (x: number, z: number) => string): Outside {
  const size = new DataView(buffer).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))) as Head, start = (4 + size + 3) & ~3;
  const u32 = (k: string) => new Uint32Array(buffer, start + h.parts[k][0], h.parts[k][1] / 4), i32 = (k: string) => new Int32Array(buffer, start + h.parts[k][0], h.parts[k][1] / 4), i16 = (k: string) => new Int16Array(buffer, start + h.parts[k][0], h.parts[k][1] / 2);
  const b8 = new Uint8Array(buffer, start + h.parts.b8[0], h.parts.b8[1]), b32 = u32('b32'), b16 = i16('b16'), chunks: MapData['chunks'] = {}, label = new Map(h.labels), awal = new Uint32Array(h.count), isi = new Map<string, number[]>();
  const taruh = (k: string, i: number): void => { const l = isi.get(k); if (l) l.push(i); else isi.set(k, [i]); };
  // Lewat pertama: hanya letak data tiap bangunan dan petaknya. Objeknya baru dibuat saat petaknya didatangi.
  for (let i = 0, p = 0; i < h.count; i++) {
    awal[i] = p; const n = b8[i * 4 + 3], x0 = b32[i * 3 + 1] | 0, z0 = b32[i * 3 + 2] | 0; let x = 0, z = 0, area = 0, cx = 0, cz = 0, ux = 0, uz = 0; p++;
    for (let k = 1; k <= n; k++) { if (k < n) { x += b16[p++]; z += b16[p++]; } else { x = 0; z = 0; } const c = (ux * z - x * uz) / 1e4; area += c / 2; cx += ((ux + x) / 100) * c; cz += ((uz + z) / 100) * c; ux = x; uz = z; }
    p += Math.ceil(n / 8); taruh(key(x0 / 100 + cx / (area * 6 || 1), z0 / 100 + cz / (area * 6 || 1)), i);
  }
  const fill = h.parts.isi ? i16('isi') : new Int16Array(0);
  for (let i = 0; i < fill.length; i += 5) taruh(key(fill[i] / 10, (fill[i + 1] - FILL_Z) / 10), -1 - i / 5);
  const rumah = (n: number): Building => {
    const i = n * 5, f = { x: fill[i] / 10, z: (fill[i + 1] - FILL_Z) / 10, rot: fill[i + 2] / 10000, w: ((fill[i + 3] + 32768) >> 8) / 10, d: ((fill[i + 3] + 32768) & 255) / 10 }, levels = fill[i + 4] & 7;
    const b: Building = { id: `isi/${3000000 + n}`, type: 'house', h: levels * STOREY, levels, hSource: 'estimate', roof: n % 5 < 3 ? 'hip' : 'flat', area: Math.round(f.w * f.d), ring: footprint(f), walls: ['fbsb', 'fssb', 'fbss'][n % 3] };
    if (fill[i + 4] & 8) b.shop = true;
    return b;
  };
  const bangun = (i: number): Building => {
    if (i < 0) return rumah(-1 - i);
    let p = awal[i]; const n = b8[i * 4 + 3], f = b8[i * 4 + 2], tall = b16[p++] / 100, ring: number[] = [];
    let x = b32[i * 3 + 1] | 0, z = b32[i * 3 + 2] | 0, area = 0;
    ring.push(x / 100, z / 100);
    for (let k = 1; k < n; k++) { x += b16[p++]; z += b16[p++]; ring.push(x / 100, z / 100); }
    let walls = '';
    for (let k = 0; k < n; k += 8) { const w = b16[p++]; for (let j = 0; j < 8 && k + j < n; j++) walls += WALL[(w >> (j * 2)) & 3]; }
    for (let k = 0, j = n - 1; k < n; j = k++) { const ax = ring[j * 2] - ring[0], az = ring[j * 2 + 1] - ring[1], bx = ring[k * 2] - ring[0], bz = ring[k * 2 + 1] - ring[1]; area += (ax * bz - bx * az) / 2; }
    const b: Building = { id: `${f & 4 ? 'relation' : 'way'}/${b32[i * 3]}`, type: h.types[b8[i * 4]], h: tall, levels: b8[i * 4 + 1] || Math.round(tall / STOREY), hSource: SRC[(f >> 3) & 3], roof: f & 1 ? 'hip' : 'flat', area: Math.round(Math.abs(area)), ring, walls };
    if (f & 2) b.shop = true;
    if (label.has(i)) b.name = label.get(i);
    return b;
  };
  for (const [k, l] of isi) chunks[k] = new Petak(l, bangun);
  const r32 = u32('r32'), r16 = i16('r16'), roads: Road[] = [];
  for (let i = 0, p = 0; i < h.roads; i++) {
    const [part, kind, name, width, f, n] = r16.subarray(p, p + 6), pts = new Array<number>(n * 2);
    p += 6;
    let x = r32[i * 3 + 1] | 0, z = r32[i * 3 + 2] | 0;
    pts[0] = x / 100; pts[1] = z / 100;
    for (let k = 1; k < n; k++) { x += r16[p++]; z += r16[p++]; pts[k * 2] = x / 100; pts[k * 2 + 1] = z / 100; }
    roads.push({ id: `way/${r32[i * 3]}${part ? `/${part}` : ''}`, kind: h.kinds[kind], ...(name ? { name: h.names[name] } : {}), width: width / 100, widthSource: 'estimate', foot: !!(f & 2), oneway: !!(f & 1), ...(f & 4 ? { bridge: true } : {}), pts });
  }
  const spots = i32('spots'), turns = i16('turns'), decor = {} as Decor;
  let q = 0;
  for (const [k, n] of h.decor) { const d = new Array<number>(n * 3); for (let i = 0; i < n; i++, q++) { d[i * 3] = spots[q * 2] / 100; d[i * 3 + 1] = spots[q * 2 + 1] / 100; d[i * 3 + 2] = turns[q] / 10000; } decor[k] = d; }
  const dash = i32('dash'), dashTurn = i16('dashTurn'), dashes: number[] = [];
  for (let i = 0; i < dashTurn.length; i++) dashes.push(dash[i * 2] / 100, dash[i * 2 + 1] / 100, dashTurn[i] / 10000);
  return { ...h.rest, chunks, roads, decor, wires: Array.from(i32('wires'), (v) => v / 100), dashes };
}
