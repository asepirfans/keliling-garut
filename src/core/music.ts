import { ambil, hemat } from './berkas.ts';
import { url } from './assets.ts';

/** Panjang putaran tiap lagu (detik); sisa berkas sesudahnya adalah gema yang menumpang di putaran berikut. */
export const SONGS = { tema: 87.2727, jelajah: 76.8, motor: 65.0847, sore: 68.5714, malam: 64, kilat: 61.9355, rumah: 51.4286, tegang: 41.7391, sukses: 0, logo: 0 } as const;
export type Song = keyof typeof SONGS;
/** Nama yang tampil saat lagunya mulai. */
export const JUDUL: Record<Song, string> = { tema: 'Balik ka Garut', jelajah: 'Ngurilingan Garut', motor: 'Motor Bapa', sore: 'Soré di Alun-alun', malam: 'Peuting di Garut', kilat: 'Gaspol!', rumah: 'Imah Emak', tegang: 'Tong Gandéng', sukses: '', logo: '' };

/** Pemutar musik: putaran mulus, silang-pudar antarsuasana, mengecil saat orang bicara. */
export class Music {
  on = true;
  volume = 0.7;
  private low = false;
  /** Pelankan sebentar, mis. saat membaca buku. */
  duck(on: boolean): void { this.low = on; if (this.bus && this.ctx) this.bus.gain.setTargetAtTime(this.level(false), this.ctx.currentTime, 0.2); }
  private level(talking: boolean): number { return this.on ? this.volume * 1.65 * (talking ? 0.6 : this.low ? 0.5 : 1) : 0; }
  /** Dipanggil saat lagu lain mulai terdengar. */
  onSong: ((title: string) => void) | null = null;
  /** Letak terakhir tiap lagu: kembali ke suasana yang sama melanjutkan lagunya, bukan mengulang dari awal. */
  private readonly left = new Map<Song, number>();
  /** Lagu yang tidak bisa dibaca Web Audio di browser ini diputar lewat elemen audio biasa. */
  private readonly fails = new Map<Song, number>();
  private plain: { song: Song; el: HTMLAudioElement } | null = null;
  private ctx: AudioContext | null = null;
  private bus: GainNode | null = null;
  private want: Song | null = null;
  private now: { song: Song; gain: GainNode; next: number; begin: number; sources: AudioBufferSourceNode[] } | null = null;
  private readonly files = new Map<Song, Promise<AudioBuffer | null>>();
  private readonly ready = new Map<Song, AudioBuffer>();

  attach(ctx: AudioContext, out: AudioNode): void {
    this.ctx = ctx;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.bus.connect(out);
  }
  /** Unduh lebih dulu sebelum suara boleh menyala, supaya logo dan lagu tema langsung terdengar. */
  prefetch(...songs: Song[]): void { for (const s of songs) if (!this.bytes.has(s)) this.bytes.set(s, this.get(s).catch(() => { this.bytes.delete(s); return new ArrayBuffer(0); })); }
  private readonly bytes = new Map<Song, Promise<ArrayBuffer>>();
  private get(s: Song): Promise<ArrayBuffer> { return ambil(`audio/${hemat ? 'hemat/' : ''}${s}.mp3`); }
  private load(s: Song): Promise<AudioBuffer | null> {
    let f = this.files.get(s);
    if (!f) {
      const early = this.bytes.get(s);
      this.bytes.delete(s);
      f = (early ?? this.get(s)).then((b) => this.ctx!.decodeAudioData(b)).then((b) => { this.ready.set(s, b); return b; }).catch((e: unknown) => { this.files.delete(s); const n = (this.fails.get(s) ?? 0) + 1; this.fails.set(s, n); if (n === 2) console.warn(`Lagu ${s} tidak terbaca, diputar lewat elemen audio`, e); return null; });
      this.files.set(s, f);
      // Lagu utuh besar di memori; simpan tiga saja.
      if (this.files.size > (hemat ? 1 : 4)) for (const k of this.files.keys()) if (k !== s && k !== this.want && k !== this.now?.song) { this.files.delete(k); this.ready.delete(k); break; }
    }
    return f;
  }
  play(s: Song | null): void { this.want = s; }
  get song(): Song | null { return this.now?.song ?? this.plain?.song ?? null; }

  /** Bunyi pendek di atas lagu, mis. logo dan bab selesai. */
  sting(s: 'sukses' | 'logo'): void {
    if (!this.ctx || !this.on) return;
    void this.load(s).then((b) => {
      if (!b || !this.ctx || this.ctx.state !== 'running') return;
      const n = this.ctx.createBufferSource(), g = this.ctx.createGain();
      n.buffer = b; g.gain.value = 1;
      n.connect(g).connect(this.bus!);
      n.start();
    });
  }

  update(talking: boolean): void {
    const { ctx, bus } = this;
    if (!ctx || !bus || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    bus.gain.setTargetAtTime(this.level(talking), t, talking ? 0.12 : 0.5);
    if (this.now && this.now.song !== this.want) {
      const old = this.now; this.left.set(old.song, Math.max(t - old.begin, 0) % SONGS[old.song]);
      old.gain.gain.setTargetAtTime(0, t, 0.55);
      for (const s of old.sources) s.stop(t + 2.6);
      this.now = null;
    }
    if (this.plain && (this.plain.song !== this.want || !this.on)) { this.plain.el.pause(); this.plain = null; }
    if (!this.want || !this.on) return;
    if ((this.fails.get(this.want) ?? 0) > 1) { this.stream(this.want, this.level(talking)); return; }
    if (!this.now) {
      const buffer = this.ready.get(this.want);
      if (!buffer) { void this.load(this.want); return; }
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(1, t + 1.2);
      gain.connect(bus);
      this.now = { song: this.want, gain, next: t + 0.05, begin: t + 0.05, sources: [] }; this.onSong?.(JUDUL[this.want]);
    }
    const n = this.now;
    if (n.next > t + 0.5) return;
    const s = ctx.createBufferSource(), at = Math.max(n.next, t);
    s.buffer = this.ready.get(n.song)!;
    s.connect(n.gain);
    const from = n.sources.length ? 0 : this.left.get(n.song) ?? 0; n.begin = at - from;
    s.start(at, from);
    n.sources = [...n.sources.slice(-1), s];
    n.next = at + SONGS[n.song] - from;
  }
  private stream(song: Song, level: number): void {
    if (!this.plain) { const el = new Audio(url(`audio/${song}.mp3`)); el.loop = true; this.plain = { song, el }; void el.play().then(() => this.onSong?.(JUDUL[song])).catch(() => { this.plain = null; }); }
    if (this.plain) this.plain.el.volume = Math.min(level, 1);
  }
}
