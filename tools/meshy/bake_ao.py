"""Ambient occlusion of a model baked into its own UV atlas (Cycles), from the geometry alone: the clean shading of a
repainted cloth (tools/meshy/serf_beige.py), where the Meshy texture's luminance carried stains (the user, 29/11).

The mesh comes from uvbones.mjs's JSON (bind pose positions, UVs, triangles: no glTF import, so no meshopt decoder
needed). White where open, darker in folds and under the hood; the gutters filled by the bake's margin.

Usage: blender -b --factory-startup -P tools/meshy/bake_ao.py -- UV.json SIZE OUT.png [SAMPLES]
"""
import json
import sys

import bpy

args = sys.argv[sys.argv.index('--') + 1:]
src, size, out = args[0], int(args[1]), args[2]
samples = int(args[3]) if len(args) > 3 else 128

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = samples
scene.render.bake.margin = max(4, size // 64)

for n, part in enumerate(json.load(open(src))):
    # glTF is Y-up, Blender Z-up: (x, y, z) -> (x, -z, y), which keeps the winding.
    verts = [(p[0], -p[2], p[1]) for p in part['pos']]
    idx = part['idx']
    faces = [tuple(idx[i:i + 3]) for i in range(0, len(idx), 3)]
    mesh = bpy.data.meshes.new(f'part{n}')
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    uv = mesh.uv_layers.new(name='uv')
    for loop in mesh.loops:
        u, v = part['uv'][loop.vertex_index]
        uv.data[loop.index].uv = (u, 1 - v)  # glTF's v runs down
    obj = bpy.data.objects.new(f'part{n}', mesh)
    scene.collection.objects.link(obj)
    img = bpy.data.images.get('ao') or bpy.data.images.new('ao', size, size, alpha=False, float_buffer=True)
    mat = bpy.data.materials.new(f'm{n}')
    mat.use_nodes = True
    node = mat.node_tree.nodes.new('ShaderNodeTexImage')
    node.image = img
    mat.node_tree.nodes.active = node
    mesh.materials.append(mat)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

bpy.ops.object.bake(type='AO')
img = bpy.data.images['ao']
img.filepath_raw = out
img.file_format = 'PNG'
img.save()
print('baked', out)
