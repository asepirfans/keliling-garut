import type { Driver } from '../city/traffic.ts';
import type { VehicleKind } from '../vehicle/vehicle.ts';
import type { Deps, Game } from './game.ts';
import { rupiah } from './state.ts';

export interface Stop { name: string; x: number; z: number }
const GOLD = '#f2c14e';

/** Menumpang delman atau angkot. Delman: satu pangkalan tetap di dekat alun-alun, dan delman yang lewat bisa dicegat. */
export class DelmanRide {
  /** Delman yang sedang ditumpangi. */
  on: { d: Driver; goal: Stop; node: number; price: number; clock: number; talk: number; line: number; far: number } | null = null;
  /** Letak pangkalan, untuk peta. */
  base = { x: 0, z: 0, yaw: 0 };
  private parked: Driver | null = null;
  private readonly d: Deps;
  private readonly g: Game;
  private readonly goals: Stop[];
  /** Trayek angkot yang bisa dinaiki dari pinggir jalan. */
  halte: Stop[] = [];
  /** Halte dalam kota untuk angkot selain nomor 10. */
  kota: Stop[] = [];
  private spot: { node: number; edge: Driver['edge'] } | null = null;
  private saved = -1;

  constructor(d: Deps, g: Game, goals: Stop[], near: { x: number; z: number }) {
    this.d = d; this.g = g; this.goals = goals;
    const { graph, traffic } = d;
    // Ruas lurus, cukup lebar, dan sedekat mungkin dengan alun-alun.
    let best = Infinity;
    graph.nodes.forEach((n, node) => { for (const edge of n.edges) {
      if (!traffic.usable(edge) || edge.length < 22 || edge.road.width < 5.5) continue;
      const to = graph.nodes[edge.to], gap = Math.hypot((n.x + to.x) / 2 - near.x, (n.z + to.z) / 2 - near.z);
      if (gap < best) { best = gap; this.spot = { node, edge }; this.base = { x: n.x + (to.x - n.x) * (12 / edge.length), z: n.z + (to.z - n.z) * (12 / edge.length), yaw: Math.atan2(to.x - n.x, to.z - n.z) }; }
    } });
  }

  private park(): void {
    if (!this.spot) return;
    const { node, edge } = this.spot, d = this.d.traffic.enter('delman', node, edge);
    d.hold = true;
    d.at += 9;
    d.shift = d.aim = Math.max((edge.road.width / 2) * (1 - d.lane) - 0.8, 0);
    this.parked = d;
  }

  target(x: number, z: number): { text: string; run: () => void } | null {
    if (this.on || this.d.player.vehicle) return null;
    if (this.call) return null;
    const d = this.d.traffic.drivers.find((q) => (q.v.kind === 'delman' && Math.hypot(q.v.x - x, q.v.z - z) < 3.3) || (q.v.kind === 'angkot' && Math.hypot(q.v.x - x, q.v.z - z) < 4.6));
    if (d) return d.v.kind === 'angkot' ? { text: `Naik angkot ${d.v.trayek?.no ?? ''}`, run: () => this.askAngkot(d) } : { text: d.hold ? 'Naik delman' : 'Cegat delman', run: () => this.ask(d) };
    const h = this.halte.find((q) => Math.hypot(q.x - x, q.z - z) < 6);
    return h ? { text: `Tunggu angkot 10 di ${h.name}`, run: () => this.hail() } : null;
  }
  /** Mencegat angkot dari pinggir jalan mana pun; ditawarkan paling akhir, kalau tidak ada yang lebih dekat. */
  roadside(x: number, z: number): { text: string; run: () => void } | null {
    if (this.on || this.call || this.d.player.vehicle || this.g.job || this.d.player.velocity > 0.6 || !this.kerb(x, z)) return null;
    const pass = this.passing(x, z);
    return pass ? { text: `Cegat angkot ${pass.v.trayek?.no ?? ''} (${title(pass.v.trayek?.to ?? '')})`, run: () => this.hail(pass) } : Math.hypot(x, z) > 1400 ? { text: 'Cegat angkot 10 (Kadungora - Terminal Guntur)', run: () => this.hail() } : null;
  }
  /** Berdiri di tepi jalan yang bisa dilewati angkot? */
  private kerb(x: number, z: number): boolean {
    const { graph, traffic } = this.d;
    for (const i of graph.within(x, z, 260)) for (const e of graph.nodes[i].edges) {
      if (e.road.width < 5.5 || !traffic.usable(e) || !/trunk|primary|secondary|tertiary/.test(e.road.kind)) continue;
      const a = graph.nodes[i], b = graph.nodes[e.to], t = Math.min(Math.max(((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / (e.length * e.length), 0), 1);
      if (Math.hypot(a.x + (b.x - a.x) * t - x, a.z + (b.z - a.z) * t - z) < e.road.width / 2 + 3) return true;
    }
    return false;
  }
  /** Angkot yang sedang mendekat dan masih sempat berhenti. */
  private passing(x: number, z: number): Driver | null {
    return this.d.traffic.drivers.find((q) => { if (q.v.kind !== 'angkot' || q.hold) return false; const dx = x - q.v.x, dz = z - q.v.z, f = dx * Math.sin(q.v.yaw) + dz * Math.cos(q.v.yaw), u = Math.abs(dx * Math.cos(q.v.yaw) - dz * Math.sin(q.v.yaw)); return f > 9 && f < 60 && u < 9; }) ?? null;
  }
  private call: { d: Driver; clock: number } | null = null;
  /** Lambaikan tangan: angkot yang lewat menepi, atau yang berikutnya datang dari ujung jalan. */
  private hail(pass: Driver | null = null): void {
    const { player, hud, graph, traffic } = this.d, p = player.position;
    if (this.g.job) { hud.toast('Selesaikan pekerjaan sekarang dulu.'); return; }
    let d = pass;
    if (!d) { // datang dari luar pandangan, 60-150 m di hulu jalan
      const goal = graph.nearest(p.x, p.z, (n) => n.edges.some((e) => traffic.usable(e) && e.road.width >= 5.5));
      let best = 1e9, spot: { from: number; edge: Driver['edge']; at: number } | null = null;
      for (const from of graph.within(p.x, p.z, 420)) for (const edge of graph.nodes[from].edges) {
        if (!traffic.usable(edge) || edge.road.width < 5.5) continue;
        const a = graph.nodes[from], b = graph.nodes[edge.to], dx = (b.x - a.x) / edge.length, dz = (b.z - a.z) / edge.length;
        for (let at = 2; at < Math.max(edge.length - 6, 3); at += 10) {
          const x = a.x + dx * at, z = a.z + dz * at, l = Math.hypot(p.x - x, p.z - z), ahead = (p.x - x) * dx + (p.z - z) * dz;
          if (l < 48 || l > 150 || ahead < l * 0.8 || traffic.drivers.some((q) => Math.hypot(q.v.x - x, q.v.z - z) < 11)) continue;
          // Lajur kiri: lebih baik yang lewat di sisi pemain berdiri.
          const side = (p.x - x) * dz - (p.z - z) * dx, score = Math.abs(l - 75) + (side < 0 ? 30 : 0) + (traffic.seen(x, z) ? 40 : 0);
          if (score < best) { best = score; spot = { from, edge, at }; }
        }
      }
      if (spot) { d = traffic.enter('angkot', spot.from, spot.edge, '10', spot.at); if (goal !== d.to) d.plan = graph.route(d.to, goal, true).slice(1); }
    }
    if (!d) d = this.summon(p, 'angkot');
    if (!d) { hud.toast('Belum ada angkot lewat. Coba geser ke jalan yang lebih besar.'); return; }
    d.keep = true; this.call = { d, clock: 0 };
    player.actor.yaw = Math.atan2(d.v.x - p.x, d.v.z - p.z); player.actor.play('wave', false, 0.2);
    hud.markers.set('delman', { x: d.v.x, z: d.v.z, color: GOLD, label: `Angkot ${d.v.trayek?.no ?? 10}` });
    hud.toast(pass ? 'Kiri, Mang! Angkotnya menepi.' : 'Angkot 10 hijau telur asin sedang ke sini. Tunggu sebentar.', 4);
  }
  private wait(dt: number): void {
    const c = this.call; if (!c) return;
    const { player, hud, traffic } = this.d, p = player.position, { d } = c, v = d.v;
    c.clock += dt;
    if (c.clock > 2.4 && player.actor.posing === 'wave') player.actor.play(null, false, 0.3);
    const dx = p.x - v.x, dz = p.z - v.z, l = Math.hypot(dx, dz), ahead = dx * Math.sin(v.yaw) + dz * Math.cos(v.yaw), end = () => { this.call = null; hud.markers.delete('delman'); };
    hud.markers.set('delman', { x: v.x, z: v.z, color: GOLD, label: `Angkot ${v.trayek?.no ?? 10}` });
    if (!traffic.drivers.includes(d) || player.vehicle) { d.keep = false; d.hold = false; end(); return; }
    if (l < 34) { d.aim = Math.max((d.edge.road.width / 2) * (1 - d.lane) - 0.9, 0); d.cruise = Math.min(d.cruise, Math.max(Math.sqrt(2 * 1.9 * Math.max(ahead, 0)), 1.6)); }
    if (l < 13 && ahead < 2.4) d.hold = true;
    if (d.hold && d.speed < 0.15 && l < 14) { end(); d.keep = false; d.cruise = 8; this.d.sound.door(); this.askAngkot(d); return; }
    if (c.clock > 22) { // macet atau salah belok: yang lain sudah menunggu di depan
      d.keep = false; d.hold = false; end();
      const near = this.summon(p, 'angkot'); if (near) { hud.toast('Angkotnya sudah di pinggir jalan.'); near.keep = false; this.askAngkot(near); }
    }
  }

  /** Penumpang angkot: pilih mau turun di mana. */
  private askAngkot(d: Driver): void {
    const { hud, graph } = this.d;
    d.hold = true;
    const free = () => { d.hold = d.keep = false; };
    if (this.g.job) { hud.toast('Selesaikan pekerjaan sekarang dulu.'); free(); return; }
    // Trayek 10 lewat Tarogong, Leles, sampai Kadungora; nomor lain hanya berputar di kota.
    const ten = (d.v.trayek?.no ?? '10') === '10', list = ten ? this.halte : [...this.halte.filter((q) => Math.hypot(q.x, q.z) < 2600), ...this.kota];
    const offers = list.map((goal) => ({ goal, gap: Math.hypot(goal.x - d.v.x, goal.z - d.v.z), node: graph.nearest(goal.x, goal.z, (n) => n.edges.some((e) => this.d.traffic.usable(e) && e.road.width >= 5.5)) })).filter((q) => q.gap > 150 && q.node >= 0).map((q) => ({ ...q, ...this.far(d.to, q.node) })).filter((q) => q.route.length > 1);
    hud.say(`Sopir angkot ${d.v.trayek?.no ?? 10}`, ten ? 'Terminal Guntur, Leles, Kadungora! Ka mana, A?' : 'Ka mana, A? Hayu, kosong kénéh!', ten ? 'Terminal Guntur, Leles, Kadungora! Ke mana, A?' : 'Ke mana, A? Ayo, masih kosong!', [
      ...offers.map((q) => { const price = Math.min(4000 + Math.round(q.far / 1000) * 500, 12000); return { text: `${q.goal.name} ${rupiah(price)}`, run: () => { if (this.g.pay(price)) this.go(d, q.goal, q.node, q.route, price, q.far); else free(); } }; }),
      { text: 'Tidak jadi', run: free },
    ]);
  }

  /** Kendaraan yang menunggu di jalan terdekat dari titik ini. */
  summon(near: { x: number; z: number }, kind: VehicleKind = 'delman'): Driver | null {
    const { graph, traffic } = this.d;
    let best = 1e9, spot: { node: number; edge: Driver['edge'] } | null = null;
    graph.nodes.forEach((n, node) => { for (const edge of n.edges) {
      if (!traffic.usable(edge) || edge.length < 13 || (kind === 'angkot' && edge.road.width < 5.5)) continue;
      const to = graph.nodes[edge.to], gap = Math.hypot(n.x + ((to.x - n.x) * 9) / edge.length - near.x, n.z + ((to.z - n.z) * 9) / edge.length - near.z);
      if (gap < best) { best = gap; spot = { node, edge }; }
    } });
    if (!spot) return null;
    const { node, edge } = spot as { node: number; edge: Driver['edge'] }, d = traffic.enter(kind, node, edge, kind === 'angkot' ? '10' : undefined);
    d.hold = true; d.keep = true; d.at += 6;
    d.shift = d.aim = Math.max((edge.road.width / 2) * (1 - d.lane) - 0.8, 0);
    return d;
  }
  /** Tumpangan gratis dari cerita, dengan obrolan kusirnya. */
  free(d: Driver, goal: Stop, lines: string[]): void {
    const { graph, traffic } = this.d, node = graph.nearest(goal.x, goal.z, (n) => n.edges.some((e) => traffic.usable(e))), { route, far } = this.far(d.to, node);
    this.script = [...lines];
    d.keep = false;
    this.go(d, goal, node, route, 0, far);
  }
  private script: string[] = [];

  private far(from: number, to: number): { route: number[]; far: number } {
    const { graph } = this.d, route = graph.route(from, to, true);
    let far = 0;
    for (let i = 1; i < route.length; i++) far += Math.hypot(graph.nodes[route[i]].x - graph.nodes[route[i - 1]].x, graph.nodes[route[i]].z - graph.nodes[route[i - 1]].z);
    return { route, far };
  }

  private ask(d: Driver): void {
    const { hud, graph, sound } = this.d, was = d.hold;
    d.hold = true;
    if (this.g.job) { hud.toast('Selesaikan pekerjaan sekarang dulu.'); d.hold = was; return; }
    const crew = d.rider as { driver?: { root: import('three/webgpu').Object3D; talking: number } } | null;
    void sound.speech.say('maman', 'kusir.ajak', crew?.driver?.root ?? null, (s) => { if (crew?.driver) crew.driver.talking = s; });
    const offers = this.goals.map((goal) => ({ goal, gap: Math.hypot(goal.x - d.v.x, goal.z - d.v.z), node: graph.nearest(goal.x, goal.z, (n) => n.edges.some((e) => this.d.traffic.usable(e))) })).filter((q) => q.gap > 60 && q.node >= 0).sort((a, b) => a.gap - b.gap).slice(0, 9)
      .map((q) => ({ ...q, ...this.far(d.to, q.node) })).filter((q) => q.route.length > 1).sort((a, b) => a.far - b.far).slice(0, 5);
    hud.say('Mang Maman, kusir delman', 'Badé numpak délman, A?', sound.speech.text('maman', 'kusir.ajak'), [
      ...offers.map((q) => { const price = 5000 + Math.round((q.far * 9) / 1000) * 1000; return { text: `${q.goal.name} ${rupiah(price)}`, run: () => { if (!this.g.pay(price)) { d.hold = d === this.parked; return; } this.go(d, q.goal, q.node, q.route, price, q.far); } }; }),
      { text: 'Tidak jadi', run: () => { d.hold = d === this.parked; } },
    ]);
  }

  private go(d: Driver, goal: Stop, node: number, route: number[], price: number, far: number): void {
    this.g.ojol.rest();
    const { player, hud } = this.d;
    if (d === this.parked) this.parked = null;
    const bus = d.v.kind === 'angkot';
    d.plan = [...route];
    d.keep = bus;
    d.cruise = bus ? 10.5 : 3.1;
    d.aim = 0;
    this.on = { d, goal, node, price, clock: 0, talk: 9, line: Math.floor(Math.random() * 6), far };
    player.board(d.v);
    if (bus) this.g.harian.mark('numpang');
    player.camYaw = d.v.yaw;
    hud.markers.set('delman', { x: goal.x, z: goal.z, color: GOLD, label: goal.name });
    hud.mission(bus ? 'Naik angkot' : 'Naik delman', `Menuju ${goal.name}. Nikmati pemandangannya.`);
    if (!bus) this.say('kusir.jalan'); else if (far > 4000) setTimeout(() => this.g.indoor.speak('jauh'), 9000);
    setTimeout(() => { if (this.on?.d === d) d.hold = false; }, 1500);
  }

  private say(key: string): void {
    const { sound, hud } = this.d, a = (this.on?.d.rider as { driver?: { root: import('three/webgpu').Object3D; talking: number } } | null)?.driver;
    void sound.speech.say('maman', key, a?.root ?? null, (s) => { if (a) a.talking = s; }).then((s) => { if (s) hud.subtitle('Mang Maman', sound.speech.text('maman', key), s + 0.6); });
  }

  /** Langsung sampai: layar digelapkan dan waktu maju. */
  skip(): void {
    const r = this.on, { atmosphere } = this.d;
    if (!r || r.clock < 1.5) return;
    const veil = document.getElementById('gelap')!;
    veil.classList.add('tampak');
    r.clock = -99;
    setTimeout(() => {
      atmosphere.hour = (atmosphere.hour + (r.d.v.kind === 'angkot' ? r.far / 18000 : r.far / 180)) % 24;
      this.arrive(true);
      setTimeout(() => veil.classList.remove('tampak'), 250);
    }, 850);
  }
  /** Turun di tengah jalan. */
  stop(): void { if (this.on) { this.d.hud.toast('Turun di sini.'); this.arrive(false); } }

  private arrive(there: boolean): void {
    const r = this.on, { player, hud } = this.d;
    if (!r) return;
    this.on = null;
    hud.markers.delete('delman');
    const s = there ? this.d.roadside(r.goal.x, r.goal.z) : this.d.roadside(r.d.v.x, r.d.v.z);
    player.alight(s.x, s.z, s.yaw);
    if (there) this.g.settle();
    r.d.keep = false;
    r.d.plan = [];
    r.d.hold = true;
    if (there) this.saved = performance.now();
    if (r.d.v.kind === 'angkot') this.d.sound.door(); else void this.d.sound.speech.say('maman', 'kusir.sampai', null).then((t) => { if (t) hud.subtitle('Mang Maman', this.d.sound.speech.text('maman', 'kusir.sampai'), t + 0.5); });
    setTimeout(() => { r.d.hold = false; }, 5000);
    this.g.idle();
    this.g.reroute();
  }

  /** Jauh dari kota tanpa kendaraan: beri tahu cara pulang, sekali tiap kunjungan. */
  private hint(dt: number): void {
    const { player, hud } = this.d, p = player.position, out = !isFar(p.x) && Math.hypot(p.x, p.z) > 5200;
    if (!out) { this.stranded = 0; return; }
    if (this.stranded < 0 || player.vehicle || hud.talking || this.g.job) return;
    this.stranded += dt;
    if (this.stranded > 7) { this.stranded = -1; hud.toast('Mau balik ke Garut? Berdiri di pinggir jalan raya, lalu cegat angkot 10 jurusan Terminal Guntur.', 8); }
  }
  private stranded = 0;

  update(dt: number): void {
    const { traffic, player, sound } = this.d;
    if (this.parked && !traffic.drivers.includes(this.parked)) this.parked = null;
    if (this.parked) { const { x, z, yaw } = this.parked.v; Object.assign(this.base, { x, z, yaw }); }
    if (!this.parked && this.spot && !isFar(player.position.x) && (this.saved < 0 || Math.hypot(player.position.x - this.base.x, player.position.z - this.base.z) > 45) && !traffic.drivers.some((q) => Math.hypot(q.v.x - this.base.x, q.v.z - this.base.z) < 9)) { this.park(); this.saved = 0; }
    this.wait(dt);
    const r = this.on;
    if (!r) { this.hint(dt); return; }
    r.clock += dt;
    if (!traffic.drivers.includes(r.d)) { this.arrive(true); return; }
    r.talk -= dt;
    if (r.d.v.kind !== 'angkot' && r.talk < 0 && !sound.speech.speaking) { r.talk = this.script.length > 1 ? 12 : 17; const own = this.script.shift(); this.say(own ?? `kusir.${r.line++ % 6}`); }
    const n = this.d.graph.nodes[r.node], v = r.d.v;
    if (r.clock > 3 && !r.d.plan.length && Math.hypot(n.x - v.x, n.z - v.z) < (r.d.v.kind === 'angkot' ? 16 : 8)) { r.d.hold = true; if (r.d.speed < 0.15) this.arrive(true); } else if (r.d.hold && r.clock > 2) r.d.hold = false;
  }
}
const isFar = (x: number) => x > 6000;
const title = (t: string) => t.charAt(0) + t.slice(1).toLowerCase();
