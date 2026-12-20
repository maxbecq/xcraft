"""The Z socle's Kit Réparateur (backlog 358), built by hand after its chosen 2D (the user 20/12 on kits-358-v2.jpg,
« Cette version, en retirant le bras sur le canon, pour le kit de réparation. »:
xcraft-revues/z/concepts-1912/kit-reparateur-4bras-1.png): the 2D's welding arms less the pincer at the cannon's root,
three jointed arms of dark gunmetal with cyan strips and rusty round joints ringed cyan:
- a small arm on the top's left edge, out over the flank, its gripper down on the shoulder (on the side, the back left to the weapon);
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

GUN = riveted("acier_bras", STEEL_PLATES, (1.5, 1.45, 1.45), 3.0, metal=0.45, rough=0.55, wear=0.75)  # worn dark metal, as the 2D
SPARK = plain("etincelle", (0.25, 0.65, 1.0), glow=9.0)
OWN_GLOWS = {SPARK: ((0.25, 0.65, 1.0), 1.6)}
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
V = lambda *c: Vector(c)


def joint(p, axis, r=0.046):
    """A round motor at the joint: a ribbed dark drum, a thin cyan ring on its outer face round a worn hub."""
    cyl(r, 0.066, frame(p, axis), DARK, 32, 0.007)
    for k in (-1, 1):
        ring(r, 0.004, frame(p + axis * 0.02 * k, axis), GUN, 32)
    cyl(r * 0.5, 0.072, frame(p, axis), GUN, 20, 0.004)
    ring(r * 0.36, 0.0035, frame(p + axis * 0.037, axis), CYAN, 24)  # a fine ring round the hub, as the 2D


def seg(p, q, out, w=0.056, t=0.046):
    """A boxy arm segment p to q (ends inside the joints), a short cyan slot on the face turned out."""
    d = q - p
    n = (out - out.project(d)).normalized()
    box((w, t, d.length), frame((p + q) / 2, d, n), GUN, 0.008)
    box((w * 0.2, 0.005, d.length * 0.25), frame((p + q) / 2 + n * t / 2, d, n), CYAN, 0.0015)


def base(p, axis):
    """The arm's mount on the hull: a dark disc with a fine cyan ring, bolted."""
    cyl(0.074, 0.028, frame(p, axis), DARK, 36, 0.005)
    ring(0.066, 0.0035, frame(p + axis * 0.009, axis), CYAN, 40)
    cyl(0.047, 0.028, frame(p + axis * 0.024, axis), GUN, 24, 0.004)
    rivet_ring(p + axis * 0.016, axis, 0.056, 8, 0.0055)


def torch(p, q):
    """A welding torch from p to its tip q: a ribbed sleeve, a tapered nozzle."""
    d = (q - p).normalized()
    m = p + (q - p) * 0.5
    rod(p, m, 0.023, GUN, 16)
    for k in range(3):
        ring(0.024, 0.005, frame(p + (m - p) * (0.25 + 0.25 * k), d), DARK, 24)
    rod(m, q, 0.015, STEEL, 16, 0.002, 0.004)


def sparks(tip, seed):
    """A spray of blue sparks at a torch's tip: a bright core and thin streaks thrown out."""
    import random
    rnd = random.Random(seed)
    out = [ball(0.018, tip, SPARK, 12)]
    for _ in range(30):
        d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-0.3, 1))).normalized()
        a = tip + d * rnd.uniform(0.018, 0.04)
        out.append(rod(a, a + d * rnd.uniform(0.03, 0.08), 0.0028, SPARK, 5, 0.0))
    return out


if globals().get("LOW"):  # in the game the torches throw grains of their own (render/units.ts kitWeld)
    sparks = lambda tip, seed: []


# ---------------------------------------------------------------- the stand-in body, stills only
PROXY = [box((0.62, 0.95, 0.34), at(0, 0, -0.17), plain("proxy_gris", (0.32, 0.3, 0.28), rough=0.8), 0.04)]
for o in PROXY:
    o.name = "proxy_socle"

_seen = set(bpy.data.objects)
SEGS = {}


def mark(node):
    """What was built since the last mark: the jointed part `node` of an arm (named after it for the game's cut)."""
    global _seen
    new = set(bpy.data.objects) - _seen
    _seen = set(bpy.data.objects)
    SEGS.setdefault(node, []).extend(new)


mark("kit")
_arm = set(bpy.data.objects)
# ---------------------------------------------------------------- arm 1: on the left edge, out over the flank
# Laid on the side opposite the torches, the back's centre left free for the weapon (the user 20/12 on v5).
b1 = V(-0.22, -0.08, 0.0)
base(b1, Z)
j1, j2, j3 = V(-0.22, -0.08, 0.06), V(-0.31, -0.1, 0.17), V(-0.45, -0.12, 0.08)  # no higher than the exhausts
joint(j1, Y)
seg(j1, j2, -Y)
mark("bras1")
joint(j2, Y)
seg(j2, j3, -Y, 0.05, 0.042)
mark("bras1b")
joint(j3, Y, 0.038)
PAD = V(-0.44, -0.16, -0.075)  # where its gripper bears, on the left shoulder's top (its pad taken off, the user 20/12)
for s in (-1, 1):  # its gripper's two hooked fingers, bearing on the shoulder
    f = PAD + V(s * 0.03, 0.0, 0.05)
    rod(j3, f, 0.011, GUN, 8)
    rod(f, f + V(0, -0.02, -0.04), 0.009, GUN, 8)
mark("bras1c")
for o in set(bpy.data.objects) - _arm:  # named by arm, for the film and the game's cut (its model unchanged)
    o.name = "bras1_" + o.name

_arm = set(bpy.data.objects)
# ---------------------------------------------------------------- arm 2: from the top's right rear edge down the flank
b2 = V(0.22, 0.3, 0.0)
base(b2, Z)
k1, k2, k3 = V(0.22, 0.3, 0.07), V(0.29, 0.37, 0.26), V(0.45, 0.38, 0.2)  # up and back, out over the flank
joint(k1, Y)
seg(k1, k2, X)
mark("bras2")
joint(k2, Y)
seg(k2, k3, -Y)
mark("bras2b")
joint(k3, Y)
k4 = V(0.46, 0.3, -0.1)  # then down the flank by the rear leg
seg(k3, k4, X)
mark("bras2c")
joint(k4, Y, 0.042)
t2 = V(0.41, 0.2, -0.3)
torch(k4, t2)
mark("bras2d")
S = sparks(t2, 2)
for o in set(bpy.data.objects) - _arm:  # named by arm, for the film and the game's cut (its model unchanged)
    o.name = "bras2_" + o.name

_arm = set(bpy.data.objects)
# ---------------------------------------------------------------- arm 3: off the hull's front corner, down to the front hip
b3 = V(0.38, -0.52, -0.2)
base(b3, X)
m1, m2 = V(0.42, -0.52, -0.2), V(0.5, -0.64, -0.18)
joint(m1, X, 0.042)
seg(m1, m2, -Y + X, 0.05, 0.042)
mark("bras3")
joint(m2, Z, 0.04)
m3 = V(0.5, -0.66, -0.34)
seg(m2, m3, -Y + X, 0.048, 0.04)
mark("bras3b")
joint(m3, X, 0.036)
t3 = V(0.44, -0.46, -0.42)  # its tip on the front hip
torch(m3, t3)
mark("bras3c")
S += sparks(t3, 3)
for o in set(bpy.data.objects) - _arm:  # named by arm, for the film and the game's cut (its model unchanged)
    o.name = "bras3_" + o.name

MOVING = {"kit_etincelles": S}
if globals().get("LOW"):  # in the game each arm bends at every joint (render/units.ts kitReach): a node at each, in a chain
    S_ = set(S)
    RIG = [(n, p, up, [o for o in SEGS[n] if o not in S_]) for n, p, up in (
        ("bras1", b1, None), ("bras1b", j2, "bras1"), ("bras1c", j3, "bras1b"),
        ("bras2", b2, None), ("bras2b", k2, "bras2"), ("bras2c", k3, "bras2b"), ("bras2d", k4, "bras2c"),
        ("bras3", b3, None), ("bras3b", m2, "bras3"), ("bras3c", m3, "bras3b"))]

if GAME:  # the stand-in body never goes into the game
    for o in PROXY:
        bpy.data.objects.remove(o, do_unlink=True)
done()
