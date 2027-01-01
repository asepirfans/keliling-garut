"""python anim.py <Assets Rocketbox> <keluar> : satu GLB gerakan untuk pria dan satu untuk wanita, plus data laju."""
import glob, json, math
from common import *
from mathutils import Quaternion, Vector
SRC, OUT = sys.argv[1], sys.argv[2]
# nama game -> (berkas, jenis). loop: berulang; once: sekali; go: berulang sambil maju; turn: putar di tempat
CLIPS = {
    'walk': ('walk_neutral', 'go'), 'stroll': ('walk_stroll_01', 'go'), 'walk_slow': ('walk_slow_01', 'go'), 'walk_fast': ('walk_fast_01', 'go'), 'run': ('run_neutral', 'go'), 'jog': ('run_slow_01', 'go'),
    'walk_start': ('walk_start', 'move'), 'walk_stop': ('walk_stop', 'move'), 'run_stop': ('run_stop', 'move'), 'turn_l': ('turn_left_90', 'turn'), 'turn_r': ('turn_right_90', 'turn'),
    'idle': ('idle_neutral_01', 'loop'), 'idle2': ('idle_neutral_03', 'loop'), 'idle3': ('idle_neutral_05', 'loop'), 'look': ('idle_look_around_01', 'loop'), 'wait': ('idle_waiting_01', 'loop'), 'breathe': ('idle_breathe_01', 'loop'),
    'talk': ('gestic_talk_neutral_01', 'loop'), 'talk2': ('gestic_talk_neutral_02', 'loop'), 'talk3': ('gestic_talk_relaxed_01', 'loop'), 'listen': ('gestic_listen_neutral_01', 'loop'), 'nod': ('gestic_listen_accept_01', 'loop'), 'laugh': ('gestic_laugh_low', 'loop'),
    'wave': ('wave_01', 'once'), 'sit': ('sit_chair_idle_neutral_01', 'loop'), 'sit2': ('sit_chair_idle_relaxed_01', 'loop'), 'eat': ('sit_table_idle_neutral_01', 'loop'), 'drink': ('drink_drinking', 'once'), 'text': ('cell_phone_textmessage', 'loop'),
    'umbrella': ('umbrella_idle_01', 'loop'), 'work': ('work_table', 'loop'), 'bag': (('hold_bag_idle', 'hold_bag_idle_01'), 'loop'), 'sit_down': ('sit_down_chair_01', 'once'), 'stand_up': ('sit_stand_up_chair_01', 'once'), 'invite': ('invite_sit', 'once'),
}
# Gaya tambahan supaya orang tidak seragam; keluar sebagai gerak3_*.glb
EXTRA = {
    'marah': ('idle_angry_01', 'loop'), 'omel': ('gestic_talk_angry_01', 'loop'), 'omel2': ('gestic_talk_angry_02', 'loop'), 'sorak': ('cheer_01', 'loop'), 'sorak2': ('cheer_03', 'loop'), 'tepuk': ('claphands_01', 'loop'), 'telepon': ('cell_phone_talk_01', 'loop'),
    'walk2': ('walk_neutral_02', 'go'), 'walk3': ('walk_neutral_03', 'go'), 'walk4': (('walk_neutral_01', 'walk_cool_02'), 'go'), 'walk5': ('walk_cool_01', 'go'),
    'sit3': ('sit_chair_idle_look_around', 'loop'), 'sit4': ('sit_chair_idle_touch_face', 'loop'), 'sit5': ('sit_chair_gestic_shrug_01', 'loop'), 'sit6': ('sit_chair_idle_waiting_01', 'loop'),
}
SUF = ''
if len(sys.argv) > 3 and sys.argv[3] == 'tambah':
    CLIPS, SUF = EXTRA, '3'; sys.argv.pop(3)
LIMIT = {'loop': 7.0 if SUF else 11.0, 'once': 6.0}


def bake(sex):
    g = Glb()
    j = g.j
    meta = {}
    ref = None
    for name, (src, kind) in CLIPS.items():
        path = next((p for q in ([src] if isinstance(src, str) else src) for p in glob.glob(f'{SRC}/Animations/*/{sex}_{q}.max.fbx')), None)
        if not path:
            print('tidak ada', sex, name)
            continue
        arm = load(path)
        bones = order(arm)
        if ref is None:
            ref = [(n, p) for n, _, p in bones]
            for i, (n, p) in enumerate(ref):
                ch = [k for k, q in enumerate(ref) if q[1] == i]
                j['nodes'].append({'name': n, **({'children': ch} if ch else {})})
            j['scenes'][0]['nodes'] = [0]
        assert [(n, p) for n, _, p in bones] == ref, name
        fps = bpy.context.scene.render.fps
        a, b = (int(x) for x in arm.animation_data.action.frame_range)
        n = b - a + 1
        if kind in LIMIT and n > LIMIT[kind] * fps:
            n = int(LIMIT[kind] * fps)
        rot, pos = np.zeros((len(bones), n, 4)), np.zeros((n, 3))
        pb = [arm.pose.bones[q] for _, q, _ in bones]
        for f in range(n):
            bpy.context.scene.frame_set(a + f)
            world = C @ arm.matrix_world  # gerak akar ada pada objek armature
            W = [(world if p < 0 else Matrix()) @ q.matrix for q, (_, _, p) in zip(pb, bones)]
            for i, (_, _, p) in enumerate(bones):
                m = W[i] if p < 0 else pb[p].matrix.inverted() @ pb[i].matrix
                r = m.to_quaternion() if p >= 0 else (m.to_3x3().normalized()).to_quaternion()
                rot[i, f] = (r.x, r.y, r.z, r.w)
            pos[f] = (world @ pb[0].matrix).translation
        # arah hadap pinggul per frame (untuk belok) dan jalur maju
        base = Quaternion((rot[0, 0, 3], *rot[0, 0, :3]))
        yaw = np.zeros(n)
        for f in range(n):
            q = Quaternion((rot[0, f, 3], *rot[0, f, :3])) @ base.inverted()
            v = q @ Vector((0, 0, 1))
            yaw[f] = math.atan2(v.x, v.z)
        yaw = np.unwrap(yaw)
        track_yaw = np.zeros(n)
        if kind == 'turn':
            from scipy.ndimage import gaussian_filter1d
            track_yaw = gaussian_filter1d(yaw, 3, mode='nearest')
            track_yaw -= track_yaw[0]
        move = pos[:, 2] - pos[0, 2]
        if kind == 'go':
            t = np.linspace(0, 1, n)
            speed = move[-1] / ((n - 1) / fps)
            pos[:, 2] -= pos[0, 2] + move[-1] * t
            pos[:, 0] -= pos[0, 0] + (pos[-1, 0] - pos[0, 0]) * t
            pos[:, [0, 2]] -= pos[:, [0, 2]].mean(0)
        elif kind == 'move':
            from scipy.ndimage import gaussian_filter1d
            smooth = gaussian_filter1d(move, 4, mode='nearest')
            smooth = np.maximum.accumulate(smooth - smooth[0])
            pos[:, 2] -= pos[0, 2] + smooth
            pos[:, 0] -= pos[0, 0]
            speed = 0
        else:
            c = pos[0, [0, 2]].copy() if kind in ('turn', 'once') else pos[:, [0, 2]].mean(0)
            pos[:, [0, 2]] -= c
            speed = 0
        if kind in ('loop', 'go'):  # tutup sambungan
            k = np.linspace(0, 1, n)
            k = (k * k * (3 - 2 * k)) if kind == 'go' else np.clip((k - (1 - min(.5, 14 / n))) / min(.5, 14 / n), 0, 1)
            k = k * k * (3 - 2 * k)
            pos += (pos[0] - pos[-1])[None] * k[:, None]
            for i in range(len(bones)):
                q0, q1 = rot[i, 0], rot[i, -1]
                q0 = q0 if q0 @ q1 > 0 else -q0
                r = rot[i] * np.where((rot[i] @ q1)[:, None] < 0, -1, 1)
                r = r + (q0 - q1)[None] * k[:, None]
                rot[i] = r / np.linalg.norm(r, axis=1, keepdims=True)
        if kind == 'turn':
            for f in range(n):
                q = Quaternion((0, 1, 0), -track_yaw[f]) @ Quaternion((rot[0, f, 3], *rot[0, f, :3]))
                rot[0, f] = (q.x, q.y, q.z, q.w)
                v = Quaternion((0, 1, 0), -track_yaw[f]) @ Vector(pos[f])
                pos[f] = v
        hip = .8952 if sex == 'm' else .9194
        pos /= hip
        times = g.acc((np.arange(n) / fps).astype('f4'), 'SCALAR', bounds=True)
        an = {'name': name, 'samplers': [], 'channels': []}
        for i in range(len(bones)):
            q = rot[i]
            s = np.cumprod(np.concatenate([[1], np.where((q[1:] * q[:-1]).sum(1) < 0, -1, 1)]))
            an['samplers'].append({'input': times, 'output': g.acc(np.round(q * s[:, None] * 32767).astype('i2'), 'VEC4', normalized=True), 'interpolation': 'LINEAR'})
            an['channels'].append({'sampler': len(an['samplers']) - 1, 'target': {'node': i, 'path': 'rotation'}})
        an['samplers'].append({'input': times, 'output': g.acc(pos.astype('f4'), 'VEC3'), 'interpolation': 'LINEAR'})
        an['channels'].append({'sampler': len(an['samplers']) - 1, 'target': {'node': 0, 'path': 'translation'}})
        j.setdefault('animations', []).append(an)
        m = {'speed': round(float(speed) / hip, 3), 'duration': round((n - 1) / fps, 3)}
        if kind == 'move':
            m['move'] = [round(float(x) / hip, 3) for x in smooth[::3]]
        if kind == 'turn':
            m['turn'] = [round(float(x), 3) for x in track_yaw[::3]]
        meta[name] = m
        print(sex, name, n, 'frame', m['speed'], 'pinggul', pos[:, 1].min().round(2), pos[:, 1].max().round(2), 'belok', round(float(track_yaw[-1]), 2), flush=True)
    g.save(f'{OUT}/gerak{SUF}_{sex}.glb')
    json.dump(meta, open(f'{OUT}/gerak{SUF}_{sex}.json', 'w'))


for s in sys.argv[3:] or ('m', 'f'):
    bake(s)
