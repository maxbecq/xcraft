"""What the planets' plants share (plantes.py, vegetation.py): the paint's noises and ramps, the bodies' building (Form),
and the baking: every strip of paint laid on its body, shaded from above, into one picture, and the .glb."""
import bpy, math, random, sys
import numpy as np
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
R = random.Random(11)
COL, TALL = 256, 512
KIND = {}


def kinds(names):
    """The paints a set of plants uses, in the picture's order."""
    KIND.update({k: i for i, k in enumerate(names)})


# ---- the picture: one strip a kind, its foot at the bottom ----
U, V = np.meshgrid((np.arange(COL) + 0.5) / COL, (np.arange(TALL) + 0.5) / TALL)


def noise(nu, nv, seed):
    g = np.random.default_rng(seed).random((nv + 2, nu + 2))
    x, y = U * nu, V * nv
    i, j = x.astype(int), y.astype(int)
    a, b = x - i, y - j
    a, b = a * a * (3 - 2 * a), b * b * (3 - 2 * b)
    return (g[j, i] * (1 - a) + g[j, i + 1] * a) * (1 - b) + (g[j + 1, i] * (1 - a) + g[j + 1, i + 1] * a) * b


def rough(nu, nv, seed):
    return (noise(nu, nv, seed) * 4 + noise(nu * 2, nv * 2, seed + 1) * 2 + noise(nu * 4, nv * 4, seed + 2)) / 7


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def ramp(t, *stops):
    at = np.linspace(0, 1, len(stops))
    return np.stack([np.interp(np.clip(t, 0, 1), at, [s[k] for s in stops]) for k in range(3)], -1)


def over(a, colour, how):
    return a * (1 - how[..., None]) + np.array(colour) * how[..., None]


def spots(many, r0, r1, seed, squash=2.0, v0=0.1, v1=0.95):
    """How far into the nearest of `many` round spots, 1 at its middle, 0 at its edge, below 0 outside."""
    g, best = np.random.default_rng(seed), np.full(U.shape, -9.0)
    put = []
    for _ in range(many * 30):
        x, y, r = g.uniform(0.08, 0.92), g.uniform(v0, v1), g.uniform(r0, r1)
        if len(put) < many and all(math.hypot(x - a, (y - b) * squash) > (r + c) * 1.35 for a, b, c in put):
            put.append((x, y, r))
    for x, y, r in put:
        best = np.maximum(best, 1 - np.hypot(U - x, (V - y) * squash) / r)
    return best


def ribs(many, seed, sway=0.02):
    return 0.5 + 0.5 * np.cos((U + (rough(3, 6, seed) - 0.5) * sway * 2) * many * 2 * math.pi)


# ---- the bodies ----
class Form:
    def __init__(self):
        self.v, self.f, self.uv, self.rects = [], [], [], []

    def grid(self, rows, kind, around=False, laps=1, v0=0.0, v1=1.0):
        """Rows of points, foot first; `around`: each row closes on itself (the paint there and back: no seam)."""
        k0, ids = KIND[kind], []
        for row in rows:
            ids.append(range(len(self.v), len(self.v) + len(row)))
            self.v += row
        many = len(rows[0])
        folds = [round(n * many / (2 * laps)) for n in range(int(2 * laps) + 1)]

        def uv(i, k):
            s = k / many * laps * 2 % 2 if around else k / (many - 1)
            if around and laps == int(laps): # it turns back on a point, never between two: a side there had no width of paint at all, drawn out in streaks
                n = next(n for n in range(2 * laps) if k <= folds[n + 1])
                s = n % 2 + (k - folds[n]) / (folds[n + 1] - folds[n])
            return ((k0 + 0.02 + 0.96 * (s if s <= 1 else 2 - s)) / len(KIND), 0.01 + 0.98 * (v0 + (v1 - v0) * i / (len(rows) - 1)))
        # Its own place in the baked picture: as wide and as long as it is.
        wide = max(sum((row[(k + 1) % many] - row[k]).length for k in range(many if around else many - 1)) for row in rows)
        long = sum(max((b - a).length for a, b in zip(p, q)) for p, q in zip(rows, rows[1:]))
        self.rects.append((wide, long, len(self.f), len(rows) - 1, many if around else many - 1))
        for i in range(len(rows) - 1):
            for k in range(many if around else many - 1):
                m = (k + 1) % many
                self.f.append((ids[i][k], ids[i][m], ids[i + 1][m], ids[i + 1][k]))
                self.uv.append([uv(i, k), uv(i, k + 1), uv(i + 1, k + 1), uv(i + 1, k)])

    def tube(self, pts, radii, kind, around=7, inward=False, **k):
        rows, x = [], None
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            x = (d.cross(Vector((0.31, 1, 0.13))) if x is None else x - d * x.dot(d)).normalized() # carried along: no twist
            y = d.cross(x)
            rows.append([p + (x * math.cos(a) + y * math.sin(a) * (-1 if inward else 1)) * radii[i] for a in (2 * math.pi * n / around for n in range(around))])
        self.grid(rows, kind, True, **k)

    def ball(self, at, wide, tall, kind, lean=Vector((0, 0, 1)), around=8, n=5, tip=1.0):
        """A closed body along `lean`, its foot at `at`; `tip` over 1 draws its end out."""
        lean = lean.normalized()
        pts = [Vector(at) + lean * tall * (0.5 - 0.5 * math.cos(math.pi * i / n)) ** (1 / tip) for i in range(n + 1)]
        self.tube(pts, [max(0.004, wide * math.sin(math.pi * i / n) ** 0.8) for i in range(n + 1)], kind, around)

    def roots(self, at, r, reach, kind='stem', many=4, turn=0.0):
        """What holds it: a swollen foot run out in short roots, so that it grows out of the ground and never hangs over it."""
        for k in range(many):
            a = turn + 2 * math.pi * (k + R.uniform(-0.2, 0.2)) / many
            d, q = Vector((math.cos(a), math.sin(a), 0)), reach * R.uniform(0.75, 1.2)
            o = Vector((at[0], at[1], 0))
            self.tube([o + Vector((0, 0, r * 1.1)), o + d * q * 0.4 + Vector((0, 0, r * 0.6)), o + d * q + Vector((0, 0, -0.02))], [r * 0.8, r * 0.55, r * 0.15], kind, 4, v1=0.5)

    def crook(self, at, turn, tall, r, coil, laps=1.35):
        """A stem that rises, leans over and coils in on itself, a pod hanging from the coil's heart."""
        way, up = Vector((math.cos(turn), math.sin(turn), 0)), Vector((0, 0, 1))
        pts, rs = [], []
        self.roots(at, r, r * 3.2, turn=turn)
        for i in range(6): # the stem, bowed away before it comes over
            t = i / 6
            pts.append(Vector(at) + up * tall * t - way * coil * 0.9 * math.sin(math.pi * t * 0.5))
            rs.append(r * (1.25 - 0.4 * t))
        heart = pts[-1] + way * coil + up * tall / 6
        n = 14
        for i in range(n + 1):
            t = i / n
            a, q = math.pi - t * laps * 2 * math.pi, coil * (1 - 0.70 * t)
            pts.append(heart + way * q * math.cos(a) + up * q * math.sin(a))
            rs.append(r * (0.85 - 0.42 * t))
        self.tube(pts, rs, 'stem', 6)
        self.ball(pts[-1] + up * 0.02, r * 1.25, r * 4.2, 'pod', -up + way * 0.1, 6, 4, 0.85)

    def fan(self, at, turn, high, spread, cup, ribs=9, lean=0.15):
        """A pleated membrane held up from one foot, its rim scalloped between the ribs."""
        way = Vector((math.cos(turn), math.sin(turn), 0))
        side = Vector((-way.y, way.x, 0))
        self.roots(at, 0.05 * high / 0.7, 0.2 * high / 0.7, 'vine', 4, turn)
        at = Vector(at) - Vector((0, 0, 0.05 * high))
        rows = []
        for i in range(6):
            t, row = i / 5, []
            for k in range(ribs * 2 + 1):
                s = k / (ribs * 2) * 2 - 1
                a, rib = s * spread, k % 2 == 0
                q = high * (0.07 + 0.93 * t) * (1 - 0.20 * s * s) * (1.07 if rib and i == 5 else 0.94 if i == 5 else 1)
                bow = cup * q * (s * s * 1.2 - 0.25) + math.sin(s * 4 + turn) * 0.05 * t * high + (0.035 if rib else -0.035) * t * high
                row.append(Vector(at) + side * math.sin(a) * q + Vector((0, 0, math.cos(a) * q)) + way * (bow + lean * q * t))
            rows.append(row)
        self.grid(rows, 'fan')

    def pipe(self, at, turn, tall, r, lean):
        """A hollow column, pinched and swollen, its mouth flared; one sees down into it."""
        way = Vector((math.cos(turn), math.sin(turn), 0))
        n, around = 6, 9
        line = [Vector(at) + way * lean * (i / n) ** 1.6 + Vector((0, 0, tall * i / n)) for i in range(n + 1)]
        rs = [r * x for x in (1.05, 0.86, 1.02, 0.80, 0.92, 1.0, 1.38)]
        self.tube(line, rs, 'pipe', around)
        d = (line[-1] - line[-2]).normalized()
        self.tube([line[-1] - d * tall * 0.30, line[-1] - d * tall * 0.08, line[-1] + d * 0.012, line[-1]], [r * 0.45, r * 0.72, r * 1.08, r * 1.38], 'hole', around, inward=True)

    def vine(self, at, turn, long, r, bends, arch):
        """A runner over the ground, in and out of it, nodules in threes where it rises."""
        n, p, head, pts, rs = 12, Vector(at), turn, [], []
        for i in range(n + 1):
            s = i / n
            pts.append(Vector((p.x, p.y, r * 0.25 + arch * abs(math.sin(s * math.pi * 2.5)) * (1 - 0.5 * s))))
            rs.append(r * (1.1 - 0.8 * s) if i < n else 0.003)
            head += math.sin(s * 6.3 * bends + turn) * 0.45
            p += Vector((math.cos(head), math.sin(head), 0)) * long / n
        self.tube(pts, rs, 'vine', 5)
        for i in (2, 5, 8, 10):
            for k in range(2 if i < 7 else 1):
                a, s = R.uniform(0, 6.28), R.uniform(0.75, 1.25) * (1.25 - 0.06 * i)
                self.ball(pts[i] + Vector((math.cos(a), math.sin(a), 0)) * r * 0.5 * k, 0.05 * s, 0.21 * s, 'node', Vector((math.cos(a) * 0.7 * (k > 0), math.sin(a) * 0.55 * (k > 0), 1)), 6, 4)

    def jelly(self, at, turn, tall, wide, lean):
        """A bent stalk, a drooping bell on it, long threads hanging from its hem."""
        way = Vector((math.cos(turn), math.sin(turn), 0))
        stalk = [Vector(at) + way * lean * math.sin(s * 1.6) + Vector((0, 0, tall * s)) for s in (i / 6 for i in range(7))]
        self.tube(stalk, [wide * x for x in (0.22, 0.15, 0.115, 0.10, 0.09, 0.09, 0.12)], 'stem', 6, v1=0.6)
        self.roots(at, wide * 0.16, wide * 0.6, turn=turn)
        top, n = stalk[-1], 21
        def ring(q, z, wave=0.0):
            return [top + Vector((math.cos(a) * q * (1 + wave * math.cos(a * 7)), math.sin(a) * q * (1 + wave * math.cos(a * 7)), z - wave * 1.7 * math.cos(a * 7) * wide + tilt * q * math.cos(a - 5.5))) for a in (2 * math.pi * k / n for k in range(n))]
        tilt = -0.28
        hem = ring(wide * 0.93, -wide * 0.50, 0.12)
        self.grid([hem, ring(wide * 1.0, -wide * 0.24, 0.04), ring(wide * 0.90, wide * 0.04), ring(wide * 0.62, wide * 0.27), ring(wide * 0.28, wide * 0.38), ring(0.004, wide * 0.42)], 'bell', True, laps=2)
        self.grid([ring(wide * 0.10, -wide * 0.02), ring(wide * 0.6, -wide * 0.05), hem], 'flesh', True, laps=2, v0=0.1, v1=0.55)
        for k in range(7):
            a = 2 * math.pi * k / 7
            d, long = Vector((math.cos(a), math.sin(a), 0)), min(tall * 0.62, wide * 1.7) * R.uniform(0.7, 1.0)
            foot = top + d * wide * 0.84 + Vector((0, 0, -wide * 0.66 + tilt * wide * 0.84 * math.cos(a - 5.5)))
            pts = [foot + Vector((0, 0, -long * s)) + d * wide * 0.16 * math.sin(s * 5 + k) + Vector((-d.y, d.x, 0)) * wide * 0.12 * math.sin(s * 4 + k * 2) for s in (i / 4 for i in range(5))]
            self.tube(pts, [wide * x for x in (0.055, 0.045, 0.035, 0.05, 0.01)], 'thread', 3)


def bake(P, forms, out, title, SIZE=1024, gain=1.3):
    """The plants `forms` (name: Form) painted with `P` (kind: picture), baked and written to `out`; the objects back."""
    picture = np.concatenate([np.clip(P[k], 0, 1) for k in KIND], 1)

    img = bpy.data.images.new('plantes', picture.shape[1], TALL)
    img.pixels = np.concatenate([picture, np.ones_like(picture[..., :1])], 2).astype(np.float32).ravel()
    img.pack()
    mat = bpy.data.materials.new('plantes')
    mat.use_nodes = True
    N, L = mat.node_tree.nodes, mat.node_tree.links
    N['Principled BSDF'].inputs['Roughness'].default_value = 0.6
    t = N.new('ShaderNodeTexImage')
    t.image = img
    L.new(t.outputs[0], N['Principled BSDF'].inputs['Base Color'])
    want = [(w, h, name, k) for name, f in forms.items() for k, (w, h, *_) in enumerate(f.rects)]

    def packed(scale):
        """Every strip on shelves, the tallest first, two texels apart; None when they do not fit."""
        at, x, y, shelf = {}, 2, 2, 0
        for w, h, name, k in sorted(want, key=lambda q: -max(q[0], q[1])):
            turned = w > h
            w, h = (max(4, math.ceil(v * scale)) for v in ((h, w) if turned else (w, h)))
            if x + w + 2 > SIZE:
                x, y, shelf = 2, y + shelf + 3, 0
            if x + w + 2 > SIZE or y + h + 2 > SIZE:
                return None
            at[name, k] = (x, y, w, h, turned)
            x, shelf = x + w + 3, max(shelf, h)
        return at

    lo, hi = 10, 2000
    while hi - lo > 1:
        mid = (lo + hi) // 2
        lo, hi = (mid, hi) if packed(mid) else (lo, mid)
    place = packed(lo)
    print('TEXELS a tile', lo)

    objs = []
    for name, f in forms.items():
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(p) for p in f.v], [], f.f)
        paint, baked = me.uv_layers.new(name='paint'), me.uv_layers.new(name='baked')
        spot = []
        for k, (_, _, _, rows, cols) in enumerate(f.rects):
            x, y, w, h, turned = place[name, k]
            for i in range(rows):
                for c in range(cols):
                    for a, b in ((c, i), (c + 1, i), (c + 1, i + 1), (c, i + 1)):
                        u, v = (b / rows, a / cols) if turned else (a / cols, b / rows)
                        spot.append(((x + u * w) / SIZE, (y + v * h) / SIZE))
        for poly, uvs in zip(me.polygons, f.uv):
            poly.use_smooth = True
            for li, q in zip(poly.loop_indices, uvs):
                paint.data[li].uv = q
        for li, q in enumerate(spot):
            baked.data[li].uv = q
        me.materials.append(mat)
        ob = bpy.data.objects.new(name, me)
        sc.collection.objects.link(ob)
        objs.append(ob)
        print('FORM', name, sum(len(p.vertices) - 2 for p in me.polygons), [round(x, 2) for x in ob.dimensions])

    # The shade: a sky brighter overhead, on a ground the plants' own feet darken.
    sc.render.engine = 'CYCLES'
    sc.view_settings.view_transform = 'Standard'
    sc.world = bpy.data.worlds.new('w')
    sc.world.use_nodes = True
    back = sc.world.node_tree.nodes['Background']
    back.inputs[0].default_value = (1, 1, 1, 1)
    back.inputs[1].default_value = 0.62
    above = bpy.data.objects.new('above', bpy.data.lights.new('above', 'SUN'))
    above.data.energy, above.data.angle = 1.7, math.radians(70)
    sc.collection.objects.link(above)
    bpy.ops.mesh.primitive_plane_add(size=60)
    ground = bpy.context.object
    dull = bpy.data.materials.new('dull')
    dull.use_nodes = True
    dull.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.10, 0.10, 0.15, 1)
    ground.data.materials.append(dull)
    for k, ob in enumerate(objs):
        ob.location.x = k * 6 - 12
    result = bpy.data.images.new(title, SIZE, SIZE)
    node = N.new('ShaderNodeTexImage')
    node.image = result
    N.active = node
    paint_uv = N.new('ShaderNodeUVMap')
    paint_uv.uv_map = 'paint'
    L.new(paint_uv.outputs[0], t.inputs[0])
    sc.cycles.samples = 48
    sc.render.bake.margin = 2
    sc.render.bake.use_clear = False
    N['Principled BSDF'].inputs['Specular IOR Level'].default_value = 0
    for ob in objs:
        ob.data.uv_layers.active = ob.data.uv_layers['baked']
        bpy.ops.object.select_all(action='DESELECT')
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type='COMBINED', margin=2, use_clear=False)
    lit = np.array(result.pixels[:], np.float32)
    lit[:] = np.clip(lit * gain, 0, 1) # as light as it was painted: the shade alone is added
    result.pixels = lit
    result.pack()
    final = bpy.data.materials.new(title)
    final.use_nodes = True
    final.use_backface_culling = False
    fn = final.node_tree
    fn.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.75
    tex = fn.nodes.new('ShaderNodeTexImage')
    tex.image = result
    fn.links.new(tex.outputs[0], fn.nodes['Principled BSDF'].inputs['Base Color'])
    for ob in objs:
        ob.data.materials.clear()
        ob.data.materials.append(final)
        ob.data.uv_layers.remove(ob.data.uv_layers['paint'])
        ob.location.x = 0
    bpy.data.objects.remove(ground)
    bpy.data.objects.remove(above)
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objs:
        ob.select_set(True)
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='WEBP', export_image_quality=88, use_selection=True, export_yup=True)
    return objs
