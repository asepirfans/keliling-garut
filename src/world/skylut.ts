import { ClampToEdgeWrapping, Color, Data3DTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat, type Node } from 'three/webgpu';
import { Fn, acos, clamp, dot, float, max, normalize, sqrt, texture3D, uniform, vec2, vec3 } from 'three/tsl';
import { env } from '../core/env.ts';
import { ambil } from '../core/berkas.ts';

/**
 * Langit dari data hamburan cahaya Three Geospatial (@takram/three-atmosphere, MIT), diringkas untuk ketinggian Garut
 * oleh tools/sky/langit.py. Sumbu: beda azimut dari matahari, tinggi pandangan, tinggi matahari.
 */
const N = 32, LOW = -14, SPAN = 104, CURVE = 1 / 1.35;
interface Table { gain: number[]; sinar: number[][]; langit: number[][] }
const blank = (): Data3DTexture => fill(new Data3DTexture(new Uint16Array(N * N * N * 4), N, N, N));
function fill(t: Data3DTexture): Data3DTexture {
  t.format = RGBAFormat; t.type = HalfFloatType;
  t.minFilter = t.magFilter = LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}
const table = blank();
let light: Table | null = null;
/** Posisi matahari di tabel, 0-1. */
const sunAt = uniform(0.5);

export async function loadSky(): Promise<void> {
  const [bin, json] = await Promise.all([ambil('map/langit.bin'), ambil('map/langit.json')]);
  const raw = new Uint16Array(bin), out = table.image.data as unknown as Uint16Array, info = JSON.parse(new TextDecoder().decode(json)) as Table;
  for (let i = 0; i < raw.length; i++) out[i] = i % 4 === 3 ? 0x3c00 : DataUtils.toHalfFloat((raw[i] / 65535) ** 2 * info.gain[Math.floor(i / (N * N * 4))]);
  table.needsUpdate = true;
  light = info;
}

const slot = (degrees: number): number => Math.min(Math.max((degrees - LOW) / SPAN, 0), 1) ** CURVE;
/** Arahkan tabel ke tinggi matahari (derajat; negatif = sudah terbenam). */
export function aimSky(degrees: number): void { sunAt.value = (slot(degrees) * (N - 1) + 0.5) / N; }
/** Warna sinar matahari langsung atau cahaya langit pada tinggi matahari itu. */
export function skyLight(kind: 'sinar' | 'langit', degrees: number, out: Color): Color {
  if (!light) return out.setRGB(1, 1, 1);
  const f = slot(degrees) * (N - 1), i = Math.min(Math.floor(f), N - 2), k = f - i, [a, b] = [light[kind][i], light[kind][i + 1]];
  return out.setRGB(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
}

/** Warna langit cerah ke arah ini. */
export const clearSky = Fn(([dir]: [Node<'vec3'>]) => {
  const flat = normalize(dir.xz.add(vec2(1e-5, 0))), sun = normalize(env.sun.xz), high = clamp(dir.y, 0.003, 1);
  // asin kecil dan besar cukup didekati: tabel memakai akar tinggi pandangan.
  const across = acos(clamp(dot(flat, sun), -0.9999, 0.9999)).div(Math.PI), up = sqrt(float(1).sub(acos(high).div(Math.PI / 2)));
  const at = vec3(across, max(up, 0), 0).mul(N - 1).add(0.5).div(N);
  return texture3D(table, vec3(at.xy, sunAt)).level(float(0)).rgb;
});
