"""Baju Asep: kepala dan rambut Male_Adult_10 di atas badan avatar Rocketbox lain. python baju.py <GLB mentah avatar.py> <keluar>"""
import io, json, struct, sys, os
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '../lib'))
from glb import Glb
SRC, OUT = sys.argv[1], sys.argv[2]
TY = {5126: 'f4', 5125: 'u4', 5123: 'u2', 5121: 'u1'}


def read(n):
    b = open(f'{SRC}/{n}.glb', 'rb').read()
    k = struct.unpack('<I', b[12:16])[0]
    j, d = json.loads(b[20:20 + k]), b[28 + k:]

    def acc(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]
        w = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
        return np.frombuffer(d, TY[a['componentType']], a['count'] * w, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, w)
    im = []
    for x in j['images']:
        v = j['bufferViews'][x['bufferView']]; o = v.get('byteOffset', 0)
        im.append(Image.open(io.BytesIO(d[o:o + v['byteLength']])))
    return j, acc, im


def world(j):
    N, M = j['nodes'], {}

    def go(i, p):
        n = N[i]; x, y, z, w = n.get('rotation', [0, 0, 0, 1])
        R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
        m = np.eye(4); m[:3, :3] = R; m[:3, 3] = n.get('translation', [0, 0, 0]); M[i] = p @ m
        for c in n.get('children', []):
            go(c, M[i])
    go(0, np.eye(4))
    return M


J0, A0, I0 = read('asep')
p0 = J0['meshes'][0]['primitives'][0]
W0 = world(J0)
S = I0[0].height


def skin(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    y = .299 * r + .587 * g + .114 * b
    cb, cr = .5 - .1687 * r - .3313 * g + .5 * b, .5 + .5 * r - .4187 * g - .0813 * b
    return np.clip(1.8 * np.exp(-(((cr - .60) / .05) ** 2 + ((cb - .40) / .05) ** 2)) * np.clip((y - .2) / .2, 0, 1), 0, 1)


def hands(A, p, J, img):
    """Warna rata-rata kulit tangan, dibaca dari titik yang ikut tulang tangan."""
    names = [n['name'] for n in J['nodes']]
    jo, we, uv = A(p['attributes']['JOINTS_0']), A(p['attributes']['WEIGHTS_0']), A(p['attributes']['TEXCOORD_0'])
    top = jo[np.arange(len(jo)), we.argmax(1)]
    ok = np.array(['Hand' in names[t] for t in top])
    a = np.asarray(img.convert('RGB'), float) / 255
    c = a[np.clip((uv[ok, 1] * a.shape[0]).astype(int), 0, a.shape[0] - 1), np.clip((uv[ok, 0] * a.shape[1]).astype(int), 0, a.shape[1] - 1)]
    return np.median(c ** 2.2, 0)


ref = hands(A0, p0, J0, I0[0])
for name, src in (l.split('=') for l in sys.argv[3:]):
    J, A, I = read(src)
    p = J['meshes'][0]['primitives'][0]
    W = world(J)
    na, nb = [n['name'] for n in J0['nodes'][:-1]], [n['name'] for n in J['nodes'][:-1]]
    remap = np.array([na.index(n) for n in nb])
    out = {k: [] for k in ('POSITION', 'NORMAL', 'TEXCOORD_0', 'TEXCOORD_1', 'JOINTS_0', 'WEIGHTS_0')}
    morph = [[] for _ in p0['targets']]
    tri, off = [], 0
    for (acc, q, want) in ((A0, p0, lambda u: u[:, 1] != .5), (A, p, lambda u: (u[:, 1] == .5))):
        at = {k: acc(q['attributes'][k]) for k in out}
        keep = want(at['TEXCOORD_1'])
        T = acc(q['indices']).reshape(-1, 3)
        T = T[keep[T].all(1)]
        use, inv = np.unique(T, return_inverse=True)
        v = {k: a[use].astype('f8' if k != 'JOINTS_0' else a.dtype) for k, a in at.items()}
        if q is p:  # ikat ulang badan ke rangka Asep
            ibm = acc(J['skins'][0]['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
            B = np.array([W0[remap[i]] @ ibm[i] for i in range(len(nb))])
            m = (B[v['JOINTS_0']] * v['WEIGHTS_0'][..., None, None]).sum(1)
            v['POSITION'] = np.einsum('nij,nj->ni', m[:, :3, :3], v['POSITION']) + m[:, :3, 3]
            v['NORMAL'] = np.einsum('nij,nj->ni', m[:, :3, :3], v['NORMAL']); v['NORMAL'] /= np.linalg.norm(v['NORMAL'], axis=1, keepdims=True)
            v['JOINTS_0'] = remap[v['JOINTS_0']].astype('u1')
        for k in out:
            out[k].append(v[k])
        for i, t in enumerate(p0['targets']):
            morph[i].append(A0(t['POSITION'])[use] if q is p0 else np.zeros((len(use), 3)))
        tri.append(inv.reshape(-1, 3) + off); off += len(use)
    col, nrm = I0[0].convert('RGBA').copy(), I0[1].convert('RGB').copy()
    w = I[0].height
    body = I[0].convert('RGB').crop((w, 0, 2 * w, w)).resize((S, S), Image.LANCZOS)
    a = np.asarray(body, float) / 255
    mine = hands(A, p, J, I[0])
    m = skin(a)[..., None]
    lin = a ** 2.2
    a = np.clip(lin * (1 - m) + lin * np.clip(ref / np.maximum(mine, .01), .4, 1.9) * m, 0, 1) ** (1 / 2.2)
    col.paste(Image.fromarray((a * 255).astype('u1')).convert('RGBA'), (S, 0))
    nrm.paste(I[1].convert('RGB').crop((w, 0, 2 * w, w)).resize((S, S), Image.LANCZOS), (S, 0))
    g = Glb(); j = g.j
    f = lambda a: np.asarray(a, 'f4')
    cat = np.concatenate
    j['nodes'] = [dict(n) for n in J0['nodes']]
    ty = {'POSITION': 'VEC3', 'NORMAL': 'VEC3', 'TEXCOORD_0': 'VEC2', 'TEXCOORD_1': 'VEC2', 'JOINTS_0': 'VEC4', 'WEIGHTS_0': 'VEC4'}
    attr = {k: g.acc(cat(v).astype('u1') if k == 'JOINTS_0' else f(cat(v)), ty[k], 34962, k == 'POSITION') for k, v in out.items()}
    j['materials'] = [{'name': 'karakter', 'pbrMetallicRoughness': {'baseColorTexture': {'index': g.image(col)}, 'metallicFactor': 0}, 'normalTexture': {'index': g.image(nrm)}, 'alphaMode': 'MASK', 'alphaCutoff': .45, 'doubleSided': True}]
    j['meshes'] = [{'name': 'tubuh', 'primitives': [{'attributes': attr, 'indices': g.acc(cat(tri).astype('u4').reshape(-1), 'SCALAR', 34963), 'material': 0, 'targets': [{'POSITION': g.acc(f(cat(t)), 'VEC3', 34962, True)} for t in morph]}], 'weights': [0] * len(morph), 'extras': J0['meshes'][0].get('extras', {})}]
    j['skins'] = [{'joints': J0['skins'][0]['joints'], 'inverseBindMatrices': g.acc(f(A0(J0['skins'][0]['inverseBindMatrices'])), 'MAT4'), 'skeleton': 0}]
    j['scenes'][0]['nodes'] = J0['scenes'][0]['nodes']
    g.save(f'{OUT}/asep_{name}.glb')
    print(name, src, sum(map(len, tri)), 'segitiga, kulit', (ref / mine).round(2), flush=True)
