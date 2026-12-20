"""A short silent film of the 358 kits on a Z walker that also carries its weapon, for the board only (nothing goes
into the game): the walker's glb, a weapon module on the back's centre (sized as src/render/units.ts sizes it on a
Quadripode: 0.7 of the body's width), the Kit Détection on its column at the back's left and the Kit Réparateur, from
their .blend (tools/blender/z_kit_detection.py, z_kit_reparateur.py). A fixed camera; the radar (radar_*) turns all
along; the Réparateur's arms (bras1_*, bras2_*, bras3_*) stay still while the unit is whole and, once it is hurt
(from HURT seconds on), go from spot to spot of the hull and weld at each, throwing hot grains that fall back (the user 20/12: « le kit de réparation ne s'anime que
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
# The arms' bases in the kit's own frame (z_kit_reparateur.py b1, b2, b3) and the axes they turn about.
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
hurt = int(HURT * FPS)
rnd = random.Random(7)
for o in robjs:  # the kit's own spark sprays stay out: the film throws real grains instead
    if o.active_material and o.active_material.name.startswith("etincelle"):
        o.hide_render = True

# The arms' work, once hurt (the user 20/12 on the film v2): each aims at a spot of the hull, welds there, moves to a
# second spot, welds, a third, welds, back to the first, round and round; never a constant sway. Still while whole.
TRAVEL, WELD = int(0.45 * FPS), int(1.3 * FPS)
STATIONS = {"bras1_": (0, 13, -13), "bras2_": (0, -14, 12), "bras3_": (0, 15, -12)}  # degrees about each base's axis
START = {"bras1_": 0.3, "bras2_": 0.0, "bras3_": 0.6}  # seconds after the hurt, not all in step
TIPS = {"bras2_": ((0.41, 0.2, -0.3), (0.46, 0.3, -0.1)), "bras3_": ((0.44, -0.46, -0.42), (0.5, -0.66, -0.34))}  # torch tip, sleeve
welds = {}  # arm -> [(first, last frame)] its torch burns
for prefix, (base, axis) in ARMS.items():
    pivot = empty(prefix + "pivot", base, rroot)
    for o in robjs:
        if o.name.startswith(prefix):
            o.parent = pivot
            o.matrix_parent_inverse = Matrix.Translation(-Vector(base))
    i = list(axis).index(1)
    bpy.context.preferences.edit.keyframe_new_interpolation_type = "BEZIER"
    pivot.keyframe_insert("rotation_euler", index=i, frame=1)
    f, k, welds[prefix] = hurt + int(START[prefix] * FPS), 0, []
    pivot.keyframe_insert("rotation_euler", index=i, frame=f)
    while f < sc.frame_end:
        st = STATIONS[prefix]
        pivot.rotation_euler[i] = math.radians(st[k % 3])
        pivot.keyframe_insert("rotation_euler", index=i, frame=f + TRAVEL)  # there, eased
        pivot.keyframe_insert("rotation_euler", index=i, frame=f + TRAVEL + WELD)  # held while it welds
        welds[prefix].append((f + TRAVEL + 2, f + TRAVEL + WELD - 2))
        f, k = f + TRAVEL + WELD, k + 1
    if prefix in TIPS:
        tip, sleeve = TIPS[prefix]
        for name, at in (("bout", tip), ("manche", sleeve)):
            empty(prefix + name, Vector(at) - Vector(base), pivot)

# ---------------------------------------------------------------- the sparks: hot grains thrown off the weld, falling
def glow(name, rgb, strength):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    N = m.node_tree.nodes
    N.clear()
    em, out_ = N.new("ShaderNodeEmission"), N.new("ShaderNodeOutputMaterial")
    em.inputs["Color"].default_value = (*rgb, 1)
    em.inputs["Strength"].default_value = strength
    m.node_tree.links.new(em.outputs[0], out_.inputs[0])
    return m


HOT, WARM, ARC = glow("grain_chaud", (1.0, 0.78, 0.4), 22), glow("grain_rouge", (1.0, 0.4, 0.06), 12), glow("arc", (0.85, 0.92, 1.0), 40)
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1)
GRAIN = bpy.context.object.data
GRAIN.materials.append(HOT)
bpy.data.objects.remove(bpy.context.object)
G, POOL = 4.0, 300  # gravity in model units, grains per torch
for prefix, windows in welds.items():
    if prefix not in TIPS:
        continue
    pool = []
    for n in range(POOL):  # hot white-yellow grains, one in three already cooling to orange
        o = bpy.data.objects.new(f"{prefix}grain{n}", GRAIN)
        sc.collection.objects.link(o)
        o.material_slots[0].link = "OBJECT"
        o.material_slots[0].material = WARM if n % 3 == 0 else HOT
        o.hide_render = True
        o.keyframe_insert("hide_render", frame=1)
        pool.append(o)
    free = [0] * POOL
    bout, manche = sc.objects[prefix + "bout"], sc.objects[prefix + "manche"]
    flash = bpy.data.objects.new(prefix + "eclat", GRAIN)
    sc.collection.objects.link(flash)
    flash.material_slots[0].link = "OBJECT"
    flash.material_slots[0].material = ARC
    lamp = bpy.data.objects.new(prefix + "lueur", bpy.data.lights.new(prefix + "lueur", "POINT"))
    sc.collection.objects.link(lamp)
    lamp.data.color, lamp.data.shadow_soft_size = (1.0, 0.75, 0.45), 0.01
    for f in range(1, sc.frame_end + 1):
        sc.frame_set(f)
        tip = bout.matrix_world.translation.copy()
        d = (tip - manche.matrix_world.translation).normalized()
        on = any(a <= f <= z for a, z in windows)
        lit = on and rnd.random() > 0.15
        flash.location, flash.hide_render = tip, not lit
        flash.scale = [0.004 + 0.004 * rnd.random()] * 3
        lamp.location, lamp.data.energy = tip, (0.6 + 1.2 * rnd.random()) if lit else 0.0
        flash.keyframe_insert("location", frame=f)
        flash.keyframe_insert("scale", frame=f)
        flash.keyframe_insert("hide_render", frame=f)
        lamp.keyframe_insert("location", frame=f)
        lamp.data.keyframe_insert("energy", frame=f)
        if not on:
            continue
        for _ in range(rnd.randint(6, 12)):  # a short spray this frame
            n = next((j for j in range(POOL) if free[j] <= f), None)
            if n is None:
                break
            o, life = pool[n], rnd.randint(6, 12)
            up = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(0.2, 1.2))).normalized()
            v = (up - d * 0.8).normalized() * rnd.uniform(0.5, 1.5)  # thrown back off the plate, mostly up and out
            o.scale = [rnd.uniform(0.0012, 0.0026)] * 3
            o.keyframe_insert("scale", frame=f)
            o.hide_render = False
            o.keyframe_insert("hide_render", frame=f)
            p = tip.copy()
            for t in range(life + 1):
                dt = t / FPS
                q = p + v * dt + Vector((0, 0, -0.5 * G * dt * dt))
                if q.z < 0.004:  # landed: it lies there and dies
                    q.z = 0.004
                o.location = q
                o.keyframe_insert("location", frame=f + t)
            o.hide_render = True
            o.keyframe_insert("hide_render", frame=f + life + 1)
            free[n] = f + life + 2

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
centre = Vector([float(v) for v in os.environ.get("CENTRE", "0,0.1,0.5").split(",")])  # CENTRE: a close shot
a, e = math.radians(float(os.environ.get("AZ", "-45"))), math.radians(24)  # AZ=135: the opposite side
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
