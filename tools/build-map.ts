import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { CHUNK, PLAY_RADIUS, chunkKey, type Building, type MapData, type Road } from '../shared/map-types.ts';
import { centroid, clean, isRect } from './bentuk.ts';
import { insideRing, parseOsm, signedArea, type OsmElement, type Point, type Tags } from './osm.ts';
import { clearRoads } from './lega.ts';
import { DistanceMask, segmentDistance } from './raster.ts';
import { place } from './place.ts';
import { FOOT_KINDS, MAIN_KINDS, buildingHeight, buildingType, roadWidth } from './rules.ts';

const root = new URL('../', import.meta.url).pathname;
const raw = JSON.parse(readFileSync(`${root}data/raw/osm.json`, 'utf8')) as { source: string; fetchedAt: string; elements: OsmElement[] };
const osm = parseOsm(raw.elements);
const MASK = { half: 512, range: 8 };
const r2 = (v: number): number => Math.round(v * 100) / 100;
const flat = (pts: Point[]): number[] => pts.flatMap(([x, z]) => [r2(x), r2(z)]);
const count = <T>(items: T[], key: (t: T) => string): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const i of items) out[key(i)] = (out[key(i)] ?? 0) + 1;
  return Object.fromEntries(Object.entries(out).sort((a, b) => b[1] - a[1]));
};

const inPlay = ([x, z]: Point): boolean => Math.hypot(x, z) <= PLAY_RADIUS;

// --- Jalan
const roads: Road[] = [];
const unknownKinds: string[] = [];
for (const l of osm.lines) {
  const kind = l.tags.highway;
  if (!kind) continue;
  const w = roadWidth(l.tags, kind.replace(/_link$/, ''));
  if (!w) { unknownKinds.push(`${l.id} ${kind}`); continue; }
  if (!l.pts.some(([x, z]) => Math.max(Math.abs(x), Math.abs(z)) < MASK.half + 20)) continue;
  roads.push({ id: l.id, kind, name: l.tags.name, ...w, foot: FOOT_KINDS.has(kind), oneway: l.tags.oneway === 'yes' || l.tags.junction === 'roundabout', pts: flat(l.pts) });
}
const roadPts = (r: Road): Point[] => Array.from({ length: r.pts.length / 2 }, (_, i) => [r.pts[i * 2], r.pts[i * 2 + 1]]);
const main = roads.filter((r) => MAIN_KINDS.has(r.kind.replace(/_link$/, ''))).map((r) => ({ r, pts: roadPts(r) }));
const lineDistance = (p: Point, pts: Point[]): number => {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) d = Math.min(d, segmentDistance(p, pts[i - 1], pts[i]));
  return d;
};

// --- Bangunan
const chunks: MapData['chunks'] = {};
const chunkAt = ([x, z]: Point) => (chunks[chunkKey(x, z)] ??= { buildings: [], trees: [] });
const buildings: { b: Building; tags: Tags; c: Point; ring: Point[] }[] = [];
const rejected: string[] = [];
const seen = new Set<string>();
for (const a of osm.areas) {
  if (!a.tags.building || a.tags.building === 'no') continue;
  const ring = clean(a.outer);
  const area = Math.abs(signedArea(ring));
  if (ring.length < 3 || area < 2) { rejected.push(`${a.id} (${area.toFixed(1)} m2)`); continue; }
  const c = centroid(ring);
  if (!inPlay(c)) continue;
  const key = flat(ring).sort().join();
  if (seen.has(key)) { rejected.push(`${a.id} (kembar)`); continue; }
  seen.add(key);
  if (signedArea(ring) < 0) ring.reverse();
  const type = buildingType(a.tags);
  const onMain = main.some(({ r, pts }) => ring.some((p) => lineDistance(p, pts) < r.width / 2 + 8));
  const h = buildingHeight(a.tags, type, area, onMain);
  const b: Building = {
    id: a.id, type, name: a.tags.name, ...h, h: r2(h.h),
    roof: isRect(ring) && area < 500 && h.levels <= 2 && a.holes.length === 0 ? 'hip' : 'flat',
    area: Math.round(area), ring: flat(ring), walls: '',
  };
  if (onMain && type !== 'mosque' && type !== 'house' && type !== 'school' || a.tags.shop || type === 'retail') b.shop = true;
  const holes = a.holes.map(clean).filter((r) => r.length >= 3);
  if (holes.length) b.holes = holes.map((r) => flat(signedArea(r) > 0 ? [...r].reverse() : r));
  buildings.push({ b, tags: a.tags, c, ring });
  chunkAt(c).buildings.push(b);
}

// --- Lebar jalan untuk bermain. Lebar OSM di sini hampir semuanya taksiran per kelas; dilebarkan supaya enak dikendarai,
// dibatasi jarak ke bangunan yang benar-benar ada di kiri kanannya.
{
  const WIDE: Record<string, number> = { trunk: 13, primary: 12.5, secondary: 11.5, tertiary: 10.5, unclassified: 8, residential: 7.5, living_street: 6.5, service: 6 };
  const boxes = buildings.map(({ ring }) => ({ ring, x0: Math.min(...ring.map((p) => p[0])), x1: Math.max(...ring.map((p) => p[0])), z0: Math.min(...ring.map((p) => p[1])), z1: Math.max(...ring.map((p) => p[1])) }));
  let before = 0, after = 0, metres = 0;
  for (const r of roads) {
    if (r.foot || !(r.kind in WIDE)) continue;
    const pts = roadPts(r), gaps: number[] = [];
    let len = 0;
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 4));
      len += l;
      for (let k = 0; k < n; k++) {
        const p: Point = [a[0] + ((b[0] - a[0]) * (k + 0.5)) / n, a[1] + ((b[1] - a[1]) * (k + 0.5)) / n];
        let d = 9;
        for (const q of boxes) { if (p[0] < q.x0 - d || p[0] > q.x1 + d || p[1] < q.z0 - d || p[1] > q.z1 + d) continue; for (let e = 0; e < q.ring.length; e++) d = Math.min(d, segmentDistance(p, q.ring[e], q.ring[(e + 1) % q.ring.length])); }
        gaps.push(d);
      }
    }
    gaps.sort((a, b) => a - b);
    const room = (gaps[Math.floor(gaps.length * 0.15)] ?? 9) * 2 - 1.6, wide = Math.max(r.width, Math.min(WIDE[r.kind], room));
    before += r.width * len; after += wide * len; metres += len;
    r.width = r2(wide);
  }
  console.log(`Lebar jalan rata-rata ${(before / metres).toFixed(1)} m menjadi ${(after / metres).toFixed(1)} m`);
}

// --- Rumah yang menimpa jalan mengalah
{
  const { out, moved, cut, dropped } = clearRoads(buildings.map(({ ring, b }) => ({ ring, fixed: !!b.name })), roads);
  for (let i = buildings.length - 1; i >= 0; i--) {
    const q = buildings[i], o = out[i], list = chunkAt(q.c).buildings;
    if (!o) { list.splice(list.indexOf(q.b), 1); buildings.splice(i, 1); continue; }
    if (o.ring === q.ring) continue;
    const put = (b: Building, ring: Point[]) => { const a = Math.abs(signedArea(ring)); Object.assign(b, { ring: flat(ring), area: Math.round(a), roof: isRect(ring) && a < 500 && b.levels <= 2 ? 'hip' : 'flat' }); delete b.holes; };
    q.ring = o.ring; put(q.b, o.ring);
    o.extra.forEach((ring, k) => { const b = { ...q.b, id: `${q.b.id}/b${k + 1}`, name: undefined }, c = centroid(ring); put(b, ring); buildings.push({ b, tags: q.tags, c, ring }); chunkAt(c).buildings.push(b); });
  }
  console.log(`Rumah menimpa jalan: ${moved} digeser, ${cut} dipotong, ${dropped} dibuang`);
}

// --- Sifat tiap dinding: menempel tetangga, menghadap jalan, atau samping
{
  const all = buildings.map(({ ring, b }) => ({ ring, b, box: [Math.min(...ring.map((p) => p[0])), Math.min(...ring.map((p) => p[1])), Math.max(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[1]))] }));
  const cars = roads.filter((r) => !r.foot).map((r) => ({ r, pts: roadPts(r) }));
  const blocked = (x: number, z: number, self: Building): boolean => all.some(({ ring, b, box }) => b !== self && x > box[0] && x < box[2] && z > box[1] && z < box[3] && insideRing([x, z], ring));
  for (const { b, ring } of all) {
    b.walls = ring.map((p, i) => {
      const q = ring[(i + 1) % ring.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const nx = (q[1] - p[1]) / l, nz = -(q[0] - p[0]) / l; // keluar, karena cincin searah positif
      const hit = [0.25, 0.5, 0.75].filter((t) => blocked(p[0] + (q[0] - p[0]) * t + nx * 0.7, p[1] + (q[1] - p[1]) * t + nz * 0.7, b)).length;
      if (hit >= 2) return 'b';
      if (l < 1.6) return 's';
      const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
      const facing = cars.some(({ r, pts }) => {
        const reach = r.width / 2 + 13;
        for (let k = 1; k < pts.length; k++) {
          const [a, c] = [pts[k - 1], pts[k]], dx = c[0] - a[0], dz = c[1] - a[1];
          const t = Math.min(Math.max(((mx - a[0]) * dx + (mz - a[1]) * dz) / (dx * dx + dz * dz), 0), 1);
          const vx = a[0] + dx * t - mx, vz = a[1] + dz * t - mz, d = Math.hypot(vx, vz);
          if (d < reach && (vx * nx + vz * nz) / d > 0.8) return true;
        }
        return false;
      });
      return facing ? 'f' : 's';
    }).join('');
    // Rumah di dalam gang tak terpetakan tetap butuh pintu: pakai sisi bebas terpanjang.
    if (!b.walls.includes('f') && b.walls.includes('s')) {
      let best = -1, long = 0;
      ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (b.walls[i] === 's' && l > long) { long = l; best = i; } });
      b.walls = b.walls.slice(0, best) + 'f' + b.walls.slice(best + 1);
    }
  }
}

// --- Pohon
const trees: Point[] = osm.spots.filter((s) => s.tags.natural === 'tree').map((s) => s.at);
for (const l of osm.lines) {
  if (l.tags.natural !== 'tree_row') continue;
  for (let i = 1; i < l.pts.length; i++) {
    const [a, b] = [l.pts[i - 1], l.pts[i]], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 7));
    for (let k = 0; k < n; k++) trees.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
}
const playTrees = trees.filter(inPlay);
for (const t of playTrees) chunkAt(t).trees.push(r2(t[0]), r2(t[1]));

// --- Masker tanah
const mask = (size: number) => new DistanceMask(size, MASK.half, MASK.range);
const road = mask(2048), foot = mask(2048), unused = mask(2048);
const green = mask(1024), water = mask(1024), rail = mask(1024);
for (const r of roads) (r.foot ? foot : road).line(roadPts(r), r.width / 2);
const WATERWAY: Record<string, number> = { river: 8, stream: 2.5, canal: 3, drain: 1, ditch: 0.8 };
const keepArea = (m: DistanceMask, outer: Point[], holes: Point[][]): void => { if (!process.argv.includes('--tanpa-masker')) m.area(outer, holes); };
const surfaceUse = { water: 0, green: 0, field: 0, paved: 0 };
for (const l of osm.lines) {
  if (l.tags.waterway in WATERWAY && !l.tags.tunnel) {
    water.line(l.pts, (Number.parseFloat(l.tags.width) || WATERWAY[l.tags.waterway]) / 2);
    surfaceUse.water++;
  }
  if (['rail', 'narrow_gauge', 'disused', 'abandoned'].includes(l.tags.railway)) rail.line(l.pts, 1.6);
}
for (const { tags: t, outer, holes } of osm.areas) {
  if (t.building) continue;
  if (t.natural === 'water' || t.landuse === 'reservoir' || t.landuse === 'basin') { keepArea(water, outer, holes); surfaceUse.water++; }
  else if (['farmland', 'farm', 'orchard'].includes(t.landuse)) { keepArea(green, outer, holes); surfaceUse.field++; }
  else if (['park', 'garden', 'pitch'].includes(t.leisure) || ['grass', 'meadow', 'cemetery', 'forest', 'village_green', 'recreation_ground'].includes(t.landuse) || ['wood', 'grassland', 'scrub'].includes(t.natural)) { keepArea(green, outer, holes); surfaceUse.green++; }
  else if (t.place === 'square' || t.amenity === 'parking' || (t.highway && t.area === 'yes') || t['area:highway']) { keepArea(foot, outer, holes); surfaceUse.paved++; }
}
/** WebP tanpa susut: isinya persis sama dengan PNG, ukurannya seperempatnya. */
async function writeMask(file: string, r: DistanceMask, g: DistanceMask, b: DistanceMask): Promise<number> {
  const px = new Uint8Array(r.size * r.size * 3);
  for (let i = 0; i < r.size * r.size; i++) px.set([r.byte(i), g.byte(i), b.byte(i)], i * 3);
  const buffer = await sharp(px, { raw: { width: r.size, height: r.size, channels: 3 } }).webp({ lossless: true, quality: 100, effort: 6 }).toBuffer();
  writeFileSync(`${root}public/map/${file}`, buffer);
  return buffer.length;
}
mkdirSync(`${root}public/map`, { recursive: true });
const keepMasks = process.argv.includes('--tanpa-masker'); // masker lama dipakai lagi, jauh lebih cepat
const maskBytes = keepMasks ? 0 : (await writeMask('surface.webp', road, foot, unused)) + (await writeMask('cover.webp', green, water, rail));

const plaza = osm.areas.find((a) => a.tags.name === 'Alun-Alun Garut');
if (!plaza) throw new Error('Poligon Alun-Alun Garut tidak ditemukan di data OSM');
const { decor, wires, dashes } = place({ rings: [...buildings.map((x) => x.ring), ...osm.spots.filter((q) => q.tags.name === 'Babancong').map(({ at: [x, z] }): Point[] => [[x - 3.6, z - 3.6], [x + 3.6, z - 3.6], [x + 3.6, z + 6.5], [x - 3.6, z + 6.5]])], roads, plaza: plaza.outer, radius: PLAY_RADIUS - 12 });
const spot = (id: string, name: string, at: Point, radius: number) => ({ id, name, x: r2(at[0]), z: r2(at[1]), radius });
const named = (re: RegExp) => osm.areas.find((a) => re.test(a.tags.name ?? '') && Math.hypot(...centroid(a.outer)) < PLAY_RADIUS);
const places: MapData['places'] = [spot('alun', 'Alun-Alun Garut', centroid(plaza.outer), 40)];
for (const [id, name, re, radius] of [['masjid', 'Masjid Agung Garut', /^Masjid Agung Garut$/, 38], ['pendopo', 'Pendopo', /^Pendopo$/, 30], ['stasiun', 'Stasiun Garut', /stasiun/i, 45]] as const) {
  const a = named(re);
  if (a) places.push(spot(id, name, centroid(a.outer), radius)); else console.warn(`Tempat tidak ada di OSM: ${name}`);
}
const babancong = osm.spots.find((q) => q.tags.name === 'Babancong');
if (babancong) places.push(spot('babancong', 'Babancong', babancong.at, 14));

const map: MapData = {
  attribution: '© OpenStreetMap contributors',
  osmTimestamp: osm.newest,
  chunkSize: CHUNK,
  playRadius: PLAY_RADIUS,
  masks: { half: MASK.half, range: MASK.range, surface: 'surface.webp', cover: 'cover.webp' },
  chunks,
  roads,
  decor,
  wires,
  dashes,
  places,
};
const json = JSON.stringify(map);
writeFileSync(`${root}public/map/map.json`, json);

// --- Laporan kelengkapan
const clipped = (r: Road): number => {
  const pts = roadPts(r);
  let sum = 0;
  for (let i = 1; i < pts.length; i++) {
    const n = Math.max(1, Math.ceil(Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])));
    for (let k = 0; k < n; k++) {
      const p: Point = [pts[i - 1][0] + ((pts[i][0] - pts[i - 1][0]) * (k + 0.5)) / n, pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * (k + 0.5)) / n];
      if (inPlay(p)) sum += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) / n;
    }
  }
  return sum;
};
const playRoads = roads.map((r) => ({ r, len: clipped(r) })).filter((x) => x.len > 0);
const km = (list: typeof playRoads): string => (list.reduce((s, x) => s + x.len, 0) / 1000).toFixed(2);
const kinds = [...new Set(playRoads.map((x) => x.r.kind))].sort((a, b) => Number(km(playRoads.filter((x) => x.r.kind === b))) - Number(km(playRoads.filter((x) => x.r.kind === a))));
const n = buildings.length;
const pct = (v: number, of = n): string => `${v} (${of ? ((v / of) * 100).toFixed(1) : '0'}%)`;
const totalArea = buildings.reduce((s, x) => s + x.b.area, 0);

// Kepadatan per sektor membuka lubang pemetaan yang tidak terlihat dari angka total.
const sectors = ['U', 'TL', 'T', 'TG', 'S', 'BD', 'B', 'BL'];
const density = [250, 500].map((outer, ring) => {
  const inner = ring * 250, ha = (Math.PI * (outer ** 2 - inner ** 2)) / 8 / 10000;
  return sectors.map((_, s) => {
    const hits = buildings.filter(({ c }) => {
      const d = Math.hypot(...c), a = (Math.atan2(c[0], -c[1]) * 4) / Math.PI + 8.5;
      return d >= inner && d < outer && Math.floor(a) % 8 === s;
    });
    return `${(hits.length / ha).toFixed(0)}/ha, ${((hits.reduce((q, x) => q + x.b.area, 0) / ha / 10000) * 100).toFixed(0)}%`;
  });
});
const overlaps = buildings.filter(({ ring }) => playRoads.some(({ r }) => !r.foot && roadPts(r).some((p) => insideRing(p, ring))));
const LANDMARK = /alun|masjid agung|pendopo|babancong|ahmad yani|a\.? ?yani/i;
const landmarkHits = [
  ...osm.areas.map((a) => ({ id: a.id, tags: a.tags, at: centroid(a.outer) })),
  ...osm.spots,
  ...osm.lines.map((l) => ({ id: l.id, tags: l.tags, at: l.pts[Math.floor(l.pts.length / 2)] })),
].filter((x) => LANDMARK.test(x.tags.name ?? '') && Math.hypot(...x.at) < 620);

const table = (obj: Record<string, number>): string => Object.entries(obj).map(([k, v]) => `| ${k} | ${v} |`).join('\n');
const report = `# Kelengkapan data OSM: radius ${PLAY_RADIUS} m dari Masjid Agung Garut

Dibuat otomatis oleh \`npm run data:map\`. Sumber: ${raw.source}, diunduh ${raw.fetchedAt.slice(0, 10)}. Suntingan terbaru di area: ${osm.newest.slice(0, 10) || 'tidak diketahui'}.

## Bangunan

| Hal | Jumlah |
|---|---|
| Bangunan dengan titik tengah di area main | ${n} |
| Punya tag \`height\` | ${pct(buildings.filter((x) => x.b.hSource === 'height').length)} |
| Hanya punya \`building:levels\` | ${pct(buildings.filter((x) => x.b.hSource === 'levels').length)} |
| Tinggi perkiraan | ${pct(buildings.filter((x) => x.b.hSource === 'estimate').length)} |
| Punya nama | ${pct(buildings.filter((x) => x.b.name).length)} |
| Tipe spesifik (bukan \`building=yes\`) | ${pct(buildings.filter((x) => x.b.type !== 'yes').length)} |
| Punya \`roof:shape\` | ${pct(buildings.filter((x) => x.tags['roof:shape']).length)} |
| Tapak menutupi area | ${((totalArea / (Math.PI * PLAY_RADIUS ** 2)) * 100).toFixed(1)}% |
| Bentrok dengan titik jalan kendaraan | ${overlaps.length} |
| Dibuang (terlalu kecil atau kembar) | ${rejected.length} |

| Tipe | Jumlah |
|---|---|
${table(count(buildings, (x) => x.b.type))}

Kepadatan bangunan per arah (jumlah per hektare, persen lahan tertutup):

| Jarak | ${sectors.join(' | ')} |
|---|${sectors.map(() => '---|').join('')}
| 0-250 m | ${density[0].join(' | ')} |
| 250-500 m | ${density[1].join(' | ')} |

## Jalan

${playRoads.length} ruas, ${km(playRoads)} km. Bernama: ${pct(playRoads.filter((x) => x.r.name).length, playRoads.length)}. Lebar dari tag: ${pct(playRoads.filter((x) => x.r.widthSource !== 'estimate').length, playRoads.length)}, sisanya perkiraan per kelas.

| Kelas | Ruas | km |
|---|---|---|
${kinds.map((k) => { const l = playRoads.filter((x) => x.r.kind === k); return `| ${k} | ${l.length} | ${km(l)} |`; }).join('\n')}

Nama jalan: ${[...new Set(playRoads.map((x) => x.r.name).filter(Boolean))].sort().join(', ') || '(tidak ada)'}

## Pohon, air, lahan

| Hal | Jumlah |
|---|---|
| Pohon di area main | ${playTrees.length} |
| Badan air (kotak unduhan) | ${surfaceUse.water} |
| Taman/rumput/lapangan (kotak unduhan) | ${surfaceUse.green} |
| Sawah/kebun (kotak unduhan) | ${surfaceUse.field} |
| Plaza/parkir (kotak unduhan) | ${surfaceUse.paved} |

## Landmark yang ditemukan berdasarkan nama

| Objek | Nama | Tag utama | x, z (m) |
|---|---|---|---|
${landmarkHits.map((x) => `| ${x.id} | ${x.tags.name} | ${['building', 'amenity', 'leisure', 'historic', 'tourism', 'place', 'highway', 'landuse'].filter((k) => x.tags[k]).map((k) => `${k}=${x.tags[k]}`).join(' ') || '-'} | ${x.at.map((v) => v.toFixed(0)).join(', ')} |`).join('\n') || '| - | tidak ada | - | - |'}

## Objek bermasalah

- Geometri tidak lengkap (terpotong kotak unduhan atau relasi rusak): ${osm.incomplete.join(', ') || 'tidak ada'}
- Kelas jalan yang dilewati: ${unknownKinds.join(', ') || 'tidak ada'}
- Bangunan dibuang: ${rejected.join(', ') || 'tidak ada'}
- Bangunan yang memuat titik jalan kendaraan: ${overlaps.map((x) => x.b.id).join(', ') || 'tidak ada'}
`;
writeFileSync(`${root}docs/laporan-osm.md`, report);
console.log(`${n} bangunan, ${playRoads.length} ruas jalan, ${playTrees.length} pohon. map.json ${(json.length / 1024).toFixed(0)} KB, masker ${(maskBytes / 1024).toFixed(0)} KB`);
console.log(Object.entries(decor).map(([k, v]) => `${k} ${v.length / 3}`).join(', '), `kabel ${wires.length / 4}, marka ${dashes.length / 3}`, places.map((p) => p.name).join(', '));
console.log('Laporan: docs/laporan-osm.md');
