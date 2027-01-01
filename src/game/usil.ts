import { notice } from '../actor/perhatian.ts';
import { Float32BufferAttribute, AdditiveBlending, BufferGeometry, DoubleSide, Mesh, MeshBasicNodeMaterial, Vector3, type Group } from 'three/webgpu';
import { Sapu } from '../actor/laku.ts';
import { susun } from '../actor/barang.ts';
import type { Person } from '../city/crowd.ts';
import type { Input } from '../core/input.ts';
import { byId } from '../ui/hud.ts';
import type { Game } from './game.ts';
import type { Script } from './kegiatan.ts';
import type { LifeDeps } from './life.ts';
import { change } from './outfit.ts';
import { rupiah } from './state.ts';

interface Hansip { p: Person; cone: Mesh; brain: (dt: number) => number | null; yaw: number; stuck: number; near: number; leg: { x: number; z: number } | null; look: number }
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), CONE = 9, HALF = 0.5, FINE = 10000;
const KAGET: [string, string][] = [['ASTAGFIRULLAH!', 'ASTAGFIRULLAH!'], ['Gustiii! Jantung kuring!', 'Ya Tuhan! Jantungku!'], ['Éh copot! Éh copot!', 'Eh copot! Eh copot!'], ['Asép!! Awas siah!', 'Asep!! Awas kamu!']];
const TANYA = ['Ka mana budak éta?', 'Tadi aya di dieu...', 'Asa aya nu ngarénghap dina tong.', 'Tong runtah mah moal bisa bohong... ah, keun wé.'];

/**
 * Usil yang lucu saja: petasan, mengagetkan orang, kentongan, sandal hansip, dan ayam. Kalau keterlaluan, atau keluyuran
 * lewat jam malam, hansip mengejar. Bisa kabur, masuk bangunan, atau ngumpet di tong sampah.
 */
export class Usil {
  private readonly d: LifeDeps;
  private readonly g: Game;
  /** 0-100: seberapa ribut kelakuannya. */
  nakal = 0;
  private readonly hansip: Hansip[] = [];
  /** Sedang dikejar. */
  private chase = false;
  private lost = 0;
  private spotted = 0;
  private last = { x: 0, z: 0 };
  private bin: { x: number; z: number } | null = null;
  private lure = 0;
  private cool = 0;
  private spawn = 0;
  private say = 0;
  private readonly slipper: Group;
  private readonly cracker: Group;
  private fly: { t: number; from: Vector3; to: Vector3 } | null = null;
  private label = '';
  /** Pos ronda, dengan kentongan dan sandal di depannya. */
  readonly pos: { x: number; z: number; yaw: number };
  constructor(d: LifeDeps, g: Game, pos: { x: number; z: number; yaw: number }) {
    this.d = d; this.g = g; this.pos = pos;
    this.slipper = susun('sandal'); this.cracker = susun('petasan'); this.cracker.visible = false; d.scene.add(this.slipper, this.cracker);
    const s = this.at(-0.5, 0.75); this.slipper.position.set(s.x, d.terrain.height(s.x, s.z) + 0.02, s.z); this.slipper.rotation.y = pos.yaw + 0.3;
  }
  private at(side: number, front: number) { const { x, z, yaw } = this.pos; return { x: x + Math.cos(yaw) * side + Math.sin(yaw) * front, z: z - Math.sin(yaw) * side + Math.cos(yaw) * front }; }
  get petasan(): number { return this.g.cerita.count('petasan'); }
  get hiding(): boolean { return !!this.bin; }
  get chasing(): boolean { return this.chase; }
  /** Sandalnya sudah disembunyikan hari ini: hansip lari nyeker. */
  private get nyeker(): boolean { return this.g.cerita.count('sandal') === this.g.save.hari; }
  private get carry(): boolean { return this.g.cerita.flag('bawa.sandal'); }
  /** Boleh usil sekarang? */
  private get free(): boolean { const { player, hud } = this.d, g = this.g; return g.buku.owned && !player.vehicle && !player.passenger && !player.resting && !player.cine && !hud.talking && !g.indoor.room && !g.indoor.busy && !g.laku.on && !g.fight.active && !g.cerita.playing && !g.cerita.film.on && !g.cerita.malam.on && !g.tabrak.lying && !g.silat.on && !g.jawara.busy && !g.aksi.busy; }
  /** Keluyuran lewat jam malam tanpa alasan. */
  private get curfew(): boolean { return this.g.jadwal.blok.id === 'malam' && this.free && !this.g.job && this.g.cerita.s.m !== 9; }

  // --- Satu tombol untuk semua usil
  private option(): { text: string; run: () => void; quiet?: boolean } | null {
    const { player, crowd } = this.d, p = player.position, near = (q: { x: number; z: number }, r: number) => Math.hypot(q.x - p.x, q.z - p.z) < r;
    if (!this.free || this.bin) return null;
    if (near(this.at(1.15, 0.7), 1.5)) return { text: 'Pukul kentongan', run: () => this.gong() };
    if (this.slipper.visible && near(this.slipper.position, 1.3)) return { text: 'Ambil sandal hansip', run: () => { this.slipper.visible = false; this.g.cerita.set('bawa.sandal', 1); player.actor.play('work', false, 0.15); setTimeout(() => { if (player.actor.posing === 'work') player.actor.play(null); }, 700); this.d.hud.toast('Sandal hansip di tangan. Umpetin di tong sampah mana pun.', 5); this.add(8); } };
    if (this.carry && this.tong(1.7)) return { text: 'Umpetin sandal di tong', run: () => { this.g.cerita.set('bawa.sandal', 0); this.g.cerita.set('sandal', this.g.save.hari); this.d.sound.drop(); this.score('Hansip nyeker!', 'Hari ini hansip larinya pelan. Aspalnya panas.', 10); } };
    const hen = this.g.satwa?.closest(['jago', 'betina'], p.x, p.z, 3); if (hen) return { text: 'Kejar ayam', run: () => { this.g.satwa!.scatter(p.x, p.z, 9); this.d.sound.whoosh(); this.score('Ayamnya bubar!', 'Yang punya: "Hayam urang! Éta keur dietang!"', 12); } };
    const q = crowd.closest(p.x, p.z, 1.9);
    if (q && !q.puppet && !q.home?.lift && player.velocity < 2.4 && Math.abs(wrap(Math.atan2(p.x - q.x, p.z - q.z) - q.actor.yaw)) > 1.9) return { text: `Kagetin ${q.info.name}`, run: () => this.boo(q) };
    return this.petasan ? { text: `Petasan (${this.petasan})`, run: () => this.toss(), quiet: true } : null;
  }
  /** Tulisan tambahan di petunjuk, mis. "X: Kagetin Rina". */
  get hint(): string { const o = this.option(); return o && !o.quiet && !this.d.input.touch ? `X: ${o.text}` : ''; }
  private tong(r: number): { x: number; z: number } | null { const p = this.d.player.position; return this.g.borrow.near2('tong', p.x, p.z, r); }

  private boo(q: Person): void {
    const { player, hud, sound } = this.d, a = q.actor;
    if (q.info.child || q.info.old) { hud.toast(q.info.child ? 'Anak kecil jangan dikagetin, nanti nangis.' : 'Orang tua jangan dikagetin. Kasihan jantungnya.', 3); return; }
    if (this.cool > 0) return; this.cool = 1.2;
    player.actor.play('sorak', false, 0.06); setTimeout(() => { if (player.actor.posing === 'sorak') player.actor.play(null, false, 0.2); }, 900); this.g.aksi.shout('DOR!'); sound.thump(); notice(player.position.x, player.position.y + 1.5, player.position.z, 3.2, 1.6, 9); player.rig.shake = 0.08;
    const [su, id] = KAGET[Math.floor(Math.random() * KAGET.length)], mad = Math.random() < 0.55; let t = 0; q.path = []; q.busy = 0; a.play('jump', true, 0.05, 0.2); hud.subtitle(q.info.name, su, 2.4, id);
    if (q.home) q.away = true;
    q.puppet = (dt) => { const was = t; t += dt; const face = Math.atan2(player.position.x - q.x, player.position.z - q.z); if (was < 1.1 && t >= 1.1) { a.yaw = face; a.play(mad ? 'omel2' : 'laugh', false, 0.2); } if (t > 4.4) { q.puppet = null; a.play(null, false, 0.2); } return t < 0.9 ? null : face; };
    this.score('', '', mad ? 16 : 9); if (mad) this.g.life.rep(-1);
  }
  private toss(): void {
    if (this.fly) return;
    const { player, terrain } = this.d, p = player.position, y = player.actor.yaw, x = p.x + Math.sin(y) * 7, z = p.z + Math.cos(y) * 7;
    this.g.cerita.set('petasan', this.petasan - 1); player.actor.play('punch', true, 0.06); setTimeout(() => { if (player.actor.posing === 'punch') player.actor.play(null, false, 0.15); }, 520); this.d.sound.whoosh();
    this.fly = { t: 0, from: new Vector3(p.x, p.y + 1.4, p.z), to: new Vector3(x, terrain.height(x, z) + 0.05, z) }; this.cracker.visible = true;
  }
  private bang(at: Vector3): void {
    const { crowd, sound, player, hud } = this.d; this.cracker.visible = false; this.fly = null;
    notice(at.x, at.y + 0.3, at.z, 5, 2.6, 26); sound.crash(7); sound.hit(1); setTimeout(() => sound.thump(), 90);
    this.g.tabrak.fx.burst(at.clone().setY(at.y + 0.1), 0, 0, 11, this.d.motor.tone); this.g.tabrak.fx.puff(at, 7, [0.75, 0.74, 0.72], 1.1); if (Math.hypot(at.x - player.position.x, at.z - player.position.z) < 12) player.rig.shake = 0.16;
    let n = 0; this.g.satwa?.scatter(at.x, at.z, 10);
    for (const q of crowd.people) {
      const dx = q.x - at.x, dz = q.z - at.z, d = Math.hypot(dx, dz) || 1; if (d > 8 || q.puppet || q.home?.lift) continue; n++;
      let t = -Math.random() * 0.25; const kid = q.info.child, a = q.actor; q.path = []; if (q.home) q.away = true;
      // Anak-anak malah bersorak; orang tua cuma mengomel dari tempatnya.
      q.puppet = (dt) => { const was = t; t += dt; if (was < 0 && t >= 0) a.play(kid ? 'sorak' : q.info.old ? 'omel2' : 'jump', !kid && !q.info.old, 0.06); if (!kid && !q.info.old && t > 0.8 && t < 2.8) { if (a.posing) a.play(null, false, 0.08); q.want.x = (dx / d) * 3.2; q.want.z = (dz / d) * 3.2; q.scare = 0.3; } if (t > (kid ? 3 : 3.4)) { q.puppet = null; q.pause = 1; if (a.posing) a.play(null, false, 0.2); } return t > 0.8 && !kid && !q.info.old ? Math.atan2(dx, dz) : null; };
    }
    this.score(n ? 'DUAR!' : 'Duar... sepi.', '', n ? 20 : 8); if (n && Math.random() < 0.5) hud.subtitle('Warga', 'Saha éta nu nyeungeut petasan?!', 2.4, 'Siapa itu yang menyalakan petasan?!');
  }
  private gong(): void {
    if (this.cool > 0) return; this.cool = 4; const { sound, player, hud } = this.d;
    player.actor.play('work', false, 0.1); for (let i = 0; i < 9; i++) setTimeout(() => sound.tok(), i * 190); setTimeout(() => { if (player.actor.posing === 'work') player.actor.play(null, false, 0.2); }, 1700);
    { const q = this.at(1.15, 0.5); notice(q.x, player.position.y + 1.5, q.z, 4, 2.4, 30); } this.lure = 13; if (this.chase) { hud.toast('Semua hansip balik ke pos. Kabur!', 3.5); this.lost += 3; }
    this.score('TONG TONG TONG!', this.chase ? '' : 'Seluruh hansip bangun dan lari ke pos. Tidak ada apa-apa.', this.chase ? 0 : 34);
  }
  /** Usil berhasil: catat, dan naikkan keributan. */
  private score(title: string, note: string, n: number): void {
    if (title) this.g.aksi.shout(title); if (note) this.d.hud.toast(note, 4);
    const k = this.g.cerita.count('usil') + 1; this.g.cerita.set('usil', k); this.g.jadwal.catat('bebas');
    if (k % 10 === 0) { this.g.earn(15000, `usil ke-${k}, warga patungan supaya kamu berhenti`); }
    this.add(n);
  }
  private add(n: number): void { this.nakal = Math.min(this.nakal + n, 100); if (this.nakal >= 40 && !this.chase) this.alert('Euy! Saha nu ribut di dieu?!', 'Hei! Siapa yang ribut di sini?!'); }

  // --- Hansip
  private alert(su: string, id: string): void { this.chase = true; this.lost = 0; this.spawn = Math.min(this.spawn, 0.2); this.last = { x: this.d.player.position.x, z: this.d.player.position.z }; this.d.hud.subtitle('Hansip', su, 3, id); this.d.sound.peluit(); this.g.aksi.shout('HANSIP!', true); this.d.hud.toast('Kabur! Masuk bangunan atau ngumpet di tong sampah.', 4); }
  private hire(far: number): void {
    const { crowd, player, terrain, scene } = this.d, p = player.position; if (!crowd.ready('satpam')) return;
    for (let k = 0; k < 14; k++) {
      const a = Math.random() * 6.28, x = p.x + Math.sin(a) * far, z = p.z + Math.cos(a) * far, s = this.d.nav.open(x, z, false, 10) ?? this.d.roadside(x, z), l = Math.hypot(s.x - p.x, s.z - p.z); if (l < far * 0.6 || l > far * 1.8 || crowd.inView(s.x, s.z)) continue;
      const pos: number[] = [0, 0, 0], idx: number[] = [], tone: number[] = [1, 1, 1]; for (let i = 0; i <= 12; i++) { const b = -HALF + (i / 12) * HALF * 2; pos.push(Math.sin(b) * CONE, 0, Math.cos(b) * CONE); tone.push(0.04, 0.04, 0.04); if (i) idx.push(0, i, i + 1); }
      const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('color', new Float32BufferAttribute(tone, 3)); g.setIndex(idx);
      const cone = new Mesh(g, new MeshBasicNodeMaterial({ color: 0xffe3a0, vertexColors: true, transparent: true, opacity: 0.24, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })); cone.renderOrder = 3; cone.position.y = terrain.height(s.x, s.z) + 0.1; scene.add(cone);
      const w = crowd.cast('satpam', s.x, s.z, a + Math.PI, 'hansip', null); w.info = { ...w.info, name: this.hansip.length ? 'Hansip Oding' : 'Hansip Udin' };
      const h: Hansip = { p: w, cone, brain: () => null, yaw: a, stuck: 0, near: 99, leg: null, look: 0 }; h.brain = (dt) => this.think(h, dt); w.puppet = h.brain; this.hansip.push(h); return;
    }
  }
  private fire(h: Hansip): void { h.p.puppet = null; this.d.crowd.drop(h.p); h.cone.removeFromParent(); h.cone.geometry.dispose(); (h.cone.material as MeshBasicNodeMaterial).dispose(); this.hansip.splice(this.hansip.indexOf(h), 1); }
  private sees(h: Hansip): boolean {
    const p = this.d.player.position, dx = p.x - h.p.x, dz = p.z - h.p.z, d = Math.hypot(dx, dz); if (this.bin || this.g.indoor.room) return false;
    if (this.chase) return d < 20;
    return (d < CONE && Math.abs(wrap(Math.atan2(dx, dz) - h.p.actor.yaw)) < HALF + 0.08) || (d < 9 && this.d.player.velocity > 2.7) || d < 1.3;
  }
  private think(h: Hansip, dt: number): number | null {
    const { p } = h, me = this.d.player.position; let to: { x: number; z: number }, v = 1.15;
    if (this.d.hud.talking) return h.yaw;
    if (this.lure > 0) { to = this.at(0, 1.6); v = 3.3; } else if (this.chase) {
      const see = this.sees(h); to = see ? me : this.last; v = this.nyeker ? 2.7 : 3.55;
      if (!see && Math.hypot(to.x - p.x, to.z - p.z) < 1.6) { h.look += dt; if (!p.actor.posing) p.actor.play('look', false, 0.2); h.yaw += Math.sin(h.look * 1.7) * dt * 1.4; return h.yaw; }
    } else {
      if (!h.leg || Math.hypot(h.leg.x - p.x, h.leg.z - p.z) < 1) { const a = Math.random() * 6.28, r = 9 + Math.random() * 16; h.leg = this.d.roadside(me.x + Math.sin(a) * r, me.z + Math.cos(a) * r); }
      to = h.leg;
    }
    if (p.actor.posing) p.actor.play(null, false, 0.1); h.look = 0;
    const dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz) || 1;
    // Tersangkut: menyamping sebentar, lalu muncul lagi dari arah lain kalau tidak terlihat.
    h.stuck = d < h.near - 0.4 ? 0 : h.stuck + dt; if (h.stuck === 0 || h.stuck > 5) h.near = d; const side = h.stuck > 0.9 ? Math.sin(h.stuck * 2.1) * 1.3 : 0;
    if (h.stuck > 4 && this.chase && !this.d.crowd.inView(p.x, p.z)) { const s = this.d.roadside(me.x + Math.sin(h.yaw) * -16, me.z + Math.cos(h.yaw) * -16); if (!this.d.crowd.inView(s.x, s.z)) { p.x = s.x; p.z = s.z; h.stuck = 0; h.near = 99; } }
    if (d > 0.6) { p.want.x = ((dx + dz * side) / d) * v; p.want.z = ((dz - dx * side) / d) * v; if (v > 2) p.scare = 0.2; }
    h.yaw = Math.atan2(dx, dz); if (v < 1.5) p.actor.yaw += wrap(h.yaw - p.actor.yaw) * Math.min(dt * 5, 1);
    return h.yaw;
  }

  // --- Ngumpet
  /** Tombol aksi: masuk dan keluar tong. */
  target(): { text: string; run: () => void } | null {
    if (this.bin) return { text: 'Keluar dari tong', run: () => this.out() };
    if (!this.chase || !this.free) return null;
    const t = this.tong(1.8); if (!t) return null;
    return { text: 'Ngumpet di tong', run: () => {
      if (this.hansip.some((h) => Math.hypot(h.p.x - t.x, h.p.z - t.z) < 4.5)) { this.d.hud.toast('Hansipnya kelihatan! Menjauh dulu.', 2.5); return; }
      const p = this.d.player.position; this.bin = { ...t }; this.last = { x: p.x, z: p.z }; this.d.player.pinned = { x: t.x, z: t.z, yaw: this.d.player.actor.yaw }; this.d.sound.drop(); this.g.tabrak.fx.puff(new Vector3(t.x, p.y + 0.9, t.z), 3, [0.5, 0.48, 0.42], 0.6); this.say = 2;
    } };
  }
  private out(): void { const b = this.bin; if (!b) return; this.bin = null; const { player } = this.d; player.pinned = null; const s = this.d.roadside(b.x, b.z); player.place(b.x + (s.x - b.x) * 0.9 + 0.01, b.z + (s.z - b.z) * 0.9, player.actor.yaw); player.actor.root.visible = true; this.d.sound.whoosh(); change(this.g.save, { segar: -0.12 }); }

  update(dt: number, input: Input): void {
    const { player, hud } = this.d, p = player.position, g = this.g; this.cool -= dt; this.lure = Math.max(this.lure - dt, 0); this.say -= dt;
    // Sekali seumur cerita: Rizki memberi petasan pertama.
    if (g.buku.owned && !g.cerita.flag('petasan.kenal') && g.jadwal.blok.id !== 'malam' && this.free && !this.chase) { g.cerita.set('petasan.kenal', 1); g.cerita.set('petasan', 5); g.cerita.onMessage?.('rizki', 'Sép! Urang nyimpen petasan 5 dina jakét manéh. Pencét X / tombol Usil. Ulah béja-béja ka Emak!'); }
    this.slipper.visible = !this.carry && !this.nyeker && Math.hypot(this.slipper.position.x - p.x, this.slipper.position.z - p.z) < 60;
    const o = this.option(), use = input.take('usil'), b = byId('b-usil'), t = o?.text ?? ''; if (t !== this.label) { this.label = t; b.textContent = t; b.hidden = !t; }
    if (use) { if (o) o.run(); else if (this.free && !this.petasan) hud.toast('Petasannya habis. Beli lagi di gerobak.', 2.5); }
    if (this.fly) { const f = this.fly; f.t += dt; const k = Math.min(f.t / 0.6, 1); this.cracker.position.lerpVectors(f.from, f.to, k); this.cracker.position.y += Math.sin(k * Math.PI) * 1.1; this.cracker.rotation.x += dt * 14; if (f.t > 1.35) this.bang(f.to); }
    if (this.bin) player.actor.root.visible = false;
    for (const h of [...this.hansip]) {
      if (!this.d.crowd.people.includes(h.p)) { h.cone.removeFromParent(); this.hansip.splice(this.hansip.indexOf(h), 1); continue; }
      if (h.p.puppet !== h.brain) { const foe = g.fight.foes.find((f) => f.p === h.p); if (foe) { g.fight.release(foe); hud.toast('Jangan pukul hansip! Dia cuma kerja.', 3); g.life.rep(-6); this.nakal = 100; this.chase = true; } h.p.puppet = h.brain; }
      h.cone.visible = this.d.atmosphere.hour > 18.2 || this.d.atmosphere.hour < 5.6; h.cone.position.set(h.p.x, this.d.terrain.height(h.p.x, h.p.z) + 0.1, h.p.z); h.cone.rotation.y = h.p.actor.yaw;
    }
    // Selama dikejar, peta menunjukkan hansip dan tong sampah terdekat.
    for (const i of [0, 1]) { const h = this.chase ? this.hansip[i] : undefined; if (h) hud.markers.set(`hansip${i}`, { x: h.p.x, z: h.p.z, color: '#ff4a3a', label: 'Hansip' }); else hud.markers.delete(`hansip${i}`); }
    { const t = this.chase && !this.bin ? this.tong(60) : null; if (t) hud.markers.set('tong', { x: t.x, z: t.z, color: '#5fd08a', label: 'Tong sampah' }); else hud.markers.delete('tong'); }
    const calm = !this.free && !this.bin && !g.indoor.room;
    if (player.vehicle || g.cerita.malam.on || g.cerita.film.on || g.aksi.busy) { this.reset(); return; }
    if (calm) return;
    const night = this.curfew || (this.bin && g.jadwal.blok.id === 'malam');
    this.spawn -= dt; const want = this.chase ? 2 : night ? 2 : 0;
    if (this.hansip.length < want && this.spawn < 0 && !g.indoor.room) { this.spawn = 1.2; this.hire(this.chase ? 20 : 34); }
    if (!this.chase) {
      this.nakal = Math.max(this.nakal - dt * 1.1, 0);
      for (const h of [...this.hansip]) if (!night || Math.hypot(h.p.x - p.x, h.p.z - p.z) > 70) this.fire(h);
      // Jam malam: terlihat cahaya senter atau kedengaran lari.
      if (night && !this.bin && this.hansip.some((h) => this.sees(h))) { this.spotted += dt; if (this.spotted > 0.55) { this.spotted = 0; this.alert('Hé! Geus peuting, ka mana?!', 'Hei! Sudah malam, mau ke mana?!'); } } else this.spotted = Math.max(this.spotted - dt, 0);
      return;
    }
    const seen = this.lure <= 0 && this.hansip.some((h) => this.sees(h)), close = Math.min(99, ...this.hansip.map((h) => Math.hypot(h.p.x - p.x, h.p.z - p.z)));
    if (seen) { this.last = { x: p.x, z: p.z }; this.lost = Math.max(this.lost - dt * 2, 0); } else if (this.hansip.length || this.lost > 0) this.lost += dt * (g.indoor.room ? 2 : 1); else this.lost += dt * 0.25;
    if (this.bin && close < 5 && this.say < 0) { this.say = 4.5; hud.subtitle('Hansip', TANYA[Math.floor(Math.random() * TANYA.length)], 3); }
    if (!this.bin && !g.indoor.room && this.lure <= 0 && close < 0.95 && !hud.talking) { this.caught(); return; }
    if (this.lost > 8) { this.reset(); g.aksi.shout('LOLOS!'); g.jadwal.catat('bebas'); g.harian.mark('lolos'); hud.toast(this.bin ? 'Hansipnya pergi. Bajumu bau pisang busuk.' : 'Hansipnya menyerah. Napasnya tinggal setengah.', 4); this.d.sound.done(); }
  }
  /** Bubarkan hansip dan lupakan keributannya. */
  reset(): void { for (const k of ['hansip0', 'hansip1', 'tong']) this.d.hud.markers.delete(k); this.nakal = 0; this.chase = false; this.lost = 0; this.spotted = 0; for (const h of [...this.hansip]) this.fire(h); }

  private caught(): void {
    const { hud, player, sound } = this.d, g = this.g, h = this.hansip.slice().sort((a, b) => Math.hypot(a.p.x - player.position.x, a.p.z - player.position.z) - Math.hypot(b.p.x - player.position.x, b.p.z - player.position.z))[0], night = g.jadwal.blok.id === 'malam', home = Math.hypot(this.d.spots.kos.x - player.position.x, this.d.spots.kos.z - player.position.z) < 1600;
    sound.peluit(); player.actor.yaw = Math.atan2(h.p.x - player.position.x, h.p.z - player.position.z); const name = h.p.info.name;
    const choices = [
      { text: 'Siap, saya nyapu', run: () => this.sweep() },
      { text: `Bayar denda ${rupiah(FINE)}`, run: () => { if (g.pay(FINE)) { this.reset(); hud.toast(`${name}: "Ieu keur kopi pos ronda."`, 3); } else this.sweep(); } },
      ...(night && home ? [{ text: 'Antar saya pulang, Mang', run: () => { this.reset(); void g.indoor.enter('rumah', { ...this.d.spots.kos, yaw: 0 }, 0, true).then(() => hud.toast('Diantar pulang. Emak pura-pura tidur, tapi matanya melek sebelah.', 5)); } }] : []),
      { text: 'Kabur lagi!', run: () => { if (Math.random() < 0.4) { player.shove(Math.sin(player.actor.yaw) * -6, Math.cos(player.actor.yaw) * -6); for (const q of this.hansip) { q.p.x += Math.sin(player.actor.yaw) * 2.5; q.p.z += Math.cos(player.actor.yaw) * 2.5; } g.aksi.shout('Licin!'); } else { hud.toast(`${name} sudah pegang kerah jaketmu.`, 3); this.sweep(); } } },
    ];
    hud.say(name, night ? 'Tah, beunang! Nyaho teu ieu jam sabaraha?' : 'Tah, beunang! Budak saha ieu?', night ? 'Nah, kena! Tahu tidak ini jam berapa?' : 'Nah, kena! Anak siapa ini?', choices);
  }
  /** Hukuman klasik: menyapu depan pos ronda sambil ditonton. */
  private sweep(): void {
    const { player, hud, atmosphere, terrain, sound } = this.d, g = this.g, s = this.at(0, 2.6), yaw = this.pos.yaw + Math.PI, y = terrain.height(s.x, s.z), far = Math.hypot(this.pos.x - player.position.x, this.pos.z - player.position.z) > 700, me = this, veil = byId('gelap');
    this.reset(); veil.classList.add('tampak');
    setTimeout(() => {
      if (!far) { player.place(s.x, s.z, yaw); g.settle(); } const at = { x: player.position.x, z: player.position.z }, face = far ? player.actor.yaw : yaw, h = far ? terrain.height(at.x, at.z) : y;
      player.pinned = { ...at, yaw: face }; veil.classList.remove('tampak');
      const w = this.d.crowd.ready('satpam') ? this.d.crowd.cast('satpam', at.x + Math.cos(face) * 1.9, at.z - Math.sin(face) * 1.9, face - 1.6, 'hansip', 'arah') : null;
      g.laku.run((function* (): Script {
        const k = g.laku; k.hands(new Sapu()); k.fix(new Vector3(at.x + Math.sin(face) * 4.2 + Math.cos(face) * 1.2, h + 1.5, at.z + Math.cos(face) * 4.2 - Math.sin(face) * 1.2), new Vector3(at.x, h + 0.95, at.z), 42);
        yield 2.2; hud.subtitle('Hansip', 'Nu bersih! Pojokna kénéh!', 3, 'Yang bersih! Pojoknya masih!'); sound.brush(); yield 3; hud.subtitle('Hansip', 'Baheula Bapa manéh nyapu di dieu ogé.', 3, 'Dulu Bapakmu menyapu di sini juga.'); yield 3.2;
      })(), () => { g.laku.hands(null); player.pinned = null; if (w) me.d.crowd.drop(w); atmosphere.hour = (atmosphere.hour + 1) % 24; change(g.save, { energi: -0.08, segar: -0.08 }); const n = g.cerita.count('nyapu') + 1; g.cerita.set('nyapu', n); hud.toast(n === 5 ? 'Nyapu kelima. Pos ronda sekarang paling bersih se-Garut.' : 'Hukuman selesai. Pos rondanya kinclong.', 4); g.persist(); });
    }, 480);
  }
}
