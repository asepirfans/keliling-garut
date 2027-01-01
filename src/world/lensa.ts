import { Vector3, type Node, type PerspectiveCamera } from 'three/webgpu';
import { Break, Fn, If, Loop, cos, dot, float, fract, getScreenPosition, getViewPosition, length, max, min, mix, saturate, screenCoordinate, screenSize, screenUV, sin, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { before, project, toWorld, unproject } from './gerak.ts';

type Tap = { sample(uv: Node<'vec2'>): { level(l: Node<'float'>): Node<'vec4'> } & Node<'vec4'> };
/** Jarak titik tajam (m) dan besar bukaan: garis tengah lingkar kabur di tak hingga, sebagai bagian tinggi layar. 0 = mati. */
const sharpAt = uniform(3), aperture = uniform(0);
/** Bagian bingkai selama rana terbuka (180 derajat = 0,5). */
const open = uniform(0);
/** Bayangan kontak: arah cahaya di ruang pandang dan kuatnya. */
const toward = uniform(new Vector3(0, 1, 0)), touch = uniform(0);

const aim = new Vector3();
/** Atur lensa sebelum menggambar. `mm` dihitung dari sudut pandang kamera, jadi latar makin lebur di lensa panjang. */
export function lens(camera: PerspectiveCamera, focus: number, amount: number, light: Vector3, contact: number): void {
  const mm = 12 / Math.tan((camera.fov * Math.PI) / 360), f = Math.max(focus, 0.4) * 1000;
  sharpAt.value = Math.max(focus, 0.4);
  aperture.value = amount > 0.01 ? Math.min((mm * mm) / 1.8 / (f - mm) / 24, 0.075) * amount : 0;
  open.value = amount > 0.01 ? 0.5 : 0;
  touch.value = contact;
  (toward.value as Vector3).copy(aim.copy(light).transformDirection(camera.matrixWorldInverse));
}

const noise = (shift: number) => fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy.add(shift), vec2(0.06711056, 0.00583715)))));
const deep = (depth: Tap, at: Node<'vec2'>) => (getViewPosition(at, depth.sample(at).r, unproject) as Node<'vec3'>).z.negate();
/** Jari-jari lingkar kabur dalam piksel. */
const blur = (z: Node<'float'>) => min(z.sub(sharpAt).abs().div(max(z, 0.05)), 3).mul(aperture).mul(screenSize.y).mul(0.5).min(26);

/**
 * Latar lebur seperti lensa 85 mm: cuplikan menyebar spiral di cakram, warna latar tidak boleh bocor ke tokoh yang tajam
 * (cara kumpul satu lintasan dari Dennis Gustafsson). Setiap cuplikan juga digeser di sepanjang gerak kamera, jadi
 * blur geraknya ikut di lintasan yang sama.
 */
export const bokeh = (base: Node<'vec3'>, colour: Tap, depth: Tap, taps: number) => Fn(() => {
  const out = vec3(base).toVar();
  If(aperture.greaterThan(0.0001), () => {
    const z = deep(depth, screenUV).toVar(), own = blur(z).toVar(), px = vec2(1).div(vec2(screenSize)), spin = noise(0).mul(6.28318).toVar();
    const world = toWorld.mul(vec4(getViewPosition(screenUV, depth.sample(screenUV).r, unproject) as Node<'vec3'>, 1)).xyz, old = getScreenPosition(before.mul(vec4(world, 1)).xyz, project) as Node<'vec2'>;
    const raw = screenUV.sub(old).mul(open).toVar(), move = raw.mul(float(0.03).div(max(length(raw), 0.03))).toVar();
    const sum = colour.sample(screenUV).level(float(0)).rgb.min(vec3(5)).toVar(), n = float(1).toVar(), reach = float(max(blur(float(400)), blur(float(0.6)).mul(0.5))).toVar();
    Loop(taps, ({ i }: { i: Node<'int'> }) => {
      const k = float(i).add(noise(13)).div(taps), r = k.sqrt().mul(reach), a = float(i).mul(2.39996).add(spin);
      const at = screenUV.add(vec2(cos(a), sin(a)).mul(r).mul(px)).add(move.mul(fract(float(i).mul(0.618).add(noise(7))).sub(0.5))).clamp(0.001, 0.999).toVar();
      const there = deep(depth, at).toVar(), size = blur(there).toVar();
      If(there.greaterThan(z.add(0.05)), () => { size.assign(min(size, own.mul(2))); });
      const w = smoothstep(r.sub(0.75), r.add(0.75), size.add(0.5));
      sum.addAssign(mix(sum.div(n), colour.sample(at).level(float(0)).rgb.min(vec3(5)), w)); n.addAssign(1);
    });
    out.assign(sum.div(n));
  });
  return out;
})();
/** 1 di bidang tajam, 0 di latar yang lebur: dipakai supaya oklusi sudut tidak menggambar garis tajam di latar kabur. */
export const crisp = (depth: Tap) => float(1).sub(saturate(blur(deep(depth, screenUV)).sub(1).div(3)));

/** Bayangan kontak: sinar pendek ke arah cahaya di gambar kedalaman; menangkap dagu ke leher, rambut ke dahi, dan lipatan baju. */
export const contact = (depth: Tap, steps: number) => Fn(() => {
  const shade = float(1).toVar();
  If(touch.greaterThan(0.01), () => {
    const p = (getViewPosition(screenUV, depth.sample(screenUV).r, unproject) as Node<'vec3'>).toVar(), z = p.z.negate().toVar();
    If(z.lessThan(9), () => {
      const from = noise(3).mul(0.7).add(0.15).toVar(), skin = z.mul(0.0012).add(0.004).toVar(), hit = float(0).toVar();
      Loop(steps, ({ i }: { i: Node<'int'> }) => {
        const k = float(i).add(from).add(0.3).div(steps), q = p.add(toward.mul(k.mul(k).mul(0.17).add(0.004))).toVar(), at = (getScreenPosition(q, project) as Node<'vec2'>).toVar();
        const gap = q.z.negate().sub(deep(depth, at));
        If(gap.greaterThan(skin).and(gap.lessThan(0.11)), () => { hit.assign(float(1).sub(k.mul(k).mul(0.75))); Break(); });
      });
      shade.assign(float(1).sub(hit.mul(touch).mul(float(1).sub(smoothstep(6, 9, z)))));
    });
  });
  return shade;
})();
