import { mkdirSync, writeFileSync } from 'node:fs';
import { bearing, curvatureDrop, toLocal } from '../shared/geo.ts';
import { Heightfield } from '../shared/heightfield.ts';
import type { Peak, TerrainMeta } from '../shared/map-types.ts';
import { ElevationMosaic } from './terrarium.ts';

const OUT = new URL('../public/map/', import.meta.url).pathname;
const NEAR = { half: 1000, step: 5, unit: 0.01 };
/** Kisi 10 m untuk seluruh kota, supaya lembah sungai dan tanjakan di luar pusat kota ikut terasa. */
const MID = { half: 3600, step: 10, unit: 0.02 };
const FAR = { half: 30720, size: 1025, unit: 0.4 };
// DEM asalnya beresolusi sekitar 30 m dan ikut merekam atap serta pohon, jadi kota dihaluskan.
const SMOOTH_SIGMA = 40;
const BLEND = { from: 620, to: 950 };

const near14 = await ElevationMosaic.load(14, MID.half + 400);
const far11 = await ElevationMosaic.load(11, FAR.half + 100);

function gaussianBlur(src: Float32Array, size: number, sigmaCells: number): Float32Array {
  const r = Math.ceil(sigmaCells * 3);
  const kernel = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigmaCells ** 2)));
  const total = kernel.reduce((a, b) => a + b, 0);
  let input = src;
  for (const stride of [1, size]) {
    const out = new Float32Array(src.length);
    for (let a = 0; a < size; a++) {
      for (let b = 0; b < size; b++) {
        const line = stride === 1 ? a * size : a;
        let sum = 0;
        for (let k = -r; k <= r; k++) sum += kernel[k + r] * input[line + Math.min(Math.max(b + k, 0), size - 1) * stride];
        out[line + b * stride] = sum / total;
      }
    }
    input = out;
  }
  return input;
}

const pad = 150 / NEAR.step;
const nearSize = (2 * NEAR.half) / NEAR.step + 1;
const padSize = nearSize + 2 * pad;
const rough = new Float32Array(padSize * padSize);
for (let j = 0; j < padSize; j++) {
  for (let i = 0; i < padSize; i++) {
    rough[j * padSize + i] = near14.sample((i - pad) * NEAR.step - NEAR.half, (j - pad) * NEAR.step - NEAR.half);
  }
}
const smooth = gaussianBlur(rough, padSize, SMOOTH_SIGMA / NEAR.step);
const nearAt = (i: number, j: number): number => smooth[(j + pad) * padSize + i + pad];
const base = nearAt((nearSize - 1) / 2, (nearSize - 1) / 2);

const farStep = (2 * FAR.half) / (FAR.size - 1);
const farData = new Int16Array(FAR.size * FAR.size);
for (let j = 0; j < FAR.size; j++) {
  for (let i = 0; i < FAR.size; i++) {
    const x = i * farStep - FAR.half, z = j * farStep - FAR.half;
    farData[j * FAR.size + i] = Math.round((far11.sample(x, z) - base - curvatureDrop(Math.hypot(x, z))) / FAR.unit);
  }
}
const far = new Heightfield(farData, FAR.size, FAR.half, FAR.unit);

const midPad = 15, midSize = (2 * MID.half) / MID.step + 1, midWide = midSize + 2 * midPad, midRough = new Float32Array(midWide * midWide);
for (let j = 0; j < midWide; j++) for (let i = 0; i < midWide; i++) midRough[j * midWide + i] = near14.sample((i - midPad) * MID.step - MID.half, (j - midPad) * MID.step - MID.half);
const midSmooth = gaussianBlur(midRough, midWide, SMOOTH_SIGMA / MID.step), midData = new Int16Array(midSize * midSize);
for (let j = 0; j < midSize; j++) for (let i = 0; i < midSize; i++) {
  const x = i * MID.step - MID.half, z = j * MID.step - MID.half, t = Math.min(Math.max((Math.max(Math.abs(x), Math.abs(z)) - MID.half + 420) / 380, 0), 1), k = t * t * (3 - 2 * t);
  midData[j * midSize + i] = Math.round(((midSmooth[(j + midPad) * midWide + i + midPad] - base) * (1 - k) + far.sample(x, z) * k) / MID.unit);
}
const mid = new Heightfield(midData, midSize, MID.half, MID.unit);

const nearData = new Int16Array(nearSize * nearSize);
let worst = 0;
for (let j = 0; j < nearSize; j++) {
  for (let i = 0; i < nearSize; i++) {
    const x = i * NEAR.step - NEAR.half, z = j * NEAR.step - NEAR.half;
    const t = Math.min(Math.max((Math.hypot(x, z) - BLEND.from) / (BLEND.to - BLEND.from), 0), 1);
    const k = t * t * (3 - 2 * t);
    const h = nearAt(i, j) - base;
    if (t === 0) worst = Math.max(worst, Math.abs(rough[(j + pad) * padSize + i + pad] - base - h));
    nearData[j * nearSize + i] = Math.round((h * (1 - k) + mid.sample(x, z) * k) / NEAR.unit);
  }
}

// Titik cari kira-kira; posisi puncaknya sendiri diambil dari titik tertinggi DEM.
const SEARCH = [
  { name: 'Gunung Guntur', lat: -7.15, lon: 107.845 },
  { name: 'Gunung Cikuray', lat: -7.322, lon: 107.86 },
  { name: 'Gunung Papandayan', lat: -7.32, lon: 107.73 },
];
const peaks: Peak[] = SEARCH.map(({ name, lat, lon }) => {
  const c = toLocal(lat, lon);
  let best = { x: 0, z: 0, elevation: -Infinity };
  for (let dx = -3000; dx <= 3000; dx += 30) {
    for (let dz = -3000; dz <= 3000; dz += 30) {
      const x = c.x + dx, z = c.z + dz, elevation = far11.sample(x, z);
      if (elevation > best.elevation) best = { x, z, elevation };
    }
  }
  return {
    name, x: Math.round(best.x), z: Math.round(best.z), elevation: Math.round(best.elevation),
    distance: Math.round(Math.hypot(best.x, best.z)), bearing: Math.round(bearing(best.x, best.z) * 10) / 10,
  };
});

const meta: TerrainMeta = {
  source: 'Terrain Tiles (Mapzen/Tilezen, AWS Open Data)',
  baseElevation: Math.round(base * 10) / 10,
  near: { file: 'near.bin', size: nearSize, half: NEAR.half, unit: NEAR.unit },
  mid: { file: 'mid.bin', size: midSize, half: MID.half, unit: MID.unit },
  far: { file: 'far.bin', size: FAR.size, half: FAR.half, unit: FAR.unit },
  peaks,
};
mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}near.bin`, nearData);
writeFileSync(`${OUT}mid.bin`, midData);
writeFileSync(`${OUT}far.bin`, farData);
writeFileSync(`${OUT}terrain.json`, JSON.stringify(meta, null, 1));
console.log(`Ubin: ${near14.tiles} (z14) + ${far11.tiles} (z11). Elevasi titik nol: ${meta.baseElevation} m`);
console.log(`Koreksi terbesar akibat penghalusan di area main: ${worst.toFixed(1)} m`);
console.table(peaks);
