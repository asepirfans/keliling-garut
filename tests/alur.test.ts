import { expect, it } from 'vitest';
import { textOf } from '../src/core/voice.ts';
import { LEFT, MAIL, MISSIONS } from '../src/game/cerita.ts';
import { FILM } from '../src/game/film.ts';
import { persona } from '../src/game/otak.ts';

const no = (t: string) => MISSIONS.findIndex((m) => m.title === t);
it('tiap sahabat menyebut nama dan tempat sahabat berikutnya sebelum misinya selesai', () => {
  for (const [who, key, ...words] of [['haji', 'm1.3', 'Teh Euis'], ['euis', 'm2.tuluy', 'Mang Ujang', 'Kadungora'], ['ujang', 'm3.tuluy', 'Mang Odang', 'Leles'], ['kuli', 'm4.tuluy', 'Kang Jajang', 'Tarogong'], ['jajang', 'm6.tuluy', 'Pa Pardi', 'Sukaregang'], ['pardi', 'm7.tuluy', 'Pa Haji', 'masjid']]) for (const w of words) expect(textOf(who, key), `${who} ${key}`).toContain(w);
});
it('film diputar saat pemain menekan tombol di suatu tempat, bukan di antara misi', () => {
  MISSIONS.forEach((m, i) => { if (i) expect(m.steps[m.film ?? 0].act, m.title).toBeTruthy(); expect(FILM[i].at(-1)!.teks, m.title).toBeUndefined(); });
});
it('jam di film sama dengan jam di permainan, kecuali kilas balik yang kembali atau malam yang diteruskan', () => {
  FILM.forEach((f, i) => { if (i && f.some((s) => s.hour !== undefined)) expect(f.at(-1)!.hour === -1 || f.at(-1)!.tetap, MISSIONS[i].title).toBeTruthy(); });
});
it('yang sudah insaf tidak muncul lagi di pihak Juragan Iwan', () => {
  for (const s of FILM[no('Sidang Babancong')]) for (const [m] of s.cast ?? []) expect(['dedi', 'yayan']).not.toContain(m);
  expect(persona('iwan', 4)).toMatch(/Licik/); expect(persona('iwan')).toMatch(/menyesal/); expect(persona('yayan', 3)).not.toMatch(/Warung Asep/);
});
it('hitungan hari di pesan Juragan sama dengan sisa waktu di layar', () => {
  const angka: Record<string, string> = { Tujuh: '7', Genep: '6', Lima: '5', Opat: '4', Tilu: '3', Dua: '2' };
  MAIL.forEach((q, i) => { const w = q?.[1].match(/(\w+) poé deui/); if (w) expect(LEFT[i + 1], q![1]).toContain(angka[w[1]]); });
});
