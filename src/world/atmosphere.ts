import {
  BackSide, BufferAttribute, Color, DataTexture, DirectionalLight, FloatType, HemisphereLight, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, NearestFilter, PMREMGenerator, PlaneGeometry, PointLight, RGBAFormat, Scene, SphereGeometry, SpotLight, Vector2, Vector3,
  type Node, type RenderTarget, type WebGPURenderer,
} from 'three/webgpu';
import { Fn, attribute, cameraPosition, color, cos, dot, exp, float, floor, fog, fract, max, mix, normalize, positionLocal, positionWorld, positionWorldDirection, pow, saturate, sin, smoothstep, step, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { env } from '../core/env.ts';
import { sharedNoise } from '../core/noise.ts';
import { SHADOW_DEPTH, softShadow, spread } from './bayangan.ts';
import { aimPhoto, cloudVeil, photoSky } from './langitfoto.ts';
import { aimSky, clearSky, skyLight } from './skylut.ts';

/** Pengali tabel langit ke skala cahaya adegan. */
const SKY = 5.2;
const horizon = Fn(([dir]: [Node<'vec3'>]) => mix(clearSky(normalize(vec3(dir.x, 0.035, dir.z))).mul(SKY), mix(env.horizon, env.glow, pow(saturate(dot(dir, env.sun)), 5).mul(0.7)), env.dull));
/** Bintang: sel acak di kubah langit, sebagian berkelip. */
const stars = Fn(([dir]: [Node<'vec3'>]) => {
  const p = dir.xz.div(dir.y.max(0).add(0.35)).mul(95), id = floor(p), h = fract(sin(dot(id, vec2(127.1, 311.7))).mul(43758.5453)), g = fract(h.mul(71.7)), at = fract(p).sub(vec2(h.mul(0.6).add(0.2), g.mul(0.6).add(0.2)));
  const spark = smoothstep(0.075, 0.0, at.length()).mul(step(0.90, fract(h.mul(17.3)))).mul(g.mul(g).add(0.12)).mul(sin(env.time.mul(g.mul(4).add(1)).add(h.mul(40))).mul(0.25).add(0.75));
  return vec3(1, 0.95, 0.88).mul(spark).mul(smoothstep(0.04, 0.3, dir.y));
});
const sky = Fn(([dir]: [Node<'vec3'>]) => {
  // Siang: foto langit. Malam: gelap berbintang dengan tebal awan dari foto mendung.
  const veil = cloudVeil(dir), dark = mix(horizon(dir), env.zenith, pow(saturate(dir.y), 0.55));
  const cover = smoothstep(0.75, 1.5, veil).mul(env.cloud);
  const night = mix(dark, env.cloudLit.mul(veil.mul(0.7)), cover.mul(0.75)).add(stars(dir).mul(env.night.mul(env.night)).mul(float(1).sub(env.rain.mul(4).min(1))).mul(float(1).sub(cover)).mul(0.9));
  // Dekat cakrawala langit menyatu dengan kabut, supaya gunung jauh tidak punya garis tepi.
  const open = mix(photoSky(dir), horizon(dir), exp(max(dir.y, 0).mul(-15)).mul(0.9));
  const base = mix(open, night, env.night), toSun = saturate(dot(dir, env.sun));
  const disk = color(0xfff1d0).mul(pow(toSun, 2600).mul(12)).add(env.glow.mul(pow(toSun, 60).mul(0.22)));
  return base.add(disk.mul(env.sunDisk));
});
const c = (h: number) => new Color(h);
const KEYS = {
  day: { horizon: c(0xc9d8e4), zenith: c(0x3273bb), glow: c(0xfff0d6), sun: c(0xfff0da), ground: c(0x77705f), sky: c(0xb2cbe6) },
  gold: { horizon: c(0xe9d6c4), zenith: c(0x5a84c0), glow: c(0xffd29a), sun: c(0xffcf9a), ground: c(0x6f6558), sky: c(0xa9bbd8) },
  night: { horizon: c(0x2c3040), zenith: c(0x10141f), glow: c(0x4a4044), sun: c(0xa9acc4), ground: c(0x24262c), sky: c(0x565d74) },
  rain: { horizon: c(0x8f9ea6), zenith: c(0x5f7280), glow: c(0xa8b0b4), sun: c(0xc9d2d8), ground: c(0x6a675f), sky: c(0xaab8c2) },
};
type Key = keyof (typeof KEYS)['day'];
const SOFT: unknown[] = [];
const LAMP_RANGE = 17, ROOM_SKY = c(0xfff3e2), ROOM_GROUND = c(0x9a8a76);
const white = c(0xfdfbf6), peach = c(0xffd9a8), grey = c(0x9aa3a8), slate = c(0xa9adb2), mauve = c(0xb59a8c), lead = c(0x6f787f);

/** Waktu, matahari, kabut, hujan, dan lampu jalan. Satu-satunya yang mengubah `env`. */
export class Atmosphere {
  readonly light = new DirectionalLight(0xffffff, 3);
  private readonly hemi = new HemisphereLight(0xffffff, 0x888888, 1);
  private readonly lamps: PointLight[] = [];
  private readonly drizzle = new Rain();
  /** Lampu depan kendaraan pemain; satu saja, dan tetap ada supaya shader tidak dikompilasi ulang. */
  private readonly beam = new SpotLight(0xffe6bd, 0, 42, 0.52, 0.75, 1.1);
  private readonly scene: Scene;
  private readonly skyScene = new Scene();
  private pmrem: PMREMGenerator | null = null;
  private envMap: RenderTarget | null = null;
  private envAt = -99;
  private shadowRange = 60;
  /** Jam 0-24. */
  hour = 7.4;
  rain = 0;
  /** Target hujan 0/1; berubah perlahan. */
  /** Hujan jarang: 20-40 menit main sekali, kurang dari satu setengah menit. */
  raining = false;
  /** Bobot suasana untuk color grading. */
  mood = { day: 1, gold: 0, night: 0, rain: 0 };
  weather = 1100 + Math.random() * 500;
  private readonly beamed = new Color();
  private readonly shade = new Color();
  private readonly tone = new Color();
  private readonly warm = new Color();
  /** Di dalam ruangan: langit tidak lagi menerangi dari segala arah, lampu ruangan menyala. */
  room: { lamps: { x: number; y: number; z: number; power: number; color?: number }[]; big: boolean } | null = null;

  constructor(scene: Scene) {
    this.scene = scene;
    scene.backgroundNode = sky(positionWorldDirection);
    const ray = positionWorld.sub(cameraPosition);
    const thin = exp(max(positionWorld.y, 0).mul(-0.0004));
    // Kabut tipis di dasar lembah saat pagi, ditambah haze jarak jauh.
    const far = exp(ray.length().mul(env.haze).mul(thin).negate());
    // Lapisan debu dan uap di jalan: cepat menebal dalam ratusan meter, tetapi berhenti di env.dust supaya gunung tetap terlihat.
    const dust = float(1).sub(float(1).sub(exp(ray.length().mul(-0.0062))).mul(env.dust));
    scene.fogNode = fog(horizon(normalize(ray)).mul(float(1).sub(env.rain.mul(float(1).sub(env.night)).mul(smoothstep(0.01, 0.07, normalize(ray).y)).mul(0.30))), float(1).sub(far.mul(dust)));
    const dome = new Mesh(new SphereGeometry(10, 24, 16), new MeshBasicNodeMaterial({ side: BackSide }));
    (dome.material as MeshBasicNodeMaterial).colorNode = mix(sky(normalize(positionLocal)), env.horizon.mul(0.35), smoothstep(0.02, -0.12, normalize(positionLocal).y));
    this.skyScene.add(dome);
    this.light.shadow.camera.layers.enable(3); // SHADOW di actor.ts: badan kasar yang hanya membuat bayangan
    this.light.shadow.bias = -0.0003;
    this.light.shadow.normalBias = 0.03;
    scene.add(this.hemi, this.light, this.light.target, this.beam, this.beam.target);
    scene.add(this.drizzle.drops, this.drizzle.splashes);
  }

  /** Arahkan lampu depan; null = padam. */
  headlight(at: Vector3 | null, yaw: number): void {
    this.beam.intensity = at ? this.mood.night * 420 + this.mood.rain * 60 : 0;
    if (!at) return;
    this.beam.position.copy(at);
    this.beam.target.position.set(at.x + Math.sin(yaw) * 9, at.y - 1.15, at.z + Math.cos(yaw) * 9);
  }

  /** Lampu titik dibuat tetap jumlahnya supaya shader tidak dikompilasi ulang saat malam. */
  setLamps(n: number): void {
    while (this.lamps.length > n) this.scene.remove(this.lamps.pop()!);
    while (this.lamps.length < n) {
      const l = new PointLight(0xffb878, 0, LAMP_RANGE, 1.5);
      this.lamps.push(l);
      this.scene.add(l);
    }
  }

  /** `fine` = 0 tepi lembut hemat, 1 tepi lembut dengan lebih banyak cuplikan. */
  setShadows(size: number, range: number, fine = 0): void {
    this.light.castShadow = size > 0;
    if (!size) return;
    this.shadowRange = range;
    const { shadow } = this.light;
    spread(range, size);
    (shadow as unknown as { filterNode: unknown }).filterNode = SOFT[fine] ??= fine ? softShadow(4, 10) : softShadow(3, 6);
    shadow.mapSize.set(size, size);
    shadow.map?.dispose();
    shadow.map = null;
    Object.assign(shadow.camera, { left: -range, right: range, top: range, bottom: -range, near: 1, far: 1 + SHADOW_DEPTH });
    shadow.camera.updateProjectionMatrix();
  }

  /** Bayangan dihitung ulang tiap sekian gambar; 2 cukup untuk mata dan memangkas separuh bebannya. */
  selang = 1;
  private giliran = 0;
  update(dt: number, clockRate: number, p: Vector3, ground: number, lampSpots: { x: number; y: number; z: number; power?: number }[], renderer: WebGPURenderer, cover: { top: (x: number, z: number) => number; ground: (x: number, z: number) => number }): void {
    this.hour = (this.hour + dt * clockRate) % 24;
    { const s = this.light.shadow; s.autoUpdate = this.selang < 2; if (this.selang > 1 && this.giliran++ % this.selang === 0) s.needsUpdate = true; }
    env.time.value += dt;
    this.weather -= dt;
    if (this.weather < 0) { this.raining = !this.raining; this.weather = this.raining ? 45 + Math.random() * 35 : 1300 + Math.random() * 1100; }
    this.rain += Math.min(Math.max((this.raining ? 1 : 0) - this.rain, -dt / 12), dt / 9);
    env.wet.value += Math.min(Math.max((this.rain > 0.15 ? 1 : env.night.value * 0.34) - env.wet.value, -dt / 70), dt / 14);

    const a = ((this.hour - 6) / 12) * Math.PI, up = Math.sin(a);
    const day = smooth(-0.06, 0.12, up), gold = smooth(-0.12, 0.02, up) * (1 - smooth(0.30, 0.72, up)), night = 1 - smooth(-0.1, 0.1, up);
    const mixKey = (k: Key, out: Color): Color => out.copy(KEYS.night[k]).lerp(KEYS.day[k], day).lerp(KEYS.gold[k], gold * 0.95).lerp(KEYS.rain[k], this.rain * 0.75 * day);
    mixKey('horizon', env.horizon.value as Color);
    mixKey('zenith', env.zenith.value as Color);
    mixKey('glow', env.glow.value as Color);
    env.night.value = night;
    env.cloud.value = 0.42 + this.rain * 0.58;
    (env.cloudLit.value as Color).set(0x2a3448).lerp(white, day).lerp(peach, gold * 0.75).lerp(grey, this.rain * day);
    (env.cloudShade.value as Color).set(0x121826).lerp(slate, day).lerp(mauve, gold * 0.7).lerp(lead, this.rain * day);
    this.mood = { day, gold, night, rain: this.rain };
    env.dust.value = 0.30 * day + gold * 0.12 + night * 0.42 + this.rain * 0.25;
    env.sunDisk.value = day * (1 - this.rain);
    // Cahaya dari tabel hamburan: sinar menguning lalu memerah saat rendah, bayangan tetap kebiruan.
    const height = Math.asin(Math.min(Math.max(up * 0.95, -1), 1)) * 57.3;
    aimSky(Math.max(height, -8));
    env.dull.value = Math.max(night * 0.94, this.rain * 0.9);
    skyLight('sinar', Math.max(height, 3), this.beamed); skyLight('langit', Math.max(height, 2), this.shade);
    const clear = day * (1 - this.rain);
    (env.cloudLit.value as Color).lerp(this.tone.copy(this.beamed).multiplyScalar(0.62).add(this.warm.copy(this.shade).multiplyScalar(1.1)), clear);
    (env.cloudShade.value as Color).lerp(this.tone.copy(this.beamed).multiplyScalar(0.15).add(this.warm.copy(this.shade).multiplyScalar(1.7)), clear);
    const morning = smooth(5, 6.3, this.hour) * (1 - smooth(7.2, 9, this.hour));
    env.haze.value = 0.000045 + morning * 0.00006 + this.rain * 0.0011 + night * 0.00004;
    const sun = env.sun.value as Vector3;
    if (up > -0.05) sun.set(Math.cos(a) * 1.1, Math.max(up * 0.72, 0.05), -0.42).normalize(); else sun.set(0.35, 0.8, 0.45).normalize(); // malam: bulan
    aimPhoto(sun, (1 - gold) * (1 - this.rain), gold * (1 - this.rain), this.rain);
    mixKey('sun', this.light.color);
    this.light.color.lerp(this.tone.copy(this.beamed).multiplyScalar(1 / Math.max(this.beamed.r, 0.01)), clear * 0.85);
    this.light.intensity = (0.45 + 3.5 * day) * (1 - this.rain * 0.82);
    mixKey('sky', this.hemi.color);
    this.hemi.color.lerp(this.tone.copy(this.shade).multiplyScalar(1 / Math.max(this.shade.b, 0.01)).lerp(white, 0.35), clear * 0.7);
    mixKey('ground', this.hemi.groundColor);
    this.hemi.intensity = 0.62 + day * 0.42 + night * 0.5 + this.rain * day * 0.75;

    if (this.room) {
      const dim = this.lamps.length < 2;
      this.hemi.color.lerp(ROOM_SKY, 0.6); this.hemi.groundColor.lerp(ROOM_GROUND, 0.6);
      this.hemi.intensity = (this.room.big ? 1.15 : 0.95) + (dim ? 0.75 : 0) + day * 0.2;
      this.light.intensity *= this.light.castShadow ? 1 : 0.12;
    }
    const snap = this.shadowRange / 16;
    this.light.target.position.set(Math.round(p.x / snap) * snap, Math.round(ground), Math.round(p.z / snap) * snap);
    this.light.position.copy(this.light.target.position).addScaledVector(sun, 200);
    this.lamps.forEach((l, i) => {
      const r = this.room?.lamps[i], s = this.room ? r : lampSpots[i];
      l.intensity = r ? r.power * (0.55 + night * 0.5) : s ? night * 46 * ((s as { power?: number }).power ?? 1) : 0;
      l.color.set(r?.color ?? 0xffb878);
      if (r && !r.color) l.color.set(0xffd2a0);
      if (s) l.position.set(s.x, s.y, s.z);
    });
    env.rain.value = this.rain;
    this.scene.environmentIntensity = this.room ? 0.26 : 0.62;
    this.drizzle.update(this.room ? 0 : this.rain, p, cover.top, cover.ground);

    // Pantulan langit untuk material; diperbarui jarang karena langit berubah pelan.
    const stamp = this.hour * 60 + this.rain * 40;
    if (Math.abs(stamp - this.envAt) > 18) {
      this.envAt = stamp;
      this.pmrem ??= new PMREMGenerator(renderer);
      const old = this.envMap;
      this.envMap = this.pmrem.fromScene(this.skyScene, 0, 0.1, 100);
      this.scene.environment = this.envMap.texture;
      old?.dispose();
    }
  }
}

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

const MAP = 64, SPAN = 28;
/**
 * Hujan di sekitar kamera. Peta kecil (28 x 28 m) menyimpan tinggi penutup dan tinggi tanah, jadi tetes berhenti di atap
 * atau kanopi, tidak jatuh di bawahnya, dan percikannya muncul tepat di tempat tetes mendarat.
 */
class Rain {
  readonly drops: Mesh;
  readonly splashes: Mesh;
  private readonly data = new Float32Array(MAP * MAP * 4);
  private readonly map = new DataTexture(this.data, MAP, MAP, RGBAFormat, FloatType);
  private readonly centre = uniform(new Vector2(1e6, 1e6));

  constructor() {
    this.map.minFilter = this.map.magFilter = NearestFilter;
    this.map.needsUpdate = true;
    const landing = (p: Node<'vec2'>) => texture(this.map, p.sub(this.centre).div(SPAN).add(0.5)).level(float(0));
    const quad = new PlaneGeometry(1, 1);
    const make = (n: number): InstancedBufferGeometry => {
      const g = new InstancedBufferGeometry();
      g.setIndex(quad.index);
      for (const k of ['position', 'uv']) g.setAttribute(k, quad.getAttribute(k) as BufferAttribute);
      g.setAttribute('seed', new InstancedBufferAttribute(new Float32Array(n * 4).map(() => Math.random()), 4));
      return g;
    };
    const tall = 15, box = 24, seed = attribute<'vec4'>('seed', 'vec4');
    // Tetes: garis tipis yang jatuh miring tertiup angin, lebih tebal di dekat kamera.
    const fall = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const speed = seed.w.mul(3).add(10.5), size = vec3(box, tall, box);
    const at = seed.xyz.mul(size).sub(vec3(cameraPosition.x, env.time.mul(speed).add(cameraPosition.y), cameraPosition.z));
    const local = fract(at.div(size)).sub(0.5).mul(size), centre = cameraPosition.add(local);
    const across = normalize(vec3(local.z.negate(), 0, local.x)), dry = landing(centre.xz);
    // Pemain (kepala dan bahu, atau payungnya) juga menahan tetes.
    const body = step(centre.xz.sub(env.shield.xz).length(), env.shield.w).mul(step(centre.y, env.shield.y));
    const open = step(max(dry.x, dry.y), centre.y).mul(float(1).sub(body));
    const len = seed.w.mul(0.45).add(0.45);
    fall.positionNode = centre.add(across.mul(positionLocal.x.mul(local.length().mul(0.0012).add(0.0025)))).add(vec3(positionLocal.y.mul(len).mul(0.12), positionLocal.y.mul(len), positionLocal.y.mul(len).mul(0.05))).add(vec3(0, float(1).sub(open).mul(-500), 0));
    const lamp = mix(vec3(0.80, 0.86, 0.90), vec3(0.42, 0.37, 0.32), env.night);
    fall.colorNode = lamp;
    fall.opacityNode = smoothstep(0.5, 0.15, uv().x.sub(0.5).abs()).mul(smoothstep(0, 0.35, uv().y)).mul(smoothstep(0.8, 3.2, local.length())).mul(0.5).mul(env.rain.mul(0.5).add(0.5));
    fall.fog = false;
    this.drops = new Mesh(make(4200), fall);
    // Percikan: mahkota kecil yang mekar lalu hilang, berpindah tempat setiap siklus.
    const burst = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const clock = env.time.mul(seed.w.mul(1.2).add(2.6)).add(seed.z.mul(9)), life = fract(clock), turn = floor(clock);
    const hash = (k: number) => fract(sin(turn.mul(12.9898).add(seed.x.mul(78.233)).add(seed.y.mul(37.7)).add(k)).mul(43758.5453));
    const wide = vec2(hash(1), hash(5)).sub(0.5).mul(18).add(this.centre);
    // Sebagian percikan jatuh di kepala, bahu, atau kain payung pemain.
    const own = step(seed.w, mix(float(0.045), float(0.09), env.shieldKind)).mul(step(landing(env.shield.xz).x, env.shield.y));
    const angle = hash(1).mul(6.2832), out = hash(5).sqrt().mul(env.shield.w).mul(0.95), rel = vec2(cos(angle), sin(angle)).mul(out);
    const spot = mix(wide, env.shield.xz.add(rel), own), hit = landing(spot);
    const skin = env.shield.y.sub(mix(step(0.1, out).mul(0.27).add(out.mul(0.12)), out.mul(out).mul(0.72), env.shieldKind));
    const y = mix(max(hit.x, hit.y).add(0.01), skin, own);
    const base = vec3(spot.x, y, spot.y), ray = cameraPosition.sub(base), right = normalize(vec3(ray.z, 0, ray.x.negate()));
    const grow = life.mul(0.042).add(0.014).mul(mix(float(1), float(0.62), own));
    burst.positionNode = base.add(right.mul(positionLocal.x.mul(grow).mul(1.5))).add(vec3(0, positionLocal.y.add(0.5).mul(grow), 0));
    const q = uv().sub(vec2(0.5, 0)), arc = smoothstep(0.16, 0.05, q.length().sub(0.42).abs()).mul(smoothstep(0.25, 0.7, texture(sharedNoise(), uv().mul(vec2(1.4, 0.5)).add(seed.xy)).r.add(0.15)));
    burst.colorNode = lamp;
    burst.opacityNode = arc.mul(float(1).sub(life)).mul(0.5).mul(smoothstep(14, 5, ray.length()));
    burst.fog = false;
    this.splashes = new Mesh(make(1100), burst);
    for (const m of [this.drops, this.splashes]) { m.frustumCulled = false; m.visible = false; m.renderOrder = 5; }
  }

  update(amount: number, p: Vector3, top: (x: number, z: number) => number, ground: (x: number, z: number) => number): void {
    this.drops.visible = this.splashes.visible = amount > 0.02;
    if (!this.drops.visible) return;
    (this.drops.geometry as InstancedBufferGeometry).instanceCount = Math.floor(4200 * Math.min(amount * 1.1, 1));
    (this.splashes.geometry as InstancedBufferGeometry).instanceCount = Math.floor(1100 * amount);
    const c = this.centre.value as Vector2;
    if (Math.hypot(p.x - c.x, p.z - c.y) < 1.5) return;
    c.set(p.x, p.z);
    for (let j = 0; j < MAP; j++) for (let i = 0; i < MAP; i++) {
      const x = p.x + ((i + 0.5) / MAP - 0.5) * SPAN, z = p.z + ((j + 0.5) / MAP - 0.5) * SPAN, k = (j * MAP + i) * 4;
      this.data[k] = top(x, z);
      this.data[k + 1] = ground(x, z);
    }
    this.map.needsUpdate = true;
  }
}
