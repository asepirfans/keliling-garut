import { DoubleSide, HalfFloatType, LinearFilter, Mesh, MeshBasicNodeMaterial, PerspectiveCamera, PlaneGeometry, RenderTarget, Shape, ShapeGeometry, Vector3, type BufferGeometry, type Object3D, type Scene, type WebGPURenderer } from 'three/webgpu';
import { float, mix, smoothstep, texture, uv, vec2, vec3 } from 'three/tsl';
import type { Vehicle } from './vehicle.ts';

/** Letak kaca spion kiri di ruang jala bodi (motor bebek dan matic: di setang), lebar dan tinggi kacanya; dari model aslinya. */
export interface Kaca { at: [number, number, number]; w: number; h: number; stang?: boolean }
export const KACA: Record<string, Kaca> = {
  matic: { at: [0.320, 1.2795, 0.155], w: 0.162, h: 0.105, stang: true },
  skuter: { at: [0.342, 1.2475, 0.242], w: 0.116, h: 0.085, stang: true },
  bebek: { at: [0.299, 1.2070, 0.13], w: 0.121, h: 0.080, stang: true },
  sport: { at: [0.325, 1.1430, 0.379], w: 0.120, h: 0.062 },
  patroli: { at: [0.311, 1.3545, 0.227], w: 0.161, h: 0.105, stang: true },
  keluarga: { at: [0.901, 1.3020, 0.626], w: 0.195, h: 0.136 },
  lcgc: { at: [0.857, 1.1050, 0.502], w: 0.162, h: 0.122 },
  suv: { at: [0.922, 1.1455, 0.569], w: 0.162, h: 0.121 },
  angkot: { at: [0.945, 1.4660, 1.319], w: 0.144, h: 0.200 },
  besar: { at: [0.923, 1.1245, 0.548], w: 0.162, h: 0.121 },
  kotak: { at: [0.814, 1.1325, 0.523], w: 0.162, h: 0.121 },
  bak: { at: [0.945, 1.4660, 1.451], w: 0.144, h: 0.200 },
  terpal: { at: [0.945, 1.4660, 1.451], w: 0.144, h: 0.200 },
  boks: { at: [0.945, 1.4660, 1.451], w: 0.144, h: 0.200 },
};
const W = 256, H = 160, here = new Vector3(), look = new Vector3(), up = new Vector3(), eye = new Vector3();

/** Lembar kaca bersudut bulat dengan uv 0-1. */
function sheet(w: number, h: number): BufferGeometry {
  const s = new Shape(), r = Math.min(w, h) * 0.36, a = w / 2, b = h / 2;
  s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.quadraticCurveTo(a, -b, a, -b + r); s.lineTo(a, b - r); s.quadraticCurveTo(a, b, a - r, b); s.lineTo(-a + r, b); s.quadraticCurveTo(-a, b, -a, b - r); s.lineTo(-a, -b + r); s.quadraticCurveTo(-a, -b, -a + r, -b);
  const g = new ShapeGeometry(s, 5), p = g.getAttribute('position'), t = g.getAttribute('uv');
  for (let i = 0; i < p.count; i++) t.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  return g;
}

/**
 * Spion yang benar-benar memantulkan: jalan di belakang dan muka pengendaranya digambar dari letak kaca ke satu tekstur kecil,
 * kiri dan kanan bergantian. Hanya untuk kendaraan pemain, dan hanya saat kacanya cukup besar di layar.
 */
export class Spion {
  private readonly rt = [0, 1].map(() => new RenderTarget(W, H, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false }));
  private readonly cam = new PerspectiveCamera(46, W / H, 0.12, 260);
  private readonly glass: Mesh[];
  private v: Vehicle | null = null;
  private turn = 0;
  private wait = 0;
  /** Selang antar gambar dalam bingkai; 0 = mati. */
  every = 3;

  constructor() {
    this.glass = this.rt.map((rt) => {
      const m = new MeshBasicNodeMaterial({ side: DoubleSide });
      // Bayangan cermin terbalik kiri-kanan; tepinya sedikit gelap seperti kaca cembung berbingkai.
      const p = uv(), rim = smoothstep(0.0, 0.07, p.x.min(p.x.oneMinus()).min(p.y).min(p.y.oneMinus()));
      m.colorNode = mix(vec3(0.012), texture(rt.texture, vec2(p.x.oneMinus(), p.y.oneMinus())).rgb.mul(vec3(0.9, 0.95, 1)), rim.mul(float(0.94)));
      const g = new Mesh(new PlaneGeometry(1, 1), m); g.visible = false; g.renderOrder = 1; return g;
    });
    this.rt.forEach((r) => { r.texture.name = 'spion'; });
  }
  private mount(v: Vehicle | null): void {
    this.v = v;
    for (const g of this.glass) { g.removeFromParent(); g.visible = false; }
    const k = v && KACA[v.model]; if (!v || !k) return;
    this.glass.forEach((g, i) => { g.geometry.dispose(); g.geometry = sheet(k.w * 1.06, k.h * 1.06); v.attach(g, (i ? -1 : 1) * k.at[0], k.at[1], k.at[2], !!k.stang); g.rotation.set(0, Math.PI, 0); g.visible = true; });
  }
  /** Gambar ulang satu kaca. `hide` = benda yang tidak perlu ikut tercermin. */
  update(renderer: WebGPURenderer, scene: Scene, camera: PerspectiveCamera, v: Vehicle | null, hide: Object3D[] = []): void {
    if (v !== this.v) this.mount(v);
    if (!v || !this.every || !this.glass[0].visible || this.wait-- > 0) return;
    this.wait = this.every;
    const i = this.turn = 1 - this.turn, g = this.glass[i], k = KACA[v.model];
    g.getWorldPosition(here);
    if (here.distanceTo(camera.position) > 9) return;
    const s = Math.sin(v.yaw), c = Math.cos(v.yaw), side = i ? -1 : 1, bike = v.kind === 'motor';
    // Kaca motor melihat bahu dan muka pengendara di sisi dalam, jalan di sisi luar; kaca mobil melihat jalan dan sisi bodi.
    const inward = bike ? 0.4 : 0.1, back = 1;
    look.set(-s * back - c * side * inward, bike ? 0.27 : -0.05, -c * back + s * side * inward);
    this.cam.fov = bike ? 66 : 34; this.cam.aspect = k.w / k.h; this.cam.position.copy(here).addScaledVector(look, 0.03); this.cam.up.copy(up.set(0, 1, 0)); this.cam.lookAt(eye.copy(this.cam.position).add(look)); this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
    const old = renderer.getRenderTarget(), was = hide.map((o) => o.visible);
    hide.forEach((o) => { o.visible = false; }); this.glass.forEach((q) => { q.visible = false; });
    renderer.setRenderTarget(this.rt[i]); renderer.render(scene, this.cam); renderer.setRenderTarget(old);
    this.glass.forEach((q) => { q.visible = true; }); hide.forEach((o, n) => { o.visible = was[n]; });
  }
}
