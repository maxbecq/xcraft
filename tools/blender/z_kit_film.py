"""A short silent film of the 358 kits on a Z walker that also carries its weapon, for the board only (nothing goes
into the game): the walker's glb, a weapon module on the back's centre (sized as src/render/units.ts sizes it on a
Quadripode: 0.7 of the body's width), the Kit Détection on its column at the back's left and the Kit Réparateur, from
their .blend (tools/blender/z_kit_detection.py, z_kit_reparateur.py). A fixed camera; the radar (radar_*) turns all
along; the Réparateur's arms (bras1_*, bras2_*, bras3_*) stay still while the unit is whole and only sway and spark
(material etincelle) once it is hurt, from HURT seconds on (the user 20/12: « le kit de réparation ne s'anime que
lorsque l'unité en a besoin »).
Usage: blender -b --factory-startup -P tools/blender/z_kit_film.py -- <walker.glb> <weapon.glb> <kitdetection.blend>
       <kitreparateur.blend> <frames dir>
Then ffmpeg the frames (24 fps).
"""
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector

walker, weapon, det, rep, out = sys.argv[sys.argv.index("--") + 1:][:5]
FPS, SECONDS, HURT = 24, 12, 5.0
DET = dict(scale=0.7, at=(-0.07, 0.38))  # behind the exhausts, on its column, within the back's rear edge
REP = dict(scale=0.62, at=(0.0, 0.1))
# The arms' bases in the kit's own frame (z_kit_reparateur.py b1, b2, b3) and the axes they sway about.
ARMS = {"bras1_": ((-0.22, -0.08, 0.0), (0, 0, 1)), "bras2_": ((0.22, 0.3, 0.0), (0, 0, 1)), "bras3_": ((0.38, -0.52, -0.2), (1, 0, 0))}

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.fps, sc.frame_start, sc.frame_end = FPS, 1, FPS * SECONDS


def imported(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


body = imported(walker)
dg = bpy.context.evaluated_depsgraph_get()


def top(x, y):
    """The walker's highest surface straight under (x, y)."""
    hits = []
    for o in body:
        if o.type != "MESH":
            continue
        inv = o.matrix_world.inverted()
        ok, loc, *_ = o.ray_cast(inv @ Vector((x, y, 5)), (inv.to_3x3() @ Vector((0, 0, -1))).normalized(), depsgraph=dg)
        if ok:
            hits.append((o.matrix_world @ loc).z)
    return max(hits)


def empty(name, loc=(0, 0, 0), parent=None):
    e = bpy.data.objects.new(name, None)
    sc.collection.objects.link(e)
    e.parent, e.location = parent, loc
    return e


# ---------------------------------------------------------------- the weapon on the back's centre
mesh = [o for o in body if o.type == "MESH" and o.name.startswith("tripo_mesh")][0]
pts = [mesh.matrix_world @ Vector(c) for c in mesh.bound_box]
width = min(max(p.x for p in pts) - min(p.x for p in pts), max(p.y for p in pts) - min(p.y for p in pts))
cy = (max(p.y for p in pts) + min(p.y for p in pts)) / 2
gun = imported(weapon)
mount = empty("arme", (0, cy, top(0, cy)))
mount.scale = [0.7 * width / 0.64] * 3
for o in gun:
    if o.parent is None:
        o.parent = mount


# ---------------------------------------------------------------- the kits from their .blend
def kit(path, scale, at):
    with bpy.data.libraries.load(path) as (src, dst):
        dst.objects = [n for n in src.objects if not n.startswith("proxy_socle")]
    root = empty(os.path.basename(path), (at[0], at[1], top(*at)))
    root.scale = (scale,) * 3
    objs = [o for o in dst.objects if o and o.type == "MESH"]
    for o in objs:
        sc.collection.objects.link(o)
        o.parent = root
    return root, objs


droot, dobjs = kit(det, **DET)
spin = empty("radar_axe", parent=droot)
for o in dobjs:
    if o.name.startswith("radar_"):
        o.parent = spin
bpy.context.preferences.edit.keyframe_new_interpolation_type = "LINEAR"
spin.keyframe_insert("rotation_euler", index=2, frame=1)
spin.rotation_euler.z = 2 * math.pi * SECONDS / 3.0  # a turn every 3 s, steady
spin.keyframe_insert("rotation_euler", index=2, frame=sc.frame_end)

rroot, robjs = kit(rep, **REP)
sparks = [o for o in robjs if o.active_material and o.active_material.name.startswith("etincelle")]
hurt = int(HURT * FPS)
rnd = random.Random(7)
for i, (prefix, (base, axis)) in enumerate(ARMS.items()):
    pivot = empty(prefix + "pivot", base, rroot)
    for o in robjs:
        if o.name.startswith(prefix):
            o.parent = pivot
            o.matrix_parent_inverse = Matrix.Translation(-Vector(base))
    q = pivot.rotation_euler
    axis_i = list(axis).index(1)
    for f in range(1, sc.frame_end + 1, 2):  # still while whole, a slow working sway once hurt
        a = 0.0 if f < hurt else math.radians(9) * math.sin(2 * math.pi * 0.9 * (f - hurt) / FPS + i * 1.7)
        q[axis_i] = a
        pivot.keyframe_insert("rotation_euler", index=axis_i, frame=f)
for o in sparks:  # out while whole, flickering in bursts once hurt
    for f in range(1, sc.frame_end + 1):
        o.hide_render = f < hurt or rnd.random() < 0.3
        o.keyframe_insert("hide_render", frame=f)

# ---------------------------------------------------------------- light, ground, a fixed camera, as z_views.py
sc.render.engine = "BLENDER_EEVEE"
sc.render.resolution_x, sc.render.resolution_y = 1920, 1080
sc.view_settings.view_transform = "Standard"
tree = bpy.data.node_groups.new("comp", "CompositorNodeTree")
tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
rl, gl, go = tree.nodes.new("CompositorNodeRLayers"), tree.nodes.new("CompositorNodeGlare"), tree.nodes.new("NodeGroupOutput")
for k, v in (("Type", "Bloom"), ("Threshold", 1.0), ("Size", 0.5), ("Strength", 0.6)):
    if k in gl.inputs:
        gl.inputs[k].default_value = v
tree.links.new(rl.outputs["Image"], gl.inputs["Image"])
tree.links.new(gl.outputs["Image"], go.inputs[0])
sc.compositing_node_group = tree
w = bpy.data.worlds.new("w")
w.use_nodes = True
w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.55, 0.47, 0.37, 1)
w.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.9
sc.world = w
bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, 0))
g = bpy.data.materials.new("sol")
g.use_nodes = True
g.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.5, 0.4, 0.28, 1)
bpy.context.object.data.materials.append(g)
bpy.ops.object.light_add(type="SUN", rotation=(math.radians(40), 0, math.radians(-35)))
bpy.context.object.data.energy = 3.5
bpy.ops.object.camera_add()
cam = bpy.context.object
sc.camera = cam
cam.data.type = "ORTHO"
cam.data.ortho_scale = float(os.environ.get("SPAN", "1.9"))
centre = Vector((0, 0.1, 0.5))
a, e = math.radians(-45), math.radians(24)
cam.location = centre + Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e))) * 6
cam.rotation_euler = (centre - cam.location).to_track_quat("-Z", "Y").to_euler()
os.makedirs(out, exist_ok=True)
sc.render.filepath = os.path.join(out, "f")
if os.environ.get("STILLS"):  # STILLS=1,150: those frames only, to check before the whole film
    for f in [int(v) for v in os.environ["STILLS"].split(",")]:
        sc.frame_set(f)
        sc.render.filepath = os.path.join(out, f"still-{f:04d}.png")
        bpy.ops.render.render(write_still=True)
else:
    bpy.ops.render.render(animation=True)
