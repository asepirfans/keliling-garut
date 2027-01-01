"""Kuda Rocketbox menjadi GLB ber-rangka untuk delman. Rangka diistirahatkan tegak; geraknya prosedural di src/city/horse.ts."""
import glob
from common import *
from PIL import Image
SRC, OUT = sys.argv[1], sys.argv[2]
D = f'{SRC}/Animals/Horse_Brown_01'
arm = load(f'{D}/Export/Horse_Brown_01.fbx')
ob = next(o for o in bpy.data.objects if o.type == 'MESH')
me = ob.data
SKIP = {'horse Xtra Mouth', 'horse Xtra Eye L', 'horse Xtra Eye R', 'horse L Finger01', 'horse R Finger01', 'horse L Toe01', 'horse R Toe01'}
bones = [b for b in arm.data.bones if b.name not in SKIP]
nice = lambda n: n.replace('horse ', '').replace(' ', '')
idx = {b.name: i for i, b in enumerate(bones)}


def keep(b):
    while b.name in SKIP:
        b = b.parent
    return b.name


K = .74  # kuda delman lebih kecil dari kuda tunggang
M = C @ ob.matrix_world
A = np.array(M.to_3x3())
co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co)
P = (co.reshape(-1, 3) @ A.T + np.array(M.translation))
g0 = P[:, 1].min()
W = np.zeros((len(P), len(bones)))
vg = {g.index: idx[keep(arm.data.bones[g.name])] for g in ob.vertex_groups if g.name in arm.data.bones}
for v in me.vertices:
    for q in v.groups:
        if q.group in vg:
            W[v.index, vg[q.group]] += q.weight
me.calc_loop_triangles()
lt = me.loop_triangles
tv, tl = np.empty(len(lt) * 3, int), np.empty(len(lt) * 3, int)
lt.foreach_get('vertices', tv); lt.foreach_get('loops', tl)
uv = np.empty(len(me.loops) * 2); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
nr = np.empty(len(me.loops) * 3); me.corner_normals.foreach_get('vector', nr); nr = nr.reshape(-1, 3) @ A.T
nr /= np.linalg.norm(nr, axis=1, keepdims=True)
key = np.concatenate([tv[:, None], np.round(uv[tl] * 8192).astype(int), np.round(nr[tl] * 30).astype(int)], 1)
_, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
vi = tv[first]
pos = (P[vi] - [0, g0, 0]) * K
top = np.argsort(-W[vi], 1)[:, :4]
ww = np.take_along_axis(W[vi], top, 1); ww /= ww.sum(1, keepdims=True)
head = [(np.array((C @ arm.matrix_world @ b.head_local.to_4d())[:3]) - [0, g0, 0]) * K for b in bones]
g = Glb(); j = g.j
for i, b in enumerate(bones):
    p = idx[keep(b.parent)] if b.parent else -1
    ch = [k for k, c in enumerate(bones) if c.parent and idx[keep(c.parent)] == i]
    j['nodes'].append({'name': nice(b.name), 'translation': [float(x) for x in (head[i] - head[p] if p >= 0 else head[i])], **({'children': ch} if ch else {})})
ibm = []
for h in head:
    m = np.eye(4, dtype='f4'); m[3, :3] = -h; ibm.append(m)
f = lambda a: np.asarray(a, 'f4')
im = Image.open(glob.glob(f'{D}/Textures/*color*')[0]).convert('RGB').resize((512, 512), Image.LANCZOS)
j['materials'] = [{'name': 'kuda', 'pbrMetallicRoughness': {'baseColorTexture': {'index': g.image(im)}, 'metallicFactor': 0, 'roughnessFactor': .62}, 'doubleSided': True}]
at = {'POSITION': g.acc(f(pos), 'VEC3', 34962, True), 'NORMAL': g.acc(f(nr[tl[first]]), 'VEC3', 34962), 'TEXCOORD_0': g.acc(f(np.stack([uv[tl[first]][:, 0] % 1.0000001, 1 - uv[tl[first]][:, 1]], 1)), 'VEC2', 34962),
      'JOINTS_0': g.acc(np.where(ww > 0, top, 0).astype('u1'), 'VEC4', 34962), 'WEIGHTS_0': g.acc(f(ww), 'VEC4', 34962)}
j['meshes'] = [{'name': 'tubuh', 'primitives': [{'attributes': at, 'indices': g.acc(inv.reshape(-1).astype('u4'), 'SCALAR', 34963), 'material': 0}]}]
j['skins'] = [{'joints': list(range(len(bones))), 'inverseBindMatrices': g.acc(np.array(ibm), 'MAT4'), 'skeleton': 0}]
j['nodes'].append({'name': 'Tubuh', 'mesh': 0, 'skin': 0})
j['scenes'][0]['nodes'] = [0, len(j['nodes']) - 1]
g.save(f'{OUT}/kuda.glb')
print('kuda', len(inv) // 3, 'segitiga', (pos.max(0) - pos.min(0)).round(2), {nice(b.name): head[i].round(2).tolist() for i, b in enumerate(bones) if b.name[-6:] in ('Pelvis', 'Spine2') or 'Head' in b.name})
