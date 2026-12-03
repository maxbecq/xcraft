"""Gaïa for the game, low-poly and flat-coloured like Thor (skeleton, 03/12: masses only, before the final source board).

Reads as five masses at game distance (the Meshy P was judged "fouillie, illisible"): a round hood around a pale cut-out
face; a short bark bust and arms; a bell robe of 5 big low-poly bushes in 3 greens; a cape down the back; the team
colour in one place only, the cape (the game recolours blue texels, render/models.ts teamSkin). No roots on the ground,
no leaves added in code: the grass she sows as she walks (render/grass.ts) is kept.

Proportions from board P (xcraft-revues/dieux/gaia/gaia-P-face.png, W/H 1.0), at 0.85 of Thor's 4.1: 3.5 high, feet at
0, facing -Y, centred. One material named "meshy" with a small palette texture, so it loads as gaia-meshy.glb does.

Usage (from the repo root):
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/blender/dieux/gaia.py -- out.glb [shots_dir]
With shots_dir: front, side, back and beside-Thor renders from the game camera (ortho, 35° up, 45° yaw).
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else "public/models/gaia-meshy.glb"
SHOTS = argv[1] if len(argv) > 1 else None

H = 3.5  # 0.85 of Thor's 4.1 (godrig: shoulders 2.8, hip 1.9)

# Flat colours, strong value steps (light face, mid greens, dark bark), one blue for the team.
COLORS = {
    "face": 0xF2E6CC, "face_shadow": 0x2A2118,
    "hood": 0x5E8C3A, "hood_dark": 0x3E6428,
    "bark": 0x6B4A30, "bark_dark": 0x46301F,
    "leaf_light": 0x8DB04A, "leaf_mid": 0x5E8C3A, "leaf_dark": 0x3A5A26,
    "bloom": 0xF0D8A8,
    "team": 0x2A50C8,
}
SWATCH = 4  # texels per colour, nearest-sampled in a 1-row strip
NAMES = list(COLORS)

bpy.ops.wm.read_factory_settings(use_empty=True)


def lin(h):
    out = []
    for i in (16, 8, 0):
        c = ((h >> i) & 255) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return out


def palette_material():
    w = SWATCH * len(NAMES)
    img = bpy.data.images.new("gaia_palette", w, SWATCH)
    px = []
    for _y in range(SWATCH):
        for n in NAMES:
            r, g, b = lin(COLORS[n])
            px += [r, g, b, 1.0] * SWATCH
    img.pixels = px
    img.pack()
    m = bpy.data.materials.new("meshy")
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.9
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.interpolation = "Closest"
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return m


MAT = palette_material()
PARTS = []


def colour(o, name):
    """Every UV of the object on its colour's swatch centre: flat colour, one material for the whole model."""
    u = (NAMES.index(name) + 0.5) / len(NAMES)
    me = o.data
    if not me.uv_layers:
        me.uv_layers.new()
    for loop in me.uv_layers[0].data:
        loop.uv = (u, 0.5)
    me.materials.clear()
    me.materials.append(MAT)
    for p in me.polygons:
        p.use_smooth = False
    PARTS.append(o)
    return o


def apply_all(o):
    bpy.context.view_layer.objects.active = o
    for mod in list(o.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)


def blob(name, r, loc, scale=(1, 1, 1), rot=(0, 0, 0), sub=1, jitter=0.0, seed=0):
    """A faceted lump (icosphere), optionally knocked about so bushes do not read as balls."""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=r, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = scale
    if jitter:
        import random
        rnd = random.Random(seed)
        for v in o.data.vertices:
            v.co *= 1 + rnd.uniform(-jitter, jitter)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return colour(o, name)


def cone(name, r0, r1, z0, z1, v=8, loc=(0, 0), scale_y=1.0):
    bpy.ops.mesh.primitive_cone_add(vertices=v, radius1=r0, radius2=r1, depth=z1 - z0, location=(loc[0], loc[1], (z0 + z1) / 2))
    o = bpy.context.active_object
    o.scale = (1, scale_y, 1)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return colour(o, name)


def limb(name, a, b, r0, r1, v=6):
    """A tapered faceted cylinder from a to b."""
    a, b = Vector(a), Vector(b)
    d = b - a
    bpy.ops.mesh.primitive_cone_add(vertices=v, radius1=r0, radius2=r1, depth=d.length, location=(a + b) / 2)
    o = bpy.context.active_object
    o.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    return colour(o, name)


# ------------------------------------------------------------------ the five masses (heights as share of H)
def robe():
    """The bell: a dark core cone (hides the gaps) and 5 big bushes in 3 greens, lighter on top, a few pale blooms."""
    cone("leaf_dark", 1.45, 0.42, 0.0, 0.62 * H, v=10, scale_y=0.8)
    # (angle from front, height, radius, colour): two in front, two at the sides, one behind under the cape.
    bushes = [(-25, 0.13, 0.62, "leaf_mid"), (25, 0.13, 0.6, "leaf_mid"), (-95, 0.17, 0.55, "leaf_dark"),
              (95, 0.17, 0.55, "leaf_dark"), (180, 0.15, 0.6, "leaf_dark")]
    for i, (deg, h, r, c) in enumerate(bushes):
        a = math.radians(deg)
        x, y = math.sin(a) * 0.95, -math.cos(a) * 0.75
        blob(c, r, (x, y, h * H), (1.1, 0.95, 0.75), sub=1, jitter=0.12, seed=i)
    # upper tier, lighter: the robe brightens toward the waist
    for i, deg in enumerate((-40, 40, 0)):
        a = math.radians(deg)
        blob("leaf_light", 0.42, (math.sin(a) * 0.55, -math.cos(a) * 0.45, 0.36 * H), (1.1, 0.9, 0.8), sub=1, jitter=0.12, seed=10 + i)
    for i, (x, z) in enumerate(((-0.6, 0.22), (0.5, 0.3), (0.15, 0.12))):
        blob("bloom", 0.07, (x, -0.95, z * H), sub=0)


def bust():
    """Short bark torso and arms hanging over the bell, hands at ~0.5 H (godrig arms from x 0.72, shoulders at 2.8)."""
    cone("bark", 0.42, 0.3, 0.58 * H, 0.8 * H, v=8, scale_y=0.7)
    for s in (-1, 1):
        sh = (s * 0.45, 0.0, 0.79 * H)
        el = (s * 0.78, -0.05, 0.66 * H)
        ha = (s * 0.92, -0.12, 0.52 * H)
        limb("bark", sh, el, 0.14, 0.11)
        limb("bark", el, ha, 0.11, 0.08)
        blob("bark_dark", 0.11, ha, (1, 1, 1.4), sub=1)
        blob("leaf_mid", 0.17, sh, (1.2, 1, 0.8), sub=1)  # leafy shoulder caps


def hood():
    """Round hood of leaves around a pale oval face set in a dark recess: the brightest and the darkest values together."""
    hc = Vector((0, 0.02, 0.9 * H))
    blob("hood", 0.36, hc + Vector((0, 0.06, 0.02)), (1.0, 0.95, 1.25), sub=2)
    blob("hood_dark", 0.33, hc + Vector((0, 0.04, -0.12)), (1.3, 1.0, 0.7), sub=1)  # where the hood meets the shoulders
    blob("face_shadow", 0.2, hc + Vector((0, -0.24, 0.0)), (0.85, 0.4, 1.15), sub=2)
    blob("face", 0.15, hc + Vector((0, -0.3, -0.01)), (0.8, 0.35, 1.15), sub=2)
    blob("hood", 0.12, hc + Vector((0, 0.05, 0.42)), (0.8, 0.8, 1.0), sub=1)  # the hood's point


def cape():
    """Down the back from the shoulders to the upper robe: the only team colour."""
    me = bpy.data.meshes.new("cape")
    top, bot = 0.8 * H, 0.32 * H
    w0, w1 = 0.38, 0.62
    verts = [(-w0, 0.32, top), (w0, 0.32, top), (w1, 0.78, bot), (0, 0.9, bot - 0.25), (-w1, 0.78, bot)]
    me.from_pydata(verts, [], [(0, 1, 2, 3, 4)])
    o = bpy.data.objects.new("cape", me)
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    sol = o.modifiers.new("thick", "SOLIDIFY")
    sol.thickness = 0.04
    apply_all(o)
    return colour(o, "team")


robe()
bust()
hood()
cape()

# One mesh, feet at 0, centred, exactly H high.
bpy.ops.object.select_all(action="DESELECT")
for o in PARTS:
    o.select_set(True)
bpy.context.view_layer.objects.active = PARTS[0]
bpy.ops.object.join()
gaia = bpy.context.active_object
gaia.name = "gaia"
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
zs = [v.co.z for v in gaia.data.vertices]
s = H / (max(zs) - min(zs))
z0 = min(zs)
for v in gaia.data.vertices:
    v.co.z = (v.co.z - z0) * s
    v.co.x *= s
    v.co.y *= s
xs = [v.co.x for v in gaia.data.vertices]
print(f"GAIA {len(gaia.data.polygons)} faces, {H} high, {max(xs) - min(xs):.2f} wide")

os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
bpy.ops.object.select_all(action="DESELECT")
gaia.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_apply=True, export_yup=True)


# ------------------------------------------------------------------ review shots from the game camera
def shots(directory):
    os.makedirs(directory, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = 1200, 1200
    sc.view_settings.view_transform = "Standard"
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.35, 0.33, 0.28, 1)
    sc.world = w
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(45), 0, math.radians(-35))
    sc.collection.objects.link(sun)
    bpy.ops.mesh.primitive_plane_add(size=30)
    ground = bpy.context.active_object
    gm = bpy.data.materials.new("ground")
    gm.diffuse_color = (*lin(0x8A7A58), 1)
    ground.data.materials.append(gm)
    cd = bpy.data.cameras.new("cam")
    cd.type = "ORTHO"
    cam = bpy.data.objects.new("cam", cd)
    sc.collection.objects.link(cam)
    sc.camera = cam

    def shoot(name, yaw_deg, centre, size):
        pitch = math.radians(35)
        yaw = math.radians(yaw_deg)
        d = Vector((math.sin(yaw) * math.cos(pitch), -math.cos(yaw) * math.cos(pitch), math.sin(pitch)))
        cam.location = Vector(centre) + d * 20
        cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
        cd.ortho_scale = size
        sc.render.filepath = os.path.join(directory, name)
        bpy.ops.render.render(write_still=True)

    c = (0, 0, H * 0.5)
    shoot("gaia-face.png", 0, c, H * 1.5)
    shoot("gaia-profil.png", 90, c, H * 1.5)
    shoot("gaia-dos.png", 180, c, H * 1.5)
    shoot("gaia-jeu.png", -45, c, H * 1.5)
    thor = "public/models/thor-meshy.glb"
    if os.path.exists(thor):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=thor)
        for o in set(bpy.data.objects) - before:
            if o.parent is None:
                o.location.x += 2.6
        shoot("gaia-echelle-thor.png", 0, (1.3, 0, 2.05), 6.5)


if SHOTS:
    shots(SHOTS)
