/** Lima daerah yang mengisi Buku Bapa. Tiap daerah: satu sahabat Bapa, satu ciri khas, dan tiga hal untuk dilengkapi. */
export type DaerahId = 'alun' | 'kadungora' | 'leles' | 'tarogong' | 'sukaregang';
export interface Daerah { id: DaerahId; name: string; /** Nomor sahabat di FRIENDS. */ friend: number; khas: string; tone: string; x: number; z: number; /** Kalimat di film perjalanan. */ line: string; note: string }
export const DAERAH: Daerah[] = [
  { id: 'alun', name: 'Alun-alun', friend: 0, khas: 'Dodol', tone: '#b3261e', x: 65, z: 13, line: 'Pusatnya Garut. Semua jalan kembali ke sini.', note: 'Teh Euis dan kawah dodolnya. Dari sini perjalanan dimulai.' },
  { id: 'kadungora', name: 'Kadungora', friend: 1, khas: 'Bengkel dan angkot', tone: '#24508a', x: -241, z: -14455, line: 'Ujung utara. Motor Bapa menunggu di sini.', note: 'Mang Ujang menjaga motor tua Bapa di pinggir jalan raya.' },
  { id: 'leles', name: 'Leles', friend: 2, khas: 'Domba Garut', tone: '#2f7a3e', x: -275, z: -11926, line: 'Burayot, sawah, dan domba yang tidak kenal takut.', note: 'Mang Odang, Si Jalu, dan pamidangan di alun-alun.' },
  { id: 'tarogong', name: 'Tarogong', friend: 3, khas: 'Cukur Asgar', tone: '#c07a12', x: -1262, z: -2899, line: 'Gerbang utara kota. Tukang cukurnya sakti.', note: 'Kang Jajang mencukur di bawah pohon.' },
  { id: 'sukaregang', name: 'Sukaregang', friend: 4, khas: 'Jaket kulit', tone: '#6e3f1f', x: 1249, z: 17, line: 'Bau kulit, bunyi mesin jahit, dan motor lewat.', note: 'Pa Pardi menjahit jaket kulit domba di Jalan Ahmad Yani.' },
];
/** Daerah yang memuat titik ini. */
export function daerahAt(x: number, z: number): Daerah {
  const id: DaerahId = z < -13100 ? 'kadungora' : z < -8200 ? 'leles' : z < -1750 ? 'tarogong' : x > 850 ? 'sukaregang' : 'alun';
  return DAERAH.find((d) => d.id === id)!;
}
export type Isi = 'cap' | 'jagoan' | 'foto' | 'jalan';
export const ISI: { id: Isi; name: string; how: string }[] = [
  { id: 'cap', name: 'Cap', how: 'Dapatkan kuitansi dari sahabat Bapa di sini' },
  { id: 'jagoan', name: 'Jagoan', how: 'Taklukkan jagoan daerah ini' },
  { id: 'foto', name: 'Foto', how: 'Ambil satu foto di daerah ini' },
  { id: 'jalan', name: 'Kejadian di jalan', how: 'Selesaikan satu kejadian saat bepergian ke sini' },
];
/** Kunci catatan di simpanan cerita. */
export const kunci = (isi: Isi, id: DaerahId): string => `${isi}.${id}`;
/** Banyak isi buku kalau semuanya lengkap. */
export const PENUH = 20;
export const isiBuku = (f: Record<string, number>): number => DAERAH.reduce((n, d) => n + ISI.filter((i) => f[kunci(i.id, d.id)]).length, 0);
