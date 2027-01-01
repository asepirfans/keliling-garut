"""python avatar.py <Assets Rocketbox> <keluar> [nama ...]"""
import glob
from common import *
from PIL import Image
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '../wajah'))
from kepala import Kepala, normals
from kerudung import buat as kerudung, kain
from mh import Bahan
from orang import W as WAJAH

"""Kepala Rocketbox diganti kepala rakitan tools/wajah; BAHAN = folder data MakeHuman dan target MPFB (keduanya CC0)."""
SRC, OUT = sys.argv[1], sys.argv[2]
BAHAN = Bahan(os.environ['MH_DATA'], os.environ['MH_TARGET'])
# badan: src = avatar Rocketbox, dye = (warna kain putih, warna kain berwarna)
CAST = {
    'asep': dict(src='Male_Adult_10', size=1024), 'ujang': dict(src='Male_Adult_09'), 'dadang': dict(src='Wood_Male_01'), 'jajang': dict(src='Male_Adult_07'), 'haji': dict(src='Male_Adult_15', peci=True, potong=.03),
    'maman': dict(src='Male_Adult_20', peci=True), 'cecep': dict(src='Male_Child_01'), 'neng': dict(src='Female_Adult_06'), 'siti': dict(src='Female_Child_02'), 'emak': dict(src='Female_Adult_06', dye=((.3, .26, .22), (.40, .33, .28))),
    'euis': dict(src='Female_Adult_06', dye=((.52, .25, .34), (.36, .42, .58))), 'rina': dict(src='Female_Adult_09'), 'lilis': dict(src='Female_Child_01'),
    'yayan': dict(src='Male_Adult_16'), 'rizki': dict(src='Male_Adult_17'), 'iwan': dict(src='Male_Adult_08'), 'pardi': dict(src='Male_Adult_02'), 'dedi': dict(src='Male_Adult_11'), 'satpam': dict(src='Security_Male_01'),
    'imas': dict(src='Female_Adult_14'), 'wulan': dict(src='Female_Adult_07'), 'lia': dict(src='Female_Adult_05'), 'santi': dict(src='Female_Adult_01'), 'agus': dict(src='Male_Child_02', lantai=.03),
}
# Badan untuk baju ganti Asep (lihat baju.py)
for k, v in {'b_07': 'Male_Adult_07', 'b_09': 'Male_Adult_09', 'b_14': 'Male_Adult_14', 'b_kayu': 'Wood_Male_01', 'b_kantor': 'Business_Male_06', 'b_proyek': 'Construction_Male_08'}.items():
    CAST[k] = dict(src=v, size=1024, wajah='asep')
MORPH = {'blink': [('AK_09_EyeBlinkLeft', 1), ('AK_10_EyeBlinkRight', 1)], 'talk': [('AK_25_JawOpen', .55), ('AK_32_MouthFunnel', .25)], 'smile': [('AK_44_MouthSmileLeft', .65), ('AK_45_MouthSmileRight', .65), ('AK_19_EyeSquintLeft', .3), ('AK_20_EyeSquintRight', .3)],
         'brow': [('AK_03_BrowInnerUp', .8), ('AK_04_BrowOuterUpLeft', .5), ('AK_05_BrowOuterUpRight', .5)]}


def rgb(path, size, mode='RGB'):
    return np.asarray(Image.open(path).convert(mode).resize((size, size), Image.LANCZOS), float) / 255


def tan_skin(a, k, floor=.22):
    """Gelapkan dan hangatkan piksel berwarna kulit saja (rentang CbCr kulit), mata dan rambut tidak berubah."""
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    y = .299 * r + .587 * g + .114 * b
    cb, cr = .5 - .1687 * r - .3313 * g + .5 * b, .5 + .5 * r - .4187 * g - .0813 * b
    m = np.exp(-(((cr - .60) / .055) ** 2 + ((cb - .40) / .055) ** 2)) * np.clip((y - floor) / .2, 0, 1)
    m = gaussian_filter(np.clip(m * 1.8, 0, 1), 2)[..., None] * k
    lin = a ** 2.2
    lin = lin * (1 - m) + lin * np.array([.60, .47, .36]) * 1.12 * m
    return np.clip(lin, 0, 1) ** (1 / 2.2), m[..., 0] / max(k, 1e-3)


def dye(a, tone, white):
    """Warnai ulang kain: white=True untuk kain putih (kerudung), selain itu kain berwarna."""
    l = a.mean(-1, keepdims=True)
    sat = a.max(-1, keepdims=True) - a.min(-1, keepdims=True)
    k = np.clip((l - .55) / .15, 0, 1) * np.clip((.16 - sat) / .08, 0, 1) if white else np.clip((sat - .05) / .08, 0, 1)
    return a * (1 - k) + np.clip(np.array(tone) * l / np.median(l) * (.95 if white else 1.0), 0, 1) * k


def build(name, p):
    d = next(iter(glob.glob(f'{SRC}/Avatars/*/{p["src"]}')))
    arm = load(f'{d}/Export/{p["src"]}_facial.fbx')
    ob = next(o for o in bpy.data.objects if o.type == 'MESH')
    me = ob.data
    M = C @ ob.matrix_world
    nv = len(me.vertices)
    co = np.empty(nv * 3)
    keys = me.shape_keys.key_blocks
    keys['Basis'].data.foreach_get('co', co)
    A = np.array(M.to_3x3())
    co = co.reshape(-1, 3)
    pos = co @ A.T + np.array(M.translation)
    morph = {}
    for k, parts in MORPH.items():
        t = np.zeros_like(co)
        for n, w in parts:
            q = np.empty(nv * 3)
            keys[n].data.foreach_get('co', q)
            t += (q.reshape(-1, 3) - co) * w
        morph[k] = t @ A.T
    pos += morph['smile'] * p.get('smile', .06)
    bones = order(arm)
    names = [b[0] for b in bones]
    own = keeper(arm)
    W = np.zeros((nv, len(names)))
    gi = {g.index: names.index(own[g.name]) for g in ob.vertex_groups if g.name in own}
    for v in me.vertices:
        for g in v.groups:
            if g.group in gi:
                W[v.index, gi[g.group]] += g.weight
    W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
    me.calc_loop_triangles()
    lt = me.loop_triangles
    get = lambda k, w, t=int: (lambda a: (lt.foreach_get(k, a), a.reshape(-1, w))[1])(np.empty(len(lt) * w, t))
    tv, tl, tm = get('vertices', 3), get('loops', 3), get('material_index', 1)[:, 0]
    uv = np.empty(len(me.loops) * 2)
    me.uv_layers[0].data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    nor = np.empty(len(me.loops) * 3)
    me.corner_normals.foreach_get('vector', nor)
    nor = nor.reshape(-1, 3) @ A.T
    nor /= np.linalg.norm(nor, axis=1, keepdims=True)
    kinds = [next((k for k in ('helmet', 'head', 'body', 'opacity') if k in m.name.lower().replace('hat', 'helmet').replace('cap', 'helmet')), 'body') for m in me.materials]
    # --- atlas: kepala | badan | rambut beralfa
    S = p.get('size', 1024)
    H = S // 2
    spec = WAJAH[p.get('wajah', name)]
    K = Kepala(BAHAN, spec, S)
    tex = lambda k, s: next(iter(glob.glob(f'{d}/Textures/*{k}_{s}.tga')))
    col = Image.new('RGBA', (S * 2 + H, S), (90, 70, 55, 255))
    nrm = Image.new('RGB', (S * 2 + H, S), (128, 128, 200))
    for i, k in enumerate(('head', 'body')):
        a = rgb(tex(k, 'color'), S)
        if k == 'head':
            continue
        skin = tan_skin(a, 0, p.get('lantai', .22))[1]
        # Kulit tangan disamakan dengan wajah
        m = np.clip(skin * 1.15, 0, 1)[..., None]; lin = a ** 2.2; mine = np.median(lin[skin > .7], 0) if (skin > .7).sum() > 200 else None
        if mine is not None:
            a = np.clip(lin * (1 - m) + lin * np.clip((K.tone * .93) ** 2.2 / np.maximum(mine, .01), .15, 6.0) * m, 0, 1) ** (1 / 2.2)
        if p.get('cerah'):
            l = a.mean(-1, keepdims=True); g = 1 - m
            a = a * (1 - g) + np.clip(np.array(p['cerah'][0]) * (.55 + l * p['cerah'][1] * 2), 0, 1) * g
        if p.get('dye'):
            a = dye(dye(a, p['dye'][0], True), p['dye'][1], False)
        n, s = rgb(tex(k, 'normal'), S), rgb(tex(k, 'specular'), S, 'L')
        rough = np.clip(.88 - s * (.75 if k == 'head' else .55), .30, .95)
        col.paste(Image.fromarray((a * 255).astype('u1')).convert('RGBA'), (S * i, 0))
        nrm.paste(Image.fromarray((np.dstack([n[..., 0], n[..., 1], rough]) * 255).astype('u1')), (S * i, 0))
    if 'helmet' in kinds and p.get('topi'):
        col.paste(Image.fromarray((rgb(tex('helmet', 'color'), H) * 255).astype('u1')).convert('RGBA'), (S * 2, H))
        nrm.paste(Image.fromarray((np.dstack([rgb(tex('helmet', 'normal'), H)[..., :2], np.full((H, H), .35)]) * 255).astype('u1')), (S * 2, H))
    cell = {'head': (0, 0, S), 'body': (S, 0, S), 'opacity': (2 * S, 0, H), 'helmet': (2 * S, H, H)}
    P, N, U, U2, JI, JW, T, Mo = [], [], [], [], [], [], [], {k: [] for k in MORPH}
    off = 0
    for mi, k in enumerate(kinds):
        t = tm == mi
        if k in ('head', 'opacity') or (k == 'helmet' and not p.get('topi')):
            continue
        if not t.any():
            continue
        q, l = tv[t].ravel(), tl[t].ravel()
        u = uv[l]
        u = np.where((u < -1e-3) | (u > 1.001), u % 1, np.clip(u, 0, 1))
        key = np.concatenate([q[:, None], np.round(u * 8192).astype(int), np.round(nor[l] * 40).astype(int)], 1)
        _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        vi = q[first]
        x, y, s = cell[k]
        P.append(pos[vi]); N.append(nor[l[first]])
        U.append(np.stack([(x + .5 + u[first][:, 0] * (s - 1)) / col.width, (y + .5 + (1 - u[first][:, 1]) * (s - 1)) / S], 1))
        U2.append(np.tile([0 if k != 'opacity' else 1, {'head': 1, 'body': .5, 'opacity': 0, 'helmet': 0}[k]], (len(vi), 1)))
        w = W[vi]
        top = np.argsort(-w, 1)[:, :4]
        ww = np.take_along_axis(w, top, 1)
        JI.append(np.where(ww > 0, top, 0)); JW.append(ww / ww.sum(1, keepdims=True))
        for m in MORPH:
            Mo[m].append(morph[m][vi])
        T.append(inv.reshape(-1, 3) + off)
        off += len(vi)
    # --- kepala baru
    hv = np.unique(tv[tm == kinds.index('head')])
    old, oldW = pos[hv], W[hv]
    M0 = [C @ arm.matrix_world @ arm.data.bones[b].matrix_local for _, b, _ in bones]
    at = {n: np.array(M0[i].translation) for i, (n, _, _) in enumerate(bones)}
    mid = (at['LeftEye'] + at['RightEye']) / 2
    sc = .1 * p.get('skala', 1.0)
    fit = lambda q: (q - K.mid) * sc + mid + [0, 0, p.get('maju', 0)]
    chin, top = fit(np.array([0, K.chin, 0]))[1], fit(np.array([0, K.top, 0]))[1]
    spine = at['Neck']
    ang = lambda q: np.arctan2(q[:, 0] - spine[0], q[:, 2] - spine[2])
    rad = lambda q: np.hypot(q[:, 0] - spine[0], q[:, 2] - spine[2])
    low = old[:, 1].min()
    necks = cKDTree(np.stack([np.sin(ang(old)) * .06, np.cos(ang(old)) * .06, old[:, 1]], 1))

    def leher(q):
        """Pangkal leher mengikuti leher asli badan supaya pas masuk kerah."""
        q = q.copy()
        t = np.clip((chin - .012 - q[:, 1]) / .055, 0, 1); t = t * t * (3 - 2 * t)
        i = np.where((t > 0) & (np.abs(q[:, 0]) < .2))[0]
        if len(i):
            g = np.stack([np.sin(ang(q[i])) * .06, np.cos(ang(q[i])) * .06, np.maximum(q[i][:, 1], low + .004)], 1)
            d, ix = necks.query(g, k=5)
            w = 1 / (d + .003); rr = (rad(old)[ix] * w).sum(1) / w.sum(1)
            rr = np.where(q[i][:, 1] < low, rr * .93, rr) * .995
            k = 1 + (rr / np.maximum(rad(q[i]), 1e-4) - 1) * t[i]
            q[i, 0] = spine[0] + (q[i, 0] - spine[0]) * k; q[i, 2] = spine[2] + (q[i, 2] - spine[2]) * k
        return q
    skinny = cKDTree(old)
    hi, eL, eR = names.index('Head'), names.index('LeftEye'), names.index('RightEye')
    veil = spec.get('kerudung')
    hats = p.get('peci') or p.get('topi')

    def bind(q, kind):
        w = np.zeros((len(q), len(names)))
        if kind == 'eye':
            w[np.arange(len(q)), np.where(q[:, 0] > 0, eL, eR)] = 1
        elif kind == 'teeth':
            w[:, hi] = 1
        else:
            d, ix = skinny.query(q, k=4); k = 1 / (d + .002); w = (oldW[ix] * k[..., None]).sum(1) / k.sum(1)[:, None]
            up = np.clip((q[:, 1] - chin) / .02, 0, 1)[:, None]; one = np.zeros(len(names)); one[hi] = 1
            w = w * (1 - up) + one * up
        return w

    def tempel(Q, Nn, uvp, tri, info, w, mo):
        nonlocal off
        P.append(Q); N.append(Nn); U.append(uvp); U2.append(np.tile(info, (len(Q), 1)))
        tp = np.argsort(-w, 1)[:, :4]; ww = np.take_along_axis(w, tp, 1)
        JI.append(np.where(ww > 0, tp, 0)); JW.append(ww / ww.sum(1, keepdims=True))
        for m in MORPH:
            Mo[m].append(mo[m] if mo else np.zeros((len(Q), 3)))
        T.append(tri + off); off += len(Q)
    whole = fit(K.v[np.unique(BAHAN.f[BAHAN.g == 0])])
    for i, part in enumerate(K.parts):
        q0 = part['P']; q = fit(q0)
        if part['kind'] == 'head':
            q = leher(q)
        if part['kind'] == 'hair' and len(part['T']) > 600 and (veil or hats):
            if veil:
                continue
            # Rambut di bawah peci atau topi dipotong
            y0 = top - (.075 if p.get('peci') else .085)
            keep = (q[part['T']][:, :, 1] < y0 + .02).all(1); part['T'] = part['T'][keep]
        px = part['px'].copy(); px[:, 0] += np.where(px[:, 0] >= S, S, 0)
        info = {'head': [0, 1], 'eye': [0, 0], 'teeth': [0, 0], 'hair': [1, 0]}[part['kind']]
        tri = part['T']
        if part['kind'] == 'head':
            tri = tri[q[tri][:, :, 1].min(1) > low - .012 + p.get('potong', 0) * (q[tri][:, :, 2].mean(1) < spine[2])]
        if veil and part['kind'] == 'head':  # kulit yang tertutup kerudung dibuang
            c = q[tri].mean(1); cy = (mid[1] + .062 + chin - .01) / 2; hy = (mid[1] + .062 - chin + .01) / 2
            tri = tri[(np.hypot(c[:, 0] / .080, (c[:, 1] - cy) / (hy + .016)) < 1) & (c[:, 2] > mid[2] - .085)]
        u, inv = np.unique(tri, return_inverse=True)
        tempel(q[u], part['N'][u], (px[u]) / [col.width, S], inv.reshape(-1, 3), info, bind(q[u], part['kind']), {m: part['M'][m][u] * sc for m in MORPH})
    col.paste(K.col.crop((0, 0, S, S)), (0, 0)); nrm.paste(K.nrm.crop((0, 0, S, S)), (0, 0))
    col.paste(K.col.crop((S, 0, S + H, S)), (2 * S, 0)); nrm.paste(K.nrm.crop((S, 0, S + H, S)), (2 * S, 0))
    if p.get('topi'):
        cell['helmet'] = (2 * S, 0, H)
    if veil:
        body = pos[np.unique(tv[tm == kinds.index('body')])]
        near = body[(body[:, 1] > chin - veil.get('kaki', .30) - .12) & (np.abs(body[:, 0]) < .23)]
        Q, uq, tq, dq = kerudung(whole[whole[:, 1] > chin - .06], near, mid, chin, top, kaki=veil.get('kaki', .30), longgar=.015 if spec['umur'] < 14 else .009, benih=spec['benih'])
        nn = normals(Q, tq)
        if (nn * (Q - [0, mid[1], mid[2] - .075])).sum() < 0:
            tq = tq[:, ::-1]; nn = -nn
        a_, n_ = kain(H, veil['warna'], spec['benih'], veil.get('motif'))
        col.paste(Image.fromarray((a_ * 255).astype('u1')).convert('RGBA'), (2 * S, 0)); nrm.paste(Image.fromarray((n_ * 255).astype('u1')), (2 * S, 0))
        # Di kepala ikut kepala, di bahu ikut dada
        w = np.zeros((len(Q), len(names))); s2, nk = names.index('Spine2'), names.index('Neck')
        k = np.clip((chin + .01 - Q[:, 1]) / .13, 0, 1); k = k * k * (3 - 2 * k)
        w[:, hi] = 1 - k; w[:, s2] = k
        bt = cKDTree(body); _, ix = bt.query(Q, k=3); bw = W[np.unique(tv[tm == kinds.index('body')])][ix].mean(1)
        drop = np.clip((chin - .12 - Q[:, 1]) / .10, 0, 1)[:, None] * .75
        w = w * (1 - drop) + bw * drop
        tempel(Q, nn, (uq * (H - 3) + [2 * S + 1.5, 1.5]) / [col.width, S], tq, [0, 0], w, None)
    if p.get('peci'):
        off = peci(whole, hi, P, N, U, U2, JI, JW, T, Mo, off, col, nrm, S)
    P = np.concatenate(P)
    ground = P[:, 1].min()
    P -= [0, ground, 0]
    g = Glb()
    j = g.j
    mats = [C @ arm.matrix_world @ arm.data.bones[b].matrix_local for _, b, _ in bones]
    # Skala 0,01 armature dibuang: tulang memakai meter dan rotasi murni.
    for n_, e_ in (('LeftEye', 0), ('RightEye', 1)):  # sumbu bola mata pindah ke mata yang baru
        mats[names.index(n_)].translation = fit(K.eyes[e_])
    mats = [Matrix.Translation(m.translation - __import__('mathutils').Vector((0, ground, 0))) @ m.to_quaternion().to_matrix().to_4x4() for m in mats]
    for i, (n, _, par) in enumerate(bones):
        loc = (mats[par].inverted() @ mats[i]) if par >= 0 else mats[i]
        r = loc.to_quaternion()
        node = {'name': n, 'translation': list(loc.translation), 'rotation': [r.x, r.y, r.z, r.w]}
        ch = [k for k, b in enumerate(bones) if b[2] == i]
        if ch:
            node['children'] = ch
        j['nodes'].append(node)
    ibm = np.array([np.array(m.inverted()).T for m in mats], 'f4')
    f = lambda a: np.asarray(a, 'f4')
    cat = np.concatenate
    attr = {'POSITION': g.acc(f(P), 'VEC3', 34962, True), 'NORMAL': g.acc(f(cat(N)), 'VEC3', 34962), 'TEXCOORD_0': g.acc(f(cat(U)), 'VEC2', 34962), 'TEXCOORD_1': g.acc(f(cat(U2)), 'VEC2', 34962),
            'JOINTS_0': g.acc(cat(JI).astype('u1'), 'VEC4', 34962), 'WEIGHTS_0': g.acc(f(cat(JW)), 'VEC4', 34962)}
    tg = [{'POSITION': g.acc(f(cat(Mo[k])), 'VEC3', 34962, True)} for k in MORPH]
    j['materials'] = [{'name': 'karakter', 'pbrMetallicRoughness': {'baseColorTexture': {'index': g.image(col)}, 'metallicFactor': 0}, 'normalTexture': {'index': g.image(nrm)}, 'alphaMode': 'MASK', 'alphaCutoff': .45, 'doubleSided': True}]
    j['meshes'] = [{'name': 'tubuh', 'primitives': [{'attributes': attr, 'indices': g.acc(cat(T).astype('u4').reshape(-1), 'SCALAR', 34963), 'material': 0, 'targets': tg}], 'weights': [0] * len(MORPH), 'extras': {'targetNames': list(MORPH)}}]
    j['skins'] = [{'joints': list(range(len(bones))), 'inverseBindMatrices': g.acc(ibm, 'MAT4'), 'skeleton': 0}]
    j['nodes'].append({'name': 'Tubuh', 'mesh': 0, 'skin': 0})
    j['scenes'][0]['nodes'] = [0, len(j['nodes']) - 1]
    g.save(f'{OUT}/{name}.glb')
    print(kinds, name, p['src'], sum(len(t) for t in T), 'segitiga', len(P), 'titik, tinggi', round(P[:, 1].max(), 2), 'pinggul', round(mats[0].translation.y, 3), flush=True)


def peci(head, joint, P, N, U, U2, JI, JW, T, Mo, off, col, nrm, S):
    top = head[:, 1].max()
    y0 = top - .078
    b = head[np.abs(head[:, 1] - y0) < .014]
    z0, z1, x1 = b[:, 2].min(), b[:, 2].max(), np.abs(b[:, 0]).max()
    cz, rz, rx, cols = (z0 + z1) / 2, (z1 - z0) / 2 + .006, x1 + .005, 36
    prof = [(0, 1.0), (.040, .99), (.074, .965), (.078, .95), (.076, .90), (.071, .55), (.069, 0)]
    pos, nor = [], []
    for i, (h, k) in enumerate(prof):
        for c in range(cols):
            t = 2 * np.pi * c / cols
            pos.append([rx * k * np.sin(t), y0 + h + .010 * np.cos(t), cz + rz * k * np.cos(t)])
            nor.append([np.sin(t), 0, np.cos(t)] if i < 3 else [0, 1, 0])
    tri = [[i * cols + c, i * cols + (c + 1) % cols, (i + 1) * cols + c] for i in range(len(prof) - 1) for c in range(cols)] + [[i * cols + (c + 1) % cols, (i + 1) * cols + (c + 1) % cols, (i + 1) * cols + c] for i in range(len(prof) - 1) for c in range(cols)]
    H = S // 8
    cloth = np.clip(.055 + np.random.default_rng(1).normal(0, .008, (H, H)), 0, 1)
    col.paste(Image.fromarray((np.dstack([cloth, cloth * .95, cloth * 1.05]) * 255).astype('u1')).convert('RGBA'), (2 * S + 3 * S // 8, 3 * S // 4))
    nrm.paste(Image.new('RGB', (H, H), (128, 128, 235)), (2 * S + 3 * S // 8, 3 * S // 4))
    n = len(pos)
    P.append(np.array(pos)); N.append(np.array(nor, float))
    U.append(np.stack([(2 * S + 3 * S // 8 + 4 + (H - 8) * np.tile(np.arange(cols) / cols, len(prof))) / col.width, (S // 2 + S // 4 + 4 + (H - 8) * np.repeat(np.linspace(0, 1, len(prof)), cols)) / S], 1))
    U2.append(np.tile([0, 0], (n, 1)))
    JI.append(np.tile([joint, 0, 0, 0], (n, 1))); JW.append(np.tile([1., 0, 0, 0], (n, 1)))
    for m in Mo:
        Mo[m].append(np.zeros((n, 3)))
    T.append(np.array(tri) + off)
    return off + n


os.makedirs(OUT, exist_ok=True)
for n in sys.argv[3:] or CAST:
    build(n, CAST[n])
