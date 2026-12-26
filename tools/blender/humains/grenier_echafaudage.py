"""The Grenier's scaffolding, piece by piece as it goes up, open before the door, and its small crane with a peg wheel on
the mast. Nodes as caserne_echafaudage.py.

  blender -b --factory-startup -P tools/blender/humains/grenier_echafaudage.py -- <out> <samples> <grenier.glb> <grenier.png>
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V, from_glb, tree  # noqa: E402

out, samples, glb, png = sys.argv[sys.argv.index('--') + 1:]
solid = tree(from_glb(glb, png))
b = Site(52)
PLAN = [(1.0, -1.02), (1.0, 0.0), (1.0, 1.0), (0.36, 1.0), (-1.02, 0.42), (-1.02, -1.02)]
b.node('echafaudage')
ends = b.fit([
    dict(plan=PLAN, y=0.72, top=1.14, on='sol', open=(3,), ladders={0: 0.40}, braces={1: 0, 5: 0}),
    dict(plan=PLAN, y=1.24, top=1.66, on='poteaux', open=(1, 2, 3), ground=True, ladders={4: 0.45}, sheets=[(5, 0.10, 0.45, 'toile')]),
], solid, 0.80)
print('chantier : pièces à la fin de chaque niveau', ends)
b.node('treuil')
b.starts.append(len(b.verts))
TIP = V(-0.12, 1.90, 1.02)
way = b.crane((-0.82, 0.76), 2.08, TIP, 0.40, 0.25)
b.load(TIP, 0.31, 1.72, across=(1, 0, 0), kind='poutres')
b.meets(solid)
b.finish(out, int(samples))
