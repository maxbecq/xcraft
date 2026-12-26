"""The Forge's scaffolding, piece by piece as it goes up: one storey round its stone foot, a second on the back and the right,
the last a cage of its own round the chimney, on the roof. What lifts: a gantry standing on the floor inside, up through
the roof, its wheel turned by the pegs on its rim, its jib out over the right side. Nodes as caserne_echafaudage.py.

  blender -b --factory-startup -P tools/blender/humains/forge_echafaudage.py -- <out> <samples> <forge.glb>
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_glb, tree  # noqa: E402

out, samples, glb, png = sys.argv[sys.argv.index('--') + 1:]
solid = tree(from_glb(glb, png))
b = Site(32)

FOOT = [(1.415, -1.15), (1.415, 0.82), (0.82, 1.17), (0.50, 1.17), (-0.20, 1.17), (-1.0, 1.17), (-1.42, 0.98), (-1.42, 0.10), (-1.06, -0.24), (-1.06, -1.15)]
CHIMNEY = (0.4705, -0.49)
CAGE = [(CHIMNEY[0] + 0.40, CHIMNEY[1] - 0.44), (CHIMNEY[0] + 0.40, CHIMNEY[1] + 0.44), (CHIMNEY[0] - 0.40, CHIMNEY[1] + 0.44), (CHIMNEY[0] - 0.40, CHIMNEY[1] - 0.44)]
b.node('echafaudage')
ends = b.fit([
    dict(plan=FOOT, y=0.92, top=1.37, on='sol', wide=0.11, open=(3,), ladders={4: 0.60}, braces={0: 0, 9: 0}, sheets=[(1, 0.12, 0.88, 'bande')]),
    dict(plan=FOOT, y=1.52, top=1.98, on='poteaux', open=(1, 2, 3, 4, 5, 6, 7, 8), ladders={9: 0.50}, braces={9: 0}, sheets=[(9, 0.62, 0.96, 'toile')]),
    dict(plan=CAGE, y=2.08, top=2.50, on='ouvrage', wide=0.05, rows=1),
], solid)
print('chantier : pièces à la fin de chaque niveau', ends)

AXLE = V(-0.25, 2.06, 0.0)  # its axis along z: the wheel's face to the front
b.node('treuil')
b.starts.append(len(b.verts))
P = b.gantry(AXLE, (0, 0, 1), 0.12, (-0.21, 0.24), 0.32, (-1.787, 0.34))
b.rope(AXLE + V(0.02, -0.052, 0.145), P + V(0, 0.034, 0.0))
b.pegwheel(AXLE, (0, 0, 1), R=0.36, drum=(0.10, 0.19), end=0.275)
b.load(P, 0.31, 2.08, across=(0, 0, 1))
b.meets(solid)
b.finish(out, int(samples))
