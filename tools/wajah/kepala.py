"""Rakit satu kepala: tulang wajah, kulit, mata, gigi, alis, bulu mata, rambut atau kerudung, dan ekspresinya.
Satuan desimeter, +X kiri orang, +Y atas, +Z depan."""
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from mh import Bahan, normals, tris

EKSPRESI = {
    'blink': [('eye-left-closure', 1), ('eye-right-closure', 1)],
    'talk': [('mouth-open', .42), ('mouth-parling', .25)],
    'smile': [('mouth-corner-puller', .75), ('mouth-retraction', .18), ('eye-left-slit', .22), ('eye-right-slit', .22)],
    'brow': [('eyebrows-left-inner-up', .7), ('eyebrows-right-inner-up', .7), ('eyebrows-left-up', .35), ('eyebrows-right-up', .35)],
}
CROP = (.630, .125, 1.0, .825)  # petak wajah di tekstur kulit (u0, v0 dari atas, u1, v1)


def detail(p):
    """{'nose-scale-horiz': .6} -> pasangan incr/decr; awalan 'e' berlaku kiri dan kanan."""
    out = []
    P = {'scale': ('decr', 'incr')}
    for n, w in p.items():
        if n.startswith('lr-'):
            names = ['l-' + n[3:], 'r-' + n[3:]]
        else:
            names = [n]
        for m in names:
            if ':' in m:  # 'nose-curve:concave:convex'
                a, neg, pos = m.split(':'); out.append((f'{a}-{pos if w > 0 else neg}', abs(w)))
            elif m.endswith('='):
                out.append((m[:-1], w))
            else:
                out.append((f'{m}-{"incr" if w > 0 else "decr"}', abs(w)))
    return out


def png(p, size=None, mode='RGB'):
    im = Image.open(p).convert(mode)
    return im.resize(size, Image.LANCZOS) if size else im


class Kepala:
    def __init__(self, B: Bahan, p, S):
        D = B.d; self.B = B
        self.S, H = S, S // 2
        det = detail(p.get('bentuk', {}))
        v = B.orang(p['sex'], p['umur'], p.get('gemuk', .5), p.get('otot', .5), p.get('ras', (.72, .2, .08)), det)
        # Sedikit tidak simetris, seperti wajah sungguhan
        rng = np.random.default_rng(p.get('benih', 1))
        for n in ('brown-1', 'cheek-1', 'ear-2', 'eye-3', 'eye-6', 'jaw-2', 'mouth-1', 'nose-1', 'nose-3', 'temple-1'):
            w = rng.normal(0, .30)
            B.add(v, f'asym-{n}-{"l" if w > 0 else "r"}', min(abs(w), .6))
        # Wajah santai: sudut bibir sedikit naik, alis tidak menekan mata
        for n, w in (('mouth-corner-puller', p.get('ramah', .16)), ('eyebrows-left-inner-up', .22), ('eyebrows-right-inner-up', .22), ('eyebrows-left-up', .12), ('eyebrows-right-up', .12), ('eye-left-slit', p.get('sipit', .30)), ('eye-right-slit', p.get('sipit', .30))):
            B.add(v, n, w)
        self.v = v
        self.exp = {}
        for k, parts in EKSPRESI.items():
            q = v.copy()
            for n, w in parts:
                B.add(q, n, w)
            self.exp[k] = q
        self.parts = []  # (P, N, UV atlas, tri, morph, jenis)
        gi = {n: i for i, n in enumerate(B.gn)}
        eyes = [v[np.unique(B.f[B.g == gi[f'joint-{s}-eye']])].mean(0) for s in 'lr']
        self.eyes, self.top = eyes, v[np.unique(B.f[B.g == 0])][:, 1].max()
        mid = (eyes[0] + eyes[1]) / 2
        chin = mid[1] - (self.top - mid[1]) * 1.02
        self.mid, self.chin = mid, chin
        # --- kulit
        fb = B.f[B.g == 0]; fu = B.fu[B.g == 0]
        fv = v[fb]
        ok = (fv[..., 1].min(1) > chin - 1.35) & (np.abs(fv[..., 0]).max(1) < .98 + np.clip(fv[..., 1].min(1) - chin + .2, 0, 1))
        cu = B.uv[fu].mean(1)
        neck = ok & (cu[:, 0] <= CROP[0] - .02)
        ok &= cu[:, 0] > CROP[0] - .02
        t, tu = tris(fb[ok], fu[ok])
        nall = normals(v, tris(B.f[B.g == 0], B.fu[B.g == 0])[0])
        uv = B.uv.copy(); uv[:, 1] = 1 - uv[:, 1]
        a = np.stack([(uv[:, 0] - CROP[0]) / (CROP[2] - CROP[0]), (uv[:, 1] - CROP[1]) / (CROP[3] - CROP[1])], 1)
        self.put(v, nall, t, tu, a * S, 'head', v)
        # --- atlas
        self.col = Image.new('RGBA', (S + H, S), (40, 30, 24, 255)); self.nrm = Image.new('RGB', (S + H, S), (128, 128, 150))
        T = D + '/skins/textures/'
        age = 'old' if p['umur'] > 58 else 'middleage' if p['umur'] > 38 else 'young'
        sex = p['sex']
        light = p.get('kulit') or f'{age}_lightskinned_{sex}_diffuse{"3" if age == "young" else "2"}'
        box = tuple(int(c * 2048) for c in CROP)
        la = np.asarray(Image.open(f'{T}{light}.png').convert('RGB').crop(box).resize((S, S), Image.LANCZOS), float) / 255
        da = np.asarray(Image.open(f'{T}{age}_darkskinned_{sex}_diffuse.png').convert('RGB').crop(box).resize((S, S), Image.LANCZOS), float) / 255
        k = p.get('gelap', .34)
        c = np.exp(np.log(np.maximum(la, .004)) * (1 - k) + np.log(np.maximum(da, .004)) * k)
        # Sawo matang: kuning-cokelat hangat, bukan kemerahan
        lum = c @ [.3, .59, .11]
        c = c * np.array(p.get('rona', (.98, 1.0, .96)))
        g_ = (c @ [.3, .59, .11])[..., None]; c = g_ + (c - g_) * .84
        if p.get('jerawat'):
            n = gaussian_filter(rng.standard_normal((S, S)), 2.2); n = np.clip(n / n.std() - 2.6, 0, 1)[..., None]
            c = c * (1 - n * np.array([.10, .30, .30]) * p['jerawat'])
        # Kulit tidak rata warnanya: bercak halus dan pipi lebih merah
        b = gaussian_filter(rng.standard_normal((S, S)), S / 26); b /= b.std()
        c = c * (1 + b[..., None] * np.array([.018, .026, .03]))
        self.skin = c; self.uvpx = a * S; self.tri = (t, tu)
        # Leher depan: petak kecil dari pulau badan
        tn, tnu = tris(fb[neck], fu[neck])
        n0, n1 = uv[tnu].reshape(-1, 2).min(0) - .004, uv[tnu].reshape(-1, 2).max(0) + .004
        nw = H // 4
        def petak(f):
            im = Image.open(f).convert('RGB').crop(tuple(int(q * 2048) for q in (*n0, *n1))).resize((nw, nw), Image.LANCZOS)
            return np.asarray(im, float) / 255
        nc = np.exp(np.log(np.maximum(petak(f'{T}{light}.png'), .004)) * (1 - k) + np.log(np.maximum(petak(f'{T}{age}_darkskinned_{sex}_diffuse.png'), .004)) * k) * np.array(p.get('rona', (.98, 1.0, .96)))
        g_ = (nc @ [.3, .59, .11])[..., None]; nc = g_ + (nc - g_) * .84
        nx0, ny0 = S + H - nw, S - nw
        self.neck = (Image.fromarray((np.clip(nc, 0, 1) * 255).astype('u1')).convert('RGBA'), (nx0, ny0), nw)
        self.put(v, nall, tn, tnu, (uv - n0) / (n1 - n0) * (nw - 1) + [nx0 + .5, ny0 + .5], 'head', v)
        self.tone = np.median(c[int(S * .47):int(S * .53), int(S * .62):int(S * .66)].reshape(-1, 3), 0)
        # Pori dan kerutan dari kontras halus teksturnya sendiri
        h = lum - gaussian_filter(lum, 3.0 * S / 1024); h2 = gaussian_filter(lum, 1.2) - gaussian_filter(lum, 9 * S / 1024)
        gy, gx = np.gradient(h * 1.1 + h2 * 1.4)
        nx, ny = -gx * 5.0, gy * 5.0
        rough = np.clip(.56 + gaussian_filter(rng.standard_normal((S, S)), 1.2) * .10 - np.clip((lum - gaussian_filter(lum, 30)) * .8, -.1, .12), .36, .8)
        self.skinN = np.dstack([np.clip(nx * .5 + .5, 0, 1), np.clip(ny * .5 + .5, 0, 1), rough])
        # --- mata
        P0, eu, ef, efu = B.benda(D + '/eyes/low-poly', v)
        t, tu = tris(ef, efu); eu = eu.copy(); eu[:, 1] = 1 - eu[:, 1]
        q = eu[tu].mean(1); q = ~((q[:, 0] > .86) & (q[:, 1] > .86)); t, tu = t[q], tu[q]  # selaput bening tidak dipakai
        eye = np.asarray(png(D + '/eyes/materials/brown_eye.png', (H // 2, H // 2)), float) / 255
        iris = np.clip((eye.max(-1) - eye.min(-1) - .12) / .12, 0, 1)[..., None]
        eye = eye * (1 - iris) * np.array([.93, .90, .86]) + (eye @ [.5, .4, .1])[..., None] * np.array(p.get('iris', (.60, .34, .19))) * 1.9 * iris
        self.col.paste(Image.fromarray((np.clip(eye, 0, 1) * 255).astype('u1')).convert('RGBA'), (S, H))
        self.nrm.paste(Image.new('RGB', (H // 2, H // 2), (128, 128, 26)), (S, H))
        self.put(P0, normals(P0, t), t, tu, eu * (H / 2 - 1) + [S + .5, H + .5], 'eye', v, lambda q: B.benda(D + '/eyes/low-poly', q)[0])
        # --- alis, bulu mata, gigi
        def kartu(path, img, x, y, w, kind, tint, blur=.0, gain=1.0):
            P1, cu, cf, cfu = B.benda(path, v)
            t, tu = tris(cf, cfu); cu = cu.copy(); cu[:, 1] = 1 - cu[:, 1]
            a = np.asarray(png(img, (w, w), 'RGBA'), float) / 255
            a[..., :3] = a[..., :3] * tint[0] + np.array(tint[1:]) * (1 - tint[0])
            a[..., 3] = np.clip(gaussian_filter(a[..., 3], blur) * gain, 0, 1)
            self.col.paste(Image.fromarray((np.clip(a, 0, 1) * 255).astype('u1'), 'RGBA'), (x, y))
            self.nrm.paste(Image.new('RGB', (w, w), (128, 128, 140)), (x, y))
            self.put(P1, normals(P1, t), t, tu, cu * (w - 1) + [x + .5, y + .5], kind, v, lambda q: B.benda(path, q)[0])
        q = H // 4
        dark = p.get('rambut_warna', (.045, .035, .03))
        self.lukis_kartu(B, f'{D}/eyebrows/eyebrow{p.get("alis", 1):03d}', np.array(dark) * 1.1, p.get('alis_tebal', .82 if sex == 'male' else .66))
        lash = p.get('bulu', 1 if sex == 'female' else 3)
        kartu(f'{D}/eyelashes/eyelashes{lash:02d}', f'{D}/eyelashes/eyelashes{lash:02d}/eyelashes{lash:02d}.png', S, H + H // 2, H // 2, 'hair', (.2, .02, .015, .012))
        P1, cu, cf, cfu = B.benda(D + '/teeth/teeth_shape01', v)
        t, tu = tris(cf, cfu)
        q = normals(P1, t)[t].mean(1)[:, 2] > .30; t, tu = t[q], tu[q]
        x, y, w = S + H // 2, H + H // 2, H // 4
        self.col.paste((206, 196, 178, 255), (x, y, x + w, y + w // 2)); self.col.paste((112, 44, 42, 255), (x, y + w // 2, x + w, y + w))
        self.nrm.paste((128, 128, 60), (x, y, x + w, y + w))
        import glob
        m = glob.glob(D + '/teeth/materials/*.png')
        if m:
            self.col.paste(png(m[0], (w, w)).convert('RGBA'), (x, y)); cu = cu.copy(); cu[:, 1] = 1 - cu[:, 1]
        self.put(P1, normals(P1, t), t, tu, cu * (w - 1) + [x + .5, y + .5], 'teeth', v, lambda q: B.benda(D + '/teeth/teeth_shape01', q)[0])
        # --- rambut
        if p.get('rambut'):
            r = p['rambut']; path = f'{D}/hair/{r}'
            f = glob.glob(path + '/*diffuse.png')[0]
            P1, cu, cf, cfu = B.benda(path, v)
            t, tu = tris(cf, cfu); cu = cu.copy(); cu[:, 1] = 1 - cu[:, 1]
            a = np.asarray(png(f, (H, H), 'RGBA'), float) / 255
            l = a[..., :3] @ [.3, .59, .11]; on = a[..., 3] > .5
            l = l / max(np.percentile(l[on], 60), .02)
            uban = p.get('uban', 0)
            tone = np.array(dark) * (1 - uban) + np.array([.27, .26, .245]) * uban
            a[..., :3] = np.clip(l[..., None] ** .8 * tone * 1.9 + .012, 0, 1)
            # Warna dilebarkan ke daerah tembus pandang supaya tepinya tidak berpinggiran terang
            al = a[..., 3:]; blur = gaussian_filter(a[..., :3] * al, (4, 4, 0)) / np.maximum(gaussian_filter(al, (4, 4, 0)), .02)
            a[..., :3] = np.where(al > .4, a[..., :3], blur)
            self.col.paste(Image.fromarray((np.clip(a, 0, 1) * 255).astype('u1'), 'RGBA'), (S, 0))
            g = gaussian_filter(l, .8); gy, gx = np.gradient(g)
            self.nrm.paste(Image.fromarray((np.dstack([np.clip(.5 - gx * .9, 0, 1), np.clip(.5 + gy * .9, 0, 1), np.clip(.62 - (l - 1) * .12, .4, .8)]) * 255).astype('u1')), (S, 0))
            self.put(P1, normals(P1, t), t, tu, cu * (H - 1) + [S + .5, .5], 'hair', v, lambda q: B.benda(path, q)[0])
        self.rias(p, rng, dark)
        self.paint()
        self.col.paste(self.neck[0], self.neck[1]); self.nrm.paste((128, 128, 150), (*self.neck[1], S + H, S))

    def peta(self):
        """Letak 3D tiap piksel kulit wajah, dari titik-titik yang disebar rata di segitiga."""
        if hasattr(self, 'pos'):
            return self.pos
        S = self.S; t, tu = self.tri; M = 512
        rng = np.random.default_rng(0); n = 26
        w = rng.dirichlet((1, 1, 1), (len(t), n))
        P = np.einsum('tnk,tkd->tnd', w, self.v[t]).reshape(-1, 3); Q = np.einsum('tnk,tkd->tnd', w, self.uvpx[tu]).reshape(-1, 2) * M / S
        acc = np.zeros((M, M, 4)); i, j = np.clip(Q[:, 1].astype(int), 0, M - 1), np.clip(Q[:, 0].astype(int), 0, M - 1)
        np.add.at(acc, (i, j), np.concatenate([P, np.ones((len(P), 1))], 1))
        g = gaussian_filter(acc, (1.1, 1.1, 0)); pos = g[..., :3] / np.maximum(g[..., 3:], 1e-6)
        self.has = g[..., 3] > .05
        pos[~self.has] = 99
        self.pos = pos
        return pos

    def besar(self, m):
        return np.asarray(Image.fromarray(m.astype('f4')).resize((self.S, self.S), Image.BICUBIC), float)

    def lukis_kartu(self, B, path, warna, kuat):
        """Pindahkan gambar kartu (alis) ke tekstur kulit di bawahnya, jadi tidak ada tepi tajam."""
        import glob
        P, cu, cf, cfu = B.benda(path, self.v); t, tu = tris(cf, cfu)
        im = np.asarray(Image.open(glob.glob(path + '/*.png')[0]).convert('RGBA'), float)[..., 3] / 255; h, w = im.shape
        im = gaussian_filter(im, w / 700)
        n = 5200; rng = np.random.default_rng(1); k = rng.dirichlet((1, 1, 1), (len(t), n))
        X = np.einsum('tnk,tkd->tnd', k, P[t]).reshape(-1, 3); U = np.einsum('tnk,tkd->tnd', k, cu[tu]).reshape(-1, 2)
        al = im[np.clip(((1 - U[:, 1]) * h).astype(int), 0, h - 1), np.clip((U[:, 0] * w).astype(int), 0, w - 1)]
        X, al = X[al > .04], al[al > .04]
        ft, fu = self.tri; c = self.v[ft].mean(1)
        near = np.where((np.abs(c - X.mean(0)) < [1.1, .7, 1.2]).all(1) & (c[:, 2] > X[:, 2].min() - .5))[0]
        from scipy.spatial import cKDTree
        # Titik kulit rapat dengan uv-nya
        q = rng.dirichlet((1, 1, 1), (len(near), 220)); SP = np.einsum('tnk,tkd->tnd', q, self.v[ft[near]]).reshape(-1, 3); SU = np.einsum('tnk,tkd->tnd', q, self.uvpx[fu[near]]).reshape(-1, 2)
        d, ix = cKDTree(SP).query(X, k=3); wt = 1 / (d + 1e-4); px = (SU[ix] * wt[..., None]).sum(1) / wt.sum(1)[:, None]
        S = self.S; acc = np.zeros((S, S)); cnt = np.zeros((S, S))
        i, j = np.clip(px[:, 1], 0, S - 1).astype(int), np.clip(px[:, 0], 0, S - 1).astype(int)
        np.add.at(acc, (i, j), al); np.add.at(cnt, (i, j), 1)
        s0 = .75 * S / 1024
        m = gaussian_filter(acc, s0) / np.maximum(gaussian_filter(cnt, s0), .15)
        m = np.clip(m * 1.35, 0, 1)[..., None] * kuat
        self.skin = self.skin * (1 - m) + warna * m

    def rias(self, p, rng, dark):
        """Bayangan janggut, kumis, garis rambut, bibir, dan rona, menurut letaknya di wajah."""
        S, mid = self.S, self.mid; pos = self.peta(); x, y, z = np.abs(pos[..., 0]), pos[..., 1], pos[..., 2]
        E = lambda cx, cy, rx, ry, soft=.35: np.clip((1 - np.hypot((x - cx) / rx, (y - cy) / ry)) / soft, 0, 1)
        lip = lambda n: self.v[self.B.target(n)[0]].mean(0)
        mouth = (lip('mouth-upperlip-volume-incr')[1] + lip('mouth-lowerlip-volume-incr')[1]) / 2; nose = lip('nose-point-width-incr')[1]; chin = self.chin
        front = z > mid[2] - .95
        grain = rng.standard_normal((S, S)); grain = gaussian_filter(grain, (.75 * S / 1024, .5 * S / 1024)); grain = np.clip(grain / grain.std() * .26 + .82, .2, 1.3)
        def blend(m, warna, k, serat=False):
            m = self.besar(np.where(front, m, 0)); m = np.clip(m, 0, 1) * k
            if serat:
                m = np.clip(m * grain, 0, .96)
            self.skin = self.skin * (1 - m[..., None]) + np.array(warna) * m[..., None]
            if serat:
                self.skinN[..., 2] = np.maximum(self.skinN[..., 2], .56 + m * .4)
        if p['sex'] == 'male' and p['umur'] > 17:
            j = np.clip((mid[1] - .62 - y) / .16, 0, 1) * np.clip((y - chin + .30) / .2, 0, 1) * np.clip((x - .02) / .1 + .6, 0, 1) * (1 - E(0, mouth, .30, .13, .3))
            blend(gaussian_filter(j, 5), self.tone * [.52, .56, .62], p.get('janggut', .22), True)
        u = p.get('uban', 0); hair = np.array(dark) * (1 - u) + np.array([.40, .39, .37]) * u
        if p.get('kumis'):
            k = E(.13, mouth + .15, .27, .072, .5) * (1 - E(0, mouth, .30, .085, .3)) * np.clip(x / .025, .35, 1)
            blend(gaussian_filter(k, 1.2), hair, p['kumis'], True)
        if p.get('jenggot'):
            blend(gaussian_filter(E(0, chin + .06, .30, .26, .5), 2), hair, p['jenggot'], True)
        lip = E(0, mouth + .005, .27, .098, .4)
        if p['sex'] == 'female':
            blend(gaussian_filter(lip, 1.5), self.tone * [.92, .52, .50], p.get('lipstik', .42))
        blend(gaussian_filter(E(.46, mid[1] - .42, .30, .24, 1.0), 6), self.tone * [1.08, .82, .76], .20)
        blend(gaussian_filter(E(0, nose, .20, .17, 1.0), 5), self.tone * [1.05, .84, .78], .16)
        # Pangkal rambut: kulit kepala di bawah dan dekat rambut digelapkan bergradasi
        h = [q for q in self.parts if q['kind'] == 'hair' and len(q['T']) > 600]
        if h:
            from scipy.spatial import cKDTree
            d = np.full(pos.shape[:2], 9.); ok = self.has
            H = S // 2; al = np.asarray(self.col, float)[..., 3] / 255
            q = h[-1]; t = q['T']; w = np.random.default_rng(2).dirichlet((1, 1, 1), (len(t), 12))
            X = np.einsum('tnk,tkd->tnd', w, q['P'][t]).reshape(-1, 3); U = np.einsum('tnk,tkd->tnd', w, q['px'][t]).reshape(-1, 2)
            on = al[np.clip(U[:, 1].astype(int), 0, S - 1), np.clip(U[:, 0].astype(int), 0, S + H - 1)] > .5
            d[ok] = cKDTree(X[on]).query(pos[ok])[0]
            d = np.where(y > mid[1] - .1, d, 9.)
            front = np.ones_like(front)
            blend(gaussian_filter(np.clip((.115 - d) / .085, 0, 1) * (y > mid[1] + .15), 2.0), hair * 1.2, .72, True)

    def paint(self):
        S = self.S
        self.col.paste(Image.fromarray((np.clip(self.skin, 0, 1) * 255).astype('u1')).convert('RGBA'), (0, 0))
        self.nrm.paste(Image.fromarray((self.skinN * 255).astype('u1')), (0, 0))

    def put(self, P, N, t, tu, px, kind, v, again=None):
        """Titik dipecah menurut uv; px = letak piksel di atlas."""
        pair = np.stack([t.ravel(), tu.ravel()], 1)
        u, inv = np.unique(pair, axis=0, return_inverse=True)
        mo = {}
        for k, q in self.exp.items():
            d = (again(q) if again else q) - P
            mo[k] = d[u[:, 0]]
        self.parts.append(dict(P=P[u[:, 0]], N=N[u[:, 0]], px=px[u[:, 1]], T=inv.reshape(-1, 3), M=mo, kind=kind))
