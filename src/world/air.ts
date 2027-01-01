import { BufferAttribute, BufferGeometry, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, PlaneGeometry, Vector4, type Node, type Scene, type Vector3 } from 'three/webgpu';
import { attribute, cameraPosition, cos, dot, exp, float, fract, max, mix, normalize, positionLocal, saturate, sin, smoothstep, step, texture, uniform, uniformArray, uv, vec2, vec3 } from 'three/tsl';
import type { MapData } from '../../shared/map-types.ts';
import { env } from '../core/env.ts';
import { sharedNoise } from '../core/noise.ts';

export interface Source { x: number; y: number; z: number; kind: 'asap' | 'uap' | 'knalpot'; vx: number; vz: number; amount: number }
/** Roda (atau kaki yang berlari) yang menendang air atau debu. */
export interface Wheel { x: number; y: number; z: number; yaw: number; speed: number; rear: number; side: number; road: boolean }
const DROPS = 260;
const SLOTS = 10, PUFFS = 22, LEAVES = 10, FALL = 9, FLOCK = 15;

/**
 * Isi udara kota: asap sate, uap kuah, asap knalpot, cipratan dan debu roda, daun jatuh, debu di sinar matahari, dan kawanan burung.
 * Semua geraknya dihitung di GPU dari satu nomor acak per butir; CPU hanya menulis letak sumber terdekat.
 */
export class Air {
  private readonly at = Array.from({ length: SLOTS }, () => new Vector4(0, -999, 0, 0));
  private readonly go = Array.from({ length: SLOTS }, () => new Vector4());
  private readonly trees = Array.from({ length: LEAVES }, () => new Vector4(0, -999, 0, 0));
  private readonly puffs: Mesh;
  private readonly leaves: Mesh;
  private readonly dust: Mesh;
  private readonly birds: Mesh;
  private readonly warm = uniform(0);
  private readonly crowns = new Map<number, { x: number; z: number }[]>();
  private readonly height: (x: number, z: number) => number;
  private tick = 0;
  /** Cipratan roda: letak dan saat lahir, lalu laju awal dan jenis (0 air, 1 debu). */
  private readonly spray: Mesh;
  private readonly born: InstancedBufferAttribute;
  private readonly thrown: InstancedBufferAttribute;
  private nextDrop = 0;
  private quiet = 0;

  constructor(scene: Scene, map: MapData, height: (x: number, z: number) => number) {
    this.height = height;
    for (let i = 0; i < map.decor.pohon.length; i += 3) { const q = { x: map.decor.pohon[i], z: map.decor.pohon[i + 1] }, k = Math.floor(q.x / 60) * 65536 + Math.floor(q.z / 60), a = this.crowns.get(k); if (a) a.push(q); else this.crowns.set(k, [q]); }
    const quad = new PlaneGeometry(1, 1);
    const many = (n: number, base: BufferGeometry = quad): InstancedBufferGeometry => {
      const g = new InstancedBufferGeometry();
      g.setIndex(base.index);
      g.instanceCount = n;
      for (const k of Object.keys(base.attributes)) g.setAttribute(k, base.getAttribute(k) as BufferAttribute);
      g.setAttribute('seed', new InstancedBufferAttribute(new Float32Array(n * 4).map(() => Math.random()), 4));
      g.setAttribute('order', new InstancedBufferAttribute(Float32Array.from({ length: n }, (_, i) => i), 1));
      return g;
    };
    const seed = attribute<'vec4'>('seed', 'vec4'), order = attribute<'float'>('order', 'float'), t = env.time;
    const sheet = () => new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
    // Terang benda tipis mengikuti siang, senja, dan malam.
    const glow = mix(vec3(0.95, 0.95, 0.97), vec3(0.16, 0.145, 0.13), env.night).mul(mix(float(1), float(0.62), env.rain));

    // --- Asap, uap, dan knalpot: papan menghadap kamera yang mengembang dan memudar.
    const spots = uniformArray(this.at, 'vec4'), pace = uniformArray(this.go, 'vec4'), slot = order.div(PUFFS).floor().toInt(), from = spots.element(slot) as unknown as Node<'vec4'>, flow = pace.element(slot) as unknown as Node<'vec4'>;
    const kind = flow.w, exhaust = step(1.5, kind), smoke = float(1).sub(step(0.5, kind)); // 0 asap, 1 uap, 2 knalpot
    const life = fract(t.mul(mix(mix(float(0.42), float(0.26), smoke), float(1.15), exhaust)).add(seed.x)), age = life.div(mix(mix(float(0.42), float(0.26), smoke), float(1.15), exhaust));
    const sway = vec2(sin(t.mul(0.9).add(seed.y.mul(6.3))), cos(t.mul(0.7).add(seed.z.mul(6.3)))).mul(life.mul(0.16)), wind = vec2(0.34, 0.12).mul(age).mul(mix(float(1), float(0.4), exhaust));
    const rise = mix(mix(float(0.62), float(0.95), smoke), float(0.25), exhaust).mul(age).mul(seed.w.mul(0.4).add(0.8));
    const centre = from.xyz.add(vec3(wind.x.add(sway.x).add(seed.y.sub(0.5).mul(mix(float(0.42), float(0.05), exhaust))), rise, wind.y.add(sway.y).add(seed.z.sub(0.5).mul(mix(float(0.24), float(0.05), exhaust))))).sub(vec3(flow.x, 0, flow.y).mul(age));
    const ray = cameraPosition.sub(centre), right = normalize(vec3(ray.z, 0, ray.x.negate())), size = mix(mix(float(0.55), float(1.15), smoke), float(0.42), exhaust).mul(life.sqrt().mul(0.85).add(0.15)), turn = seed.w.mul(6.3).add(life.mul(seed.y.sub(0.5)).mul(2.4));
    const px = positionLocal.x.mul(cos(turn)).sub(positionLocal.y.mul(sin(turn))), py = positionLocal.x.mul(sin(turn)).add(positionLocal.y.mul(cos(turn)));
    const fume = sheet();
    fume.positionNode = centre.add(right.mul(px.mul(size))).add(vec3(0, py.mul(size), 0));
    const p = uv().sub(0.5), wisp = texture(sharedNoise(), uv().mul(0.33).add(seed.xy).add(vec2(0, life.mul(-0.12)))), body = smoothstep(0.5, 0.05, p.length()).mul(smoothstep(0.28, 0.72, wisp.r.mul(0.6).add(wisp.g.mul(0.4)).add(0.08)));
    fume.colorNode = mix(glow, glow.mul(vec3(0.72, 0.72, 0.76)), smoke.add(exhaust).min(1));
    fume.opacityNode = body.mul(smoothstep(0, mix(float(0.34), float(0.08), exhaust), life)).mul(float(1).sub(life).pow(1.4)).mul(from.w).mul(mix(mix(float(0.24), float(0.34), smoke), float(0.22), exhaust)).mul(smoothstep(0.5, 1.8, ray.length()));
    this.puffs = new Mesh(many(SLOTS * PUFFS), fume);

    // --- Daun jatuh dari pohon terdekat: berayun dan berputar sampai tanah.
    const crown = uniformArray(this.trees, 'vec4').element(order.div(FALL).floor().toInt()) as unknown as Node<'vec4'>, way = fract(t.mul(seed.x.mul(0.05).add(0.085)).add(seed.y)), spin = t.mul(seed.z.mul(2).add(1.6)).add(seed.w.mul(6.3)), a = seed.z.mul(6.283), out = seed.w.sqrt().mul(1.9);
    const drop = crown.xyz.add(vec3(cos(a).mul(out).add(sin(spin).mul(0.35)).add(way.mul(1.1)), float(1).sub(way).mul(3.4).add(0.02), sin(a).mul(out).add(cos(spin.mul(0.8)).mul(0.3)).add(way.mul(0.4))));
    const leaf = sheet(), flip = spin.mul(1.7).mul(step(way, 0.985)), lx = positionLocal.x.mul(0.075), ly = positionLocal.y.mul(0.045);
    leaf.positionNode = drop.add(vec3(lx.mul(cos(spin)).sub(ly.mul(cos(flip)).mul(sin(spin))), ly.mul(sin(flip)).abs().add(0.005), lx.mul(sin(spin)).add(ly.mul(cos(flip)).mul(cos(spin)))));
    leaf.colorNode = mix(vec3(0.20, 0.26, 0.07), vec3(0.36, 0.24, 0.06), step(0.55, seed.x)).mul(glow).mul(sin(flip).mul(0.25).add(0.85));
    leaf.opacityNode = step(vec2(p.x, p.y.mul(float(1.7).add(p.x))).length(), 0.42).mul(smoothstep(0, 0.04, way)).mul(smoothstep(1, 0.96, way)).mul(crown.w);
    leaf.alphaTest = 0.4;
    this.leaves = new Mesh(many(LEAVES * FALL), leaf);

    // --- Debu halus di dekat kamera, terlihat saat melawan sinar rendah.
    const box = vec3(9, 4, 9), local = fract(seed.xyz.sub(cameraPosition.div(box)).add(vec3(t.mul(0.012), t.mul(seed.w.sub(0.6).mul(0.01)), t.mul(0.006)))).sub(0.5).mul(box), mote = sheet(), mr = normalize(vec3(local.z.negate(), 0, local.x));
    mote.positionNode = cameraPosition.add(local).add(mr.mul(positionLocal.x.mul(0.011))).add(vec3(0, positionLocal.y.mul(0.011), 0));
    mote.colorNode = env.glow.mul(1.3);
    mote.opacityNode = smoothstep(0.5, 0.1, p.length()).mul(saturate(dot(normalize(local), env.sun)).pow(3).mul(0.85).add(0.05)).mul(this.warm).mul(smoothstep(4.5, 2.5, local.length())).mul(smoothstep(0.4, 1, local.length())).mul(sin(t.mul(0.8).add(seed.w.mul(20))).mul(0.4).add(0.6));
    this.dust = new Mesh(many(170), mote);

    // --- Burung berputar di atas masjid: dua segitiga sayap yang mengepak.
    const wing = new BufferGeometry();
    wing.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0.16, 0, 0, -0.14, 0.42, 0, -0.10, 0, 0, 0.16, -0.42, 0, -0.10, 0, 0, -0.14]), 3));
    wing.setIndex([0, 1, 2, 3, 4, 5]);
    const mosque = map.places.find((q) => q.id === 'masjid') ?? { x: 0, z: 0 }, y0 = height(mosque.x, mosque.z);
    const ang = t.mul(0.19).add(seed.x.mul(1.5)).add(step(0.5, seed.w).mul(2.6)), rad = seed.y.mul(16).add(34).add(sin(t.mul(0.23).add(seed.z.mul(3))).mul(7)), heading = ang.negate(), beat = sin(t.mul(seed.z.mul(3).add(8.5)).add(seed.x.mul(9))).mul(smoothstep(-0.4, 0.3, sin(t.mul(0.5).add(seed.y.mul(6)))));
    const bird = new MeshBasicNodeMaterial({ side: DoubleSide }), bx = positionLocal.x, bz = positionLocal.z, by = bx.abs().mul(beat).mul(0.75).add(bx.abs().mul(0.12));
    bird.positionNode = vec3(mosque.x + 14, y0 + 30, mosque.z).add(vec3(cos(ang).mul(rad), sin(t.mul(0.31).add(seed.w.mul(6.3))).mul(4).add(seed.z.mul(8)), sin(ang).mul(rad))).add(vec3(bx.mul(cos(heading)).add(bz.mul(sin(heading))), by, bz.mul(cos(heading)).sub(bx.mul(sin(heading)))));
    bird.colorNode = max(env.horizon.mul(0.10), vec3(0.012));
    this.birds = new Mesh(many(FLOCK, wing), bird);

    // --- Cipratan dan debu roda: butir dilempar dari CPU, lintasannya dihitung di GPU.
    const drops = many(DROPS);
    this.born = new InstancedBufferAttribute(new Float32Array(DROPS * 4).fill(-99), 4); this.thrown = new InstancedBufferAttribute(new Float32Array(DROPS * 4), 4);
    drops.setAttribute('lahir', this.born); drops.setAttribute('lempar', this.thrown);
    const start = attribute<'vec4'>('lahir', 'vec4'), v0 = attribute<'vec4'>('lempar', 'vec4'), dusty = v0.w, old = t.sub(start.w).max(0), span = mix(float(0.55), float(1.7), dusty).mul(seed.w.mul(0.5).add(0.7)), done = old.div(span).min(1);
    const slow = mix(old, float(1).sub(exp(old.mul(-2.2))).div(2.2), dusty), away = start.xyz.add(v0.xyz.mul(slow)).add(vec3(0, mix(old.mul(old).mul(-4.9), old.mul(0.22), dusty), 0));
    const look = cameraPosition.sub(away), side = normalize(vec3(look.z, 0, look.x.negate())), wide = mix(done.mul(0.26).add(0.045), done.sqrt().mul(1.15).add(0.12), dusty).mul(seed.y.mul(0.6).add(0.7)), mist = sheet();
    mist.positionNode = away.add(side.mul(positionLocal.x.mul(wide))).add(vec3(0, positionLocal.y.mul(wide).max(start.y.sub(away.y).add(0.005)), 0)).sub(vec3(0, step(1, done).mul(500), 0));
    const speck = texture(sharedNoise(), uv().mul(mix(float(0.55), float(0.3), dusty)).add(seed.xy)), blob = smoothstep(0.5, 0.08, p.length());
    mist.colorNode = mix(glow.mul(vec3(0.86, 0.92, 0.97)), glow.mul(vec3(0.62, 0.52, 0.41)), dusty);
    mist.opacityNode = blob.mul(mix(smoothstep(0.42, 0.62, speck.r).mul(0.42), smoothstep(0.25, 0.7, speck.g).mul(0.32), dusty)).mul(float(1).sub(done).pow(1.3)).mul(smoothstep(0.4, 1.4, look.length()));
    this.spray = new Mesh(drops, mist); this.spray.visible = false;

    for (const m of [this.spray, this.puffs, this.leaves, this.dust, this.birds]) { m.frustumCulled = false; m.renderOrder = 4; scene.add(m); }
  }

  setLevel(level: 0 | 1 | 2): void {
    this.dust.visible = level > 0;
    (this.dust.geometry as InstancedBufferGeometry).instanceCount = level > 1 ? 170 : 90;
  }

  /** Roda melempar air di jalan basah, atau debu di tanah kering. */
  kick(dt: number, wheels: Wheel[], eye: Vector3, isRoad: (x: number, z: number) => boolean): void {
    const wet = env.wet.value, now = env.time.value;
    let n = 0;
    this.quiet += dt;
    for (const w of wheels) {
      const pace = Math.abs(w.speed);
      if (pace < 2.6 || Math.hypot(w.x - eye.x, w.z - eye.z) > 34) continue;
      const water = wet > 0.55, foot = w.rear === 0;
      if (!water && (wet > 0.2 || isRoad(w.x, w.z))) continue;
      let count = Math.min(pace, 14) * (foot ? 1.1 : water ? 5.2 : 1.8) * dt * (water ? wet : 1);
      count = Math.floor(count) + (Math.random() < count % 1 ? 1 : 0);
      const s = Math.sin(w.yaw), c = Math.cos(w.yaw), back = w.speed > 0 ? 1 : -1;
      for (; count > 0 && n < 24; count--, n++) {
        const k = this.nextDrop, side = (Math.random() < 0.5 ? -1 : 1) * w.side, out = (Math.random() - 0.5) * 1.6 + Math.sign(side) * 0.5, lift = water ? 0.8 + Math.random() * Math.min(pace * 0.16, 1.7) : 0.25 + Math.random() * 0.4, drag = pace * (water ? 0.42 : 0.2) * back;
        this.nextDrop = (k + 1) % DROPS;
        this.born.setXYZW(k, w.x - s * w.rear * back + c * side, w.y + 0.05, w.z - c * w.rear * back - s * side, now);
        this.thrown.setXYZW(k, s * drag + c * out, lift, c * drag - s * out, water ? 0 : 1);
      }
    }
    if (n) { this.quiet = 0; this.born.needsUpdate = this.thrown.needsUpdate = true; }
    this.spray.visible = this.quiet < 2.5;
  }

  update(p: Vector3, eye: Vector3, still: Source[], moving: Source[], sky: { mood: { day: number; gold: number; night: number; rain: number } }): void {
    const { gold, day, rain, night } = sky.mood, near = (q: { x: number; z: number }) => Math.hypot(q.x - eye.x, q.z - eye.z);
    this.warm.value = (0.25 + gold * 0.75) * day * (1 - rain);
    this.birds.visible = night < 0.6 && rain < 0.4;
    // Sumber diam memegang slot tetap selama masih dekat, jadi kepulannya tidak meloncat.
    if (this.tick % 30 === 0) {
      const s = still.filter((q) => near(q) < 45).sort((a, b) => near(a) - near(b)).slice(0, 4);
      for (let i = 0; i < 4; i++) { const q = s[i]; this.at[i].set(q?.x ?? 0, q?.y ?? -999, q?.z ?? 0, q ? q.amount : 0); this.go[i].set(0, 0, 0, q?.kind === 'uap' ? 1 : 0); }
      const c = [-1, 0, 1].flatMap((a) => [-1, 0, 1].flatMap((b) => this.crowns.get((Math.floor(p.x / 60) + a) * 65536 + Math.floor(p.z / 60) + b) ?? [])).filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 30).sort((a, b) => near(a) - near(b)).slice(0, LEAVES);
      this.trees.forEach((v, i) => { const q = c[i]; v.set(q?.x ?? 0, q ? this.height(q.x, q.z) : -999, q?.z ?? 0, q ? 1 : 0); });
    }
    this.tick++;
    const m = moving.filter((q) => near(q) < 28).sort((a, b) => near(a) - near(b)).slice(0, SLOTS - 4);
    for (let i = 4; i < SLOTS; i++) { const q = m[i - 4]; this.at[i].set(q?.x ?? 0, q?.y ?? -999, q?.z ?? 0, q ? q.amount : 0); this.go[i].set(q?.vx ?? 0, q?.vz ?? 0, 0, 2); }
  }
}
