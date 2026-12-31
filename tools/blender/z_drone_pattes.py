"""The Z Drone on eight tarantula legs in place of its tracks (745, the user 31/12 on the 2D board's option A: « A »):
short and thick, the hull close to the ground, rust kneecaps. The shipped model is the start and keeps its cab, arm,
claw and bin; its tracks go. One leg is drawn, in its own frame (r out from the hip, t across, z up), and stands eight
times: zleg_<pair>_<l|r> turning at the hip, zshin_ at the knee (render/gait.ts).
The legs' paint is baked where the tracks' lay in the shipped atlas, one leg's for all eight.
Usage: Blender -b --factory-startup -P tools/blender/z_drone_pattes.py -- <texture dir> <out dir>
Writes <out dir>/pattes.glb and pattes-couleur.png, pattes-masque.png (2048, at their places in the atlas); then
tools/meshy/zungrade.py, and tools/blender/z_drone_pattes.mjs puts them on the shipped model.
"""
import os

HERE = os.path.dirname(os.path.abspath(__file__))
MODEL, BUDGET = "drone", 200000
exec(open(os.path.join(HERE, "z_kit.py")).read())
import bmesh
import numpy as np


# the colours the game shows (tools/meshy/zungrade.py undoes its grade): the cab's own steel, a touch darker, and the
# arm's rust, more orange on the kneecaps as on the board
MI = "../../unites-2012/drone/texture-mistral/"
# (its own even steel, not the cab's riveted tile, whose rivets came back twice under every kneecap as a pair of eyes)
LEGS = weathered("acier_patte", (0.088, 0.09, 0.098), (0.11, 0.075, 0.05), grain=0.6, wear=0.9, metal=0.0, rough=0.8, gscale=45)
for n in LEGS.node_tree.nodes:                               # its worn edges light, as on the board
    if n.type == "MIX" and tuple(round(c, 2) for c in n.inputs[7].default_value[:3]) == (0.3, 0.29, 0.28):
        n.inputs[7].default_value = (0.55, 0.52, 0.46, 1)
aged(LEGS, 0.3, 0.4)
for n in LEGS.node_tree.nodes:                               # stains and grime at the leg's size
    if n.type == "MAPPING" and tuple(round(c, 1) for c in n.inputs["Scale"].default_value) != (5.0, 5.0, 0.6):
        n.inputs["Scale"].default_value = [c * 14 for c in n.inputs["Scale"].default_value]
LEGS.node_tree.nodes["Bevel"].inputs["Radius"].default_value = 0.003
CAPS = worn(riveted("rouille_patte", MI + "tuile-bras.png", (1.2, 0.83, 0.42), 2.8, metal=0.05, rough=0.8, bump=0.1, wear=0.5,
                    bare=(0.8, 0.6, 0.38)), edge=0.0025, stain=0.06, streak=0.25, k=4.0)

# ---------------------------------------------------------------- one leg, in its own frame
HIP, KNEE, FOOT = (0.0, 0.086), (0.091, 0.11), (0.158, 0.0)     # (r, z)


def loft(rings, mat, name, caps=True):
    """Flat faces through rings of as many corners each [(r, t, z), ...]."""
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in ring] for ring in rings]
    n = len(rings[0])
    for a, b in zip(vs, vs[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    if caps:
        bm.faces.new(vs[0][::-1])
        bm.faces.new(vs[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    return me


def section(c, along, w, up, down, ch=0.45):
    """A chamfered section round c (r, z), square to along: w half across, up over it, down under it."""
    l = math.hypot(*along)
    n = (-along[1] / l, along[0] / l)                       # the limb's upper side
    if n[1] < 0 or (abs(n[1]) < 1e-6 and n[0] < 0):
        n = (-n[0], -n[1])
    at_ = lambda t, h: (c[0] + n[0] * h, t, c[1] + n[1] * h)
    return [at_(-w * (1 - ch), up), at_(w * (1 - ch), up), at_(w, up * 0.35), at_(w * 0.8, -down), at_(-w * 0.8, -down), at_(-w, up * 0.35)]


def mix(a, b, t):
    return tuple(x + (y - x) * t for x, y in zip(a, b))


hk, kf = [KNEE[i] - HIP[i] for i in (0, 1)], [FOOT[i] - KNEE[i] for i in (0, 1)]
PARTS = {
    "socle": [loft([section((-0.012, HIP[1]), (1, 0), 0.047, 0.034, 0.04), section((0.024, HIP[1] + 0.004), (1, 0), 0.041, 0.03, 0.036)], LEGS, "socle")],
    "cuisse": [loft([section(mix(HIP, KNEE, 0.05), hk, 0.0375, 0.0205, 0.036), section(mix(HIP, KNEE, 1.0), hk, 0.032, 0.0185, 0.03)], LEGS, "cuisse")],
    "tibia": [loft([section(mix(KNEE, FOOT, -0.08), kf, 0.0295, 0.022, 0.029), section(mix(KNEE, FOOT, 0.52), kf, 0.0275, 0.022, 0.0235)], LEGS, "tibia"),
              loft([section(mix(KNEE, FOOT, 0.53), kf, 0.0255, 0.02, 0.0215), section(mix(KNEE, FOOT, 0.8), kf, 0.0205, 0.0145, 0.0165),
                    section(mix(KNEE, FOOT, 0.965), kf, 0.012, 0.0065, 0.0085)], LEGS, "griffe")],
}


def cap(stations, w, mat):
    """The rust kneecap: a bent plate over the knee, chamfered along its sides. stations: (r, z) of its top line."""
    rings = []
    for k, p in enumerate(stations):
        a, b = stations[max(k - 1, 0)], stations[min(k + 1, len(stations) - 1)]
        d = (b[0] - a[0], b[1] - a[1])
        l = math.hypot(*d)
        n = (-d[1] / l, d[0] / l)
        ww = w * (0.88, 1, 0.84)[k]
        at_ = lambda t, h: (p[0] + n[0] * h, t, p[1] + n[1] * h)
        rings.append([at_(-ww * 0.7, 0), at_(ww * 0.7, 0), at_(ww, -0.007), at_(ww, -0.02), at_(-ww, -0.02), at_(-ww, -0.007)])
    return loft(rings, mat, "genouillere")


PARTS["cuisse"].append(cap([(0.042, 0.1345), (0.1, 0.142), (0.134, 0.0915)], 0.0325, CAPS))

# ---------------------------------------------------------------- its paint, in the tracks' places of the 1024 atlas
CELLS = [(PARTS["tibia"], (3, 677, 137)), (PARTS["cuisse"], (142, 677, 137)), (PARTS["socle"], (3, 832, 76))]  # (left, top, side)
bakes = []
for meshes, (x, y, side) in CELLS:
    objs = [bpy.data.objects.new(me.name, me) for me in meshes]
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for o in objs:
        bpy.context.collection.objects.link(o)
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=0.03)
    bpy.ops.uv.pack_islands(rotate=True, margin=0.03)
    bpy.ops.object.mode_set(mode="OBJECT")
    for me in meshes:
        for l in me.uv_layers[0].data:
            l.uv = ((x + l.uv[0] * side) / 1024, 1 - (y + side - l.uv[1] * side) / 1024)
    bakes += objs
S = 2048
sc = bpy.context.scene
sc.render.engine, sc.cycles.samples, sc.render.bake.margin = "CYCLES", 64, 6
sc.world = sc.world or bpy.data.worlds.new("w")


def bake(name, kind, **how):
    img = bpy.data.images.new(name, S, S, alpha=True)
    img.pixels[:] = [0.0] * (S * S * 4)
    for m in {m for o in bakes for m in o.data.materials}:
        n = m.node_tree.nodes.new("ShaderNodeTexImage")
        n.image = img
        m.node_tree.nodes.active = n
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for o in bakes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = bakes[0]
    bpy.ops.object.bake(type=kind, use_clear=False, **how)
    return np.array(img.pixels[:], np.float32).reshape(S, S, 4)


for m in (LEGS, CAPS):
    m.node_tree.nodes["Principled BSDF"].inputs["Metallic"].default_value = 0.0      # its whole colour in the bake
colour, shade = bake("couleur", "DIFFUSE", pass_filter={"COLOR"}), bake("ombre", "AO")
colour[..., :3] *= 0.45 + 0.55 * shade[..., :1]                     # the hollows' shade painted in
for name, px in (("couleur", np.dstack([colour[..., :3], np.ones((S, S), np.float32)])), ("masque", np.dstack([(colour[..., 3:] > 0).astype(np.float32).repeat(3, 2), np.ones((S, S), np.float32)]))):
    out = bpy.data.images.new("sortie_" + name, S, S)
    out.pixels.foreach_set(px.astype(np.float32).ravel())
    out.filepath_raw, out.file_format = os.path.join(args[1], f"pattes-{name}.png"), "PNG"
    out.save()
for o in bakes:
    bpy.data.objects.remove(o)
paint = bpy.data.materials.new("meshy")
for ms in PARTS.values():
    for me in ms:
        me.materials.clear()
        me.materials.append(paint)

# ---------------------------------------------------------------- eight of them
HULL = 0.098                                                 # the hull's side
# (y, how far the thigh points ahead of straight out, and the shin, degrees): the front leg bent round the cab
PAIRS = [(-0.058, 33, 102), (0.06, 12, 8), (0.17, -6, -8), (0.274, -22, -30)]
socles = []
for i, (y, ahead, down) in enumerate(PAIRS):
    for s, side in ((1, "l"), (-1, "r")):
        def turn(deg):
            a = math.radians(deg)
            u, v = Vector((s * math.cos(a), -math.sin(a), 0)), Vector((s * math.sin(a), math.cos(a), 0))
            return Matrix((u, v, Vector((0, 0, 1)))).transposed()
        thigh, shin = turn(ahead), turn(down)
        P = lambda p, m: m @ Vector((p[0], 0, p[1]))
        hip = Vector((s * HULL, y, 0))
        knee = hip + P(KNEE, thigh)
        at_hip = Matrix.Translation(hip) @ thigh.to_4x4()
        at_knee = Matrix.Translation(knee - P(KNEE, shin)) @ shin.to_4x4()

        def piece(name, parts, pivot, holder):
            objs = []
            for me, m in parts:
                me = me.copy()
                me.transform(Matrix.Translation(-pivot) @ m)
                if m.determinant() < 0:
                    me.flip_normals()
                o = bpy.data.objects.new(name, me)
                bpy.context.collection.objects.link(o)
                o.parent = holder
                objs.append(o)
            for o in bpy.context.selected_objects:
                o.select_set(False)
            for o in objs:
                o.select_set(True)
            bpy.context.view_layer.objects.active = objs[0]
            if len(objs) > 1:
                bpy.ops.object.join()
            objs[0].name = name
            return objs[0]

        def node(name, pivot, parent=None):
            e = bpy.data.objects.new(name, None)
            bpy.context.collection.objects.link(e)
            e.location = pivot if parent is None else pivot - parent.location
            e.parent = parent
            return e
        leg = node(f"zleg_{i}_{side}", hip + P(HIP, thigh))
        low = node(f"zshin_{i}_{side}", knee, leg)
        (hull_part,), (bone, plate_), claw = PARTS["socle"], PARTS["cuisse"], PARTS["tibia"]
        half = turn((ahead + down) / 2).to_4x4()                # the kneecap looks between the thigh and the shin
        at_cap = Matrix.Translation(knee - P(KNEE, half.to_3x3())) @ half
        piece(leg.name + "_geo", [(bone, at_hip), (plate_, at_cap)], leg.location, leg)
        piece(low.name + "_geo", [(me, at_knee) for me in claw], knee, low)
        socles.append((hull_part, Matrix.Translation(hip) @ turn(ahead / 2).to_4x4()))
piece("socles", socles, Vector(), None)
bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(filepath=os.path.join(args[1], "pattes.glb"), export_materials="EXPORT", export_animations=False)
