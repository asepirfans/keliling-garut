import {
  BufferAttribute, BufferGeometry, DataTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshLambertNodeMaterial,
  MeshStandardNodeMaterial, RGBAFormat, type Node, type Texture,
} from 'three/webgpu';
import { If, dFdx, dFdy, Fn, cameraPosition, clamp, color, dot, float, floor, fract, fwidth, int, length, max, mix, normalWorldGeometry, normalize, positionWorld, sin, smoothstep, texture, transformNormalToView, vec2, vec3,
} from 'three/tsl';
import type { Terrain } from '../../shared/heightfield.ts';
import { env } from '../core/env.ts';
import { sharedNoise } from '../core/noise.ts';
import { layer, type Layer } from './citytex.ts';
import { hollow } from './luar.ts';
import { reflects } from '../core/pantul.ts';
import { grit } from './butir.ts';
import type { World } from './data.ts';

const HALF = 600;
const CELL = 10;
const RINGS = 50;
const FAR_RADIUS = 30000;

/** Normal lereng dari DEM 60 m. Memberi detail punggungan tanpa menambah segitiga. */
function slopeTexture(terrain: Terrain): DataTexture {
  const { far } = terrain;
  const n = far.size - 1;
  const data = new Uint8Array(n * n * 4);
  const s = far.size, d = far.data, k = far.unit / (2 * far.step);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const c = j * s + i;
      const nx = -(d[c + (i < n ? 1 : 0)] - d[c - (i ? 1 : 0)]) * k, nz = -(d[c + s] - d[c - (j ? s : 0)]) * k;
      const inv = 1 / Math.sqrt(nx * nx + 1 + nz * nz), o = (j * n + i) * 4;
      data[o] = (nx * inv * 0.5 + 0.5) * 255; data[o + 1] = (inv * 0.5 + 0.5) * 255; data[o + 2] = (nz * inv * 0.5 + 0.5) * 255; data[o + 3] = 255;
    }
  }
  const t = new DataTexture(data, n, n, RGBAFormat);
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

export function createGround({ terrain, surface, cover, map, city: tex }: World): Group {
  const noise = sharedNoise();
  const n = (scale: number) => texture(noise, positionWorld.xz.div(scale));

  /** Warna bentang alam generik menurut tinggi dan kemiringan. Bukan data tutupan lahan. */
  const landscape = Fn(([slope]: [Node<'float'>]) => {
    const h = positionWorld.y;
    const patch = n(2300).r.mul(0.6).add(n(610).g.mul(0.4));
    const fields = mix(color(0x6f7c45), color(0x8c8a58), smoothstep(0.4, 0.62, patch));
    const forest = mix(color(0x2f4229), color(0x445a35), smoothstep(0.35, 0.65, patch));
    const wooded = clamp(smoothstep(250, 750, h.add(patch.mul(300))).add(smoothstep(0.12, 0.3, slope)), 0, 1);
    return mix(fields, forest, wooded);
  });

  // --- Tanah kota
  const uv = positionWorld.xz.div(map.masks.half * 2).add(0.5);
  const inside = float(1).sub(smoothstep(map.masks.half - 14, map.masks.half - 6, max(positionWorld.x.abs(), positionWorld.z.abs())));
  const dist = (t: Texture) => texture(t, uv).xyz.sub(128 / 255).mul((255 / 127) * map.masks.range);
  const edge = (d: Node<'float'>, soft = 0.08) => {
    const w = max(fwidth(d), soft);
    return smoothstep(w.negate(), w, d).mul(inside);
  };

  const city = new MeshStandardNodeMaterial({ metalness: 0 });
  const s = dist(surface).toVar();
  const c = dist(cover).toVar();
  const fine = n(3.1).toVar();
  const broad = n(47).toVar();
  const water = edge(c.y);
  const asphalt = edge(s.x);
  // Bahan foto; dua skala dicampur supaya pengulangan ubin tidak terlihat.
  const xz = positionWorld.xz;
  // Turunan letak dihitung sekali di luar percabangan: bahan yang tidak tampak di titik ini tidak perlu dibaca sama sekali.
  const du = dFdx(xz).toVar(), dv = dFdy(xz).toVar();
  const pick = (n: Layer, size: number) => texture(tex.color, xz.div(size)).depth(int(layer(n))).grad(du.div(size), dv.div(size));
  const bumps = (n: Layer, size: number) => texture(tex.detail, xz.div(size)).depth(int(layer(n))).grad(du.div(size), dv.div(size));
  const two = smoothstep(0.35, 0.65, broad.g).toVar();
  const blend = (n: Layer, size: number) => mix(pick(n, size), pick(n, size * 3.7), two).rgb;
  const grassy = edge(c.x, 0.25), paved = edge(s.y), railed = edge(c.z);
  // Trotoar conblock mengapit badan jalan selebar kira-kira 1,6 m.
  const kerb = smoothstep(-1.75, -1.6, s.x).mul(float(1).sub(asphalt)).mul(inside);
  const walkway = max(paved, kerb.mul(smoothstep(0.30, 0.42, broad.b)));
  const lip = smoothstep(-0.16, -0.12, s.x).mul(float(1).sub(asphalt)).mul(inside);
  const crack = smoothstep(0.56, 0.64, n(37).a);
  // Genangan, riak, dan air hanya dihitung kalau memang ada.
  const hanya = (on: Node<'bool'>, f: () => Node<'vec2'>): Node<'vec2'> => Fn(() => { const o = vec2(0).toVar(); If(on, () => { o.assign(f()); }); return o; })();
  const dx9 = dFdx(xz).div(9), dy9 = dFdy(xz).div(9);
  const puddle = hanya(env.wet.greaterThan(0.36), () => vec2(smoothstep(0.615, 0.70, n(9).grad(dx9, dy9).r).mul(smoothstep(0.35, 0.9, env.wet)).mul(max(asphalt, walkway)), 0)).x;
  const grain = grit();
  const wild = smoothstep(0.54, 0.66, n(13).g).mul(0.75), hue = smoothstep(0.42, 0.58, n(83).r), worn = float(1).sub(smoothstep(0.62, 0.64, n(29).a).mul(0.3));
  const near = float(1).sub(smoothstep(18, 60, positionWorld.sub(cameraPosition).length()));
  const SEE = 0.004, FULL = 0.996;
  city.colorNode = Fn(() => {
    const out = vec3(0.1).toVar(), road = asphalt.toVar(), walk = walkway.toVar(), grass = grassy.toVar(), rough = crack.toVar(), edgeTar = smoothstep(0, 0.55, s.x.add(fine.a.mul(0.45)).sub(0.22)).toVar(), weed = wild.toVar(), rail = railed.toVar();
    If(road.lessThan(FULL).and(walk.lessThan(FULL)), () => {
      If(grass.lessThan(FULL), () => {
        out.assign(blend('tanah', 2.6).mul(vec3(0.72, 0.62, 0.50)).mul(broad.r.mul(0.5).add(0.62)));
        // Rumput liar tumbuh di tanah kosong.
        If(weed.greaterThan(SEE), () => { out.assign(mix(out, blend('rumput', 2.2).mul(0.8), weed)); });
      });
      If(grass.greaterThan(SEE), () => { out.assign(mix(out, blend('rumput', 2.4).mul(broad.g.mul(0.5).add(0.72)), grass)); });
      If(rail.greaterThan(SEE), () => { out.assign(mix(out, blend('tanah', 1.3).mul(0.62), rail)); });
    });
    If(walk.greaterThan(SEE).and(road.lessThan(FULL)), () => { out.assign(mix(out, pick('conblock', 1.7).rgb.mul(mix(vec3(0.82, 0.78, 0.74), vec3(1.05, 0.62, 0.48), hue)).mul(fine.g.mul(0.25).add(0.8)), walk)); });
    out.assign(mix(out, vec3(0.20, 0.19, 0.18).mul(fine.b.mul(0.3).add(0.8)), lip));
    If(road.greaterThan(SEE), () => {
      const tar = vec3(0.1).toVar();
      If(rough.lessThan(FULL), () => { tar.assign(blend('aspal', 3.4)); });
      If(rough.greaterThan(SEE), () => { tar.assign(mix(tar, pick('aspal_retak', 4.2).rgb, rough)); });
      tar.mulAssign(worn.mul(fine.b.mul(0.25).add(0.80)).mul(grain.tone));
      // Debu mengumpul di tepi aspal.
      If(edgeTar.lessThan(FULL), () => { tar.assign(mix(blend('tanah', 2.1).mul(vec3(0.46, 0.40, 0.33)), tar, edgeTar)); });
      out.assign(mix(out, tar, road));
    });
    out.assign(mix(out, color(0x4d4a36), water));
    out.mulAssign(mix(float(1), float(0.58), env.wet.mul(float(1).sub(water))));
    return vec3(out);
  })();
  const bump = Fn(() => {
    const out = vec3(0.5, 0.5, 0.82).toVar(), road = asphalt.toVar(), walk = walkway.toVar(), grass = grassy.toVar(), rough = crack.toVar(), hard = max(walk, road).toVar();
    If(near.greaterThan(0.01), () => {
      If(hard.lessThan(FULL), () => { If(grass.lessThan(FULL), () => { out.assign(bumps('tanah', 2.6).xyz); }); If(grass.greaterThan(SEE), () => { out.assign(mix(out, bumps('rumput', 2.4).xyz, grass)); }); });
      If(hard.greaterThan(SEE), () => {
        const h = bumps('conblock', 1.7).xyz.toVar();
        If(road.greaterThan(SEE), () => { const t = vec3(0.5).toVar(); If(rough.lessThan(FULL), () => { t.assign(bumps('aspal', 3.4).xyz); }); If(rough.greaterThan(SEE), () => { t.assign(mix(t, bumps('aspal_retak', 4.2).xyz, rough)); }); h.assign(mix(h, t, road)); });
        out.assign(mix(out, h, hard));
      });
      out.z.assign(mix(float(0.82), out.z, near));
    });
    return out;
  })().toVar();
  const flatten = near.mul(float(1).sub(max(puddle, water))).mul(0.9);
  const wave = hanya(water.greaterThan(0.01), () => vec2(n(2.3).level(float(0)).r.sub(0.5), n(1.9).level(float(0)).g.sub(0.5)).mul(water).mul(0.25));
  // Riak hujan: cincin yang melebar di sel-sel acak, hanya dekat pemain dan di permukaan berair.
  const ring = (scale: number, shift: number) => {
    const cell = xz.mul(scale), id = floor(cell), rnd = fract(sin(dot(id, vec2(127.1, 311.7)).add(shift)).mul(43758.5453));
    const age = fract(env.time.mul(1.15).add(rnd)), q = fract(cell).sub(0.5).sub(vec2(rnd.sub(0.5), fract(rnd.mul(7.7)).sub(0.5)).mul(0.5)), d = q.length();
    const wave = sin(d.sub(age.mul(0.42)).mul(62)).mul(smoothstep(0.07, 0, d.sub(age.mul(0.42)).abs())).mul(float(1).sub(age));
    return q.div(d.max(0.01)).mul(wave);
  };
  const ripple = hanya(env.rain.greaterThan(0.01), () => ring(2.6, 0).add(ring(3.9, 3.1)).mul(env.rain).mul(max(puddle, water.mul(0.7), asphalt.mul(0.3))).mul(float(1).sub(smoothstep(8, 20, positionWorld.sub(cameraPosition).length()))).mul(0.55));
  const lean = bump.xy.mul(2).sub(1).mul(flatten).add(grain.lean.mul(asphalt).mul(float(1).sub(puddle))).add(wave).add(ripple);
  // Tanah selalu menghadap ke atas, jadi normal tekstur langsung dipetakan ke sumbu X dan Z dunia.
  city.normalNode = transformNormalToView(normalize(normalWorldGeometry.add(vec3(lean.x, 0, lean.y.negate()))));
  city.roughnessNode = mix(mix(mix(bump.z, float(0.85), asphalt.mul(0.7)), bump.z.mul(mix(float(0.78), float(0.42), max(asphalt, walkway))), env.wet), float(0.04), max(puddle, water));
  // Aspal basah memantul samar, genangan dan air memantul jelas; conblock dan tanah hampir tidak.
  reflects(city, max(max(puddle.mul(0.92), water.mul(0.8)), env.wet.mul(max(asphalt.mul(0.46), walkway.mul(0.26)))));

  // --- Latar pegunungan
  const back = new MeshLambertNodeMaterial();
  const farHalf = terrain.far.half;
  const slopeSample = texture(slopeTexture(terrain), positionWorld.xz.div(farHalf * 2).add(vec2(0.5))).xyz.mul(2).sub(1);
  const farNormal = normalize(mix(normalWorldGeometry, slopeSample, smoothstep(700, 1600, length(positionWorld.xz)))).toVar();
  back.normalNode = transformNormalToView(farNormal);
  back.maskNode = max(positionWorld.x.sub(hollow.x).abs(), positionWorld.z.sub(hollow.y).abs()).greaterThan(hollow.z);
  back.colorNode = landscape(float(1).sub(farNormal.y));

  const group = new Group();
  for (let q = 0; q < 4; q++) group.add(new Mesh(cityGeometry(terrain, (q % 2) * HALF - HALF, Math.floor(q / 2) * HALF - HALF), city));
  for (const g of ringGeometries(terrain, 12)) group.add(new Mesh(g, back));
  // Digambar setelah bangunan dan orang: bagian yang tertutup tidak dihitung.
  group.children.forEach((m, i) => { m.renderOrder = i < 4 ? 1 : 3; m.receiveShadow = i < 4; m.matrixAutoUpdate = false; });
  return group;
}

function cityGeometry(terrain: Terrain, x0: number, z0: number): BufferGeometry {
  const n = HALF / CELL;
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const x = x0 + i * CELL, z = z0 + j * CELL;
      pos.push(x, terrain.ground(x, z), z);
      nor.push(...slope(terrain, x, z, CELL));
      if (i < n && j < n) {
        const a = j * (n + 1) + i, b = a + n + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  return geometry(pos, nor, idx);
}

function slope(t: Terrain, x: number, z: number, e: number): [number, number, number] {
  const nx = (t.ground(x - e, z) - t.ground(x + e, z)) / (2 * e), nz = (t.ground(x, z - e) - t.ground(x, z + e)) / (2 * e);
  const l = Math.hypot(nx, 1, nz);
  return [nx / l, 1 / l, nz / l];
}

function geometry(pos: number[], nor: number[], idx: number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/**
 * Cincin dari tepi kota sampai 30 km. Cincin pertama memakai titik yang persis sama dengan tepi kisi kota,
 * jadi tidak ada celah di sambungan. Jaraknya membesar, jadi segitiga di layar kira-kira seragam.
 */
function ringGeometries(terrain: Terrain, sectors: number): BufferGeometry[] {
  const side = (2 * HALF) / CELL, count = side * 4;
  const start = Array.from({ length: count }, (_, i): [number, number] => {
    const t = (i % side) * CELL;
    return ([[-HALF + t, -HALF], [HALF, -HALF + t], [HALF - t, HALF], [-HALF, HALF - t]] as [number, number][])[Math.floor(i / side)];
  });
  const point = (ring: number, i: number): [number, number] => {
    const [x, z] = start[i % count];
    if (ring === 0) return [x, z];
    const t = ring / RINGS, r = Math.hypot(x, z);
    const scale = Math.pow(FAR_RADIUS / HALF, t);
    const round = Math.min(1, t * 3); // persegi perlahan menjadi lingkaran
    const k = scale * (1 - round + (round * HALF) / r);
    return [x * k, z * k];
  };
  const per = count / sectors;
  return Array.from({ length: sectors }, (_, s) => {
    const pos: number[] = [], nor: number[] = [], idx: number[] = [];
    for (let ring = 0; ring <= RINGS; ring++) {
      for (let i = 0; i <= per; i++) {
        const [x, z] = point(ring, s * per + i);
        pos.push(x, terrain.ground(x, z), z);
        nor.push(...slope(terrain, x, z, ring < 20 ? CELL : 120));
        if (ring < RINGS && i < per) {
          const a = ring * (per + 1) + i, b = a + per + 1;
          idx.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    }
    return geometry(pos, nor, idx);
  });
}
