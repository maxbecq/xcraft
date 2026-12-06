"""Gaïa's Temple primordial, Meshy 7.1 with Ionic columns (the user, 06/12: « on a surtout besoin des colonnes ioniques »,
then « remplacer celles du Meshy »). Takes the Meshy temple already in the game's form (tools/meshy/primordial_meshy.py:
4 wide, feet at 0, its water and flame) and the Ionic column of alexgol's free « Greek Temple for Blender 5.1 » (its
licence not yet checked: nothing of it goes in the game before), drawn out of the .blend on its own, then:
- Meshy's twelve columns (four a side, the corners shared) found in a band at mid-height, deleted from base to capital;
- the Ionic column's base and capital decimated to about COL triangles with a plain shaft, scaled to their height, slimmer as the board's, set on each one's
  axis, its volutes facing out (turned a quarter on the front and back rows), its shaft marble, its capital verdigris
  and its abacus gold as the board's.
Usage: Blender -b --factory-startup -P tools/meshy/primordial_ionic.py -- meshy-jeu.glb ionic.glb out.glb [COL]
"""
import bpy, bmesh, sys, math
from mathutils import Matrix, Vector
args = sys.argv[sys.argv.index('--') + 1:]
src, colf, dst = args[:3]
COL = int(args[3]) if len(args) > 3 else 1000
Z0, Z1, RCUT = 0.42, 1.99, 0.3  # the columns' foot (on the stylobate, 0.35) to the architrave's underside (2.0)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
t = next(x for x in bpy.context.scene.objects if x.type == 'MESH')
me = t.data
# The columns: groups of vertices at mid-height, round (a hanging banner is flat, a stray vertex alone).
cells = {}
for v in me.vertices:
    if 1.0 < v.co.z < 1.4: cells.setdefault((round(v.co.x / 0.1), round(v.co.y / 0.1)), []).append(v.co.copy())
groups = []
for k, pts in sorted(cells.items(), key=lambda kv: -len(kv[1])):
    g = next((g for g in groups if abs(g[0][0] - k[0]) <= 2 and abs(g[0][1] - k[1]) <= 2), None)
    if g: g[1].extend(pts)
    else: groups.append([k, list(pts)])
axes = []
for _, p in groups:
    c = Vector((sum(v.x for v in p) / len(p), sum(v.y for v in p) / len(p), 0))
    ext = [max(v.x for v in p) - min(v.x for v in p), max(v.y for v in p) - min(v.y for v in p)]
    if len(p) >= 12 and min(ext) > 0.15 and max(ext) < 0.45: axes.append(c)
print('columns', len(axes), [(round(c.x, 2), round(c.y, 2)) for c in axes])
assert len(axes) == 12, 'expected the twelve columns of the péristyle'

bm = bmesh.new(); bm.from_mesh(me)
cut = [f for f in bm.faces if all(Z0 < v.co.z < Z1 and min((Vector((v.co.x, v.co.y, 0)) - c).length for c in axes) < RCUT for v in f.verts)]
bmesh.ops.delete(bm, geom=cut, context='FACES')
bm.to_mesh(me); bm.free()
print('cut', len(cut), 'faces')

# The Ionic column, decimated once, its parts' materials by height.
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=colf)
c = next(o for o in bpy.data.objects if o not in before and o.type == 'MESH')
bpy.context.view_layer.objects.active = c
bpy.ops.object.select_all(action='DESELECT'); c.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
cx = (max(v.co.x for v in c.data.vertices) + min(v.co.x for v in c.data.vertices)) / 2
cy = (max(v.co.y for v in c.data.vertices) + min(v.co.y for v in c.data.vertices)) / 2
for v in c.data.vertices: v.co.x -= cx; v.co.y -= cy
# Its fluted shaft cannot be decimated (the flutes collapse into thin fins, seen through): a plain tapered shaft of
# SEG sides instead, the source's base and capital kept and decimated to the rest of COL.
cz = [v.co.z for v in c.data.vertices]; lo, hi = min(cz), max(cz)
SB, ST, SEG = lo + 0.1 * (hi - lo), lo + 0.88 * (hi - lo), 20
def radius(z0, z1):  # the shaft's flutes run its length: their ends' vertices only
    return max(math.hypot(v.co.x, v.co.y) for v in c.data.vertices if z0 < v.co.z < z1)
mid = (SB + ST) / 2
rb, rt = radius(SB, mid), radius(mid, ST)
bm = bmesh.new(); bm.from_mesh(c.data)
bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(SB < v.co.z < ST for v in f.verts)], context='FACES')
bm.to_mesh(c.data); bm.free()
n = sum(len(p.vertices) - 2 for p in c.data.polygons)
d = c.modifiers.new('moins', 'DECIMATE'); d.ratio = min(1.0, (COL - 2 * SEG) / n)
bpy.ops.object.modifier_apply(modifier='moins')
bm = bmesh.new(); bm.from_mesh(c.data)
ring = lambda z, r: [bm.verts.new((r * math.cos(2 * math.pi * i / SEG), r * math.sin(2 * math.pi * i / SEG), z)) for i in range(SEG)]
a0, a1 = ring(SB - 0.01 * (hi - lo), rb), ring(ST + 0.01 * (hi - lo), rt)
for i in range(SEG): bm.faces.new((a0[i], a0[(i + 1) % SEG], a1[(i + 1) % SEG], a1[i]))
bm.to_mesh(c.data); bm.free()
print('shaft radius', round(rb, 3), 'to', round(rt, 3), 'column triangles', sum(len(p.vertices) - 2 for p in c.data.polygons))
s = (Z1 - Z0 + 0.03) / (hi - lo)
for v in c.data.vertices: v.co = Vector((v.co.x * s, v.co.y * s, (v.co.z - lo) * s))
def mat(name, rgb):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = 0.75
    return m
c.data.materials.clear()
for m in (mat('primordial_marbre', (0.80, 0.74, 0.65)), mat('primordial_vertdegris', (0.22, 0.36, 0.29)), mat('primordial_or', (0.75, 0.55, 0.2))):
    c.data.materials.append(m)
H = hi * s - lo * s
for p in c.data.polygons:
    z = p.center.z / H
    p.material_index = 2 if z > 0.975 else 1 if z > 0.89 else 0
# Volutes facing out: the column's wide side (its volutes' face) along Y; on the front and back rows it turns to X.
wide_y = (max(v.co.y for v in c.data.vertices) - min(v.co.y for v in c.data.vertices)) > (max(v.co.x for v in c.data.vertices) - min(v.co.x for v in c.data.vertices))
xmax = max(abs(a.x) for a in axes)
for a in axes:
    k = c.copy(); k.data = c.data.copy(); bpy.context.scene.collection.objects.link(k)
    side = abs(abs(a.x) - xmax) < 0.15  # on a left or right row
    turn = (not side) == wide_y
    k.matrix_world = Matrix.Translation((a.x, a.y, Z0 - 0.02)) @ Matrix.Rotation(math.pi / 2 if turn else 0, 4, 'Z')
bpy.data.objects.remove(c)
bpy.ops.object.select_all(action='DESELECT')
for o in bpy.context.scene.objects:
    if o.type == 'MESH': o.select_set(True)
bpy.context.view_layer.objects.active = t
bpy.ops.object.join()
print('faces', len(t.data.polygons), 'column height', round(H, 3))
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=85)
