import type { Game } from './game.ts';

/** Satu pilihan pesan: kalimat Asep dan balasan tokohnya. Semuanya ditulis tangan, jadi jawabannya selalu nyambung. */
export interface Pilihan { id: string; tanya: string; jawab: string }
type Isi = [tanya: string, ...jawab: string[]];
/** Sapaan dan obrolan khas tiap tokoh; kalau ditanya lagi, balasannya bergilir. */
const KHAS: Record<string, { kabar: string[]; iwan: string[]; khas: Isi[] }> = {
  udin: { kabar: ['Sehat. Cuma tidurnya gantian sama kulkas.', 'Baik, Sép. Kamu udah makan? Kalau belum, ajak saya.'], iwan: ['Dia ngukur dapur saya, Sép. Pakai meteran SAYA. Nggak dibalikin.', 'Katanya kolam renangnya bentuk domba. Saya sebenernya penasaran.'], khas: [['Barang apa lagi yang diselamatin, Din?', 'Kloset aman. Pintu aman. Sekarang lagi bujuk ayam tetangga.', 'Tangga. Nggak tau buat apa, rumahnya kan satu lantai.'], ['Martabaknya besok ya', 'Besok itu kata yang sama waktu kamu pergi lima tahun lalu.', 'Yang telornya tiga. Saya catat.'], ['Kamu nggak takut, Din?', 'Takut. Makanya saya ribut. Kalau diem, kedengeran takutnya.']] },
  emak: { kabar: ['Emak mah séhat. Kamu udah makan belum?', 'Séhat, Sép. Pulang jangan kemaleman.'], iwan: ['Jangan diladeni pakai emosi, Sép. Pakai bukti.'], khas: [['Emak masak apa hari ini?', 'Sayur asem sama ikan asin. Keburu dingin kalau kamu keluyuran terus.', 'Nasi liwet. Sambalnya dipisah, soalnya kamu suka cengeng.'], ['Mak, minta doanya', 'Didoakan tiap waktu, kasép. Helmnya dipakai, ya.']] },
  euis: { kabar: ['Saé, A! Dodol lagi laku, tangan pegel.', 'Saé, A. Cuma cucian numpuk.'], iwan: ['Dia pernah nawar dodol seribu perak, A. Seribu!'], khas: [['Dodol hari ini rasa apa, Téh?', 'Original sama wijen. Yang cabai mah gara-gara kamu, nggak dijual.', 'Original. Masih anget, buruan sebelum habis.'], ['Téh, titip dua bungkus', 'Siap. Tapi bayar ya, jangan cuma senyum.']] },
  maman: { kabar: ['Alus, Sép. Kudana ogé séhat.', 'Saya sehat. Kudanya yang masuk angin.'], iwan: ['Dia nggak pernah naik delman saya. Takut kelihatan ramah.'], khas: [['Mang, jalan yang enak ke mana?', 'Ke arah Tarogong, pagi-pagi. Kanan sawah, depan gunung.', 'Muter alun-alun saja dulu. Murah, pemandangannya orang semua.'], ['Kudanya siapa namanya?', 'Si Gojék. Biar modern.']] },
  haji: { kabar: ['Alhamdulillah. Semoga kamu juga tenang hatinya.'], iwan: ['Orang yang takut kehilangan sering lupa caranya memberi.', 'Sabar. Kebenaran jalannya pelan, tapi sampai.'], khas: [['Pa Haji, minta nasihat', 'Yang berat dikerjakan sedikit-sedikit, asal tiap hari.', 'Kalau bingung, wudu dulu. Habis itu baru marah, kalau masih perlu.']] },
  iwan: { kabar: ['Sibuk. Ngitung duit.', 'Kabar saya mahal. Kabar kamu bagaimana?'], iwan: ['Nanya saya soal saya? Lucu kamu.'], khas: [['Juragan, kasih waktu lagi', 'Waktu itu uang, Sép. Dua-duanya kamu nggak punya.', 'Hahaha. Nggak.']] },
  ujang: { kabar: ['Oli nembus baju, tapi sehat.', 'Sehat, Sép. Kunci pas saya hilang lagi.'], iwan: ['Motornya servis di sini, bayarnya besok. Besoknya udah tiga tahun.'], khas: [['Mang, motor saya kok berat?', 'Bawa ke bengkel. Jangan-jangan kamunya yang berat.', 'Cek ban dulu. Kalau kempes, bukan salah mesinnya.'], ['Modif apa yang bagus?', 'Ban dulu, baru mesin. Ngebut gampang, belok yang susah.']] },
  kuli: { kabar: ['Saya séhat. Si Jalu lebih séhat.', 'Séhat. Domba saya bunting, saya yang ngidam.'], iwan: ['Tatapannya kayak domba mau nyeruduk. Bedanya, domba jujur.'], khas: [['Si Jalu lagi apa, Mang?', 'Ngaca di ember. Gede rasa dia.', 'Makan. Kalau nggak makan, ya nyeruduk ember.'], ['Cara biar menang adu domba?', 'Tahan dulu, tunggu dia capek, baru seruduk. Sama kayak ngadepin mertua.']] },
  dedi: { kabar: ['Baik. Jangan bilang-bilang saya balas pesan.'], iwan: ['Saya cuma disuruh, Sép. Sekarang saya milih nggak disuruh.'], khas: [['Masih galak, Kang?', 'Masih. Tapi sekarang ada jadwalnya.']] },
  jajang: { kabar: ['Gunting tajam, gosip lebih tajam.', 'Séhat! Antrean panjang, rambut saya sendiri nggak keurus.'], iwan: ['Kalau potong rambut minta tipis. Bayarnya juga tipis.'], khas: [['Ada gosip apa, Kang?', 'Katanya ada yang motor-motoran sampai masuk selokan. Kamu, kan?', 'Rahasia. Jadi baru tujuh orang yang tahu.'], ['Model yang cocok buat saya?', 'Mandarin. Atau pakai topi saja.']] },
  wulan: { kabar: ['Baik bangettt! Lagi cari konten.'], iwan: ['Komentarnya di akun kami selalu: "harga?"'], khas: [['Tempat foto yang bagus?', 'Babancong sore-sore. Cahayanya gratis.', 'Situ sama sawah Leles pas pagi. Berkabut, dramatis.']] },
  rizki: { kabar: ['Aman bro. Kafein stabil.', 'Ngantuk. Ironis, kan?'], iwan: ['Pesennya air putih, bro. Duduknya empat jam.'], khas: [['Kopi enak apa, bro?', 'Gula aren. Kalau lagi patah hati, double shot.', 'Yang kamu bayar.'], ['Nongkrong yuk', 'Sini ke Ciplaz. Saya jaga sampai malam.']] },
  pardi: { kabar: ['Séhat. Mata rabun, jahitan masih lurus.'], iwan: ['Jaketnya dulu saya yang jahit. Sekarang kekecilan sama gengsinya.'], khas: [['Pa, rawat jaket kulit gimana?', 'Diangin-angin, jangan dijemur. Sama seperti anak muda, gampang retak.']] },
  yayan: { kabar: ['Baik. Ini nomor siapa? Oh. Baik, baik.'], iwan: ['Jangan bilang saya yang cerita, ya. Saya belum cerita apa-apa.'], khas: [['Nggak kabur lagi, kan?', 'Nggak. Sandal saya masih di kamu soalnya.']] },
};
const UMUM = { kabar: ['Saé, Sép. Nuhun.'], iwan: ['Hati-hati saja, Sép.'], khas: [] as Isi[] };
const kecil = (t: string): string => t.charAt(0).toLowerCase() + t.slice(1).replace(/\.$/, '');

/** Pilihan pesan untuk tokoh ini sekarang. `sudah` = berapa kali tiap pilihan pernah dikirim, supaya balasannya bergilir. */
export function pilihan(g: Pick<Game, 'cerita'>, m: string, sudah: Record<string, number>): Pilihan[] {
  const k = KHAS[m] ?? UMUM, giliran = (id: string, a: string[]) => a[(sudah[id] ?? 0) % a.length], out: Pilihan[] = [];
  const tambah = (id: string, tanya: string, a: string[]) => out.push({ id, tanya, jawab: giliran(id, a) });
  tambah('kabar', 'Kumaha damang?', k.kabar);
  const [judul, langkah] = g.cerita.headline();
  if (m !== 'iwan') tambah('arah', 'Sekarang aku harus ngapain?', [g.cerita.over ? 'Urusan besarnya sudah beres, Sép. Tinggal nikmati Garutnya.' : `Kan lagi "${judul.replace(/^\d+\. /, '')}". Coba ${kecil(langkah)}.`]);
  if (g.cerita.s.m > 0 && !g.cerita.over) tambah('iwan', m === 'iwan' ? 'Juragan maunya apa?' : 'Soal Juragan Iwan, gimana?', k.iwan);
  k.khas.forEach(([tanya, ...a], i) => tambah(`khas${i}`, tanya, a));
  return out;
}
