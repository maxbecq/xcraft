"""Put a retextured model's base colour (Meshy retexture, original UVs kept) into our cleaned model, whose material
stays 'meshy' (the aura and godToon find it by that name); then teamred.py and aobake.py as before.
blender -b -P tools/meshy/swaptex.py -- ours.glb retextured.glb out.glb"""
import bpy, sys
import numpy as np

ours, theirs, dst = sys.argv[sys.argv.index('--') + 1:][:3]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=theirs)
new = next(n for m in bpy.data.materials if m.node_tree for n in m.node_tree.nodes
           if n.type == 'TEX_IMAGE' and n.outputs['Color'].links and n.outputs['Color'].links[0].to_socket.name == 'Base Color').image
W, H = new.size
px = np.array(new.pixels[:], np.float32)
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
bpy.ops.import_scene.gltf(filepath=ours)
mat = bpy.data.materials['meshy']
tex = next(n for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE')
img = bpy.data.images.new('apollon-retexture', W, H)
img.pixels.foreach_set(px); img.pack()
tex.image = img
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=90)
print('DONE', W, H)
