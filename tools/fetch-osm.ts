/**
 * Unduh data OSM sekali, simpan ke data/raw/osm.json. Game tidak pernah memanggil server ini.
 * Overpass dicoba dulu; kalau semua gagal, pakai API resmi OSM yang memberi elemen yang sama untuk kotak kecil.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { toGeo } from '../shared/geo.ts';

const HALF = 620; // radius main 500 m + pinggiran, supaya jalan dan poligon di tepi tidak terpotong
const FILE = new URL('../data/raw/osm.json', import.meta.url).pathname;
const AGENT = { 'User-Agent': 'garut-3d-map-build/0.1' };

if (existsSync(FILE) && !process.argv.includes('--force')) {
  console.log('data/raw/osm.json sudah ada. Pakai --force untuk mengunduh ulang.');
  process.exit(0);
}

const nw = toGeo(-HALF, -HALF), se = toGeo(HALF, HALF);
const box = { s: se.lat.toFixed(6), w: nw.lon.toFixed(6), n: nw.lat.toFixed(6), e: se.lon.toFixed(6) };
const query = `[out:json][timeout:90][bbox:${box.s},${box.w},${box.n},${box.e}];(nwr;);(._;>;);out meta;`;

const sources = [
  ...['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'].map((url) => ({
    url,
    init: { method: 'POST', body: new URLSearchParams({ data: query }), headers: AGENT } as RequestInit,
  })),
  { url: `https://api.openstreetmap.org/api/0.6/map.json?bbox=${box.w},${box.s},${box.e},${box.n}`, init: { headers: AGENT } as RequestInit },
];

for (const { url, init } of sources) {
  const host = new URL(url).host;
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(120_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as { elements?: unknown[]; remark?: string };
    if (json.remark) throw new Error(json.remark); // Overpass melaporkan timeout dengan status 200
    if (!json.elements?.length) throw new Error('jawaban kosong');
    mkdirSync(new URL('../data/raw/', import.meta.url).pathname, { recursive: true });
    // Data penyunting (nama akun, changeset) tidak dibutuhkan, jadi tidak disimpan.
    for (const e of json.elements as Record<string, unknown>[]) for (const k of ['user', 'uid', 'changeset', 'version']) delete e[k];
    writeFileSync(FILE, JSON.stringify({ source: host, fetchedAt: new Date().toISOString(), bbox: box, elements: json.elements }));
    console.log(`${json.elements.length} elemen dari ${host}`);
    process.exit(0);
  } catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? ` (${error.cause.message})` : '';
    console.warn(`${host}: ${error instanceof Error ? error.message : error}${cause}`);
  }
}
console.error('Semua sumber OSM gagal.');
process.exit(1);
