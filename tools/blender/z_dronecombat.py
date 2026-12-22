"""The Z Drone de combat after its 2D board (xcraft-revues/z/concepts-1912/origine/dronecombat.jpg and its front, side
and top views in xcraft-revues/z/unites-2012/dronecombat/ref; backlog 170, units 20/12): a rust beetle on four legs.
A long faceted shell of angular rust and steel plates with thin straight joints, a long cyan strip between dark rails
down each flank, a double cyan light near the back of its spine; the top's plates after the 2D's top view; a rounded
helmet before it, its top one long curve, its crown plate running down to the eyes as their brow, two small face
panels slanted back from a small nose, a red eye sunk in each; a gun along the head's left side, a cyan muzzle; under
it a wide socle (a stepped junction block, ribbed drums, pistons); four tapering jointed legs, the back ones hung under
the belly: a coxa to a cyan hub, a rust thigh up to a small knee hub under a rust guard, a long rust shin narrowing to
a dark ankle of rams and a pivot, a rust foot, a long angular claw ahead (cyan in its back) and a short talon behind. Every length below is measured on the 2D's orthographic views (0.5 high, 0.7 across,
0.9 long). Each plate is one piece of the Drone's copper (its own patch of the plate image: the "piece" attribute).
Each leg is a node zleg_<pair>_<l|r> pivoting at its hip, its shin zshin_ at the knee (render/gait.ts walks them).
Usage: Blender -b --factory-startup -P tools/blender/z_dronecombat.py -- <texture dir> <out dir> [game=<dir>]
"""
import math
import os
import random

MODEL, BUDGET = "dronecombat", 200000  # no cut here: tools/blender/z_cut.sh takes it down, its relief baked back
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())

HALO = True
GRADE = None  # its colour as painted, matt (z_octopode.py)
PBR = (0.0, 0.0, 0.9)

# the Drone's copper (v39) and its cab's dark steel, from the inside of one plate of its tile, mirrored seamless
# (xcraft-revues/z/unites-2012/drone/texture-2d/tuile-drone-plaque*.png): no rivet grid, one plate = one piece
PLATE_IMG = "../../unites-2012/drone/texture-2d/tuile-drone-plaque.png"
GREY_IMG = "../../unites-2012/drone/texture-2d/tuile-drone-plaque-gris.png"
RUST = warm(worn(riveted("rouille_combat", PLATE_IMG, (2.5, 1.55, 1.05), 2.0, metal=0.2, rough=0.7, bump=0.12, wear=0.7,
                         bare=(0.78, 0.52, 0.36)), edge=0.008, stain=0.03, streak=0.08, k=4.0), PLATE_IMG, 0.0, 0.5)
DARK = warm(worn(riveted("sombre_combat", GREY_IMG, (0.6, 0.58, 0.56), 2.0, metal=0.3, rough=0.6, bump=0.12, wear=0.6,
                         bare=(0.5, 0.47, 0.43)), stain=0.03, streak=0.08, k=4.0), GREY_IMG, 0.0, 0.5)
STEELC = warm(worn(riveted("acier_combat", GREY_IMG, (0.9, 0.88, 0.86), 2.0, metal=0.45, rough=0.45, bump=0.1, wear=0.9,
                           bare=(0.75, 0.72, 0.68)), 0.003, 0.03, 0.05, k=4.0), GREY_IMG, 0.0, 0.4)
NOIR = plain("noir_combat", (0.015, 0.014, 0.013), rough=0.8)
RED = plain("yeux_combat", (0.25, 0.0, 0.0), rough=0.15)
RED.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (1.0, 0.0, 0.0, 1)
RED.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 1.0
CY = plain("cyan_combat", (0.0, 0.05, 0.08), glow=0.9)
CY.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (0.0, 0.9, 1.0, 1)
OWN_GLOWS = {RED: ((1.0, 0.0, 0.0), 1.0), CY: ((0.0, 0.9, 1.0), 0.9)}
if LOW:  # for the game: one skin where the plates stand, the joints left to the texture, the lights whole
    lean_shapes({"coque": 0.011, "tete": 0.002})

    def ring(R, r, m, mat, seg=24, scale=None):
        """A light's ring alone, flat."""
        if mat is not CY:
            return None
        k = 12
        me = bpy.data.meshes.new("anneau")
        me.from_pydata([m @ Vector((q * math.cos(2 * math.pi * i / k), q * math.sin(2 * math.pi * i / k), 0.004)) for q in (R - r, R + r) for i in range(k)],
                       [], [(i, i + k, (i + 1) % k + k, (i + 1) % k) for i in range(k)])
        me.materials.append(mat)
        o = bpy.data.objects.new("anneau", me)
        bpy.context.collection.objects.link(o)
        return o


BLUEP = quadri_paints(1 if DIRT is None else DIRT, "drone")[-1]   # the Quadripode's worn blue
for m in (RUST, DARK, STEELC):
    per_piece(m)
# v21: the hand-painted tiles of the Octopode and the Mastodonte (user 22/12 on them: « éviter un aspect tacheté, pas
# avoir un aspect uni »), matt, in place of the photo ones, whose scratches read as marble veins and whose worn edges as
# pale outlines: the 2D's copper is close to the Octopode's bronze, its steel to the Mastodonte's grey
repaint(RUST, "../../unites-2012/octopode/texture-peinte/peint-manchon-bronze.png", (0.84, 0.8, 1.05), scale=2.4)
repaint(DARK, "../../unites-2012/mastodonte/texture-peinte/finale-metal-gris.png", (0.85, 0.92, 1.0), scale=2.4)
repaint(STEELC, "../../unites-2012/mastodonte/texture-peinte/finale-metal-gris.png", (1.08, 1.14, 1.22), scale=2.4)
for m in (RUST, DARK, STEELC):
    for n in m.node_tree.nodes:
        if n.type == "MIX" and n.blend_type == "MIX" and not n.inputs[7].links:
            c = tuple(n.inputs[7].default_value)[:3]
            if c[0] > 0.15 and c[0] > 2 * c[1] and c[1] > 1.5 * c[2]:
                n.inputs[7].default_value = (0.07, 0.062, 0.055, 1)   # the tile carries the rust: neutral grime
            elif min(c) > 0.3:                                        # worn edges: dull metal, not pale outlines
                n.inputs[7].default_value = (0.24, 0.2, 0.17, 1)
        elif n.type == "BRIGHTCONTRAST":
            n.inputs["Contrast"].default_value = 0.0
        elif n.type == "TEX_IMAGE":
            n.projection_blend = 0.04
    calm(m, keep=1.0, swap=0.0, stains=2.4, wide=2.0)
    matte(m, edge=0.0016)
# the 2D's two rusts: the shell a dark red-brown, the legs and the head's plates a lighter bare copper
COPPER = RUST.copy()
COPPER.name = "cuivre_combat"
for m, c in ((RUST, (0.7, 0.54, 0.72)), (COPPER, (0.92, 1.0, 1.25))):
    for n in m.node_tree.nodes:
        if n.type == "MIX" and n.blend_type == "MULTIPLY" and not n.inputs[7].links:
            n.inputs[7].default_value = (*c, 1)


def chipped(m, col, lo, hi, scale=13.0):
    """Wear in the colour (user 22/12: more wear, as the 2D's): ragged patches of col, more of them the lower lo is."""
    N, L = m.node_tree.nodes, m.node_tree.links
    p = N["Principled BSDF"]
    src = p.inputs["Base Color"].links[0].from_socket
    co = N.new("ShaderNodeTexCoord")
    nz = N.new("ShaderNodeTexNoise")
    nz.inputs["Scale"].default_value, nz.inputs["Detail"].default_value, nz.inputs["Roughness"].default_value = scale, 8.0, 0.68
    L.new(co.outputs["Object"], nz.inputs["Vector"])
    k = N.new("ShaderNodeMapRange")
    k.inputs["From Min"].default_value, k.inputs["From Max"].default_value, k.inputs["To Max"].default_value = lo, hi, 0.8
    L.new(nz.outputs["Fac"], k.inputs["Value"])
    mx = N.new("ShaderNodeMix"); mx.data_type = "RGBA"
    L.new(k.outputs[0], mx.inputs[0])
    L.new(src, mx.inputs[6])
    mx.inputs[7].default_value = (*col, 1)
    L.new(mx.outputs[2], p.inputs["Base Color"])


chipped(RUST, (0.05, 0.042, 0.038), 0.515, 0.565)
chipped(COPPER, (0.06, 0.05, 0.045), 0.54, 0.6)
chipped(STEELC, (0.17, 0.065, 0.03), 0.54, 0.62)


def blob(c, r, e=2.6, mat=None, keep=None, grow=1.0, n=(32, 18), name="coque"):
    """A superellipsoid (centre c, semi-axes r, exponent e: 2 an ellipsoid, higher boxier), as the hull of its points;
    keep(p) picks the points kept (a plate cut out of it), grow scales it about c (a plate laid over the base)."""
    def f(a):
        return math.copysign(abs(a) ** (2 / e), a)
    if LOW:
        n = (8, 4)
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


def blade(p0, p1, p2, n, off, w, d, mat, t0=0.0, t1=1.0, k=5):
    """An angular claw in one piece along the quadratic curve p0 p1 p2, from t0 to t1 of it, k straight facets: w across
    (along n), d deep, off its distance from the curve along n and up its back, each (at p0, at p2)."""
    if LOW:
        k = min(k, 3)
    up = off[2] if isinstance(off[2], tuple) else (off[2], off[2])
    p0, p1, p2 = Vector(p0), Vector(p1), Vector(p2)
    bm = bmesh.new()
    rings = []
    for i in range(k + 1):
        t = t0 + (t1 - t0) * i / k
        a = ((p1 - p0) * (1 - t) + (p2 - p1) * t).normalized()
        u = n.cross(a).normalized()
        u = u if (u - (p2 - p0).normalized() * u.dot((p2 - p0).normalized())).dot(p1 - (p0 + p2) / 2) > 0 else -u   # its back
        ww, dd = w[0] + (w[1] - w[0]) * t, d[0] + (d[1] - d[0]) * t
        c = p0 * (1 - t) ** 2 + p1 * 2 * t * (1 - t) + p2 * t * t + n * (off[0] + (off[1] - off[0]) * t) + u * (up[0] + (up[1] - up[0]) * t)
        rings.append([bm.verts.new(c + n * x * ww + u * z * dd) for x, z in ((-0.4, -0.5), (0.4, -0.5), (0.45, 0.45), (-0.45, 0.45))] if LOW else
                     [bm.verts.new(c + n * x * ww + u * z * dd) for x, z in ((-0.5, -0.1), (-0.28, -0.5), (0.28, -0.5), (0.5, -0.1),
                                                                            (0.5, 0.22), (0.3, 0.5), (-0.3, 0.5), (-0.5, 0.22))])
    for a, b in zip(rings, rings[1:]):
        for j in range(len(a)):
            bm.faces.new((a[j], a[(j + 1) % len(a)], b[(j + 1) % len(a)], b[j]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new("griffe")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("griffe", me)
    bpy.context.collection.objects.link(o)
    return finish(o, mat, 0.0 if LOW else 0.001)


LEAN = 0.45  # the face leans forward, its top ahead of its foot (user 22/12: « pour accentuer son côté agressif »)


def lean(p, full=False):
    """The head's front sheared forward above z 0.345, from nothing at y -0.17 to all of LEAN at its front."""
    p = Vector(p)
    k = 1.0 if full else min(1.0, max(0.0, (-0.17 - p.y) / 0.08))
    return Vector((p.x, p.y - LEAN * (p.z - 0.345) * k, p.z))


def pl(pts, x):
    """The polyline pts [(x, y), ...] at x (held flat past its ends)."""
    x = abs(x)
    if x <= pts[0][0]:
        return pts[0][1]
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        if x <= x1:
            return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
    return pts[-1][1]


def loft(secs, mat, keep=None, grow=1.0, n=40, e=2.2, name="tete"):
    """A rounded helmet: the hull of superellipse sections (y, half width, centre z, half height); keep(p, s) picks
    the points kept (s: the height on the section, -1 to 1), grow scales each section about its centre."""
    def f(a):
        return math.copysign(abs(a) ** (2 / e), a)
    if LOW:
        if grow > 1.0:
            return None
        n = 16
    pts = []
    for y, rx, zc, rz in secs:
        for j in range(n):
            u = 2 * math.pi * j / n
            s = f(math.sin(u))
            p = Vector((rx * f(math.cos(u)) * grow, y, zc + rz * s * grow))
            if keep is None or keep(p, s):
                pts.append(lean(p))
    return solid(pts, mat, 0.004, name)


# ---------------------------------------------------------------- the shell: y -0.05 to 0.465, z 0.27 to 0.47
# a faceted hull (user 22/12: « plus anguleuses, avec moins de courbe, comme sur l'original »; the body a little lower and
# narrower), its plates cut out of its own surface along outlines of straight segments, traced on the 2D's top view
# (px, dx from the spine, y down) and its side view (px)
STATIONS = [(-0.05, 0.1, 0.405, 0.288), (0.04, 0.142, 0.452, 0.272), (0.13, 0.157, 0.469, 0.274), (0.24, 0.16, 0.468, 0.278),
            (0.33, 0.149, 0.45, 0.286), (0.41, 0.109, 0.408, 0.3), (0.465, 0.052, 0.364, 0.318)]   # y, half width, top, bottom


def strip_z(y):
    """The height of the flank's long light: it rises a little to the back."""
    return 0.324 + 0.05 * (y - 0.026)


HULL = []
for y, w, zt, zb in STATIONS:
    zc = strip_z(y)
    h = zt - zc - 0.018
    for x, z in ((0.28, zt), (0.52, zt - 0.17 * h), (0.82, zt - 0.55 * h), (1.0, zc + 0.018), (0.985, zc - 0.02),
                 (0.82, zb + 0.014), (0.5, zb)):
        HULL += [Vector((sx * x * w, y, z)) for sx in (-1, 1)]


def block(planes, mat, name="coque"):
    """The hull cut by planes ((n, d): kept where n.p >= d), closed."""
    bm = hull_mesh(HULL)
    for n, d in planes:
        n = Vector(n)
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=n * d, plane_no=-n, clear_outer=True)
    pts = [v.co.copy() for v in bm.verts]
    bm.free()
    return solid(pts, mat, 0.003, name)


# the dark body the joints show, open in front round the neck
block([((0, 1, 0), 0.036)], DARK)
for sx in (-1, 1):
    block([((sx, 0, 0), 0.08)], DARK)


def top(sx, *pts):
    """Points (dx, y) of the 2D's top view, on the model."""
    return [Vector((sx * a / 1165, 0.47 - (b - 25) / 1100)) for a, b in pts]


def side(*pts):
    """Points of the 2D's side view, on the model: (y, z)."""
    return [Vector(((a - 705) / 1340 - 0.045, (880 - b) / 1483)) for a, b in pts]


def inset(poly, g):
    """The polygon moved in by g all round, its corners kept sharp."""
    if sum(p.x * q.y - q.x * p.y for p, q in zip(poly, poly[1:] + poly[:1])) < 0:
        poly = poly[::-1]
    out = []
    for o, p, q in zip(poly[-1:] + poly[:-1], poly, poly[1:] + poly[:1]):
        u, v = (p - o).normalized(), (q - p).normalized()
        m, n = Vector((-u.y, u.x)), Vector((-v.y, v.x))
        out.append(p + (m + n) * g / max(0.35, 1 + m.dot(n)))
    return out


def plaque(poly, sx=0, mat=RUST, t=0.011, gap=0.0022, bevel=0.0018, name="plaque"):
    """A plate: the hull's surface inside poly, seen from above (sx 0) or from the side sx, t thick; gap: half a joint."""
    if LOW and mat is not CY:
        return None
    poly = inset(poly, gap)
    ax = 0 if sx else 2
    flat = (lambda p: Vector((p.y, p.z))) if sx else (lambda p: Vector((p.x, p.y)))
    bm = hull_mesh(HULL)
    for p, q in zip(poly, poly[1:] + poly[:1]):
        d = (q - p).normalized()
        co, no = ((0, p.x, p.y), (0, -d.y, d.x)) if sx else ((p.x, p.y, 0), (-d.y, d.x, 0))
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-6, plane_co=co, plane_no=no)
    bm.normal_update()

    def within(c):
        r = False
        for p, q in zip(poly, poly[1:] + poly[:1]):
            if (p.y > c.y) != (q.y > c.y) and c.x < p.x + (c.y - p.y) * (q.x - p.x) / (q.y - p.y):
                r = not r
        return r
    # the faces turned that way only: from above, down to the flank's light
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal[ax] * (sx or 1) < 0.12 or not within(flat(f.calc_center_median()))], context="FACES")
    assert bm.faces, name
    bmesh.ops.dissolve_limit(bm, angle_limit=0.01, verts=bm.verts[:], edges=bm.edges[:])
    if LOW:  # a light: its face alone, just out of the one skin
        bm.normal_update()
        for v, p in [(v, v.co + v.normal * max(t, 0.013)) for v in bm.verts]:
            v.co = p
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    if LOW:
        return finish(o, mat)
    s = o.modifiers.new("s", "SOLIDIFY")
    s.thickness, s.offset, s.use_even_offset = t, 1.0, True
    return finish(o, mat, bevel)


# the spine: two long plates, their slot closing before the front one, small ones behind the double light, a back cap
plaque(top(1, (-44, 402), (44, 402), (44, 352), (2, 352), (2, 165), (-2, 165), (-2, 352), (-44, 352)), mat=RUST, name="dos")
for sx in (-1, 1):
    plaque(top(sx, (0, 164), (44, 164), (44, 353), (0, 353)), name="dos")
    plaque(top(sx, (0, 55), (44, 55), (44, 104), (0, 104)), name="dos")
    plaque(top(sx, (1, 104), (44, 104), (44, 164), (1, 164)), mat=DARK, t=0.015, gap=0.001, name="cadre")
    plaque(top(sx, (9, 112), (36, 112), (36, 156), (9, 156)), mat=CY, t=0.0165, gap=0.0, name="cyan")
plaque(top(1, (-44, 402), (44, 402), (44, 502), (-44, 502)), mat=COPPER, name="dos_avant")
plaque(top(1, (-46, -40), (46, -40), (46, 55), (-46, 55)), name="cul")
for sx in (-1, 1):
    # the band either side: wide behind, stepped in to a narrow run, split once; it ends over the neck
    plaque(top(sx, (45, 34), (88, 72), (114, 112), (114, 165), (87, 200), (86, 318), (45, 344)), t=0.013, name="dos_cote")
    plaque(top(sx, (45, 344), (86, 318), (89, 420), (97, 504), (45, 502)), t=0.013, name="dos_cote")
    # dark plates behind and before the flank's rust ones
    plaque(top(sx, (47, -60), (260, -60), (260, 118), (150, 118), (114, 111), (89, 71), (47, 33)), mat=STEELC, name="flanc_cul")
    plaque(top(sx, (114, 112), (150, 118), (260, 118), (260, 166), (114, 166)), mat=RUST, name="flanc_arriere")
    # the grey plate and its joint with the rust one: straight segments
    plaque(top(sx, (88, 201), (115, 167), (260, 167), (260, 226), (166, 236), (134, 262), (130, 284), (107, 327), (88, 330)), mat=STEELC, name="flanc_gris")
    plaque(top(sx, (88, 331), (107, 328), (130, 285), (134, 263), (166, 237), (260, 227), (260, 330), (170, 322), (113, 344)), name="flanc")
    plaque(top(sx, (113, 345), (170, 323), (260, 331), (260, 520), (150, 520), (118, 452)), mat=BLUEP, name="flanc_avant")   # the player's colour (user 22/12)
    plaque(top(sx, (89, 335), (112, 345), (117, 452), (149, 521), (260, 521), (260, 640), (95, 640), (98, 504), (91, 420)), mat=STEELC, name="flanc_joue")
    # the flank: the long light and the short ones before and after it, between two dark rails; the rail steps up behind
    # round a short light of its own; angular plates below
    plaque(side((690, 376), (800, 374), (1372, 340), (1372, 352), (800, 389), (690, 394)), sx, DARK, 0.014, 0.0, name="rail")
    plaque(side((690, 420), (800, 412), (1372, 376), (1372, 388), (800, 427), (690, 432)), sx, DARK, 0.014, 0.0, name="rail")
    for a, b in ((660, 714), (1304, 1374)):                      # closed by a dark block at either end
        plaque(side((a, 392 - (a - 700) * 0.055), (b, 392 - (b - 700) * 0.055), (b, 424 - (b - 700) * 0.055), (a, 424 - (a - 700) * 0.055)), sx, DARK, 0.0135, 0.0, name="rail")
    for k0, k1 in ((722, 786), (802, 1222), (1236, 1296)):
        m = lambda k: 407 - (k - 722) * 0.0613
        plaque(side((k0, m(k0) - 10), (k1, m(k1) - 10), (k1, m(k1) + 10), (k0, m(k0) + 10)), sx, CY, 0.009, 0.0, 0.0, "cyan")
    plaque(side((1000, 372), (1040, 314), (1152, 310), (1186, 360)), sx, DARK, 0.0165, 0.0, name="capot_lampe")
    plaque(side((1036, 351), (1046, 336), (1140, 331), (1150, 344)), sx, CY, 0.0185, 0.0, 0.0, "cyan")
    for poly, mat in ((((680, 434), (800, 429), (850, 426), (822, 500), (680, 500)), STEELC),
                      (((850, 426), (1130, 408), (1160, 440), (1150, 500), (822, 500)), RUST),
                      (((1130, 408), (1390, 390), (1390, 500), (1150, 500), (1160, 440)), STEELC)):
        plaque(side(*poly), sx, mat, name="flanc_bas")

# ---------------------------------------------------------------- the neck and the machinery under it all
UP0 = Vector((0, 0, 1))
cyl(0.062, 0.12, frame((0, -0.01, 0.365), Vector((0, 1, 0))), DARK, 12, 0.006)                     # the neck
for k in range(4):
    ring(0.063, 0.006, frame((0, -0.05 + k * 0.022, 0.365), Vector((0, 1, 0))), STEELC, 12)
# the legs' socle right under the shell, its drum between the two pairs of legs, at the front of the abdomen, where the
# whole balances (user 22/12: « avancé entre les deux pattes, au niveau de l'avant de l'abdomen, au point d'équilibre »)
SY = 0.06
slab(-0.1, 0.1, [(-0.02, 0.3), (0.0, 0.262), (0.27, 0.262), (0.36, 0.3)], DARK, 0.006)          # the shell's underside
for k in range(6):
    box((0.17, 0.016, 0.012), at(0, 0.125 + k * 0.03, 0.26), STEELC, 0.003)
for sx in (-1, 1):
    for y in (0.0, 0.085):
        box((0.02, 0.05, 0.022), at(sx * 0.108, y, 0.27), DARK, 0.004)
        box((0.006, 0.03, 0.007), at(sx * 0.118, y, 0.27), CY, 0.0)
cyl(0.07, 0.06, frame((0, SY, 0.255), UP0), DARK, 16, 0.006)                                   # the drum
ring(0.072, 0.006, frame((0, SY, 0.25), UP0), STEELC, 16)
solid([(sx * x, SY + e * y, z) for sx in (-1, 1) for e in (-1, 1)
       for x, y, z in ((0.07, 0.115, 0.24), (0.1, 0.09, 0.225), (0.1, 0.09, 0.195), (0.06, 0.08, 0.165))], DARK, 0.006, "ventre")
for k in range(5):
    box((0.14, 0.014, 0.02), at(0, SY - 0.06 + k * 0.03, 0.172), STEELC, 0.004)

# the junction under the chin the legs hang from (the 2D's front view): a stepped block, its top a grille, a rust
# plate grooved across in the middle, a narrower dark foot, segmented dark columns down its sides, two cyan slots
JY = -0.06
box((0.13, 0.055, 0.03), at(0, JY, 0.25), DARK, 0.006)
for k in range(3):
    box((0.11, 0.006, 0.005), at(0, JY - 0.029, 0.24 + k * 0.009), STEELC, 0.001)
box((0.1, 0.05, 0.048), at(0, JY, 0.21), COPPER, 0.006)
box((0.08, 0.004, 0.004), at(0, JY - 0.026, 0.212), NOIR, 0.0)
box((0.08, 0.004, 0.004), at(0, JY - 0.026, 0.198), NOIR, 0.0)
box((0.075, 0.045, 0.035), at(0, JY + 0.003, 0.168), DARK, 0.008)
for k in range(2):
    box((0.06, 0.005, 0.004), at(0, JY - 0.021, 0.16 + k * 0.012), STEELC, 0.001)
for sx in (-1, 1):
    for k in range(3):
        box((0.026, 0.045, 0.026), at(sx * 0.066, JY + 0.004, 0.172 + k * 0.03), DARK, 0.007)
    box((0.026, 0.006, 0.008), at(sx * 0.064, JY - 0.032, 0.272), CY, 0.001)

# ---------------------------------------------------------------- the head: a rounded helmet, y -0.26 to -0.04
HEAD = ((-0.04, 0.072, 0.368, 0.072), (-0.09, 0.09, 0.362, 0.093), (-0.14, 0.092, 0.358, 0.094),
        (-0.19, 0.08, 0.352, 0.083), (-0.23, 0.058, 0.345, 0.06), (-0.258, 0.026, 0.338, 0.034))
loft(HEAD, DARK, name="tete")
# its curved crown, one rust plate down the middle, grey steel plates either side of it, rust plates on its cheeks
# (its front is the grey forehead plate: user 22/12, « reprendre ici l'idée d'une continuité entre les deux "sourcils" »)
CROWN = lambda p, s: abs(p.x) < 0.046 + min(0.0, p.y + 0.19) * 0.15 and s > 0.32
loft(HEAD, COPPER, lambda p, s: CROWN(p, s) and p.y > -0.2, 1.025, name="crane")
loft(HEAD, STEELC, lambda p, s: CROWN(p, s) and p.y < -0.18, 1.03, name="front")
loft(HEAD, STEELC, lambda p, s: 0.056 < abs(p.x) < 0.07 and s > 0.36 and p.y > -0.21, 1.02, name="crane_cote")
loft(HEAD, RUST, lambda p, s: abs(p.x) > 0.055 and -0.7 < s < 0.3 and -0.155 < p.y < -0.075, 1.025, name="tempe")
# the face: two small panels slanted back from the nose, each with its eye sunk in it, under a grey brow; a small nose
# plate between them; a grille for a mouth; all of it leant forward


def face_y(x, front=-0.268):
    return front + (abs(x) - 0.018) * 1.0


def F(x, z, o=0.0):
    """A point on the face (its slanted panels, the nose between them), leant forward; o: out of it."""
    y = face_y(x) if abs(x) > 0.018 else -0.268
    n = Vector((math.copysign(1.0, x) if abs(x) > 0.018 else 0.0, -1, -LEAN)).normalized()
    return lean(Vector((x, y, z)), True) + n * o


FN = Vector((0, -1, -LEAN)).normalized()                                                           # the face's normal
for sx in (-1, 1):
    pn = Vector((sx * 1.0, -1, -LEAN)).normalized()
    quad = [(0.02, 0.334), (0.066, 0.33), (0.066, 0.372), (0.02, 0.37)]
    solid([F(sx * x, z, o) for x, z in quad for o in (0.0, -0.016)], RUST, 0.003, "joue_oeil")
    E = F(sx * 0.044, 0.352)
    cyl(0.02, 0.014, frame(E, pn), NOIR, 20, 0.002)                                               # the socket
    ball(0.0125, E + pn * 0.002, RED, 16)
    beam((sx * 0.0945, -0.13, 0.352), (sx * 0.0945, -0.09, 0.352), 0.006, 0.008, CY, 0.0)
    # the brow: the crown's grey side plate run on down over the eye, thinning to a point by the nose, its inner end
    # lower, a frown (user 22/12: « s'arrêter de manière effilée et aérodynamique, comme des sourcils froncés »)
    brow = [(0.064, 0.39, 0.016, 0.008), (0.052, 0.384, 0.013, 0.007), (0.04, 0.379, 0.01, 0.006),
            (0.029, 0.3735, 0.008, 0.006)]
    pts = []
    for x, z, h, d in brow:
        for e in (-1, 1):
            pts += [F(sx * x, z + e * h / 2, 0.004 + d), F(sx * x, z + e * h / 2, -0.01)]
    pts += [lean(Vector((sx * 0.068, -0.2, 0.41))), lean(Vector((sx * 0.058, -0.2, 0.418))),
            lean(Vector((sx * 0.068, -0.2, 0.392)))]
    solid(pts, STEELC, 0.003, "sourcil")
# under it a visor whose lower edge carries one brow's on to the other
def crown(x, y):
    """The top of the crown plate at (x, y), leant."""
    for a, b in zip(HEAD, HEAD[1:]):
        if b[0] <= y <= a[0]:
            t = (y - a[0]) / (b[0] - a[0])
            rx, zc, rz = (a[i] + (b[i] - a[i]) * t for i in (1, 2, 3))
            return lean(Vector((x, y, zc + 1.045 * rz * (1 - abs(x / rx / 1.045) ** 2.2) ** (1 / 2.2))))


solid([F(sx * 0.031, z, o) for sx in (-1, 1) for z, o in ((0.3695, 0.0095), (0.377, 0.0105), (0.3695, -0.01))]
      + [crown(x, -0.233) - Vector((0, 0, dz)) for x in (-0.032, -0.016, 0.0, 0.016, 0.032) for dz in (0.0, 0.012)],
      STEELC, 0.003, "visiere")
solid([F(sx * w, z, o) for sx in (-1, 1) for w, z, o in ((0.025, 0.374, 0.004), (0.021, 0.304, 0.004),
                                                          (0.025, 0.374, -0.012), (0.021, 0.304, -0.012))]
      + [F(0, 0.31, 0.006)], COPPER, 0.003, "nez")
# the chin after the 2D's front view, painted (user 22/12: « Peut être utiliser plutôt une texture pour reproduire la bouche
# d'aération et l'effet mandibule du menton? »): one block closing the face between the jaw plates, from under the nose
# to a low lip, its vent and its stepped mandible in the texture, with their relief (z_drone_menton.py)
MENTON = os.path.join(RIVET_DIR, "../../unites-2012/dronecombat/menton/")


def chin_paint():
    m = plain("menton_combat", (0.1, 0.1, 0.1), rough=0.9)
    N, L = m.node_tree.nodes, m.node_tree.links
    p = N["Principled BSDF"]
    p.inputs["Specular IOR Level"].default_value = 0.08
    co, xyz, uv = N.new("ShaderNodeTexCoord"), N.new("ShaderNodeSeparateXYZ"), N.new("ShaderNodeCombineXYZ")
    L.new(co.outputs["Object"], xyz.inputs[0])
    for out, to, lo, hi in (("X", "X", -0.046, 0.046), ("Z", "Y", 0.256, 0.3177)):   # the drawing seen from the front
        r = N.new("ShaderNodeMapRange")
        r.inputs["From Min"].default_value, r.inputs["From Max"].default_value = lo, hi
        L.new(xyz.outputs[out], r.inputs["Value"])
        L.new(r.outputs[0], uv.inputs[to])
    for f, space in (("couleur", "sRGB"), ("relief", "Non-Color")):
        t = N.new("ShaderNodeTexImage")
        t.image, t.extension = bpy.data.images.load(MENTON + f"menton-{f}.png"), "EXTEND"
        t.image.colorspace_settings.name = space
        L.new(uv.outputs[0], t.inputs["Vector"])
        if f == "couleur":
            L.new(t.outputs["Color"], p.inputs["Base Color"])
        else:
            b = N.new("ShaderNodeBump")
            b.inputs["Strength"].default_value, b.inputs["Distance"].default_value = 1.0, 0.004
            L.new(t.outputs["Color"], b.inputs["Height"])
            L.new(b.outputs["Normal"], p.inputs["Normal"])
    return m


CHIN = [(0.046, 0.314), (0.046, 0.292), (0.036, 0.268), (0.028, 0.2615)]                    # its outline, half of it
solid([F(sx * x, z, 0.001) for sx in (-1, 1) for x, z in CHIN + [(0.018, 0.314), (0.0179, 0.2615)]]
      + [lean(Vector((sx * x, -0.19, z))) for sx in (-1, 1) for x, z in ((0.046, 0.314), (0.044, 0.29), (0.026, 0.275))],
      chin_paint(), 0.0, "zz_menton")                                                       # last by name: see SPARE
# the five pieces it replaces, removed at the end: each piece's patch of paint is drawn in the order of
# the names (piece_colours), so without them every other piece's rust would move, on a model the user has approved
SPARE = [box((0.01, 0.01, 0.01), frame(F(0, 0.28, -0.03), FN), NOIR, 0.0) for _ in range(4)]
for sx in (-1, 1):
    # the helmet's side plate cut round the eye as the 2D's profile (user 22/12: « reprendre ici le motif latéral de la forme
    # 2D [...] qui donne un look plus agressif »): its front edge down behind the eye, stepping forward under it, then
    # slanting back along the jaw. In two plates: the edge is hollow there
    def side_(z, y, g=1.05):
        """The helmet's side at (y, z), leant, a plate g out."""
        for a, b in zip(HEAD, HEAD[1:]):
            if b[0] <= y <= a[0]:
                t = (y - a[0]) / (b[0] - a[0])
                rx, zc, rz = (a[i] + (b[i] - a[i]) * t for i in (1, 2, 3))
                k = min(0.98, abs(z - zc) / rz / g)
                return lean(Vector((sx * g * rx * (1 - k ** 2.2) ** (1 / 2.2), y, z)))
    def level(ps):
        """The points brought sideways onto their mean plane: a flat plate, no fold across it."""
        import numpy as np
        a = np.array([(p.y, p.z, 1.0) for p in ps])
        k = np.linalg.lstsq(a, np.array([p.x for p in ps]), rcond=None)[0]
        return [Vector((float(k @ (p.y, p.z, 1.0)), p.y, p.z)) for p in ps]
    inside = lambda p: Vector((p.x * 0.86, p.y + 0.004, p.z))
    TEMPLE = [F(sx * x, z, 0.007) for x, z in ((0.066, 0.384), (0.0655, 0.336))] + [side_(z, y) for z, y in ((0.392, -0.165), (0.338, -0.165))]
    JAW = [F(sx * x, z, 0.007) for x, z in ((0.064, 0.334), (0.046, 0.327), (0.043, 0.308), (0.033, 0.28), (0.044, 0.262))] \
        + [side_(z, y) for z, y in ((0.334, -0.165), (0.3, -0.165))] + [lean(Vector((sx * 0.056, -0.175, 0.268)))]
    TEMPLE, JAW = level(TEMPLE), level(JAW)
    solid(TEMPLE + [inside(p) for p in TEMPLE], STEELC, 0.003, "tempe_casque")
    solid(JAW + [inside(p) for p in JAW], STEELC, 0.003, "machoire")
    on = surface_of(JAW)
    for z, y, w in ((0.293, -0.218, 0.02), (0.304, -0.194, 0.012)):       # its cyan slots, low on the cheek
        q, m_ = on(Vector((sx * 0.3, y, z)), Vector((-sx, 0, 0)))
        box((w, 0.006, 0.005), frame(q - m_ * 0.001, m_, Vector((0, 0.35, 1))), CY, 0.0)
SPARE.append(box((0.01, 0.01, 0.01), frame(F(0, 0.28, -0.03), FN), NOIR, 0.0))

# ---------------------------------------------------------------- the gun along the head's left side, z 0.34
GX, GZ = -0.145, 0.34
A = Vector((0, -1, 0))
box((0.082, 0.15, 0.082), at(GX, -0.2, GZ), DARK, 0.014)                                       # its housing, angular
box((0.09, 0.13, 0.045), at(GX, -0.2, GZ + 0.026), RUST, 0.012)
box((0.05, 0.19, 0.045), at(GX, -0.37, GZ), DARK, 0.008)                                        # the barrel
for y in (-0.455, -0.29):
    box((0.058, 0.02, 0.053), at(GX, y, GZ), STEELC, 0.005)                                     # its collars
cyl(0.03, 0.02, frame((GX, -0.47, GZ), A), DARK, 24, 0.004)                                     # the muzzle
cyl(0.022, 0.004, frame((GX, -0.48, GZ), A), NOIR, 24, 0.0)            # a cyan ring and core in a dark bore, as the 2D's
ring(0.017, 0.0025, frame((GX, -0.482, GZ), A), CY, 24)
cyl(0.009, 0.006, frame((GX, -0.481, GZ), A), CY, 16, 0.0)
for sx in (-1, 1):
    box((0.006, 0.13, 0.01), at(GX + sx * 0.026, -0.37, GZ), CY, 0.0)                          # strips down its sides

# ---------------------------------------------------------------- the legs, after the 2D's front and side views
# (hip in the socle, its hub, knee at the top, ankle pivot, the way the foot points)
LEGS = [(0, (0.085, 0.02, 0.205), (0.13, -0.015, 0.2), (0.175, -0.125, 0.27), (0.185, -0.22, 0.09), (0.185, -0.32, 0.0)),
        (1, (0.085, 0.1, 0.205), (0.14, 0.12, 0.2), (0.235, 0.285, 0.27), (0.255, 0.36, 0.085), (0.275, 0.45, 0.0))]
RIG = []
UP = Vector((0, 0, 1))


def hub(p, n, r, depth):
    """A joint: a dark drum across, a steel rim, a cyan ring and a dark lens on its outer face."""
    o = p + n * depth / 2
    if LOW:
        return [cyl(r, depth, frame(p, n), DARK, 12, 0.0, False), ring(r * 0.62, r * 0.12, frame(o, n), CY)]
    return [cyl(r, depth, frame(p, n), DARK, 24, 0.004),
            ring(r * 0.95, r * 0.12, frame(o, n), STEELC, 24),
            ring(r * 0.62, r * 0.09, frame(o + n * 0.001, n), CY, 24),
            cyl(r * 0.45, 0.006, frame(o + n * 0.002, n), NOIR, 16, 0.002)]


for pair, hip, hb, knee, ankle, toe in LEGS:
    for side in ("l", "r"):
        sx = -1 if side == "l" else 1
        H, B, K, Ak, T = (Vector((sx * v[0], v[1], v[2])) for v in (hip, hb, knee, ankle, toe))
        dh = Vector((T.x - H.x, T.y - H.y, 0)).normalized()
        n = Vector((dh.y, -dh.x, 0))
        if n.x * sx < 0:
            n = -n
        fwd = Vector((T.x - Ak.x, T.y - Ak.y, 0)).normalized()
        hn = Vector((sx, -0.9, 0)).normalized() if pair == 0 else n                # the front hubs face out and ahead
        thigh = [seg(H, B, 0.055, 0.055, DARK, n, 3.0, 1.2, "coxa")] + hub(B, hn, 0.034, 0.06)
        kd = (K - B).normalized()
        thigh.append(taper(B + kd * 0.02, K + kd * 0.03, 0.055, 0.05, 0.075, 0.07, n, COPPER, name="cuisse"))
        thigh.append(rod(B, K, 0.018, DARK, 12, 0.003))
        thigh += hub(K, n, 0.028, 0.07)
        # the knee's guard (the 2D's): a rust plate over its top, bent down either side
        g = Vector((kd.x, kd.y, 0)).normalized()
        thigh.append(solid([K + UP * (0.036 - 0.01 * (abs(a) > 0.02)) + n * a + g * b + UP * c for a in (-0.032, -0.018, 0.018, 0.032)
                            for b in (-0.024, 0.024) for c in (0.0, -0.01)], COPPER, 0.004, "genou"))
        d = (Ak - K).normalized()
        low = K + (Ak - K) * 0.78
        shin = [taper(K - d * 0.035 + fwd * 0.008, low + fwd * 0.006, 0.072, 0.068, 0.042, 0.04, n, COPPER, name="tibia"),
                rod(K - fwd * 0.02, Ak - fwd * 0.016, 0.012, DARK, 10, 0.003),                       # the strut behind
                taper(low - d * 0.01, Ak, 0.04, 0.032, 0.034, 0.03, n, DARK, name="cheville"),
                box((0.03, 0.006, 0.034), frame(low + (Ak - low) * 0.45 + fwd * 0.017, d, fwd), STEELC, 0.002)]
        for e in (-1, 1):                                                                             # the ankle's rams
            shin.append(rod(low - d * 0.03 + n * e * 0.024, Ak + n * e * 0.024, 0.006, STEELC, 8, 0.002))
            shin.append(cyl(0.014, 0.006, frame(Ak + n * e * 0.031, n * e), STEELC, 16, 0.002))
        shin.append(cyl(0.022, 0.058, frame(Ak, n), DARK, 16, 0.003))                                # the ankle pivot
        # the foot and its claws after the 2D (user 22/12: « en reprenant précisément le design 2D »): a rust foot plate on
        # a dark block, a small spur under its end, one long angular claw, two blades closing on a cyan core, bent down to
        # a blunt tip; a short stout talon behind, hooked under the ankle
        fd = (fwd * 0.062 - UP * 0.026).normalized()
        fu = n.cross(fd)
        fu = fu if fu.z > 0 else -fu
        F = Ak + fd * 0.066
        shin.append(taper(Ak + fd * 0.008 - fu * 0.004, F - fu * 0.003, 0.034, 0.034, 0.028, 0.026, n, DARK, name="pied"))
        shin.append(taper(Ak + fd * 0.018 + fu * 0.012, F + fd * 0.002 + fu * 0.009, 0.046, 0.02, 0.036, 0.016, n, COPPER, name="pied"))
        shin.append(taper(F - fd * 0.014 - fu * 0.012, F - fd * 0.006 - fu * 0.03, 0.014, 0.012, 0.005, 0.004, n, STEELC, name="ergot"))
        if not LOW:
            shin.append(cyl(0.009, 0.042, frame(F - fu * 0.002, n), STEELC, 10, 0.002))
        tip = Vector((F.x, F.y, 0.002)) + fwd * 0.052
        ctl = F + fwd * 0.048 - UP * 0.004
        for e in (-1, 1):
            shin.append(blade(F - fd * 0.006, ctl, tip, n, (0.0092 * e, 0.0026 * e, 0), (0.014, 0.006), (0.034, 0.009), STEELC))
            # the foot's steel side plate, under the rust one
            if not LOW:
                shin.append(taper(Ak + fd * 0.026 - fu * 0.004 + n * e * 0.018, F - fd * 0.008 - fu * 0.005 + n * e * 0.016, 0.007, 0.024, 0.006, 0.018, n, STEELC, name="pied"))
        if not LOW:
            shin.append(blade(F - fd * 0.006, ctl, tip, n, (0, 0, -0.001), (0.012, 0.005), (0.022, 0.004), DARK))
        shin.append(blade(F - fd * 0.006, ctl, tip, n, (0, 0, (0.004, -0.0015)), (0.0125, 0.007), (0.018, 0.004), CY, 0.14, 0.52, 3))  # deep in the
            # slot, between the two halves (user 22/12: « le trait cyan doit être dans le renfoncement, pas en protubérance »)
        S = Ak - fwd * 0.006 - UP * 0.01
        shin.append(blade(S, S - fwd * 0.046 - UP * 0.016, S - fwd * 0.016 - UP * 0.062, n, (0, 0, 0), (0.032, 0.012), (0.034, 0.009), STEELC))
        shin.append(blade(S, S - fwd * 0.046 - UP * 0.016, S - fwd * 0.016 - UP * 0.062, n, (0, 0, 0.002), (0.037, 0.018), (0.036, 0.016), DARK, 0.0, 0.45, 2))
        RIG.append((f"zleg_{pair}_{side}", tuple(H), None, [o for o in thigh if o]))
        RIG.append((f"zshin_{pair}_{side}", tuple(K), f"zleg_{pair}_{side}", [o for o in shin if o]))

piece_colours(7)
for o in SPARE:
    bpy.data.objects.remove(o, do_unlink=True)
done()

