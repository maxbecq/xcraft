"""The Z Mastodonte after its 2D views (xcraft-revues/z/unites-2012/mastodonte/ref: front, side, top; backlog 170, units
21/12): a heavy flying gunship of worn brick-red paint banded with dark grey plates, one band of team blue round its
front. A rounded hull from a blunt snout with two gun barrels to a tapering back; a black glass canopy on top, a
dorsal ridge and two aerials behind it; a long leaf-shaped wing either side rising outward, grey inside, red outside,
cyan strips, a red lamp at each root; two big engine pods low at its sides, a cyan fan in their front; two smaller
engines high at the back, their exhausts glowing (render/unitfx.ts thrusterFx draws the jets in the game).
2.0 long (guns to exhausts), 1.9 across the wings, 0.93 high to the aerials: the 2D's views disagree on its length
(the side view longer, the top view shorter), this one between them.
Usage: Blender -b --factory-startup -P tools/blender/z_mastodonte.py -- <texture dir> <out dir> [game=<dir>]
"""
import math
import os
import random

MODEL, BUDGET = "mastodonte", 200000  # no cut here: tools/blender/z_cut.sh takes it down, its relief baked back
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())

HALO = True
# no grade: contrast about the whole atlas's mean, its black gaps in it, only lightened the paint (user 22/12: « plus clair
# que mon souvenir. Pas suffisamment contrasté »); and matt, as the validated model
GRADE = None
PBR = (0.0, 0.0, 0.9)

# the Drone's copper (v39) and its cab's dark steel, from the inside of one plate of its tile, mirrored seamless
# (xcraft-revues/z/unites-2012/drone/texture-2d/tuile-drone-plaque*.png): no rivet grid, one plate = one piece
PLATE_IMG = "../../unites-2012/drone/texture-2d/tuile-drone-plaque.png"
GREY_IMG = "../../unites-2012/drone/texture-2d/tuile-drone-plaque-gris.png"
RUST = warm(worn(riveted("rouille_masto", PLATE_IMG, (2.5, 1.55, 1.05), 2.0, metal=0.2, rough=0.7, bump=0.12, wear=0.7,
                         bare=(0.78, 0.52, 0.36)), edge=0.008, stain=0.03, streak=0.08, k=4.0), PLATE_IMG, 0.0, 0.5)
DARK = warm(worn(riveted("sombre_masto", GREY_IMG, (0.6, 0.58, 0.56), 2.0, metal=0.3, rough=0.6, bump=0.12, wear=0.6,
                         bare=(0.5, 0.47, 0.43)), stain=0.03, streak=0.08, k=4.0), GREY_IMG, 0.0, 0.5)
STEELC = warm(worn(riveted("acier_masto", GREY_IMG, (0.9, 0.88, 0.86), 2.0, metal=0.45, rough=0.45, bump=0.1, wear=0.9,
                           bare=(0.75, 0.72, 0.68)), 0.003, 0.03, 0.05, k=4.0), GREY_IMG, 0.0, 0.4)
NOIR = plain("noir_masto", (0.015, 0.014, 0.013), rough=0.8)
RED = plain("yeux_masto", (0.25, 0.0, 0.0), rough=0.15)
RED.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (1.0, 0.0, 0.0, 1)
RED.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 1.0
CY = plain("cyan_masto", (0.0, 0.05, 0.08), glow=0.9)
CY.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (0.0, 0.9, 1.0, 1)
# the front reactors' glow inside, its own material so the game can vary its brightness (user 22/12: « une lueur cyan
# à l'intérieur du réacteur dont la variation de luminosité marquera l'activité du réacteur »): reacteur_masto_glow
REACT = plain("reacteur_masto", (0.0, 0.1, 0.14), glow=3.0)
REACT.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (0.1, 0.85, 1.0, 1)
OWN_GLOWS = {RED: ((1.0, 0.0, 0.0), 1.0), CY: ((0.0, 0.9, 1.0), 0.9), REACT: ((0.1, 0.85, 1.0), 1.2)}


for m in (RUST, DARK, STEELC):
    per_piece(m)


def blob(c, r, e=2.6, mat=None, keep=None, grow=1.0, n=(32, 18), name="coque"):
    """A superellipsoid (centre c, semi-axes r, exponent e: 2 an ellipsoid, higher boxier), as the hull of its points;
    keep(p) picks the points kept (a plate cut out of it), grow scales it about c (a plate laid over the base)."""
    def f(a):
        return math.copysign(abs(a) ** (2 / e), a)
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



def taper(p, q, w0, d0, w1, d1, side, mat, ch=0.3, name="plaque"):
    """A chamfered block from p (w0 across along side, d0 deep) to q (w1, d1): a plate narrowing down a limb."""
    p, q = Vector(p), Vector(q)
    d = (q - p).normalized()
    xa = (side - d * side.dot(d)).normalized()
    za = xa.cross(d)
    pts = []
    for c, w, dp in ((p, w0, d0), (q, w1, d1)):
        for a in (-1, 1):
            for b in (-1, 1):
                pts += [c + xa * a * w / 2 + za * b * dp / 2 * (1 - ch), c + xa * a * w / 2 * (1 - ch) + za * b * dp / 2]
    return solid(pts, mat, 0.004, name)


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
    pts = []
    for y, rx, zc, rz in secs:
        for j in range(n):
            u = 2 * math.pi * j / n
            s = f(math.sin(u))
            p = Vector((rx * f(math.cos(u)) * grow, y, zc + rz * s * grow))
            if keep is None or keep(p, s):
                pts.append(p)
    return solid(pts, mat, 0.004, name)


# the 2D's worn brick-red paint, the dark grey plates between its bands, a black glass canopy; both more metallic
# (user 22/12: « peut-être plus métallique »): more metal, less rough, catching the light as steel
PAINT = warm(worn(riveted("peinture_masto", GREY_IMG, (2.9, 0.8, 0.52), 3.0, metal=0.55, rough=0.42, bump=0.12, wear=0.7,
                          bare=(0.6, 0.55, 0.5)), edge=0.008, stain=0.05, streak=0.1, k=4.0), GREY_IMG, 0.15, 0.4)
GREYP = warm(worn(riveted("gris_masto", GREY_IMG, (1.3, 1.22, 1.15), 3.0, metal=0.6, rough=0.4, bump=0.12, wear=0.8,
                          bare=(0.8, 0.76, 0.7)), edge=0.008, stain=0.05, streak=0.1, k=4.0), PLATE_IMG, 0.12, 0.5)
GLASS = plain("verriere_masto", (0.01, 0.012, 0.015), metal=0.6, rough=0.08)
for m in (PAINT, GREYP):
    per_piece(m)


def metallic(m, metal, rough):
    """Steel rather than paint (user 22/12 on the wing): warm() caps the metal at 0.25 and gives each Voronoi cell its
    own tone, which read as marble; here the metal back up, the cells' tones close together, a sharper sheen."""
    N = m.node_tree.nodes
    p = N["Principled BSDF"]
    p.inputs["Metallic"].default_value, p.inputs["Roughness"].default_value = metal, rough
    p.inputs["Specular IOR Level"].default_value = 0.5
    for n in N:
        if n.type == "MAP_RANGE" and abs(n.inputs["To Min"].default_value - 0.7) < 1e-6 and abs(n.inputs["To Max"].default_value - 1.3) < 1e-6:
            n.inputs["To Min"].default_value, n.inputs["To Max"].default_value = 0.92, 1.08


metallic(PAINT, 0.32, 0.36)
metallic(GREYP, 0.4, 0.34)
# less mottled from afar (user 22/12 on V5: « refaire les textures qui font très "mouchetées" plus que métal, de loin »)
# hand-painted tiles after the 2D (user 22/12, choice B: « éviter un aspect tacheté, pas avoir un aspect uni »), by Codex:
# painted brush strokes, gradients, lighter and darker zones, no speckle; made seamless, their broad zones kept (texture-peinte/);
# then dirtier (user on V8: « pas assez sale et réaliste », « trop simple »): grime, rust, chips and runs painted in, after the
# Octopode's tile (sale-*.png); the Mastodonte's red a dull red-brown, not crimson; each tint
# brings the tile's mean to the mean of the 2D's pixels of that colour (lighter steels kept lighter)
PT = "../../unites-2012/mastodonte/texture-peinte/"
# V10 (user 22/12 on V9: « pas encore ça », a new method): two steps by Codex, intermediate textures taken straight from the
# 2D (texture-2etapes/inter-*.png: its red paint, its grey metal, its grime), then the final tiles made from them and the
# 2D (finale-*.png), crisp, the red a dull brick with broad grey worn zones; seamless by an edge band only (no ghosting);
# warm()'s Brightness/Contrast off: its 1.1 c - 0.05 sent the tile's dark linear green and blue to nothing, leaving pure red
# (V9's and V10's crimson) and near-black steels; each tint then brings the tile to the 2D's colour of that part
repaint(PAINT, PT + "finale-peinture-rouge.png", (1.8, 1.45, 1.4), scale=1.2)
repaint(GREYP, PT + "finale-metal-gris.png", (1.6, 1.75, 1.95), scale=1.2)
repaint(DARK, PT + "finale-metal-gris.png", (1.0, 1.1, 1.23), scale=1.2)
repaint(STEELC, PT + "finale-metal-gris.png", (1.78, 1.94, 2.16), scale=1.2)
for m in (PAINT, GREYP, DARK, STEELC):   # the rust and stain mixes in neutral grime: the tile carries the dirt now, and
    for n in m.node_tree.nodes:          # their red-browns had swamped the paint's own colour (V10's crimson)
        if n.type == "MIX" and n.blend_type == "MIX" and not n.inputs[7].links:
            c = tuple(n.inputs[7].default_value)[:3]
            if c[0] > 0.15 and c[0] > 2 * c[1] and c[1] > 1.5 * c[2]:
                n.inputs[7].default_value = (0.07, 0.062, 0.055, 1)
            elif min(c) > 0.45:                  # the worn edges' bare metal: dull grey, not white outlines
                n.inputs[7].default_value = (0.2, 0.19, 0.18, 1)
for m in (PAINT, GREYP, DARK, STEELC):
    for n in m.node_tree.nodes:
        if n.type == "BRIGHTCONTRAST":
            n.inputs["Contrast"].default_value = 0.0
for m in (PAINT, GREYP, DARK, STEELC):   # the box projection's blend narrowed: no two smeared projections on the curves
    for t in [t for t in m.node_tree.nodes if t.type == "TEX_IMAGE"]:
        t.projection_blend = 0.04
for m in (PAINT, GREYP, DARK, STEELC):
    calm(m, keep=1.0, swap=0.0, stains=1.6, wide=2.0)   # dirtier: the grime mixes stronger
for m in (PAINT, GREYP, DARK, STEELC):
    matte(m, edge=0.004)   # paint on a texture, not varnished plastic; crisper worn edges


for m, a in ((PAINT, 0.4), (GREYP, 0.3)):
    painted_sheen(m, a)
# the grey snout a little darker (user 22/12 on V12: « assombrir un peu le nez gris »): the dark steel's own material
# copied, its tint lowered
MUSEAU = DARK.copy()
MUSEAU.name = "museau_masto"
for n in MUSEAU.node_tree.nodes:
    if n.type == "MIX" and n.blend_type == "MULTIPLY" and not n.inputs[7].links:
        n.inputs[7].default_value = (0.7, 0.77, 0.86, 1)
# the canopy painted as dark reflecting glass (user 22/12 on V10: « une peinture de verre sombre réfléchissant »): blue-
# black, its reflections painted in (a pale sky band over the top, a sharp streak), matte, so the bake keeps them
# V12 (user 22/12 on V11: « la verrière du cockpit n'est pas suffisamment visible. Mettre du verre turquoise à la manière du
# centre de recherches »): the Research Centre's cyan glass (z_centrerecherche.py, 0.5 0.88 0.94), opaque here so the bake
# keeps it, deeper at its foot, faintly lit from within, its reflections painted in
p = GLASS.node_tree.nodes["Principled BSDF"]
p.inputs["Base Color"].default_value = (0.09, 0.42, 0.48, 1)
p.inputs["Metallic"].default_value, p.inputs["Roughness"].default_value = 0.0, 0.3
p.inputs["Emission Color"].default_value, p.inputs["Emission Strength"].default_value = (0.0, 0.5, 0.62, 1), 0.25
painted_sheen(GLASS, 0.6, (0.55, 0.9, 0.95), 2.2)
UP = Vector((0, 0, 1))
Y = Vector((0, 1, 0))


# ---------------------------------------------------------------- the hull: y -0.66 (the snout) to 0.92, z 0.17 to 0.67
# after the 2D's side view (its top line rising from the snout to the canopy) and front view (its width); slimmer and
# drawn out at both ends (user 21/12: « silhouette plus effilée »); taller, its width kept (user 21/12: « rendre la
# carlingue un peu plus haute avec la même largeur »); its top line hollowed from the snout to the canopy, less bulging
# (« creuser un peu la courbe et qu'elle soit un petit peu moins bombée »); each section (y, half width, bottom, top)
E = 2.2
PI = math.pi
# its top line in front of the band rounded out again, a little (user 22/12 on V5: « bomber un peu plus la carlingue »)
SECS = ((-0.66, 0.07, 0.25, 0.355), (-0.56, 0.13, 0.22, 0.405), (-0.38, 0.19, 0.195, 0.462), (-0.1, 0.225, 0.18, 0.535),
        (0.25, 0.22, 0.175, 0.67), (0.52, 0.18, 0.18, 0.64), (0.74, 0.12, 0.22, 0.56), (0.92, 0.05, 0.27, 0.47))
HULL = tuple((y, rx, (b + t) / 2, (t - b) / 2) for y, rx, b, t in SECS)


def sec_at(y):
    y = min(max(y, HULL[0][0]), HULL[-1][0])
    for s0, s1 in zip(HULL, HULL[1:]):
        if y <= s1[0]:
            t = (y - s0[0]) / (s1[0] - s0[0])
            return tuple(a + (b - a) * t for a, b in zip(s0, s1))
    return HULL[-1]


FINE = [sec_at(HULL[0][0] + k * 0.015) for k in range(int((HULL[-1][0] - HULL[0][0]) / 0.015) + 1)] + [HULL[-1]]
for s0, s1 in () if LOW else zip(HULL, HULL[1:]):  # the base in pieces: one hull over all would fill the hollowed top line
    loft((s0, s1), DARK, e=E, n=48, grow=0.995, name="coque")


def f(a):
    return math.copysign(abs(a) ** (2 / E), a)


def u_of(s):
    return math.asin(math.copysign(abs(s) ** (E / 2), s))


def surf(y, u, grow=1.0):
    """The point of the hull's right half at y, at the angle u round its section (0 the side, pi/2 the top)."""
    _, rx, zc, rz = sec_at(y)
    return Vector((rx * f(math.cos(u)) * grow, y, zc + rz * f(math.sin(u)) * grow))


SWEEP = 0.45  # the plates' joints swept back from the spine (user 21/12, the top view: « la séparation entre les
# plaques doit suivre cette forme pour donner un look plus aérodynamique »): a chevron pointing forward


def cut_y(Y, u, grow, sweep=SWEEP):
    """Where, at the angle u, the joint swept back from Y (on the spine) crosses the hull; sweep 0: a straight joint."""
    lo, hi = HULL[0][0], HULL[-1][0]
    if Y <= lo:
        return lo
    if Y >= hi:
        return hi
    for _ in range(40):
        m = (lo + hi) / 2
        if m - sweep * surf(m, u, grow).x < Y:
            lo = m
        else:
            hi = m
    return (lo + hi) / 2


def plate(Y0, Y1, u0, u1, mat, name, grow=1.025, nu=24, gap=0.006, sw=(SWEEP, SWEEP)):
    """The right and left halves of the plate between the swept joints Y0 and Y1 and the angles u0 and u1, a groove
    left between it and its neighbours (user 22/12 on V10: « rendre la séparation des plaques de métal plus visible »):
    gap off each joint and side, the dark hull under it showing; none along the spine. sw: each joint's sweep. u0, u1
    may be functions of y (an edge at a set height: uz()). LOW: none but the lights, the plates painted on the one skin
    below (user 22/12: « des trous sur le dessus de la carlingue »: the cut had torn the plates into the hull under them)."""
    if LOW and mat is not CY:
        return
    Y0, Y1 = Y0 + gap, Y1 - gap
    du = gap / 0.2
    f0 = u0 if callable(u0) else (lambda y, c=u0: c)
    f1 = u1 if callable(u1) else (lambda y, c=u1: c)

    def ua(y):
        a = f0(y)
        return a + du if a > -math.pi / 2 + 1e-6 else a

    def ub(y):
        b = f1(y)
        return b - du if b < math.pi / 2 - 1e-6 else b
    for sx in (-1, 1):
        pts = []
        for k in range(nu + 1):
            def u_(y):
                return ua(y) + (ub(y) - ua(y)) * k / nu
            ya, yb = cut_y(Y0, u_(Y0), grow, sw[0]), cut_y(Y1, u_(Y1), grow, sw[1])
            ys = [ya] + [q[0] for q in FINE if ya < q[0] < yb] + [yb]
            for y in ys:
                p = surf(y, u_(y), grow)
                pts.append(Vector((sx * p.x, p.y, p.z)))
        solid(pts, mat, 0.001, name)


def uz(z, grow=1.025):
    """The edge at the height z on the hull's side: the angle there, as a function of y."""
    def g(y):
        _, rx, zc, rz = sec_at(y)
        return u_of(max(-1.0, min(1.0, (z - zc) / (rz * grow))))
    return g


if LOW:
    shell([[Vector((rx * f(math.cos(u)) * 1.018, y, zc + rz * f(math.sin(u)) * 1.018)) for u in [2 * PI * k / 40 for k in range(40)]]
           for y, rx, zc, rz in FINE[::3] + FINE[-1:]], GREYP, "coque")

# the 2D's bands: red plates round the snout, the team blue band, red plates down the back and sides, dark grey low on
# the flanks and under the belly
BAND = (-0.2, -0.06)
U_MID, U_LOW = u_of(-0.1), u_of(-0.75)
# V12 (user 22/12 on V11): the band straight seen from above, its four cyan bars gone (« rendre le bandeau bleu droit.
# Enlever les 4 traits cyans »); on the side it stops a little above the flank's joint and turns back along the side to
# the wing, a cyan line sunk along that horizontal part (« arrêter ici le trait bleu et le faire aller à l'arrière jusqu'à
# l'aile. Mettre un trait cyan en renfoncement sur cette partie horizontale »)
U_B0, U_B1 = u_of(0.26), u_of(0.6)          # the band's horizontal part, from its foot up, where it leaves the band
# V13 (user 22/12 on V12: « la partie latérale du bandeau bleu doit être parfaitement horizontale vue latéralement. Elle
# doit être alignée sur le point haut du bandeau actuel »): that part between two set heights, its top that of the old
# one where it left the band, the band's foot at its foot
G = 1.013                                    # the band in a shallow recess of the hull
Z_HI, Z_LO = surf(BAND[1], U_B1, G).z, surf(BAND[1], U_B0, G).z
Z_C = (Z_LO + (Z_HI - Z_LO) * 0.42, Z_LO + (Z_HI - Z_LO) * 0.58)   # its cyan line
ST = (0.0, 0.0)
plate(-9, -0.4, U_MID, math.pi / 2, PAINT, "dos")
plate(-9, -0.4, U_LOW, U_MID, GREYP, "flanc_bas")
plate(-0.4, BAND[0], U_MID, math.pi / 2, PAINT, "dos", sw=(SWEEP, 0.0))
plate(-0.4, BAND[0], U_LOW, U_MID, GREYP, "flanc_bas", sw=(SWEEP, 0.0))
plate(BAND[0], BAND[1], uz(Z_LO, G), math.pi / 2, BLUE, "dos", G, gap=0.002, sw=ST)
plate(BAND[0], BAND[1], U_MID, uz(Z_LO), PAINT, "dos", sw=ST)
plate(BAND[0], BAND[1], U_LOW, U_MID, GREYP, "flanc_bas", sw=ST)
plate(BAND[1], 0.2, uz(Z_HI), math.pi / 2, PAINT, "dos", sw=(0.0, SWEEP))
plate(BAND[1], 0.2, uz(Z_C[1], G), uz(Z_HI, G), BLUE, "dos", G, 12, 0.002, sw=(0.0, SWEEP))
plate(BAND[1], 0.2, uz(Z_C[0], G), uz(Z_C[1], G), CY, "bande_cyan", 1.026 if LOW else G - 0.006, 6, 0.0, sw=(0.0, SWEEP))
plate(BAND[1], 0.2, uz(Z_LO, G), uz(Z_C[0], G), BLUE, "dos", G, 12, 0.002, sw=(0.0, SWEEP))
plate(BAND[1] - 0.01, 0.2, uz(Z_C[0] - 0.006, G), uz(Z_C[1] + 0.006, G), NOIR, "creux", G - 0.008, 6, 0.0, sw=(0.0, SWEEP))
plate(BAND[1], 0.2, U_MID, uz(Z_LO), PAINT, "dos", sw=(0.0, SWEEP))
plate(BAND[1], 0.2, U_LOW, U_MID, GREYP, "flanc_bas", sw=(0.0, SWEEP))
for y0, y1 in ((0.2, 0.55), (0.55, 9)):
    plate(y0, y1, U_MID, math.pi / 2, PAINT, "dos")
    plate(y0, y1, U_LOW, U_MID, GREYP, "flanc_bas")
for y0, y1, sw in ((-9, -0.4, (SWEEP, SWEEP)), (-0.4, BAND[0], (SWEEP, 0.0)), (BAND[0], BAND[1], ST),
                   (BAND[1], 0.2, (0.0, SWEEP)), (0.2, 0.55, (SWEEP, SWEEP)), (0.55, 9, (SWEEP, SWEEP))):
    plate(y0, y1, -math.pi / 2, U_LOW, GREYP, "ventre", sw=sw)
# the cyan strips on the flanks sunk in a dark lip, following the hull's curve (user 22/12 on V12: « ce trait cyan doit
# être dans un renfoncement et suivre la courbe de la carlingue »): the light just over the paint, the lip proud round it
for y, ua, ub in ((-0.38, u_of(-0.2), u_of(0.36)), (0.05, u_of(-0.3), uz(Z_LO - 0.02)(0.05))):
    du = 0.04
    plate(y - 0.006, y + 0.006, ua, ub, CY, "trait_cyan", 1.03 if LOW else 1.026, 8, 0.0, ST)
    for a, b in ((y - 0.013, y - 0.006), (y + 0.006, y + 0.013)):
        plate(a, b, ua - du, ub + du, DARK, "levre", 1.036, 8, 0.0, ST)
    for a, b in ((ua - du, ua), (ub, ub + du)):
        plate(y - 0.006, y + 0.006, a, b, DARK, "levre", 1.036, 2, 0.0, ST)


def top_z(y):
    return surf(y, math.pi / 2, 1.025).z


for y, w in ((-0.47, 0.12), (-0.02, 0.1), (0.6, 0.08)):                       # vents
    box((w, 0.06, 0.012), at(0, y, top_z(y)), DARK, 0.003)
    for k in range(3):
        box((w - 0.02, 0.006, 0.006), at(0, y - 0.018 + k * 0.018, top_z(y) + 0.008), STEELC, 0.001)
for y in (-0.3, 0.12):                                                        # cyan slots on the spine
    box((0.07, 0.025, 0.01), at(0, y, top_z(y) + 0.002), CY, 0.002)

# the canopy: black glass in a dark frame, a dorsal ridge behind it to the two aerials
# lowered and drawn out (user 22/12: « abaisser le cockpit qui doit être davantage dans la continuité aérodynamique de
# la carlingue »): its top flush with the hull, its glass just above it, longer
CZ = 0.588
blob((0, 0.28, CZ), (0.1, 0.3, 0.088), 2.6, DARK, name="cadre")
blob((0, 0.28, CZ + 0.016), (0.085, 0.28, 0.084), 2.4, GLASS, lambda p: p.z > CZ + 0.04, 1.0, (48, 24), "verriere")
for y in (0.16, 0.36):
    ring(0.09, 0.006, frame((0, y, CZ + 0.02), Y), DARK, 24, (1, 1.15, 1))
blob((0, 0.66, 0.6), (0.06, 0.24, 0.05), 3.0, PAINT, name="crete")
for sx in (-1, 1):
    rod((sx * 0.06, 0.72, 0.6), (sx * 0.06, 0.72, 0.7), 0.016, DARK, 10, 0.003)
    rod((sx * 0.06, 0.72, 0.7), (sx * 0.06, 0.72, 0.83), 0.006, DARK, 8, 0.0, 0.002)
    ring(0.018, 0.005, at(sx * 0.06, 0.72, 0.68), STEELC, 12)

# ---------------------------------------------------------------- the guns: a block in the snout, two barrels
blob((0, -0.64, 0.28), (0.13, 0.1, 0.1), 3.0, MUSEAU, name="museau")
_before = set(bpy.data.objects)
for sx in (-1, 1):
    x = sx * 0.06
    cyl(0.055, 0.12, frame((x, -0.77, 0.27), Y), MUSEAU, 24, 0.008)
    cyl(0.042, 0.3, frame((x, -0.93, 0.27), Y), STEELC, 24, 0.004)
    for y in (-0.85, -1.0):
        cyl(0.049, 0.03, frame((x, y, 0.27), Y), DARK, 24, 0.004)
    cyl(0.028, 0.02, frame((x, -1.08, 0.27), Y), NOIR, 16, 0.0)
GUN = set(bpy.data.objects) - _before

# ---------------------------------------------------------------- the wings: a long leaf either side, rising outward,
# a grey inner panel, a red outer one, a red leading edge behind; cyan strips; a red lamp at each root
def leaf(t):
    """The wing's outline at t (0 root, 1 tip): x, its front and back edges, its height, its thickness."""
    x = 0.22 + 0.8 * t
    c, h = 0.42 + 0.15 * t, 0.26 * max(0.0, 1 - t ** 2.5) ** 0.5 + 0.01     # a leaf swept back, its tip rounded
    front, back = c - h, c + h
    return x, front, back, 0.45 + 0.28 * t, 0.11 * (1 - 0.55 * t)


PITCH = 0.2  # the wing's back edge higher than its front (the 2D's side view): its top shows from the front


def rise(t, y):
    """The wing's slope front to back, the same all along the span: a share of the chord, it stood the narrowing tip on
    edge (user 22/12: « ça devrait remonter, mais c'est visiblement tordu »)."""
    return PITCH * (0.5 + (y - (0.42 + 0.15 * t)) / 0.54)


def wing(sx, t0, t1, f0, f1, mat, name, thick=1.12, nt=16, nf=6):
    """The part of the wing between spans t0 and t1 and between f0 and f1 of its chord (front to back): a closed
    shell over a grid, following its twisted top (a convex hull would bulge over it and swallow the plates on it)."""
    import bmesh
    bm = bmesh.new()
    grid = {}
    for i in range(nt + 1):
        t = t0 + (t1 - t0) * i / nt
        x, fr, bk, z, th = leaf(t)
        for k in range(nf + 1):
            f = f0 + (f1 - f0) * k / nf
            y = fr + (bk - fr) * f
            for j, dz in enumerate((th * thick / 2, -th * thick / 2)):
                grid[i, k, j] = bm.verts.new((sx * x, y, z + rise(t, y) + dz * (1 - 0.6 * abs(2 * f - 1))))
    for j in (0, 1):
        for i in range(nt):
            for k in range(nf):
                q = [grid[i, k, j], grid[i + 1, k, j], grid[i + 1, k + 1, j], grid[i, k + 1, j]]
                bm.faces.new(q if j else q[::-1])
    ring_ = [(i, 0) for i in range(nt)] + [(nt, k) for k in range(nf)] + [(i, nf) for i in range(nt, 0, -1)] + [(0, k) for k in range(nf, 0, -1)]
    for (a1, b1), (a2, b2) in zip(ring_, ring_[1:] + ring_[:1]):
        bm.faces.new((grid[a1, b1, 0], grid[a2, b2, 0], grid[a2, b2, 1], grid[a1, b1, 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    return finish(o, mat, 0.004)


for sx in (-1, 1):
    if LOW:                     # one skin, its plates painted
        wing(sx, 0.0, 1.0, 0.0, 1.0, DARK, "aile", 1.1, nt=32, nf=8)
    else:
        wing(sx, 0.0, 1.0, 0.0, 1.0, DARK, "aile", 1.0, nt=48)
        wing(sx, 0.02, 0.513, 0.06, 0.712, GREYP, "aile_gris")                  # flush, a hair apart
    # the tip (user 22/12 on V11: « la texture du bout des ailes n'est pas bien rendue »): the plates stopped short of the
    # point, where the chord closes to nothing and they and the wing under them broke through each other in a saw edge;
    # finer along the span there, the wing's dark rim round the tip
    if not LOW:
        wing(sx, 0.517, 0.93, 0.06, 0.712, PAINT, "aile_rouge", nt=32)
        wing(sx, 0.02, 0.93, 0.718, 0.97, PAINT, "aile_bord", nt=48)
    # the cyan lights set into the plates (user 22/12 on V10: « bien intégrés à la structure de l'aile, elles semblent
    # flotter à part »): long slots along the span on the plates' own top, in its slope, each in a dark lip sunk to it
    def wtop(t, f, thick=1.12):
        x, fr, bk, z, th = leaf(t)
        y = fr + (bk - fr) * f
        return Vector((sx * x, y, z + rise(t, y) + th * thick / 2 * (1 - 0.6 * abs(2 * f - 1))))
    for t, fz in ((0.27, 0.38), (0.75, 0.38)):
        p = wtop(t, fz)
        span = (wtop(t + 0.01, fz) - wtop(t - 0.01, fz)).normalized()
        n = (wtop(t, fz + 0.01) - wtop(t, fz - 0.01)).cross(span).normalized()
        if n.z < 0:
            n = -n
        box((0.03, 0.17, 0.012), frame(p - n * 0.0045, n, span), DARK, 0.002)
        box((0.012, 0.15, 0.012), frame(p - n * 0.0028, n, span), CY, 0.001)
    box((0.07, 0.06, 0.08), at(sx * 0.25, 0.14, 0.54), DARK, 0.01)
    box((0.03, 0.01, 0.03), at(sx * 0.26, 0.108, 0.54), RED, 0.003)
    box((0.09, 0.5, 0.1), at(sx * 0.23, 0.42, 0.54), DARK, 0.02)              # the wing's root box

# ---------------------------------------------------------------- the engines: two big pods low at the sides, a fan in
# front glowing cyan; two smaller ones high at the back; struts and pipes between
def tube(r0, r1, y0, y1, x, z, mat, n=32):
    """An open duct round Y from y0 to y1, outer radius r0, inner r1: hollow, nothing inside it."""
    import bmesh
    bm = bmesh.new()
    loops = [[bm.verts.new((x + r * math.cos(2 * math.pi * k / n), y, z + r * math.sin(2 * math.pi * k / n))) for k in range(n)]
             for r, y in ((r0, y0), (r0, y1), (r1, y1), (r1, y0))]
    for a, b in zip(loops, loops[1:] + loops[:1]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new("conduit")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("conduit", me)
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    return finish(o, mat, 0.004, True)


# (22/12: « La texture du réacteur sera à refaire »: the Coléoptère's engine tile, plates and pipes, in place of the
# Mistral one, whose pale rims smeared into white stripes in game; the rings are now the drum's own)
SKIN_IMG = "../../unites-2012/coleoptere/texture-reacteur/tuile-reacteur-raccord.png"


def skin(name, r, xc, zc):
    """The engines' technical skin (user 22/12: « faire générer par Mistral une texture pour les réacteurs pour leur
    donner cette décoration technique, en lui donnant la référence 2D de profil »): a Mistral image of an engine's
    unrolled skin, mirrored into a tile, wrapped round the pod (centre xc, zc, either side) rather than box-projected,
    its bands running round it; once round the pod, a tile 1.5 pi r long."""
    m = worn(riveted(name, SKIN_IMG, (2.0, 1.85, 1.7), 1.0, metal=0.35, rough=0.5, bump=0.25, wear=0.7,
                     bare=(0.55, 0.53, 0.5)), stain=0.03, streak=0.06, k=4.0)
    N, L = m.node_tree.nodes, m.node_tree.links
    t = next(n for n in N if n.type == "TEX_IMAGE" and n.image and n.image.filepath.endswith("tuile-reacteur-raccord.png"))
    for l in list(t.inputs["Vector"].links):
        L.remove(l)
    t.projection = "FLAT"
    co = N.new("ShaderNodeTexCoord")
    sp = N.new("ShaderNodeSeparateXYZ")
    L.new(co.outputs["Object"], sp.inputs["Vector"])

    def op(kind, a, b=None):
        n = N.new("ShaderNodeMath")
        n.operation = kind
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                L.new(v, n.inputs[i])
        return n.outputs[0]
    ax = op("SUBTRACT", op("ABSOLUTE", sp.outputs["X"]), xc)
    az = op("SUBTRACT", sp.outputs["Z"], zc)
    u = op("ADD", op("DIVIDE", op("ARCTAN2", az, ax), 2 * math.pi), 0.5)
    v = op("DIVIDE", sp.outputs["Y"], 1.5 * math.pi * r)
    cb = N.new("ShaderNodeCombineXYZ")
    L.new(u, cb.inputs["X"])
    L.new(v, cb.inputs["Y"])
    L.new(cb.outputs["Vector"], t.inputs["Vector"])
    return matte(m, edge=0.004)


def pod(c, r, y0, y1, mat, bands, face=True):
    x, z = c
    if not face:
        cyl(r, y1 - y0, frame((x, (y0 + y1) / 2, z), Y), mat, 32, 0.012)
        for y, m in bands:
            cyl(r * 1.04, 0.06, frame((x, y, z), Y), m, 32, 0.008)
        return
    # hollow (user 21/12: « les réacteurs doivent être creux. On doit voir juste les pales et puis derrière c'est le
    # vide »): an open duct, steel blades round a hub a little way in; behind them now the cyan glow (22/12): the
    # duct's wall lit and a lit disc, the core round the hub
    # its rings really raised, in one turned drum (user 22/12: « mettre des anneaux en relief sans démultiplier le nombre
    # de triangles »): few sides in game (LOW), the steps' own shape; between them, in the full model only, fine grooves
    big = r > 0.1
    n = (16 if big else 14) if LOW else 64
    up, half = r * 1.07, 0.03 if big else 0.026
    # its front drawn in, as the 2D's side view (user 22/12: « on perd juste le léger rétrécissement aérodynamique du début
    # du réacteur »): a rounded nose narrowing to the lip, the duct with it
    nose = 0.066 if big else 0.05
    prof, y = [(DARK, [(y0, r * 0.8), (y0, r * 0.86), (y0 + nose * 0.18, r * 0.915)]),
               (mat, [(y0 + nose * 0.18, r * 0.915), (y0 + nose * 0.55, r * 0.97), (y0 + nose, r)])], y0 + nose
    for yb, m in bands:
        gr = [y + (yb - half - y) * k for k in (0.33, 0.66)] if not LOW and yb - half - y > 0.05 else []
        line = [(y, r)]
        for g in gr:
            line += [(g - 0.003, r), (g - 0.003, r * 0.965), (g + 0.003, r * 0.965), (g + 0.003, r)]
        prof.append((mat, line + [(yb - half, r)]))
        e = 0.0 if LOW else 0.004
        prof.append((m, [(yb - half, r), (yb - half, up - e), (yb - half + e, up), (yb + half - e, up), (yb + half, up - e), (yb + half, r)] if e else
                     [(yb - half, r), (yb - half, up), (yb + half, up), (yb + half, r)]))
        y = yb + half
    prof.append((mat, [(y, r), (y1, r * 0.95)]))
    prof.append((DARK, [(y1, r * 0.95), (y1, r * 0.84), (y0 + nose, r * 0.86), (y0, r * 0.8)]))
    turned(prof, x, z, n)
    yb = y0 + 0.1
    blades(x, yb, z, r, 12, STEELC)
    # (the lit wall and disc: bare strips)
    turned([(REACT, [(y1 - 0.06, r * 0.8), (yb + 0.05, r * 0.8)]), (REACT, [(yb + 0.07, r * 0.2), (yb + 0.07, r * 0.8)][::-1])], x, z, 12 if big else 10)
    if LOW:
        turned([(STEELC, [(yb - 0.035 - r * 0.2, r * 0.05), (yb - 0.05, r * 0.16), (yb + 0.035, r * 0.2)])], x, z, 8)
        return
    cyl(r * 0.2, 0.07, frame((x, yb, z), Y), STEELC, 16, 0.004)
    ball(r * 0.17, (x, yb - 0.035, z), STEELC, 12, (1, 1.3, 1))


SKIN_BIG, SKIN_SMALL = skin("peau_reacteur", 0.13, 0.37, 0.19), skin("peau_reacteur_arr", 0.085, 0.34, 0.4)
for sx in (-1, 1):
    pod((sx * 0.37, 0.19), 0.13, -0.22, 0.46, SKIN_BIG, ((-0.12, STEELC), (0.12, PAINT), (0.3, PAINT), (0.42, STEELC)))
    # its cyan strip sunk in a dark lip (user 22/12 on V12: « ce trait cyan doit être dans un renfoncement »)
    n = Vector((sx * 0.1265, 0, 0.03)).normalized()
    c = Vector((sx * 0.37, 0.0, 0.19)) + n * 0.13
    box((0.012, 0.1, 0.004), frame(c + n * 0.0005, n, Y), CY, 0.0)
    side = Y.cross(n).normalized()
    for d, size in ((side * 0.0095, (0.007, 0.114, 0.012)), (-side * 0.0095, (0.007, 0.114, 0.012)),
                    (Y * 0.0535, (0.026, 0.007, 0.012)), (-Y * 0.0535, (0.026, 0.007, 0.012))):
        box(size, frame(c + d, n, Y), DARK, 0.0 if LOW else 0.001)
    box((0.16, 0.3, 0.08), at(sx * 0.27, 0.1, 0.26), DARK, 0.0 if LOW else 0.015)            # the strut to the hull
    pod((sx * 0.34, 0.4), 0.085, 0.62, 0.98, SKIN_SMALL, ((0.7, PAINT), (0.92, STEELC)))
    cyl(0.07, 0.01, frame((sx * 0.34, 0.985, 0.4), Y), NOIR, 14 if LOW else 24, 0.0)        # the exhaust, dark
    box((0.14, 0.24, 0.08), at(sx * 0.22, 0.78, 0.4), DARK, 0.0 if LOW else 0.012)
    for k in range(3):
        rod((sx * (0.12 + k * 0.04), 0.5, 0.2), (sx * (0.16 + k * 0.04), 0.78, 0.3), 0.012, NOIR, 8, 0.0)
blob((0, 0.15, 0.2), (0.2, 0.45, 0.06), 3.0, DARK, name="ventre")
for y in (-0.1, 0.1, 0.3, 0.5):
    rod((-0.18, y, 0.17), (0.18, y, 0.17), 0.016, STEELC, 10, 0.002)

piece_colours(5)
if GAME:  # its weapon module takes the nose gun's place (user 22/12; render/units.ts NOSE_MOUNTS); after piece_colours, whose tints go by order
    for o in GUN:
        bpy.data.objects.remove(o, do_unlink=True)
done()
