"""Perabot jalan: warung tenda, gerobak, tiang listrik, lampu, bangku, pot, dan barang kecil. Bentuk umum, bukan tiruan tempat tertentu."""
import math, random, sys
from kit import *
out = sys.argv[1]
random.seed(3)


def item(name, fn):
    reset()
    p = Part(name)
    fn(p)
    save([p], f'{out}/{name}.glb')


def stool(p, x, z, c='biru', y=0):
    p.box((x, y + .445, z), (.30, .025, .30), c, .012)
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.tube([(x + sx * .115, y + .44, z + sz * .115), (x + sx * .15, y, z + sz * .15)], [.018, .014], c, 6)
    for a in (-1, 1):
        p.box((x, y + .24, z + a * .133), (.25, .025, .012), c, .003)
        p.box((x + a * .133, y + .24, z), (.012, .025, .25), c, .003)


def jar(p, x, y, z, r=.055, h=.15, c='kaca', lid='merah'):
    p.lathe([(0, 0), (0, r), (h, r), (h + .01, r * .85)], (x, y, z), c, 'y', 12)
    p.lathe([(h, r * .9), (h + .03, r * .9), (h + .03, 0)], (x, y, z), lid, 'y', 12)


def etalase(p, x, z, y, w, h, d):
    """Etalase: dinding belakang, rak tengah, dan nampan berisi dagangan. Muka depannya terbuka, tanpa kaca."""
    p.box((x, y + h / 2, z - d / 2 + .012), (w - .03, h, .012), 'aluminium', .002)
    p.box((x, y + h * .52, z - .02), (w - .05, .012, d - .08), 'aluminium', .002)
    rng = random.Random(3)
    for lv, yy in enumerate((y + .012, y + h * .52 + .014)):
        for i in range(3):
            cx = x - w / 2 + w * (i + .5) / 3
            p.box((cx, yy, z), (w / 3 - .05, .014, d * .66), 'krom', 0)
            for j in range(9):
                c = ('kulit', 'kayu', 'kuning', 'marun')[(i + lv * 2 + (j % 4 == 0)) % 4]
                p.box((cx + ((j % 3) - 1) * (w / 3 - .09) / 3, yy + .025 + .012 * (j % 2), z + ((j // 3) - 1) * d * .19), (.055, .035, .06), c, 0, rot=(0, rng.uniform(-40, 40), 0))


def tenda(p):
    """Warung tenda 3,2 x 2,2 m: rangka besi, terpal, meja panjang, etalase, bangku."""
    for x in (-1.6, 1.6):
        p.tube([(x, 0, -1.1), (x, 2.45, -1.1)], .02, 'besi', 8)
        p.tube([(x, 0, 1.1), (x, 2.15, 1.1)], .02, 'besi', 8)
    for z, y in ((-1.1, 2.45), (1.1, 2.15)):
        p.tube([(-1.6, y, z), (1.6, y, z)], .018, 'besi', 8)
    g = []
    for i in range(9):
        t = i / 8
        g.append([(-1.75 + 3.5 * k / 14, 2.50 - .36 * t - .05 * math.sin(k / 14 * math.pi * 2) ** 2 * math.sin(t * math.pi) + .006 * random.random(), -1.2 + 2.6 * t) for k in range(15)])
    p.sheet(g, 'terpal', .004)
    p.sheet([[(-1.6 + 3.2 * k / 40, .75 + (2.1 - .75) * v, 1.36 - (1 - v) * .0 + .018 * math.sin(k * 1.1) * (1 - v)) for k in range(41)] for v in (.72, .85, 1)], 'spanduk', .003)
    for x, a, b in ((-1.62, -1.1, 1.0), (1.62, -1.1, 1.0)):
        p.sheet([[(x, .55 + 1.75 * v, a + (b - a) * k / 24 + 0) for k in range(25)] for v in (0, .5, 1)], 'terpal', .003)
    p.sheet([[(-1.6 + 3.2 * k / 40, .1 + 2.3 * v, -1.12 + .015 * math.sin(k * .9)) for k in range(41)] for v in (0, .5, 1)], 'terpal', .003)
    p.box((0, .76, .55), (2.7, .04, .55), 'kayu', .006)
    p.box((0, .40, .80), (2.7, .70, .02), 'spanduk', .004)
    for x in (-1.25, 1.25):
        for z in (.33, .77):
            p.box((x, .38, z), (.05, .74, .05), 'kayu2', .004)
    etalase(p, -.85, .55, .80, .75, .45, .42)
    for x in (-1.22, -.48):
        for z in (.36, .74):
            p.box((x, 1.02, z), (.02, .48, .02), 'aluminium', .002)
    for y in (.79, 1.26):
        p.box((-.85, y, .55), (.79, .025, .46), 'aluminium', .004)
    for i in range(5):
        jar(p, -.25 + i * .15, .78, .50 + .04 * (i % 2), .05, .15, 'kaca', ('merah', 'kuning', 'hijau')[i % 3])
    p.lathe([(0, 0), (0, .10), (.09, .12), (.10, .11), (.03, .09)], (.75, .78, .52), 'aluminium', 'y', 18)
    p.lathe([(0, .0), (0, .09), (.20, .09), (.22, .05), (.23, 0)], (1.05, .78, .50), 'krom', 'y', 18)
    p.tube([(1.13, .90, .50), (1.20, .98, .50)], .012, 'krom', 6)
    p.box((.2, .43, 1.45), (2.2, .035, .26), 'kayu', .006)
    for x in (-.75, 1.15):
        p.box((x, .21, 1.45), (.04, .42, .22), 'kayu2', .004)
    p.box((0, .85, -.85), (2.2, .03, .35), 'kayu', .004)
    for x in (-.9, .9):
        p.box((x, .42, -.85), (.04, .84, .30), 'kayu2', .004)
    p.lathe([(0, 0), (0, .15), (.30, .155), (.40, .10), (.42, .05), (.47, .05)], (1.25, 0, -.5), 'hijau', 'y', 18)
    p.lathe([(-.06, 0), (-.05, .022), (-.015, .03), (.01, .018), (.04, .012)], (0, 1.98, .3), 'bohlam', 'y', 12)
    p.tube([(0, 2.02, .3), (0, 2.25, .3)], .004, 'plastik', 5)


def gerobak(p):
    """Gerobak dorong kaki lima dengan etalase kaca dan atap kecil."""
    p.box((0, .62, 0), (1.35, .55, .62), 'biru', .01)
    p.box((0, .91, 0), (1.45, .03, .70), 'kayu', .005)
    p.box((0, .62, .316), (1.15, .38, .012), 'putih', .004)
    etalase(p, -.30, 0, .925, .72, .49, .56)
    for x in (-.66, .06):
        for z in (-.28, .28):
            p.box((x, 1.17, z), (.025, .50, .025), 'aluminium', .002)
    p.box((-.30, 1.425, 0), (.76, .025, .60), 'aluminium', .004)
    p.lathe([(0, 0), (0, .15), (.16, .16), (.17, .165), (.19, .12), (.20, 0)], (.38, .925, 0), 'krom', 'y', 22)
    for x in (-.66, .66):
        p.tube([(x, .92, -.30), (x, 2.0, -.30)], .015, 'besi', 6)
        p.tube([(x, .92, .30), (x, 1.92, .30)], .015, 'besi', 6)
    p.sheet([[(-.80 + 1.6 * k / 8, 2.03 - .10 * v + .0, -.42 + .95 * v) for k in range(9)] for v in (0, .5, 1)], 'biru', .012)
    p.sheet([[(-.80 + 1.6 * k / 24, 1.93 - .13 * v - .025 * abs(math.sin(k * math.pi / 3)) * v, .53) for k in range(25)] for v in (0, 1)], 'putih', .004)
    for x in (-.70, .70):
        c = (x, .30, .05)
        p.lathe([(-.018, .275), (-.022, .295), (0, .305), (.022, .295), (.018, .275)], c, 'karet', seg=28)
        p.lathe([(-.03, 0), (-.03, .03), (.03, .03), (.03, 0)], c, 'besi', seg=10)
        for k in range(12):
            a = math.pi * k / 6
            p.tube([(x, .30 + .03 * math.cos(a), .05 + .03 * math.sin(a)), (x, .30 + .28 * math.cos(a), .05 + .28 * math.sin(a))], .004, 'krom', 4, cap=False)
    p.tube([(-.72, .30, .05), (.72, .30, .05)], .014, 'besi', 6)
    for x in (-.5, .5):
        p.box((x, .17, -.24), (.05, .34, .05), 'kayu2', .004)
    p.tube([(.67, .84, -.24), (.98, .90, -.24), (1.0, .90, .24), (.67, .84, .24)], .018, 'kayu', 8)
    for i in range(4):
        jar(p, -.55 + i * .16, .93, .10, .045, .12, 'kaca', ('merah', 'kuning')[i % 2])


def rak_dodol(p):
    """Meja kayu berisi dodol dalam besek dan bungkusan kertas."""
    p.box((0, .74, 0), (1.7, .04, .75), 'kayu', .006)
    for x in (-.78, .78):
        for z in (-.32, .32):
            p.box((x, .36, z), (.05, .72, .05), 'kayu2', .004)
    for i in range(7):
        x = -.70 + i * .23
        for row in range(2):
            z = .20 - row * .30
            y = .76 + row * .10
            p.box((x, y + .05, z), (.20, .10, .22), 'kertas', .006)
            if (i + row) % 2:
                for k in range(5):
                    p.tube([(x - .075 + k * .037, y + .115, z - .08), (x - .075 + k * .037, y + .115, z + .08)], .016, 'dodol', 8)
            else:
                p.box((x, y + .106, z), (.205, .02, .225), ('hijau', 'merah', 'kuning')[i % 3], .004)
    p.box((0, .80, -.12), (1.65, .08, .32), 'kayu2', .004)


def tiang(p):
    """Tiang listrik beton 9 m dengan palang dan isolator."""
    p.lathe([(0, 0), (0, .16), (9, .095), (9, 0)], (0, 0, 0), 'beton', 'y', 14)
    for y in (8.6, 7.9):
        p.box((0, y, .12), (1.7, .09, .08), 'besi', .004)
        for x in (-.75, -.28, .28, .75):
            p.lathe([(.04, 0), (.04, .045), (.08, .05), (.10, .03), (.13, .04), (.16, .015), (.17, 0)], (x, y, .12), 'putih', 'y', 10)
    p.box((0, 6.3, .20), (.42, .62, .34), 'besi', .01)
    p.box((.14, 1.7, .06), (.02, .22, .16), 'kuning', .002)


def lampu(p):
    p.lathe([(0, 0), (0, .11), (.12, .11), (.16, .06), (6.2, .042), (6.2, 0)], (0, 0, 0), 'besi', 'y', 12)
    p.tube([(0, 6.1, 0), (0, 6.75, .15), (0, 7.0, .75), (0, 7.02, 1.5)], [.042, .038, .032, .028], 'besi', 8)
    p.loft([(0, 7.03, 1.40, .07, .035, 3, 0), (0, 7.03, 1.55, .13, .05, 3, 0), (0, 7.02, 1.95, .13, .045, 3, 0), (0, 7.02, 2.05, .08, .025, 3, 0)], 'aluminium', 12)
    p.box((0, 6.975, 1.72), (.19, .03, .36), 'bohlam', .008)


def bangku(p):
    for k in range(4):
        p.box((0, .45, -.18 + k * .105), (1.6, .035, .085), 'kayu', .006)
    for k in range(3):
        p.box((0, .62 + k * .12, -.255 - k * .025), (1.6, .085, .03), 'kayu', .006, (-10, 0, 0))
    for x in (-.65, .65):
        p.tube([(x, 0, .18), (x, .42, .16), (x, .43, -.22), (x, .92, -.32)], .022, 'plastik', 8)
        p.tube([(x, .42, -.20), (x, 0, -.28)], .022, 'plastik', 8)


def pot(p):
    p.lathe([(0, 0), (0, .13), (.26, .19), (.30, .205), (.30, .175), (.25, .16), (.25, 0)], (0, 0, 0), 'tanah', 'y', 20)
    for i in range(34):
        a, r, h = random.uniform(0, 6.28), random.uniform(.12, .34), random.uniform(.35, .75)
        c, s = math.cos(a), math.sin(a)
        L = [(.02 * c, .25, .02 * s), (r * .45 * c, .25 + h * .75, r * .45 * s), (r * c, .25 + h * .95, r * s), (r * 1.35 * c, .25 + h * .75, r * 1.35 * s)]
        w = [.004, .035, .045, .002]
        p.sheet([[(q[0] - s * k * u, q[1] + (.012 if k == 0 else 0), q[2] + c * k * u) for k in (-1, 0, 1)] for q, u in zip(L, w)], 'daun', 0)


def kursi(p):
    stool(p, 0, 0, 'biru')


def tong(p):
    p.lathe([(0, 0), (0, .22), (.62, .27), (.64, .28), (.64, .25), (.55, .24), (.55, 0)], (0, 0, 0), 'hijau', 'y', 20)


def babancong(p):
    """PENGGANTI SEMENTARA dari keterangan tertulis: paviliun panggung, kolong sekitar 2 m. Rincian menunggu foto."""
    F = 2.1
    for x in (-2.4, 0, 2.4):
        for z in (-2.4, 0, 2.4):
            if x or z:
                p.box((x, F / 2, z), (.36, F, .36), 'putih', .01)
                p.box((x, .1, z), (.5, .2, .5), 'beton', .01)
                p.box((x, F + 1.5, z), (.17, 2.7, .17), 'kayu2', .01)
    p.box((0, F + .08, 0), (5.7, .22, 5.7), 'kayu2', .01)
    p.box((0, F + .21, 0), (5.5, .05, 5.5), 'kayu', .004)
    for s in (-1, 1):
        p.box((s * 2.4, F + 1.0, 0), (.08, .08, 4.8), 'kayu2', .01)
        p.box((s * 2.4, F + .42, 0), (.06, .06, 4.8), 'kayu2', .01)
        p.box((0, F + 1.0, -2.4) if s < 0 else (1.6, F + 1.0, 2.4), (4.8 if s < 0 else 1.6, .08, .08), 'kayu2', .01)
        for k in range(17):
            p.box((s * 2.4, F + .7, -2.3 + k * .287), (.04, .56, .04), 'putih', .002)
    p.box((-1.6, F + 1.0, 2.4), (1.6, .08, .08), 'kayu2', .01)
    for k in range(17):
        x = -2.3 + k * .287
        p.box((x, F + .7, -2.4), (.04, .56, .04), 'putih', .002)
        if abs(x) > .8:
            p.box((x, F + .7, 2.4), (.04, .56, .04), 'putih', .002)
    n = 12
    for k in range(n):
        p.box((0, (F + .2) * (k + .5) / n, 2.75 + (n - k) * .26), (1.5, (F + .2) / n * 1.05, .30), 'beton', .004)
    y, e, r = F + 2.85, 3.5, .9
    p.add([(-e, y, -e), (e, y, -e), (e, y, e), (-e, y, e), (-r, y + 1.7, -r), (r, y + 1.7, -r), (r, y + 1.7, r), (-r, y + 1.7, r), (0, y + 2.6, 0)],
          [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 8), (5, 6, 8), (6, 7, 8), (7, 4, 8), (3, 2, 1, 0)], ['tanah'] * 8 + ['kayu'], auto=20)
    p.box((0, y - .08, 0), (5.2, .16, 5.2), 'kayu2', .01)


for n in sys.argv[2].split(','):
    item(n, dict(tenda=tenda, gerobak=gerobak, rak_dodol=rak_dodol, tiang=tiang, lampu=lampu, bangku=bangku, pot=pot, kursi=kursi, tong=tong, babancong=babancong)[n])
