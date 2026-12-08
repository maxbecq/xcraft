"""Gaïa's Temple primordial, piste A3 « Péristyle » (the user, 05/12): Rodin Gen-2 (fal, 150K triangles) from the v3b board's
3/4, face and side views (xcraft-revues/dieux/batiments/temple-primordial), its glb kept there as rodin/A3-rodin-v2-1.glb.
Corrected to the board, then put in the game's form:
- Rodin left a rectangular hole through its floor slab (left of the altar): a block of the floor's earth fills it;
- the board stands on a three-step stylobate, Rodin made one thin slab: two wider steps added under it (copies of its
  rim), and at each corner one verdigris pillar banded in gold instead of a block per step, as on the board;
- its inner floor, patched with marble, all earth;
- its altar is a round basin whose top (Rodin's cyan disc) the game covers with magic water (primordial_eau), a flame of
  light over it (primordial_flamme) only when tried (unitfx.ts primordialFx);
- decimated to about TRIS triangles, FOOTPRINT wide on X, centred, feet at 0, the textured material named meshy.
Usage: Blender -b --factory-startup -P tools/meshy/primordial.py -- rodin.glb out.glb TRIS FOOTPRINT
"""
import bpy, bmesh, sys, math
from mathutils import Vector
from mathutils.bvhtree import BVHTree
src, dst, TRIS, FOOT = sys.argv[-4], sys.argv[-3], int(sys.argv[-2]), float(sys.argv[-1])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = next(x for x in bpy.context.scene.objects if x.type == 'MESH')
bpy.context.view_layer.objects.active = o; o.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)  # Blender frame: Z up, the banner's front at -Y
m = o.data
img = next(n.image for n in m.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE' and n.outputs[0].links[0].to_socket.name == 'Base Color')
W, H = img.size; px = img.pixels[:]

# Rodin's levels (measured): its slab from -0.56 to the floor at -0.418, the slab's outer edge at about 0.89.
FLOOR, BOTTOM = -0.418, -0.56

def window(test, n=32):
    """An n px square of the texture whose pixels all pass test (rgb -> bool), as a UV box, or None."""
    for j in range(0, H - n, 16):
        for i in range(0, W - n, 16):
            ok = True
            for dj in range(0, n, 4):
                for di in range(0, n, 4):
                    k = ((j + dj) * W + i + di) * 4
                    if not test(px[k:k + 3]): ok = False; break
                if not ok: break
            if ok: return (i / W, j / H, (i + n) / W, (j + n) / H)
    return None
marble = window(lambda c: min(c) > 0.5 and max(c) - min(c) < 0.15)
isearth = lambda c: 0.12 < c[0] < 0.45 and c[0] > c[1] * 1.15 > c[2] * 1.25
earth = next((w for n in (128, 96, 64, 32) if (w := window(isearth, n))), None)
gold = window(lambda c: c[0] > 0.5 and c[1] > 0.35 and c[0] > 2 * c[2])
print('gold', gold)
print('windows', marble, earth)

bm = bmesh.new(); bm.from_mesh(m); uv = bm.loops.layers.uv.active

def box(lo, hi, win):
    """An axis-aligned block, its faces painted with the texture window win (planar, fitted to the window)."""
    vs = [bm.verts.new((x, y, z)) for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])]
    q = lambda a, b, c, d: bm.faces.new((vs[a], vs[b], vs[c], vs[d]))
    fs = [q(0, 2, 6, 4), q(1, 5, 7, 3), q(0, 1, 3, 2), q(4, 6, 7, 5), q(0, 4, 5, 1), q(2, 3, 7, 6)]
    for f in fs:
        f.material_index = 0
        for i, l in enumerate(f.loops):
            l[uv].uv = (win[0] + (win[2] - win[0]) * (0.1 + 0.8 * (i in (1, 2))), win[1] + (win[3] - win[1]) * (0.1 + 0.8 * (i in (2, 3))))
    bmesh.ops.recalc_face_normals(bm, faces=fs)

# The hole: found by rays from above that cross the floor without a hit, filled with one block of earth.
bm.faces.ensure_lookup_table()
tree = BVHTree.FromBMesh(bm)
miss = [(x / 100, y / 100) for x in range(-85, 86, 2) for y in range(-85, 86, 2)
        if tree.ray_cast(Vector((x / 100, y / 100, 2)), Vector((0, 0, -1)))[0] is None]
if miss:
    lo = (min(p[0] for p in miss) - 0.03, min(p[1] for p in miss) - 0.03, BOTTOM + 0.005)
    hi = (max(p[0] for p in miss) + 0.03, max(p[1] for p in miss) + 0.03, FLOOR - 0.002)
    print('hole', [round(v, 2) for v in lo], [round(v, 2) for v in hi])
    box(lo, hi, earth or marble)

# The inner floor, patched by Rodin with marble and earth: all of it the earth's (planar over the earth window).
bm.faces.ensure_lookup_table()
floor = [f for f in bm.faces if f.normal.z > 0.8 and all(abs(v.co.z - FLOOR) < 0.035 and max(abs(v.co.x), abs(v.co.y)) < 0.76
                                                          for v in f.verts)]  # under the basin too: hidden there
for f in floor:
    for l in f.loops:
        x, y = l.vert.co.x, l.vert.co.y
        l[uv].uv = (earth[0] + (earth[2] - earth[0]) * (0.5 + x / 1.6), earth[1] + (earth[3] - earth[1]) * (0.5 + y / 1.6))
print('floor faces', len(floor))

# Two steps under Rodin's slab, each STEP high and TREAD wider: the whole model lifted onto them. Each step is a copy
# of Rodin's slab rim (its marble and joints), widened and one step lower; at each corner, instead of a block per step,
# one verdigris pillar from the ground to the top of Rodin's corner block (a copy of it, stretched), as on the board.
STEP, TREAD, EDGE, C0, CTOP, PIL = 0.06, 0.045, 0.895, 0.79, -0.37, 0.15
bm.faces.ensure_lookup_table()
corner = lambda v: abs(v.co.x) > C0 and abs(v.co.y) > C0
rim = [f for f in bm.faces if all(max(abs(v.co.x), abs(v.co.y)) > 0.75 and v.co.z < FLOOR + 0.004 and not corner(v) for v in f.verts)]
blocks = [f for f in bm.faces if all(corner(v) and v.co.z < CTOP for v in f.verts)]
for v in bm.verts: v.co.z += 2 * STEP
for k in (1, 2):
    dup = bmesh.ops.duplicate(bm, geom=rim)['geom']
    g = (EDGE + k * TREAD) / EDGE
    for v in [x for x in dup if isinstance(x, bmesh.types.BMVert)]:
        v.co.x *= g; v.co.y *= g; v.co.z -= k * STEP
OUT = EDGE + 2 * TREAD + 0.01
# their verdigris: around the UV of the largest of their side faces (the texture has no wide patch of it)
side = max((f for f in blocks if abs(f.normal.z) < 0.3), key=lambda f: f.calc_area())
u = sum(l[uv].uv.x for l in side.loops) / len(side.loops); w = sum(l[uv].uv.y for l in side.loops) / len(side.loops)
verdigris = (u - 0.002, w - 0.002, u + 0.002, w + 0.002)
bmesh.ops.delete(bm, geom=[f for f in blocks if f.is_valid], context='FACES')  # Rodin's corner blocks, under the pillars
zhi = CTOP + 2 * STEP
for sx in (1, -1):
    for sy in (1, -1):
        lo, hi = sorted((sx * (OUT - PIL), sx * OUT)), sorted((sy * (OUT - PIL), sy * OUT))
        box((lo[0], hi[0], BOTTOM), (lo[1], hi[1], zhi), verdigris)
        box((lo[0] - 0.006, hi[0] - 0.006, zhi - 0.04), (lo[1] + 0.006, hi[1] + 0.006, zhi - 0.025), gold)
print('rim faces', len(rim), 'corner faces', len(blocks))
bm.to_mesh(m); bm.free()

# Fewer triangles: planar first (the flat marble), then collapse to TRIS.
d = o.modifiers.new('plan', 'DECIMATE'); d.decimate_type = 'DISSOLVE'; d.angle_limit = 0.02
bpy.ops.object.modifier_apply(modifier='plan')
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.quads_convert_to_tris(); bpy.ops.object.mode_set(mode='OBJECT')
n = len(m.polygons)
if n > TRIS:
    d = o.modifiers.new('moins', 'DECIMATE'); d.ratio = TRIS / n
    bpy.ops.object.modifier_apply(modifier='moins')

# The game's form: FOOTPRINT wide on X, centred, feet at 0.
xs = [v.co.x for v in m.vertices]; ys = [v.co.y for v in m.vertices]; zs = [v.co.z for v in m.vertices]
s = FOOT / (max(xs) - min(xs)); cx, cy, z0 = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2, min(zs)
for v in m.vertices: v.co.x, v.co.y, v.co.z = (v.co.x - cx) * s, (v.co.y - cy) * s, (v.co.z - z0) * s
# The basin's water: a disc just over its top (Rodin's cyan), its own material primordial_eau, which the game animates
# (unitfx.ts primordialFx); its UVs the disc's square, centre at (0.5, 0.5).
top = (-0.249 + 2 * STEP - z0) * s + 0.004
bpy.ops.mesh.primitive_circle_add(vertices=48, radius=0.19 * s, fill_type='TRIFAN', location=(-cx * s, -cy * s, top))
w = bpy.context.object; w.name = 'eau'
wl = w.data.uv_layers.new(name=m.uv_layers.active.name).data
for p in w.data.polygons:
    for li in p.loop_indices:
        co = w.data.vertices[w.data.loops[li].vertex_index].co
        wl[li].uv = (0.5 + co.x / (0.38 * s), 0.5 + co.y / (0.38 * s))
eau = bpy.data.materials.new('primordial_eau'); eau.use_nodes = True
b = eau.node_tree.nodes['Principled BSDF']
b.inputs['Base Color'].default_value = (0.02, 0.25, 0.32, 1); b.inputs['Emission Color'].default_value = (0.1, 0.75, 0.9, 1)
b.inputs['Emission Strength'].default_value = 0.8; b.inputs['Roughness'].default_value = 0.15
w.data.materials.append(eau)
bpy.ops.object.select_all(action='DESELECT'); w.select_set(True); o.select_set(True); bpy.context.view_layer.objects.active = o
bpy.ops.object.join()
print('water', round(top, 3), 'radius', round(0.19 * s, 3), 'centre', round(-cx * s, 3), round(-cy * s, 3))
# The board's flame of cyan light over the water: one quad standing on the water's middle, FLAME wide and high, its
# own material primordial_flamme. Hidden by the game unless tried (?flamme), which turns it to face the eye.
FW, FH = 0.5, 0.95
bpy.ops.mesh.primitive_plane_add(size=1, location=(-cx * s, -cy * s, top + FH / 2), rotation=(math.pi / 2, 0, 0))
f = bpy.context.object; f.name = 'flamme'; f.scale = (FW, FH, 1)
bpy.ops.object.transform_apply(scale=True, rotation=True)
fl = bpy.data.materials.new('primordial_flamme'); fl.use_nodes = True
fl.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.3, 0.9, 1.0, 1)
f.data.materials.append(fl)
bpy.ops.object.select_all(action='DESELECT'); f.select_set(True); o.select_set(True); bpy.context.view_layer.objects.active = o
bpy.ops.object.join()
skin = m.materials[0]; skin.name = 'meshy'
# Rodin's metallic-roughness map read the marble as metal (chrome in the game's sun and bloom): matte stone instead.
bsdf = next(n for n in skin.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
for k in ('Metallic', 'Roughness'):
    for l in list(bsdf.inputs[k].links): skin.node_tree.links.remove(l)
bsdf.inputs['Metallic'].default_value = 0; bsdf.inputs['Roughness'].default_value = 0.8
for n in [n for n in skin.node_tree.nodes if n.type == 'TEX_IMAGE' and not n.outputs[0].links]: skin.node_tree.nodes.remove(n)
for img in bpy.data.images:
    if img.size[0] > 1024: img.scale(1024, 1024); img.pack()
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=85)
print('faces', len(m.polygons), 'size', [round(max(c) - min(c), 3) for c in (xs, ys, zs)])
