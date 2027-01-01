import { Matrix4, Vector3, type Node, type PerspectiveCamera } from 'three/webgpu';
import { Break, Fn, If, Loop, abs, dot, float, fract, getScreenPosition, getViewPosition, length, max, mix, normalize, pow, reflect, saturate, screenCoordinate, screenSize, screenUV, smoothstep, step, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { env } from '../core/env.ts';
import { sharedNoise } from '../core/noise.ts';

type Tap = { sample(uv: Node<'vec2'>): { level(l: Node<'float'>): Node<'vec4'> } & Node<'vec4'> };
export const project = uniform(new Matrix4()), unproject = uniform(new Matrix4()), toWorld = uniform(new Matrix4()), before = uniform(new Matrix4());
const toView = uniform(new Matrix4());
/** Kendaraan yang diikuti kamera tetap tajam: titik tengah dan jari-jarinya. */
const focus = uniform(new Vector3(0, -1e4, 0)), focusSize = uniform(2);
/** Lama rana terbuka dibagi lama bingkai; 0 = tanpa blur. */
const shutter = uniform(0);
/** 1 kalau pantulan dinyalakan di setelan. */
export const mirror = uniform(1);

const last = new Matrix4(), eye = new Vector3(), eyeBefore = new Vector3();
let ready = false;
/** Catat gerak kamera sejak bingkai lalu. Dipanggil tepat sebelum menggambar. */
export function follow(camera: PerspectiveCamera, amount: number, at: { x: number; y: number; z: number } | null, size: number): void {
  camera.updateMatrixWorld();
  camera.getWorldPosition(eye);
  const jumped = !ready || eye.distanceTo(eyeBefore) > 5;
  (project.value as Matrix4).copy(camera.projectionMatrix); (unproject.value as Matrix4).copy(camera.projectionMatrixInverse);
  (toWorld.value as Matrix4).copy(camera.matrixWorld); (toView.value as Matrix4).copy(camera.matrixWorldInverse);
  (before.value as Matrix4).copy(jumped ? camera.matrixWorldInverse : last);
  last.copy(camera.matrixWorldInverse); eyeBefore.copy(eye); ready = true;
  shutter.value = jumped ? 0 : amount;
  if (at) (focus.value as Vector3).set(at.x, at.y, at.z); else (focus.value as Vector3).set(0, -1e4, 0);
  focusSize.value = size;
}

const ign = (shift: number) => fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy.add(shift), vec2(0.06711056, 0.00583715)))));
const viewAt = (depth: Tap, at: Node<'vec2'>) => getViewPosition(at, depth.sample(at).r, unproject) as Node<'vec3'>;
const sharp = (world: Node<'vec3'>) => float(1).sub(smoothstep(focusSize, focusSize.add(0.7), length(world.sub(focus)))).mul(step(focus.y.sub(0.82), world.y));

/**
 * Blur gerak dari gerak kamera: tiap titik dicari letaknya di layar pada bingkai lalu, lalu warna diratakan di sepanjang
 * jalurnya. Yang dekat dan di pinggir jalan paling kabur; motor pemain dan gunung tetap tajam.
 */
export const motionBlur = (colour: Tap, depth: Tap, taps: number) => Fn(() => {
  const out = colour.sample(screenUV).level(float(0)).rgb.toVar();
  If(shutter.greaterThan(0.01), () => {
    const world = toWorld.mul(vec4(viewAt(depth, screenUV), 1)).xyz.toVar(), old = getScreenPosition(before.mul(vec4(world, 1)).xyz, project) as Node<'vec2'>;
    const raw = screenUV.sub(old).mul(shutter).toVar(), size = length(raw).toVar();
    const step0 = raw.mul(float(0.05).div(max(size, 0.05))).mul(float(1).sub(sharp(world))).toVar();
    If(length(step0).greaterThan(0.0012), () => {
      const sum = out.toVar(), weight = float(1).toVar(), start = ign(0).sub(0.5);
      for (let i = 0; i < taps; i++) {
        const at = screenUV.sub(step0.mul(start.add(i + 0.5).div(taps).sub(0.5))).clamp(0.001, 0.999);
        // Cuplikan yang jatuh di kendaraan pemain dibuang, supaya warnanya tidak terseret ke latar.
        const w = float(1).sub(sharp(toWorld.mul(vec4(viewAt(depth, at), 1)).xyz));
        sum.addAssign(colour.sample(at).level(float(0)).rgb.mul(w)); weight.addAssign(w);
      }
      out.assign(sum.div(weight));
    });
  });
  return out;
})();

/**
 * Pantulan layar: dari titik yang ditandai memantul (lihat core/pantul.ts), sinar ditelusuri di gambar yang sudah jadi
 * sampai mengenai benda. Kalau meleset, pantulan langit dari material tetap terpakai.
 */
export const screenReflection = (base: Node<'vec3'>, colour: Tap, depth: Tap, steps: number) => Fn(() => {
  const out = base.toVar(), power = float(1).sub(colour.sample(screenUV).level(float(0)).a).mul(mirror).toVar();
  If(power.greaterThan(0.04), () => {
    const from = viewAt(depth, screenUV).toVar(), world = toWorld.mul(vec4(from, 1)).xyz.toVar(), away = normalize(from).toVar(), far = length(from);
    // Lantai ruangan (x > 6000) licin. Permukaan basah tidak rata: kemiringan kecil dari derau, lebih kasar di aspal daripada di genangan, beriak saat hujan.
    const rough = mix(float(1).sub(power), float(0.16), step(6000, world.x)), a = texture(sharedNoise(), world.xz.div(1.9).add(env.time.mul(env.rain).mul(0.05))).level(float(0)).rg.sub(0.5), b = texture(sharedNoise(), world.xz.div(0.42)).level(float(0)).ba.sub(0.5);
    const tilt = a.mul(rough.mul(0.05).add(env.rain.mul(0.02))).add(b.mul(rough.mul(0.05))).add(vec2(ign(3), ign(11)).sub(0.5).mul(rough.mul(0.012)));
    const n = normalize(toView.mul(vec4(normalize(vec3(tilt.x, 1, tilt.y)), 0)).xyz), ray = normalize(reflect(away, n)).toVar();
    const reach = float(0).toVar(), t = float(0.18).mul(ign(5).mul(0.16).add(0.9)).toVar(), prior = float(0).toVar(), grow = 1 + 1.68 * Math.pow(steps, -0.5);
    Loop(steps, () => {
      const p = from.add(ray.mul(t)).toVar(), at = (getScreenPosition(p, project) as Node<'vec2'>).toVar();
      If(p.z.greaterThan(-0.1).or(at.x.lessThan(0)).or(at.x.greaterThan(1)).or(at.y.lessThan(0)).or(at.y.greaterThan(1)), () => { Break(); });
      const gap = viewAt(depth, at).z.sub(p.z);
      If(gap.greaterThan(0.015).and(gap.lessThan(t.mul(0.35).add(0.35))), () => { reach.assign(t); Break(); });
      prior.assign(t); t.mulAssign(grow);
    });
    If(reach.greaterThan(0), () => {
      const lo = prior.toVar(), hi = reach.toVar();
      for (let i = 0; i < 4; i++) {
        const mid = lo.add(hi).mul(0.5).toVar(), p = from.add(ray.mul(mid)).toVar(), gap = viewAt(depth, getScreenPosition(p, project) as Node<'vec2'>).z.sub(p.z);
        If(gap.greaterThan(0), () => { hi.assign(mid); }).Else(() => { lo.assign(mid); });
      }
      const at = (getScreenPosition(from.add(ray.mul(hi)), project) as Node<'vec2'>).toVar(), smear = vec2(0, rough.mul(0.016).mul(saturate(hi.div(far.add(1))).add(0.15)));
      // Cuplikan sekitar hanya dihitung kalau kedalamannya sama dengan benda yang kena; kabel tipis di depan langit gugur.
      const deep = from.z.add(ray.z.mul(hi)), slack = hi.mul(0.08).add(0.45), px = vec2(1.5).div(vec2(screenSize));
      const solid = (o: Node<'vec2'>) => step(viewAt(depth, at.add(o)).z.sub(deep).abs(), slack);
      const mid = solid(vec2(px.x, 0)).mul(solid(vec2(px.x.negate(), 0))), up = solid(smear), down = solid(smear.negate()), weight = mid.mul(0.4).add(up.mul(0.3)).add(down.mul(0.3)).toVar();
      const seen = colour.sample(at).level(float(0)).rgb.mul(mid.mul(0.4)).add(colour.sample(at.add(smear)).level(float(0)).rgb.mul(up.mul(0.3))).add(colour.sample(at.sub(smear)).level(float(0)).rgb.mul(down.mul(0.3))).div(weight.max(0.01));
      const rim = abs(at.sub(0.5)), fade = smoothstep(0.5, 0.42, rim.x).mul(smoothstep(0.5, 0.45, rim.y));
      // Fresnel: makin mendatar pandangannya, makin kuat pantulannya.
      const strength = mix(float(0.26), float(1), pow(float(1).sub(saturate(dot(away.negate(), n))), 3)).mul(power).mul(fade).mul(smoothstep(0.25, 0.7, weight));
      out.assign(mix(out, seen.min(vec3(6)), saturate(strength)));
    });
  });
  return out;
})();
