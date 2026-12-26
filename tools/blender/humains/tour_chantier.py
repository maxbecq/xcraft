"""The Tour alchimistique's building site, one state cut out of the finished one (its .glb unpacked by fini.mjs, its picture), bare
walls: its foot with its buttresses, the timber of its next floors. Its scaffolding and its engine are apart (tour_echafaudage.py).

  blender -b --factory-startup -P tools/blender/humains/tour_chantier.py -- 1 <out> [samples] <tour.glb> <tour.png>
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_glb, quench, tree  # noqa: E402

_, out, samples, glb, png = sys.argv[sys.argv.index('--') + 1:]
full = from_glb(glb, png)
solid = tree(full)
b = Site(60)
N = 5
half = lambda y: float(np.interp(y, (0, 0.45, 0.9, 1.2, 1.5), (0.655, 0.575, 0.53, 0.485, 0.47)))


def ring(y):
    r = half(y)
    p = [V(r, y, -r), V(r, y, r), V(-r, y, r), V(-r, y, -r)]
    return [q + (s - q) * i / N for q, s in zip(p, p[1:] + p[:1]) for i in range(N)]


_, stretch = b.square(-0.6, 0.6, -0.6, 0.6, N)
H = [1.24, 1.12, 0.92, 0.80, 1.00, 1.00, 0.84, 0.80, 0.98, 1.12, 1.12, 1.24, 1.06, 1.24, 1.24, 1.24, 1.24, 1.12, 1.24, 1.24]
quench(full)
b.take(full, lambda lo, hi, c, mat: None if max(abs(c[0]), abs(c[2])) < 0.40 else H[stretch(c)])
b.inside(ring, H, 0.06, 0.15, ground='dalle')
b.backing(ring, H)
b.crown(solid, ring, H)
b.course(ring, H, 0.15, chance=0.4, most=1.32)
# the timber of the floors to come: posts, plates, braces, the joists the engine stands on, a few boards
E, TOP = 0.31, 1.62
for x in (-E, E):
    for z in (-E, E):
        b.beam((x, 0.06, z), (x, TOP, z), 0.065, up=(0, 0, 1))
    for y in (1.02, TOP + 0.035):
        b.beam((x, y, -E - 0.08), (x, y, E + 0.08), 0.065)
    b.beam((x, 1.06, -E), (x, TOP - 0.02, E), 0.04, up=(1, 0, 0))
for z in (-E, E):
    b.beam((-E, 0.96, z), (E, 0.96, z), 0.055)
    b.beam((-E, 1.06, z), (E, TOP - 0.02, z), 0.04, up=(0, 0, 1))
for z in (-0.38, -0.24, -0.08, 0.08, 0.24, 0.38):
    b.beam((-E - 0.10, TOP + 0.098, z), (E + 0.10, TOP + 0.098, z), 0.05, 0.06)
b.stones(0.02, 0.05, 0.06, 3, 0.12)
b.unseen(back=True)
# the team's colour: its low band, its buttresses' heads
def team(x, y, z, n):
    side = np.maximum(np.abs(x), np.abs(z)) > 0.45
    door = (z > 0.4) & (np.abs(x) < 0.30)
    return side & ~door & ((y > 0.16) & (y < 0.28) & (np.abs(n[:, 1]) < 0.6) | (y > 0.66) & (np.minimum(np.abs(x), np.abs(z)) > 0.37))


b.finish(out, int(samples), None, b.team(team))
