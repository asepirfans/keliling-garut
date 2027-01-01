import { DataTexture, LinearMipmapLinearFilter, RepeatWrapping, type Node, type Texture } from 'three/webgpu';
import { cameraPosition, float, mix, positionWorld, smoothstep, texture } from 'three/tsl';
import { loadTexture } from '../core/assets.ts';

const blank = new DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
blank.needsUpdate = true;
const stones = texture(blank as Texture);

/** Butiran kerikil aspal dari foto (Poly Haven, CC0): RG arah, B terang. Hanya dekat kamera. */
export async function loadGrit(): Promise<void> {
  const t = await loadTexture('textures/butir.webp');
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  stones.value = t;
}
export function grit(): { lean: Node<'vec2'>; tone: Node<'float'> } {
  const s = stones.sample(positionWorld.xz.div(1.35)), near = float(1).sub(smoothstep(6, 26, positionWorld.sub(cameraPosition).length()));
  return { lean: s.rg.mul(2).sub(1).mul(near).mul(0.85), tone: mix(float(1), s.b.mul(1.5).add(0.25), near.mul(0.75)) };
}
