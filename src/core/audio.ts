import { hemat } from './berkas.ts';
import { Music } from './music.ts';
import { Voice } from './voice.ts';

/** Suara kota disintesis saat jalan; musik dan sulih suara dari berkas. Aktif setelah sentuhan pertama (aturan browser). */
export class Sound {
  private ctx: AudioContext | null = null;
  /** Menu jeda: suara kota dan mesin diam, musiknya tetap mengalun pelan. */
  halt(on: boolean): void { this.music.duck(on); if (!this.ctx) return; const t = this.ctx.currentTime; this.world.gain.setTargetAtTime(on ? 0 : 1, t, 0.08); this.engine?.gain.gain.setTargetAtTime(0, t, 0.05); }
  /** Browser belum mengizinkan suara: perlu satu ketukan lagi. */
  get blocked(): boolean { return !!this.ctx && this.ctx.state !== 'running'; }
  private out!: GainNode;
  private noise!: AudioBuffer;
  private rain!: GainNode;
  private crowd!: GainNode;
  private engine: { osc: OscillatorNode; sub: OscillatorNode; gain: GainNode; filter: BiquadFilterNode } | null = null;
  private others: { osc: OscillatorNode; gain: GainNode; pan: PannerNode }[] = [];
  private birdAt = 2;
  volume = 0.8;
  readonly music = new Music();
  readonly speech = new Voice();
  /** Suara dunia (hujan, mesin, orang) diredam saat di dalam ruangan. */
  private world!: GainNode;
  private muffle!: BiquadFilterNode;
  indoors = false;

  start(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    // iPhone: tanpa ini suara ikut mati saat saklar senyapnya aktif.
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession; if (session) session.type = 'playback';
    let ctx: AudioContext;
    // Lagu dibuka penuh ke memori; laju cuplik lebih rendah menghemat sepertiganya dan tidak terdengar bedanya di HP.
    try { ctx = hemat ? new AudioContext({ sampleRate: 32000 }) : new AudioContext(); } catch { ctx = new AudioContext(); }
    // Setelah telepon masuk atau pindah aplikasi, browser menghentikan suara; hidupkan lagi pada sentuhan berikutnya.
    const wake = () => { if (!document.hidden && ctx.state !== 'running') void ctx.resume(); };
    for (const e of ['pointerdown', 'touchend', 'keydown'] as const) addEventListener(e, wake, { capture: true, passive: true });
    document.addEventListener('visibilitychange', wake);
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = this.volume;
    // Hanya menahan puncak; setelan bawaannya menekan musik sampai separuh keras.
    const master = ctx.createDynamicsCompressor(); master.threshold.value = -7; master.knee.value = 6; master.ratio.value = 10; master.attack.value = 0.004; master.release.value = 0.16;
    this.out.connect(master).connect(ctx.destination);
    this.muffle = ctx.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = 15500;
    this.world = ctx.createGain(); this.world.connect(this.muffle).connect(this.out);
    this.music.attach(ctx, this.out);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.rain = this.hiss('highpass', 1400, 0.5);
    this.crowd = this.hiss('bandpass', 480, 1.1);
    // Gumam obrolan: derau pita suara manusia yang naik-turun tidak teratur.
    const lfo = ctx.createOscillator(), depth = ctx.createGain();
    lfo.frequency.value = 2.7;
    depth.gain.value = 0.012;
    lfo.connect(depth).connect(this.crowd.gain);
    lfo.start();
    for (let i = 0; i < 4; i++) {
      const osc = ctx.createOscillator(), gain = ctx.createGain(), pan = new PannerNode(ctx, { panningModel: 'equalpower', refDistance: 4, rolloffFactor: 1.3 }), f = ctx.createBiquadFilter();
      osc.type = 'sawtooth';
      f.type = 'lowpass';
      f.frequency.value = 520;
      gain.gain.value = 0;
      osc.connect(f).connect(gain).connect(pan).connect(this.world);
      osc.start();
      this.others.push({ osc, gain, pan });
    }
  }

  /** Petikan senar sintetis, untuk gitar di rumah. */
  strum(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const chords = [[110, 164.8, 220, 261.6, 329.6], [87.3, 130.8, 174.6, 220, 349.2], [130.8, 164.8, 196, 261.6, 329.6], [98, 146.8, 196, 246.9, 392]], pattern = [0, 2, 3, 4, 3, 2, 1, 3];
    chords.forEach((c, bar) => pattern.forEach((n, k) => this.pluck(ctx.currentTime + 0.1 + bar * 1.76 + k * 0.22, c[n], k % 4 ? 0.05 : 0.075, 1.5)));
    this.pluck(ctx.currentTime + 7.2, 110, 0.08, 3); this.pluck(ctx.currentTime + 7.24, 220, 0.06, 3); this.pluck(ctx.currentTime + 7.28, 329.6, 0.06, 3);
  }
  private pluck(at: number, freq: number, loud: number, long: number): void {
    // Karplus-Strong: derau pendek yang diputar di jalur tunda, hasilnya senar sungguhan.
    const ctx = this.ctx!, sr = ctx.sampleRate, n = Math.round(sr / freq), len = Math.floor(sr * long), b = ctx.createBuffer(1, len, sr), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((i / n) * Math.PI);
    for (let i = n; i < len; i++) d[i] = (d[i - n] + d[i - n + 1]) * 0.4985;
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = b; g.gain.setValueAtTime(loud * 2.4, at); g.gain.setTargetAtTime(0, at + long * 0.75, 0.1);
    s.connect(g).connect(this.out); s.start(at);
  }

  /** Ketukan kuku kuda di aspal, dari arah sumbernya. */
  clop(x: number, y: number, z: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const at = ctx.currentTime, pan = new PannerNode(ctx, { panningModel: 'equalpower', refDistance: 3, rolloffFactor: 1.6, positionX: x, positionY: y, positionZ: z }), g = ctx.createGain(), n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), o = ctx.createOscillator(), pitch = 0.85 + Math.random() * 0.3;
    n.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = 1500 * pitch; f.Q.value = 3.2;
    o.type = 'sine'; o.frequency.setValueAtTime(720 * pitch, at); o.frequency.exponentialRampToValueAtTime(300 * pitch, at + 0.05);
    g.gain.setValueAtTime(0.42, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.09);
    n.connect(f).connect(g); o.connect(g); g.connect(pan).connect(this.out);
    n.start(at, Math.random()); n.stop(at + 0.1); o.start(at); o.stop(at + 0.1);
  }

  setVolume(v: number): void { this.volume = v; if (this.ctx) this.out.gain.value = v; }

  private hiss(type: BiquadFilterType, freq: number, qv: number): GainNode {
    const ctx = this.ctx!, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = this.noise;
    s.loop = true;
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = qv;
    g.gain.value = 0;
    s.connect(f).connect(g).connect(this.world);
    s.start();
    return g;
  }

  /** Dipanggil tiap frame dengan keadaan sekitar. */
  update(dt: number, s: { x: number; y: number; z: number; yaw: number; rain: number; night: number; people: number; engines: { x: number; y: number; z: number; speed: number; small: boolean }[]; own: { speed: number; throttle: number; small: boolean; suara?: number } | null }): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    this.music.update(false);
    const t = ctx.currentTime, l = ctx.listener;
    this.muffle.frequency.setTargetAtTime(this.indoors ? 620 : 15500, t, 0.25);
    this.world.gain.setTargetAtTime(this.indoors ? 0.55 : 1, t, 0.25);
    if (l.positionX) {
      l.positionX.setTargetAtTime(s.x, t, 0.05); l.positionY.setTargetAtTime(s.y, t, 0.05); l.positionZ.setTargetAtTime(s.z, t, 0.05);
      l.forwardX.setTargetAtTime(Math.sin(s.yaw), t, 0.05); l.forwardZ.setTargetAtTime(Math.cos(s.yaw), t, 0.05);
    }
    this.rain.gain.setTargetAtTime(s.rain * 0.16, t, 0.4);
    this.crowd.gain.setTargetAtTime(Math.min(s.people, 10) * 0.0045 * (1 - s.rain * 0.5), t, 0.5);
    this.others.forEach((o, i) => {
      const e = s.engines[i];
      o.gain.gain.setTargetAtTime(e ? 0.065 + e.speed * 0.004 : 0, t, 0.15);
      if (!e) return;
      o.osc.frequency.setTargetAtTime((e.small ? 62 : 42) + e.speed * (e.small ? 11 : 6), t, 0.08);
      o.pan.positionX.setTargetAtTime(e.x, t, 0.05); o.pan.positionY.setTargetAtTime(e.y, t, 0.05); o.pan.positionZ.setTargetAtTime(e.z, t, 0.05);
    });
    if (s.own && !this.engine) {
      const osc = ctx.createOscillator(), sub = ctx.createOscillator(), gain = ctx.createGain(), filter = ctx.createBiquadFilter();
      osc.type = 'sawtooth'; sub.type = 'square'; filter.type = 'lowpass'; gain.gain.value = 0;
      osc.connect(filter); sub.connect(filter); filter.connect(gain).connect(this.out);
      osc.start(); sub.start();
      this.engine = { osc, sub, gain, filter };
    }
    if (this.engine) {
      const e = this.engine, o = s.own, v = o ? Math.abs(o.speed) : 0, small = o?.small ?? true;
      // Gigi semu supaya nada naik-turun saat menambah laju.
      const gear = small ? 0 : Math.floor(v / 6), f = (small ? 58 : 38) + (small ? v * 9 : (v - gear * 6) * 9 + gear * 14);
      e.osc.frequency.setTargetAtTime(f, t, 0.06);
      e.sub.frequency.setTargetAtTime(f / 2, t, 0.06);
      const b = o?.suara ?? 0; e.filter.frequency.setTargetAtTime((260 + v * 45 + (o?.throttle ?? 0) * 500) * (1 + b * 0.6), t, 0.08);
      // Knalpot bukan standar meletup saat gas dilepas.
      if (b && this.gasOld > 0.5 && (o?.throttle ?? 0) < 0.1 && v > 4) for (let i = 0; i < b * 2; i++) setTimeout(() => this.thud(240 + Math.random() * 160, 0.07, 0.1 + b * 0.07), 60 + i * 110 + Math.random() * 60); this.gasOld = o?.throttle ?? 0;
      e.gain.gain.setTargetAtTime(o ? (0.032 + o.throttle * 0.036) * (1 + b * 0.55) : 0, t, 0.1);
    }
    this.birdAt -= dt;
    if (this.birdAt < 0) {
      this.birdAt = 1.5 + Math.random() * 5;
      if (this.indoors) return;
      if (s.rain < 0.2 && s.night < 0.4) this.bird(); else if (s.night > 0.6) this.cricket();
    }
  }

  private tone(freq: number[], len: number, vol: number, type: OscillatorType = 'sine', delay = 0): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + delay;
    o.type = type;
    freq.forEach((f, i) => (i ? o.frequency.linearRampToValueAtTime(f, t + (len * i) / (freq.length - 1)) : o.frequency.setValueAtTime(f, t)));
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + len + 0.02);
  }

  private bird(): void {
    const base = 2600 + Math.random() * 1500, n = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) this.tone([base, base * 1.25, base * 0.95], 0.09, 0.012, 'sine', i * 0.13);
  }
  private cricket(): void { for (let i = 0; i < 5; i++) this.tone([4300, 4350], 0.04, 0.006, 'triangle', i * 0.07); }

  private thud(freq: number, len: number, vol: number, type: BiquadFilterType = 'lowpass'): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
    s.buffer = this.noise;
    f.type = type;
    f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(g).connect(this.out);
    s.start(t, Math.random());
    s.stop(t + len);
  }

  foot(wet: number, hard: boolean): void { this.thud(hard ? 900 : 480, 0.09, 0.05 + wet * 0.03); if (wet > 0.4) this.thud(2600, 0.12, 0.03 * wet, 'bandpass'); }
  /** Nada panggil telepon, dua kali. */
  ring(): void { for (const t of [0, 1.05]) { this.tone([440, 440], 0.75, 0.035, 'sine', t); this.tone([480, 480], 0.75, 0.035, 'sine', t); } }
  /** Ayunan tangan di udara. */
  whoosh(): void { this.thud(1500, 0.13, 0.035, 'bandpass'); }
  /** Pukulan mengenai badan: dentum rendah dan tepukan. */
  hit(v: number): void { this.thud(260, 0.16, 0.1 + v * 0.22); this.thud(1800, 0.05, 0.05 + v * 0.07, 'bandpass'); }
  /** Badan jatuh ke tanah. */
  drop(): void { this.thud(190, 0.32, 0.3); this.thud(700, 0.2, 0.08); }
  crash(v: number): void { this.thud(700, 0.35, Math.min(v * 0.06, 0.5)); }
  private gasOld = 0;
  /** Klakson dari bengkel: 1 telolet, 2 domba. */
  klakson(k: number, small: boolean): void { if (k === 2) this.embik(0.95); else if (k === 1) [[523, 0], [659, 0.16], [784, 0.32], [659, 0.48], [1046, 0.66]].forEach(([f, t], i) => { this.tone([f, f], i === 4 ? 0.42 : 0.15, 0.075, 'square', t); this.tone([f / 2, f / 2], i === 4 ? 0.42 : 0.15, 0.05, 'sawtooth', t); }); else this.horn(small); }
  /** Contoh bunyi knalpot saat dicoba di bengkel. */
  gas(k: number): void { const f = [70, 62, 54][k]; for (const t of [0, 0.42]) { this.tone([f, f * 2.9, f * 1.2], 0.5, 0.05 + k * 0.05, 'sawtooth', t); this.tone([f / 2, f * 1.4, f * 0.6], 0.5, 0.05 + k * 0.04, 'square', t); } for (let i = 0; i < k * 2; i++) setTimeout(() => this.thud(260, 0.07, 0.15 + k * 0.05), 950 + i * 120); }
  horn(small: boolean, vol = 0.09): void { for (const f of small ? [520, 660] : [390, 490]) this.tone([f, f], 0.32, vol, 'square'); }
  /** Pisau di talenan, kriuk, teguk, sendok menyentuh piring, sikat gigi, dan ketikan. */
  /** Kendang pencak: pukulan besar atau tepakan kecil. */
  /** Domba mengembik: `high` 1 untuk Si Jalu, lebih kecil untuk domba besar. */
  embik(high = 1): void {
    const ctx = this.ctx; if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime, o = ctx.createOscillator(), w = ctx.createOscillator(), wg = ctx.createGain(), f = ctx.createBiquadFilter(), g = ctx.createGain(), am = ctx.createGain(), long = 0.5 + Math.random() * 0.25, hz = 330 * high;
    o.type = 'sawtooth'; o.frequency.setValueAtTime(hz * 0.9, t); o.frequency.linearRampToValueAtTime(hz * 1.15, t + 0.1); o.frequency.linearRampToValueAtTime(hz * 0.8, t + long); f.type = 'bandpass'; f.frequency.value = 1150 * (0.7 + high * 0.3); f.Q.value = 1.6;
    w.frequency.value = 8.5; wg.gain.value = 0.45; am.gain.value = 0.55; w.connect(wg).connect(am.gain); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.2, t + 0.05); g.gain.setTargetAtTime(0, t + long * 0.7, 0.07);
    o.connect(f).connect(am).connect(g).connect(this.out); o.start(t); w.start(t); o.stop(t + long + 0.3); w.stop(t + long + 0.3);
  }
  /** Tanduk patah: krek kering lalu gema pendek. */
  retak(): void { this.thud(2600, 0.06, 0.4, 'bandpass'); this.thud(900, 0.14, 0.34, 'bandpass'); this.tone([520, 180], 0.12, 0.12, 'square'); setTimeout(() => this.thud(2100, 0.05, 0.16, 'bandpass'), 90); }
  /** Sorak penonton di pinggir gelanggang. */
  sorak(v: number): void { this.thud(1100, 0.9, 0.09 * v, 'bandpass'); this.thud(1900, 0.65, 0.05 * v, 'bandpass'); }
  kendang(big: boolean): void { if (big) { this.tone([150, 64], 0.26, 0.15); this.thud(190, 0.12, 0.1); } else { this.tone([430, 330], 0.06, 0.05); this.thud(1700, 0.045, 0.08, 'bandpass'); } }
  /** Kaca dan plastik pecah. */
  shatter(): void { for (let i = 0; i < 7; i++) setTimeout(() => this.thud(3200 + Math.random() * 3800, 0.07 + Math.random() * 0.1, 0.05, 'bandpass'), i * 38 + Math.random() * 30); }
  /** Batuk kecil, dua kali. */
  cough(): void { for (const t of [0, 260]) setTimeout(() => { this.thud(620, 0.11, 0.11, 'bandpass'); this.thud(1500, 0.07, 0.04, 'bandpass'); }, t); }
  chop(): void { this.thud(1500, 0.045, 0.16, 'bandpass'); this.thud(240, 0.07, 0.13); }
  crunch(): void { for (let i = 0; i < 4; i++) setTimeout(() => this.thud(2600 + Math.random() * 2200, 0.035, 0.05, 'bandpass'), i * 45); }
  gulp(): void { for (const t of [0, 0.62]) this.tone([190, 120, 230], 0.11, 0.05, 'sine', t); }
  slurp(): void { this.thud(3400, 0.32, 0.022, 'bandpass'); }
  clink(): void { this.tone([2900 + Math.random() * 500, 2700], 0.07, 0.014, 'sine'); }
  brush(): void { this.thud(5200, 0.11, 0.02, 'highpass'); }
  key(): void { this.thud(2300 + Math.random() * 900, 0.022, 0.03, 'bandpass'); }
  /** Akor gitar ke-n, digenjreng sekali. */
  chord(n: number): void { [[110, 164.8, 220, 261.6, 329.6], [87.3, 130.8, 174.6, 220, 349.2], [130.8, 164.8, 196, 261.6, 329.6], [98, 146.8, 196, 246.9, 392]][n % 4].forEach((f, i) => { this.tone([f, f], 1.5, 0.042, 'triangle', i * 0.022); this.tone([f * 2, f * 2], 0.5, 0.012, 'sawtooth', i * 0.022); }); }
  thump(): void { this.thud(150, 0.2, 0.16); }
  /** Pesanan masuk: tiga nada naik, dua kali. */
  ping(): void { for (const t of [0, 0.42]) [880, 1175, 1568].forEach((f, i) => this.tone([f, f], 0.16, 0.055, 'triangle', t + i * 0.09)); }
  /** Hitung mundur balapan; `go` = nada mulai. */
  beep(go: boolean): void { this.tone([go ? 1046 : 523, go ? 1046 : 523], go ? 0.55 : 0.18, 0.09, 'square'); }
  /** Tiap sambungan combo naik setengah nada. */
  combo(n: number): void { const f = 520 * 2 ** (Math.min(n, 12) / 12); this.tone([f, f * 1.5], 0.16, 0.07, 'triangle'); this.thud(1700, 0.22, 0.09, 'bandpass'); }
  /** Turbo menyala: desis naik. */
  boost(): void { this.thud(900, 0.5, 0.16, 'bandpass'); this.tone([140, 420], 0.45, 0.06, 'sawtooth'); }
  private wail: { osc: OscillatorNode; gain: GainNode; pan: PannerNode } | null = null;
  /** Sirene patroli terdekat; null = diam. */
  siren(at: { x: number; y: number; z: number } | null): void {
    const ctx = this.ctx; if (!ctx || (!at && !this.wail)) return;
    if (!this.wail) { const osc = ctx.createOscillator(), gain = ctx.createGain(), pan = new PannerNode(ctx, { panningModel: 'equalpower', refDistance: 12, rolloffFactor: 1.2 }); osc.type = 'triangle'; gain.gain.value = 0; osc.connect(gain).connect(pan).connect(this.world); osc.start(); this.wail = { osc, gain, pan }; }
    const t = ctx.currentTime, w = this.wail;
    w.gain.gain.setTargetAtTime(at ? 0.16 : 0, t, 0.1);
    w.osc.frequency.setTargetAtTime(780 + Math.sin(t * 5.2) * 330, t, 0.03);
    if (at) { w.pan.positionX.setTargetAtTime(at.x, t, 0.05); w.pan.positionY.setTargetAtTime(at.y, t, 0.05); w.pan.positionZ.setTargetAtTime(at.z, t, 0.05); }
  }
  /** Kentongan bambu dan peluit hansip. */
  tok(): void { this.tone([620, 540], 0.09, 0.12, 'triangle'); this.thud(1100, 0.06, 0.16, 'bandpass'); }
  peluit(): void { for (const t of [0, 0.32]) { this.tone([2350, 2500, 2350], 0.24, 0.05, 'square', t); this.tone([2420, 2300, 2450], 0.24, 0.03, 'sine', t); } }
  click(): void { this.tone([700, 900], 0.05, 0.04); }
  cash(): void { this.tone([1300, 1300], 0.12, 0.06, 'triangle'); this.tone([1750, 1750], 0.3, 0.06, 'triangle', 0.09); }
  done(): void { [523, 659, 784, 1047].forEach((f, i) => this.tone([f, f], 0.35, 0.06, 'triangle', i * 0.12)); }
  water(seconds: number): void { for (let i = 0; i < seconds * 5; i++) setTimeout(() => this.thud(1500 + Math.random() * 1600, 0.32, 0.05 + Math.random() * 0.05, 'bandpass'), i * 200); }
  sizzle(seconds: number): void { for (let i = 0; i < seconds * 9; i++) setTimeout(() => this.thud(5200, 0.16, 0.018 + Math.random() * 0.022, 'highpass'), i * 110); }
  door(): void { this.thud(320, 0.16, 0.3); setTimeout(() => this.thud(950, 0.05, 0.14), 90); }

  /** Celoteh singkat saat orang bicara, nadanya beda laki-laki/perempuan. */
  voice(female: boolean, syllables: number): void {
    const base = female ? 215 : 118;
    for (let i = 0; i < Math.min(syllables, 14); i++) { const f = base * (0.9 + Math.random() * 0.35); this.tone([f, f * 1.08, f * 0.92], 0.11, 0.028, 'sawtooth', i * 0.125); }
  }
}
