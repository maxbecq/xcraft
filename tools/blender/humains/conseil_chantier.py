"""The Conseil des Échevins's building site, one state cut out of the finished one (its .glb unpacked by fini.mjs, its picture), bare
walls: its walls half up, its gallery's columns without their arches, its windows still blind, the timber of its nave. Its scaffolding and its engine are apart (conseil_echafaudage.py).

  blender -b --factory-startup -P tools/blender/humains/conseil_chantier.py -- 1 <out> [samples] <conseil.glb> <conseil.png>
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_glb, quench, tree  # noqa: E402

_, out, samples, glb, png = sys.argv[sys.argv.index('--') + 1:]
full = from_glb(glb, png)
solid = tree(full)
b = Site(70)
F = 2.02  # half its width; its gallery runs along the right, its porch across the front right corner
OUT = [(1.36, -F), (1.36, 1.14), (0.86, 1.64), (0.86, F), (-F, F), (-F, -F)]  # its walls, from the right one's back round by the front
LOW = [1.16, 1.10, 1.02, 0.94, 0.86, 0.96, 1.04, 1.04, 1.04, 0.84, 0.78, 0.78, 0.90, 0.90, 0.98, 0.98, 1.06, 1.10, 1.16, 1.16, 1.24, 1.24, 1.30, 1.30, 1.24, 1.24, 1.20, 1.20]
COLUMN = 0.64  # the gallery's columns, no arch on them yet
edges, H = [], []
for (x, z), (u, v) in zip(OUT, OUT[1:] + OUT[:1]):
    m = max(1, round(np.hypot(u - x, v - z) / 0.5))
    edges += [(V(x + (u - x) * i / m, 0, z + (v - z) * i / m), V(x + (u - x) * (i + 1) / m, 0, z + (v - z) * (i + 1) / m)) for i in range(m)]
H = [LOW[min(i * len(LOW) // len(edges), len(LOW) - 1)] for i in range(len(edges))]
ring = lambda y: [p + V(0, y, 0) for p, _ in edges]


def stretch(c):
    """The stretch of wall nearest to a place."""
    at = V(c[0], 0, c[2])
    return int(np.argmin([np.linalg.norm(at - p - (q - p) * np.clip((at - p) @ (q - p) / ((q - p) @ (q - p)), 0, 1)) for p, q in edges]))


def height(lo, hi, c, mat):
    if 1.30 < c[0] < 1.40 and c[2] < 0.84:
        return None  # its gallery's dark back: a wall of stone there, as long as it stands open
    if c[0] > 1.5 and c[2] < 0.80:
        return COLUMN
    return H[stretch(c)]


P = np.array(full.verts)
steps = [f for f in full.faces if P[f[0]][:, 1].max() < 0.35 and P[f[0]][:, [0, 2]].sum(1).min() > 2.4]
quench(full, True)
full.faces = [f for f in full.faces if f not in steps] + steps  # its steps are no floor to drop
b.take(full, height)
b.inside(ring, H, 0.10, 0.16, ground='dalle')
b.backing(ring, H, 0.06, [i for i, (p, q) in enumerate(edges) if p[0] > 0.8 and p[2] > 1.1 and q[2] > p[2] and q[0] < p[0]])  # but for its door
b.crown(solid, ring, H, 0.3)
b.course(ring, H, 0.16, chance=0.4, most=1.36, tall=(0.075, 0.11))
for z in (0.72, 0.0, -0.74, -1.12, -1.88):  # the columns' tops
    b.quad([V(1.92 + 0.10 * np.cos(t), COLUMN, z + 0.10 * np.sin(t)) for t in np.arange(8) * np.pi / 4], (0, 1, 0), 'pierre')
# the nave's timber: posts round it, their plates, the floor under its glass dome to come
E, TOP = 1.05, 1.62
for x in (-E, 0.0, E):
    for z in (-E, 0.0, E):
        if x or z:
            b.beam((x, 0.10, z), (x, TOP, z), 0.085, up=(0, 0, 1))
for s in (-E, E):
    b.beam((s, TOP + 0.045, -E - 0.14), (s, TOP + 0.045, E + 0.14), 0.09)
    b.beam((-E - 0.14, TOP + 0.13, s), (E + 0.14, TOP + 0.13, s), 0.085)
    for t in (-1, 1):
        b.beam((s, TOP - 0.40, t * E), (s, TOP, t * (E - 0.40)), 0.05, up=(1, 0, 0))
        b.beam((t * E, TOP - 0.40, s), (t * (E - 0.40), TOP + 0.08, s), 0.05, up=(0, 0, 1))
b.beam((0, TOP + 0.045, -E - 0.14), (0, TOP + 0.045, E + 0.14), 0.09)
for i in range(10):  # the joists of the floor under the dome, the engine on them
    z = -0.88 + 0.21 * i
    b.beam((-E - 0.12, TOP + 0.13, z), (E + 0.12, TOP + 0.13, z), 0.06, 0.08)
for i in range(4):
    b.beam((0.30 + 0.14 * i, TOP + 0.182, -0.95 + 0.06 * (i % 2)), (0.30 + 0.14 * i, TOP + 0.182, 0.35 + 0.18 * (i % 3)), 0.125, 0.024)
b.stones(0.55, 0.55, 0.10, 5, 0.17)
b.unseen()
# the team's colour: the bands where its tube will run, along its front and up its gallery's corner
def team(x, y, z, n):
    return (np.abs(n[:, 1]) < 0.6) & ((z > F - 0.03) & (x < 0.9) & (y > 0.19) & (y < 0.30) | (x > 1.78) & (z < 0.9) & (y > 0.30) & (y < 0.42))


def tone(P, N, mat):  # its floor and its inner faces alone, nearer the finished one's shade
    k = np.isin(mat, ('pierre', 'dalle')) & (np.maximum(np.maximum(P[:, 0] + 0.66, np.abs(P[:, 2])), -P[:, 0]) < F - 0.05)
    cool = np.where(np.isin(mat, ('pierre', 'dalle'))[:, None], np.array([1.05, 1.0, 0.97]), 1.0)  # its new stone as warm as the finished one's
    return cool * np.where(k[:, None], 0.80, 1.0)


b.finish(out, int(samples), None, b.team(team), tone)
