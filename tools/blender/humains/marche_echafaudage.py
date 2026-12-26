"""The Marché's scaffolding, piece by piece as it goes up: two storeys, open before its door. What lifts: a small crane with a peg wheel
on its mast. Nodes as
caserne_echafaudage.py.

  blender -b --factory-startup -P tools/blender/humains/marche_echafaudage.py -- <out> <samples> <marche.glb> <marche.png>
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_glb, tree  # noqa: E402

out, samples, glb, png = sys.argv[sys.argv.index('--') + 1:]
solid = tree(from_glb(glb, png))
b = Site(76)
PLAN = [(1.30, -1.36), (1.30, 1.22), (0.62, 1.22), (-0.62, 1.22), (-1.29, 0.78), (-1.29, -1.36)]
b.node('echafaudage')
ends = b.fit([
    dict(plan=PLAN, y=0.74, top=1.18, on='sol', open=(2, 3), ladders={0: 0.62}, braces={0: 0, 4: 0}),
    dict(plan=PLAN, y=1.55, top=1.99, on='poteaux', ground=True, open=(1, 2, 3), wide=0.07, rows=1, ladders={4: 0.45}, braces={5: 0}, sheets=[(5, 0.10, 0.40, 'toile'), (0, 0.04, 0.30, 'bande')]),
], solid, 0.9)
print('chantier : pièces à la fin de chaque niveau', ends)
b.node('treuil')
b.starts.append(len(b.verts))
TIP = V(-0.22, 2.34, 1.42)
b.crane((-1.12, 1.15), 2.52, TIP, 0.46, 0.31)
b.load(TIP, 0.34, 2.16, across=(1, 0, 0), kind='seau')
b.meets(solid)
b.finish(out, int(samples))
