"""The Z Centre d'armement, built by hand after its game model (Meshy, backlog 170): on a rust slab, a hall with
chamfered shoulders, open to the front through a deep shell, a band of team blue along its flanks; inside, on the back
wall, the kiln's niche where forgeFx (src/render/unitfx.ts) draws the glowing mouth, at x -0.22, height 0.45, wall
at y 0.09 (glTF -0.09); in front, a turntable arm, and a detached gate arch over the slab's front.
2.8 across, 2.2 deep, 1.41 high, as the model it replaces.
Usage: Blender -b --factory-startup -P tools/blender/z_armement.py -- <texture dir> <out dir> [game=<dir>]
"""
import os

MODEL, BUDGET = "armement", 22000
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())

import bmesh



HALO = True
# riveted rust-brown plates, dark steel plates, copper (z_kit riveted())
SHELL = riveted("coque_armement", HULL_IMG, (0.72, 0.6, 0.52), 0.45)
INNER = riveted("forge_interieur", HULL_IMG, (1.2, 0.95, 0.75), 0.7, wear=0.2)
DARK = riveted("acier_sombre_armement", STEEL_PLATES, (0.85, 0.85, 0.9), 0.6, metal=0.5)
PIPE = riveted("tuyau_armement", COPPER_IMG, (1.05, 0.95, 0.9), 1.5, metal=0.55, rough=0.45)
HAZARD = plain("danger", (0.7, 0.45, 0.06), rough=0.7)
SOOT = plain("suie", (0.07, 0.03, 0.018), rough=0.9)
FRONT = Vector((0, -1, 0))
HB, HF, WALL = 0.97, -0.18, 0.1   # the hall's back, its front, the inner back wall (the forge mouth is drawn at 0.09)
SLAB = 0.08


def outline(w, h, sh, top):
    """The hall's cross-section (x, z): walls up to h at ±w, shoulders in to ±top at height sh."""
    return [(-w, 0), (w, 0), (w, h), (top, sh), (-top, sh), (-w, h)]


def prism(pts, y0, y1, mat, hole=None, bevel=0.012):
    """pts (x, z) extruded from y0 to y1; with hole (an inner outline), the ring between them."""
    bm = bmesh.new()

    def loop(p, y):
        return [bm.verts.new((x, y, z)) for x, z in p]

    a, b = loop(pts, y0), loop(pts, y1)
    n = len(pts)
    if hole is None:
        bm.faces.new(a[::-1])
        bm.faces.new(b)
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    else:
        c, d = loop(hole, y0), loop(hole, y1)
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))          # outside
            bm.faces.new((c[j], c[i], d[i], d[j]))          # inside
            bm.faces.new((a[j], a[i], c[i], c[j]))          # front
            bm.faces.new((b[i], b[j], d[j], d[i]))          # back
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new("prism")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("prism", me)
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    return finish(o, mat, bevel)


# the slab, a dark lip round it, grates in front of the hall
box((2.8, 2.2, SLAB), at(0, 0, SLAB / 2), DARK, 0.02)
box((2.84, 0.06, 0.05), at(0, -1.08, SLAB), DARK, 0.008)
for k in range(6):
    box((0.5, 0.025, 0.012), at(0.38, -0.66 + k * 0.06, SLAB + 0.006), DARK, 0.002)

# the hall: solid behind the inner back wall, a deep shell in front of it, its floor orange with the kiln's light
HALL = outline(1.27, 0.92, 1.36, 0.75)
IN = outline(1.0, 0.78, 1.18, 0.6)
prism(HALL, WALL, HB, SHELL, None, 0.03)
prism(HALL, HF, WALL, SHELL, IN, 0.02)
prism(outline(1.32, 0.95, 1.38, 0.78), HF - 0.1, HF + 0.02, DARK, outline(1.06, 0.82, 1.24, 0.64), 0.015)  # the front rim
# two frames set in, one behind the other, as the original's nested arches (the user 19/12)
prism(outline(1.0, 0.78, 1.18, 0.6), HF + 0.02, HF + 0.07, DARK, outline(0.88, 0.72, 1.08, 0.53), 0.012)
prism(outline(0.88, 0.72, 1.08, 0.53), HF + 0.1, HF + 0.15, SHELL, outline(0.78, 0.67, 0.98, 0.47), 0.012)
prism(outline(0.999, 0.779, 1.179, 0.599), HF + 0.025, WALL - 0.002, INNER, IN, 0.0)  # (a lining: the inside lit warm)
box((2.0, WALL - HF, 0.02), at(0, (HF + WALL) / 2, SLAB + 0.01), INNER, 0.004)
plate((1.98, 1.16, 0.01), frame((0, WALL - 0.001, 0.68), FRONT, Vector((0, 0, 1))), INNER)  # the back wall's face
# the kiln's niche: a black hollow under a heavy frame, the mouth drawn over it (x -0.22, z 0.45, 0.62 × 0.5)
KX, KZ, KW, KH = -0.22, 0.45, 0.62, 0.5
box((KW + 0.04, 0.012, KH + 0.04), at(KX, WALL - 0.006, KZ), SOOT, 0.002)
box((KW + 0.2, 0.08, 0.05), at(KX, WALL - 0.04, KZ - KH / 2 - 0.03), STEEL, 0.008)
# round the kiln, a great metal gate that lifts (the user 19/12): guide rails, a lintel, the slatted shutter raised
# above the mouth (forgeFx draws the glow below it), a hazard bar along its foot
GW, GT, GB = 0.96, 0.9, 0.64
for dx in (-1, 1):
    box((0.07, 0.07, GT - SLAB), at(KX + dx * (GW / 2 + 0.035), WALL - 0.035, (GT + SLAB) / 2), DARK, 0.01)
    box((0.02, 0.03, GT - SLAB - 0.1), at(KX + dx * (GW / 2 + 0.035), WALL - 0.075, (GT + SLAB) / 2), STEEL, 0.004)
box((GW + 0.22, 0.09, 0.1), at(KX, WALL - 0.045, GT + 0.05), DARK, 0.012)
box((GW + 0.1, 0.1, 0.07), at(KX, WALL - 0.05, GT - 0.03), STEEL, 0.01)   # the drum the shutter rolls on
for k in range(5):
    box((GW, 0.025, 0.04), at(KX, WALL - 0.03, GB + 0.02 + k * 0.045), STEEL if k % 2 else SHELL, 0.004)
box((GW, 0.04, 0.035), at(KX, WALL - 0.04, GB - 0.01), DARK, 0.006)
for k in range(6):
    box((GW / 12, 0.012, 0.03), at(KX - GW / 2 + GW / 12 * (2 * k + 0.5), WALL - 0.062, GB - 0.01), HAZARD, 0.002)
rod((0.45, WALL - 0.04, 1.05), (0.45, WALL - 0.04, SLAB), 0.035, PIPE, 10)     # a flue pipe down the back wall
rod((0.62, WALL - 0.04, 0.95), (0.62, WALL - 0.04, SLAB), 0.025, PIPE, 10)

# the flanks: a band of team blue, cyan slits on the front corners, buttresses
for sx in (-1, 1):
    box((0.02, HB - HF - 0.1, 0.13), at(sx * 1.275, (HB + HF) / 2, 0.64), BLUE, 0.004)
    # the front buttresses in steps, folded like the original's: a wide foot, a narrower upper pier, a sloped cap
    box((0.18, 0.26, 0.42), at(sx * 1.2, HF - 0.06, 0.21), DARK, 0.015)
    box((0.12, 0.17, 0.5), at(sx * 1.22, HF - 0.03, 0.67), DARK, 0.015)
    box((0.12, 0.12, 0.05), frame((sx * 1.22, HF - 0.12, 0.44), Vector((0, -0.6, 0.8)).normalized()), SHELL, 0.01)
    box((0.06, 0.2, 0.86), at(sx * 1.31, HF + 0.04, 0.43), SHELL, 0.012)          # a second fold behind it
    # the side cabinet (the user 19/12: more detail here, as the original): screens, a cyan seam, a vent grille
    box((0.1, 0.44, 0.82), at(sx * 1.32, HF + 0.36, 0.49), DARK, 0.015)
    box((0.012, 0.44, 0.13), at(sx * 1.372, HF + 0.36, 0.64), BLUE, 0.003)
    for dy in (-0.1, 0.1):
        box((0.012, 0.12, 0.04), at(sx * 1.374, HF + 0.36 + dy, 0.8), CYAN, 0.002)
    box((0.012, 0.012, 0.26), at(sx * 1.374, HF + 0.36, 0.42), CYAN, 0.001)
    for k in range(5):
        box((0.016, 0.3, 0.016), at(sx * 1.376, HF + 0.36, 0.12 + k * 0.04), STEEL, 0.002)
    for y in (0.42, 0.66):                                                    # plate seams down the flank
        box((0.02, 0.03, 0.86), at(sx * 1.28, y, 0.45), DARK, 0.004)
    box((0.012, 0.03, 0.22), at(sx * 1.22, HF - 0.125, 0.55), CYAN, 0.002)
    box((0.08, 0.012, 0.025), at(sx * 1.22, HF - 0.12, 0.82), CYAN, 0.002)  # on the pier, not past it
    box((0.14, 0.3, 0.5), at(sx * 1.33, 0.75, 0.3), DARK, 0.02)                # a box on each flank's back
    box((0.012, 0.18, 0.03), at(sx * 1.40, 0.75, 0.42), CYAN, 0.002)
    for y in (0.2, 0.55):                                                     # cyan lights along the shoulders
        p = Vector((sx * 1.01, y, 1.14))
        plate((0.12, 0.03, 0.01), frame(p, Vector((sx * 0.44, 0, 0.52)).normalized(), Vector((0, 1, 0))), CYAN)
plate((1.2, 0.08, 0.01), frame((0, HB + 0.002, 0.64), Vector((0, 1, 0))), BLUE)  # and on the back
box((0.24, 0.2, 0.06), at(0, 0.45, 1.38), DARK, 0.012)                           # a hatch on the roof
box((0.14, 0.12, 0.03), at(0, 0.45, 1.42), STEEL, 0.008)
# copper pipes over the roof (the user 19/12: « ajouter un tuyau? »), as on the original's roof: along it, a bend,
# down the shoulder into the flank, on riveted brackets; a tank where they start
cyl(0.09, 0.2, at(0.42, -0.02, 1.46), PIPE, 20, 0.01)
cyl(0.095, 0.025, at(0.42, -0.02, 1.565), DARK, 20, 0.005)
for k, (x, r) in enumerate(((0.3, 0.045), (0.5, 0.036))):
    y = 0.8 - k * 0.12
    z = 1.36 + r + 0.012
    pts = [Vector((x, 0.06, z)), Vector((x, y, z)), Vector((0.76, y, z))]
    xe = 1.2
    pts.append(Vector((xe, y, 1.36 - (xe - 0.75) * 0.846 + r + 0.012)))  # down the shoulder
    for p, q in zip(pts, pts[1:]):
        rod(p, q, r, PIPE, 12)
    for p in pts[1:-1]:
        ball(r * 1.15, p, PIPE, 12)
    cyl(r * 1.5, 0.05, frame(pts[-1], (pts[-1] - pts[-2]).normalized()), DARK, 12, 0.004)  # its collar into the hull
    for yy in (0.2, 0.5):
        box((r * 2.4, 0.04, r + 0.012), at(x, yy, 1.36 + (r + 0.012) / 2), DARK, 0.004)
        cyl(r * 1.3, 0.025, frame((x, yy, z), Vector((0, 1, 0))), DARK, 12, 0.003)

# in front of the forge, a massive cylinder, level, on a foot as the original's (the user 19/12): a stepped round base,
# a post, a collar, the barrel reaching forward to a flared nozzle
for r, h, z, m in ((0.2, 0.05, SLAB + 0.025, DARK), (0.15, 0.05, SLAB + 0.075, PIPE), (0.1, 0.05, SLAB + 0.125, DARK)):
    cyl(r, h, at(0.02, -0.3, z), m, 32, 0.01)
rod((0.02, -0.3, SLAB + 0.15), (0.02, -0.3, 0.72), 0.055, PIPE, 16)
cyl(0.085, 0.05, at(0.02, -0.3, 0.7), DARK, 24, 0.008)
ball(0.1, (0.02, -0.3, 0.8), DARK, 20)
cyl(0.09, 0.46, frame((0.02, -0.53, 0.8), FRONT), PIPE, 24, 0.01)
for y in (-0.42, -0.64):
    cyl(0.1, 0.035, frame((0.02, y, 0.8), FRONT), DARK, 24, 0.006)
cyl(0.115, 0.07, frame((0.02, -0.78, 0.8), FRONT), DARK, 24, 0.01, r2=0.09)
cyl(0.07, 0.02, frame((0.02, -0.82, 0.8), FRONT), STEEL, 16, 0.004)
box((0.06, 0.012, 0.02), at(0.02, -0.36, 0.6), CYAN, 0.002)

# the gate: a detached arch over the slab's front, the hall's outline in small
GY0, GY1 = -1.02, -0.8
prism(outline(0.9, 0.62, 1.0, 0.55), GY0, GY1, SHELL, outline(0.7, 0.55, 0.84, 0.44), 0.02)
for sx in (-1, 1):
    box((0.24, 0.3, 0.08), at(sx * 0.8, (GY0 + GY1) / 2, SLAB + 0.04), DARK, 0.012)  # its feet
    box((0.012, 0.05, 0.03), at(sx * 0.9 + sx * 0.002, (GY0 + GY1) / 2, 0.45), CYAN, 0.002)
    box((0.1, 0.02, 0.03), at(sx * 0.8, GY0, 0.6), CYAN, 0.002)  # set into the pillar's face (it stood off the shoulder)
box((0.3, 0.02, 0.025), at(0, GY0, 0.94), CYAN, 0.002)  # half sunk in the beam

done()
