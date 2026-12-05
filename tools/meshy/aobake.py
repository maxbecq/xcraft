"""Bake a model's ambient occlusion into its Meshy texture (creases, folds, under the arms), the gods' cel shading
(models.ts godToon) keeping the engine's light: track B of the RTS study (the user, 05/12).
blender -b -P tools/meshy/aobake.py -- in.glb out.glb [strength=0.55] [distance=0.25]"""
import bpy, sys
import numpy as np

args = sys.argv[sys.argv.index('--') + 1:]
src, dst = args[:2]
strength = float(args[2]) if len(args) > 2 else 0.55
distance = float(args[3]) if len(args) > 3 else 0.25
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.samples = 64; sc.cycles.device = 'CPU'
sc.world = bpy.data.worlds.new('w'); sc.world.light_settings.distance = distance
body = next(o for o in sc.objects if o.type == 'MESH' and any(s.material and s.material.name == 'meshy' for s in o.material_slots))
mat = next(s.material for s in body.material_slots if s.material.name == 'meshy')
tex = next(n for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE').image
W, H = tex.size
R = min(W, 2048)
ao = bpy.data.images.new('ao', R, R, float_buffer=True)
bn = mat.node_tree.nodes.new('ShaderNodeTexImage'); bn.image = ao; mat.node_tree.nodes.active = bn
for o in sc.objects: o.select_set(o == body)
bpy.context.view_layer.objects.active = body
sc.render.bake.margin = 16
bpy.ops.object.bake(type='AO')
mat.node_tree.nodes.remove(bn)
a = np.array(ao.pixels[:], np.float32).reshape(R, R, 4)[..., 0]
a = np.kron(a, np.ones((H // R, W // R), np.float32))
img = np.array(tex.pixels[:], np.float32).reshape(H, W, 4)
img[..., :3] *= (1 - strength + strength * a)[..., None]
tex.pixels.foreach_set(img.ravel()); tex.pack()
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=90)
print('DONE', W, H, float(np.percentile(a, 5)), float(np.median(a)))
