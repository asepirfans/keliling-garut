"""Kerudung instan: permukaan (azimut, tinggi) yang membungkus kepala, longgar di leher, dan jatuh di bahu dan dada."""
import numpy as np
from scipy.ndimage import gaussian_filter, gaussian_filter1d


def buat(kepala, badan, mid, chin, top, kaki=.30, longgar=.009, cols=96, rows=30, benih=1):
    """kepala, badan: titik (meter) yang harus tertutup. mid = tengah mata, chin/top = tinggi dagu dan ubun-ubun.
    Jala melingkari lubang wajah: baris 0 = tepi wajah, baris terakhir = ubun-ubun, tengkuk, dan ujung bawah kain."""
    ax = np.array([0, mid[2] - .078])
    hem_front, hem_back = chin - kaki, chin - kaki * .75
    K = kepala[np.abs(kepala[:, 0]) < .076]  # telinga tidak ikut membentuk kain
    V = np.concatenate([K, badan])
    a = np.arctan2(V[:, 0] - ax[0], V[:, 2] - ax[1]); r = np.hypot(V[:, 0] - ax[0], V[:, 2] - ax[1])
    top_y, M, C = top + .010, 100, 72
    H = np.linspace(top_y, hem_front - .03, M); dy, da = (H[0] - H[-1]) / (M - 1), 2 * np.pi / C
    R = np.zeros((M, C))
    for y, q, w in zip(V[:, 1], a, r):
        i0, j0 = (H[0] - y) / dy, (q + np.pi) / da
        for i in range(int(i0) - 1, int(i0) + 3):
            for j in range(int(j0) - 1, int(j0) + 3):
                if 0 <= i < M:
                    R[i, j % C] = max(R[i, j % C], w)
    for _ in range(10):
        R = np.where(R < .01, np.maximum(np.roll(R, 1, 1), np.roll(R, -1, 1)) * .985, R)
    R = np.maximum(gaussian_filter(R, (1.6, 1.6), mode=('nearest', 'wrap')), gaussian_filter(R, (.8, .8), mode=('nearest', 'wrap')) - .002) + longgar
    k0 = int((H[0] - (chin + .05)) / dy)
    for i in range(k0 + 1, M):  # kain tegang dari rahang ke bahu, tidak masuk ke leher
        R[i] = np.maximum(R[i], R[i - 1] + .0011 * np.clip((i - k0) / 12, 0, 1))
    R[k0 - 3:] = gaussian_filter(R[k0 - 3:], (2.2, 1.0), mode=('nearest', 'wrap'))
    yc = mid[1] + .030; ic = int((H[0] - yc) / dy)
    crown = gaussian_filter1d(R[ic - 3:ic + 4].max(0), 1.5, mode='wrap')
    rng = np.random.default_rng(benih)
    f = [(q, w, rng.uniform(0, 6.3)) for q, w in ((5, .5), (8, .8), (13, .7), (21, .35))]

    def jari(p, y):
        """Jari-jari kain di azimut p dan tinggi y."""
        j = (p + np.pi) / da; j0 = int(np.floor(j)); fj = j - j0
        lerp = lambda row: row[j0 % C] * (1 - fj) + row[(j0 + 1) % C] * fj
        if y >= yc:
            return lerp(crown) * np.sqrt(max(1 - ((y - yc) / (top_y - yc)) ** 2, 0))
        q = min((H[0] - y) / dy, M - 1.001); i = int(q)
        w = lerp(R[i]) * (1 - q + i) + lerp(R[i + 1]) * (q - i)
        b = np.clip((yc - y) / .03, 0, 1); w = lerp(crown) * (1 - b) + w * b
        d = np.clip((chin + .01 - y) / .17, 0, 1)
        return w + (sum(v * np.sin(n * p + o) for n, v, o in f) / 1.6 * .0085 + .002 * np.sin(p * 3 + y * 55)) * d
    # Bidang bentang: u = azimut, s = tinggi (atas: sudut kubah, supaya ubun-ubun bulat)
    arc = (top_y - yc) * np.pi / 2
    tinggi = lambda s: yc + (top_y - yc) * np.sin(min(s / arc, 1) * np.pi / 2) if s > 0 else yc + s
    cy, hy, hx = (mid[1] + .060 + chin - .012) / 2, (mid[1] + .060 - chin + .012) / 2, .0655
    F = kepala[kepala[:, 2] > ax[1] + .01]
    from scipy.spatial import cKDTree
    tree = cKDTree(F[:, :2])
    th = np.linspace(0, 2 * np.pi, cols, endpoint=False) + np.pi / cols
    rim = np.stack([np.sin(th) * hx * (1 - .10 * np.clip(-np.cos(th), 0, 1)), cy + np.cos(th) * hy], 1)
    _, ix = tree.query(rim, k=5)
    rz = gaussian_filter1d(F[ix][:, :, 2].max(1), 3.0, mode='wrap') + .005
    P, U, D = [], [], []
    for i in range(-1, rows):
        for j, t in enumerate(th):
            x0, y0, z0 = rim[j, 0], rim[j, 1], rz[j]
            if i < 1:
                k = .0 if i == 0 else 1.0  # bibir masuk ke dalam
                P.append([x0 * (1 - .05 * k), cy + (y0 - cy) * (1 - .04 * k), z0 - .016 * k]); U.append([j / cols, .02 * (i + 1)]); D.append(0); continue
            p0 = np.arctan2(x0 - ax[0], z0 - ax[1]); s0 = y0 - yc if y0 < yc else np.arcsin(min((y0 - yc) / (top_y - yc), 1)) / (np.pi / 2) * arc
            # Sinar dari tepi wajah ke batas bentang
            dx, ds = np.sin(t) * 1.0, np.cos(t) * .16
            hem = lambda p: hem_back + (hem_front - hem_back) * (.5 + .5 * np.cos(p)) ** 1.2 - yc
            c = [(np.pi * np.sign(dx) - p0) / dx if abs(dx) > 1e-6 else 9e9, (arc - s0) / ds if ds > 1e-6 else 9e9]
            q = min(c)
            if ds < -1e-6:
                lo, hi = 0, q
                for _ in range(24):
                    m = (lo + hi) / 2
                    if s0 + ds * m > hem(p0 + dx * m):
                        lo = m
                    else:
                        hi = m
                q = lo
            k = i / (rows - 1); p, s_ = p0 + dx * q * k, s0 + ds * q * k
            y = tinggi(s_); w = jari(p, y)
            b = np.clip(k * rows / 5.5, 0, 1); b = b * b * (3 - 2 * b)  # dari tepi wajah naik ke permukaan kain
            w0 = np.hypot(x0 - ax[0], z0 - ax[1])
            w = w0 * (1 - b) + w * b if k * rows < 5.5 else w
            P.append([ax[0] + np.sin(p) * w, y, ax[1] + np.cos(p) * w]); U.append([(p + np.pi) / (2 * np.pi), np.clip((top_y - y) / (top_y - hem_front), 0, 1)]); D.append(np.clip((chin - y) / .15, 0, 1))
    P, U, D = np.array(P), np.array(U), np.array(D)
    T = []
    for i in range(rows):
        for j in range(cols):
            a_, b_ = i * cols + j, i * cols + (j + 1) % cols
            T += [[a_, b_ + cols, b_], [a_, a_ + cols, b_ + cols]]
    return P, U, np.array(T), D


def kain(w, warna, benih=1, motif=None):
    """Tekstur kain kerudung w x w: anyaman halus, lipatan samar, dan motif bila diminta."""
    rng = np.random.default_rng(benih)
    v, u = np.mgrid[0:w, 0:w] / w
    weave = np.sin(u * w * np.pi / 1.5) * np.sin(v * w * np.pi / 1.5) * .03
    n = gaussian_filter(rng.standard_normal((w, w)), (w / 30, w / 80)); n /= n.std()
    l = 1 + n * .035 + weave - np.clip((v - .5) * 2, 0, 1) * .05
    c = np.array(warna)[None, None] * l[..., None]
    if motif:
        k = motif[1]; f = ((np.sin(u * 2 * np.pi * 26) * np.sin(v * 2 * np.pi * 20)) > .78) | (np.abs(np.sin(u * 2 * np.pi * 13) + np.sin(v * 2 * np.pi * 10)) < .06)
        c = np.where((f & (v > motif[0]))[..., None], np.array(k) * l[..., None], c)
    c = np.where((v > .985)[..., None], c * .72, c)
    h = n * .8 + gaussian_filter(np.sin(u * 2 * np.pi * 17 + n * .6), (6, 1)) * np.clip((v - .4) * 2, 0, 1) * 5
    gy, gx = np.gradient(h)
    return np.clip(c, 0, 1), np.dstack([np.clip(.5 - gx * .5, 0, 1), np.clip(.5 + gy * .5, 0, 1), np.full((w, w), .86)])
