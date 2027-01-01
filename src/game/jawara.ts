import type { Person } from '../city/crowd.ts';
import { DAERAH, daerahAt, type Daerah, type DaerahId } from './daerah.ts';
import type { Game } from './game.ts';
import type { LifeDeps } from './life.ts';

interface Kubu { id: DaerahId; kubu: string; model: string; nama: string; adu: 'gelut' | 'balap' | 'domba' | 'cukur'; ajak: [string, string]; kalah: [string, string]; ilmu: string; guna: string }
/** Kubu tiap daerah, jagoannya, dan ilmu yang diajarkan sahabat Bapa di sana. Semua namanya rekaan. */
export const KUBU: Kubu[] = [
  { id: 'alun', kubu: 'Barudak Parkir', model: 'parkir', nama: 'Bang Sapri', adu: 'gelut', ajak: ['Parkir di hareup kuring aya tarifna. Gelut heula!', 'Parkir di depanku ada tarifnya. Berantem dulu!'], kalah: ['Ampun! Parkir gratis salawasna, lah!', 'Ampun! Parkir gratis selamanya, deh!'], ilmu: 'Leungeun Dodol', guna: 'Pukulan 25% lebih keras. Otot hasil mengaduk empat jam.' },
  { id: 'kadungora', kubu: 'Barudak Gas', model: 'jek', nama: 'Bang Jek', adu: 'balap', ajak: ['Motor kolot kitu bisa lumpat? Balap, yu!', 'Motor tua begitu bisa lari? Balap, yuk!'], kalah: ['Gustii, éléh ku motor saumur Bapa urang!', 'Ya ampun, kalah sama motor seumur Bapakku!'], ilmu: 'Gas Méntog', guna: 'Turbo motor terisi dua kali lebih cepat.' },
  { id: 'leles', kubu: 'Jawara Adu Tanduk', model: 'dadang', nama: 'Kang Barna', adu: 'domba', ajak: ['Si Jalu mah domba kontés geulis. Lawan Si Baron!', 'Si Jalu itu domba kontes cantik. Lawan Si Baron!'], kalah: ['Si Baron embung dahar. Éra cenah.', 'Si Baron tidak mau makan. Malu katanya.'], ilmu: 'Seruduk Domba', guna: 'Tekan G saat tenaga jero penuh: serudukan yang merobohkan semua di depan.' },
  { id: 'tarogong', kubu: 'Paguyuban Gunting', model: 'pns', nama: 'Kang Gugun', adu: 'cukur', ajak: ['Nu bisa nyukur di dieu ngan kuring. Buktikeun!', 'Yang bisa mencukur di sini cuma aku. Buktikan!'], kalah: ['Rapih pisan... Tiasa pangnyukurkeun kuring ogé?', 'Rapi sekali... Bisa cukurkan aku juga?'], ilmu: 'Selup', guna: 'Spasi saat berantem: menghindar ke samping, selincah gunting Asgar.' },
  { id: 'sukaregang', kubu: 'Penjaga Kulit', model: 'ojol', nama: 'Aa Tatang', adu: 'gelut', ajak: ['Kulit di dieu kandel kabéh, kaasup kulit kuring.', 'Kulit di sini tebal semua, termasuk kulitku.'], kalah: ['Aduh... horéng kulit kuring ngan imitasi.', 'Aduh... ternyata kulitku cuma imitasi.'], ilmu: 'Kulit Badag', guna: 'Pukulan lawan 30% lebih ringan.' },
];
const kubuOf = (id: DaerahId): Kubu => KUBU.find((k) => k.id === id)!;
/** Sikap warga menurut hormat 0-100. */
export const sikap = (n: number): string => (n >= 80 ? 'Jawara di sini' : n >= 50 ? 'Dihormati' : n >= 25 ? 'Mulai dikenal' : 'Orang asing');

/** Hormat tiap daerah, ilmu dari sahabat Bapa, dan jagoan yang harus ditaklukkan. */
export class Jawara {
  private readonly d: LifeDeps;
  private readonly g: Game;
  private readonly spots = new Map<DaerahId, { x: number; z: number; yaw: number }>();
  private who: { id: DaerahId; p: Person } | null = null;
  private here: DaerahId | null = null;
  private stay = 0;
  private duel: DaerahId | null = null;
  private jobs = '';
  constructor(d: LifeDeps, g: Game) { this.d = d; this.g = g; }
  hormat(id: DaerahId): number { return this.g.cerita.count(`hormat.${id}`); }
  /** Ilmu didapat bersama cap: sahabat Bapa di sana yang mengajarkan. */
  bisa(id: DaerahId): boolean { return this.g.buku.has('cap', id); }
  menang(id: DaerahId): boolean { return this.g.buku.has('jagoan', id); }
  get busy(): boolean { return !!this.duel; }
  kubu(id: DaerahId): Kubu { return kubuOf(id); }
  /** Daerah yang akan membela Asep di sidang. */
  get kawan(): Daerah[] { return DAERAH.filter((q) => this.hormat(q.id) >= 50); }

  naik(id: DaerahId, n: number): void {
    const old = this.hormat(id), now = Math.min(Math.max(old + n, 0), 100); if (now === old) return;
    this.g.cerita.set(`hormat.${id}`, now);
    if (sikap(old) !== sikap(now)) this.d.hud.toast(`${DAERAH.find((q) => q.id === id)!.name}: ${sikap(now).toLowerCase()} (hormat ${now})`, 4);
  }
  /** Dipanggil saat cap didapat: kartu ilmu baru. */
  ajar(id: DaerahId): void {
    const k = kubuOf(id); this.naik(id, 30);
    const show = () => { if (this.g.cerita.film.on || this.d.hud.talking || this.g.cerita.playing) { setTimeout(show, 1200); return; } this.d.hud.reward(`Ilmu baru: ${k.ilmu}`, [k.guna, `${k.nama} dari ${k.kubu} sudah dengar namamu`]); };
    setTimeout(show, 7500);
  }
  /** Tempat jagoan menunggu, tidak jauh dari sahabat Bapa di daerah itu. */
  private spot(id: DaerahId): { x: number; z: number; yaw: number } {
    let s = this.spots.get(id); if (s) return s;
    const at = this.g.kriya.at, o = id === 'alun' ? at.kawah : id === 'kadungora' ? this.d.workshop : id === 'leles' ? { ...at.pamidangan } : id === 'tarogong' ? at.cukur : at.jaket;
    if (id === 'leles') { const q = this.g.kriya.ringside; s = { x: q.x + Math.cos(q.yaw) * 2.4, z: q.z - Math.sin(q.yaw) * 2.4, yaw: q.yaw }; }
    else for (const m of [11, 15, 8, 20]) { const q = this.d.roadside(o.x + Math.cos(o.yaw) * m, o.z - Math.sin(o.yaw) * m); if (Math.hypot(q.x - o.x, q.z - o.z) > 5) { s = q; break; } }
    s ??= this.d.roadside(o.x, o.z); this.spots.set(id, s); return s;
  }
  /** Jagoan yang siap ditantang di daerah ini. */
  private open(id: DaerahId): boolean { return this.bisa(id) && !this.menang(id) && !this.g.cerita.malam.on; }

  update(dt: number): void {
    const { player, crowd, hud } = this.d, g = this.g, p = g.at; if (!g.buku.owned || g.cerita.film.on) return;
    // Pekerjaan yang selesai di suatu daerah menambah hormat di sana.
    const m = g.save.misi, jobs = `${m.dodol + m.ojek + m.angkot + g.save.bantu + g.save.kurir.n}`; if (this.jobs && jobs !== this.jobs) this.naik(daerahAt(p.x, p.z).id, 6); this.jobs = jobs;
    const id = daerahAt(p.x, p.z).id;
    this.stay = id === this.here ? this.stay + dt : 0;
    if (id !== this.here && !hud.talking) { const was = this.here; this.here = id; if (was) { const q = DAERAH.find((r) => r.id === id)!, k = kubuOf(id); hud.toast(`${q.name}, wilayah ${k.kubu}. ${sikap(this.hormat(id))}.`, 4); } }
    const s = this.spot(id), gap = Math.hypot(s.x - p.x, s.z - p.z), want = this.open(id) && !g.indoor.room;
    if (want && !g.cerita.playing) hud.markers.set('jagoan', { x: s.x, z: s.z, color: '#ff7a3c', label: `Tantang ${kubuOf(id).nama}` }); else hud.markers.delete('jagoan');
    if (this.who && (!crowd.people.includes(this.who.p) || (this.who.id !== id && !this.duel))) { if (crowd.people.includes(this.who.p)) crowd.drop(this.who.p); this.who = null; }
    if (!this.who && gap < 50 && crowd.ready(kubuOf(id).model) && (want || this.menang(id)) && !player.cine) { this.who = { id, p: crowd.cast(kubuOf(id).model, s.x, s.z, s.yaw, 'jagoan', 'guard') }; }
    else if (this.who && gap > 80 && !this.duel) { crowd.drop(this.who.p); this.who = null; }
  }
  target(x: number, z: number): { text: string; run: () => void } | null {
    const w = this.who; if (!w || this.duel || this.g.cerita.playing || this.g.job || Math.hypot(w.p.x - x, w.p.z - z) > 2.8) return null;
    const k = kubuOf(w.id), { hud } = this.d;
    if (this.menang(w.id)) return { text: `Sapa ${k.nama}`, run: () => hud.say(k.nama, 'Eh, jawara! Aya nu ngaganggu? Béjakeun ka kuring.', 'Eh, jawara! Ada yang mengganggu? Bilang ke aku.', [{ text: 'Aman, Kang', run: () => undefined }]) };
    if (!this.open(w.id)) return null;
    const how = { gelut: 'Berantem satu lawan satu', balap: 'Balap di jalan raya', domba: 'Adu domba', cukur: 'Adu cukur, dua kepala' }[k.adu];
    return { text: `Tantang ${k.nama}`, run: () => hud.say(k.nama, k.ajak[0], `${k.ajak[1]} (${how})`, [{ text: 'Hayu!', run: () => this.mulai(w.id) }, { text: 'Latihan dulu, Kang', run: () => undefined }]) };
  }

  private mulai(id: DaerahId): void {
    const k = kubuOf(id), { hud, crowd } = this.d, g = this.g, p = this.who!.p; this.duel = id;
    const end = (won: boolean) => {
      this.duel = null; if (crowd.people.includes(p)) { p.puppet = null; p.actor.play(won ? 'listen' : 'laugh', false, 0.2); }
      if (!won) { hud.toast(`${k.nama} menang. Latihan lagi, lalu tantang ulang.`, 4); this.naik(id, 3); return; }
      const say = () => hud.say(k.nama, k.kalah[0], k.kalah[1], [{ text: 'Sami-sami, Kang', run: () => { g.buku.mark('jagoan', id); this.naik(id, 35); g.earn(20000, `menaklukkan ${k.kubu}`); g.life.rep(12); hud.reward(`Jawara ${DAERAH.find((q) => q.id === id)!.name}`, [`${k.kubu} sekarang di pihakmu`, `${DAERAH.filter((q) => this.menang(q.id)).length} dari 5 jagoan`]); this.d.sound.music.sting('sukses'); g.persist(); } }]);
      setTimeout(say, 900);
    };
    if (k.adu === 'gelut') {
      const hard = id === 'sukaregang' ? 1.25 : 1; g.fight.hp = 100;
      const f = g.fight.challenge(p, 110 * hard, 7.5 * hard, () => { g.fight.onLose = null; setTimeout(() => { for (const q of [...g.fight.foes]) if (q.p === p) g.fight.release(q); end(true); }, 600); }); f.boss = true; f.name = k.nama;
      g.fight.onLose = () => { g.fight.onLose = null; end(false); };
    } else if (k.adu === 'domba') g.kriya.tanding((won) => end(won), 2);
    else if (k.adu === 'cukur') g.kriya.cukur(g.kriya.clients.filter((q) => q.model !== 'iwan'), (happy) => end(happy >= 2));
    else {
      const q = this.spot(id), z = q.z; g.aksi.begin({ id: 'jagoan', name: 'Adu Gas Kadungora', stops: [[q.x, z], [-300, z + 1500]], prize: 40000, rivals: 1, nerve: 0.95, pace: 20 }, 'Bang Jek');
      if (!g.aksi.racing) { this.duel = null; hud.toast('Jalannya sedang dipakai. Coba sebentar lagi.', 3); return; }
      const wait = setInterval(() => { if (!g.aksi.racing) { clearInterval(wait); end(g.aksi.place === 1); } }, 300);
    }
  }
}
