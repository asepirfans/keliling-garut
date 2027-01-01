"""Penulis GLB minimal: mesh ber-rangka, morph target, tekstur, dan animasi."""
import io, json, struct
import numpy as np


class Glb:
    def __init__(self):
        self.bin = bytearray()
        self.j = {'asset': {'version': '2.0', 'generator': 'garut-3d'}, 'bufferViews': [], 'accessors': [], 'nodes': [], 'scenes': [{'nodes': []}], 'scene': 0}

    def view(self, data, target=None):
        while len(self.bin) % 4:
            self.bin.append(0)
        v = {'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': len(data)}
        if target:
            v['target'] = target
        self.bin += data
        self.j['bufferViews'].append(v)
        return len(self.j['bufferViews']) - 1

    def acc(self, a, kind, target=None, bounds=False, normalized=False):
        a = np.ascontiguousarray(a)
        ct = {'float32': 5126, 'uint32': 5125, 'uint16': 5123, 'uint8': 5121, 'int16': 5122}[a.dtype.name]
        d = {'bufferView': self.view(a.tobytes(), target), 'componentType': ct, 'count': len(a), 'type': kind}
        if normalized:
            d['normalized'] = True
        if bounds:
            f = a.reshape(len(a), -1)
            d['min'], d['max'] = f.min(0).tolist(), f.max(0).tolist()
        self.j['accessors'].append(d)
        return len(self.j['accessors']) - 1

    def image(self, im, fmt='PNG', **kw):
        b = io.BytesIO()
        im.save(b, fmt, **kw)
        self.j.setdefault('images', []).append({'bufferView': self.view(b.getvalue()), 'mimeType': 'image/' + fmt.lower()})
        self.j.setdefault('samplers', [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}])
        self.j.setdefault('textures', []).append({'source': len(self.j['images']) - 1, 'sampler': 0})
        return len(self.j['textures']) - 1

    def save(self, path):
        while len(self.bin) % 4:
            self.bin.append(0)
        self.j['buffers'] = [{'byteLength': len(self.bin)}]
        js = json.dumps(self.j, separators=(',', ':')).encode()
        js += b' ' * (-len(js) % 4)
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(self.bin)))
            f.write(struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(self.bin), 0x004E4942) + self.bin)
