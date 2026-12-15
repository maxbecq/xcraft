"""Stills of a glb for the superposition loop (Apollon B): orthographic cameras face (from -y), strict profile (from -x, his right side: the
piece facing right as on the sheets) and 3/4 (45 degrees between them), its texture flat-lit (Workbench), on the sheets'
mid grey. Usage: Blender -b --factory-startup -P apollon_b_rendu.py -- in.glb out_prefix [px_high=900] [--plat: the texture as it is, unlit]
Writes out_prefix-face.png, -profil.png, -34.png, -dos.png."""
import sys, math, bpy
from mathutils import Vector
args = sys.argv[sys.argv.index("--") + 1:]
src, pre = args[:2]
PX = int(args[2]) if len(args) > 2 and args[2].isdigit() else 900
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
for m in bpy.data.materials:  # Workbench shows the active image node: the base colour's, not the glow map's
    if not m.use_nodes: continue
    b = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if b and b.inputs["Base Color"].links: m.node_tree.nodes.active = b.inputs["Base Color"].links[0].from_node
pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
c = (lo + hi) / 2; size = max(hi - lo) * 1.1
sc = bpy.context.scene
sc.render.engine = "BLENDER_WORKBENCH"
sh = sc.display.shading
sh.light = "FLAT" if "--plat" in args else "STUDIO"; sh.color_type = "TEXTURE"; sh.show_specular_highlight = False
sc.render.resolution_x = PX * 2 // 3 if (hi.z - lo.z) > max(hi.x - lo.x, hi.y - lo.y) else PX
sc.render.resolution_y = PX
sc.world = bpy.data.worlds.new("w"); sc.world.color = (0.4, 0.4, 0.4)
sh.background_type = "WORLD"
sc.view_settings.view_transform = "Standard"
cam = bpy.data.cameras.new("c"); cam.type = "ORTHO"; cam.ortho_scale = size
co = bpy.data.objects.new("c", cam); sc.collection.objects.link(co); sc.camera = co
for name, ang in (("face", 0), ("34", -45), ("profil", -90), ("dos", 180)):
    a = math.radians(ang)
    d = Vector((math.sin(a), -math.cos(a), 0))  # from the front (-y) round to his right side (-x)
    co.location = c + d * size * 3
    co.rotation_euler = (math.pi / 2, 0, a)
    sc.render.filepath = f"{pre}-{name}.png"
    bpy.ops.render.render(write_still=True)
print("rendered", pre)
