"""Perabot rumah dan toko CC0 dari katalog Mint, diskalakan ke tinggi nyata. python perabot.py <mentah> <keluar>"""
import sys
from build import *
H = dict(kasur=.95, lemari=1.95, nakas=.55, lampu_meja=.45, tv=.62, rak_tv=.5, sofa=.82, kulkas=1.6, kompor=.92, gas=.42, wastafel=.38, kabinet=.9, magicom=.27, meja_makan=.9, kloset=.76, ember=.36, jam_dinding=.32, cermin=1.6,
         rak_sepatu=.42, helm=.27, gitar=1.0, lukisan=.6, palem_pot=1.3, tirai=1.6, teko=.24, rak_toko=1.7, kulkas_toko=1.85, kasir=.35, meja_kasir=1.0, manekin=1.78, rak_buku=1.8, lampu_gantung=1.6, bangku_kayu=.45, mesin_tiket=1.6,
         gerbang_tiket=1.0, kipas=.45, laptop=.22, meja_belajar=.78, nasi=.11, mie=.12, jahit=.32)
TINT = {'gas': (.45, .85, .35), 'lemari': (.72, .52, .36), 'kabinet': (.80, .66, .50), 'sofa': (.55, .62, .60), 'tirai': (.86, .74, .56), 'meja_kasir': (1, .96, .9)}
for name, h in H.items():
    P, N, U, T, (base, orm, nor) = read(f'{SRC}/{name}.glb')
    lo, hi = P.min(0), P.max(0)
    k = h / (hi[1] - lo[1])
    P = (P - [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]) * k
    big = h > .7
    s = 384 if big else 256
    b = np.asarray(base.resize((s, s), Image.LANCZOS), float) / 255
    if name in TINT:
        l = b.mean(-1, keepdims=True)
        white = np.clip((l - .55) / .2, 0, 1) * np.clip((.18 - (b.max(-1, keepdims=True) - b.min(-1, keepdims=True))) / .1, 0, 1)
        b = b * (1 - white) + b * np.array(TINT[name]) * white
    g = Glb()
    f = lambda a: np.asarray(a, 'f4')
    n, o = np.asarray(nor.resize((s // 2,) * 2, Image.LANCZOS)), np.asarray(orm.resize((s // 2,) * 2, Image.LANCZOS))
    g.j['materials'] = [{'name': name, 'pbrMetallicRoughness': {'baseColorTexture': {'index': g.image(Image.fromarray((b * 255).astype('u1')))}, 'metallicFactor': 0}, 'normalTexture': {'index': g.image(Image.fromarray(np.dstack([n[..., 0], n[..., 1], o[..., 1]])))}}]
    at = {'POSITION': g.acc(f(P), 'VEC3', 34962, True), 'NORMAL': g.acc(f(N), 'VEC3', 34962), 'TEXCOORD_0': g.acc(f(U % 1.0000001), 'VEC2', 34962)}
    g.j['meshes'] = [{'name': 'bodi', 'primitives': [{'attributes': at, 'indices': g.acc(T.reshape(-1).astype('u4'), 'SCALAR', 34963), 'material': 0}]}]
    g.j['nodes'] = [{'name': 'bodi', 'mesh': 0}]
    g.j['scenes'][0]['nodes'] = [0]
    g.save(f'{OUT}/{name}.glb')
    print(f"{name}:[{','.join(str(round(float(v), 2)) for v in (hi - lo) * k)}]", end=' ')
