"""Kereta delman: dua roda jari-jari besar, bangku samping, atap lengkung berumbai, lampu dan hiasan. Tengah kereta+kuda di z=0, sumbu roda di z=-1.15."""
import math, sys
from kit import *
out = sys.argv[1]
reset()
AX, R = -1.15, .56
b = Part('bodi')
# --- lantai, dinding rendah, dan ukiran samping
b.box((0, .74, -1.12), (1.16, .05, 1.72), 'kayu2', .01)
for s in (-1, 1):
    b.sheet([[(s * .58, .76, -1.95 + i * .2) for i in range(9)], [(s * .62, 1.10 + .05 * math.sin(i * math.pi / 4), -1.95 + i * .2) for i in range(9)]], 'marun', .03)
    b.tube([(s * .63, 1.12 + .05 * math.sin(i * math.pi / 8), -1.95 + i * .1) for i in range(17)], .018, 'emas', 6)
    b.tube([(s * .60, .77, -1.97), (s * .60, .77, -.33)], .016, 'emas', 6)
    for i in range(7):  # kembang emas
        z = -1.78 + i * .23
        b.lathe([(0, 0), (0, .045), (.012, .038), (.016, 0)], (s * .632, .94, z), 'emas', 'x' , 8)
        b.lathe([(0, 0), (0, .02), (.02, .014), (.022, 0)], (s * .64, .94, z), 'hijau_tua', 'x', 8)
    b.box((s * .41, 1.02, -1.22), (.32, .09, 1.36), 'jok', .03)  # bangku samping
    b.box((s * .41, .87, -1.22), (.30, .20, 1.34), 'kayu', .01)
    for z in (-1.92, -1.05, -.28):  # tiang atap
        b.tube([(s * .60, .78, z), (s * .60, 2.02, z)], .018, 'emas', 7)
    # lampu gantung samping
    b.lathe([(0, .02), (.02, .06), (.17, .075), (.20, .03), (.24, .012)], (s * .72, 1.36, -.24), 'kaca', 'y', 8)
    b.lathe([(.03, .035), (.14, .035)], (s * .72, 1.36, -.24), 'bohlam', 'y', 8)
    b.tube([(s * .60, 1.55, -.26), (s * .72, 1.62, -.24), (s * .72, 1.59, -.24)], .009, 'emas', 5)
    # per daun dan batang tarik
    b.sheet([[(s * .47 + d, .60 + .10 * (1 - ((i - 6) / 6) ** 2), AX - .5 + i / 12) for i in range(13)] for d in (-.03, .03)], 'besi', .025)
    b.tube([(s * .52, .72, -.55), (s * .50, .84, .1), (s * .40, .93, .8), (s * .33, .98, 1.35)], [.034, .032, .028, .022], 'kayu', 8)
    b.tube([(s * .33, .98, 1.33), (s * .33, .98, 1.40)], .027, 'emas', 8)
b.tube([(-.62, .56, AX), (.62, .56, AX)], .028, 'besi', 8)
# --- kursi kusir di depan
b.box((0, 1.03, -.17), (1.0, .08, .36), 'jok', .03)
b.box((0, .87, -.17), (.98, .22, .32), 'marun', .01)
b.box((0, .62, .22), (.98, .035, .42), 'kayu2', .008, rot=(-14, 0, 0))
b.sheet([[(-.5 + i * .125, .72, .30) for i in range(9)], [(-.52 + i * .13, 1.0 + .06 * math.sin(i * math.pi / 8), .36) for i in range(9)]], 'marun', .025)
b.tube([(-.52 + i * .13, 1.01 + .06 * math.sin(i * math.pi / 8), .36) for i in range(9)], .015, 'emas', 6)
# --- pijakan belakang
b.box((0, .42, -2.12), (.46, .03, .20), 'kayu2', .006)
for s in (-1, 1):
    b.tube([(s * .21, .42, -2.12), (s * .21, .74, -1.96)], .013, 'besi', 6)
# --- atap lengkung dengan lisplang dan rumbai
prof = [(-.74 + i * .148, 2.02 + .24 * math.cos((-.74 + i * .148) / .74 * math.pi / 2)) for i in range(11)]
b.sheet([[(x, y, -2.05 + k * .47) for x, y in prof] for k in range(5)], 'kanvas', .025, auto=60)
for z in (-2.06, -.16):
    b.tube([(x, y - .005, z) for x, y in prof], .02, 'emas', 6)
for s in (-1, 1):
    b.tube([(s * .745, 2.02, -2.06), (s * .745, 2.02, -.16)], .018, 'emas', 6)
    for i in range(19):
        b.box((s * .752, 1.955, -2.02 + i * .102), (.008, .10, .05), ('marun', 'kuning', 'hijau_tua')[i % 3], 0)
for i in range(13):
    x = -.70 + i * .1167
    for z in (-2.075, -.145):
        b.box((x, 1.955 + .24 * math.cos(x / .74 * math.pi / 2), z), (.055, .10, .008), ('marun', 'kuning', 'hijau_tua')[i % 3], 0)
b.lathe([(0, .05), (.03, .035), (.09, .055), (.14, .012), (.19, .004)], (0, 2.27, -.2), 'emas', 'y', 10)
b.box((0, .60, -2.0), (.34, .11, .02), 'plat', .003)
# lampu belakang kecil
for s in (-1, 1):
    b.box((s * .5, .82, -2.0), (.07, .05, .02), 'merah', .004)
parts = [b]
for s, tag in ((1, 'ki'), (-1, 'ka')):
    w = Part(f'roda_b_{tag}')
    c = (s * .72, R, AX)
    w.lathe([(-.028, R - .045), (-.028, R), (.028, R), (.028, R - .045), (-.028, R - .045)], c, 'karet', 'x', 40)
    w.lathe([(-.024, R - .09), (-.024, R - .045), (.024, R - .045), (.024, R - .09), (-.024, R - .09)], c, 'marun', 'x', 40)
    w.lathe([(-.08, 0), (-.08, .05), (-.04, .075), (.04, .075), (.09, .05), (.10, 0)], c, 'emas', 'x', 16)
    for i in range(12):
        t = i / 12 * 2 * math.pi
        w.tube([(c[0], c[1] + math.cos(t) * .06, c[2] + math.sin(t) * .06), (c[0], c[1] + math.cos(t) * (R - .07), c[2] + math.sin(t) * (R - .07))], [.02, .014], 'marun' if i % 2 else 'kuning', 6)
    parts.append(w)
save(parts, f'{out}/delman.glb')
