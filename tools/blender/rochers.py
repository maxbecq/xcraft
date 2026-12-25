"""The desert's angular rocks (public/models/rochers-gres.glb): a big leaning block, a heap, a low group, small stones
and an outcrop of pointed rock.
The big block is kept corner for corner; the others are convex stones cut by many uneven planes (faces of
five to seven sides, none square), pointed or flat, half sunk into each other. Their worn pale edges, dark hollows, grain
and thin cracks are baked into one colour and one normal picture for all.
blender -b -P tools/blender/rochers.py -- STONE_PICTURE OUT.glb [PREVIEW.png] [--glace|--etrange|--lune]
--glace: the ice planet's (public/models/rochers-glace.glb), the same stones in ice and frozen slate under snow.
--etrange: the strange world's (public/models/rochers-etrange.glb), in its ground's own cracked blue slate, its dust on what
looks up and drifted round the foot (STONE_PICTURE: the ground's cracks, before they are lit).
--lune: the Moon's (public/models/rochers-lune.glb), the same stones in grey rock, pale dust on what looks up."""
import bpy, bmesh, math, random, sys
from mathutils import Vector, Matrix

ICE = '--glace' in sys.argv
STRANGE = '--etrange' in sys.argv
MOON = '--lune' in sys.argv
stone_rock, out, *rest = [a for a in sys.argv[sys.argv.index('--') + 1:] if a not in ('--glace', '--etrange', '--lune')]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
R = random.Random(11)

# The big block's stones, each by its corners.
BLOC = [
    [(-1.004, -.357, -.08), (-.883, -.386, -.08), (-.746, .787, -.08), (-.584, -.31, 1.161), (-.53, .911, -.08), (-.479, .304, 1.061), (-.277, -.337, 1.554), (-.24, .877, -.08), (-.237, .308, 1.343), (-.112, .146, 1.569), (-.058, .481, 1.185), (.375, -.596, .705), (.377, .211, 1.596), (.378, .385, 1.383), (.411, -.499, 1.588), (.412, -.328, -.08), (.594, -.365, .026), (.676, -.079, -.08), (.701, -.228, .006), (.717, -.103, 1.61), (.763, .658, -.08), (.84, .041, 1.308), (.872, .018, .314), (.876, .469, .856), (.986, .519, .426)],
    [(.079, -.019, -.08), (.191, .104, -.08), (.214, -.064, .283), (.279, -.38, -.08), (.352, -.416, -.08), (.531, -.349, .8), (.549, .3, -.08), (.707, -.045, 1.012), (.721, -.559, .147), (.771, -.493, .658), (.779, .184, 1.032), (.939, .269, 1.043), (.99, .421, -.034), (.99, .426, -.08), (.996, -.432, -.08), (1.058, .143, 1.036), (1.081, .05, 1.029), (1.09, .191, .553), (1.172, -.243, .787), (1.191, -.272, .659), (1.227, -.019, -.08), (1.289, -.272, -.08), (1.29, -.277, -.08)],
    [(-1.284, -.293, .663), (-1.268, -.311, .293), (-1.219, -.13, -.08), (-1.216, .097, .622), (-1.187, .192, .361), (-1.18, -.37, .682), (-1.156, .241, -.08), (-1.125, -.412, .64), (-.99, -.515, .452), (-.904, .14, .438), (-.815, -.639, -.059), (-.8, -.272, .73), (-.799, -.643, -.08), (-.763, -.235, .733), (-.682, -.662, -.08), (-.646, -.664, -.014), (-.618, -.628, .219), (-.505, -.227, .599), (-.493, -.347, .524), (-.463, -.416, .429), (-.352, -.281, -.08), (-.322, .073, .281), (-.192, -.072, -.08), (-.166, .094, -.08)],
    [(-.375, -.616, -.08), (-.359, -.611, .012), (-.264, -.867, -.08), (-.242, -.769, .255), (-.189, -.856, .333), (-.183, -.533, .184), (-.167, -.921, .299), (-.162, -.727, .34), (-.125, -.738, .386), (-.071, -1.027, .239), (-.052, -1.084, -.08), (.02, -.693, .391), (.041, -.973, .252), (.048, -.473, .378), (.135, -.999, -.08), (.202, -.357, .198), (.209, -.399, .382), (.215, -.344, -.08), (.216, -.822, .303), (.225, -.435, .385), (.294, -.926, -.076), (.364, -.719, .281), (.413, -.77, -.08), (.436, -.82, -.075)],
    [(.9, .062, .063), (.912, .075, .23), (.988, .33, .02), (.995, .014, -.08), (1.003, .365, .08), (1.071, .457, .076), (1.087, .437, -.08), (1.104, .459, -.08), (1.125, .429, .154), (1.131, .264, .309), (1.139, -.037, -.08), (1.147, -.008, .242), (1.179, .319, .314), (1.185, -.031, .143), (1.195, -.056, -.072), (1.236, .295, .323), (1.251, .414, -.08), (1.252, .265, .326), (1.329, .157, .308), (1.341, .359, .159), (1.374, .162, .252), (1.375, .093, .118), (1.404, .088, -.047), (1.469, .332, .048), (1.488, .337, -.044)],
    [(-.699, -.831, .054), (-.69, -.829, -.053), (-.63, -.721, .083), (-.612, -.893, .127), (-.606, -.689, .035), (-.595, -.682, -.041), (-.547, -.692, .137), (-.512, -.664, .114), (-.508, -.655, -.033), (-.506, -.67, .141), (-.483, -.977, .137), (-.467, -.974, -.035), (-.461, -.699, .145), (-.377, -.812, .15), (-.337, -.769, .004), (-.334, -.768, -.019)],
    [(.506, -.816, .041), (.52, -.809, .011), (.587, -.754, -.06), (.596, -.698, .113), (.627, -.921, .062), (.648, -.884, -.025), (.664, -.652, .001), (.673, -.869, -.049), (.703, -.886, .115), (.718, -.889, .039), (.745, -.83, .149), (.754, -.863, -.01), (.813, -.784, .038)],
    [(-1.459, .11, .028), (-1.407, .153, .166), (-1.31, .251, .135), (-1.307, .264, -.077), (-1.275, -.077, .018), (-1.27, -.072, .032), (-1.263, .039, .184), (-1.253, .209, -.08), (-1.245, .2, -.08), (-1.245, .201, -.08), (-1.245, .317, .09), (-1.234, -.035, -.01), (-1.148, .095, .123), (-1.131, .062, .055), (-1.114, .184, .083), (-1.113, .083, .015), (-1.102, .122, .01)],
]
# x, y, half width, half depth, height, how much its top narrows: a few big ones, pointed, then ever smaller, some flat.
HEAP = [
    (-0.12, 0.16, 0.56, 0.46, 1.12, 0.38), (0.42, 0.06, 0.44, 0.38, 0.82, 0.3), (-0.62, 0.06, 0.40, 0.34, 0.66, 0.3), (0.12, -0.30, 0.38, 0.28, 0.54, 0.3),
    (-0.34, -0.34, 0.27, 0.23, 0.48, 0.2), (0.78, -0.08, 0.26, 0.23, 0.52, 0.45), (-0.88, -0.10, 0.21, 0.18, 0.36, 0.2), (0.50, 0.46, 0.29, 0.22, 0.42, 0.1), (-0.40, 0.50, 0.27, 0.20, 0.44, 0.4),
    (0.54, -0.42, 0.23, 0.16, 0.26, 0), (-0.66, -0.44, 0.15, 0.12, 0.22, 0.3), (1.02, 0.20, 0.16, 0.13, 0.26, 0.4), (-0.06, -0.60, 0.14, 0.11, 0.17, 0), (0.92, -0.36, 0.10, 0.08, 0.13, 0.2), (-1.04, 0.22, 0.11, 0.09, 0.15, 0),
    (0.26, -0.68, 0.07, 0.05, 0.09, 0), (-1.17, -0.28, 0.06, 0.05, 0.09, 0.3), (1.20, -0.06, 0.05, 0.04, 0.07, 0), (-0.40, -0.70, 0.05, 0.04, 0.06, 0), (0.72, -0.62, 0.05, 0.04, 0.07, 0.3), (0.90, 0.50, 0.08, 0.06, 0.10, 0), (-0.84, 0.46, 0.08, 0.06, 0.11, 0.2),
]
LOW = [
    (-0.18, 0.10, 0.47, 0.34, 0.66, 0.35), (0.32, -0.04, 0.32, 0.25, 0.52, 0.5), (-0.60, -0.12, 0.25, 0.18, 0.26, 0), (0.08, -0.36, 0.21, 0.15, 0.24, 0.2), (0.66, 0.16, 0.16, 0.12, 0.20, 0.3),
    (-0.40, -0.46, 0.10, 0.08, 0.12, 0), (0.50, -0.42, 0.07, 0.06, 0.09, 0.3),
]
SMALL = [
    (-0.10, 0.06, 0.22, 0.16, 0.30, 0.45), (0.18, -0.10, 0.15, 0.10, 0.13, 0), (-0.34, -0.12, 0.09, 0.07, 0.13, 0.3),
    (0.04, -0.28, 0.05, 0.04, 0.06, 0), (0.42, 0.14, 0.06, 0.05, 0.08, 0.3),
]
# Pointed rock rising out of the sand, all of one mass, its length along the cliff (which stands towards +x); two more
# figures: how far its top is set over, along x and y (in heights).
CROP = [
    (-0.25, 0.00, 0.72, 1.15, 1.15, 0.4, 0, 0), (-0.62, 0.25, 0.56, 0.78, 0.72, 0.4, 0, 0),
    (-0.22, -0.22, 0.58, 0.66, 2.35, 0.78, -0.04, -0.14), (-0.10, 0.50, 0.52, 0.60, 1.9, 0.78, -0.05, 0.2), (-0.55, -0.74, 0.40, 0.48, 1.4, 0.76, -0.14, -0.28),
    (-0.78, 0.16, 0.36, 0.42, 1.2, 0.76, -0.22, 0.05), (-0.25, 1.05, 0.34, 0.40, 1.1, 0.74, -0.1, 0.34), (-1.05, -0.30, 0.22, 0.26, 0.55, 0.6, -0.25, 0), (-1.00, 0.72, 0.20, 0.24, 0.45, 0.6, -0.25, 0.2),
]
# Massive rounded stones split in two, one or two a group: x, y, half width, half depth, height, the split's way (radians).
SPLIT = {'gres_tas': [(0.66, -0.34, 0.37, 0.27, 0.46, 1.2), (-0.84, 0.30, 0.31, 0.25, 0.42, 1.9)], 'gres_groupe': [(0.56, 0.32, 0.31, 0.23, 0.38, 1.0)]}
# The rounded heap in the old mesa's stead (same width on the ground): x, y, half width, half depth, height, the split's
# way (none: whole) and how far that split lies over, the stone's own lean.
ROUND = [
    (-0.20, 0.22, 0.44, 0.52, 1.02, None, 0, -0.22), (0.26, -0.28, 0.54, 0.38, 0.68, 0.2, 0.2, 0.10), (-0.54, -0.36, 0.27, 0.33, 0.44, None, 0, -0.1),
    (0.50, 0.36, 0.28, 0.35, 0.50, None, 0, 0.2), (-0.10, -0.70, 0.15, 0.11, 0.17, None, 0, 0.2), (0.77, 0.06, 0.08, 0.09, 0.12, None, 0, 0),
]
GRAVEL = {'gres_tas': (12, 1.28, 0.86), 'gres_groupe': (6, 0.95, 0.66), 'gres_pierres': (5, 0.5, 0.42), 'gres_pointes': (10, 1.4, 1.5), 'gres_ronds': (3, 0.86, 0.84)} # how many, how far out
FORMS = [('gres_tas', HEAP), ('gres_bloc', BLOC), ('gres_groupe', LOW), ('gres_pierres', SMALL), ('gres_pointes', CROP), ('gres_ronds', [])] # the last laid on its own, below
APART = 6 # all side by side while they are baked


def closed(bm):
    """The hull of its corners, built anew: no face left out."""
    out = bmesh.new()
    for v in bm.verts:
        out.verts.new(v.co)
    bmesh.ops.convex_hull(out, input=out.verts)
    bmesh.ops.delete(out, geom=[v for v in out.verts if not v.link_faces], context='VERTS')
    bm.free()
    return out


def corners(points):
    bm = bmesh.new()
    for p in points:
        bm.verts.new(p)
    return closed(bm)


def slice_(bm, co, no):
    cut = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no, clear_outer=True)
    bmesh.ops.contextual_create(bm, geom=[e for e in cut['geom_cut'] if isinstance(e, bmesh.types.BMEdge)])


def stone(w, d, h, point, ox=None, oy=0):
    """Planes from all sides, unevenly near: faces of five to seven sides. Then a few corners broken off."""
    n = 9 if ox is not None else 13 if w > 0.3 else 11 if w > 0.12 else 8 if w > 0.04 else 5
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=6)
    turn = R.uniform(0, 6.28)
    for k in range(n):
        z = 1 - (2 * k + 1) / n
        a = turn + k * 2.39996
        v = Vector((math.sqrt(1 - z * z) * math.cos(a), math.sqrt(1 - z * z) * math.sin(a), z)) + Vector([R.gauss(0, 0.2) for _ in range(3)])
        slice_(bm, v.normalized() * R.uniform(0.6, 1.0), v.normalized())
    for _ in range(3 if w > 0.2 else 0):
        bm.verts.ensure_lookup_table()
        v = R.choice(bm.verts).co.copy()
        slice_(bm, v * R.uniform(0.8, 0.9), (v.normalized() + Vector([R.gauss(0, 0.3) for _ in range(3)])).normalized())
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.16) # no sliver faces
    for v in bm.verts:
        t = min(1, max(0, v.co.z * 0.5 + 0.5))
        k = 1.08 - point * t
        v.co = Vector((v.co.x * w * k + (point * 0.12 if ox is None else ox) * h * t, v.co.y * d * k + oy * h * t, v.co.z * h * 0.55))
    return closed(bm)


def split(w, d, h, way, over=0.18, n=17, uneven=0.12, near=0.82, gap=0.035):
    """A rounded stone, its two halves a crack apart, one sunk a little and turned."""
    whole = bmesh.new()
    bmesh.ops.create_cube(whole, size=6)
    for k in range(n):
        z = 1 - (2 * k + 1) / n
        v = Vector((math.sqrt(1 - z * z) * math.cos(k * 2.39996), math.sqrt(1 - z * z) * math.sin(k * 2.39996), z)) + Vector([R.gauss(0, uneven) for _ in range(3)])
        slice_(whole, v.normalized() * R.uniform(near, 1.0), v.normalized())
    bmesh.ops.remove_doubles(whole, verts=whole.verts, dist=0.2)
    whole = closed(whole)
    for _ in range(2 if near > 0.9 else 0): # a pebble: its furthest corners worn down
        v = max(whole.verts, key=lambda v: v.co.length).co.copy()
        slice_(whole, v.normalized() * 1.03, v.normalized())
        whole = closed(whole)
    if way is None:
        whole.transform(Matrix.Diagonal((w, d, h * 0.62, 1)))
        return [whole]
    no = Vector((math.cos(way), math.sin(way), over)).normalized()
    out = []
    for side in (1, -1):
        half = whole.copy()
        slice_(half, no * (0.15 + side * gap), -no * side)
        half = closed(half)
        half.transform(Matrix.Diagonal((w, d, h * 0.62, 1)) @ Matrix.Translation((0, 0, -0.1 if side > 0 else 0)) @ Matrix.Rotation(0.07 * side, 4, 'Z'))
        out.append(half)
    whole.free()
    return out


full = bmesh.new()


def lay(bm):
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, -0.079), plane_no=(0, 0, -1), clear_outer=True) # nothing drawn underground
    tmp = bpy.data.meshes.new('t')
    bm.to_mesh(tmp)
    full.from_mesh(tmp)


for i, (_, blocks) in enumerate(FORMS):
    for b in blocks:
        if blocks is BLOC:
            bm = corners(b)
            bm.transform(Matrix.Translation((i * APART, 0, 0)))
        else:
            x, y, w, d, h, point, *over = b
            bm = stone(w, d, h, point, *over)
            lean = 0.05 if over else 0.14 if w > 0.35 else 0.35
            bm.transform(Matrix.Translation((x + i * APART, y, h * 0.24)) @ Matrix.Rotation(R.uniform(-lean, lean), 4, 'X') @ Matrix.Rotation(R.uniform(-lean, lean), 4, 'Y') @ Matrix.Rotation(R.uniform(-0.3, 0.3) if over else R.uniform(0, 6.28), 4, 'Z'))
        lay(bm)
R.seed(12) # whatever the forms above drew
for i, (name, _) in enumerate(FORMS):
    for x, y, w, d, h, way in SPLIT.get(name, []):
        for bm in split(w, d, h, way):
            bm.transform(Matrix.Translation((x + i * APART, y, h * 0.36)))
            lay(bm)
    many, far, deep = GRAVEL.get(name, (0, 0, 0))
    for _ in range(many):
        a, k, w = R.uniform(0, 6.28), R.uniform(0.72, 1.05), R.uniform(0.018, 0.038)
        bm = stone(w * 1.2, w, w * 1.6, 0.1)
        bm.transform(Matrix.Translation((i * APART + math.cos(a) * far * k, math.sin(a) * deep * k, w * 0.3)) @ Matrix.Rotation(R.uniform(0, 6.28), 4, 'Z'))
        lay(bm)
for x, y, w, d, h, way, over, lean in ROUND:
    for bm in split(w, d, h, way, over, 18 if w > 0.25 else 8, 0.08, 0.92, 0.022):
        bm.transform(Matrix.Translation((x + (len(FORMS) - 1) * APART, y, h * 0.36)) @ Matrix.Rotation(lean, 4, 'Y') @ Matrix.Rotation(-lean / 2, 4, 'X'))
        lay(bm)
bmesh.ops.dissolve_limit(full, angle_limit=0.12, verts=full.verts, edges=full.edges)
bmesh.ops.triangulate(full, faces=full.faces)
bmesh.ops.recalc_face_normals(full, faces=full.faces)
PEBBLES = (len(FORMS) - 1.5) * APART
for g in full.edges:
    g.smooth = g.calc_face_angle(4) < 1.15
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
geo = node('ShaderNodeNewGeometry')
near = node('ShaderNodeAmbientOcclusion', samples=24)
near.inputs['Distance'].default_value = 0.35
xyz = node('ShaderNodeSeparateXYZ')
L.new(co.outputs['Object'], xyz.inputs[0])
up = node('ShaderNodeSeparateXYZ')
# the tint: pale warm grey, browner in patches
isl = node('ShaderNodeTexNoise')
isl.inputs['Scale'].default_value = 1.7
L.new(co.outputs['Object'], isl.inputs['Vector'])
tint = mix('MIX', ramp(isl.outputs[0], 0.4, 0.6), (0.350, 0.228, 0.158, 1), (0.375, 0.212, 0.128, 1))

# --- the skin: a picture without direction, a fine grain, broad pale edges
pic2 = node('ShaderNodeTexImage', image=bpy.data.images.load(stone_rock), projection='BOX', projection_blend=0.3)
sc2 = node('ShaderNodeMapping')
sc2.inputs['Scale'].default_value = (1.7, 1.7, 1.7)
sc2.inputs['Rotation'].default_value = (0.7, 0.3, 0.4)
L.new(co.outputs['Object'], sc2.inputs[0])
# on the big block laid once, whole: repeated, the picture's own broken border drew a regular lattice across its broad faces
once = node('ShaderNodeMapping')
once.inputs['Scale'].default_value = (0.28, 0.28, 0.28)
once.inputs['Location'].default_value = (0.5 - APART * 0.28, 0.5, 0.3)
L.new(co.outputs['Object'], once.inputs[0])
own = math_('COMPARE', xyz.outputs[0], APART) # 1 on the big block
own.node.inputs[2].default_value = APART / 2
laid = node('ShaderNodeMix', data_type='VECTOR')
L.new(own, laid.inputs[0])
L.new(sc2.outputs[0], laid.inputs[4])
L.new(once.outputs[0], laid.inputs[5])
heap = math_('GREATER_THAN', xyz.outputs[0], PEBBLES) # 1 on the rounded heap: there too the picture once
once2 = node('ShaderNodeMapping')
once2.inputs['Scale'].default_value = (0.48, 0.48, 0.48)
once2.inputs['Location'].default_value = (0.5 - (len(FORMS) - 1) * APART * 0.48, 0.5, 0.3)
L.new(co.outputs['Object'], once2.inputs[0])


def either(a, b):
    n = node('ShaderNodeMix', data_type='VECTOR')
    for k, v in ((0, heap), (4, a), (5, b)):
        L.new(v, n.inputs[k])
    return n.outputs[1]


L.new(either(laid.outputs[1], once2.outputs[0]), pic2.inputs[0])


def noise_(scale, detail=4):
    n = node('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value, n.inputs['Detail'].default_value = scale, detail
    L.new(co.outputs['Object'], n.inputs['Vector'])
    return n.outputs[0]


bev2 = node('ShaderNodeBevel', samples=16)
bev2.inputs[0].default_value = 0.055
dot2 = node('ShaderNodeVectorMath', operation='DOT_PRODUCT')
L.new(bev2.outputs[0], dot2.inputs[0])
L.new(geo.outputs['True Normal'], dot2.inputs[1])
edge2 = math_('MULTIPLY', math_('SUBTRACT', 1, ramp(dot2.outputs['Value'], 0.8, 0.99)), math_('MULTIPLY', ramp(noise_(11), 0.42, 0.62), ramp(near.outputs[1], 0.35, 0.8)))
soft = node('ShaderNodeBevel', samples=24) # the pebbles' own edges: worn far wider, a pale line along each
soft.inputs[0].default_value = 0.12
worn = either(bev2.outputs[0], soft.outputs[0])
L.new(either(geo.outputs['True Normal'], soft.outputs[0]), up.inputs[0])
fine = node('ShaderNodeBevel', samples=16)
fine.inputs[0].default_value = 0.022
dot3 = node('ShaderNodeVectorMath', operation='DOT_PRODUCT')
L.new(fine.outputs[0], dot3.inputs[0])
L.new(geo.outputs['True Normal'], dot3.inputs[1])
line = node('ShaderNodeEmission') # baked first, while every face is still flat: smoothed, no edge would be left to find
L.new(math_('MULTIPLY', math_('SUBTRACT', 1, ramp(dot3.outputs['Value'], 0.93, 0.995)), math_('MULTIPLY', ramp(noise_(3), 0.42, 0.62), ramp(near.outputs[1], 0.35, 0.8))), line.inputs[0])
lines = node('ShaderNodeTexImage', image=bpy.data.images.new('lines', 1536, 1536))
lines.image.colorspace_settings.name = 'Non-Color'
ridge = lines.outputs[0]
edge2 = math_('ADD', math_('MULTIPLY', edge2, math_('SUBTRACT', 1, heap)), math_('MULTIPLY', ridge, heap))
tone2 = node('ShaderNodeBrightContrast')
grey2 = node('ShaderNodeRGBToBW') # its ochre stains would turn orange with the contrast
L.new(pic2.outputs[0], grey2.inputs[0])
L.new(grey2.outputs[0], tone2.inputs[0])
tone2.inputs['Contrast'].default_value = 0.75
tone2.inputs['Bright'].default_value = -0.2
e = mix('MULTIPLY', 1.0, tone2.outputs[0], tint)
e = mix('MULTIPLY', 1.0, e, (1.22, 0.98, 0.62, 1)) # ochre
e = mix('MULTIPLY', 1.0, e, mix('MIX', ramp(noise_(5), 0.3, 0.7), (0.66, 0.62, 0.60, 1), (1.2, 1.17, 1.1, 1)))
e = mix('MULTIPLY', 1.0, e, mix('MIX', ramp(noise_(70, 2), 0.3, 0.7), (0.72, 0.72, 0.72, 1), (1.2, 1.2, 1.2, 1)))
e = mix('MULTIPLY', 1.0, e, mix('MIX', ramp(up.outputs[2], -0.2, 0.9), (0.62, 0.58, 0.56, 1), (1.12, 1.12, 1.1, 1)))
e = mix('MIX', math_('MULTIPLY', edge2, 0.7), e, (0.74, 0.54, 0.33, 1))
e = mix('MULTIPLY', 1.0, e, mix('MIX', ramp(near.outputs[1], 0.05, 0.8), (0.13, 0.09, 0.07, 1), (1, 1, 1, 1)))
e = mix('MIX', math_('MULTIPLY', math_('SUBTRACT', 1, ramp(xyz.outputs[2], -0.02, 0.13)), 0.55), e, (0.30, 0.19, 0.09, 1))
e = mix('MULTIPLY', heap, e, mix('MIX', ramp(xyz.outputs[2], 0.0, 0.5), (0.5, 0.45, 0.42, 1), (1.12, 1.12, 1.1, 1))) # the pebbles' dark undersides
if ICE:
    # the cliffs' own ice, frozen slate showing through it in broad patches; snow on what looks up and drifted round the foot
    slate = mix('MULTIPLY', 1.0, tone2.outputs[0], (0.30, 0.38, 0.48, 1))
    ice = mix('MULTIPLY', 1.0, pic2.outputs[0], (0.40, 0.50, 0.60, 1))
    e = mix('MIX', ramp(noise_(1.6), 0.44, 0.56), slate, ice)
    e = mix('MULTIPLY', 1.0, e, mix('MIX', ramp(noise_(70, 2), 0.3, 0.7), (0.8, 0.8, 0.8, 1), (1.15, 1.15, 1.15, 1)))
    e = mix('MULTIPLY', 1.0, e, mix('MIX', ramp(up.outputs[2], -0.2, 0.9), (0.42, 0.50, 0.62, 1), (1.1, 1.1, 1.1, 1)))
    e = mix('MIX', math_('MULTIPLY', edge2, 0.75), e, (0.42, 0.54, 0.66, 1))
    e = mix('MULTIPLY', 1.0, e, mix('MIX', ramp(near.outputs[1], 0.05, 0.8), (0.06, 0.10, 0.18, 1), (1, 1, 1, 1)))
    lying = math_('ADD', up.outputs[2], math_('MULTIPLY', math_('SUBTRACT', noise_(4.5), 0.5, False), 0.9, False), False)
    e = mix('MIX', math_('MULTIPLY', ramp(lying, 0.62, 0.74), ramp(near.outputs[1], 0.2, 0.6)), e, (0.38, 0.45, 0.54, 1))
    e = mix('MIX', math_('MULTIPLY', math_('SUBTRACT', 1, ramp(xyz.outputs[2], -0.02, 0.12)), 0.6), e, (0.34, 0.41, 0.50, 1))
if STRANGE:
    # the broken plates' slate, clean faces lit from above, the crust's cracks across them; dust where it can lie
    crack = ramp(grey2.outputs[0], 0.004, 0.035)
    e = mix('MIX', ramp(noise_(1.3), 0.4, 0.62), (0.112, 0.150, 0.222, 1), (0.126, 0.140, 0.234, 1))
    e = mix('MULTIPLY', 1.0, e, mix('MIX', ramp(noise_(9), 0.3, 0.7), (0.86, 0.86, 0.88, 1), (1.1, 1.1, 1.08, 1)))
    e = mix('MULTIPLY', 1.0, e, mix('MIX', ramp(up.outputs[2], -0.1, 0.95), (0.42, 0.40, 0.50, 1), (1.2, 1.2, 1.16, 1)))
    e = mix('MULTIPLY', 1.0, e, mix('MIX', crack, (0.22, 0.20, 0.30, 1), (1, 1, 1, 1)))
    e = mix('MIX', math_('MULTIPLY', edge2, 0.7), e, (0.26, 0.31, 0.40, 1))
    e = mix('MULTIPLY', 1.0, e, mix('MIX', ramp(near.outputs[1], 0.05, 0.8), (0.16, 0.13, 0.26, 1), (1, 1, 1, 1)))
    lying = math_('ADD', up.outputs[2], math_('MULTIPLY', math_('SUBTRACT', noise_(4.5), 0.5, False), 0.9, False), False)
    e = mix('MIX', math_('MULTIPLY', ramp(lying, 0.8, 0.98), 0.6), e, (0.115, 0.142, 0.180, 1))
    foot = math_('ADD', xyz.outputs[2], math_('MULTIPLY', math_('SUBTRACT', noise_(3.5), 0.5, False), 0.22, False), False)
    e = mix('MIX', math_('MULTIPLY', math_('SUBTRACT', 1, ramp(foot, 0.0, 0.17)), 0.85), e, (0.092, 0.115, 0.150, 1))
if MOON:
    # the cliffs' dusty grey, broad shades across each stone, their edges worn pale; regolith where it can lie and round the foot
    e = mix('MULTIPLY', 1.0, tone2.outputs[0], (0.46, 0.468, 0.485, 1))
    e = mix('MULTIPLY', 1.0, e, mix('MIX', ramp(noise_(2.2), 0.35, 0.65), (0.72, 0.72, 0.74, 1), (1.15, 1.15, 1.14, 1)))
    e = mix('MULTIPLY', 1.0, e, mix('MIX', ramp(noise_(70, 2), 0.3, 0.7), (0.8, 0.8, 0.8, 1), (1.15, 1.15, 1.15, 1)))
    e = mix('MULTIPLY', 1.0, e, mix('MIX', ramp(up.outputs[2], -0.2, 0.9), (0.5, 0.5, 0.53, 1), (1.12, 1.12, 1.12, 1)))
    e = mix('MIX', math_('MULTIPLY', edge2, 0.7), e, (0.50, 0.505, 0.52, 1))
    e = mix('MULTIPLY', 1.0, e, mix('MIX', ramp(near.outputs[1], 0.05, 0.8), (0.10, 0.10, 0.12, 1), (1, 1, 1, 1)))
    lying = math_('ADD', up.outputs[2], math_('MULTIPLY', math_('SUBTRACT', noise_(4.5), 0.5, False), 0.9, False), False)
    e = mix('MIX', math_('MULTIPLY', ramp(lying, 0.72, 0.95), 0.65), e, (0.33, 0.335, 0.35, 1))
    e = mix('MIX', math_('MULTIPLY', math_('SUBTRACT', 1, ramp(xyz.outputs[2], -0.02, 0.13)), 0.6), e, (0.27, 0.275, 0.29, 1))
    e = mix('MULTIPLY', 1.0, e, (0.45, 0.45, 0.45, 1))  # as dark as the cliffs in the game's light, judged beside them
bump2 = node('ShaderNodeBump')
bump2.inputs['Strength'].default_value = 0.8
bump2.inputs['Distance'].default_value = 0.04
L.new(math_('ADD', math_('MULTIPLY', pic2.outputs[0], 0.55), math_('MULTIPLY', noise_(22, 6), 0.45)), bump2.inputs['Height'])
L.new(worn, bump2.inputs['Normal'])
emit = node('ShaderNodeEmission')
L.new(e, emit.inputs[0])
bsdf = node('ShaderNodeBsdfDiffuse')
L.new(bump2.outputs[0], bsdf.inputs['Normal'])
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
N.active = lines
L.new(line.outputs[0], end.inputs[0])
bpy.ops.object.bake(type='EMIT')
for f in me.polygons: # the rounded heap shaded as pebbles: sharp only where a stone is split
    f.use_smooth = f.center.x > PEBBLES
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
    for (name, _), at in zip(FORMS, ((-1.3, 1.3), (1.9, 1.3), (-1.5, -1.0), (0.4, -0.9), (3.0, -1.6), (-3.5, 0.0))):
        bpy.data.objects[name].location = (*at, 0)
    bpy.ops.mesh.primitive_plane_add(size=12)
    s = bpy.data.materials.new('sable')
    s.use_nodes = True
    s.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.55, 0.62, 0.7, 1) if ICE else (0.10, 0.125, 0.16, 1) if STRANGE else (0.30, 0.305, 0.32, 1) if MOON else (0.55, 0.33, 0.11, 1)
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
    cam.location = d * 16
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    cam.data.angle = math.radians(28)
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.view_settings.view_transform = 'Standard'
    sc.render.resolution_x, sc.render.resolution_y = 1200, 800
    sc.cycles.samples = 48
    sc.render.filepath = rest[0]
    bpy.ops.render.render(write_still=True)
