"""The Drake: "Dragon flying" by NORBERTO-3D, CC-BY 4.0 (sketchfab.com/3d-models/78f809b98bbe426e94d4024dc894b206),
made ready for the game (the user's choice of 04/12).

  blender -b --factory-startup -P tools/meshy/drakeprep.py -- SRC.glb public/models/drake-meshy.glb
  then: SIZE=1024 bash tools/meshy/compress.sh public/models/drake-meshy.glb

A shape-key flight loop; its rider, his weapons and shields are dropped. Its skin made a warmer, brighter red with
ember lights on its highlights (no glow). Its saddle and a band down its back in the player's colour (material 'team'),
the band edged in gold so it reads on a red player's Drake too. The body keeps the name 'meshy' (the game's team rim).
Wingspan of the former Drake (2.1), facing -Y, the body's middle over the origin.
"""
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

src, out = sys.argv[sys.argv.index('--') + 1:][:2]
SPAN = 2.1
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene
for o in list(sc.objects):
    if o.type == 'MESH' and o.name not in ('yh_rd_long001', 'yh_rd_long001_zuo'):
        bpy.data.objects.remove(o, do_unlink=True)
body, saddle = sc.objects['yh_rd_long001'], sc.objects['yh_rd_long001_zuo']
bpy.data.actions['Object_0'].name = 'fly'
skin = body.data.materials[0]
skin.name = 'meshy'
sc.frame_start, sc.frame_end = 0, 40
sc.frame_set(0)


def bounds():
    dg = bpy.context.evaluated_depsgraph_get()
    pts = []
    for o in sc.objects:
        if o.type == 'MESH':
            e = o.evaluated_get(dg)
            m = e.to_mesh()
            pts += [e.matrix_world @ v.co for v in m.vertices]
            e.to_mesh_clear()
    return Vector([min(p[i] for p in pts) for i in range(3)]), Vector([max(p[i] for p in pts) for i in range(3)])


# One holder over everything, scaled so the dragon has the former Drake's wingspan, centred, on the ground.
holder = bpy.data.objects.new('drake', None)
sc.collection.objects.link(holder)
for o in list(sc.objects):
    if o is not holder and o.parent is None:
        o.parent = holder
lo, hi = bounds()
size = hi - lo
holder.matrix_world = Matrix.Scale(SPAN / max(size.x, size.y), 4)
lo, hi = bounds()
c = (lo + hi) / 2
holder.location -= Vector((c.x, c.y, lo.z))
bpy.context.view_layer.update()

# The skin: a warmer, brighter red, its highlights turned to embers.
img = next(n.image for n in skin.node_tree.nodes if n.type == 'TEX_IMAGE')
px = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)
rgb = px[:, :3]
mx, mn = rgb.max(1), rgb.min(1)
lum = rgb @ np.array([0.3, 0.55, 0.15], dtype=np.float32)
warm = np.stack([mx * 1.35, mx * 0.2 + mn * 0.1, mn * 0.15], 1)  # each texel's own light, in a deep vivid red
ember = np.clip((lum - 0.3) / 0.25, 0, 1)[:, None]  # the light scales: embers, orange
warm = warm * (1 - ember) + np.stack([mx * 1.6, mx * 0.75, mx * 0.18], 1) * ember
px[:, :3] = np.clip(rgb * 0.15 + warm * 0.85, 0, 1)
img.pixels[:] = px.ravel()
img.pack()


def plain(name, rgb_):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*rgb_, 1)
    m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.5
    return m


team, gold = plain('team', (0.2, 0.3, 0.8)), plain('trim', (0.66, 0.36, 0.04))
# The saddle, whole, in the player's colour.
saddle.data.materials.clear()
saddle.data.materials.append(team)
for p in saddle.data.polygons:
    p.material_index = 0
# A band down the back, from behind the saddle to the root of the tail: the faces turned up, gold at its edges.
body.data.materials.append(team)
body.data.materials.append(gold)
M = body.matrix_world
N = M.to_3x3().inverted().transposed()
for p in body.data.polygons:
    q = M @ p.center
    up = (N @ p.normal).normalized().z
    if -0.34 < q.y < 0.06 and up > 0.35 and q.z > 0.25:
        if abs(q.x) < 0.032:
            p.material_index = 1
        elif abs(q.x) < 0.06:
            p.material_index = 2
lo, hi = bounds()
print('BOUNDS', [round(x, 3) for x in lo], [round(x, 3) for x in hi], 'band', sum(p.material_index == 1 for p in body.data.polygons))
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=True, export_morph=True, export_morph_animation=True,
                          export_animation_mode='ACTIONS', export_force_sampling=True, export_image_format='WEBP')
