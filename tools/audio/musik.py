"""Musik "Keliling Garut": gubahan sendiri, akustik santai. Melodinya pentatonis (C D E G A, dekat dengan rasa salendro) di atas akor
mayor yang hangat, dimainkan dengan rekaman alat musik VCSL (CC0) dan bas, pad, serta tabuh lembut buatan sendiri.
python musik.py <folder VCSL> <keluar> [lagu...]"""
import glob, os, re, subprocess, sys
import numpy as np
import soundfile as sf
V, OUT = sys.argv[1], sys.argv[2]
SR = 44100
N = {n: i for i, n in enumerate(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'])}
rng = np.random.default_rng(11)
hz = lambda n: 440 * 2 ** ((n - 69) / 12)


def nn(t):
    m = re.fullmatch(r'([A-G]#?)(-?\d)', t)
    return N[m[1]] + 12 * (int(m[2]) + 1)


def load(f):
    x, sr = sf.read(f, dtype='float32', always_2d=True)
    x = x.mean(1)
    if sr != SR:
        x = np.interp(np.arange(0, len(x), sr / SR), np.arange(len(x)), x).astype('f4')
    k = np.argmax(np.abs(x) > np.abs(x).max() * .02)
    return x[max(k - 100, 0):]


def nada(x):
    """Nada dasar rekaman (nomor MIDI, pecahan), dari autokorelasi."""
    y = x[int(.08 * SR):int(.08 * SR) + 24576]
    if len(y) < 6000:
        y = x[:24576]
    y = y * np.hanning(len(y)); m = 1 << 17
    a = np.fft.irfft(np.abs(np.fft.rfft(y, m)) ** 2)[:SR // 45]
    a /= a[0]; lo = SR // 2600
    k0 = lo + int(np.argmax(a[lo:] < 0)) if (a[lo:] < 0).any() else lo
    best = a[k0:].max(); k = k0 + int(np.argmax(a[k0:] > best * .9))
    while k + 1 < len(a) and a[k + 1] > a[k]:
        k += 1
    if 0 < k < len(a) - 1:
        u, v, w = a[k - 1], a[k], a[k + 1]; k = k + .5 * (u - w) / (u - 2 * v + w)
    return 69 + 12 * np.log2(SR / k / 440) if k > 0 else np.nan


class Inst:
    """Alat bernada: oktafnya dicocokkan dari bunyi rekamannya, bukan dari nama berkas; kerasnya disamakan antar rekaman."""
    def __init__(self, pat, gain, pick='', lp=0, attack=.004):
        F = sorted(f for f in glob.glob(f'{V}/{glob.escape(pat)}/**/*.wav', recursive=True) if re.search(pick, os.path.basename(f)))
        assert F, pat
        self.m, self.gain, self.attack = {}, gain, attack
        rows = []
        for f in F:
            g = re.search(r'(?:^|_)([A-Ga-g]#?)(\d)(?=_)', os.path.basename(f))
            x = load(f); p = nada(x); want = N[g[1].upper()] + 12 * (int(g[2]) + 1); rows.append((f, x, p, want))
        shift = 12 * round(float(np.nanmedian([(p - w) / 12 for _, _, p, w in rows])))
        for f, x, p, w in rows:
            w += shift; off = p - w
            if not abs(off) < .8:
                off = 0.
            if lp:
                q = np.fft.rfft(x); h = np.fft.rfftfreq(len(x), 1 / SR); x = np.fft.irfft(q / (1 + (h / lp) ** 4) ** .5, len(x)).astype('f4')
            r = np.sqrt((x[:int(.5 * SR)] ** 2).mean())
            self.m.setdefault(w, []).append((x / r * .1, off))
        print(f'  {pat.split("/")[-1] or pat}: {min(self.m)}-{max(self.m)}, geser oktaf {shift // 12}, sumbang rata-rata {np.mean([abs(o) for v in self.m.values() for _, o in v]) * 100:.0f} sen')

    def note(self, n, dur, vel=1., rel=.3, vib=0.):
        k = min(self.m, key=lambda q: abs(q - n)); x, off = self.m[k][int(rng.integers(len(self.m[k])))]
        L = int((dur + rel) * SR); t = np.arange(L) / SR
        cents = (n - k - off) * 100 + rng.normal(0, 1.5) + vib * np.sin(2 * np.pi * 4.8 * t) * np.clip((t - .35) / .5, 0, 1)
        p = np.cumsum(2 ** (cents / 1200))
        if p[-1] > len(x) - 2 and vib:
            a, b = int(len(x) * .4), int(len(x) * .7); o = p > b; p[o] = a + (p[o] - b) % (b - a)
        y = np.interp(p, np.arange(len(x)), x, right=0)
        env = np.minimum(1, t / self.attack) * np.where(t > dur, np.exp(-(t - dur) / (rel / 4)), 1) * np.clip((L - np.arange(L)) / 400, 0, 1)
        return (y * env * self.gain * vel).astype('f4')


class Hit:
    def __init__(self, pat, gain, pick='', lp=0):
        F = sorted(f for f in glob.glob(f'{V}/{glob.escape(pat)}/**/*.wav', recursive=True) if re.search(pick, os.path.basename(f)))[:8]
        assert F, pat
        self.x = []
        for f in F:
            x = load(f)[:int(3.5 * SR)]
            if lp:
                x = np.fft.irfft(np.fft.rfft(x) / (1 + (np.fft.rfftfreq(len(x), 1 / SR) / lp) ** 4) ** .5, len(x))
            self.x.append((x / np.abs(x).max()).astype('f4'))
        self.gain = gain

    def hit(self, vel=1., long=.6, pitch=1.):
        x = self.x[int(rng.integers(len(self.x)))]; n = min(int(long * SR), int(len(x) / pitch) - 1)
        y = np.interp(np.arange(n) * pitch, np.arange(len(x)), x)
        return (y * self.gain * vel * np.clip((n - np.arange(n)) / (.1 * SR), 0, 1)).astype('f4')


def bass(n, dur, vel=1.):
    t = np.arange(int((dur + .12) * SR)) / SR; f = hz(n)
    y = np.sin(2 * np.pi * f * t) + .5 * np.sin(4 * np.pi * f * t) * np.exp(-t * 3) + .2 * np.sin(6 * np.pi * f * t) * np.exp(-t * 6)
    return (y * np.minimum(1, t / .012) * np.exp(-t * .55) * np.clip((dur + .12 - t) / .12, 0, 1) * .082 * vel).astype('f4')


def pad(notes, dur, vel=1.):
    """Alunan lembut: gelombang bulat yang sedikit saling bergeser, naik turun pelan."""
    t = np.arange(int((dur + 1.2) * SR)) / SR; y = np.zeros((len(t), 2), 'f8')
    for n in notes:
        for c, d in ((0, -4), (1, 4)):
            f = hz(n) * 2 ** (d / 1200); y[:, c] += sum(a * np.sin(2 * np.pi * f * h * t + n * h + c) for h, a in ((1, 1), (2, .22), (3, .07)))
    e = np.minimum(1, t / .9) * np.clip((dur + 1.2 - t) / 1.2, 0, 1)
    return (y * (e * e * (3 - 2 * e))[:, None] * .013 * vel).astype('f4')


def kick(vel=1.):
    t = np.arange(int(.32 * SR)) / SR
    return (np.sin(2 * np.pi * (48 * t + 3.2 * (1 - np.exp(-t * 26)))) * np.exp(-t * 11) * np.minimum(1, t / .003) * .19 * vel).astype('f4')


S = 'Idiophones/Struck Idiophones/'
print('alat:')
harpa = Inst('Chordophones/Composite Chordophones/Folk Harp', .62)
petik = Inst('Chordophones/Composite Chordophones/Strumstick/Finger', .42, lp=9000)
ep = Inst('Electrophones/TX81Z/FM Piano', .50, 'vl1', lp=5000)
piano = Inst('Chordophones/Zithers/Upright Piano, Yamaha/Sustains', .72, lp=9000)
suling = Inst('Aerophones/Edge-blown Aerophones/Baroque Tenor Recorder/SusVib', .50, lp=5500, attack=.05)
kacapi = Inst('Chordophones/Zithers/Dan Tranh/Normal', .34, lp=9000)
kalimba = Inst('Idiophones/Plucked Idiophones/Kalimba, Kenya', .50, lp=9000)
marimba = Inst(S + 'Marimba', .62, 'med')
genta = Inst(S + 'Hand Chimes', .34, lp=8000)
rim = Hit('Membranophones/Struck Membranophones/Snare Drum, Rope Tension', .12, 'sidestick', 7000)
cajon = Hit(S + 'Cajon', .20, r'hit2.*_mp', 7000)
kocok = Hit(S + 'Shaker, Small', .085, 'Double', 11000)
congo = Hit('Membranophones/Struck Membranophones/Conga', .15, 'HitN', 7000)

# Akor: nada bas dan susunan tangan kanan yang bergerak sedekat mungkin.
AK = {'C': ('C2', ['E3', 'G3', 'D4', 'G4']), 'CM': ('C2', ['E3', 'G3', 'B3', 'D4']), 'Em': ('E2', ['D3', 'G3', 'B3', 'D4']), 'F': ('F2', ['E3', 'A3', 'C4', 'G4']), 'FM': ('F2', ['C3', 'E3', 'A3', 'C4']),
      'G': ('G2', ['D3', 'G3', 'B3', 'E4']), 'Gs': ('G2', ['C3', 'F3', 'A3', 'D4']), 'Am': ('A2', ['E3', 'G3', 'C4', 'E4']), 'Dm': ('D2', ['F3', 'A3', 'C4', 'E4'])}
AK = {k: (nn(b), [nn(q) for q in v]) for k, (b, v) in AK.items()}


class Song:
    def __init__(self, bpm, bars, beats=4, tail=5., swing=0.):
        self.b = 60 / bpm; self.beats = beats; self.len = bars * beats * self.b; self.bars = bars; self.swing = swing
        self.dry = np.zeros((int((self.len + tail) * SR), 2), 'f4'); self.wet = np.zeros_like(self.dry); self.lead = np.zeros(len(self.dry), 'f4'); self.roll = []

    def put(self, y, beat, pan=0., send=.22, human=.004, lead=False):
        f = beat % 1
        if self.swing and abs(f - .5) < .01:
            beat += self.swing
        i = max(int((beat * self.b + rng.normal(0, human)) * SR), 0); n = min(len(y), len(self.dry) - i)
        if n <= 0:
            return
        s = y[:n] if y.ndim == 2 else y[:n, None] * np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)], 'f4')
        self.dry[i:i + n] += s; self.wet[i:i + n] += s * send
        if lead:
            self.lead[i:i + n] += s.mean(1)

    def lagu(self, bar, tune, inst, vel=.8, oct=0, pan=0., send=.4, legato=.96, vib=0., echo=None):
        """tune: "E5 1.5 D5 .5 - 1"; tanda - berarti diam."""
        q = tune.split(); t = bar * self.beats
        for a, l in zip(q[::2], q[1::2]):
            l = float(l)
            if a != '-':
                n = nn(a) + oct; long = l * self.b * legato; self.roll.append((t, l, n))
                v = vel * (1.06 if (t % self.beats) == 0 else .95) * rng.uniform(.96, 1.04)
                self.put(inst.note(n, long, v, .22 if vib else .7, vib=vib if l >= 1 else 0), t, pan, send, lead=True)
                if echo:
                    self.put(echo.note(n + 12, long, v * .28, .7), t, -pan - .3, send + .15)
            t += l
        assert abs((t - bar * self.beats) % self.beats) < 1e-6, (tune, t)

    def bas(self, bar, ak, pola, vel=1.):
        r = AK[ak][0]
        for b, l, n in pola:
            self.put(bass(r + n, l * self.b * .95, vel), bar * self.beats + b, 0, .03)

    def rata(self, bar, ak, inst, pola, vel=.4, pan=0., dur=1.6, oct=0, send=.28):
        """Petikan: daftar (ketukan, nada ke- di akor, keras)."""
        v = [AK[ak][0] + 12] + AK[ak][1]
        for b, k, g in pola:
            self.put(inst.note(v[k % 5] + 12 * (k // 5) + oct, dur, vel * g * rng.uniform(.92, 1.06), .8), bar * self.beats + b, pan, send)

    def akor(self, bar, ak, inst, vel=.35, at=0., dur=3.6, pan=0., send=.3):
        for i, n in enumerate(AK[ak][1]):
            self.put(inst.note(n, dur * self.b, vel, .9), bar * self.beats + at + i * .018, pan + (i - 1.5) * .12, send)

    def pad(self, bar, ak, vel=1., bars=1):
        self.put(pad([n + (12 if n < 55 else 0) for n in AK[ak][1]], bars * self.beats * self.b, vel), bar * self.beats, 0, .5, 0)

    def tabuh(self, bar, vel=1., isi=False):
        o = bar * self.beats
        for b, v in ((0, 1), (1.5, .45), (2.5, .8)):
            self.put(kick(vel * v), o + b, 0, .03)
        for b in (1, 3):
            self.put(rim.hit(vel, .3), o + b, .08, .3); self.put(cajon.hit(vel * .55, .4), o + b, -.05, .15)
        for k in range(8):
            self.put(kocok.hit(vel * (1 if k % 2 else .55), .22), o + k * .5, .35, .1)
        for b, p, v in ((.5, 1.1, .3), (1.75, 1.3, .35), (3.5, 1.0, .4)) + (((3.25, 1.35, .4), (3.75, 1.2, .5)) if isi else ()):
            self.put(congo.hit(vel * v, .5, p), o + b, -.35, .2)

    def save(self, name, lufs, kbps=112):
        n = int(2.4 * SR); t = np.arange(n) / SR; ir = rng.normal(0, 1, (n, 2)) * (np.exp(-t / .5) * np.minimum(1, t / .012))[:, None]
        for c in range(2):
            f = np.fft.rfft(ir[:, c]); q = np.fft.rfftfreq(n, 1 / SR); ir[:, c] = np.fft.irfft(f / (1 + (q / 4500) ** 2) * (q > 220), n)
        ir /= np.sqrt((ir ** 2).sum(0)); m = len(self.wet) + n
        wet = np.stack([np.fft.irfft(np.fft.rfft(self.wet[:, c], m) * np.fft.rfft(ir[:, c], m), m)[:len(self.wet)] for c in range(2)], 1)
        x = (self.dry + wet * .7).astype('f8')
        g = np.fft.rfftfreq(len(x), 1 / SR); pita = (g > 300) & (g < 4000); e = lambda y: (np.abs(np.fft.rfft(y)[pita]) ** 2).sum(); lagu = 10 * np.log10(e(self.lead) / e(self.dry.mean(1) - self.lead))
        f = np.fft.rfftfreq(len(x), 1 / SR); eq = (f > 34) * (1 + .12 * np.exp(-((np.log2(np.maximum(f, 1) / 180)) ** 2) / 2)) * (1 + .95 / (1 + (2300 / np.maximum(f, 1)) ** 2)) / (1 + (f / 14000) ** 4) ** .5
        x = np.stack([np.fft.irfft(np.fft.rfft(x[:, c]) * eq, len(x)) for c in range(2)], 1)
        x[-int(.8 * SR):] *= np.linspace(1, 0, int(.8 * SR))[:, None] ** 2
        x /= np.abs(x).max()
        def ukur(y):
            sf.write(f'{OUT}/_.wav', y, SR); r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', f'{OUT}/_.wav', '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
            return float(re.findall(r'I:\s+(-?[\d.]+) LUFS', r)[-1]), float(re.findall(r'LRA:\s+(-?[\d.]+) LU', r)[-1])
        i, lra = ukur(x * .5); lufs, want = -20, lufs; x = x * .5 * 10 ** ((lufs - i) / 20); peak = np.abs(x).max()
        x = np.where(np.abs(x) > .6, np.sign(x) * (.6 + .34 * np.tanh((np.abs(x) - .6) / .34)), x)  # puncak dibulatkan, tidak dipotong
        sf.write(f'{OUT}/_.wav', x, SR)
        # Untuk pengeras suara HP yang tidak mengeluarkan nada di bawah ±450 Hz: nada bas diberi kelipatan supaya tetap terasa, badan
        # bunyi di 700-3500 Hz diangkat, lalu keras-lembutnya dirapatkan dan dibatasi sebelum mencapai keras yang diminta.
        low = np.stack([np.fft.irfft(np.fft.rfft(x[:, c]) * (f < 220), len(x)) for c in range(2)], 1); rich = np.tanh(low * 7) * .16
        rich = np.stack([np.fft.irfft(np.fft.rfft(rich[:, c]) * ((f > 260) & (f < 1600)), len(x)) for c in range(2)], 1); sf.write(f'{OUT}/_.wav', (x + rich) * .7, SR)
        chain = f'highpass=f=48,equalizer=f=170:t=q:w=0.9:g=-2.5,equalizer=f=1100:t=q:w=0.7:g=3.5,equalizer=f=2800:t=q:w=0.8:g=3.5,highshelf=f=7500:g=2.5,acompressor=threshold=-24dB:ratio=2.6:attack=18:release=220:makeup=2'
        r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', f'{OUT}/_.wav', '-af', chain + ',ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
        lufs = want; up = lufs - float(re.findall(r'I:\s+(-?[\d.]+) LUFS', r)[-1])
        for _ in range(2):  # pembatas menurunkan sedikit kerasnya: diukur lalu dikejar sekali lagi
            last = chain + f',volume={up:.2f}dB,alimiter=limit=0.89:attack=4:release=90:level=false'
            r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', f'{OUT}/_.wav', '-af', last + ',ebur128', '-f', 'null', '-'], capture_output=True, text=True).stderr
            up += lufs - float(re.findall(r'I:\s+(-?[\d.]+) LUFS', r)[-1])
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f'{OUT}/_.wav', '-af', last, '-ar', '44100', '-b:a', f'{kbps}k', f'{OUT}/{name}.mp3'], check=True); os.remove(f'{OUT}/_.wav')
        # Pemeriksaan: nada melodi yang bertabrakan setengah laras dengan akor pada ketukan kuat, dan sebaran warna bunyi.
        P = np.abs(np.fft.rfft(x.mean(1))) ** 2; tot = P.sum(); part = [P[(f >= a) & (f < b)].sum() / tot * 100 for a, b in ((0, 120), (120, 500), (500, 2000), (2000, 6000), (6000, 22050))]
        print(f'{name}: {self.len:.4f} dtk, melodi {lagu:+.1f} dB, puncak {peak:.2f}, LRA {lra:.1f}, energi% <120 {part[0]:.0f} | -500 {part[1]:.0f} | -2k {part[2]:.0f} | -6k {part[3]:.1f} | >6k {part[4]:.2f}', flush=True)

    def tabrak(self, ch):
        bad = []
        for t, l, n in self.roll:
            tones = AK[ch[int(t // self.beats) % len(ch)]][1]
            if l >= 1 and t % 1 == 0 and any((n - c) % 12 in (1, 11) and abs(n - c) < 9 for c in tones):
                bad.append((t, n))
        if bad:
            print('  sumbang:', bad)


ARP = [(0, 0, 1), (.5, 1, .6), (1, 2, .7), (1.5, 3, .6), (2, 4, .85), (2.5, 3, .55), (3, 2, .7), (3.5, 1, .5)]
A = 'E5 1.5 D5 .5 C5 1 A4 1  G4 2 A4 1 C5 1  E5 1.5 G5 .5 E5 1 D5 1  C5 3 - 1  A4 1 C5 1 D5 1 E5 1  D5 2 G4 1 A4 1  C5 1.5 D5 .5 E5 1 D5 1  C5 3 - 1'
B = 'G5 1.5 E5 .5 D5 1 C5 1  D5 2 E5 1 G5 1  E5 1.5 D5 .5 G4 2  A4 3 - 1  A4 .5 C5 .5 D5 1 E5 1 G5 1  A5 1.5 G5 .5 E5 1 D5 1  E5 1 D5 1 C5 2  C5 3 - 1'
CA = ['FM', 'G', 'Em', 'Am', 'F', 'G', 'C', 'C']


def tema():
    """Pulang kampung: tenang di awal, lalu suling dan tabuh masuk, dan melebar di bagian kedua."""
    s = Song(88, 32)
    for b in range(32):
        k = CA[b % 8]; s.rata(b, k, harpa, ARP, .40, -.22); s.pad(b, k, .7 if b < 8 else 1.)
        s.bas(b, k, [(0, 1.9, 0), (2, 1.4, 0), (3.5, .5, 7)] if b >= 8 else [(0, 3.6, 0)], .9)
        if b >= 8:
            s.tabuh(b, .75 if b < 16 else .95, b % 8 == 7); s.akor(b, k, ep, .20, 1); s.akor(b, k, ep, .15, 2.5, 1.2)
        if b >= 16:
            s.rata(b, k, petik, [(0, 1, .8), (.75, 3, .5), (1.5, 2, .6), (2.25, 4, .5), (3, 3, .6)], .30, .4)
    s.lagu(0, A, piano, .55, 0, .1, .45); s.lagu(8, A, suling, .62, 0, .12, .5, vib=9, echo=None); s.lagu(16, B, suling, .64, 0, .12, .5, vib=9); s.lagu(16, B, piano, .28, -12, -.2, .4)
    s.lagu(24, A, suling, .64, 0, .12, .5, vib=9); s.lagu(24, A, kalimba, .26, 12, -.35, .5)
    s.tabrak(CA); s.save('tema', -14, 128)


def jelajah():
    """Ngurilingan Garut: cerah dan berjalan terus. Kacapi dan petikan di kiri-kanan, suling membawa lagunya."""
    s = Song(100, 32, swing=.03); CA1 = ['C', 'Em', 'F', 'G', 'Am', 'Em', 'F', 'G']; CB1 = ['Am', 'Em', 'F', 'G', 'Am', 'Em', 'F', 'C']; ch = CA1 * 2 + CB1 + CA1
    J1 = 'G4 .5 A4 .5 C5 1 E5 1 D5 1  C5 .5 D5 .5 E5 1 G4 2  A4 .5 C5 .5 D5 1 C5 1 A4 1  G4 1 A4 1 D5 2  E5 1 G5 1 E5 .5 D5 .5 C5 1  D5 1 E5 1 G4 2  A4 1 C5 1 D5 .5 E5 .5 D5 1  D5 1 C5 .5 A4 .5 G4 2'
    J2 = 'G5 1.5 E5 .5 G5 1 A5 1  G5 1 E5 1 D5 2  C5 1 D5 1 E5 1 G5 1  D5 3 - 1  G5 1.5 E5 .5 G5 1 A5 1  G5 1 E5 1 D5 2  A4 1 C5 1 E5 1 D5 1  C5 3 - 1'
    for b in range(32):
        k = ch[b]; full = b >= 8
        s.rata(b, k, kacapi, [(0, 1, .9), (.5, 3, .6), (1, 4, .7), (1.5, 2, .6), (2, 3, .8), (2.5, 4, .6), (3, 2, .7), (3.5, 3, .6)], .50, -.38, .9, 12, .25)
        s.rata(b, k, petik, [(.5, 2, .9), (.52, 3, .8), (1.5, 2, .7), (1.52, 4, .7), (2.5, 2, .9), (2.52, 3, .8), (3.5, 3, .8), (3.52, 4, .8)], .40, .38, .35)
        s.bas(b, k, [(0, .9, 0), (1.5, .45, 7), (2, .9, 0), (3.5, .45, 12)], 1.); s.pad(b, k, .55)
        s.tabuh(b, .95 if full else .8, b % 8 == 7); s.akor(b, k, ep, .17, 0, 1.6)
        for q in (1, 3):
            s.put(rim.hit(.5, .15), b * 4 + q + .75, .2, .2)
    s.lagu(0, J1, marimba, .60, 12, .1, .3); s.lagu(0, J1, kalimba, .28, 12, -.25, .35)
    s.lagu(8, J1, suling, .80, 0, .08, .4, vib=8); s.lagu(8, J1, kalimba, .28, 12, -.3, .4)
    s.lagu(16, J2, suling, .80, 0, .08, .4, vib=8); s.lagu(16, J2, marimba, .36, 0, -.25, .35)
    s.lagu(24, J1, suling, .80, 0, .08, .4, vib=8); s.lagu(24, J1, harpa, .36, 12, -.25, .4); s.lagu(24, J1, kalimba, .22, 12, .35, .4)
    s.tabrak(ch); s.save('jelajah', -14.5, 128)


def motor():
    """Di atas motor Bapa: lebih kencang, tabuhnya mendorong, lagunya gampang disenandungkan."""
    s = Song(118, 32, tail=4); C = ['F', 'G', 'Em', 'Am']
    M1 = 'A4 .5 C5 .5 A4 .5 C5 .5 D5 1 C5 1  D5 .5 E5 .5 D5 .5 C5 .5 D5 2  E5 .5 G5 .5 E5 .5 D5 .5 E5 1 G4 1  A4 1.5 C5 .5 A4 2'
    M2 = 'C5 1 D5 .5 E5 .5 G5 1 E5 1  D5 1 E5 .5 D5 .5 G4 2  G5 1 E5 .5 D5 .5 E5 1 D5 1  C5 1 A4 1 A4 2'
    for b in range(32):
        k = C[b % 4]
        s.rata(b, k, petik, [(i * .5, [1, 3, 2, 4, 1, 3, 2, 4][i], .95 if i % 2 == 0 else .65) for i in range(8)], .46, .35, .32)
        s.rata(b, k, kacapi, [(0, 1, .9), (.75, 3, .6), (1.5, 4, .8), (2.5, 2, .7), (3.25, 3, .6)], .46, -.35, .7, 12)
        s.bas(b, k, [(0, .45, 0), (.5, .45, 0), (1, .45, 7), (1.5, .45, 0), (2, .45, 0), (2.5, .45, 12), (3, .45, 7), (3.5, .45, 0)], .9); s.pad(b, k, .5); s.akor(b, k, ep, .18, .5, .4); s.akor(b, k, ep, .18, 2.5, .4)
        for q in range(4):
            s.put(kick(.95), b * 4 + q, 0, .02); s.put(kocok.hit(1., .16), b * 4 + q + .5, .3, .1); s.put(kocok.hit(.5, .12), b * 4 + q + .25, .3, .1)
        for q in (1, 3):
            s.put(rim.hit(1.1, .3), b * 4 + q, .1, .25); s.put(cajon.hit(.9, .35), b * 4 + q, -.1, .15)
        for q, p in ((.75, 1.2), (2.75, 1.3), (3.5, 1.)) + (((3.25, 1.15), (3.75, 1.35)) if b % 4 == 3 else ()):
            s.put(congo.hit(.6, .4, p), b * 4 + q, -.35, .2)
    for at, h, i, v in ((0, M1, marimba, .6), (4, M1, suling, .76), (8, M2, suling, .78), (12, M2, suling, .78), (16, M1, marimba, .6), (20, M1, suling, .76), (24, M2, suling, .8), (28, M2, suling, .8)):
        s.lagu(at, h, i, v, 12 if i is marimba else 0, .1, .32, vib=7 if i is suling else 0)
        if at >= 4:
            s.lagu(at, h, kalimba, .30, 12, -.3, .35)
    s.tabrak(C); s.save('motor', -14, 128)


def sore():
    """Jalan-jalan sore: tempo malas dan piano listrik, tapi lagunya tidak pernah berhenti."""
    s = Song(84, 24, swing=.06); C = ['CM', 'Em', 'FM', 'Gs', 'CM', 'Am', 'Dm', 'G']
    J = 'G4 1 E4 .5 G4 .5 A4 1 G4 1  E4 1.5 G4 .5 D5 2  C5 1 A4 .5 C5 .5 D5 1 C5 1  A4 1.5 G4 .5 D5 2  E5 1 D5 .5 C5 .5 G4 1 A4 1  C5 1.5 D5 .5 E5 2  D5 1 A4 .5 C5 .5 D5 1 E5 1  D5 1 E5 .5 D5 .5 G4 2'
    for b in range(24):
        k = C[b % 8]; s.akor(b, k, ep, .32, 0, 2.3); s.akor(b, k, ep, .24, 2.5, 1.3); s.pad(b, k, .6)
        s.bas(b, k, [(0, 1.4, 0), (1.5, .9, 0), (3, .9, 7)], .95); s.tabuh(b, .85, b % 8 == 7)
        s.rata(b, k, harpa, [(0, 1, .7), (.5, 2, .5), (1, 3, .6), (2, 4, .7), (2.5, 3, .5), (3, 2, .5)], .36, -.32); s.rata(b, k, petik, [(.5, 3, .7), (1.75, 4, .6), (2.5, 3, .7), (3.5, 6, .5)], .30, .36)
    s.lagu(0, J, suling, .78, 0, .08, .42, vib=8); s.lagu(0, J, kalimba, .28, 12, -.3, .45); s.lagu(8, J, piano, .58, 12, .1, .4); s.lagu(8, J, kalimba, .26, 12, -.3, .45); s.lagu(16, J, suling, .80, 0, .08, .42, vib=8); s.lagu(16, J, harpa, .36, 12, -.25, .45)
    s.tabrak(C); s.save('sore', -15, 128)


def malam():
    s = Song(60, 16, tail=6); C = ['Am', 'FM', 'C', 'G'] * 2
    M = 'E5 2 C5 1 A4 1  A4 3 - 1  G4 1 E5 2 D5 1  D5 3 - 1  E5 2 G5 1 E5 1  C5 2 A4 2  G4 1 A4 1 C5 1 D5 1  D5 1 G4 3'
    for b in range(16):
        k = C[b % 8]; s.pad(b, k, 1.25); s.bas(b, k, [(0, 3.8, 0)], .7); s.rata(b, k, harpa, [(0, 0, .9), (1, 2, .6), (1.5, 3, .45), (2, 4, .7), (3, 3, .5)], .36, -.25, 2.6, send=.45)
        if b >= 8:
            s.akor(b, k, ep, .16, 0, 3.6)
    s.lagu(0, M, piano, .46, 0, .1, .6); s.lagu(8, M, suling, .46, 0, .1, .65, vib=8); s.lagu(12, '- 3 G5 1  E5 4  - 3 E5 1  D5 4', genta, .16, 12, -.35, .7)
    s.tabrak(C); s.save('malam', -16)


def rumah():
    s = Song(84, 24, 3); C = ['C', 'Em', 'F', 'G', 'Am', 'F', 'Dm', 'G']
    M = 'G4 2 E4 1  G4 2 D5 1  C5 2 A4 1  G4 3  C5 2 E5 1  A4 2 C5 1  D5 2 A4 1  G4 3'
    for b in range(24):
        k = C[b % 8]; s.rata(b, k, harpa, [(0, 0, 1), (1, 2, .6), (1.5, 3, .5), (2, 4, .65)], .40, -.2, 1.9); s.bas(b, k, [(0, 2.7, 0)], .65); s.pad(b, k, .8)
        if b >= 8:
            s.akor(b, k, ep, .17, 1, 1.6)
    s.lagu(0, M, kalimba, .46, 12, .15, .45); s.lagu(8, M, piano, .50, 0, .1, .45); s.lagu(16, M, suling, .48, 12, .1, .5, vib=8); s.lagu(16, M, kalimba, .2, 24, -.3, .5)
    s.tabrak(C); s.save('rumah', -16)


def kilat():
    """Balapan dan kejar-kejaran: cepat dan riang, tabuhnya tetap empuk."""
    s = Song(124, 32, tail=3); C = ['Am', 'FM', 'C', 'G']
    H = 'A4 .5 C5 .5 E5 1 D5 .5 C5 .5 D5 1  C5 1.5 A4 .5 C5 2  G4 .5 C5 .5 E5 1 G5 1 E5 1  D5 2 - 2'
    H2 = 'E5 .5 E5 .5 G5 1 E5 .5 D5 .5 E5 1  C5 1.5 D5 .5 E5 2  G5 1 E5 .5 D5 .5 C5 1 D5 1  D5 1 E5 1 D5 2'
    for b in range(32):
        k = C[b % 4]; s.rata(b, k, harpa, [(i * .5, [0, 2, 3, 4, 2, 3, 4, 3][i], .9 if i % 2 == 0 else .6) for i in range(8)], .40, -.25, .5, send=.15)
        s.bas(b, k, [(0, .7, 0), (.75, .5, 0), (1.5, .8, 12), (2.5, .7, 0), (3.5, .45, 7)], .95); s.pad(b, k, .6); s.akor(b, k, ep, .20, .5, .4); s.akor(b, k, ep, .20, 2.5, .4)
        for q in range(4):
            s.put(kick(.8), b * 4 + q, 0, .02); s.put(kocok.hit(1., .18), b * 4 + q + .5, .3, .1)
        for q in (1, 3):
            s.put(rim.hit(1., .3), b * 4 + q, .1, .25); s.put(cajon.hit(.7, .35), b * 4 + q, -.1, .15)
        if b % 2:
            for q, p in ((2.75, 1.3), (3.25, 1.15), (3.75, 1.)):
                s.put(congo.hit(.55, .4, p), b * 4 + q, -.35, .2)
    for at, h, i, v in ((4, H, marimba, .54), (8, H, suling, .56), (12, H2, suling, .58), (16, H, marimba, .54), (20, H2, marimba, .54), (24, H, suling, .58), (28, H2, suling, .58)):
        s.lagu(at, h, i, v, 0, .12, .35, vib=7 if i is suling else 0)
        if at >= 16:
            s.lagu(at, h, kalimba, .22, 12, -.35, .4)
    s.tabrak(C); s.save('kilat', -13.5)


def tegang():
    """Menyelinap: pelan-pelan dan sedikit jenaka."""
    s = Song(92, 16, tail=4); C = ['Am', 'Am', 'Dm', 'Am', 'FM', 'Dm', 'Am', 'G']
    for b in range(16):
        k = C[b % 8]; r = AK[k][0]; s.pad(b, k, .9)
        for q, n, v in ((0, 0, 1), (1, 7, .6), (1.5, 12, .5), (2, 0, .8), (3, 7, .6), (3.5, 10 if k in ('Am', 'Dm') else 9, .45)):
            s.put(marimba.note(r + 12 + n, .28, .62 * v, .25), b * 4 + q, -.1, .25)
        s.put(kick(.7), b * 4, 0, .05); s.put(kick(.45), b * 4 + .35, 0, .05); s.put(rim.hit(.5, .2), b * 4 + 2, .3, .35)
        for q in (.5, 1.5, 2.5, 3.5):
            s.put(kocok.hit(.6, .15), b * 4 + q, .35, .2)
    T = '- 2 A4 .5 C5 .5 E5 1  - 4  - 2 D5 .5 C5 .5 A4 1  - 4  - 2 C5 .5 D5 .5 E5 1  D5 1 - 3  - 2 C5 .5 A4 .5 G4 1  A4 1 - 3'
    s.lagu(0, T, kacapi, .78, 0, .2, .5); s.lagu(8, T, kacapi, .72, 0, .2, .5); s.lagu(8, T, genta, .16, 12, -.35, .6)
    s.tabrak(C); s.save('tegang', -16)


def sukses():
    s = Song(104, 2, tail=3.5)
    for i, a in enumerate(['G4', 'C5', 'E5', 'G5']):
        s.put(harpa.note(nn(a), 1.2, .6, .8), i * .25, -.3 + i * .2, .4); s.put(kalimba.note(nn(a) + 12, .8, .3, .6), i * .25, .3, .4)
    s.akor(0, 'C', piano, .38, 1, 4, 0, .45); s.pad(0, 'C', 1.2); s.put(bass(nn('C2'), 2, .9), 1, 0, .05); s.lagu(0, '- 1 G5 1 E5 .5 G5 1.5  C5 2 - 2', suling, .6, 0, .1, .5, vib=8); s.put(kick(.8), 1, 0, .05)
    s.save('sukses', -14.5)


def logo():
    s = Song(88, 2, tail=5)
    for i, a in enumerate(['C3', 'G3', 'D4', 'E4', 'G4', 'C5', 'D5', 'E5']):
        s.put(harpa.note(nn(a), 2.6, .42 + i * .03, 1.), i * .19, -.4 + i * .1, .5)
    s.pad(0, 'C', 1.3, 2); s.put(bass(nn('C2'), 4, .9), 1.5, 0, .05); s.lagu(0, '- 1.5 E5 1 D5 .5 C5 .5 A4 .5  G4 1 C5 3', suling, .66, 0, .1, .55, vib=9); s.akor(1, 'C', piano, .34, 1, 5, 0, .5)
    s.save('logo', -14.5)


os.makedirs(OUT, exist_ok=True)
for n in sys.argv[3:] or ['tema', 'jelajah', 'motor', 'sore', 'malam', 'rumah', 'kilat', 'tegang', 'sukses', 'logo']:
    globals()[n]()
