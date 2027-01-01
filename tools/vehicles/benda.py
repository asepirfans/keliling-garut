"""Benda bertekstur CC0 dari katalog Mint, diskalakan ke meter dengan alas di y=0. python benda.py <mentah> <keluar>"""
import sys
from build import *
ITEMS = {'palem': ('palm-tree', 11.0), 'domba': ('ram-curled-horns', 1.25), 'mainan': ('childrens-playground-set', 3.4), 'pancuran': ('stone-garden-fountain', 1.9)}
for name, (src, height) in ITEMS.items():
    P, N, U, T, (base, orm, nor) = read(f'{SRC}/{src}.glb')
    P = (P - [(P[:, 0].max() + P[:, 0].min()) / 2, P[:, 1].min(), (P[:, 2].max() + P[:, 2].min()) / 2]) * height / (P[:, 1].max() - P[:, 1].min())
    g = Glb()
    f = lambda a: np.asarray(a, 'f4')
    n, o = np.asarray(nor.resize((256, 256), Image.LANCZOS)), np.asarray(orm.resize((256, 256), Image.LANCZOS))
    g.j['materials'] = [{'name': name, 'pbrMetallicRoughness': {'baseColorTexture': {'index': g.image(base.resize((512, 512), Image.LANCZOS))}, 'metallicFactor': 0}, 'normalTexture': {'index': g.image(Image.fromarray(np.dstack([n[..., 0], n[..., 1], o[..., 1]])))}, 'doubleSided': name == 'palem'}]
    at = {'POSITION': g.acc(f(P), 'VEC3', 34962, True), 'NORMAL': g.acc(f(N), 'VEC3', 34962), 'TEXCOORD_0': g.acc(f(U % 1.0000001), 'VEC2', 34962)}
    g.j['meshes'] = [{'name': 'bodi', 'primitives': [{'attributes': at, 'indices': g.acc(T.reshape(-1).astype('u4'), 'SCALAR', 34963), 'material': 0}]}]
    g.j['nodes'] = [{'name': 'bodi', 'mesh': 0}]
    g.j['scenes'][0]['nodes'] = [0]
    g.save(f'{OUT}/{name}.glb')
    print(name, (P.max(0) - P.min(0)).round(2))
