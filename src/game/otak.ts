import { PEOPLE } from '../city/crowd.ts';

/** Kemampuan "tanya Claude" milik halaman artifact. Di tempat lain nilainya null dan semua kembali ke jawaban bawaan. */
type Sample = (input: string | { role: 'user' | 'assistant'; content: string }[], o?: { cache?: false; webSearch?: boolean; onText?: (t: { text: string }) => void }) => Promise<{ text: string; sources?: { url: string; title: string }[] }>;
let ask: Promise<Sample | null> | null = null;
const brain = (): Promise<Sample | null> => ask ??= ((window as unknown as { claude?: { use?: (n: string) => Promise<Sample | null> } }).claude?.use?.('sample') ?? Promise.resolve(null)).catch(() => null);
/** Siapkan lebih awal supaya pesan pertama tidak menunggu lama. */
export const wake = (): void => { void brain(); };
export const smart = async (): Promise<boolean> => !!(await Promise.race([brain(), new Promise<null>((r) => setTimeout(() => r(null), 2500))]));

const WHO: Record<string, string> = {
  udin: 'Udin, 25 tahun, sobat Asep dari kecil dan tetangga sebelah rumah. Mulut besar, panikan, setia, selalu lapar.',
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

export interface Found { text: string; sources: { url: string; title: string }[] }
/** Cari di web sungguhan; null = tidak tersedia di sini. */
export async function search(q: string, onText: (t: string) => void): Promise<Found | null> {
  const sample = (await smart()) ? await brain() : null;
  if (!sample) return null;
  const r = await sample(`Jawab pencarian ini dalam bahasa Indonesia, paling banyak 120 kata, langsung ke isinya, tanpa format markdown. Pencarian: ${q}`, { webSearch: true, onText: ({ text }) => onText(text) });
  return { text: r.text, sources: (r.sources ?? []).filter((s) => /^https:\/\//.test(s.url)).slice(0, 6) };
}
