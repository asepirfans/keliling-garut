"""Tabel langit Garut dari data hamburan cahaya @takram/three-atmosphere (Three Geospatial, MIT; model Bruneton 2017).
Pengamat di 717 m dpl. Sumbu: x = beda azimut dari matahari (0-180), y = tinggi pandangan (akar), z = tinggi matahari.
python langit.py <paket three-atmosphere> <public>"""
import json, sys
import numpy as np
from scipy.ndimage import gaussian_filter1d, map_coordinates
SRC, OUT = sys.argv[1] + '/assets/', sys.argv[2]
B, T, R = 6360., 6420., 6360. + .717
H = np.sqrt(T * T - B * B)
NR, NMU, NMS, NNU = 32, 128, 32, 8
MIN = np.cos(np.radians(120))
S = np.fromfile(SRC + 'scattering.bin', 'f2').astype('f4').reshape(NR, NMU, NMS * NNU, 4)
TR = np.fromfile(SRC + 'transmittance.bin', 'f2').astype('f4').reshape(64, 256, 4)
IR = np.fromfile(SRC + 'irradiance.bin', 'f2').astype('f4').reshape(16, 64, 4)
S = S.reshape(NR, NMU, NNU, NMS, 4)
RAY, MIE, G = np.array([.005802, .013558, .0331]), .003996, .8
SKY = np.array([114974.91644, 71305.954816, 65310.548555]); SUN = np.array([98242.786222, 69954.398112, 66475.012354])
LUM = np.array([.2126, .7152, .0722]); K = 1 / (LUM @ SUN)
SOLAR = np.array([1.474, 1.8504, 1.91198])
top = lambda r, mu: -r * mu + np.sqrt(np.maximum(r * r * (mu * mu - 1) + T * T, 0))


def scatter(mu, ms, nu):
    rho = np.sqrt(R * R - B * B)
    d, lo, hi = top(R, mu), T - R, rho + H
    im = NMU / 2 + (d - lo) / (hi - lo) * (NMU / 2 - 1)
    d, lo, hi = top(B, ms), T - B, H
    a = (d - lo) / (hi - lo); A = (top(B, MIN) - lo) / (hi - lo)
    i_s = np.maximum(1 - a / A, 0) / (1 + a) * (NMS - 1)
    ir = np.full_like(mu, rho / H * (NR - 1)); iv = (nu + 1) / 2 * (NNU - 1)
    return np.stack([map_coordinates(S[..., c], [ir, im, iv, i_s], order=1, mode='nearest') for c in range(4)], -1)


def sky(mu, ms, nu):
    s = scatter(mu, ms, nu)
    mie = np.where(s[..., :1] > 1e-7, s[..., :3] * s[..., 3:] / np.maximum(s[..., :1], 1e-7) * (RAY[0] / RAY), 0)
    ray = 3 / (16 * np.pi) * (1 + nu * nu)
    k = 3 / (8 * np.pi) * (1 - G * G) / (2 + G * G)
    m = k * (1 + nu * nu) / np.maximum(1 + G * G - 2 * G * nu, 1e-4) ** 1.5
    return np.maximum(s[..., :3] * ray[..., None] + mie * m[..., None], 0) * SKY * K


NX, NY, NZ = 32, 32, 32
az = np.linspace(0, np.pi, NX); el = np.linspace(0, 1, NY) ** 2 * np.pi / 2; sun = np.radians(-14 + 104 * np.linspace(0, 1, NZ) ** 1.35)
z, y, x = np.meshgrid(sun, el, az, indexing='ij')
mu, ms = np.sin(np.maximum(y, .004)), np.sin(z)
nu = np.clip(mu * ms + np.cos(y) * np.cos(z) * np.cos(x), -1, 1)
L = gaussian_filter1d(sky(mu, ms, nu), 1.1, axis=2, mode='nearest')  # tabel aslinya hanya 8 langkah sudut
# Disimpan RGB10-an: 8 bit akar kuadrat dengan pengali per tinggi matahari, supaya senja tidak bergaris.
gain = L.reshape(NZ, -1).max(1)
q = np.sqrt(L / gain[:, None, None, None])
a = np.concatenate([q, np.ones((*q.shape[:3], 1))], -1)
(a.astype('f4') * 65535).round().clip(0, 65535).astype('<u2').tofile(OUT + '/map/langit.bin')
# Warna sinar matahari langsung dan cahaya langit rata-rata ke bidang datar
rho = np.sqrt(R * R - B * B)


def direct(ms):
    d, lo, hi = top(R, ms), T - R, rho + H
    u, v = (d - lo) / (hi - lo) * 255, rho / H * 63
    t = np.array([map_coordinates(TR[..., c], [[v], [u]], order=1, mode='nearest')[0] for c in range(3)])
    vis = np.clip((ms + .009) / .018, 0, 1)
    return SOLAR * t * vis * SUN * K


light = [direct(np.sin(s)) for s in sun]
w = np.cos(el[None, :, None]) * mu[0][None] * np.gradient(el)[None, :, None] * (az[1] - az[0]) * 2
amb = [(L[i] * w[0][..., None]).sum((0, 1)) for i in range(NZ)]
json.dump({'gain': gain.round(5).tolist(), 'sinar': np.round(light, 4).tolist(), 'langit': np.round(amb, 4).tolist()}, open(OUT + '/map/langit.json', 'w'), separators=(',', ':'))
for i in (6, 9, 12, 16, 22, 28):
    print(f'{np.degrees(sun[i]):6.1f} derajat  zenit {L[i, -1, 0].round(3)}  ufuk {L[i, 1, 16].round(3)}  dekat matahari {L[i, 2, 0].round(3)}  sinar {np.round(light[i], 2)}  langit {np.round(amb[i], 2)}')
from PIL import Image
rows = []
for i in (5, 7, 9, 12, 18, 26):
    im = L[i][::-1]; im = 1 - np.exp(-im * (6 if i > 10 else 14)); rows.append(np.kron(np.concatenate([im[:, ::-1], im], 1), np.ones((6, 6, 1))))
Image.fromarray((np.concatenate([np.concatenate(rows[:3], 1), np.concatenate(rows[3:], 1)]) ** (1 / 2.2) * 255).clip(0, 255).astype('u1')).save(sys.argv[3])
