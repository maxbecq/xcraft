"""The Z Barge in HD (backlog 546; the user, 23/12: « Refais le modèle 3D en reprenant ce modèle là, qui est très bien.
Pour la texture, ajoute la couleur joueur et des panneaux de rouille »), same shape and measures as the model it replaces
(its sections read off barge-meshy.glb, its details off the 2D, Xcraft/sources-3d/2d/barge/barge-1.jpg): a long faceted hull,
a dark canopy over a blunt nose with two red eyes, four lift fans on short arms, the Quadripode's painted plates.
The plates over the hold are kept (« Conserver ces plaques mobiles sur le dessus, elles sont très bien ») but stay shut: the
hold opens from below (« L'ouverture doit avoir lieu par le bas, pas par le toit »), the hull's lower half being two doors,
zhatch_0 (left) and zhatch_1, hinged high on the flank so that they swing out where a camera above sees them. The fans turn
in rings that stay still: zrotor_<k> holds the blades and hub alone.
Usage: Blender -b --factory-startup -P tools/blender/z_barge.py -- <texture dir> <out dir> [game=<dir>] [low=1] [porte=<degrees open>]
"""
import math
import os
import sys

MODEL, BUDGET = "barge", 200000  # no cut here: tools/blender/z_cut.sh takes it down, its relief baked back
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())

HALO = True
GRADE = None
PBR = (0.0, 0.0, 0.9)
OPENED = math.radians(next((float(a[6:]) for a in sys.argv if a.startswith("porte=")), 0.0))  # for the stills only

RUST, HULLG, DARK, STEELC, GUN, BLUEP = quadri_paints(1 if DIRT is None else DIRT)


def inside(m, lit=0.35 ** -2.2):
    """The paint of what the shut doors hide: without its grime, and in the game's bake lit against the shade bake_body()
    lays on closed-in places (x 0.35 on the stored colour, so x 10 here; less for the fans, half open), or the open hold went black in the game."""
    m = m.copy()
    N, L = m.node_tree.nodes, m.node_tree.links
    for n in [n for n in N if n.type == "AMBIENT_OCCLUSION"]:
        for k in [k for o in n.outputs for k in o.links]:
            to = k.to_socket
            L.remove(k)
            to.default_value = 1.0
    if GAME:
        base = N["Principled BSDF"].inputs["Base Color"]
        x = N.new("ShaderNodeVectorMath")
        x.operation = "SCALE"
        L.new(base.links[0].from_socket, x.inputs[0])
        x.inputs["Scale"].default_value = lit
        L.new(x.outputs[0], base)
    return m


LINING, HOLD, BLADE = inside(HULLG), inside(DARK), inside(STEELC, 2.0)
NOIR = plain("noir_quadri", (0.01, 0.01, 0.01), rough=0.9)
NOIR.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0.0
GLASS = plain("verriere", (0.012, 0.02, 0.026), rough=0.25)
SHINE = plain("verriere_reflet", (0.075, 0.11, 0.13), rough=0.25)     # the canopy's sky side, painted: the game's body is matt
RED = plain("feux_quadri", (0.25, 0.0, 0.0), rough=0.15)
RED.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (1.0, 0.0, 0.0, 1)
RED.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 1.0
CY = plain("cyan_quadri", (0.0, 0.05, 0.08), glow=0.9)
CY.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (0.0, 0.9, 1.0, 1)
AMBER = plain("lampe_soute", (0.3, 0.12, 0.02), glow=0.9)
AMBER.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (1.0, 0.55, 0.15, 1)
OWN_GLOWS = {RED: ((1.0, 0.0, 0.0), 1.0), AMBER: ((1.0, 0.55, 0.15), 1.0), CY: ((0.0, 0.9, 1.0), 0.9)}
if LOW:
    lean_shapes({"coque": 0.008})
RIG = []


def tilted(m, a, sx, pivot):
    """m turned by a about the hinge of side sx (the doors open, stills only)."""
    P = Matrix.Translation(pivot)
    return P @ Matrix.Rotation(-sx * a, 4, "Y") @ P.inverted() @ m


# ---------------------------------------------------------------- the hull: nose at y -0.845, tail at 0.845
# right half of each section, from the top round to the bottom: (y, [(x, z), ...])
SECT = [(-0.845, [(0.06, 0.292), (0.092, 0.28), (0.112, 0.25), (0.1, 0.215), (0.06, 0.2)]),
        (-0.7, [(0.085, 0.372), (0.135, 0.35), (0.176, 0.29), (0.166, 0.21), (0.1, 0.14)]),
        (-0.5, [(0.125, 0.418), (0.18, 0.395), (0.226, 0.33), (0.218, 0.2), (0.135, 0.062)]),
        (-0.33, [(0.15, 0.432), (0.208, 0.412), (0.264, 0.345), (0.262, 0.2), (0.178, 0.018)]),
        (0.42, [(0.15, 0.432), (0.208, 0.412), (0.268, 0.345), (0.266, 0.2), (0.18, 0.004)]),
        (0.6, [(0.128, 0.404), (0.178, 0.386), (0.243, 0.32), (0.234, 0.2), (0.152, 0.052)]),
        (0.76, [(0.1, 0.366), (0.146, 0.345), (0.21, 0.28), (0.198, 0.18), (0.122, 0.092)]),
        (0.845, [(0.07, 0.31), (0.105, 0.295), (0.145, 0.25), (0.135, 0.2), (0.08, 0.16)])]
HULL = [Vector((sx * x, y, z)) for y, sec in SECT for x, z in sec for sx in (-1, 1)]
onto = surface_of(HULL)
core = solid(HULL, DARK, 0.0 if LOW else 0.004, "coque")
Y0, Y1 = -0.325, 0.575               # the roof's two ends
D0, D1, DZ = -0.33, 0.42, 0.24       # the doors: their two ends, their hinge's height
# the hold, open below: the hull's lower half taken away between the doors' ends, then a narrower bay up under the roof
for size, z in (((0.4, (D1 - D0) / 2, 0.2), DZ - 0.2), ((0.19, (D1 - D0) / 2 - 0.02, 0.1), 0.26)):
    bpy.ops.mesh.primitive_cube_add()
    well = bpy.context.object
    well.scale, well.location = size, (0, (D0 + D1) / 2, z)
    well.data.materials.append(HOLD)
    b = core.modifiers.new("cale", "BOOLEAN")
    b.operation, b.object, b.solver = "DIFFERENCE", well, "EXACT"
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = core
    core.select_set(True)
    bpy.ops.object.modifier_move_to_index(modifier="cale", index=0)
    bpy.ops.object.modifier_apply(modifier="cale")
    bpy.data.objects.remove(well, do_unlink=True)
for sx in (-1, 1):                                                    # its two rows of lamps, its ribs
    box((0.03, 0.6, 0.006), frame((sx * 0.12, (D0 + D1) / 2, 0.355), -Zp, Yp), AMBER, 0.0)
if not LOW:
    for k in range(6):
        box((0.38, 0.022, 0.014), at(0, D0 + 0.075 + k * 0.12, 0.352), LINING, 0.002)


def hull_plate(mat, *planes, t=0.008, name="plaque"):
    return skin(HULL, planes, mat, t, name=name)


R0, R1 = cut(Y0 - 0.004, 0.43, 0), cut(Y1 + 0.004, 0.41, 0)
XT, ZU, ZM, ZL = 0.118, 0.372, 0.262, 0.12     # the deck's half width; the shoulder's, the flank's and the bilge's lower lines
out = lambda sx, x: (Xp * sx, x)
# the deck before and behind the roof
N0, N1 = cut(-0.775, 0.33, -0.3), cut(-0.5, 0.41, -0.3)
hull_plate(HULLG, (Zp, 0.255), out(1, -XT), out(-1, -XT), before(N0), name="nez")
hull_plate(HULLG, (Zp, 0.3), out(1, -XT), out(-1, -XT), N0, before(N1), name="nez")
hull_plate(BLUEP, (Zp, 0.36), out(1, -XT), out(-1, -XT), N1, before(R0), t=0.0095, name="bande")
T1, T2 = cut(0.68, 0.385, 0.0), cut(0.79, 0.35, 0.3)
hull_plate(BLUEP, (Zp, 0.33), out(1, -XT), out(-1, -XT), R1, before(T1), t=0.0095, name="bande")
hull_plate(RUST, (Zp, 0.3), out(1, -XT), out(-1, -XT), T1, before(T2), name="queue")
hull_plate(HULLG, (Zp, 0.2), out(1, -XT), out(-1, -XT), T2, name="queue")
DOOR = {-1: [], 1: []}                # what swings with each door
for sx in (-1, 1):
    o = lambda x: out(sx, x)
    # the shoulder, the flank, the bilge: each cut at its own places so that no joint runs round like a grid
    hull_plate(RUST, o(XT), (Zp, 0.285), before(cut(-0.655, 0.35, 0.5)), name="epaule")
    hull_plate(HULLG, o(XT), (Zp, ZU - 0.045), cut(-0.655, 0.35, 0.5), before(cut(-0.47, 0.38, 0.5)), name="epaule")
    hull_plate(BLUEP, o(XT), (Zp, ZU - 0.02), cut(-0.47, 0.38, 0.5), before(R0), t=0.0095, name="bande")
    hull_plate(BLUEP, o(XT), (Zp, ZU - 0.06), R1, before(cut(0.685, 0.36, -0.3)), t=0.0095, name="bande")
    hull_plate(HULLG, o(XT), (Zp, 0.25), cut(0.685, 0.36, -0.3), name="epaule")
    top = (-Zp, -ZU)
    flank = (cut(-0.6, 0.3, 0.5), cut(-0.36, 0.3, -0.4), cut(-0.1, 0.3, 0.4), cut(0.22, 0.3, -0.4), cut(0.53, 0.3, 0.5), cut(0.72, 0.3, 0.3))
    for i, mat in enumerate((None, HULLG, RUST, HULLG, RUST, HULLG, RUST)):
        if mat is None:
            continue
        low_edge = ZU - (0.045 if i == 1 else 0.02 if i == 2 else 0.06 if i == 5 else 0.0)
        hull_plate(mat, o(0.1), (-Zp, -(low_edge if i in (2, 3, 4) else low_edge)), (Zp, DZ + 0.002 if i in (2, 3, 4) else ZM - 0.02 * (i % 2)), *([flank[i - 1]] if i else []),
                   *([before(flank[i])] if i < len(flank) else []), name="flanc")
    bilge = (cut(-0.68, 0.2, -0.3), cut(D0, 0.2, 0), cut(-0.1, 0.2, -0.3), cut(0.17, 0.2, 0.3), cut(D1, 0.2, 0), cut(0.62, 0.2, 0.4))
    for i, mat in enumerate((HULLG, RUST, HULLG, HULLG, RUST, HULLG, HULLG)):
        ends = ([bilge[i - 1]] if i else []) + ([before(bilge[i])] if i < len(bilge) else [])
        door = i in (2, 3, 4)
        o_ = hull_plate(mat, o(0.075), (-Zp, -(DZ if door or i == 1 else ZM)), (Zp, 0.105), *ends, name="bas")
        if door:                                                       # and the belly's, the player's colour, seen once the door is down
            # (on the flat belly alone: none shows on the shut hull's sides, dark there)
            DOOR[sx] += [o_, hull_plate(BLUEP, o(0.004), (-Zp, -0.105), out(-sx, -0.17), *ends, t=0.003, name="ventre"),
                         hull_plate(DARK, o(0.17), (-Zp, -0.105), *ends, t=0.003, name="ventre")]
    # lights in the flank, the cargo's marks
    light(onto, (0, -0.545, 0.3), (sx, 0, 0), 0.05, 0.012)
    light(onto, (0, 0.03, 0.31), (sx, 0, 0), 0.07, 0.012)
    light(onto, (0, 0.67, 0.27), (sx, 0, 0), 0.04, 0.02, mat=RED)
    old = set(bpy.data.objects)
    light(onto, (0, 0.1, 0.17), (sx, 0, -0.2), 0.05, 0.012)
    light(onto, (0, -0.06, 0.19), (sx, 0, -0.1), 0.07, 0.035, mat=NOIR)
    DOOR[sx] += [x for x in bpy.data.objects if x not in old]

# ---------------------------------------------------------------- the nose: canopy, two red eyes, a grille
CAN = [Vector((sx * x, y, z)) for sx in (-1, 1) for x, y, z in ((0.052, -0.79, 0.325), (0.088, -0.7, 0.366), (0.098, -0.545, 0.4), (0.048, -0.715, 0.428),
                                                              (0.06, -0.63, 0.456), (0.07, -0.54, 0.43))]
solid(CAN, GLASS, 0.002, "verriere")
con = surface_of(CAN)
skin(CAN, [cut(-0.588, 0.44, 0.1), (Zp, 0.375)], HULLG, 0.007, name="cadre")                       # its hood
if not LOW:
    skin(CAN, [cut(-0.703, 0.43, -0.35), before(cut(-0.688, 0.43, -0.35)), (Zp, 0.36)], DARK, 0.005, 0.0, 0.001, "cadre")   # its one bar
    skin(CAN, [out(1, 0.012), before(cut(-0.72, 0.42, -0.35)), (Zp, 0.36), (Vector((0, -1, 1)), 0.0)], SHINE, 0.001, 0.004, 0.0, "reflet")
A = Vector((0, -1, 0))
for sx in (-1, 1):                                                    # the eyes, one at each corner of the nose
    n = Vector((sx * 0.45, -1, 0.1)).normalized()
    p = Vector((sx * 0.094, -0.842, 0.252))
    cyl(0.027, 0.03, frame(p, n), DARK, 20, 0.003)
    cyl(0.019, 0.012, frame(p + n * 0.014, n), RED, 16, 0.002)
box((0.105, 0.014, 0.062), at(0, -0.85, 0.244), DARK, 0.003)
if not LOW:
    for k in range(4):
        box((0.088, 0.008, 0.006), at(0, -0.858, 0.223 + k * 0.014), STEELC, 0.001)
box((0.14, 0.02, 0.06), at(0, 0.848, 0.236), DARK, 0.004)               # the tail's vent
if not LOW:
    for k in range(3):
        box((0.12, 0.008, 0.007), at(0, 0.858, 0.22 + k * 0.016), STEELC, 0.001)

# ---------------------------------------------------------------- the roof: two leaves of four plates each
half = lambda y: 0.262 if y < 0.46 else 0.262 - (y - 0.46) / 0.115 * 0.04
dip = lambda y: 0.05 * max(0.0, (y - 0.3) / 0.3) ** 1.5 + 0.02 * max(0.0, (-0.1 - y) / 0.25) ** 1.5
SECTION = [(0.02, 0.466), (0.66, 0.457), (0.92, 0.428), (1.0, 0.376)]  # from the seam out: share of the half width, height


def roof_z(x, y):
    """The leaves' height at x across, y along."""
    k = x / half(y)
    (k0, z0), (k1, z1) = next((a, b) for a, b in zip(SECTION, SECTION[1:]) if k <= b[0])
    return z0 + (z1 - z0) * (k - k0) / (k1 - k0) - dip(y)


def leaf(sx, y0, y1, lift, thick, inset, mat, name, bevel):
    """A stretch of a leaf from y0 to y1, a bent plate thick deep, lift over the section, drawn in by inset."""
    rows = []
    for y in (y0, y1):
        up = [(sx * (k * half(y) + (inset if i == 0 else 0)), z + lift - dip(y)) for i, (k, z) in enumerate(SECTION)]
        rows.append(([Vector((x, y, z)) for x, z in up], [Vector((x * 0.97, y, z - thick)) for x, z in up]))
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in up + dn[::-1]] for up, dn in rows]
    m = len(vs[0])
    for i in range(m):
        j = (i + 1) % m
        bm.faces.new((vs[0][i], vs[0][j], vs[1][j], vs[1][i]))
    for r in vs:
        for i in range(len(SECTION) - 1):
            bm.faces.new((r[i], r[i + 1], r[m - 2 - i], r[m - 1 - i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return finish(ob, mat, 0.0 if LOW else bevel)


ROWS = [Y0 + (Y1 - Y0) * k / 4 for k in range(5)]
for i, sx in enumerate((-1, 1)):
    leaf(sx, Y0, Y1, 0.0, 0.014, 0.0, DARK, "volet", 0.002)
    for k in range(4):
        mat = (HULLG, RUST, HULLG, HULLG)[k] if sx < 0 else (HULLG, HULLG, RUST, HULLG)[k]
        g = 0.0045
        leaf(sx, ROWS[k] + (g if k else 0.0), ROWS[k + 1] - (g if k < 3 else 0.0), 0.012, 0.016, 0.005, mat, "volet_plaque", 0.003)
    for y in (-0.21, 0.24):                                           # half of each lock, over the seam
        m = at(sx * 0.02, y, 0.484 - dip(y))
        box((0.034, 0.062, 0.018), m, STEELC, 0.004)
        if not LOW:
            box((0.014, 0.03, 0.006), at(sx * 0.02, y, 0.495 - dip(y)), DARK, 0.001)
    if not LOW:                                                        # the plates' bolts, the hinges
        for k in range(4):
            for y in (ROWS[k] + 0.028, ROWS[k + 1] - 0.028):
                cyl(0.0045, 0.004, at(sx * 0.155, y, roof_z(0.155, y) + 0.0125), DARK, 10, 0.0)
        for y in (-0.22, 0.0, 0.22, 0.4):
            rod((sx * 0.268, y - 0.03, 0.374), (sx * 0.268, y + 0.03, 0.374), 0.009, STEELC, 12, 0.001)

# ---------------------------------------------------------------- the two doors under the hold: a bent shell each, bilge and half the belly


def door_shell(sx, y0, y1, grow, thick, mat, name):
    """The hull's own section from the hinge to the keel, grown outwards by grow, thick deep inwards."""
    rows = []
    for y, zb in ((y0, 0.018), (y1, 0.004)):
        sec = [(0.2626 + grow, DZ), (0.262 + grow, 0.2), (0.179 + grow * 0.7, zb - min(grow, 0.003)), (0.002, zb - min(grow, 0.003))]
        inn = [(0.2626 - thick, DZ), (0.262 - thick, 0.203), (0.179 - thick * 0.6, zb + thick), (0.002, zb + thick)]
        rows.append([Vector((sx * x, y, z)) for x, z in sec + inn[::-1]])
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in r_] for r_ in rows]
    for i in range(8):
        j = (i + 1) % 8
        bm.faces.new((vs[0][i], vs[0][j], vs[1][j], vs[1][i]))
    for r_ in vs:
        for i in range(3):
            bm.faces.new((r_[i], r_[i + 1], r_[6 - i], r_[7 - i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return finish(ob, mat, 0.0)


for i, sx in enumerate((-1, 1)):
    hinge = Vector((sx * 0.2626, (D0 + D1) / 2, DZ))
    parts = DOOR[sx] + [door_shell(sx, D0, D1, 0.008 if LOW else 0.0, 0.016, LINING, "porte")]
    if not LOW:
        for k in range(5):                                             # its ribs inside
            y = D0 + 0.09 + k * 0.14
            parts.append(rod((sx * 0.243, y, 0.2), (sx * 0.17, y, 0.036), 0.007, HOLD, 8, 0.0))
    parts = [x for x in parts if x]
    if OPENED:
        bpy.context.view_layer.update()
        for o_ in parts:
            o_.matrix_world = tilted(o_.matrix_world, OPENED, sx, hinge)
    RIG.append((f"zhatch_{i}", tuple(hinge), None, parts))

# ---------------------------------------------------------------- the four lift fans: a still ring of plates, its fan turning in it
RING = [(0.17, -0.052), (0.2, -0.066), (0.222, -0.034), (0.222, 0.034), (0.2, 0.066), (0.17, 0.052)]


def arc(c, prof, a0, a1, n, mat, bevel, name="anneau", grow=0.0):
    """The closed profile [(radius, height), ...] swept round Z at c from a0 to a1 in n steps, shut at both ends (a whole turn: none)."""
    full = a1 - a0 > 2 * math.pi - 1e-6
    bm = bmesh.new()
    mr, mz = sum(r for r, _ in prof) / len(prof), sum(z for _, z in prof) / len(prof)
    pr = [(r + grow * (1 if r > mr else -1), z + grow * (1 if z > mz else -1)) for r, z in prof]
    vs = [[bm.verts.new((c.x + r * math.cos(a), c.y + r * math.sin(a), c.z + z)) for r, z in pr]
          for a in (a0 + (a1 - a0) * k / n for k in range(n if full else n + 1))]
    for k in range(n):
        p, q = vs[k], vs[(k + 1) % len(vs)]
        for i in range(len(pr)):
            j = (i + 1) % len(pr)
            bm.faces.new((p[i], p[j], q[j], q[i]))
    if not full:
        bm.faces.new(vs[0])
        bm.faces.new(vs[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return finish(ob, mat, bevel)


SEG = 24
for k, (sx, y) in enumerate(((-1, -0.264), (-1, 0.412), (1, -0.264), (1, 0.412))):
    c = Vector((sx * 0.591, y, 0.255))
    arc(c, RING, 0, 2 * math.pi, SEG, DARK, 0.0, grow=0.006 if LOW else 0.0)
    if not LOW:
        out_a = 0.0 if sx > 0 else math.pi                             # the plate turned outwards is the player's
        for s, mat in enumerate((BLUEP, HULLG, RUST, HULLG, HULLG, HULLG, RUST, HULLG)):
            a = out_a + math.pi / 4 * (s - 0.5)
            arc(c, RING, a + 0.012, a + math.pi / 4 - 0.012, 3, mat, 0.002, grow=0.006)
    fan = [cyl(0.044, 0.07, frame(c, Zp), DARK, 24, 0.006), cyl(0.03, 0.02, frame(c + Zp * 0.04, Zp), STEELC, 20, 0.005)]
    for j in range(12):
        a = 2 * math.pi * j / 12
        o_ = Vector((math.cos(a), math.sin(a), 0))
        t_ = Zp.cross(o_)
        pts = [c + o_ * r + t_ * (w * e) + Zp * (z * e) for r, w, z in ((0.036, 0.007, 0.008), (0.163, 0.018, 0.006)) for e in (-1, 1)]
        me = bpy.data.meshes.new("pale")
        me.from_pydata(pts, [], [(0, 2, 3, 1)])                          # facing up: lit by the sky
        ob = bpy.data.objects.new("pale", me)
        bpy.context.collection.objects.link(ob)
        if not LOW:
            s_ = ob.modifiers.new("s", "SOLIDIFY")
            s_.thickness, s_.offset = 0.004, 0.0
        fan.append(finish(ob, BLADE, 0.0))
    RIG.append((f"zrotor_{k}", tuple(c), None, fan))
    if not LOW:                                                        # what holds the fan: three thin struts under it
        for j in range(3):
            a = 2 * math.pi * j / 3 + 0.5
            rod(c - Zp * 0.046, c + Vector((math.cos(a) * 0.172, math.sin(a) * 0.172, -0.046)), 0.006, DARK, 8, 0.0)
    # the arm: a collar on the hull, a square beam, a clevis at the ring
    x0, x1 = 0.255, 0.591 - 0.216
    box((0.03, 0.13, 0.1), at(sx * (x0 + 0.02), y, 0.255), DARK, 0.006)
    box((x1 - x0, 0.066, 0.06), at(sx * (x0 + x1) / 2, y, 0.255), HULLG, 0.008)
    box((0.034, 0.1, 0.076), at(sx * (x1 - 0.008), y, 0.255), STEELC, 0.006)
    if not LOW:
        for e in (-1, 1):
            rod((sx * x0, y + e * 0.046, 0.264), (sx * x1, y + e * 0.04, 0.264), 0.01, GUN, 12, 0.0)

piece_colours()
done()
