"""The Artefacterie rock cooked for the game: the detailed scene artefacterie_rocher.py leaves open, its colour alone (light
painted in) baked on the plain shapes it saved in artefacterie-rocher.blend, one texture `meshy`, embers and stand-in
flames apart as glows.

  blender -b --factory-startup -P artefacterie_rocher.py -P artefacterie_cuisson.py -- <out dir> '' 16 256 2.9 <sheets> <out.glb> [gain] [texture px]

Then artefacterie_alleger.mjs takes the stand-in flames off and cuts it for the game.
"""
import os
import shutil
import sys

import bpy
import numpy as np

args = sys.argv[sys.argv.index('--') + 1:]
OUT, GLB = os.path.abspath(args[0]), os.path.abspath(args[6])
GAIN, PX = float(args[7]) if len(args) > 7 else 1.0, int(args[8]) if len(args) > 8 else 2048
sc = bpy.context.scene
sc['gain'] = [GAIN] * 3
fine = {o.name: o for o in sc.collection.objects if o.type == 'MESH'}
flames = [o for o in bpy.data.collections['repere_feu'].objects if o.type == 'MESH']
for m in bpy.data.materials:  # colour alone, as light
    b = m.node_tree and next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if b and not m.name.endswith('_lueur') and m.name != 'flamme':
        t, src = m.node_tree, b.inputs['Base Color']
        e = t.nodes.new('ShaderNodeEmission')
        if src.links:
            t.links.new(src.links[0].from_socket, e.inputs[0])
        else:
            e.inputs[0].default_value = src.default_value
        t.links.new(e.outputs[0], next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL').inputs[0])

shutil.copy(f'{OUT}/artefacterie-rocher.blend', f'{OUT}/simple.blend')  # Blender will not load from the file it has open
with bpy.data.libraries.load(f'{OUT}/simple.blend') as (src, dst):
    names = [n for n in src.objects if n in fine]
    dst.objects = list(names)
plain = bpy.data.collections.new('simple')
sc.collection.children.link(plain)
img = bpy.data.images.new('cuisson', PX, PX, float_buffer=True)
mat = bpy.data.materials.new('meshy')
mat.use_nodes = True
tex = mat.node_tree.nodes.new('ShaderNodeTexImage')
tex.image = img
mat.node_tree.nodes.active = tex
pairs = []
for name, o in zip(names, dst.objects):
    f = fine[name]
    if name.startswith(('braises', 'frise', 'fissure', 'fond')):
        bpy.data.objects.remove(o)
        continue
    plain.objects.link(o)
    at = f.matrix_world.copy()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    o.modifiers.clear()
    o.data, o.parent = me, None
    o.matrix_world = at
    me.materials.clear()
    me.materials.append(mat)
    me.polygons.foreach_set('use_smooth', np.zeros(len(me.polygons), bool))
    pairs.append((o, f))
bpy.ops.object.select_all(action='DESELECT')
for o, _ in pairs:
    o.select_set(True)
bpy.context.view_layer.objects.active = pairs[0][0]
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=1.0, island_margin=.0015)
bpy.ops.object.mode_set(mode='OBJECT')
sc.cycles.samples = 8
frieze = next(o for n, o in fine.items() if n.startswith('frise'))
for o in bpy.data.objects:
    o.hide_render = True  # one colour alone is read: the rest of the scene would be loaded for nothing at each bake
for i, (o, f) in enumerate(pairs):
    bpy.ops.object.select_all(action='DESELECT')
    f.hide_render = o.hide_render = False
    f.select_set(True)
    if o.name.startswith('bande'):
        frieze.select_set(True)
        frieze.hide_render = False
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.bake(type='EMIT', use_selected_to_active=True, cage_extrusion=.035, max_ray_distance=.10, margin=0, use_clear=i == 0)
    f.hide_render = o.hide_render = True
a = np.empty(PX * PX * 4, np.float32)
img.pixels.foreach_get(a)
a = a.reshape(PX, PX, 4)
for _ in range(10):  # a margin round every island
    empty = a[..., 3] < .5
    tot = np.zeros_like(a)
    for ax, d in ((0, 1), (0, -1), (1, 1), (1, -1)):
        r = np.roll(a, d, ax)
        tot += r * (r[..., 3:] >= .5)
    ok = empty & (tot[..., 3] >= .5)
    a[ok] = tot[ok] / tot[ok][:, 3:]
print('CUISSON plus clair que 1 :', round(float((a[..., :3].max(-1) > 1).mean()) * 100, 2), '%')
rgb = np.clip(a[..., :3], 0, 1)
a[..., :3] = np.where(rgb <= .0031308, rgb * 12.92, 1.055 * rgb ** (1 / 2.4) - .055)
a[..., 3] = 1
done = bpy.data.images.new('artefacterie', PX, PX)
done.pixels.foreach_set(a.ravel())
done.filepath_raw, done.file_format = GLB.replace('.glb', '.png'), 'PNG'
done.save()
tex.image = done
b = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
mat.node_tree.links.new(tex.outputs[0], b.inputs['Base Color'])
b.inputs['Roughness'].default_value = .9


def glow(name, colour, power):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value, b.inputs['Emission Color'].default_value = (0, 0, 0, 1), (*colour, 1)
    b.inputs['Emission Strength'].default_value = power
    return m


def joined(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    at = o.matrix_world.copy()
    o.parent = None
    o.data.transform(at)
    o.matrix_world.identity()
    o.name = name
    return o


coal = [o for n, o in fine.items() if n.startswith('braises')]
for o, m in [(o, glow('artefacterie_braises_lueur', (1, .28, .04), .9)) for o in coal]:
    o.data.materials.clear()
    o.data.materials.append(m)
burn = glow('artefacterie_flammes_lueur', (1, .42, .07), 1.1)
for o in flames:
    o.data.materials.clear()
    o.data.materials.append(burn)
ram = [o for o, _ in pairs if o.name.startswith('pilon')]  # apart: the game moves it
out = [joined([o for o, _ in pairs if o not in ram], 'artefacterie'), joined(ram, 'pilon'), joined(coal, 'braises'), joined(flames, 'flammes')]
bpy.ops.object.select_all(action='DESELECT')
for o in out:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=GLB, use_selection=True, export_image_format='WEBP', export_attributes=False)
print('GLB', os.path.getsize(GLB), 'triangles', sum(len(p.vertices) - 2 for o in out for p in o.data.polygons))
