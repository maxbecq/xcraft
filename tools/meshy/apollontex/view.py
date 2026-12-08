# blender -b -P view.py -- clips.glb out_prefix tex1.png [tex2.png ...]: the body at rest, flat light (its paint only),
# face, back, 3/4, head close; one row per texture, written as out_prefix.png
import bpy, sys, numpy as np
from mathutils import Vector
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a[0])
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE"); arm.data.pose_position = "REST"
for o in list(bpy.data.objects):
    if o.type == "MESH" and o.name != "char1": bpy.data.objects.remove(o)
body = bpy.data.objects["char1"]
img = next(i for i in bpy.data.images if i.size[0])
sc = bpy.context.scene
sc.render.engine = "BLENDER_WORKBENCH"; sc.display.shading.light = a[-1] == "studio" and "STUDIO" or "FLAT"
texs = [t for t in a[2:] if t != "studio"]
sc.display.shading.color_type = "TEXTURE"; sc.render.film_transparent = False; sc.view_settings.view_transform = "Standard"
sc.world = bpy.data.worlds.new("w"); sc.display.shading.background_type = "VIEWPORT"
S = 420; sc.render.resolution_x = S; sc.render.resolution_y = S * 2
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = "ORTHO"
views = [((0, -1, 0.05), 0.95, 2.0), ((0, 1, 0.05), 0.95, 2.0), ((0.75, -0.65, 0.1), 0.95, 2.0), ((0.35, -1, 0.1), 1.7, 0.6)]
rows = []
for t in texs:
    ni = bpy.data.images.load(t, check_existing=False)
    for n in body.data.materials[0].node_tree.nodes:
        if n.type == "TEX_IMAGE": n.image = ni
    row = []
    for d, cz, os_ in views:
        d = Vector(d).normalized(); tgt = Vector((0, 0, cz))
        cam.location = tgt + d * 4; cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
        cam.data.ortho_scale = os_
        sc.render.resolution_y = S * 2 if os_ > 1 else S * 2
        sc.render.filepath = "/tmp/_v.png"; bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load("/tmp/_v.png"); px = np.array(im.pixels[:], np.float32).reshape(im.size[1], im.size[0], 4)[..., :3]
        bpy.data.images.remove(im); row.append(px)
    rows.append(np.concatenate(row, 1))
sys.path.insert(0, bpy.path.abspath("//") or ".")
import importlib.util
spec = importlib.util.spec_from_file_location("png", __file__.rsplit("/", 1)[0] + "/png.py"); png = importlib.util.module_from_spec(spec); spec.loader.exec_module(png)
png.save(a[1] + ".png", np.concatenate(rows[::-1], 0))
