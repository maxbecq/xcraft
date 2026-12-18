# axe.py in.glb tag args.txt : each forearm seen from its side (square to its elbow-wrist line), two ways, ortho
import bpy, sys, re, math, numpy as np
from mathutils import Vector
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=a[0])
sc = bpy.context.scene; sc.render.engine = "BLENDER_EEVEE"; sc.render.resolution_x = sc.render.resolution_y = 800
sc.world = bpy.data.worlds.new("w"); sc.world.color = (0.35, 0.35, 0.35)
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = "ORTHO"; cam.data.ortho_scale = 0.75
for k, (r, e) in enumerate(((50, (0.6, 0, 0.8)), (25, (-0.5, 0.3, -0.2)), (25, (0, -0.7, 0.3)))):
    l = bpy.data.objects.new(f"l{k}", bpy.data.lights.new(f"l{k}", "SUN")); l.data.energy = 3 if k == 0 else 1.2
    sc.collection.objects.link(l); l.rotation_euler = Vector(e).to_track_quat("Z", "Y").to_euler()
for l in open(a[2]):
    s = l[0]; E = np.array([float(x) for x in re.search("elbow=([^ ]+)", l).group(1).split(",")])
    W = np.array([float(x) for x in re.search("wrist=([^ ]+)", l).group(1).split(",")])
    d = (W - E) / np.linalg.norm(W - E); mid = (E + W) / 2
    side = np.cross(d, [0, 0, 1.0]); side /= np.linalg.norm(side); up = np.cross(side, d)
    for tag, v in (("cote", side), ("dessus", up)):
        v = v if v[1] < 0 or tag == "dessus" else -v  # (from the front side)
        if tag == "dessus" and v[2] < 0: v = -v
        cam.location = Vector(mid + v * 3); cam.rotation_euler = Vector(-v).to_track_quat("-Z", "Z" if tag == "cote" else "Y").to_euler()
        sc.render.filepath = f"{a[1]}-{s}-{tag}.png"; bpy.ops.render.render(write_still=True)
