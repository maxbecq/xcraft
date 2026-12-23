# A decimated model's body given its own UVs and its colour and relief baked from the full model: for a model whose
# atlas holds too many small islands for the cut to keep off its seams (the Z Mastodonte, Coléoptère: z_kit's bake).
# The body's material is the one named `meshy`; the glows are left to the cut as they were. A model in several moving
# parts (the Octopode's hull, thighs and shins): each baked from its own part, all on one atlas.
# Usage: blender -b -P tools/meshy/rebake.py -- full.glb low.glb out.glb 2048 [fine=x0,y0,z0,x1,y1,z1,k[;...]] [cleanblue] [joints=0.012] [soft]
# fine: the pieces wholly in this box (Blender axes, x either side) given k times the texels: an engine's machinery
# cleanblue: the dark specks along the team blue's edges filled in
# joints: the shade of the full model's own gaps, looked for this far (metres), kept in the colour: a joint cut between
# two plates is dark only by its depth, which the cut fills
# soft: baked twice as large, then halved: a bake has one ray a texel, so an edge painted across a face (the Pod
# supérieur's blue band) came out in steps
# full.blend: a full model still in its own Blender paints, its parts named as the low model's: baked in one go, with no
# atlas of its own in between (the Coléoptère S2, whose bevelled paints took hours at 4096)
# (both glbs without meshopt compression: tools/meshy/plainglb.mjs; out.glb holds the body alone, for swapbody.mjs)
import bmesh, bpy, sys
from mathutils import Matrix, Vector

full, low, out, size = sys.argv[sys.argv.index('--') + 1:][:4]
soft = 'soft' in sys.argv
size = int(size) * (2 if soft else 1)
fine = [tuple(map(float, b.split(','))) for a in sys.argv if a.startswith('fine=') for b in a[5:].split(';')]
bpy.ops.wm.read_factory_settings(use_empty=True)


def bodies(path):
    """The model's painted parts, by node name: their paint alone, each in its node's own frame but standing where it stands."""
    before = set(bpy.data.objects)
    if path.endswith('.blend'):
        with bpy.data.libraries.load(path) as (src, dst):
            dst.objects = src.objects
        for o in dst.objects:
            bpy.context.collection.objects.link(o)
            for m in o.data.materials:  # a metal's colour bakes black
                p = m and next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
                for k in [*p.inputs['Metallic'].links] if p else ():
                    m.node_tree.links.remove(k)
                if p:
                    p.inputs['Metallic'].default_value = 0.0
        return {o.name: o for o in dst.objects}
    bpy.ops.import_scene.gltf(filepath=path)
    found = {}
    for o in [o for o in bpy.data.objects if o not in before]:
        if o.type != 'MESH':
            continue
        slot = next((i for i, s in enumerate(o.material_slots) if s.material and s.material.name.startswith('meshy')), None)
        if slot is None:
            continue
        others = [f.index for f in o.data.polygons if f.material_index != slot]
        if others:  # (its glows, on the same node)
            bm = bmesh.new()
            bm.from_mesh(o.data)
            bm.faces.ensure_lookup_table()
            bmesh.ops.delete(bm, geom=[bm.faces[i] for i in others], context='FACES')
            bm.to_mesh(o.data)
            bm.free()
        mat = o.material_slots[slot].material
        o.data.materials.clear()
        o.data.materials.append(mat)
        found[o.name.split('.')[0]] = o
    return found


def only(*objects):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[-1]


hi, lo = bodies(full), bodies(low)
assert lo and set(hi) == set(lo), (sorted(hi), sorted(lo))
bpy.context.view_layer.update()
corners = [o.matrix_world @ Vector(c) for o in lo.values() for c in o.bound_box]
dim = max(max(c[a] for c in corners) - min(c[a] for c in corners) for a in range(3))

# New UVs for the body alone, in place of the cut's (the cut crossed the atlas's seams)
for o in lo.values():
    while len(o.data.uv_layers) > 1:
        o.data.uv_layers.remove(o.data.uv_layers[-1])
only(*lo.values())
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.004, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
# unrolled along those islands' borders: a projected drum is squeezed on its sides
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.seams_from_islands()
bpy.ops.uv.unwrap(method='ANGLE_BASED', margin=0.001)
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.average_islands_scale()
bpy.ops.object.mode_set(mode='OBJECT')


def pieces(me):
    """The faces of each loose piece."""
    root = list(range(len(me.vertices)))

    def find(i):
        while root[i] != i:
            root[i] = i = root[root[i]]
        return i
    for e in me.edges:
        root[find(e.vertices[0])] = find(e.vertices[1])
    out = {}
    for f in me.polygons:
        out.setdefault(find(f.vertices[0]), []).append(f)
    return out.values()


for o in lo.values() if fine else ():
    uv, n = o.data.uv_layers[0].data, 0
    for piece in pieces(o.data):
        ps = [o.matrix_world @ o.data.vertices[v].co for f in piece for v in f.vertices]
        for x0, y0, z0, x1, y1, z1, k in fine:
            if all(x0 <= abs(p.x) <= x1 and y0 <= p.y <= y1 and z0 <= p.z <= z1 for p in ps):
                n += 1
                for f in piece:
                    for i in f.loop_indices:
                        uv[i].uv *= k
                break
    print('fine pieces', n)

# packed again, tight: smart_project spaced hundreds of small islands so wide that most of the image was empty
only(*lo.values())
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=0.002)
bpy.ops.object.mode_set(mode='OBJECT')

# Its normals made anew from its own faces, sharp at its steps (the cut's weld left one normal per point)
mat = next(iter(lo.values())).material_slots[0].material
for o in lo.values():
    if 'custom_normal' in o.data.attributes:
        o.data.attributes.remove(o.data.attributes['custom_normal'])
    for f in o.data.polygons:
        f.use_smooth = True
    o.data.set_sharp_from_angle(angle=0.8)
    o.material_slots[0].material = mat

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
kw = dict(use_selected_to_active=True, cage_extrusion=0.01 * dim, max_ray_distance=0.04 * dim, margin=6 if soft else 3)


def bake(image, **how):
    target.image = image
    for i, name in enumerate(lo):
        only(hi[name], lo[name])
        bpy.ops.object.bake(use_clear=not i, **how, **kw)


# The relief first, while the full model's own normal map is still wired
raw = full.endswith('.blend')
if raw:
    scene.cycles.samples = 4  # its bevels are drawn by their paint: one ray leaves them noisy
bake(normal, type='NORMAL', normal_space='TANGENT')
# The full model's texture copied as it is: shown as emission alone (a DIFFUSE bake goes through the shader)
scene.cycles.samples = 6 if raw else 16  # a thin edge crossed by a texel softened, not dashed


def images(socket):
    """The images wired to this input of the full model's shader, one per material (none: an empty list)."""
    found = []
    for hm in {o.material_slots[0].material for o in hi.values()}:
        links, seen = list(next(n for n in hm.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs[socket].links), set()
        while links:
            n = links.pop().from_node
            if n.type == 'TEX_IMAGE':
                found.append((hm.node_tree, n))
                break
            if n not in seen:
                seen.add(n)
                links += [k for i in n.inputs for k in i.links]
    return found


def copy(image, wired):
    for hn, tex in wired:
        em = hn.nodes.new('ShaderNodeEmission')
        hn.links.new(tex.outputs['Color'], em.inputs['Color'])
        hn.links.new(em.outputs['Emission'], next(n for n in hn.nodes if n.type == 'OUTPUT_MATERIAL').inputs['Surface'])
    bake(image, type='EMIT')


painted, lit = ([], []) if raw else (images('Base Color'), images('Emission Color'))
if raw:
    bake(colour, type='DIFFUSE', pass_filter={'COLOR'})
else:
    copy(colour, painted)
glow = bpy.data.images.new('lueur', size, size, alpha=False) if lit else None  # (the Centre de recherche's screens)
if glow:
    copy(glow, lit)
gap = next((float(a[7:]) for a in sys.argv if a.startswith('joints=')), 0)
if gap:
    import numpy as np
    shade = bpy.data.images.new('ombre', size, size, alpha=False)
    shade.colorspace_settings.name = 'Non-Color'
    scene.world = scene.world or bpy.data.worlds.new('monde')
    scene.world.light_settings.distance = gap
    target.image = shade
    for i, name in enumerate(lo):  # each part against itself alone: its neighbours move
        for o in [*hi.values(), *lo.values()]:
            o.hide_render = o not in (hi[name], lo[name])
        only(hi[name], lo[name])
        bpy.ops.object.bake(type='AO', use_clear=not i, **kw)
    px, k = (np.array(im.pixels[:], np.float32).reshape(-1, 4) for im in (colour, shade))
    px[:, :3] *= np.clip(k[:, :1] * 1.15, 0.0, 1.0)
    colour.pixels[:] = px.ravel()
nt.nodes.remove(target)

if 'cleanblue' in sys.argv:  # the dark specks a band's hair-thin edge leaves along the team blue, filled from around them
    import numpy as np
    px = np.array(colour.pixels[:], np.float32).reshape(size, size, 4)
    c = px[..., :3]

    def spread(a, r, best):
        for ax in (0, 1):
            a = best.reduce([np.roll(a, k, ax) for k in range(-r, r + 1)])
        return a
    near = spread((c[..., 2] > 2 * c[..., 0]) & (c[..., 2] > 0.4), 4, np.logical_or)
    filled = spread(spread(c, 3, np.maximum), 3, np.minimum)
    px[..., :3] = np.where(near[..., None], filled, c)
    colour.pixels[:] = px.ravel()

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
for img, tag in ((colour, 'couleur'), (normal, 'normale'), (glow, 'lueur')):
    if not img:
        continue
    if soft:
        import numpy as np
        px = np.array(img.pixels[:], np.float32).reshape(size // 2, 2, size // 2, 2, 4).mean((1, 3))
        img.scale(size // 2, size // 2)
        img.pixels[:] = px.ravel()
    img.filepath_raw = out.replace('.glb', f'-{tag}.png')
    img.file_format = 'PNG'
    img.save()

for o in hi.values():
    bpy.data.objects.remove(o)
for name, o in lo.items():  # in its node's own frame, for swapbody.mjs
    o.parent = None
    o.matrix_world = Matrix.Identity(4)
    o.name = name
only(*lo.values())
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_image_format='AUTO', export_yup=True)
print('rebaked', len(lo), 'parts', out)
