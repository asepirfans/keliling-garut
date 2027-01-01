import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { toGeo } from '../shared/geo.ts';

const DIR = new URL('../data/raw/terrarium/', import.meta.url).pathname;
const URL_BASE = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';

async function loadTile(z: number, x: number, y: number): Promise<Float32Array> {
  const file = `${DIR}${z}-${x}-${y}.png`;
  if (!existsSync(file)) {
    const res = await fetch(`${URL_BASE}/${z}/${x}/${y}.png`);
    if (!res.ok) throw new Error(`Ubin terrain ${z}/${x}/${y}: HTTP ${res.status}`);
    mkdirSync(DIR, { recursive: true });
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  const { data, width, height } = PNG.sync.read(readFileSync(file));
  if (width !== 256 || height !== 256) throw new Error(`${file}: ukuran ${width}x${height}, seharusnya 256x256`);
  const out = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) out[i] = data[i * 4] * 256 + data[i * 4 + 1] + data[i * 4 + 2] / 256 - 32768;
  return out;
}

/** Mosaik elevasi (meter di atas laut) yang menutupi persegi +-half meter dari titik nol. */
export class ElevationMosaic {
  readonly z: number;
  tiles = 0;
  private x0 = 0;
  private y0 = 0;
  private width = 0;
  private height = 0;
  private data = new Float32Array(0);

  private constructor(z: number) {
    this.z = z;
  }

  static async load(z: number, half: number): Promise<ElevationMosaic> {
    const m = new ElevationMosaic(z);
    const nw = m.pixel(-half, -half);
    const se = m.pixel(half, half);
    const tx0 = Math.floor((nw.px - 1) / 256), tx1 = Math.floor((se.px + 1) / 256);
    const ty0 = Math.floor((nw.py - 1) / 256), ty1 = Math.floor((se.py + 1) / 256);
    m.x0 = tx0 * 256;
    m.y0 = ty0 * 256;
    m.width = (tx1 - tx0 + 1) * 256;
    m.height = (ty1 - ty0 + 1) * 256;
    m.data = new Float32Array(m.width * m.height);
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const tile = await loadTile(z, tx, ty);
        for (let row = 0; row < 256; row++) {
          m.data.set(tile.subarray(row * 256, row * 256 + 256), ((ty - ty0) * 256 + row) * m.width + (tx - tx0) * 256);
        }
        m.tiles++;
      }
    }
    return m;
  }

  /** Koordinat piksel Web Mercator global; pusat piksel ada di bilangan bulat. */
  private pixel(x: number, z: number): { px: number; py: number } {
    const { lat, lon } = toGeo(x, z);
    const n = 256 * 2 ** this.z;
    const s = Math.sin((lat * Math.PI) / 180);
    return {
      px: ((lon + 180) / 360) * n - 0.5,
      py: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n - 0.5,
    };
  }

  /** Elevasi bilinear pada koordinat lokal. */
  sample(x: number, z: number): number {
    const p = this.pixel(x, z);
    const fx = p.px - this.x0, fy = p.py - this.y0;
    const ix = Math.floor(fx), iy = Math.floor(fy);
    if (ix < 0 || iy < 0 || ix + 1 >= this.width || iy + 1 >= this.height) throw new Error(`Di luar mosaik: ${x}, ${z}`);
    const tx = fx - ix, ty = fy - iy, i = iy * this.width + ix, d = this.data;
    return (d[i] * (1 - tx) + d[i + 1] * tx) * (1 - ty) + (d[i + this.width] * (1 - tx) + d[i + this.width + 1] * tx) * ty;
  }
}
