import { BufferAttribute, BufferGeometry, Color, MeshStandardNodeMaterial, ShapeUtils, Vector2, type Node } from 'three/webgpu';
import { Break, Fn, If, Loop, attribute, cameraPosition, color, dFdx, dFdy, dot, exp, float, fract, max, mix, normalMap, normalWorldGeometry, normalize, positionWorld, pow, saturate, select, smoothstep, step, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import type { Building } from '../../shared/map-types.ts';
import type { Terrain } from '../../shared/heightfield.ts';
import { env } from '../core/env.ts';
import { reflects } from '../core/pantul.ts';
import { layer, type CityTextures, type Layer } from './citytex.ts';

/** 1 = warnai bangunan menurut asal data tingginya. */
export const estimateView = uniform(0);

// Cat tembok umum rumah dan ruko. Bukan hasil pengamatan bangunan tertentu.
const WALLS = [0xf2ead8, 0xe9dfc6, 0xf6f1e6, 0xd9e3df, 0xe8cfae, 0xc9d8c2, 0xf0dcb4, 0xd5cfc4, 0xdfb59a, 0xb9cdd6, 0xefe6d6, 0xe3d3b8].map((c) => new Color(c));
const ROOFS = [0xb0745a, 0x8d5a48, 0xa57a62, 0x93705c, 0x7a5a4c].map((c) => new Color(c));
const SHOPS = [0x3b6ea8, 0xb0382c, 0x2f7d4f, 0xc98b2b, 0x5a5f66].map((c) => new Color(c));
const WHITE = new Color(1, 1, 1);
const BAY = 3, STOREY = 3.2, ROOF_TILE = 2.4;

/** Lapis tekstur yang punya jendela, pintu, atau roster menjorok. */
const CARVED = [layer('jendela'), layer('roster')], DEPTH = 0.3 * 1.5, DEEP = 0.15 * 1.5, STEPS = 8;

export function cityMaterial(tex: CityTextures): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ metalness: 0 });
  // info: x = lapis tekstur, y = tinggi perkiraan, z = acak per bangunan
  const info = attribute<'vec3'>('info', 'vec3'), paint = attribute<'vec3'>('paint', 'vec3');
  const at = info.x.add(0.5).floor().toInt(), base = uv();
  const ddx = dFdx(base), ddy = dFdy(base), px = dFdx(positionWorld), py = dFdy(positionWorld), away = cameraPosition.sub(positionWorld), far = away.length();
  const carved = step(CARVED[0] - 0.5, info.x).mul(step(info.x, CARVED[1] + 0.5));

  /**
   * Kedalaman muka bangunan: sinar pandang ditelusuri ke peta kedalaman, jadi kusen dan ambang menutupi kaca saat dilihat
   * dari samping. Hasil: xy = uv baru, z = kedalaman (0-1), w = teduh oleh ambang.
   */
  const carve = Fn(() => {
    const out = vec4(base, 0, 0).toVar();
    If(env.relief.mul(carved).greaterThan(0.5).and(far.lessThan(38)), () => {
      const n = normalWorldGeometry, det = ddx.x.mul(ddy.y).sub(ddy.x.mul(ddx.y)), s = float(1).div(select(det.abs().lessThan(1e-12), float(1e-12), det));
      const t = px.mul(ddy.y).sub(py.mul(ddx.y)).mul(s), b = py.mul(ddx.x).sub(px.mul(ddy.x)).mul(s); // meter per satuan uv
      const slide = (v: Node<'vec3'>): Node<'vec2'> => { const f = v.sub(n.mul(dot(v, n))).div(max(dot(v, n), 0.22)); return vec2(dot(f, t).div(max(dot(t, t), 1e-6)), dot(f, b).div(max(dot(b, b), 1e-6))); };
      const deep = (p: Node<'vec2'>): Node<'float'> => max(float(0.5).sub(texture(tex.detail, p).depth(at).level(float(1)).a), 0).mul(DEPTH);
      const into = slide(normalize(away)).negate(), fade = smoothstep(38, 26, far);
      const last = float(0).toVar(), lastGap = float(0).toVar(), hit = float(DEEP).toVar();
      Loop(STEPS, ({ i }) => {
        const d = float(i).add(1).div(STEPS).mul(DEEP), gap = deep(base.add(into.mul(d))).sub(d);
        If(gap.lessThanEqual(0), () => { hit.assign(mix(last, d, lastGap.div(max(lastGap.sub(gap), 1e-5)))); Break(); });
        last.assign(d); lastGap.assign(gap);
      });
      hit.mulAssign(fade);
      const p = base.add(into.mul(hit)), sun = slide(env.sun), dark = float(0).toVar();
      Loop(4, ({ i }) => { const k = float(i).add(1).div(4), d = hit.mul(float(1).sub(k)); dark.assign(max(dark, smoothstep(0.0, 0.02, d.sub(deep(p.add(sun.mul(hit.mul(k))))).sub(0.004)))); });
      out.assign(vec4(p, hit.div(DEEP), dark.mul(step(0.02, dot(n, env.sun))).mul(fade)));
    });
    return out;
  })().toVar();
  const c = texture(tex.color, carve.xy).depth(at).grad(ddx, ddy).toVar(), d = texture(tex.detail, carve.xy).depth(at).grad(ddx, ddy).toVar();
  const painted = saturate(c.a.mul(2).sub(1)), glowing = saturate(float(1).sub(c.a.mul(2))), glass = smoothstep(0.62, 0.76, glowing).mul(carved);
  // Jendela menyala tidak serempak: acak per bangunan dan per petak.
  const lit = saturate(fract(info.z.mul(7.3).add(base.x.floor().mul(0.37)).add(positionWorld.y.div(STOREY).floor().mul(0.61))).sub(0.35).mul(20));

  /** Ruangan semu di balik kaca: sinar pandang dipotongkan ke kotak ruangan 3 x 3 x 3,4 m berisi dinding, lantai, lemari, dan bingkai. */
  const room = Fn(() => {
    const out = vec3(0.16, 0.19, 0.21).toVar();
    If(glass.greaterThan(0.01).and(env.relief.greaterThan(0.5)).and(far.lessThan(30)), () => {
      const n = normalWorldGeometry, det = ddx.x.mul(ddy.y).sub(ddy.x.mul(ddx.y)), s = float(1).div(select(det.abs().lessThan(1e-12), float(1e-12), det));
      const t = normalize(px.mul(ddy.y).sub(py.mul(ddx.y)).mul(s)), b = normalize(py.mul(ddx.x).sub(px.mul(ddy.x)).mul(s)), v = normalize(away).negate();
      const ray = vec3(dot(v, t), dot(v, b).negate(), max(dot(v, n).negate(), 0.05)), f = fract(carve.xy), from = vec3(f.x.mul(3), float(1).sub(f.y).mul(3.2), 0);
      const side = step(vec3(0), ray), wall = side.mul(vec3(3, 3, 3.4)).sub(from).div(ray.add(side.mul(2).sub(1).mul(1e-4)));
      const way = wall.x.min(wall.y).min(wall.z), p = from.add(ray.mul(way)), r = fract(info.z.mul(91.7).add(base.x.floor().mul(0.713))), q = fract(r.mul(37.1));
      const paper = mix(mix(vec3(0.72, 0.66, 0.54), vec3(0.55, 0.66, 0.62), step(0.5, r)), vec3(0.70, 0.55, 0.46), step(0.75, q));
      const back = step(wall.z, way.add(1e-4)), floorHit = step(p.y, 0.03), roof = step(2.97, p.y), left = r.mul(1.6).add(0.2);
      const cupboard = back.mul(step(left, p.x)).mul(step(p.x, left.add(1.05))).mul(step(p.y, q.mul(0.8).add(1.2))), seam = smoothstep(0.02, 0.0, p.x.sub(left.add(0.52)).abs());
      const frame = back.mul(step(p.x.sub(q.mul(1.4).add(0.8)).abs(), 0.24)).mul(step(p.y.sub(2.05).abs(), 0.18));
      out.assign(mix(paper.mul(mix(float(0.72), float(1), back)), vec3(0.42, 0.33, 0.26), floorHit));
      out.assign(mix(out, vec3(0.85, 0.82, 0.76), roof));
      out.assign(mix(out, vec3(0.30, 0.17, 0.09).mul(float(1).sub(seam.mul(0.5))), cupboard));
      out.assign(mix(out, mix(vec3(0.2, 0.35, 0.42), vec3(0.55, 0.42, 0.2), q), frame));
      // Bohlam di tengah langit-langit; sudut ruangan lebih gelap.
      out.mulAssign(float(1.5).div(p.sub(vec3(1.5, 2.6, 1.7)).length().mul(0.75).add(0.6)));
    });
    return out;
  })().toVar();
  const day = exp(carve.z.mul(-0.6)), source = mix(color(0x3f9f6b), color(0xd98a32), info.y);
  const shell = c.rgb.mul(mix(vec3(1), paint, painted)).mul(mix(float(1), day, 0.7)).mul(float(1).sub(carve.w.mul(0.58).mul(float(1).sub(env.night)).mul(float(1).sub(env.rain))));
  const albedo = mix(shell, room.mul(0.16), glass);
  m.colorNode = mix(albedo.mul(mix(float(1), float(0.72), env.wet)), source, estimateView.mul(0.75));
  m.normalNode = normalMap(vec3(d.xy, 1), vec2(1, 1));
  m.roughnessNode = mix(d.z, d.z.mul(0.5), env.wet);
  const curtain = c.rgb.add(vec3(0.10, 0.075, 0.04)).mul(vec3(1, 0.78, 0.48)).mul(glowing);
  // Lantai keramik di dalam ruangan (dibangun jauh dari kota) mengilap; atap dan dak basah sedikit.
  reflects(m, step(0.9, normalWorldGeometry.y).mul(step(6000, positionWorld.x)).mul(0.34));
  m.emissiveNode = mix(curtain, pow(room, vec3(1.7)).mul(vec3(1, 0.74, 0.42)).mul(0.52), glass).mul(lit).mul(env.night).mul(2.6);
  return m;
}

type P = [number, number];
const points = (flat: number[]): P[] => Array.from({ length: flat.length / 2 }, (_, i) => [flat[i * 2], flat[i * 2 + 1]]);

export class Mesher {
  readonly pos: number[] = []; readonly nor: number[] = []; readonly uv: number[] = []; readonly info: number[] = []; readonly paint: number[] = []; readonly idx: number[] = [];
  guess = 0;
  seed = 0;

  /** Bidang datar dengan UV sendiri; urutan titik menentukan arah luar. */
  face(v: number[][], t: number[][], l: Layer, tint: Color, shade = 1): void {
    let nx = 0, ny = 0, nz = 0;
    v.forEach((p, i) => {
      const q = v[(i + 1) % v.length];
      nx += (p[1] - q[1]) * (p[2] + q[2]);
      ny += (p[2] - q[2]) * (p[0] + q[0]);
      nz += (p[0] - q[0]) * (p[1] + q[1]);
    });
    const len = Math.hypot(nx, ny, nz) || 1, s = this.pos.length / 3, n = layer(l);
    v.forEach((p, i) => {
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(nx / len, ny / len, nz / len);
      this.uv.push(t[i][0], t[i][1]);
      this.info.push(n, this.guess, this.seed);
      this.paint.push(tint.r * shade, tint.g * shade, tint.b * shade);
    });
    for (let i = 2; i < v.length; i++) this.idx.push(s, s + i - 1, s + i);
  }

  /** Bidang dengan UV menurut arah lereng: v menuruni lereng, 1 ubin = ROOF_TILE meter. */
  slope(v: number[][], l: Layer, tint: Color): void {
    const [a, b] = v, dx = b[0] - a[0], dz = b[2] - a[2], n = Math.hypot(dx, dz) || 1, ux = dx / n, uz = dz / n;
    this.face(v, v.map((p) => { const along = (p[0] - a[0]) * ux + (p[2] - a[2]) * uz, ox = p[0] - a[0] - along * ux, oz = p[2] - a[2] - along * uz; return [along / ROOF_TILE, -Math.hypot(ox, oz, p[1] - a[1]) / ROOF_TILE]; }), l, tint);
  }

  box(cx: number, y0: number, cz: number, ux: number, uz: number, w: number, h: number, d: number, l: Layer, tint: Color, front?: { layer: Layer; uv: [number, number, number, number] }): void {
    const c = (a: number, b: number, y: number) => [cx + ux * a * w / 2 + uz * b * d / 2, y, cz + uz * a * w / 2 - ux * b * d / 2], y1 = y0 + h;
    const t = (a: number, b: number) => [[0, 0], [0, -b / BAY], [a / BAY, -b / BAY], [a / BAY, 0]];
    const quad = (a: number[], b: number[], wd: number, sh = 1) => this.face([a, [a[0], y1, a[2]], [b[0], y1, b[2]], b], t(wd, h), l, tint, sh);
    if (front) { const [u0, v0, u1, v1] = front.uv; const a = c(-1, 1, y0), b = c(1, 1, y0); this.face([a, [a[0], y1, a[2]], [b[0], y1, b[2]], b], [[u1, v1], [u1, v0], [u0, v0], [u0, v1]], front.layer, WHITE); } else quad(c(-1, 1, y0), c(1, 1, y0), w);
    quad(c(1, -1, y0), c(-1, -1, y0), w); quad(c(1, 1, y0), c(1, -1, y0), d, 0.9); quad(c(-1, -1, y0), c(-1, 1, y0), d, 0.9);
    this.face([c(-1, 1, y1), c(-1, -1, y1), c(1, -1, y1), c(1, 1, y1)], t(w, d), l, tint);
    this.face([c(-1, -1, y0), c(-1, 1, y0), c(1, 1, y0), c(1, -1, y0)], t(w, d), l, tint, 0.7);
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    for (const [k, a, n] of [['position', this.pos, 3], ['normal', this.nor, 3], ['uv', this.uv, 2], ['info', this.info, 3], ['paint', this.paint, 3]] as const) g.setAttribute(k, new BufferAttribute(new Float32Array(a), n));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/** Landmark yang dimodelkan terpisah tidak diekstrusi di sini. */
export const CUSTOM = new Set<string>();
/** Bangunan yang muka dan papannya digambar Singgah.facades; tidak diberi papan toko acak. */
const BRANDED = new Set(['way/184511196', 'way/208671960']);

/** Pintu yang bisa dimasuki; titiknya tepat di depan daun pintu yang tergambar di tembok. */
export interface Door { x: number; z: number; nx: number; nz: number; kind: 'warga' | 'toko' | 'distro' | 'masjid'; seed: number }
export const DOORS = new Map<string, Door[]>();
const doorKind = (b: Building, hash: number): Door['kind'] | null => (b.type === 'mosque' ? 'masjid' : /school|hospital|bank|office|train/.test(b.type) ? null : b.shop ? (hash % 5 === 0 ? 'distro' : 'toko') : 'warga');

export function buildingGeometry(buildings: Building[], terrain: Terrain): BufferGeometry { const g = new Mesher(); addBuildings(g, buildings, terrain); return g.geometry(); }
/** Tambahkan bangunan ke perakit; petak yang padat dikerjakan sedikit-sedikit selama beberapa bingkai. */
export function addBuildings(g: Mesher, buildings: Building[], terrain: Terrain): void {
  for (const b of buildings) {
    if (CUSTOM.has(b.id)) continue;
    const ring = points(b.ring), holes = (b.holes ?? []).map(points);
    const ground = ring.map(([x, z]) => terrain.height(x, z));
    const low = Math.min(...ground), top = ground.reduce((s, h) => s + h, 0) / ground.length + b.h;
    const hash = Math.imul(Number(b.id.replace(/\D/g, '')), 2654435761) >>> 0;
    let state = hash;
    const rnd = (): number => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
    rnd();
    g.guess = b.hSource === 'estimate' ? 1 : 0;
    g.seed = rnd();
    const old = rnd(), tint = WALLS[Math.floor(rnd() * WALLS.length)], levels = Math.max(1, b.levels), storey = b.h / levels;
    const inside = doorKind(b, hash), doors: Door[] = [];
    const shabby: Layer = old > 0.82 ? 'rusak' : old > 0.5 ? 'lumut' : 'polos';
    [ring, ...holes].forEach((r, part) => r.forEach(([ax, az], i) => {
      const [bx, bz] = r[(i + 1) % r.length], len = Math.hypot(bx - ax, bz - az);
      if (len < 0.02) return;
      const kind = part ? 's' : (b.walls[i] ?? 's'), bays = kind === 'b' ? 1 : Math.max(1, Math.round(len / BAY)), dx = (bx - ax) / len, dz = (bz - az) / len;
      const doorAt = Math.floor(rnd() * bays);
      for (let l = 0; l < levels; l++) {
        const y0 = l ? top - b.h + l * storey : low - 0.4, yb = top - b.h + l * storey, y1 = top - b.h + (l + 1) * storey;
        // Petak berurutan dengan lapis sama digabung menjadi satu bidang.
        let from = 0, current: Layer | null = null;
        const flush = (to: number) => {
          if (!current) return;
          const w = len / bays, x0 = ax + dx * w * from, z0 = az + dz * w * from, x1 = ax + dx * w * to, z1 = az + dz * w * to;
          const span = kind === 'b' ? len / BAY : to - from, u = current === 'lumut' || current === 'polos' || current === 'rusak' ? Math.floor(hash % 5) * 0.37 : 0, v0 = 1 + (yb - y0) / STOREY;
          g.face([[x0, y0, z0], [x0, y1, z0], [x1, y1, z1], [x1, y0, z1]], [[u, v0], [u, 0], [u + span, 0], [u + span, v0]], current, tint);
        };
        for (let k = 0; k <= bays; k++) {
          let next: Layer | null = null;
          if (k < bays) {
            const q = rnd();
            if (kind === 'b' || len < 1.6) next = 'polos';
            else if (b.type === 'mosque') next = 'jendela';
            else if (kind === 's') next = q < 0.62 ? shabby : q < 0.86 ? 'teralis' : 'roster';
            else if (l) next = q < 0.7 ? 'atas' : q < 0.88 ? 'roster' : 'polos';
            else if (b.shop) next = q < 0.45 ? 'rolling' : q < 0.72 ? 'kios' : q < 0.88 ? 'kaca' : 'pintu';
            else next = k === doorAt ? 'pintu' : q < 0.6 ? 'jendela' : q < 0.8 ? 'teralis' : 'polos';
          }
          if (l === 0 && !part && kind === 'f' && inside && next === 'pintu') { const t = (len / bays) * (k + 0.5); doors.push({ x: ax + dx * t, z: az + dz * t, nx: dz, nz: -dx, kind: inside, seed: (hash >>> 3) % 997 }); }
          if (next !== current) { flush(k); from = k; current = next; }
        }
      }
      if (part || kind !== 'f' || len < 2.2) return;
      // Kios tanpa daun pintu: masuk dari tengah mukanya yang terbuka.
      if (inside && !doors.length) doors.push({ x: (ax + bx) / 2, z: (az + bz) / 2, nx: dz, nz: -dx, kind: inside, seed: (hash >>> 3) % 997 });
      const nx = dz, nz = -dx, base = top - b.h;
      if (b.shop && !BRANDED.has(b.id)) {
        // Kanopi seng dan papan nama di atas kios.
        const y = base + Math.min(2.75, b.h - 0.3), out = 1.1 + rnd() * 0.6, seng = SHOPS[Math.floor(rnd() * SHOPS.length)];
        const p = (t: number, o: number, h: number) => [ax + dx * len * t + nx * o, y + h, az + dz * len * t + nz * o];
        const w = len / ROOF_TILE;
        g.face([p(0, 0.02, 0.32), p(1, 0.02, 0.32), p(1, out, 0), p(0, out, 0)], [[0, 0], [w, 0], [w, 0.6], [0, 0.6]], 'seng', seng);
        g.face([p(0, out, -0.02), p(1, out, -0.02), p(1, 0.02, 0.30), p(0, 0.02, 0.30)], [[0, 0.6], [w, 0.6], [w, 0], [0, 0]], 'seng', seng, 0.55);
        // Papan menjorok dan rangka baliho di atap, seperti di Pengkolan
        const flag = rnd(), sheet = (p0: number[], p1: number[], y0: number, y1: number, k: number) => { const u = (k % 2) * 0.5, v = Math.floor((k % 8) / 2) * 0.25; g.face([[p0[0], y0, p0[1]], [p0[0], y1, p0[1]], [p1[0], y1, p1[1]], [p1[0], y0, p1[1]]], [[u + 0.5, v + 0.25], [u + 0.5, v], [u, v], [u, v + 0.25]], k < 8 ? 'papan0' : 'papan1', WHITE); };
        if (levels > 1 && flag < 0.42 && len > 3.5) {
          const t = 0.12 + rnd() * 0.76, x = ax + dx * len * t, z = az + dz * len * t, a = [x + nx * 0.1, z + nz * 0.1], c = [x + nx * 1.75, z + nz * 1.75], k = Math.floor(rnd() * 16), yy = base + 3.75 + rnd() * 0.9;
          sheet(a, c, yy, yy + 0.8, k); sheet(c, a, yy, yy + 0.8, k);
        }
        if (levels > 1 && flag > 0.86 && len > 5) {
          const m = [ax + dx * len * 0.5 - nx * 0.5, az + dz * len * 0.5 - nz * 0.5], w = Math.min(len * 0.42, 2.9), y0 = top + 1.1, y1 = y0 + w * 0.95, k = Math.floor(rnd() * 16), p = [m[0] - dx * w, m[1] - dz * w], q = [m[0] + dx * w, m[1] + dz * w];
          sheet(q, p, y0, y1, k); g.face([[p[0], y0, p[1]], [p[0], y1, p[1]], [q[0], y1, q[1]], [q[0], y0, q[1]]], [[0, 0.3], [0, 0], [1, 0], [1, 0.3]], 'polos', SHOPS[0], 0.5);
          for (const e of [-0.7, 0.7]) g.box(m[0] + dx * w * e - nx * 0.12, top - 0.4, m[1] + dz * w * e - nz * 0.12, dx, dz, 0.12, y1 - top + 0.3, 0.12, 'dak', SHOPS[0]);
        }
        if (b.h > 4.2 || rnd() < 0.6) {
          const signs = Math.max(1, Math.min(3, Math.floor(len / 5)));
          for (let s = 0; s < signs; s++) {
            const t = (s + 0.5) / signs, k = Math.floor(rnd() * 16), u = (k % 2) * 0.5, v = Math.floor((k % 8) / 2) * 0.25, wide = Math.min(2.6, (len / signs) * 0.85);
            g.box(ax + dx * len * t + nx * 0.14, y + 0.42, az + dz * len * t + nz * 0.14, dx, dz, wide, wide / 2.15, 0.12, 'dak', WHITE, { layer: k < 8 ? 'papan0' : 'papan1', uv: [u, v, u + 0.5, v + 0.25] });
          }
        }
      }
    }));
    if (doors.length) DOORS.set(b.id, doors);
    const tile = ROOFS[Math.floor(rnd() * ROOFS.length)], rq = rnd(), roof: Layer = rq < 0.52 ? 'genteng' : rq < 0.84 ? 'genteng_lumut' : 'seng';
    // Dari udara Garut hampir seluruhnya genteng miring; atap dak datar hanya sebagian ruko dan gedung besar.
    const pitched = !holes.length && b.area < 1500 && !/mosque/.test(b.type) && rnd() < (b.levels > 2 ? 0.25 : b.shop ? 0.55 : b.area > 380 ? 0.8 : 0.94);
    if (b.roof === 'hip' && pitched && rnd() < 0.62) hipRoof(ring, top, roof, tile, g);
    else if (pitched) gableRoof(ring, top, b.area > 420 && rnd() < 0.5 ? 'seng' : roof, tile, tint, g);
    else {
      const v = (r: P[]) => r.map(([x, z]) => new Vector2(x, z)), all = [ring, ...holes].flat(), big = b.area > 380;
      const deck = big ? top - 0.02 : top - 0.5;
      for (const [i, j, k] of ShapeUtils.triangulateShape(v(ring), holes.map(v))) {
        const q = [k, j, i];
        g.face(q.map((n) => [all[n][0], deck, all[n][1]]), q.map((n) => [all[n][0] / ROOF_TILE, all[n][1] / ROOF_TILE]), big && rq > 0.45 ? 'seng' : 'dak', tile);
      }
      if (!big) ring.forEach(([ax, az], i) => { // sisi dalam pagar atap
        const [bx, bz] = ring[(i + 1) % ring.length], w = Math.hypot(bx - ax, bz - az) / BAY;
        g.face([[bx, deck, bz], [bx, top, bz], [ax, top, az], [ax, deck, az]], [[0, 0.16], [0, 0], [w, 0], [w, 0.16]], 'lumut', tint, 0.85);
      });
      if (levels > 1 && !big && rnd() < 0.55) tank(g, ring, deck, rnd() < 0.7 ? new Color(0xd9772a) : new Color(0x3f6fa3));
    }
  }
}

/** Toren air di atap dak. */
function tank(g: Mesher, ring: P[], y: number, c: Color): void {
  const x = ring.reduce((s, p) => s + p[0], 0) / ring.length, z = ring.reduce((s, p) => s + p[1], 0) / ring.length, n = 10, r = 0.62, h = 1.5, b = y + 0.9;
  g.box(x, y, z, 1, 0, 1.3, 0.9, 1.3, 'dak', WHITE);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.2832, q = ((i + 1) / n) * 6.2832, p = (t: number, k: number, yy: number) => [x + Math.cos(t) * r * k, yy, z + Math.sin(t) * r * k];
    g.face([p(q, 1, b), p(q, 1, b + h), p(a, 1, b + h), p(a, 1, b)], [[0, 0.2], [0, 0], [0.1, 0], [0.1, 0.2]], 'polos', c);
    g.face([p(q, 1, b + h), p(q, 0.3, b + h + 0.28), p(a, 0.3, b + h + 0.28), p(a, 1, b + h)], [[0, 0.1], [0, 0], [0.1, 0], [0.1, 0.1]], 'polos', c);
  }
  g.box(x, b + h + 0.22, z, 1, 0, 0.42, 0.12, 0.42, 'dak', WHITE);
}

/** Potong poligon di garis v = 0; `side` 1 = ambil yang v >= 0. */
function half(r: number[][], side: number): number[][] {
  const o: number[][] = [];
  r.forEach((p, i) => {
    const q = r[(i + 1) % r.length], a = p[1] * side, b = q[1] * side;
    if (a >= 0) o.push(p);
    if (a > 0 !== b > 0 && Math.abs(a - b) > 1e-6) { const t = a / (a - b); o.push([p[0] + (q[0] - p[0]) * t, 0]); }
  });
  return o;
}
/** Atap pelana untuk tapak bentuk apa pun: bubungan sejajar sisi terpanjang, segitiga temboknya ditutup sampai ke genteng. */
function gableRoof(ring: P[], y: number, l: Layer, c: Color, wall: Color, g: Mesher): void {
  let ux = 1, uz = 0, long = 0;
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length], n = Math.hypot(q[0] - p[0], q[1] - p[1]); if (n > long) { long = n; ux = (q[0] - p[0]) / n; uz = (q[1] - p[1]) / n; } });
  const [ox, oz] = ring[0];
  let r = ring.map(([x, z]) => [(x - ox) * ux + (z - oz) * uz, -(x - ox) * uz + (z - oz) * ux]);
  const span = (k: number) => { const v = r.map((p) => p[k]); return [Math.min(...v), Math.max(...v)]; };
  const [a0, a1] = span(0);
  let [b0, b1] = span(1);
  if (b1 - b0 > (a1 - a0) * 1.15) { [ux, uz] = [-uz, ux]; r = ring.map(([x, z]) => [(x - ox) * ux + (z - oz) * uz, -(x - ox) * uz + (z - oz) * ux]); [b0, b1] = span(1); }
  const mid = (b0 + b1) / 2, wide = (b1 - b0) / 2, tan = Math.min(Math.tan(((l === 'seng' ? 17 : 29) * Math.PI) / 180), 4.6 / wide), eave = 0.42;
  r = r.map((p) => [p[0], p[1] - mid]);
  const at = (u: number, v: number, h: number) => [ox + u * ux - (v + mid) * uz, h, oz + u * uz + (v + mid) * ux], rise = (v: number) => (wide - Math.abs(v)) * tan;
  // Cucuran: tiap sudut didorong keluar sepanjang garis bagi sudutnya.
  const out = r.map((p, i) => {
    const e = r[(i + r.length - 1) % r.length], f = r[(i + 1) % r.length], n = (s: number[], t: number[]) => { const k = Math.hypot(t[0] - s[0], t[1] - s[1]) || 1; return [(t[1] - s[1]) / k, -(t[0] - s[0]) / k]; };
    const m = n(e, p), q = n(p, f), x = m[0] + q[0], z = m[1] + q[1], k = eave / Math.max((x * x + z * z) / 2, 0.35);
    return [p[0] + x * k, p[1] + z * k];
  });
  for (const s of [1, -1]) {
    const part = half(out, s);
    if (part.length < 3) continue;
    for (const t of ShapeUtils.triangulateShape(part.map((p) => new Vector2(p[0], p[1])), [])) {
      const q = [t[2], t[1], t[0]].map((i) => part[i]);
      g.face(q.map(([u, v]) => at(u, v, y + rise(v) + 0.05)), q.map(([u, v]) => [(u * s) / ROOF_TILE, (Math.abs(v) * Math.hypot(1, tan)) / ROOF_TILE]), l, c);
    }
  }
  r.forEach((p, i) => {
    const q = r[(i + 1) % r.length];
    if (Math.abs(p[1]) > wide - 0.08 && Math.abs(q[1]) > wide - 0.08 && p[1] * q[1] > 0) return;
    const line = [p, ...(p[1] * q[1] < 0 ? [[p[0] + ((q[0] - p[0]) * p[1]) / (p[1] - q[1]), 0]] : []), q];
    for (let k = 1; k < line.length; k++) { const [e, f] = [line[k - 1], line[k]], n = Math.hypot(f[0] - e[0], f[1] - e[1]) / BAY, he = rise(e[1]), hf = rise(f[1]); g.face([at(e[0], e[1], y), at(e[0], e[1], y + he), at(f[0], f[1], y + hf), at(f[0], f[1], y)], [[0.42, 0.42], [0.42, 0.42 - he / 26], [0.42 + n / 9, 0.42 - hf / 26], [0.42 + n / 9, 0.42]], 'polos', wall, 0.94); }
  });
}

/** Atap limas untuk tapak persegi panjang; bubungan mengikuti sisi terpanjang. */
function hipRoof(ring: P[], y: number, l: Layer, c: Color, g: Mesher): void {
  let r = ring;
  const len = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  if (len(r[0], r[1]) < len(r[1], r[2])) r = [r[1], r[2], r[3], r[0]];
  const cx = (r[0][0] + r[1][0] + r[2][0] + r[3][0]) / 4, cz = (r[0][1] + r[1][1] + r[2][1] + r[3][1]) / 4;
  const long = len(r[0], r[1]), short = len(r[1], r[2]), eave = Math.min(0.7, short * 0.12);
  const ux = (r[1][0] - r[0][0]) / long, uz = (r[1][1] - r[0][1]) / long, pitch = l === 'seng' ? 18 : 30, yb = y - 0.16;
  const e = r.map(([x, z]) => {
    const along = Math.sign((x - cx) * ux + (z - cz) * uz) * eave, across = Math.sign((x - cx) * -uz + (z - cz) * ux) * eave;
    return [x + ux * along - uz * across, yb, z + uz * along + ux * across];
  });
  const half = Math.max(0, (long - short) / 2), peak = yb + (short / 2 + eave) * Math.tan((pitch * Math.PI) / 180);
  const s = [cx - ux * half, peak, cz - uz * half], t = [cx + ux * half, peak, cz + uz * half];
  // Titik pertama dan kedua selalu garis cucuran, supaya barisan genteng sejajar cucuran.
  g.slope([e[1], e[0], s, t], l, c);
  g.slope([e[2], e[1], t], l, c);
  g.slope([e[3], e[2], t, s], l, c);
  g.slope([e[0], e[3], s], l, c);
  g.face([e[0], e[1], e[2], e[3]], [[0, 0], [long / BAY, 0], [long / BAY, short / BAY], [0, short / BAY]], 'kayu', WHITE, 0.6);
}
