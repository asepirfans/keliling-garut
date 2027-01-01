import { PEOPLE } from '../city/crowd.ts';
import type { Game } from './game.ts';
import { MISSIONS } from './cerita.ts';

/** Kemampuan "tanya Claude" milik halaman artifact. Di tempat lain nilainya null dan semua kembali ke jawaban bawaan. */
type Sample = (input: string | { role: 'user' | 'assistant'; content: string }[], o?: { cache?: false; webSearch?: boolean; onText?: (t: { text: string }) => void }) => Promise<{ text: string; sources?: { url: string; title: string }[] }>;
let ask: Promise<Sample | null> | null = null;
const brain = (): Promise<Sample | null> => ask ??= ((window as unknown as { claude?: { use?: (n: string) => Promise<Sample | null> } }).claude?.use?.('sample') ?? Promise.resolve(null)).catch(() => null);
/** Siapkan lebih awal supaya pesan pertama tidak menunggu lama. */
export const wake = (): void => { void brain(); };
export const smart = async (): Promise<boolean> => !!(await Promise.race([brain(), new Promise<null>((r) => setTimeout(() => r(null), 2500))]));

export interface Bubble { me: boolean; text: string }
const WHO: Record<string, string> = {
  euis: 'Teh Euis, 34 tahun, penjual dodol di alun-alun Garut. Hangat, cerewet, sayang pada Asep seperti kakak.', ujang: 'Mang Ujang, 45 tahun, montir bengkel motor, sahabat almarhum bapaknya Asep. Suka bercanda soal mesin.',
  maman: 'Mang Maman, 50 tahun, kusir delman. Kenal semua sudut kota dan sejarahnya, bicaranya santai.', haji: 'Pa Haji, 63 tahun, pengurus masjid. Tenang, bijak, menjawab pendek dengan nasihat.', emak: 'Emak, ibunya Asep, 62 tahun, tinggal serumah dengan Asep dan melatih penca di alun-alun. Selalu tanya sudah makan atau belum.',
  wulan: 'Wulan, 26 tahun, admin akun media sosial Garut Kita. Bersemangat, gaul, suka foto.', rizki: 'Rizki, 23 tahun, barista di mal Ciplaz, teman nongkrong Asep. Gaul dan iseng.', pardi: 'Pa Pardi, 66 tahun, pembuat jaket kulit di Sukaregang, sahabat almarhum bapaknya Asep. Ingatannya tajam, bangga pada kulit domba Garut.',
  kuli: 'Mang Odang, 52 tahun, peternak domba Garut, pemilik Si Jalu, sahabat almarhum bapaknya Asep. Semua hal ia bandingkan dengan domba.', jajang: 'Kang Jajang, 41 tahun, tukang cukur Asgar asli Garut, sahabat almarhum bapaknya Asep. Senang bercanda dan tahu semua gosip.',
  dedi: 'Dedi, 30 tahun, mantan preman yang sedang berusaha insaf. Kaku dan malu-malu, tetapi setia.', yayan: 'Yayan, 27 tahun, sekarang mencuci piring di Warung Asep. Banyak alasan, tetapi lucu.', iwan: 'Juragan Iwan, 55 tahun, pemilik banyak ruko. Dulu licik soal utang, sekarang canggung karena menyesal.',
};
/** Watak yang berubah menurut jalannya cerita, supaya tidak ada yang berdamai sebelum waktunya. */
const DULU: Record<string, [sampai: number, watak: string]> = {
  iwan: [11, 'Juragan Iwan, 55 tahun, pemilik banyak ruko. Licik, suka tertawa, menagih utang yang katanya belum dibayar. Tidak mau mengaku apa-apa.'],
  yayan: [11, 'Yayan, 27 tahun, suruhan Juragan Iwan yang mulai ragu. Banyak alasan, tetapi lucu.'], dedi: [6, 'Dedi, 30 tahun, preman suruhan Juragan Iwan. Kaku, sok galak.'],
};
export const persona = (model: string, m = 99): string => (DULU[model] && m < DULU[model][0] ? DULU[model][1] : WHO[model]) ?? `${PEOPLE.find((p) => p.model === model)?.name ?? 'Warga'}, warga Garut yang ramah dan sedang lewat di pusat kota.`;

/** Jawaban bawaan menurut kata kunci, dipakai tanpa jaringan. */
const RULES: [RegExp, string[]][] = [
  [/\b(halo|hai|hey|assala|punten|sampurasun)/i, ['Halo, Sép! Kumaha damang?', 'Rampés! Aya naon, Sép?']],
  [/(apa kabar|kabar|damang|sehat)/i, ['Alhamdulillah, saé. Kamu sendiri gimana?', 'Sehat, Sép. Cuma tiris wé.']],
  [/(iwan|utang|hutang|juragan)/i, ['Hati-hati sama Juragan Iwan. Cek dulu buktinya, jangan langsung bayar.', 'Setahuku Bapakmu orangnya tertib soal utang. Coba tanya Pa Pardi.']],
  [/(warung|jualan|gerobak|usaha)/i, ['Warung Bapamu dulu selalu ramai. Pasti bisa hidup lagi.', 'Mulai dari gerobak dulu, Sép. Laun-laun jadi warung.']],
  [/(dodol|burayot|makan|lapar|laper|kuliner|jajan)/i, ['Burayot panas sama kopi. Itu obat segala masalah.', 'Sudah makan belum? Di alun-alun banyak gerobak, tinggal pilih.']],
  [/(motor|mesin|bensin|ojek)/i, ['Motor Bapamu masih gesit. Di tikungan jangan dipaksa, biar rebah sendiri.', 'Kalau narikan mesinnya berat, bawa ke bengkel Mang Ujang.']],
  [/(hujan|cuaca|dingin|tiris|panas)/i, ['Garut mah begini, pagi cerah, sore hujan. Bawa payung.', 'Tiris pisan. Enaknya ngopi.']],
  [/(mal|ciplaz|ramayana|robinson|belanja)/i, ['Ciplaz di Jalan Guntur, buka sampai jam sepuluh malam. Robinson di bawah, Ramayana di atas.']],
  [/(cinta|pacar|nikah|jodoh|kangen)/i, ['Cieee. Urus warung dulu, jodoh mah menyusul.', 'Heuheu, tanya Emak dulu atuh.']],
  [/(misi|harus ngapain|bantu|bingung|tolong|gimana cara)/i, ['?misi']],
  [/(nuhun|terima kasih|makasih|thanks)/i, ['Sami-sami, Sép.', 'Santai wé, kita mah dulur.']],
  [/(siapa|nama ?mu|kamu siapa)/i, ['?siapa']],
  [/(dadah|bye|sampai nanti|pamit)/i, ['Mangga, ati-ati di jalan.']],
];
const REST = ['Euleuh, menarik juga itu. Terus gimana?', 'Hmm, coba nanti kita obrolkan sambil ngopi.', 'Bener ogé, Sép.', 'Wah, urang mah kurang tahu soal itu. Coba cari di browser HP-mu.', 'Heuheu, aya-aya waé.'];
function rule(model: string, text: string, g: Game): string {
  for (const [r, a] of RULES) if (r.test(text)) {
    const q = a[Math.floor(Math.random() * a.length)];
    if (q === '?misi') return `Setahuku sekarang kamu harus: ${g.cerita.headline()[1].toLowerCase()}.`;
    if (q === '?siapa') return `Ini ${PEOPLE.find((p) => p.model === model)?.name ?? 'warga sini'}, atuh. Masa lupa?`;
    return q;
  }
  return REST[Math.floor(Math.random() * REST.length)];
}

/** Balasan tokoh untuk kalimat bebas dari pemain. */
export async function reply(g: Game, model: string, history: Bubble[], text: string, place: 'chat' | 'langsung'): Promise<string> {
  const sample = (await smart()) ? await brain() : null;
  if (!sample) return rule(model, text, g);
  const s = g.save, m = g.cerita.mission, h = Math.floor(s.jam);
  const context = `Kamu memerankan satu tokoh dalam game simulator hidup "Keliling Garut". Tokohmu: ${persona(model, m ? s.cerita.m : 99)}
Lawan bicaramu Asep, pemuda Garut yang pulang setelah lima tahun merantau di Bekasi. Ia ingin menyelamatkan warung peninggalan bapaknya, almarhum Pa Énjang, dari Juragan Iwan, dengan mengumpulkan lima kuitansi yang dipegang lima sahabat bapaknya.
Keadaan: hari ke-${s.hari}, sekitar jam ${h}.00. ${m ? `Asep sedang di misi "${m.title}": ${m.goal} Langkahnya: ${g.cerita.headline()[1]}.` : 'Ceritanya sudah tamat; warung sudah buka lagi dan semua berdamai.'} Misi selesai ${s.cerita.m} dari ${MISSIONS.length}.
Aturan: jawab 1 sampai 2 kalimat pendek seperti ${place === 'chat' ? 'pesan di HP' : 'obrolan langsung'}, campuran bahasa Sunda sehari-hari dan Indonesia yang tetap mudah dimengerti. Tetap jadi tokohmu, sopan untuk segala umur, jangan membocorkan kelanjutan cerita, jangan mengarang hadiah atau misi baru. Tulis isi jawabannya saja, tanpa nama dan tanpa tanda kutip.`;
  const past = history.slice(-8).map((b) => `${b.me ? 'Asep' : 'Kamu'}: ${b.text}`).join('\n');
  try {
    const r = await sample(`${context}\n\nObrolan sejauh ini:\n${past || '(baru mulai)'}\nAsep: ${text}\nKamu:`, { cache: false });
    return r.text.trim().slice(0, 400) || rule(model, text, g);
  } catch (e) {
    if ((e as { code?: string }).code === 'not_granted') ask = Promise.resolve(null);
    return rule(model, text, g);
  }
}

export interface Found { text: string; sources: { url: string; title: string }[] }
/** Cari di web sungguhan; null = tidak tersedia di sini. */
export async function search(q: string, onText: (t: string) => void): Promise<Found | null> {
  const sample = (await smart()) ? await brain() : null;
  if (!sample) return null;
  const r = await sample(`Jawab pencarian ini dalam bahasa Indonesia, paling banyak 120 kata, langsung ke isinya, tanpa format markdown. Pencarian: ${q}`, { webSearch: true, onText: ({ text }) => onText(text) });
  return { text: r.text, sources: (r.sources ?? []).filter((s) => /^https:\/\//.test(s.url)).slice(0, 6) };
}
