"""The Sanctuaire's fallen columns (backlog 690): six pieces lying on the paving, never in it, real cylinders of one size. Each
one's lowest line is at 0 and is printed, with its axis, as the proof. In tiles: x east, y up, z south; any turn round y will do.
colonnes.py <colonnes_texture.py's .png> <out folder>, with numpy: writes colonnes.json, for paquet_decors.mjs."""
import json, math, os, sys
import numpy as np
TEX, OUT = sys.argv[1:3]
rnd = np.random.default_rng(690)
R, HOLLOW, N = 0.29, 0.256, 12  # the ridges' reach, the hollows', the flutes
def ring(turn=0.0):
    """The shaft's section, twelve ridges, two of them level at the bottom when unturned (y up)."""
    q = [-math.pi / 2 + math.pi / N + turn + math.pi * k / N for k in range(2 * N)]
    return np.array([(math.cos(a) * r, math.sin(a) * r) for a, r in zip(q, [R, HOLLOW] * N)])
STONE = lambda u, v: ((520 + (u * 280) % 490) / 1024, (180 + (v * 280) % 830) / 1024)
DARK = (1.5, 1.5)  # no place on the sheet: a corner in the slab's contact shade
class Piece:
    def __init__(self): self.tri = []  # [(points, uvs)]
    def face(self, p, uv):
        for k in range(1, len(p) - 1): self.tri.append((np.array([p[0], p[k], p[k + 1]], float), [uv[0], uv[k], uv[k + 1]]))
    def plain(self, p):
        p = [np.array(v, float) for v in p]; n = np.cross(p[1] - p[0], p[2] - p[0]); a = int(np.argmax(np.abs(n))); i, j = [(2, 1), (0, 2), (0, 1)][a]
        lo = np.min(p, 0); self.face(p, [STONE(*(v[[i, j]] - lo[[i, j]])) for v in p])
    def ground(self, x0, x1, z0, z1, y=0.006):
        """The dark of what nearly touches the slab: the game's own shadow starts a little away from it."""
        self.face([(x0, y, z0), (x0, y, z1), (x1, y, z1), (x1, y, z0)], [DARK] * 4)
    def shaft(self, sec, x0, x1, strip, caps=(0, 1), at=(0, 0), ends=None, keep=(), snapped=False):
        """A fluted length along x, its section moved to `at` (z, y); `ends`: how far each end's points stand back; `keep`: ridges never chipped."""
        y0, h = strip; n = len(sec); e = ends if ends is not None else np.zeros((2, n))
        chip = np.ones((2, n))
        for s in (0, 1):
            for k in rnd.choice(range(0, n, 2), 3, replace=False):
                if k not in keep: chip[s, k] = 0.93; e[s, k] = e[s, k] + 0.035
        pt = lambda s, k: np.array([(x0 + e[0, k]) if s == 0 else (x1 - e[1, k]), sec[k, 1] * chip[s, k] + at[1], sec[k, 0] * chip[s, k] + at[0]])
        for k in range(n):
            j = (k + 1) % n; u = [(k + t) / n * 512 / 1024 for t in (0, 1)]; v = [(y0 + 1) / 1024, (y0 + h - 1) / 1024]
            self.face([pt(0, k), pt(0, j), pt(1, j), pt(1, k)], [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])])
        for s, c in zip((0, 1), caps):
            if c is None: continue
            if snapped and s == 0:  # broken in two planes and the step between, which lies at the axis's height
                tile = lambda k: STONE(sec[k, 0] + 0.9, sec[k, 1] + 1.3)  # (its facets each lit on its own)
                low, high, h = [*range(17, 24), *range(6)], [*range(6, 17)], [5, 6, 16, 17]
                for part in (low, high): self.face([pt(0, k) for k in part[::-1]], [tile(k) for k in part[::-1]])
                self.face([pt(0, k) for k in h[::-1]], [STONE(sec[k, 0] + 0.3, e[0, k] + 0.2) for k in h[::-1]]); continue
            p = [pt(s, k) for k in range(n)]; uv = [((512 + c * 170 + 84.5 + sec[k, 0] / R * 80) / 1024, (84.5 + sec[k, 1] / R * 80) / 1024) for k in range(n)]
            if s == 1: p, uv = p[::-1], uv[::-1]
            mid = np.mean(p, 0) + (np.array([0.02, 0, 0]) if s == 0 else np.array([-0.02, 0, 0])) * 0.5; cu = ((512 + c * 170 + 84.5) / 1024, 84.5 / 1024)
            for k in range(n): self.face([mid, p[(k + 1) % n], p[k]], [cu, uv[(k + 1) % n], uv[k]])
    def box(self, x0, x1, y0, y1, z0, z1, bevel=0.03):
        """A block, its upright and top edges broken, its foot sharp on the ground."""
        b = bevel; lo = [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]; hi = [(x0 + b, z0 + b), (x1 - b, z0 + b), (x1 - b, z1 - b), (x0 + b, z1 - b)]
        P = lambda q, y: (q[0], y, q[1])
        for k in range(4):
            j = (k + 1) % 4; self.plain([P(lo[j], y0), P(lo[k], y0), P(lo[k], y1 - b), P(lo[j], y1 - b)]); self.plain([P(lo[j], y1 - b), P(lo[k], y1 - b), P(hi[k], y1), P(hi[j], y1)])
        self.plain([P(q, y1) for q in hi[::-1]]); self.plain([P(q, y0) for q in lo])
    def turned(self, prof, sides=20):
        """A moulding round y, its profile from the foot up: (radius, height)."""
        for (r0, y0), (r1, y1) in zip(prof, prof[1:]):
            for k in range(sides):
                a, b = 2 * math.pi * k / sides, 2 * math.pi * (k + 1) / sides; c = lambda r, y, q: np.array([math.cos(q) * r, y, math.sin(q) * r])
                long = math.hypot(r1 - r0, y1 - y0); s = [STONE(k * 0.09 % 1.6, 0.3 + y0), STONE(k * 0.09 % 1.6 + 0.09, 0.3 + y0)]; t = 280 * long / 1024
                if r1 > 0: self.face([c(r0, y0, b), c(r0, y0, a), c(r1, y1, a), c(r1, y1, b)], [s[1], s[0], (s[0][0], s[0][1] + t), (s[1][0], s[1][1] + t)])
                else: self.face([c(r0, y0, b), c(r0, y0, a), np.array([0, y1, 0])], [((512 + 84.5 + math.cos(q) * 78) / 1024, (84.5 + math.sin(q) * 78) / 1024) for q in (b, a)] + [((512 + 84.5) / 1024, 84.5 / 1024)])
    def move(self, f): self.tri = [(np.array([f(v) for v in p]), uv) for p, uv in self.tri]
def envelope(tri, x0, z0, n, step, top):
    """The height of a body's upper (or under) side over a grid of the ground; nan off it."""
    out = np.full((n, n), -np.inf); sign = 1 if top else -1
    for t, _ in tri:
        (ax, ay, az), (bx, by, bz), (cx, cy, cz) = t; det = (bx - ax) * (cz - az) - (cx - ax) * (bz - az)
        if abs(det) < 1e-9: continue
        i0, i1 = [int((v - x0) / step) for v in (t[:, 0].min(), t[:, 0].max())]; j0, j1 = [int((v - z0) / step) for v in (t[:, 2].min(), t[:, 2].max())]
        X, Z = np.meshgrid(x0 + np.arange(i0, i1 + 2) * step, z0 + np.arange(j0, j1 + 2) * step, indexing='ij')
        u = ((X - ax) * (cz - az) - (cx - ax) * (Z - az)) / det; v = ((bx - ax) * (Z - az) - (X - ax) * (bz - az)) / det; y = ay + u * (by - ay) + v * (cy - ay)
        part = out[i0:i1 + 2, j0:j1 + 2]; np.maximum(part, np.where((u >= -1e-9) & (v >= -1e-9) & (u + v <= 1 + 1e-9), sign * y, -np.inf), out=part)
    return sign * np.where(np.isinf(out), np.nan, out)
def rest(body, yaw, x, z, under, tilts=np.radians(np.arange(-60, 61, 3))):
    """Lets a body fall at (x, z), turned by `yaw`, on the ground and on those `under` it: of all its tilts the one that
    brings its middle lowest, where it stays. Returns it laid, its tilt and how far it stands from each thing (0: touching)."""
    def put(tilt, y):
        c, s, C, D = math.cos(tilt), math.sin(tilt), math.cos(yaw), math.sin(yaw)
        def f(v): a, b = v[0] * c - v[1] * s, v[0] * s + v[1] * c; return np.array([x + a * C + v[2] * D, y + b, z - a * D + v[2] * C])
        return [(np.array([f(v) for v in t]), uv) for t, uv in body.tri]
    def fall(tilt, step):
        me = put(tilt, 0); n = int(3 / step); low = envelope(me, x - 1.5, z - 1.5, n, step, False)
        gaps = [-min(t[:, 1].min() for t, _ in me)] + [np.nanmax(np.append(envelope(u.tri, x - 1.5, z - 1.5, n, step, True) - low, -9)) for u in under]
        return max(gaps), gaps
    for span, step in ((None, 0.02), (4, 0.01), (0.6, 0.005), (0.1, 0.005), (0.02, 0.005)):
        if span: tilts = best + np.radians(np.linspace(-span, span, 9))
        best = min(tilts, key=lambda t: fall(t, step)[0])
    y, gaps = fall(best, step); out = Piece(); out.tri = put(best, y); return out, math.degrees(best), [y - g for g in gaps]

def outward(part):
    """A part's own faces all turned out, whichever way they were strung (its volume tells)."""
    def done(self, *a, **k):
        n = len(self.tri); part(self, *a, **k); new = self.tri[n:]; mid = np.mean([t.mean(0) for t, _ in new], 0)
        if sum(np.dot(t[0] - mid, np.cross(t[1] - mid, t[2] - mid)) for t, _ in new) < 0: self.tri[n:] = [(t[::-1], uv[::-1]) for t, uv in new]
    return done
for part in ('shaft', 'box', 'turned'): setattr(Piece, part, outward(getattr(Piece, part)))

def snap(back):
    """How far each point of a snapped end stands back: the upper half torn off further, both breaks aslant and rough."""
    a = np.array([back * (0.72 + 0.6 * y / R + 0.3 * z / R if y > 0.01 else 0.45 + 0.45 * y / R - 0.18 * z / R) + rnd.uniform(0, 0.05) for z, y in ring()]); return a - a.min()
PIECES = {}
LONG, SHORT, SHORT2 = (0, 448), (448, 208), (656, 208)
flat = ring(); LOW = -flat[:, 1].min()  # the axis's height when it lies on two ridges
base = tuple(k for k in range(2 * N) if flat[k, 1] < -LOW + 1e-9)
# one drum
p = PIECES['san_tambour'] = Piece(); p.shaft(flat, -0.34, 0.34, SHORT, (0, 1), (0, LOW), keep=base); p.ground(-0.31, 0.31, -0.14, 0.14)
# a long shaft
p = PIECES['san_fut'] = Piece(); p.shaft(flat, -0.85, 0.85, LONG, (1, 2), (0, LOW), keep=base); p.ground(-0.81, 0.81, -0.14, 0.14)
# a broken one: its west end snapped aslant, ragged; its foot is the longer side
e = np.zeros((2, 2 * N)); e[0] = snap(0.42)
p = PIECES['san_fut_brise'] = Piece(); p.shaft(flat, -0.62, 0.62, LONG, (2, 0), (0, LOW), ends=e, keep=tuple(range(2 * N)), snapped=True); p.ground(-0.5, 0.58, -0.14, 0.14)
# three drums of one size fallen in a heap: one on the ground, one thrown across it, its foot on the slab, the third, snapped, over both
def drum(long, strip, caps, **k): q = Piece(); q.shaft(ring(), -long / 2, long / 2, strip, caps, **k); return q
e = np.zeros((2, 2 * N)); e[0] = snap(0.3)
q = drum(0.95, SHORT, (0, 1), keep=base); q.ground(-0.43, 0.43, -0.14, 0.14, 0.006 - LOW); first, _, g0 = rest(q, 0.12, 0.05, -0.22, [], np.zeros(1))
second, t1, g1 = rest(drum(0.86, SHORT2, (2, 0)), -1.2, -0.3, 0.44, [first])
third, t2, g2 = rest(drum(0.88, SHORT, (1, 2), ends=e, keep=tuple(range(2 * N)), snapped=True), -1.9, 0.3, 0.15, [first, second])
p = PIECES['san_tambours'] = Piece(); p.tri = first.tri + second.tri + third.tri;
v = np.concatenate([t for t, _ in p.tri]); p.move(lambda w: w - np.array([(v[:, 0].min() + v[:, 0].max()) / 2, 0, (v[:, 2].min() + v[:, 2].max()) / 2]))
print(f'san_tambours, ecarts (sol, puis tambours dessous) : 1er {np.round(g0, 4)} ; 2e incline de {t1:.0f} deg {np.round(g1, 4)} ; 3e incline de {t2:.0f} deg {np.round(g2, 4)}')
# a base: its square foot flat on the ground, its two rounds, the shaft's seat
p = PIECES['san_socle'] = Piece(); p.box(-0.45, 0.45, 0, 0.2, -0.45, 0.45)
p.turned([(0.43, 0.2), (0.44, 0.27), (0.4, 0.33), (0.345, 0.35), (0.34, 0.39), (0.37, 0.43), (0.33, 0.47), (0, 0.47)])
# a capital on its side: it rests on its square plate's edge and on the end of its neck
p = PIECES['san_chapiteau'] = Piece(); p.box(-0.43, 0.43, 0, 0.17, -0.43, 0.43, 0.025); p.turned([(0.41, 0.17), (0.39, 0.25), (0.31, 0.33), (0.25, 0.345)])
q = Piece(); q.shaft(flat, 0.325, 0.66, SHORT, (None, 1), (0, 0), keep=base); q.move(lambda v: np.array([v[2], v[0], v[1]])); p.tri += q.tri
p.move(lambda v: np.array([v[1], v[2], v[0]]))  # laid down: its axis along x, the plate west
all_ = lambda q: np.concatenate([t for t, _ in q.tri]); v = all_(p); plate, neck = v[v[:, 0] < 0.15], v[v[:, 0] > 0.6]
a, b = plate[np.argmin(plate[:, 1])], neck[np.argmin(neck[:, 1])]; foot = plate[np.isclose(plate[:, 1], a[1])]; a = foot[np.argmax(foot[:, 0])]
t = math.atan2(b[1] - a[1], b[0] - a[0]); p.move(lambda v: np.array([v[0] * math.cos(t) + v[1] * math.sin(t), -v[0] * math.sin(t) + v[1] * math.cos(t), v[2]]))
v = all_(p); p.move(lambda w: w - np.array([(v[:, 0].min() + v[:, 0].max()) / 2, v[:, 1].min(), 0]))
v = all_(p); p.ground(v[:, 0].min() + 0.03, v[:, 0].max() - 0.14, -0.1, 0.1)

def shade(tri):
    """What the sky sees of each corner, the ground counted: kept in the vertices, good for any turn."""
    P = np.array([t for t, _ in tri]); A, E1, E2 = P[:, 0], P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]; nr = np.cross(E1, E2)
    end = np.array([1 > uv[0][0] > 0.5 and uv[0][1] < 170 / 1024 for _, uv in tri])  # a broken end is lit as one face, not as the fan it is made of
    for s in (nr[:, 0] > 0, nr[:, 0] <= 0):
        if (end & s).any(): nr[end & s] = nr[end & s].sum(0)
    nr /= np.linalg.norm(nr, axis=1, keepdims=True) + 1e-12
    g = np.arange(64) + 0.5; z = 1 - 2 * g / 64; f = g * 2.399963; D = np.stack([np.sqrt(1 - z * z) * np.cos(f), z, np.sqrt(1 - z * z) * np.sin(f)], 1); done, out = {}, []
    for (tr, uv), n in zip(tri, nr):
        row = []
        for v in tr:
            if uv[0] == DARK: row.append(0.1); continue
            key = (*v.round(4), *n.round(2))
            if key not in done:
                o = v + n * 0.006 + (tr.mean(0) - v) * 0.06; d = D[D @ n > 0.05]; w = d @ n
                h = np.cross(d[:, None], E2[None]); det = (E1[None] * h).sum(-1); s = o - A; u = (s[None] * h).sum(-1) / np.where(abs(det) < 1e-9, 1e9, det)
                q = np.cross(s, E1); w2 = (d[:, None] * q[None]).sum(-1) / np.where(abs(det) < 1e-9, 1e9, det); far = (E2 * q).sum(-1)[None] / np.where(abs(det) < 1e-9, 1e9, det)
                hit = ((u >= 0) & (w2 >= 0) & (u + w2 <= 1) & (far > 1e-4) & (far < 0.8)).any(1); low = d[:, 1] < -1e-3; near = np.where(low, o[1] / np.maximum(-d[:, 1], 1e-3), 9) < 0.8
                done[key] = 1 - 0.72 * float((w * (hit | near)).sum() / w.sum())
            row.append(done[key])
        out.append(row)
    return nr, out
data = {}
for name, p in PIECES.items():
    p.tri = [(t, uv) for t, uv in p.tri if np.linalg.norm(np.cross(t[1] - t[0], t[2] - t[0])) > 1e-7]
    v = all_(p); mid = v.mean(0); nr, ao = shade(p.tri)
    low = np.unique(v[v[:, 1] < 1e-6].round(4), axis=0); span = low.max(0) - low.min(0)
    print(f'{name}: {len(p.tri)} triangles ; point le plus bas {v[:, 1].min():.6f} ; {len(low)} points au sol, appui {span[0]:.2f} x {span[2]:.2f} ; haut {v[:, 1].max():.2f}, emprise {np.ptp(v[:, 0]):.2f} x {np.ptp(v[:, 2]):.2f}')
    p.tri = [(t, [STONE(0.3, 0.3)] * 3 if uv[0] == DARK else uv) for t, uv in p.tri]; data[name] = dict(position=[c for t, _ in p.tri for w in t for c in map(float, w)], normal=[c for n in nr for _ in range(3) for c in map(float, n)], uv=[c for _, uv in p.tri for w in uv for c in map(float, w)], shade=[c for row in ao for c in row])
json.dump(data, open(os.path.join(OUT, 'colonnes.json'), 'w'))
