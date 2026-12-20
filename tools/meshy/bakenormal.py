# Bakes the relief of a full model onto its decimated copy (tools/meshy/decimate.mjs), as a tangent-space normal map in
# the copy's own UVs: the cut keeps its UVs, so the colour texture still fits and only the lost relief is baked.
# Usage: blender -b -P tools/meshy/bakenormal.py -- full.glb low.glb out.png 1024
# (both glbs without meshopt compression: tools/meshy/plainglb.mjs)
import bpy, sys
from mathutils import Vector

full, low, out, size = sys.argv[sys.argv.index('--') + 1:][:4]
size = int(size)
bpy.ops.wm.read_factory_settings(use_empty=True)


def load(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    meshes = [o for o in bpy.data.objects if o not in before and o.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    return bpy.context.view_layer.objects.active


hi = load(full)
lo = load(low)
corners = [lo.matrix_world @ Vector(c) for c in lo.bound_box]
dim = max(max(c[a] for c in corners) - min(c[a] for c in corners) for a in range(3))

img = bpy.data.images.new('baked_normal', size, size, alpha=False, float_buffer=False)
img.colorspace_settings.name = 'Non-Color'
for slot in lo.material_slots:
    nodes = slot.material.node_tree.nodes
    node = nodes.new('ShaderNodeTexImage')
    node.image = img
    nodes.active = node

scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 1
bpy.ops.object.select_all(action='DESELECT')
hi.select_set(True)
lo.select_set(True)
bpy.context.view_layer.objects.active = lo
bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT', use_selected_to_active=True,
                    cage_extrusion=0.01 * dim, max_ray_distance=0.04 * dim, margin=8)
img.filepath_raw = out
img.file_format = 'PNG'
img.save()
print('baked', out)
