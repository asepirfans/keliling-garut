"""Avatar dan mocap Microsoft Rocketbox (lisensi MIT) menjadi GLB ringan untuk game."""
import os, sys
import bpy
import numpy as np
from mathutils import Matrix
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '../lib'))
from glb import Glb  # noqa: F401

# nama game -> tulang Bip01
MAP = {'Hips': 'Pelvis', 'Spine': 'Spine', 'Spine1': 'Spine1', 'Spine2': 'Spine2', 'Neck': 'Neck', 'Head': 'Head', 'LeftEye': 'LEye', 'RightEye': 'REye'}
for g, r in (('Left', 'L'), ('Right', 'R')):
    MAP.update({f'{g}Shoulder': f'{r} Clavicle', f'{g}Arm': f'{r} UpperArm', f'{g}ForeArm': f'{r} Forearm', f'{g}Hand': f'{r} Hand',
                f'{g}UpLeg': f'{r} Thigh', f'{g}Leg': f'{r} Calf', f'{g}Foot': f'{r} Foot', f'{g}ToeBase': f'{r} Toe0'})
    for i, f in enumerate(('Thumb', 'Index', 'Middle', 'Ring', 'Pinky')):
        for k in range(3):
            MAP[f'{g}Hand{f}{k + 1}'] = f'{r} Finger{i}{k if k else ""}'
KEEP = {f'Bip01 {b}': n for n, b in MAP.items()}
# Blender (Z atas, menghadap -Y) -> game (Y atas, menghadap +Z)
C = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))


def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=path)
    return next(o for o in bpy.data.objects if o.type == 'ARMATURE')


def order(arm):
    """Tulang yang dipakai, induk selalu lebih dulu. Mengembalikan [(nama game, tulang, indeks induk)]."""
    out, idx = [], {}

    def walk(b, parent):
        if b.name in KEEP:
            idx[b.name] = len(out)
            out.append((KEEP[b.name], b.name, parent))
            parent = idx[b.name]
        for c in b.children:
            walk(c, parent)
    for b in arm.data.bones:
        if b.parent is None:
            walk(b, -1)
    return out


def keeper(arm):
    """Tulang wajah dan tulang bantu diwakili leluhur terdekat yang dipakai."""
    m = {}
    for b in arm.data.bones:
        q = b
        while q and q.name not in KEEP:
            q = q.parent
        m[b.name] = KEEP[q.name] if q else 'Hips'
    return m
