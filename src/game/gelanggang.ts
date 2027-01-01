import { CircleGeometry, DynamicDrawUsage, InstancedMesh, Matrix4, Mesh, MeshStandardNodeMaterial, Quaternion, SphereGeometry, TubeGeometry, Curve, Vector3, type Scene } from 'three/webgpu';
import type { Person } from '../city/crowd.ts';
import { byId } from '../ui/hud.ts';
import { PUNTUNG, type Animal } from '../world/satwa.ts';
import { RING } from '../world/singgah.ts';
import type { Game } from './game.ts';
import type { Script } from './kegiatan.ts';
import { judge, LAWAN, total, type Kriya } from './kriya.ts';
import type { LifeDeps } from './life.ts';
import { change } from './outfit.ts';
import { JURUS, Otak, petarung, Tarung, WATAK, type Kejadian, type Niat, type Petarung } from './tarung.ts';

const mix = (a: number, b: number, k: number) => a + (b - a) * k, any = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)], clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);
const m4 = new Matrix4(), q4 = new Quaternion(), s3 = new Vector3(), v3 = new Vector3(), UP = new Vector3(0, 0, 1), FLAT = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);

/** Lengkung tanduk, sama dengan yang dipanggang di tools/chalidade/satwa.ts; dipakai untuk potongan yang terlempar. */
class Lengkung extends Curve<Vector3> {
  private readonly s: number;
  constructor(s: number) { super(); this.s = s; }
  override getPoint(k: number, out = new Vector3()): Vector3 { const t = PUNTUNG + k * (1 - PUNTUNG), a = 0.95 + t * 5.7, r = 0.088 - t * 0.03; return out.set(this.s * (0.03 + Math.sin(Math.min(t * 1.5, 1) * 1.57) * 0.052 + t * 0.03), Math.sin(a) * r, Math.cos(a) * r); }
}
interface Tetes { p: Vector3; v: Vector3; size: number; life: number }
const TETES = 90, NODA = 60;

/** Cipratan darah, noda di tanah, dan potongan tanduk yang terlempar. Tiga kali gambar, hanya selama bertanding. */
class Cipratan {
  private readonly tetes: Tetes[] = [];
  private readonly a: InstancedMesh;
  private readonly b: InstancedMesh;
  private noda = 0;
  private readonly keping: { mesh: Mesh; v: Vector3; spin: Vector3; lama: number }[] = [];
  private readonly horn = new MeshStandardNodeMaterial({ color: 0x6f5a3c, roughness: 0.7 });
  private readonly scene: Scene;
  nyala = true;
  constructor(scene: Scene) {
    this.scene = scene;
    const merah = new MeshStandardNodeMaterial({ color: 0x6a0604, roughness: 0.25 }), kering = new MeshStandardNodeMaterial({ color: 0x3a0503, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.a = new InstancedMesh(new SphereGeometry(1, 6, 5), merah, TETES); this.b = new InstancedMesh(new CircleGeometry(1, 9), kering, NODA); this.b.receiveShadow = true;
    for (const m of [this.a, this.b]) { m.frustumCulled = false; m.count = 0; m.visible = false; m.instanceMatrix.setUsage(DynamicDrawUsage); scene.add(m); }
  }
  mulai(): void { this.tetes.length = this.noda = 0; this.a.count = this.b.count = 0; this.a.visible = this.b.visible = true; }
  selesai(): void { this.a.visible = this.b.visible = false; this.tetes.length = 0; for (const k of this.keping) { k.mesh.removeFromParent(); k.mesh.geometry.dispose(); } this.keping.length = 0; }
  muncrat(at: Vector3, dx: number, dz: number, n: number): void {
    if (!this.nyala) return;
    for (let i = 0; i < n && this.tetes.length < TETES; i++) { const a = Math.random() * 6.28, k = 0.6 + Math.random() * 2; this.tetes.push({ p: at.clone(), v: new Vector3(dx * k + Math.sin(a) * 0.9, 0.5 + Math.random() * 2.1, dz * k + Math.cos(a) * 0.9), size: 0.005 + Math.random() * 0.011, life: 0 }); }
  }
  patah(at: Vector3, yaw: number, sisi: 0 | 1, size: number, dx: number, dz: number): void {
    const m = new Mesh(new TubeGeometry(new Lengkung(sisi ? -1 : 1), 16, 0.02, 7), this.horn); m.castShadow = true; m.scale.setScalar(size); m.position.copy(at); m.rotation.y = yaw; this.scene.add(m);
    this.keping.push({ mesh: m, v: new Vector3(dx * 1.6 + (Math.random() - 0.5) * 2, 3.4, dz * 1.6 + (Math.random() - 0.5) * 2), spin: new Vector3(7, 3, 9).multiplyScalar(0.6 + Math.random() * 0.6), lama: 0 });
  }
  update(dt: number, ground: number): void {
    for (let i = this.tetes.length - 1; i >= 0; i--) {
      const q = this.tetes[i]; q.life += dt; q.v.y -= 9.8 * dt; q.p.addScaledVector(q.v, dt);
      if (q.p.y > ground + 0.045 && q.life < 2) continue;
      const k = this.noda++ % NODA, r = q.size * (1.3 + Math.random() * 1.5); this.b.setMatrixAt(k, m4.compose(v3.set(q.p.x, ground + 0.047 + k * 0.00005, q.p.z), FLAT, s3.set(r, r * (0.6 + Math.random() * 0.5), 1))); this.b.count = Math.min(this.noda, NODA); this.b.instanceMatrix.needsUpdate = true;
      this.tetes[i] = this.tetes[this.tetes.length - 1]; this.tetes.pop();
    }
    this.tetes.forEach((q, i) => { q4.setFromUnitVectors(UP, v3.copy(q.v).normalize()); this.a.setMatrixAt(i, m4.compose(q.p, q4, s3.set(q.size, q.size, q.size * (1 + q.v.length() * 0.35)))); });
    this.a.count = this.tetes.length; this.a.instanceMatrix.needsUpdate = true;
    for (const k of this.keping) {
      if (k.lama > 3) continue; const o = k.mesh, y = ground + 0.075;
      k.v.y -= 9.8 * dt; o.position.addScaledVector(k.v, dt); o.rotation.x += k.spin.x * dt; o.rotation.y += k.spin.y * dt; o.rotation.z += k.spin.z * dt;
      if (o.position.y < y) { o.position.y = y; k.v.y *= -0.38; k.v.x *= 0.6; k.v.z *= 0.6; k.spin.multiplyScalar(0.45); k.lama += 1; }
    }
  }
}

/** Papan nyawa dua sisi ala permainan tarung. */
class PapanLaga {
  private readonly el = document.createElement('div');
  private readonly sisi: { nyawa: HTMLElement; bayang: HTMLElement; napas: HTMLElement; amarah: HTMLElement; tanduk: HTMLElement[]; lalu: number }[] = [];
  private readonly jam = document.createElement('strong');
  private readonly teks = document.createElement('p');
  constructor(nama: [string, string]) {
    this.el.id = 'laga'; this.teks.id = 'jurus'; this.teks.setAttribute('role', 'status');
    nama.forEach((n, i) => {
      const box = document.createElement('div'), h = document.createElement('b'), bar = (c: string) => { const o = document.createElement('i'), u = document.createElement('u'); o.className = c; o.append(u); box.append(o); return u; }, horns = document.createElement('span');
      box.className = i ? 'kanan' : 'kiri'; h.textContent = n; horns.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 20C3 10 9 3 16 5s5 11-1 10-4-6 0-6"/></svg>'.repeat(2); h.append(horns); box.append(h);
      const nyawa = bar('nyawa'), bayang = document.createElement('s'); nyawa.parentElement!.prepend(bayang); const napas = bar('napas'), amarah = bar('amarah');
      this.sisi.push({ nyawa, bayang, napas, amarah, tanduk: [...horns.children] as HTMLElement[], lalu: 1 }); this.el.append(box); if (!i) this.el.append(this.jam);
    });
    byId('alat-ukur').replaceChildren(this.el, this.teks);
  }
  tampil(a: [Petarung, Petarung], waktu: number, dt: number): void {
    const s = `${Math.max(Math.ceil(120 - waktu), 0)}`; if (this.jam.textContent !== s) this.jam.textContent = s;
    a.forEach((p, i) => { const q = this.sisi[i], n = p.nyawa / p.penuh; q.lalu = n > q.lalu ? n : mix(q.lalu, n, Math.min(dt * 2.4, 1)); q.nyawa.style.width = `${n * 100}%`; q.bayang.style.width = `${q.lalu * 100}%`; q.napas.style.width = `${p.napas * 100}%`; q.amarah.style.width = `${p.amarah * 100}%`; q.amarah.parentElement!.classList.toggle('penuh', p.amarah >= 1); q.nyawa.classList.toggle('kritis', n < 0.28); p.tanduk.forEach((t, k) => { q.tanduk[k].classList.toggle('retak', t < 0.5 && t > 0); q.tanduk[k].classList.toggle('patah', t <= 0); }); });
  }
  seru(text: string, cls = ''): void { this.teks.textContent = text; this.teks.className = ''; void this.teks.offsetWidth; this.teks.className = `muncul ${cls}`; }
}

export interface Hasil { menang: boolean; nilai: number }
/** Pertandingan di pamidangan: pemain mengendalikan Si Jalu langsung. */
export class Gelanggang {
  private readonly d: LifeDeps;
  private readonly g: Game;
  private readonly k: Kriya;
  private darah: Cipratan | null = null;
  /** Pertarungan yang sedang berjalan; dibaca skrip uji. */
  laga: Tarung | null = null;
  /** Untuk uji: menggantikan jari pemain. */
  otomatis: ((t: Tarung, dt: number) => Niat) | null = null;
  constructor(d: LifeDeps, g: Game, k: Kriya) { this.d = d; this.g = g; this.k = k; }

  mulai(lv: number, bebas: boolean, done: (h: Hasil) => void): void {
    const { d, g, k } = this, { player, crowd, hud, sound, input } = d, A = k.alat, L = LAWAN[lv], W = WATAK[lv], J = k.jalu, S = k.sultan, f = k.at.pamidangan, ground = d.terrain.height(f.x, f.z);
    const own = { tone: S.tone, size: S.size }, luka = g.save.jalu, ease = k.ease();
    S.tone = L.tone; S.size = J.size * L.size;
    const sx = Math.cos(f.yaw), sz = -Math.sin(f.yaw);
    const t = this.laga = new Tarung(petarung(-sx * 2.6, -sz * 2.6, Math.atan2(sx, sz), { nyawa: 100 * (1 + (ease - 1) * 0.3), kuat: 1 + (ease - 1) * 0.3, tanduk: bebas && luka ? [...luka.tanduk] : [1, 1] }), petarung(sx * 2.6, sz * 2.6, Math.atan2(-sx, -sz), W)), otak = new Otak(W);
    const fans = (['rizki', 'imas', 'cecep', 'dadang', 'neng', 'agus', 'maman'] as const).map((m, i) => { const a = 1.25 + i * 0.62, p = k.off(f, Math.sin(a) * (RING + 0.75), Math.cos(a) * (RING + 0.75)); return crowd.cast(m, p.x, p.z, Math.atan2(f.x - p.x, f.z - p.z), 'penonton', i % 2 ? 'listen' : null); });
    const stand = k.off(f, 0, RING + 0.75); player.place(stand.x, stand.z, f.yaw + Math.PI); player.pinned = { x: stand.x, z: stand.z, yaw: f.yaw + Math.PI }; player.camYaw = f.yaw + Math.PI;
    k.herd = 'lomba';
    const fx = this.darah ??= new Cipratan(d.scene); fx.nyala = g.berdarah; fx.mulai();
    A.open(`Si Jalu lawan ${L.name}`, [
      { id: 'sundul', label: 'Sundul', key: 'KeyJ', icon: 'sundul', side: 'kanan', big: true }, { id: 'sabet', label: 'Sabet', key: 'KeyK', icon: 'sabet', side: 'kanan', big: true },
      { id: 'seruduk', label: 'Tahan: seruduk', key: 'KeyE', icon: 'seruduk', side: 'kanan' }, { id: 'tahan', label: 'Tahan', key: 'KeyL', icon: 'tahan', side: 'kanan' }, { id: 'kelit', label: 'Kelit', key: 'Space', icon: 'kelit', side: 'kanan' }, { id: 'ngamuk', label: 'Ngamuk', key: 'KeyQ', icon: 'ngamuk', side: 'kanan' },
    ], (() => { const e = document.createElement('ul'); e.id = 'daftar-jurus'; e.innerHTML = JURUS.map((q) => `<li><b>${q.nama}</b>${q.cara}</li>`).join(''); return e; })());
    document.body.classList.add('berlaga');
    const papan = new PapanLaga(['Si Jalu', L.name]), head = (a: Animal, out = new Vector3()) => out.set(a.x + Math.sin(a.yaw) * 0.52 * a.size, a.y + 0.62 * a.size, a.z + Math.cos(a.yaw) * 0.52 * a.size);
    J.darah = S.darah = 0; J.tanduk = [1, 1]; S.tanduk = [1, 1];
    const sisi = [1, 1], roboh = [0, 0], kejut = [0, 0];
    const hasil: Hasil = { menang: false, nilai: 0 };
    let jalan = false, lambat = 0, henti = 0, pesan = 0, beat = 0, clock = 0, guncang = 0, usai = 0;
    const tell = (s: string, sec = 1.7) => { A.say(s); pesan = sec; }, cheer = (ok: boolean) => { for (const q of fans) q.actor.play(ok ? any(['sorak', 'tepuk'] as const) : 'listen', false, 0.2); sound.sorak(ok ? 1 : 0.5); };
    const rupa = (i: 0 | 1, dt: number): void => {
      const p = t.a[i], a = i ? S : J, e = p.aksi, s = Math.sin(p.yaw), c = Math.cos(p.yaw), maju = p.vx * s + p.vz * c, laju = Math.hypot(p.vx, p.vz), h = a.kepala ??= [0, 0, 0]; let nod = 0, toleh = 0, miring = 0, tilt = 0;
      a.x = f.x + p.x; a.z = f.z + p.z; a.y = ground + 0.035; a.yaw = p.yaw; kejut[i] = Math.max(kejut[i] - dt * 3.2, 0);
      a.darah = g.berdarah ? Math.min((1 - p.nyawa / p.penuh) * 0.95 + p.tanduk.filter((q) => q <= 0).length * 0.12, 1) : 0;
      p.tanduk.forEach((q, n) => { a.tanduk![n] = q <= 0 ? PUNTUNG : 1; });
      if (roboh[i]) { roboh[i] += dt; a.pose = 'jatuh'; a.clock = roboh[i]; h[0] = h[1] = h[2] = 0; a.tilt = 0; return; }
      if (e?.id === 'sundul') { a.pose = 'seruduk'; a.clock = e.t < 0.17 ? (e.t / 0.17) * 0.45 : 0.45 + ((e.t - 0.17) / 0.29) * 0.5; }
      else if (e?.id === 'sabet') { const w = e.t < 0.2 ? -e.t / 0.2 : e.t < 0.42 ? -1 + ((e.t - 0.2) / 0.22) * 2.1 : 1.1 * (1 - (e.t - 0.42) / 0.32); a.pose = 'diam'; a.clock += dt; toleh = w * 1.05 * sisi[i]; miring = w * 0.5 * sisi[i]; nod = 0.35; if (e.t < dt * 1.5) sisi[i] *= -1; }
      else if (e?.id === 'kelit') { a.pose = 'lompat'; a.clock = 0.3 + (e.t / 0.3) * 0.62; }
      else if (p.pusing > 0.05 && laju < 1.2) { a.pose = 'diam'; a.clock += dt; nod = 0.25 + Math.sin(clock * 13) * 0.1; toleh = Math.sin(clock * 9 + i) * 0.34; }
      else if (laju > 0.25) { const cepat = laju > 2.9 || e?.id === 'seruduk' || e?.id === 'ngamuk'; a.pose = cepat ? 'lari' : 'jalan'; a.clock += (dt * (Math.abs(maju) > 0.3 ? Math.sign(maju) : 1) * laju) / ((cepat ? 3.8 : 0.95) * a.size); if (a.clock < 0) a.clock += 400; } else { a.pose = 'diam'; a.clock += dt; }
      if (e?.id === 'isi') { nod = 0.3 + e.isi * 0.28; tilt = -0.05 - e.isi * 0.05 + (e.isi >= 1 ? Math.sin(clock * 42) * 0.012 : 0); } else if (e?.id === 'seruduk' || e?.id === 'ngamuk') { nod = 0.62; tilt = 0.06; } else if (p.tahan >= 0) { nod = 0.58; tilt = 0.05; }
      const r = Math.min(dt * 16, 1); h[0] = mix(h[0], nod, r); h[1] = mix(h[1], toleh, e?.id === 'sabet' ? 1 : r); h[2] = mix(h[2], miring, r); a.tilt = mix(a.tilt ?? 0, tilt - kejut[i] * 0.24, r);
    };
    const kabar = (e: Kejadian): void => {
      const at = (x: number, z: number, y = 0.72) => new Vector3(f.x + x, ground + y, f.z + z);
      if (e.id === 'mulai') { if (e.gerak === 'isi') { if (e.oleh) { tell(`${L.name} ambil ancang-ancang! Kelit atau tahan!`, 1.3); sound.embik(0.8); } } else if (e.gerak === 'ngamuk') { papan.seru(e.oleh ? `${L.name.toUpperCase()} NGAMUK!` : 'GUNTUR NGAMUK!', e.oleh ? 'musuh' : 'besar'); sound.embik(e.oleh ? 0.7 : 1); sound.kendang(true); lambat = 0.35; } else if (e.gerak !== 'kelit') sound.whoosh(); }
      else if (e.id === 'kena') {
        const w = e.oleh ? J : S, keras = Math.min(e.luka / 16, 1); henti = e.tahan ? 0.02 : 0.045 + keras * 0.06; guncang = Math.max(guncang, e.tahan ? 0.04 : 0.06 + keras * 0.2); kejut[1 - e.oleh] = e.tahan ? 0.2 : 0.35 + keras * 0.65;
        sound.hit(0.35 + keras * 0.65); if (e.gerak === 'seruduk' || e.gerak === 'ngamuk') { sound.crash(3 + keras * 4); g.tabrak.fx.puff(at(e.x, e.z, 0.15), 5, [0.66, 0.54, 0.4], 0.6); }
        if (!e.tahan) { fx.muncrat(head(w), e.dx, e.dz, Math.round(3 + e.luka * 1.3)); if (keras > 0.45) sound.embik(e.oleh ? 1 : 0.75); }
        if (e.jurus) { papan.seru(e.oleh ? e.jurus : `${e.jurus.toUpperCase()}!`, e.oleh ? 'musuh' : 'besar'); if (!e.oleh) { sound.combo(8); cheer(true); } lambat = 0.3; } else if (keras > 0.6) cheer(!e.oleh); else if (e.tahan) tell(e.oleh ? 'Tertahan! Tahan pas kena biar memantul.' : `${L.name} menahan. Seruduk atau kelit ke samping!`);
      } else if (e.id === 'kelid') { papan.seru(e.oleh ? 'Dipantulkan!' : 'KELID!', e.oleh ? 'musuh' : 'besar'); sound.combo(e.oleh ? 2 : 6); sound.hit(0.5); guncang = 0.08; lambat = 0.22; if (!e.oleh) tell('Dia goyah. Sabet sekarang!', 1.3); }
      else if (e.id === 'beradu') { sound.crash(7); sound.hit(1); sound.kendang(true); henti = 0.1; lambat = 0.4; guncang = 0.32; g.tabrak.fx.puff(at(e.x, e.z, 0.2), 8, [0.66, 0.54, 0.4], 0.8); for (const w of [J, S]) fx.muncrat(head(w), 0, 0, 5); papan.seru('ADU TANDUK! DUG!', 'besar'); cheer(e.menang !== 1); tell(e.menang < 0 ? 'Sama kuat! Tanduk ketemu tanduk.' : e.menang ? 'Kalah tenaga. Ancang-ancangnya lebih lama!' : `${L.name} terpental!`); }
      else if (e.id === 'patah') { const w = e.siapa ? S : J; sound.retak(); henti = 0.12; lambat = 0.7; guncang = 0.25; fx.patah(head(w).setY(w.y + 0.72 * w.size), w.yaw, e.sisi, w.size, -Math.sin(w.yaw), -Math.cos(w.yaw)); fx.muncrat(head(w), 0, 0, 16); papan.seru(e.siapa ? 'TANDUKNYA PATAH!' : 'TANDUK SI JALU PATAH!', e.siapa ? 'besar' : 'musuh'); cheer(!!e.siapa); hud.subtitle('Mang Odang', e.siapa ? 'PEGAT TANDUKNA! Hajar, Jalu!' : 'Aduh, tandukna! Tong nyerah, Jalu!', 2.6, e.siapa ? 'TANDUKNYA PATAH! Hajar, Jalu!' : 'Aduh, tanduknya! Jangan menyerah, Jalu!'); }
      else if (e.id === 'pagar') { sound.crash(5); guncang = 0.15; g.tabrak.fx.puff(at(e.x, e.z, 0.3), 6, [0.66, 0.54, 0.4], 0.7); papan.seru(e.siapa ? 'Dia nabrak pagar!' : 'Nabrak pagar!', e.siapa ? '' : 'musuh'); if (e.siapa) tell('Dia puyeng. Hajar!', 1.4); }
      else if (e.id === 'roboh') { roboh[e.siapa] = 0.001; lambat = 1.6; guncang = 0.3; sound.crash(8); sound.embik(0.55); fx.muncrat(head(e.siapa ? S : J), 0, 0, 20); g.tabrak.fx.puff(at(t.a[e.siapa].x, t.a[e.siapa].z, 0.15), 9, [0.66, 0.54, 0.4], 0.5); papan.seru(e.siapa ? `${L.name.toUpperCase()} ROBOH!` : 'SI JALU ROBOH!', e.siapa ? 'besar' : 'musuh'); cheer(!!e.siapa); }
    };
    // Kamera di belakang Si Jalu, sedikit ke kanan, selalu memperlihatkan lawannya.
    const eye = new Vector3(), aim = new Vector3(), want = new Vector3(), look = new Vector3(); let cut = true;
    const kamera = (dt: number): void => {
      const cam = d.camera, p = t.a[0], o = t.a[1], tegak = cam.aspect < 1, s = Math.sin(p.yaw), c = Math.cos(p.yaw), jauh = (tegak ? 4.3 : 2.95) + Math.max(t.jarak - 3, 0) * 0.3;
      if (usai) { const w = t.a[t.menang ?? 0], a = clock * 0.35; want.set(w.x * 0.5 + Math.sin(a) * 3, 1.2, w.z * 0.5 + Math.cos(a) * 3); const q = Math.hypot(want.x, want.z), m = RING - 0.7; if (q > m) { want.x *= m / q; want.z *= m / q; } look.set(w.x, 0.62, w.z); }
      else { want.set(p.x - s * jauh - c * (tegak ? 0.9 : 1.75), 1.7, p.z - c * jauh + s * (tegak ? 0.9 : 1.75)); const r = Math.hypot(want.x, want.z), max = RING - 0.05; if (r > max) { want.x *= max / r; want.z *= max / r; want.y += Math.min((r - max) * 0.55, 1.1); } look.set(mix(p.x, o.x, 0.56), 0.58, mix(p.z, o.z, 0.56)); }
      want.x += f.x; want.z += f.z; want.y += ground; look.x += f.x; look.z += f.z; look.y += ground;
      const q = cut ? 1 : 1 - Math.exp(-(usai ? 3 : 6.5) * dt); cut = false; eye.lerp(want, q); aim.lerp(look, cut ? 1 : Math.min(q * 1.5, 1)); guncang = Math.max(guncang - dt * 0.75, 0);
      cam.position.copy(eye); cam.position.x += (Math.random() - 0.5) * guncang * 0.3; cam.position.y += (Math.random() - 0.5) * guncang * 0.3; cam.rotation.order = 'YXZ'; cam.up.set(0, 1, 0); cam.lookAt(aim); const fov = (tegak ? 62 : 52) - (lambat > 0 ? 7 : 0); if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = mix(cam.fov, fov, Math.min(dt * 6, 1)); cam.updateProjectionMatrix(); } cam.updateMatrixWorld();
    };
    const niat = (dt: number): Niat => {
      if (this.otomatis) return this.otomatis(t, dt);
      const diam = t.a[0].aksi && t.a[0].aksi.id !== 'isi';
      // Ketukan yang datang sedikit terlalu cepat disimpan sampai gerakan sebelumnya selesai.
      const ambil = (id: string) => (diam ? false : A.take(id));
      return { maju: input.ahead, samping: -input.right, sundul: ambil('sundul'), sabet: ambil('sabet'), isi: A.held('seruduk') || ambil('seruduk'), tahan: A.held('tahan'), kelit: ambil('kelit'), ngamuk: ambil('ngamuk') };
    };
    g.laku.run((function* (): Script {
      g.laku.tap = () => undefined;
      player.view = kamera;
      k.gerak((raw) => {
        clock += raw; pesan -= raw; lambat = Math.max(lambat - raw, 0); henti = Math.max(henti - raw, 0);
        const dt = henti > 0 ? 0 : raw * (lambat > 0 ? 0.32 : 1), T = 0.36, n = Math.floor(clock / T); if (jalan && !usai && n !== beat) { beat = n; if (n % 4 !== 3) sound.kendang(n % 4 === 0); }
        if (jalan && !hud.talking && dt > 0) { for (let s = dt; s > 1e-4; s -= 1 / 60) t.langkah(Math.min(s, 1 / 60), [niat(Math.min(s, 1 / 60)), otak.pilih(t, 1, Math.min(s, 1 / 60))]); }
        for (const e of t.peristiwa.splice(0)) kabar(e);
        rupa(0, dt); rupa(1, dt); fx.update(dt, ground + 0.03); papan.tampil(t.a, t.waktu, raw);
        const p = t.a[0], saran = t.saran(0); for (const id of ['sundul', 'sabet', 'seruduk'] as const) A.mark(id, 'sorot', jalan && saran === id);
        A.mark('ngamuk', 'mati', p.amarah < 1); A.mark('ngamuk', 'sorot', p.amarah >= 1); A.mark('tahan', 'sorot', jalan && !!t.a[1].aksi && t.a[1].aksi.id !== 'kelit' && t.a[1].aksi.id !== 'isi' && t.jarak < 2.6);
        if (jalan && !usai && pesan < 0) A.say(p.napas < 0.2 ? 'Napas Si Jalu habis. Jaga jarak dulu.' : p.amarah >= 1 ? 'Amarah penuh! Tekan Ngamuk.' : p.aksi?.id === 'isi' ? 'Makin lama ditahan, makin keras.' : saran ? 'Sambung jurusnya!' : t.jarak > 3 ? 'Dekati, atau tahan Seruduk dari jauh.' : W.ciri);
      });
      if (!g.save.cerita.f['laga.kenal']) {
        g.save.cerita.f['laga.kenal'] = 1;
        hud.say('Mang Odang', 'Ayeuna manéh anu jadi Si Jalu!', d.input.touch ? 'Sekarang kamu yang jadi Si Jalu! Geser kiri layar untuk bergerak. Tahan tombol Seruduk biar makin keras, lepas untuk menyerang.' : 'Sekarang kamu yang jadi Si Jalu! WASD bergerak, J sundul, K sabet, tahan E lalu lepas untuk seruduk, L menahan, Spasi berkelit.', [{ text: 'Siap, Mang!', run: () => undefined }]);
      }
      yield 0.1; yield () => !hud.talking;
      papan.seru('SIAP...'); sound.kendang(false); sound.embik(0.9); yield 1;
      papan.seru('ADU!', 'besar'); sound.kendang(true); cheer(true); jalan = true; for (const id of ['sundul', 'sabet', 'seruduk', 'kelit', 'ngamuk']) A.take(id);
      yield () => t.menang !== null;
      yield 1.5; usai = 1; document.body.classList.add('usai');
      const win = t.menang === 0, p = t.a[0], good = clamp(win ? 3 + (p.nyawa / p.penuh) * 1.2 + Math.min(p.hitung.jurus, 3) * 0.2 + Math.min(p.hitung.kelid, 2) * 0.1 : (1 - t.a[1].nyawa / t.a[1].penuh) * 2.4, 0, 5), nilai = Math.round(win ? Math.max(total(good), L.score + 1) : Math.min(total(good), L.score - 1));
      player.actor.express(win ? 'happy' : 'sad', 5); player.actor.play(win ? 'sorak' : 'listen', false, 0.3);
      hud.reward(win ? 'Si Jalu menang!' : `${L.name} menang`, [`Kena ${p.hitung.kena} kali, ${p.hitung.jurus} jurus, ${p.hitung.kelid} kelid`, ...judge(good).slice(1, 4).map((q) => `${q.name} ${q.got}/${q.max}`), `Nilai juri ${nilai}`]);
      if (win) sound.music.sting('sukses');
      yield 3.4; byId('hadiah').hidden = true;
      // Yang kalah bangun lagi: tidak ada yang mati di pamidangan.
      const l = win ? S : J, i = win ? 1 : 0; roboh[i] = 0; k.gerak((dt) => { clock += dt; l.pose = 'bangun'; l.clock = Math.min((roboh[i] += dt), 0.999); l.tilt = 0; const w = win ? J : S; k.idle(w, dt, 'diam'); w.kepala = [0, 0, 0]; w.tilt = 0; fx.update(dt, ground + 0.03); });
      hud.subtitle('Mang Odang', win ? 'Alus, Jalu! Nu éléh ogé diubaran heula, nya.' : 'Teu nanaon, Jalu. Diubaran heula, engké deui.', 3, win ? 'Bagus, Jalu! Yang kalah juga diobati dulu, ya.' : 'Tidak apa-apa, Jalu. Diobati dulu, nanti lagi.');
      yield 2.6;
      hasil.menang = win; hasil.nilai = nilai;
    })(), () => {
      k.gerak(null); A.close(); document.body.classList.remove('berlaga', 'usai'); this.laga = null; fx.selesai();
      for (const q of fans as Person[]) crowd.drop(q);
      const out = k.ringside; player.place(out.x, out.z, f.yaw + Math.PI);
      const p = t.a[0]; if (bebas) g.save.jalu = { tanduk: [p.tanduk[0], p.tanduk[1]], luka: 1 - p.nyawa / p.penuh, hari: g.save.hari };
      S.tone = own.tone; S.size = own.size; S.darah = 0; S.tanduk = [1, 1]; for (const a of [J, S]) { a.kepala = [0, 0, 0]; a.tilt = 0; }
      k.home(); change(g.save, { energi: -0.04 });
      done(hasil);
    });
  }
}
