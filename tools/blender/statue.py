"""The two stone figures in the violet gardens' forest (public/models/statue.glb; the user, 25/12: « Statues plus simples, pas aux
mêmes endroits que le temple », then « Mieux, mais avec des traits plus alien », his pick among three families), cut in broad
facets, those away from the light painted in a hard shadow, and no light in them:
  jun_statue   a great head sunk in the ground and leaning: a shield of a face, a blade from chin to crown, four eyes, gills
  jun_colosse  a squat figure of night blue stone on two steps: hunched, three eyes, its jaw two hooks, its hands pincers, a disc
               at its shoulder
A file of their own, so that the temple's (ruines.py) stays as it is. Their front towards -y, 2.95 high at most.
blender -b -P tools/blender/statue.py -- OUT.glb"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from plantes_base import *
from mathutils.bvhtree import BVHTree

out = sys.argv[sys.argv.index('--') + 1]
kinds(('lit', 'dark', 'plain', 'shade', 'deep', 'eye', 'creeper', 'blue', 'night', 'foot', 'footnight', 'disc', 'fret'))
SHADOW = dict(lit='dark', plain='shade', blue='night', foot='footnight', fret='night', disc='night')
SUN = Vector((-0.75, -0.62, 1.0)).normalized()
three, five = (-1, 0, 1), (-1, -0.6, 0, 0.6, 1)


class Stone(Form):
    """A body in cut stone: each sheet turned outwards from `about`, set down through `move`, its facets kept sharp."""
    def __init__(self):
        super().__init__()
        self.kind, self.move, self.plain = [], lambda p: p, 'plain'

    def grid(self, rows, kind, around=False, about=None, **k):
        if about is not None:
            out = sum((b - a).cross(c - a).dot((a + c) / 2 - about) for r, q in zip(rows, rows[1:]) for a, b, c in zip(r, r[1:], q[1:]))
            if out < 0:
                rows = [r[::-1] for r in rows]
        super().grid([[self.move(p) for p in r] for r in rows], kind, around, **k)
        self.kind += [kind] * (len(self.f) - len(self.kind))

    def mass(self, levels, kind, at=0.0, bulge=0.0, across=(-1, 1), top=True):
        """A block through (height, half width, front's y, back's y), `at` its middle."""
        mid = Vector((at, (levels[0][2] + levels[0][3]) / 2, (levels[0][0] + levels[-1][0]) / 2))
        self.grid([[Vector((at + w * s, y - bulge * (1 - s * s), z)) for s in across] for z, w, y, _ in levels], kind, about=mid)
        for s in (-1, 1):
            self.grid([[Vector((at + w * s, y, z)), Vector((at + w * s, b, z))] for z, w, y, b in levels], kind, about=mid)
        self.grid([[Vector((at + w, b, z)), Vector((at - w, b, z))] for z, w, _, b in levels], kind, about=mid)
        if top:
            z, w, y, b = levels[-1]
            self.grid([[Vector((at + w * s, y - bulge * (1 - s * s), z)) for s in across], [Vector((at + w * s, b, z)) for s in across]], self.plain, about=mid)

    def rod(self, pts, radii, kind, around=5):
        self.tube([Vector(p) for p in pts], radii, kind, around)

    def tilt(self, turn, back, aside, by, first=0, foot=0.0):
        turn, back, aside = (math.radians(a) for a in (turn, back, aside))
        for i, (x, y, z) in enumerate(self.v):
            if i >= first: # (what stands before it stays level)
                y, z = y * math.cos(back) + (z - foot) * math.sin(back), foot + (z - foot) * math.cos(back) - y * math.sin(back)
            x, z = x * math.cos(aside) + z * math.sin(aside), z * math.cos(aside) - x * math.sin(aside)
            self.v[i] = Vector((x * math.cos(turn) - y * math.sin(turn), x * math.sin(turn) + y * math.cos(turn), z)) + Vector(by)
        assert max(p.z for p in self.v) <= 2.95

    def finish(self, least=0.12, behind=lambda p: False):
        """The facets turned to the sun by less than `least`, or hidden from it where `behind` says to look, take their shadow's paint; every facet
        its own corners. (Never looked for on a face: the lids there would darken whole facets.)"""
        tree = BVHTree.FromPolygons(self.v, self.f)
        v = []
        for i, q in enumerate(self.f):
            a, b, c, d = (self.v[k] for k in q)
            n, mid = (c - a).cross(d - b), (a + b + c + d) / 4
            wide = n.length / 2
            n.normalize()
            if self.kind[i] in SHADOW and (n.dot(SUN) < least or wide < 0.25 and behind(mid) and tree.ray_cast(mid + n * 0.03, SUN)[0]):
                by = (KIND[SHADOW[self.kind[i]]] - KIND[self.kind[i]]) / len(KIND)
                self.uv[i] = [(u + by, w) for u, w in self.uv[i]]
            self.f[i] = tuple(range(len(v), len(v) + 4))
            v += [a, b, c, d]
        self.v = v
        return tree


# ---- a head: at each height its half outline, front's middle, front's quarter, cheek, side, back's corner ----
SHIELD = [(0.00, (0, -.62), (.09, -.54), (.18, -.44), (.24, -.05), (.20, .35)), (0.55, (0, -.74), (.14, -.60), (.28, -.44), (.36, .0), (.30, .45)),
          (0.95, (0, -.80), (.22, -.62), (.52, -.34), (.50, .05), (.40, .52)), (1.25, (0, -.80), (.28, -.60), (.98, -.04), (.80, .20), (.46, .58)),
          (1.70, (0, -.78), (.30, -.58), (.70, -.18), (.62, .15), (.48, .60)), (2.25, (0, -.74), (.28, -.54), (.58, -.22), (.56, .15), (.44, .60)),
          (2.75, (0, -.62), (.18, -.40), (.36, -.16), (.40, .15), (.32, .55)), (3.15, (0, -.36), (.05, -.24), (.12, -.10), (.16, .12), (.12, .40))]
LOBED = [(0.62, (0, -.52), (.16, -.60), (.40, -.48), (.44, .0), (.34, .42)), (0.95, (0, -.58), (.24, -.64), (.52, -.42), (.56, .05), (.42, .52)),
         (1.35, (0, -.60), (.32, -.58), (.66, -.26), (.70, .12), (.50, .60)), (1.80, (0, -.66), (.36, -.62), (.78, -.24), (.80, .16), (.58, .66)),
         (2.25, (0, -.58), (.40, -.56), (.84, -.18), (.84, .20), (.60, .70)), (2.58, (0, -.40), (.42, -.42), (.78, -.10), (.78, .24), (.58, .66))]
ACROSS = ((-1, 3), (-1, 2), (1, 1), (1, 2), (1, 3))


def front(levels, x, z):
    """How far forward the face stands at (x, z)."""
    i = next((i for i in range(len(levels) - 1) if z <= levels[i + 1][0]), len(levels) - 2)

    def at(l):
        a, b = (l[1], l[2]) if abs(x) <= l[2][0] else (l[2], l[3])
        return a[1] + (b[1] - a[1]) * min(1.25, (abs(x) - a[0]) / (b[0] - a[0]))
    t = (z - levels[i][0]) / (levels[i + 1][0] - levels[i][0])
    return at(levels[i]) * (1 - t) + at(levels[i + 1]) * t


def skull(f, levels, kind):
    mid = Vector((0, 0.1, 1.5))
    f.grid([[Vector((s * l[k][0], l[k][1], l[0])) for s, k in ACROSS] for l in levels], kind, about=mid)
    for s in (-1, 1):
        f.grid([[Vector((s * l[k][0], l[k][1], l[0])) for k in (3, 4, 5)] for l in levels], kind, about=mid)
    f.grid([[Vector((s * l[5][0], l[5][1], l[0])) for s in (1, -1)] for l in levels], kind, about=mid)
    l = levels[-1]
    f.grid([[Vector((s * l[k][0], l[k][1], l[0])) for s, k in ACROSS]] + [[Vector((s * l[k][0], l[k][1], l[0])) for s in (-1, -.5, 0, .5, 1)] for k in (4, 5)], f.plain, about=mid)


def eye(f, levels, x, z, long, tall, slant, lid=0.35):
    """An almond of pale stone in a dark socket, under a heavy fold of stone."""
    ts, about = (-1, -0.5, 0, 0.5, 1), Vector((x, 0.5, z))

    def row(big, v, rise, thin=0.0, up=0.0):
        r = []
        for t in ts:
            a, b = long * big * t, tall * (big * v * (1 - abs(t) ** 2.2) + up)
            px, pz = x + a * math.cos(slant) - b * math.sin(slant), z + a * math.sin(slant) + b * math.cos(slant)
            r.append(Vector((px, front(levels, px, pz) - rise * (1 - thin * t * t), pz)))
        return r
    f.grid([row(1, v, 0.035) for v in (-1.12, 0, 1.12)], 'deep', about=about)
    f.grid([row(0.76, v, rise, 0.45) for v, rise in ((-1, 0.055), (0, 0.11), (1, 0.055))], 'eye', about=about)
    if lid:
        f.grid([row(1.1, v, rise, 0.75, 0.1) for v, rise in ((lid, 0.05), (lid + 0.06, 0.16), (lid + 0.95, -0.02))], f.plain, about=about)


def cut(f, levels, *rows):
    """A dark cut in the face."""
    f.grid([[Vector((x, front(levels, x, z) - 0.02, z)) for x, z in row] for row in rows], 'deep', about=Vector((0, 0.5, 1)))


def creepers(f, tree, *many):
    """Hung on the stone, laid on its outline all the way down: round it at angle `a`, from height `z`, `long`."""
    for a, z, long in many:
        d, e, rows = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0)), []
        for down, w in ((1.0, 0.01), (0.75, 0.06), (0.5, 0.08), (0.25, 0.09), (0.0, 0.06)):
            row = []
            for s in (-1, 0, 1):
                o = Vector((0, 0.05, z - down * long)) + e * (w * s + 0.05 * math.sin(down * 5 + a))
                hit = tree.ray_cast(o + d * 3, -d)[0]
                row.append((hit or o) + d * (0.045 if s else 0.075))
            rows.append(row)
        f.grid(rows, 'creeper')


# ---- the head, leaning back and aside, its chin in the ground ----
f = head = Stone()
skull(f, SHIELD, 'lit')
for s in (-1, 1):
    eye(f, SHIELD, 0.38 * s, 1.36, 0.30, 0.13, 0.50 * s)
    eye(f, SHIELD, 0.28 * s, 1.98, 0.21, 0.10, 0.62 * s)
    for z in (0.36, 0.56): # gills, where a mouth would be
        cut(f, SHIELD, [(0.05 * s, z), (0.24 * s, z + 0.09)], [(0.05 * s, z + 0.05), (0.24 * s, z + 0.13)])
for s in (-1, 1): # the blade, its two sides
    f.grid([[Vector((w * s, y, z)), Vector((0, edge, z))] for z, w, y, edge in ((0.66, .02, -.70, -.76), (1.10, .08, -.72, -.97), (1.75, .08, -.70, -1.00), (2.40, .08, -.62, -.92), (2.95, .07, -.42, -.70), (3.30, .02, -.10, -.34))], 'plain', about=Vector((0, -0.6, 1.8)))
f.tilt(-20, 20, 6, (-0.25, -0.30, -0.27))
creepers(f, f.finish(), (-0.75, 1.05, 0.85), (-2.2, 0.85, 0.75))

# ---- the standing one: a shell of shoulders its head sinks in, leaning back on its steps ----
f = colossus = Stone()
f.plain = 'blue'
f.mass([(-0.15, 0.86, -0.80, 0.66), (0.14, 0.83, -0.77, 0.64)], 'fret')
f.mass([(0.12, 0.67, -0.61, 0.50), (0.32, 0.64, -0.58, 0.48)], 'fret')
stands = len(f.v)
f.mass([(0.28, 0.40, -0.30, 0.32), (0.60, 0.50, -0.34, 0.36), (0.98, 0.40, -0.30, 0.32)], 'foot', bulge=0.12, across=five, top=False)
f.mass([(0.94, 0.42, -0.30, 0.34), (1.30, 0.66, -0.34, 0.42), (1.62, 0.70, -0.26, 0.46), (1.90, 0.46, -0.02, 0.46)], 'blue', bulge=0.10, across=five)
for s in (-1, 1):
    f.rod([(0.60 * s, 0, 1.46), (0.78 * s, -0.10, 1.12), (0.62 * s, -0.36, 0.84), (0.24 * s, -0.50, 0.96), (0.20 * s, -0.51, 0.97)], [0.14, 0.17, 0.15, 0.10, 0.01], 'blue')
    for up in (1, -1): # its pincers
        f.rod([(0.26 * s, -0.48, 0.96), (0.10 * s, -0.56, 0.96 + 0.17 * up), (-0.12 * s, -0.55, 0.96 + 0.13 * up)], [0.09, 0.07, 0.012], 'blue', 4)
f.move = lambda p: Vector((p.x * 0.50, p.y * 0.42 - 0.14, p.z * 0.385 + 1.54))
skull(f, LOBED, 'blue')
for s in (-1, 1):
    eye(f, LOBED, 0.45 * s, 1.52, 0.34, 0.165, 0.50 * s)
    f.rod([(0.40 * s, -.34, 0.92), (0.46 * s, -.52, 0.55), (0.34 * s, -.66, 0.18), (0.09 * s, -.70, -0.02)], [0.17, 0.17, 0.12, 0.03], 'blue') # the hooks of its jaw
    f.rod([(0.44 * s, .04, 1.90), (0.40 * s, .06, 2.24), (0.38 * s, .32, 2.50), (0.38 * s, .80, 2.54), (0.34 * s, 1.20, 2.30)], [0.40, 0.50, 0.48, 0.38, 0.04], 'blue', 7)
cut(f, LOBED, [(-0.06, 0.66), (0.06, 0.66)], [(-0.10, 0.86), (0.10, 0.86)], [(0.0, 1.10), (0.01, 1.10)])
eye(f, LOBED, 0, 2.02, 0.27, 0.12, math.pi / 2, 0)
f.move = lambda p: p
o, d = Vector((-0.70, -0.24, 1.40)), Vector((-0.42, -0.86, 0.30)).normalized() # the disc, on its lit side
x = Vector((0, 0, 1)).cross(d).normalized()
y = d.cross(x)
ring = lambda q, out: [o + d * out + (x * math.cos(a) + y * math.sin(a)) * q for a in (2 * math.pi * k / 10 for k in range(10))]
f.grid([ring(0.27, -0.12), ring(0.29, 0.03)], 'blue', True)
f.grid([ring(0.29, 0.03), ring(0.17, 0.07), ring(0.01, 0.09)], 'disc', True)
f.tilt(-16, 11, 4, (-0.05, -0.1, -0.05), stands, 0.3)
creepers(f, f.finish(0.42, lambda p: p.z < 1.72), (-0.70, 1.62, 0.70), (-2.0, 0.62, 0.45))

# ---- its paint ----
P = {}
g, h = rough(5, 10, 1), rough(16, 32, 5)
across, wear = np.abs(U * 2 - 1), (h - 0.5) * 0.10
# (Its blue never far over its red: the game lights up what is (decor.ts, inTheShade).)
LIGHT = (0.07, 0.10, 0.09), (0.21, 0.27, 0.23), (0.37, 0.45, 0.38), (0.58, 0.65, 0.57)
DARK = (0.012, 0.016, 0.028), (0.045, 0.058, 0.075), (0.09, 0.11, 0.125), (0.17, 0.20, 0.215)
BLUE = (0.05, 0.075, 0.16), (0.14, 0.20, 0.38), (0.27, 0.36, 0.59), (0.50, 0.60, 0.82)
NIGHT = (0.008, 0.012, 0.03), (0.028, 0.042, 0.095), (0.055, 0.08, 0.16), (0.12, 0.16, 0.28)
lit = ramp(0.60 + 0.34 * (g - 0.5) + 0.20 * (h - 0.5), *LIGHT)
dark = ramp(0.45 + 0.45 * (g - 0.5) + 0.25 * (h - 0.5), *DARK)
blue = ramp(0.50 + 0.32 * (g - 0.5) + 0.20 * (h - 0.5), *BLUE)
night = ramp(0.45 + 0.40 * (g - 0.5) + 0.25 * (h - 0.5), *NIGHT)
rim = step(0.075, 0.025, np.minimum.reduce([U, 1 - U, V, 1 - V]) + wear * 0.4)
line = lambda d, w=0.02: step(w, w * 0.5, np.abs(d))


def chips(a, many, seed):
    """A few flakes gone: a dark hollow, its lower lip catching the light."""
    s = spots(many, 0.012, 0.035, seed, 0.7)
    a = over(a, (0.80, 0.84, 0.78), 0.35 * step(0.0, 0.3, np.roll(s, -5, 0)))
    return over(a, (0.07, 0.08, 0.09), 0.85 * step(0.0, 0.3, s))


P['plain'], P['shade'] = over(lit, (0.66, 0.73, 0.65), 0.55 * rim), over(dark, (0.21, 0.20, 0.27), 0.5 * rim)
P['lit'], P['dark'] = chips(P['plain'], 8, 97), P['shade']
P['deep'] = ramp(0.3 + 0.4 * h, (0.01, 0.013, 0.02), (0.05, 0.06, 0.075))
P['eye'] = over(ramp(0.62 + 0.5 * (h - 0.5) + 0.3 * (g - 0.5), (0.42, 0.40, 0.32), (0.70, 0.67, 0.53), (0.92, 0.88, 0.70)), (0.20, 0.20, 0.18), 0.6 * step(0.70, 0.95, V)) # pale stone, darker under its lid
P['blue'], P['night'] = over(blue, (0.54, 0.63, 0.82), 0.65 * rim), over(night, (0.20, 0.25, 0.40), 0.6 * rim)
P['foot'], P['footnight'] = P['blue'], P['night']
P['disc'] = over(P['blue'], (0.02, 0.03, 0.07), np.maximum(line(V - 0.50, 0.06), step(0.80, 0.84, V)))
KEY = ("########", "........", ".######.", ".#....#.", ".#.##.#.", ".#..#.#.", ".####.#.", "......##") # a running key, cut in the steps
key = np.array([[c == '#' for c in row] for row in KEY[::-1]], float)
key = key[np.minimum((np.clip((V - 0.14) / 0.72, 0, 0.999) * 8).astype(int), 7), (np.clip(U, 0, 0.9999) * 5 * 8).astype(int) % 8] * (V > 0.14) * (V < 0.86)
P['fret'] = P['blue'] * (1 - 0.85 * key[..., None]) + night * 0.85 * key[..., None]
for k, tall in (('lit', 0.34), ('dark', 0.34), ('foot', 0.7), ('footnight', 0.7), ('fret', 0.5)): # moss from the ground up
    P[k] = over(P[k], (0.10, 0.20, 0.15), 0.7 * step(0.50, 0.64, rough(5, 9, 63) + 0.6 * (tall * 0.45 - V)) * step(tall, tall * 0.35, V))
P['creeper'] = over(ramp(0.25 + 0.3 * V + 0.10 * np.cos((V * 9 - across) * 6.283) + 0.3 * (h - 0.5), (0.03, 0.07, 0.07), (0.10, 0.22, 0.17), (0.26, 0.44, 0.32), (0.55, 0.72, 0.52)), (0.3, 0.2, 0.4), 0.7 * step(0.12, 0.04, across))
bake(P, {'jun_statue': head, 'jun_colosse': colossus}, out, 'statue', 512, 1.5)
