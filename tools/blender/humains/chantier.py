"""A Human building's site, what every one of them shares (the user, 26/12: « Oui, pars là-dessus » : the walls cut out of
each building, one common scaffolding, two states, one for the small ones). The scaffolding is put together from pieces
of their own size at the width and height asked for: poles, boards, rails, braces, ladders, sheets, a hoist. Nothing is
stretched: a longer side takes more poles and more boards. Lengths in tiles; y up, front +z.
"""
import math
import os
import runpy
import sys

import bpy
import numpy as np

import kit
from kit import Building, V, unit

HERE = os.path.dirname(os.path.abspath(__file__))
FRONT = [V(1, 0, 0), V(0, 0, 1), V(-1, 0, 0), V(0, 0, -1)]  # the four sides, in the order of the corners below


def from_script(name):
    """A finished building of this folder, by its own script, not cooked: all its names."""
    cook, argv = kit.cook, sys.argv
    kit.cook, sys.argv = (lambda *a: None), ['', '--', '']
    try:
        return runpy.run_path(os.path.join(HERE, name))
    finally:
        kit.cook, sys.argv = cook, argv


def from_glb(glb, png):
    """A finished building already painted: its triangles, their colour copied from its picture. A chart: a piece of its
    picture all in one."""
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    bpy.ops.import_scene.gltf(filepath=glb)
    ob = next(o for o in bpy.data.objects if o.type == 'MESH')
    me = ob.data
    P = np.array([ob.matrix_world @ v.co for v in me.vertices])[:, [0, 2, 1]] * (1, 1, -1)
    uv = np.array([d.uv for d in me.uv_layers.active.data])
    b = Building()
    first, key = {}, []
    for p in P.round(5):
        key.append(first.setdefault(tuple(p), len(first)))
    b.verts = [V(*p) for p in first]
    tris = [list(f.loop_indices) for f in me.polygons]
    up = list(range(len(tris)))

    def root(i):
        while up[i] != i:
            up[i] = up[up[i]]
            i = up[i]
        return i
    seen = {}
    for i, t in enumerate(tris):
        for a in t:
            k = (key[me.loops[a].vertex_index], *uv[a].round(4))
            up[root(i)] = root(seen.setdefault(k, i))
    groups = {}
    for i in range(len(tris)):
        groups.setdefault(root(i), []).append(i)
    where = {}
    for g in groups.values():
        loops = [a for i in g for a in tris[i]]
        area = uvarea = 0
        for i in g:
            p, q = b.verts, uv[tris[i]]
            v = [p[key[me.loops[a].vertex_index]] for a in tris[i]]
            area += np.linalg.norm(np.cross(v[1] - v[0], v[2] - v[0]))
            uvarea += abs((q[1, 0] - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[1, 1] - q[0, 1]) * (q[2, 0] - q[0, 0]))
        k = math.sqrt(area / uvarea) if uvarea > 1e-12 else 1.0
        lo = uv[loops].min(0)
        c = len(b.charts)
        where[c] = (lo[0], lo[1], k)
        b.charts.append(tuple(np.maximum(np.ptp(uv[loops], axis=0) * k, 0.004)))
        for i in g:
            ids = [key[me.loops[a].vertex_index] for a in tris[i]]
            if len(set(ids)) == 3:
                b.faces.append((ids, [tuple((uv[a] - lo) * k) for a in tris[i]], 'copie', c))
    im = bpy.data.images.load(png)
    im.colorspace_settings.name = 'Non-Color'
    a = np.empty(len(im.pixels), np.float32)
    im.pixels.foreach_get(a)
    b.copied = a.reshape(im.size[1], im.size[0], 4)[..., :3], where
    return b


class Site(Building):
    def __init__(self, seed):
        super().__init__()
        self.rng = np.random.default_rng(seed)
        self.starts = []  # the first vertex of each piece, in the order they go up
        self.nodes = []  # (name, first vertex, origin)

    # ---- the building itself ----
    def take(self, full, height):
        """The finished building's faces, cut level: height(bounds of the part, a face's centre, its matter) says how
        high it stands there, None when it is not there yet. Never exactly at one of its own edges."""
        P = np.array(full.verts)
        bounds = {}
        for f in full.faces:
            lo, hi = bounds.get(f[3], (V(9, 9, 9), V(-9, -9, -9)))
            bounds[f[3]] = np.minimum(lo, P[f[0]].min(0)), np.maximum(hi, P[f[0]].max(0))
        chart, vert, where = {}, {}, {}

        def vertex(key, at):
            if key not in vert:
                vert[key] = len(self.verts)
                self.verts.append(at)
            return vert[key]
        for ids, st, mat, c in full.faces:
            h = height(*bounds[c], P[ids].mean(0), mat)
            if h is None:
                continue
            out = []
            for i, (v, q) in enumerate(zip(ids, st)):
                w, r = ids[i - 1], st[i - 1]
                yv, yw = P[v][1], P[w][1]
                if (yv <= h) != (yw <= h):
                    u = (h - yw) / (yv - yw)
                    at = P[w] + (P[v] - P[w]) * u
                    out.append((vertex((min(v, w), max(v, w), h), at), tuple(np.array(r) + (np.array(q) - r) * u)))
                if yv <= h:
                    out.append((vertex(v, P[v]), q))
            if len(out) > 2:
                if c not in chart:
                    chart[c] = len(self.charts)
                    self.charts.append(full.charts[c])
                    if full.copied:
                        where[chart[c]] = full.copied[1][c]
                self.faces.append(([q[0] for q in out], [q[1] for q in out], mat, chart[c]))
        if full.copied:
            self.copied = full.copied[0], where

    @staticmethod
    def square(x0, x1, z0, z1, n=3):
        """Four walls, each in n stretches: their outline at a height, and which stretch a point is on."""
        def ring(y):
            p = [V(x1, y, z0), V(x1, y, z1), V(x0, y, z1), V(x0, y, z0)]
            return [q + (r - q) * i / n for q, r in zip(p, p[1:] + p[:1]) for i in range(n)]

        def stretch(c):
            u, v = (c[0] - x0) / (x1 - x0) * 2 - 1, (c[2] - z0) / (z1 - z0) * 2 - 1
            side = int(np.argmax((u, v, -u, -v)))
            t = ((v + 1) / 2, (1 - u) / 2, (1 - v) / 2, (u + 1) / 2)[side]
            return side * n + int(np.clip(t * n, 0, n - 1))
        return ring, stretch

    def quad(self, pts, out, mat):
        p = np.asarray(pts, float)
        self.plate(p if np.cross(p[1] - p[0], p[2] - p[0]) @ V(*out) > 0 else p[::-1], None, mat)

    def inside(self, ring, H, floor, thick=0.11, lap=0.0, mat='pierre', ground='noir'):
        """The thickness of walls cut at H, one height a stretch: their tops, their inner face down to the floor.
        ring(y): the walls' outline at that height; lap: how far a top reaches out over what stands off the wall."""
        n = len(H)
        mid = lambda y: np.mean(ring(y), 0)

        def inner(y):
            p = np.asarray(ring(y), float)
            q = []
            for i in range(n):
                a, c = unit(p[i] - p[i - 1]), unit(p[(i + 1) % n] - p[i])
                na, nc = np.cross(a, V(0, 1, 0)), np.cross(c, V(0, 1, 0))
                na, nc = (m if m @ (mid(y) - p[i]) > 0 else -m for m in (na, nc))
                d = unit(na + nc)
                q.append(p[i] + d * thick / max(d @ na, 0.3))
            return q
        for k, h in enumerate(H):
            j = (k + 1) % n
            o, i, f = ring(h), inner(h), inner(floor)
            out = np.cross(unit(o[j] - o[k]), V(0, 1, 0))
            out = out if out @ (o[k] - mid(h)) > 0 else -out
            self.quad([o[k] + out * lap, o[j] + out * lap, i[j], i[k]], (0, 1, 0), mat)
            self.quad([i[k], i[j], f[j], f[k]], -out, mat)
            if H[j] != h:
                lo, hi = sorted((h, H[j]))
                self.quad([ring(lo)[j], ring(hi)[j], inner(hi)[j], inner(lo)[j]], unit(o[j] - o[k]) * (1 if h > H[j] else -1), mat)
        if ground:
            self.quad(inner(floor), (0, 1, 0), ground)

    def stones(self, x, z, y, n, s=0.13):
        """A small pile of cut stones."""
        for i in range(n):
            a, r = self.rng.uniform(-0.25, 0.25), 0 if i == n - 1 and n > 2 else 1
            c = V(x + r * (i % 2 - 0.5) * s * 1.25, y + (0 if r else s * 0.62), z + r * (i // 2 - (n - 2) / 4) * s * 0.95)
            u, w = V(math.cos(a), 0, math.sin(a)) * s * 0.55, V(-math.sin(a), 0, math.cos(a)) * s * 0.38
            self.loft([[c + u - w + V(0, t, 0), c + u + w + V(0, t, 0), c - u + w + V(0, t, 0), c - u - w + V(0, t, 0)] for t in (0, s * 0.6)], 'pierre', 'pierre')

    # ---- timber ----
    def beam(self, p, q, w=0.05, h=None, mat='bois', up=(0, 1, 0), ends=True):
        """A squared timber from p to q, w across, h along `up`."""
        p, q, h = V(*p), V(*q), h or w
        d = unit(q - p)
        side = np.cross(d, V(*up))
        side = unit(side) if np.linalg.norm(side) > 0.1 else V(1, 0, 0)
        top = np.cross(side, d)
        ring = [side * w / 2 + top * h / 2, -side * w / 2 + top * h / 2, -side * w / 2 - top * h / 2, side * w / 2 - top * h / 2]
        rows = [[at + r for r in ring] for at in (p, q)]
        self.grid(rows, mat, True)
        if ends:
            self.quad(rows[0], -d, mat)
            self.quad(rows[1], d, mat)

    def ladder(self, foot, head):
        foot, head = V(*foot), V(*head)
        d = unit(np.cross(head - foot, V(1, 0, 0) if abs(foot[2] - head[2]) > abs(foot[0] - head[0]) else V(0, 0, 1)))
        d = unit(np.cross(d, head - foot)) * 0.075
        for e in (1, -1):
            self.beam(foot + d * e, head + d * e, 0.024, 0.03)
        n = int(np.linalg.norm(head - foot) / 0.13)
        for i in range(1, n):
            p = foot + (head - foot) * i / n
            self.beam(p - d, p + d, 0.018, ends=False)

    def hoist(self, foot, base, top, tip, load=0.42, stone=0.19):
        """A mast from `base` to `top` over `foot` (x, z), its jib's end at `tip`, a stone on its rope."""
        m, tip = V(foot[0], 0, foot[1]), V(*tip)
        self.beam(m + V(0, base, 0), m + V(0, top, 0), 0.075, up=(0, 0, 1))
        head = m + V(0, top - 0.12, 0)
        self.beam(head - (tip - head) * 0.28, tip, 0.055, 0.07)
        self.beam(m + V(0, top - 0.5, 0), head + (tip - head) * 0.42, 0.04)
        self.beam(tip - V(0, 0.02, 0), tip - V(0, load, 0), 0.014, mat='toile', up=(0, 0, 1), ends=False)
        self.stones(tip[0], tip[2], tip[1] - load - stone * 0.55, 1, stone)

    # ---- the scaffolding ----
    def piece(self):
        """What is made from here on is the next piece to go up."""
        self.starts.append(len(self.verts))

    def scaffold(self, px, pz, decks, top, bay=0.95, gates=(), braces=((0, -1), (1, 0), (3, 0)), ladders=(), sheets=(), reach=((0.28,) * 4,)):
        """Round a building, its poles at x = ±px, z = ±pz (or a pair each: (from, to)), its walkways at the heights
        `decks`, its poles up to `top`. Put together as it is built, piece after piece: a storey's poles, its ledgers,
        what carries its boards, its boards, its ladder, braces, rails, sheets, then the next storey on it; the first
        storey is the same however many come after it. Sides: 0 right, 1 front, 2 left, 3 back; along each, bays counted
        from its start (right: from the back; front: from the right; and so round). gates: (side, from, to) shares where
        no pole stands; braces: (side, bay); ladders: (side, share, storey); sheets: (side, from, to, matter, storey),
        hung under the rail. reach: for each storey, how far what carries the boards runs in to the wall, side by side.
        Returns how many pieces stand at the end of each storey."""
        x0, x1 = px if np.ndim(px) else (-px, px)
        z0, z1 = pz if np.ndim(pz) else (-pz, pz)
        corners = [V(x1, 0, z0), V(x1, 0, z1), V(x0, 0, z1), V(x0, 0, z0)]
        rng = self.rng
        sides = []
        for side in range(4):
            a, c = corners[side], corners[(side + 1) % 4]
            far = np.linalg.norm(c - a)
            count = max(1, round(far / bay))
            stops = [far * i / count for i in range(count + 1)]
            for g, u0, u1 in gates:
                if g == side:
                    stops = sorted({0, far, u0 * far, u1 * far} | {s for s in stops if s < u0 * far - 0.35 or s > u1 * far + 0.35})
            # two sides' timbers cross at the corners, never in one another
            sides.append((side, a, c, FRONT[side], (c - a) / far, far, stops, 0.045 if side % 2 else 0.095))
        ends, foot = [], 0
        for level, y in enumerate(decks):
            rail = y + 0.38
            head = top if level == len(decks) - 1 else rail + 0.07
            for side, a, c, n, d, far, stops, low in sides:
                for s in stops[:-1]:  # the last is the next side's first
                    self.piece()
                    high = head + (rng.uniform(-0.05, 0.08) if head == top else 0)
                    self.lathe(a + d * s, [(0.036 if not level else 0.031, foot), (0.029, high), (0.0, high + 0.004)], 5, 'bois', turn=rng.uniform(0, 1))
                    if level:  # bound to the one below
                        self.lathe(a + d * s, [(0.041, foot - 0.05), (0.043, foot), (0.036, foot + 0.045)], 5, 'fer', turn=0.3)
            for side, a, c, n, d, far, stops, low in sides:
                self.piece()
                self.beam(a - d * 0.07 + n * 0.035 + V(0, y - low, 0), c + d * 0.07 + n * 0.035 + V(0, y - low, 0), 0.036, 0.05)
            for side, a, c, n, d, far, stops, low in sides:
                self.piece()
                for s in stops[1:-1]:  # what carries the boards, into the wall
                    p = a + d * s + V(0, y - 0.04, 0)
                    self.beam(p + n * 0.045, p - n * reach[min(level, len(reach) - 1)][side], 0.04)
            for side, a, c, n, d, far, stops, low in sides:
                for k, r in enumerate((0.125, 0.045)):  # boards end to end, the last one sawn; their joints never side by side
                    s = -0.02
                    long = 0.75 if k else 1.25
                    while s < far:
                        e = min(s + long, far + 0.02)
                        e = far + 0.02 if far + 0.02 - e < 0.25 else e
                        j = rng.uniform(-0.008, 0.008)
                        self.piece()
                        self.beam(a + d * s - n * (r + j) + V(0, y, 0), a + d * (e - 0.012) - n * (r - j) + V(0, y + j / 2, 0), 0.074, 0.024)
                        s, long = e, 1.25
            for side, a, c, n, d, far, stops, low in sides:
                for g, u, k in ladders:  # nearly upright, against the poles: it stays on the building's ground
                    if g == side and k == level:
                        self.piece()
                        p = a + d * u * far
                        self.ladder(p + n * 0.085 + V(0, decks[level - 1] if level else 0, 0), p + n * 0.065 + V(0, y + 0.17, 0))
            for side, a, c, n, d, far, stops, low in sides:
                for g, i in braces:
                    if g == side:
                        i = i if i >= 0 else len(stops) - 1 + i
                        i = i if level % 2 == 0 else len(stops) - 2 - i  # the other way round on the next storey
                        self.piece()
                        self.beam(a + d * stops[i] + n * 0.05 + V(0, foot + 0.08, 0), a + d * stops[i + 1] + n * 0.05 + V(0, y - 0.05, 0), 0.03, 0.04, up=n)
            for side, a, c, n, d, far, stops, low in sides:
                self.piece()
                self.beam(a - d * 0.05 + n * 0.03 + V(0, rail - low, 0), c + d * 0.05 + n * 0.03 + V(0, rail - low, 0), 0.03, 0.04)
            for side, a, c, n, d, far, stops, low in sides:
                for g, u0, u1, mat, k in sheets:
                    if g == side and k == level:
                        self.piece()
                        self.sheet(a + d * u0 * far + n * 0.10, a + d * u1 * far + n * 0.10, rail - low - 0.40, rail - low, n, mat)
            ends.append(len(self.starts))
            foot = head - 0.02
        return ends

    def node(self, name, origin=(0, 0, 0)):
        """What is made from here on goes to a node of its own, its origin there."""
        self.nodes.append((name, len(self.verts), V(*origin)))

    def sheet(self, p, q, y0, y1, n, mat):
        """A cloth hung from a rail in soft folds, seen from both sides."""
        rows = []
        for y in np.linspace(y0, y1, 3):
            rows.append([p + (q - p) * i / 6 + V(0, y, 0) + n * 0.02 * math.sin(i * 2.1 + y * 3) * (1.2 - (y - y0) / (y1 - y0)) for i in range(7)])
        rows = [r[::-1] for r in rows] if np.cross(V(0, 1, 0), q - p) @ n < 0 else rows
        self.grid(rows, mat)
        self.grid([[v - n * 0.035 for v in r][::-1] for r in rows], mat)

    def finish(self, out, samples=24, lines=None, marks=None):
        P = np.array([self.verts[i] for f in self.faces for i in f[0]])
        print('chantier : min', P.min(0).round(3), 'max', P.max(0).round(3))
        ob = kit.cook(self, os.path.abspath(out), lines or (lambda P, N: np.full(len(P), 9.0)), samples, marks)
        if self.nodes:
            self.split(ob, os.path.abspath(out))

    def split(self, ob, out):
        """The nodes apart, one picture for all; on each vertex of the scaffolding, `_piece`: when it goes up."""
        first = np.array([n[1] for n in self.nodes])
        me = ob.data
        assert len(me.vertices) == len(self.verts)
        rank = np.searchsorted(self.starts, np.arange(len(self.verts)), side='right') - 1
        of = np.searchsorted(first, np.arange(len(self.verts)), side='right') - 1
        P = np.array(self.verts)
        made = []
        for i, (name, _, origin) in enumerate(self.nodes):
            part = None
            if (of == i).any():
                part = me.copy()
                part.name = name
                part.vertices.foreach_set('co', (P - origin)[:, [0, 2, 1]].astype(np.float32).ravel() * np.tile((1, -1, 1), len(P)))
                if name == 'echafaudage':
                    part.attributes.new('_piece', 'FLOAT', 'POINT').data.foreach_set('value', rank.astype(np.float32))
                import bmesh
                bm = bmesh.new()
                bm.from_mesh(part)
                bm.verts.ensure_lookup_table()
                bmesh.ops.delete(bm, geom=[v for v in bm.verts if of[v.index] != i], context='VERTS')
                bm.to_mesh(part)
                bm.free()
                print('noeud', name, len(part.polygons), 'faces')
            o = bpy.data.objects.new(name, part)
            o.location = (origin[0], -origin[2], origin[1])
            bpy.context.scene.collection.objects.link(o)
            made.append(o)
        bpy.data.objects.remove(ob)
        bpy.ops.object.select_all(action='DESELECT')
        for o in made:
            o.select_set(True)
        bpy.ops.wm.save_as_mainfile(filepath=out + '.blend')
        bpy.ops.export_scene.gltf(filepath=out + '-brut.glb', use_selection=True, export_apply=True, export_animations=False, export_attributes=True, export_image_format='WEBP')
