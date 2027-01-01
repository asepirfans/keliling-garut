"""Alat bantu pemodelan di Blender. Koordinat memakai sumbu game: X kanan(-)/kiri(+), Y atas, Z depan; meter."""
import math, os, sys
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '../lib'))
from glb import Glb

# nama: (warna linear-ish sRGB, kasar, logam, bisa diwarnai, menyala)
MATS = {
    'cat': ('#c9c9c9', .28, .0, 1, 0), 'cat2': ('#e9e9e6', .32, 0, 0, 0), 'plastik': ('#1b1c1e', .55, 0, 0, 0), 'karet': ('#17171a', .9, 0, 0, 0), 'jok': ('#1d1b1a', .62, 0, 0, 0),
    'krom': ('#c8ccd0', .18, 1, 0, 0), 'besi': ('#6d7074', .45, .9, 0, 0), 'mesin': ('#4b4d50', .5, .8, 0, 0), 'kaca': ('#10161a', .06, .0, 0, 0), 'lampu': ('#f4f1e6', .12, 0, 0, 1),
    'merah': ('#a01712', .2, 0, 0, 2), 'pegas': ('#a01712', .4, .3, 0, 0), 'sein': ('#d8791a', .2, 0, 0, 0), 'plat': ('#101113', .5, 0, 0, 0), 'celah': ('#0b0c0d', .9, 0, 0, 0), 'velg': ('#a9adb2', .32, .85, 0, 0),
    'kayu': ('#8a6440', .75, 0, 0, 0), 'kayu2': ('#5d4129', .8, 0, 0, 0), 'terpal': ('#2f5fa8', .7, 0, 1, 0), 'spanduk': ('#efe7d2', .75, 0, 0, 0), 'beton': ('#9b978e', .92, 0, 0, 0),
    'biru': ('#2456a6', .5, 0, 1, 0), 'kuning': ('#d9a521', .5, 0, 0, 0), 'hijau': ('#3f7a3a', .5, 0, 0, 0), 'daun': ('#46652f', .8, 0, 0, 0), 'tanah': ('#7a4b32', .9, 0, 0, 0), 'putih': ('#e8e5dc', .6, 0, 0, 0),
    'aluminium': ('#b9bcbf', .35, .8, 0, 0), 'kertas': ('#d8b98a', .8, 0, 0, 0), 'dodol': ('#3a2015', .45, 0, 0, 0), 'bohlam': ('#fff0c8', .3, 0, 0, 1),
    'marun': ('#7a1f1c', .38, 0, 0, 0), 'emas': ('#c9972f', .3, .75, 0, 0), 'hijau_tua': ('#1f5a3c', .4, 0, 0, 0), 'kulit': ('#3b2417', .55, 0, 0, 0), 'kanvas': ('#23262b', .75, 0, 0, 0),
}
NAMES = list(MATS)
lin = lambda h: [((int(h[i:i + 2], 16) / 255) ** 2.2) for i in (1, 3, 5)]
B = lambda p: Vector((p[0], -p[2], p[1]))  # game -> blender


class Part:
    """Satu simpul GLB; kumpulan bentuk dengan bahan per sisi."""

    def __init__(self, name, pivot=(0, 0, 0), parent=None):
        self.name, self.pivot, self.parent, self.meshes = name, pivot, parent, []

    def add(self, verts, faces, mat, sub=0, bevel=0, solid=0, mirror=False, auto=38, cut=None):
        """verts dalam sumbu game. mat: nama atau daftar per sisi. sub: tingkat subdivision."""
        me = bpy.data.meshes.new('m')
        me.from_pydata([B(v) for v in verts], [], [list(f) for f in faces])
        for n in NAMES:
            me.materials.append(bpy.data.materials.get(n) or bpy.data.materials.new(n))
        me.polygons.foreach_set('material_index', [NAMES.index(mat if isinstance(mat, str) else mat[i]) for i in range(len(me.polygons))])
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new('o', me)
        bpy.context.collection.objects.link(ob)
        if solid:
            m = ob.modifiers.new('s', 'SOLIDIFY'); m.thickness = solid; m.offset = 0
        if bevel:
            m = ob.modifiers.new('b', 'BEVEL'); m.width = bevel; m.segments = 2; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(35)
        if sub:
            m = ob.modifiers.new('u', 'SUBSURF'); m.levels = m.render_levels = sub
        for c in cut or []:
            m = ob.modifiers.new('c', 'BOOLEAN'); m.object = c; m.operation = 'DIFFERENCE'; m.solver = 'EXACT'
        self.meshes.append((ob, auto))
        if mirror:
            idx = [tuple(reversed(f)) for f in faces]
            self.add([(-v[0], v[1], v[2]) for v in verts], idx, mat, sub, bevel, solid, False, auto, cut)
        return ob

    # --- bentuk dasar
    def box(self, c, s, mat, bevel=.004, rot=(0, 0, 0), mirror=False, taper=1.):
        x, y, z = (q / 2 for q in s)
        v = [(sx * x * (taper if sy > 0 else 1), sy * y, sz * z * (taper if sy > 0 else 1)) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
        R = np.array(rotm(rot))
        v = [tuple(R @ np.array(p) + np.array(c)) for p in v]
        return self.add(v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], mat, bevel=bevel, mirror=mirror)

    def tube(self, path, r, mat, seg=10, mirror=False, cap=True):
        """Pipa mengikuti titik-titik; r bisa daftar jari-jari."""
        P = [np.array(p, float) for p in path]
        rs = r if isinstance(r, (list, tuple)) else [r] * len(P)
        V, F = [], []
        up = None
        for i, p in enumerate(P):
            d = P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]
            d /= np.linalg.norm(d)
            if up is None:
                up = np.array([0, 1, 0]) if abs(d[1]) < .9 else np.array([1, 0, 0])
            a = np.cross(d, up); a /= np.linalg.norm(a)
            up = np.cross(a, d)
            for k in range(seg):
                t = 2 * math.pi * k / seg
                V.append(tuple(p + (a * math.cos(t) + up * math.sin(t)) * rs[i]))
        for i in range(len(P) - 1):
            for k in range(seg):
                F.append((i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k))
        if cap:
            F += [tuple(range(seg)), tuple(range((len(P) - 1) * seg, len(P) * seg))]
        return self.add(V, F, mat, mirror=mirror)

    def lathe(self, prof, c, mat, axis='x', seg=28, mirror=False):
        """Putar profil [(jarak sumbu, jari-jari)] di sekitar sumbu."""
        V, F, M = [], [], []
        for a, r in prof:
            for k in range(seg):
                t = 2 * math.pi * k / seg
                u, w = r * math.cos(t), r * math.sin(t)
                V.append({'x': (c[0] + a, c[1] + u, c[2] + w), 'y': (c[0] + u, c[1] + a, c[2] + w), 'z': (c[0] + u, c[1] + w, c[2] + a)}[axis])
        for i in range(len(prof) - 1):
            for k in range(seg):
                F.append((i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k))
                M.append(mat if isinstance(mat, str) else mat[i])
        return self.add(V, F, M, mirror=mirror)

    def loft(self, secs, mat, seg=14, sub=1, mirror=False, cut=None):
        """Kulit mulus lewat penampang superelips: (x, y, z, setengah lebar, setengah tinggi, pangkat, miring derajat)."""
        V, F = [], []
        for x, y, z, w, h, n, tilt in secs:
            ct, st = math.cos(math.radians(tilt)), math.sin(math.radians(tilt))
            for k in range(seg):
                t = 2 * math.pi * k / seg
                c, s = math.cos(t), math.sin(t)
                u, q = math.copysign(abs(c) ** (2 / n), c) * w, math.copysign(abs(s) ** (2 / n), s) * h
                V.append((x + u, y + q * ct, z + q * st))
        for i in range(len(secs) - 1):
            for k in range(seg):
                F.append((i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k))
        F += [tuple(range(seg)), tuple(range((len(secs) - 1) * seg, len(secs) * seg))]
        return self.add(V, F, mat, sub=sub, mirror=mirror, auto=50, cut=cut)

    def sheet(self, grid, mat, thick=.0, sub=0, mirror=False, auto=40):
        """Lembaran dari kisi titik [baris][kolom]."""
        r, c = len(grid), len(grid[0])
        V = [tuple(p) for row in grid for p in row]
        F = [(i * c + k, i * c + k + 1, (i + 1) * c + k + 1, (i + 1) * c + k) for i in range(r - 1) for k in range(c - 1)]
        return self.add(V, F, mat, sub=sub, solid=thick, mirror=mirror, auto=auto)


def rotm(r):
    x, y, z = (math.radians(a) for a in r)
    return (Matrix.Rotation(y, 3, 'Y') @ Matrix.Rotation(x, 3, 'X') @ Matrix.Rotation(z, 3, 'Z'))


def cutter(c, r, w):
    """Tabung melintang untuk lubang roda."""
    me = bpy.data.meshes.new('cut')
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=36, radius1=r, radius2=r, depth=w)
    bm.to_mesh(me)
    me.materials.append(None)
    ob = bpy.data.objects.new('cut', me)
    ob.matrix_world = Matrix.Translation(B(c)) @ Matrix.Rotation(math.pi / 2, 4, 'Y')
    bpy.context.collection.objects.link(ob)
    return ob


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def save(parts, path):
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    g = Glb()
    j = g.j
    j['materials'] = [{'name': 'benda', 'pbrMetallicRoughness': {'metallicFactor': 0, 'roughnessFactor': .6}}]
    j['meshes'] = []
    count = 0
    idx = {}
    for part in parts:
        P, N, C, U, U1, T = [], [], [], [], [], []
        off = 0
        for ob, auto in part.meshes:
            ev = ob.evaluated_get(dg)
            me = ev.to_mesh()
            for p in me.polygons:
                p.use_smooth = True
            me.calc_loop_triangles()
            nv = len(me.vertices)
            co = np.empty(nv * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
            lt = me.loop_triangles
            tv = np.empty(len(lt) * 3, int); lt.foreach_get('vertices', tv); tv = tv.reshape(-1, 3)
            tm = np.empty(len(lt), int); lt.foreach_get('material_index', tm)
            f = np.cross(co[tv[:, 1]] - co[tv[:, 0]], co[tv[:, 2]] - co[tv[:, 0]])
            area = np.linalg.norm(f, axis=1, keepdims=True)
            keep = area[:, 0] > 1e-10
            tv, tm, f, area = tv[keep], tm[keep], f[keep], area[keep]
            fn = f / area
            # Normal per sudut: rata-rata sisi tetangga yang beda arahnya di bawah batas sudut.
            by = [[] for _ in range(nv)]
            for ti, t in enumerate(tv):
                for v in t:
                    by[v].append(ti)
            cs = math.cos(math.radians(auto))
            key, out = {}, []
            for ti, t in enumerate(tv):
                tri = []
                for v in t:
                    nb = np.array(by[v])
                    ok = nb[(fn[nb] @ fn[ti]) > cs]
                    n = f[ok].sum(0)
                    n = n / np.linalg.norm(n)
                    k = (int(v), int(tm[ti]), *np.round(n, 2))
                    if k not in key:
                        key[k] = len(key)
                        m = MATS[NAMES[tm[ti]]]
                        P.append(co[v]); N.append(n); C.append(lin(m[0]) + [1.0]); U.append((m[1], m[2])); U1.append((m[3], m[4] / 2))
                    tri.append(key[k] + off)
                out.append(tri)
            T += out
            off += len(key)
            ev.to_mesh_clear()
        A = lambda a: np.asarray(a, 'f4')
        G = lambda a: np.stack([A(a)[:, 0], A(a)[:, 2], -A(a)[:, 1]], 1)
        pos = G(P) - A(part.pivot)
        attr = {'POSITION': g.acc(pos, 'VEC3', 34962, True), 'NORMAL': g.acc(G(N), 'VEC3', 34962), 'COLOR_0': g.acc(A(C), 'VEC4', 34962),
                'TEXCOORD_0': g.acc(A(U), 'VEC2', 34962), 'TEXCOORD_1': g.acc(A(U1), 'VEC2', 34962)}
        j['meshes'].append({'name': part.name, 'primitives': [{'attributes': attr, 'indices': g.acc(np.array(T, 'u4').reshape(-1), 'SCALAR', 34963), 'material': 0}]})
        pp = np.array(parts[idx[part.parent]].pivot if part.parent else (0, 0, 0))
        j['nodes'].append({'name': part.name, 'mesh': len(j['meshes']) - 1, 'translation': (np.array(part.pivot) - pp).tolist()})
        idx[part.name] = len(j['nodes']) - 1
        if part.parent:
            j['nodes'][idx[part.parent]].setdefault('children', []).append(idx[part.name])
        else:
            j['scenes'][0]['nodes'].append(idx[part.name])
        count += len(T)
    g.save(path)
    print(os.path.basename(path), count, 'segitiga', flush=True)
