"""Wajah tiap warga. Semuanya rekaan: angka pembentuk wajah, bukan tiruan orang nyata."""
G = dict
W = {
    'asep': G(sex='male', umur=27, rambut='short02', alis=7, benih=21, gelap=.36, otot=.6, bentuk={'nose-scale-horiz': .25, 'lr-cheek-bones': .3, 'chin-width': .15, 'mouth-scale-vert': .1, 'head-oval=': .25, 'lr-eye-epicanthus:in:out': .15}),
    'ujang': G(kumis=.55, sex='male', umur=33, rambut='short01', alis=3, benih=4, gelap=.52, gemuk=.62, bentuk={'nose-scale-horiz': .6, 'nose-flaring': .5, 'head-round=': .6, 'mouth-scale-horiz': .3, 'lr-ear-wing': .4}),
    'dadang': G(kumis=.75, janggut=.35, sex='male', umur=46, rambut='short04', alis=5, benih=9, gelap=.50, uban=.15, bentuk={'head-rectangular=': .5, 'nose-hump': .3, 'nose-scale-horiz': .35, 'mouth-laugh-lines:out:in': .6, 'lr-cheek-inner': -.3, 'chin-prominent': .3}),
    'haji': G(jenggot=.85, kumis=.5, rona=(.93, 1.02, 1.0), sex='male', umur=68, alis=5, benih=12, gelap=.38, uban=.85, gemuk=.6, rambut='short04', bentuk={'nose-scale-horiz': .4, 'nose-base:up:down': .3, 'lr-eye-bag': .5, 'neck-double': .4, 'mouth-angles:down:up': .3, 'lr-ear-lobe': .6}),
    'jajang': G(janggut=.35, sex='male', umur=31, rambut='short01', alis=8, benih=15, gelap=.30, gemuk=.4, bentuk={'head-diamond=': .4, 'nose-scale-horiz': -.1, 'nose-point:down:up': .2, 'chin-triangle=': .4, 'lr-eye-height2': -.25}),
    'maman': G(kumis=.7, sex='male', umur=57, rambut='short04', alis=3, benih=18, gelap=.62, uban=.45, gemuk=.35, bentuk={'lr-cheek-inner': -.6, 'lr-cheek-bones': .7, 'nose-scale-horiz': .5, 'nose-flaring': .4, 'mouth-laugh-lines:out:in': .7, 'head-square=': .3}),
    'cecep': G(sex='male', umur=11, rambut='short02', alis=2, benih=22, gelap=.44, bentuk={'head-round=': .5, 'nose-scale-horiz': .4, 'lr-ear-wing': .5}),
    'neng': G(sex='female', umur=22, alis=9, benih=25, gelap=.20, kerudung=G(warna=(.78, .72, .66)), bentuk={'head-oval=': .4, 'nose-scale-horiz': .1, 'mouth-scale-vert': .25, 'lr-eye-scale': .15}),
    'euis': G(sex='female', umur=36, alis=11, benih=28, gelap=.30, gemuk=.62, kerudung=G(warna=(.46, .20, .28)), bentuk={'head-round=': .6, 'nose-scale-horiz': .4, 'lr-cheek-volume': .4, 'mouth-angles:down:up': .3}),
    'emak': G(rona=(.93, 1.02, 1.0), lipstik=.12, sex='female', umur=66, alis=5, benih=31, gelap=.36, uban=.8, gemuk=.6, kerudung=G(warna=(.30, .26, .22), kaki=.40, motif=(.74, (.60, .50, .34))), bentuk={'nose-scale-horiz': .5, 'lr-eye-bag': .5, 'mouth-laugh-lines:out:in': .8, 'lr-cheek-trans:up:down': .4}),
    'rina': G(sex='female', umur=27, alis=12, benih=34, gelap=.24, kerudung=G(warna=(.20, .32, .36)), bentuk={'head-diamond=': .4, 'nose-point-width': -.3, 'lr-cheek-bones': .4, 'mouth-scale-horiz': .2}),
    'siti': G(sex='female', umur=11, alis=2, benih=37, gelap=.30, kerudung=G(warna=(.86, .85, .82), kaki=.22), bentuk={'head-round=': .5, 'nose-scale-horiz': .3}),
    'lilis': G(sex='female', umur=9, rambut='braid01', alis=1, benih=40, gelap=.40, bentuk={'head-oval=': .3, 'nose-scale-horiz': .4, 'lr-cheek-volume': .4}),
    # Warga tambahan
    'yayan': G(kumis=.35, sex='male', umur=29, rambut='short01', alis=4, benih=43, gelap=.56, gemuk=.35, bentuk={'head-rectangular=': .3, 'nose-scale-horiz': .5, 'mouth-scale-vert': .4, 'lr-ear-scale': .3}),
    'rizki': G(sex='male', umur=19, rambut='short02', alis=2, benih=46, gelap=.28, gemuk=.3, jerawat=.8, bentuk={'head-oval=': .5, 'nose-scale-horiz': .1, 'lr-eye-epicanthus:in:out': -.4}),
    'iwan': G(kumis=.7, sex='male', umur=44, rambut='short04', alis=6, benih=49, gelap=.42, gemuk=.78, bentuk={'head-round=': .8, 'neck-double': .7, 'nose-scale-horiz': .5, 'lr-cheek-volume': .6}),
    'pardi': G(rona=(.94, 1.02, 1.0), janggut=.3, sex='male', umur=61, rambut='short01', alis=8, benih=52, gelap=.54, uban=.65, bentuk={'head-square=': .5, 'nose-hump': .5, 'nose-scale-horiz': .3, 'lr-eye-bag': .6, 'lr-cheek-inner': -.4}),
    'dedi': G(kumis=.6, jenggot=.5, sex='male', umur=38, rambut='short04', alis=7, benih=55, gelap=.60, otot=.75, bentuk={'chin-width': .5, 'head-square=': .5, 'nose-flaring': .6, 'nose-scale-horiz': .5, 'eyebrows-trans:up:down': .4}),
    'satpam': G(kumis=.8, sex='male', umur=41, rambut='short04', alis=3, benih=58, gelap=.55, otot=.7, bentuk={'head-rectangular=': .5, 'nose-scale-horiz': .45, 'chin-prominent': .4, 'mouth-laugh-lines:out:in': .4}),
    'imas': G(sex='female', umur=49, alis=9, benih=61, gelap=.36, gemuk=.66, kerudung=G(warna=(.24, .36, .26), motif=(.70, (.70, .62, .40))), bentuk={'head-round=': .5, 'nose-scale-horiz': .5, 'neck-double': .4, 'lr-cheek-volume': .3}),
    'wulan': G(sex='female', umur=21, alis=10, benih=64, gelap=.18, gemuk=.4, kerudung=G(warna=(.82, .62, .62)), bentuk={'head-oval=': .5, 'nose-scale-horiz': -.05, 'lr-eye-scale': .2, 'mouth-scale-horiz': -.15}),
    'lia': G(sex='female', umur=29, rambut='long01', alis=12, benih=67, gelap=.22, bentuk={'head-diamond=': .5, 'nose-scale-horiz': .15, 'lr-cheek-bones': .4, 'mouth-scale-vert': .3}),
    'santi': G(sex='female', umur=34, rambut='ponytail01', alis=8, benih=70, gelap=.40, gemuk=.55, bentuk={'head-round=': .3, 'nose-scale-horiz': .45, 'mouth-scale-horiz': .3}),
    'agus': G(sex='male', umur=12, rambut='short01', alis=4, benih=73, gelap=.50, gemuk=.35, bentuk={'head-oval=': .4, 'nose-scale-horiz': .5, 'lr-ear-wing': .6}),
}
