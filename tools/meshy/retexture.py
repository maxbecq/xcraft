# New UVs for a model cut with `decimate.mjs ... weld`, and its textures baked into them from the full model: colour
# (whatever the full model shows as base colour), light (its emission) and relief (a tangent-space normal map). The
# parts named in `keep` (hands, props kept whole) keep their own UVs and materials.
# Writes uv.json (each object's triangles in order: material, three corners' UVs), groups.json (each material's atlas)
# and base<g>.png, emit<g>.png, normal<g>.png for each atlas g.
# Usage: blender -b -P tools/meshy/retexture.py -- full.glb low.glb outdir keep1,keep2
import bpy, bmesh, sys, os, json, math
from mathutils import Vector

full, low, outdir, keep = (sys.argv[sys.argv.index('--') + 1:] + [''])[:4]
keep = set(filter(None, keep.split(',')))
bpy.ops.wm.read_factory_settings(use_empty=True)


def load(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before and o.type == 'MESH']


# The low model first, so its objects keep the glTF nodes' names (uv.json is keyed by them).
los = load(low)
his = load(full)
principled = lambda m: next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)


def fed(m, socket):
    """The image feeding a material's input, if any."""
    p = principled(m)
    links = p.inputs[socket].links if p else []
    return links[0].from_node.image if links and links[0].from_node.type == 'TEX_IMAGE' else None


# One atlas per colour image of the full model, as large as it was: the materials it painted share it. A material
# with no colour image (flat gold) keeps its faces as they were, as does a kept one.
group, sizes, glowing = {}, {}, set()
for m in sorted({s.material for o in los for s in o.material_slots if s.material}, key=lambda m: m.name):
    img = fed(m, 'Base Color')
    if m.name in keep or not img:
        continue
    g = len(sizes) if img.name not in [n for n, _ in sizes.values()] else next(k for k, (n, _) in sizes.items() if n == img.name)
    sizes.setdefault(g, (img.name, max(img.size)))
    group[m.name] = g
    if fed(m, 'Emission Color'):
        glowing.add(g)
work_mat = lambda m: m is not None and m.name in group
for o in los:
    if not o.data.uv_layers:
        o.data.uv_layers.new(name='UVMap')

bpy.context.scene.tool_settings.mesh_select_mode = (False, False, True)
# UV selection apart from the mesh's: selecting all UVs must not take in the other groups' faces.
bpy.context.scene.tool_settings.use_uv_select_sync = False
for g in sizes:
    bpy.ops.object.select_all(action='DESELECT')
    for o in los:
        o.select_set(True)
    bpy.context.view_layer.objects.active = los[0]
    bpy.ops.object.mode_set(mode='EDIT')
    # The group's faces only (set in edit mode: polygon flags set outside it lose to the vertices' own).
    for o in los:
        bm = bmesh.from_edit_mesh(o.data)
        for f in bm.faces:
            f.select_set(False)
        for f in bm.faces:
            m = o.material_slots[f.material_index].material if o.material_slots else None
            if m is not None and group.get(m.name) == g:
                f.select_set(True)
        bmesh.update_edit_mesh(o.data)
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, shape_method='CONCAVE', margin_method='FRACTION', margin=0.008)
    bpy.ops.object.mode_set(mode='OBJECT')
    # Packed in a square, a long island (a wing) fills a thin band: stretch the atlas to the whole image.
    loops = [(o.data.uv_layers.active.data, l) for o in los for p in o.data.polygons
             if o.material_slots and group.get(getattr(o.material_slots[p.material_index].material, 'name', None)) == g
             for l in p.loop_indices]
    lo = [min(uv[l].uv[a] for uv, l in loops) for a in (0, 1)]
    hi = [max(uv[l].uv[a] for uv, l in loops) for a in (0, 1)]
    for uv, l in loops:
        uv[l].uv = [0.004 + 0.992 * (uv[l].uv[a] - lo[a]) / max(hi[a] - lo[a], 1e-6) for a in (0, 1)]
with open(os.path.join(outdir, 'groups.json'), 'w') as f:
    json.dump({'group': group, 'glowing': sorted(glowing)}, f)

if os.environ.get('RETEX_DRY'):
    sys.exit(0)
uvs = {}
for o in los:
    me, uv = o.data, o.data.uv_layers.active.data
    uvs[o.name] = [[o.material_slots[p.material_index].material.name if o.material_slots else None,
                    [[uv[l].uv[0], 1 - uv[l].uv[1]] for l in p.loop_indices]] for p in me.polygons]
with open(os.path.join(outdir, 'uv.json'), 'w') as f:
    json.dump(uvs, f)

corners = [o.matrix_world @ Vector(c) for o in los for c in o.bound_box]
dim = max(max(c[a] for c in corners) - min(c[a] for c in corners) for a in range(3))
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 4
scratch = bpy.data.images.new('scratch', 64, 64)
lo_mats = {s.material for o in los for s in o.material_slots if s.material}
hi_mats = {s.material for o in his for s in o.material_slots if s.material}


def bake(kind, imgs):
    """Bakes `kind` into each group's image (imgs: group -> image; others into a scratch image)."""
    for m in lo_mats:
        node = m.node_tree.nodes.new('ShaderNodeTexImage')
        node.image = imgs.get(group.get(m.name), scratch)
        m.node_tree.nodes.active = node
    for o in los:
        if not any(s.material and group.get(s.material.name) in imgs for s in o.material_slots):
            continue
        bpy.ops.object.select_all(action='DESELECT')
        for x in his:
            x.select_set(True)
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        # A wide pass, then a tight one over it: the tight rays keep a neighbour's colour or light off the surface
        # (Apollon's skirt lit by its meander), the wide one fills what they miss (a greave left black).
        # Light only from the tight rays: a missed texel stays dark, a wide ray could catch a glow from afar.
        for reach in ((1,) if kind == 'EMIT' else (3, 1)):
            args = dict(type=kind, use_selected_to_active=True, cage_extrusion=0.006 * reach * dim,
                        max_ray_distance=0.012 * reach * dim, margin=4, use_clear=False)
            if kind == 'DIFFUSE':
                args['pass_filter'] = {'COLOR'}
            if kind == 'NORMAL':
                args['normal_space'] = 'TANGENT'
            bpy.ops.object.bake(**args)
    for m in lo_mats:
        m.node_tree.nodes.remove(m.node_tree.nodes.active)
    for img in imgs.values():
        img.filepath_raw = os.path.join(outdir, f'{img.name}.png')
        img.file_format = 'PNG'
        img.save()
        print('baked', img.name)


def image(name, s, colour):
    img = bpy.data.images.new(name, s, s, alpha=False)
    img.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
    return img


bake('DIFFUSE', {g: image(f'base{g}', n, True) for g, (_, n) in sizes.items()})
# Light: the full model's emission at strength 1 (the game keeps each material's own strength).
for m in hi_mats:
    # Only what glowed: a material with no light of its own keeps none (Apollon's gold trims would turn white).
    p = principled(m)
    lit = p.inputs['Emission Color'].is_linked or any(p.inputs['Emission Color'].default_value[:3])
    p.inputs['Emission Strength'].default_value = 1 if lit and p.inputs['Emission Strength'].default_value > 0 else 0
if glowing:
    bake('EMIT', {g: image(f'emit{g}', sizes[g][1], True) for g in glowing})
bake('NORMAL', {g: image(f'normal{g}', max(256, n // 2), False) for g, (_, n) in sizes.items()})
print('RETEXTURE OK')
