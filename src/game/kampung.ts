import type { Animal } from '../world/satwa.ts';
import { KANDANG, RUMAH, type Imah } from '../world/imah.ts';
import type { Game } from './game.ts';
import type { LifeDeps } from './life.ts';
import { rupiah, type Save } from './state.ts';

export interface KampungSave { n: number; hari: number; pesta?: boolean; ide: number; langkah: number; jeda: number; jawara?: boolean }
export const awal = (): KampungSave => ({ n: 0, hari: 0, ide: 0, langkah: -1, jeda: 0 });
/** Lima bagian kampung Udin: harga dan kiriman tiap paginya. */
export const BAGIAN: { nama: string; harga: number; kata: [string, string]; uang: number; bahan?: number; rep?: number; hasil: string }[] = [
  { nama: 'Pagar bambu', harga: 75000, kata: ['Pagerna heula, Sép. Sangkan nu rék ngagusur ngetok heula.', 'Pagarnya dulu, Sep. Biar yang mau gusur mengetuk dulu.'], uang: 0, rep: 4, hasil: 'Nama baik bertambah tiap pagi' },
  { nama: 'Cat dan genteng', harga: 150000, kata: ['Catna biru. Sangkan jiga kolam renang, tapi euweuh caina.', 'Catnya biru. Biar kayak kolam renang, tapi nggak ada airnya.'], uang: 0, rep: 4, hasil: 'Silang merahnya hilang selamanya' },
  { nama: 'Warung Dua Sobat', harga: 250000, kata: ['Warung Bapa manéh jeung Juragan, hirup deui di téras urang. Kopi gratis keur nu boga téras.', 'Warung Bapakmu dan Juragan, hidup lagi di terasku. Kopi gratis buat yang punya teras.'], uang: 20000, hasil: `${rupiah(20000)} tiap pagi` },
  { nama: 'Kandang ayam', harga: 120000, kata: ['Tungguan, ieu mah ayam tatangga téa. Ayeuna resmi jadi ayam urang. Panjang caritana.', 'Tunggu, ini ayam tetangga itu. Sekarang resmi jadi ayamku. Panjang ceritanya.'], uang: 5000, bahan: 1, hasil: 'Telur buat masak tiap pagi' },
  { nama: 'Pos ronda', harga: 200000, kata: ['Pos ronda! Tempat ngajaga kampung. Jeung saré beurang.', 'Pos ronda! Tempat menjaga kampung. Dan tidur siang.'], uang: 10000, rep: 6, hasil: 'Warga ronda ikut patungan' },
];
type Kata = [siapa: string, sunda: string, indo: string];
interface Langkah { teks: string; di: string; label: string; tombol: string; orang?: string; kata: Kata[] }
/** Ide bisnis Udin: pendek, ngaco, dan anehnya selalu ada untungnya. */
export const IDE: { judul: string; buka: Kata[]; langkah: Langkah[]; tutup: Kata[]; uang: number; hujan?: boolean }[] = [
  { judul: 'És Kuwut Usum Hujan', hujan: true, uang: 35000,
    buka: [['Udin', 'Sép, urang boga ide! Dagang és pas hujan. Saingan nol!', 'Sep, aku punya ide! Jualan es pas hujan. Saingan nol!'], ['Asep', 'Nu meulina ogé nol, Din.', 'Yang beli juga nol, Din.'], ['Udin', 'Tah, éta tangtanganana.', 'Nah, itu tantangannya.']],
    langkah: [
      { teks: 'Tawarkan es ke Pa Haji di Masjid Agung', di: 'masjid', label: 'Pa Haji', tombol: 'Tawarkan es', orang: 'haji', kata: [['Pa Haji', 'És? Hujan-hujan kieu? Jang... Bapa mah milih ngadoakeun.', 'Es? Hujan-hujan begini? Nak... Bapak pilih mendoakan saja.']] },
      { teks: 'Coba peruntungan di stasiun, Kang Dadang lagi jaga', di: 'stasiun', label: 'Kang Dadang', tombol: 'Tawarkan es', orang: 'dadang', kata: [['Kang Dadang', 'Meuli kabéh! Panumpang tadi tijalikeuh, butuh kompres!', 'Kubeli semua! Penumpang tadi keseleo, butuh kompres!'], ['Asep', '...Ide si Udin jalan. Urang sieun.', '...Idenya si Udin jalan. Aku takut.']] }],
    tutup: [['Udin', 'Tuh, ceuk urang gé! Isukan dagang wedang jahé di kolam renang.', 'Tuh, kan kubilang! Besok jualan wedang jahe di kolam renang.']] },
  { judul: 'Alarm Hayam', uang: 50000,
    buka: [['Udin', 'Sép, jalma-jalma hésé hudang subuh. Urang séwakeun hayam!', 'Sep, orang-orang susah bangun subuh. Kita sewakan ayam!'], ['Asep', 'Hayamna aya tombol snooze-na teu?', 'Ayamnya ada tombol snooze nggak?'], ['Udin', 'Aya. Dibéré jagong.', 'Ada. Dikasih jagung.']],
    langkah: [
      { teks: 'Antar ayam alarm pertama ke petugas Pendopo', di: 'pendopo', label: 'Pemesan pertama', tombol: 'Serahkan ayam', orang: 'pns', kata: [['Pa Pegawai', 'Ieu hayamna? Aya garansina?', 'Ini ayamnya? Ada garansinya?'], ['Asep', 'Mun teu kongkorongok, meunang digoréng.', 'Kalau tidak berkokok, boleh digoreng.']] },
      { teks: 'Ada keluhan pelanggan di Babancong', di: 'babancong', label: 'Keluhan', tombol: 'Dengarkan keluhan', orang: 'imas', kata: [['Bu Imas', 'A! Hayamna kongkorongok jam DUA peuting! Jeung teu eureun-eureun!', 'A! Ayamnya berkokok jam DUA malam! Dan nggak berhenti!'], ['Asep', 'Éta fitur, Bu. Sangkan tiasa tahajud.', 'Itu fitur, Bu. Biar bisa tahajud.'], ['Bu Imas', '...Heueuh ogé, nya. Perpanjang saminggu.', '...Iya juga, ya. Perpanjang seminggu.']] }],
    tutup: [['Udin', 'Bénten lima! Kecuali ti hayamna, béré hiji.', 'Bintang lima! Kecuali dari ayamnya, kasih satu.']] },
  { judul: 'Wisata Tilas Gusuran', uang: 90000,
    buka: [['Udin', 'Ékskavator nganggur di buruan. Urang jieun tempat wisata! Tikétna dua puluh rébu.', 'Ekskavator nganggur di halaman. Kita jadikan tempat wisata! Tiketnya dua puluh ribu.'], ['Asep', 'Aya naon waé wahanana?', 'Wahananya apa saja?'], ['Udin', 'Ningali jemuran urang.', 'Lihat jemuranku.']],
    langkah: [
      { teks: 'Minta Wulan mempromosikannya di Alun-alun', di: 'alun', label: 'Wulan', tombol: 'Minta promosi', orang: 'wulan', kata: [['Wulan', 'Spot foto jemuran di ékskavator? A... ieu mah bakal viral.', 'Spot foto jemuran di ekskavator? A... ini bakal viral.']] },
      { teks: 'Ada tamu penting di Babancong, katanya mau beli tiket', di: 'babancong', label: 'Tamu penting', tombol: 'Sambut tamunya', orang: 'iwan', kata: [['Juragan Iwan', 'Hiji tikét. Kuring hayang ningali... ékskavator kuring sorangan.', 'Satu tiket. Aku mau lihat... ekskavatorku sendiri.'], ['Asep', 'Dua puluh rébu, Juragan.', 'Dua puluh ribu, Juragan.'], ['Juragan Iwan', 'Aya diskon keur nu boga?', 'Ada diskon buat yang punya?'], ['Asep', 'Aya. Jadi dua puluh lima.', 'Ada. Jadi dua puluh lima.']] }],
    tutup: [['Udin', 'Sép, urang jenius.', 'Sep, aku jenius.'], ['Asep', 'Hanjakalna, enya.', 'Sayangnya, iya.']] },
];
const OBROLAN: Kata[] = [
  ['Udin', 'Sép, mun kamar mandi manéh kosong, béjaan nya. Kloset urang keur cuti.', 'Sep, kalau kamar mandimu kosong, kabari ya. Klosetku lagi cuti.'],
  ['Udin', 'Urang teu sieun digusur. Nu sieun téh dengkul urang.', 'Aku nggak takut digusur. Yang takut itu lututku.'],
  ['Udin', 'Peuting tadi urang ngimpi imah urang jadi kolam renang. Resep ogé sih. Tong béja-béja.', 'Semalam aku mimpi rumahku jadi kolam renang. Enak juga sih. Jangan bilang-bilang.'],
  ['Udin', 'Kulkasna di luar, tapi tetep tiis. Garut téa.', 'Kulkasnya di luar, tapi tetap dingin. Garut, gitu.'],
  ['Udin', 'Martabak téh aya dua rupa, Sép: nu amis, jeung nu can datang-datang.', 'Martabak itu ada dua jenis, Sep: yang manis, dan yang nggak datang-datang.'],
];

/** Kehidupan di rumah Udin: mengobrol selama cerita, lalu membangun kampung dan ide bisnisnya sesudah tamat. */
export class Kampung {
  private readonly d: LifeDeps;
  private readonly g: Game;
  readonly imah: Imah;
  private hayam: Animal[] = [];
  private urut = Math.floor(Math.random() * OBROLAN.length);
  constructor(d: LifeDeps, g: Game, imah: Imah) { this.d = d; this.g = g; this.imah = imah; g.cerita.sesudah = () => this.tujuan(); this.segar(); }
  private get s(): KampungSave { return (this.g.save.kampung ??= awal()); }
  get selesai(): boolean { return this.s.n >= BAGIAN.length; }
  private get ide() { return this.s.langkah >= 0 ? IDE[this.s.ide % IDE.length] : null; }
  private tempat(id: string): { x: number; z: number } { const p = this.d.map.places.find((q) => q.id === id)!; return id === 'babancong' ? { x: 54.6, z: 79 } : this.d.roadside(p.x, p.z); }
  private get udin(): { x: number; z: number; yaw: number } { return this.imah.titik(RUMAH.x + 0.3, 7); }
  /** Jawara: semua daerah menaruh hormat, semua balapan dijuarai, dan Si Jalu tamat tingkat lima. */
  get jawara(): [string, number, number][] { return [['Daerah yang menaruh hormat', this.g.jawara.kawan.length, 5], ['Balapan dijuarai', this.g.aksi.level('balap'), 5], ['Tingkat adu domba', this.g.aksi.level('domba'), 5]]; }

  /** Satu kalimat untuk kartu misi sesudah tamat. */
  tujuan(): string {
    const q = this.ide; if (q) return `${q.judul}: ${q.langkah[this.s.langkah]?.teks ?? 'Balik ke Udin'}`;
    const b = BAGIAN[this.s.n]; if (b) return `Kampung Udin ${this.s.n}/5. Temui Udin untuk membangun ${b.nama.toLowerCase()}, ${rupiah(b.harga)}`;
    return this.s.jawara ? 'Kampung jadi, gelar didapat. Garut punyamu.' : `Kampung Udin selesai. Kejar gelar Jawara Garut: ${this.jawara.map(([, n, m]) => `${n}/${m}`).join(', ')}`;
  }
  /** Bentuk rumah mengikuti simpanan; dipanggil tiap ada yang berubah. */
  segar(): void {
    const c = this.g.cerita; this.imah.set({ m: c.s.m, tamat: c.over, bangun: c.over ? this.s.n : 0 });
    const w = this.g.satwa; if (w && c.over && this.s.n > 3 && !this.hayam.length) { const q = (x: number, z: number, k: 'betina' | 'jago') => { const p = this.imah.titik(KANDANG.x + x, KANDANG.z + z); return w.make(k, p.x, p.z, p.yaw + x * 2); }; this.hayam = [q(-0.6, 0.3, 'betina'), q(0.5, 0.45, 'betina'), q(0.1, 1.5, 'jago')]; w.guests.push(...this.hayam); }
  }

  private bicara(k: Kata[], lalu: () => void): void { const [a, ...b] = k; if (!a) { lalu(); return; } this.d.hud.say(a[0], a[1], a[2], [{ text: b.length ? 'Lanjut' : 'Mangga', run: () => this.bicara(b, lalu) }]); }
  target(x: number, z: number): { text: string; run: () => void } | null {
    const c = this.g.cerita, q = this.ide, l = q?.langkah[this.s.langkah];
    if (c.playing || this.g.job || this.g.fight.active) return null;
    if (c.over && q && l) { const p = this.tempat(l.di); if (Math.hypot(p.x - x, p.z - z) < 3.6) return { text: l.tombol, run: () => this.bicara(l.kata, () => this.maju()) }; }
    const u = this.udin; if ((c.over || (c.s.m > 1 && c.s.m < 9)) && Math.hypot(u.x - x, u.z - z) < 2.8) return { text: c.over ? 'Bicara dengan Udin' : 'Ngobrol dengan Udin', run: () => (c.over ? this.menu() : this.bicara([OBROLAN[this.urut++ % OBROLAN.length]], () => undefined)) };
    return null;
  }
  private menu(): void {
    const { hud } = this.d, s = this.s, q = this.ide, b = BAGIAN[s.n];
    if (q && !q.langkah[s.langkah]) { this.bicara(q.tutup, () => { this.g.earn(q.uang, `ide Udin: ${q.judul}`); this.g.life.rep(10); this.d.sound.cash(); s.langkah = -1; s.ide++; s.jeda = this.g.save.hari + 1; this.ubah(); }); return; }
    const pilih: { text: string; run: () => void }[] = [];
    if (b) pilih.push({ text: `${b.nama}, ${rupiah(b.harga)}`, run: () => { if (this.g.pay(b.harga)) this.bangun(); } });
    if (!q) pilih.push({ text: 'Ada ide bisnis, Din?', run: () => this.mulai() });
    pilih.push({ text: 'Ngobrol', run: () => this.bicara([OBROLAN[this.urut++ % OBROLAN.length]], () => undefined) }, { text: 'Nanti lagi', run: () => undefined });
    hud.say('Udin', b ? b.kata[0] : 'Kampung urang, Sép. Hésé percaya baheula rék jadi kolam.', `${b ? `${b.kata[1]} (${b.hasil})` : 'Kampung kita, Sep. Susah percaya dulu mau jadi kolam.'}`, pilih);
  }
  private mulai(): void {
    const s = this.s, q = IDE[s.ide % IDE.length]; if (this.g.save.hari < s.jeda) { this.bicara([['Udin', 'Ide mah kudu direndem heula, Sép. Isukan deui.', 'Ide itu harus direndam dulu, Sep. Besok lagi.']], () => undefined); return; }
    this.bicara(q.buka, () => { s.langkah = 0; if (q.hujan) { this.d.atmosphere.raining = true; this.d.atmosphere.weather = 260; } this.d.hud.chapter('Ide bisnis Udin', q.judul, q.langkah[0].teks); this.ubah(); });
  }
  private maju(): void { this.s.langkah++; this.d.sound.done(); this.ubah(); }
  private bangun(): void {
    const s = this.s, b = BAGIAN[s.n], { hud, sound } = this.d, v = document.getElementById('gelap')!; v.classList.add('tampak'); sound.thump();
    setTimeout(() => { s.n++; this.segar(); this.d.atmosphere.hour = (this.d.atmosphere.hour + 2) % 24; v.classList.remove('tampak'); sound.done(); sound.music.sting('sukses'); hud.reward(b.nama, ['Kampung Udin ' + s.n + '/5', b.hasil]); this.g.life.rep(15); this.ubah(); if (this.selesai && !s.pesta) setTimeout(() => this.pesta(), 6500); }, 700);
  }
  /** Kampungnya jadi: malam itu juga hajatan di halaman. */
  private pesta(): void {
    const { hud, atmosphere, sound } = this.d, c = this.g.cerita; if (hud.talking || this.g.job || this.d.player.vehicle || this.d.player.cine || this.g.indoor.room) { setTimeout(() => this.pesta(), 3000); return; }
    const v = document.getElementById('gelap')!; v.classList.add('tampak');
    setTimeout(() => {
      this.s.pesta = true; atmosphere.hour = 19.2; atmosphere.raining = false; atmosphere.rain = 0; atmosphere.weather = 400;
      const bongkar = this.d.party(this.imah.titik(-24, 6)), siapa = ['emak', 'euis', 'ujang', 'kuli', 'jajang', 'pardi', 'haji', 'maman', 'dedi', 'yayan', ...(c.count('akhir') === 3 ? [] : ['iwan'])];
      siapa.forEach((m, i) => { const a = -1.35 + (i / (siapa.length - 1)) * 2.7, p = this.imah.titik(-24 + Math.sin(a) * 3.5, 9.3 - Math.cos(a) * 2.7); c.extra(m, { ...p, yaw: p.yaw - a }, i % 3 ? 'tepuk' : 'sorak'); });
      const p = this.imah.titik(-24, 9.6); this.d.player.place(p.x, p.z, p.yaw + Math.PI); this.d.player.camYaw = p.yaw + Math.PI; this.g.settle(); v.classList.remove('tampak'); sound.music.sting('sukses'); hud.chapter('Kampung Udin', 'Hajat Kampung', 'Semua yang pernah kamu tolong datang.');
      setTimeout(() => this.bicara([['Udin', 'Sép. Baheula urang ngan boga imah. Ayeuna urang boga kampung.', 'Sep. Dulu aku cuma punya rumah. Sekarang aku punya kampung.'], ['Emak', 'Jeung martabak! Ti Juragan. Genep dus!', 'Dan martabak! Dari Juragan. Enam dus!'], ['Udin', '...Urang nangis lain lantaran kampungna.', '...Aku nangis bukan karena kampungnya.']], () => {
        this.g.earn(500000, 'hajat kampung'); this.g.life.rep(80); this.ubah(); setTimeout(() => { bongkar(); siapa.forEach((m) => c.usir(m)); }, 45000);
        setTimeout(() => c.onMessage?.('udin', 'Sép, aya surat jang manéh. Ti Bandung, teu aya ngaran nu ngirimna. Di jerona poto urang duaan keur budak... jeung saurang deui. Saha ieu, Sép?'), 30000);
      }), 5200);
    }, 700);
  }
  private ubah(): void { this.segar(); this.g.cerita.refresh(); this.tanda(); this.g.persist(); }
  /** Penanda tujuan sesudah tamat. */
  tanda(): void {
    const { markers } = this.d.hud, c = this.g.cerita; if (!c.over) { markers.delete('kampung'); return; }
    const q = this.ide, l = q?.langkah[this.s.langkah], p = l ? this.tempat(l.di) : this.udin; if (l?.orang) c.extra(l.orang, { ...this.d.roadside(p.x, p.z), x: p.x, z: p.z }, null);
    if (!l && this.selesai && !q) markers.delete('kampung'); else markers.set('kampung', { x: p.x, z: p.z, color: '#ffcf4a', label: l ? l.label : 'Udin' });
  }
  private cek = 0;
  update(dt: number): void {
    for (const a of this.hayam) this.g.satwa!.rest(a, dt, a.kind === 'jago' ? 'diam' : 'makan');
    if ((this.cek -= dt) > 0) return; this.cek = 1;
    const c = this.g.cerita, s = this.s, h = this.g.save.hari; this.segar();
    if (!c.playing && (c.over || (c.s.m > 1 && c.s.m < 9))) c.extra('udin', this.udin, 'look');
    if (!c.over) return;
    if (!this.d.hud.markers.has('kampung')) this.tanda();
    if (!s.hari) s.hari = h;
    if (h > s.hari) { s.hari = h; const b = BAGIAN.slice(0, s.n), u = b.reduce((q, r) => q + r.uang, 0), e = b.reduce((q, r) => q + (r.bahan ?? 0), 0); b.forEach((q) => q.rep && this.g.life.rep(q.rep)); if (u) { this.g.earn(u, 'kiriman kampung'); this.g.save.bahan += e; this.d.hud.toast(`Kiriman kampung: ${rupiah(u)}${e ? ' dan telur' : ''}`, 4); } }
    if (!s.jawara && this.jawara.every(([, n, m]) => n >= m)) { s.jawara = true; this.g.earn(500000, 'gelar Jawara Garut'); this.g.life.rep(150); this.d.hud.reward('Jawara Garut', ['Semua daerah menaruh hormat', `+${rupiah(500000)}`]); this.d.sound.music.sting('sukses'); this.ubah(); }
  }
}
export type { Save };
