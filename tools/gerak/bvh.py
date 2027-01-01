"""Pembaca BVH dan pemindah gerak ke rangka game. Gerak: CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu), konversi BVH B. Hahne; bebas dipakai."""
import numpy as np


def rx(axis, a):
    c, s = np.cos(a), np.sin(a); z, o = np.zeros_like(a), np.ones_like(a)
    m = {'X': [o, z, z, z, c, -s, z, s, c], 'Y': [c, z, s, z, o, z, -s, z, c], 'Z': [c, -s, z, s, c, z, z, z, o]}[axis]
    return np.stack(m, -1).reshape(*a.shape, 3, 3)


class Bvh:
    def __init__(self, text):
        L = text.split('\n'); self.names, self.par, self.off, ch, st, i = [], [], [], [], [], 0
        while 'MOTION' not in L[i]:
            t = L[i].split()
            if t and t[0] in ('ROOT', 'JOINT', 'End'):
                self.names.append(t[1] if t[0] != 'End' else self.names[st[-1]] + '_end'); self.par.append(st[-1] if st else -1); ch.append([])
            elif t and t[0] == '{':
                st.append(len(self.names) - 1)
            elif t and t[0] == '}':
                st.pop()
            elif t and t[0] == 'OFFSET':
                self.off.append([float(v) for v in t[1:4]])
            elif t and t[0] == 'CHANNELS':
                ch[-1] = t[2:]
            i += 1
        self.off = np.array(self.off); self.n = int(L[i + 1].split()[1]); self.fps = round(1 / float(L[i + 2].split()[2]))
        D = np.array([[float(v) for v in l.split()] for l in L[i + 3:i + 3 + self.n] if l.strip()]); self.n = len(D)
        J = len(self.names); self.R = np.zeros((self.n, J, 3, 3)); self.P = np.zeros((self.n, J, 3)); c = 0
        for j in range(J):
            r = np.tile(np.eye(3), (self.n, 1, 1)); p = np.tile(self.off[j], (self.n, 1))
            for q in ch[j]:
                v = D[:, c]; c += 1
                if q.endswith('position'):
                    p[:, 'XYZ'.index(q[0])] = v
                else:
                    r = r @ rx(q[0], np.radians(v))
            k = self.par[j]
            self.R[:, j] = r if k < 0 else self.R[:, k] @ r
            self.P[:, j] = p if k < 0 else self.P[:, k] + np.einsum('nij,nj->ni', self.R[:, k], p)
        # Pose acuan (semua putaran nol)
        self.rest = np.zeros((J, 3))
        for j in range(J):
            self.rest[j] = self.off[j] + (self.rest[self.par[j]] if self.par[j] >= 0 else 0)
        self.id = {n: i for i, n in enumerate(self.names)}
