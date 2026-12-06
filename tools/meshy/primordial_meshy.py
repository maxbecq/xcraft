"""Gaïa's Temple primordial, piste A3 « Péristyle », from Meshy 7.1 instead of Rodin (the user, 06/12: « Le modèle Rodin
rend mal, peux-tu me montrer ce que ça donne avec le modèle Meshy ? »): the multi-image task already made on 05/12 from
the v3b board, kept in xcraft-revues/dieux/batiments/temple-primordial/meshy/A3-meshy71-1.glb. Unlike Rodin's it needs
no repair (three steps, earth floor, verdigris corners already there); only put in the game's form:
- decimated to about TRIS triangles, FOOTPRINT wide on X, centred, feet at 0, the textured material named meshy, matte;
- its altar's hollow basin filled with magic water (primordial_eau) and the flame's quad over it (primordial_flamme),
  as tools/meshy/primordial.py does for Rodin's (unitfx.ts primordialFx animates both, the flame hidden unless tried).
Usage: Blender -b --factory-startup -P tools/meshy/primordial_meshy.py -- meshy.glb out.glb TRIS FOOTPRINT
"""
import bpy, sys, math
src, dst, TRIS, FOOT = sys.argv[-4], sys.argv[-3], int(sys.argv[-2]), float(sys.argv[-1])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = next(x for x in bpy.context.scene.objects if x.type == 'MESH')
bpy.context.view_layer.objects.active = o; o.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
m = o.data
d = o.modifiers.new('plan', 'DECIMATE'); d.decimate_type = 'DISSOLVE'; d.angle_limit = 0.02
bpy.ops.object.modifier_apply(modifier='plan')
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.quads_convert_to_tris(); bpy.ops.object.mode_set(mode='OBJECT')
n = len(m.polygons)
if n > TRIS:
    d = o.modifiers.new('moins', 'DECIMATE'); d.ratio = TRIS / n
    bpy.ops.object.modifier_apply(modifier='moins')

xs = [v.co.x for v in m.vertices]; ys = [v.co.y for v in m.vertices]; zs = [v.co.z for v in m.vertices]
s = FOOT / (max(xs) - min(xs)); cx, cy, z0 = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2, min(zs)
for v in m.vertices: v.co.x, v.co.y, v.co.z = (v.co.x - cx) * s, (v.co.y - cy) * s, (v.co.z - z0) * s
H = max(zs) * s - z0 * s

# The altar: the inner floor is the commonest height of upward faces in the middle; the basin is what stands over it
# in the middle, low (the columns and the banner stand further out).
ups = [p for p in m.polygons if p.normal.z > 0.9 and abs(p.center.x) < 0.25 * FOOT and abs(p.center.y) < 0.25 * FOOT]
hist = {}
for p in ups: hist[round(p.center.z, 2)] = hist.get(round(p.center.z, 2), 0) + p.area
FLOOR = max(hist, key=hist.get)
basin = [v.co for v in m.vertices if math.hypot(v.co.x, v.co.y) < 0.18 * FOOT and FLOOR + 0.03 < v.co.z < FLOOR + 0.25 * H]
top = max(c.z for c in basin)
rim = [c for c in basin if c.z > top - 0.03]
bx = sum(c.x for c in rim) / len(rim); by = sum(c.y for c in rim) / len(rim)
R = max(math.hypot(c.x - bx, c.y - by) for c in rim)
print('floor', round(FLOOR, 3), 'basin top', round(top, 3), 'centre', round(bx, 3), round(by, 3), 'rim radius', round(R, 3), 'height', round(H, 3))
WR, wz = 0.82 * R, top - 0.015

bpy.ops.mesh.primitive_circle_add(vertices=48, radius=WR, fill_type='TRIFAN', location=(bx, by, wz))
w = bpy.context.object; w.name = 'eau'
wl = w.data.uv_layers.new(name=m.uv_layers.active.name).data
for p in w.data.polygons:
    for li in p.loop_indices:
        co = w.data.vertices[w.data.loops[li].vertex_index].co
        wl[li].uv = (0.5 + co.x / (2 * WR), 0.5 + co.y / (2 * WR))
eau = bpy.data.materials.new('primordial_eau'); eau.use_nodes = True
b = eau.node_tree.nodes['Principled BSDF']
b.inputs['Base Color'].default_value = (0.02, 0.25, 0.32, 1); b.inputs['Emission Color'].default_value = (0.1, 0.75, 0.9, 1)
b.inputs['Emission Strength'].default_value = 0.8; b.inputs['Roughness'].default_value = 0.15
w.data.materials.append(eau)
bpy.ops.object.select_all(action='DESELECT'); w.select_set(True); o.select_set(True); bpy.context.view_layer.objects.active = o
bpy.ops.object.join()
# The flame's quad, as Rodin's (0.5 by 0.95 standing on the water's middle; the game stretches it).
FW, FH = 0.5, 0.95
bpy.ops.mesh.primitive_plane_add(size=1, location=(bx, by, wz + FH / 2), rotation=(math.pi / 2, 0, 0))
f = bpy.context.object; f.name = 'flamme'; f.scale = (FW, FH, 1)
bpy.ops.object.transform_apply(scale=True, rotation=True)
fl = bpy.data.materials.new('primordial_flamme'); fl.use_nodes = True
fl.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.3, 0.9, 1.0, 1)
f.data.materials.append(fl)
bpy.ops.object.select_all(action='DESELECT'); f.select_set(True); o.select_set(True); bpy.context.view_layer.objects.active = o
bpy.ops.object.join()
skin = m.materials[0]; skin.name = 'meshy'
bsdf = next(n for n in skin.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
for k in ('Metallic', 'Roughness'):
    for l in list(bsdf.inputs[k].links): skin.node_tree.links.remove(l)
bsdf.inputs['Metallic'].default_value = 0; bsdf.inputs['Roughness'].default_value = 0.8
for n in [n for n in skin.node_tree.nodes if n.type == 'TEX_IMAGE' and not n.outputs[0].links]: skin.node_tree.nodes.remove(n)
for img in bpy.data.images:
    if img.size[0] > 1024: img.scale(1024, 1024); img.pack()
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=85)
print('faces', len(m.polygons))
