# A decimated model's body given its own UVs and its colour and relief baked from the full model: for a model whose
# atlas holds too many small islands for the cut to keep off its seams (the Z Mastodonte, Coléoptère: z_kit's bake).
# The body's material is the one named `meshy`; the glows are left to the cut as they were.
# Usage: blender -b -P tools/meshy/rebake.py -- full.glb low.glb out.glb 2048
# (both glbs without meshopt compression: tools/meshy/plainglb.mjs; out.glb holds the body alone, for swapbody.mjs)
import bpy, sys
from mathutils import Vector

full, low, out, size = sys.argv[sys.argv.index('--') + 1:][:4]
size = int(size)
bpy.ops.wm.read_factory_settings(use_empty=True)


def body(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == 'MESH' and any(s.material and s.material.name.startswith('meshy') for s in o.material_slots)]
    for o in new:
        if o not in meshes:
            bpy.data.objects.remove(o)
    assert len(meshes) == 1, [o.name for o in meshes]
    return meshes[0]


hi = body(full)
lo = body(low)
name = lo.name
corners = [lo.matrix_world @ Vector(c) for c in lo.bound_box]
dim = max(max(c[a] for c in corners) - min(c[a] for c in corners) for a in range(3))

# New UVs for the body alone, in place of the cut's (the cut crossed the atlas's seams)
bpy.ops.object.select_all(action='DESELECT')
lo.select_set(True)
bpy.context.view_layer.objects.active = lo
while len(lo.data.uv_layers) > 1:
    lo.data.uv_layers.remove(lo.data.uv_layers[-1])
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.004, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
bpy.ops.object.mode_set(mode='OBJECT')

mat = lo.material_slots[0].material
nt = mat.node_tree
colour = bpy.data.images.new('couleur', size, size, alpha=False)
normal = bpy.data.images.new('normale', size, size, alpha=False)
normal.colorspace_settings.name = 'Non-Color'
target = nt.nodes.new('ShaderNodeTexImage')
nt.nodes.active = target

scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 1
bpy.ops.object.select_all(action='DESELECT')
hi.select_set(True)
lo.select_set(True)
bpy.context.view_layer.objects.active = lo
kw = dict(use_selected_to_active=True, cage_extrusion=0.01 * dim, max_ray_distance=0.04 * dim, margin=8)
# The relief first, while the full model's own normal map is still wired
target.image = normal
bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT', **kw)
# The full model's texture copied as it is: shown as emission alone (a DIFFUSE bake goes through the shader)
for slot in hi.material_slots:
    hn = slot.material.node_tree
    tex = next(n for n in hn.nodes if n.type == 'TEX_IMAGE' and n.image and n.image.colorspace_settings.name != 'Non-Color')
    em = hn.nodes.new('ShaderNodeEmission')
    hn.links.new(tex.outputs['Color'], em.inputs['Color'])
    hn.links.new(em.outputs['Emission'], next(n for n in hn.nodes if n.type == 'OUTPUT_MATERIAL').inputs['Surface'])
target.image = colour
bpy.ops.object.bake(type='EMIT', **kw)
nt.nodes.remove(target)

# The body's material: the baked colour and relief, its factors as they were
bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
for n in [n for n in nt.nodes if n.type in ('TEX_IMAGE', 'NORMAL_MAP')]:
    nt.nodes.remove(n)
tc = nt.nodes.new('ShaderNodeTexImage')
tc.image = colour
nt.links.new(tc.outputs['Color'], bsdf.inputs['Base Color'])
tn = nt.nodes.new('ShaderNodeTexImage')
tn.image = normal
nm = nt.nodes.new('ShaderNodeNormalMap')
nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
for img, tag in ((colour, 'couleur'), (normal, 'normale')):
    img.filepath_raw = out.replace('.glb', f'-{tag}.png')
    img.file_format = 'PNG'
    img.save()

bpy.data.objects.remove(hi)
bpy.ops.object.select_all(action='DESELECT')
lo.select_set(True)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_image_format='AUTO', export_yup=True)
print('rebaked', name, out)
