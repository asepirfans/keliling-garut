import { CylinderGeometry, Mesh, MeshStandardNodeMaterial, SphereGeometry, TorusGeometry, type BufferGeometry, type Scene } from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Deps, Game } from './game.ts';
import { spokenOf, textOf } from '../core/voice.ts';

export interface Hidden { id: string; near: string; x: number; z: number }

/** Dua belas domba emas kecil yang tersembunyi dari alun-alun sampai Kadungora. Petunjuknya dari obrolan warga. */
export class Domba {
  readonly spots: Hidden[];
  private readonly meshes = new Map<string, Mesh>();
  private readonly d: Deps;
  private readonly g: Game;
  private t = 0;

  constructor(d: Deps, g: Game, scene: Scene, geometry: BufferGeometry, spots: Hidden[]) {
    this.d = d; this.g = g; this.spots = spots;
    const gold = new MeshStandardNodeMaterial({ color: 0xe8b23a, metalness: 0.85, roughness: 0.28, emissive: 0x6a4200, emissiveIntensity: 0.5 });
    for (const s of spots) { const m = new Mesh(geometry, gold); m.scale.setScalar(0.2); m.position.set(s.x, d.terrain.height(s.x, s.z) + 0.35, s.z); m.visible = false; m.castShadow = true; scene.add(m); this.meshes.set(s.id, m); }
  }
  get left(): number { return this.spots.length - this.g.save.domba.length; }
  private nearest(p: { x: number; z: number }): Hidden | undefined { return this.spots.filter((s) => !this.g.save.domba.includes(s.id)).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]; }
  /** Petunjuk ke yang terdekat, dan lingkaran samar di peta. */
  hint(p: { x: number; z: number }): string {
    const s = this.nearest(p);
    if (!s) return '';
    const dx = s.x - p.x, dz = s.z - p.z, far = Math.hypot(dx, dz), way = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'timur' : 'barat') : dz > 0 ? 'selatan' : 'utara';
    this.d.hud.markers.set('domba', { x: s.x + Math.sin(s.x) * 14, z: s.z + Math.cos(s.z) * 14, color: '#e8b23a', label: 'Domba emas', area: 26 });
    return `Di dekat ${s.near}, sebelah ${way}, kira-kira ${far > 1000 ? `${(far / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(far / 10) * 10} meter`}.`;
  }
  update(dt: number): void {
    this.t += dt;
    const p = this.d.player.position, { save } = this.g;
    for (const s of this.spots) {
      const m = this.meshes.get(s.id)!, d = Math.hypot(s.x - p.x, s.z - p.z), there = !save.domba.includes(s.id);
      m.visible = there && d < 70;
      if (!m.visible) continue;
      m.rotation.y = this.t * 1.1; m.position.y = this.d.terrain.height(s.x, s.z) + 0.38 + Math.sin(this.t * 2) * 0.05;
      if (d < 1.3 && !this.d.player.vehicle) {
        save.domba.push(s.id); this.g.harian.mark('domba');
        this.d.hud.markers.delete('domba');
        this.g.earn(25000, `domba emas ${save.domba.length}/${this.spots.length}`);
        this.g.life.rep(8); this.d.sound.done(); this.d.sound.music.sting('sukses');
        void this.d.sound.speech.say('asep', 'dodol.emas').then((q) => this.d.hud.subtitle('Asep', spokenOf('asep', 'dodol.emas'), (q || 2) + 0.6, textOf('asep', 'dodol.emas')));
        if (!this.left) { this.g.earn(500000, 'semua domba emas ketemu'); this.d.hud.reward('Pemburu Domba Emas', ['+Rp500.000', '+50 nama baik']); this.g.life.rep(50); }
        this.g.persist();
      }
    }
  }
}

/** Patung kecil domba Garut dengan tanduk melingkar; panjangnya kira-kira 2 satuan. */
export function sheep(): BufferGeometry {
  const ball = (x: number, y: number, z: number, a: number, b: number, c: number) => new SphereGeometry(1, 14, 10).scale(a, b, c).translate(x, y, z);
  const wool = Array.from({ length: 9 }, (_, i) => ball(Math.sin(i * 2.4) * 0.26, 0.95 + Math.cos(i * 1.7) * 0.16, -0.7 + i * 0.16, 0.34, 0.34, 0.3));
  const horn = (s: number) => [0, 1].map((k) => new TorusGeometry(0.25 - k * 0.07, 0.085 - k * 0.025, 8, 16, 5).rotateY(Math.PI / 2 + s * 0.35).translate(s * (0.24 + k * 0.1), 1.42, 0.86));
  const legs = [[-0.24, 0.5], [0.24, 0.5], [-0.24, -0.5], [0.24, -0.5]].map(([x, z]) => new CylinderGeometry(0.09, 0.07, 0.75, 8).translate(x, 0.37, z));
  return mergeGeometries([ball(0, 0.95, 0, 0.46, 0.44, 0.82), ...wool, ball(0, 1.32, 0.86, 0.2, 0.24, 0.26), ball(0, 1.2, 1.08, 0.13, 0.13, 0.2), ...horn(1), ...horn(-1), ...legs, new CylinderGeometry(0.62, 0.7, 0.12, 20).translate(0, -0.05, 0)]);
}
