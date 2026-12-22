"""The Z Octopode after its 2D views (xcraft-revues/z/unites-2012/octopode/ref: front, side, top; backlog 170, units
21/12): a long armoured walker of grey-brown rusted steel on six legs, three a side. A rounded snout with two red eyes
and two small mandibles, rising to a long flat back of plates; armour boxes on its shoulders and flanks (a cyan window,
a blue screen); tanks, boxes and cables behind; on its back a turret aimed back and to its left: a column wrapped in
cables, a ribbed housing, a gatling sleeve and a long rust barrel, two thin clawed arms hung from it. Each leg a hip
drum, a thick thigh up and out to a high knee, a shin down to an ankle drum, a foot of two blocky toes lit cyan.
2.0 long (snout to back), 1.04 high on its back, 2.2 across its feet, as the 2D's views measure.
The model it replaces walked on eight legs: this one has the 2D's six (zleg_0 to zleg_2).
Each leg is a node zleg_<pair>_<l|r> pivoting at its hip, its shin zshin_ at the knee (render/gait.ts walks them).
Usage: Blender -b --factory-startup -P tools/blender/z_octopode.py -- <texture dir> <out dir> [game=<dir>]
"""
import math
import os
import random

MODEL, BUDGET = "octopode", 200000  # no cut here: tools/blender/z_cut.sh takes it down, its relief baked back
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())

HALO = True
GRADE = None  # its colour as painted: graded about its atlas's mean, black gaps included, it came out lighter
if "peinture=orange" in sys.argv:
    # its rust orange and lively (user 22/12: « la texture rouille orange est paradoxalement plus vivante et intéressante »):
    # the look its first walk film had by an export fault, now a set recipe of the baked colour, whatever the atlas holds
    GRADE, VIVID = (1.0, 1.0, 1.0), (1.25, 0.078, 1.4, 1.5)
PBR = (0.0, 0.0, 0.9)

# the Drone's copper (v39) and its cab's dark steel, from the inside of one plate of its tile, mirrored seamless
# (xcraft-revues/z/unites-2012/drone/texture-2d/tuile-drone-plaque*.png): no rivet grid, one plate = one piece
PLATE_IMG = "../../unites-2012/drone/texture-2d/tuile-drone-plaque.png"
GREY_IMG = "../../unites-2012/drone/texture-2d/tuile-drone-plaque-gris.png"
RUST = warm(worn(riveted("rouille_octo", PLATE_IMG, (2.5, 1.55, 1.05), 2.0, metal=0.2, rough=0.7, bump=0.12, wear=0.7,
                         bare=(0.78, 0.52, 0.36)), edge=0.008, stain=0.03, streak=0.08, k=4.0), PLATE_IMG, 0.0, 0.5)
DARK = warm(worn(riveted("sombre_octo", GREY_IMG, (0.6, 0.58, 0.56), 2.0, metal=0.3, rough=0.6, bump=0.12, wear=0.6,
                         bare=(0.5, 0.47, 0.43)), stain=0.03, streak=0.08, k=4.0), GREY_IMG, 0.0, 0.5)
STEELC = warm(worn(riveted("acier_octo", GREY_IMG, (0.9, 0.88, 0.86), 2.0, metal=0.45, rough=0.45, bump=0.1, wear=0.9,
                           bare=(0.75, 0.72, 0.68)), 0.003, 0.03, 0.05, k=4.0), GREY_IMG, 0.0, 0.4)
NOIR = plain("noir_octo", (0.015, 0.014, 0.013), rough=0.8)
RED = plain("yeux_octo", (0.25, 0.0, 0.0), rough=0.15)
RED.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (1.0, 0.0, 0.0, 1)
RED.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 1.0
CY = plain("cyan_octo", (0.0, 0.05, 0.08), glow=0.9)
CY.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (0.0, 0.9, 1.0, 1)
OWN_GLOWS = {RED: ((1.0, 0.0, 0.0), 1.0), CY: ((0.0, 0.9, 1.0), 0.9)}
if LOW:  # for the game (user 22/12: « il faut réduire le nombre de triangle »): one hull where its plates stand, drums of few sides
    lean_shapes({"coque": 0.01})


# hand-painted tiles after the 2D (user 22/12, choice B: « éviter un aspect tacheté, pas avoir un aspect uni »), by Codex:
# painted brush strokes, gradients, lighter and darker zones, no speckle; made seamless, their broad zones kept (texture-peinte/); each tint
# brings the tile's mean to the mean of the 2D's pixels of that colour (lighter steels kept lighter)
PT = "../../unites-2012/octopode/texture-peinte/"
repaint(RUST, PT + "peint-manchon-bronze.png", (1.00, 1.00, 1.00))     # the gun's sleeve: its own patinated bronze, as on the 2D
repaint(DARK, PT + "peint-acier-sombre.png", (0.98, 1.05, 1.1))
repaint(STEELC, PT + "peint-acier-sombre.png", (1.3, 1.37, 1.42))
for m in (RUST, DARK, STEELC):
    per_piece(m)
    calm(m, keep=1.0, swap=0.0, stains=1.0, wide=2.0)   # plain metal from afar (vigie 22/12 on V7: « encore marbrées »), as the Mastodonte V6


def blob(c, r, e=2.6, mat=None, keep=None, grow=1.0, n=(32, 18), name="coque"):
    """A superellipsoid (centre c, semi-axes r, exponent e: 2 an ellipsoid, higher boxier), as the hull of its points;
    keep(p) picks the points kept (a plate cut out of it), grow scales it about c (a plate laid over the base)."""
    def f(a):
        return math.copysign(abs(a) ** (2 / e), a)
    if LOW:
        n = (10, 4)
    pts = []
    for i in range(n[1] + 1):
        v = -math.pi / 2 + math.pi * i / n[1]
        for j in range(n[0]):
            u = 2 * math.pi * j / n[0]
            p = Vector((r[0] * f(math.cos(v)) * f(math.cos(u)), r[1] * f(math.cos(v)) * f(math.sin(u)), r[2] * f(math.sin(v)))) * grow + Vector(c)
            if keep is None or keep(p):
                pts.append(p)
    return solid(pts, mat or DARK, 0.004, name)


def seg(p, q, w, h, mat, side, e=3.0, over=1.0, name="segment"):
    """A rounded armour segment from p to q: a superellipsoid w across (along side), h deep, its length p-q (times
    over: past the joints)."""
    p, q = Vector(p), Vector(q)
    d = (q - p).normalized()
    xa = (side - d * side.dot(d)).normalized()
    za = xa.cross(d)
    c = (p + q) / 2
    r = (w / 2, (q - p).length / 2 * over, h / 2)
    o = blob((0, 0, 0), r, e, mat, None, 1.0, (20, 12), name)
    M = Matrix((xa, d, za)).transposed().to_4x4()
    M.translation = c
    o.data.transform(M)
    return o


def shell_x(y, z, c, r, e):
    """Half the width of the superellipsoid (c, r, e) at (y, z)."""
    k = max(0.0, 1 - abs((y - c[1]) / r[1]) ** e - abs((z - c[2]) / r[2]) ** e)
    return r[0] * k ** (1 / e)



def hook(p0, p1, p2, r0, r1, mats, n=7, glow_top=None):
    """A hooked claw along the quadratic curve p0 p1 p2, tapering r0 to r1; mats(k) per segment; glow_top: a cyan
    strip along the top of its first half, on the side of that vector."""
    p0, p1, p2 = Vector(p0), Vector(p1), Vector(p2)
    path = [p0 * (1 - t) ** 2 + p1 * 2 * t * (1 - t) + p2 * t * t for t in [k / n for k in range(n + 1)]]
    out = []
    for k, (a, b) in enumerate(zip(path, path[1:])):
        out.append(rod(a, b, r0 + (r1 - r0) * k / n, mats(k), 10, 0.001, r0 + (r1 - r0) * (k + 1) / n))
    if glow_top is not None:
        for k in range(1, n // 2 + 1):
            a, b = path[k], path[k + 1]
            t = (b - a).normalized()
            up = (glow_top - t * glow_top.dot(t)).normalized()
            ra = r0 + (r1 - r0) * k / n
            out.append(rod(a + up * ra * 0.85, b + up * ra * 0.8, ra * 0.32, CY, 8, 0.0))
    return out


def loft(secs, mat, keep=None, grow=1.0, n=40, e=2.2, name="tete"):
    """A rounded helmet: the hull of superellipse sections (y, half width, centre z, half height); keep(p, s) picks
    the points kept (s: the height on the section, -1 to 1), grow scales each section about its centre."""
    def f(a):
        return math.copysign(abs(a) ** (2 / e), a)
    if LOW:
        n = 20
    pts = []
    for y, rx, zc, rz in secs:
        for j in range(n):
            u = 2 * math.pi * j / n
            s = f(math.sin(u))
            p = Vector((rx * f(math.cos(u)) * grow, y, zc + rz * s * grow))
            if keep is None or keep(p, s):
                pts.append(p)
    return solid(pts, mat, 0.004, name)


# the hull's grey-brown steel, rust mottled through it (the 2D's)
HULL = warm(worn(riveted("coque_octo", GREY_IMG, (1.6, 1.45, 1.3), 2.0, metal=0.3, rough=0.55, bump=0.12, wear=0.9,
                         bare=(0.9, 0.84, 0.76)), edge=0.008, stain=0.05, streak=0.1, k=4.0), PLATE_IMG, 0.22, 0.5)
per_piece(HULL)
repaint(HULL, PT + "peint-net-coque-gris-rouille.png", (1.32, 1.37, 1.4))   # a crisp tile (V12): the old one was blurred, its streaks read as dents
calm(HULL, keep=1.0, swap=0.0, stains=0.45, wide=2.0, relief=0.1, broad=(0.95, 1.04))   # the 2D's even rusted grey;
# each plate flat and rigid (user 22/12 on V11: « la texture est floue et laisse croire que les plaques d'acier sont
# gondolées »): fainter broad zones and stains, less bump, and the box projection's blend narrowed so the curved top no
# longer shows two smeared projections mixed
for t in [t for t in HULL.node_tree.nodes if t.type == "TEX_IMAGE"]:
    t.projection_blend = 0.04
# V13 (vigie 22/12 on V12: « brun-olive, rouille orangé », the Mastodonte's fix): warm()'s Brightness/Contrast off (its
# 1.1 c - 0.05 sent the tiles' dark linear blue to nothing: brown-olive), the rust and stain mixes in neutral grime, the
# worn edges dull grey (not on the bronze sleeve); each tint brings the tile's mean to the 2D's grey-brown of that part
for m in (HULL, RUST, DARK, STEELC):
    for n in m.node_tree.nodes:
        if n.type == "BRIGHTCONTRAST":
            n.inputs["Contrast"].default_value = 0.0
        elif m is not RUST and n.type == "MIX" and n.blend_type == "MIX" and not n.inputs[7].links:
            c = tuple(n.inputs[7].default_value)[:3]
            if c[0] > 0.15 and c[0] > 2 * c[1] and c[1] > 1.5 * c[2]:
                n.inputs[7].default_value = (0.07, 0.062, 0.055, 1)
            elif min(c) > 0.45:
                n.inputs[7].default_value = (0.2, 0.19, 0.18, 1)
for m in (HULL, RUST, DARK, STEELC):
    matte(m, edge=0.004)   # paint on a texture, not varnished plastic; crisper worn edges (« lignes un peu floues »)
SHIN = BLUEP = HULL
if "peinture=orange" not in sys.argv:  # the Quadripode's paints (user 22/12: « Texture du quadripode. »): its shins and two plates a flank in rust
    RUST, HULL, DARK, STEELC, _, BLUEP = quadri_paints(1 if DIRT is None else DIRT, "octo")
    SHIN = RUST
UP = Vector((0, 0, 1))


def hub(p, n, r, depth, lens=True):
    """A joint: a dark drum across, a steel rim, a dark lens on its outer face."""
    o = p + n * depth / 2
    if LOW:
        return [cyl(r, depth + 0.006, frame(p, n), DARK, 12, 0.0, False)]
    out = [cyl(r, depth, frame(p, n), DARK, 24, 0.006),
           ring(r * 0.95, r * 0.1, frame(o, n), STEELC, 24),
           cyl(r * 0.6, 0.01, frame(o + n * 0.002, n), STEELC, 20, 0.003)]
    if lens:
        out.append(cyl(r * 0.3, 0.014, frame(o + n * 0.004, n), NOIR, 16, 0.002))
    return out


def curve(p0, p1, p2, r, mat, n=8):
    """A cable or a thin arm along the quadratic curve p0 p1 p2."""
    if LOW:
        n = 3
    p0, p1, p2 = Vector(p0), Vector(p1), Vector(p2)
    path = [p0 * (1 - t) ** 2 + p1 * 2 * t * (1 - t) + p2 * t * t for t in [k / n for k in range(n + 1)]]
    return [rod(a, b, r, mat, 8, 0.0) for a, b in zip(path, path[1:])]


# ---------------------------------------------------------------- the hull: y -1.0 (the snout) to 0.96, z 0.42 to 1.04
# longer behind (user 22/12: « allonger la carlingue vers l'arrière »): 0.3 more, the back's machinery moved with it
# after the 2D's side view: a low snout, the back rising slowly over the whole front third to a long flat back; its
# width narrowing over that same third (the top view; user 22/12: « l'amincissement du corps intervenir sur tout le
# tiers avant »)
# the rise and the narrowing over the front two thirds, the snout slimmer (user 21/12: « la courbe du dos [...] devrait
# commencer au deux tiers », « la tête devrait être plus affinée »)
# a hair narrower (user 22/12 on V6: « réduire un chouilla la largeur du corps »): every half width 0.95 of V6's
BODY = tuple((y, rx * 0.95, zc, rz) for y, rx, zc, rz in (
    (-1.0, 0.1, 0.63, 0.05), (-0.94, 0.145, 0.65, 0.09), (-0.84, 0.2, 0.675, 0.14), (-0.7, 0.26, 0.7, 0.185),
    (-0.5, 0.32, 0.715, 0.225), (-0.3, 0.37, 0.725, 0.26), (-0.12, 0.4, 0.73, 0.285), (0.1, 0.42, 0.73, 0.3),
    (0.4, 0.42, 0.73, 0.3), (0.7, 0.42, 0.73, 0.3), (0.9, 0.41, 0.73, 0.29), (0.96, 0.38, 0.73, 0.26)))
loft(((-0.985,) + BODY[0][1:],) + BODY[1:], DARK, e=2.6, n=48, name="coque")  # its front cap behind the snout plate
J = 0.004  # plates set into each other, not apart (user 21/12: « encastrées les unes dans les autres »)


def dense(secs, step=0.02):
    """The sections every step along y, linearly between the given ones: a plate cut between two of them keeps its points."""
    out = []
    for s0, s1 in zip(secs, secs[1:]):
        k = max(1, round((s1[0] - s0[0]) / step))
        out += [tuple(a + (b - a) * i / k for a, b in zip(s0, s1)) for i in range(k)]
    return out + [secs[-1]]


FINE = dense(BODY)


def rx_at(y):
    """The hull's half width at y."""
    for s0, s1 in zip(BODY, BODY[1:]):
        if y <= s1[0]:
            t = max(0.0, (y - s0[0]) / (s1[0] - s0[0]))
            return s0[1] + (s1[1] - s0[1]) * t
    return BODY[-1][1]


def top_at(y):
    """The hull's top at y."""
    for s0, s1 in zip(BODY, BODY[1:]):
        if y <= s1[0]:
            t = max(0.0, (y - s0[0]) / (s1[0] - s0[0]))
            return s0[2] + s0[3] + (s1[2] + s1[3] - s0[2] - s0[3]) * t
    return BODY[-1][2] + BODY[-1][3]


def hplate(keep, mat=HULL, name="plaque", grow=1.025, n=96, e=2.6):
    """A plate cut out of the hull, its outline exact (user 22/12 on V11: « ici c'est tordu »): the points kept round
    each section plus, between a kept point and a dropped one, the cut point itself found by bisection, so a cut along a
    tapering line runs straight instead of stepping from one sample to the next."""
    def f(a):
        return math.copysign(abs(a) ** (2 / e), a)

    def pt(sec, u):
        y, rx, zc, rz = sec
        s = f(math.sin(u))
        return Vector((rx * f(math.cos(u)) * grow, y, zc + rz * s * grow)), s

    def ok(sec, u):
        p, s = pt(sec, u)
        return keep(p, s) and (p - EYE[p.x > 0]).length > 0.07

    if LOW:
        return None
    pts = []
    for sec in FINE:
        us = [2 * math.pi * j / n for j in range(n + 1)]
        ks = [ok(sec, u) for u in us]
        for j in range(n):
            if ks[j]:
                pts.append(pt(sec, us[j])[0])
            if ks[j] != ks[j + 1]:
                a, b = us[j], us[j + 1]
                for _ in range(16):
                    m = (a + b) / 2
                    if ok(sec, m) == ks[j]:
                        a = m
                    else:
                        b = m
                pts.append(pt(sec, a if ks[j] else b)[0])
    return solid(pts, mat, 0.004, name)


EYE = {sx > 0: Vector((sx * 0.157, -0.88, 0.655)) for sx in (-1, 1)}   # each eye sunk in the snout's corner


# the top after the 2D's top view (user 21/12: « refaire plus fidèlement le système de plaques »): plates stacked in
# steps rather than laid apart, each layer standing a little proud of the one under it: the side bands, on them a wide
# spine narrowing to the snout, on it a narrow middle strip cut across in four; the flanks two plates high, cut across
# where the legs come out; a snout cap
def spine(y):
    return 0.17 if y > 0.0 else 0.17 - (0.0 - y) * 0.085


def strip(y):
    return 0.095 if y > -0.1 else 0.095 - (-0.1 - y) * 0.05


hplate(lambda p, s: abs(p.x) < spine(p.y) and -0.86 + J < p.y < 0.94 - J and s > 0.5, name="dos", grow=1.04)
for y0, y1 in ((-0.84, -0.62), (-0.62, -0.36), (-0.36, -0.03), (-0.03, 0.46), (0.46, 0.92)):
    hplate(lambda p, s, y0=y0, y1=y1: abs(p.x) < strip(p.y) and y0 + J < p.y < y1 - J and s > 0.7, name="dos_milieu",
           grow=1.055)
for sx in (-1, 1):
    for y0, y1 in ((-0.86, -0.2), (-0.2, 0.38), (0.38, 0.94)):
        hplate(lambda p, s, sx=sx, y0=y0, y1=y1: sx * p.x < 0.71 * rx_at(p.y) and y0 + J < p.y < y1 - J and s > 0.45,
               BLUEP if y0 == -0.2 else HULL, name="dos_cote")   # the player's colour (user 22/12: « Ce panneau pourrait être couleur joueur, des deux côtés »)
    for y0, y1 in ((-0.86, -0.28), (-0.28, 0.04), (0.04, 0.36), (0.36, 0.94)):
        hplate(lambda p, s, sx=sx, y0=y0, y1=y1: sx * p.x > 0.71 * rx_at(p.y) + J and y0 + J < p.y < y1 - J and 0.05 < s < 0.6,
               SHIN if y0 in (-0.28, 0.36) else HULL, name="flanc")
        hplate(lambda p, s, sx=sx, y0=y0, y1=y1: sx * p.x > 0.47 * rx_at(p.y) and y0 + J < p.y < y1 - J and -0.45 < s < 0.02,
               HULL if y0 > -0.5 else DARK, name="flanc_bas")
hplate(lambda p, s: p.y < -0.86 - J and s > -0.7, name="museau")
# the groove along each flank, cyan dashes sunk in it; cyan slots down the spine
for sx in (-1, 1):
    for y in (-0.62, -0.5, 0.76, 0.86):   # on the hull's side where it is, not out in the air ahead of the narrowing
        box((0.008, 0.07, 0.014), at(sx * (rx_at(y) + (0.008 if LOW else 0.002)), y, 0.74), CY, 0.0)
for y in (-0.62, -0.16):
    box((0.08, 0.02, 0.008), at(0, y, top_at(y) + 0.024), CY, 0.002)
    box((0.1, 0.034, 0.006), at(0, y, top_at(y) + 0.02), DARK, 0.002)
box((0.09, 0.05, 0.01), at(0, -0.38, top_at(-0.38) + 0.02), DARK, 0.003)       # a vent
for k in range(4):
    box((0.08, 0.005, 0.006), at(0, -0.398 + k * 0.012, top_at(-0.38) + 0.027), STEELC, 0.001)
for sx in (-1, 1):                                                               # two hatches behind the spine
    box((0.1, 0.12, 0.02), at(sx * 0.11, 0.74, 1.05), HULL, 0.008)
    box((0.06, 0.02, 0.01), at(sx * 0.11, 0.74, 1.062), DARK, 0.002)

def crate(size, x, y, z, bevel):
    """An armour box, its edges rounded; lean: its four long edges chamfered."""
    w, l, h = size
    if LOW:
        return taper((x, y - l / 2, z), (x, y + l / 2, z), w, h, w, h, Xp, HULL, 0.2)
    return box(size, at(x, y, z), HULL, bevel)


# the side boxes on the shoulders (the 2D's front view), a cyan window in their front; on each flank the big armour
# box with the blue screen (the side view)
for sx in (-1, 1):
    crate((0.12, 0.3, 0.2), sx * 0.4, -0.3, 0.88, 0.02)
    box((0.07, 0.012, 0.1), at(sx * 0.41, -0.455, 0.88), CY, 0.003)
    box((0.09, 0.016, 0.13), at(sx * 0.41, -0.451, 0.88), DARK, 0.003)
    crate((0.1, 0.74, 0.28), sx * 0.42, 0.3, 0.74, 0.02)
    box((0.03, 0.66, 0.02), at(sx * 0.47, 0.3, 0.89), DARK, 0.004)
    box((0.012, 0.15, 0.085), at(sx * 0.472, 0.06, 0.74), CY, 0.004)          # the screen
    box((0.014, 0.18, 0.11), at(sx * 0.468, 0.06, 0.74), DARK, 0.004)
    for y in (0.3, 0.44, 0.58):
        box((0.01, 0.1, 0.05), at(sx * 0.474, y, 0.72), DARK, 0.003)

# the face: each red eye sunk in the snout's corner, inside the hull's outline, the plates cut round it (user 21/12: « ne
# doivent pas dépasser latéralement du corps principal mais être encastrés dedans »); between them the nose, a narrow
# upright block running down below the snout, two cyan slits and a grille on it; two mandibles either side of it
for sx in (-1, 1):
    E = EYE[sx > 0]
    pn = Vector((sx * 0.8, -0.6, 0)).normalized()
    cyl(0.06, 0.05, frame(E - pn * 0.03, pn), NOIR, 24, 0.004)                         # the recess
    ring(0.044, 0.006, frame(E - pn * 0.004, pn), STEELC, 24)
    ball(0.03, E + pn * (0.01 if LOW else -0.006), RED, 16)   # lean: out of its one skin, which has no recess
# no nose block, no chin (user 21/12: « ce rectangle qui fait un gros menton devrait être enlevé »): a cyan slit on the
# snout; the mandibles wider apart, each from a drum under the snout's corner (« les mandibules doivent être plus larges »)
box((0.05, 0.01, 0.01), frame((0, -1.0, 0.655), Vector((0, -1, 0))), CY, 0.002)
# styled as machines (user 22/12: « mieux styliser "mécanique" les mandibules »): each a jointed pincer, a chamfered
# arm out from the drum, a hinge, a steel blade bending in to a point with teeth on its inner edge, a ram over the
# hinge driving it
X_ = Vector((1, 0, 0))
for sx in (-1, 1):
    R0 = Vector((sx * 0.13, -0.9, 0.575))
    J1 = Vector((sx * 0.22, -0.99, 0.52))
    M = Vector((sx * 0.2, -1.06, 0.47))
    TIP = Vector((sx * 0.13, -1.08, 0.42))
    cyl(0.034, 0.05, frame(R0, X_), DARK, 16, 0.004)
    ring(0.034, 0.005, frame(R0 + X_ * sx * 0.026, X_), STEELC, 16)
    taper(R0, J1, 0.045, 0.05, 0.038, 0.042, X_, HULL, 0.35, "mandibule")
    cyl(0.03, 0.055, frame(J1, X_), DARK, 16, 0.004)                                     # the hinge
    cyl(0.012, 0.062, frame(J1, X_), STEELC, 12, 0.002)
    taper(J1, M, 0.036, 0.04, 0.03, 0.032, X_, STEELC, 0.4, "lame")
    taper(M, TIP, 0.03, 0.032, 0.008, 0.01, X_, STEELC, 0.4, "lame_pointe")
    inner = Vector((-sx, 0, 0))
    for k in range(3):                                                                    # teeth on its inner edge
        q = M + (TIP - M) * (0.15 + 0.3 * k) + inner * 0.012
        box((0.018, 0.012, 0.012), frame(q, inner, UP), DARK, 0.002)
    R1 = R0 + UP * 0.05 + Vector((sx * 0.02, -0.01, 0))                                  # the ram over the hinge
    rod(R1, R1 + (M + UP * 0.03 - R1) * 0.55, 0.013, DARK, 10, 0.002)
    rod(R1 + (M + UP * 0.03 - R1) * 0.5, M + UP * 0.02, 0.007, STEELC, 8, 0.0)

# ---------------------------------------------------------------- the back: y 0.92 to 1.17, smaller and finer after
# the 2D's back (user 22/12: « réduire ce compartiment technique et améliorer son détail et sa décoration en s'inspirant
# de l'arrière de la référence 2D »): a rounded dark block, an upright banded tank in its middle, a slim canister each
# side, small armoured boxes stacked on its flanks with a cyan light, a lid on top, hoses looping between them
box((0.44, 0.14, 0.34), at(0, 1.0, 0.72), DARK, 0.035)
cyl(0.085, 0.26, at(0, 1.08, 0.72), HULL, 24, 0.012)                                     # the tank
for z in (0.62, 0.72, 0.82):
    ring(0.087, 0.007, at(0, 1.08, z), STEELC, 24)
cyl(0.05, 0.03, at(0, 1.08, 0.865), DARK, 16, 0.005)
cyl(0.02, 0.03, at(0, 1.08, 0.885), STEELC, 12, 0.003)
box((0.2, 0.12, 0.022), at(0, 1.0, 0.9), HULL, 0.008)                                    # the lid
box((0.14, 0.07, 0.008), at(0, 1.0, 0.913), DARK, 0.002)
for sx in (-1, 1):
    x = sx * 0.165
    cyl(0.06, 0.22, at(x, 1.06, 0.7), HULL, 20, 0.01)                                   # a canister
    for z in (0.63, 0.77):
        ring(0.062, 0.006, at(x, 1.06, z), STEELC, 20)
    cyl(0.035, 0.02, at(x, 1.06, 0.82), DARK, 14, 0.004)
    for z in (0.62, 0.8):                                                                # boxes on the flank
        box((0.05, 0.12, 0.13), at(sx * 0.235, 0.99, z), HULL, 0.012)
        box((0.008, 0.08, 0.08), at(sx * 0.262, 0.99, z), DARK, 0.003)
        box((0.006, 0.02, 0.012), at(sx * 0.266, 1.02, z - 0.03), CY, 0.0)
    curve((x, 1.02, 0.86), (x * 1.6, 1.0, 1.0), (sx * 0.08, 0.96, 0.9), 0.011, NOIR)     # hoses looping over
    curve((sx * 0.22, 1.04, 0.56), (sx * 0.3, 1.14, 0.62), (x, 1.12, 0.66), 0.01, NOIR)
box((0.06, 0.01, 0.02), at(0, 1.166, 0.66), CY, 0.002)
blob((0, 0.3, 0.42), (0.3, 0.65, 0.06), 3.0, DARK, name="ventre")                # the belly's machinery
# the bogie under the hull, where the legs now join (user 22/12: « faire des pattes moins hautes, en gardant la hauteur
# du corps actuel, donc créer une sorte de "boogie" sous le corps actuel où se joindraient les pattes »): a long dark
# chassis hung from the belly on three posts, armoured rails along its sides, cyan dashes on them
box((0.5, 1.14, 0.15), at(0, 0.04, 0.33), DARK, 0.03)
for sx in (-1, 1):
    box((0.05, 1.04, 0.11), at(sx * 0.255, 0.04, 0.335), HULL, 0.015)
    box((0.02, 0.9, 0.016), at(sx * 0.28, 0.04, 0.38), DARK, 0.003)
    for y in (-0.28, 0.03, 0.35):
        box((0.006, 0.06, 0.012), at(sx * 0.282, y, 0.3), CY, 0.0)
for y in (-0.3, 0.1, 0.45):
    box((0.16, 0.1, 0.1), at(0, y, 0.44), DARK, 0.012)
    for z in (0.42, 0.46):
        ring(0.06, 0.006, at(0, y, z), STEELC, 16, (1.4, 0.9, 1))

# ---------------------------------------------------------------- the turret on the back, aimed back and to its left
# (the 2D's three views): a column wrapped in cables, a ribbed housing, a gatling sleeve, a long rust barrel
_before = set(bpy.data.objects)
T = Vector((0, 0.5, 1.04))
cyl(0.13, 0.04, at(T.x, T.y, T.z + 0.02), DARK, 32, 0.008)
cyl(0.1, 0.12, at(T.x, T.y, T.z + 0.1), DARK, 24, 0.01)
for k in range(4):
    ring(0.102, 0.008, at(T.x, T.y, T.z + 0.05 + k * 0.03), STEELC, 24)
az, el = math.radians(40), math.radians(8)
D = Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)))
C = T + Vector((0, 0, 0.26))
seg(C - D * 0.2, C + D * 0.24, 0.25, 0.25, HULL, UP, 2.6, 1.0, "tourelle")
seg(C - D * 0.21, C - D * 0.12, 0.2, 0.2, DARK, UP, 2.6, 1.0, "culasse")
for t in (-0.06, 0.05, 0.16):
    ring(0.124, 0.01, frame(C + D * t, D), STEELC, 32)
B0 = C + D * 0.24
cyl(0.075, 0.1, frame(B0 + D * 0.05, D), DARK, 24, 0.006)
for k in range(6):                                                               # the gatling: six barrels round a core
    a = 2 * math.pi * k / 6
    side = D.cross(UP).normalized()
    up2 = side.cross(D)
    o = (side * math.cos(a) + up2 * math.sin(a)) * 0.045
    rod(B0 + D * 0.1 + o, B0 + D * 0.3 + o, 0.014, STEELC, 8, 0.002)
cyl(0.03, 0.2, frame(B0 + D * 0.2, D), NOIR, 12, 0.0)
cyl(0.068, 0.03, frame(B0 + D * 0.31, D), DARK, 24, 0.004)
cyl(0.06, 0.52, frame(B0 + D * 0.57, D), RUST, 24, 0.006)                        # the rust sleeve
for t in (0.38, 0.62, 0.78):
    ring(0.062, 0.007, frame(B0 + D * t, D), DARK, 24)
cyl(0.066, 0.05, frame(B0 + D * 0.85, D), DARK, 24, 0.006)                      # the muzzle
cyl(0.04, 0.02, frame(B0 + D * 0.875, D), NOIR, 16, 0.0)
# cables from the deck up round the housing
for k, (sx, sy) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1), (0, -1))):
    p0 = T + Vector((sx * 0.09, sy * 0.07, 0.02))
    p2 = C - D * 0.15 + Vector((sx * 0.06, sy * 0.05, 0.08 * (k % 2)))
    curve(p0, p0 + Vector((sx * 0.02, sy * 0.015, 0.12)), p2, 0.011, NOIR)  # close round the column, none hanging (user 21/12)
GUN = set(bpy.data.objects) - _before

# ---------------------------------------------------------------- the legs, four a side
# (hip on the flank, knee high and out, ankle, foot centre on the ground); the back pair brought forward, the abdomen
# running on past it (user 22/12: « rapprocher la jonction des pattes en avançant les pattes arrière »)
# four a side (user 22/12: « il faut rajouter une paire de pattes intermédiaires! »): the middle two splayed a little
# forward and back, the hull longer behind for the fourth
# lower (user 22/12, the bogie): the hips on the bogie's sides at 0.33 rather than on the flanks at 0.58, the knees at
# 0.5 rather than 0.75, the feet where they were
LEGS = [(0, (0.3, -0.44, 0.33), (0.56, -0.64, 0.5), (0.77, -0.86, 0.18), (0.8, -0.92)),
        (1, (0.3, -0.13, 0.33), (0.66, -0.19, 0.52), (0.93, -0.25, 0.18), (1.0, -0.27)),
        (2, (0.3, 0.19, 0.33), (0.66, 0.25, 0.52), (0.93, 0.33, 0.18), (1.0, 0.35)),
        (3, (0.3, 0.52, 0.33), (0.58, 0.7, 0.5), (0.86, 0.9, 0.18), (0.92, 0.96))]
RIG = []
for pair, hip, knee, ankle, foot in LEGS:
    for side in ("l", "r"):
        sx = -1 if side == "l" else 1
        H, K, A = (Vector((sx * v[0], v[1], v[2])) for v in (hip, knee, ankle))
        F = Vector((sx * foot[0], foot[1], 0.0))
        out = Vector((K.x - H.x, K.y - H.y, 0)).normalized()
        n = Vector((-out.y, out.x, 0))                                            # the joints' axis
        kd = (K - H).normalized()
        d = (A - K).normalized()
        # two parts plainly jointed (user 22/12: « articulées plus visiblement en deux parties, avec des rotules mieux
        # travaillées »): the thigh stops short of the knee, the shin starts below it, the knee a big drum between them
        # standing proud of both, discs and a lens on each face, a cap over it
        # thinner legs and knees (user 21/12: « les rotules doivent être plus fines, ainsi que les pattes »)
        thigh = hub(H, out, 0.09, 0.09, False)
        thigh.append(taper(H + out * 0.04, K - kd * 0.11, 0.15, 0.15, 0.16, 0.15, n, HULL, name="cuisse"))
        thigh.append(taper(H + out * 0.1 + UP * 0.05, K - kd * 0.12 + UP * 0.045, 0.11, 0.04, 0.12, 0.04, n, HULL, name="cuisse_dessus"))
        thigh.append(rod(K - kd * 0.13, K, 0.04, DARK, 12, 0.004))
        thigh += hub(K, n, 0.095, 0.11)
        if not LOW:
            thigh += hub(K, -n, 0.095, 0.11)
        low = K + (A - K) * 0.55
        shin = [rod(K, K + d * 0.13, 0.04, DARK, 12, 0.004),
                taper(K + d * 0.11, low - d * 0.01, 0.15, 0.145, 0.15, 0.14, n, SHIN, name="tibia"),
                taper(low + d * 0.01, A - d * 0.05, 0.145, 0.13, 0.125, 0.12, n, SHIN, name="tibia_bas"),
                box((0.012, 0.012, 0.08), frame(low + out * 0.077, d, out), CY, 0.0),
                rod(K + d * 0.16 - out * 0.08, A - out * 0.06, 0.017, STEELC, 10, 0.003)]
        # the knee guard hinged on the shin guard (user 21/12: « la protection des rotules doit être articulée avec le
        # protège-tibia avant »): a plate over the knee's top and front running down into the shin's front plate, a
        # hinge pin across where they meet, both moving with the shin
        g0, g1 = K + UP * 0.1 - out * 0.05, K + out * 0.1 + d * 0.06
        shin.append(taper(g0, g1, 0.15, 0.045, 0.14, 0.045, n, HULL, name="genou"))
        P = g1 + d * 0.01
        shin.append(taper(P, P + d * 0.16, 0.13, 0.03, 0.12, 0.03, n, HULL, name="tibia_avant"))
        if not LOW:
            shin.append(rod(P - n * 0.075, P + n * 0.075, 0.016, STEELC, 12, 0.003))
        shin += hub(A, n, 0.06, 0.17)
        # the hoof (the 2D's): three chunky toes, chamfered, cyan low on the outer two, on a dark sole, a heel
        Q = A + (F + UP * 0.16 - A) * 0.7                                                                # the ankle
        shin.append(taper(Q - n * 0.1, Q + n * 0.1, 0.16, 0.12, 0.16, 0.12, out, DARK, 0.2) if LOW else
                    box((0.2, 0.16, 0.12), frame(Q, UP, out), DARK, 0.02))
        for e in (-1, 0, 1):
            # the outer two toes set back from the middle one (user 21/12: « en retrait par rapport au doigt central »)
            c = F + n * e * 0.085 + out * (0.03 - 0.06 * abs(e))
            # each toe's top a curve falling to its tip (user 21/12: « légèrement courbes, comme la 2D »), its edges
            # cut in bevels, no corner (« un chanfrein [...] pas de coin mais des biais »): an octagon across, the tip
            # and heel cut slanting
            pts = []
            for k in range(0, 11, 5 if LOW else 1):
                t = k / 10
                q = (c - out * 0.1 + UP * 0.15) * (1 - t) ** 2 + (c + out * 0.09 + UP * 0.16) * 2 * t * (1 - t) \
                    + (c + out * 0.16 + UP * 0.05) * t * t
                w = 0.04 - 0.008 * t
                lo = c.z + 0.02 + (0.025 * (t - 0.75) / 0.25 if t > 0.75 else 0.0)
                ch = min(0.016, (q.z - lo) * 0.3)
                for a in (-1, 1):
                    pts += [q + n * a * (w - ch), q + n * a * w - UP * ch]
                    pts += [Vector((q.x, q.y, lo)) + n * a * w] if LOW else [
                        Vector((q.x, q.y, lo + ch)) + n * a * w, Vector((q.x, q.y, lo)) + n * a * (w - ch)]
            shin.append(solid(pts, HULL, 0.004, "sabot"))
            shin.append(box((0.076, 0.28, 0.024), frame(c + out * 0.01 + UP * 0.012, UP, out), DARK) if LOW else
                        taper(c - out * 0.13 + UP * 0.012, c + out * 0.15 + UP * 0.012, 0.085, 0.024, 0.06, 0.024, UP.cross(out),
                              DARK, 0.45, "semelle"))
            if e:
                q = (c - out * 0.1 + UP * 0.15) * 0.2025 + (c + out * 0.09 + UP * 0.16) * 0.495 + (c + out * 0.16 + UP * 0.05) * 0.3025
                shin.append(box((0.06, 0.012, 0.004), frame(Vector((q.x, q.y, c.z + 0.06)) + n * e * 0.0335, n * e, UP), CY, 0.0))
        shin.append(taper(F - out * 0.1 + UP * 0.06, F - out * 0.18 + UP * 0.04, 0.24, 0.1, 0.18, 0.07, n, DARK, name="talon"))
        RIG.append((f"zleg_{pair}_{side}", tuple(H), None, [o for o in thigh if o]))
        RIG.append((f"zshin_{pair}_{side}", tuple(K), f"zleg_{pair}_{side}", [o for o in shin if o]))

piece_colours(7)
if GAME:  # the game mounts its weapon module there (user 22/12: « il faut enlever le canon de base »); after piece_colours, whose tints go by order
    for o in GUN:
        bpy.data.objects.remove(o, do_unlink=True)
done()
