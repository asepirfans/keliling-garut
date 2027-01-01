"""Gerak tambahan dari CMU mocap ke rangka game. python gerak2.py <repo cmu-mocap> <avatar mentah> <gerak_m.glb lama (tak terkompres)> <keluar>"""
import json, os, struct, subprocess, sys
import numpy as np
sys.path[:0] = [os.path.join(os.path.dirname(__file__), '../lib'), os.path.dirname(__file__)]
from bvh import Bvh
from glb import Glb
G, RAW, OLD, OUT = sys.argv[1:5]
# nama: (rekaman, awal, akhir, jenis, pilihan)
CLIPS = {
    'up': ('83_30', 4.95, 6.50, 'go', {}), 'down': ('113_19', 4.12, 4.84, 'half', {}),
    'jump': ('13_41', 1.02, 2.56, 'lompat', {'stand': 70}), 'leap': ('49_05', .30, 1.18, 'lompat', {'stand': 70}),
    'guard': ('13_17', 34.017, 35.017, 'loop', {'fist': 1, 'stand': 97, 'arah': 'tangan'}),
    # Pukulan dan tendangan: pinggul ikut maju, arah badan diambil dari arah serangannya. 'kena' = saat mengenai
    'punch': ('15_13', 66.00, 66.86, 'once', {'fist': 1, 'stand': 97, 'kena': ('LeftHand', 66.38)}), 'punch2': ('13_17', 21.46, 22.30, 'once', {'fist': 1, 'stand': 97, 'kena': ('RightHand', 21.84)}), 'hook': ('14_01', 36.98, 37.92, 'once', {'fist': 1, 'stand': 97, 'kena': ('RightHand', 37.41)}),
    'kick': ('135_01', 24.62, 25.45, 'once', {'fist': 1, 'stand': 97, 'kena': ('RightFoot', 25.08)}), 'kick2': ('135_04', 2.62, 3.62, 'once', {'fist': 1, 'stand': 97, 'kena': ('RightFoot', 3.11)}),
    'lari': ('09_02', .25, 1.0, 'go', {'stand': 70}), 'santai': ('16_35', .325, 1.125, 'go', {'stand': 70}),
    'fall': ('90_18', .58, 2.1, 'once', {'floor': .27}), 'getup': ('111_06', 6.6, 10.45, 'once', {'laju': 1.75}),
    'sit_low': ('75_17', .95, 1.80, 'loop', {}),
}
PAIR = {'Hips': 'Hips', 'Spine': 'LowerBack', 'Spine1': 'Spine', 'Spine2': 'Spine1', 'Neck': 'Neck', 'Head': 'Head'}
for s in ('Left', 'Right'):
    PAIR.update({s + k: s + k for k in ('Shoulder', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot', 'ToeBase')})
NEXT = {'Hips': 'Spine', 'Spine': 'Spine1', 'Spine1': 'Spine2', 'Spine2': 'Neck', 'Neck': 'Head'}
for s in ('Left', 'Right'):
    NEXT.update({s + 'Shoulder': s + 'Arm', s + 'Arm': s + 'ForeArm', s + 'ForeArm': s + 'Hand', s + 'UpLeg': s + 'Leg', s + 'Leg': s + 'Foot', s + 'Foot': s + 'ToeBase'})


def q2m(q):
    x, y, z, w = np.moveaxis(np.asarray(q, float), -1, 0)
    return np.moveaxis(np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]), (0, 1), (-2, -1))


def m2q(m):
    from scipy.spatial.transform import Rotation as Ro
    return Ro.from_matrix(m.reshape(-1, 3, 3)).as_quat().reshape(*m.shape[:-2], 4)


def swing(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); v = np.cross(a, b); c = a @ b
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


def glb(path):
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j, d = json.loads(b[20:20 + n]), b[28 + n:]
    T = {5126: 'f4', 5122: 'i2', 5123: 'u2', 5121: 'u1', 5125: 'u4'}

    def acc(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; w = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}.get(a['type'], 16)
        x = np.frombuffer(d, T[a['componentType']], a['count'] * w, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, w)
        return x / 32767 if a.get('normalized') else x
    return j, acc


def main(sex, avatar):
    J, _ = glb(f'{RAW}/{avatar}.glb'); O, oacc = glb(f'{OLD}/gerak_{sex}.glb')
    nodes = [n for n in J['nodes'] if 'mesh' not in n]; names = [n['name'] for n in nodes]; par = [-1] * len(nodes)
    for i, n in enumerate(nodes):
        for c in n.get('children', []):
            par[c] = i
    R0 = [None] * len(nodes); P0 = np.zeros((len(nodes), 3))
    for i, n in enumerate(nodes):
        r = q2m(n['rotation']); t = np.array(n['translation'])
        R0[i] = r if par[i] < 0 else R0[par[i]] @ r; P0[i] = t if par[i] < 0 else P0[par[i]] + R0[par[i]] @ t
    ix = {n: i for i, n in enumerate(names)}
    onames = [n['name'] for n in O['nodes']]
    assert onames == names
    anim = {a['name']: a for a in O['animations']}

    def locals_of(clip, f):
        return np.array([oacc(anim[clip]['samplers'][i]['output'])[f] for i in range(len(names))])
    idle, uf, bf = locals_of('idle', 0), locals_of('umbrella', 30), locals_of('bag', 30)
    g = Glb(); j = g.j; meta = {}
    j['nodes'] = [{k: v for k, v in n.items() if k in ('name', 'children')} for n in O['nodes']]; j['scenes'][0]['nodes'] = [0]
    for name, (rec, a, b, kind, o) in CLIPS.items():
        B = Bvh(subprocess.run(['git', '-C', G, 'show', f'HEAD:data/{rec[:-3].zfill(3)}/{rec}.bvh'], capture_output=True, text=True).stdout)
        ids = B.id; laju = o.get('laju', 1); n = int(round((b - a) / laju * 30)) + 1; t = (a + np.arange(n) / 30 * laju) * B.fps
        w = np.arange(-2, 3); F = np.clip(np.round(t[:, None] + w).astype(int), 1, B.n - 1)
        from scipy.spatial.transform import Rotation as Ro
        def rot(jn):
            r = B.R[F, ids[jn]]; u, _, v = np.linalg.svd(r.mean(1)); return u @ v
        pos = B.P[F, 0].mean(1); toes = np.stack([B.P[F, ids[s + 'ToeBase']].mean(1) for s in ('Left', 'Right')], 1)
        # Tinggi berdiri: rata-rata awal rekaman; lantai = ujung kaki terendah
        stand = np.median(B.P[1:max(int(.3 * B.fps), 12), 0, 1]) if rec != '111_06' else np.median(B.P[-60:, 0, 1])
        if 'stand' in o: stand = np.percentile(B.P[1:, 0, 1], o['stand'])
        base = min(np.percentile(B.P[1:, ids['LeftToeBase'], 1], 3), np.percentile(B.P[1:, ids['RightToeBase'], 1], 3)) if rec not in ('90_18',) else B.P[5, ids['LeftToeBase'], 1]
        toe0 = P0[ix['LeftToeBase'], 1] / P0[0, 1]; H = (stand - base) / (1 - toe0)
        floor = base - toe0 * H
        # Arah hadap: dari garis panggul
        hip = B.P[F, ids['LeftUpLeg']].mean(1) - B.P[F, ids['RightUpLeg']].mean(1)
        side = hip[:max(3, n // 5)].mean(0) if kind == 'once' else hip.mean(0)
        if kind in ('go', 'half'):
            m = pos[-1] - pos[0]; yaw = np.arctan2(m[0], m[2])
        else:
            yaw = np.arctan2(-side[2], side[0])
        if 'kena' in o:
            f = int(o['kena'][1] * B.fps); d = B.P[f, ids[o['kena'][0]]] - B.P[f, 0]; yaw = np.arctan2(d[0], d[2])
        if o.get('arah') == 'tangan':
            d = (B.P[F, ids['LeftHand']] + B.P[F, ids['RightHand']]).mean((0, 1)) / 2 - B.P[F, 0].mean((0, 1)); yaw = np.arctan2(d[0], d[2])
        turn = q2m([0, np.sin(-yaw / 2), 0, np.cos(-yaw / 2)])
        W = np.zeros((n, len(names), 3, 3)); L = np.zeros((n, len(names), 4))
        rest = B.rest
        for i, nm in enumerate(names):
            if nm in PAIR:
                src = PAIR[nm]; A = np.eye(3)
                if nm in NEXT and NEXT[nm] in ix and not nm.startswith(('Hips', 'Spine')):
                    A = swing(P0[ix[NEXT[nm]]] - P0[i], rest[ids[PAIR[NEXT[nm]]]] - rest[ids[src]])
                elif nm.endswith('Hand'):
                    s = nm[:-4]; A = swing(P0[i] - P0[ix[s + 'ForeArm']], rest[ids[src]] - rest[ids[s + 'ForeArm']])
                W[:, i] = turn @ rot(src) @ A @ R0[i]
                local = W[:, i] if par[i] < 0 else np.swapaxes(W[:, par[i]], 1, 2) @ W[:, i]
                L[:, i] = m2q(local)
            else:
                q = (uf if nm.startswith('LeftHand') else bf)[i] if o.get('fist') and 'Hand' in nm else idle[i]
                L[:, i] = q; W[:, i] = W[:, par[i]] @ q2m(q)
        pos = (pos @ turn.T) / H; pos[:, 1] -= floor / H + o.get('floor', 0) * 0; toes = toes @ turn.T / H; toes[..., 1] -= floor / H
        mt = {}
        if kind == 'half':  # separuh siklus lalu cerminnya
            flip = [ix[nm.replace('Left', '#').replace('Right', 'Left').replace('#', 'Right')] for nm in names]
            Wm = W[:, flip].copy(); S = np.diag([-1., 1, 1])
            # Cermin di ruang dunia terhadap pose acuan yang simetris
            Wm = np.stack([S @ (Wm[:, i] @ np.linalg.inv(R0[flip[i]])) @ S @ R0[i] for i in range(len(names))], 1)
            Lm = np.stack([m2q(Wm[:, i] if par[i] < 0 else np.swapaxes(Wm[:, par[i]], 1, 2) @ Wm[:, i]) for i in range(len(names))], 1)
            step = pos[-1] - pos[0]; pm = pos.copy(); pm[:, 0] = 2 * pos[-1, 0] * 0 + (pos[-1, 0] - (pos[:, 0] - pos[0, 0])); pm[:, 1:] += step[1:]
            L = np.concatenate([L[:-1], Lm]); pos = np.concatenate([pos[:-1], pm]); n = len(L)
        if kind in ('go', 'half'):
            u = np.linspace(0, 1, n)[:, None]; m = pos[-1] - pos[0]
            mt = {'speed': float(m[2] / ((n - 1) / 30)), 'slope': float(m[1] / m[2])}
            pos = pos - pos[0] - m * u; pos[:, 1] += .985; pos[:, [0, 2]] -= pos[:, [0, 2]].mean(0)
            # Tinggi pinggul terhadap bidang miring: kaki yang menapak menyentuh bidang itu
        elif kind == 'lompat':
            fly = np.maximum(toes[..., 1].min(1) - toe0, 0); pos[:, 1] -= fly; pos[:, [0, 2]] -= pos[:, [0, 2]]
            mt['fly'] = [round(float(x), 3) for x in fly]
        elif kind == 'once':
            pos[:, [0, 2]] -= pos[0, [0, 2]]
            if o.get('fist'):
                pos[:, [0, 2]] -= np.linspace(0, 1, n)[:, None] * pos[-1, [0, 2]]  # kembali ke tempat semula di akhir
            if name == 'fall':
                pos[:, 1] += np.clip((1 - pos[:, 1]) / .6, 0, 1) * .11
        else:
            pos[:, [0, 2]] -= pos[:, [0, 2]].mean(0)
        if kind in ('loop', 'go', 'half'):
            k = np.linspace(0, 1, n); k = k * k * (3 - 2 * k); k = k * k * (3 - 2 * k)
            pos += (pos[0] - pos[-1])[None] * k[:, None]
            for i in range(len(names)):
                q0, q1 = L[0, i], L[-1, i]; q0 = q0 if q0 @ q1 > 0 else -q0
                r = L[:, i] * np.where((L[:, i] @ q1)[:, None] < 0, -1, 1) + (q0 - q1)[None] * k[:, None]; L[:, i] = r / np.linalg.norm(r, axis=1, keepdims=True)
        times = g.acc((np.arange(n) / 30).astype('f4'), 'SCALAR', bounds=True); an = {'name': name, 'samplers': [], 'channels': []}
        for i in range(len(names)):
            q = L[:, i]; s = np.cumprod(np.concatenate([[1], np.where((q[1:] * q[:-1]).sum(1) < 0, -1, 1)]))
            an['samplers'].append({'input': times, 'output': g.acc(np.round(q * s[:, None] * 32767).astype('i2'), 'VEC4', normalized=True), 'interpolation': 'LINEAR'}); an['channels'].append({'sampler': i, 'target': {'node': i, 'path': 'rotation'}})
        an['samplers'].append({'input': times, 'output': g.acc(pos.astype('f4'), 'VEC3'), 'interpolation': 'LINEAR'}); an['channels'].append({'sampler': len(names), 'target': {'node': 0, 'path': 'translation'}})
        j.setdefault('animations', []).append(an)
        meta[name] = {'speed': round(mt.get('speed', 0), 3), 'duration': round((n - 1) / 30, 3), **({'slope': round(mt['slope'], 3)} if 'slope' in mt else {}), **({'fly': mt['fly']} if 'fly' in mt else {})}
        print(sex, name, n, meta[name]['speed'], meta[name].get('slope'), 'pinggul', pos[:, 1].min().round(2), pos[:, 1].max().round(2))
    g.save(f'{OUT}/gerak2_{sex}.glb'); json.dump(meta, open(f'{OUT}/gerak2_{sex}.json', 'w'))


main('m', 'asep'); main('f', 'neng')
