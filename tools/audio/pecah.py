"""Pecah suara.bin jadi satu berkas per tokoh, supaya hanya suara yang dipakai yang diunduh. python pecah.py public/audio"""
import json, os, sys
d = sys.argv[1]; ix = json.load(open(f'{d}/suara.json')); b = open(f'{d}/suara.bin', 'rb').read(); os.makedirs(f'{d}/suara', exist_ok=True); out = {}
for who, clips in ix.items():
    at, part, out[who] = 0, [], {}
    for k, (o, n) in clips.items():
        part.append(b[o:o + n]); out[who][k] = [at, n]; at += n
    open(f'{d}/suara/{who}.bin', 'wb').write(b''.join(part))
json.dump(out, open(f'{d}/suara.json', 'w'), separators=(',', ':')); os.remove(f'{d}/suara.bin')
