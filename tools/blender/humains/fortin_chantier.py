"""The Fortin's building site, one state cut out of the finished one (its .glb unpacked by fini.mjs, its picture), bare
walls: the sloping foot half up, the gun deck's bare timbers inside. Its scaffolding and its winch are apart
(fortin_echafaudage.py).

  blender -b --factory-startup -P tools/blender/humains/fortin_chantier.py -- 1 <out> [samples] <fortin.glb> <fortin.png>
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_glb  # noqa: E402

_, out, samples, glb, png = sys.argv[sys.argv.index('--') + 1:]
b = Site(56)
N = 5
half = lambda y: 0.868 - 0.195 * y  # the slope of its walls


def ring(y):
    r = half(y)
    p = [V(r, y, -r), V(r, y, r), V(-r, y, r), V(-r, y, -r)]
    return [q + (s - q) * i / N for q, s in zip(p, p[1:] + p[:1]) for i in range(N)]


_, stretch = b.square(-0.80, 0.80, -0.80, 0.80, N)
H = [0.62, 0.55, 0.44, 0.37, 0.50, 0.50, 0.38, 0.30, 0.42, 0.56, 0.56, 0.62, 0.55, 0.62, 0.62, 0.62, 0.62, 0.56, 0.62, 0.62]
b.take(from_glb(glb, png), lambda lo, hi, c, mat: None if max(abs(c[0]), abs(c[2])) < 0.62 else H[stretch(c)])
b.inside(ring, H, 0.05, 0.17, lap=0.008, ground='dalle')
for k in range(4 * N):  # the wall itself, behind what dresses it
    n = V(*((1, 0, 0), (0, 0, 1), (-1, 0, 0), (0, 0, -1))[k // N]) * 0.012
    b.quad([ring(0)[k] - n, ring(0)[(k + 1) % (4 * N)] - n, ring(H[k])[(k + 1) % (4 * N)] - n, ring(H[k])[k] - n], n, 'pierre')
for k, h in ((0, 0.62), (5, 0.50), (10, 0.56), (15, 0.62)):  # the corners' last stones
    sx, sz = ((1, -1), (1, 1), (-1, 1), (-1, -1))[k // 5]
    r = half(h) + 0.028
    x, z = sorted((sx * r, sx * (r - 0.21))), sorted((sz * r, sz * (r - 0.21)))
    b.loft([[(x[1], y, z[0]), (x[1], y, z[1]), (x[0], y, z[1]), (x[0], y, z[0])] for y in (h - 0.03, h + 0.014)], 'pierre', 'pierre')
b.course(ring, H, 0.17, chance=0.45, most=0.66)
# the gun deck's timbers: posts, plates, joists, a few boards
E, TOP = 0.44, 0.74
for x in (-E, E):
    for z in (-E, 0.0, E):
        b.beam((x, 0.05, z), (x, TOP, z), 0.065, up=(0, 0, 1))
    b.beam((x, TOP + 0.035, -E - 0.08), (x, TOP + 0.035, E + 0.08), 0.07)
for e in (-1, 1):
    b.beam((-E, 0.44, e * E), (-E + 0.26, TOP, e * E), 0.04, up=(0, 0, 1))
    b.beam((E, 0.44, e * E), (E - 0.26, TOP, e * E), 0.04, up=(0, 0, 1))
for z in (-0.44, -0.26, -0.08, 0.10, 0.28, 0.44):
    b.beam((-E - 0.09, TOP + 0.10, z), (E + 0.09, TOP + 0.10, z), 0.05, 0.06)
for i in range(3):
    b.beam((-0.42 + 0.095 * i, TOP + 0.142, -0.46 + 0.02 * (i % 2)), (-0.42 + 0.095 * i, TOP + 0.142, 0.20 + 0.16 * (i % 2)), 0.085, 0.022)
b.stones(0.10, 0.52, 0.05, 3, 0.13)
b.unseen()
# the team's colour: its corner blocks
b.finish(out, int(samples), None, b.team(lambda x, y, z, n: (y > 0.27) & (np.minimum(np.abs(x), np.abs(z)) > 0.57 - 0.195 * y)))
