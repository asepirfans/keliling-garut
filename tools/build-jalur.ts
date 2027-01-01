/**
 * Jalur luar kota: jalan raya asli dari Garut Kota lewat Tarogong, Leuweung Tiis, dan Leles sampai Kadungora,
 * dengan jalan samping dan bangunan OSM di kiri kanannya. Keluaran: public/map/jalur.bin, digabung ke peta saat memuat.
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { footprint, pack } from '../shared/padat.ts';
import { chunkKey, type Building, type MapData, type Road } from '../shared/map-types.ts';
import { centroid, clean, isRect } from './bentuk.ts';
import { clearRoads } from './lega.ts';
import { fillVillages } from './kampung.ts';
import { insideRing, parseOsm, signedArea, type OsmElement, type Point } from './osm.ts';
import { segmentDistance } from './raster.ts';
import { place } from './place.ts';
import { FOOT_KINDS, buildingHeight, buildingType, roadWidth } from './rules.ts';

const root = new URL('../', import.meta.url).pathname, r2 = (v: number) => Math.round(v * 100) / 100, r1 = (v: number) => Math.round(v * 10) / 10;
const all = new Map<string, OsmElement>();
for (const dir of ['jalur', 'kota']) for (const f of readdirSync(`${root}data/raw/${dir}`)) for (const e of (JSON.parse(readFileSync(`${root}data/raw/${dir}/${f}`, 'utf8')) as { elements: OsmElement[] }).elements) all.set(`${e.type}${e.id}`, e);
const osm = parseOsm([...all.values()]), core = JSON.parse(readFileSync(`${root}public/map/map.json`, 'utf8')) as MapData;

// --- Rute utama: lintasan terpendek di jalan besar
const big = osm.lines.filter((l) => /^(trunk|primary|secondary|tertiary)(_link)?$/.test(l.tags.highway ?? ''));
const nodes = new Map<string, { p: Point; to: { k: string; d: number }[] }>(), key = (p: Point) => `${r1(p[0])},${r1(p[1])}`;
const node = (p: Point) => { const k = key(p); let n = nodes.get(k); if (!n) nodes.set(k, n = { p, to: [] }); return n; };
for (const l of big) for (let i = 1; i < l.pts.length; i++) {
  const a = l.pts[i - 1], b = l.pts[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]) * (/Otto|Cimanuk|Cipanas/.test(l.tags.name ?? '') || l.tags.highway === 'primary' ? 1 : 1.6), one = l.tags.oneway === 'yes';
  node(a).to.push({ k: key(b), d }); if (!one) node(b).to.push({ k: key(a), d }); else node(b).to.push({ k: key(a), d: d * 3 });
}
const nearest = (q: Point) => [...nodes].sort(([, a], [, b]) => Math.hypot(a.p[0] - q[0], a.p[1] - q[1]) - Math.hypot(b.p[0] - q[0], b.p[1] - q[1]))[0][0];
const coreEnds = core.roads.filter((r) => /primary|secondary/.test(r.kind)).flatMap((r) => r.pts.flatMap((_, i): Point[] => (i % 2 ? [] : [[r.pts[i], r.pts[i + 1]]]))).filter((p) => Math.hypot(...p) < 470);
const start = nearest(coreEnds.sort((a, b) => Math.hypot(a[0] + 160, a[1] + 440) - Math.hypot(b[0] + 160, b[1] + 440))[0]), goal = nearest([-696, -14950]);
const dist = new Map([[start, 0]]), prev = new Map<string, string>(), open = new Set([start]);
while (open.size) { let c = '', b = Infinity; for (const k of open) if (dist.get(k)! < b) { b = dist.get(k)!; c = k; } if (c === goal) break; open.delete(c); for (const e of nodes.get(c)!.to) if (b + e.d < (dist.get(e.k) ?? Infinity)) { dist.set(e.k, b + e.d); prev.set(e.k, c); open.add(e.k); } }
const route: Point[] = [];
for (let k: string | undefined = goal; k; k = prev.get(k)) route.unshift(nodes.get(k)!.p);
let far = 0;
for (let i = 1; i < route.length; i++) far += Math.hypot(route[i][0] - route[i - 1][0], route[i][1] - route[i - 1][1]);
console.log(`rute ${(far / 1000).toFixed(1)} km, ${route.length} titik, dari ${route[0].map(r1)} ke ${route[route.length - 1].map(r1)}`);

// Jarak cepat ke rute lewat kotak 200 m
const cells = new Map<string, number[]>();
route.forEach((p, i) => { if (!i) return; const q = route[i - 1]; for (let x = Math.floor((Math.min(p[0], q[0]) - 320) / 200); x <= Math.floor((Math.max(p[0], q[0]) + 320) / 200); x++) for (let z = Math.floor((Math.min(p[1], q[1]) - 320) / 200); z <= Math.floor((Math.max(p[1], q[1]) + 320) / 200); z++) { const k = `${x},${z}`, a = cells.get(k); if (a) a.push(i); else cells.set(k, [i]); } });
const gap = (p: Point): number => { let d = 999; for (const i of cells.get(`${Math.floor(p[0] / 200)},${Math.floor(p[1] / 200)}`) ?? []) d = Math.min(d, segmentDistance(p, route[i - 1], route[i])); return d; };

// --- Jalan
const SIDE = 230, roads: Road[] = [], done = new Set(core.roads.map((r) => r.id)), WIDE: Record<string, number> = { trunk: 13, primary: 12.5, secondary: 11, tertiary: 9.5, unclassified: 7, residential: 6.5, living_street: 5.5, service: 5.5 };
/** Kotak kota yang seluruh isinya diambil dari OSM. */
const BOX = [-3150, 3150, -3350, 2550], inCity = (p: Point) => p[0] > BOX[0] && p[0] < BOX[1] && p[1] > BOX[2] && p[1] < BOX[3];
const inCore = (p: Point) => Math.max(Math.abs(p[0]), Math.abs(p[1])) < 505;
for (const l of osm.lines) {
  const kind = (l.tags.highway ?? '').replace(/_link$/, ''), w = roadWidth(l.tags, kind);
  if (!w || FOOT_KINDS.has(kind) || kind === 'track' || l.tags.area === 'yes') continue;
  let run: Point[] = [], n = 0;
  const flush = () => { if (run.length > 1 && !(done.has(l.id) && run.every(inCore))) roads.push({ id: `${l.id}${n ? `/${n}` : ''}`, kind, name: l.tags.name, width: Math.max(w.width, WIDE[kind] ?? 5), widthSource: 'estimate', foot: false, oneway: l.tags.oneway === 'yes' || l.tags.junction === 'roundabout', ...(l.tags.bridge && l.tags.bridge !== 'no' ? { bridge: true } : {}), pts: run.flatMap((p) => [r2(p[0]), r2(p[1])]) }); n++; run = []; };
  // Ruas yang sudah ada di peta kota disambung tepat dari batasnya.
  for (let i = 0; i < l.pts.length; i++) { const p = l.pts[i], keep = (inCity(p) || gap(p) < SIDE) && !(done.has(l.id) && inCore(p) && inCore(l.pts[i + 1] ?? p) && inCore(l.pts[i - 1] ?? p)); if (keep) run.push(p); else flush(); }
  flush();
}
// --- Bangunan
const mainGrid = new Map<string, [Point, Point][]>();
for (const r of roads) if (/primary|secondary|tertiary/.test(r.kind)) for (let i = 2; i < r.pts.length; i += 2) { const a: Point = [r.pts[i - 2], r.pts[i - 1]], b: Point = [r.pts[i], r.pts[i + 1]]; for (let x = Math.floor((Math.min(a[0], b[0]) - 30) / 60); x <= Math.floor((Math.max(a[0], b[0]) + 30) / 60); x++) for (let z = Math.floor((Math.min(a[1], b[1]) - 30) / 60); z <= Math.floor((Math.max(a[1], b[1]) + 30) / 60); z++) { const k = `${x},${z}`, q = mainGrid.get(k); if (q) q.push([a, b]); else mainGrid.set(k, [[a, b]]); } }
/** Bangunan tepat di tepi jalan utama kota. */
const busyRoad = (c: Point): boolean => (mainGrid.get(`${Math.floor(c[0] / 60)},${Math.floor(c[1] / 60)}`) ?? []).some(([a, b]) => segmentDistance(c, a, b) < 19);
const chunks: MapData['chunks'] = {}, rings: Point[][] = [], seen = new Set(Object.values(core.chunks).flatMap((c) => c.buildings.map((b) => b.id))), found: { b: Building; ring: Point[]; c: Point }[] = [];
for (const a of osm.areas) {
  if (!a.tags.building || a.tags.building === 'no' || seen.has(a.id)) continue;
  const ring = clean(a.outer);
  if (ring.length < 3 || Math.abs(signedArea(ring)) < 9) continue;
  const c = centroid(ring), g = gap(c), twin = `${c.map((v) => v.toFixed(1))},${Math.abs(signedArea(ring)).toFixed(0)}`;
  if (seen.has(twin)) continue; // bangunan yang digambar dua kali di OSM
  seen.add(twin);
  if ((g > 135 && !inCity(c)) || Math.hypot(...c) < 500) continue;
  seen.add(a.id);
  if (signedArea(ring) < 0) ring.reverse();
  const type = buildingType(a.tags), area = Math.abs(signedArea(ring)), front = g < 34 || busyRoad(c), h = buildingHeight(a.tags, type, area, front && area > 60);
  const b: Building = { id: a.id, type, name: a.tags.name, ...h, h: r2(h.h), roof: isRect(ring) && area < 420 && h.levels <= 2 ? 'hip' : 'flat', area: Math.round(area), ring: ring.flatMap((p) => [r2(p[0]), r2(p[1])]), walls: '' };
  if ((front && !/mosque|house|school/.test(type)) || a.tags.shop || type === 'retail') b.shop = true;
  found.push({ b, ring, c }); rings.push(ring);
  (chunks[chunkKey(...c)] ??= { buildings: [], trees: [] }).buildings.push(b);
}
// Lebar jalan mengalah pada bangunan
const grid = new Map<string, Point[][]>();
const lay = (r: Point[]): void => { const xs = r.map((p) => p[0]), zs = r.map((p) => p[1]); for (let x = Math.floor((Math.min(...xs) - 9) / 40); x <= Math.floor((Math.max(...xs) + 9) / 40); x++) for (let z = Math.floor((Math.min(...zs) - 9) / 40); z <= Math.floor((Math.max(...zs) + 9) / 40); z++) { const k = `${x},${z}`, a = grid.get(k); if (a) a.push(r); else grid.set(k, [r]); } };
rings.forEach(lay);
for (const r of roads) {
  const g: number[] = [];
  for (let i = 2; i < r.pts.length; i += 2) { const [ax, az, bx, bz] = r.pts.slice(i - 2, i + 2), n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 6)); for (let k = 0; k < n; k++) { const p: Point = [ax + ((bx - ax) * (k + 0.5)) / n, az + ((bz - az) * (k + 0.5)) / n]; let d = 9; for (const q of grid.get(`${Math.floor(p[0] / 40)},${Math.floor(p[1] / 40)}`) ?? []) for (let e = 0; e < q.length; e++) d = Math.min(d, segmentDistance(p, q[e], q[(e + 1) % q.length])); g.push(d); } }
  g.sort((a, b) => a - b);
  r.width = r2(Math.min(r.width, Math.max((g[Math.floor(g.length * 0.12)] ?? 9) * 2 - 1.6, /primary|trunk/.test(r.kind) ? 9 : 4)));
}
// Rumah yang menimpa jalan mengalah
{
  const { out, moved, cut, dropped } = clearRoads(found.map(({ ring, b }) => ({ ring, fixed: !!b.name })), [...roads, ...core.roads]);
  grid.clear();
  for (let i = found.length - 1; i >= 0; i--) {
    const q = found[i], o = out[i], list = chunks[chunkKey(...q.c)].buildings;
    if (!o) { list.splice(list.indexOf(q.b), 1); found.splice(i, 1); continue; }
    if (o.ring === q.ring) continue;
    const put = (b: Building, ring: Point[]) => { const a = Math.abs(signedArea(ring)); Object.assign(b, { ring: ring.flatMap((p) => [r2(p[0]), r2(p[1])]), area: Math.round(a), roof: isRect(ring) && a < 420 && b.levels <= 2 ? 'hip' : 'flat' }); };
    q.ring = o.ring; put(q.b, o.ring);
    o.extra.forEach((ring, k) => { const b: Building = { ...q.b, id: `${q.b.id}/b${k + 1}`, name: undefined }, c = centroid(ring); put(b, ring); found.push({ b, ring, c }); (chunks[chunkKey(...c)] ??= { buildings: [], trees: [] }).buildings.push(b); });
  }
  rings.splice(0, rings.length, ...found.map((q) => q.ring));
  for (const r of rings) lay(r);
  console.log(`Rumah menimpa jalan: ${moved} digeser, ${cut} dipotong, ${dropped} dibuang`);
}
// Permukiman yang belum digambar di OSM diisi rumah perkiraan
const RESERVED = [[-52, 122, -38, 170], [235, 340, -300, -235], [120, 200, -36, 40]].map(([a, b, c, d]): Point[] => [[a, c], [b, c], [b, d], [a, d]]), settled = osm.areas.filter((a) => a.tags.landuse === 'residential' && !a.tags.building && a.outer.some(inCity));
const near2 = (re: RegExp): Point[] => [...osm.areas.map((a) => ({ n: a.tags.name, at: centroid(a.outer) })), ...osm.spots.map((s) => ({ n: s.tags.name, at: s.at }))].filter((q) => re.test(q.n ?? '') && inCity(q.at)).map((q) => q.at);
const isi = fillVillages({
  box: BOX, roads: [...roads, ...core.roads], settled: settled.map((a) => a.outer),
  homes: [...rings, ...Object.values(core.chunks).flatMap((c) => c.buildings.map((b) => Array.from({ length: b.ring.length / 2 }, (_, i): Point => [b.ring[i * 2], b.ring[i * 2 + 1]])))],
  closed: [...RESERVED, ...osm.areas.filter((a) => !a.tags.building && a.tags.landuse !== 'residential' && (a.tags.landuse || a.tags.natural || a.tags.leisure || a.tags.place === 'square' || /school|university|college|hospital|market|grave|parking|prison|bus_station|worship|public|court/.test(a.tags.amenity ?? ''))).map((a) => a.outer)],
  lines: osm.lines.flatMap((l) => (l.tags.waterway && !l.tags.tunnel ? [{ pts: l.pts, half: { river: 14, canal: 3.5, stream: 4 }[l.tags.waterway] ?? 1.2 }] : /^(rail|disused|abandoned)$/.test(l.tags.railway ?? '') ? [{ pts: l.pts, half: 3.2 }] : [])),
  spots: [...(['tenda', 'gerobak', 'dodol', 'pohon', 'bangku', 'ngobrol', 'motor', 'mobil', 'tiang', 'lampu', 'pot'] as const).flatMap((k) => { const d = core.decor[k], o: { x: number; z: number; r: number }[] = []; for (let i = 0; i < d.length; i += 3) o.push({ x: d[i], z: d[i + 1], r: /tenda|gerobak|mobil|dodol/.test(k) ? 2.2 : 0.8 }); return o; }),
    ...near2(/^(Terminal Guntur|Pasar Ciawitali|Alun-alun Tarogong)/i).map(([x, z]) => ({ x, z, r: 32 }))],
});
for (const f of isi) { const r = footprint(f), ring = [0, 2, 4, 6].map((i): Point => [r[i], r[i + 1]]); rings.push(ring); lay(ring); }
console.log(`${isi.length} rumah isian di ${settled.length} permukiman`);
// Dinding: menghadap jalan, samping, atau menempel tetangga
const lines = roads.map((r) => Array.from({ length: r.pts.length / 2 }, (_, i): Point => [r.pts[i * 2], r.pts[i * 2 + 1]]));
const roadGrid = new Map<string, [Point, Point][]>();
for (const l of lines) for (let i = 1; i < l.length; i++) { const [a, b] = [l[i - 1], l[i]]; for (let x = Math.floor((Math.min(a[0], b[0]) - 24) / 60); x <= Math.floor((Math.max(a[0], b[0]) + 24) / 60); x++) for (let z = Math.floor((Math.min(a[1], b[1]) - 24) / 60); z <= Math.floor((Math.max(a[1], b[1]) + 24) / 60); z++) { const k = `${x},${z}`, q = roadGrid.get(k); if (q) q.push([a, b]); else roadGrid.set(k, [[a, b]]); } }
for (const { b, ring } of found) {
  let best = -1, long = 0, any = false;
  b.walls = ring.map((p, i) => {
    const q = ring[(i + 1) % ring.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), nx = (q[1] - p[1]) / l, nz = -(q[0] - p[0]) / l, m: Point = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], o: Point = [m[0] + nx * 0.7, m[1] + nz * 0.7];
    if ((grid.get(`${Math.floor(o[0] / 40)},${Math.floor(o[1] / 40)}`) ?? []).some((r) => r !== ring && insideRing(o, r))) return 'b';
    if (l > long) { long = l; best = i; }
    if (l < 1.6) return 's';
    const f = (roadGrid.get(`${Math.floor(m[0] / 60)},${Math.floor(m[1] / 60)}`) ?? []).some(([a, c]) => { const dx = c[0] - a[0], dz = c[1] - a[1], t = Math.min(Math.max(((m[0] - a[0]) * dx + (m[1] - a[1]) * dz) / (dx * dx + dz * dz || 1), 0), 1), vx = a[0] + dx * t - m[0], vz = a[1] + dz * t - m[1], d = Math.hypot(vx, vz); return d < 19 && (vx * nx + vz * nz) / d > 0.8; });
    any ||= f;
    return f ? 'f' : 's';
  }).join('');
  if (!any && best >= 0) b.walls = b.walls.slice(0, best) + 'f' + b.walls.slice(best + 1);
}
const flat2 = (l: Point[]) => l.flatMap((p) => p.map(r1)), here = (p: Point) => inCity(p) || gap(p) < 420;
const rounds: { x: number; z: number; r: number; name: string }[] = [];
{
  const ring = osm.lines.filter((l) => (l.tags.junction === 'roundabout' || /Bunderan/.test(l.tags.name ?? '')) && here(l.pts[0])), left = new Set(ring);
  for (const l of ring) if (left.delete(l)) {
    const pts = [...l.pts];
    for (let more = true; more;) { more = false; for (const o of left) if (o.pts.some((p) => pts.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 4))) { pts.push(...o.pts); left.delete(o); more = true; } }
    const x = (Math.min(...pts.map((p) => p[0])) + Math.max(...pts.map((p) => p[0]))) / 2, z = (Math.min(...pts.map((p) => p[1])) + Math.max(...pts.map((p) => p[1]))) / 2, d = pts.map((p) => Math.hypot(p[0] - x, p[1] - z)).sort((a, b) => a - b);
    const name = [l, ...ring].find((o) => o.tags.name && o.pts.some((p) => Math.hypot(p[0] - x, p[1] - z) < d[d.length - 1] + 2))?.tags.name ?? '';
    rounds.push({ x: r1(x), z: r1(z), r: r1(d[Math.floor(d.length * 0.3)]), name: /Bunderan/.test(name) ? name.replace('Bunderan', 'Bundaran') : '' });
  }
}
// --- Kerapatan: berapa luas bangunan di sekitar titik
const dense = new Map<string, number>();
for (const { b, c } of [...found, ...isi.map((f) => ({ b: { area: f.w * f.d }, c: [f.x, f.z] as Point }))]) { const k = `${Math.floor(c[0] / 60)},${Math.floor(c[1] / 60)}`; dense.set(k, (dense.get(k) ?? 0) + b.area); }
const busy = (p: Point): number => { const x = Math.floor(p[0] / 60), z = Math.floor(p[1] / 60); let s = 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) s += dense.get(`${x + i},${z + j}`) ?? 0; return Math.min(s / 7200, 1); };
const near = roads.filter((r) => /primary|secondary|tertiary/.test(r.kind) || (inCity([r.pts[0], r.pts[1]]) && r.kind !== 'service') || r.pts.some((_, i) => i % 2 === 0 && gap([r.pts[i], r.pts[i + 1]]) < 70));
const { decor, wires, dashes } = place({ rings, roads: near, plaza: [], radius: Infinity, busy, calm: 0.28, avoid: rounds, limit: { tenda: 150, gerobak: 260, dodol: 24, ngobrol: 300, sapu: 60 } });
for (const k of Object.keys(decor) as (keyof typeof decor)[]) { const o: number[] = []; for (let i = 0; i < decor[k].length; i += 3) if (!inCore([decor[k][i], decor[k][i + 1]])) o.push(r1(decor[k][i]), r1(decor[k][i + 1]), r2(decor[k][i + 2])); decor[k] = o; }

// --- Tempat dan tata guna lahan
/** Potong garis jadi bagian-bagian yang masuk wilayah. */
const clip = (pts: Point[]): Point[][] => { const o: Point[][] = []; let run: Point[] = []; for (const p of pts) if (here(p)) run.push(p); else { if (run.length > 1) o.push(run); run = []; } if (run.length > 1) o.push(run); return o; };
const RIVER: Record<string, number> = { river: 22, canal: 4, stream: 5 };
const rivers = osm.lines.filter((l) => l.tags.waterway in RIVER && !l.tags.tunnel).flatMap((l) => clip(l.pts).map((p) => ({ w: Math.min(Number.parseFloat(l.tags.width ?? '') || RIVER[l.tags.waterway], 40), ...(l.tags.name ? { name: l.tags.name } : {}), pts: flat2(p) })));
const signals = osm.spots.filter((s) => s.tags.highway === 'traffic_signals' && here(s.at)).flatMap((s) => s.at.map(r1));
const rails = osm.lines.filter((l) => /^(rail|disused|abandoned)$/.test(l.tags.railway ?? '')).flatMap((l) => clip(l.pts).map((p) => ({ live: l.tags.railway === 'rail', pts: flat2(p) })));
const mid = (re: RegExp, keys: string[]) => [...osm.areas.map((a) => ({ t: a.tags, at: centroid(a.outer) })), ...osm.spots.map((s) => ({ t: s.tags, at: s.at }))].find((q) => re.test(q.t.name ?? '') && keys.some((k) => q.t[k]))?.at;
const at = (z: number): Point => { const i = route.findIndex((p) => p[1] < z); return route[Math.max(i, 0)]; };
const poi = (re: RegExp): Point | undefined => [...osm.areas.map((a) => ({ n: a.tags.name, at: centroid(a.outer) })), ...osm.spots.map((s) => ({ n: s.tags.name, at: s.at }))].find((q) => re.test(q.n ?? '') && inCity(q.at) && !inCore(q.at))?.at;
const LIST: [string, string, Point | undefined, number][] = [
  ['terminal', 'Terminal Guntur', poi(/^Terminal Guntur/), 80], ['ciawitali', 'Pasar Ciawitali', poi(/^Pasar Ciawitali/), 70], ['suci', 'Bundaran Suci', rounds.filter((q) => /Suci/.test(q.name)).map((q): Point => [q.x, q.z])[0], 60], ['kerkop', 'Lapangan Kerkop', poi(/^Lapangan Kerkop/), 70], ['sman1', 'SMAN 1 Garut', poi(/^SMAN 1 Garut/), 60], ['uniga', 'Universitas Garut', poi(/^Universitas Garut/), 80], ['itg', 'Institut Teknologi Garut', poi(/^Insitut Teknologi Garut/), 60], ['asia', 'Toserba Asia', poi(/^(Asia Toserba|Toserba Asia)/), 50], ['plaza', 'Garut Plaza', poi(/^Garut Plaza/), 60], ['citimall', 'Citimall Garut', poi(/^Citimall Garut/), 60], ['nurhayati', 'RS Nurhayati', poi(/^Rumah Sakit Nurhayati/), 60], ['jayaraga', 'Stadion Jayaraga', poi(/^Jayaraga$/), 80], ['vihara', 'Vihara Dharma Loka', poi(/^Vihara/), 40],
  ['simpanglima', 'Simpang Lima', rounds.find((q) => /Simpang Lima/.test(q.name)) && [rounds.find((q) => /Simpang Lima/.test(q.name))!.x, rounds.find((q) => /Simpang Lima/.test(q.name))!.z], 60], ['tarogong', 'Alun-alun Tarogong', mid(/Alun-alun Tarogong/i, ['leisure']), 60], ['tanjung', 'Tanjung Kamuning', mid(/Tanjungkamuning/, ['place']), 90], ['leuweungtiis', 'Leuweung Tiis', at(-10120), 260], ['pasarleles', 'Pasar Leles', mid(/Pasar Leles/, ['amenity']), 60], ['leles', 'Alun-alun Leles', mid(/Alun-alun Leles/i, ['leisure']), 60], ['kadungora', 'Pasar Kadungora', mid(/Pasar Baru Kadungora/, ['amenity']), 90], ['lapkadungora', 'Lapangan Jaya Bhakti Kadungora', mid(/Lapangan Jaya Bhakti/, ['leisure']), 60]];
const places = LIST.flatMap(([id, name, p, radius]) => (p ? [{ id, name, x: r2(p[0]), z: r2(p[1]), radius }] : (console.warn('tidak ketemu', name), [])));
const fuel = osm.areas.concat(osm.spots.map((s) => ({ id: s.id, tags: s.tags, outer: [s.at], holes: [] }))).filter((a) => a.tags.amenity === 'fuel').map((a) => (a.outer.length > 2 ? centroid(a.outer) : a.outer[0])).filter((p) => gap(p) < 120).map((p) => p.map(r1));
const green = osm.areas.filter((a) => (['farmland', 'forest', 'meadow'].includes(a.tags.landuse) || ['water', 'wood', 'scrub', 'grassland'].includes(a.tags.natural)) && a.outer.some((p) => gap(p) < 320 || inCity(p))).map((a) => ({ k: (a.tags.natural === 'water' ? 'air' : a.tags.landuse === 'farmland' || a.tags.landuse === 'meadow' ? 'sawah' : 'hutan') as 'air' | 'sawah' | 'hutan', ring: clean(a.outer).filter((_, i, l) => l.length < 60 || i % Math.ceil(l.length / 60) === 0).flatMap((p) => p.map(r1)) }));
for (const a of osm.areas) if (/^(residential|industrial|commercial|retail|railway|construction|military)$/.test(a.tags.landuse ?? '') && !a.tags.building && a.outer.some(inCity)) green.push({ k: 'kampung' as 'hutan', ring: clean(a.outer).filter((_, i, l) => l.length < 60 || i % Math.ceil(l.length / 60) === 0).flatMap((p) => p.map(r1)) });
// Hutan: pohon rapat di poligon hutan OSM dan di ruas Leuweung Tiis, tidak menutupi jalan dan rumah
{
  let seed = 90917;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, used = new Map<string, Point[]>(), wood = green.filter((g) => g.k === 'hutan').map((g) => Array.from({ length: g.ring.length / 2 }, (_, i): Point => [g.ring[i * 2], g.ring[i * 2 + 1]]));
  const lane = (p: Point) => { let d = 99; for (const [a, b] of roadGrid.get(`${Math.floor(p[0] / 60)},${Math.floor(p[1] / 60)}`) ?? []) d = Math.min(d, segmentDistance(p, a, b)); return d; };
  let n = 0;
  for (let i = 1; i < route.length; i++) {
    const [a, b] = [route[i - 1], route[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), tiis = a[1] < -9420 && a[1] > -10980;
    for (let k = 0; k < l * (tiis ? 6 : 0.8); k++) {
      const t = rnd(), s = rnd() < 0.5 ? 1 : -1, o = 8.5 + rnd() ** 1.6 * 62, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, p: Point = [a[0] + dx * l * t + dz * o * s, a[1] + dz * l * t - dx * o * s];
      if (inCore(p) || lane(p) < 7.4 || (!tiis && !wood.some((r) => insideRing(p, r))) || busy(p) > 0.45) continue;
      if ((grid.get(`${Math.floor(p[0] / 40)},${Math.floor(p[1] / 40)}`) ?? []).some((r) => insideRing(p, r) || r.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 3.5))) continue;
      const ck = `${Math.floor(p[0] / 6)},${Math.floor(p[1] / 6)}`, near = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((z) => used.get(`${Math.floor(p[0] / 6) + x},${Math.floor(p[1] / 6) + z}`) ?? []));
      if (near.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 4.1)) continue;
      const c = used.get(ck); if (c) c.push(p); else used.set(ck, [p]);
      decor.pohon.push(r1(p[0]), r1(p[1]), r2(rnd() * 6.28)); n++;
    }
  }
  const streams = osm.lines.filter((l) => l.tags.waterway === 'river'), wet = (p: Point) => streams.some((l) => l.pts.some((q, i) => i > 0 && Math.abs(q[0] - p[0]) < 700 && Math.abs(q[1] - p[1]) < 700 && segmentDistance(p, l.pts[i - 1], q) < 20));
  // Pekarangan dan lahan kosong di kota: Garut rindang, tidak gundul.
  let yard = 0;
  for (let k = 0; k < 60000 && yard < 13000; k++) {
    const p: Point = [BOX[0] + rnd() * (BOX[1] - BOX[0]), BOX[2] + rnd() * (BOX[3] - BOX[2])], b = busy(p);
    if (inCore(p) || lane(p) < 6.5 || b < 0.06 || wet(p) || rounds.some((q) => Math.hypot(q.x - p[0], q.z - p[1]) < q.r + 3)) continue;
    if ((grid.get(`${Math.floor(p[0] / 40)},${Math.floor(p[1] / 40)}`) ?? []).some((r) => insideRing(p, r) || r.some((q, i) => segmentDistance(p, q, r[(i + 1) % r.length]) < 2.2))) continue;
    if ([-1, 0, 1].some((x) => [-1, 0, 1].some((z) => (used.get(`${Math.floor(p[0] / 6) + x},${Math.floor(p[1] / 6) + z}`) ?? []).some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 5)))) continue;
    const ck = `${Math.floor(p[0] / 6)},${Math.floor(p[1] / 6)}`, c = used.get(ck); if (c) c.push(p); else used.set(ck, [p]);
    decor.pohon.push(r1(p[0]), r1(p[1]), r2(rnd() * 6.28)); yard++;
  }
  console.log(`${n} pohon hutan, ${yard} pohon pekarangan`);
}
// --- Benda yang ternyata di badan jalan (jalan lain, jalan kecil) dibuang, termasuk di peta pusat kota
{
  const SIZE: Partial<Record<keyof typeof decor, number>> = { tenda: 0.9, gerobak: 0.5, dodol: 0.5, tiang: 0.15, lampu: 0.15, lampu_emas: 0.15, bangku: 0.35, pot: 0.2, tong: 0.25, motor: 0.1, mobil: 0.6, pohon: 0.25, ngobrol: 0, sapu: 0 };
  const lanes = new Map<string, [Point, Point, number][]>();
  for (const r of [...roads, ...core.roads]) if (!r.foot) for (let i = 2; i < r.pts.length; i += 2) { const a: Point = [r.pts[i - 2], r.pts[i - 1]], b: Point = [r.pts[i], r.pts[i + 1]]; for (let x = Math.floor((Math.min(a[0], b[0]) - 9) / 40); x <= Math.floor((Math.max(a[0], b[0]) + 9) / 40); x++) for (let z = Math.floor((Math.min(a[1], b[1]) - 9) / 40); z <= Math.floor((Math.max(a[1], b[1]) + 9) / 40); z++) { const k = `${x},${z}`, q = lanes.get(k); if (q) q.push([a, b, r.width / 2]); else lanes.set(k, [[a, b, r.width / 2]]); } }
  const inLane = (p: Point, size: number) => (lanes.get(`${Math.floor(p[0] / 40)},${Math.floor(p[1] / 40)}`) ?? []).some(([a, b, h]) => segmentDistance(p, a, b) < h + size - 0.1);
  let gone = 0;
  const sift = (d: MapData['decor'], w: number[]): number[] => {
    const poles: Point[] = [];
    for (const k of Object.keys(SIZE) as (keyof typeof d)[]) { const o: number[] = []; for (let i = 0; i < (d[k]?.length ?? 0); i += 3) { const p: Point = [d[k][i], d[k][i + 1]]; if (inLane(p, SIZE[k]!)) { gone++; if (k === 'tiang') poles.push(p); } else o.push(d[k][i], d[k][i + 1], d[k][i + 2]); } if (d[k]) d[k] = o; }
    const o: number[] = [];
    for (let i = 0; i < w.length; i += 4) if (!poles.some((p) => Math.hypot(p[0] - w[i], p[1] - w[i + 1]) < 0.6 || Math.hypot(p[0] - w[i + 2], p[1] - w[i + 3]) < 0.6)) o.push(...w.slice(i, i + 4));
    return o;
  };
  const own = sift(decor, wires); wires.length = 0; for (const v of own) wires.push(v);
  core.wires = sift(core.decor, core.wires);
  writeFileSync(`${root}public/map/map.json`, JSON.stringify(core));
  console.log(`${gone} benda di badan jalan dibuang`);
}
const coreSpans = osm.lines.filter((l) => l.tags.highway && l.tags.bridge && l.tags.bridge !== 'no' && done.has(l.id)).map((l) => l.id);
const out = { isi, spans: coreSpans, route: route.flatMap((p) => p.map(r2)), roads, chunks, decor, wires: wires.map(r1), dashes, places, fuel, green, box: BOX, rivers, signals, rounds, rails };
const bin = pack(out, chunkKey);
writeFileSync(`${root}public/map/jalur.bin`, bin);
console.log(`${found.length} bangunan, ${roads.length} ruas (${(roads.reduce((s, r) => { for (let i = 2; i < r.pts.length; i += 2) s += Math.hypot(r.pts[i] - r.pts[i - 2], r.pts[i + 1] - r.pts[i - 1]); return s; }, 0) / 1000).toFixed(0)} km), ${roads.filter((r) => r.bridge).length} jembatan, ${Object.keys(chunks).length} petak, ${(bin.length / 1e6).toFixed(2)} MB`, Object.entries(decor).map(([k, v]) => `${k} ${v.length / 3}`).join(', '), 'spbu', fuel.length, 'lahan', green.length, 'sungai', rivers.length, 'lampu merah', signals.length / 2, 'rel', rails.length);
console.log('tempat', places.map((p) => p.name).join(', '), '| bundaran', rounds.map((q) => `${q.name || '-'} r${q.r}`).join(', '));
