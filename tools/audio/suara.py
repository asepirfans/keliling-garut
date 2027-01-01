"""Sulih suara berlogat Sunda: naskah src/game/suara.json -> public/audio/suara.bin + suara.json.
Model: Wikidepia/indonesian-tts v1.2 (VITS), dilatih antara lain dengan rekaman penutur Sunda OpenSLR 44. Pembuatnya melarang pemakaian komersial.
python suara.py <folder model> <whisper> <kerja> <bagian> <dari>  |  python suara.py gabung <kerja> <keluar>"""
import difflib, hashlib, json, os, re, subprocess, sys
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from lafal import kamus, lafal
N = json.load(open(os.path.join(os.path.dirname(__file__), '../../src/game/suara.json')))


def jobs():
    for w, keys in N['siapa'].items():
        for k in keys:
            yield w, k, N['umum'][k][0]
    for w, d in N['khusus'].items():
        for k, t in d.items():
            yield w, k, t[0]
    for w in N['dagang']['oleh']:
        for k, t in N['dagang'].items():
            if k != 'oleh':
                yield w, f'dagang.{k}', t[0]


fname = lambda w, k, t: f'{w}.{k}.{hashlib.sha1((t + str(N["pemeran"][w])).encode()).hexdigest()[:8]}.mp3'
if sys.argv[1] == 'gabung':
    W, OUT = sys.argv[2:4]; blob, idx = bytearray(), {}
    for w, k, t in jobs():
        b = open(f'{W}/{fname(w, k, t)}', 'rb').read(); idx.setdefault(w, {})[k] = [len(blob), len(b)]; blob += b
    open(f'{OUT}/suara.bin', 'wb').write(blob); json.dump(idx, open(f'{OUT}/suara.json', 'w'), separators=(',', ':'))
    print(sum(map(len, idx.values())), 'klip', len(blob) / 1e6, 'MB'); sys.exit()

import torch
import sherpa_onnx as so
from TTS.tts.configs.vits_config import VitsConfig
from TTS.tts.models.vits import Vits
R, Q, W, part, of = sys.argv[1], sys.argv[2] + '/small-', sys.argv[3], int(sys.argv[4]), int(sys.argv[5])
torch.set_num_threads(2); torch.manual_seed(part)
D = kamus(R + '/g2p-id/g2p_id/data/schwa_dict.csv')
c = VitsConfig(); c.load_json(R + '/su2.json')
M = Vits.init_from_config(c); M.load_state_dict(torch.load(R + '/su.pth', map_location='cpu', weights_only=True)['model']); M.eval()
SP = torch.load(R + '/speakers.pth', weights_only=True)
asr = so.OfflineRecognizer.from_whisper(Q + 'encoder.int8.onnx', Q + 'decoder.int8.onnx', Q + 'tokens.txt', language='su', task='transcribe', num_threads=2)
norm = lambda t: re.sub('[^a-z]', '', t.lower().replace('é', 'e').replace('eu', 'e'))
SR = 22050


def nada(x):
    """Naik turun nada bicara dalam semiton; bacaan datar terdengar seperti mesin."""
    n, h, o = 880, 220, []
    for i in range(0, len(x) - n, h):
        w = x[i:i + n] * np.hanning(n)
        if np.sqrt((w ** 2).mean()) < .012:
            continue
        a = np.fft.irfft(np.abs(np.fft.rfft(w, 2 * n)) ** 2)[:n]; k = 52 + a[52:315].argmax()
        if a[k] > .5 * a[0]:
            o.append(SR / k)
    return float(np.std(12 * np.log2(np.array(o) / np.median(o)))) if len(o) > 8 else 0.


def ucap(t, sp, scale, noise, dp):
    M.length_scale, M.inference_noise_scale, M.inference_noise_scale_dp = scale, noise, dp
    ids = torch.tensor([M.tokenizer.text_to_ids(lafal(t, D))])
    with torch.no_grad():
        x = M.inference(ids, aux_input={'speaker_ids': torch.tensor([SP[sp]]), 'x_lengths': torch.tensor([ids.shape[1]]), 'd_vectors': None, 'language_ids': None})['model_outputs'][0, 0].numpy()
    on = np.where(np.abs(x) > .015 * np.abs(x).max() + .003)[0]
    return x[max(on[0] - 400, 0):on[-1] + 1800].copy()


os.makedirs(W, exist_ok=True)
rng = np.random.default_rng(part)
for n, (w, k, t) in enumerate(jobs()):
    path = f'{W}/{fname(w, k, t)}'
    if n % of != part or os.path.exists(path):
        continue
    sp, speed, semi = N['pemeran'][w]; up = 2 ** (semi / 12); best = None
    parts = [q for q in re.split(r'(?<=[.!?])\s+', t) if re.search('[a-zé]', q.lower())]
    takes = []
    for a in range(4):
        # Tiap kalimat diucapkan sendiri dengan laju sedikit berbeda dan jeda napas di antaranya, seperti orang berbicara.
        x = []
        for i, q in enumerate(parts):
            x.append(ucap(q, sp, up / speed * rng.uniform(.95, 1.07), (.667, .75, .62, .7)[a], (.8, .95, .7, 1.)[a]))
            if i < len(parts) - 1:
                x.append(np.zeros(int(SR * rng.uniform(.16, .34)), 'f4'))
        x = np.concatenate(x); takes.append((abs(nada(x) - 3.0), a, x))
    # Ambil yang nadanya paling hidup; kalau lafalnya tidak terbaca pengenal suara, coba ambilan berikutnya.
    for _, _, x in sorted(takes, key=lambda q: q[:2]):
        z = asr.create_stream(); z.accept_waveform(int(SR * up), x); asr.decode_stream(z)
        sim = difflib.SequenceMatcher(None, norm(t), norm(z.result.text)).ratio()
        if best is None or sim > best[1]:
            best = (0, sim, x, z.result.text)
        if sim > .68:
            break
    s, sim, x, heard = best
    f = min(300, len(x) // 4); x[:f] *= np.linspace(0, 1, f); x[-f:] *= np.linspace(1, 0, f)
    loud = np.sqrt((x[np.abs(x) > .02] ** 2).mean()); x = np.tanh(x * (.13 / loud) * 1.0) * 1.0
    # Tanpa gema, tanpa kompresor, tanpa penyama kekerasan otomatis: ketiganya dulu membuat suara terdengar seperti logam.
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'f32le', '-ar', str(int(SR * up)), '-ac', '1', '-i', '-', '-af', 'highpass=f=70,treble=g=1.5:f=6000', '-ar', '22050', '-ac', '1', '-b:a', '64k', path], input=x.astype('<f4').tobytes(), check=True)
    print(f'{sim:.2f}', f'{nada(x):.1f}', w, k, '|', t, '|', heard.strip(), flush=True)
