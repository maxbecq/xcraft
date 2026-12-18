"""Still renders of a model for judging it against its 2D views (face, 3/4, strict profile, back), orthographic, its
paint shown flat (workbench) or under a sun like the game's (--lit, EEVEE). Facing the camera at -y (glTF's front).
Usage: Blender -b --factory-startup -P athena-rendus.py -- model.glb out_prefix [--lit] [--size=1200] [--head] [--at=x,y,z,H] [--vues=nom:deg,...]"""
import sys, math, bpy, mathutils

args = sys.argv[sys.argv.index("--") + 1:]
src, pre = args[:2]
LIT = "--lit" in args
size = int(next((a.split("=")[1] for a in args if a.startswith("--size=")), 1200))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
for m in bpy.data.materials:  # the flat renders show the active texture node: the paint, not the glow
    b = m.node_tree and next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if b and b.inputs["Base Color"].links: m.node_tree.nodes.active = b.inputs["Base Color"].links[0].from_node
pts = [o.matrix_world @ mathutils.Vector(c) for o in objs for c in o.bound_box]
lo = mathutils.Vector([min(p[i] for p in pts) for i in range(3)])
hi = mathutils.Vector([max(p[i] for p in pts) for i in range(3)])
mid = (lo + hi) / 2
H = hi.z - lo.z
if "--head" in args:  # a close-up of her face (Athena's frame: head about z 2.97)
    mid, H = mathutils.Vector((0.01, mid.y, 2.95)), 0.5
at = next((a.split("=")[1] for a in args if a.startswith("--at=")), None)
if at:  # a close-up round a point (a hand, the crest's foot), and the frame's height
    x_, y_, z_, H = map(float, at.split(",")); mid = mathutils.Vector((x_, y_, z_))
sc = bpy.context.scene
sc.render.resolution_x = sc.render.resolution_y = size
sc.world = bpy.data.worlds.new("w")
if LIT:
    sc.render.engine = "BLENDER_EEVEE"
    sc.world.use_nodes = True
    sc.world.node_tree.nodes["Background"].inputs[0].default_value = (0.35, 0.36, 0.4, 1)
    sc.world.node_tree.nodes["Background"].inputs[1].default_value = 0.8
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3.2
    sun.rotation_euler = (math.radians(50), 0, math.radians(-35))
    sc.collection.objects.link(sun)
    sc.view_settings.view_transform = "Standard"
else:
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "FLAT"
    sc.display.shading.color_type = "TEXTURE"
    sc.world.color = (0.4, 0.4, 0.42)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.type = "ORTHO"
cam.data.ortho_scale = H * 1.08
VUES = next((a.split("=")[1] for a in args if a.startswith("--vues=")), None)  # (--vues=nom:deg,..., e.g. gauche:90)
VUES = [(v.split(":")[0], float(v.split(":")[1])) for v in VUES.split(",")] if VUES else (("face", 0), ("34", -45), ("profil", -90), ("dos", 180))
for view, yaw in VUES:
    t = math.radians(yaw)
    cam.location = (mid.x + 10 * math.sin(t), mid.y - 10 * math.cos(t), mid.z)
    cam.rotation_euler = (math.pi / 2, 0, t)
    sc.render.filepath = f"{pre}-{view}.png"
    bpy.ops.render.render(write_still=True)
print("height", H, "lo", tuple(lo), "hi", tuple(hi))
