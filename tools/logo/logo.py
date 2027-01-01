"""Logo "Keliling Garut": huruf Shrikhand (OFL) dijadikan garis, jalan raya yang melingkar jadi tanduk domba, dan Gunung Guntur.
python logo.py <Shrikhand-Regular.ttf> <folder public>"""
import math, sys
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
F, OUT = TTFont(sys.argv[1]), sys.argv[2]
G, CM, UPM = F.getGlyphSet(), F.getBestCmap(), F['head'].unitsPerEm


def word(t, size, x, y, track=0.0, tilt=0.0):
    k, out, c, s = size / UPM, [], math.cos(tilt), math.sin(tilt)
    x0 = x
    for ch in t:
        g = CM[ord(ch)]; p = SVGPathPen(G, ntos=lambda v: f'{v:.1f}'.rstrip('0').rstrip('.'))
        dx = x - x0
        G[g].draw(TransformPen(p, (k * c, k * s, k * s, -k * c, x0 + dx * c, y + dx * s)))
        out.append(p.getCommands()); x += G[g].width * k + track
    return ''.join(out), x


garut, right = word('Garut', 250, 128, 300, -3, -.05)
kel, kr = word('Keliling', 104, 168, 118, 0, -.05)
# Jalan: spiral tanduk di kiri, lalu menyapu di bawah tulisan dan meruncing ke cakrawala.
cx, cy = 58, 282
K, TURN = 100, 3.5 * math.pi  # spiral berlawanan jarum jam, berakhir di bawah menuju kanan
sp = []
end = (right + 34, 296)
top, bot, mid = [], [], []
N = 44
for i in range(K):
    a = TURN * i / (K - 1); th = math.pi / 2 + TURN - a; r = 7 + 6.6 * a; w = 3.5 + 14.5 * i / K
    n = (math.cos(th), math.sin(th)); x, y = cx + n[0] * r, cy + n[1] * r
    sp.append((x, y)); top.append((x - n[0] * w, y - n[1] * w)); bot.append((x + n[0] * w, y + n[1] * w)); mid.append((x, y))
ex, ey = sp[-1]
tx, ty = 1, .0
P0, P1, P2, P3 = (ex, ey), (ex + 190, ey + 6), (470, 398), end
for i in range(1, N + 1):
    t = i / N; u = 1 - t
    x, y = [u ** 3 * P0[k] + 3 * u * u * t * P1[k] + 3 * u * t * t * P2[k] + t ** 3 * P3[k] for k in (0, 1)]
    dx, dy = [3 * u * u * (P1[k] - P0[k]) + 6 * u * t * (P2[k] - P1[k]) + 3 * t * t * (P3[k] - P2[k]) for k in (0, 1)]
    l = math.hypot(dx, dy); n = (dy / l, -dx / l); w = 17 * (1 - t) ** .7 + 1.2
    top.append((x + n[0] * w * (-1 if False else 1), y + n[1] * w)); bot.append((x - n[0] * w, y - n[1] * w)); mid.append((x, y))
d = lambda pts: 'M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in pts)
# Cocokkan sisi spiral dan sapuan
a0, b0 = top[len(sp) - 1], bot[len(sp) - 1]
if math.dist(top[len(sp)], a0) > math.dist(bot[len(sp)], a0):
    top[len(sp):], bot[len(sp):] = bot[len(sp):], top[len(sp):]
road = d(top) + 'L' + d(bot[::-1])[1:] + 'Z'
rings = ''.join(f'M{t[0]:.1f} {t[1]:.1f}L{b[0]:.1f} {b[1]:.1f}' for t, b in list(zip(top, bot))[10:len(sp) - 2:6])
# Garis putus-putus yang mengecil ke kejauhan
dash = ''
run = mid[len(sp) + 1:]
for i in range(0, len(run) - 4, 5):
    w = 3.4 * (1 - i / len(run)) + .6
    (x0, y0), (x1, y1) = run[i], run[i + 2]
    l = math.hypot(x1 - x0, y1 - y0) or 1; nx, ny = (y1 - y0) / l * w, -(x1 - x0) / l * w
    dash += f'M{x0 + nx:.1f} {y0 + ny:.1f}L{x1 + nx * .9:.1f} {y1 + ny * .9:.1f}L{x1 - nx * .9:.1f} {y1 - ny * .9:.1f}L{x0 - nx:.1f} {y0 - ny:.1f}Z'
W, H = right + 125, 410
letters = kel + garut
shade = ''.join(f'<use href="#h" transform="translate({i * 1.5} {i * 2})"/>' for i in range(1, 6))
svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="-62 0 {W:.0f} {H}" role="img" aria-label="Keliling Garut"><defs><path id="h" d="{letters}"/><path id="j" d="{road}"/></defs><g fill="#4a1210" stroke="#1a1512" stroke-width="17" stroke-linejoin="round"><use href="#j"/><use href="#h"/><use href="#h" transform="translate(7.5 10)"/></g><use href="#j" fill="#a3281f"/><path d="{rings}" stroke="#6d1712" stroke-width="3.4" fill="none" stroke-linecap="round"/><path d="{dash}" fill="#f2c14e"/><g fill="#a3281f">{shade}</g><use href="#h" fill="#fbf1dc"/></svg>'''
open(f'{OUT}/logo.svg', 'w').write(svg)
hs, ho, hi = [], [], []
for i in range(120):
    a = 3.6 * math.pi * i / 119; th = 2.2 + 3.6 * math.pi - a; r = 14 + 15.5 * a; w = 10 + 32 * i / 120
    n = (math.cos(th), math.sin(th)); x, y = n[0] * r, n[1] * r
    ho.append((x + n[0] * w, y + n[1] * w)); hi.append((x - n[0] * w, y - n[1] * w))
xs, ys = [q[0] for q in ho + hi], [q[1] for q in ho + hi]
sc = 380 / max(max(xs) - min(xs), max(ys) - min(ys)); ox, oy = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
ho, hi = ([((x - ox) * sc + 256, (y - oy) * sc + 256) for x, y in q] for q in (ho, hi))
horn = d(ho) + 'L' + d(hi[::-1])[1:] + 'Z'
rib = ''.join(f'M{p[0]:.0f} {p[1]:.0f}L{q[0]:.0f} {q[1]:.0f}' for p, q in list(zip(ho, hi))[14::7])
open(f'{OUT}/ikon.svg', 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#1d4a3c"/><path d="{horn}" fill="#fbf1dc" stroke="#12211d" stroke-width="12" stroke-linejoin="round"/><path d="{rib}" stroke="#a3281f" stroke-width="9" stroke-linecap="round" fill="none"/></svg>')
print(len(svg), W, H)
