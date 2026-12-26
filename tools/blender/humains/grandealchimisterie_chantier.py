"""The Grande alchimisterie's building site, three states cut out of the finished one, bare walls: 1 the foundations and a
low frame, milieu the walls half up, 2 the walls up and the dome's frame standing. The scaffolding and the crane are
apart (grandealchimisterie_echafaudage.py).

  blender -b --factory-startup -P tools/blender/humains/grandealchimisterie_chantier.py -- <1|milieu|2> <out, without extension> [samples]
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_script  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
two, half = args[0] == '2', args[0] == 'milieu'
done = from_script('grandealchimisterie.py')
DOME, TANKS = V(*done['DOME']), done['TANKS']
b = Site(24 if half else 20 + two)
wall = lambda y: done['tower'](y, done['up'](y))

# the eight walls, from the right one round by the front; the buttresses stand as high as the wall behind them
H = [9] * 8 if two else [0.97, 0.92, 1.08, 0.96, 1.05, 1.10, 1.12, 1.00] if half else [0.42, 0.42, 0.62, 0.62, 0.74, 0.88, 0.88, 0.62]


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
            whole = two and i in (0, 3) or half and i == 3
            if size[0] < 0.4 and size[2] < 0.4:
                return 9 if whole else None  # its gauge
            return 9 if whole else 0.252 if two or half or i in (1, 2) else None
    if hi[1] < 1.2 and lo[1] > 0.05 and size[0] > 1.5:
        return H[stretch(c)] if two or half or size[1] > 0.01 else None  # the walls
    if abs(lo[1] - 0.1) < 0.01 and hi[1] < 1.2 and size[0] < 0.4:
        return H[stretch(mid)] - 0.02 if two or half or size[1] > 0.01 else None
    if hi[1] > 1.2 and lo[1] > 1.05 and size[1] < 0.3 and size[0] > 1.4:
        return 1.278 if two else None  # the cornice, no slates yet
    if two and size[1] < 0.01 and 1.09 < lo[1] < 1.18 and size[0] < 0.4:
        return 9  # the buttresses' tops
    front = mid[2] > 0.6 and abs(mid[0] + 0.04) < 0.33
    if front and hi[1] < 0.8:
        return 9 if two or half and mat in ('pierre', 'noir') else 0.387 if half else 9 if c[1] < 0.42 and mat in ('pierre', 'noir') else None  # the boiler, its arch
    if two and front and size[1] > 1.5:
        return 1.55  # its chimney, half way up
    if two and abs(mid[0] - 0.37) < 0.1 and hi[1] < 0.2:
        return 9
    return None


b.take(done['b'], height, lambda lo, hi: 'pierre' if abs(lo[1] - 0.1) < 0.01 and hi[1] < 1.2 and hi[0] - lo[0] < 0.4 else None)
if two:  # over the cornice: the joists of the round storey, the dome's gold foot on them, its ribs standing
    ring = lambda y: [V(0, y, -0.15) + V(math.cos(a) * 0.809, 0, math.sin(a) * 0.809 * 1.085) for a in np.arange(24) * math.pi / 12]
    b.inside(ring, [1.278] * 24, 1.16, 0.12)
    for x in np.linspace(-0.54, 0.46, 6):
        r = math.sqrt(0.70 ** 2 - x ** 2) * 1.05
        b.beam((x, 1.26, -0.15 - r), (x, 1.26, -0.15 + r), 0.06, 0.08)
    b.beam((-0.70, 1.19, -0.10), (0.70, 1.19, -0.10), 0.08)
    # the dome's own foot, belt and crown (grandealchimisterie.py), its eight ribs where its glass has them, to its curve
    b.lathe(DOME, [(0.48, 1.30), (0.60, 1.30), (0.60, 1.33), (0.595, 1.415), (0.545, 1.42), (0.545, 1.475), (0.505, 1.485), (0.48, 1.485), (0.48, 1.30)], 18, ['pierre'] * 4 + ['or'] * 3 + ['pierre'])
    b.lathe(DOME, [(0.552, 1.815), (0.575, 1.825), (0.572, 1.856), (0.543, 1.862), (0.532, 1.84), (0.552, 1.815)], 18, 'or')
    b.lathe(DOME, [(0.17, 2.165), (0.172, 2.178), (0.15, 2.208), (0.09, 2.224), (0.09, 2.19), (0.17, 2.165)], 14, 'or')
    prof = [(0.505, 1.48), *done['glass'][1:], *done['high'], (0.15, 2.20)]
    for i in range(8):
        d = V(math.cos(i * math.pi / 4 + math.pi / 8), 0, math.sin(i * math.pi / 4 + math.pi / 8))
        b.bow([DOME + d * r + V(0, y, 0) for r, y in (prof[:6] if i in (0, 7) else prof)], DOME, 0.036, 0.034, 'or')  # two still short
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
    if half:  # the next course begun, round the frame; the first of the round storey's joists waiting on it
        b.course(wall, H, 0.13, [(x, z, 0.05) for x, z in ends])
        for x, e in ((-0.36, 0.03), (-0.14, -0.04), (0.10, 0.02)):
            b.beam((x, 1.258, -0.86 + e), (x, 1.258, 0.52 + e), 0.06, 0.08)
    b.stones(0.30, 0.20, 0.205, 5)
    b.stones(-0.92, 0.77, 0.178, 4, 0.14)

b.finish(args[1], int(args[2]) if len(args) > 2 else 24, None, done['marks'])  # its lines of energy dark until it is done
