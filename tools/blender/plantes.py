"""The strange world's plants (public/models/plantes-etrange.glb): fleshy rosettes round a bud, tufts of stiff blades,
stalks with glowing pores, and a tall rosette on a swollen trunk; and, for a few touches of colour among the green (the
user, 24/12: « rouges, violet tirant vers le rose. Jade »), a garnet flame, orchid blades and a tight jade rosette.
Each leaf is a real folded, closed shape; what it wears is painted (four pictures of one object each, straight and upright
on black): each row of a picture is stretched to the object's own outline, so the paint reaches the leaf's very edge.
blender -b -P tools/blender/plantes.py -- LEAF BLADE STALK BUD OUT.glb [PREVIEW.png]"""
import bpy, math, random, sys
import numpy as np
from mathutils import Vector, Matrix

leaf_pic, blade_pic, stalk_pic, bud_pic, out, *rest = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
R = random.Random(5)
COL, TALL = 256, 512
LEAF, BLADE, STALK, BUD, RED, ORCHID, JADE = range(7)
KINDS = 7


def strip(path, spare=0.0):
    """The object alone, its outline pulled straight: COL wide, TALL high, its foot on row 0."""
    img = bpy.data.images.load(path)
    w, h = img.size
    a = np.array(img.pixels[:], np.float32).reshape(h, w, -1)[..., :3]
    edge = np.concatenate([a[:, :8].reshape(-1, 3), a[:, -8:].reshape(-1, 3)])
    mask = np.abs(a - np.median(edge, 0)).max(2) > 0.12
    rows = np.where(mask.sum(1) > w * 0.012)[0]
    lo, hi = rows[0], rows[-1]
    left = np.array([np.where(mask[y])[0][0] if mask[y].any() else w // 2 for y in range(lo, hi + 1)], float)
    right = np.array([np.where(mask[y])[0][-1] if mask[y].any() else w // 2 for y in range(lo, hi + 1)], float)
    k = np.ones(9) / 9
    left, right = (np.convolve(np.pad(v, 4, mode='edge'), k, 'valid') for v in (left, right))
    y = np.linspace(0, hi - lo, TALL)
    l, r = np.interp(y, np.arange(hi - lo + 1), left), np.interp(y, np.arange(hi - lo + 1), right)
    u = np.linspace(0.02 + spare, 0.98 - spare, COL)[None]
    x = l[:, None] * (1 - u) + r[:, None] * u
    return a[np.clip((lo + y).astype(int), 0, h - 1)[:, None], np.clip(x.astype(int), 0, w - 1)]


def dyed(a, *steps):
    """The same painting in other colours: from its darkest to its lightest, through `steps`."""
    grey = a @ np.array([0.3, 0.59, 0.11])
    lo, hi = np.quantile(grey, 0.03), np.quantile(grey, 0.985)
    t = np.clip((grey - lo) / (hi - lo), 0, 1)
    at = np.linspace(0, 1, len(steps))
    return np.stack([np.interp(t, at, [c[k] for c in steps]) for k in range(3)], -1)


def grade(a, tint, soft, lift):
    grey = a @ np.array([0.3, 0.59, 0.11])
    return np.clip(((a * (1 - soft) + grey[..., None] * soft) * (1 - lift) + lift) * np.array(tint), 0, 1)


v = np.linspace(0, 1, TALL)[:, None, None]
foot = 0.35 + 0.65 * np.clip(v / 0.4, 0, 1) ** 0.8 # dark where a leaf goes in among the others
leaf = grade(strip(leaf_pic), (1.12, 1.06, 0.82), 0.12, 0.10) * foot
blade = grade(strip(blade_pic), (0.95, 1.0, 0.9), 0.12, 0.06) * foot
stalk = strip(stalk_pic, 0.12)
glow = np.clip((stalk[..., 1] - stalk[..., 0]) * 2.2 - 0.35, 0, 1)[..., None] * stalk
stalk = grade(stalk, (1, 1, 1), 0.1, 0.08)
red = dyed(strip(leaf_pic), (0.17, 0.01, 0.08), (0.46, 0.03, 0.17), (0.68, 0.09, 0.26), (0.96, 0.58, 0.64)) * foot
orchid = dyed(strip(blade_pic), (0.24, 0.05, 0.30), (0.62, 0.20, 0.62), (0.88, 0.42, 0.78), (1.0, 0.78, 0.93)) * foot
jade = dyed(strip(leaf_pic), (0.07, 0.27, 0.17), (0.20, 0.50, 0.32), (0.45, 0.72, 0.50), (0.86, 0.95, 0.80)) * (0.45 + 0.55 * foot)
bud = grade(strip(bud_pic, 0.06), (0.85, 0.85, 1.0), 0.3, 0.04)
colour = np.concatenate([leaf, blade, stalk, bud, red, orchid, jade], 1)
light = np.concatenate([leaf * 0, blade * 0, glow, bud * 0, red * 0, orchid * 0, jade * 0], 1)


def picture(name, a):
    img = bpy.data.images.new(name, a.shape[1], a.shape[0])
    img.pixels = np.concatenate([a, np.ones_like(a[..., :1])], 2).astype(np.float32).ravel()
    img.pack()
    return img


mat = bpy.data.materials.new('plantes')
mat.use_nodes = True
N, L = mat.node_tree.nodes, mat.node_tree.links
b = N['Principled BSDF']
b.inputs['Roughness'].default_value = 0.7
for name, a, socket in (('colour', colour, 'Base Color'), ('light', light, 'Emission Color')):
    t = N.new('ShaderNodeTexImage')
    t.image = picture(name, a)
    L.new(t.outputs[0], b.inputs[socket])
b.inputs['Emission Strength'].default_value = 1.0


class Form:
    def __init__(self):
        self.v, self.f, self.uv = [], [], []

    def face(self, pts, uvs):
        self.f.append(pts)
        self.uv.append(uvs)

    def leaf(self, at, turn, rise, fall, long, wide, kind=LEAF, fold=0.22, thick=0.05, n=5):
        """From `at`, heading `turn`, its slope going from `rise` at the foot to `fall` at the tip (degrees)."""
        way = Vector((math.cos(turn), math.sin(turn), 0))
        side = Vector((-way.y, way.x, 0))
        p, rows = Vector(at), []
        for i in range(n + 1):
            t = i / n
            a = math.radians(rise + (fall - rise) * t ** 0.8)
            along = way * math.cos(a) + Vector((0, 0, math.sin(a)))
            up = way * -math.sin(a) + Vector((0, 0, math.cos(a)))
            w = wide * (math.sin(math.pi * min(1, 0.16 + 0.84 * t) ** 0.85) if kind in (LEAF, RED, JADE) else min(1, 1.6 * (1 - t)) * (0.75 + 0.25 * math.sin(math.pi * t))) / 2
            u0, v0 = kind / KINDS, 0.01 + 0.98 * t
            if i == n: # the tip
                rows.append([(p, (u0 + 0.5 / KINDS, v0))])
            else:
                rows.append([(p - side * w + up * fold * w, (u0 + 0.016 / KINDS, v0)), (p, (u0 + 0.5 / KINDS, v0)), (p + side * w + up * fold * w, (u0 + 0.984 / KINDS, v0)), (p - up * thick * long * (1 - t), (u0 + 0.5 / KINDS, v0))])
            p = p + along * (long / n)
        at0 = len(self.v)
        ids = []
        for row in rows:
            ids.append([len(self.v) + k for k in range(len(row))])
            self.v += [q for q, _ in row]
        uv = [q for row in rows for _, q in row]
        def put(*k):
            self.face(k, [uv[j - at0] for j in k])
        for i in range(n):
            A, B = ids[i], ids[i + 1]
            if len(B) == 1:
                for x, y in ((0, 1), (1, 2), (2, 3), (3, 0)):
                    put(A[x], A[y], B[0])
            else:
                for x, y in ((0, 1), (1, 2), (2, 3), (3, 0)):
                    put(A[x], A[y], B[y], B[x])

    def tube(self, pts, radii, kind, around=7, v0=0.0, v1=1.0, lap=1):
        """Along `pts`, closed at its end."""
        rings = []
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            x = d.cross(Vector((0.3, 1, 0.1))).normalized()
            y = d.cross(x)
            ring = []
            for k in range(around):
                a = 2 * math.pi * k / around
                ring.append(len(self.v))
                self.v.append(p + (x * math.cos(a) + y * math.sin(a)) * radii[i])
            rings.append(ring)
        def uv(i, k):
            s = k / around * lap * 2
            s = s % 2
            s = s if s <= 1 else 2 - s # there and back: no seam
            return ((kind + 0.024 + s * 0.952) / KINDS, v0 + (v1 - v0) * (0.01 + 0.98 * i / (len(pts) - 1)))
        for i in range(len(pts) - 1):
            for k in range(around):
                m = (k + 1) % around
                self.face((rings[i][k], rings[i][m], rings[i + 1][m], rings[i + 1][k]), [uv(i, k), uv(i, k + 1), uv(i + 1, k + 1), uv(i + 1, k)])
        self.face(tuple(rings[-1]), [uv(len(pts) - 1, k) for k in range(around)])

    def bud(self, at, tall, wide, lean=(0, 0)):
        n = 6
        self.tube([Vector(at) + Vector((lean[0] * i / n, lean[1] * i / n, 1)) * (tall * i / n) if i else Vector(at) for i in range(n + 1)], [wide * (math.sin(math.pi * (0.16 + 0.84 * i / n)) ** 0.75 if i < n else 0.02) for i in range(n + 1)], BUD, 8)

    def rosette(self, at, rings, bud=0, kind=LEAF, fold=0.22, thick=0.05):
        turn = R.uniform(0, 6.28)
        for many, long, wide, rise, fall in rings:
            turn += math.pi / many + 0.2
            for k in range(many):
                s = R.uniform(0.86, 1.12)
                self.leaf(at, turn + 2 * math.pi * k / many + R.uniform(-0.12, 0.12), rise + R.uniform(-7, 7), fall + R.uniform(-9, 9), long * s, wide * s, kind, fold, thick)
        if bud:
            self.bud(at, bud * 1.9, bud * 0.62, (R.uniform(-0.15, 0.15), R.uniform(-0.15, 0.15)))

    def blades(self, at, many, long, wide, spread=0.04, kind=BLADE):
        for k in range(many):
            a, s = 2.39996 * k + R.uniform(-0.3, 0.3), R.uniform(0.7, 1.15)
            t = k / many # the inner ones upright
            self.leaf((at[0] + math.cos(a) * spread * t, at[1] + math.sin(a) * spread * t, at[2]), a, 82 - 34 * t, 62 - 78 * t, long * s, wide * s, kind, 0.5, 0.03, 4)

    def stalk(self, at, tall, r, turn, bend):
        n, p, pts, rs = 6, Vector(at), [], []
        for i in range(n + 1):
            t = i / n
            pts.append(p.copy())
            rs.append(r * (1.15 - 0.45 * t) if i < n else r * 0.35)
            a = turn + math.sin(t * 5 + turn) * 0.7
            lie = math.sin(math.pi * t) * bend
            p += Vector((math.cos(a) * lie, math.sin(a) * lie, 1)).normalized() * (tall / n)
        self.tube(pts, rs, STALK, 7)


forms = {}
f = forms['etr_rosette'] = Form()
f.rosette((0, 0, -0.01), [(7, 0.46, 0.27, 24, -26), (6, 0.35, 0.22, 48, 4), (4, 0.22, 0.14, 70, 38)], 0.12)
f.rosette((0.44, 0.27, -0.01), [(5, 0.24, 0.14, 30, -20), (4, 0.16, 0.10, 58, 20)])
f = forms['etr_lances'] = Form()
f.blades((0, 0, -0.02), 15, 0.52, 0.10)
f.blades((0.34, -0.20, -0.02), 8, 0.30, 0.07)
f.bud((-0.24, -0.20, -0.02), 0.17, 0.065, (-0.25, -0.15))
f.bud((-0.31, -0.06, -0.02), 0.12, 0.05, (-0.3, 0.1))
f = forms['etr_pousses'] = Form()
for x, y, h, r, bend in ((0, 0, 0.80, 0.044, 0.7), (0.13, 0.07, 0.58, 0.038, 0.9), (-0.12, 0.05, 0.66, 0.040, 0.8), (0.05, -0.14, 0.44, 0.034, 0.9), (-0.12, -0.12, 0.34, 0.030, 0.9), (0.20, -0.06, 0.30, 0.028, 0.8), (-0.24, 0.02, 0.24, 0.026, 0.8)):
    f.stalk((x, y, -0.03), h, r, math.atan2(y, x + 0.01), bend)
f.rosette((-0.02, 0.0, -0.01), [(6, 0.26, 0.13, 22, -22)])
f = forms['etr_touffe'] = Form()
f.blades((0, 0, -0.02), 8, 0.24, 0.055)
f.rosette((0.20, 0.10, -0.01), [(5, 0.17, 0.10, 34, -12), (3, 0.11, 0.07, 64, 30)])
f = forms['etr_palme'] = Form()
trunk = [Vector((0.00, 0, -0.05)), Vector((0.02, 0, 0.10)), Vector((0.05, 0.01, 0.30)), Vector((0.07, 0.02, 0.50)), Vector((0.07, 0.03, 0.66))]
f.tube(trunk, [0.14, 0.17, 0.14, 0.09, 0.08], BUD, 9, lap=2)
f.rosette((0.07, 0.03, 0.60), [(8, 0.62, 0.31, 14, -44), (7, 0.55, 0.28, 40, -16), (5, 0.42, 0.21, 64, 18), (3, 0.26, 0.13, 78, 52)])
f.rosette((-0.28, -0.20, -0.01), [(5, 0.24, 0.14, 30, -18), (3, 0.16, 0.10, 60, 24)])
# The touches of colour, each with a shape of its own: a flame of upright garnet leaves, arching orchid blades, a tight jade cushion.
f = forms['etr_rouge'] = Form()
f.rosette((0, 0, -0.02), [(6, 0.40, 0.17, 46, -6), (6, 0.44, 0.16, 66, 30), (4, 0.40, 0.13, 82, 62)], kind=RED, fold=0.45)
f.rosette((0.30, -0.16, -0.01), [(4, 0.20, 0.09, 48, 4), (3, 0.18, 0.08, 74, 44)], kind=RED, fold=0.45)
f = forms['etr_orchidee'] = Form()
f.blades((0, 0, -0.02), 17, 0.60, 0.085, kind=ORCHID)
f.blades((-0.30, 0.18, -0.02), 9, 0.34, 0.06, kind=ORCHID)
f = forms['etr_jade'] = Form()
f.rosette((0, 0, -0.01), [(9, 0.30, 0.19, 14, 8), (8, 0.25, 0.17, 34, 30), (6, 0.18, 0.13, 54, 56), (4, 0.11, 0.09, 74, 80)], kind=JADE, fold=0.5, thick=0.14)
f.rosette((0.34, 0.16, -0.01), [(7, 0.18, 0.12, 16, 12), (5, 0.13, 0.10, 44, 46), (3, 0.08, 0.06, 72, 78)], kind=JADE, fold=0.5, thick=0.14)
f.rosette((0.16, -0.32, -0.01), [(6, 0.13, 0.09, 18, 14), (4, 0.09, 0.07, 52, 56)], kind=JADE, fold=0.5, thick=0.14)

objs = []
for name, f in forms.items():
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p) for p in f.v], [], f.f)
    layer = me.uv_layers.new()
    for poly, uvs in zip(me.polygons, f.uv):
        poly.use_smooth = True
        for li, q in zip(poly.loop_indices, uvs):
            layer.data[li].uv = q
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    sc.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    me.set_sharp_from_angle(angle=math.radians(75)) # a leaf's edge crisp, its face soft
    objs.append(ob)
    print('FORM', name, sum(len(p.vertices) - 2 for p in me.polygons), [round(x, 2) for x in ob.dimensions])
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='WEBP', export_image_quality=85, use_selection=True, export_yup=True)

if rest:
    for ob, x in zip(objs, (-3.2, -2.1, -1.15, -0.45, 0.45, 1.45, 2.4, 3.3)):
        ob.location.x = x
    bpy.ops.mesh.primitive_plane_add(size=12)
    s = bpy.data.materials.new('sol')
    s.use_nodes = True
    s.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.10, 0.125, 0.16, 1)
    bpy.context.object.data.materials.append(s)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy, sun.data.angle = 3.6, 0.03
    sun.rotation_euler = (math.radians(38), 0, math.radians(-60))
    sc.collection.objects.link(sun)
    sc.world = bpy.data.worlds.new('w')
    sc.world.use_nodes = True
    sc.world.node_tree.nodes['Background'].inputs[0].default_value = (0.7, 0.8, 1, 1)
    sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.7
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    d = Vector((0.1, -0.85, 0.8)).normalized()
    cam.location = d * 15 + Vector((0.1, 0, 0.3))
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    cam.data.angle = math.radians(28)
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.engine = 'CYCLES'
    sc.view_settings.view_transform = 'Standard'
    sc.render.resolution_x, sc.render.resolution_y = 1600, 700
    sc.cycles.samples = 32
    sc.render.filepath = rest[0]
    bpy.ops.render.render(write_still=True)
