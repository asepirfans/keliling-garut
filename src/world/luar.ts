import { sekilas } from '../../shared/petak.ts';
import { BufferAttribute, BufferGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshStandardNodeMaterial, type Scene } from 'three/webgpu';
import { Fn, attribute, cameraPosition, color, dot, float, floor, fract, int, max, mix, normalWorldGeometry, normalize, positionLocal, positionWorld, sin, smoothstep, step, texture, transformNormalToView, uniform, vec2, vec3 } from 'three/tsl';
import type { MapData, Road } from '../../shared/map-types.ts';
import type { Terrain } from '../../shared/heightfield.ts';
import { away, roadIndex, type RoadIndex } from '../city/index.ts';
import { env } from '../core/env.ts';
import { through } from '../core/materials.ts';
import { sharedNoise } from '../core/noise.ts';
import { reflects } from '../core/pantul.ts';
import { grit } from './butir.ts';
import { layer, type Layer } from './citytex.ts';
import type { World } from './data.ts';

/** Setengah lebar daerah kota yang digambar oleh ground.ts. */
const CITY = 600;
/** Lebar koridor yang boleh dijelajahi di kiri kanan jalan raya. */
const REACH = 215;
/** Tiga kisi tanah bersarang di sekitar pemain: ukuran petak dan setengah lebar. */
const RINGS: [cell: number, half: number][] = [[10, 240], [40, 960], [160, 3840]];
const CELL = 40;
/** Aspal digabung per petak sebesar ini supaya jumlah gambarnya sedikit di kota yang padat jalan. */
const BLOCK = 125;

/** Kotak kosong di gunung jauh: di situ kisi bersarang yang menggambar. x, z tengah dan setengah lebar. */
export const hollow = uniform(vec3(0, 0, -1));

/** Dunia di luar kota: tanah, sawah, hutan, dan aspal di sepanjang jalan raya, dimuat sambil jalan. */
export class Luar {
  private readonly route: number[];
  private readonly lookup = new Map<string, number[]>();
  private readonly terrain: Terrain;
  private readonly rings: { mesh: Mesh; cell: number; half: number; hole: { value: { set: (x: number, y: number, z: number) => unknown } }; x: number; z: number }[] = [];
  private readonly use: { x0: number; z0: number; w: number; h: number; data: Uint8Array };
  private readonly pieces = new Map<string, { road: Road; i: number }[]>();
  private readonly shown = new Map<string, Group>();
  private readonly tar: MeshStandardNodeMaterial;
  private readonly group = new Group();
  private readonly tufts: InstancedMesh;
  private tuftAt = { x: 1e9, z: 0 };
  private readonly box: number[];
  private readonly index: RoadIndex;

  constructor(scene: Scene, world: World) {
    const { map, terrain } = world;
    this.terrain = terrain; this.index = roadIndex(map);
    this.route = map.luar?.route ?? [];
    this.box = map.luar?.box ?? [0, 0, 0, 0];
    for (let i = 2; i < this.route.length; i += 2) {
      const [ax, az, bx, bz] = this.route.slice(i - 2, i + 2);
      for (let x = Math.floor((Math.min(ax, bx) - 330) / 200); x <= Math.floor((Math.max(ax, bx) + 330) / 200); x++) for (let z = Math.floor((Math.min(az, bz) - 330) / 200); z <= Math.floor((Math.max(az, bz) + 330) / 200); z++) { const k = `${x},${z}`, a = this.lookup.get(k); if (a) a.push(i); else this.lookup.set(k, [i]); }
    }
    this.use = this.landUse(map);
    const land = this.landMaterial(world);
    for (const [cell, half] of RINGS) {
      const hole = uniform(vec3(0, 0, -1)), m = land(hole as never), mesh = new Mesh(grid(cell, half), m);
      mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.receiveShadow = cell < 20; mesh.visible = false;
      this.group.add(mesh);
      this.rings.push({ mesh, cell, half, hole: hole as never, x: 1e9, z: 1e9 });
    }
    this.tar = tarMaterial(world);
    for (const road of map.roads) if (road.out && !road.bridge) for (let i = 2; i < road.pts.length; i += 2) { const k = `${Math.floor((road.pts[i] + road.pts[i - 2]) / 2 / BLOCK)},${Math.floor((road.pts[i + 1] + road.pts[i - 1]) / 2 / BLOCK)}`, a = this.pieces.get(k); if (a) a.push({ road, i }); else this.pieces.set(k, [{ road, i }]); }
    this.tufts = rice();
    this.group.add(this.tufts);
    scene.add(this.group);
  }

  /** Jarak ke sumbu jalan raya; 999 kalau jauh. */
  gap(x: number, z: number): number {
    let d = 999;
    for (const i of this.lookup.get(`${Math.floor(x / 200)},${Math.floor(z / 200)}`) ?? []) {
      const ax = this.route[i - 2], az = this.route[i - 1], dx = this.route[i] - ax, dz = this.route[i + 1] - az, t = Math.min(Math.max(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0), 1);
      d = Math.min(d, Math.hypot(x - ax - t * dx, z - az - t * dz));
    }
    return d;
  }
  /** Boleh didatangi: di sepanjang koridor jalan raya. */
  inside(x: number, z: number): boolean { const b = this.box; return (x > b[0] && x < b[1] && z > b[2] && z < b[3]) || this.gap(x, z) < REACH; }

  /** Kisi 40 m: kota, sawah, hutan (0-255 masing-masing). */
  private landUse(map: MapData): Luar['use'] {
    let [x0, x1, z0, z1] = this.box;
    for (let i = 0; i < this.route.length; i += 2) { x0 = Math.min(x0, this.route[i]); x1 = Math.max(x1, this.route[i]); z0 = Math.min(z0, this.route[i + 1]); z1 = Math.max(z1, this.route[i + 1]); }
    x0 -= 1500; x1 += 1500; z0 -= 1200; z1 += 400;
    const w = Math.ceil((x1 - x0) / CELL), h = Math.ceil((z1 - z0) / CELL), town = new Float32Array(w * h), out = new Uint8Array(w * h * 3), kind = new Uint8Array(w * h);
    for (const c of Object.values(map.chunks)) for (const b of sekilas(c)) {
      const i = Math.floor((b.ring[0] - x0) / CELL), j = Math.floor((b.ring[1] - z0) / CELL);
      for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) if (i + p >= 0 && j + q >= 0 && i + p < w && j + q < h) town[(j + q) * w + i + p] += b.area * (p || q ? 0.35 : 1);
    }
    for (const g of map.luar?.green ?? []) {
      const r = g.ring; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
      for (let i = 0; i < r.length; i += 2) { a0 = Math.min(a0, r[i]); a1 = Math.max(a1, r[i]); b0 = Math.min(b0, r[i + 1]); b1 = Math.max(b1, r[i + 1]); }
      for (let j = Math.max(Math.floor((b0 - z0) / CELL), 0); j <= Math.min(Math.floor((b1 - z0) / CELL), h - 1); j++) for (let i = Math.max(Math.floor((a0 - x0) / CELL), 0); i <= Math.min(Math.floor((a1 - x0) / CELL), w - 1); i++) if (within(x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL, r)) kind[j * w + i] = g.k === 'hutan' ? 2 : g.k === 'sawah' ? 1 : g.k === 'kampung' ? 4 : 3;
    }
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i, x = x0 + (i + 0.5) * CELL, z = z0 + (j + 0.5) * CELL, b = this.box, inBox = x > b[0] && x < b[1] && z > b[2] && z < b[3], t = kind[k] === 4 ? 1 : Math.min(town[k] / (inBox ? 260 : 420), 1), e = this.terrain, slope = Math.hypot(e.height(x + 60, z) - e.height(x - 60, z), e.height(x, z + 60) - e.height(x, z - 60)) / 120;
      const tiis = z < -9400 && z > -11000 ? 1 : 0, wood = kind[k] === 2 || tiis || (slope > 0.16 && !inBox) ? 1 : 0;
      out[k * 3] = t * 255; out[k * 3 + 1] = (1 - t) * (wood ? 0.05 : 1) * 255; out[k * 3 + 2] = (1 - t) * wood * 255;
    }
    return { x0, z0, w, h, data: out };
  }
  /** Bobot kota, sawah, hutan di titik ini, 0-1. */
  zone(x: number, z: number): [town: number, field: number, wood: number] {
    const { x0, z0, w, h, data } = this.use, fx = Math.min(Math.max((x - x0) / CELL - 0.5, 0), w - 1.001), fz = Math.min(Math.max((z - z0) / CELL - 0.5, 0), h - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = (j * w + i) * 3;
    return [0, 1, 2].map((c) => ((data[k + c] * (1 - u) + data[k + 3 + c] * u) * (1 - v) + (data[k + w * 3 + c] * (1 - u) + data[k + w * 3 + 3 + c] * u) * v) / 255) as [number, number, number];
  }

  update(x: number, z: number, budget = 1): void {
    const deep = Math.max(Math.abs(x), Math.abs(z)) < 300;
    this.rings.forEach((r, n) => {
      const step = r.cell * (n ? 2 : 4), cx = Math.round(x / step) * step, cz = Math.round(z / step) * step;
      r.mesh.visible = !(n === 0 && deep);
      if (cx === r.x && cz === r.z) return;
      r.x = cx; r.z = cz;
      const p = r.mesh.geometry.getAttribute('position') as BufferAttribute, nor = r.mesh.geometry.getAttribute('normal') as BufferAttribute, zone = r.mesh.geometry.getAttribute('zona') as BufferAttribute, t = this.terrain, m = (2 * r.half) / r.cell + 1, e = Math.max(r.cell, 30);
      for (let j = 0, k = 0; j < m; j++) for (let i = 0; i < m; i++, k++) {
        const px = cx - r.half + i * r.cell, pz = cz - r.half + j * r.cell, rim = i === 0 || j === 0 || i === m - 1 || j === m - 1;
        const nx = (t.ground(px - e, pz) - t.ground(px + e, pz)) / (2 * e), nz = (t.ground(px, pz - e) - t.ground(px, pz + e)) / (2 * e), l = Math.hypot(nx, 1, nz);
        p.setXYZ(k, px, t.ground(px, pz) - 0.07 - n * 0.5 - (rim ? 14 * (n + 1) : 0), pz); nor.setXYZ(k, nx / l, 1 / l, nz / l);
        zone.setXYZ(k, ...this.zone(px, pz));
      }
      p.needsUpdate = nor.needsUpdate = zone.needsUpdate = true;
      const outer = this.rings[n + 1];
      if (outer) outer.hole.value.set(cx, cz, r.half - r.cell * 1.01); else (hollow.value as unknown as { set: (x: number, y: number, z: number) => void }).set(cx, cz, r.half - r.cell * 1.01);
    });
    if (deep) this.rings[1].hole.value.set(0, 0, -1);
    this.roads(x, z, budget);
    if (Math.hypot(x - this.tuftAt.x, z - this.tuftAt.z) > 5) this.plant(x, z);
  }

  /** Aspal dan bahu jalan per petak 100 m. */
  private roads(x: number, z: number, budget: number): void {
    const R = 3, cx = Math.floor(x / BLOCK), cz = Math.floor(z / BLOCK);
    for (const [k, g] of this.shown) { const [a, b] = k.split(',').map(Number); if (Math.abs(a - cx) > R + 1 || Math.abs(b - cz) > R + 1) { for (const m of g.children) (m as Mesh).geometry.dispose(); g.removeFromParent(); this.shown.delete(k); } }
    for (let r = 0; r <= R && budget > 0; r++) for (let a = -r; a <= r && budget > 0; a++) for (let b = -r; b <= r && budget > 0; b += Math.abs(a) === r ? 1 : 2 * r || 1) {
      const k = `${cx + a},${cz + b}`, list = this.pieces.get(k);
      if (!list || this.shown.has(k)) continue;
      const g = new Group(), mesh = new Mesh(this.ribbons(list), this.tar);
      mesh.receiveShadow = true;
      g.add(mesh); this.group.add(g); this.shown.set(k, g);
      budget--;
    }
  }

  /** Aspal di atas jembatan. */
  strip(pts: number[], width: number): Mesh { const road = { kind: 'primary', pts, width } as Road, m = new Mesh(this.ribbons(Array.from({ length: pts.length / 2 - 1 }, (_, k) => ({ road, i: k * 2 + 2 })), 0.02), this.tar); m.receiveShadow = true; return m; }
  private ribbons(list: { road: Road; i: number }[], verge = 1.8): BufferGeometry {
    const pos: number[] = [], nor: number[] = [], info: number[] = [], idx: number[] = [], t = this.terrain;
    for (const { road, i } of list) {
      const p = road.pts, w = road.width / 2, rank = /primary|trunk/.test(road.kind) ? 0 : /secondary|tertiary/.test(road.kind) ? 1 : 2, [ax, az, bx, bz] = p.slice(i - 2, i + 2), l = Math.hypot(bx - ax, bz - az);
      if (l < 0.05) continue;
      const dir = (k: number): [number, number] => { const q = Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]) || 1; return [(p[k] - p[k - 2]) / q, (p[k + 1] - p[k - 1]) / q]; };
      const own = dir(i), before = i > 2 ? dir(i - 2) : own, after = i < p.length - 2 ? dir(i + 2) : own, joint = (u: [number, number], v: [number, number]): [number, number] => { const x = u[0] + v[0], z = u[1] + v[1], q = Math.hypot(x, z); return q < 0.7 ? own : [x / q, z / q]; };
      const d0 = joint(before, own), d1 = joint(own, after), n = Math.max(1, Math.ceil(l / 5)), town = this.zone((ax + bx) / 2, (az + bz) / 2)[0];
      // Dua lapis: bahu jalan di bawah, aspal di atasnya, supaya mulut jalan samping tetap bersih.
      for (const [edge, lift, kind] of [[w + verge, -0.045, 0], [w, -rank * 0.013, 1]] as const) {
        const cross = [-1, -0.5, 0, 0.5, 1];
        for (let k = 0; k <= n; k++) {
          const f = k / n, x = ax + (bx - ax) * f, z = az + (bz - az) * f, dx = d0[0] * (1 - f) + d1[0] * f, dz = d0[1] * (1 - f) + d1[1] * f, q = Math.hypot(dx, dz) || 1, base = pos.length / 3;
          for (const c of cross) {
            const px = x + (dz / q) * c * edge, pz = z - (dx / q) * c * edge;
            // Di mulut persimpangan garis tepi hilang: di sana tepinya sudah aspal jalan lain.
            const open = kind && Math.abs(c) === 1 && this.index.at(px, pz).some(({ road: o, i: j }) => o !== road && !o.foot && away(o, j, px, pz) < o.width / 2 - 0.25);
            pos.push(px, t.height(px, pz) + lift, pz); nor.push(0, 1, 0); info.push(c * edge, open ? w + 4 : w, kind, town);
          }
          if (k < n) for (let c = 0; c < 4; c++) { const a = base + c, b = a + 5; idx.push(a, b, a + 1, a + 1, b, b + 1); }
        }
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('info', new BufferAttribute(new Float32Array(info), 4));
    g.setIndex(idx);
    g.computeBoundingSphere();
    return g;
  }

  /** Rumpun padi dan rumput di dekat pemain. */
  private plant(x: number, z: number): void {
    this.tuftAt = { x, z };
    const m = new Matrix4(), t = this.tufts, tone = t.geometry.getAttribute('warna') as InstancedBufferAttribute;
    let n = 0;
    if (Math.max(Math.abs(x), Math.abs(z)) > 480) for (let j = -30; j <= 30 && n < t.instanceMatrix.count; j++) for (let i = -30; i <= 30 && n < t.instanceMatrix.count; i++) {
      const gx = Math.floor(x / 0.85) + i, gz = Math.floor(z / 0.85) + j, h = Math.abs(Math.sin(gx * 127.1 + gz * 311.7) * 43758.5453) % 1, px = (gx + h) * 0.85, pz = (gz + ((h * 7.3) % 1)) * 0.85;
      if (Math.hypot(px - x, pz - z) > 25) continue;
      const [, field, wood] = this.zone(px, pz);
      if (field + wood * 0.7 < 0.45 + h * 0.3 || this.nearRoad(px, pz, 2.2)) continue;
      const s = 0.65 + ((h * 13.7) % 1) * 0.6;
      m.makeRotationY(h * 6.28).scale({ x: s, y: s * (field > 0.5 ? 1 : 0.8), z: s } as never).setPosition(px, this.terrain.height(px, pz) - 0.08, pz);
      t.setMatrixAt(n, m); tone.setX(n, field > 0.5 ? fieldTone(px, pz) : 0.2); n++;
    }
    t.count = n; t.instanceMatrix.needsUpdate = tone.needsUpdate = true;
  }
  /** Jarak ke tepi aspal kurang dari `m` meter. */
  nearRoad(x: number, z: number, m: number): boolean { return this.index.at(x, z).some(({ road, i }) => away(road, i, x, z) < road.width / 2 + m); }

  private landMaterial({ city: tex }: World): (hole: ReturnType<typeof uniform>) => MeshStandardNodeMaterial {
    const noise = sharedNoise(), xz = positionWorld.xz, n = (s: number) => texture(noise, xz.div(s)), z = attribute<'vec3'>('zona', 'vec3');
    const pick = (l: Layer, size: number) => texture(tex.color, xz.div(size)).depth(int(layer(l))).rgb;
    return (hole) => {
      const m = new MeshStandardNodeMaterial({ metalness: 0 }), h = hole as unknown as ReturnType<typeof vec3>;
      const inHole = step(positionWorld.x.sub(h.x).abs(), h.z).mul(step(positionWorld.z.sub(h.y).abs(), h.z)), inCity = step(positionWorld.x.abs(), float(CITY - 3)).mul(step(positionWorld.z.abs(), float(CITY - 3)));
      m.maskNode = max(inHole, inCity).lessThan(0.5);
      // Petak sawah: kotak-kotak miring, tiap petak umur padinya beda, dipisah pematang.
      const q = vec2(xz.x.mul(0.92).add(xz.y.mul(0.39)), xz.y.mul(0.92).sub(xz.x.mul(0.39))).add(vec2(n(190).r.sub(0.5), n(170).g.sub(0.5)).mul(26)), cell = q.div(vec2(31, 19)), id = floor(cell), f = fract(cell).sub(0.5).abs(), rnd = fract(sin(dot(id, vec2(127.1, 311.7))).mul(43758.5453));
      const bund = max(smoothstep(0.474, 0.488, f.x), smoothstep(0.458, 0.482, f.y)), rows = sin(q.x.mul(14)).mul(0.5).add(0.5).mul(float(1).sub(smoothstep(14, 46, positionWorld.sub(cameraPosition).length())));
      const mud = step(float(0.84), rnd), young = mix(color(0x4f7a24), color(0x7f9a35), rnd.mul(1.6).fract()), ripe = color(0xa8963f), crop = mix(young, ripe, smoothstep(0.6, 0.72, rnd)).mul(rows.mul(0.35).add(0.72)).mul(n(3.4).r.mul(0.5).add(0.72));
      m.colorNode = Fn(() => {
        const grass = pick('rumput', 2.3).mul(n(41).g.mul(0.5).add(0.7)), soil = pick('tanah', 2.6).mul(vec3(0.72, 0.62, 0.5)).mul(n(53).r.mul(0.5).add(0.62));
        const paddy = mix(mix(crop, color(0x5a4c38).mul(0.8), mud), grass.mul(vec3(0.85, 0.95, 0.7)), bund);
        const town = mix(soil, grass.mul(0.9), smoothstep(0.42, 0.62, n(13).g)), wood = mix(color(0x2c3a1c), grass.mul(0.62), smoothstep(0.35, 0.7, n(9).b));
        const s = z.x.add(z.y).add(z.z).max(0.001);
        return town.mul(z.x).add(paddy.mul(z.y)).add(wood.mul(z.z)).div(s).mul(mix(float(1), float(0.6), env.wet));
      })();
      m.roughnessNode = mix(mix(float(0.95), float(0.72), env.wet), float(0.12), mud.mul(z.y).mul(float(1).sub(bund)));
      m.normalNode = transformNormalToView(normalize(normalWorldGeometry.add(vec3(n(2.1).r.sub(0.5), 0, n(1.8).g.sub(0.5)).mul(0.22))));
      return m;
    };
  }
}

/** Umur padi per petak, sama dengan di shader (kira-kira): 0 hijau muda, 1 menguning. */
const fieldTone = (x: number, z: number): number => { const v = Math.abs(Math.sin(Math.floor((x * 0.92 + z * 0.39) / 31) * 127.1 + Math.floor((z * 0.92 - x * 0.39) / 19) * 311.7) * 43758.5453) % 1; return v > 0.66 ? 1 : 0.5; };

function grid(cell: number, half: number): BufferGeometry {
  const m = (2 * half) / cell + 1, idx: number[] = [], g = new BufferGeometry();
  for (let j = 0; j < m - 1; j++) for (let i = 0; i < m - 1; i++) { const a = j * m + i, b = a + m; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  for (const k of ['position', 'normal', 'zona']) g.setAttribute(k, new BufferAttribute(new Float32Array(m * m * 3), 3));
  g.setIndex(idx);
  return g;
}

/** Aspal, marka tepi, dan bahu jalan: conblock di kota, tanah berumput di luar. */
function tarMaterial({ city: tex }: World): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), noise = sharedNoise(), xz = positionWorld.xz, n = (s: number) => texture(noise, xz.div(s));
  const i = attribute<'vec4'>('info', 'vec4'), pick = (l: Layer, size: number) => texture(tex.color, xz.div(size)).depth(int(layer(l))).rgb, bump = texture(tex.detail, xz.div(3.4)).depth(int(layer('aspal')));
  const edge = i.y.sub(i.x.abs()), crack = smoothstep(0.58, 0.66, n(37).a), line = smoothstep(0.32, 0.36, edge).mul(float(1).sub(smoothstep(0.46, 0.5, edge))).mul(step(float(4), i.y)).mul(n(1.6).r.mul(0.5).add(0.45));
  const grain = grit();
  const tar = mix(mix(pick('aspal', 3.4), pick('aspal_retak', 4.2), crack).mul(n(3.1).b.mul(0.25).add(0.8)).mul(grain.tone), vec3(0.62, 0.6, 0.54), line), dusty = mix(pick('tanah', 2.1).mul(vec3(0.46, 0.4, 0.33)), tar, smoothstep(0, 0.5, edge.add(n(3.1).a.mul(0.4)).sub(0.2)));
  const verge = mix(mix(pick('tanah', 2.4).mul(vec3(0.62, 0.53, 0.42)), pick('rumput', 2.3).mul(0.8), smoothstep(0.35, 0.6, n(5).g)), pick('conblock', 1.7).mul(vec3(0.95, 0.72, 0.6)).mul(n(3.1).g.mul(0.25).add(0.8)), smoothstep(0.35, 0.55, i.w));
  m.colorNode = mix(verge, dusty, i.z).mul(mix(float(1), float(0.58), env.wet));
  const puddle = smoothstep(0.615, 0.70, n(9).r).mul(smoothstep(0.35, 0.9, env.wet)).mul(i.z);
  m.roughnessNode = mix(mix(mix(float(0.92), bump.z, i.z), bump.z.mul(mix(float(0.78), float(0.42), i.z)), env.wet), float(0.05), puddle);
  const near = float(1).sub(smoothstep(18, 60, positionWorld.sub(cameraPosition).length())).mul(float(1).sub(puddle));
  const tilt = bump.xy.mul(2).sub(1).mul(near).add(grain.lean.mul(i.z).mul(float(1).sub(puddle)));
  m.normalNode = transformNormalToView(normalize(vec3(tilt.x, 1, tilt.y.negate())));
  reflects(m, max(puddle.mul(0.92), env.wet.mul(mix(float(0.14), float(0.46), i.z))));
  return m;
}

/** Rumpun daun: tujuh bilah melengkung. */
function rice(): InstancedMesh {
  const pos: number[] = [], nor: number[] = [], up: number[] = [];
  for (let b = 0; b < 5; b++) {
    const a = b * 2.4, lean = 0.12 + (b % 3) * 0.07, h = 0.36 + (b % 4) * 0.07, c = Math.cos(a), s = Math.sin(a), w = 0.024;
    const p = (t: number, side: number): number[] => [s * (0.03 + lean * t * t) + c * side * w * (1 - t), h * t, c * (0.03 + lean * t * t) - s * side * w * (1 - t)];
    for (const v of [[0, -1], [0, 1], [1, 0]]) { pos.push(...p(v[0], v[1])); nor.push(s * 0.4, 0.9, c * 0.4); up.push(v[0]); }
  }
  const g = new BufferGeometry(), n = 2600;
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('naik', new BufferAttribute(new Float32Array(up), 1));
  g.setAttribute('warna', new InstancedBufferAttribute(new Float32Array(n), 1));
  const m = new MeshStandardNodeMaterial({ roughness: 0.75, side: DoubleSide }), t = attribute<'float'>('naik', 'float'), v = attribute<'float'>('warna', 'float');
  m.colorNode = mix(mix(color(0x3f6420), color(0x86a63c), t), mix(color(0x6f7a2c), color(0xc7ab4c), t), smoothstep(0.7, 0.9, v));
  m.emissiveNode = through(mix(color(0x86a63c), color(0xc7ab4c), smoothstep(0.7, 0.9, v)).mul(t), 0.55);
  m.positionNode = positionLocal.add(vec3(sin(env.time.mul(1.7).add(positionWorld.x.mul(0.6))), 0, sin(env.time.mul(1.3).add(positionWorld.z.mul(0.5)))).mul(t.mul(t).mul(0.05)));
  const mesh = new InstancedMesh(g, m, n);
  mesh.frustumCulled = false; mesh.count = 0; mesh.receiveShadow = true;
  return mesh;
}

function within(x: number, z: number, r: number[]): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) inside = !inside;
  return inside;
}
