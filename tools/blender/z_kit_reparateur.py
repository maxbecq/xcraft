"""The Z socle's Kit Réparateur (backlog 358), built by hand after its chosen 2D (the user 20/12 on kits-358-v2.jpg,
« Cette version, en retirant le bras sur le canon, pour le kit de réparation. »:
xcraft-revues/z/concepts-1912/kit-reparateur-4bras-1.png): the 2D's welding arms less the pincer at the cannon's root,
three jointed arms of dark gunmetal with cyan strips and rusty round joints ringed cyan:
- a small arm on top, before the exhausts, curled down onto a rusty pad;
- a long arm from the top's right rear edge, over and down the flank to a welding torch;
- a short arm out of the flank's middle, down to a second torch.
The torches' blue sparks are a node of their own (kit_etincelles) for the game to flicker.

A piece apart, at game size for a socle about 1 tile across: z 0 is the socle's top, +X its right flank, the cannon to
the front (-Y). A plain stand-in body under z 0 (proxy_socle) is there for the stills only and left out of game=.
Not wired into the game yet: the Z socles are being redone (z-3d-hd), it is placed on them afterwards.
Usage: Blender -b --factory-startup -P tools/blender/z_kit_reparateur.py -- <texture dir> <out dir> [game=<dir>]
"""
import math
import os

MODEL, BUDGET = "kitreparateur", 200000  # cut down afterwards (tools/blender/z_cut.sh), as the other Z pieces
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())

GUN = riveted("acier_bras", STEEL_PLATES, (0.5, 0.52, 0.58), 0.7, metal=0.65, rough=0.4, wear=0.15)  # the arms' gunmetal
SPARK = plain("etincelle", (0.25, 0.65, 1.0), glow=9.0)
OWN_GLOWS = {SPARK: ((0.25, 0.65, 1.0), 1.6)}
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
V = lambda *c: Vector(c)


def joint(p, axis, r=0.05):
    """A round joint across the arm: a dark drum, a cyan ring on its outer face round a gunmetal hub."""
    cyl(r, 0.07, frame(p, axis), DARK, 28, 0.008)
    cyl(r * 0.5, 0.078, frame(p, axis), GUN, 16, 0.004)
    ring(r * 0.72, 0.007, frame(p + axis * 0.037, axis), CYAN, 32)


def seg(p, q, out, w=0.058, t=0.048):
    """A boxy arm segment p to q (ends inside the joints), a cyan slot along the face turned out."""
    d = q - p
    n = (out - out.project(d)).normalized()
    m = frame((p + q) / 2, d, n)
    box((w, t, d.length), m, GUN, 0.012)
    box((w * 0.32, 0.008, d.length * 0.42), frame((p + q) / 2 + n * t / 2, d, n), CYAN, 0.002)


def base(p, axis):
    """The arm's mount on the hull: a dark disc ringed cyan with dashes, bolted."""
    cyl(0.085, 0.035, frame(p, axis), DARK, 36, 0.006)
    ring(0.074, 0.008, frame(p + axis * 0.018, axis), CYAN, 40)
    cyl(0.05, 0.03, frame(p + axis * 0.03, axis), GUN, 24, 0.005)
    rivet_ring(p + axis * 0.02, axis, 0.062, 8, 0.007)


def torch(p, q):
    """A welding torch from p to its tip q: a ribbed sleeve, a tapered nozzle."""
    d = (q - p).normalized()
    m = p + (q - p) * 0.5
    rod(p, m, 0.026, STEEL, 16)
    for k in range(3):
        ring(0.027, 0.005, frame(p + (m - p) * (0.25 + 0.25 * k), d), DARK, 24)
    rod(m, q, 0.017, STEEL, 16, 0.002, 0.005)


def sparks(tip, seed):
    """A spray of blue sparks at a torch's tip: a bright core and thin streaks thrown out."""
    import random
    rnd = random.Random(seed)
    out = [ball(0.022, tip, SPARK, 12)]
    for _ in range(30):
        d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.3, 1))).normalized()
        a = tip + d * rnd.uniform(0.018, 0.04)
        out.append(rod(a, a + d * rnd.uniform(0.03, 0.08), 0.0028, SPARK, 5, 0.0))
    return out


# ---------------------------------------------------------------- the stand-in body, stills only
PROXY = [box((0.62, 0.95, 0.34), at(0, 0, -0.17), plain("proxy_gris", (0.32, 0.3, 0.28), rough=0.8), 0.04)]
for o in PROXY:
    o.name = "proxy_socle"

# ---------------------------------------------------------------- arm 1: on top, curled up and down onto a pad
b1 = V(-0.04, -0.06, 0.0)
base(b1, Z)
j1, j2, j3 = V(-0.04, -0.06, 0.07), V(-0.04, 0.04, 0.24), V(-0.04, 0.17, 0.16)
joint(j1, X)
seg(j1, j2, -X)
joint(j2, X)
seg(j2, j3, -X, 0.05, 0.042)
joint(j3, X, 0.04)
box((0.16, 0.13, 0.02), frame(V(-0.04, 0.22, 0.01), Z, Y), PLATE, 0.004)  # the rusty pad it rests on
rivet_ring(V(-0.04, 0.22, 0.021), Z, 0.07, 4, 0.007, math.pi / 4)
for s in (-1, 1):  # its gripper's two hooked fingers on the pad
    f = V(-0.04 + s * 0.035, 0.22, 0.05)
    rod(j3, f, 0.011, GUN, 8)
    rod(f, f + V(0, 0.02, -0.025), 0.009, GUN, 8)

# ---------------------------------------------------------------- arm 2: from the top's right rear edge down the flank
b2 = V(0.22, 0.3, 0.0)
base(b2, Z)
k1, k2, k3 = V(0.22, 0.3, 0.08), V(0.3, 0.38, 0.28), V(0.49, 0.38, 0.2)  # up and back, out over the flank
joint(k1, Y)
seg(k1, k2, X)
joint(k2, Y)
seg(k2, k3, -Y)
joint(k3, Y)
k4 = V(0.5, 0.3, -0.07)  # then down the flank by the rear leg
seg(k3, k4, X, 0.052, 0.044)
joint(k4, Y, 0.042)
t2 = V(0.43, 0.2, -0.27)
torch(k4, t2)
S = sparks(t2, 2)

# ---------------------------------------------------------------- arm 3: out of the flank's middle, down to a torch
b3 = V(0.31, -0.24, -0.1)
base(b3, X)
m1, m2 = V(0.36, -0.24, -0.1), V(0.47, -0.24, -0.02)
joint(m1, X, 0.045)
seg(m1, m2, -Y, 0.052, 0.044)
joint(m2, Y, 0.045)
m3 = V(0.45, -0.19, -0.2)
seg(m2, m3, X - Y, 0.048, 0.04)
t3 = V(0.39, -0.15, -0.33)
torch(m3, t3)
S += sparks(t3, 3)

MOVING = {"kit_etincelles": S}

if GAME:  # the stand-in body never goes into the game
    for o in PROXY:
        bpy.data.objects.remove(o, do_unlink=True)
done()
