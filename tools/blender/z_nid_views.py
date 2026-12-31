"""Stills of the Nid: over board B at the board's own camera, at the game's, from the front, from above.
Usage: Blender -b --factory-startup <work dir>/nid.blend -P tools/blender/z_nid_views.py -- <out prefix> [couleur.png] [views, e.g. planche,jeu]
With glb=<file>: no still, the game's file, turned to face the camera (its front towards +X and +Z)."""
import math
import sys

import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
pre = args[0]
tex = next((a for a in args[1:] if a.endswith(".png")), None)
glb = next((a[4:] for a in args[1:] if a.startswith("glb=")), None)
views = next((a.split(",") for a in args[1:] if not a.endswith(".png") and "=" not in a), ["planche", "jeu", "face", "dessus"])
sc = bpy.context.scene
KC = {0: (0.42, 0.13, 0.03), 4: (0.42, 0.13, 0.03), 5: (0.03, 0.09, 0.7), 12: (0.42, 0.13, 0.03), 14: (0.3, 0.26, 0.2), 10: (0.22, 0.14, 0.08), 9: (0.09, 0.085, 0.075), 2: (0.3, 0.1, 0.03)}
m = bpy.data.materials["meshy"]
N, L = m.node_tree.nodes, m.node_tree.links
if tex:
    t = N.new("ShaderNodeTexImage")
    t.image = bpy.data.images.load(tex)
    L.new(t.outputs[0], N["Principled BSDF"].inputs["Base Color"])
else:  # the bare shape: a flat colour a matter
    me = bpy.data.objects["corps"].data
    k = me.attributes["kind"].data
    c = me.color_attributes.new("c", "FLOAT_COLOR", "CORNER")
    for f in me.polygons:
        for l in f.loop_indices:
            c.data[l].color = (*KC.get(int(k[f.index].value), (0.045, 0.042, 0.037)), 1)
    a = N.new("ShaderNodeVertexColor")
    a.layer_name = "c"
    L.new(a.outputs[0], N["Principled BSDF"].inputs["Base Color"])
if glb:
    for o in bpy.data.objects:
        o.rotation_euler.z = math.pi / 4
        for a in [a.name for a in o.data.attributes if a.name in ("loc", "kind", "piece")]:
            o.data.attributes.remove(o.data.attributes[a])
    bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", export_image_format="WEBP", export_image_quality=88)
    sys.exit()
g = bpy.data.materials.new("fond")
g.use_nodes = True
g.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.56, 0.52, 0.46, 1)
g.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 1
bpy.ops.mesh.primitive_plane_add(size=60)
bpy.context.object.data.materials.append(g)
w = bpy.data.worlds.new("w")
sc.world = w
w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.8, 0.9, 1)
w.node_tree.nodes["Background"].inputs[1].default_value = 0.65
bpy.ops.object.light_add(type="SUN")
s = bpy.context.object
s.data.energy, s.data.angle, s.data.color = 3.2, 0.05, (1, 0.95, 0.87)
s.rotation_euler = Vector((0.75, 0.35, -1.25)).to_track_quat("-Z", "Y").to_euler()
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
bpy.context.collection.objects.link(cam)
sc.camera = cam
cam.data.type = "ORTHO"
sc.render.engine = "CYCLES"
sc.cycles.samples, sc.cycles.use_denoising = 24, True
sc.view_settings.view_transform = "Standard"
top = max(v.co.z for v in bpy.data.objects["corps"].data.vertices)
SC, CX, CY = 287.0, 621.0, 799.0
for v in views:
    el, px, span = {"planche": (26, 1254, 1254 / SC), "jeu": (35, 1254, 1254 / SC), "face": (4, 1254, 3.4), "dessus": (89.9, 1254, 3.4)}[v]
    e = math.radians(el)
    back, up = Vector((0, -math.cos(e), math.sin(e))), Vector((0, math.sin(e), math.cos(e)))
    if v in ("planche", "jeu"):
        mid = Vector((-(CX - px / 2) / SC, 0, 0)) + up * ((CY - px / 2) / SC)
    else:
        mid = up * (max(0.9, top / 2) * math.cos(e))
    cam.location = mid + back * 20
    cam.rotation_euler = (-back).to_track_quat("-Z", "Y").to_euler()
    cam.data.ortho_scale = span
    sc.render.resolution_x = sc.render.resolution_y = px
    sc.render.filepath = f"{pre}-{v}.png"
    bpy.ops.render.render(write_still=True)
