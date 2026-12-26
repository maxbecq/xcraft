"""The Conseil des Échevins's scaffolding, piece by piece as it goes up: two storeys, open before its door. What lifts: a gantry on the joists of its
nave, its peg wheel, its jib out over the front. Nodes as
caserne_echafaudage.py.

  blender -b --factory-startup -P tools/blender/humains/conseil_echafaudage.py -- <out> <samples> <conseil.glb> <conseil.png>
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_glb, tree  # noqa: E402

out, samples, glb, png = sys.argv[sys.argv.index('--') + 1:]
solid = tree(from_glb(glb, png))
b = Site(82)
PLAN = [(2.10, -2.17), (2.10, 2.17), (0.75, 2.17), (-0.75, 2.17), (-2.10, 2.17), (-2.10, -2.17)]
b.node('echafaudage')
ends = b.fit([
    dict(plan=PLAN, y=0.98, top=1.42, on='sol', open=(2, 3), ladders={0: 0.62}, braces={0: 0, 1: 0, 5: 0}, sheets=[(1, 0.55, 0.95, 'bande')]),
    dict(plan=PLAN, y=1.66, top=2.12, on='poteaux', ground=True, open=(1, 2, 3), wide=0.07, rows=1, ladders={4: 0.45}, braces={5: 0, 4: 0}, sheets=[(5, 0.10, 0.36, 'toile')]),
], solid, 1.1)
print('chantier : pièces à la fin de chaque niveau', ends)
b.node('treuil')
b.starts.append(len(b.verts))
AXLE = V(-0.62, 2.53, 0.70)  # its axis along x: the wheel's face to the right
P = b.gantry(AXLE, (-1, 0, 0), 1.792, (-0.21, 0.24), 0.34, (-1.66, 0.36))
b.rope(AXLE + V(-0.145, -0.052, 0.02), P + V(0, 0.034, 0))
b.pegwheel(AXLE, (-1, 0, 0), R=0.42, drum=(0.09, 0.20), end=0.28, n=14)
b.load(P, 0.34, 2.60, across=(1, 0, 0))
b.meets(solid)
b.finish(out, int(samples))
