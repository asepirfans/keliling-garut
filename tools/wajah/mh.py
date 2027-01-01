"""Pembaca bahan MakeHuman/MPFB (CC0): jala dasar hm08, pembentuk wajah, dan benda yang menempel (rambut, mata, alis, gigi)."""
import glob, gzip, os
import numpy as np


class Bahan:
    def __init__(self, data, targets):
        self.d, self.t = data, targets
        z = np.load(f'{data}/3dobjs/base.npz')
        self.co, self.uv, self.f, self.fu, self.g = z['coord'].astype('f8'), z['texco'].astype('f8'), z['fvert'].astype(int), z['fuvs'].astype(int), z['group'].astype(int)
        s = z['fgstr'].tobytes(); idx = list(z['fgidx']) + [len(s)]
        self.gn = [s[a:b].decode('latin1') for a, b in zip(idx, idx[1:])]
        self.cache = {}

    def target(self, n):
        if n not in self.cache:
            p = glob.glob(f'{self.t}/**/{n}.target.gz', recursive=True)
            assert p, n
            r = [l.split() for l in gzip.open(p[0], 'rt') if l.strip() and l[0] != '#']
            self.cache[n] = (np.array([int(q[0]) for q in r], int), np.array([[float(v) for v in q[1:4]] for q in r], float).reshape(-1, 3))
        return self.cache[n]

    def add(self, v, n, w):
        if abs(w) > 1e-4:
            i, d = self.target(n); v[i] += d * w

    def orang(self, sex, age, fat=.5, muscle=.5, race=(.8, .15, .05), detail=()):
        """age 1..90. race = (asia, afrika, kaukasia). detail = {nama: nilai -1..1} memakai pasangan decr/incr."""
        v = self.co.copy()
        if age < 25:
            ages = {'child': max(0, (25 - age) / 15) if age > 10 else 1, 'young': 0}; ages['young'] = 1 - min(ages['child'], 1); ages['child'] = min(ages['child'], 1)
        else:
            k = min((age - 25) / 65, 1); ages = {'young': 1 - k, 'old': k}
        ws = {'minweight': max(0, 1 - fat * 2), 'averageweight': 1 - abs(fat * 2 - 1), 'maxweight': max(0, fat * 2 - 1)}
        ms = {'minmuscle': max(0, 1 - muscle * 2), 'averagemuscle': 1 - abs(muscle * 2 - 1), 'maxmuscle': max(0, muscle * 2 - 1)}
        for a, wa in ages.items():
            for r, wr in zip(('asian', 'african', 'caucasian'), race):
                self.add(v, f'{r}-{sex}-{a}', wa * wr)
            for m, wm in ms.items():
                for q, wq in ws.items():
                    self.add(v, f'universal-{sex}-{a}-{m}-{q}', wa * wm * wq)
        for n, w in detail:
            self.add(v, n, w)
        return v

    def benda(self, path, v):
        """Tempelkan benda .mhclo ke badan v. Hasil: titik, uv, sisi, sisi uv."""
        lines = [l.split() for l in open(glob.glob(path + '/*.mhclo')[0], errors='ignore') if l.strip() and l[0] != '#']
        sc = np.ones(3); fit, on = [], False
        for l in lines:
            if l[0] in ('x_scale', 'y_scale', 'z_scale'):
                k = 'xyz'.index(l[0][0]); sc[k] = abs(v[int(l[1]), k] - v[int(l[2]), k]) / float(l[3])
            elif l[0] == 'verts':
                on = True
            elif on and l[0].lstrip('-').replace('.', '').isdigit():
                fit.append(l)
            elif on and fit:
                on = False
        out = np.empty((len(fit), 3))
        for i, l in enumerate(fit):
            if len(l) == 1:
                out[i] = v[int(l[0])]
            else:
                a, b, c = map(int, l[:3]); w = [float(q) for q in l[3:6]]; d = np.array([float(q) for q in l[6:9]]) if len(l) > 8 else np.zeros(3)
                out[i] = v[a] * w[0] + v[b] * w[1] + v[c] * w[2] + d * sc
        z = np.load(glob.glob(path + '/*.npz')[0])
        return out, z['texco'].astype('f8'), z['fvert'].astype(int), z['fuvs'].astype(int)


def tris(f, fu):
    """Segi empat menjadi segitiga; sisi segitiga menyimpan titik ke-4 = titik pertama."""
    a, au = f[:, [0, 1, 2]], fu[:, [0, 1, 2]]
    q = (f[:, 3] != f[:, 0]) & (f[:, 3] != f[:, 2])
    return np.concatenate([a, f[q][:, [0, 2, 3]]]), np.concatenate([au, fu[q][:, [0, 2, 3]]])


def normals(v, t):
    n = np.zeros_like(v); c = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    for i in range(3):
        np.add.at(n, t[:, i], c)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
