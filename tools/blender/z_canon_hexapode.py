"""The twin gun the Z Hexapode carried on its back up to its V3, kept for the redesign of the Z weapons (user 22/12:
« garde de côté le modèle 3D de ce canon, on pourra le recycler »; point 475): not in the game. Its foot at the origin.
Usage: Blender -b --factory-startup -P tools/blender/z_canon_hexapode.py -- <texture dir> <out dir> [game=<dir>]
"""
import math
import os

MODEL, BUDGET = "canon-hexapode", 200000
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())

HALO = True
GRADE = None
PBR = (0.0, 0.0, 0.9)

BRONZE = "../../unites-2012/octopode/texture-peinte/peint-manchon-bronze.png"
GRIS = "../../unites-2012/mastodonte/texture-peinte/finale-metal-gris.png"
GRIS_ROUILLE = "../../unites-2012/octopode/texture-peinte/peint-net-coque-gris-rouille.png"


def paint(name, img, tint):
    m = warm(worn(riveted(name + "_hexa", img, tint, 2.0, metal=0.3, rough=0.6, bump=0.12, wear=0.7, bare=(0.75, 0.72, 0.68)),
                  edge=0.008, stain=0.04, streak=0.08, k=4.0), img, 0.0, 0.5)
    per_piece(m)
    return painted(m, img, tint)


RUST = paint("cuivre", BRONZE, (0.64, 0.66, 0.66))
HULLG = paint("coque", GRIS_ROUILLE, (0.6, 0.59, 0.61))
LIMB = paint("pattes", BRONZE, (0.6, 0.65, 0.68))
DARK = paint("sombre", GRIS, (0.46, 0.44, 0.43))
STEELC = paint("acier", GRIS, (0.88, 0.8, 0.74))
GUN = paint("canon", GRIS, (0.55, 0.53, 0.52))
BLUEP = paint("bleu", GRIS, (0.12, 1.0, 8.0))
NOIR = plain("noir_hexa", (0.01, 0.01, 0.01), rough=0.9)
NOIR.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0.0
RED = plain("yeux_hexa", (0.25, 0.0, 0.0), rough=0.15)
RED.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (1.0, 0.0, 0.0, 1)
RED.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 1.0
CY = plain("cyan_hexa", (0.0, 0.05, 0.08), glow=0.9)
CY.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (0.0, 0.9, 1.0, 1)
OWN_GLOWS = {RED: ((1.0, 0.0, 0.0), 1.0), CY: ((0.0, 0.9, 1.0), 0.9)}
A = Vector((0, -1, 0))


def sections(sect):
    """The points of a segment: (y, [(x, z), ...]) its right half round from the top, mirrored."""
    return [Vector((sx * x, y, z)) for y, sec in sect for x, z in sec for sx in (-1, 1)]


def plated(pts, xt, zs, cuts, mats, zmin, core=None):
    """A segment: a dark core under plates in rings round it. xt: the back strip's half width; zs: the lines between
    the rows down each flank; cuts: each row's own cuts along Y (the back's first); mats: each row's plates."""
    solid(pts, DARK, 0.004, "coque")
    rows = [((Xp, -xt), (-Xp, -xt), (Zp, zs[0] - 0.02))]
    for sx in (-1, 1):
        lines = [None] + list(zs) + [zmin]
        for i in range(len(zs) + 1):
            rows.append(((Xp * sx, xt), (Zp, lines[i + 1])) + (((-Zp, -lines[i]),) if lines[i] else ()))
    per = len(zs) + 1
    for r_, planes in enumerate(rows):
        k = 0 if r_ == 0 else 1 + (r_ - 1) % per
        cs, ms = cuts[k], mats[k]
        for i, mat in enumerate(ms):
            if mat:
                skin(pts, [*planes, *([cs[i - 1]] if i else []), *([before(cs[i])] if i < len(cs) else [])], mat, 0.007, 0.0014)


# ---------------------------------------------------------------- the turret: a pedestal, a chamfered body, twin guns
TY = 0.067
cyl(0.128, 0.022, at(0, TY, 0.664), DARK, 36, 0.004)
cyl(0.116, 0.022, at(0, TY, 0.682), LIMB, 36, 0.004)
for k in range(12):
    a = k * math.pi / 6
    box((0.022, 0.012, 0.012), frame((0.117 * math.cos(a), TY + 0.117 * math.sin(a), 0.682), Vector((math.cos(a), math.sin(a), 0))), DARK, 0.002)
cyl(0.082, 0.04, at(0, TY, 0.708), DARK, 28, 0.004)
BODY = [Vector((sx * x, y, z)) for sx in (-1, 1) for y, k in ((-0.045, 0.86), (-0.015, 1.0), (0.2, 1.0), (0.235, 0.84))
        for x, z in ((0.065 * k, 0.808 + 0.083 * k), (0.112 * k, 0.808 + 0.045 * k), (0.115 * k, 0.808 - 0.04 * k), (0.07 * k, 0.808 - 0.083 * k))]
plated(BODY, 0.058, (0.845,), [[cut(0.09, 0.9, 0)], [cut(0.12, 0.86, 0)], [cut(0.065, 0.8, 0)]],
       [[HULLG, HULLG], [HULLG, RUST], [HULLG, RUST]], 0.735)
onto = surface_of(BODY)
for sx in (-1, 1):
    light(onto, (sx * 0.09, 0.08, 0.872), (sx, 0, 0.8), 0.1, 0.014)
    q, n = onto((sx * 0.5, 0.075, 0.79), (-sx, 0, 0))
    box((0.1, 0.04, 0.008), frame(q + n * 0.009, n, Zp), HULLG, 0.003)
    for z in (0.775, 0.835):                                           # rear drums
        cyl(0.021, 0.024, frame((sx * 0.05, 0.236, z), Yp), DARK, 18, 0.003)
        cyl(0.012, 0.03, frame((sx * 0.05, 0.236, z), Yp), STEELC, 14, 0.003)
box((0.05, 0.05, 0.012), at(0.02, 0.17, 0.897), DARK, 0.003)
cyl(0.013, 0.022, at(0.02, 0.17, 0.908), STEELC, 14, 0.003)
GZ = 0.787
box((0.17, 0.03, 0.1), at(0, -0.05, GZ), DARK, 0.012)
for sx in (-1, 1):
    x = sx * 0.049
    for r, y0, y1, mat in ((0.045, -0.04, -0.085, DARK), (0.04, -0.075, -0.105, STEELC), (0.0335, -0.1, -0.165, LIMB), (0.027, -0.16, -0.21, DARK),
                           (0.0195, -0.2, -0.45, GUN), (0.0265, -0.44, -0.5, LIMB)):
        cyl(r, y0 - y1, frame((x, (y0 + y1) / 2, GZ), A), mat, 24, 0.003)
    for y in (-0.185, -0.225, -0.435):
        ring(0.0215 if y < -0.2 else 0.027, 0.004, frame((x, y, GZ), A), STEELC, 20)
    ring(0.0205, 0.0055, frame((x, -0.5, GZ), A), LIMB, 20)
    cyl(0.0155, 0.006, frame((x, -0.4995, GZ), A), NOIR, 18, 0.0)

for o in bpy.data.objects:  # its foot at the origin
    if o.type == "MESH" and not o.parent:
        o.matrix_world = Matrix.Translation((0, -TY, -0.653)) @ o.matrix_world
piece_colours()
done()
