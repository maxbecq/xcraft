"""Four still views of a model (front, 3/4, side, top), for before/after boards of the Z redone in Blender.

The model is framed on its bounds, lit by a sun on a plain warm ground; Eevee, quick. Orthographic, the same
framing for a model and its redo when given the same span.
Usage: blender -b --factory-startup -P tools/blender/z_views.py -- <model.glb|model.blend> <out dir> [size] [span]
Writes <out>/face.png, trois-quarts.png, profil.png, dessus.png.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
src, out = argv[0], argv[1]
size = int(argv[2]) if len(argv) > 2 else 700
os.makedirs(out, exist_ok=True)
if src.endswith(".blend"):
    bpy.ops.wm.open_mainfile(filepath=src)
    for o in [o for o in bpy.data.objects if o.type in ("CAMERA", "LIGHT")]:
        bpy.data.objects.remove(o, do_unlink=True)
else:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene
objs = [o for o in sc.objects if o.type == "MESH" and not o.hide_render]
bpy.context.view_layer.update()
pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
centre = (lo + hi) / 2
if os.environ.get("CENTRE"):  # CENTRE=x,y,z holds the framing while a part of the model changes (overlay on a concept)
    centre = Vector([float(v) for v in os.environ["CENTRE"].split(",")])
span = float(argv[3]) if len(argv) > 3 else max(hi - lo)
print("BOUNDS", [round(v, 3) for v in lo], [round(v, 3) for v in hi])

sc.render.engine = "BLENDER_EEVEE"
sc.render.resolution_x = sc.render.resolution_y = size
sc.view_settings.view_transform = os.environ.get("VT", "AgX")  # VT=Standard keeps glows saturated
# a glare like the game's bloom, so lamps and glowing rings read lit on the stills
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
bpy.ops.mesh.primitive_plane_add(size=span * 20, location=(centre.x, centre.y, lo.z))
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
cam.data.ortho_scale = span * 1.25
tq = [float(v) for v in os.environ.get("TQ", "-50,32").split(",")]  # TQ=az,el moves the 3/4 view (to match a concept)
for name, az, el in (("face", -90, 0), ("trois-quarts", *tq), ("profil", 0, 0), ("dessus", -90, 89.9)):
    if os.environ.get("VIEWS") and name not in os.environ["VIEWS"].split(","):
        continue
    a, e = math.radians(az), math.radians(el)
    cam.location = centre + Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e))) * span * 4
    cam.rotation_euler = (centre - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(out, name + ".png")
    bpy.ops.render.render(write_still=True)
