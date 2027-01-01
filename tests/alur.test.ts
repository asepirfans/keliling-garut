import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { BAGIAN, IDE } from '../src/game/kampung.ts';
import { pilihan } from '../src/game/pesan.ts';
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
it('antaran dodol dan kampung punya urutan: rahasia Udin terbongkar sebelum sidang, kampung baru sesudah tamat', () => {
  const src = readFileSync('src/game/cerita.ts', 'utf8');
  expect(src.indexOf("say('udin', 'u.2')")).toBeGreaterThan(src.indexOf("title: 'Peuting di Pamidangan'"));
  expect(src.indexOf("say('udin', 'u.2')")).toBeLessThan(src.indexOf("title: 'Sidang Babancong'"));
  expect(BAGIAN).toHaveLength(5); expect(BAGIAN.reduce((a, b) => a + b.harga, 0)).toBeLessThan(1_000_000);
  for (const q of IDE) { expect(q.langkah.length).toBeGreaterThan(1); expect(q.uang).toBeGreaterThan(0); for (const l of q.langkah) expect(['alun', 'masjid', 'pendopo', 'stasiun', 'babancong']).toContain(l.di); }
});
it('pilihan pesan di HP selalu punya jawaban, dan jawabannya bergilir', () => {
  const g = { cerita: { headline: () => ['3. Ngaduk Dodol', 'Kembali ke Teh Euis'], over: false, s: { m: 2 } } } as never;
  for (const m of ['udin', 'emak', 'euis', 'maman', 'haji', 'iwan', 'ujang', 'kuli', 'dedi', 'jajang', 'wulan', 'rizki', 'pardi', 'yayan']) { const p = pilihan(g, m, {}); expect(p.length, m).toBeGreaterThan(2); for (const q of p) { expect(q.tanya.length).toBeGreaterThan(3); expect(q.jawab.length, `${m} ${q.id}`).toBeGreaterThan(3); } }
  expect(pilihan(g, 'udin', { kabar: 1 })[0].jawab).not.toBe(pilihan(g, 'udin', {})[0].jawab);
});
