"""The Z socle's Kit Détection (backlog 358), built by hand after its chosen 2D (the user 20/12 on kits-358-v2.jpg,
« Cette version pour le kit de détection. »: xcraft-revues/z/concepts-1912/kit-detection-sovietique-1.png): a Soviet
radar, a curved rectangular grid dish on a single mast over a turntable ringed with cyan windows. After the user's
notes on v7 (20/12): no waves, the dish lower and as wide, one fixing on its axis so the whole radar turns (its own
node kit_radar, turning about the model's axis), and the turntable smaller, in riveted plates. On v8 (20/12): set
straight on the hull, at the back's left, no bracket in the air, the back's centre free for the weapon. On v10: the
radar black as the Réparateur's arms, set back behind the exhausts. On the film v3 (20/12): no column, the turntable
smaller and set straight on the hull's plates, the mast longer instead (MAST), the dish as high as before. On v14
(20/12): the cube on the mast is the rotating head and carries the dish, as a real radar's pedestal does (Gun Dish,
ship radars): the head centred on the mast's axis, the dish's back set against its front face, so it turns on the spot.

A piece apart, at game size for a socle about 1 tile across: the turntable's axis at x = y = 0, its flange at z 0 on the
hull's plates, the dish facing
front (-Y). Not wired into the game yet: the Z socles are being redone (z-3d-hd), it is placed on them afterwards.
Usage: Blender -b --factory-startup -P tools/blender/z_kit_detection.py -- <texture dir> <out dir> [game=<dir>]
"""
import math
import os

MODEL, BUDGET = "kitdetection", 200000  # cut down afterwards (tools/blender/z_cut.sh), as the other Z pieces
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())

# The radar in the arms' black worn metal (the user 20/12 on v10: « la même couleur noire que les bras »).
IRON = riveted("acier_radar", STEEL_PLATES, (1.5, 1.45, 1.45), 3.0, metal=0.45, rough=0.55, wear=0.75)
FRAME = IRON
Z = Vector((0, 0, 1))

SOCLE = IRON  # the turntable in the same black worn metal as the arms (the user 20/12)
# On the film v3 (the user 20/12: « Ce socle doit être fixé sur la carlingue, plus petit. Et c'est le manche du radar qui
# doit être allongé. »): the turntable at SOCLE_SCALE straight on the plates, the column gone, the mast MAST longer.
SOCLE_SCALE, RADAR_SCALE, BEARING = 0.7, 0.7, Vector((0, 0, 0.09))
MAST = (0.2 + BEARING.z * (1 - SOCLE_SCALE)) / RADAR_SCALE  # the old column and the turntable's lost height, in the mast

# ---------------------------------------------------------------- turntable: a flange, the drum with its cyan windows
cyl(0.12, 0.02, at(0, 0, 0.01), SOCLE, 40, 0.005)
cyl(0.096, 0.05, at(0, 0, 0.045), SOCLE, 40, 0.006)
for k in range(10):  # the windows round the drum, lit cyan
    t = 2 * math.pi * k / 10
    d = Vector((math.cos(t), math.sin(t), 0))
    box((0.034, 0.01, 0.015), frame(Vector((0, 0, 0.046)) + d * 0.095, d, Z), CYAN, 0.0015)
cyl(0.075, 0.02, at(0, 0, 0.08), DARK, 32, 0.004)
rivet_ring((0, 0, 0.02), Z, 0.108, 10, 0.007)
TURNTABLE = [o for o in bpy.data.objects if o.type == "MESH"]
for o in TURNTABLE:
    o.matrix_world = Matrix.Scale(SOCLE_SCALE, 4) @ o.matrix_world

# ---------------------------------------------------------------- the radar: one mast on the axis, everything above turns
_before = set(bpy.data.objects)
HUB = Vector((0, 0, 0.3 + MAST))  # the 2D's cube, now the rotating head, centred on the mast's axis, at the dish's centre, on its single mast
cyl(0.04, 0.03, at(0, 0, 0.105), DARK, 24, 0.004)  # the bearing
rod((0, 0, 0.11), (0, 0, HUB.z - 0.04), 0.022, IRON)
for z in (0.2, 0.2 + MAST * 0.45, 0.2 + MAST * 0.9):  # collars up the long mast
    ring(0.026, 0.005, at(0, 0, z), DARK, 20)
box((0.1, 0.09, 0.1), at(*HUB), FRAME, 0.01)
cyl(0.026, 0.13, frame(HUB, Vector((1, 0, 0))), DARK, 16, 0.004)  # the tilt axle through it

# ---------------------------------------------------------------- the dish: a curved grid, concave to the front, tipped up
RC, W, H, TILT = 0.39, 0.65, 0.22, math.radians(30)  # about the hull's width, lower, tipped to the sky (the user 20/12)
A = math.asin(W / 2 / RC)
DC = HUB + Vector((0, -0.055, 0.0))  # the dish's centre, its back against the head's front face (the user 20/12 on v14)


def P(u, v):
    """A point of the dish: u -1..1 across its arc, v -1..1 up its height; tilted back about its centre."""
    t = u * A
    p = Vector((RC * math.sin(t), -(RC - RC * math.cos(t)), v * H / 2))  # concave to the front, its face tipped up (the user 20/12: « orienté vers le haut »)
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


if not globals().get("LOW"):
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
else:  # the game's: one curved strip, the frame and its mesh a see-through image (tools/blender/z_kit_low.py)
    import bmesh
    import numpy as np
    WI, HI = 384, 128
    yy, xx = np.mgrid[0:HI, 0:WI]
    U, Vv = xx / (WI - 1), yy / (HI - 1)
    def lines(c, at, half):
        return np.any([np.abs(c - a) < half for a in at], axis=0)
    solid = (U < 0.03) | (U > 0.97) | (Vv < 0.09) | (Vv > 0.91)  # the frame's flat bars
    solid |= lines(Vv, [k / 6 for k in range(1, 6)], 0.022) | lines(U, [i / 12 for i in range(1, 12)], 0.007)
    # (its fine mesh left out: at game size it filled the cells, the grid read as a plate)
    solid |= lines(U, [0.3, 0.7], 0.012)  # the two upright stiffeners
    px = np.zeros((HI, WI, 4), np.float32)
    px[..., 0:3] = 0.05  # the same worn black as the rest (z_kit_low.py metal_noir)
    px[..., 3] = solid
    img = bpy.data.images.new("grille_radar", WI, HI, alpha=True)
    img.pixels.foreach_set(px.ravel())
    os.makedirs(GAME, exist_ok=True)
    img.filepath_raw = os.path.join(GAME, "grille_radar.png")
    img.file_format = "PNG"
    img.save()
    mat = bpy.data.materials.new("grille_radar")
    mat.use_nodes = True
    mat.use_backface_culling = False
    N, L = mat.node_tree.nodes, mat.node_tree.links
    t = N.new("ShaderNodeTexImage")
    t.image = img
    bsdf = N["Principled BSDF"]
    L.new(t.outputs["Color"], bsdf.inputs["Base Color"])
    L.new(t.outputs["Alpha"], bsdf.inputs["Alpha"])
    bsdf.inputs["Metallic"].default_value, bsdf.inputs["Roughness"].default_value = 0.45, 0.55
    bm = bmesh.new()
    uvl = bm.loops.layers.uv.new("UVMap")  # the name the joined primitives carry: another is lost in the join
    n = 14
    vs = [[bm.verts.new(P(-1 + 2 * i / n, v)) for v in (-1, 1)] for i in range(n + 1)]
    for i in range(n):
        f = bm.faces.new((vs[i][0], vs[i + 1][0], vs[i + 1][1], vs[i][1]))
        for lp, (a, b) in zip(f.loops, ((i, 0), (i + 1, 0), (i + 1, 1), (i, 1))):
            lp[uvl].uv = (a / n, 1 - b)
    me = bpy.data.meshes.new("grille")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("grille", me)
    bpy.context.collection.objects.link(o)
    me.materials.append(mat)
for u, v in ((-1, -1), (1, -1), (-1, 1), (1, 1)):  # the braces behind the dish, from the head's flanks to the frame's corners
    rod(HUB + Vector((0.045 * u, 0.0, 0.04 * v)), P(u * 0.9, v * 0.9) + Vector((0, 0.018, 0)), 0.008, IRON, 8, 0.0)
for u in (-0.35, 0.35):  # the cradle: two short arms from the head's front face to the dish's back
    box((0.016, 0.03, 0.12), frame(P(u, 0) + Vector((0, 0.02, 0)), Z, Vector((0, 1, 0))), FRAME, 0.003)
    rod(HUB + Vector((0.04 * (1 if u > 0 else -1), -0.04, 0)), P(u, 0) + Vector((0, 0.02, 0)), 0.01, IRON, 8, 0.0)
box((0.07, 0.012, 0.08), at(*(HUB + Vector((0, -0.051, 0)))), FRAME, 0.003)  # the mounting plate on the head's face

RADAR = [o for o in bpy.data.objects if o not in _before]
# The radar smaller for the Quadripode, its proportions kept (the user 20/12 on v9): scaled about its bearing's top.
_m = Matrix.Translation(BEARING * SOCLE_SCALE) @ Matrix.Scale(RADAR_SCALE, 4) @ Matrix.Translation(-BEARING)
for o in RADAR:
    o.matrix_world = _m @ o.matrix_world
bpy.ops.object.select_all(action="DESELECT")
for o in RADAR:
    o.select_set(True)
bpy.context.view_layer.objects.active = RADAR[0]
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for o in RADAR:
    o.name = "radar_" + o.name  # the film and the game's cut find it by name

bpy.ops.object.select_all(action="DESELECT")
for o in TURNTABLE:
    o.select_set(True)
bpy.context.view_layer.objects.active = TURNTABLE[0]
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
MOVING = {"kit_radar": RADAR}  # turns about the model's axis, the turntable's

done()
