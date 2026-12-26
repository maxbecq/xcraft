"""The Alchimisterie's scaffolding, piece by piece as it goes up: round its drum, two storeys, open before its door. What lifts: a gantry on the joists of
the drum, its peg wheel, its jib out over the front. Nodes as
caserne_echafaudage.py.

  blender -b --factory-startup -P tools/blender/humains/alchimisterie_echafaudage.py -- <out> <samples> <alchimisterie.glb> <alchimisterie.png>
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_glb, tree  # noqa: E402

out, samples, glb, png = sys.argv[sys.argv.index('--') + 1:]
solid = tree(from_glb(glb, png))
b = Site(78)
PLAN = [(1.40, -0.70), (1.40, 0.66), (0.70, 1.38), (-0.70, 1.38), (-1.40, 0.66), (-1.40, -0.70), (-0.70, -1.50), (0.70, -1.50)]
b.node('echafaudage')
ends = b.fit([
    dict(plan=PLAN, y=0.86, top=1.30, on='sol', open=(2,), wide=0.14, ladders={0: 0.55}, braces={1: 0, 5: 0}, sheets=[(1, 0.52, 0.96, 'bande')]),
    dict(plan=PLAN, y=1.48, top=1.92, on='poteaux', ground=True, open=(0, 1, 2), wide=0.14, ladders={3: 0.45}, braces={4: 0}, sheets=[(5, 0.10, 0.60, 'toile')]),
], solid, 0.9)
print('chantier : pièces à la fin de chaque niveau', ends)
b.node('treuil')
b.starts.append(len(b.verts))
AXLE = V(0.12, 2.00, 0.10)  # its axis along x: the wheel's face to the right
P = b.gantry(AXLE, (-1, 0, 0), 1.372, (-0.17, 0.20), 0.27, (-1.44, 0.34))
b.rope(AXLE + V(-0.115, -0.052, 0.02), P + V(0, 0.034, 0))
b.pegwheel(AXLE, (-1, 0, 0), R=0.31, drum=(0.075, 0.155), end=0.235, n=12)
b.load(P, 0.34, 2.02, across=(1, 0, 0))
b.meets(solid)
b.finish(out, int(samples))
