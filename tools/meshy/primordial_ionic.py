"""Gaïa's Temple primordial, Meshy 7.1 with Ionic columns (the user, 06/12: « on a surtout besoin des colonnes ioniques »,
then « remplacer celles du Meshy »). Takes the Meshy temple already in the game's form (tools/meshy/primordial_meshy.py:
4 wide, feet at 0, its water and flame) and the Ionic column of alexgol's free « Greek Temple for Blender 5.1 » (its
licence not yet checked: nothing of it goes in the game before), drawn out of the .blend on its own, then:
- Meshy's twelve columns (four a side, the corners shared) found in a band at mid-height, deleted from base to capital,
  and its lintels (the frame on them and its corner blocks), redone in clean geometry on the columns' axes, a marble
  plinth under each column over the old bases' round trace;
- the Ionic column's base and capital decimated to about COL triangles with a plain shaft, scaled to their height, slimmer as the board's, set on each one's
  axis, its volutes facing out (turned a quarter on the front and back rows), its shaft marble, its capital verdigris
  and its abacus gold as the board's.
Usage: Blender -b --factory-startup -P tools/meshy/primordial_ionic.py -- meshy-jeu.glb ionic.glb out.glb [COL]
"""
import bpy, bmesh, sys, math
import numpy as np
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
# Meshy's columns with their bases (whose round trace stayed on the stylobate), and its lintels: the frame and its
# corner blocks over the capitals, redone below in clean geometry (the user, 06/12: « reproduire les linteaux dans blender »).
LZ = 1.92
cut = [f for f in bm.faces if all(v.co.z > LZ for v in f.verts) or all(0.355 < v.co.z < Z1 and min((Vector((v.co.x, v.co.y, 0)) - c).length for c in axes) < (RCUT if v.co.z > 0.5 else 0.24) for v in f.verts)]
bmesh.ops.delete(bm, geom=cut, context='FACES')
# Meshy's loose rubble off the steps (a broken block at the front right, another at the back): small islands outside.
seen, rubble = set(), []
for f in bm.faces:
    if f in seen: continue
    isl, todo = [], [f]; seen.add(f)
    while todo:
        g = todo.pop(); isl.append(g)
        for e in g.edges:
            for h in e.link_faces:
                if h not in seen: seen.add(h); todo.append(h)
    vs_ = {v for g in isl for v in g.verts}
    lo3 = Vector((min(v.co.x for v in vs_), min(v.co.y for v in vs_), 0)); hi3 = Vector((max(v.co.x for v in vs_), max(v.co.y for v in vs_), 0))
    if max(hi3 - lo3) < 0.6 and (max(abs(lo3.y), abs(hi3.y)) > 1.72 or max(abs(lo3.x), abs(hi3.x)) > 1.92): rubble += isl
bmesh.ops.delete(bm, geom=rubble, context='FACES')
print('rubble', len(rubble), 'faces')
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
def mat(name, rgb, img=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = 0.75
    if img:
        tx = m.node_tree.nodes.new('ShaderNodeTexImage'); tx.image = img
        m.node_tree.links.new(tx.outputs['Color'], b.inputs['Base Color'])
    return m
# Veined marble, procedural (the user, 06/12: « une texture marbrée pour le linteau et les colonnes »): soft mottling
# under thin turbulent veins, tileable, 512 px; the verdigris the same stone in Meshy's green (its blocks' texels,
# sRGB 106 122 90), a little lighter in its veins.
def marble(name, base, vein, seed, N=512):
    rng = np.random.default_rng(seed)
    x = np.arange(N) / N
    def noise(f):  # smooth value noise, tileable over the square
        g = rng.random((f, f)); i0 = np.floor(x * f).astype(int); t = x * f - i0; t = t * t * (3 - 2 * t); i1 = (i0 + 1) % f
        rows = g[i0] * (1 - t)[:, None] + g[i1] * t[:, None]
        return rows[:, i0] * (1 - t)[None, :] + rows[:, i1] * t[None, :]
    turb = sum(noise(f) / k for f, k in ((4, 1), (8, 2), (16, 4), (32, 8), (64, 16)))
    Y, X = np.meshgrid(x, x, indexing='ij')
    v1 = np.sin(2 * np.pi * (2 * X + Y + 1.6 * turb)); v2 = np.sin(2 * np.pi * (X - 3 * Y + 2.4 * noise(8)))
    veins = 0.5 * np.exp(-(v1 / 0.16) ** 2) + 0.2 * np.exp(-(v2 / 0.1) ** 2)  # soft (v3, the user: it read as cracks)
    mott = noise(16) * 0.5 + noise(64) * 0.5
    col = np.array(base)[None, None] / 255 * (0.9 + 0.12 * mott[..., None]) + (np.array(vein)[None, None] / 255 - np.array(base)[None, None] / 255) * veins[..., None]
    im = bpy.data.images.new(name, N, N)
    im.pixels[:] = np.dstack([np.clip(col, 0, 1), np.ones((N, N, 1))]).ravel()
    im.pack()
    return im
UVN = me.uv_layers.active.name
def project(bm, k=1.0):  # each face's UVs from its main axis, a tile every unit
    uvl = bm.loops.layers.uv.get(UVN) or bm.loops.layers.uv.new(UVN)
    bm.normal_update()
    for f in bm.faces:
        ax = max(range(3), key=lambda i: abs(f.normal[i]))
        for l in f.loops:
            co = l.vert.co
            l[uvl].uv = ((co.y, co.z) if ax == 0 else (co.x, co.z) if ax == 1 else (co.x, co.y))[0] * k, ((co.y, co.z) if ax == 0 else (co.x, co.z) if ax == 1 else (co.x, co.y))[1] * k
c.data.materials.clear()
for l in list(c.data.uv_layers): c.data.uv_layers.remove(l)
MATS = (mat('primordial_marbre', (1, 1, 1), marble('marbre', (198, 184, 168), (140, 130, 124), 1)),
        mat('primordial_vertdegris', (1, 1, 1), marble('vertdegris', (106, 122, 90), (138, 152, 120), 2)),
        mat('primordial_or', (0.6, 0.4, 0.12)))
for m in MATS:
    c.data.materials.append(m)
H = hi * s - lo * s
for p in c.data.polygons:
    z = p.center.z / H
    p.material_index = 2 if z > 0.975 else 1 if z > 0.89 else 0
bm = bmesh.new(); bm.from_mesh(c.data); project(bm); bm.to_mesh(c.data); bm.free()
# Volutes facing out: the column's wide side (its volutes' face) along Y; on the front and back rows it turns to X.
wide_y = (max(v.co.y for v in c.data.vertices) - min(v.co.y for v in c.data.vertices)) > (max(v.co.x for v in c.data.vertices) - min(v.co.x for v in c.data.vertices))
xmax = max(abs(a.x) for a in axes)
PZ = 0.43  # the columns' foot, on their plinths over the new paving
for a in axes:
    k = c.copy(); k.data = c.data.copy(); bpy.context.scene.collection.objects.link(k)
    side = abs(abs(a.x) - xmax) < 0.15  # on a left or right row
    turn = (not side) == wide_y
    k.matrix_world = Matrix.Translation((a.x, a.y, PZ)) @ Matrix.Rotation(math.pi / 2 if turn else 0, 4, 'Z')
bpy.data.objects.remove(c)

# The lintels as Meshy's (v2, the user, 06/12: smaller, its corner blocks most; Meshy's green; its cornice): a square
# frame on the columns' axes of two stacked blocks, the upper jutting out a little, a gold fillet between them on the
# outer faces, a verdigris block banded in gold on each corner; a marble plinth under each column; a new paving of
# marble slabs over the walkway round the earth (Meshy's was cracked at the front right, round the old bases).
L = sum(a.x for a in axes if a.x < -1.3) / 4; R = sum(a.x for a in axes if a.x > 1.3) / 4
F = sum(a.y for a in axes if a.y < -1.2) / 4; B = sum(a.y for a in axes if a.y > 1.2) / 4
BW, BZ0, CK, BL = 0.24, PZ + H - 0.01, 0.025, 0.3
BZ1, BZ2 = BZ0 + 0.1, BZ0 + 0.16
lm = bpy.data.meshes.new('linteaux'); bm = bmesh.new()
def box(x0, y0, z0, x1, y1, z1, k):
    r = bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)) @ Matrix.Diagonal((x1 - x0, y1 - y0, z1 - z0, 1)))
    for f in {f for v in r['verts'] for f in v.link_faces}: f.material_index = k
h, e = BW / 2, BL / 2  # the beams stop on the corner blocks' faces, their cornice narrower than the blocks (v3)
assert BW + 2 * CK < BL
for (x0, y0, x1, y1) in ((L + e, F - h, R - e, F + h), (L + e, B - h, R - e, B + h), (L - h, F + e, L + h, B - e), (R - h, F + e, R + h, B - e)):
    wx, wy = CK * (x1 - x0 < 1), CK * (y1 - y0 < 1)
    box(x0, y0, BZ0, x1, y1, BZ1, 0)                                      # the lower block
    box(x0 - wx, y0 - wy, BZ1, x1 + wx, y1 + wy, BZ2, 0)                  # the upper, jutting out
for (x0, y0, x1, y1) in ((L + e, F - h - 0.006, R - e, F - h), (L + e, B + h, R - e, B + h + 0.006), (L - h - 0.006, F + e, L - h, B - e), (R + h, F + e, R + h + 0.006, B - e)):
    box(x0, y0, BZ1 - 0.018, x1, y1, BZ1 - 0.006, 2)                      # the gold fillet
for x in (L, R):
    for y in (F, B):
        box(x - BL / 2, y - BL / 2, BZ0 - 0.03, x + BL / 2, y + BL / 2, BZ2 + 0.06, 1)   # the corner block
        box(x - BL / 2 - 0.007, y - BL / 2 - 0.007, BZ0 - 0.03, x + BL / 2 + 0.007, y + BL / 2 + 0.007, BZ0 - 0.01, 2)  # its gold band
for a in axes:
    box(a.x - 0.22, a.y - 0.22, 0.345, a.x + 0.22, a.y + 0.22, PZ, 0)     # the plinth
# The paving: four slabs of marble over the walkway (0.40 up), from the earth's edge to the top step's.
OX, OY0, OY1, IX, IY0, IY1, PT = 1.78, -1.58, 1.50, 1.40, -1.155, 1.13, 0.41
for (x0, y0, x1, y1) in ((-OX, OY0, OX, IY0), (-OX, IY1, OX, OY1), (-OX, IY0, -IX, IY1), (IX, IY0, OX, IY1)):
    box(x0, y0, PT - 0.04, x1, y1, PT, 0)
project(bm)
bm.to_mesh(lm); bm.free()
for m in MATS: lm.materials.append(m)
lo_ = bpy.data.objects.new('linteaux', lm); bpy.context.scene.collection.objects.link(lo_)
print('lintels on', round(L, 3), round(R, 3), round(F, 3), round(B, 3), 'from', round(BZ0, 3), 'to', BZ1)
bpy.ops.object.select_all(action='DESELECT')
for o in bpy.context.scene.objects:
    if o.type == 'MESH': o.select_set(True)
bpy.context.view_layer.objects.active = t
bpy.ops.object.join()
print('faces', len(t.data.polygons), 'column height', round(H, 3))
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=85)
