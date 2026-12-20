# Front (-Z looking at +Z... the model's +Z face) and side orthographic renders of a glb, with a grid in the glTF model's
# own frame (x right, y up, z forward), to place regions by eye (tools/meshy/protect.json: hands and faces kept whole).
# Usage: blender -b -P tools/meshy/orthogrid.py -- model.glb out_prefix
import bpy, sys
from mathutils import Vector

src, out = sys.argv[sys.argv.index('--') + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
# Framed on the largest mesh alone (the body), props parked far off left out.
main = max(meshes, key=lambda o: len(o.data.vertices))
pts = [main.matrix_world @ Vector(c) for c in main.bound_box]
# Blender is Z up: glTF (x, y, z) = Blender (x, z, -y)
lo = Vector([min(p[a] for p in pts) for a in range(3)])
hi = Vector([max(p[a] for p in pts) for a in range(3)])
mid = (lo + hi) / 2
size = max(hi - lo) * 1.1

scene = bpy.context.scene
scene.render.engine = 'BLENDER_WORKBENCH'
scene.display.shading.light = 'FLAT'
scene.display.shading.color_type = 'TEXTURE'
scene.render.resolution_x = scene.render.resolution_y = 1024
scene.render.film_transparent = False
world = bpy.data.worlds.new('w')
scene.world = world
cam_data = bpy.data.cameras.new('cam')
cam_data.type = 'ORTHO'
cam_data.ortho_scale = size
cam = bpy.data.objects.new('cam', cam_data)
scene.collection.objects.link(cam)
scene.camera = cam
for name, loc, rot in [('front', (mid.x, mid.y - size * 3, mid.z), (1.5708, 0, 0)), ('side', (mid.x + size * 3, mid.y, mid.z), (1.5708, 0, 1.5708))]:
    cam.location = loc
    cam.rotation_euler = rot
    scene.render.filepath = f'{out}-{name}.png'
    bpy.ops.render.render(write_still=True)
# glTF frame of the image: centre and scale
with open(f'{out}-frame.txt', 'w') as f:
    f.write(f'{mid.x} {mid.z} {-mid.y} {size}\n')
print('done', out)
