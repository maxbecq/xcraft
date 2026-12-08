# blender -b -P ortho.py -- clips.glb outdir: the body at rest, front and back, orthographic 1024x1536, studio light,
# its paint, plain light grey; and its silhouette masks. Camera: centre z CZ, height SCALE (proj.py uses the same).
import bpy, sys
from mathutils import Vector
CZ, SCALE = 0.95, 2.0
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a[0])
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE"); arm.data.pose_position = "REST"
for o in list(bpy.data.objects):
    if o.type == "MESH" and o.name != "char1": bpy.data.objects.remove(o)
sc = bpy.context.scene
sc.render.engine = "BLENDER_WORKBENCH"; sc.view_settings.view_transform = "Standard"
sh = sc.display.shading; sh.light = "STUDIO"; sh.color_type = "TEXTURE"; sh.show_specular_highlight = False
sh.background_type = "VIEWPORT"; sh.background_color = (0.82, 0.82, 0.83)
sc.render.resolution_x, sc.render.resolution_y = 1024, 1536
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = "ORTHO"; cam.data.ortho_scale = SCALE * 1536 / 1536  # the larger side: height
for tag, d in (("front", (0, -1, 0)), ("back", (0, 1, 0))):
    d = Vector(d); cam.location = Vector((0, 0, CZ)) + d * 5; cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    sh.light = "STUDIO"; sh.color_type = "TEXTURE"
    sc.render.filepath = f"{a[1]}/{tag}.png"; bpy.ops.render.render(write_still=True)
    sh.light = "FLAT"; sh.color_type = "SINGLE"; sh.single_color = (1, 1, 1); sh.background_color = (0, 0, 0)
    sc.render.filepath = f"{a[1]}/{tag}-mask.png"; bpy.ops.render.render(write_still=True)
    sh.background_color = (0.82, 0.82, 0.83)
