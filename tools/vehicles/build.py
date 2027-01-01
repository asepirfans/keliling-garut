"""Kendaraan CC0 dari katalog Mint (github.com/mintdotgg/free-3d-models) menjadi bagian-bagian yang bisa bergerak.
python build.py <folder glb mentah> <keluar>
Roda dan setang dipisah dari mesh tunggalnya, warna cat dijadikan masker supaya bisa diganti, dan lampu ditandai."""
import io, json, os, struct, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '../lib'))
from glb import Glb

SRC, OUT = sys.argv[1], sys.argv[2]
# Semua angka dalam ruang model asli (panjang sekitar 1,9). wheel: (z depan, z belakang, jari-jari, x dalam)
SPEC = {
    'motor': dict(src='modern-commuter-scooter', scale=.90, size=1024, wheels=(.706, -.617, .245, None), rear=-.695, cat='abu', head=[(-.09, .09, .37, .53, .45, 1)], tail=[(-.13, .13, -.06, .08, -1, -.76)]),
    'angkot': dict(src='indonesian-angkot-minivan', scale=1.86, size=1024, wheels=(.509, -.556, .146, .23), cat='hijau', head=[(.25, .36, -.12, 0, .84, 1)], tail=[(.27, .45, -.07, .07, -1, -.86)]),
    'mpv': dict(src='minivan', scale=2.32, size=1024, wheels=(.589, -.570, .147, .22), cat='putih', head=[(.2, .37, -.07, .03, .7, 1)], tail=[(.2, .4, 0, .13, -1, -.8)]),
    'hatch': dict(src='blue-hatchback-car', scale=2.0, size=1024, wheels=(.5615, -.6375, .157, .29), cat='biru', head=[(.2, .41, -.12, -.01, .7, 1)], tail=[(.22, .4, -.02, .11, -1, -.7)]),
    'pikap': dict(src='japanese-kei-truck', scale=1.80, size=1024, wheels=(.4885, -.563, .147, .26), cat='putih', head=[(.22, .34, -.06, .06, .86, 1)], tail=[(.2, .4, -.26, -.1, -1, -.9)]),
}


def read(f):
    b = open(f, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    j, data = json.loads(b[20:20 + n]), b[28 + n:]

    def acc(i):
        a = j['accessors'][i]
        v = j['bufferViews'][a['bufferView']]
        w, t = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']], {5126: 'f4', 5125: 'u4', 5123: 'u2'}[a['componentType']]
        return np.frombuffer(data, t, a['count'] * w, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, w)
    p = j['meshes'][0]['primitives'][0]
    ims = []
    for x in j['images']:
        v = j['bufferViews'][x['bufferView']]
        o = v.get('byteOffset', 0)
        ims.append(Image.open(io.BytesIO(data[o:o + v['byteLength']])).convert('RGB'))
    A = p['attributes']
    return acc(A['POSITION']).astype(float), acc(A['NORMAL']).astype(float), acc(A['TEXCOORD_0']).astype(float), acc(p['indices']).reshape(-1, 3).astype(int), ims


smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def paint(c, kind):
    """Masker cat 0-1 dan warna yang catnya sudah dinetralkan."""
    l = c @ [.2126, .7152, .0722]
    hi, lo = c.max(-1), c.min(-1)
    sat = (hi - lo) / np.maximum(hi, .02)
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    if kind == 'hijau':
        m = smooth(.10, .28, sat) * smooth(0, .06, g - np.maximum(r, b))
        l = hi
    elif kind == 'biru':
        m = smooth(.22, .42, sat) * smooth(0, .05, b - r)
        l = hi
    elif kind == 'putih':
        m = smooth(.68, .82, l) * smooth(.2, .1, sat)
    else:
        m = smooth(.30, .42, l) * smooth(.25, .15, sat)
    ref = np.median(l[m > .8])
    flat = np.clip(l / ref * .72, 0, 1)[..., None]
    return m, c * (1 - m[..., None]) + flat * m[..., None]


def build(name, s):
    P, N, U, T, (base, orm, nor) = read(f'{SRC}/{s["src"]}.glb')
    y0 = P[:, 1].min()
    zf, zr, r, xin = s['wheels']
    c = P[T]
    part = np.full(len(T), 'bodi', dtype='<U10')

    def disc(z, y, k, lo, hi):
        return ((np.hypot(c[..., 2] - z, c[..., 1] - y) < r * k) & (c[..., 0] > lo) & (c[..., 0] < hi)).all(1)
    if name == 'motor':
        fy, ry = y0 + r, s['rear'] + r
        part[disc(zf, fy, 1.5, -.125, .125) & (c[..., 2] > .50).all(1) & (c[..., 1] < -.07).all(1)] = 'stang'  # spatbor ikut garpu
        part[((c[..., 1] > .345) & (c[..., 2] > .18)).all(1)] = 'stang'
        part[disc(zf, fy, 1.02, -.075, .075)] = 'roda_d'
        part[disc(zr, ry, 1.02, -.075, .075) & (c[..., 1] < ry + r * .5).all(1)] = 'roda_b'
        centres = {'roda_d': (0, fy, zf), 'roda_b': (0, ry, zr)}
    else:
        centres = {}
        for tag, z in (('d', zf), ('b', zr)):
            for side, sg in (('ki', 1), ('ka', -1)):
                k = disc(z, y0 + r, 1.03, *((xin, 1) if sg > 0 else (-1, -xin)))
                part[k] = f'roda_{tag}_{side}'
                centres[f'roda_{tag}_{side}'] = (0, y0 + r, z)
    size = s['size']
    b = np.asarray(base.resize((size, size), Image.LANCZOS), float) / 255
    mask, col = paint(b, s['cat'])
    n = np.asarray(nor.resize((size // 2,) * 2, Image.LANCZOS), float)
    o = np.asarray(orm.resize((size // 2,) * 2, Image.LANCZOS), float)
    # Alfa warna = 0,5 + 0,5 x masker cat, supaya RGB tidak hilang saat dikompresi.
    colour = Image.fromarray((np.dstack([col, .5 + .5 * mask]) * 255).round().astype('u1'), 'RGBA')
    detail = Image.fromarray(np.dstack([n[..., 0], n[..., 1], o[..., 1]]).round().astype('u1'))
    k = s['scale']
    at = lambda box: ((np.abs(P[:, 0]) if box[0] > 0 else P[:, 0]) >= box[0]) & ((np.abs(P[:, 0]) if box[0] > 0 else P[:, 0]) <= box[1]) & (P[:, 1] >= box[2]) & (P[:, 1] <= box[3]) & (P[:, 2] >= box[4]) & (P[:, 2] <= box[5])
    lamp = np.zeros(len(P))
    for q in s['head']:
        lamp[at(q)] = .5
    tex = np.asarray(base)
    px = tex[np.clip((U[:, 1] % 1 * tex.shape[0]).astype(int), 0, tex.shape[0] - 1), np.clip((U[:, 0] % 1 * tex.shape[1]).astype(int), 0, tex.shape[1] - 1)].astype(float)
    for q in s['tail']:
        lamp[at(q) & (px[:, 0] > px[:, 1] * 1.35) & (px[:, 0] > 70)] = 1
    g = Glb()
    j = g.j
    j['materials'] = [{'name': name, 'pbrMetallicRoughness': {'baseColorTexture': {'index': g.image(colour)}, 'metallicFactor': 0}, 'normalTexture': {'index': g.image(detail)}}]
    j['meshes'] = []
    f = lambda a: np.asarray(a, 'f4')
    for q in np.unique(part):
        t = T[part == q]
        use, inv = np.unique(t, return_inverse=True)
        wheel = q.startswith('roda')
        info = np.stack([np.full(len(use), 0. if wheel else 1.) * (lamp[use] == 0), lamp[use] * (not wheel)], 1)
        pos = (P[use] - [0, y0, 0]) * k
        if wheel:  # titik ukur poros: dua titik semu di pusat roda tidak perlu; pusat disimpan sebagai data
            pass
        at_ = {'POSITION': g.acc(f(pos), 'VEC3', 34962, True), 'NORMAL': g.acc(f(N[use]), 'VEC3', 34962), 'TEXCOORD_0': g.acc(f(U[use] % 1.0000001), 'VEC2', 34962), 'TEXCOORD_1': g.acc(f(info), 'VEC2', 34962)}
        j['meshes'].append({'name': q, 'primitives': [{'attributes': at_, 'indices': g.acc(inv.reshape(-1).astype('u4'), 'SCALAR', 34963), 'material': 0}]})
        node = {'name': q, 'mesh': len(j['meshes']) - 1}
        if wheel:
            x = 0 if name == 'motor' else pos[:, 0].mean()
            node['extras'] = {'poros': [round(float(v), 4) for v in (x, (centres[q][1] - y0) * k, centres[q][2] * k)]}
        j['nodes'].append(node)
        j['scenes'][0]['nodes'].append(len(j['nodes']) - 1)
        print(name, q, len(t), node.get('extras', ''), flush=True)
    size3 = (P.max(0) - P.min(0)) * k
    print(name, 'ukuran', size3.round(2), 'jarak sumbu', round((zf - zr) * k, 2), 'roda', round(r * k, 3), 'cat', round(float((mask > .5).mean()), 2))
    g.save(f'{OUT}/{name}.glb')


if __name__ == "__main__":
  for n in sys.argv[3:] or SPEC:
      build(n, SPEC[n])
