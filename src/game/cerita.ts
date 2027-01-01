import type { Vector3 } from 'three/webgpu';
import { PEOPLE, type Person } from '../city/crowd.ts';
import type { ClipName } from '../actor/actor.ts';
import type { Driver } from '../city/traffic.ts';
import { spokenOf, textOf } from '../core/voice.ts';
import { byId } from '../ui/hud.ts';
import { url } from '../core/assets.ts';
import type { Game } from './game.ts';
import { Film } from './film.ts';
import { Malam } from './malam.ts';
import type { LifeDeps } from './life.ts';
import { direction, pick } from './lines.ts';
import { DAERAH, kunci } from './daerah.ts';
import { rupiah } from './state.ts';

export const GOLD = '#ffcf4a';
/** Gadai surat rumah Udin ke Juragan Iwan. */
export const DEBT = 750000;
type Spot = { x: number; z: number; label: string };
interface Step {
  text: (c: Cerita) => string;
  /** Penanda di peta dan di dunia. */
  spot?: (c: Cerita) => Spot | null;
  /** Tombol aksi saat pemain di dekat penanda. */
  act?: { text: string; reach?: number; run: (c: Cerita) => void };
  enter?: (c: Cerita) => void;
  /** Langkah selesai sendiri kalau ini benar. */
  done?: (c: Cerita) => boolean;
  tick?: (c: Cerita, dt: number) => void;
}
export interface Mission {
  title: string; goal: string; steps: Step[]; money: number; rep: number; gift?: string; onDone?: (c: Cerita) => void;
  /**
   * Langkah yang membuka filmnya (bawaan 0). Film diputar saat pemain sudah sampai dan menekan tombolnya, lalu langsung
   * bersambung ke dialog di tempat yang sama. Jangan pernah memutar film di tempat yang belum didatangi pemain.
   */
  film?: number;
  /** Telepon yang masuk sebelum misi ini dimulai: alasan pemain harus pergi ke sana. */
  telepon?: (c: Cerita) => [string, string][];
  /** Misi ini mulai keesokan paginya. */
  pagi?: boolean;
}
interface Extra { model: string; x: number; z: number; yaw: number; pose: ClipName | null; p: Person | null; own: boolean }

const at = (label: string, get: (c: Cerita) => { x: number; z: number }) => (c: Cerita): Spot => ({ ...get(c), label });
const EUIS = at('Teh Euis', (c) => c.d.spots.dodol), UJANG = at('Bengkel Mang Ujang', (c) => c.d.workshop), STAGE = at('Babancong', () => ({ x: 54.6, z: 77.4 }));
const say = (model: string, key: string): [string, string] => [model, key];

/** Lima sahabat Bapa: tiap orang memegang satu kuitansi cicilan. `clue` = petunjuk untuk sidang. */
export const FRIENDS: { model: string; name: string; craft: string; clue: string; lie: string; /** Tulisan Bapa di balik kuitansinya. */ back: string }[] = [
  { model: 'euis', name: 'Teh Euis', craft: 'Dodol', clue: 'Dibayar di lapak dodol, bulan Puasa. Juragan mengambil dodol sekantong dan belum membayarnya.', lie: 'k.euis', back: 'Wan, modal manéh geus dibalikeun...' },
  { model: 'ujang', name: 'Mang Ujang', craft: 'Bengkel motor', clue: 'Dibayar di bengkel, waktu mobil Juragan mogok dan harus didorong.', lie: 'k.ujang', back: '...tapi warung di téras mah duaan nu ngadegkeun.' },
  { model: 'kuli', name: 'Mang Odang', craft: 'Domba Garut', clue: 'Dibayar di pamidangan, dari hasil menjual domba Bapa.', lie: 'k.kuli', back: 'Korsi di pojok teu dibéré ka sasaha...' },
  { model: 'jajang', name: 'Kang Jajang', craft: 'Cukur Asgar', clue: 'Ditandatangani sambil dicukur, di depan semua yang mengantre. Ada bekas busanya.', lie: 'k.jajang', back: '...éta mah korsi manéh.' },
  { model: 'pardi', name: 'Pa Pardi', craft: 'Jaket kulit Sukaregang', clue: 'Cicilan kelima, lunas. Uangnya langsung dibelikan jaket kulit, yang sekarang tergantung di mobil Juragan.', lie: 'k.pardi', back: 'Geura balik, sobat.' },
];
/** Arti tulisan itu, dibaca berurutan. */
const LETTER = ['Wan, modalmu sudah kukembalikan...', '...tapi warung di teras itu kita berdua yang mendirikan.', 'Kursi di pojok tidak kuberikan ke siapa pun...', '...itu kursimu.', 'Pulanglah, sobat.'];
/** Sisa waktu sebelum rumah Udin digusur, menurut jalannya cerita. */
export const LEFT = ['', '7 hari lagi', '6 hari lagi', '5 hari lagi', '4 hari lagi', '4 hari lagi', '3 hari lagi', '2 hari lagi', 'besok', 'besok pagi', 'HARI INI'];
const ACTS = ['Babak 1: Pulang', 'Babak 2: Lima Sahabat Bapa', 'Babak 3: Sahabat Keenam'];
export const actOf = (m: number): string => ACTS[m < 2 ? 0 : m < 8 ? 1 : 2];
/** Di depan rumah Udin, persis di sebelah rumah Asep. */
const depan = (side: number, front: number) => (c: Cerita) => { const q = c.d.spots.kos; return c.near({ x: q.x, z: q.z, yaw: q.yaw ?? 0 }, side, front); };
const UDIN = at('Udin', depan(-12.9, 7));
const ODANG = at('Mang Odang', (c) => c.k.keeper), JAJANG = at('Kang Jajang', (c) => c.k.barber), PARDI = at('Pa Pardi', (c) => c.k.at.jaket);

export const MISSIONS: Mission[] = [
  {
    title: 'Balik ka Lembur', goal: 'Udin, sobat Asep dari kecil, kirim pesan: rumahnya mau digusur. Asep pulang setelah lima tahun merantau. Naik delman ke alun-alun, Udin menunggu di sana.', money: 25000, rep: 10,
    steps: [
      { text: () => 'Temui Mang Maman, kusir delman di depan stasiun', spot: at('Mang Maman', (c) => c.cartAt()), enter: (c) => c.waitCart(), act: { text: 'Bicara dengan Mang Maman', reach: 4.2, run: (c) => c.chat([say('maman', 'm0'), say('maman', 'm0.kuda')], () => c.next()) } },
      { text: () => 'Naik delman ke alun-alun sambil mendengar kabar kota', enter: (c) => c.rideCart(), done: (c) => !c.g.ride.on, spot: at('Alun-alun', (c) => c.d.spots.dodol) },
      { text: () => 'Temui Udin di dekat lapak dodol Teh Euis', spot: (c) => ({ ...c.near(c.d.spots.dodol, 1.5, 2.1), label: 'Udin' }), enter: (c) => c.extra('udin', c.near(c.d.spots.dodol, 1.5, 2.1), 'wave'), act: { text: 'Sapa Udin', run: (c) => c.chat([say('udin', 'm0'), say('asep', 'm0.martabak'), say('udin', 'm0.1'), say('euis', 'm0'), say('euis', 'm0.1'), say('udin', 'm0.2')], () => c.next()) } },
    ],
  },
  {
    title: 'Imah Udin', goal: 'Tujuh hari lagi Juragan Iwan meratakan rumah Udin jadi kolam renang. Baca suratnya, lalu tanya Pa Haji: benarkah tanahnya dulu dibayar Bapa?', money: 50000, rep: 15, gift: 'Buku Bapa',
    steps: [
      { text: () => 'Pulang, lihat rumah Udin di sebelah, dan baca surat Juragan Iwan', spot: at('Emak', (c) => c.d.spots.kos), enter: (c) => { const q = c.d.spots.kos, y = q.yaw ?? 0; c.extra('emak', { x: q.x + Math.cos(y) * 0.9 + Math.sin(y) * 0.5, z: q.z - Math.sin(y) * 0.9 + Math.cos(y) * 0.5, yaw: y }); c.extra('udin', depan(2.4, 1.3)(c)); }, act: { text: 'Peluk Emak', run: (c) => c.chat([say('emak', 'm1.sono'), say('asep', 'surat'), say('udin', 'm1')], () => { c.d.sound.ring(); c.pause(1.6, () => c.chat([say('iwan', 'm1.halo'), say('asep', 'm1.saha'), say('iwan', 'm1.kesel'), say('iwan', 'm1'), say('asep', 'm1.jawab'), say('emak', 'm1.haji'), say('udin', 'm1.nuhun')], () => c.next())); }) } },
      { text: () => 'Tanya Pa Haji di depan Masjid Agung: benarkah Bapa yang membayar tanah itu?', spot: at('Pa Haji', (c) => c.place('masjid')), enter: (c) => c.extra('haji', c.place('masjid')), act: { text: 'Bicara dengan Pa Haji', run: (c) => c.chat([say('asep', 'm1.leres'), say('haji', 'm1'), say('haji', 'm1.1'), say('asep', 'm1.tanya'), say('haji', 'm1.2'), say('haji', 'm1.3')], () => c.next()) } },
    ],
  },
  {
    title: 'Ngaduk Dodol', goal: 'Kuitansi pertama ternyata ada di Teh Euis. Tunjukkan Buku Bapa, gantikan ia mengaduk dodol, lalu antar pesanannya selagi ia mencari kuitansinya.', money: 40000, rep: 20, gift: 'Kuitansi 1 dari 5',
    steps: [
      { text: () => 'Kembali ke Teh Euis dan tunjukkan Buku Bapa', spot: EUIS, act: { text: 'Bicara dengan Teh Euis', run: (c) => c.chat([say('euis', 'm2'), say('asep', 'm2.naha'), say('euis', 'm2.pesen'), say('asep', 'm2.siap'), say('euis', 'm2.ulah')], () => c.next()) } },
      { text: () => 'Aduk dodol di kawah: putar terus, jaga api, masukkan bahan saat diminta', spot: at('Kawah dodol', (c) => c.k.at.kawah), act: { text: 'Mulai mengaduk', run: (c) => c.craft((done) => c.k.dodol((stars) => { if (!stars) { c.chat([say('euis', 'm2.gagal')], () => undefined); return; } c.set('bintang', stars); c.chat([say('euis', stars > 1 ? 'm2.ok3' : 'm2.ok1')], done); })) } },
      { text: (c) => (c.g.job?.kind === 'dodol' ? 'Antar tiga kresek dodol. Tanya warga kalau tidak tahu arahnya' : 'Ambil tiga pesanan dari Teh Euis, lalu antarkan'), spot: (c) => (c.g.job ? null : EUIS(c)), enter: (c) => c.mark('n', c.g.save.misi.dodol), act: { text: 'Ambil pesanan dodol', run: (c) => c.g.dodolStand() }, done: (c) => c.g.save.misi.dodol > c.count('n') },
      { text: () => 'Pesanan beres. Kembali ke Teh Euis untuk kuitansinya', spot: EUIS, act: { text: 'Bicara dengan Teh Euis', run: (c) => c.chat([say('euis', 'm2.kuitansi'), say('euis', 'm2.tanda')], () => c.receipt(1, [say('asep', 'm2.wan'), say('euis', 'm2.tuluy')])) } },
    ],
  },
  {
    title: 'Motor Bapa', goal: 'Kuitansi kedua dipegang Mang Ujang di Kadungora, ujung utara Garut, bersama motor tua Bapa. Naik angkot ke sana, lalu buktikan motornya masih kuat menarik penumpang.', money: 50000, rep: 20, gift: 'Kuitansi 2 dari 5, motor Bapa',
    onDone: (c) => { c.g.save.motor.mesin = Math.max(c.g.save.motor.mesin, 1); c.g.life.tune(); },
    steps: [
      { text: () => 'Pergi ke bengkel Mang Ujang di Kadungora. Jauh, jadi naik angkot 10', spot: UJANG, act: { text: 'Bicara dengan Mang Ujang', run: (c) => c.chat([say('ujang', 'm2'), say('ujang', 'm3.rem')], () => { if (!c.g.ojekOn) c.g.toggleOjek(); c.next(); }) } },
      { text: (c) => (c.d.player.vehicle?.kind === 'motor' ? 'Tunggu pesanan, jemput, lalu antar satu penumpang' : 'Naik motormu (F), lalu tunggu pesanan ojek'), enter: (c) => c.mark('n', c.g.save.misi.ojek), done: (c) => c.g.save.misi.ojek > c.count('n'), spot: (c) => (c.g.job || c.d.player.vehicle ? null : { x: c.d.motor.x, z: c.d.motor.z, label: 'Motor Bapa' }), tick: (c) => { if (!c.g.ojekOn && !c.g.job) c.g.toggleOjek(); } },
      { text: () => 'Kembali ke bengkel Mang Ujang', spot: UJANG, act: { text: 'Lapor ke Mang Ujang', run: (c) => c.chat([say('ujang', 'm2.ok'), say('ujang', 'm3.kuitansi')], () => c.receipt(2, [say('ujang', 'm3.tuluy')])) } },
    ],
  },
  {
    title: 'Si Jalu Leupas', goal: 'Kuitansi ketiga ada di Mang Odang, peternak domba di Leles. Tapi urusan domba selalu didahulukan.', money: 80000, rep: 30, gift: 'Kuitansi 3 dari 5',
    steps: [
      { text: () => 'Bawa motor Bapa ke Leles dan temui Mang Odang di kandang domba', spot: ODANG, enter: (c) => c.k.reset(), act: { text: 'Bicara dengan Mang Odang', reach: 4, run: (c) => c.chat([say('kuli', 'm4'), say('kuli', 'm4.1')], () => { c.k.escape(); c.next(); }) } },
      { text: () => 'Dekati Si Jalu pelan-pelan, jangan lari, lalu beri rumput', spot: (c) => ({ ...c.k.ram, label: 'Si Jalu' }), done: (c) => c.k.herd === 'ikut' },
      { text: (c) => (c.k.herd === 'mogok' ? 'Si Jalu mogok. Dekati dan elus dia' : `Tuntun Si Jalu ke kandang (${Math.round(c.k.back)} m lagi)`), spot: (c) => (c.k.herd === 'mogok' ? { ...c.k.ram, label: 'Si Jalu' } : { ...c.k.gate, label: 'Kandang' }), done: (c) => c.k.herd === 'pulang' || c.k.herd === 'kandang' },
      { text: () => 'Bicara dengan Mang Odang', spot: ODANG, enter: (c) => c.extra('iwan', c.near(c.k.keeper, -1.7, 1.3)), act: { text: 'Bicara dengan Mang Odang', reach: 4, run: (c) => c.chat([say('kuli', 'm4.ok'), say('iwan', 'm4'), say('kuli', 'm4.main')], () => c.next()) } },
      { text: () => 'Taruhannya kuitansi ketiga. Kendalikan Si Jalu dan robohkan Si Sultan', spot: at('Pamidangan', (c) => c.k.ringside), act: { text: 'Mulai ketangkasan', reach: 3.6, run: (c) => c.craft((done) => c.k.tanding((won) => { if (won) c.chat([say('kuli', 'm4.menang'), say('iwan', 'm4.kalah')], done); else c.chat([say('kuli', 'm4.kalah')], () => undefined); })) } },
      { text: () => 'Ambil kuitansi dari Mang Odang', spot: ODANG, act: { text: 'Bicara dengan Mang Odang', reach: 4, run: (c) => c.chat([say('kuli', 'm4.kuitansi'), say('kuli', 'm4.gigit')], () => c.receipt(3, [say('kuli', 'm4.tuluy')])) } },
    ],
  },
  {
    title: 'Preman Pasar', goal: 'Dua suruhan Juragan Iwan mengancam Teh Euis dan akan balik sore ini. Belajar penca dulu dari Emak, lalu tunggu mereka.', money: 100000, rep: 40, film: 1, telepon: () => [say('emak', 'm5.telp'), say('asep', 'm5.telp'), say('emak', 'm5.telp2')],
    steps: [
      { text: (c) => `Sebelum preman itu balik, belajar penca dari Emak di alun-alun (${Math.min(c.g.silat.level, 2)}/2)`, spot: at('Emak', (c) => c.g.silat.at), done: (c) => c.g.silat.level >= 2, act: { text: 'Belajar penca dari Emak', reach: 3.4, run: (c) => c.g.silat.start(c.g.silat.level) } },
      { text: () => 'Mereka datang! Cepat ke lapak Teh Euis', spot: EUIS, enter: (c) => c.thugs(), act: { text: 'Bela Teh Euis', reach: 4, run: (c) => c.chat([say('euis', 'm5'), say('dedi', 'm5')], () => c.standoff()) } },
      { text: () => 'Kalahkan Dedi dan Yayan. J pukul, K tendang, L tangkis', spot: EUIS, enter: (c) => c.brawl(), tick: (c) => { if (c.beaten && !c.flag('damai')) c.back(); }, done: (c) => c.flag('damai') },
      { text: () => 'Bicara dengan Teh Euis', spot: EUIS, act: { text: 'Bicara dengan Teh Euis', run: (c) => c.chat([say('dedi', 'm5.ngaku'), say('euis', 'm5.ok'), say('euis', 'm5.curiga'), say('euis', 'm5.tuluy')], () => c.next()) } },
    ],
  },
  {
    title: 'Cukur Asgar', goal: 'Kuitansi keempat ada di Kang Jajang, tukang cukur Asgar di Tarogong. Tangannya sakit, dan tiga orang sudah mengantre.', money: 60000, rep: 25, gift: 'Kuitansi 4 dari 5',
    steps: [
      { text: () => 'Temui Kang Jajang di lapak cukurnya di Tarogong', spot: JAJANG, act: { text: 'Bicara dengan Kang Jajang', run: (c) => c.chat([say('jajang', 'm6'), say('jajang', 'm6.1'), say('jajang', 'm6.kode')], () => c.next()) } },
      { text: () => 'Cukur tiga pelanggan: pilih alat dan sisi kepala, tahan sampai pas. Butuh 2 yang puas', spot: JAJANG, act: { text: 'Mulai mencukur', run: (c) => c.craft((done) => c.k.cukur(c.k.clients, (happy, pitak) => { if (happy < 2) { c.d.hud.toast(`Baru ${happy} yang puas. Coba sekali lagi.`, 4); return; } if (pitak) c.set('pitak', 1); c.chat([say('iwan', 'm6.beja')], done); })) } },
      { text: () => 'Ambil kuitansi dari Kang Jajang', spot: JAJANG, act: { text: 'Bicara dengan Kang Jajang', run: (c) => c.chat([say('jajang', 'm6.kuitansi')], () => c.receipt(4, [say('jajang', 'm6.tuluy')])) } },
    ],
  },
  {
    title: 'Jakét Sukaregang', goal: 'Kuitansi terakhir ada di Pa Pardi, pembuat jaket kulit di Sukaregang. Tiga jaketnya harus naik kereta sebelum peluit berbunyi.', money: 90000, rep: 30, gift: 'Kuitansi 5 dari 5',
    steps: [
      { text: () => 'Naik motor ke Sukaregang, Jalan Ahmad Yani sebelah timur', spot: PARDI, act: { text: 'Bicara dengan Pa Pardi', reach: 4.5, run: (c) => c.chat([say('pardi', 'm7'), say('pardi', 'm7.kulit')], () => c.craft((done) => c.k.kulit(() => c.chat([say('pardi', 'm7.bener')], done)))) } },
      { text: (c) => `Ngebut ke stasiun sebelum kereta berangkat${c.d.player.vehicle ? '' : '. Motormu ada di dekat lapak'}`, spot: at('Stasiun', (c) => c.place('stasiun')), enter: (c) => c.train(), tick: (c, dt) => c.race(dt), done: (c) => c.flag('naik') },
      { text: () => 'Serahkan jaket ke Kang Dadang di depan stasiun', spot: at('Kang Dadang', (c) => c.place('stasiun')), enter: (c) => c.extra('dadang', c.place('stasiun')), act: { text: 'Serahkan jaket', run: (c) => { c.d.player.carrying = 0; c.chat([say('dadang', 'm7'), say('pardi', 'm7.kuitansi')], () => c.receipt(5, [say('pardi', 'm7.tuluy')])); } } },
    ],
  },
  {
    title: 'Udag Yayan!', goal: 'Lima kuitansi sudah lengkap. Titipkan ke Pa Haji dan dengarkan cerita yang ia janjikan. Tapi kenapa Juragan Iwan selalu tahu kamu ada di mana?', money: 100000, rep: 40, gift: 'Empat kuitansi, dan satu rahasia',
    steps: [
      { text: () => 'Bawa lima kuitansi ke Pa Haji di depan Masjid Agung', spot: at('Pa Haji', (c) => c.place('masjid')), enter: (c) => { c.set('hilang', 0); c.extra('haji', c.place('masjid')); c.extra('yayan', c.near(c.place('masjid'), -2.6, 1.6), 'text'); }, act: { text: 'Titipkan kuitansi', run: (c) => c.chat([say('haji', 'm8'), say('yayan', 'm8')], () => { c.set('hilang', 1); const q = c.near(c.place('masjid'), 2.4, 0.4); if (Math.hypot(c.d.motor.x - q.x, c.d.motor.z - q.z) > 25) c.d.motor.place(q.x, q.z, q.yaw + Math.PI / 2); c.next(); }) } },
      { text: (c) => `Yayan merebut kuitansinya! Naik motor dan tempel terus dari dekat (${Math.round(c.count('tempel') * 100)}%)`, enter: (c) => { c.set('tempel', 0); c.flee(); }, tick: (c, dt) => c.chase(dt), spot: (c) => c.runner(), done: (c) => c.count('tempel') >= 1 },
      { text: () => 'Yayan terpojok. Kalahkan dia', spot: (c) => c.runner(), enter: (c) => c.corner(), tick: (c) => { if (c.beaten && c.flag('tanding') && !c.flag('kapok')) c.corner(); }, done: (c) => c.flag('kapok') },
      { text: () => 'Ada yang membocorkan semua langkahmu. Tebak siapa', spot: (c) => c.runner(), enter: (c) => c.pause(0.6, () => c.accuse()), act: { text: 'Tanya Yayan lagi', reach: 5, run: (c) => c.accuse() } },
      { text: () => 'Datangi Mang Maman di pangkalan delman', spot: at('Mang Maman', (c) => c.d.roadside(c.g.ride.base.x, c.g.ride.base.z)), enter: (c) => { const q = c.d.roadside(c.g.ride.base.x, c.g.ride.base.z); c.extra('maman', q); }, act: { text: 'Tanya baik-baik', run: (c) => c.chat([say('asep', 'm8.tanya'), say('maman', 'm8'), say('asep', 'm8.ngobrol'), say('maman', 'm8.b'), say('asep', 'm8.asep'), say('maman', 'm8.c')], () => c.next()) } },
    ],
  },
  {
    title: 'Peuting di Pamidangan', goal: 'Kuitansi kelima ada di laci mobil Juragan Iwan, dijaga dua satpam dan satu domba galak. Besok pagi rumah Udin digusur. Harus malam ini.', money: 0, rep: 60, gift: 'Kuitansi kelima, dan satu rahasia Udin',
    steps: [
      { text: () => 'Temui Mang Odang di kandang, tunggu gelap', spot: ODANG, enter: (c) => c.malam.stop(), act: { text: 'Tunggu malam bersama Mang Odang', reach: 4, run: (c) => void c.dusk() } },
      { text: () => 'Menyelinap ke mobil Juragan di gelanggang dan buka lacinya. Hindari cahaya senter, jangan lari', spot: (c) => ({ ...c.malam.drawer, label: 'Laci mobil' }), tick: (c) => c.stray(), act: { text: 'Buka laci mobil', reach: 1.5, run: (c) => c.steal() } },
      { text: () => 'KETAHUAN! Lari ke kandang Mang Odang!', spot: ODANG, tick: (c) => c.stray(), done: (c) => Math.hypot(c.d.player.position.x - c.k.keeper.x, c.d.player.position.z - c.k.keeper.z) < 3.4 },
      { text: () => 'Tunjukkan foto itu ke Mang Odang', spot: ODANG, enter: (c) => { c.malam.stop(); c.d.sound.done(); c.d.hud.toast('Lolos! Para penjaga malah mengejar kucing sungguhan.', 4); }, act: { text: 'Tunjukkan foto lama', reach: 4, run: (c) => c.chat([say('asep', 'n.poto'), say('kuli', 'n.poto'), say('asep', 'n.naha'), say('kuli', 'n.genep'), say('asep', 'n.asep')], () => c.next()) } },
      { text: () => 'Surat gadai itu ada cap jempol Udin. Datangi dia di depan rumahnya', spot: UDIN, enter: (c) => { c.extra('udin', depan(-12.9, 7)(c), 'wait'); c.extra('emak', depan(-14.4, 7.3)(c), 'listen'); }, act: { text: 'Tanya Udin soal gadai', reach: 3.6, run: (c) => c.chat([say('asep', 'u.tanya'), say('udin', 'u.1'), say('asep', 'u.din'), say('udin', 'u.2'), say('udin', 'u.3'), say('emak', 'u'), say('asep', 'u.hampura'), say('udin', 'u.4')], () => c.next()) } },
    ],
  },
  {
    title: 'Sidang Babancong', goal: 'Hari gusur. Hadapi Juragan Iwan di depan warga, bongkar kebohongannya, dan cari tahu kenapa ia memusuhi sahabatnya sendiri.', money: 0, rep: 100, gift: 'Rumah Udin selamat, warung Bapa buka lagi', pagi: true,
    steps: [
      { text: () => 'Temui Juragan Iwan di depan Babancong. Baca lagi petunjuknya di HP, aplikasi Misi', spot: STAGE, enter: (c) => c.trial(), act: { text: 'Hadapi Juragan Iwan', reach: 3.4, run: (c) => c.chat([say('iwan', c.flag('pitak') ? 'm9.pitak' : 'm9'), say('asep', 'iwan.1')], () => c.verdict()) } },
      { text: () => 'Kalahkan Juragan Iwan', spot: STAGE, enter: (c) => c.duel(), tick: (c) => { if (c.beaten && !c.flag('beres')) c.back(); }, done: (c) => c.flag('beres') },
      { text: () => 'Kelima kuitansinya jatuh berserakan, terbalik. Pungut', spot: STAGE, act: { text: 'Pungut lima kuitansi', reach: 5, run: (c) => c.letter() } },
      { text: () => 'Tentukan nasib Juragan Iwan', spot: STAGE, enter: (c) => { if (c.flag('bayar')) c.next(); }, act: { text: 'Bicara dengan Juragan Iwan', reach: 5, run: (c) => c.mercy() } },
    ],
    onDone: (c) => { c.g.save.usaha.lv = 2; c.d.openStall(2); },
  },
  {
    title: 'Hajat Imah Udin', goal: 'Rumah Udin selamat. Malam ini syukuran, di alun-alun karena terasnya tidak muat. Undang Udin, para sahabat Bapa, dan Pa Haji.', money: 300000, rep: 120, film: 1, telepon: (c) => [say('emak', c.count('akhir') === 3 ? 'm11.telp3' : 'm11.telp')], gift: 'Kota Garut, bebas dijelajahi',
    steps: [
      { text: (c) => { const l = c.guests.filter(([m]) => !c.flag(`undang.${m}`)).map(([, n]) => n); return l.length ? `Undang mereka, langsung atau lewat telepon di HP: ${l.join(', ')}` : 'Semua sudah diundang'; }, spot: (c) => { const g = c.guests.find(([m]) => !c.flag(`undang.${m}`)); return g ? { ...g[2](c), label: g[1] } : null; }, enter: (c) => { c.extra('haji', c.place('masjid')); if (c.count('akhir') !== 3) c.extra('iwan', { x: 54.6, z: 77.6, yaw: 0 }, 'wait'); }, act: { text: 'Undang ke syukuran', reach: 4, run: (c) => { const g = c.guests.find(([m]) => !c.flag(`undang.${m}`)); if (g) c.invite(g[0]); } }, done: (c) => c.guests.every(([m]) => c.flag(`undang.${m}`)) },
      { text: () => 'Datang ke alun-alun. Acara mulai jam 19.00', spot: at('Syukuran', () => PARTY), act: { text: 'Mulai acara', reach: 5, run: (c) => void c.finale() } },
    ],
  },
];
/** Pesan yang masuk setelah misi ke-i selesai. */
export const MAIL: ([string, string] | null)[] = [
  ['udin', 'Sép, panto geus aman di imah manéh. Kloset aya di kamar manéh. Ulah kaget.'], ['haji', 'Buku Bapa tong dugi ka kosong, Jang. Pencét Buku, lima daérah kedah dicap sadayana.'], ['iwan', 'Cenah ngaduk dodol, Sép? Hahaha. Lima poé deui!'], ['iwan', 'Geus nepi ka Kadungora? Ati-ati remna, Sép. Hahaha. (Kuring nyaho kabéh.)'],
  ['iwan', 'Si Sultan keur nyeri beuteung. NYERI BEUTEUNG. Jeung kuring nyaho manéh rék ka mana isuk.'], ['dedi', 'Punten soal tadi, Sép. Urang geus kapok digawé ka Juragan.'], ['wulan', 'A Asép, abdi ningali Juragan Iwan dicukur ku Aa. Fotona viral!'], ['dedi', 'Sép, ati-ati. Yayan nuturkeun manéh ti tadi.'],
  ['maman', 'Sép, urang geus sumpah moal ngobrol deui. Eh, geus nyaho can? Si Rizki mah...'], ['rizki', 'Bro, cenah tadi peuting aya ucing gedé maké jakét di pamidangan. Viral!'], ['haji', 'Alhamdulillah. Bapamu pasti bangga, Jang.'], ['emak', 'Emak nangis lihat fotonya, Sép. Imah Udin salamet, warung Bapa hirup deui.'],
];
/** Kalimat yang diucapkan lewat telepon, walau orangnya kebetulan ada di dekat sini. */
const TELEPON = new Set(['iwan m1.halo', 'iwan m1.kesel', 'iwan m1', 'emak m5.telp', 'emak m5.telp2', 'emak n', 'emak n.b', 'emak m11.telp', 'emak m11.telp3', 'pardi m7.kuitansi', 'pardi m7.tuluy', 'pardi m7.telat']);
const PARTY = { x: 62, z: 18 };
type Tamu = [string, string, (c: Cerita) => { x: number; z: number }];
export const GUESTS: Tamu[] = [['udin', 'Udin', depan(-12.9, 7)], ['euis', 'Teh Euis', (c) => c.d.spots.dodol], ['ujang', 'Mang Ujang', (c) => c.d.workshop], ['kuli', 'Mang Odang', (c) => c.k.keeper], ['jajang', 'Kang Jajang', (c) => c.k.barber], ['haji', 'Pa Haji', (c) => c.place('masjid')], ['pardi', 'Pa Pardi', (c) => c.k.at.jaket]];
/** Sahabat keenam, diundang juga kalau sudah berdamai. */
const KAGENEP: Tamu = ['iwan', 'Juragan Iwan', () => ({ x: 54.6, z: 77.6 })];

/** Mesin cerita: dua belas misi dalam tiga babak, dari turun kereta sampai rumah Udin selamat. */
export class Cerita {
  readonly d: LifeDeps;
  readonly g: Game;
  private extras: Extra[] = [];
  private cart: Driver | null = null;
  private thief: Driver | null = null;
  private last = { x: 0, z: 0 };
  private busy = false;
  private shown = '';

  constructor(d: LifeDeps, g: Game) { this.d = d; this.g = g; this.malam = new Malam(d, g); this.film = new Film(this); }

  get s() { return this.g.save.cerita; }
  /** Teh Euis baru menitipkan antaran setelah Asep mengaduk dodol bersamanya (misi 3). Sebelum itu lapaknya hanya berjualan. */
  get dodol(): boolean { return this.over || this.s.m > 2 || (this.s.m === 2 && this.s.s >= 2); }
  /** Belum pernah melihat film pembukanya: ceritanya harus dimulai di stasiun, di mana pun pemain terakhir berada. */
  get belum(): boolean { return this.s.m === 0 && this.s.s === 0 && !this.flag('film.0'); }
  get k() { return this.g.kriya; }
  /** Kuitansi yang sudah di tangan, 0-5. */
  get receipts(): number { return FRIENDS.filter((_, i) => this.flag(`k${i + 1}`)).length; }
  get mission(): Mission | null { return MISSIONS[this.s.m] ?? null; }
  get step(): Step | null { return this.mission?.steps[this.s.s] ?? null; }
  /** Teh Euis sedang di tengah cerita: jangan menawari pekerjaan. */
  get repot(): boolean { const t = this.mission?.title, s = this.s.s; return (t === 'Ngaduk Dodol' && s !== 2) || (t === 'Preman Pasar' && s > 0); }
  /** Lawan di cerita tidak bisa disapa seperti warga biasa. */
  musuh(p: Person): boolean { return !this.over && p.role === 'tokoh' && ['dedi', 'yayan', 'iwan', 'satpam'].includes(p.info.model); }
  get guests(): Tamu[] { return this.count('akhir') === 3 ? GUESTS : [...GUESTS, KAGENEP]; }
  get over(): boolean { return this.s.m >= MISSIONS.length; }
  /** Adegan atau dialog sedang berjalan. */
  get playing(): boolean { return this.busy; }
  /** Tidak ada lawan tersisa dan Asep sudah berdiri lagi. */
  get beaten(): boolean { return !this.g.fight.foes.length && !this.g.fight.knocked; }
  flag(k: string): boolean { return !!this.s.f[k]; }
  count(k: string): number { return this.s.f[k] ?? 0; }
  set(k: string, v: number): void { this.s.f[k] = v; }
  mark(k: string, v: number): void { if (this.s.f[k] === undefined || this.s.f[k] < 0) this.s.f[k] = v; }
  place(id: string): { x: number; z: number; yaw: number } { const p = this.d.map.places.find((q) => q.id === id)!; return this.d.roadside(p.x, p.z); }

  // --- Alur
  start(): void {
    // Adegan kejar dan berkelahi tidak bisa dilanjutkan di tengah: ulang dari awal misinya.
    if (['Si Jalu Leupas', 'Preman Pasar', 'Jakét Sukaregang', 'Udag Yayan!', 'Peuting di Pamidangan', 'Sidang Babancong'].includes(this.mission?.title ?? '') && !(this.mission!.title === 'Si Jalu Leupas' && this.s.s > 2) && !(this.mission!.title === 'Peuting di Pamidangan' && this.s.s > 3)) this.s.s = 0;
    this.enterStep(); this.show(); }
  private enterStep(): void { if (!this.flag(`film.${this.s.m}`)) this.film.siapkan(this.s.m); this.step?.enter?.(this); this.shown = ''; }
  next(): void {
    const m = this.mission;
    if (!m) return;
    this.busy = false;
    if (++this.s.s < m.steps.length) { this.d.sound.click(); this.enterStep(); this.show(); this.g.persist(); return; }
    this.complete(m);
  }
  /** Ulangi langkah sebelumnya, mis. setelah kalah atau membatalkan pekerjaan. */
  back(): void { this.busy = false; this.s.s = Math.max(this.s.s - 1, 0); this.set('n', -1); this.enterStep(); this.show(); }

  private complete(m: Mission): void {
    const { hud, sound } = this.d;
    m.onDone?.(this);
    if (m.money) this.g.save.uang += m.money;
    this.g.life.rep(m.rep);
    this.clear();
    this.s.m++; this.s.s = 0; this.s.f.n = -1;
    this.g.save.bab = this.s.m;
    sound.done(); sound.cash();
    sound.music.sting('sukses');
    hud.reward(m.title, [...(m.money ? [`+${rupiah(m.money)}`] : []), `+${m.rep} nama baik`, ...(m.gift ? [m.gift] : [])]);
    this.g.persist();
    const mail = MAIL[this.s.m - 1];
    if (mail) setTimeout(() => this.onMessage?.(...mail), 13000);
    if (!this.over) setTimeout(() => this.bridge(), 5000); else this.show();
    this.busy = !this.over;
  }

  readonly film: Film;
  /** Permainan baru: film kedatangan di stasiun, tempat pemain memang berdiri. */
  opening(): void {
    const m = this.mission; if (!m) return;
    this.busy = true;
    const go = (): void => {
      if (!this.film.free) { this.busy = false; setTimeout(() => { if (this.mission === m) go(); }, 700); return; }
      this.filmed(() => { this.busy = false; this.mull(); });
    };
    go();
  }
  /** Film misi ini, sekali saja, di tempat pemain berada sekarang; lalu `then`. */
  private filmed(then: () => void): void {
    const n = this.s.m, m = this.mission, key = `film.${n}`;
    if (!m || (m.film ?? 0) !== this.s.s || this.flag(key) || !this.film.free) { then(); return; }
    this.busy = true; this.set(key, 1);
    void this.film.play(n, actOf(n), `Misi ${n + 1} dari ${MISSIONS.length}`, m.title, LEFT[n] ? `Digusur ${LEFT[n]}` : m.gift ?? '').catch((e: unknown) => console.warn('Film gagal', e)).then(() => { this.busy = false; then(); });
  }
  /** Isi hati Asep: ke mana sekarang, dan kenapa. */
  private mull(): void { const key = `m${this.s.m}`; this.d.hud.subtitle('Asep', spokenOf('asep', key), 7, textOf('asep', key)); }
  /** Antara dua misi: pagi berikutnya kalau perlu, telepon kalau ada kabar, lalu langkah pertama. Pemain tidak dipindahkan. */
  private bridge(): void {
    const m = this.mission; if (!m) return;
    const { hud, player, atmosphere, sound } = this.d, go = (): void => { this.busy = false; this.enterStep(); this.show(); this.mull(); };
    if (hud.talking || player.cine || this.g.indoor.busy || this.g.laku.on) { setTimeout(() => { if (this.mission === m) this.bridge(); }, 600); return; }
    const call = (): void => { const lines = m.telepon?.(this); if (!lines) { go(); return; } this.busy = true; sound.ring(); setTimeout(() => this.chat(lines, go), 1700); };
    if (!m.pagi) { call(); return; }
    void this.veil(() => { if (atmosphere.hour > 9) this.g.save.hari++; atmosphere.hour = 6.6; atmosphere.raining = false; hud.toast('Besok paginya. Hari gusur.', 5); }).then(call);
  }

  /** Pengingat singkat saat melanjutkan simpanan: sudah sampai mana, dan harus apa. */
  recap(): void {
    const m = this.mission;
    if (!m) return;
    this.d.hud.chapter(`${actOf(this.s.m)}, misi ${this.s.m + 1} dari ${MISSIONS.length}`, m.title, `${this.s.m < 2 ? 'Juragan Iwan mau meratakan rumah Udin jadi kolam renang.' : this.s.m < 8 ? `Tanah rumah Udin dulu dicicil Bapa sampai lunas, lima kali. Kuitansinya dipegang lima sahabatnya, dan kamu sudah punya ${this.receipts}.` : this.s.m < 10 ? this.s.m === 8 ? 'Kelima kuitansinya sudah lengkap, tapi Juragan Iwan selalu selangkah di depanmu.' : 'Kuitansi kelima direbut Yayan dan sekarang ada di laci mobil Juragan Iwan.' : 'Juragan Iwan ternyata sahabat keenam Bapa. Lima kuitansi membuktikan tanahnya lunas, tapi surat rumahnya digadaikan Udin demi Emak.'} Sekarang: ${this.step?.text(this) ?? ''}`);
  }

  /** Tujuan sesudah tamat, diisi kampung.ts. */
  sesudah: () => string = () => 'Kota tetap terbuka.';
  rewardText(m: Mission): string { return `Hadiah: ${[m.money ? rupiah(m.money) : '', `${m.rep} nama baik`, m.gift ?? ''].filter(Boolean).join(', ')}`; }
  headline(): [string, string] { const m = this.mission; return m ? [`${this.s.m + 1}. ${m.title}`, this.step?.text(this) ?? ''] : ['Kampung Udin', this.sesudah()]; }
  /** Segarkan panel misi. */
  show(): void {
    const { hud } = this.d, m = this.mission, spot = this.step?.spot?.(this) ?? null;
    if (spot && !this.busy) hud.markers.set('cerita', { x: spot.x, z: spot.z, color: GOLD, label: spot.label }); else hud.markers.delete('cerita');
    // Dua penanda di titik yang sama bertumpuk dan tak terbaca.
    const stand = this.d.spots.dodol;
    if (hud.markers.has('cerita') && Math.hypot(spot!.x - stand.x, spot!.z - stand.z) < 6) hud.markers.delete('dodol'); else if (!this.dodol) hud.markers.delete('dodol'); else if (!this.g.job) hud.markers.set('dodol', { x: stand.x, z: stand.z, color: '#ffb63d', label: 'Dodol Teh Euis' });
    if (this.g.job || this.g.life.event) return;
    const [title, text] = this.headline(), key = `${title}|${text}`;
    if (key === this.shown) return;
    this.shown = key;
    hud.mission(title, text, m?.steps.length ?? 0, this.s.s, m ? this.rewardText(m) : '', this.s.m > 1 && this.s.m < 11 ? { have: FRIENDS.map((_, i) => this.flag(`k${i + 1}`)), lost: this.flag('hilang') && this.s.m === 8, left: LEFT[this.s.m] ?? '' } : null);
  }
  refresh(): void { this.shown = ''; this.show(); }

  target(x: number, z: number): { text: string; run: () => void } | null {
    const st = this.step, spot = st?.spot?.(this);
    if (!st?.act || !spot || this.busy || this.g.fight.active || Math.hypot(spot.x - x, spot.z - z) > (st.act.reach ?? 3.2)) return null;
    return { text: st.act.text, run: () => this.filmed(() => st.act!.run(this)) };
  }

  update(dt: number): void {
    const { player, crowd } = this.d, p = player.position;
    if (!this.g.indoor.room) for (const e of this.extras) {
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (e.p && !crowd.people.includes(e.p)) { e.p = null; e.own = true; }
      // Kalau tokohnya memang bertugas di situ, pakai dia; tidak perlu kembarannya.
      if (d < 70 && (!e.p || (e.own && !e.p.puppet))) { const same = crowd.people.find((q) => q !== e.p && q.info.model === e.model && q.role && q.role !== 'tokoh' && q.role !== 'ramai' && q.role !== 'duduk' && Math.hypot(q.x - e.x, q.z - e.z) < 6); if (same) { if (e.p) crowd.drop(e.p); e.p = same; e.own = false; } }
      if (!e.p && d < 58 && crowd.ready(e.model)) e.p = crowd.cast(e.model, e.x, e.z, e.yaw, 'tokoh', e.pose);
      else if (e.p && e.own && d > 80 && !e.p.puppet) { crowd.drop(e.p); e.p = null; }
    }
    const st = this.step;
    if (!st || this.busy || this.d.hud.talking) return;
    st.tick?.(this, dt);
    if (this.step === st && st.done?.(this)) { this.next(); return; }
    this.show();
  }

  // --- Dialog
  /** Jeda sebentar; tombol cerita tidak bisa ditekan selama itu. */
  pause(seconds: number, then: () => void): void { this.busy = true; setTimeout(() => { this.busy = false; then(); }, seconds * 1000); }
  person(model: string): Person | null {
    const p = this.d.player.position;
    // Hanya tokohnya sendiri, bukan warga lewat yang kebetulan berwajah sama.
    return this.d.crowd.people.filter((q) => q.info.model === model && q.role && q.role !== 'ramai' && q.role !== 'duduk' && Math.hypot(q.x - p.x, q.z - p.z) < 16).sort((a, b) => Number(b.role === 'tokoh') - Number(a.role === 'tokoh') || Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0] ?? null;
  }
  /** Rangkaian kalimat bergantian; `then` setelah yang terakhir ditutup. */
  chat(lines: [string, string][], then: () => void): void {
    const [head, ...rest] = lines;
    if (!head) { this.busy = false; then(); return; }
    this.busy = true;
    this.line(head[0], head[1], [{ text: rest.length ? 'Lanjut' : 'Mangga', run: () => this.chat(rest, then) }]);
  }
  line(model: string, key: string, choices: { text: string; run: () => void }[]): void {
    const { sound, player } = this.d, p = model === 'asep' || TELEPON.has(`${model} ${key}`) ? null : this.person(model), info = PEOPLE.find((q) => q.model === model);
    this.g.talk(p, model === 'asep' ? 'Asep' : `${info?.name ?? model}${TELEPON.has(`${model} ${key}`) ? ' (telepon)' : ''}`, [spokenOf(model, key), textOf(model, key), key], choices);
    if (!p) void sound.speech.say(model, key, null, (s) => { if (model === 'asep') player.actor.talking = s; });
  }

  /** Jalankan permainan; `done` hanya dipanggil kalau berhasil, selain itu langkahnya tetap dan bisa dicoba lagi. */
  craft(play: (done: () => void) => void): void { play(() => this.next()); }
  /** Kuitansi ke-n diterima: kartu besar berisi petunjuknya, lalu lanjut. */
  receipt(n: number, after: [string, string][] = []): void {
    const f = FRIENDS[n - 1], { hud, sound } = this.d;
    this.set(`k${n}`, 1);
    this.busy = true; sound.done(); hud.receipt(n, f.name, f.clue, f.back, () => { const d = DAERAH.find((q) => q.friend === n - 1)!, go = () => this.chat(after, () => this.next()); if (this.flag(kunci('cap', d.id))) go(); else this.g.buku.stamp(d.id, go); });
  }

  // --- Misi 8: jaket kulit
  private left = 0;
  private long = 1;
  /** Kereta berangkat: waktunya dihitung dari jarak jalannya. */
  train(): void {
    const { graph, motor, player } = this.d, a = this.k.at.jaket, b = this.place('stasiun'), route = graph.route(graph.nearest(a.x, a.z), graph.nearest(b.x, b.z), true);
    let far = 0; for (let i = 1; i < route.length; i++) far += Math.hypot(graph.nodes[route[i]].x - graph.nodes[route[i - 1]].x, graph.nodes[route[i]].z - graph.nodes[route[i - 1]].z);
    this.long = this.left = Math.max(far, 700) / 10.5 + 20 + this.count('telat') * 25;
    this.set('naik', 0); player.carrying = 2;
    if (!player.vehicle && Math.hypot(motor.x - player.position.x, motor.z - player.position.z) > 25) { const q = this.near(a, 2.6, 2.6); motor.place(q.x, q.z, a.yaw + Math.PI / 2); }
  }
  race(dt: number): void {
    const { hud, player } = this.d, p = player.position, b = this.place('stasiun');
    if (!hud.talking) this.left -= dt;
    hud.timer(this.left, this.left / this.long);
    if (Math.hypot(p.x - b.x, p.z - b.z) < 16) { hud.timer(null); this.set('naik', 1); return; }
    if (this.left > 0) return;
    hud.timer(null); player.carrying = 0; this.set('telat', this.count('telat') + 1);
    this.chat([say('pardi', 'm7.telat')], () => { this.s.s = 0; this.enterStep(); this.show(); this.d.hud.toast('Kembali ke Pa Pardi untuk mencoba kereta berikutnya. Waktunya lebih longgar.', 5); });
  }

  // --- Tokoh di jalan
  extra(model: string, q: { x: number; z: number; yaw?: number }, pose: ClipName | null = null): Extra {
    const old = this.extras.find((e) => e.model === model);
    if (old) {
      // Tokoh yang sama dipanggil ke tempat lain: pindahkan, jangan biarkan tertinggal di tempat lama.
      if (Math.hypot(old.x - q.x, old.z - q.z) > 2.5) { if (old.p && old.own) this.d.crowd.drop(old.p); Object.assign(old, { x: q.x, z: q.z, yaw: q.yaw ?? 0, pose, p: null, own: true }); }
      return old;
    }
    const e: Extra = { model, x: q.x, z: q.z, yaw: q.yaw ?? 0, pose, p: null, own: true };
    this.extras.push(e);
    return e;
  }
  /** Tokoh ini selesai bertugas di jalan. */
  usir(model: string): void { const i = this.extras.findIndex((e) => e.model === model); if (i < 0) return; const [e] = this.extras.splice(i, 1); if (e.p && e.own) { e.p.puppet = null; this.d.crowd.drop(e.p); } }
  private clear(): void { for (const e of this.extras) if (e.p) { e.p.puppet = null; if (e.own) this.d.crowd.drop(e.p); } this.extras = []; }

  // --- Misi 1: delman
  cartAt(): { x: number; z: number } { const v = this.cart?.v; return v ? { x: v.x, z: v.z } : this.place('stasiun'); }
  waitCart(): void { if (!this.cart || !this.d.traffic.drivers.includes(this.cart)) this.cart = this.g.ride.summon(this.place('stasiun')); }
  rideCart(): void {
    if (this.cart && this.d.traffic.drivers.includes(this.cart)) this.g.ride.free(this.cart, { name: 'Alun-alun', ...this.d.spots.dodol }, ['m0.1', 'm0.2', 'm0.3']);
    this.cart = null;
  }

  // --- Misi 6: preman
  near(o: { x: number; z: number; yaw?: number }, side: number, front: number) { const y = o.yaw ?? 0; return { x: o.x + Math.cos(y) * side + Math.sin(y) * front, z: o.z - Math.sin(y) * side + Math.cos(y) * front, yaw: y + Math.PI }; }
  thugs(): void { const s = this.d.spots.dodol; this.extra('dedi', this.near(s, 0.6, 2.4), 'omel'); this.extra('yayan', this.near(s, -0.8, 2.7), 'listen'); this.set('damai', 0); }
  standoff(): void {
    const calm = this.g.save.rep >= 60;
    this.busy = true;
    this.g.talk(null, 'Asep', ['Kumaha nya...', 'Bagaimana aku menghadapi mereka, ya?'], [
      { text: calm ? 'Bicara baik-baik' : 'Bicara baik-baik (butuh 60 nama baik)', run: () => {
        if (!calm) { this.d.hud.toast('Mereka belum kenal kamu. "Saha manéh?"'); this.chat([say('yayan', 'm5')], () => this.next()); return; }
        this.chat([say('dedi', 'm5.damai')], () => { this.set('damai', 1); this.s.s++; this.next(); });
      } },
      { text: 'Lawan', run: () => this.chat([say('yayan', 'm5'), say('dedi', 'gelut')], () => this.next()) },
    ]);
  }
  brawl(): void {
    this.d.hud.toast('J atau klik: pukul. K: tendang. L: tangkis.', 5);
    this.fightWith([['dedi', 65, 5], ['yayan', 42, 4]], () => this.chat([say('dedi', 'm5.kalah')], () => { this.set('damai', 1); this.next(); }));
  }
  /** Tantang beberapa tokoh; `won` dipanggil saat semuanya menyerah. */
  private fightWith(list: [string, number, number][], won: () => void): void {
    const p = this.d.player.position;
    let left = list.length;
    this.g.fight.hp = 100;
    for (const [m, hp, power] of list) {
      let e = this.extras.find((q) => q.model === m);
      e ??= this.extra(m, { x: p.x + 2.4, z: p.z + 1.2 });
      e.p ??= this.d.crowd.cast(m, e.x, e.z, e.yaw, 'tokoh', null);
      this.g.fight.challenge(e.p, hp, power, () => { if (--left === 0) setTimeout(() => { won(); for (const f of [...this.g.fight.foes]) this.g.fight.release(f); }, 700); });
    }
    this.g.fight.onLose = () => { this.d.hud.toast('Kamu tumbang. Atur napas, lalu coba lagi.', 4); if (this.count('tanding')) { this.set('tanding', 0); this.corner(); } else { this.clear(); this.back(); } };
  }

  // --- Misi 9: kejar-kejaran
  runner(): Spot | null { const e = this.extras.find((q) => q.model === 'yayan'), v = this.thief?.v; return v ? { x: v.x, z: v.z, label: 'Yayan' } : e ? { x: e.p?.x ?? e.x, z: e.p?.z ?? e.z, label: 'Yayan' } : null; }
  flee(): void {
    const { traffic, graph, sound } = this.d, w = this.place('masjid');
    let best = 1e9, from = -1, pickEdge: Driver['edge'] | null = null;
    graph.nodes.forEach((n, i) => { for (const e of n.edges) { const d = Math.abs(Math.hypot(n.x - w.x, n.z - w.z) - 34); if (traffic.usable(e) && e.length > 14 && d < best) { best = d; from = i; pickEdge = e; } } });
    if (!pickEdge) return;
    { const k = this.extras.findIndex((e) => e.model === 'yayan'); if (k >= 0) { const [e] = this.extras.splice(k, 1); if (e.p) this.d.crowd.drop(e.p); } }
    traffic.star = PEOPLE.findIndex((p) => p.model === 'yayan');
    this.thief = traffic.enter('motor', from, pickEdge);
    traffic.star = null;
    this.thief.cruise = 8.2; this.thief.keep = true;
    void sound.speech.say('yayan', 'm10', this.thief.v.root).then((s) => this.d.hud.subtitle('Yayan', spokenOf('yayan', 'm10'), (s || 2) + 0.5, textOf('yayan', 'm10')));
  }
  /** Motor Yayan yang sedang dikejar. */
  get quarry(): import('../vehicle/vehicle.ts').Vehicle | null { return this.thief && this.d.traffic.drivers.includes(this.thief) ? this.thief.v : null; }
  /** Kena pukul dari motor: lajunya goyah dan makin cepat menyerah. */
  whack(n: number): void { if (this.thief) { this.thief.speed *= 0.6; this.set('tempel', Math.min(this.count('tempel') + n, 1)); } }
  chase(dt: number): void {
    const t = this.thief, p = this.d.player.position;
    if (!t || !this.d.traffic.drivers.includes(t)) { this.flee(); return; }
    const d = Math.hypot(t.v.x - p.x, t.v.z - p.z);
    // Sedikit melambat kalau pemain tertinggal, supaya kejar-kejarannya tetap seru.
    t.cruise = d > 90 ? 5 : d > 45 ? 7 : 9;
    this.last = { x: t.v.x, z: t.v.z };
    if (d < 11 && this.d.player.vehicle) this.set('tempel', Math.min(this.count('tempel') + dt / 7, 1)); else this.set('tempel', Math.max(this.count('tempel') - dt / 40, 0));
    if (d > 260) { this.d.hud.toast('Yayan kabur jauh. Pa Haji melihatnya lagi di dekat masjid.'); t.keep = false; this.thief = null; }
  }
  corner(): void {
    const t = this.thief;
    if (t) { t.hold = true; t.keep = false; this.last = { x: t.v.x, z: t.v.z }; }
    this.set('kapok', 0); this.set('tanding', 0);
    if (this.holding) clearInterval(this.holding);
    const o = this.last.x || this.last.z ? this.last : this.d.workshop, q = this.d.roadside(o.x, o.z);
    if (t?.rider) { t.rider.dispose(); t.rider = null; }
    this.thief = null;
    this.extras = this.extras.filter((e) => e.model !== 'yayan');
    const e = this.extra('yayan', q);
    e.p = this.d.crowd.cast('yayan', q.x, q.z, q.yaw, 'tokoh', null);
    const wait = setInterval(() => { if (!this.d.player.vehicle && !this.g.fight.foes.length && !this.d.hud.talking && e.p) { clearInterval(wait); this.set('tanding', 1); this.fightWith([['yayan', 60, 5]], () => this.chat([say('yayan', 'm10.kalah'), say('yayan', 'm8.ngaku'), say('yayan', 'm8.saha')], () => { this.set('kapok', 1); this.set('hilang', 0); this.set('k5', 0); this.next(); })); } }, 300);
    this.d.hud.toast('Yayan berhenti! Turun dari motor (F) dan hadapi dia.', 5);
    this.holding = wait;
  }
  /** Pesan HP dari tokoh, sesudah misi tertentu. */
  onMessage: ((who: string, text: string) => void) | null = null;
  private holding: ReturnType<typeof setInterval> | null = null;

  /** Siapa yang membocorkan? Petunjuknya: ia mengobrol dengan Juragan tiap pagi. */
  accuse(): void {
    this.busy = true;
    const wrong = (key: string) => () => { this.d.sound.thump(); this.chat([say('yayan', key)], () => this.accuse()); };
    this.g.talk(this.person('yayan'), 'Yayan', [spokenOf('yayan', 'm8.tebak'), textOf('yayan', 'm8.tebak'), 'm8.tebak'], [{ text: 'Dedi, mantan preman', run: wrong('m8.dedi') }, { text: 'Rizki, teman nongkrong', run: wrong('m8.rizki') }, { text: 'Mang Maman, kusir delman', run: () => { this.d.sound.combo(6); this.chat([say('yayan', 'm8.maman')], () => this.next()); } }]);
  }

  // --- Misi 10: malam di pamidangan
  readonly malam: Malam;
  private async veil(work: () => void): Promise<void> { const v = byId('gelap'), w = (t: number) => new Promise((q) => setTimeout(q, t)); this.busy = true; v.classList.add('tampak'); await w(560); work(); await w(450); v.classList.remove('tampak'); this.busy = false; }
  async dusk(): Promise<void> {
    const { atmosphere, player } = this.d, late = atmosphere.hour > 19.5 || atmosphere.hour < 3.5;
    if (!late) await this.veil(() => { atmosphere.hour = 20.3; atmosphere.raining = false; });
    player.camYaw = Math.atan2(this.k.at.pamidangan.x - player.position.x, this.k.at.pamidangan.z - player.position.z);
    this.malam.onCaught = (where) => void this.caught(where);
    this.chat([say('kuli', 'n'), say('kuli', 'n.ucing')], () => { this.malam.start(); this.next(); });
  }
  steal(): void {
    this.busy = true;
    const { hud, sound, player } = this.d;
    player.actor.play('work', false, 0.2);
    this.chat([say('asep', 'n.laci')], () => {
      this.busy = true; player.actor.play(null); this.set('k5', 1); sound.done();
      hud.paper({ label: 'FOTO LAMA', title: 'Dua pemuda di depan rumah Udin', image: url('foto/duasobat.webp'), text: ['Teras rumah Udin, dulu sekali. Di papan namanya tertulis “Warung Dua Sobat”. Yang kiri Bapa. Yang kanan... Juragan Iwan, dengan baju yang masih ia pakai sampai sekarang.'], button: 'Masukkan ke saku' }, () => this.chat([say('asep', 'n.gadai')], () => {
        this.busy = true;
        hud.paper({ label: 'SURAT GADAI', title: `Surat rumah, ${rupiah(DEBT)}`, text: ['Dua tahun lalu. Digadaikan oleh: Udin. Keperluan: “berobat Emak Asép”.', 'Di bawahnya cap jempol, dan bekas minyak gorengan.'], button: 'Lipat, simpan' }, () => {
          sound.ring();
          this.pause(1.6, () => this.chat([say('emak', 'n'), say('asep', 'n.emak'), say('emak', 'n.b')], () => { this.malam.wake(); this.next(); }));
        });
      }));
    });
  }
  /** Terlalu jauh dari gelanggang: ulang dari kandang. */
  stray(): void { const f = this.k.at.pamidangan, p = this.d.player.position; if (!this.malam.on || Math.hypot(p.x - f.x, p.z - f.z) > 85) { this.malam.stop(); this.s.s = 0; this.enterStep(); this.show(); } }
  private async caught(where: 'masuk' | 'kabur'): Promise<void> {
    const n = this.count('ciduk'); this.set('ciduk', n + 1); this.busy = true;
    this.d.sound.thump();
    this.d.hud.toast(where === 'masuk' ? ['Penjaga: "Ucing naon gedéna sakieu?!" Kamu digiring keluar.', 'Penjaga: "Manéh deui, manéh deui." Kamu digiring keluar.'][Math.min(n, 1)] : 'Tertangkap di pagar! Kuitansinya disimpan lagi ke laci.', 5);
    await this.veil(() => { const q = this.k.keeper; if (where === 'kabur') this.set('k5', 0); this.d.player.place(q.x + 1.2, q.z, 0); this.malam.start(); this.s.s = 1; });
    this.enterStep(); this.show();
  }

  // --- Misi 11: Babancong
  trial(): void {
    for (const k of ['beres', 'bayar']) this.set(k, 0);
    this.extra('iwan', { x: 54.6, z: 77.6, yaw: 0 }); this.extra('dedi', { x: 57.2, z: 77.0, yaw: -0.5 }, 'listen'); this.extra('haji', { x: 51.6, z: 80.4, yaw: 1.6 });
    this.extra('udin', { x: 51.9, z: 78.2, yaw: 1.3 }, 'listen');
    (['euis', 'imas', 'kuli', 'rizki', 'wulan', 'jajang', 'ujang', 'pardi', 'rina'] as const).forEach((m, i) => { const a = -1.32 + i * 0.33; this.extra(m, { x: 54.6 + Math.sin(a) * 6.6, z: 78.4 + Math.cos(a) * 6.6, yaw: a + Math.PI }, m === 'wulan' ? 'text' : i % 2 ? 'listen' : null); });
  }
  verdict(): void {
    this.busy = true;
    const rich = this.g.save.uang >= DEBT;
    this.g.talk(null, 'Asep', ['Kumaha nya...', 'Pakai cara apa, ya?'], [
      { text: 'Tunjukkan lima kuitansi', run: () => this.chat([say('asep', 'iwan.2'), say('iwan', 'm9.laci')], () => this.lies([...FRIENDS.keys()].sort(() => Math.random() - 0.5), 3)) },
      { text: rich ? `Tebus gadainya ${rupiah(DEBT)}` : `Tebus gadainya ${rupiah(DEBT)} (uangmu kurang)`, run: () => {
        if (!rich) { this.busy = false; this.d.hud.toast('Uangmu belum cukup.'); return; }
        this.g.pay(DEBT);
        this.chat([say('iwan', 'm11.bayar')], () => { this.set('bayar', 1); this.set('akhir', 1); this.set('beres', 1); this.cheer(); this.s.s++; this.next(); });
      } },
    ]);
  }
  /** Adu bukti: Juragan Iwan berbohong lima kali, pemain menunjuk sahabat yang bisa membantahnya. */
  private lies(left: number[], trust: number): void {
    const [now, ...rest] = left, { hud, sound } = this.d;
    if (now === undefined) { this.cheer(); this.chat([say('iwan', 'm9.gadai'), say('udin', 'm9.ngaku'), say('asep', 'm9.hutang'), say('iwan', 'm9.bukti'), say('dedi', 'm9'), say('iwan', 'm9.gelut')], () => this.next()); return; }
    this.busy = true;
    const f = FRIENDS[now], others = FRIENDS.filter((q) => q !== f).sort(() => Math.random() - 0.5).slice(0, 2);
    this.line('iwan', f.lie, [f, ...others].sort(() => Math.random() - 0.5).map((q) => ({ text: `Panggil ${q.name} (${q.craft})`, run: () => {
      if (q === f) { sound.combo(6 - left.length); this.cheer(); hud.toast(`Bohong ke-${6 - left.length} terbongkar!`, 2); this.chat([say(f.model, 'k')], () => this.lies(rest, trust)); return; }
      sound.thump();
      if (trust > 1) { hud.toast(`Bukan ${q.name}. Kepercayaan warga tinggal ${trust - 1} dari 3.`, 4); this.chat([say('haji', 'm9.salah')], () => this.lies(left, trust - 1)); return; }
      this.chat([say('haji', 'm9.salah')], () => { hud.toast('Warga mulai ragu. Baca petunjuk di HP, aplikasi Misi, lalu coba lagi.', 6); this.busy = false; });
    } })));
  }
  /** Setelah kalah, Juragan masih mau kabur, dan Si Jalu punya pendapat lain. */
  duel(): void {
    if (this.flag('beres')) return;
    const n = this.g.jawara.kawan.length; if (n) this.d.hud.toast(`${n} daerah datang membelamu. Juragan Iwan mulai keringatan.`, 5);
    this.fightWith([['iwan', 125 - n * 12, 7]], () => {
      this.busy = true; this.cheer();
      const e = this.extras.find((q) => q.model === 'iwan')?.p, end = () => { this.cheer(); this.chat([say('iwan', 'm11.kalah')], () => { this.set('beres', 1); this.next(); }); };
      this.chat([say('iwan', 'm11.kabur')], () => { this.busy = true; if (e) this.k.seruduk(e, end); else end(); });
    });
  }
  /** Plot twist: di balik lima kuitansi ada surat Bapa untuk sahabat keenamnya. */
  letter(): void {
    this.busy = true;
    this.d.player.actor.play('work', false, 0.2);
    this.chat([say('asep', 'm10.tukang')], () => {
      this.busy = true; this.d.player.actor.play(null); this.d.sound.music.sting('logo');
      this.d.hud.paper({ label: 'DI BALIK LIMA KUITANSI', title: 'Untuk Iwan, dari Énjang', text: LETTER, letter: true, button: 'Berikan ke Juragan Iwan' }, () => this.chat([say('iwan', 'm10.surat'), say('haji', 'm10.korsi'), say('iwan', 'm10.ceurik'), say('iwan', 'm10.sowek'), say('euis', 'm10.dodol')], () => this.next()));
    });
  }
  private cheer(): void { for (const e of this.extras) if (e.p && !e.p.puppet && e.model !== 'iwan') e.p.actor.play(pick(['tepuk', 'sorak', 'tepuk'] as const), false, 0.3); }
  mercy(): void {
    this.busy = true;
    this.g.talk(null, 'Asep', ['Kumaha nya...', 'Juragan Iwan sudah mengaku. Harus kuapakan dia?'], [
      { text: 'Maafkan dia', run: () => this.chat([say('asep', 'iwan.maaf')], () => { this.set('akhir', 2); this.next(); }) },
      { text: 'Laporkan ke polisi', run: () => this.chat([say('asep', 'iwan.lapor')], () => { this.set('akhir', 3); this.next(); }) },
    ]);
  }

  // --- Misi 12: undangan dan tamat
  invite(model: string): void {
    if (this.flag(`undang.${model}`)) return;
    this.chat([say(model, 'm12')], () => { this.set(`undang.${model}`, 1); this.d.sound.done(); this.shown = ''; this.show(); });
  }

  async finale(): Promise<void> {
    const { player, atmosphere, sound, hud, camera } = this.d, veil = byId('gelap'), wait = (s: number) => new Promise((r) => setTimeout(r, s * 1000)), fade = async (on: boolean) => { veil.classList.toggle('tampak', on); await wait(0.55); };
    this.busy = true;
    player.frozen = true;
    await fade(true);
    atmosphere.hour = 19.1; atmosphere.raining = false;
    this.clear();
    const c = PARTY, y = this.d.terrain.height(c.x, c.z), stall = this.d.party(c);
    player.place(c.x, c.z + 1.7, 0);
    const ring: [string, ClipName][] = [['udin', 'sorak'], ['euis', 'tepuk'], ['haji', 'laugh'], ['ujang', 'sorak'], ['kuli', 'tepuk'], ['maman', 'tepuk'], ['pardi', 'listen'], ['wulan', 'text'], ['dedi', 'tepuk'], ['yayan', 'laugh'], ...(this.count('akhir') === 3 ? [] : [['iwan', 'tepuk'] as [string, ClipName]]), ['imas', 'talk'], ['emak', 'tepuk'], ['neng', 'laugh'], ['cecep', 'sorak'], ['siti', 'sorak'], ['agus', 'tepuk'], ['dadang', 'talk3'], ['rina', 'tepuk'], ['rizki', 'sorak'], ['jajang', 'tepuk']];
    ring.forEach(([m, pose], i) => { const row = i % 2, a = -1.25 + (i / (ring.length - 1)) * 2.5; const e = this.extra(m, { x: c.x + Math.sin(a) * (4.4 + row * 1.1), z: c.z + 1.2 + Math.cos(a) * (4.4 + row * 1.1), yaw: a + Math.PI }, pose); e.p ??= this.d.crowd.cast(m, e.x, e.z, e.yaw, 'tokoh', pose); });
    player.actor.yaw = 0;
    document.body.classList.add('sinema');
    // Kamera adegan: tiga gerakan pelan, lalu naik ke langit alun-alun.
    let shot = 0, t = 0;
    const look = (px: number, py: number, pz: number, tx: number, ty: number, tz: number, fov: number) => { camera.position.set(c.x + px, y + py, c.z + pz); camera.rotation.order = 'YXZ'; camera.lookAt(c.x + tx, y + ty, c.z + tz); camera.fov = fov; camera.updateProjectionMatrix(); };
    player.cine = (dt) => {
      t += dt;
      const k = Math.min(t / 8, 1), e = k * k * (3 - 2 * k);
      if (shot === 0) look(-7 + e * 5, 1.9, 9.4, 0, 1.5, 0.8, 42); else if (shot === 1) look(0.7 - e * 0.5, 1.62, 3.5, 0, 1.52, 1.7, 30); else if (shot === 2) look(5.6 - e * 2, 1.7, 1.2 + e, -1.5, 1.35, 4.6, 40); else look(0, 3 + e * 20, 12 + e * 16, 0, 2, 0, 46);
    };
    this.film.song = 'tema';
    await fade(false);
    for (const [i, key] of ['tamat.1', 'tamat.2', 'tamat.3'].entries()) {
      shot = i; t = 0;
      const s = await sound.speech.say('asep', key, null, (q) => { player.actor.talking = q; });
      hud.subtitle('Asep', spokenOf('asep', key), (s || 6) + 1.4, textOf('asep', key));
      await wait((s || 6) + 2);
    }
    shot = 3; t = 0;
    const end = this.count('akhir');
    await this.credits([
      end === 1 ? 'Asep menebus surat rumah Udin. Besoknya Juragan Iwan mengembalikan uangnya, ditambah lima ribu untuk dodol sekantong.' : end === 3 ? 'Juragan Iwan mempertanggungjawabkan perbuatannya. Belasan warga lain mendapatkan surat rumah mereka kembali.' : 'Juragan Iwan akhirnya membayar dodol sekantong itu. Teh Euis minta bunganya juga.',
      'Rumah Udin berdiri lagi, kloset dulu baru pintunya. Martabaknya datang seminggu kemudian. Dingin.',
      this.flag('pitak') ? 'Pitaknya tumbuh lagi setelah tiga minggu. Kang Jajang menyebutnya model “Pintu Air”.' : 'Kang Jajang masih mengaku semua cukuran itu hasil tangannya sendiri.',
      'Mang Maman sudah berhenti bergosip. Rekornya empat puluh menit.',
      'Dedi menjaga warung di teras. Yayan mencuci piring. Si Jalu memakan daftar menunya.',
      end === 3 ? 'Kursi di pojok tetap dikosongkan. Menunggu seseorang selesai menebus salahnya.' : 'Kursi di pojok tidak kosong lagi. Tiap pagi Juragan Iwan duduk di sana dan memesan dua kopi: satu untuknya, satu untuk Pa Énjang.',
    ]);
    await fade(true);
    player.cine = null; this.film.song = null;
    document.body.classList.remove('sinema');
    byId('tamat').hidden = true;
    stall();
    this.clear();
    player.frozen = false;
    this.busy = false;
    this.s.s = this.mission!.steps.length - 1;
    this.next();
    await fade(false);
  }

  /** Epilog lalu ucapan terima kasih, satu kartu per satu. */
  private async credits(lines: string[]): Promise<void> {
    const el = byId('tamat'), box = byId('tamat-isi');
    el.hidden = false;
    let skip = false;
    const stop = () => { skip = true; };
    byId('tamat-lewati').addEventListener('click', stop, { once: true });
    for (const [head, text, hold] of [...lines.map((l) => ['', l, 5.6] as const), ['Keliling Garut', 'Tamat. Hatur nuhun parantos maén.', 7] as const]) {
      if (skip) break;
      box.replaceChildren(...(head ? [Object.assign(document.createElement('strong'), { textContent: head })] : []), Object.assign(document.createElement('p'), { textContent: text }));
      box.classList.remove('tampil'); void box.offsetWidth; box.classList.add('tampil');
      for (const t = performance.now(); performance.now() - t < hold * 1000 && !skip;) await new Promise((r) => setTimeout(r, 100));
    }
  }

  /** Arah ke tokoh, untuk ditanyakan ke warga. */
  hint(from: Vector3): ReturnType<typeof direction> | null { const s = this.step?.spot?.(this); return s ? direction(s.x - from.x, s.z - from.z, s.label, 'situ') : null; }
  dispose(): void { if (this.holding) clearInterval(this.holding); }
}
