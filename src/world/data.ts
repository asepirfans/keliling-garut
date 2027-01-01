import { DataTexture, NoColorSpace, RGFormat, Texture, LinearFilter, LinearMipmapLinearFilter } from 'three/webgpu';
import { lepas } from '../core/assets.ts';
import { ambil } from '../core/berkas.ts';
import { Heightfield, Terrain } from '../../shared/heightfield.ts';
import { loadCityTextures, type CityTextures } from './citytex.ts';
import { unpack, type Outside } from '../../shared/padat.ts';
import { chunkKey, type MapData, type Road, type TerrainMeta } from '../../shared/map-types.ts';


async function get(file: string): Promise<Response> {
  return new Response(await ambil(`map/${file}`));
}

/** Hanya dua kanal yang terpakai: separuh memori GPU. */
function packed(bitmap: ImageBitmap): Texture {
  const c = document.createElement('canvas'), n = (c.width = c.height = bitmap.width), g = c.getContext('2d')!;
  g.drawImage(bitmap, 0, 0);
  const src = g.getImageData(0, 0, n, n).data, out = new Uint8Array(n * n * 2); c.width = c.height = 1; bitmap.close();
  for (let i = 0; i < n * n; i++) { out[i * 2] = src[i * 4]; out[i * 2 + 1] = src[i * 4 + 1]; }
  const t = new DataTexture(out, n, n, RGFormat);
  t.generateMipmaps = true;
  return t;
}

async function maskTexture(file: string, pack = false): Promise<Texture> {
  const bitmap = await createImageBitmap(await (await get(file)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const t = pack ? packed(bitmap) : new Texture(bitmap);
  t.flipY = false; // baris pertama = utara
  t.colorSpace = NoColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return lepas(t);
}

export interface World { map: MapData; meta: TerrainMeta; terrain: Terrain; surface: Texture; cover: Texture; city: CityTextures }

/** Jembatan yang tersambung di OSM (dipecah per ruas) dijadikan satu bentangan. */
export function spans(roads: Road[]): { pts: number[]; w: number }[] {
  const left = roads.filter((r) => r.bridge && !r.foot).map((r) => ({ pts: [...r.pts], w: r.width + 2.6 })), out: typeof left = [], same = (a: number[], i: number, b: number[], j: number) => Math.hypot(a[i] - b[j], a[i + 1] - b[j + 1]) < 0.3;
  while (left.length) {
    const s = left.pop()!;
    for (let more = true; more;) {
      more = false;
      for (let k = 0; k < left.length; k++) {
        const o = left[k], n = s.pts.length, m = o.pts.length, flip = (p: number[]) => { const q: number[] = []; for (let i = p.length - 2; i >= 0; i -= 2) q.push(p[i], p[i + 1]); return q; };
        const tail = same(s.pts, n - 2, o.pts, 0) ? o.pts : same(s.pts, n - 2, o.pts, m - 2) ? flip(o.pts) : null, head = tail ? null : same(s.pts, 0, o.pts, m - 2) ? o.pts : same(s.pts, 0, o.pts, 0) ? flip(o.pts) : null;
        if (!tail && !head) continue;
        s.pts = tail ? [...s.pts, ...tail.slice(2)] : [...head!.slice(0, -2), ...s.pts]; s.w = Math.max(s.w, o.w);
        left.splice(k, 1); more = true; break;
      }
    }
    out.push(s);
  }
  return out;
}

/** Gabungkan seluruh kota dan jalur Tarogong, Leles, Kadungora ke peta pusat kota. */
export function join(map: MapData, out: Outside): void {
  for (const [k, c] of Object.entries(out.chunks)) if (map.chunks[k]) map.chunks[k].buildings.push(...c.buildings); else map.chunks[k] = c;
  const span = new Set(out.spans);
  for (const r of map.roads) if (span.has(r.id)) r.bridge = true;
  for (const r of out.roads) { r.out = true; map.roads.push(r); }
  for (const k of Object.keys(out.decor) as (keyof MapData['decor'])[]) { const d = map.decor[k] ??= []; for (const v of out.decor[k]) d.push(v); }
  for (const v of out.wires) map.wires.push(v);
  for (const v of out.dashes) map.dashes.push(v);
  map.places.push(...out.places);
  const { chunks: _c, roads: _r, decor: _d, wires: _w, dashes: _s, places: _p, ...luar } = out;
  map.luar = luar;
}

/** Peta jalan dan bangunan saja: bisa diolah selagi sisanya masih diunduh. */
export async function loadMap(): Promise<MapData> {
  const [map, out] = await Promise.all([
    get('map.json').then((r) => r.json() as Promise<MapData>),
    get('jalur.bin').then((r) => r.arrayBuffer()).then((b) => unpack(b, chunkKey)).catch((e: unknown) => { console.warn('Jalur luar kota tidak termuat', e); return null; }),
  ]);
  if (out) join(map, out);
  return map;
}
export async function loadWorld(peta: Promise<MapData>): Promise<World> {
  const [map, meta] = await Promise.all([peta, get('terrain.json').then((r) => r.json() as Promise<TerrainMeta>)]);
  const grid = async (g: TerrainMeta['near']) => new Heightfield(new Int16Array(await (await get(g.file)).arrayBuffer()), g.size, g.half, g.unit);
  const [near, far, mid, surface, cover, city] = await Promise.all([grid(meta.near), grid(meta.far), meta.mid ? grid(meta.mid) : null, maskTexture(map.masks.surface, true), maskTexture(map.masks.cover), loadCityTextures()]);
  const terrain = new Terrain(near, far, mid);
  terrain.shape(map.luar?.rivers ?? [], spans(map.roads), map.roads.filter((r) => !r.bridge && !r.foot));
  return { map, meta, terrain, surface, cover, city };
}
