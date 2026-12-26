"""The Créaturium's building site, one state cut out of the finished one (its .glb unpacked by fini.mjs, its picture), bare
walls: the ring of its wall half up round its sand, the timber ribs of its den. Its scaffolding and its engine are apart (creaturium_echafaudage.py).

  blender -b --factory-startup -P tools/blender/humains/creaturium_chantier.py -- 1 <out> [samples] <creaturium.glb> <creaturium.png>
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_glb, quench, tree  # noqa: E402

_, out, samples, glb, png = sys.argv[sys.argv.index('--') + 1:]
full = from_glb(glb, png)
solid = tree(full)
b = Site(68)
N = 16


def ring(y):
    k = float(np.interp(y, (0, 0.6), (1.0, 0.975)))
    return [V(math.cos(a) * 1.22 * k, y, math.sin(a) * 1.28 * k) for a in (np.arange(N) - 0.5) * 2 * math.pi / N]


stretch = lambda c: int((math.atan2(c[2] / 1.28, c[0] / 1.22) / (2 * math.pi) * N + 0.5) % N)
H = [0.40, 0.34, 0.34, 0.40, 0.48, 0.48, 0.40, 0.46, 0.46, 0.50, 0.50, 0.50, 0.50, 0.50, 0.48, 0.46]


def height(lo, hi, c, mat):
    r = math.hypot(c[0] / 1.22, c[2] / 1.28)
    if r < 0.93:
        return None  # its sand, its den, its hut are to come
    return H[stretch(c)]


quench(full)
b.take(full, height)
b.inside(ring, H, 0.14, 0.17, ground='dalle')
b.backing(ring, H, 0.03, (4,))
b.crown(solid, ring, H)
b.course(ring, H, 0.15, chance=0.4, most=0.52)
# the den's kerb and the timber ribs its cage is bent over
DEN = V(0, 0.19, 0.16)
b.lathe(DEN * (1, 0, 1), [(0.40, 0.17), (0.54, 0.17), (0.54, 0.27), (0.42, 0.27), (0.40, 0.17)], 16, 'pierre')
b.lathe(DEN * (1, 0, 1), [(0.42, 0.20), (0.0, 0.201)], 16, 'dalle')
for i in range(8):
    a = i * math.pi / 4 + math.pi / 8
    d = V(math.cos(a), 0, math.sin(a))
    b.bow([DEN + d * 0.47 * math.cos(t) + V(0, 0.08 + 0.62 * math.sin(t), 0) for t in np.linspace(0, 1.42, 6)], DEN, 0.05, 0.045, 'bois')
b.lathe(DEN * (1, 0, 1), [(0.05, 0.82), (0.11, 0.82), (0.11, 0.90), (0.0, 0.905)], 8, 'bois')
b.stones(-0.55, -0.45, 0.14, 4, 0.14)
b.stones(0.62, -0.30, 0.14, 3, 0.13)
b.unseen()
# its paving and its inner face near the finished one's trodden earth, its outer stone a little darker
def tone(P, N, mat):
    k = np.clip((1.19 - np.hypot(P[:, 0] / 1.22, P[:, 2] / 1.28) * 1.22) / 0.10, 0, 1)[:, None]
    return np.where(np.isin(mat, ('pierre', 'dalle', 'copie'))[:, None], np.array([0.90, 0.89, 0.88]) * (1 - k) + np.array([0.72, 0.70, 0.66]) * k, 1.0)


# the team's colour: two bands with stone between, as the finished one's, the buttresses left bare, and on its gate's two piers a foot and a sign
def team(x, y, z, n):
    r = np.hypot(x / 1.22, z / 1.28)
    wall = (r > 0.94) & (np.abs(n[:, 1]) < 0.6)
    pier = (np.abs(x) > 0.23) & (np.abs(x) < 0.44) & (z > 0.9)
    sign = pier & ((y > 0.13) & (y < 0.20) | (np.abs(x) > 0.29) & (np.abs(x) < 0.38) & (y > 0.27) & (y < 0.42))
    return wall & ~((np.abs(x) < 0.23) & (z > 0.9)) & (sign | ~pier & (r < 1.045) & ((y > 0.115) & (y < 0.225) | (y > 0.30) & (y < 0.43)))


b.finish(out, int(samples), None, b.team(team), tone)
