"""Langit foto dan butiran aspal dari Poly Haven (CC0).

python3 -I tidak perlu; jalankan: python3 susun.py <folder .hdr 2k> <folder asphalt_04 1k> <public/textures>
  langit.webp  tiga separuh langit 2048 x 512 ditumpuk: siang berawan, matahari rendah, mendung.
               Nilai = (cahaya / rata-rata / 6) ^ (1/2,2); matahari terpotong, digambar sendiri oleh game.
  butir.webp   butiran aspal 512: RG normal, B terang relatif (0,5 = rata-rata), rata di skala besar.
"""
import os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from hdrlib import read

HDR, ROAD, OUT = sys.argv[1:4]
strips = []
for n in ('kloofendal_48d_partly_cloudy_puresky', 'kloppenheim_06_puresky', 'overcast_soil_puresky'):
    a = read(f'{HDR}/{n}_2k.hdr')
    H, W, _ = a.shape
    a = a[:H // 2]
    lum = a @ np.array([.2126, .7152, .0722])
    lat = np.sin((np.arange(H // 2) + .5) / H * np.pi)[:, None]
    mean = np.average(np.minimum(lum, np.median(lum) * 8), weights=np.repeat(lat, W, 1))
    y, x = np.unravel_index(np.argmax(lum), lum.shape)
    print(n, 'matahari u', round((x + .5) / W, 4), 'tinggi', round(90 - 180 * (y + .5) / H, 1))
    strips.append(np.clip(a / mean / 6, 0, 1) ** (1 / 2.2))
im = np.concatenate(strips) * 255
Image.fromarray((im + np.random.default_rng(1).random(im.shape) * .99).clip(0, 255).astype(np.uint8)).save(f'{OUT}/langit.webp', quality=86, method=6)

load = lambda k: np.asarray(Image.open(os.path.join(ROAD, f'asphalt_04_{k}_1k.jpg')).convert('RGB').resize((512, 512), Image.LANCZOS), float) / 255
c, n = load('diff').mean(2), load('nor_gl')
flat = lambda a, s: a - gaussian_filter(a, s, mode='wrap')
g = flat(c, 14)
out = np.stack([.5 + flat(n[..., 0], 14) * 6, .5 + flat(n[..., 1], 14) * 6, .5 + g * (.16 / g.std())], 2)
Image.fromarray((out.clip(0, 1) * 255).round().astype(np.uint8)).save(f'{OUT}/butir.webp', quality=80, method=6)
print('normal', (out[..., :2].std((0, 1))).round(3))
