import type { DepthTexture, DirectionalLightShadow, Node } from 'three/webgpu';
import { Fn, clamp, cos, cross, dot, float, fract, max, mix, normalWorldGeometry, normalize, screenCoordinate, sin, texture, uniform, vec2, vec3 } from 'three/tsl';
import { env } from '../core/env.ts';

/** Kedalaman peta bayangan dalam meter; sama dengan far - near kamera bayangan di Atmosphere. */
export const SHADOW_DEPTH = 419;
/** Satu meter dalam koordinat peta bayangan, dan lebar satu titik peta dalam meter. */
const perMetre = uniform(1 / 84), texel = uniform(0.08);
export function spread(range: number, size: number): void { perMetre.value = 1 / (range * 2); texel.value = (range * 2) / size; }

interface Inputs { depthTexture: DepthTexture; shadowCoord: Node<'vec3'>; shadow: DirectionalLightShadow }
/**
 * Bayangan bertepi lembut seperti aslinya: tajam di dekat benda, melebar makin jauh dari benda penghalangnya
 * (bayangan kaki tegas, bayangan atap dan pohon kabur). Lebarnya ditaksir dari berapa banyak penghalang yang
 * jaraknya lebih dari 1,2 m dan 6 m, hanya dengan sampler pembanding, jadi jalan di WebGPU dan WebGL2.
 */
export const softShadow = (near: number, taps: number) => Fn(([{ depthTexture, shadowCoord }]: [Inputs], builder: { renderer: { reversedDepthBuffer: boolean } }) => {
  const toLight = (builder.renderer.reversedDepthBuffer ? 1 : -1) / SHADOW_DEPTH;
  // Kemiringan permukaan dilihat dari matahari, supaya cuplikan melebar tidak menggelapkan permukaannya sendiri.
  const sun = env.sun, right = normalize(cross(vec3(0, 1, 0), sun)), up = cross(sun, right), n = normalWorldGeometry, face = max(dot(n, sun), 0.12);
  const lean = clamp(vec2(dot(n, right), dot(n, up)).div(face), vec2(-6), vec2(6)).toVar();
  const lit = (o: Node<'vec2'>, ahead: Node<'float'> | number) => texture(depthTexture, shadowCoord.xy.add(vec2(o.x, o.y.negate()).mul(perMetre))).compare(shadowCoord.z.sub(dot(o, lean).sub(ahead).mul(toLight))) as unknown as Node<'float'>;
  const spin = fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))))).mul(6.2832).toVar();
  const disk = (i: number, count: number) => { const a = spin.add(i * 2.39996); return vec2(cos(a), sin(a)).mul(Math.sqrt((i + 0.5) / count)); };
  let beyond: Node<'float'> = float(0), high: Node<'float'> = float(0);
  for (let i = 0; i < near; i++) { const o = disk(i, near).mul(0.42); beyond = beyond.add(float(1).sub(lit(o, 1.2))); if (near > 3) high = high.add(float(1).sub(lit(o, 6))); }
  const width = mix(texel.mul(0.75), float(0.25), beyond.div(near)).add(high.div(near).mul(0.20)).toVar();
  let sum: Node<'float'> = float(0);
  for (let i = 0; i < taps; i++) sum = sum.add(lit(disk(i, taps).mul(width), width.mul(0.35)));
  return sum.div(taps);
});
