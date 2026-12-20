"""The Z socle's Kit Détection (backlog 358), built by hand after its chosen 2D (the user 20/12 on kits-358-v2.jpg,
« Cette version pour le kit de détection. »: xcraft-revues/z/concepts-1912/kit-detection-sovietique-1.png): a Soviet
radar on the socle's back, a curved rectangular grid dish on an A-frame over a turntable ringed with cyan windows, a
feed box before the dish, and the cyan radar waves round it as a node of their own (kit_ondes) for the game to pulse.

A piece apart, at game size for a socle about 1 tile across: its foot (the turntable's flange) at z 0, the dish facing
front (-Y). Not wired into the game yet: the Z socles are being redone (z-3d-hd), it is placed on them afterwards.
Usage: Blender -b --factory-startup -P tools/blender/z_kit_detection.py -- <texture dir> <out dir> [game=<dir>]
"""
import math
import os

MODEL, BUDGET = "kitdetection", 200000  # cut down afterwards (tools/blender/z_cut.sh), as the other Z pieces
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())

IRON = riveted("fer_radar", HULL_IMG, (0.46, 0.37, 0.32), 2.5, metal=0.5, rough=0.7, wear=0.6)  # the 2D's dark brown rusted iron
FRAME = riveted("cadre_radar", HULL_IMG, (0.44, 0.36, 0.31), 1.2, metal=0.5, rough=0.65, wear=0.7)
Z = Vector((0, 0, 1))

# ---------------------------------------------------------------- turntable: a flange, the drum with its cyan windows
cyl(0.2, 0.03, at(0, 0, 0.015), DARK, 40, 0.006)
cyl(0.16, 0.075, at(0, 0, 0.0675), DARK, 40, 0.008)  # dark steel, as the 2D's drum
for k in range(12):  # the windows round the drum, lit cyan
    t = 2 * math.pi * k / 12
    d = Vector((math.cos(t), math.sin(t), 0))
    box((0.05, 0.012, 0.022), frame(Vector((0, 0, 0.068)) + d * 0.158, d, Z), CYAN, 0.002)
cyl(0.125, 0.03, at(0, 0, 0.12), DARK, 32, 0.005)
rivet_ring((0, 0, 0.03), Z, 0.18, 10, 0.01)

# ---------------------------------------------------------------- the A-frame up to the dish's hub
HUB = Vector((0, -0.02, 0.47))  # the 2D's cube, at the dish's centre, the A-frame under it
cyl(0.05, 0.05, at(0, 0, 0.16), DARK, 16, 0.004)
rod((0, 0, 0.18), HUB - Vector((0, 0, 0.06)), 0.026, IRON)
for x in (-0.12, 0.12):
    rod((x, 0.06, 0.14), HUB + Vector((x * 0.3, 0.02, -0.04)), 0.016, IRON)  # the tripod foot, well clear of the body
    rod((x, -0.06, 0.14), HUB + Vector((x * 0.3, -0.02, -0.04)), 0.014, IRON)
box((0.1, 0.09, 0.1), at(*HUB), FRAME, 0.01)
cyl(0.026, 0.13, frame(HUB, Vector((1, 0, 0))), DARK, 16, 0.004)  # the tilt axle through it

# ---------------------------------------------------------------- the dish: a curved grid, its ends bent back
RC, W, H, TILT = 0.39, 0.65, 0.34, math.radians(26)  # about the hull's width, as the 2D
A = math.asin(W / 2 / RC)
DC = HUB + Vector((0, 0.05, 0.02))  # the dish's centre, just behind the cube


def P(u, v):
    """A point of the dish: u -1..1 across its arc, v -1..1 up its height; tilted back about its centre."""
    t = u * A
    p = Vector((RC * math.sin(t), RC - RC * math.cos(t), v * H / 2))  # its ends bent back: the 2D's smile seen from above
    c, s = math.cos(TILT), math.sin(TILT)
    p = Vector((p.x, p.y * c + p.z * s, -p.y * s + p.z * c))
    return DC + p


def arc(v, r, mat, n=14):
    for i in range(n):
        rod(P(-1 + 2 * i / n, v), P(-1 + 2 * (i + 1) / n, v), r, mat, 8, 0.0)


def bar(p, q, w, t, mat=FRAME):
    """A flat frame bar p to q, w across the dish's face, t deep."""
    d = q - p
    n = Vector((0, 1, 0))
    box((w, t, d.length + 0.004), frame((p + q) / 2, d, n), mat, 0.004)


for v in (-1, 1):  # the thick riveted frame, flat bars round the arc
    for i in range(14):
        a, b = P(-1 + 2 * i / 14, v), P(-1 + 2 * (i + 1) / 14, v)
        bar(a, b, 0.022, 0.016)
        rivet((a + b) / 2 + Vector((0, -0.009, 0)), Vector((0, -1, 0)), 0.0045)
for u in (-1, 1):
    bar(P(u, -1), P(u, 1), 0.022, 0.016)
for k in range(1, 6):  # the inner rows and columns, thicker than wires
    arc(k / 3 - 1, 0.0055, IRON)
for i in range(1, 12):
    u = -1 + 2 * i / 12
    rod(P(u, -1), P(u, 1), 0.0055, IRON, 8, 0.0)
for k in range(6):  # the fine mesh inside each cell, as the 2D
    arc(k / 3 - 1 + 1 / 6, 0.002, IRON, 24)
for i in range(12):
    u = -1 + (2 * i + 1) / 12
    rod(P(u, -1), P(u, 1), 0.002, IRON, 6, 0.0)
for u in (-1, 1):  # the riveted corner plates and the two upright stiffeners of the 2D
    for v in (-1, 1):
        c = P(u, v)
        box((0.05, 0.012, 0.05), frame(c, c - P(0, v), Z), FRAME, 0.003)
        for a in (-1, 1):
            for b in (-1, 1):
                rivet(c + (c - P(0, v)).normalized() * 0.015 * a + Z * 0.015 * b + Vector((0, -0.008, 0)), Vector((0, -1, 0)), 0.005)
for u in (-0.4, 0.4):
    bar(P(u, -1) + Vector((0, 0.02, 0)), P(u, 1) + Vector((0, 0.014, 0)), 0.016, 0.012)
for u, v in ((-1, -1), (1, -1), (-1, 1), (1, 1)):  # the braces behind, from the cube to the frame's corners
    rod(HUB + Vector((0, 0.04, 0)), P(u * 0.9, v * 0.9) + Vector((0, 0.018, 0)), 0.008, IRON, 8, 0.0)
    rod(HUB - Vector((0, 0.045, 0)), P(u * 0.75, v * 0.85) - Vector((0, 0.01, 0)), 0.0045, IRON, 8, 0.0)  # and before it, thin

# ---------------------------------------------------------------- the radar waves, a node of their own
WAVES = [  # wide flat rings at the cube's height, wider than the hull, as the 2D's
    ring(R, 0.007, at(0, 0, HUB.z), CYAN, 128) for R in (0.32, 0.56, 0.8, 1.05)]
MOVING = {"kit_ondes": WAVES}

done()
