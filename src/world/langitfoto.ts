import { DataTexture, LinearFilter, RepeatWrapping, SRGBColorSpace, Vector4, type Node, type Texture } from 'three/webgpu';
import { Fn, acos, atan, clamp, float, select, texture, uniform, vec2, vec3 } from 'three/tsl';
import { lepas, loadTexture } from '../core/assets.ts';
import { hemat } from '../core/berkas.ts';

/**
 * Langit dari tiga foto HDRI (Poly Haven, CC0; disusun oleh tools/langit-foto/susun.py): siang berawan, matahari rendah,
 * dan mendung. Tiap foto diputar dan direntang sampai mataharinya tepat di posisi matahari game.
 */
const SHOTS = [{ u: 0.595, up: 47.9 / 90, gain: 0.58 }, { u: 0.613, up: 4.7 / 90, gain: 0.5 }, { u: 0.467, up: 34.7 / 90, gain: 0.62 }] as const;
const RANGE = 6, ROWS = 512;
/** x geser putaran, y tinggi matahari game, z tinggi matahari foto (0-1 = 0-90 derajat), w bobot. */
const aim = SHOTS.map((s) => uniform(new Vector4(0, s.up, s.up, 0)));
const blank = new DataTexture(new Uint8Array([128, 140, 160, 255]), 1, 1);
blank.needsUpdate = true;
const strip = texture(blank as Texture);

export async function loadPhotoSky(): Promise<void> {
  const t = await loadTexture('textures/langit.webp', hemat ? 0.5 : 1); lepas(t);
  t.wrapS = RepeatWrapping;
  t.minFilter = t.magFilter = LinearFilter;
  t.generateMipmaps = false;
  t.colorSpace = SRGBColorSpace;
  t.needsUpdate = true;
  strip.value = t;
}

/** Arah matahari dan bobot tiap foto. */
export function aimPhoto(sun: { x: number; y: number; z: number }, day: number, low: number, dull: number): void {
  const turn = Math.atan2(sun.z, sun.x) / (Math.PI * 2), up = (Math.asin(Math.min(Math.max(sun.y, 0.02), 0.999)) / Math.PI) * 2;
  SHOTS.forEach((s, i) => {
    const v = aim[i].value as Vector4;
    v.set(s.u - turn, i === 2 ? s.up : Math.max(up, i ? 0.03 : 0.14), s.up, [day, low, dull][i]);
  });
}

/** Warna langit foto ke arah ini, sudah dalam skala cahaya adegan. */
export const photoSky = Fn(([dir]: [Node<'vec3'>]) => {
  const around = atan(dir.z, dir.x).div(Math.PI * 2), high = float(1).sub(acos(clamp(dir.y, 0.001, 0.9999)).div(Math.PI / 2)).toVar();
  let sum: Node<'vec3'> = vec3(0);
  SHOTS.forEach((s, i) => {
    const a = aim[i], at = select(high.lessThan(a.y), high.mul(a.z).div(a.y), a.z.add(high.sub(a.y).mul(float(1).sub(a.z)).div(float(1).sub(a.y))));
    const v = clamp(float(1).sub(at), 0.6 / ROWS, 1 - 0.6 / ROWS).add(i).div(3);
    sum = sum.add(strip.sample(vec2(around.add(a.x), v)).level(float(0)).rgb.mul(RANGE * s.gain).mul(a.w));
  });
  return sum;
});
/** Tebal awan dari foto mendung, untuk langit malam. */
export const cloudVeil = Fn(([dir]: [Node<'vec3'>]) => {
  const v = clamp(acos(clamp(dir.y, 0.001, 0.9999)).div(Math.PI / 2), 0.6 / ROWS, 1 - 0.6 / ROWS).add(2).div(3);
  return strip.sample(vec2(atan(dir.z, dir.x).div(Math.PI * 2), v)).level(float(0)).g.mul(RANGE);
});
