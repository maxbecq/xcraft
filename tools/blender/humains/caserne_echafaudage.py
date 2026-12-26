"""The Caserne's scaffolding, sorted piece by piece as it goes up, and its treadwheel (the user, 26/12: « il faudrait au
contraire qu'elles montent et que l'échafaudage se construise petit à petit. Autre idée pour animer le chantier: une roue
de montage qui tourne »). One file for both states of caserne_chantier.py. Nodes: `echafaudage` (its vertices carry
`_piece`), `treuil` (the trestle and the jib, still), `roue` (turns about its own x), `charge` (at its low point, its
origin where the rope holds it), `corde` (one tile long, from the pulley down), `charge_haut` (the high point, empty).

  blender -b --factory-startup -P tools/blender/humains/caserne_echafaudage.py -- <out, without extension> [samples]
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from chantier import Site, V  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
b = Site(12)

b.node('echafaudage')
ends = b.scaffold(1.42, 1.34, (0.92, 1.56), 2.06, gates=((1, 0.27, 0.73),), ladders=((0, 0.52, 0), (0, 0.80, 1)),
                  sheets=((1, 0.76, 0.985, 'bande', 0), (0, 0.03, 0.30, 'toile', 0), (0, 0.03, 0.30, 'bande', 1), (1, 0.76, 0.985, 'toile', 1)))
print('chantier : pièces à la fin de chaque niveau', ends)

# the trestle: two frames on the building's own floor, between its joists, the jib over the gate
AXLE = V(-0.54, 2.21, 0.35)
LEFT, RIGHT = -0.725, -0.14
TIP = V(RIGHT, 2.44, 1.52)
b.node('treuil')
b.starts.append(len(b.verts))
for x in (LEFT, RIGHT):
    for e in (-1, 1):
        b.beam((x, 0.82, AXLE[2] + e * 0.34), (x, AXLE[1] + 0.05, AXLE[2] + e * 0.02), 0.055, up=(1, 0, 0))
    b.beam((x, 1.30, AXLE[2] - 0.27), (x, 1.30, AXLE[2] + 0.27), 0.04, 0.05)
    b.beam((x - 0.032, AXLE[1] - 0.005, AXLE[2]), (x + 0.032, AXLE[1] - 0.005, AXLE[2]), 0.12, 0.12, 'fer')
b.beam((LEFT - 0.05, 1.25, AXLE[2] - 0.255), (RIGHT + 0.05, 1.25, AXLE[2] - 0.255), 0.045)
back = V(RIGHT, 2.235, 0.02)
b.beam(back, TIP + V(0, 0, 0.04), 0.06, 0.075)
b.beam((RIGHT, 1.62, AXLE[2] + 0.16), (RIGHT, 2.345, 1.04), 0.045, up=(1, 0, 0))
b.lathe((TIP[0], 0, TIP[2]), [(0.03, TIP[1] - 0.075), (0.03, TIP[1] - 0.03)], 6, 'fer')
P = TIP - V(0, 0.095, 0)  # the pulley, its wheel across the rope
for x0, x1, r in ((-0.022, -0.012, 0.042), (-0.012, 0.012, 0.032), (0.012, 0.022, 0.042)):
    a = np.arange(10) * math.pi / 5
    ring = np.c_[np.zeros(10), np.sin(a), np.cos(a)]
    b.grid([P + V(x, 0, 0) + ring * q for x, q in ((x0, 0), (x0, r), (x1, r), (x1, 0))], 'fer', True)
b.beam(AXLE + V(0.26, 0.075, 0.0), P + V(0, 0.034, -0.01), 0.013, mat='toile', ends=False)  # the rope, from the drum to the pulley

# the wheel: two felloes, the treads between them, its spokes, the axle and the drum
b.node('roue', AXLE)
R, HALF, N = 0.40, 0.095, 16
turn = np.arange(N) * 2 * math.pi / N
out = np.c_[np.zeros(N), np.sin(turn), np.cos(turn)]
for x in (-HALF, HALF):
    c = AXLE + V(x, 0, 0)
    b.grid([c + V(dx, 0, 0) + out * r for dx, r in ((-0.016, R - 0.045), (-0.016, R), (0.016, R), (0.016, R - 0.045), (-0.016, R - 0.045))], 'bois', True)
    for k in range(4):
        d = V(0, math.cos(k * math.pi / 4 + 0.2), math.sin(k * math.pi / 4 + 0.2))
        b.beam(c - d * (R - 0.03) + V(0.004 * k - 0.006, 0, 0), c + d * (R - 0.03) + V(0.004 * k - 0.006, 0, 0), 0.030, 0.022, up=(1, 0, 0), ends=False)
for k in range(N):
    a = (k + 0.5) * 2 * math.pi / N
    d = V(0, math.cos(a), math.sin(a))
    b.beam(AXLE - V(HALF - 0.014, 0, 0) + d * (R - 0.028), AXLE + V(HALF - 0.014, 0, 0) + d * (R - 0.028), 0.085, 0.014, up=d, ends=False)


def along(x0, prof, mats, sides=10):
    a = np.arange(sides) * 2 * math.pi / sides
    ring = np.c_[np.zeros(sides), np.sin(a), np.cos(a)]
    b.grid([AXLE + V(x0 + x, 0, 0) + ring * r for x, r in prof], mats, True)


along(0, [(-0.235, 0), (-0.235, 0.028), (-0.12, 0.028), (-0.12, 0.05), (0.12, 0.05), (0.12, 0.028), (0.15, 0.028), (0.15, 0.085), (0.165, 0.085), (0.165, 0.055), (0.345, 0.055), (0.345, 0.085), (0.36, 0.085), (0.36, 0.028), (0.445, 0.028), (0.445, 0)],
      ['fer', 'fer', 'fer', 'fer', 'fer', 'fer', 'bois', 'bois', 'bois', 'toile', 'bois', 'bois', 'bois', 'fer', 'fer'])

# the load: a cut stone in its rope sling, on the ground
LOW = 0.31
b.node('charge', (P[0], LOW, P[2]))
s = V(0.105, 0.075, 0.062)
c = V(P[0], 0.085, P[2])
b.loft([[c + V(sx * s[0], y, sz * s[2]) for sx, sz in ((1, -1), (1, 1), (-1, 1), (-1, -1))] for y in (-s[1], s[1])], 'pierre', 'pierre')
b.quad([c + V(sx * s[0], -s[1], sz * s[2]) for sx, sz in ((1, -1), (1, 1), (-1, 1), (-1, -1))], (0, -1, 0), 'pierre')
for e in (1, -1):
    x = e * 0.055
    b.beam(c + V(x, s[1] + 0.004, -s[2]), c + V(x, s[1] + 0.004, s[2]), 0.016, 0.008, 'toile', ends=False)
    for z in (1, -1):
        b.beam(c + V(x, -s[1], z * (s[2] + 0.004)), c + V(x, s[1] + 0.008, z * (s[2] + 0.004)), 0.016, 0.008, 'toile', up=(0, 0, 1), ends=False)
        b.beam(c + V(x, s[1], z * s[2]), V(P[0], LOW, P[2]), 0.011, mat='toile', up=(0, 0, 1), ends=False)

b.node('corde', P)
b.beam(P, P - V(0, 1, 0), 0.013, mat='toile', up=(0, 0, 1), ends=False)
b.node('charge_haut', (P[0], 2.17, P[2]))
b.finish(args[0], int(args[1]) if len(args) > 1 else 24)
