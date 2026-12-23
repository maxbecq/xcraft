"""The desert's angular rocks (public/models/rochers-gres.glb): a heap, a big leaning block, a low group and small stones,
convex blocks cut by planes, few triangles; their worn pale edges, dark hollows, beds and chiselled skin are baked into
one colour and one normal picture for the four.
blender -b -P tools/blender/rochers.py -- ROCK_PICTURE OUT.glb [PREVIEW.png]"""
import bpy, bmesh, math, random, sys
from mathutils import Vector, Matrix

rock, out, *rest = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
R = random.Random(11)

# x, y, half width, height, how far on its side it leans: big blocks in the middle, smaller ones against them, chips round it.
BLOCKS = [
    (-0.12, 0.16, 0.36, 0.78, 0.15), (0.40, 0.02, 0.33, 0.58, 0.3), (-0.58, 0.02, 0.31, 0.52, 0.25), (0.12, -0.32, 0.29, 0.44, 0.3),
    (-0.32, -0.36, 0.25, 0.36, 0.3), (0.84, 0.14, 0.26, 0.40, 0.3), (0.30, 0.46, 0.27, 0.46, 0.3), (-0.50, 0.44, 0.25, 0.38, 0.3),
    (0.60, -0.36, 0.21, 0.27, 0.4), (-0.92, -0.16, 0.21, 0.27, 0.4), (-0.70, -0.42, 0.15, 0.17, 0.5), (1.06, -0.16, 0.14, 0.17, 0.5),
    (0.72, 0.48, 0.17, 0.22, 0.5), (-0.95, 0.28, 0.16, 0.20, 0.5), (0.36, -0.62, 0.12, 0.13, 0.5), (-0.08, -0.62, 0.13, 0.13, 0.5),
    (1.20, 0.24, 0.08, 0.08, 0.6), (-1.18, -0.34, 0.07, 0.07, 0.6), (0.92, -0.46, 0.08, 0.08, 0.6), (-0.48, -0.70, 0.07, 0.07, 0.6), (0.12, 0.74, 0.09, 0.10, 0.6), (-1.16, 0.06, 0.06, 0.06, 0.6),
]

# The other three, each block with two more figures: how much its top narrows, how far it leans over (in heights).
TALL = [
    (-0.10, 0.12, 0.78, 1.60, 0.06, 0.42, 0.24), (0.66, -0.16, 0.48, 1.02, 0.1, 0.4, 0.22), (-0.78, -0.22, 0.42, 0.74, 0.15, 0.35, -0.1),
    (0.02, -0.72, 0.28, 0.40, 0.3, 0.2, 0.1), (1.16, 0.20, 0.22, 0.32, 0.3, 0.2, 0.1), (-0.52, -0.80, 0.12, 0.14, 0.5, 0, 0), (0.66, -0.80, 0.10, 0.11, 0.5, 0, 0), (-1.26, 0.12, 0.13, 0.15, 0.5, 0, 0),
]
LOW = [
    (-0.16, 0.08, 0.40, 0.66, 0.1, 0.4, 0.25), (0.40, -0.06, 0.32, 0.46, 0.2, 0.35, 0.2), (-0.60, -0.10, 0.26, 0.34, 0.2, 0.3, 0.2), (0.10, -0.40, 0.21, 0.24, 0.3, 0.2, 0.1),
    (0.76, 0.20, 0.17, 0.20, 0.4, 0.1, 0), (-0.38, -0.50, 0.12, 0.13, 0.5, 0, 0), (0.52, -0.48, 0.09, 0.09, 0.6, 0, 0), (-0.86, 0.22, 0.10, 0.10, 0.5, 0, 0),
]
SMALL = [
    (-0.12, 0.06, 0.19, 0.26, 0.4, 0.25, 0.15), (0.22, -0.08, 0.14, 0.17, 0.5, 0.2, 0.1), (-0.36, -0.14, 0.11, 0.12, 0.5, 0, 0),
    (0.06, -0.28, 0.07, 0.07, 0.6, 0, 0), (0.42, 0.16, 0.08, 0.08, 0.6, 0, 0), (-0.30, 0.30, 0.06, 0.06, 0.6, 0, 0),
]
FORMS = [('gres_tas', BLOCKS), ('gres_bloc', TALL), ('gres_groupe', LOW), ('gres_pierres', SMALL)]
APART = 6 # the four side by side while they are baked


def closed(bm):
    """The hull of its corners, built anew: no face left out."""
    out = bmesh.new()
    for v in bm.verts:
        out.verts.new(v.co)
    bmesh.ops.convex_hull(out, input=out.verts)
    bmesh.ops.delete(out, geom=[v for v in out.verts if not v.link_faces], context='VERTS')
    bm.free()
    return out


def block(w, h, chip, taper=0.0, shear=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2)
    for _ in range(4 if chip else 9):
        n = Vector((R.gauss(0, 1), R.gauss(0, 1), R.gauss(0.35, 0.8))).normalized()
        geo = bm.verts[:] + bm.edges[:] + bm.faces[:]
        cut = bmesh.ops.bisect_plane(bm, geom=geo, plane_co=n * R.uniform(0.82, 1.12), plane_no=n, clear_outer=True)
        bmesh.ops.contextual_create(bm, geom=[e for e in cut['geom_cut'] if isinstance(e, bmesh.types.BMEdge)])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.14) # no sliver faces
    bm = closed(bm)
    bmesh.ops.scale(bm, vec=(w * R.uniform(0.9, 1.15), w * R.uniform(0.85, 1.05), h * 0.62), verts=bm.verts)
    if taper or shear: # a wide foot, a narrow top set over to one side
        for v in bm.verts:
            t = min(1, max(0, v.co.z / (h * 1.24) + 0.5))
            v.co.x, v.co.y = v.co.x * (1.1 - taper * t) + shear * h * t, v.co.y * (1.1 - taper * t)
        bm = closed(bm)
    return bm


full = bmesh.new()
for i, (x, y, w, h, lean, *over) in ((i, b) for i, (_, blocks) in enumerate(FORMS) for b in blocks):
    bm = block(w, h, w < (0.2 if over else 0.1), *over)
    # a block that leans over does it to one side, as all its neighbours
    m = Matrix.Translation((x + i * APART, y, h * 0.36)) @ Matrix.Rotation(R.uniform(-0.5, 0.5) if over and over[1] else R.uniform(0, 6.28), 4, 'Z') @ Matrix.Rotation(R.uniform(-lean, lean), 4, 'X') @ Matrix.Rotation(R.uniform(-lean, lean), 4, 'Y')
    bm.transform(m)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, -0.08), plane_no=(0, 0, -1), clear_outer=True) # nothing drawn underground
    tmp = bpy.data.meshes.new('t')
    bm.to_mesh(tmp)
    full.from_mesh(tmp)
bmesh.ops.dissolve_limit(full, angle_limit=0.12, verts=full.verts, edges=full.edges)
bmesh.ops.triangulate(full, faces=full.faces)
bmesh.ops.recalc_face_normals(full, faces=full.faces)
me = bpy.data.meshes.new('gres')
full.to_mesh(me)
ob = bpy.data.objects.new('gres', me)
sc.collection.objects.link(ob)
bpy.context.view_layer.objects.active = ob
ob.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(40), island_margin=0.006)
bpy.ops.object.mode_set(mode='OBJECT')
print('TRIANGLES', len(me.polygons))

# --- the skin baked: colour (with its hollows' shade and its worn edges), then the rounded edges' normals
mat = bpy.data.materials.new('rochers')
mat.use_nodes = True
me.materials.append(mat)
N, L = mat.node_tree.nodes, mat.node_tree.links
N.clear()


def node(kind, **kw):
    n = N.new(kind)
    for k, v in kw.items():
        setattr(n, k, v)
    return n


def math_(op, a, b, clamp=True):
    n = node('ShaderNodeMath', operation=op, use_clamp=clamp)
    for i, v in enumerate((a, b)):
        if isinstance(v, (int, float)):
            n.inputs[i].default_value = v
        else:
            L.new(v, n.inputs[i])
    return n.outputs[0]


def mix(kind, fac, a, b):
    n = node('ShaderNodeMix', data_type='RGBA', blend_type=kind)
    for s, v in ((n.inputs[0], fac), (n.inputs[6], a), (n.inputs[7], b)):
        if isinstance(v, (int, float, tuple)):
            s.default_value = v
        else:
            L.new(v, s)
    return n.outputs[2]


def ramp(v, a, b):
    n = node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
    L.new(v, n.inputs[0])
    n.inputs[1].default_value, n.inputs[2].default_value = a, b
    return n.outputs[0]


co = node('ShaderNodeTexCoord')
sc_ = node('ShaderNodeMapping')
sc_.inputs['Scale'].default_value = (1.35, 1.35, 1.35)
sc_.inputs['Rotation'].default_value = (0.3, 0.5, 0.9)
L.new(co.outputs['Object'], sc_.inputs[0])
pic = node('ShaderNodeTexImage', image=bpy.data.images.load(rock), projection='BOX', projection_blend=0.25)
L.new(sc_.outputs[0], pic.inputs[0])
geo = node('ShaderNodeNewGeometry')
bev = node('ShaderNodeBevel', samples=16)
bev.inputs[0].default_value = 0.028
bump = node('ShaderNodeBump')
bump.inputs['Strength'].default_value = 0.55
bump.inputs['Distance'].default_value = 0.03
grey = node('ShaderNodeRGBToBW')
L.new(pic.outputs[0], grey.inputs[0])
L.new(grey.outputs[0], bump.inputs['Height'])
L.new(bev.outputs[0], bump.inputs['Normal'])
dot = node('ShaderNodeVectorMath', operation='DOT_PRODUCT')
L.new(bev.outputs[0], dot.inputs[0])
L.new(geo.outputs['True Normal'], dot.inputs[1])
noise = node('ShaderNodeTexNoise')
noise.inputs['Scale'].default_value = 9
L.new(co.outputs['Object'], noise.inputs['Vector'])
near = node('ShaderNodeAmbientOcclusion', samples=24)
near.inputs['Distance'].default_value = 0.35
edge = math_('MULTIPLY', math_('SUBTRACT', 1, ramp(dot.outputs['Value'], 0.88, 0.995)), math_('MULTIPLY', ramp(noise.outputs[0], 0.35, 0.6), ramp(near.outputs[1], 0.35, 0.75)))
xyz = node('ShaderNodeSeparateXYZ')
L.new(co.outputs['Object'], xyz.inputs[0])
up = node('ShaderNodeSeparateXYZ')
L.new(geo.outputs['True Normal'], up.inputs[0])
# contrast of the picture itself, then its tint: pale warm grey, browner low down where the sand has rubbed off on it
tone = node('ShaderNodeBrightContrast')
L.new(pic.outputs[0], tone.inputs[0])
tone.inputs['Contrast'].default_value = 0.35
tone.inputs['Bright'].default_value = -0.12
isl = node('ShaderNodeTexNoise')
isl.inputs['Scale'].default_value = 1.7
L.new(co.outputs['Object'], isl.inputs['Vector'])
tint = mix('MIX', ramp(isl.outputs[0], 0.4, 0.6), (0.350, 0.228, 0.158, 1), (0.375, 0.212, 0.128, 1))
c = mix('MULTIPLY', 1.0, tone.outputs[0], tint)
# its beds: thin bands lying askew, darker and lighter
beds = node('ShaderNodeMapping')
beds.inputs['Rotation'].default_value = (0.12, 0.3, 0)
beds.inputs['Scale'].default_value = (0.5, 0.5, 8)
L.new(co.outputs['Object'], beds.inputs[0])
band = node('ShaderNodeTexNoise')
band.inputs['Scale'].default_value = 1.6
L.new(beds.outputs[0], band.inputs['Vector'])
c = mix('MULTIPLY', 1.0, c, mix('MIX', ramp(band.outputs[0], 0.38, 0.62), (0.74, 0.70, 0.66, 1), (1.16, 1.14, 1.1, 1)))
c = mix('MULTIPLY', 1.0, c, mix('MIX', ramp(up.outputs[2], -0.2, 0.9), (0.62, 0.58, 0.56, 1), (1.12, 1.12, 1.1, 1)))
c = mix('MIX', math_('MULTIPLY', edge, 0.75), c, (0.66, 0.50, 0.35, 1))
c = mix('MULTIPLY', 1.0, c, mix('MIX', ramp(near.outputs[1], 0.05, 0.8), (0.13, 0.09, 0.07, 1), (1, 1, 1, 1)))
c = mix('MIX', math_('MULTIPLY', math_('SUBTRACT', 1, ramp(xyz.outputs[2], -0.02, 0.13)), 0.55), c, (0.30, 0.19, 0.09, 1))
emit = node('ShaderNodeEmission')
L.new(c, emit.inputs[0])
bsdf = node('ShaderNodeBsdfDiffuse')
L.new(bump.outputs[0], bsdf.inputs['Normal'])
end = node('ShaderNodeOutputMaterial')
sc.render.engine = 'CYCLES'
sc.cycles.samples = 24
sc.render.bake.margin = 8
sc.world = bpy.data.worlds.new('w')
SIZE = {'colour': 1536, 'normal': 1024}
done = {}
# the ground under it, for its hollows only
bpy.ops.mesh.primitive_plane_add(size=60)
floor = bpy.context.object
ob.select_set(True)
floor.select_set(False)
bpy.context.view_layer.objects.active = ob
for name, kind, shader in (('colour', 'EMIT', emit), ('normal', 'NORMAL', bsdf)):
    img = bpy.data.images.new(name, SIZE[name], SIZE[name], float_buffer=False)
    if name == 'normal':
        img.colorspace_settings.name = 'Non-Color'
    t = node('ShaderNodeTexImage', image=img)
    N.active = t
    L.new(shader.outputs[0], end.inputs[0])
    bpy.ops.object.bake(type=kind)
    done[name] = img
N.clear()
b, o = node('ShaderNodeBsdfPrincipled'), node('ShaderNodeOutputMaterial')
b.inputs['Roughness'].default_value = 0.9
a, n, nm = node('ShaderNodeTexImage', image=done['colour']), node('ShaderNodeTexImage', image=done['normal']), node('ShaderNodeNormalMap')
L.new(a.outputs[0], b.inputs['Base Color'])
L.new(n.outputs[0], nm.inputs['Color'])
L.new(nm.outputs[0], b.inputs['Normal'])
L.new(b.outputs[0], o.inputs[0])
bpy.data.objects.remove(floor)

# each form an object of its own, about its own middle
for i, (name, _) in enumerate(FORMS):
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if round(v.co.x / APART) != i], context='VERTS')
    bmesh.ops.translate(bm, vec=(-i * APART, 0, 0), verts=bm.verts)
    part = bpy.data.meshes.new(name)
    bm.to_mesh(part)
    part.materials.append(mat)
    sc.collection.objects.link(bpy.data.objects.new(name, part))
    print('FORM', name, len(part.polygons), [round(v, 2) for v in bpy.data.objects[name].dimensions])
bpy.data.objects.remove(ob)

bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='WEBP', export_image_quality=82, use_selection=True, export_yup=True)

if rest:
    for (name, _), at in zip(FORMS, ((-2.2, 0.9), (1.1, 1.0), (-1.2, -1.5), (1.4, -1.4))):
        bpy.data.objects[name].location = (*at, 0)
    bpy.ops.mesh.primitive_plane_add(size=12)
    s = bpy.data.materials.new('sable')
    s.use_nodes = True
    s.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.55, 0.33, 0.11, 1)
    bpy.context.object.data.materials.append(s)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy, sun.data.angle = 3.6, 0.03
    sun.rotation_euler = (math.radians(38), 0, math.radians(-60))
    sc.collection.objects.link(sun)
    sc.world.use_nodes = True
    sc.world.node_tree.nodes['Background'].inputs[0].default_value = (0.7, 0.8, 1, 1)
    sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.5
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    d = Vector((0.45, -0.75, 1.0)).normalized()
    cam.location = d * 13
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    cam.data.angle = math.radians(24)
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.view_settings.view_transform = 'Standard'
    sc.render.resolution_x, sc.render.resolution_y = 1400, 1000
    sc.cycles.samples = 48
    sc.render.filepath = rest[0]
    bpy.ops.render.render(write_still=True)
