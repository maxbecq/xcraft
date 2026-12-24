"""The desert's fairy chimneys (public/models/cheminees-gres.glb): a tall one, two middling ones (one has lost its slab)
and squat ones, goblin-like. A flat broken slab, darker than the rest, lies askew on a short neck; under it a cone of red
and cream beds flares out in thick folds down to a pale foot, bits of slab lying round it.
Each is modelled fine, then its beds, hollows' shade, light and pale worn edges are baked into one colour and one normal
picture for a light mesh.
blender -b -P tools/blender/cheminees.py -- OUT.glb"""
import bpy, bmesh, math, random, sys
from mathutils import Vector, Matrix, noise

out = sys.argv[sys.argv.index('--') + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
R = random.Random(5)
APART = 6 # all side by side while they are baked
RUST, RED, OCHRE, CREAM = (0.215, 0.066, 0.028), (0.31, 0.100, 0.040), (0.345, 0.150, 0.062), (0.41, 0.225, 0.11)
SLAB = (0.135, 0.070, 0.034)
# How the radius goes with the height (both of 1): a cone with its neck; the same worn to a tip; a squat mass, wide of foot, its top rounded off, hardly pinched.
CONE = [(0, 1.12), (0.06, 1.0), (0.2, 0.80), (0.4, 0.58), (0.6, 0.41), (0.76, 0.29), (0.84, 0.26), (1.0, 0.33)]
BARE = [(0, 1.12), (0.07, 1.0), (0.25, 0.78), (0.5, 0.52), (0.75, 0.31), (0.9, 0.2), (0.97, 0.11), (1.0, 0)]
SQUAT = [(0, 1.24), (0.08, 1.15), (0.25, 1.04), (0.45, 0.95), (0.63, 0.82), (0.8, 0.62), (0.92, 0.38), (0.98, 0.18), (1.0, 0)]
# form: columns (x, y, height, foot's radius, profile, folds, how far its top leans in x and y, triangles),
# slabs (x, y, z, half width, half depth, thickness, lean in x and y, turn)
FORMS = {
    'cheminee_grande': ([(-0.06, 0.02, 1.16, 0.44, CONE, 7, 0.05, 0.02, 210)],
        [(0.0, 0.03, 1.19, 0.33, 0.25, 0.095, 0.10, -0.13, 0.4), (0.03, 0.05, 1.285, 0.21, 0.17, 0.06, 0.10, -0.13, 1.3),
         (0.45, -0.24, 0.06, 0.17, 0.12, 0.07, 0.1, 0.45, 0.8), (0.52, 0.16, 0.025, 0.09, 0.07, 0.05, 0, 0.1, 2), (-0.58, -0.31, 0.02, 0.07, 0.05, 0.05, 0.2, 0, 1)]),
    'cheminee_moyenne': ([(-0.24, 0.04, 0.80, 0.34, CONE, 6, -0.04, 0.02, 160), (0.31, 0.12, 0.62, 0.26, BARE, 5, 0.05, -0.02, 120)],
        [(-0.28, 0.06, 0.80, 0.26, 0.19, 0.08, -0.12, 0.1, 1.9), (0.36, -0.20, 0.07, 0.19, 0.13, 0.065, 0.6, 0.1, 0.3), (0.08, -0.33, 0.02, 0.08, 0.06, 0.05, 0, 0.15, 1), (-0.58, -0.22, 0.02, 0.06, 0.05, 0.045, 0.1, 0, 2)]),
    'cheminee_trapue': ([(-0.04, 0.04, 0.68, 0.38, SQUAT, 5, 0.06, 0.03, 290)],
        [(0.46, -0.22, 0.05, 0.13, 0.10, 0.11, 0.1, 0.3, 0.5), (-0.50, -0.24, 0.02, 0.07, 0.05, 0.05, 0.2, 0, 1), (0.22, -0.38, 0.015, 0.05, 0.04, 0.04, 0, 0, 2)]),
}


def smooth(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    return tuple(p + (q - p) * t for p, q in zip(a, b))


def beds(seed, count):
    """The beds from foot to top: where each ends, how hard it is (it stands out), its colour."""
    r, z, res = random.Random(seed), 0, []
    kinds = [(RED, 0.6), (OCHRE, 0.85), (RUST, 0.2), (RED, 0.7), (CREAM, 0.95), (RED, 0.45), (OCHRE, 0.7), (RUST, 0.3), (RED, 0.5)]
    k = r.randrange(len(kinds))
    while z < 1.2:
        colour, hard = kinds[k % len(kinds)]
        z += r.uniform(0.35, 2.0) / count * (0.35 if colour is CREAM else 1)
        res.append((z, hard, colour))
        k += 1
    return res


def column(ox, oy, h, foot, prof, folds, lx, ly, _, seed):
    n, m = 132, 120
    r = random.Random(seed)
    angles = sorted((k + r.uniform(-0.32, 0.32)) / folds * math.tau for k in range(folds))
    squat = prof is SQUAT
    blocks = [(r.uniform(-0.07, 0.07), r.uniform(0.80, 1.12)) for _ in angles] # a squat pile's: how far its joints are set up or down, how thick
    faces_ = [[((k + r.uniform(-0.3, 0.3)) / 6 * math.tau, r.uniform(0.74, 1.0)) for k in range(6)] for _ in range(2)] # its flat broken sides, under the pinch and over it
    layers = beds(seed, 7 if squat else 11)
    verts, cols, faces = [], [], []
    for j in range(m + 1):
        t = j / m
        for i in range(n):
            th = i / n * math.tau
            grow = 1
            dx, dy = math.cos(th), math.sin(th)
            # thick folds with sharp creases between them, wandering down the slope, fading towards the neck
            w = th + 0.35 * noise.noise(Vector((dx, dy, t * 2.2 + seed)))
            gaps = [abs((w - q + math.pi) % math.tau - math.pi) for q in angles]
            near = min(gaps) / (math.pi / folds)
            u = t
            if squat: # each sector swells at its own height and by its own measure
                up, thick = blocks[gaps.index(min(gaps))]
                hold = 1 - smooth(0.6, 1.0, near)
                u, grow = t + up * hold * math.sin(math.pi * t), 1 + (thick - 1) * hold
            a = next(k for k in range(len(prof) - 1) if u <= prof[k + 1][0] or k == len(prof) - 2)
            (z0, r0), (z1, r1) = prof[a], prof[a + 1]
            base = grow * (r0 + (r1 - r0) * (smooth(z0, z1, u) if squat else (u - z0) / (z1 - z0)))
            if squat: # pinched on one side, hardly on the other; longer than it is wide
                pinch = math.exp(-((t - 0.27 - 0.05 * dy) / 0.11) ** 2)
                base *= 1 - 0.09 * pinch * smooth(-0.2, 1, 0.8 * dx - 0.6 * dy) + 0.05 * pinch * smooth(0, 1, -dx)
                flat = [min(1.12, min(d / max(0.2, math.cos(th - q)) for q, d in side)) for side in faces_]
                base *= (1 + 0.16 * dx * dx) * lerp((flat[0],), (flat[1],), smooth(0.28, 0.4, t))[0]
            p = Vector((dx * base * 1.6 + seed * 3.1, dy * base * 1.6, t * 2.4))
            fold = math.sqrt(max(0, 1 - min(1, near) ** 2)) - 0.72
            deep = (0.16 * (1 - smooth(0.5, 0.95, t)) if squat else 0.26 * (1 - t) ** 0.7 + 0.05) * base
            # the beds, a little aslant and uneven: hard ones stand out, soft ones are eaten away
            s = t + 0.05 * dx - 0.03 * dy + 0.045 * noise.noise(p * 1.3) + 0.008 * noise.noise(p * 5)
            b = next(i for i, (z, *_) in enumerate(layers) if s < z or i == len(layers) - 1)
            z, hard, colour = layers[b]
            lo = layers[b - 1][0] if b else 0
            groove = 1 - smooth(0, 0.008, min(abs(z - s), abs(s - lo)))
            rad = foot * (base + fold * deep + (hard - 0.55) * (0.03 if squat else 0.075) * min(1, base * 2) - groove * (0.010 if squat else 0.028) + (0.05 if squat else 0.10) * base * noise.noise(p * 1.1) + 0.022 * noise.noise(p * 7))
            rad = max(0, rad) if prof[a + 1][1] or t < 1 else 0
            zed = h * t - 0.08 * (1 - t)
            verts.append((ox + APART * seed_at[seed] + dx * rad + lx * t, oy + dy * rad + ly * t, zed))
            # the beds' colours fail in broad patches, where one even red-ochre runs through them
            worn = smooth(-0.12, 0.28, noise.noise(p * 1.7 + Vector((9, 0, 0))))
            c = lerp(lerp(colour, lerp(RED, OCHRE, 0.45), 0.18 + 0.67 * worn), RUST, groove * (0.6 - 0.45 * worn))
            if not squat: # the pale foot the red stands on
                c = lerp(lerp(CREAM, OCHRE, 0.45), c, smooth(0.13, 0.19, t + 0.06 * noise.noise(p * 2.5)))
            cols.append((*c, 1))
    for j in range(m):
        for i in range(n):
            k = (i + 1) % n
            faces.append((j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i))
    if prof[-1][1]:
        faces.append(tuple(m * n + i for i in range(n)))
    else: # closed to one point
        faces = [f for f in faces if f[2] < m * n] + [(((m - 1) * n + i), (m - 1) * n + (i + 1) % n, m * n) for i in range(n)]
        verts, cols = verts[:m * n + 1], cols[:m * n + 1]
    return mesh('col', verts, faces, cols)


def mesh(name, verts, faces, cols):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    at = me.color_attributes.new('col', 'FLOAT_COLOR', 'POINT')
    for d, c in zip(at.data, cols):
        d.color = c
    ob = bpy.data.objects.new(name, me)
    sc.collection.objects.link(ob)
    return ob


def slab(x, y, z, w, d, h, ax, ay, turn, at):
    """A flat broken plate: an uneven many-sided outline, its flanks undercut, a corner or two snapped off."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=4)
    cuts = [(Vector((0, 0, 0.5)), Vector((R.uniform(-0.05, 0.05), R.uniform(-0.05, 0.05), 1))), (Vector((0, 0, -0.5)), Vector((0, 0, -1)))]
    n = 7
    for k in range(n):
        a = (k + R.uniform(-0.3, 0.3)) / n * math.tau
        cuts.append((Vector((math.cos(a), math.sin(a), 0)) * R.uniform(0.74, 1.0), Vector((math.cos(a), math.sin(a), R.uniform(-0.45, 0.12)))))
    for _ in range(2): # snapped corners, seen from above
        a = R.uniform(0, math.tau)
        cuts.append((Vector((math.cos(a) * 0.86, math.sin(a) * 0.86, 0.35)), Vector((math.cos(a), math.sin(a), 0.9))))
    for co, no in cuts:
        cut = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no.normalized(), clear_outer=True)
        bmesh.ops.contextual_create(bm, geom=[e for e in cut['geom_cut'] if isinstance(e, bmesh.types.BMEdge)])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.05)
    hull = bmesh.new()
    for v in bm.verts:
        hull.verts.new(v.co)
    bmesh.ops.convex_hull(hull, input=hull.verts)
    bmesh.ops.delete(hull, geom=[v for v in hull.verts if not v.link_faces], context='VERTS')
    bm.free()
    bmesh.ops.dissolve_limit(hull, angle_limit=0.12, verts=hull.verts, edges=hull.edges)
    hull.transform(Matrix.Translation((x + at * APART, y, z)) @ Matrix.Rotation(ax, 4, 'X') @ Matrix.Rotation(ay, 4, 'Y') @ Matrix.Rotation(turn, 4, 'Z') @ Matrix.Diagonal((w, d, h, 1)))
    me = bpy.data.meshes.new('slab')
    hull.to_mesh(me)
    hull.free()
    ob = mesh('slab', [v.co[:] for v in me.vertices], [tuple(p.vertices) for p in me.polygons], [(*SLAB, 0)] * len(me.vertices))
    return ob


fine, light, seed_at, seed = [], [], {}, 0
for at, (name, (columns, slabs)) in enumerate(FORMS.items()):
    for c in columns:
        seed += 1
        seed_at[seed] = at
        ob = column(*c, seed)
        for p in ob.data.polygons:
            p.use_smooth = True
        fine.append(ob)
        low = ob.copy()
        low.data = ob.data.copy()
        sc.collection.objects.link(low)
        mod = low.modifiers.new('d', 'DECIMATE')
        mod.ratio = c[8] / (len(ob.data.polygons) * 2)
        light.append(low)
    for s in slabs:
        ob = slab(*s, at)
        fine.append(ob)
        low = ob.copy()
        low.data = ob.data.copy()
        sc.collection.objects.link(low)
        light.append(low)

bpy.ops.object.select_all(action='DESELECT')
for o in light:
    o.select_set(True)
bpy.context.view_layer.objects.active = light[0]
bpy.ops.object.convert(target='MESH')
bpy.ops.object.join()
ob = bpy.context.object
me = ob.data
bm = bmesh.new()
bm.from_mesh(me)
bmesh.ops.triangulate(bm, faces=bm.faces)
bm.to_mesh(me)
bm.free()
me.color_attributes.remove(me.color_attributes['col'])
for p in me.polygons:
    p.use_smooth = True
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.006)
bpy.ops.object.mode_set(mode='OBJECT')
me.set_sharp_from_angle(angle=math.radians(50))
print('TRIANGLES', len(me.polygons))

# --- the skin
mat = bpy.data.materials.new('cheminees-fines')
mat.use_nodes = True
N, L = mat.node_tree.nodes, mat.node_tree.links
N.clear()


def node(kind, **kw):
    n = N.new(kind)
    for k, v in kw.items():
        setattr(n, k, v)
    return n


def math_(op, a, b):
    n = node('ShaderNodeMath', operation=op, use_clamp=True)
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
geo = node('ShaderNodeNewGeometry')


def noise_(scale, detail=4):
    n = node('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value, n.inputs['Detail'].default_value = scale, detail
    L.new(co.outputs['Object'], n.inputs['Vector'])
    return n.outputs[0]


def grey(lo, hi):
    return (lo, lo, lo, 1), (hi, hi, hi, 1)


col = node('ShaderNodeVertexColor', layer_name='col') # its alpha: 1 on the columns, 0 on the slabs
near = node('ShaderNodeAmbientOcclusion', samples=16)
near.inputs['Distance'].default_value = 0.32
xyz, up = node('ShaderNodeSeparateXYZ'), node('ShaderNodeSeparateXYZ')
L.new(co.outputs['Object'], xyz.inputs[0])
L.new(geo.outputs['Normal'], up.inputs[0])
bev = node('ShaderNodeBevel', samples=8)
bev.inputs[0].default_value = 0.028
dot = node('ShaderNodeVectorMath', operation='DOT_PRODUCT')
L.new(bev.outputs[0], dot.inputs[0])
L.new(geo.outputs['True Normal'], dot.inputs[1])
open_ = ramp(near.outputs[1], 0.35, 0.8)
worn = math_('MAXIMUM', math_('SUBTRACT', 1, ramp(dot.outputs['Value'], 0.8, 0.99)), math_('MULTIPLY', ramp(geo.outputs['Pointiness'], 0.52, 0.62), col.outputs[1])) # a slab's few corners say nothing
edge = math_('MULTIPLY', worn, math_('MULTIPLY', ramp(noise_(12), 0.36, 0.6), open_))
# on the columns the pale line fails in broad patches and stays faint, or it rings them evenly at each bed
edge = math_('MULTIPLY', edge, math_('SUBTRACT', 1, math_('MULTIPLY', col.outputs[1], math_('SUBTRACT', 1, math_('MULTIPLY', ramp(noise_(3.2, 2), 0.46, 0.64), 0.6)))))
crack = node('ShaderNodeTexVoronoi', feature='DISTANCE_TO_EDGE') # a few thin ones
crack.inputs['Scale'].default_value = 4.2
warp = node('ShaderNodeVectorMath', operation='ADD')
wob = node('ShaderNodeTexNoise')
wob.inputs['Scale'].default_value = 5
L.new(co.outputs['Object'], wob.inputs['Vector'])
wsc = node('ShaderNodeVectorMath', operation='SCALE')
wsc.inputs['Scale'].default_value = 0.22
L.new(wob.outputs[1], wsc.inputs[0])
L.new(co.outputs['Object'], warp.inputs[0])
L.new(wsc.outputs[0], warp.inputs[1])
L.new(warp.outputs[0], crack.inputs['Vector'])
split = math_('MULTIPLY', math_('SUBTRACT', 1, ramp(crack.outputs[0], 0.004, 0.022)), ramp(noise_(3), 0.54, 0.62))
e = mix('MULTIPLY', 1.0, col.outputs[0], mix('MIX', ramp(noise_(5), 0.3, 0.7), (0.76, 0.72, 0.70, 1), (1.2, 1.18, 1.12, 1)))
e = mix('MULTIPLY', 1.0, e, mix('MIX', ramp(noise_(60, 3), 0.3, 0.7), *grey(0.74, 1.22)))
e = mix('MULTIPLY', 1.0, e, mix('MIX', ramp(up.outputs[2], -0.35, 0.9), (0.60, 0.54, 0.54, 1), (1.22, 1.18, 1.12, 1))) # the light from above
e = mix('MULTIPLY', 0.7, e, mix('MIX', split, (1, 1, 1, 1), (0.25, 0.18, 0.15, 1)))
e = mix('MIX', math_('MULTIPLY', edge, 0.62), e, (0.80, 0.55, 0.32, 1))
e = mix('MULTIPLY', 1.0, e, mix('MIX', ramp(near.outputs[1], 0.08, 0.85), (0.30, 0.21, 0.17, 1), (1, 1, 1, 1)))
e = mix('MIX', math_('MULTIPLY', math_('SUBTRACT', 1, ramp(xyz.outputs[2], -0.02, 0.09)), 0.6), e, (0.36, 0.22, 0.10, 1)) # sand blown on its foot
bump = node('ShaderNodeBump')
bump.inputs['Strength'].default_value, bump.inputs['Distance'].default_value = 0.6, 0.03
L.new(math_('SUBTRACT', noise_(24, 6), math_('MULTIPLY', split, 0.5)), bump.inputs['Height'])
L.new(bev.outputs[0], bump.inputs['Normal'])
emit, bsdf, end = node('ShaderNodeEmission'), node('ShaderNodeBsdfDiffuse'), node('ShaderNodeOutputMaterial')
L.new(e, emit.inputs[0])
L.new(bump.outputs[0], bsdf.inputs['Normal'])
for o in fine:
    o.data.materials.clear()
    o.data.materials.append(mat)

skin = bpy.data.materials.new('cheminees')
skin.use_nodes = True
me.materials.clear()
me.materials.append(skin)
SN, SL = skin.node_tree.nodes, skin.node_tree.links
sc.render.engine = 'CYCLES'
sc.cycles.samples = 16
sc.render.bake.margin = 8
sc.render.bake.use_clear = False
sc.render.bake.use_selected_to_active = True
sc.render.bake.cage_extrusion = 0.05
sc.render.bake.max_ray_distance = 0.12
sc.world = bpy.data.worlds.new('w')
bpy.ops.mesh.primitive_plane_add(size=60) # the ground, for its hollows only
floor = bpy.context.object
bpy.ops.object.select_all(action='DESELECT')
for o in fine:
    o.select_set(True)
ob.select_set(True)
bpy.context.view_layer.objects.active = ob
ob.visible_diffuse = ob.visible_shadow = ob.visible_camera = ob.visible_glossy = False
done = {}
for name, kind, shader, size in (('colour', 'EMIT', emit, 1024), ('normal', 'NORMAL', bsdf, 1024)):
    img = bpy.data.images.new(name, size, size)
    img.generated_color = (0.45, 0.27, 0.16, 1) if name == 'colour' else (0.5, 0.5, 1, 1) # where no ray lands
    if name == 'normal':
        img.colorspace_settings.name = 'Non-Color'
    t = SN.new('ShaderNodeTexImage')
    t.image = img
    SN.active = t
    L.new(shader.outputs[0], end.inputs[0])
    bpy.ops.object.bake(type=kind)
    done[name] = img
SN.clear()
b, o = SN.new('ShaderNodeBsdfPrincipled'), SN.new('ShaderNodeOutputMaterial')
b.inputs['Roughness'].default_value = 0.9
a, n, nm = SN.new('ShaderNodeTexImage'), SN.new('ShaderNodeTexImage'), SN.new('ShaderNodeNormalMap')
a.image, n.image = done['colour'], done['normal']
SL.new(a.outputs[0], b.inputs['Base Color'])
SL.new(n.outputs[0], nm.inputs['Color'])
SL.new(nm.outputs[0], b.inputs['Normal'])
SL.new(b.outputs[0], o.inputs[0])
for x in [floor, *fine]:
    bpy.data.objects.remove(x)

# each form an object of its own, about its own middle
for i, name in enumerate(FORMS):
    part = me.copy()
    part.name = name
    bm = bmesh.new()
    bm.from_mesh(part)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if round(v.co.x / APART) != i], context='VERTS')
    bmesh.ops.translate(bm, vec=(-i * APART, 0, 0), verts=bm.verts)
    bm.to_mesh(part)
    sc.collection.objects.link(bpy.data.objects.new(name, part))
    print('FORM', name, len(part.polygons), [round(v, 2) for v in bpy.data.objects[name].dimensions])
bpy.data.objects.remove(ob)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='WEBP', export_image_quality=82, use_selection=True, export_yup=True)
