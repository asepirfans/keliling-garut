import { AdditiveBlending, LinearSRGBColorSpace, NodeMaterial, RenderPipeline, Vector3, type Node, type PerspectiveCamera, type Scene, type WebGPURenderer } from 'three/webgpu';
import { Fn, acesFilmicToneMapping, dot, float, fract, max, mix, pass, pow, saturate, screenCoordinate, screenSize, screenUV, sin, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { env } from '../core/env.ts';
import { bokeh, contact, crisp, lens } from './lensa.ts';
import { follow, mirror, motionBlur, screenReflection } from './gerak.ts';

/**
 * Satu gaya warna, meniru cetakan film: hitam tidak pernah pekat (floor) dan putih tidak pernah murni (ceil),
 * dengan rona berbeda di gelap dan terang.
 */
export interface Grade { exposure: number; contrast: number; saturation: number; floor: number; ceil: number; warmth: number; bloom: number; vignette: number }
export type Mood = 'day' | 'gold' | 'night' | 'rain';
export type Style = 'natural' | 'hangat' | 'dingin';
export const STYLES: Record<Style, Record<Mood, Grade>> = {
  natural: {
    day: { exposure: 1.18, contrast: 0.26, saturation: 1.16, floor: 0x0d0f12, ceil: 0xfcfaf4, warmth: 0.02, bloom: 0.07, vignette: 0.16 },
    gold: { exposure: 1.08, contrast: 0.28, saturation: 1.08, floor: 0x0f0f12, ceil: 0xfcf3e4, warmth: 0.0, bloom: 0.16, vignette: 0.22 },
    night: { exposure: 2.3, contrast: 0.22, saturation: 1.0, floor: 0x0b0d14, ceil: 0xf8ecd6, warmth: 0.03, bloom: 0.36, vignette: 0.30 },
    rain: { exposure: 1.32, contrast: 0.24, saturation: 1.12, floor: 0x10151a, ceil: 0xe9eef1, warmth: 0.0, bloom: 0.12, vignette: 0.24 },
  },
  hangat: {
    day: { exposure: 0.92, contrast: 0.36, saturation: 1.14, floor: 0x1c1a1a, ceil: 0xf6ecda, warmth: 0.10, bloom: 0.10, vignette: 0.30 },
    gold: { exposure: 0.84, contrast: 0.36, saturation: 1.12, floor: 0x221c1b, ceil: 0xf3dfbc, warmth: 0.11, bloom: 0.20, vignette: 0.38 },
    night: { exposure: 1.75, contrast: 0.30, saturation: 1.12, floor: 0x1f1b1e, ceil: 0xf6e2bd, warmth: 0.08, bloom: 0.40, vignette: 0.44 },
    rain: { exposure: 1.02, contrast: 0.32, saturation: 1.08, floor: 0x1c1e20, ceil: 0xe2e4de, warmth: 0.02, bloom: 0.16, vignette: 0.38 },
  },
  dingin: {
    day: { exposure: 1.02, contrast: 0.42, saturation: 0.96, floor: 0x0f161c, ceil: 0xf1f6f8, warmth: -0.05, bloom: 0.08, vignette: 0.26 },
    gold: { exposure: 0.92, contrast: 0.42, saturation: 0.98, floor: 0x101820, ceil: 0xf6ecdc, warmth: 0.0, bloom: 0.18, vignette: 0.32 },
    night: { exposure: 1.65, contrast: 0.36, saturation: 0.95, floor: 0x0a121c, ceil: 0xeef0ea, warmth: -0.03, bloom: 0.36, vignette: 0.38 },
    rain: { exposure: 1.1, contrast: 0.36, saturation: 0.86, floor: 0x10181f, ceil: 0xdfe8ee, warmth: -0.05, bloom: 0.12, vignette: 0.32 },
  },
};

const u = { exposure: uniform(1), contrast: uniform(0.4), saturation: uniform(1.1), floor: uniform(new Vector3()), ceil: uniform(new Vector3(1, 1, 1)), warmth: uniform(0), vignette: uniform(0.3) };

/**
 * Rantai gambar akhir. Semua tingkat: pantulan layar di permukaan basah, blur gerak saat ngebut, dan grading; keduanya
 * hanya dihitung kalau ada yang basah atau sedang melaju. Sedang dan tinggi: ditambah bloom dan oklusi sudut (GTAO).
 */
export class Look {
  private readonly renderer: WebGPURenderer;
  private readonly scene: Scene;
  private readonly camera: PerspectiveCamera;
  private pipeline: RenderPipeline | null = null;
  /** HP: semua digambar langsung ke layar, lihat `langsung`. */
  langsung = false;
  private glow: ReturnType<typeof bloom> | null = null;
  private level = -9;
  style: Style = 'natural';
  /** Pengali kejenuhan warna dan kecerahan dari setelan. */
  strength = 1;
  brightness = 1;
  private trash: { dispose(): void }[] = [];

  constructor(renderer: WebGPURenderer, scene: Scene, camera: PerspectiveCamera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
  }

  /** -1 warna saja tanpa efek layar, 0 + pantulan dan blur gerak, 1 + bloom dan AO setengah resolusi, 2 AO lebih rapat. */
  setLevel(level: -1 | 0 | 1 | 2): void {
    if (level === this.level) return;
    this.level = level;
    if (this.langsung) return;
    this.dispose();
    // Tingkat paling ringan juga melepas MSAA: empat cuplikan per titik paling mahal di GPU kecil.
    const scenePass = level < 0 ? pass(this.scene, this.camera, { samples: 0 }) : pass(this.scene, this.camera, { samples: 4 });
    this.trash.push(scenePass);
    if (level < 0) { this.pipeline = new RenderPipeline(this.renderer, grade(tajamkan(scenePass.getTextureNode() as never))); this.trash.push(this.pipeline); return; }
    const colour = scenePass.getTextureNode(), depth = scenePass.getTextureNode('depth');
    let hdr = motionBlur(colour as never, depth as never, [5, 7, 11][level]) as Node<'vec3'>;
    // Lensa adegan: hanya dihitung saat kamera sinema menyala.
    hdr = bokeh(hdr, colour as never, depth as never, [26, 44, 64][level]) as Node<'vec3'>;
    const plain = crisp(depth as never);
    hdr = hdr.mul(mix(vec3(1), mix(vec3(0.5, 0.41, 0.385), vec3(1), contact(depth as never, [11, 14, 18][level])), plain));
    if (level > 0) {
      const occlusion = ao(depth, null as never, this.camera);
      occlusion.resolutionScale = 0.5;
      occlusion.radius.value = 0.55;
      occlusion.thickness.value = 0.8;
      occlusion.samples.value = level === 1 ? 8 : 14;
      this.trash.push(occlusion);
      // Rata-rata 4 cuplikan meredam derau AO tanpa lintasan tambahan.
      const t = occlusion.getTextureNode(), px = vec2(1).div(vec2(this.renderer.domElement.width || 1280, this.renderer.domElement.height || 720)).mul(1.5);
      const shade = t.sample(screenUV.add(px)).r.add(t.sample(screenUV.sub(px)).r).add(t.sample(screenUV.add(vec2(px.x, px.y.negate()))).r).add(t.sample(screenUV.add(vec2(px.x.negate(), px.y))).r).mul(0.25);
      hdr = hdr.mul(mix(vec3(0.16, 0.13, 0.12), vec3(1), pow(mix(float(1), saturate(shade), plain), 1.35)));
    }
    hdr = screenReflection(hdr, colour as never, depth as never, [10, 16, 26][level]) as Node<'vec3'>;
    if (level > 0) {
      this.glow = bloom(scenePass.getTextureNode(), 0.2, 0.55, 0.92);
      this.trash.push(this.glow);
      hdr = hdr.add(this.glow.rgb);
    }
    if (level === 0) hdr = hdr.add(tajamkan(colour as never, true));
    this.pipeline = new RenderPipeline(this.renderer, grade(hdr));
    this.trash.push(this.pipeline);
  }

  /** Campur gaya menurut waktu dan cuaca. */
  mood(m: { day: number; gold: number; night: number; rain: number }): void {
    const w = { night: m.night, gold: m.gold * (1 - m.night), rain: 0, day: 0 };
    w.rain = m.rain * (1 - m.night) * 0.9;
    w.gold *= 1 - w.rain;
    w.day = Math.max(1 - w.night - w.gold - w.rain, 0);
    const sum = w.night + w.gold + w.rain + w.day, keys = ['day', 'gold', 'night', 'rain'] as const;
    const mixed = (k: Exclude<keyof Grade, 'floor' | 'ceil'>) => keys.reduce((t, q) => t + (STYLES[this.style][q][k] * w[q]) / sum, 0);
    for (const k of ['exposure', 'contrast', 'saturation', 'warmth', 'vignette'] as const) u[k].value = mixed(k);
    u.saturation.value *= this.strength;
    u.exposure.value *= this.brightness;
    // floor dan ceil dicampur langsung dalam nilai layar (sRGB), sama dengan ruang kerja grading.
    for (const k of ['floor', 'ceil'] as const) {
      const out = (u[k].value as Vector3).set(0, 0, 0);
      for (const q of keys) { const h = STYLES[this.style][q][k]; out.x += (((h >> 16) & 255) / 255) * (w[q] / sum); out.y += (((h >> 8) & 255) / 255) * (w[q] / sum); out.z += ((h & 255) / 255) * (w[q] / sum); }
    }
    if (this.glow) this.glow.strength.value = mixed('bloom');
  }

  /** Setelan pemain: blur gerak dan pantulan layar. */
  blur = true;
  set reflections(on: boolean) { mirror.value = on ? 1 : 0; }
  /** Lensa adegan: jarak fokus, bukaan 0-1, arah cahaya utama, dan kuat bayangan kontak. */
  readonly lensa = { focus: 3, open: 0, light: new Vector3(0.4, 0.8, 0.4), contact: 0 };
  private ride: { x: number; y: number; z: number } | null = null;
  private size = 2;
  private amount = 0;
  /** Kendaraan yang sedang dinaiki pemain; blur baru terasa di atas kira-kira 15 km/jam. */
  drive(dt: number, v: { x: number; y: number; z: number; speed: number; spec: { half: readonly number[] } } | null): void {
    const pace = v ? Math.min(Math.max((Math.abs(v.speed) - 4) / 9, 0), 1) : 0;
    this.amount = this.blur && v && dt > 0 ? Math.min(pace * (1 / 45 / dt), 2) : 0;
    this.ride = v ? { x: v.x, y: v.y + 0.85, z: v.z } : null;
    this.size = v ? Math.max(v.spec.half[2] + 0.25, 1.35) : 2;
  }
  /** Shader sedang disusun: layar tidak digambar dulu, supaya HP tidak membeku di gambar pertama. */
  menyusun = false;
  susun(): void { if (!this.langsung || this.menyusun) return; this.perlu = true; }
  private perlu = false;
  render(): void {
    if (this.menyusun) return;
    if (this.perlu) { this.perlu = false; this.menyusun = true; this.camera.updateMatrixWorld(); performance.mark('susun'); const usai = () => { this.menyusun = false; performance.mark('tersusun'); }; void Promise.race([this.renderer.compileAsync(this.scene, this.camera), new Promise((ok) => { setTimeout(ok, 9000); })]).then(usai, usai); return; }
    this.gambar();
  }
  private gambar(): void { if (this.langsung) { this.camera.updateMatrixWorld(); this.renderer.render(this.scene, this.camera); return; } const q = this.lensa; this.camera.updateMatrixWorld(); if (this.level >= 0) { lens(this.camera, q.focus, q.open, q.light, this.level > 0 || q.open > 0.01 ? q.contact : 0); follow(this.camera, this.amount, this.ride, this.size); } this.pipeline!.render(); }

  private dispose(): void {
    for (const t of this.trash) t.dispose();
    this.trash = [];
    this.glow = null;
    this.pipeline = null;
  }
}
/**
 * Penajam hemat: selisih titik ini dengan empat tetangganya, dibatasi supaya tepi terang tidak berbingkai. Menolong di HP, yang
 * gambarnya dibuat lebih kecil dari layarnya lalu diregangkan. `selisih` = hanya tambahannya.
 */
const tajamkan = (t: { sample(uv: Node<'vec2'>): Node<'vec4'> } & Node<'vec4'>, selisih = false): Node<'vec3'> => Fn(() => {
  const px = vec2(1).div(vec2(screenSize)), c = (t.sample(screenUV) as Node<'vec4'>).rgb.toVar(), at = (x: number, y: number) => (t.sample(screenUV.add(px.mul(vec2(x, y)))) as Node<'vec4'>).rgb;
  const mean = at(1, 0).add(at(-1, 0)).add(at(0, 1)).add(at(0, -1)).mul(0.25), limit = c.mul(0.22).add(0.004), d = c.sub(mean).mul(0.55).clamp(limit.negate(), limit);
  return vec3(selisih ? d : max(c.add(d), vec3(0)));
})();
const LUMA = vec3(0.2126, 0.7152, 0.0722);

/** Cahaya linear menjadi warna layar (sRGB, 0-1), tanpa butiran film. `dasar` 0 untuk cahaya yang ditambahkan: tidak ikut mengangkat hitamnya. */
const cetak = Fn(([hdr, dasar]: [Node<'vec3'>, Node<'float'>]) => {
  // Lampu keseimbangan putih: makin hangat, biru dan sedikit hijau ditahan sebelum tone mapping.
  const balance = mix(vec3(1), vec3(1.09, 0.97, 0.76), u.warmth);
  const film = vec3(acesFilmicToneMapping(hdr.mul(balance), u.exposure) as Node<'vec3'>);
  const g = pow(saturate(film), vec3(1 / 2.2)).toVar();
  g.assign(mix(g, g.mul(g).mul(float(3).sub(g.mul(2))), u.contrast));
  const l = dot(g, LUMA).toVar();
  // Nada tengah condong cokelat; hijau dan biru jenuh diredam supaya tidak terlihat seperti plastik.
  const rich = max(g.x, max(g.y, g.z)).sub(g.x.min(g.y.min(g.z)));
  g.assign(max(mix(vec3(l), g, u.saturation.mul(float(1).sub(smoothstep(0.35, 0.85, rich).mul(0.28)))), vec3(0)));
  const mids = smoothstep(0.08, 0.35, l).mul(smoothstep(0.85, 0.45, l));
  g.addAssign(vec3(0.055, 0.004, -0.055).mul(mids).mul(u.warmth));
  g.assign(u.floor.mul(dasar).add(g.mul(u.ceil.sub(u.floor))));
  const d = screenUV.sub(0.5);
  g.mulAssign(float(1).sub(smoothstep(0.16, 0.62, dot(d, d).mul(1.35)).mul(u.vignette)));
  return saturate(g);
});
/** Diekspor supaya ikut tervalidasi di tes WebGPU. */
export const grade = Fn(([hdr]: [Node<'vec3'>]) => {
  const g = vec3(cetak(hdr, float(1))).toVar(), l = dot(g, LUMA);
  const grain = fract(sin(dot(screenCoordinate.xy.add(env.time.mul(61).fract().mul(97)), vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5);
  g.addAssign(grain.mul(0.010).mul(float(1).sub(l.mul(0.6))));
  return vec4(pow(saturate(g), vec3(2.2)), 1);
});

/**
 * Cara menggambar untuk GPU HP: tanpa kanvas perantara HDR. Tiap bahan langsung mengeluarkan warna jadi, jadi seluruh gambar selesai
 * di dalam memori ubin GPU dan penghalus tepinya memakai bingkai layar 8-bit. Dipasang sekali sebelum bahan pertama dirakit.
 */
export function langsung(renderer: WebGPURenderer): void {
  renderer.outputColorSpace = LinearSRGBColorSpace; // sudah berupa warna layar; jangan diubah lagi
  const proto = NodeMaterial.prototype as unknown as { setupOutput(b: { renderer: WebGPURenderer }, o: Node<'vec4'>): Node<'vec4'> }, asli = proto.setupOutput;
  proto.setupOutput = function (this: NodeMaterial, b, o) {
    const r = asli.call(this, b, o); if (b.renderer.getRenderTarget() !== null || (this as { isShadowPassMaterial?: boolean }).isShadowPassMaterial) return r;
    const tambah = this.blending === AdditiveBlending, rapat = this.transparent || this.alphaToCoverage;
    return vec4(vec3(cetak(r.rgb, float(tambah ? 0 : 1))), rapat ? r.a : float(1)) as Node<'vec4'>;
  };
}
