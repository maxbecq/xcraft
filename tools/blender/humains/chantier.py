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
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

import kit
from kit import Building, V, unit

HERE = os.path.dirname(os.path.abspath(__file__))
SKETCH = {'neuf': (.45, .3, .14), 'bois': (.22, .13, .06), 'toile': (.45, .38, .25), 'pierre': (.38, .33, .25), 'fer': (.05, .05, .06), 'bande': (.02, .06, .5), 'bleu': (.02, .06, .5), 'or': (.35, .2, .03), 'cuivre': (.2, .09, .04), 'verre': (.05, .5, .15), 'noir': (.01, .01, .01), 'copie': (.25, .25, .3)}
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


def quench(full, warm=False, glass=False):
    """The finished building's lines of energy, dark until it is done, its lit windows (warm) or its panes (glass) still
    empty: in its picture. Its wide floors, that it hides, go."""
    P = np.array(full.verts)
    wide = lambda f: np.linalg.norm(np.cross(P[f[0][1]] - P[f[0][0]], P[f[0][2]] - P[f[0][0]])) > 0.25 and np.ptp(P[f[0]][:, 1]) < 0.02
    full.faces = [f for f in full.faces if not wide(f)]
    pic, where = full.copied
    r, g, b = (pic[..., i] for i in range(3))
    cold = (g > 0.30) & (b > 0.30) & (r < 0.84 * g) & (b < 1.5 * g) | (b > 0.25) & (b > 1.15 * r) & (g > 0.68 * b) & (g > 1.04 * r)
    pic[cold] = np.array([0.34, 0.33, 0.30]) * (0.7 + 0.3 * pic[cold].max(1))[:, None]
    if warm:
        pic[(r > 0.20) & (b < 0.70 * r)] = np.array([0.13, 0.12, 0.11])
    if glass:
        pic[(g > 1.12 * r) & (b > 1.02 * r) & (b < 1.25 * g)] = np.array([0.13, 0.12, 0.11])


class Tree:
    """A building's faces, to find what a ray or a timber meets. Points and ways as numpy, y up."""
    def __init__(self, verts, faces):
        self.t = BVHTree.FromPolygons([Vector(v) for v in verts], [list(f) for f in faces])

    def ray_cast(self, p, d):
        at, n, i, far = self.t.ray_cast(Vector(p), Vector(d))
        return None if at is None else np.array(at), n, i, far

    def near(self, p):
        return self.t.find_nearest(Vector(p))[3]


def tree(b):
    return Tree(b.verts, [f[0] for f in b.faces])


class Site(Building):
    def __init__(self, seed):
        super().__init__()
        self.rng = np.random.default_rng(seed)
        self.starts = []  # the first vertex of each piece, in the order they go up
        self.nodes = []  # (name, first vertex, origin)
        self.snug = False  # its scaffolding close round its poles, kept within its footprint (fit)

    # ---- the building itself ----
    def take(self, full, height, cap=None, parts=False):
        """The finished building's faces, cut level: height(bounds of the part, a face's centre, its matter) says how
        high it stands there, None when it is not there yet. Never exactly at one of its own edges. cap(bounds): the matter closing the top
        of a part cut (a rounded or square one, all at one height), None to leave it open. parts: the bounds are those of
        all that holds together (a stone, a plate), no longer of a piece of its picture."""
        P = np.array(full.verts)
        whole = np.arange(len(P))
        while parts:  # the lowest vertex each one is tied to
            was = whole.copy()
            for f in full.faces:
                whole[f[0]] = whole[f[0]].min()
            if (was == whole).all():
                break
        bounds = {}
        for f in full.faces:
            part = whole[f[0][0]] if parts else f[3]
            lo, hi = bounds.get(part, (V(9, 9, 9), V(-9, -9, -9)))
            bounds[part] = np.minimum(lo, P[f[0]].min(0)), np.maximum(hi, P[f[0]].max(0))
        chart, vert, where, cut = {}, {}, {}, {}

        def vertex(key, at):
            if key not in vert:
                vert[key] = len(self.verts)
                self.verts.append(at)
            return vert[key]
        for ids, st, mat, c in full.faces:
            h = height(*bounds[whole[ids[0]] if parts else c], P[ids].mean(0), mat)
            if h is None:
                continue
            out = []
            for i, (v, q) in enumerate(zip(ids, st)):
                w, r = ids[i - 1], st[i - 1]
                yv, yw = P[v][1], P[w][1]
                if (yv <= h) != (yw <= h):
                    u = (h - yw) / (yv - yw)
                    at = P[w] + (P[v] - P[w]) * u
                    if cap:
                        cut.setdefault((c, h), {})[min(v, w), max(v, w)] = at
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
        for (c, h), pts in cut.items():
            mat, p = cap(*bounds[c]), np.array(list(pts.values()))
            if mat and len(p) > 2:
                turn = np.arctan2(*(p - p.mean(0))[:, [2, 0]].T)
                self.quad(p[np.argsort(turn)], (0, 1, 0), mat)
        if full.copied:
            self.copied = full.copied[0], where

    def unseen(self, rays=140, step=0.004, back=False):
        """Drops the faces nobody can see from anywhere: against a wall, on the ground, between two stones. back: those of
        the finished building turned away from the game's camera too, which never turns; plain walls stand behind them."""
        P, rng = np.array(self.verts), np.random.default_rng(3)
        t = tree(self)
        ways = rng.normal(size=(rays, 3))
        ways /= np.linalg.norm(ways, axis=1)[:, None]
        game = [V(math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)) for a in np.radians((40, 45, 50)) for e in np.radians((30, 35, 40))]
        keep = []
        for f in self.faces:
            p = P[f[0]]
            n = sum(np.cross(p[i] - p[0], p[i + 1] - p[0]) for i in range(1, len(p) - 1))
            if np.linalg.norm(n) < 1e-9:
                continue
            n = unit(n)
            if back and f[2] == 'copie' and n @ game[4] < -0.12:
                continue
            spots = [p.mean(0)] + [p.mean(0) + (q - p.mean(0)) * k for q in p for k in (0.5, 0.93)]
            seen = [d for d in game if d @ n > 0.01] + list(np.where((ways @ n)[:, None] > 0, ways, -ways))
            if any(d[1] > -0.02 and t.ray_cast(q + n * step, d)[0] is None for d in seen for q in spots):
                keep.append(f)
        print('chantier : faces cachées retirées', len(self.faces) - len(keep), 'sur', len(self.faces))
        self.faces = keep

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
        n = np.cross(p - p[0], np.roll(p, -1, 0) - p[0]).sum(0)  # of the whole face: its first corners may lie in line
        self.plate(p if n @ V(*out) > 0 else p[::-1], None, mat)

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

    def backing(self, ring, H, by=0.02, away=()):
        """The wall itself, behind what dresses it, but for the stretches `away` (a door's way in)."""
        n = len(H)
        for k, h in enumerate(H):
            if k not in away:
                p, q = (np.array([ring(y)[k], ring(y)[(k + 1) % n]]) for y in (0.0, h))
                out = np.cross(unit(p[1] - p[0]), V(0, 1, 0))
                out = out if out @ (p[0] - np.mean(ring(0), 0)) > 0 else -out
                self.quad([p[0] - out * by, p[1] - out * by, q[1] - out * by, q[0] - out * by], out, 'pierre')

    def crown(self, solid, ring, H, wide=0.4, m=24):
        """The tops of what stands off walls cut at H (buttresses, pilasters): from the ring out to where the finished
        building's face is."""
        n = len(H)
        for k, h in enumerate(H):
            p, q = np.asarray(ring(h)[k], float), np.asarray(ring(h)[(k + 1) % n], float)
            out = np.cross(unit(q - p), V(0, 1, 0))
            out = out if out @ (p - np.mean(ring(h), 0)) > 0 else -out
            rows = []
            for i in range(m + 1):
                o = p + (q - p) * i / m
                hit = solid.ray_cast(o + out * wide - V(0, 0.012, 0), -out)[0]
                far = np.clip((hit - o) @ out, 0, wide) if hit is not None else 0.0
                rows.append((o, o + out * far, far))
            keep = [0]  # only where its edge turns
            for i in range(1, m):
                a, z = keep[-1], i + 1
                if any(abs(rows[a][2] + (rows[z][2] - rows[a][2]) * (j - a) / (z - a) - rows[j][2]) > 0.007 for j in range(a + 1, z)):
                    keep.append(i)
            rows = [rows[i][:2] for i in keep + [m]]
            for (a, c), (d, e) in zip(rows, rows[1:]):
                if max(np.linalg.norm(c - a), np.linalg.norm(e - d)) > 0.012:
                    self.quad([a, c, e, d], (0, 1, 0), 'pierre')
            nxt = np.asarray(ring(h)[(k + 2) % n], float)
            turned = np.cross(unit(nxt - q), V(0, 1, 0)) * (1 if np.cross(unit(q - p), V(0, 1, 0)) @ out > 0 else -1)
            if turned @ out < 0.8 and out @ (nxt - q) < 0:  # a corner: all round it
                o, fan = q - V(0, 0.012, 0), []
                for t in np.linspace(0, 1, 9):
                    d = unit(out * (1 - t) + turned * t)
                    hit = solid.ray_cast(o + d * wide * 1.5, -d)[0]
                    fan.append(q + d * (np.clip((hit - o) @ d, 0.001, wide * 1.5) if hit is not None else 0.001))
                for a, c in zip(fan, fan[1:]):
                    self.quad([q, a, c], (0, 1, 0), 'pierre')

    def course(self, ring, H, thick, away=(), chance=0.62, most=9, tall=(0.065, 0.095), mat='pierre'):
        """The next course begun on walls cut at H: stones laid here and there on their tops, none over `most`, none
        nearer than its own size to the places `away` ((x, z, how far))."""
        n = len(H)
        for k, h in enumerate(H):
            p, q = np.asarray(ring(h)[k], float), np.asarray(ring(h)[(k + 1) % n], float)
            far, d = np.linalg.norm(q - p), unit(q - p)
            inward = np.cross(d, V(0, 1, 0))
            inward = inward if inward @ (np.mean(ring(h), 0) - p) > 0 else -inward
            s = thick
            while s < far - thick - 0.08:
                long = min(self.rng.uniform(0.11, 0.19), far - thick - s)
                c = p + d * (s + long / 2) + inward * thick / 2
                s += long + 0.008
                high = min(self.rng.uniform(*tall), most - h)
                if self.rng.random() > chance or high < 0.04 or any(math.hypot(c[0] - x, c[2] - z) < long / 2 + r for x, z, r in away):
                    continue
                u, w = d * long / 2, inward * thick * 0.43
                ends = [c + u - w, c + u + w, c - u + w, c - u - w]
                ends = ends if np.cross(ends[1] - ends[0], ends[2] - ends[1])[1] < 0 else ends[::-1]
                self.loft([[e + V(0, t, 0) for e in ends] for t in (0, high)], mat, mat)

    def bow(self, path, around, w, h, mat):
        """A curved rib of one piece along a path (points), its outer face on it, w across, h deep towards `around`."""
        path = np.asarray(path, float)
        T = np.gradient(path, axis=0)
        rows = []
        for p, t in zip(path, T):
            t = unit(t)
            out = unit((p - V(*around)) * (1, 0, 1))
            side = unit(np.cross(t, out))
            n = unit(np.cross(side, t))
            rows.append([p + side * w / 2, p + side * w / 2 - n * h, p - side * w / 2 - n * h, p - side * w / 2])
        a = rows[0]
        if np.cross(rows[1][0] - a[0], a[1] - a[0]) @ (a[0] - a[3]) < 0:
            rows = [r[::-1] for r in rows]
        self.grid(rows, mat, True)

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

    def fit(self, storeys, solid, bay=0.95):
        """A scaffolding fitted to a building's outline: each storey its own plan, narrower or open on a side as the
        building is. Put together as `scaffold` is, piece after piece; what carries its boards stops at the finished
        building's wall, never in it. solid: the finished building (`tree`).
        A storey: plan (its corners (x, z), from the right side's back round by the front), y (its boards), top (its
        poles' heads), on: 'sol', 'poteaux' (on the storey below's, same corners) or 'ouvrage' (on the building itself),
        and of its edges: open, gates {edge: (from, to)}, ladders {edge: share}, braces {edge: bay}, sheets [(edge, from,
        to, matter)], wide (how far in its boards reach), rows of boards, ground (its ladders
        go up from the ground). Returns how many pieces stand at the end of each storey."""
        rng, ends, before, k = self.rng, [], None, 0.45 if self.snug else 1.0  # how far what is lashed outside stands from the poles
        for level, st in enumerate(storeys):
            plan, y, top = [V(x, 0, z) for x, z in st['plan']], st['y'], st['top']
            rail, wide = y + 0.38, st.get('wide', 0.125)
            opened, count = st.get('open', ()), len(plan)
            sides = []
            for e in range(count):
                a, c = plan[e], plan[(e + 1) % count]
                far = np.linalg.norm(c - a)
                d = (c - a) / far
                n = np.cross(V(0, 1, 0), d)
                m = max(1, round(far / bay))
                stops = [far * i / m for i in range(m + 1)]
                if e in st.get('gates', {}):
                    u0, u1 = (u * far for u in st['gates'][e])
                    stops = sorted({0, far, u0, u1} | {q for q in stops if q < u0 - 0.35 or q > u1 + 0.35})
                sides.append((e, a, c, n, d, far, stops, 0.045 if e % 2 else 0.095))
            shut = [q for q in sides if q[0] not in opened]
            for e, a, c, n, d, far, stops, low in sides:
                if e in opened and (e - 1) % count in opened:
                    continue
                for q in stops[:1] if e in opened else stops[:-1]:
                    at = a + d * q
                    foot = 0.0
                    if st['on'] == 'poteaux':
                        foot = before - 0.02
                    elif st['on'] == 'ouvrage':
                        foot = max(solid.ray_cast(at + V(k * 0.02, y, m * 0.02), V(0, -1, 0))[0][1] for k in (-1, 0, 1) for m in (-1, 0, 1)) + 0.012
                    self.piece()
                    high = top + rng.uniform(-0.05, 0.08)
                    self.lathe(at, [(0.036 if foot == 0 else 0.031, foot), (0.029, high), (0.0, high + 0.004)], 5, 'bois', turn=rng.uniform(0, 1))
                    if st['on'] == 'poteaux':
                        self.lathe(at, [(0.041, foot - 0.05), (0.043, foot), (0.036, foot + 0.045)], 5, 'fer', turn=0.3)
            for e, a, c, n, d, far, stops, low in shut:
                self.piece()
                self.beam(a - d * 0.07 * k + n * 0.035 * k + V(0, y - low, 0), c + d * 0.07 * k + n * 0.035 * k + V(0, y - low, 0), 0.036, 0.05)
            for e, a, c, n, d, far, stops, low in shut:
                inner = stops[1:-1] or [far / 2]
                self.piece()
                for q in inner:
                    at = a + d * q + V(0, y - 0.04, 0)
                    hits = [solid.ray_cast(at + d * u + V(0, h, 0), -n) for u in (-0.03, 0, 0.03) for h in (-0.03, 0.03)]
                    near = min([h[3] for h in hits if h[0] is not None] or [9])
                    reach = near - 0.012 if near < 0.5 else wide + 0.06
                    while reach > 0.08 and any(solid.near(at - n * u) < 0.034 for u in np.arange(0, reach, 0.02)):
                        reach -= 0.02  # a pipe on its way
                    self.beam(at + n * 0.045 * k, at - n * max(reach, 0.06), 0.04)
            for e, a, c, n, d, far, stops, low in shut:
                for row, w in enumerate((wide, wide - 0.08)[:st.get('rows', 2)]):
                    q, long = -0.02, 0.75 if row else 1.25
                    while q < far:
                        z = min(q + long, far + 0.02)
                        z = far + 0.02 if far + 0.02 - z < 0.25 else z
                        j = rng.uniform(-0.008, 0.008)
                        h = V(0, y + 0.006 * (e % 2), 0)  # two sides' boards lie on one another at the corners
                        self.piece()
                        self.beam(a + d * q - n * (w + j) + h, a + d * (z - 0.012) - n * (w - j) + h + V(0, j / 2, 0), 0.074, 0.024)
                        q, long = z, 1.25
            for e, a, c, n, d, far, stops, low in shut:
                if e in st.get('ladders', {}):
                    at = a + d * st['ladders'][e] * far
                    low_y = 0 if st['on'] == 'sol' or st.get('ground') else storeys[level - 1]['y'] if st['on'] == 'poteaux' else solid.ray_cast(at + n * 0.085 + V(0, y, 0), V(0, -1, 0))[0][1]
                    self.piece()
                    self.ladder(at + n * (0.055 if self.snug else 0.085) + V(0, low_y, 0), at + n * (0.050 if self.snug else 0.065) + V(0, y + 0.17, 0))
            for e, a, c, n, d, far, stops, low in shut:
                if e in st.get('braces', {}):
                    i = st['braces'][e] % (len(stops) - 1)
                    foot = 0 if st['on'] == 'sol' else before if st['on'] == 'poteaux' else y - 0.5
                    lo, hi = (i, i + 1) if level % 2 == 0 else (i + 1, i)
                    self.piece()
                    self.beam(a + d * stops[lo] + n * 0.05 * k + V(0, foot + 0.08, 0), a + d * stops[hi] + n * 0.05 * k + V(0, y - 0.05, 0), 0.03, 0.04, up=n)
            for e, a, c, n, d, far, stops, low in shut:
                self.piece()
                self.beam(a - d * 0.05 * k + n * 0.03 * k + V(0, rail - low, 0), c + d * 0.05 * k + n * 0.03 * k + V(0, rail - low, 0), 0.03, 0.04)
            for e, u0, u1, mat in st.get('sheets', ()):
                _, a, c, n, d, far, stops, low = sides[e]
                self.piece()
                self.sheet(a + d * u0 * far + n * (0.06 if self.snug else 0.10), a + d * u1 * far + n * (0.06 if self.snug else 0.10), rail - low - 0.40, rail - low, n, mat)
            ends.append(len(self.starts))
            before = top
        return ends

    # ---- what lifts ----
    def frame(self, at, x, y):
        """A place of its own to model in: its axes x and y in the world."""
        X, Y = unit(V(*x)), unit(V(*y))
        M = np.array([X, Y, np.cross(X, Y)]).T
        return M, lambda *q: V(*at) + M @ V(*q)

    def turned(self, W, prof, mats, sides=10):
        """A turned piece along the x of a place W: (x, radius) a step."""
        a = np.arange(sides) * 2 * math.pi / sides
        self.grid([[W(x, r * math.sin(t), r * math.cos(t)) for t in a] for x, r in prof], mats, True)

    def felloe(self, W, x, r0, r1, half, n=16):
        a = np.arange(n) * 2 * math.pi / n
        self.grid([[W(x + dx, r * math.sin(t), r * math.cos(t)) for t in a] for dx, r in ((-half, r0), (-half, r1), (half, r1), (half, r0), (-half, r0))], 'neuf', True)

    def spokes(self, W, x, r, n, M, w=0.030):
        for k in range(n):  # each right across, a hair beside the others
            t = k * math.pi / n + 0.2
            c, d = 0.004 * k - 0.006, (math.sin(t) * r, math.cos(t) * r)
            self.beam(W(x + c, -d[0], -d[1]), W(x + c, *d), w, 0.022, mat='neuf', up=M[:, 0], ends=False)

    def pulley(self, W):
        for x0, x1, r in ((-0.022, -0.012, 0.042), (-0.012, 0.012, 0.032), (0.012, 0.022, 0.042)):
            self.turned(W, [(x0, 0), (x0, r), (x1, r), (x1, 0)], 'fer')

    def rope(self, p, q):
        up = V(0, 0, 1) if abs(unit(V(*q) - V(*p))[1]) > 0.9 else V(0, 1, 0)
        self.beam(p, q, 0.013, mat='toile', up=up, ends=False)

    def gantry(self, at, x, foot, planes, spread, jib, drop=0.095, tie=0.48, strut=0.55):
        """Two A-frames under an axle `at` (its axis `x`), standing at height `foot`, at `planes` along the axle, their feet
        `spread` either way; the jib over the second, out along z to `jib` (z, y in this place). Returns the pulley's place."""
        M, W = self.frame(at, x, (0, 1, 0))
        X, down = M[:, 0], foot - at[1]
        a, c = planes
        for q in planes:
            for e in (-1, 1):
                self.beam(W(q, down + 0.012, e * spread), W(q, 0.05, e * 0.02), 0.055, up=X)
            h = down * (1 - tie)
            self.beam(W(q, h, -spread * (0.05 - h) / (0.05 - down) * 0.98), W(q, h, spread * (0.05 - h) / (0.05 - down) * 0.98), 0.04, 0.05)
            self.beam(W(q - 0.032, -0.005, 0), W(q + 0.032, -0.005, 0), 0.12, 0.12, 'fer')
        z, y = jib
        tip = lambda s: W(c, 0.035 + (y - 0.035) * s, z * s)
        self.beam(tip(-0.36 / abs(z)), tip(1 + 0.05 / abs(z)), 0.06, 0.075)
        h = down * strut
        self.beam(W(c, h, math.copysign(spread, z) * (0.05 - h) / (0.05 - down)), tip(0.58), 0.045, up=X)
        P = tip(1) - V(0, drop, 0)
        _, L = self.frame(P, x, (0, 1, 0))
        self.pulley(L)
        self.beam(P + V(0, 0.015, 0), P + V(0, 0.075, 0), 0.03, 0.06, 'fer', up=X)
        return P

    def crane(self, foot, head, tip, axle, R=0.25):
        """A small one, on the ground: a mast at `foot`, `head` high, its jib out to the pulley `tip`, a peg wheel on its
        front at height `axle`."""
        F, P = V(foot[0], 0, foot[1]), V(*tip)
        way = (P - F) * (1, 0, 1)
        far = np.linalg.norm(way)
        way, up = way / far, V(0, 1, 0)
        self.beam(F, F + up * head, 0.06, up=(0, 0, 1))
        arm = lambda s: F + way * s + up * (head - 0.08 + (P[1] + 0.165 - head) * s / far)
        self.beam(arm(-0.07), arm(far + 0.04), 0.05, 0.06)
        self.beam(F + way * 0.025 + up * (head - 0.50), arm(far * 0.5), 0.038)
        self.beam(F + V(-0.20, 0.025, 0), F + V(0.20, 0.025, 0), 0.055, 0.05)
        self.beam(F + V(0, 0.027, -0.12), F + V(0, 0.027, 0.32), 0.055, 0.048)
        for e in (-1, 1):
            self.beam(F + V(e * 0.18, 0.04, 0), F + V(e * 0.02, axle * 0.75, 0), 0.036, up=(0, 0, 1))
        top = F + V(0, head - 0.16, 0) + V(-0.02, 0, 0.075)
        for p in (top, P):
            self.pulley(self.frame(p, np.cross(way, up), up)[1])
        self.beam(P + up * 0.015, P + up * 0.06, 0.05, 0.026, 'fer', up=way)
        A = F + V(0, axle, 0.27)
        self.rope(A + V(-0.054, 0, -0.13), top - V(0.02, 0.02, 0))
        self.rope(top + up * 0.034, P + up * 0.034)
        self.pegwheel(A, (0, 0, -1), R=R, drum=(0.09, 0.17), end=0.235, n=10)
        return way

    def derrick(self, mast, head, tip, drum, R=0.35):
        """A mast `head` high at `mast` (x, z), its jib out to the pulley `tip`, the rope brought to a capstan at `drum`
        (the middle of its bars)."""
        MAST, HEAD, TIP, DRUM = V(mast[0], 0, mast[1]), head, V(*tip), V(*drum)
        self.beam(MAST, MAST + V(0, HEAD, 0), 0.075, up=(0, 0, 1))
        way = (TIP - MAST) * (1, 0, 1)
        far = np.linalg.norm(way)
        way = way / far
        arm = lambda s: MAST + way * s + V(0, HEAD - 0.10 + (TIP[1] + 0.195 - HEAD) * s / far, 0)
        self.beam(arm(-0.10), arm(far + 0.05), 0.06, 0.075)
        self.beam(MAST + way * 0.03 + V(0, 1.92, 0), arm(0.50), 0.045)
        self.beam(MAST + V(0, 0.03, -0.26), MAST + V(0, 0.03, 0.30), 0.07, 0.06)  # its foot, stayed both ways
        self.beam(MAST + V(-0.13, 0.032, 0), MAST + V(0.13, 0.032, 0), 0.07, 0.058)
        for e in (-1, 1):
            self.beam(MAST + V(0, 0.05, 0.27 if e > 0 else -0.23), MAST + V(0, 0.34 if e > 0 else 0.62, e * 0.03), 0.045, up=(1, 0, 0))
        back = (DRUM - MAST) * (1, 0, 1)
        back = back / np.linalg.norm(back)
        low, top = MAST + V(0, 0.245, 0) + back * 0.075, MAST + V(0, HEAD - 0.19, 0) + way * 0.075
        for p, w in ((low, back), (top, way), (TIP, way)):
            self.pulley(self.frame(p, np.cross(w, V(0, 1, 0)), (0, 1, 0))[1])
        self.beam(TIP + V(0, 0.015, 0), TIP + V(0, 0.07, 0), 0.06, 0.03, 'fer', up=way)
        for e in (-1, 1):  # what the capstan stands on
            self.beam(DRUM * (1, 0, 1) + V(-0.17, 0.02, 0.09 * e), DRUM * (1, 0, 1) + V(0.17, 0.02, 0.09 * e), 0.06, 0.04)
        side = np.cross(V(0, 1, 0), back)
        self.rope(DRUM * (1, 0, 1) + V(0, 0.245, 0) + side * 0.055, low + V(0, -0.034, 0))
        self.rope(low + back * 0.0 + V(0, 0.03, 0), top - V(0, 0.03, 0))
        self.rope(top + V(0, 0.034, 0), TIP + V(0, 0.034, 0))
        self.capstan(DRUM, R=R)

    def treadwheel(self, at, axis, R=0.40, half=0.095, n=16, drum=(0.15, 0.36), end=0.445):
        """A wheel men walk in, about `axis`; its drum beside it, where the rope is wound (radius 0.055)."""
        M, W = self.frame(at, axis, (0, 1, 0))
        self.node('roue', at, M)
        for x in (-half, half):
            self.felloe(W, x, R - 0.045, R, 0.016, n)
            self.spokes(W, x, R - 0.03, 4, M)
        for k in range(n):
            t = (k + 0.5) * 2 * math.pi / n
            d = (math.sin(t) * (R - 0.028), math.cos(t) * (R - 0.028))
            self.beam(W(-half + 0.014, *d), W(half - 0.014, *d), 0.085, 0.014, mat='neuf', up=M @ V(0, *d), ends=False)
        a, z = drum
        self.turned(W, [(-end if end < half + 0.14 else -half - 0.14, 0), (-end if end < half + 0.14 else -half - 0.14, 0.028), (-0.12, 0.028), (-0.12, 0.05), (0.12, 0.05), (0.12, 0.028), (a, 0.028), (a, 0.085), (a + 0.015, 0.085), (a + 0.015, 0.055), (z - 0.015, 0.055), (z - 0.015, 0.085), (z, 0.085), (z, 0.028), (end, 0.028), (end, 0)],
                    ['fer'] * 6 + ['bois'] * 3 + ['toile'] + ['bois'] * 3 + ['fer'] * 2)

    def pegwheel(self, at, axis, R=0.34, drum=(0.10, 0.32), end=0.42, n=14):
        """A wheel turned by the pegs on its rim, hand over hand; its drum beside it."""
        M, W = self.frame(at, axis, (0, 1, 0))
        self.node('roue', at, M)
        self.felloe(W, 0, R - 0.085, R, 0.036, n)
        self.spokes(W, 0, R - 0.03, 3, M, 0.05)
        for k in range(n):
            t = (k + 0.5) * 2 * math.pi / n
            self.beam(W(-0.085, math.sin(t) * (R - 0.028), math.cos(t) * (R - 0.028)), W(0.085, math.sin(t) * (R - 0.028), math.cos(t) * (R - 0.028)), 0.026, mat='neuf', up=M @ V(0, math.sin(t), math.cos(t)))
        a, z = drum
        self.turned(W, [(-0.16, 0), (-0.16, 0.028), (-0.05, 0.028), (-0.05, 0.055), (0.05, 0.055), (0.05, 0.028), (a, 0.028), (a, 0.085), (a + 0.015, 0.085), (a + 0.015, 0.055), (z - 0.015, 0.055), (z - 0.015, 0.085), (z, 0.085), (z, 0.028), (end, 0.028), (end, 0)],
                    ['fer'] * 6 + ['bois'] * 3 + ['toile'] + ['bois'] * 3 + ['fer'] * 2)

    def capstan(self, at, R=0.36, high=0.34):
        """An upright drum with its four bars in a wide rim, walked round; `at`: the middle of its bars."""
        M, W = self.frame(at, (0, 1, 0), (0, 0, 1))
        self.node('roue', at, M)
        self.turned(W, [(-high, 0), (-high, 0.05), (-high + 0.02, 0.09), (-0.22, 0.09), (-0.20, 0.055), (-0.07, 0.055), (-0.055, 0.10), (0.055, 0.10), (0.075, 0.07), (0.085, 0)], ['fer', 'fer', 'bois', 'bois', 'toile', 'bois', 'bois', 'fer', 'fer'], 12)
        for k in range(2):
            t = k * math.pi / 2 + 0.35
            d = (math.sin(t) * R, math.cos(t) * R)
            self.beam(W(0.016 - 0.032 * k, -d[0], -d[1]), W(0.016 - 0.032 * k, *d), 0.040, mat='neuf')
        self.felloe(W, 0, R - 0.055, R, 0.024)

    def load(self, pulley, low, high, across=(1, 0, 0), kind='pierre'):
        """What hangs from a pulley: the load at its low point, its rope (one tile, the game stretches it), its high point."""
        P = V(*pulley)
        M, W = self.frame((P[0], 0, P[2]), across, (0, 1, 0))
        self.node('charge', (P[0], low, P[2]), M)
        L = lambda x, y, z: W(x, low + y, z)
        hook = L(0, 0, 0)
        if kind == 'pierre':  # a cut stone in its sling
            sx, sy, sz, c = 0.105, 0.075, 0.062, -0.225
            self.loft([[L(e * sx, c + y, f * sz) for e, f in ((1, -1), (1, 1), (-1, 1), (-1, -1))] for y in (-sy, sy)], 'pierre', 'pierre')
            self.quad([L(e * sx, c - sy, f * sz) for e, f in ((1, -1), (1, 1), (-1, 1), (-1, -1))], (0, -1, 0), 'pierre')
            for e in (1, -1):
                x = e * 0.055
                self.beam(L(x, c + sy + 0.004, -sz), L(x, c + sy + 0.004, sz), 0.016, 0.008, 'toile', ends=False)
                for f in (1, -1):
                    self.beam(L(x, c - sy, f * (sz + 0.004)), L(x, c + sy + 0.008, f * (sz + 0.004)), 0.016, 0.008, 'toile', up=M[:, 2], ends=False)
                    self.beam(L(x, c + sy, f * sz), hook, 0.011, mat='toile', up=M[:, 2], ends=False)
        elif kind == 'poutres':  # three timbers in two slings
            for dy, dz in ((-0.20, -0.034), (-0.20, 0.034), (-0.138, 0.0)):
                self.beam(L(-0.21 + dz, dy, dz), L(0.21 + dz, dy, dz), 0.058)
            for e in (1, -1):
                self.beam(L(e * 0.10, -0.165, 0), L(e * 0.10, -0.165, 0.001) + V(0, -0.07, 0), 0.02, 0.145, 'toile', up=M[:, 2])
                self.beam(L(e * 0.10, -0.10, 0), hook, 0.011, mat='toile', up=M[:, 2], ends=False)
        else:  # a bucket of mortar
            c = L(0, 0, 0)
            self.lathe((c[0], 0, c[2]), [(0.0, low - 0.285), (0.062, low - 0.285), (0.085, low - 0.13), (0.070, low - 0.13), (0.066, low - 0.15), (0.0, low - 0.148)], 10, ['bois', 'bois', 'fer', 'bois', 'dalle'])
            self.lathe((c[0], 0, c[2]), [(0.082, low - 0.20), (0.084, low - 0.18)], 10, 'fer')
            for e in (1, -1):
                self.beam(L(e * 0.076, -0.135, 0), hook, 0.011, mat='toile', up=M[:, 2], ends=False)
        self.node('corde', P)
        self.beam(P, P - V(0, 1, 0), 0.013, mat='toile', up=(0, 0, 1), ends=False)
        self.node('charge_haut', (P[0], high, P[2]), M)

    def node(self, name, origin=(0, 0, 0), axes=None):
        """What is made from here on goes to a node of its own, its origin there, its axes the columns of `axes`."""
        self.nodes.append((name, len(self.verts), V(*origin), np.eye(3) if axes is None else np.asarray(axes)))

    def sheet(self, p, q, y0, y1, n, mat):
        """A cloth hung from a rail in soft folds, seen from both sides."""
        rows = []
        for y in np.linspace(y0, y1, 3):
            rows.append([p + (q - p) * i / 6 + V(0, y, 0) + n * 0.02 * math.sin(i * 2.1 + y * 3) * (1.2 - (y - y0) / (y1 - y0)) for i in range(7)])
        rows = [r[::-1] for r in rows] if np.cross(V(0, 1, 0), q - p) @ n < 0 else rows
        self.grid(rows, mat)
        self.grid([[v - n * 0.035 for v in r][::-1] for r in rows], mat)

    @staticmethod
    def team(rule):
        """The team's colour painted on the walls (never the timber) where rule(x, y, z, the way out) says so: a list for
        `finish`. In blocks' uneven blue, deep enough for the game to paint the player's over it (models.ts teamMask)."""
        def marks(P, N):
            on = rule(*P.T, N).astype(float)
            deep = 0.80 + 0.34 * np.clip(N @ unit(V(0.45, 0.8, 0.5)), 0, 1) + 0.16 * (kit.noise(P * 42, 2) - 0.5)
            return [(('copie', 'pierre'), on, kit.RGB(32, 66, 172) * deep[:, None])]
        return marks

    def tidy(self):
        """Before painting: no face twice nor with a corner twice (Blender drops them, and every colour after them slips),
        no room in the picture for what is no longer there."""
        seen, faces, span = set(), [], {}
        for ids, st, mat, c in self.faces:
            on = [i for i in range(len(ids)) if ids[i] != ids[i - 1]]
            key = frozenset(ids[i] for i in on)
            if len(key) < 3 or len(key) < len(on) or key in seen:
                continue
            seen.add(key)
            faces.append(([ids[i] for i in on], [st[i] for i in on], mat, c))
            q = np.array(faces[-1][1], float)
            lo, hi = span.get(c, (q[0], q[0]))
            span[c] = np.minimum(lo, q.min(0)), np.maximum(hi, q.max(0))
        new = {c: i for i, c in enumerate(sorted(span))}
        self.charts = [tuple(np.maximum(span[c][1] - span[c][0], 0.004)) for c in sorted(span)]
        self.faces = [(ids, [tuple(np.array(q, float) - span[c][0]) for q in st], mat, new[c]) for ids, st, mat, c in faces]
        if self.copied:
            pic, where = self.copied
            self.copied = pic, {new[c]: (u + span[c][0][0] / k, v + span[c][0][1] / k, k) for c, (u, v, k) in where.items() if c in new}

    def finish(self, out, samples=24, lines=None, marks=None, tone=None):
        self.tidy()
        P = np.array([self.verts[i] for f in self.faces for i in f[0]])
        print('chantier : min', P.min(0).round(3), 'max', P.max(0).round(3), len(self.faces), 'faces')
        if os.environ.get('ESSAI'):  # its shape alone, to look at: no light, no paint
            return self.sketch(os.path.abspath(out))
        ob = kit.cook(self, os.path.abspath(out), lines or (lambda P, N: np.full(len(P), 9.0)), samples, marks, tone)
        if self.nodes:
            self.split(ob, os.path.abspath(out))

    def meets(self, solid, name='bâtiment'):
        """Which pieces and nodes go into a building: said, by their rank and name."""
        first = [n[1] for n in self.nodes]
        got = {}
        for i, f in enumerate(self.faces):
            got.setdefault((np.searchsorted(first, f[0][0], side='right') - 1), []).append(f[0])
        for k, faces in got.items():
            hit = {faces[i][0] for i, _ in Tree(self.verts, faces).t.overlap(solid.t)}
            what = self.nodes[k][0]
            for v in sorted({int(np.searchsorted(self.starts, v, side='right') - 1) for v in hit}) if what == 'echafaudage' else ():
                q = np.array(self.verts[self.starts[v]:(self.starts + [len(self.verts)])[v + 1]])
                print('chantier : pièce', v, q.min(0).round(2), q.max(0).round(2))
            print('chantier : traverse', name, ':', what, sorted({int(np.searchsorted(self.starts, v, side='right') - 1) for v in hit}) if what == 'echafaudage' else len(hit))

    def sketch(self, out):
        for o in list(bpy.data.objects):
            bpy.data.objects.remove(o)
        me = bpy.data.meshes.new('Mesh')
        me.from_pydata([(p[0], -p[2], p[1]) for p in self.verts], [], [f[0] for f in self.faces])
        kinds = sorted({f[2] for f in self.faces})
        for k in kinds:
            m = bpy.data.materials.new(k)
            m.use_nodes = True
            m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*SKETCH.get(k, (0.3, 0.3, 0.3)), 1)
            me.materials.append(m)
        me.polygons.foreach_set('material_index', [kinds.index(f[2]) for f in self.faces])
        o = bpy.data.objects.new('Mesh', me)
        bpy.context.scene.collection.objects.link(o)
        bpy.ops.export_scene.gltf(filepath=out + '-essai.glb', export_animations=False)

    def split(self, ob, out):
        """The nodes apart, one picture for all; on each vertex of the scaffolding, `_piece`: when it goes up."""
        first = np.array([n[1] for n in self.nodes])
        me = ob.data
        assert len(me.vertices) == len(self.verts)
        rank = np.searchsorted(self.starts, np.arange(len(self.verts)), side='right') - 1
        of = np.searchsorted(first, np.arange(len(self.verts)), side='right') - 1
        P = np.array(self.verts)
        made = []
        C = np.array([(1, 0, 0), (0, 0, -1), (0, 1, 0)], float)  # Blender's axes from ours
        for i, (name, _, origin, axes) in enumerate(self.nodes):
            part = None
            if (of == i).any():
                part = me.copy()
                part.name = name
                part.vertices.foreach_set('co', ((P - origin) @ axes)[:, [0, 2, 1]].astype(np.float32).ravel() * np.tile((1, -1, 1), len(P)))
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
            o.matrix_world = Matrix.LocRotScale(Vector(C @ origin), Matrix(C @ axes @ C.T), None)
            bpy.context.scene.collection.objects.link(o)
            made.append(o)
        bpy.data.objects.remove(ob)
        bpy.ops.object.select_all(action='DESELECT')
        for o in made:
            o.select_set(True)
        bpy.ops.wm.save_as_mainfile(filepath=out + '.blend')
        bpy.ops.export_scene.gltf(filepath=out + '-brut.glb', use_selection=True, export_apply=True, export_animations=False, export_attributes=True, export_image_format='WEBP')
