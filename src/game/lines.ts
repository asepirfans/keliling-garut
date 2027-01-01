import { say, sunda } from '../core/voice.ts';

/** Teks atas = yang diucapkan (logat Sunda), teks bawah = artinya; keduanya dari suara.json. Bagian Sunda perlu diperiksa penutur asli. */
export type Line = [sunda: string, indonesia: string, key?: string];
export const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];
export const line = (key: string): Line => [sunda(key), say(key), key];

export const greeting = (hour: number): Line => line(hour < 11 ? 'halo.pagi' : hour < 15 ? 'halo.siang' : hour < 18.5 ? 'halo.sore' : 'halo.malam');
export const CHAT: Line[] = Array.from({ length: 10 }, (_, i) => line(`chat.${i}`));
export const RAIN: Line[] = [line('hujan.0'), line('hujan.1')];
export const DODGE: Line[] = [line('awas.0'), line('awas.1')];
const ARAH: Record<string, Line> = { U: ['ka kalér', 'ke utara'], T: ['ka wétan', 'ke timur'], S: ['ka kidul', 'ke selatan'], B: ['ka kulon', 'ke barat'] };

export function direction(dx: number, dz: number, name: string, near: string): Line {
  const d = Math.hypot(dx, dz), m = Math.max(Math.round(d / 10) * 10, 10);
  const a = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'T' : 'B') : dz > 0 ? 'S' : 'U';
  const key = `arah.${'UTSB'.indexOf(a)}`;
  return [`${name}? Oh, mangga ${ARAH[a][0]}, kinten-kinten ${m} méter. Caket ${near}.`, `${name}? Oh, silakan ${ARAH[a][1]}, kira-kira ${m} meter. Dekat ${near}.`, key];
}
