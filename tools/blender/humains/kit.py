"""Human buildings made by hand in Blender: volumes (lathes, lofts, pipes with their flanges and even elbows, ribs), one
colour texture with its light painted in, one `meshy` material, as the game's team paint and living glass expect.

Shapes are given in the game's own space: x right, y up, z to the front, in tiles. A building's script calls the shapes
of `Building`, then `cook(b, out, lines)`: UVs packed, occlusion baked, colour painted texel by texel, .glb and 2048 px
.png written.
"""
import math

import bpy
import numpy as np
from mathutils.kdtree import KDTree

PX = 2048
MATS = ['pierre', 'bleu', 'or', 'cuivre', 'verre', 'cyan', 'noir', 'brique', 'fer', 'bronze', 'dalle', 'bande', 'vide', 'patine', 'bois', 'toile', 'copie', 'neuf']
V = lambda *a: np.array(a, float)
unit = lambda a: a / max(np.linalg.norm(a), 1e-9)


class Building:
    def __init__(self):
        self.flanges = []  # of the pipes: their place, the way of the pipe, its radius
        self.copied = None  # the texture of faces taken already painted (matter 'copie'), and each chart's corner and scale in it
        self.verts, self.faces, self.charts = [], [], []  # a face: vertex numbers, their place in its chart, matter, chart

    def grid(self, P, mats, close=False):
        """Rows of points, outward when the way along the rows crossed with the way along a row points out."""
        P = np.asarray(P, float)
        ni, nj = P.shape[:2]
        rows = [mats] * (ni - 1) if isinstance(mats, str) else list(mats)
        first, chart = len(self.verts), len(self.charts)
        ids = np.zeros((ni, nj), int)
        for i in range(ni):
            point = np.ptp(P[i], axis=0).max() < 1e-6
            for j in range(nj):
                if point and j:
                    ids[i, j] = ids[i, 0]
                else:
                    ids[i, j] = len(self.verts)
                    self.verts.append(P[i, j])
        Q = np.concatenate([P, P[:, :1]], 1) if close else P
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1))]
        wide = np.linalg.norm(np.diff(Q, axis=1), axis=2)
        t = np.r_[0, np.cumsum(wide[wide.sum(1).argmax()])]
        for i in range(ni - 1):
            for j in range(Q.shape[1] - 1):
                k = (j + 1) % nj
                c = [(ids[i, j], (s[i], t[j])), (ids[i + 1, j], (s[i + 1], t[j])), (ids[i + 1, k], (s[i + 1], t[j + 1])), (ids[i, k], (s[i], t[j + 1]))]
                c = [q for n, q in enumerate(c) if q[0] != c[n - 1][0]]
                if len(c) > 2:
                    self.faces.append(([q[0] for q in c], [q[1] for q in c], rows[i], chart))
        self.charts.append((s[-1], t[-1]))
        return ids[0], ids[-1]

    def lathe(self, at, profile, sides, mats, squash=(1, 1), turn=0.0):
        """profile: (radius, height) from the bottom up; mats: one for all, or one a step."""
        a = turn + np.arange(sides) * 2 * math.pi / sides
        ring = np.c_[np.cos(a) * squash[0], np.zeros(sides), np.sin(a) * squash[1]]
        return self.grid([V(*at) + ring * r + V(0, y, 0) for r, y in profile], mats, True)

    def loft(self, rings, mats, cap=None):
        """rings: outlines of as many points, from the bottom up, each run from +x towards +z; cap: the top's matter."""
        got = self.grid(rings, mats, True)
        if cap:
            top = np.asarray(rings[-1], float)
            lo = top.min(0)
            self.faces.append((list(got[1][::-1]), [(p[2] - lo[2], p[0] - lo[0]) for p in top[::-1]], cap, len(self.charts)))
            self.charts.append((np.ptp(top[:, 2]), np.ptp(top[:, 0])))

    def block(self, x0, x1, z0, z1, levels, mats='pierre', cut=0.0, cap='pierre'):
        """A chamfered slab: levels (height, inset)."""
        def outline(y, i):
            a, b, c, d = x0 + i, x1 - i, z0 + i, z1 - i
            if not cut:
                return [V(b, y, c), V(b, y, d), V(a, y, d), V(a, y, c)]
            return [V(b, y, c + cut), V(b, y, d - cut), V(b - cut, y, d), V(a + cut, y, d), V(a, y, d - cut), V(a, y, c + cut), V(a + cut, y, c), V(b - cut, y, c)]
        self.loft([outline(y, i) for y, i in levels], mats, cap)

    def plate(self, front, back, mat, side=None):
        """A flat piece: its front outline, turning left seen from outside, a side round it when `back` is given."""
        front = np.asarray(front, float)
        o = front[0]
        ax = unit(front[1] - o)
        up = unit(np.cross(unit(np.cross(front - o, np.roll(front, -1, 0) - o).sum(0)), ax))  # the whole face's normal: its corners by `o` may lie in line
        flat = np.c_[(front - o) @ up, (front - o) @ ax]
        flat -= flat.min(0)
        n = len(self.verts)
        self.verts += list(front)
        self.faces.append((list(range(n, n + len(front))), [tuple(q) for q in flat], mat, len(self.charts)))
        self.charts.append(tuple(np.ptp(flat, axis=0)))
        if back is not None:
            self.grid([np.asarray(back, float)[::-1], front[::-1]], side or mat, True)

    def rib(self, path, out, w, h, mat):
        path, out = np.asarray(path, float), np.asarray(out, float)
        T = np.gradient(path, axis=0)
        side = np.array([unit(np.cross(o, d)) for o, d in zip(out, T)])
        self.grid(np.stack([path - side * w / 2, path + out * h, path + side * w / 2], 1), mat)

    def pipe(self, points, r, mat, bend=0.09, flanges=(), sides=6, seat=True, big=1.6, wide=0.018, steps=2):
        """A pipe through the points, its elbows arcs of the same radius, a flange at both ends (`seat`) and at the
        distances `flanges` (negative: from the end)."""
        p = [V(*q) for q in points]
        way, bent = [p[0]], []
        for a, c, b in zip(p, p[1:], p[2:]):
            d1, d2 = unit(c - a), unit(b - c)
            turn = math.acos(np.clip(d1 @ d2, -1, 1))
            if turn < 0.02:
                way.append(c)
                continue
            L = bend * math.tan(turn / 2)
            p1, p2 = c - d1 * L, c + d2 * L
            hub = c + unit(d2 - d1) * bend / math.cos(turn / 2)
            for k in range(steps + 1):
                u = k / steps
                way.append(hub + (math.sin((1 - u) * turn) * (p1 - hub) + math.sin(u * turn) * (p2 - hub)) / math.sin(turn))
        way = np.array(way + [p[-1]])
        far = np.r_[0, np.cumsum(np.linalg.norm(np.diff(way, axis=0), axis=1))]
        at = lambda d: np.array([np.interp(d, far, way[:, k]) for k in range(3)])
        marks = [(d if d >= 0 else far[-1] + d) for d in flanges] + ([wide / 2, far[-1] - wide / 2] if seat else [])
        st = [(d, r, 0) for d in far if not any(abs(d - m) < wide * 0.75 for m in marks)]
        for m in marks:
            self.flanges.append((at(m), unit(at(min(m + 0.004, far[-1])) - at(max(m - 0.004, 0))), r))
            st += [(m - wide / 2, r, 0), (m - wide / 2, r * big, 1), (m + wide / 2, r * big, 2), (m + wide / 2, r, 3)]
        st.sort(key=lambda q: (round(q[0], 6), q[2] % 3 if q[2] != 3 else 3))
        rings, n = [], None
        for d, rad, _ in st:
            e = 0.004
            T = unit(at(min(d + e, far[-1])) - at(max(d - e, 0)))
            n = unit(np.cross(T, V(0, 0, 1) if abs(T[2]) < 0.9 else V(1, 0, 0))) if n is None else unit(n - T * (n @ T))
            b = np.cross(n, T)
            a = np.arange(sides) * 2 * math.pi / sides
            rings.append(at(d) + rad * (np.outer(np.cos(a), n) + np.outer(np.sin(a), b)))
        kinds = ['or' if max(p[1], q[1]) > r * 1.01 else mat for p, q in zip(st, st[1:])]
        self.grid(rings, kinds, True)


def pack(charts, gap=5 / PX):
    """Rectangles on shelves, at the largest scale that fits. Returns their corners, whether turned, and the scale."""
    size = np.array([(max(a, b), min(a, b)) for a, b in charts])
    order = np.argsort(-size[:, 1])

    def lay(k):
        x = y = tall = gap
        at = np.zeros((len(size), 2))
        tall = 0
        for i in order:
            w, h = size[i] * k + gap
            if w + gap > 1:
                return None
            if x + w > 1:
                x, y, tall = gap, y + tall, 0
            if y + h > 1:
                return None
            at[i] = x, y
            x, tall = x + w, max(tall, h)
        return at
    lo, hi = 0.0, 10.0
    for _ in range(40):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if lay(mid) is not None else (lo, mid)
    return lay(lo), [a >= b for a, b in charts], lo


def noise(p, seed=0):
    """Smooth noise 0..1 at points n x 3."""
    i = np.floor(p).astype(np.int64)
    f = p - i
    f = f * f * (3 - 2 * f)
    out = np.zeros(len(p), np.float32)
    for c in range(8):
        o = np.array([c & 1, c >> 1 & 1, c >> 2 & 1])
        q = i + o
        h = (q[:, 0] * 374761393 + q[:, 1] * 668265263 + q[:, 2] * 2147483647 + seed * 1274126177) & 0xFFFFFFFF
        h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
        out += ((h ^ (h >> 16)) & 0xFFFF) / 65535 * np.prod(np.where(o, f, 1 - f), axis=1)
    return out


step = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
mix = lambda a, b, k: a + (b - a) * k[:, None]
RGB = lambda *a: np.array(a, np.float32) / 255


def ramp(k, *cols):
    k = np.clip(k, 0, 1) * (len(cols) - 1)
    i = np.minimum(k.astype(int), len(cols) - 2)
    c = np.array(cols)
    return c[i] + (c[i + 1] - c[i]) * (k - i)[:, None]


def courses(s, t, seed, high, wide):
    """Blocks in courses: the hash of each texel's block, its distance to the joint, its place up the block."""
    row = np.floor(s / high)
    x = t / wide + 0.5 * (row % 2)
    col = np.floor(x)
    h = noise(np.c_[row * 7 + 0.001, col * 13 + 0.001, seed * 3.0], 5)
    u, v = (s / high - row) * high, (x - col) * wide
    return h, np.minimum(np.minimum(u, high - u), np.minimum(v, wide - v)), u / high


def paint(mat, P, N, s, t, chart, ao, edge, glow, marks=()):
    """The colour of every texel, its light painted in. glow: distance to the lines of energy."""
    out = np.zeros((len(P), 3), np.float32)
    L, H = unit(V(0.45, 0.8, 0.5)), unit(V(0.5, 0.9, 0.75))
    lit, shine = N @ L, np.clip(N @ H, 0, 1)
    soft, fine = noise(P * 9, 1), noise(P * 42, 2)
    for name in np.unique(mat):
        k = mat == name
        kind, p, n = MATS[name], P[k], N[k]
        l, a, e, f, g = lit[k], ao[k], edge[k], fine[k], soft[k]
        if kind in ('pierre', 'bleu', 'brique', 'dalle'):
            size = {'pierre': (0.10, 0.20), 'bleu': (0.085, 0.13), 'brique': (0.045, 0.09), 'dalle': (0.115, 0.115)}[kind]
            h, j, u = courses(s[k], t[k], chart[k], *size)
            c = {'pierre': ramp(h * 0.7 + g * 0.3, RGB(136, 127, 111), RGB(158, 148, 129), RGB(176, 166, 145)),
                 'bleu': ramp(h * 0.7 + g * 0.3, RGB(22, 48, 134), RGB(30, 63, 162), RGB(42, 80, 186)),
                 'dalle': ramp(h * 0.6 + g * 0.4, RGB(112, 109, 98), RGB(130, 126, 113), RGB(144, 139, 124)),
                 'brique': ramp(h, RGB(112, 66, 40), RGB(138, 84, 50))}[kind]
            c = c * (0.93 + 0.14 * f)[:, None] * (0.95 + 0.1 * u)[:, None]
            c = mix(c, c * 1.18, step(j, 0.012, 0.005) * step(u, 0.5, 1))
            c = mix(c, c * 0.58, step(j, 0.005, 0.002))
            c = c * (0.74 + 0.32 * np.clip(l, 0, 1))[:, None]
            c = mix(c, np.minimum(c * 1.3 + 0.02, 1), step(e, 0.013, 0.004) * (0.55 + 0.45 * f))
            c = c * (0.4 + 0.6 * a ** 1.2)[:, None] * (0.8 + 0.2 * step(p[:, 1], 0, 0.14))[:, None]
        elif kind in ('or', 'cuivre'):
            dark, body, pale = ((RGB(50, 34, 10), RGB(138, 102, 30), RGB(178, 150, 70)) if kind == 'or' else (RGB(40, 24, 17), RGB(102, 64, 43), RGB(178, 134, 96)))
            c = ramp(0.42 + 0.36 * l + 0.10 * (g - 0.5) + 0.3 * step(shine[k], 0.9, 0.99) - 0.12 * step(n[:, 1], 0, -0.7), dark, body, body, pale)
            if kind == 'cuivre':  # a light patina: browner clouds, a breath of verdigris where the light does not fall, a pale streak
                c = c * (0.80 + 0.36 * g + 0.10 * f)[:, None]
                c = mix(c, RGB(66, 84, 70), step(g + 0.25 * f - 0.25 * l, 0.62, 0.86) * 0.34)
                c = mix(c, pale, step(shine[k], 0.86, 0.97) * (0.25 + 0.4 * f))
            c = np.minimum(mix(c, c * 1.3, step(e, 0.008, 0.002) * 0.7), 0.67)  # under what the game takes for a lamp (life.ts, warm)
            c = c * (0.42 + 0.58 * a)[:, None]
        elif kind in ('fer', 'bronze', 'bande', 'vide', 'patine'):
            cols = {'fer': (RGB(30, 30, 34), RGB(62, 63, 68), RGB(116, 116, 120)), 'bronze': (RGB(38, 27, 19), RGB(84, 63, 43), RGB(132, 104, 74)),
                    'bande': (RGB(9, 18, 70), RGB(14, 28, 100), RGB(26, 44, 126)), 'vide': (RGB(66, 84, 72), RGB(104, 126, 110), RGB(170, 190, 176)),
                    'patine': (RGB(30, 20, 15), RGB(88, 58, 41), RGB(156, 114, 84))}[kind]
            c = ramp(0.30 + 0.34 * l + 0.22 * (g - 0.5) + 0.14 * (f - 0.5) + (0.35 * step(shine[k], 0.93, 0.99) if kind == 'vide' else 0), *cols)
            c = np.minimum(mix(c, c * 1.55 + 0.02, step(e, 0.011, 0.003) * (0.45 + 0.4 * f)), 0.67)
            c = c * (0.42 + 0.58 * a)[:, None]
        elif kind in ('bois', 'neuf', 'toile'):  # a building site's: old timber, or new and pale, each piece its own shade, its grain along it; canvas in folds
            h = noise(np.c_[chart[k] * 7.0 + 0.001, chart[k] * 0.0, chart[k] * 3.0], 6)
            grain = noise(np.c_[s[k] * 7, t[k] * 130, chart[k] * 5.0], 7)
            if kind == 'neuf':
                c = ramp(0.45 * h + 0.55 * grain, RGB(142, 112, 72), RGB(178, 146, 98), RGB(204, 174, 124))
            elif kind == 'bois':
                c = ramp(0.55 * h + 0.45 * grain, RGB(84, 62, 41), RGB(128, 98, 64), RGB(164, 134, 94))
            else:
                c = ramp(0.5 * noise(np.c_[t[k] * 16, s[k] * 2, chart[k] * 5.0], 7) + 0.3 * g + 0.2 * f, RGB(118, 108, 86), RGB(158, 146, 118), RGB(182, 170, 140))
            c = c * (0.72 + 0.34 * np.clip(l, 0, 1))[:, None]
            c = np.minimum(mix(c, c * 1.3 + 0.02, step(e, 0.009, 0.003) * (0.4 + 0.4 * f)), 0.72)
            c = c * (0.42 + 0.58 * a)[:, None]
        elif kind == 'verre':
            swirl = noise(p * 7 + noise(p * 5, 8)[:, None] * 2.2, 9)
            c = ramp(0.05 + 0.45 * swirl + 0.5 * step(n[:, 1], -0.1, 0.9), RGB(10, 112, 46), RGB(26, 170, 74), RGB(64, 214, 118), RGB(132, 236, 170))
            c = mix(c, RGB(170, 246, 196), step(shine[k], 0.965, 0.985) * 0.6)
            c = mix(c, RGB(5, 62, 28), step(a, 0.62, 0.2) * 0.7)
        elif kind == 'cyan':
            c = ramp(0.35 + 0.5 * l + 0.2 * f, RGB(20, 170, 170), RGB(60, 226, 220), RGB(190, 255, 250))
        else:
            c = np.tile(RGB(20, 16, 14), (k.sum(), 1))
        if kind == 'pierre':
            c = mix(c, RGB(40, 170, 180), step(glow[k], 0.045, 0.0) * 0.45)
            c = mix(c, RGB(80, 235, 235), step(glow[k], 0.0105, 0.006))
        if kind in ('bleu', 'bande'):  # in the shade too, blue enough for the game to paint the player's colour over it (models.ts teamMask)
            lin = np.clip(c, 0, 1) ** 2.2
            c[:, 2] = np.maximum(c[:, 2], (0.135 + np.maximum(lin[:, 0] * 1.5, lin[:, 1])) ** (1 / 2.2))
        out[k] = c
    for kinds, w, c in marks:  # what is painted over: windows, planks, rivets, a crest
        w = np.where(np.isin(mat, [MATS.index(m) for m in kinds]), w, 0)
        out = mix(out, np.asarray(c) * (0.5 + 0.5 * ao)[:, None], w)
    return out


def cook(b, out, lines, samples=48, marks=None, tone=None):
    """lines: function of points and normals, their distance to the nearest line of energy. marks: the same, a list of
    (matters, strength, colour) painted over. tone: the same, the shade the rest is multiplied by."""
    sc = bpy.context.scene
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    me = bpy.data.meshes.new('Mesh')
    me.from_pydata([(p[0], -p[2], p[1]) for p in b.verts], [], [f[0] for f in b.faces])
    at, along, scale = pack(b.charts)
    print('texture :', round(scale * PX), 'px par case')
    st = np.array([q for f in b.faces for q in f[1]], float)
    of = np.array([f[3] for f in b.faces for _ in f[1]])
    lng = np.array(along)[of]
    uv = np.where(lng[:, None], st, st[:, ::-1]) * scale + at[of]
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.ravel())
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(42))
    me.validate(clean_customdata=False)
    ob = bpy.data.objects.new('Mesh', me)
    sc.collection.objects.link(ob)
    img = bpy.data.images.new('ombre', PX, PX, float_buffer=True)
    for old in list(bpy.data.materials):  # the finished building's, read before: the game wants this very name
        bpy.data.materials.remove(old)
    m = bpy.data.materials.new('meshy')
    assert m.name == 'meshy'
    m.use_nodes = True
    nodes, bsdf = m.node_tree.nodes, next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = img
    nodes.active = tex
    me.materials.append(m)

    # occlusion, the ground under it
    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, -0.002))
    ground = bpy.context.object
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.world = sc.world or bpy.data.worlds.new('monde')
    sc.world.light_settings.distance = 0.45
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type='AO', margin=6)
    bpy.data.objects.remove(ground)
    ao = np.empty(PX * PX * 4, np.float32)
    img.pixels.foreach_get(ao)
    ao = ao.reshape(PX, PX, 4)[..., 0]

    # every texel's place on the building
    me.calc_loop_triangles()
    pos = np.array(b.verts, float)
    nor = np.empty(len(me.loops) * 3, np.float32)
    me.corner_normals.foreach_get('vector', nor)
    nor = nor.reshape(-1, 3)[:, [0, 2, 1]] * (1, 1, -1)
    who = np.array([l.vertex_index for l in me.loops])
    kinds = np.array([MATS.index(f[2]) for f in b.faces])
    A = np.zeros((PX, PX, 8), np.float32)
    M = np.full((PX, PX), -1, np.int16)
    C = np.zeros((PX, PX), np.int32)
    for tri in me.loop_triangles:
        l = list(tri.loops)
        q = uv[l] * PX
        lo, hi = np.maximum(np.floor(q.min(0)).astype(int) - 2, 0), np.minimum(np.ceil(q.max(0)).astype(int) + 3, PX)
        x, y = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1]))
        d = (q[1, 1] - q[2, 1]) * (q[0, 0] - q[2, 0]) + (q[2, 0] - q[1, 0]) * (q[0, 1] - q[2, 1])
        if abs(d) < 1e-9:
            continue
        X, Y = x + 0.5 - q[2, 0], y + 0.5 - q[2, 1]
        g = ((q[1, 1] - q[2, 1]) * X + (q[2, 0] - q[1, 0]) * Y) / d
        h = ((q[2, 1] - q[0, 1]) * X + (q[0, 0] - q[2, 0]) * Y) / d
        inside = (g >= 0) & (h >= 0) & (g + h <= 1)
        sides = [np.linalg.norm(q[i] - q[j]) for i, j in ((1, 2), (2, 0), (0, 1))]
        px = [c * abs(d) / max(z, 1e-6) for c, z in zip((g, h, 1 - g - h), sides)]
        near = (px[0] > -2) & (px[1] > -2) & (px[2] > -2)
        k = inside | (near & (M[y, x] < 0))
        w = np.c_[g[k], h[k], 1 - g[k] - h[k]].clip(-0.5, 1.5)
        A[y[k], x[k]] = np.c_[w @ pos[who[l]], w @ nor[l], w @ st[l]]
        M[y[k], x[k]], C[y[k], x[k]] = kinds[tri.polygon_index], b.faces[tri.polygon_index][3]

    # the ridges: sharp edges that stand out catch the light
    sides = {}
    for f in me.polygons:
        for e in f.edge_keys:
            sides.setdefault(e, []).append(f)
    dots = []
    for (i, j), f in sides.items():
        if len(f) == 2 and f[0].normal.angle(f[1].normal, 0) > 0.6 and (f[1].center - f[0].center).dot(f[0].normal) < 0:
            n = max(2, int(np.linalg.norm(pos[i] - pos[j]) / 0.006))
            dots += [pos[i] + (pos[j] - pos[i]) * u for u in np.linspace(0, 1, n)]
    tree = KDTree(len(dots))
    for i, d in enumerate(dots):
        tree.insert(d, i)
    tree.balance()
    on = M >= 0
    ys, xs = np.nonzero(on)
    P, N = A[ys, xs, :3], A[ys, xs, 3:6]
    N = N / np.maximum(np.linalg.norm(N, axis=1), 1e-6)[:, None]
    coarse, back = np.unique((ys // 2) * PX + xs // 2, return_inverse=True)
    first = np.zeros(len(coarse), int)
    first[back] = np.arange(len(ys))
    edge = np.array([tree.find(P[i])[2] for i in first], np.float32)[back]
    col = paint(M[ys, xs], P, N, A[ys, xs, 6], A[ys, xs, 7], C[ys, xs], ao[ys, xs], edge, lines(P, N), marks(P, N) if marks else ())
    if b.copied:
        src, where = b.copied
        k = np.nonzero(M[ys, xs] == MATS.index('copie'))[0]
        w = np.array([where.get(c, (0, 0, 1)) for c in range(len(b.charts))])[C[ys[k], xs[k]]]
        q = (A[ys[k], xs[k], 6:8] / w[:, 2:] + w[:, :2]) * src.shape[0] - 0.5
        i = np.clip(np.floor(q).astype(int), 0, src.shape[0] - 2)
        f = np.clip(q - i, 0, 1)
        at = lambda dx, dy: src[i[:, 1] + dy, i[:, 0] + dx]
        col[k] = ((at(0, 0) * (1 - f[:, :1]) + at(1, 0) * f[:, :1]) * (1 - f[:, 1:]) + (at(0, 1) * (1 - f[:, :1]) + at(1, 1) * f[:, :1]) * f[:, 1:])
        for kinds, w, c in marks(P, N) if marks else ():  # painted over it too
            if 'copie' in kinds:
                worn = np.clip(0.45 + 1.25 * col[k].mean(1), 0.62, 1.25)  # the stone's joints and wear show through
                col[k] = mix(col[k], (np.broadcast_to(c, P.shape) * (0.5 + 0.5 * ao[ys, xs])[:, None])[k] * worn[:, None], w[k])
    if tone:
        free = np.ones(len(P))
        for kinds, w, _ in marks(P, N) if marks else ():
            free = np.minimum(free, 1 - np.where(np.isin(M[ys, xs], [MATS.index(m) for m in kinds]), w, 0))
        col = mix(col, col * tone(P, N, [MATS[m] for m in M[ys, xs]]), free)
    full = np.zeros((PX, PX, 4), np.float32)
    full[ys, xs, :3], full[ys, xs, 3] = np.clip(col, 0, 1), 1
    for _ in range(6):
        empty = full[..., 3] < 0.5
        tot = sum(np.roll(full, d, ax) for ax, d in ((0, 1), (0, -1), (1, 1), (1, -1)))
        ok = empty & (tot[..., 3] > 0.5)
        full[ok] = tot[ok] / tot[ok][:, 3:]
    full[..., 3] = 1
    done = bpy.data.images.new('couleur', PX, PX)
    done.pixels.foreach_set(full.ravel())
    done.filepath_raw, done.file_format = out + '-couleur.png', 'PNG'
    done.save()
    tex.image = done
    m.node_tree.links.new(tex.outputs[0], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value, bsdf.inputs['Metallic'].default_value = 0.8, 0
    box = pos.min(0).round(3), pos.max(0).round(3)
    print('triangles :', len(me.loop_triangles), 'sommets :', len(pos), 'boîte :', *box)
    bpy.ops.wm.save_as_mainfile(filepath=out + '.blend')
    bpy.ops.export_scene.gltf(filepath=out + '-brut.glb', use_selection=True, export_apply=True, export_animations=False, export_image_format='WEBP')
    return ob
