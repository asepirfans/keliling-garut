"""Susun tekstur kota: muka bangunan per petak 3 x 3,2 m, atap, jalan, dan papan nama. Bahan foto: Poly Haven (CC0).

Keluaran (tiap lapis satu kotak, ditumpuk ke bawah):
  kota-warna.webp  RGB albedo
  kota-detail.webp RG normal, B kekasaran
  kota-masker.png  R boleh diwarnai, G menyala malam hari, B kedalaman (0,5 = muka tembok, 1 = 15 cm menonjol)
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy.ndimage import gaussian_filter

PH, OUT, N = sys.argv[1], sys.argv[2], 512
M = N / 3.0  # piksel per meter pada petak dinding
rng = np.random.default_rng(5)
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'


def ph(name, crop=1.0, size=N, turn=False):
    """albedo, normal, kasar dari Poly Haven; crop = bagian ubin yang dipakai (1 = utuh, tetap menyambung)."""
    out = []
    for s in ('diff', 'nor', 'rough'):
        p = f'{PH}/{name}_{s}.jpg'
        im = Image.open(p).convert('RGB') if os.path.exists(p) else Image.new('RGB', (1024, 1024), (128, 128, 255) if s == 'nor' else (200,) * 3)
        if turn:
            im = im.rotate(90)
        w = int(im.width * crop)
        out.append(np.asarray(im.crop((0, 0, w, w)).resize((size, size), Image.LANCZOS), float) / 255)
    return out[0], out[1], out[2][..., 0]


class Tile:
    def __init__(self, base, tint=1.0, gain=1.0):
        a, n, r = base
        self.a, self.r = np.clip(a * gain, 0, 1).copy(), r.copy()
        self.n = n[..., :2] * 2 - 1
        self.n[..., 1] *= 1
        self.h = np.zeros((N, N))
        self.t, self.e = np.full((N, N), tint), np.zeros((N, N))

    def box(self, x0, y0, x1, y1):
        """Meter dari kiri bawah menjadi irisan piksel."""
        return slice(int(N - y1 / 3.2 * N), int(N - y0 / 3.2 * N)), slice(int(x0 * M), int(x1 * M))

    def fill(self, b, color=None, tex=None, h=None, rough=None, tint=0.0, glow=0.0, noise=.03):
        s = self.box(*b)
        shp = self.a[s].shape
        if tex is not None:
            a, n, r = tex
            self.a[s] = a[:shp[0], :shp[1]]
            self.n[s] = n[:shp[0], :shp[1], :2] * 2 - 1
            self.r[s] = r[:shp[0], :shp[1]]
        if color is not None:
            c = np.array([int(color[i:i + 2], 16) for i in (1, 3, 5)]) / 255
            g = gaussian_filter(rng.standard_normal(shp[:2]), 6)
            g = g / (g.std() + 1e-6)
            self.a[s] = np.clip(c * (1 + noise * g[..., None] + rng.standard_normal(shp[:2])[..., None] * noise * .3), 0, 1)
            self.n[s] = 0
        if h is not None:
            self.h[s] = h
        if rough is not None:
            self.r[s] = rough
        self.t[s] = tint
        self.e[s] = glow
        return s

    def frame(self, b, w, **k):
        x0, y0, x1, y1 = b
        for q in ((x0, y0, x0 + w, y1), (x1 - w, y0, x1, y1), (x0, y1 - w, x1, y1), (x0, y0, x1, y0 + w)):
            self.fill(q, **k)

    def grime(self, amount=.5, streaks=()):
        """Noda lembap di kaki tembok dan lelehan air di bawah ambang."""
        y = np.linspace(3.2, 0, N)[:, None]
        g = gaussian_filter(rng.standard_normal((N, N)), (30, 12))
        g /= g.std()
        foot = np.clip((.55 - y + g * .16) / .5, 0, 1) * amount
        self.a = self.a * (1 - foot[..., None] * np.array([.42, .40, .46]))
        for x0, x1, top in streaks:
            xs = np.arange(N) / M
            band = np.clip(np.minimum(xs - x0, x1 - xs) / .08, 0, 1)[None, :]
            run = gaussian_filter(rng.random((1, N)), (0, 2.2)) * 2.6 - .9
            fall = np.clip((top - y) / .05, 0, 1) * np.exp(-np.clip(top - y, 0, 9) / .7)
            self.a *= 1 - (np.clip(run, 0, 1) * band * fall * .38 * (self.t > .5))[..., None]

    def done(self):
        # Bayangan halus dari perbedaan kedalaman, pengganti oklusi yang di-bake.
        h = self.h * M
        dark = np.clip(gaussian_filter(h, 7) - h, 0, 30) / 30 + np.clip(gaussian_filter(h, 2) - h, 0, 12) / 24
        drop = np.zeros_like(h)
        for k in range(1, 15):
            drop = np.maximum(drop, np.clip((np.roll(h, k, 0) - h - k * .75) / 8, 0, 1))
        self.a *= (1 - np.clip(dark * .8, 0, .6))[..., None] * (1 - drop * .42)[..., None]
        gy, gx = np.gradient(gaussian_filter(h, .7))
        n = self.n + np.stack([-gx, gy], -1) * .55
        l = np.sqrt((n ** 2).sum(-1, keepdims=True) + 1)
        return np.clip(self.a, 0, 1), n / l, np.clip(self.r, .05, 1), self.t, self.e, np.clip(.5 + self.h / .3, 0, 1)


plaster = ph('painted_plaster_wall', .75)
white = ph('white_plaster_02', .75)
moss = ph('worn_mossy_plasterwall', .9)
WALL = 1.18


def wall(mossy=.0):
    a, n, r = (q.copy() for q in plaster)
    a = a / a.mean() * .78
    b = moss[0] / moss[0].mean() * .72
    k = np.clip(gaussian_filter(rng.standard_normal((N, N)), 45) * 260 * .5 + mossy * 2 - .6, 0, 1)[..., None] * min(mossy * 2, 1)
    return a * (1 - k) + b * k, n * (1 - k) + moss[1] * k, r


GLASS = dict(color='#2c363c', rough=.08, glow=.8, noise=.16)


def window(t, x0, y0, x1, y1, panes=2, frame='#5a3a22', bars=False):
    t.fill((x0 - .07, y0 - .07, x1 + .07, y1 + .07), color=frame, h=.035, rough=.6)
    t.fill((x0, y0, x1, y1), h=-.08, **GLASS)
    w = (x1 - x0) / panes
    for i in range(panes):
        t.frame((x0 + i * w, y0, x0 + (i + 1) * w, y1), .055, color=frame, h=-.01, rough=.55)
        cx = x0 + i * w + w * .5
        if i % 2 == 0:  # gorden
            s = t.fill((x0 + i * w + .06, y0 + .06, cx + .08, y1 - .06), color='#b9ab93', h=-.10, rough=.9, glow=.5)
            t.a[s] *= (1 + .22 * np.sin(np.arange(t.a[s].shape[1]) * .55))[None, :, None]
    t.fill((x0 - .14, y0 - .15, x1 + .14, y0 - .07), color='#c9c3b7', h=.09, rough=.8, tint=.6)
    if bars:
        for x in np.arange(x0 + .1, x1, .13):
            t.fill((x, y0, x + .02, y1), color='#2a2c2f', h=.02, rough=.5)
        for y in (y0 + .3, y1 - .3):
            t.fill((x0, y, x1, y + .025), color='#2a2c2f', h=.02, rough=.5)


def door(t, x0, w=.86, color=None):
    t.fill((x0 - .08, 0, x0 + w + .08, 2.22), color='#4d3220', h=.03, rough=.6)
    pine = ph('rough_pine_door', 1, 360)
    s = t.fill((x0, .04, x0 + w, 2.12), tex=pine, h=-.05)
    if color:
        c = np.array([int(color[i:i + 2], 16) for i in (1, 3, 5)]) / 255
        l = t.a[s].mean(-1, keepdims=True)
        t.a[s] = np.clip(c * (.6 + l * 2.2), 0, 1)
    for y in (.25, 1.2):
        t.frame((x0 + .12, y, x0 + w - .12, y + .75), .05, color=color or '#6a4529', h=-.02, rough=.6)
    t.fill((x0 + w - .13, 1.0, x0 + w - .08, 1.12), color='#c9b27a', h=.03, rough=.3)
    t.fill((x0 + .05, 2.28, x0 + w - .05, 2.55), h=-.05, **GLASS)
    t.frame((x0, 2.24, x0 + w, 2.6), .05, color='#4d3220', h=.02)


def shutter(t, x0, x1, top, bottom=0., color='#7f8d92'):
    s = t.fill((x0, bottom, x1, top), tex=ph('painted_metal_shutter', .9, N), h=-.16)
    c = np.array([int(color[i:i + 2], 16) for i in (1, 3, 5)]) / 255
    l = t.a[s].mean(-1, keepdims=True)
    t.a[s] = np.clip(c * l / l.mean(), 0, 1)
    t.r[s] = .5
    t.fill((x0 - .05, top, x1 + .05, top + .28), color='#8b8f90', h=.03, rough=.5)
    for x in (x0 - .05, x1):
        t.fill((x, 0, x + .05, top), color='#6d7274', h=.01, rough=.5)


def shelves(t, x0, x1, y0, y1):
    """Isi kios: rak dengan deretan kemasan tanpa merek."""
    t.fill((x0, y0, x1, y1), color='#2b2620', h=-.3, rough=.9, glow=.45)
    pal = ['#b8402f', '#d9a531', '#e7e2d3', '#3f7a4a', '#2f5d92', '#c9743a', '#8e2f4a', '#f0d36a', '#4b8f98']
    y = y0 + .12
    while y < y1 - .3:
        t.fill((x0, y - .035, x1, y), color='#6f5438', h=-.2, rough=.7, glow=.35)
        x = x0 + .04
        while x < x1 - .1:
            c, w, h, n = pal[rng.integers(len(pal))], rng.uniform(.07, .17), rng.uniform(.13, .28), rng.integers(1, 4)
            for _ in range(n):
                if x + w > x1 - .03:
                    break
                t.fill((x, y, x + w - .012, y + h), color=c, h=-.22, rough=.45, glow=.5)
                t.fill((x + .012, y + h * .3, x + w - .025, y + h * .62), color='#efe9da', h=-.219, rough=.5, glow=.5)
                x += w
            x += rng.uniform(0, .04)
        y += .37


tiles, names = [], []


def add(name, t):
    names.append(name)
    tiles.append(t.done() if isinstance(t, Tile) else t)


t = Tile(wall(.25), gain=WALL); t.grime(.7); add('polos', t)
t = Tile(wall(.15), gain=WALL); window(t, .75, .95, 2.25, 2.35, 2); t.grime(.6, [(.65, 2.35, .85)]); add('jendela', t)
t = Tile(wall(.2), gain=WALL); window(t, .9, 1.0, 2.1, 2.3, 2, '#e6e2d8', True); t.grime(.7, [(.8, 2.2, .9)]); add('teralis', t)
t = Tile(wall(.12), gain=WALL); door(t, .45); window(t, 1.75, .95, 2.65, 2.3, 1); t.grime(.55, [(1.65, 2.75, .85)]); add('pintu', t)
t = Tile(wall(.1), gain=WALL); shutter(t, .14, 2.86, 2.55); t.grime(.5); add('rolling', t)
t = Tile(wall(.1), gain=WALL)
shelves(t, .16, 2.84, 0, 2.5); t.fill((.16, 0, 2.84, .78), color='#8c6a45', h=-.06, rough=.6); t.fill((.10, .76, 2.90, .83), color='#a98256', h=-.01, rough=.4)
t.fill((.1, 2.5, 2.9, 2.75), color='#8b8f90', h=.03, rough=.5); t.grime(.35); add('kios', t)
t = Tile(wall(.05), gain=WALL)
t.fill((.12, .0, 2.88, 2.62), color='#b4b8ba', h=0, rough=.35)
for i in range(3):
    t.fill((.17 + i * .905, .08, 1.02 + i * .905, 2.56), h=-.06, **GLASS)
for x, y, w, h, c in ((.3, 1.2, .45, .6, '#d8b23c'), (1.25, .5, .5, .35, '#c94f3b'), (2.15, 1.3, .5, .7, '#e9e4d6')):
    t.fill((x, y, x + w, y + h), color=c, h=-.055, rough=.5, glow=.3)
t.grime(.3); add('kaca', t)
t = Tile(wall(.1), gain=WALL); window(t, .3, .9, 2.7, 2.25, 4, '#aeb3b6'); t.fill((0, 2.75, 3, 2.9), color='#c9c3b7', h=.12, tint=.8); t.fill((0, 0, 3, .16), color='#bdb7aa', h=.08, tint=.8); t.grime(.2, [(.2, 2.8, .8)]); add('atas', t)
t = Tile(wall(.15), gain=WALL)
for i in range(5):
    for j in range(4):
        x, y = .55 + i * .39, 1.15 + j * .33
        t.fill((x, y, x + .34, y + .28), color='#1f1d1b', h=-.12, rough=.9, glow=.25)
        t.fill((x + .14, y, x + .20, y + .28), color='#c2bcb0', h=-.02, tint=.9); t.fill((x, y + .11, x + .34, y + .17), color='#c2bcb0', h=-.02, tint=.9)
t.fill((.0, 2.8, 3, 2.92), color='#c9c3b7', h=.10, tint=.8); t.grime(.35, [(.5, 2.5, 1.1)]); add('roster', t)
t = Tile(wall(.75), gain=1.05); t.grime(.9); add('lumut', t)
t = Tile(ph('worn_plaster_wall', .9), tint=.55); t.grime(.6); add('rusak', t)
for name, src, crop, gain, tint in (('genteng', 'clay_roof_tiles_03', 1, .80, .35), ('genteng_lumut', 'roof_07', 1, .95, .2), ('seng', 'worn_corrugated_iron', 1, .95, .25), ('dak', 'dirty_concrete', 1, .85, 0),
                                    ('aspal', 'asphalt_04', 1, .46, 0), ('aspal_retak', 'asphalt_02', 1, .62, 0), ('conblock', 'concrete_pavers', 1, 1.15, 0), ('rumput', 'leafy_grass', 1, .82, 0),
                                    ('tanah', 'gravel_concrete_02', 1, .85, 0), ('keramik', 'interior_tiles', 1, 1.05, 0), ('kayu', 'wood_planks', 1, .9, 0)):
    b = ph(src, crop)
    if name == 'rumput':  # foto aslinya kering; Garut lembap dan hijau
        g = b[0].mean(-1, keepdims=True)
        b = (np.clip(b[0] * .35 + g * np.array([.52, .74, .26]) * .85, 0, 1), b[1], b[2])
    t = Tile(b, tint=tint, gain=gain)
    add(name, t)

# Papan nama: 8 per lapis (2 kolom x 4 baris, 1,5 x 0,75 m). Semua nama fiktif.
SIGNS = [('WARUNG NASI\nBU ENTIN', '#f2e6b8', '#8f2018'), ('TOKO SINAR\nPAPANDAYAN', '#1f4f8f', '#f7f3e4'), ('BENGKEL\nMANG OYON', '#1c1d1f', '#f5b81f'), ('DODOL &\nOLEH-OLEH', '#6e3314', '#f6dfa4'),
         ('FOTOKOPI\nCIKURAY', '#f4f4ef', '#205f3a'), ('KONVEKSI\nRAHAYU', '#7d1f46', '#f8e8ee'), ('APOTEK\nWALUYA', '#f3f6f2', '#14734a'), ('KOPI\nGUNUNG GUNTUR', '#2c1c14', '#e9d3ab'),
         ('SERVIS HP\nCAHAYA', '#0f5c70', '#fff4c9'), ('BAKSO\nPA KUMIS', '#b32a1c', '#fff1cf'), ('TOKO KULIT\nSUKARESMI', '#3a2114', '#e2b66f'), ('SEMBAKO\nHJ. IMAS', '#e9c435', '#5b1611'),
         ('BATIK\nGARUTAN ASRI', '#efe4cc', '#5a2d1b'), ('PANGKAS RAMBUT\nKANG ASEP', '#173a63', '#f2f2ee'), ('LAUNDRY\nBERSIH', '#dff0f4', '#1a5b86'), ('TOKO EMAS\nMUSTIKA', '#7a1614', '#f3cf5a')]
for k in range(2):
    im = Image.new('RGB', (N, N))
    d = ImageDraw.Draw(im)
    for i, (text, bg, fg) in enumerate(SIGNS[k * 8:k * 8 + 8]):
        x, y, w, h = (i % 2) * 256, (i // 2) * 128, 256, 128
        d.rectangle([x, y, x + w, y + h], fill=bg)
        d.rectangle([x + 5, y + 5, x + w - 6, y + h - 6], outline=fg, width=2)
        for size in range(44, 12, -1):
            f = ImageFont.truetype(FONT, size)
            bb = d.multiline_textbbox((0, 0), text, font=f, align='center', spacing=2)
            if bb[2] - bb[0] < w - 34 and bb[3] - bb[1] < h - 28:
                break
        d.multiline_text((x + w / 2 - (bb[2] + bb[0]) / 2, y + h / 2 - (bb[3] + bb[1]) / 2), text, font=f, fill=fg, align='center', spacing=2)
    a = np.asarray(im.filter(ImageFilter.GaussianBlur(.4)), float) / 255
    g = gaussian_filter(rng.standard_normal((N, N)), (24, 5))
    a = a * (1 - np.clip(g / g.std() * .10 + .06, 0, .3))[..., None]
    add(f'papan{k}', (a, np.zeros((N, N, 2)), np.full((N, N), .45), np.zeros((N, N)), np.full((N, N), .55), np.full((N, N), .5)))

H = N * len(tiles)
A = np.concatenate([q[0] for q in tiles])
D = np.concatenate([np.concatenate([q[1] * .5 + .5, q[2][..., None]], -1) for q in tiles])
K = np.concatenate([np.stack([q[3], q[4], q[5]], -1) for q in tiles])
to = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255).round().astype('u1'))
os.makedirs(OUT, exist_ok=True)
to(A).save(f'{OUT}/kota-warna.webp', quality=84, method=6)
to(D).resize((N // 2, H // 2), Image.LANCZOS).save(f'{OUT}/kota-detail.webp', quality=88, method=6)
to(K).save(f'{OUT}/kota-masker.png', optimize=True)
json.dump(names, open(f'{OUT}/kota.json', 'w'))
print(len(names), names, [os.path.getsize(f'{OUT}/{f}') // 1024 for f in ('kota-warna.webp', 'kota-detail.webp', 'kota-masker.png')], 'KB')
sheet = Image.new('RGB', (8 * 240, ((len(tiles) + 7) // 8) * 240))
for i, q in enumerate(tiles):
    sheet.paste(to(q[0]).resize((240, 240)), (i % 8 * 240, i // 8 * 240))
sheet.save(sys.argv[3] if len(sys.argv) > 3 else '/dev/null')
