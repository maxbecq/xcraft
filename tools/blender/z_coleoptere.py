"""The Z Coléoptère after its 2D views (xcraft-revues/z/unites-2012/coleoptere/ref: front, side, top; backlog 170, units
21/12): a flying beetle of worn ochre paint and dark grey steel. A long fuselage striped in team blue (two stripes down
its back, one down each flank), a dark grey nose cap with a four-barrelled gun, four red lamps on its back; two short
wings slightly drooping at their tips, a blue stripe along them, red lamps on their front edge; a ducted fan hung under
each, lit cyan; two engines at the back, their exhausts glowing (the game draws their jets).
1.6 long (gun to exhausts), 1.34 across the wings, 0.51 high: the 2D's side view is longer, its top view shorter, this
one between them.
Usage: Blender -b --factory-startup -P tools/blender/z_coleoptere.py -- <texture dir> <out dir> [game=<dir>]
"""
import math
import os
import random

MODEL, BUDGET = "coleoptere", 200000  # no cut here: tools/blender/z_cut.sh takes it down, its relief baked back
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())

HALO = True
GRADE = None  # no grade and matt: see z_mastodonte.py
PBR = (0.0, 0.0, 0.9)

# the Drone's copper (v39) and its cab's dark steel, from the inside of one plate of its tile, mirrored seamless
# (xcraft-revues/z/unites-2012/drone/texture-2d/tuile-drone-plaque*.png): no rivet grid, one plate = one piece
PLATE_IMG = "../../unites-2012/drone/texture-2d/tuile-drone-plaque.png"
GREY_IMG = "../../unites-2012/drone/texture-2d/tuile-drone-plaque-gris.png"
RUST = warm(worn(riveted("rouille_coleo2", PLATE_IMG, (2.5, 1.55, 1.05), 2.0, metal=0.2, rough=0.7, bump=0.12, wear=0.7,
                         bare=(0.78, 0.52, 0.36)), edge=0.008, stain=0.03, streak=0.08, k=4.0), PLATE_IMG, 0.0, 0.5)
DARK = warm(worn(riveted("sombre_coleo2", GREY_IMG, (0.6, 0.58, 0.56), 2.0, metal=0.3, rough=0.6, bump=0.12, wear=0.6,
                         bare=(0.5, 0.47, 0.43)), stain=0.03, streak=0.08, k=4.0), GREY_IMG, 0.0, 0.5)
STEELC = warm(worn(riveted("acier_coleo2", GREY_IMG, (0.9, 0.88, 0.86), 2.0, metal=0.45, rough=0.45, bump=0.1, wear=0.9,
                           bare=(0.75, 0.72, 0.68)), 0.003, 0.03, 0.05, k=4.0), GREY_IMG, 0.0, 0.4)
# the wings' black technical underside: the cab's steel much darker
TECH = warm(worn(riveted("tech_coleo2", GREY_IMG, (0.22, 0.215, 0.21), 2.5, metal=0.4, rough=0.5, bump=0.15, wear=0.5,
                         bare=(0.35, 0.33, 0.31)), stain=0.02, streak=0.05, k=4.0), GREY_IMG, 0.0, 0.4)
NOIR = plain("noir_coleo2", (0.015, 0.014, 0.013), rough=0.8)
RED = plain("yeux_coleo2", (0.25, 0.0, 0.0), rough=0.15)
RED.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (1.0, 0.0, 0.0, 1)
RED.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 1.0
CY = plain("cyan_coleo2", (0.0, 0.05, 0.08), glow=0.9)
CY.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (0.0, 0.9, 1.0, 1)
# the fans' glow inside, its own material so the game can make it flicker (user 22/12: « une lueur cyan à l'intérieur
# des réacteurs, dont la lueur variera rapidement »): exported as reacteur_coleo_glow
REACT = plain("reacteur_coleo", (0.0, 0.1, 0.14), glow=3.0)
REACT.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (0.1, 0.85, 1.0, 1)
OWN_GLOWS = {RED: ((1.0, 0.0, 0.0), 1.0), CY: ((0.0, 0.9, 1.0), 0.9), REACT: ((0.1, 0.85, 1.0), 1.2)}


for m in (RUST, DARK, STEELC, TECH):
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


# the 2D's worn ochre paint, dark grey steel plates, team blue stripes
PAINT = warm(worn(riveted("peinture_coleo", GREY_IMG, (4.2, 1.2, 0.25), 2.0, metal=0.15, rough=0.65, bump=0.12, wear=0.7,
                          bare=(0.6, 0.55, 0.5)), edge=0.006, stain=0.05, streak=0.1, k=4.0), PLATE_IMG, 0.1, 0.25)
GREYP = warm(worn(riveted("gris_coleo", GREY_IMG, (1.2, 1.14, 1.08), 2.0, metal=0.35, rough=0.55, bump=0.12, wear=0.8,
                          bare=(0.8, 0.76, 0.7)), edge=0.006, stain=0.05, streak=0.1, k=4.0), PLATE_IMG, 0.12, 0.5)
for m in (PAINT, GREYP):
    per_piece(m)
# less mottled from afar (user 22/12 on V5: « les textures font "mouchetées" de loin »)
# hand-painted tiles after the 2D (user 22/12, choice B: « éviter un aspect tacheté, pas avoir un aspect uni »), by Codex:
# painted brush strokes, gradients, lighter and darker zones, no speckle; made seamless, their broad zones kept (texture-peinte/);
# then dirtier (user on V8: « pas assez sale et réaliste », « trop simple »): grime, rust, chips and runs painted in, after the
# Octopode's tile (sale-*.png); the Mastodonte's red a dull red-brown, not crimson; each tint
# brings the tile's mean to the mean of the 2D's pixels of that colour (lighter steels kept lighter)
PT = "../../unites-2012/coleoptere/texture-peinte/"
# V11 (vigie 22/12 on V10, the Mastodonte's method): two steps by Codex, intermediate textures taken straight from the 2D
# (texture-2etapes/inter-*.png: its ochre paint, grey-black steel, grime), then the final tiles made from them and the 2D
# (finale-*.png), the ochre with broad dark grey-black worn zones; seamless by an edge band only; warm()'s
# Brightness/Contrast off (its 1.1 c - 0.05 sent the tile's dark linear blue to nothing: the all-orange V10), the rust and
# stain mixes in neutral grime, the worn edges dull grey; each tint brings the tile to the 2D's colour of that part
# V13 (user 22/12 on V12: « reprendre les couleurs du Mastodonte, là c'est trop orange »): the Mastodonte's own tiles and
# tints, its dull brick red and its steels (z_mastodonte.py V10), in place of the ochre
PM = "../../unites-2012/mastodonte/texture-peinte/"
repaint(PAINT, PM + "finale-peinture-rouge.png", (1.8, 1.45, 1.4), scale=1.2)
repaint(GREYP, PM + "finale-metal-gris.png", (1.6, 1.75, 1.95), scale=1.2)
repaint(DARK, PM + "finale-metal-gris.png", (1.0, 1.1, 1.23), scale=1.2)
repaint(STEELC, PM + "finale-metal-gris.png", (1.78, 1.94, 2.16), scale=1.2)
repaint(TECH, PM + "finale-metal-gris.png", (0.45, 0.49, 0.55), scale=1.2)
# the nose's technical part brought out (user on V12: « mieux faire ressortir les détails de cette partie "technique" du
# fuselage. S'inspirer des textures de l'octopode »): a Codex tile of its plating after the 2D's nose, painted the way the
# Octopode's hull tile is (etape-2d-technique/tuile-nez-technique.png, seamless: texture-peinte/), its own material
NEZ = warm(worn(riveted("nez_coleo", GREY_IMG, (1.2, 1.14, 1.08), 2.0, metal=0.35, rough=0.55, bump=0.2, wear=0.8,
                        bare=(0.8, 0.76, 0.7)), edge=0.006, stain=0.05, streak=0.1, k=4.0), PLATE_IMG, 0.12, 0.5)
per_piece(NEZ)
repaint(NEZ, PT + "tuile-nez-technique-raccord.png", (1.55, 1.55, 1.6), scale=3.2)
for m in (PAINT, GREYP, DARK, STEELC, TECH, NEZ):
    for n in m.node_tree.nodes:
        if n.type == "BRIGHTCONTRAST":
            n.inputs["Contrast"].default_value = 0.0
        elif n.type == "MIX" and n.blend_type == "MIX" and not n.inputs[7].links:
            c = tuple(n.inputs[7].default_value)[:3]
            if c[0] > 0.15 and c[0] > 2 * c[1] and c[1] > 1.5 * c[2]:
                n.inputs[7].default_value = (0.07, 0.062, 0.055, 1)
            elif min(c) > 0.45:
                n.inputs[7].default_value = (0.2, 0.19, 0.18, 1)
    for t in [t for t in m.node_tree.nodes if t.type == "TEX_IMAGE"]:
        t.projection_blend = 0.04
for m in (PAINT, GREYP, DARK, STEELC, TECH):
    calm(m, keep=1.0, swap=0.0, stains=1.6, wide=2.0)
calm(NEZ, keep=1.0, swap=0.0, stains=0.6, wide=2.0)    # its detail kept readable
for m in (PAINT, GREYP, DARK, STEELC, TECH, NEZ):
    matte(m, edge=0.004)   # paint on a texture, not varnished plastic; crisper worn edges


def grime(m, under=(0.25, -0.5), rear=(0.25, 0.8), most=0.85, col=(0.03, 0.027, 0.024)):
    """The 2D's grey-black dirty metal (vigie 22/12 on V9: « beaucoup de gris-noir sale entre les plaques et sur les
    arêtes », « surtout à l'arrière, sous les ailes et autour des réacteurs »): the paint darkened to dirty steel on the
    faces turned down (under the wings and round the fans' bellies) and towards the back, broken by a broad noise so it
    reads as brushy patches, not a gradient."""
    N, L = m.node_tree.nodes, m.node_tree.links
    p = N["Principled BSDF"]
    src = p.inputs["Base Color"].links[0].from_socket
    geo, co = N.new("ShaderNodeNewGeometry"), N.new("ShaderNodeTexCoord")
    sn, so = N.new("ShaderNodeSeparateXYZ"), N.new("ShaderNodeSeparateXYZ")
    L.new(geo.outputs["Normal"], sn.inputs[0]); L.new(co.outputs["Object"], so.inputs[0])
    def rng(sock, a, b, hi=1.0):
        r = N.new("ShaderNodeMapRange"); r.inputs["From Min"].default_value, r.inputs["From Max"].default_value = a, b
        r.inputs["To Max"].default_value = hi; L.new(sock, r.inputs["Value"]); return r.outputs["Result"]
    mx = N.new("ShaderNodeMath"); mx.operation = "MAXIMUM"
    L.new(rng(sn.outputs["Z"], *under), mx.inputs[0]); L.new(rng(so.outputs["Y"], *rear, hi=0.8), mx.inputs[1])
    nz = N.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value, nz.inputs["Detail"].default_value = 5.0, 3.0
    L.new(co.outputs["Object"], nz.inputs["Vector"])
    mul = N.new("ShaderNodeMath"); mul.operation = "MULTIPLY"
    L.new(mx.outputs[0], mul.inputs[0]); L.new(rng(nz.outputs["Fac"], 0.35, 0.62, most), mul.inputs[1])
    mix = N.new("ShaderNodeMix"); mix.data_type = "RGBA"
    L.new(mul.outputs[0], mix.inputs["Factor"]); L.new(src, mix.inputs[6]); mix.inputs[7].default_value = (*col, 1)
    L.new(mix.outputs[2], p.inputs["Base Color"])
    for n in N:                                                    # the worn edges and seams dirty grey-black, not bare pale steel
        if n.type == "MIX" and not n.inputs[7].links and tuple(round(v, 2) for v in n.inputs[7].default_value[:3]) == (0.6, 0.55, 0.5):
            n.inputs[7].default_value = (0.07, 0.062, 0.055, 1)
    for n in N:                                                    # soot, not orange rust, in its creases
        if n.type == "MIX" and not n.inputs[7].links and tuple(round(v, 2) for v in n.inputs[7].default_value[:3]) == (0.36, 0.16, 0.05):
            n.inputs[7].default_value = (*col, 1)
    return m


def worn_blue(name="bande_coleo"):
    """The team blue stripes a little worn on their edges (vigie on V9: « bandes bleues un peu usées sur les bords »): the
    blue matte, its edges and broad brushy patches worn to the dirty steel below."""
    m = plain(name, (0.025, 0.07, 0.5), rough=0.9)
    N, L = m.node_tree.nodes, m.node_tree.links
    p = N["Principled BSDF"]
    p.inputs["Specular IOR Level"].default_value = 0.08
    bev, geo, dot = N.new("ShaderNodeBevel"), N.new("ShaderNodeNewGeometry"), N.new("ShaderNodeVectorMath")
    bev.inputs["Radius"].default_value = 0.012
    dot.operation = "DOT_PRODUCT"
    L.new(bev.outputs["Normal"], dot.inputs[0]); L.new(geo.outputs["Normal"], dot.inputs[1])
    e = N.new("ShaderNodeMapRange"); e.inputs["From Min"].default_value, e.inputs["From Max"].default_value = 0.96, 0.995
    e.inputs["To Min"].default_value, e.inputs["To Max"].default_value = 1.0, 0.0
    L.new(dot.outputs["Value"], e.inputs["Value"])
    co, nz = N.new("ShaderNodeTexCoord"), N.new("ShaderNodeTexNoise")
    nz.inputs["Scale"].default_value, nz.inputs["Detail"].default_value = 9.0, 4.0
    L.new(co.outputs["Object"], nz.inputs["Vector"])
    n2 = N.new("ShaderNodeMapRange"); n2.inputs["From Min"].default_value, n2.inputs["From Max"].default_value = 0.5, 0.62
    n2.inputs["To Max"].default_value = 0.9
    L.new(nz.outputs["Fac"], n2.inputs["Value"])
    mx = N.new("ShaderNodeMath"); mx.operation = "MAXIMUM"
    L.new(e.outputs["Result"], mx.inputs[0]); L.new(n2.outputs["Result"], mx.inputs[1])
    mix = N.new("ShaderNodeMix"); mix.data_type = "RGBA"
    L.new(mx.outputs[0], mix.inputs["Factor"])
    mix.inputs[6].default_value = (0.025, 0.07, 0.5, 1); mix.inputs[7].default_value = (0.05, 0.045, 0.04, 1)
    L.new(mix.outputs[2], p.inputs["Base Color"])
    return m


grime(PAINT)
for m, a in ((PAINT, 0.4), (GREYP, 0.3)):   # the metal's sheen painted in (user 22/12 on V11: « que la brillance du
    painted_sheen(m, a)                       # métal soit peinte dans la texture »), not a material effect
BLUE = worn_blue()
UP = Vector((0, 0, 1))
Y = Vector((0, 1, 0))
# plates set flush into each other, no gap at all (user 21/12: « des plaques pleinement encastrées comme sur le modèle »,
# « encore des jointures visibles entre les plaques, celles-ci doivent être complètement assemblées »)


def dense(secs, step=0.015):
    """The sections every step along y, linearly between the given ones: a plate cut between two of them keeps its points."""
    out = []
    for s0, s1 in zip(secs, secs[1:]):
        k = max(1, round((s1[0] - s0[0]) / step))
        out += [tuple(a + (b - a) * i / k for a, b in zip(s0, s1)) for i in range(k)]
    return out + [secs[-1]]


# ---------------------------------------------------------------- the fuselage: y -0.62 to 0.66, z 0.11 to 0.56
# its back one slow curve highest two thirds of the way from the front, a sharp cone to the gun (user 21/12); narrower and
# taller than V2 (user 21/12: « la carlingue doit être plus étroite mais plus haute »), after the 2D's front view;
# each section (y, half width, bottom, top)
E = 2.3
SECS = ((-0.62, 0.04, 0.24, 0.33), (-0.54, 0.068, 0.205, 0.375), (-0.42, 0.104, 0.175, 0.43), (-0.28, 0.14, 0.15, 0.48),
        (-0.12, 0.168, 0.13, 0.52), (0.05, 0.182, 0.12, 0.538), (0.2, 0.176, 0.118, 0.541), (0.3, 0.164, 0.12, 0.538),
        (0.42, 0.144, 0.13, 0.526), (0.55, 0.116, 0.15, 0.497), (0.66, 0.08, 0.175, 0.452))
# V13: the back's hump behind the wings lowered (user on V12: « atténuer cette bosse »): its top line flatter from the
# lamps to the tail
HULL = tuple((y, rx, (b + t) / 2, (t - b) / 2) for y, rx, b, t in SECS)
BOUNDS = (-0.33, -0.1, 0.14, 0.34, 0.52)


def sec_at(y):
    for s0, s1 in zip(HULL, HULL[1:]):
        if y <= s1[0]:
            t = max(0.0, (y - s0[0]) / (s1[0] - s0[0]))
            return tuple(a + (b - a) * t for a, b in zip(s0, s1))
    return HULL[-1]


def dense(step=0.015):
    """The sections every step along y, and one exactly at each plate's edge: two plates meeting there share it."""
    ys = {round(HULL[0][0] + k * step, 5) for k in range(int((HULL[-1][0] - HULL[0][0]) / step) + 1)}
    ys |= set(BOUNDS) | {h[0] for h in HULL}
    return [sec_at(y) for y in sorted(ys) if HULL[0][0] <= y <= HULL[-1][0]]


FINE = dense()
if not LOW:
    loft(HULL, DARK, e=E, n=48, name="coque")


def f(a):
    return math.copysign(abs(a) ** (2 / E), a)


def u_of(s):
    """The angle round a section where its height (-1 to 1) is s, on its right side."""
    return math.asin(math.copysign(abs(s) ** (E / 2), s))


def band(y0, y1, u0, u1, mat, name, grow=1.03, nu=40, gap=0.0):
    """The plate between y0 and y1 and between the angles u0 and u1 round each section (0 the right side, pi/2 the
    top): it meets its neighbours along the same sections and the same angles, gap short of them (a groove, the dark
    hull under it showing: user 22/12 on V11, « que la ligne de démarcation entre plaques soit plus marquante »). LOW:
    only the raised hoops, the plates painted on the one skin below (user 22/12: « du souci de trous sur le dessus de la
    carlingue »: the cut had torn them into each other)."""
    if LOW and name not in ("cerclage", "nervure"):
        return
    if gap:
        y0, y1 = y0 + gap, y1 - gap
        if u1 - u0 < 2 * PI - 1e-6:
            u0, u1 = u0 + gap / 0.12, u1 - gap / 0.12
    pts = []
    for y, rx, zc, rz in sorted(set(FINE) | ({sec_at(y0), sec_at(y1)} if gap else set())):
        if y0 - 1e-6 <= y <= y1 + 1e-6:
            for k in range(nu + 1):
                u = u0 + (u1 - u0) * k / nu
                pts.append(Vector((rx * f(math.cos(u)) * grow, y, zc + rz * f(math.sin(u)) * grow)))
    return solid(pts, mat, 0.001, name)


def top_z(y):
    y_, rx, zc, rz = sec_at(y)
    return zc + rz * 1.03


PI = math.pi
U_TOP, U_LOW = u_of(0.08), u_of(-0.3)
if LOW:
    shell([[Vector((rx * f(math.cos(u)) * 1.032, y, zc + rz * f(math.sin(u)) * 1.032)) for u in [2 * PI * k / 40 for k in range(40)]]
           for y, rx, zc, rz in FINE[::3] + FINE[-1:]], GREYP, "coque")
# the nose cap and the back dark grey; the ochre body in four rings, each a back plate over the top and a lower flank
# plate each side; dark grey under the belly; two team blue stripes down its back, one down each flank, laid on them
GAP = 0.006
band(-0.62, -0.33, 0, 2 * PI, NEZ, "nez", gap=GAP)
for y0, y1 in zip(BOUNDS, BOUNDS[1:]):
    band(y0, y1, U_TOP, PI - U_TOP, PAINT, "dos", gap=GAP)
    band(y0, y1, U_LOW, U_TOP, PAINT, "flanc_bas", gap=GAP)
    band(y0, y1, PI - U_TOP, PI - U_LOW, PAINT, "flanc_bas", gap=GAP)
    band(y0, y1, PI - U_LOW, 2 * PI + U_LOW, GREYP, "ventre", gap=GAP)
band(0.52, 0.66, 0, 2 * PI, GREYP, "dos_gris", gap=GAP)
# the back less plain, metal plates on it as on the 2D (user 22/12: « une plaque faîtière, une plaque au niveau des
# quatre LED, un cerclage métallique au niveau de la quasi-section arrière »): a grey ridge plate down the middle,
# cut round a dark plate holding the four lamps; a steel hoop round the hull before its grey tail
UR = math.acos(0.15 ** (E / 2))                                         # the ridge plate, 0.15 of the half width
UL = math.acos(0.3 ** (E / 2))                                          # the lamps' plate, wider
for y0, y1 in ((-0.3, 0.03), (0.21, 0.46)):
    band(y0, y1, UR, PI - UR, GREYP, "faitiere", 1.042, 8)
# V14 (user 22/12 on V13: « améliorer la zone des quatre LED en les mettant pleinement sur la plaque, en les incrustant et
# enlevant le côté bombé »): the lamps' plate flat on top, wider, its sloped sides down to the hull, the lamps sunk in it
FEUX_Z = top_z(0.12) + 0.012
pts = []
for y in (0.03, 0.06, 0.09, 0.12, 0.15, 0.18, 0.21):
    y_, rx, zc, rz = sec_at(y)
    for k in range(13):
        u = UL * 0.82 + (PI - 2 * UL * 0.82) * k / 12
        pts.append(Vector((rx * f(math.cos(u)) * 1.03, y, zc + rz * f(math.sin(u)) * 1.03)))
    for x in (-0.068, 0.068):
        pts.append(Vector((x, y, FEUX_Z)))
solid(pts, DARK, 0.003, "plaque_feux")
band(0.46, 0.5, 0, 2 * PI, STEELC, "cerclage", 1.05, 48)
for sx in (-1, 1):                                                       # the hoop's bolts on the top and the sides
    for u in (0.35, 0.9) + ((PI / 2,) if sx > 0 else ()):
        y_, rx, zc, rz = sec_at(0.48)
        ball(0.008, (sx * rx * f(math.cos(u)) * 1.06, 0.48, zc + rz * f(math.sin(u)) * 1.06), STEELC, 8)
UA, UB = math.acos(0.62 ** (E / 2)), math.acos(0.47 ** (E / 2))       # the back stripes, 0.47 to 0.62 of the half width
# the stripes all the length of the ochre hull (user 22/12: « la bande bleue doit courir tout le long de la partie
# orange de la carlingue »)
for u0, u1 in ((UA, UB), (PI - UB, PI - UA)):
    band(-0.33, 0.52, u0, u1, BLUE, "bande", 1.036, 8)
for u0, u1 in ((u_of(0.04), u_of(0.13)), (PI - u_of(0.13), PI - u_of(0.04))):
    band(-0.33, 0.52, u0, u1, BLUE, "bande_flanc", 1.036, 8)

# the nose's machinery (user 21/12: « une texture technique de machines un peu plus sophistiquée, inspirée de l'image
# de référence »; the 2D's grey stepped nose): raised steel ribs round it, on each side a recessed vent of steel slats,
# a ribbed housing under it, small hatches on top
for y in (-0.56, -0.47, -0.39):
    band(y - 0.008, y + 0.008, 0, 2 * PI, STEELC, "nervure", 1.05, 48)
for sx in (-1, 1):
    for y0, y1 in ((-0.53, -0.48), (-0.45, -0.4)):
        yc = (y0 + y1) / 2
        y_, rx, zc, rz = sec_at(yc)
        n = Vector((sx, -0.25 * (rx - sec_at(y0)[1]) / 0.05, 0)).normalized()
        c = Vector((sx * rx * 1.0, yc, zc))
        box((y1 - y0, rz * 0.9, 0.012), frame(c, n, UP), NOIR, 0.002)
        for k in range(4):
            box((y1 - y0 - 0.008, 0.008, 0.006), frame(c + n * 0.004 + UP * (k - 1.5) * rz * 0.2, n, UP), STEELC, 0.001)
    box((0.016, 0.1, 0.03), at(sx * 0.05, -0.58, 0.235), DARK, 0.004)
    for k in range(3):
        box((0.018, 0.012, 0.034), at(sx * 0.05, -0.62 + k * 0.03, 0.235), STEELC, 0.002)
for y in (-0.5, -0.42):
    box((0.05, 0.04, 0.008), at(0, y, top_z(y) + 0.002), DARK, 0.002)
    box((0.03, 0.006, 0.004), at(0, y, top_z(y) + 0.007), STEELC, 0.001)
for y, x in ((0.58, 0.1),):                                                 # cyan slits on the back
    for sx in (-1, 1):
        box((0.008, 0.06, 0.02), at(sx * x, y, 0.33), CY, 0.002)
# four red lamps sunk flush in the back (user 21/12: « ces LED doivent être rentrées et ne pas prendre la forme de
# protubérance »), a hatch with a cyan window behind
for sx in (-1, 1):
    for y in (0.08, 0.16):
        cyl(0.021, 0.03, at(sx * 0.034, y, FEUX_Z - 0.0146), NOIR, 20, 0.0)      # a dark rim, flush with the plate
        cyl(0.016, 0.03, at(sx * 0.034, y, FEUX_Z - 0.0142), RED, 20, 0.0)       # the lamp in it, flush, no dome
# a tail fin (user 22/12: « ajouter un aileron »), where the cyan hatch was: thin, swept back, its edge dark, a cyan
# slit each side
# its leading edge thin (user 22/12 on V13: « affiner la tranche avant de l'aileron pour aérodynamisme »): thin along its
# front, full thickness from a little behind it
pts = []
for y, z, w in ((0.42, top_z(0.42) - 0.01, 0.0025), (0.6, top_z(0.6) + 0.17, 0.0025), (0.48, top_z(0.48) - 0.01, 0.012),
                (0.645, top_z(0.62) + 0.17, 0.012), (0.66, top_z(0.66) - 0.01, 0.012), (0.66, top_z(0.62) + 0.17, 0.012)):
    for x in (-w, w):
        pts.append(Vector((x, y, z)))
solid(pts, PAINT, 0.002, "aileron")
pts = []
for y, z in ((0.6, top_z(0.6) + 0.17), (0.66, top_z(0.62) + 0.17), (0.665, top_z(0.62) + 0.185), (0.595, top_z(0.6) + 0.185)):
    for x in (-0.014, 0.014):
        pts.append(Vector((x, y, z)))
solid(pts, DARK, 0.003, "aileron_bord")
# the fin's cyan slit set into it (user on V12: « mieux rendre le trait cyan en l'incrustant »): a dark lip proud of the
# fin round a slot, the light at the slot's floor, flush with the fin
for sx in (-1, 1):
    ax = Vector((0, 0.6, 1)).normalized()
    c = Vector((sx * 0.012, 0.6, top_z(0.6) + 0.07))
    n = Vector((sx, 0, 0))
    side = ax.cross(n).normalized()
    for d, ln, w in ((ax * 0.047, 0.006, 0.026), (-ax * 0.047, 0.006, 0.026), (side * 0.010, 0.1, 0.006), (-side * 0.010, 0.1, 0.006)):
        box((w, ln, 0.008), frame(c + d, n, ax), DARK, 0.001)
    box((0.014, 0.088, 0.003), frame(c - n * 0.0006, n, ax), NOIR, 0.0)
    box((0.008, 0.08, 0.003), frame(c - n * 0.0003, n, ax), CY, 0.0)

# ---------------------------------------------------------------- the gun: a stepped grey housing, four barrels;
# narrower (user 22/12: « diminuer le diamètre de ce bloc de canons »): about three quarters across
cyl(0.05, 0.06, frame((0, -0.62, 0.285), Y), NEZ, 24, 0.008)
_before = set(bpy.data.objects)
box((0.082, 0.18, 0.082), at(0, -0.72, 0.28), DARK, 0.01)
for sx in (-1, 1):
    box((0.01, 0.15, 0.056), at(sx * 0.044, -0.72, 0.28), STEELC, 0.003)
for sx in (-1, 1):
    for sz in (-1, 1):
        cyl(0.017, 0.16, frame((sx * 0.02, -0.88, 0.28 + sz * 0.02), Y), STEELC, 16, 0.003)
        cyl(0.02, 0.02, frame((sx * 0.02, -0.95, 0.28 + sz * 0.02), Y), DARK, 16, 0.003)
        cyl(0.01, 0.01, frame((sx * 0.02, -0.965, 0.28 + sz * 0.02), Y), NOIR, 12, 0.0)
GUN = set(bpy.data.objects) - _before

# ---------------------------------------------------------------- the wings, after the 2D's top view (user 21/12: « il
# faut vraiment s'inspirer de la 2D vue de haut, il faut qu'elle ait une envergure un peu plus grande »): out to 0.81,
# the front edge straight across, the back edge straight from the root then rounding forward into a broad rounded
# tip; slightly drooping; a blue stripe along the top; red lamps sunk in the front edge; a dark grey root box
WC, WH = 0.13, 0.17                                                          # the wing's centre and half chord


def leaf(t):
    """The wing at t (0 root, 1 tip): x, its front and back edges, its height, its thickness."""
    x = 0.15 + 0.66 * t
    fr = WC - WH * max(0.0, 1 - t ** 16) ** 0.5 - 0.004
    bk = WC + WH * max(0.0, 1 - t ** 2.5) ** 0.5 + 0.01
    # thin, closing round at the tip (user 22/12: « une partie supérieure fine qui se termine par des bouts ronds »)
    th = 0.05 if t < 0.962 else 0.05 * max(0.0, 1 - ((t - 0.962) / 0.038) ** 2) ** 0.5 + 0.003   # a half round
    return x, fr, max(bk, fr + 0.02), 0.44 - 0.07 * t ** 2, th


def under(t):
    """The wing's lower part, set back under the upper one (user 22/12: « une partie inférieure, en retrait, faite de
    matière technique noire, où les LED rouges sont implantées »): inside its outline, out to 0.85 of its span."""
    x, fr, bk, z, th = leaf(t * 0.85)
    # set a little further back (user 22/12 on V13: « mettre le bloc technique légèrement en retrait »)
    return x, fr + 0.045, bk - 0.035, z - th / 2 - 0.035, 0.07 * (1 - 0.3 * t)


def prof(f_):
    """The wing's thickness across its chord (user 22/12 on V13: « affiner la tranche avant de l'aile pour
    aérodynamisme »): thin at the leading edge, thickest a third back, thinner to the trailing edge."""
    return max(0.12, min(1.0, f_ / 0.32) ** 0.6) * (1 - 0.5 * max(0.0, (f_ - 0.32) / 0.68) ** 2)


def wing(sx, t0, t1, f0, f1, mat, name, thick=1.0, nt=40, nf=6, outline=None, airfoil=True):
    """The part of the wing between spans t0 and t1 and between f0 and f1 of its chord (front to back): a closed shell
    over a grid."""
    import bmesh
    bm = bmesh.new()
    grid = {}
    for i in range(nt + 1):
        x, fr, bk, z, th = (outline or leaf)(t0 + (t1 - t0) * i / nt)
        for k in range(nf + 1):
            f_ = f0 + (f1 - f0) * k / nf
            y = fr + (bk - fr) * f_
            for j, dz in enumerate((th * thick / 2, -th * thick / 2)):
                grid[i, k, j] = bm.verts.new((sx * x, y, z + dz * (prof(f_) if airfoil else 1 - 0.5 * abs(2 * f_ - 1) ** 2)))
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
    return finish(o, mat, 0.001)


def strip(name, verts, faces, mat):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.materials.append(mat)
    bpy.context.collection.objects.link(bpy.data.objects.new(name, me))


def bar(a, b, r, mat, n=4):
    """A bare tube from a to b, no ends: the lean machinery under the wings (user 22/12: « OK pour simplifier 1 et 2 »)."""
    m = frame(a, b - a)
    l = (b - a).length
    strip("barre", [m @ Vector((r * math.cos(2 * math.pi * k / n), r * math.sin(2 * math.pi * k / n), h)) for h in (0, l) for k in range(n)],
          [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)], mat)


def tray(w, h, d, m, mat):
    """A shallow open tray, w by h, its rim at m, d deep."""
    q = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    vs = [m @ Vector((x * (w / 2 - g), y * (h / 2 - g), z)) for g, z in ((0.0, -d * 1.6), (0.0, 0.0), (0.006, 0.0), (0.006, -d)) for x, y in q]
    strip("bac", vs, [(4 * a + k, 4 * a + (k + 1) % 4, 4 * a + 4 + (k + 1) % 4, 4 * a + 4 + k) for a in range(3) for k in range(4)] + [(12, 13, 14, 15)], mat)


for sx in (-1, 1):
    # the wing's plates flush: front, stripe, back meeting along the same lines
    if LOW:                     # one skin, its plates painted
        wing(sx, 0.0, 1.0, 0.0, 1.0, PAINT, "aile", nf=14)
    else:
        wing(sx, 0.0, 1.0, 0.0, 0.38, PAINT, "aile_avant", nf=12)
        wing(sx, 0.0, 1.0, 0.38, 0.6, BLUE, "aile_bande")
        wing(sx, 0.0, 1.0, 0.6, 1.0, PAINT, "aile_arriere")
    wing(sx, 0.0, 1.0, 0.0, 1.0, TECH, "aile_dessous", outline=under, airfoil=False)
    # no root box: the wing joins the hull itself, a grey collar round its root (user on V12: « ce bloc gris ne devrait
    # pas exister, l'aile se joindre directement à la carlingue et le bloc gris devenir un cerclage gris de l'aile à la
    # jonction »)
    def collar(t, g=0.008, k=1.35):
        x, fr, bk, z, th = leaf(t)
        return x, fr - g, bk + g, z, th * k
    wing(sx, 0.03, 0.1, 0.0, 1.0, GREYP, "cerclage_aile", nt=6, nf=12, outline=collar)
    wing(sx, 0.045, 0.085, 0.0, 1.0, DARK, "cerclage_joint", nt=4, nf=12, outline=lambda t: collar(t, 0.011, 1.45))
    # the lower part's machinery after the 2D step (user on V12: « partie technique à mieux décorer suivant la 2D. Pas
    # seulement une alternance de bouches d'aérations et de LED »; etape-2d-technique/decor-sous-aile.png, from the 2D's
    # front view): from the root a long framed housing, three cyan light tubes in it behind steel bars, two pipes under
    # it with cyan capsules; then a cluster of pistons and collars, a cable run; near the tip a small housing, short cyan
    # tubes; the red lamps at the root and the tip, as the 2D's front view has them
    def fp(t, h, d=0.0):
        x, fr, bk, z, th = under(t)
        return Vector((sx * x, fr - d, z + h * th / 2))
    # lean in game (user 22/12, zone 1): the same tubes and capsules, six-sided, no chamfer
    def run(t0, t1, h, d, r, mat, n=6):
        if LOW:
            for k in range(2):
                bar(fp(t0 + (t1 - t0) * k / 2, h, d), fp(t0 + (t1 - t0) * (k + 1) / 2, h, d), r, mat)
            return
        for k in range(n):
            rod(fp(t0 + (t1 - t0) * k / n, h, d), fp(t0 + (t1 - t0) * (k + 1) / n, h, d), r, mat, 10, 0.0)
    for t0, t1, h0, h1, tubes in ((0.04, 0.5, -0.05, 0.9, (0.18, 0.42, 0.66)), (0.68, 0.84, 0.05, 0.75, (0.25, 0.5))):
        xa, fa, _, za, tha = under(t0)
        xb, fb, _, zb, thb = under(t1)
        c = (fp(t0, (h0 + h1) / 2, 0.006) + fp(t1, (h0 + h1) / 2, 0.006)) / 2
        span = (fp(t1, 0) - fp(t0, 0)).normalized()
        hh = (h1 - h0) / 2 * (tha + thb) / 2
        L_ = (xb - xa) + 0.012
        if LOW:                                                                            # recess, frame: one stepped tray
            tray(L_ + 0.008, hh + 0.012, 0.022, frame(c - Y * 0.01, -Y, UP), DARK)
        if not LOW:
            box((L_, hh, 0.006), frame(c + Y * 0.006, -Y, UP), NOIR, 0.0)                     # its dark recess
        for dz in () if LOW else (hh / 2 + 0.003, -hh / 2 - 0.003):                                       # the frame round it
            box((L_, 0.006, 0.016), frame(c + UP * dz - Y * 0.002, -Y, UP), DARK, 0.002)
        for dx in () if LOW else (L_ / 2, -L_ / 2):
            box((0.008, hh + 0.012, 0.016), frame(c + Vector((sx * dx, 0, 0)) - Y * 0.002, -Y, UP), DARK, 0.002)
        for hk in tubes:
            hz = h0 + (h1 - h0) * hk
            run(t0 + 0.02, t1 - 0.02, hz, 0.008, 0.0045, CY, 4)
        for tk in [t0 + (t1 - t0) * k / 5 for k in range(1, 5)]:                           # bars across the tubes
            if LOW:
                bar(fp(tk, h0, 0.013), fp(tk, h1, 0.013), 0.0028, STEELC, 3)
                continue
            box((0.004, hh, 0.004), frame(fp(tk, (h0 + h1) / 2, 0.012), -Y, UP), STEELC, 0.0)
    for h in (-0.45, -0.75):                                                               # the pipes under it
        run(0.04, 0.6, h, 0.006, 0.0065, STEELC)
    for t, h in ((0.14, -0.45), (0.3, -0.75), (0.42, -0.45)):                               # cyan capsules on them
        a, b = fp(t - 0.03, h, 0.006), fp(t + 0.03, h, 0.006)
        if LOW:
            bar(a, b, 0.0085, DARK)
            bar(a + (b - a) * 0.15, b - (b - a) * 0.15, 0.0095, CY)
            continue
        rod(a, b, 0.0085, DARK, 12, 0.001)
        rod(a + (b - a) * 0.15, b - (b - a) * 0.15, 0.009, CY, 12, 0.0)
    for t, h, r, l in ((0.53, 0.35, 0.011, 0.07), (0.57, -0.35, 0.009, 0.08), (0.62, 0.45, 0.008, 0.05)):  # pistons
        a, b = fp(t - l / 1.3, h, 0.008), fp(t, h, 0.008)
        if LOW:
            bar(a, b, r, STEELC, 5)
            bar(b, fp(t + l / 1.3, h, 0.008), r * 0.55, STEELC)
            continue
        rod(a, b, r, STEELC, 14, 0.002)
        rod(b, fp(t + l / 1.3, h, 0.008), r * 0.55, STEELC, 10, 0.001)
        rod(a, a + (b - a) * 0.2, r * 1.25, DARK, 14, 0.001)
    run(0.5, 0.86, -0.1, 0.005, 0.004, NOIR)                                                # a cable run
    run(0.5, 0.86, -0.3, 0.005, 0.004, NOIR)
    for t in (0.18, 0.62):
        box((0.05, 0.12, 0.008), at(fp(t, 0).x, (under(t)[1] + under(t)[2]) / 2, under(t)[3] - under(t)[4] / 2 - 0.002), CY, 0.0 if LOW else 0.002)
    for t in (0.0, 0.93):
        x, fr, bk, z, th = under(t)
        cyl(0.017, 0.02, frame((sx * x, fr + 0.004, z), -Y), NOIR, 12, 0.0)
        cyl(0.012, 0.02, frame((sx * x, fr + 0.0035, z), -Y), RED, 12, 0.0)


# ---------------------------------------------------------------- the ducted fans under the wings, the two engines
# at the back
def tube(r0, r1, y0, y1, x, z, mat, n=32, r0b=None, r1b=None):
    """An open duct round Y from y0 to y1, outer radius r0, inner r1 (at y1 r0b, r1b: a cone): hollow, nothing inside it."""
    import bmesh
    bm = bmesh.new()
    r0b, r1b = r0 if r0b is None else r0b, r1 if r1b is None else r1b
    loops = [[bm.verts.new((x + r * math.cos(2 * math.pi * k / n), y, z + r * math.sin(2 * math.pi * k / n))) for k in range(n)]
             for r, y in ((r0, y0), (r0b, y1), (r1b, y1), (r1, y0))]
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


SKIN_IMG = "../../unites-2012/coleoptere/texture-reacteur/tuile-reacteur-raccord.png"


def skin(name, r, xc, zc):
    """The fans' technical skin (user on V12: « donner une réelle texture de réacteur inspirée de la 2D », « générer une
    vraie texture de réacteur, comme pour le mastodonte »): a Codex tile of the 2D's engine machinery
    (texture-reacteur/tuile-reacteur.png, seamless), wrapped round the duct (centre xc, zc, either side) as the
    Mastodonte's is, its bands running round it; once round, a tile 1.5 pi r long."""
    m = worn(riveted(name, SKIN_IMG, (1.9, 2.0, 2.2), 1.0, metal=0.35, rough=0.5, bump=0.25, wear=0.7,
                     bare=(0.3, 0.29, 0.28)), stain=0.03, streak=0.06, k=4.0)
    N, L = m.node_tree.nodes, m.node_tree.links
    for n in N:
        if n.type == "MIX" and n.blend_type == "MIX" and not n.inputs[7].links:
            c = tuple(n.inputs[7].default_value)[:3]
            if c[0] > 0.15 and c[0] > 2 * c[1] and c[1] > 1.5 * c[2]:
                n.inputs[7].default_value = (0.07, 0.062, 0.055, 1)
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
    matte(m, edge=0.004)
    return m


SKIN = skin("peau_reacteur_coleo", 0.13, 0.47, 0.2)


def fan(x, z, r, y0, y1):
    """A ducted fan, hollow (user 21/12: « donner de la profondeur au réacteur, seulement les pales et derrière le
    réacteur est creux »): an open duct, steel blades round a hub set back a third of the way in, and behind them
    nothing: one sees through. V13 (user on V12: « affiner les formes entre la couronne centrale, la couronne d'entrée
    d'air à l'avant, la couronne d'éjection à l'arrière »), after the 2D: a thick rounded intake lip in front, the central
    crown in the engine's technical skin a little narrower, set between steel rings, a nozzle tapering behind."""
    yi, ye = y0 + 0.065, y1 - 0.075
    # one turned drum, its rings really raised (user 22/12), few sides in game
    n = 20 if LOW else 64
    turned([(PAINT, [(y0 + 0.02, r * 0.86), (y0 - 0.008, r * 0.92), (y0 - 0.008, r * 0.99), (y0 + 0.014, r * 1.05), (yi - 0.008, r * 1.02), (yi - 0.008, r * (1.01 if LOW else 0.95))]),
            *([] if LOW else [(SKIN, [(yi - 0.008, r * 0.95), (yi + 0.006, r * 0.95)])]),   # (a groove too thin to bake: painted)
            (STEELC, [(yi - 0.008, r * 1.01) if LOW else (yi + 0.006, r * 0.95), (yi + 0.006, r * 1.01), (yi + 0.024, r * 1.01), (yi + 0.024, r * 0.95)]),
            (SKIN, [(yi + 0.024, r * 0.95), (ye - 0.008, r * 0.95)]),
            (PAINT, [(ye - 0.008, r * 0.95), (ye - 0.008, r * 1.03), (ye + 0.03, r * 1.02), (y1, r * 0.92)]),
            (DARK, [(y1, r * 0.92), (y1 + 0.01, r * 0.9), (y1 + 0.01, r * 0.8)]),
            (STEELC, [(y1 + 0.01, r * 0.8), (y0 + 0.02, r * 0.86)])], x, z, n)
    yb = y0 + (y1 - y0) * 0.35
    blades(x, yb, z, r, 10, STEELC)
    # the glow inside, as on the 2D's front view: the duct's wall lit cyan behind the blades and a lit disc behind
    # them, the core round the hub
    turned([(REACT, [(y1 - 0.04, r * 0.79), (yb + 0.03, r * 0.79)]), (REACT, [(yb + 0.05, r * 0.79), (yb + 0.05, r * 0.2)])], x, z, 12)
    if LOW:
        turned([(STEELC, [(yb - 0.03 - r * 0.2, r * 0.05), (yb - 0.04, r * 0.16), (yb + 0.03, r * 0.2)])], x, z, 8)
        return
    cyl(r * 0.2, 0.06, frame((x, yb, z), Y), STEELC, 16, 0.004)             # the hub
    ball(r * 0.17, (x, yb - 0.03, z), STEELC, 12, (1, 1.3, 1))


for sx in (-1, 1):
    # the fan hung straight from the wing, no arm (user 21/12: « ses bras doivent disparaître, le réacteur tient par
    # l'aile »): under the wing's front, standing forward of it (the 2D's top view)
    x0 = sx * 0.47
    x, fr, bk, z, th = leaf((0.47 - 0.15) / 0.66)
    fan(x0, 0.2, 0.13, -0.19, 0.11)
    # its mount, streamlined (user on V12: « accroche du moteur à rendre aérodynamique »): a faired pylon, duct to
    # wing, rounded at its leading edge, drawn out to a thin trailing one
    zt, zb = z - th / 2 - 0.02, 0.2 + 0.13 * 0.93
    pl = []
    for k in range(5 if LOW else 13):
        v = k / (4 if LOW else 12)
        yy = -0.13 + 0.25 * v
        w = 0.004 + 0.034 * math.sin(math.pi * v ** 0.7) ** 0.7
        for zz in (zb - 0.01, zt + 0.01):
            for xx in (-w / 2, w / 2):
                pl.append(Vector((x0 + xx, yy, zz)))
    solid(pl, GREYP, 0.0 if LOW else 0.004, "pylone")
    # the engines at the back, a dark exhaust
    cyl(0.085, 0.16, frame((sx * 0.15, 0.72, 0.3), Y), PAINT, 32, 0.01)
    cyl(0.088, 0.03, frame((sx * 0.15, 0.7, 0.3), Y), DARK, 32, 0.005)
    cyl(0.07, 0.004, frame((sx * 0.15, 0.802, 0.3), Y), NOIR, 32, 0.0)
    ring(0.075, 0.006, frame((sx * 0.15, 0.802, 0.3), Y), STEELC, 32)
    box((0.08, 0.2, 0.08), at(sx * 0.1, 0.58, 0.26), DARK, 0.01)
blob((0, 0.2, 0.13), (0.1, 0.38, 0.04), 3.0, DARK, name="ventre")

piece_colours(3)
if GAME:  # its weapon module takes the nose gun's place (user 22/12; render/units.ts NOSE_MOUNTS); after piece_colours, whose tints go by order
    for o in GUN:
        bpy.data.objects.remove(o, do_unlink=True)
done()
