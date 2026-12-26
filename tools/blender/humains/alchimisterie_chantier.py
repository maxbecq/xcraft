"""The Alchimisterie's building site, one state cut out of the finished one (its .glb unpacked by fini.mjs, its picture), bare
walls: its round wall half up with its buttresses, the timber that will carry its dome. Its scaffolding and its engine are apart (alchimisterie_echafaudage.py).

  blender -b --factory-startup -P tools/blender/humains/alchimisterie_chantier.py -- 1 <out> [samples] <alchimisterie.glb> <alchimisterie.png>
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
b = Site(66)
N = 16


def ring(y):
    k = float(np.interp(y, (0, 0.6, 1.5), (1.0, 0.965, 0.945)))
    return [V(math.cos(a) * 1.00 * k, y, -0.10 + math.sin(a) * 1.05 * k) for a in (np.arange(N) - 0.5) * 2 * math.pi / N]


stretch = lambda c: int(((math.atan2((c[2] + 0.10) / 1.05, c[0]) / (2 * math.pi)) * N + 0.5) % N)
# from the right one round by the front (4) and the left (8) to the back (12)
H = [0.84, 0.84, 0.72, 0.72, 0.86, 0.80, 0.90, 1.00, 1.00, 1.12, 1.12, 1.12, 1.12, 1.12, 1.04, 0.94]


def height(lo, hi, c, mat):
    r = math.hypot(c[0], (c[2] + 0.10) / 1.05)
    if r < 0.86 and not (abs(c[0]) < 0.3 and c[2] > 0.6):
        return None  # what the finished one hides inside
    if abs(c[0]) < 0.32 and c[2] > 0.70 or c[1] < 0.02:
        return None  # the still before its door
    return H[stretch(c)]


quench(full)
b.take(full, height)
b.inside(ring, H, 0.06, 0.15, ground='dalle')
b.backing(ring, H, 0.03)
b.crown(solid, ring, H)
b.course(ring, H, 0.15, chance=0.45, most=1.2)
# its door, still a timber frame
b.quad([(-0.21, 0.0, 0.955), (0.21, 0.0, 0.955), (0.21, 0.62, 0.945), (-0.21, 0.62, 0.945)], (0, 0, 1), 'noir')
for x in (-0.24, 0.24):
    b.beam((x, 0.0, 0.96), (x, 0.66, 0.95), 0.07, up=(0, 0, 1))
b.beam((-0.32, 0.675, 0.95), (0.32, 0.675, 0.95), 0.08)
# the drum's timber: posts, plates, joists, the engine's floor, one curved rib of the dome's centring either side
E, TOP = 0.56, 1.24
for x in (-E, E):
    for z in (-0.66, -0.10, 0.46):
        b.beam((x, 0.06, z), (x, TOP, z), 0.065, up=(0, 0, 1))
    b.beam((x, TOP + 0.035, -0.78), (x, TOP + 0.035, 0.58), 0.07)
    for z, q in ((-0.66, 0.26), (0.46, -0.26)):
        b.beam((x, 0.92, z), (x, TOP, z + q), 0.04, up=(1, 0, 0))
for z in (-0.66, 0.46):
    b.beam((-E, 0.96, z), (E, 0.96, z), 0.05)
for z in (-0.72, -0.52, -0.32, -0.14, 0.02, 0.18, 0.34, 0.50):
    b.beam((-E - 0.12, TOP + 0.10, z), (E + 0.12, TOP + 0.10, z), 0.05, 0.06)
for i in range(4):
    b.beam((0.39 + 0.095 * (i % 3), TOP + 0.142, -0.74 + 0.05 * i), (0.39 + 0.095 * (i % 3), TOP + 0.142, 0.10 + 0.12 * i), 0.085, 0.022) if i < 3 else None
b.stones(0.10, 0.20, 0.06, 4, 0.14)
b.unseen(back=True)
# the team's colour: its lower band
b.finish(out, int(samples), None, b.team(lambda x, y, z, n: (y > 0.34) & (y < 0.66) & (np.abs(n[:, 1]) < 0.6) & (np.hypot(x, (z + 0.10) / 1.05) > 0.93) & ~((np.abs(x) < 0.34) & (z > 0.6))))
