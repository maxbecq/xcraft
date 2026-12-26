"""The Alchimisterie turning into the Grande alchimisterie: the four tanks half built round the standing building, which is
not in this file (the game draws it, untouched, and its big scaffolding: grandealchimisterie_echafaudage.py). Bare hoops
and ribs, no liquor nor line of energy yet, a small staging at each tank only. The tanks stand a little further out than
the finished ones: the building they start from is wider at its foot.

  blender -b --factory-startup -P tools/blender/humains/grandealchimisterie_cuves.py -- <out> <samples> <alchimisterie.glb> <alchimisterie.png>
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_glb, tree  # noqa: E402
from kit import step  # noqa: E402

out, samples, glb, png = sys.argv[sys.argv.index('--') + 1:]
solid = tree(from_glb(glb, png))
b = Site(91)
R = 0.235
# the finished tank's own curve (grandealchimisterie.py): (share of its radius, height)
CURVE = [(1.07, 0.25), (1.03, 0.335), (1.0, 0.42), (0.98, 0.545), (0.82, 0.625), (0.44, 0.68), (0.27, 0.735)]
at = lambda x, z, a, k, y: V(x + math.cos(a) * R * k, y, z + math.sin(a) * R * k)


def tank(x, z, ribs, glass=0, belt=True, neck=False, block=((0, 0), (0.115, 0), (0.12, 0.04), (0.175, 0.045))):
    """ribs: how many points of its curve each of its six ribs reaches; glass: likewise, its panes set from the foot up."""
    e = R + 0.055
    b.block(max(x - e, -1.33), min(x + e, 1.33), z - e, z + e, block, cut=0.09)
    b.lathe((x, 0, z), [(1.12 * R, 0.17), (1.12 * R, 0.205), (1.07 * R, 0.25), (0.95 * R, 0.25), (0.93 * R, 0.19), (0, 0.19)], 12, ['pierre', 'or', 'or', 'or', 'pierre'])
    for i, n in enumerate(ribs):
        a = (i + 0.5) * math.pi / 3
        if n > 1:
            b.bow([at(x, z, a, k, y) for k, y in CURVE[:n]], V(x, 0.42, z), 0.034, 0.026, 'or')
    if glass:
        wall = CURVE[:glass]
        b.lathe((x, 0, z), [(k * R * 0.985, y) for k, y in wall] + [(k * R * 0.985 - 0.022, y) for k, y in wall[::-1]], 12, 'verre')
    if belt:
        b.lathe((x, 0, z), [(1.0 * R, 0.402), (1.10 * R, 0.402), (1.10 * R, 0.438), (1.0 * R, 0.438), (1.0 * R, 0.402)], 12, 'or')
    if neck:
        b.lathe((x, 0, z), [(0.46 * R, 0.675), (0.27 * R, 0.735), (0.27 * R, 0.775), (0.18 * R, 0.775), (0.18 * R, 0.70), (0.46 * R, 0.675)], 10, 'or')


def staging(x, z, side, y=0.56, pipes=0):
    """Behind the tank for the game's camera, so that it hides none of it: a walkway of two boards from the building's
    wall out to two poles, its rail, its brace, its ladder at the end."""
    far, back, front = x + side * 0.115, z - 0.475, z - 0.335
    for q, top in ((back, 0.82), (front, 0.60)):
        b.lathe((far, 0, q), [(0.026, 0.0), (0.021, top), (0.0, top + 0.003)], 5, 'bois', turn=0.4)
        hit = solid.ray_cast(V(far, y - 0.04, q), V(-side, 0, 0))
        wall = far - side * (hit[3] - 0.012 if hit[0] is not None and hit[3] < 0.6 else 0.36)
        b.beam((far + side * 0.035, y - 0.032, q), (wall, y - 0.032, q), 0.03, 0.04)
        q += 0.035 if q == back else -0.035
        b.beam((far + side * 0.03, y, q), (wall, y, q), 0.068, 0.022)
    b.beam((far + side * 0.03, y + 0.19, back), (wall, y + 0.19, back), 0.026, 0.034)
    b.beam((far, 0.08, back), (wall + side * 0.02, y - 0.06, back), 0.026, 0.034, up=(0, 0, 1))
    b.ladder((far + side * 0.085, 0, (back + front) / 2), (far + side * 0.045, y + 0.12, (back + front) / 2))
    for i in range(pipes):  # lengths of pipe waiting on it
        q = (back + front) / 2 - 0.03 + 0.062 * i
        b.pipe([(far + side * (0.005 - 0.02 * i), y + 0.036, q), (wall + side * (0.03 + 0.02 * i), y + 0.036, q)], 0.022, 'cuivre')


# the front right one, the furthest on: its panes up to the belt, its neck on, its pipe begun
A = (1.115, 0.42)
tank(*A, [7] * 6, glass=3, neck=True)
b.pipe([(A[0], 0.77, A[1]), (A[0], 0.93, A[1])], 0.037, 'cuivre')
staging(*A, 1, pipes=2)
# the back right one: its ribs up, no glass
B = (1.115, -0.58)
tank(*B, [7] * 6)
staging(*B, 1)
# the front left one, before the crane's wheel: its ribs half up
C = (-1.10, 0.86)
tank(*C, [5] * 6, glass=2)
staging(*C, -1)
# the back left one: its foot and its ribs begun
D = (-1.115, -0.62)
tank(*D, [3] * 6, belt=False)


def marks(P, N):
    """Where the lines of energy will run down the blocks (grandealchimisterie.py): grooves, still dark."""
    x, y, z = P.T
    dark = np.zeros(len(P))
    for cx, cz in (A, B, C, D):
        near = (y < 0.185) & (np.abs(x - cx) < R + 0.08) & (np.abs(z - cz) < R + 0.08)
        side = np.where(np.abs(N[:, 0]) > np.abs(N[:, 2]), z - cz, x - cx)
        dark = np.maximum(dark, near * step(np.abs(side - 0.13 - 0.03 * (y > 0.11)), 0.016, 0.008))
    return [(('pierre',), dark * 0.75, np.array((24, 30, 34)) / 255)]


b.finish(out, int(samples), None, marks)
