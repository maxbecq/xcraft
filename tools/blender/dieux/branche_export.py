# Branche d'Yggdrasill, track B (backlog 534): the game model from branche_b.py's .blend, planted or uprooted.
# Everything but the leaves joined, brought down to a light mesh and baked: its colours (cracks, shading of the bark,
# the blue cloth, the gold) into one texture and its relief into a normal map, on one material 'meshy' as the game's
# other models (the cloth's saturated blue takes the player's colour, models.ts teamMask). The leaves go along as they
# are: flat quads cut out of a maple leaf texture (material 'branche_feuilles'), coloured per leaf (vertex colours).
# Usage: blender -b <v8.blend or v8p.blend> --python tools/blender/dieux/branche_export.py -- <out.glb> [tris] [px]
import bmesh
import bpy
import os
import sys

args = sys.argv[sys.argv.index('--') + 1:]
out = os.path.abspath(args[0])
TRIS = int(args[1]) if len(args) > 1 else 9000
PX = int(args[2]) if len(args) > 2 else 2048
SCALE = 0.8485  # Blender m to game m: the body kept at the size of v8 (top of its crown then at 2.95 m, as Meshy's)

sc = bpy.context.scene
for o in list(bpy.data.objects):
    mats = [m.name for m in o.data.materials] if o.type == 'MESH' else []
    # the ground, a mound of earth if any, the hidden clumps of the cards' days, the crown's dark core (in game it
    # showed as a cap while the tree grew, before its leaves: the leaves' own dark undersides make its hollows)
    if o.type != 'MESH' or o.name == 'Plane' or o.name.startswith('clump') or 'crown_inner' in mats or 'earth' in mats or 'ground' in mats:
        bpy.data.objects.remove(o, do_unlink=True)

parts = [o for o in bpy.data.objects if o.name != 'leaves']


def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.hide_render = False
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.convert(target='MESH')  # modifiers (the cloth's thickness) applied
    bpy.ops.object.join()
    o = bpy.context.object
    o.name = name
    return o


high = join(parts, 'high')
crown = bpy.data.objects['leaves']


def settle():
    bpy.ops.object.select_all(action='DESELECT')
    for o in (high, crown):
        o.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)  # origins to the world's


# its scale, about the world's origin (the trunk's axis on the ground)
settle()
for o in (high, crown):
    o.scale = (SCALE,) * 3
settle()

# the light mesh: a copy brought down to TRIS triangles, unwrapped
bpy.ops.object.select_all(action='DESELECT')
high.select_set(True)
bpy.context.view_layer.objects.active = high
bpy.ops.object.duplicate()
low = bpy.context.object
low.name = 'branche'
bm = bmesh.new(); bm.from_mesh(low.data); bmesh.ops.triangulate(bm, faces=bm.faces); n0 = len(bm.faces); bm.to_mesh(low.data); bm.free()
d = low.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, TRIS / n0); d.use_collapse_triangulate = True
bpy.ops.object.modifier_apply(modifier='d')
low.data.materials.clear()
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.004, area_weight=0.0, scale_to_bounds=False)
bpy.ops.object.mode_set(mode='OBJECT')
for p in low.data.polygons: p.use_smooth = True
print('tris', n0, '->', len(low.data.polygons))

# its material: the baked colour and relief
img_c = bpy.data.images.new('diffuse', PX, PX)
img_n = bpy.data.images.new('normal', PX, PX); img_n.colorspace_settings.name = 'Non-Color'
m = bpy.data.materials.new('meshy'); m.use_nodes = True
nt = m.node_tree
bsdf = [n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'][0]
tc = nt.nodes.new('ShaderNodeTexImage'); tc.image = img_c
tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = img_n
nm = nt.nodes.new('ShaderNodeNormalMap')
nt.links.new(tc.outputs['Color'], bsdf.inputs['Base Color'])
nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
bsdf.inputs['Roughness'].default_value = 0.85
low.data.materials.append(m)

sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = 4
bake = sc.render.bake
bake.use_selected_to_active = True
bake.use_cage = False
bake.cage_extrusion = 0.04
bake.max_ray_distance = 0.12
bake.margin = 6
bpy.ops.object.select_all(action='DESELECT')
high.select_set(True); low.select_set(True)
bpy.context.view_layer.objects.active = low
for img, kind in ((img_c, 'DIFFUSE'), (img_n, 'NORMAL')):
    nt.nodes.active = tc if img is img_c else tn
    if kind == 'DIFFUSE':
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'})
    else:
        bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT')
    img.filepath_raw = f'{out[:-4]}-{img.name}.png'; img.file_format = 'PNG'; img.save()

# out: the light mesh and the leaves, +Y up, its front (-Y here) to +Z as the game's models
bpy.data.objects.remove(high, do_unlink=True)
bpy.ops.object.select_all(action='DESELECT')
low.select_set(True); crown.select_set(True)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
                          export_materials='EXPORT', export_image_format='AUTO', export_animations=False)
bpy.ops.wm.save_as_mainfile(filepath=f'{out[:-4]}.blend')
print('DONE', out)
