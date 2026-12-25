"""The Grande alchimisterie's building site, two states cut out of the finished one, their scaffolding from chantier.py.

  blender -b --factory-startup -P tools/blender/humains/grandealchimisterie_chantier.py -- <1|2> <out, without extension> [samples]
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_script  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
two = args[0] == '2'
done = from_script('grandealchimisterie.py')
DOME, TANKS = V(*done['DOME']), done['TANKS']
b = Site(20 + two)
wall = lambda y: done['tower'](y, done['up'](y))

# the eight walls, from the right one round by the front; the buttresses stand as high as the wall behind them
H = [9] * 8 if two else [0.42, 0.42, 0.62, 0.62, 0.74, 0.88, 0.88, 0.62]


def stretch(c):
    p = wall(min(c[1], 1.1))
    gap = []
    for q, r in zip(p, p[1:] + p[:1]):
        d = (r - q) * (1, 0, 1)
        u = np.clip(((c - q) @ d) / (d @ d), 0, 1)
        gap.append(np.hypot(*(c - q - d * u)[[0, 2]]))
    return int(np.argmin(gap))


def height(lo, hi, c, mat):
    mid, size = (lo + hi) / 2, hi - lo
    if hi[1] < 0.18:
        return 9  # the terrace, the step, the tanks' blocks
    for i, (x, z, r) in enumerate(TANKS):
        if max(abs(mid[0] - x), abs(mid[2] - z)) < 0.12 and size[0] < 0.7 and size[1] > 0.4 and lo[1] < 0.3:
            whole = two and i in (0, 3)
            if size[0] < 0.4 and size[2] < 0.4:
                return 9 if whole else None  # its gauge
            return 9 if whole else 0.252 if two or i in (1, 2) else None
    if hi[1] < 1.2 and lo[1] > 0.05 and size[0] > 1.5:
        return H[stretch(c)] if two or size[1] > 0.01 else None  # the walls
    if abs(lo[1] - 0.1) < 0.01 and hi[1] < 1.2 and size[0] < 0.4:
        return H[stretch(c)] - 0.02 if two or size[1] > 0.01 else None
    if hi[1] > 1.2 and lo[1] > 1.05 and size[1] < 0.3 and size[0] > 1.4:
        return 1.278 if two else None  # the cornice, no slates yet
    front = mid[2] > 0.6 and abs(mid[0] + 0.04) < 0.33
    if front and hi[1] < 0.8:
        return 9 if two or c[1] < 0.42 and mat in ('pierre', 'noir') else None  # the boiler, its arch
    if two and front and size[1] > 1.5:
        return 1.55  # its chimney, half way up
    if two and abs(mid[0] - 0.37) < 0.1 and hi[1] < 0.2:
        return 9
    return None


b.take(done['b'], height)
if two:  # over the cornice: the joists of the round storey, the dome's gold foot on them, its ribs standing
    ring = lambda y: [V(0, y, -0.15) + V(math.cos(a) * 0.79, 0, math.sin(a) * 0.79 * 1.085) for a in np.arange(16) * math.pi / 8]
    b.inside(ring, [1.278] * 16, 1.16, 0.10)
    for x in np.linspace(-0.54, 0.46, 6):
        r = math.sqrt(0.70 ** 2 - x ** 2) * 1.05
        b.beam((x, 1.26, -0.15 - r), (x, 1.26, -0.15 + r), 0.06, 0.08)
    b.beam((-0.70, 1.19, -0.10), (0.70, 1.19, -0.10), 0.08)
    b.lathe(DOME, [(0.485, 1.30), (0.56, 1.30), (0.56, 1.38), (0.545, 1.39), (0.545, 1.45), (0.505, 1.46), (0.485, 1.46), (0.485, 1.30)], 18, ['pierre', 'pierre', 'or', 'or', 'or', 'or', 'pierre'])
    prof = [(0.51, 1.45), (0.552, 1.72), (0.543, 1.86), (0.42, 2.06), (0.17, 2.175)]
    for i in range(8):
        d = V(math.cos(i * math.pi / 4 + math.pi / 8), 0, math.sin(i * math.pi / 4 + math.pi / 8))
        if i in (0, 7):
            prof_i = prof[:3]  # the last two still short
        else:
            prof_i = prof
        for (r, y), (s, w) in zip(prof_i, prof_i[1:]):
            b.beam(DOME + d * r + V(0, y, 0), DOME + d * s + V(0, w, 0), 0.034, 0.03, 'or', up=d + V(0, 0.01, 0))
    b.lathe(DOME, [(0.20, 2.150), (0.20, 2.195), (0.13, 2.205), (0.13, 2.150), (0.20, 2.150)], 12, 'or')
    b.lathe(DOME, [(0.565, 1.825), (0.582, 1.827), (0.582, 1.857), (0.565, 1.86), (0.545, 1.845), (0.565, 1.825)], 18, 'or')
    for i in range(4):
        b.beam((-0.52 + 0.02 * i, 1.312, 0.16 + 0.10 * i), (-0.04 + 0.10 * (i % 2), 1.312, 0.16 + 0.10 * i), 0.09, 0.022)
else:
    b.inside(wall, H, 0.115, 0.13, ground='dalle')
    for x in np.linspace(-0.55, 0.55, 5):  # the floor's joists, what will carry the round storey
        b.beam((x, 0.17, -0.88), (x, 0.17, 0.56), 0.055, 0.07)
    for i in range(5):
        b.beam((-0.58 + 0.02 * i, 0.217, -0.62 + 0.1 * i), (0.10 + 0.14 * (i % 2), 0.217, -0.62 + 0.1 * i), 0.09, 0.022)
    ends = [(0.58, 0.44), (0.58, -0.74), (-0.58, -0.74), (-0.58, 0.44)]
    for x, z in ends + [(0.0, 0.52), (0.0, -0.84)]:
        b.beam((x, 0.13, z), (x, 1.24, z), 0.06, up=(0, 0, 1))
    for z in (0.44, -0.74):
        b.beam((-0.66, 1.18, z), (0.66, 1.18, z), 0.07)
    for x in (0.58, -0.58):
        b.beam((x, 1.24, -0.84), (x, 1.24, 0.54), 0.07)
    b.beam((-0.62, 1.225, -0.15), (0.62, 1.225, -0.15), 0.06)
    for x, z, q in ((0.58, 0.44, -0.30), (0.58, -0.74, 0.30), (-0.58, 0.44, -0.30)):
        b.beam((x, 0.88, z), (x, 1.20, z + q), 0.04, up=(1, 0, 0))
    b.stones(0.30, 0.20, 0.205, 5)
    b.stones(-0.92, 0.77, 0.178, 4, 0.14)

b.scaffold(1.42, (-1.20, 1.24), (0.92, 1.56) if two else (0.92,), 2.06 if two else 1.36,
           gates=((1, 0.36, 0.64),), braces=((0, -1), (1, 0), (3, 0)), reach=((0.60, 0.50, 0.60, 0.22), (0.34,) * 4), ladders=((0, 0.50, 0),) + (((1, 0.80, 1),) if two else ()),
           sheets=((1, 0.76, 0.985, 'bande'), (0, 0.03, 0.30, 'toile')) if not two else ((0, 0.03, 0.32, 'bande'), (1, 0.76, 0.985, 'toile')))
if two:
    b.hoist((0.70, -0.98), 1.10, 2.62, (-0.02, 2.80, 0.10), load=0.36)
b.finish(args[1], int(args[2]) if len(args) > 2 else 24, None, done['marks'])  # its lines of energy dark until it is done
