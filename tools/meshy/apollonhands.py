"""Apollon v4's hands (the user, 05/12): the strands left under his empty fist by the bowstring's removal go, and the
fingers of his bow hand close round the stave, so he holds it at rest.
blender -b -P tools/meshy/apollonhands.py -- in.glb out.glb [knuckle=1.47] [radius=0.055]"""
import bpy, sys, bmesh
import numpy as np

args = sys.argv[sys.argv.index('--') + 1:]
src, dst = args[:2]
KNUCKLE = float(args[2]) if len(args) > 2 else 1.47
RADIUS = float(args[3]) if len(args) > 3 else 0.055
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = bpy.data.objects['apollon']
bow = np.array([v.co[:] for v in bpy.data.objects['arc'].data.vertices])
bm = bmesh.new(); bm.from_mesh(o.data)
nv0 = len(bm.verts)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)  # the import splits vertices at UV seams: one surface again
print('welded', nv0 - len(bm.verts))
# the empty fist (his right, held forward): the strands the bowstring's removal left under it and the shards on its
# knuckles are spikes, a vertex far out of its neighbours' mean: pulled back onto it, a few passes (no hole opened)
from mathutils import Vector
spikes = 0
for _ in range(8):
    for v in bm.verts:
        if not (v.co.x < -0.58 and v.co.y < -0.15 and 1.4 < v.co.z < 2.05) or not v.link_edges: continue
        nb = [e.other_vert(v).co for e in v.link_edges]
        mean = sum(nb, Vector()) / len(nb)
        reach = sum((c - mean).length for c in nb) / len(nb)
        if (v.co - mean).length > 1.5 * reach + 0.004:
            v.co = mean; spikes += 1
print('spikes', spikes)
# the bow hand: the stave's axis at the grip, from the bow's own vertices
near = bow[np.abs(bow[:, 2] - 1.45) < 0.12]
ax, ay = near[:, 0].mean(), near[:, 1].mean()
moved = 0
for v in bm.verts:
    x, y, z = v.co
    if not (x > 0.56 and 1.2 < z < KNUCKLE and y < 0.36): continue
    w = min(max((KNUCKLE - z) / 0.12, 0.0), 1.0)
    w = w * w * (3 - 2 * w)
    dx, dy = x - ax, y - ay
    r = (dx * dx + dy * dy) ** 0.5 or 1e-6
    if r > 0.1: continue  # the cape behind the hand
    r2 = r + (RADIUS - r) * w
    v.co.x, v.co.y = ax + dx / r * r2, ay + dy / r * r2
    v.co.z = z + (KNUCKLE - 0.06 - z) * 0.55 * w  # curled fingers end higher than straight ones
    moved += 1
print('stave', round(ax, 3), round(ay, 3), 'finger vertices', moved)
bm.to_mesh(o.data); bm.free()
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=90)
print('DONE')
