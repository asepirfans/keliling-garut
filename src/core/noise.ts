import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping } from 'three/webgpu';

let shared: DataTexture | null = null;
/** Satu tekstur derau untuk tanah, jalan, dan awan. */
export const sharedNoise = (): DataTexture => (shared ??= noiseTexture());

/** Derau halus yang bisa diulang, 4 kanal berbeda. Sekali buat, dipakai semua material tanah. */
function noiseTexture(): DataTexture {
  const n = 256;
  const data = new Uint8Array(n * n * 4);
  let seed = 7216139;
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let ch = 0; ch < 4; ch++) {
    const sum = new Float32Array(n * n);
    let weight = 0;
    for (let cells = 8, amp = 1; cells <= 128; cells *= 2, amp *= 0.55) {
      const grid = Float32Array.from({ length: cells * cells }, random);
      weight += amp;
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const fx = (x / n) * cells, fy = (y / n) * cells, ix = Math.floor(fx), iy = Math.floor(fy);
          const sx = (fx - ix) ** 2 * (3 - 2 * (fx - ix)), sy = (fy - iy) ** 2 * (3 - 2 * (fy - iy));
          const g = (i: number, j: number) => grid[(j % cells) * cells + (i % cells)];
          sum[y * n + x] += amp * ((g(ix, iy) * (1 - sx) + g(ix + 1, iy) * sx) * (1 - sy) + (g(ix, iy + 1) * (1 - sx) + g(ix + 1, iy + 1) * sx) * sy);
        }
      }
    }
    for (let i = 0; i < n * n; i++) data[i * 4 + ch] = Math.round((sum[i] / weight) * 255);
  }
  const t = new DataTexture(data, n, n, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 4;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

