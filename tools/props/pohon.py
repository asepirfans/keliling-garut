"""Pohon peneduh berdaun lebar: batang bercabang + rumpun daun. Jenis pohon asli tiap lokasi tidak ada di data OSM."""
import os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '../lib'))
from glb import Glb
rng = np.random.default_rng(11)
N = 512


def cluster():
    """Ranting penuh daun, dilukis per helai dengan tulang daun dan bayangan antar helai."""
    k = 2
    im = Image.new('RGBA', (N * k, N * k), (58, 82, 34, 0))
    for layer in range(4):
        d = ImageDraw.Draw(im)
        for _ in range(64):
            a, r = rng.uniform(0, 6.283), np.sqrt(rng.uniform(0, 1)) * (.40 - layer * .03)
            x, y = (.5 + r * np.cos(a)) * N * k, (.5 + r * np.sin(a)) * N * k
            q, L = a + rng.normal(0, .55), rng.uniform(.075, .125) * N * k
            w = L * rng.uniform(.20, .28)
            lum = (.42 + layer * .17) * rng.uniform(.85, 1.15)
            base = np.array([78, 112, 42]) if rng.random() > .12 else np.array([128, 132, 52])
            c = np.clip(base * lum * 1.25, 0, 255).astype(int)
            t = np.linspace(0, 1, 12)
            wd = w * np.sin(t ** .85 * np.pi) ** .9
            cx, cy = x + np.cos(q) * t * L, y + np.sin(q) * t * L
            nx, ny = -np.sin(q), np.cos(q)
            up = [(cx[i] + nx * wd[i], cy[i] + ny * wd[i]) for i in range(12)]
            dn = [(cx[i] - nx * wd[i], cy[i] - ny * wd[i]) for i in range(12)]
            mid = [(cx[i], cy[i]) for i in range(12)]
            d.polygon(up + mid[::-1], fill=(*c, 255))
            d.polygon(dn + mid[::-1], fill=(*np.clip(c * .82, 0, 255).astype(int), 255))
            d.line(mid, fill=(*np.clip(c * 1.3, 0, 255).astype(int), 255), width=k)
    a = np.asarray(im.resize((N, N), Image.LANCZOS), float)
    # Warna latar diisi hijau supaya tepi mipmap tidak menghitam.
    al = a[..., 3:] / 255
    fill = np.stack([gaussian_filter(a[..., c] * al[..., 0], 9) for c in range(3)], -1) / np.maximum(gaussian_filter(al[..., 0], 9), .02)[..., None]
    rgb = a[..., :3] * al + np.clip(fill, 0, 255) * (1 - al)
    return Image.fromarray(np.concatenate([rgb, a[..., 3:]], -1).clip(0, 255).astype('u1'), 'RGBA')


tex = Image.new('RGBA', (1024, 512))
tex.paste(cluster(), (0, 0))
bark = Image.open(sys.argv[1] + '/bark_brown_02_diff.jpg').convert('RGB').resize((512, 512))
tex.paste(Image.fromarray((np.asarray(bark, float) * .8).astype('u1')).convert('RGBA'), (512, 0))

P, Nn, U, S, T = [], [], [], [], {'near': [], 'far': []}


def ring(p, d, r, seg, v, sway):
    up = np.array([0, 1, 0]) if abs(d[1]) < .9 else np.array([1, 0, 0])
    a = np.cross(d, up); a /= np.linalg.norm(a); b = np.cross(a, d)
    s = len(P)
    for k in range(seg + 1):
        t = 2 * np.pi * k / seg
        n = a * np.cos(t) + b * np.sin(t)
        P.append(p + n * r); Nn.append(n); U.append((.5 + .5 * k / seg * .98 + .005, v % 1 if False else v)); S.append(sway)
    return s


def limb(path, radii, seg, far):
    prev, v = None, 0.
    for i, p in enumerate(path):
        d = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
        d /= np.linalg.norm(d)
        # V dipantulkan di rentang 0..1 karena kulit kayu berbagi atlas dengan daun.
        v = abs((i * .5) % 2 - 1)
        s = ring(p, d, radii[i], seg, v, max(p[1] - 2, 0) * .012)
        if prev is not None:
            for k in range(seg):
                q = [[prev + k, prev + k + 1, s + k], [prev + k + 1, s + k + 1, s + k]]
                T['near'] += q
                if far:
                    T['far'] += q
        prev = s


def card(c, n, size, far, roll):
    up = np.array([0, 1, 0]) if abs(n[1]) < .85 else np.array([1, 0, 0])
    a = np.cross(up, n); a /= np.linalg.norm(a); b = np.cross(n, a)
    a, b = a * np.cos(roll) + b * np.sin(roll), b * np.cos(roll) - a * np.sin(roll)
    s = len(P)
    out = c - CENTRE
    out = out / np.linalg.norm(out)
    for x, y, u, v in ((-1, -1, 0, 1), (1, -1, 1, 1), (1, 1, 1, 0), (-1, 1, 0, 0)):
        p = c + (a * x + b * y) * size / 2
        # Normal mengembang dari pusat tajuk: cahaya jatuh lembut seperti tajuk sungguhan.
        nn = out * .8 + (p - CENTRE) / np.linalg.norm(p - CENTRE) * .4 + np.array([0, .25, 0])
        P.append(p); Nn.append(nn / np.linalg.norm(nn)); U.append((u * .498 + .001, v * .998 + .001)); S.append(.05 + .02 * np.linalg.norm(p - CENTRE))
    T[far] += [[s, s + 1, s + 2], [s, s + 2, s + 3]]


CENTRE = np.array([0, 5.0, 0])
trunk = [np.array([.10 * np.sin(y * .9), y, .07 * np.cos(y * 1.3)]) for y in np.linspace(0, 3.0, 6)]
limb(trunk, [.24, .19, .175, .16, .15, .14], 9, True)
tips = []
for i in range(7):
    a = i * 2.4 + rng.normal(0, .2)
    tilt = rng.uniform(.45, 1.05)
    d = np.array([np.cos(a) * np.sin(tilt), np.cos(tilt), np.sin(a) * np.sin(tilt)])
    L = rng.uniform(1.9, 2.8)
    start = trunk[-1] - np.array([0, rng.uniform(0, .7), 0])
    path = [start + d * L * t + np.array([0, .35 * t * t, 0]) for t in np.linspace(0, 1, 4)]
    limb(path, [.095, .07, .05, .025], 6, i % 2 == 0)
    tips += path[2:]
    for _ in range(3):
        q = d + rng.normal(0, .55, 3)
        q /= np.linalg.norm(q)
        sub = [path[2] + q * t for t in (0, .6, 1.15)]
        limb(sub, [.04, .025, .01], 4, False)
        tips += sub[1:]
tips = np.array(tips)
for i in range(230):
    t = tips[rng.integers(len(tips))]
    c = t + rng.normal(0, .42, 3) * [1, .75, 1]
    n = c - CENTRE
    n = n / np.linalg.norm(n) + rng.normal(0, .55, 3)
    card(c, n / np.linalg.norm(n), rng.uniform(.95, 1.45), 'near', rng.uniform(0, 6.28))
for i in range(46):
    t = tips[rng.integers(len(tips))]
    c = t + rng.normal(0, .35, 3)
    n = c - CENTRE
    n = n / np.linalg.norm(n) + rng.normal(0, .35, 3)
    card(c, n / np.linalg.norm(n), rng.uniform(2.0, 2.7), 'far', rng.uniform(0, 6.28))

g = Glb()
f = lambda a: np.asarray(a, 'f4')
g.j['materials'] = [{'name': 'pohon', 'pbrMetallicRoughness': {'baseColorTexture': {'index': g.image(tex)}, 'metallicFactor': 0}, 'alphaMode': 'MASK', 'alphaCutoff': .4, 'doubleSided': True}]
g.j['meshes'] = []
for name, key in (('pohon', 'near'), ('pohon_lod1', 'far')):
    idx = np.array(T[key]).reshape(-1)
    used, inv = np.unique(idx, return_inverse=True)
    at = {'POSITION': g.acc(f(P)[used], 'VEC3', 34962, True), 'NORMAL': g.acc(f(Nn)[used], 'VEC3', 34962), 'TEXCOORD_0': g.acc(f(U)[used], 'VEC2', 34962),
          'TEXCOORD_1': g.acc(np.stack([f(S)[used], f(U)[used][:, 0] < .5], 1).astype('f4'), 'VEC2', 34962)}
    g.j['meshes'].append({'name': name, 'primitives': [{'attributes': at, 'indices': g.acc(inv.astype('u4').reshape(-1), 'SCALAR', 34963), 'material': 0}]})
    g.j['nodes'].append({'name': name, 'mesh': len(g.j['meshes']) - 1})
    g.j['scenes'][0]['nodes'].append(len(g.j['nodes']) - 1)
    print(name, len(idx) // 3)
g.save(sys.argv[2])
