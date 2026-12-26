"""The Grande alchimisterie's scaffolding, piece by piece as it goes up: one storey round its terrace and tanks, its corners cut as
theirs; a second only at the back and on the left; the last half a ring behind the dome, on the cornice, the dome's frame
free in front. Its crane stands on the ground at the front left: a treadwheel, a mast, a jib. Nodes as caserne_echafaudage.py.

  blender -b --factory-startup -P tools/blender/humains/grandealchimisterie_echafaudage.py -- <out, without extension> [samples]
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_script, tree  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
done = from_script('grandealchimisterie.py')
solid = tree(done['b'])
DOME = V(*done['DOME'])
b = Site(22)

ROUND = [(1.38, -0.86), (1.38, 0.85), (0.55, 1.19), (0.28, 1.19), (-0.42, 1.19), (-1.22, 1.19), (-1.38, 1.03), (-1.38, -0.86), (-1.08, -1.19), (1.08, -1.19)]
turn = [math.pi / 8 + i * math.pi / 4 for i in range(8)]
RING = [(DOME[0] + 0.705 * math.cos(a), DOME[2] + 0.705 * math.sin(a)) for a in turn]
b.node('echafaudage')
ends = b.fit([
    dict(plan=ROUND, y=0.92, top=1.37, on='sol', open=(3,), ladders={0: 0.42}, braces={0: 0, 1: 0, 8: 0}, sheets=[(0, 0.70, 0.98, 'bande')]),
    dict(plan=ROUND, y=1.56, top=2.04, on='poteaux', ground=True, open=(0, 1, 2, 3, 4, 5), ladders={8: 0.45}, braces={6: 0, 8: 0}, sheets=[(6, 0.62, 0.97, 'toile'), (8, 0.04, 0.30, 'bande')]),
    dict(plan=RING, y=1.80, top=2.16, on='ouvrage', open=(0, 1, 5, 7), wide=0.05, rows=1),
], solid)
print('chantier : pièces à la fin de chaque niveau', ends)

# the crane, before the front left tank, the last to be made: its wheel's face to the front, its mast at the corner
MAST, HEAD = V(-1.50, 0, 1.43), 2.66
AXLE = V(-0.95, 0.53, 1.43)
TIP = V(-0.32, 2.56, 1.45)
b.node('treuil')
b.starts.append(len(b.verts))
b.beam(MAST, MAST + V(0, HEAD, 0), 0.075, up=(0, 0, 1))
b.beam(MAST + V(-0.05, 0.03, 0), MAST + V(1.0, 0.03, 0), 0.07, 0.06)
b.beam(MAST + V(0, 0.032, -0.42), MAST + V(0, 0.032, 0.14), 0.07, 0.058)
b.beam(MAST + V(0, 0.05, -0.38), MAST + V(0, 0.66, -0.03), 0.045, up=(1, 0, 0))
way = (TIP - MAST) * (1, 0, 1)
far = np.linalg.norm(way)
way = way / far
arm = lambda s: MAST + way * s + V(0, HEAD - 0.10 + (TIP[1] + 0.095 - HEAD + 0.10) * s / far, 0)
b.beam(arm(-0.08), arm(far + 0.05), 0.06, 0.075)
b.beam(MAST + way * 0.03 + V(0, 1.90, 0), arm(0.55), 0.045)
for z in (AXLE[2] - 0.145, AXLE[2] + 0.145):  # what the wheel turns in
    for e in (-1, 1):
        b.beam((AXLE[0] + e * 0.34, 0.016, z), (AXLE[0] + e * 0.02, AXLE[1] + 0.05, z), 0.04, 0.05, up=(1, 0, 0))
    b.beam((AXLE[0], AXLE[1] - 0.005, z - 0.021), (AXLE[0], AXLE[1] - 0.005, z + 0.021), 0.11, 0.11, 'fer')
across = np.cross(way, V(0, 1, 0))
_, W = b.frame(TIP, across, (0, 1, 0))
b.pulley(W)
b.beam(TIP + V(0, 0.015, 0), TIP + V(0, 0.07, 0), 0.06, 0.03, 'fer', up=way)
top = MAST + V(0, HEAD - 0.19, 0) + way * 0.075
_, W = b.frame(top, across, (0, 1, 0))
b.pulley(W)
b.rope(V(AXLE[0] - 0.05, AXLE[1] + 0.02, AXLE[2] - 0.105), top + V(0.02, -0.02, 0.0))
b.rope(top + V(0, 0.034, 0), TIP + V(0, 0.034, 0))
b.treadwheel(AXLE, (0, 0, -1), R=0.46, half=0.075, drum=(0.09, 0.12), end=0.165)
b.load(TIP, 0.31, 2.38, across=across)
b.meets(solid)
b.finish(args[0], int(args[1]) if len(args) > 1 else 24)
