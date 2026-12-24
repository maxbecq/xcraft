"""The strange world's plants (public/models/plantes-etrange.glb), bodies no garden has (the user, 24/12: « Je veux des
formes de plantes plus alien. », five kept of the six on the board): coiling crooks with a pod, ribbed membranes, hollow
sponge pipes, a creeping vine with nodules, drooping bells with hanging threads. Colours, veins and pores are painted
here; the shade is baked over them from above (no side: each plant is turned its own way in the game), the ground's own
darkness at their feet included, into one picture.
blender -b -P tools/blender/plantes.py -- OUT.glb [SHEET.png FIGURE.glb TEXTURES_DIR]"""
import bpy, math, os, random, sys
import numpy as np
from mathutils import Vector

out, *rest = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
R = random.Random(11)
COL, TALL = 256, 512
KIND = {k: i for i, k in enumerate(('stem', 'pod', 'fan', 'skin', 'flesh', 'tongue', 'pipe', 'hole', 'vine', 'node', 'bell', 'thread'))}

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


P = {}
g = rough(5, 16, 1)
P['stem'] = ramp(0.25 + 0.45 * ribs(4, 3) * step(0, 0.3, V) + 0.4 * (g - 0.5) + 0.25 * V, (0.015, 0.05, 0.05), (0.04, 0.14, 0.09), (0.13, 0.30, 0.14), (0.42, 0.52, 0.24))
P['stem'] = over(P['stem'], (0.30, 0.05, 0.16), 0.75 * step(0.55, 1, V + (g - 0.5) * 0.4))
g = rough(6, 9, 5)
P['pod'] = ramp(0.2 + 0.55 * np.sin(math.pi * V) ** 0.7 * (0.45 + 0.55 * ribs(5, 7)) + 0.35 * (g - 0.5), (0.06, 0.0, 0.03), (0.30, 0.015, 0.09), (0.62, 0.05, 0.17), (0.95, 0.42, 0.45))
P['pod'] = over(P['pod'], (0.05, 0.0, 0.03), step(0.9, 1.0, ribs(2.5, 7, 0.01)) * step(0.1, 0.3, V) * step(0.95, 0.75, V))
g = rough(10, 10, 9)
fold = ribs(9, 13, 0.004)
twigs = np.abs(((V * 13 + np.abs((U * 9 + 0.5) % 1 - 0.5) * 3.4 + g * 1.2) % 1) - 0.5) * 2
P['fan'] = ramp(0.02 + 0.80 * V ** 1.5 + 0.3 * (g - 0.5) - 0.20 * step(0.7, 0.95, twigs), (0.10, 0.02, 0.15), (0.34, 0.07, 0.36), (0.72, 0.20, 0.58), (0.98, 0.62, 0.84))
P['fan'] = over(P['fan'], (0.13, 0.02, 0.17), 0.85 * step(0.86, 0.97, fold))
P['fan'] = over(P['fan'], (0.99, 0.72, 0.88), 0.7 * step(0.80, 0.86, fold) * step(0.92, 0.87, fold) * step(0.1, 0.5, V))
P['fan'] = over(P['fan'], (1.0, 0.80, 0.90), 0.9 * step(0.90, 0.97, V + (g - 0.5) * 0.08))
g = rough(6, 8, 17)
P['skin'] = ramp(0.1 + 0.5 * V + 0.5 * (g - 0.5) + 0.2 * ribs(5, 19, 0.03), (0.02, 0.05, 0.05), (0.05, 0.16, 0.11), (0.16, 0.34, 0.17), (0.50, 0.58, 0.30))
P['skin'] = over(P['skin'], (0.36, 0.05, 0.18), 0.8 * step(0.35, 0.75, spots(26, 0.03, 0.07, 21) + 0.5))
g = rough(8, 10, 23)
P['flesh'] = ramp(-0.1 + 0.78 * V ** 1.6 + 0.35 * (g - 0.5) + 0.12 * ribs(10, 25, 0.02), (0.05, 0.0, 0.03), (0.32, 0.01, 0.09), (0.68, 0.06, 0.19), (0.98, 0.48, 0.50))
P['flesh'] = over(P['flesh'], (0.10, 0.0, 0.05), 0.7 * step(0.1, 0.5, spots(26, 0.02, 0.05, 27, v0=0.3)))
P['tongue'] = ramp(0.25 + 0.5 * V + 0.35 * (rough(5, 20, 29) - 0.5) + 0.2 * (0.5 + 0.5 * np.sin(V * 130)), (0.24, 0.02, 0.12), (0.60, 0.10, 0.30), (0.92, 0.38, 0.55), (1.0, 0.75, 0.78))
g = rough(6, 12, 31)
pore = spots(13, 0.07, 0.13, 33, 2.2, 0.16, 0.86)
P['pipe'] = ramp(0.12 + 0.5 * V + 0.6 * (g - 0.5) + 0.12 * ribs(6, 35, 0.04), (0.015, 0.08, 0.06), (0.06, 0.25, 0.16), (0.24, 0.50, 0.32), (0.70, 0.84, 0.62))
P['pipe'] = over(P['pipe'], (0.80, 0.92, 0.70), 0.8 * step(-0.35, -0.05, pore) * (0.4 + 0.6 * step(0.35, 0.65, g + 0.1)))
P['pipe'] = over(P['pipe'], (0.01, 0.05, 0.05), step(0.0, 0.25, pore))
P['pipe'] = over(P['pipe'], (0.84, 0.94, 0.74), 0.7 * step(0.94, 0.985, V))
P['hole'] = ramp(V ** 1.5 + 0.2 * (g - 0.5), (0.004, 0.015, 0.02), (0.02, 0.08, 0.07), (0.10, 0.30, 0.20), (0.55, 0.74, 0.50))
g = rough(5, 30, 41)
P['vine'] = ramp(0.35 + 0.8 * (g - 0.5) + 0.25 * np.sin(V * 190 + g * 6) * 0.5, (0.04, 0.01, 0.05), (0.16, 0.04, 0.13), (0.34, 0.12, 0.24), (0.62, 0.36, 0.44))
g = rough(6, 6, 43)
P['node'] = ramp(0.0 + 0.85 * V + 0.35 * (g - 0.5), (0.03, 0.10, 0.08), (0.10, 0.34, 0.22), (0.42, 0.68, 0.44), (0.88, 0.95, 0.74))
P['node'] = over(P['node'], (0.34, 0.03, 0.15), step(0.72, 0.86, V + (g - 0.5) * 0.12))
g = rough(8, 8, 47)
P['bell'] = ramp(0.86 - 0.62 * V + 0.35 * (g - 0.5) + 0.22 * ribs(12, 49, 0.01) - 0.1, (0.12, 0.02, 0.18), (0.42, 0.09, 0.42), (0.76, 0.26, 0.64), (1.0, 0.72, 0.86))
P['bell'] = over(P['bell'], (0.16, 0.02, 0.22), 0.75 * step(0.35, 0.75, spots(16, 0.05, 0.11, 51, 1.6, 0.45, 0.95) + 0.4))
P['bell'] = over(P['bell'], (0.10, 0.01, 0.15), 0.8 * step(0.12, 0.05, V) * step(0.03, 0.05, V))
P['thread'] = ramp(0.95 - 0.8 * V + 0.25 * (rough(3, 24, 53) - 0.5), (0.30, 0.05, 0.32), (0.66, 0.18, 0.52), (0.95, 0.55, 0.76), (1.0, 0.82, 0.90))
# (Deeper and less even than laid down: grime in broad patches, every foot dark.)
for i, k in enumerate(P):
    P[k] = np.clip(P[k], 0, 1) ** 1.12 * (0.62 + 0.62 * rough(5, 7, 100 + i))[..., None] * (U * 0 + 1 if k in ('bell', 'thread', 'hole') else 0.45 + 0.55 * step(0, 0.35, V))[..., None]
# As the game shows them (its light darkens the deep greens to black and burns the pinks): lifted, or dulled.
for k, (power, gain) in {'stem': (0.62, 1.05), 'pod': (0.72, 1.05), 'fan': (0.66, 1.0), 'pipe': (0.66, 1.05), 'hole': (0.85, 1.0), 'vine': (0.62, 1.0), 'node': (0.66, 1.05), 'bell': (0.95, 0.72), 'thread': (0.9, 0.75)}.items():
    P[k] = np.clip(P[k], 0, 1) ** power * gain
# (Its warm sun turns jade to olive and garnet to scarlet: both laid down colder.)
for k, tint in {'pipe': (0.60, 0.88, 1.0), 'node': (0.64, 0.88, 0.98), 'stem': (0.72, 0.94, 0.86), 'pod': (0.50, 0.40, 0.95)}.items():
    P[k] = P[k] * np.array(tint)
for k in ('pipe', 'node'): # milky: its darks and its lights nearer one pale blue-green, the pores left dark
    P[k] = over(P[k], (0.30, 0.52, 0.47), 0.42 * step(0.08, 0.3, P[k][..., 1]))
grey = (P['bell'] @ np.array([0.3, 0.59, 0.11]))[..., None]
P['bell'] = P['bell'] * 0.72 + grey * np.array([0.34, 0.26, 0.34])
# The bells deep violet or a blue cyan, away from the ground's turquoise veins (the user, 24/12: « Peut-être privilégier un violet profond, ou un cyan. »).
HUE = {'violet': ((0.02, 0.005, 0.08), (0.10, 0.026, 0.30), (0.25, 0.08, 0.60), (0.64, 0.42, 0.96)),
       'cyan': ((0.0, 0.03, 0.09), (0.0, 0.22, 0.42), (0.03, 0.56, 0.82), (0.62, 0.94, 1.0))}[os.environ.get('OMBRELLE', 'violet')]
for k, (dark, light) in {'bell': (0.05, 0.42), 'thread': (0.10, 0.62), 'flesh': (0.0, 0.5)}.items():
    P[k] = ramp((P[k] @ np.array([0.3, 0.59, 0.11]) - dark) / (light - dark), *HUE)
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

        def uv(i, k):
            s = k / many * laps * 2 % 2 if around else k / (many - 1)
            if around and k and k % many == 0 and laps == int(laps):
                s = 0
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


forms = {}
f = forms['etr_crosse'] = Form()
f.crook((-0.05, 0.02, -0.03), 0.65, 0.86, 0.058, 0.25)
f.crook((0.10, 0.12, -0.03), 0.95, 0.50, 0.046, 0.18)
f.crook((-0.14, -0.06, -0.03), 3.8, 0.60, 0.048, 0.19)
f.crook((0.06, -0.14, -0.03), 0.3, 0.24, 0.036, 0.12)
f = forms['etr_membrane'] = Form()
f.fan((0, 0.05, -0.03), -0.85, 0.74, 1.12, 0.35)
f.fan((0.20, -0.06, -0.03), -0.15, 0.50, 1.05, 0.40, 7)
f.fan((-0.12, -0.20, -0.03), -1.6, 0.42, 1.10, 0.40, 7)
f = forms['etr_eponge'] = Form()
for x, y, h, r, lean in ((0, 0.03, 0.82, 0.125, 0.05), (0.21, 0.02, 0.56, 0.10, 0.12), (-0.18, -0.06, 0.62, 0.105, 0.10), (0.05, -0.20, 0.36, 0.09, 0.10), (-0.08, 0.20, 0.44, 0.085, 0.12), (0.24, -0.20, 0.20, 0.065, 0.07)):
    f.pipe((x, y, -0.04), math.atan2(y, x + 0.001), h, r, lean)
f = forms['etr_liane'] = Form()
for turn, long, bends in ((-0.3, 1.05, 1.1), (1.5, 0.75, 1.3), (2.75, 0.95, 0.9), (4.3, 0.90, 1.2)):
    f.vine((math.cos(turn) * 0.05, math.sin(turn) * 0.05, 0), turn, long, 0.062, bends, 0.16)
for x, y, s in ((0, 0, 1.5), (0.10, -0.07, 1.1), (-0.09, -0.06, 1.2)):
    f.ball((x, y, -0.02), 0.075 * s, 0.27 * s, 'node', Vector((x, y, 0.25)), 8, 5)
f = forms['etr_meduse'] = Form()
f.jelly((0, 0, -0.03), 0.6, 0.98, 0.33, 0.12)
f.jelly((0.05, -0.12, -0.03), -0.75, 0.52, 0.20, 0.30)
f.jelly((-0.08, 0.02, -0.03), 3.6, 0.36, 0.15, 0.32)
# (Ribbed membranes and sponge pipes: made, so the other forms keep their throws of the dice, then left out. The user, 24/12:
# « Finalement pas fana de ces plantes là. », « Ces plantes là sont à retirer leur look est trop basique. »)
del forms['etr_membrane'], forms['etr_eponge']

SIZE = 1024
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
result = bpy.data.images.new('plantes-etrange', SIZE, SIZE)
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
lit[:] = np.clip(lit * 1.3, 0, 1) # as light as it was painted: the shade alone is added
result.pixels = lit
result.pack()
final = bpy.data.materials.new('plantes-etrange')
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
if not rest:
    sys.exit()
sheet, figure, pictures = rest

# ---- the sheet, from the game's camera (45°, 35° down, no perspective) ----
view = Vector((math.cos(math.radians(-45)) * math.cos(math.radians(35)), math.sin(math.radians(-45)) * math.cos(math.radians(35)), math.sin(math.radians(35))))
right, far = Vector((math.sqrt(0.5), math.sqrt(0.5), 0)), Vector((-math.sqrt(0.5), math.sqrt(0.5), 0))
for k, ob in enumerate(objs):
    ob.location = right * ((k % 3) * 1.75 - 1.75) + far * (1.15 - 2.3 * (k // 3))
old = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=figure)
new = [o for o in bpy.data.objects if o not in old]
bpy.context.view_layer.update()
box = [o.matrix_world @ Vector(c) for o in new if o.type == 'MESH' for c in o.bound_box]
low, high = min(p.z for p in box), max(p.z for p in box)
hold = bpy.data.objects.new('figure', None)
sc.collection.objects.link(hold)
for o in new:
    if o.parent is None:
        o.parent = hold
hold.scale = [0.95 / (high - low)] * 3
hold.rotation_euler.z = math.radians(45)
hold.location = right * 0.88 + far * 0.0 + Vector((0, 0, -low * 0.95 / (high - low)))
bpy.ops.mesh.primitive_plane_add(size=16)
s = bpy.data.materials.new('sol')
s.use_nodes = True
N, L = s.node_tree.nodes, s.node_tree.links
t, m, c = N.new('ShaderNodeTexImage'), N.new('ShaderNodeMapping'), N.new('ShaderNodeTexCoord')
t.image = bpy.data.images.load(pictures + '/etrange-sol.jpg')
m.inputs['Scale'].default_value = (0.2, 0.2, 0.2)
tint = N.new('ShaderNodeMix')
tint.data_type, tint.blend_type = 'RGBA', 'MULTIPLY'
tint.inputs[0].default_value = 1
tint.inputs[7].default_value = (0.42, 0.42, 0.60, 1)
L.new(c.outputs['Object'], m.inputs[0]); L.new(m.outputs[0], t.inputs[0]); L.new(t.outputs[0], tint.inputs[6])
L.new(tint.outputs[2], N['Principled BSDF'].inputs['Base Color'])
N['Principled BSDF'].inputs['Roughness'].default_value = 0.95
bpy.context.object.data.materials.append(s)
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
sun.data.energy, sun.data.angle = 3.4, 0.05
sun.rotation_euler = Vector((-22, 12, 40)).to_track_quat('Z', 'Y').to_euler()
sc.collection.objects.link(sun)
sc.world.node_tree.nodes['Background'].inputs[0].default_value = (0.72, 0.78, 1, 1)
sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.75
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
cam.data.type, cam.data.ortho_scale = 'ORTHO', 5.5
cam.location = view * 20 + Vector((0, 0, 0.35))
cam.rotation_euler = view.to_track_quat('Z', 'Y').to_euler()
sc.collection.objects.link(cam)
sc.camera = cam
sc.render.engine = 'CYCLES'
sc.cycles.samples, sc.cycles.use_denoising = 24, True
sc.view_settings.view_transform = 'Standard'
sc.render.resolution_x, sc.render.resolution_y = 1650, 1150
sc.render.filepath = sheet
bpy.ops.render.render(write_still=True)
