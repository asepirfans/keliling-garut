import { Vector3 } from 'three/webgpu';
import { ROUTES } from '../city/traffic.ts';
import { sitInCar, sitOnMotor } from '../vehicle/rider.ts';
import type { Vehicle } from '../vehicle/vehicle.ts';
import { byId } from '../ui/hud.ts';
import { DAERAH, daerahAt, type Daerah } from './daerah.ts';
import type { Game } from './game.ts';
import type { Kejadian } from './kejadian.ts';
import type { LifeDeps } from './life.ts';
import { change } from './outfit.ts';
import { rupiah } from './state.ts';

interface Goal { x: number; z: number; name: string }
/** Tempat kamera menunggu di sepanjang jalan raya. */
const VIEW: { z: number; name: string; line: string }[] = [
  { z: -2380, name: 'Tarogong Kaler', line: 'Selepas gapura, kotanya mulai lega.' }, { z: -5600, name: 'Tanjung Kamuning', line: 'Kiri sawah, kanan sawah, depan truk.' }, { z: -9430, name: 'Leuweung Tiis', line: 'Tiba-tiba adem. Namanya juga hutan dingin.' },
  { z: -11180, name: 'Leles', line: 'Wangi burayot sampai ke jalan.' }, { z: -13820, name: 'Kadungora', line: 'Pasarnya bangun duluan daripada ayam.' },
];
const FAR = 1500, eye = new Vector3(), aim = new Vector3();
const ANGKOT: [string, string, string, string, string][] = [
  ['Ibu di sebelah', 'Sép, titip hayam sakeudeung nya. Tong diajak ngobrol.', 'Sep, titip ayam sebentar ya. Jangan diajak ngobrol.', 'Pangku ayamnya', 'Ayamnya tertidur. Kamu dikasih burayot.'],
  ['Pengamen', 'Lagu ieu kanggo nu keur mulang ka lembur...', 'Lagu ini untuk yang sedang pulang kampung...', 'Ikut nyanyi', 'Suaramu fals, tapi seangkot tepuk tangan.'],
  ['Sopir angkot', 'Anak Pa Énjang? Bapa manéh mah tara mayar... tapi sok mawa dodol.', 'Anak Pak Enjang? Bapakmu tidak pernah bayar... tapi selalu bawa dodol.', 'Bagi dodol', 'Ongkosnya dikembalikan setengah.'],
];

/** Bepergian antardaerah: film pendek di tempat-tempat yang dilewati, kadang terpotong kejadian di jalan. */
export class Perjalanan {
  private readonly d: LifeDeps;
  private readonly g: Game;
  private readonly route: number[];
  private readonly k: Kejadian;
  on = false;
  private shown = '';
  /** Jumlah perjalanan, supaya kejadian tidak muncul terus-menerus. */
  private trips = 0;
  constructor(d: LifeDeps, g: Game, k: Kejadian, route: number[]) {
    this.d = d; this.g = g; this.k = k; this.route = route;
    if (route.length > 4 && route[1] < route[route.length - 1]) { const r: number[] = []; for (let i = route.length - 2; i >= 0; i -= 2) r.push(route[i], route[i + 1]); this.route = r; } // urut dari kota ke utara
    byId('b-jalan').addEventListener('click', () => this.go());
  }
  /** Motor sendiri yang dibawa bepergian; null = naik angkot. */
  private get ride(): Vehicle | null {
    const { player, motor } = this.d, c = this.g.cerita, own = c.s.m > 3 || c.over || c.flag('motor') || (c.s.m === 3 && c.s.s > 0);
    return player.vehicle && player.vehicle.kind !== 'delman' ? player.vehicle : own ? motor : null;
  }
  private get goal(): Goal | null {
    const p = this.g.at, far = (q: { x: number; z: number }) => Math.hypot(q.x - p.x, q.z - p.z) > FAR, mark = this.d.hud.markers.get('tanda');
    if (mark && far(mark)) return { x: mark.x, z: mark.z, name: mark.label ?? daerahAt(mark.x, mark.z).name };
    const s = this.g.cerita.step?.spot?.(this.g.cerita);
    return s && far(s) && !this.g.cerita.quarry ? { x: s.x, z: s.z, name: daerahAt(s.x, s.z).name } : null;
  }
  get free(): boolean { const { hud, player } = this.d, g = this.g; return !this.on && !g.job && !g.aksi.busy && !g.cerita.playing && !g.cerita.film.on && !hud.talking && !player.passenger && !player.cine && !g.indoor.room && !g.indoor.busy && !g.laku.on && !g.fight.active && !g.tabrak.lying && !g.cerita.malam.on && !this.k.active && !g.usil.chasing && !g.usil.hiding; }

  /** Tawaran berangkat di layar, hanya kalau tujuannya jauh. */
  offer(): void {
    const q = this.free ? this.goal : null, p = this.g.at, b = byId('b-jalan');
    const text = q ? `Berangkat ke ${q.name}, ${(Math.hypot(q.x - p.x, q.z - p.z) / 1000).toFixed(1).replace('.', ',')} km${this.d.input.touch ? '' : ' (T)'}` : '';
    if (text === this.shown) return;
    this.shown = text; b.hidden = !text; b.textContent = text;
  }
  /** Ke daerah pilihan di buku. */
  to(d: Daerah): void { const s = this.g.cerita.step?.spot?.(this.g.cerita), here = s && daerahAt(s.x, s.z).id === d.id ? s : d; void this.travel({ x: here.x, z: here.z, name: d.name }); }
  go(): void { const q = this.free ? this.goal : null; if (q) void this.travel(q); }

  private on2(z: number): number { let k = 0; for (let i = 0; i < this.route.length; i += 2) if (Math.abs(this.route[i + 1] - z) < Math.abs(this.route[k + 1] - z)) k = i; return k; }

  async travel(q: Goal): Promise<void> {
    const { d, g } = this, { player, camera, atmosphere, hud, traffic, terrain } = d, film = g.cerita.film;
    if (!this.free) { hud.toast('Selesaikan dulu yang sedang kamu kerjakan.', 3); return; }
    const from = { ...g.at }, km = Math.hypot(q.x - from.x, q.z - from.z) / 1000, own = this.ride, cost = own ? Math.round((km * 350) / 500) * 500 : Math.min(4000 + Math.round(km) * 500, 12000), poor = g.save.uang < cost;
    if (!poor && cost) { g.save.uang -= cost; g.log.unshift({ n: -cost, why: own ? 'bensin' : 'ongkos angkot' }); }
    this.on = film.on = true; film.skip = false; this.trips++; player.frozen = true; this.offer();
    const veil = byId('gelap'), dim = async (on: boolean) => { veil.classList.toggle('tampak', on); await new Promise((r) => setTimeout(r, 420)); };
    await dim(true);
    if (player.resting) player.rise();
    const v = own ?? traffic.create('angkot', undefined, ROUTES.find((r) => r.no === '10')), crew = own ? null : traffic.crew('angkot');
    if (own && player.vehicle !== own) { if (player.vehicle) player.leave(); player.enter(own); }
    const cabin = player.cabin; player.cabin = false;
    document.body.classList.add('sinema', 'film'); byId('film').hidden = false; byId('film-teks').replaceChildren();
    // Titik-titik yang dilewati, paling banyak tiga; kalau dekat, cukup satu di tujuan.
    const lo = Math.min(from.z, q.z) + 250, hi = Math.max(from.z, q.z) - 250, pass = VIEW.filter((w) => w.z > lo && w.z < hi).sort((a, b) => (q.z < from.z ? b.z - a.z : a.z - b.z)), north = q.z < from.z;
    while (pass.length > 3) pass.splice(1, 1);
    const cut = own && km > 2 && this.trips > 1 && pass.length && Math.random() < 0.6 ? Math.floor(Math.random() * pass.length) : -1, chat = !own && pass.length ? Math.min(1, pass.length - 1) : -1;
    let path: { x: number; z: number }[] = [], s = 0, t = 0, side = 1, y = 0, fare = 0;
    const at = (m: number) => { const i = Math.min(Math.max(Math.floor(m), 0), path.length - 2), k = m - i, a = path[i], b = path[i + 1]; return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: Math.atan2(b.x - a.x, b.z - a.z) }; };
    const set = (z: number): void => {
      // 70 m jalan di sekitar titik ini, tiap 1 m, searah perjalanan.
      const i0 = this.on2(z), raw: { x: number; z: number }[] = []; let len = 0;
      for (let i = i0; i >= 0 && len < 40; i -= 2) { raw.unshift({ x: this.route[i], z: this.route[i + 1] }); if (i > 1) len += Math.hypot(this.route[i] - this.route[i - 2], this.route[i + 1] - this.route[i - 1]); }
      len = 0; for (let i = i0 + 2; i < this.route.length && len < 60; i += 2) { raw.push({ x: this.route[i], z: this.route[i + 1] }); len += Math.hypot(this.route[i] - this.route[i - 2], this.route[i + 1] - this.route[i - 1]); }
      if (!north) raw.reverse();
      path = [raw[0]]; for (let i = 1; i < raw.length; i++) { const a = raw[i - 1], b = raw[i], l = Math.hypot(b.x - a.x, b.z - a.z); for (let m = 1; m <= l; m++) path.push({ x: a.x + ((b.x - a.x) * m) / l, z: a.z + ((b.z - a.z) * m) / l }); }
      let mid = 0; const c = { x: this.route[i0], z: this.route[i0 + 1] }; path.forEach((p, i) => { if (Math.hypot(p.x - c.x, p.z - c.z) < Math.hypot(path[mid].x - c.x, path[mid].z - c.z)) mid = i; });
      s = mid - 20; t = 0; const p = at(mid); y = terrain.height(p.x, p.z);
      player.place(p.x + Math.cos(p.yaw) * 7, p.z - Math.sin(p.yaw) * 7, p.yaw); if (own) player.vehicle = own; g.settle();
      const e = at(mid + 13); eye.set(e.x + Math.cos(e.yaw) * 6.6 * side, 0, e.z - Math.sin(e.yaw) * 6.6 * side); eye.y = Math.max(terrain.height(eye.x, eye.z), y - 0.6) + 0.75;
      traffic.hush(p.x, p.z, 60); side = 1;
    };
    player.cine = (dt) => {
      t += dt; if (!path.length) return; s += dt * 10.5;
      const p = at(s), lane = 2.5, x = p.x + Math.cos(p.yaw) * lane, z = p.z - Math.sin(p.yaw) * lane;
      v.follow(x, z, p.yaw, 10.5, dt); v.setLod(0); crew?.sync(v, dt); player.position.set(x, v.y, z);
      if (own) { if (own.kind === 'motor') sitOnMotor(player.actor, own, dt, false, true); else sitInCar(player.actor, own, dt, true); } else player.actor.root.visible = false;
      aim.set(x, v.y + 1, z).addScaledVector(v.forward, 0.6);
      camera.position.copy(eye); camera.position.y += t * 0.1; camera.rotation.order = 'YXZ'; camera.lookAt(aim); camera.fov = 46 - Math.min(t, 4) * 2; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    };
    film.song = 'motor';
    const wait = async (n: number) => { while (t < n && !film.skip) await new Promise((r) => setTimeout(r, 30)); }, hours = Math.max(km / 26, 0.2);
    let stop: { x: number; z: number } | null = null;
    try {
      const list = pass.length ? pass : [{ z: q.z, name: q.name, line: DAERAH.find((r) => r.id === daerahAt(q.x, q.z).id)!.line }];
      if (!pass.length && Math.abs(q.z) < 1700) list.length = 0; // di dalam kota tidak ada jalan raya yang difilmkan
      for (const [i, w] of list.entries()) {
        if (film.skip) break;
        if (i) await dim(true);
        set(w.z); atmosphere.hour = (atmosphere.hour + hours / list.length) % 24;
        film.write(w.name, w.line, ''); await dim(false); await wait(3.3);
        if (i === cut) { stop = { ...at(s) }; break; }
        if (i === chat && !film.skip) fare += await this.gossip(cost);
      }
      if (!list.length) { atmosphere.hour = (atmosphere.hour + hours) % 24; await new Promise((r) => setTimeout(r, 500)); }
    } catch (e) { console.warn('Film perjalanan gagal', e); }
    await dim(true);
    player.cine = null; document.body.classList.remove('sinema', 'film'); byId('film').hidden = true; film.on = this.on = false; film.skip = false; film.song = null;
    if (!own) { crew?.dispose(); v.remove(); player.actor.root.visible = true; }
    const end = stop ?? q, r = d.roadside(end.x, end.z);
    if (own) {
      const yaw = r.yaw + Math.PI / 2, i = this.on2(r.z), n = Math.min(i + 6, this.route.length - 2), way = Math.atan2(this.route[n] - this.route[i], this.route[n + 1] - this.route[i + 1]) + (north ? 0 : Math.PI);
      own.place(r.x + Math.sin(r.yaw) * 2.3, r.z + Math.cos(r.yaw) * 2.3, Math.abs(r.z) > 1700 && Math.cos(way - yaw) < 0 ? yaw + Math.PI : yaw); own.speed = 0; player.vehicle = own; player.seated(); player.position.set(own.x, own.y, own.z); player.camYaw = own.yaw;
    } else { // turun tepat di depan tujuannya, bukan di seberang jalan
      const l = Math.hypot(r.x - q.x, r.z - q.z), k = !stop && l > 4 && l < 40 ? 3 / l : 1, x = q.x + (r.x - q.x) * k, z = q.z + (r.z - q.z) * k; player.place(x, z, Math.atan2(q.x - x, q.z - z)); player.camYaw = Math.atan2(q.x - x, q.z - z);
    }
    g.settle(); player.cabin = cabin; player.frozen = false;
    change(g.save, { energi: -0.03, lapar: -0.03 });
    if (fare) g.earn(fare, 'ongkos dikembalikan');
    if (!stop && d.hud.markers.has('tanda') && Math.hypot(d.hud.markers.get('tanda')!.x - q.x, d.hud.markers.get('tanda')!.z - q.z) < 1) d.hud.markers.delete('tanda');
    g.reroute(); g.persist();
    await dim(false);
    if (stop) this.k.start(null, { x: r.x, z: r.z });
    else hud.toast(`${daerahAt(q.x, q.z).name}. ${poor ? 'Dibayari sopir, katanya kenal Bapa.' : `${own ? 'Bensin' : 'Ongkos'} ${rupiah(cost)}.`}`, 4);
  }
  /** Obrolan di dalam angkot; mengisi kejadian daerah tujuan. */
  private gossip(cost: number): Promise<number> {
    const [who, su, id, yes, end] = ANGKOT[this.trips % ANGKOT.length], { hud } = this.d, p = this.d.player.position, half = who === 'Sopir angkot';
    document.body.classList.remove('film');
    return new Promise((done) => {
      const back = (n: number, text: string) => { document.body.classList.add('film'); hud.toast(text, 4); this.g.buku.mark('jalan', daerahAt(p.x, p.z).id); done(n); };
      hud.say(who, su, id, [{ text: yes, run: () => back(half ? Math.round(cost / 1000) * 500 : 0, end) }, { text: 'Pura-pura tidur', run: () => back(0, 'Kamu benar-benar ketiduran sebentar.') }]);
    });
  }
}
