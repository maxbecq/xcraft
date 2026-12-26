"""The whole newer city painted, one picture at a time: the canyon and its islands (canyon.py, quarter.py, as
approved), the canyon's other half, every house, cliff and ramp of the map, and the futuristic buildings (futur.py).
Every pattern is tied to the map, never to the picture, so neighbouring pictures meet.

  VILLENUIT_MAP=<plan.json> python3 ville.py <out.png> <sx> <sy> <lots.json> <futur dir> <mosaic.png> <frontal paintings dir> <drawn pieces dir> <elements dir>
<sx> <sy>: the picture's centre in painting space; lots.json: `blockout.py -- lots`.
  ... python3 ville.py whole <dir> <lots.json> ...   paints the map in pieces into <dir> (those already there are kept),
then joins them in <dir>/ville.png; it prints that picture's centre, for tiles.py.
"""
import json, os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import grey_dilation
os.environ['VILLENUIT_VIEW'] = 'canyon'
import canyon as c, quarter as q
from canyon import B, D, G, L, R2, ST, UP, V, at, box, houses, nearness

MAP = os.environ.get('VILLENUIT_MAP', f'{c.HERE}/viaduc.json'); N = 128
GRID = json.load(open(MAP.replace('.json', '-grid.json'))); CORNERS = np.array(GRID['corners'], np.float32).reshape(N, N, 4); CUT = np.array(GRID['cut']).reshape(N, N); KIND = np.array(GRID['kind']).reshape(N, N)
SITES = json.load(open(f'{c.HERE}/futur.json'))['sites']  # each stands once more where the map turned by half puts it, facing the camera all the same
ISLES = [[tuple(p) for p in o] for t in json.load(open(f'{c.HERE}/futur.json'))['islands'] for o in (t['points'], [(N - x, N - z) for x, z in t['points']])]
turned = lambda pts: [(N - x, N - z) for x, z in pts]
VOID = [(87, -64), (101, -64), (101, 34), (67.5, 67.5), (70, 70), (60, 80), (56, 80), (45, 91), (45, 95), (41, 99), (41, 192), (27, 192), (27, 94), (60.5, 60.5), (58, 58), (68, 48), (72, 48), (83, 37), (83, 33), (87, 29)]


# ---- the ground's shape ----------------------------------------------------------------------------------------------
def within(poly, x, z):
    """Inside a polygon, whatever its shape."""
    on = np.zeros(np.shape(x), bool)
    for (ax, az), (bx, bz) in zip(poly, poly[1:] + poly[:1]):
        if az != bz: on ^= ((az > z) != (bz > z)) & (x < (bx - ax) * (z - az) / (bz - az) + ax)
    return on


def high(x, z):
    """The ground's height at a point, the cliffs' cut corners included; 0 off the map."""
    i, j = np.floor(x).astype(int), np.floor(z).astype(int); on = (i >= 0) & (i < N) & (j >= 0) & (j < N); i, j = i.clip(0, N - 1), j.clip(0, N - 1); u, v = x - i, z - j
    nw, ne, se, sw = (CORNERS[j, i, k] for k in range(4)); h = (nw * (1 - u) + ne * u) * (1 - v) + (sw * (1 - u) + se * u) * v; cut = CUT[j, i]; top = CORNERS[j, i].max(-1)
    for k, low, off in ((0, nw, u + v < 1), (1, ne, 1 - u + v < 1), (2, se, u + v > 1), (3, sw, u + 1 - v < 1)): h = np.where(cut == k, np.where(off, low, top), h)
    return np.where(on, h, 0)


def raised(P):
    """The plateaus and the ramps up to them."""
    x, z = c.mapped(0); i, j = np.floor(x).astype(int).clip(0, N - 1), np.floor(z).astype(int).clip(0, N - 1); d0 = P.depth.copy()
    for y in (1.25, 2.5):
        x, z = c.mapped(y); on = np.abs(high(x, z) - y) < .01; d = nearness(x, y, z); on &= d > P.depth
        if not on.any(): continue
        t = np.roll(P.slabs, -round(y * UP), 0) * np.array([.93, 1.0, 1.08]) * (1.0 if y < 2 else 1.06); a, b = np.abs((x + 2) % 6 - 3), np.abs((z + 2) % 6 - 3)
        seam = np.minimum(3 - a, 3 - b); t[seam < .05] *= .35; t[(seam >= .05) & (seam < .085)] *= 1.5  # great plates, their joints in the light
        gone = ~on; rim = grey_dilation(gone.astype(np.uint8), size=(15, 15)) > gone; thin = grey_dilation(gone.astype(np.uint8), size=(3, 3)) > gone; t[rim] *= .62; t[grey_dilation(gone.astype(np.uint8), size=(9, 9)) > gone] *= 1.9; t[thin] = (104, 112, 118)
        P.rgb[on] = t[on]; P.depth[on] = d[on]; P.y[on] = y; P.walk[on] = d[on]
    slope = (CORNERS.max(-1) - CORNERS.min(-1) > .01) & (CUT < 0); y = np.full(x.shape, 1.25)
    if not slope.any(): return
    for _ in range(14): x, z = c.mapped(y); y = np.where((x > 0) & (z > 0) & (x < N) & (z < N), high(x, z), 1.25)
    x, z = c.mapped(y); i, j = np.floor(x).astype(int), np.floor(z).astype(int); on = (i >= 0) & (i < N) & (j >= 0) & (j < N); on &= slope[j.clip(0, N - 1), i.clip(0, N - 1)] & (np.abs(high(x, z) - y) < .02); d = nearness(x, y, z); on &= d > P.depth - .02
    if on.any(): t = P.slabs * np.array([.86, .92, 1.0]); s = (y / .16) % 1; t[s < .16] *= 1.5; t[s > .8] *= .55; P.rgb[on] = t[on]; P.depth[on] = d[on]; P.y[on] = y[on]; P.walk[on] = d[on]


# ---- simple volumes ---------------------------------------------------------------------------------------------------
def frame(pts):
    """The part of the picture some points of the map cover: x0, y0, x1, y1, or None when it is off."""
    a = np.array([at(*p) for p in pts]); x0, y0 = np.floor(a.min(0)).astype(int); x1, y1 = np.ceil(a.max(0)).astype(int) + 1; x0, y0, x1, y1 = max(0, x0), max(0, y0), min(c.W, x1), min(c.H, y1)
    return (x0, y0, x1, y1) if x1 > x0 and y1 > y0 else None


def roof(P, poly, y, tex, parapet=True, tint=(1, 1, 1)):
    """A flat top of any convex outline, dressed with a picture-wide texture, its parapet round it."""
    f = frame([(x, y, z) for x, z in poly])
    if not f: return
    x0, y0, x1, y1 = f; yy, xx = np.mgrid[y0:y1, x0:x1]; a = ((xx + .5 - c.W / 2) / 80 + c.CX) * R2; b = ((yy + .5 - c.H / 2) / 80 - c.CY + y * c.C35) / c.S35 * R2; x, z = (a + b) / 2, (b - a) / 2
    mx, mz = np.mean(poly, 0); e = np.full(x.shape, 1e9)
    for (ax, az), (bx, bz) in zip(poly, poly[1:] + poly[:1]):
        l = np.hypot(bx - ax, bz - az)
        if l > .01: s = lambda x, z: ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / l; e = np.minimum(e, s(x, z) * np.sign(s(mx, mz)))
    k = np.s_[y0:y1, x0:x1]; d = nearness(x, y, z); on = (e > 0) & (d > P.depth[k]); t = tex[k] * np.array(tint)
    if parapet: t = np.where((e < .3)[..., None], np.where((e < .05)[..., None], np.array([92, 99, 104.]), t * np.where(e < .2, .75, .3)[..., None]), t * np.clip(.55 + e, 0, 1)[..., None])
    P.rgb[k][on] = t[on]; P.glow[k][on] = 0; P.depth[k][on] = d[on]; P.y[k][on] = y


def edges(poly):
    """The sides of an outline the camera sees: side, left end, length."""
    mx, mz = np.mean(poly, 0)
    for (ax, az), (bx, bz) in zip(poly, poly[1:] + poly[:1]):
        dx, dz = bx - ax, bz - az; l = np.hypot(dx, dz)
        if l < .05: continue
        n = (dz / l, -dx / l); n = n if (mx - ax) * n[0] + (mz - az) * n[1] < 0 else (-n[0], -n[1])
        for s, (t, m, _, _) in c.SIDE.items():
            if n[0] * m[0] + n[1] * m[1] > .99: yield s, ((ax, az) if dx * t[0] + dz * t[1] > 0 else (bx, bz)), l


def prism(P, K, poly, y0, y1, colour=(47, 53, 58), lid=True):
    """A plain block: a hutch on a roof, a ramp's cheek."""
    for s, p, l in edges(poly): c.flat(s, p, 0, l, 0, y0, y1, P, c.plate(max(2, round(l * c.SIDE[s][2])), max(2, round((y1 - y0) * UP)), colour), c.SIDE[s][3])
    if lid: roof(P, poly, y1, K.sheet, tint=[v / 50 for v in colour])


# ---- the houses -------------------------------------------------------------------------------------------------------
LOOKS = [['nervures', 'blocs', 'nervures'], ['blocs', 'technique', 'blocs'], ['lignes', 'blocs', 'nervures'], [[(L, 2.4), (G, .8), (L, 2)], [(V, 1.6), (B, 1.1)], 'technique'], ['technique', 'nervures', 'nu'], [[(V, 1.4), (B, 1), (V, 1.4)], [(L, 2), (D, .8)], 'blocs'], ['blocs', 'lignes', 'nu']]
MACHINES = ['clim-grande', 'clim-basse', 'cuve-ventilateur', 'cuve-petite', 'cheminee']


def uncovered(a, b, nearer):
    """What stretch a..b of a wall keeps clear of the taller step's own stretches."""
    out = [(a, b)]
    for u, v in nearer: out = [(s, t) for x, y in out for s, t in ((x, min(y, u)), (max(x, v), y)) if t - s > .08]
    return out


def house(P, K, steps, floor, look, dice, signs=True, shop=False):
    """A building in steps, the tallest nearest the camera: its fronts from the ground up, its roofs and what stands on
    them. dice: its own."""
    order = steps[::-1]; done = {}; tall = {}
    for poly, top in order:
        poly = [tuple(p) for p in poly]; walls = list(edges(poly)); up = max(1, round((top - floor) / ST))
        for s, p, l in walls:
            t = c.SIDE[s][0]; n = c.SIDE[s][1]; a = p[0] * t[0] + p[1] * t[1]; plane = (s, round(p[0] * n[0] + p[1] * n[1], 1)); m = 1 if s != 'F' else 1
            for u, v in uncovered(a, a + l, done.get(plane, [])):
                o = (p[0] + t[0] * (u - a), p[1] + t[1] * (u - a)); parts = max(1, round((v - u) / dice.uniform(3.2, 4.6))); w = (v - u) / parts
                if v - u < .5: c.flat(s, o, 0, v - u, 0, floor, top, P, c.plate(max(2, round((v - u) * c.SIDE[s][2])), round((top - floor) * UP)), c.SIDE[s][3]); continue
                shift = 1 if s == 'E' else 0; houses(P, K, s, o, [(w, look[(i + shift) % 3], top / ST) for i in range(parts)], floor)
                if shop and s != 'E' and v - u > 2.6 and floor < .1: c.stall(P, K, int(dice.integers(51, 56)), s, o, .3, min(v - u - .6, dice.uniform(1.8, 3.2)), 0, floor + .002)  # just over 0: its light stays on the ground, never over what stands before it
                if signs and v - u > 2.5 and up >= 3 and dice.random() < .5: c.sign(P, K, int(dice.integers(0, 11)), s, o, dice.uniform(.5, v - u - 1.4), top - dice.uniform(-.1, .5) * ST, min(up - 1, dice.uniform(1.8, 2.8))); signs = False
            done.setdefault(plane, []).append((a, a + l))
        ends = {}
        for s, p, l in walls: t = c.SIDE[s][0]; ends.setdefault((round(p[0], 1), round(p[1], 1)), {})['right'] = s; ends.setdefault((round(p[0] + t[0] * l, 1), round(p[1] + t[1] * l, 1)), {})['left'] = s
        for (x, z), e in ends.items():
            if len(e) < 2 or tall.get((x, z), -9) >= top: continue
            tall[x, z] = top
            if (e['left'], e['right']) == ('S', 'E'): c.pier(P, K, x, z, floor, top)
            elif {e['left'], e['right']} != {'S', 'E'}: c.fold(P, K, (e['left'], (x, z)), (e['right'], (x, z)), floor, top)
        roof(P, poly, top, K.sheet)
        dress(P, K, poly, top, dice)


def dress(P, K, poly, y, dice):
    """What stands on a roof: a hutch or two, machines, a mast; all within its parapet."""
    xs, zs = zip(*poly); room = lambda x, z, r: all(np.sign(k(x, z)) == np.sign(k(*np.mean(poly, 0))) and abs(k(x, z)) > r for k in lines); lines = []
    for (ax, az), (bx, bz) in zip(poly, poly[1:] + poly[:1]):
        l = np.hypot(bx - ax, bz - az)
        if l > .05: lines.append(lambda x, z, a=(ax, az), d=((bx - ax) / l, (bz - az) / l): d[0] * (z - a[1]) - d[1] * (x - a[0]))
    taken = []
    for k in range(9):
        x, z, r = dice.uniform(min(xs), max(xs)), dice.uniform(min(zs), max(zs)), dice.choice([.95, .55, .55]) if k else 1.2; what = dice.random(); a, b, h = r * dice.uniform(.7, 1.2), r * dice.uniform(.7, 1.2), dice.uniform(.3, .95); name = MACHINES[dice.integers(0, len(MACHINES))]; flip = dice.random() < .5
        if not room(x, z, r * 1.25 + .3) or any(np.hypot(x - u, z - v) < r + w + .25 for u, v, w in taken): continue
        taken.append((x, z, r))
        if r > .9 or what < .35:
            o = [(x - a, z - b), (x + a, z - b), (x + a, z + b), (x - a, z + b)]
            if dice.random() < .3: o = [(x, z - r), (x + r, z), (x, z + r), (x - r, z)]
            shadow = np.zeros((2, 2, 4), np.uint8); shadow[..., 3] = 130; P.quad((x - a + .1, y + .01, z - b + .1), (2 * a + .5 * h, 0, 0), (0, 0, 2 * b + .5 * h), shadow, 1, lift=.05); prism(P, K, o, y, y + h, (44, 50, 57))
            for s, p, l in edges(o):
                if s != 'E' and l > .8: box(P, s, p, .2, l - .2, .05, y + h * .3, y + h * .62, (16, 19, 23))
        elif what < .93: c.piece(P, K, name, x, y, z, flip)
        else: c.piece(P, K, 'antennes', x, y, z)


def lots(P, K, path):
    """Every lot of the map but the approved islands and the futuristic places."""
    mine = [q.WEST, q.SOUTH, q.SOUTH_LOW]
    for lot in json.load(open(path))['lots']:
        s = lot['steps']
        if not s: continue
        pts = s[0][0]; x, z = np.mean(pts, 0); top = s[-1][1]; far = [(a, y, b) for a, b in pts for y in (lot['floor'], top + 2)]; f = np.array([at(*p) for p in far])
        if f[:, 0].max() < -60 or f[:, 0].min() > c.W + 60 or f[:, 1].max() < -60 or f[:, 1].min() > c.H + 60: continue
        if any(within(o, x, z) for o in mine) or any(within(o, x, z) for t in SITES for o in ([tuple(p) for p in t['clear']], turned(t['clear']))): continue
        seed = round((x + 200) * 10) * 7919 + round((z + 200) * 10); dice = np.random.default_rng(seed); look = LOOKS[dice.integers(0, len(LOOKS))]
        with c.apart(K, seed): isle = any(within(o, x, z) for o in ISLES); house(P, K, s, lot['floor'], look, dice, dice.random() < .3, dice.random() < .22 or isle)


# ---- cliffs, ramps' sides ----------------------------------------------------------------------------------------------
def cliff(P, K, side, p, length, top, low):
    """A plateau's edge: dark panels between leaning buttresses, a steel lip along the top, a sparse light at the foot."""
    k = c.SIDE[side][2]; n = int(np.ceil((top - low) / ST - .001)); h = round((top - low) * UP); w = round(length * k)
    a, out = c.FACES['nu' if top - low < 2 else 'technique'](K, w, n, k / 80); c.carve(P, side, p, 0, top, a[:h] * 1.1, out[:h] * .8)
    box(P, side, p, 0, length, .22, top - .16, top, (62, 69, 77)); c.flat(side, p, 0, length, .23, top - .03, top, P, c.thread(w, (112, 121, 128)))
    m = max(1, round(length / 2.6))
    if length < 1.6: return
    for i in range(m + 1):
        u = min(max(0, length * i / m - .17), length - .34)
        for d, y0, y1 in ((.5, low, low + (top - low) * .34), (.36, low + (top - low) * .34, low + (top - low) * .7), (.24, low + (top - low) * .7, top - .1)): box(P, side, p, u, u + .34, d, y0, y1, (56, 63, 71))
        if i % 3 == 1: c.flat(side, p, u + .13, u + .21, .51, low + .08, low + (top - low) * .3, P, np.full((3, 2, 3), (214, 128, 58), np.uint8), glow=.7)


def cliffs(P, K, path):
    for p, t, n, l, top, low, what in json.load(open(path))['runs']:
        if what != 'cliff' or n[0] + n[1] < .25: continue
        s = 'F' if min(n) > .1 else 'S' if n[1] > .9 else 'E'; d = c.SIDE[s][0]; o = p if t[0] * d[0] + t[1] * d[1] > 0 else (p[0] + t[0] * l, p[1] + t[1] * l)
        if frame([(o[0] + d[0] * u, y, o[1] + d[1] * u) for u in (0, l) for y in (low, top)]):
            with c.apart(K, round(p[0] * 131 + p[1] * 7 + top * 3) + 90000): cliff(P, K, s, tuple(o), l, top, low)
    for t in [t for t in json.load(open(MAP))['terrain'] if t['shape'] == 'ramp' and len(t['up']) == 2]:
        for turn in (0, 1):  # the cheeks of a slanted ramp, as blockout.py raises them
            d = (-1 if 'E' in t['up'] else 1, -1 if 'S' in t['up'] else 1); o = (t['at'][0] + .5, t['at'][1] + .5)
            if turn: d, o = (-d[0], -d[1]), (N - o[0], N - o[1])
            d = (d[0] / R2, d[1] / R2); e = (-d[1], d[0]); half = (max(1, (t['width'] * 707 + 500) // 1000) + .1) / R2; spot = lambda k, v: (o[0] + d[0] * k + e[0] * v, o[1] + d[1] * k + e[1] * v)
            for side in (-1, 1):
                for i in range(10):
                    k = -.9 + i * .62; h = float(high(*(np.array(v) for v in spot(k + .3, 0)))); poly = [spot(k, side * half), spot(k + .62, side * half), spot(k + .62, side * (half + .8)), spot(k, side * (half + .8))]
                    with c.apart(K, 77 + i): prism(P, K, poly, max(0, h - 1.3), h + .4, (58, 65, 73))


# ---- the canyon's other half -------------------------------------------------------------------------------------------
def north(P, K):
    e1, e2, f1, f2, f3, s1 = (87, 29), (83, 37), (58, 58), (72, 48), (83, 33), (68, 48); o = [-k * ST for k in range(4)]; g = c.great
    for z0, z1, side, name in ((-64, 8, 0, 0),):  # past the road, off the map's top: the front goes on
        houses(P, K, 'E', (87, 8), [(5, 'lignes', 0), (4, [(L, 2), (V, 1.8)], 0), (5, 'nervures', 0), (4.4, 'blocs', 0), (5, [(L, 2.4), (G, .7), (V, 1.5)], 0), (6, 'technique', 0), (6, 'nervures', 0)])
    c.wall(P, K, 'E', (87, 15), 0, [(7, [(L, 2.4), (G, .8), (L, 2), (B, 1.8)], 0)])
    houses(P, K, 'E', e1, [(3.2, 'lignes', 2), (1.8, 'nu', 2, o[1]), (2.6, 'nu', 0, o[2]), (3.0, 'nervures', 0), (3.4, [(V, 1.4), (B, 1.1), (V, 1)], 0)])
    houses(P, K, 'F', f3, [(3.54, 'nervures', 0), (2.12, 'lignes', 2)]); houses(P, K, 'E', e2, [(4, 'technique', 0)])
    houses(P, K, 'F', f2, [(3.4, 'lignes', 0), (4.6, 'blocs', 0, o[1]), (4.2, 'nervures', 0), (3.356, [(V, 1.4), (B, 1)], 0)])
    houses(P, K, 'F', (55, 66), [(2.4, 'nu', 0)])  # the other half's front, up to the central bridge; then its south end
    houses(P, K, 'E', (27, 151), [(5.2, 'nervures', 0), (5.8, [(L, 2), (G, .8), (V, 1.6)], 0), (6, 'blocs', 0)]); c.rails(P, 'E', (27, 151), 17, ['glass', 'field']); c.rails(P, 'E', (41, 151), 17, ['field', 'solid'])
    c.rails(P, 'F', (46.1, 74.9), 14.3, ['glass', 'solid', 'field', 'glass'])
    houses(P, K, 'S', s1, [(4, 'nervures', 0)]); houses(P, K, 'F', f1, [(3.78, 'nu', 0), (4, 'technique', 0), (3.536, 'nervures', 2), (2.826, 'blocs', 0)])
    for poly in ([(87, 29), (85.5, 30.5), (83, 28), (87, 24)], [(66, 50), (63.5, 52.5), (61, 50), (63.5, 47.5)]): roof(P, poly, 2 * ST, K.sheet)
    for (x, z), a, b, top in (((87, 29), 'F', 'E', 2 * ST), ((83, 33), 'E', 'F', 0), ((83, 37), 'F', 'E', 0), ((72, 48), 'S', 'F', 0), ((68, 48), 'F', 'S', 0)): c.fold(P, K, (a, (x, z)), (b, (x, z)), c.DEEP, top)
    with c.apart(K, 64): c.flank(P, K, 87, 24, 1.2, c.DEEP, o[1], 'nervures')
    for u in (4.0, 7.4):  # the piers under the hanging stretch
        box(P, 'F', f2, u - .3, u + .3, .02, c.DEEP, o[1], (40, 45, 52), -.6); a = c.quoins(K, 35, o[1] - c.DEEP); c.flat('F', f2, u - .22, u + .22, .04, c.DEEP, o[1], P, (a * 1.1).clip(0, 255).astype(np.uint8))
        for y in c.storeys(o[1], c.DEEP)[::2]: box(P, 'F', f2, u - .38, u + .38, .16, y - .3, y, (56, 62, 69), -.6)
    g(P, 'couronne', 'F', f2, 10.1, -6.9 * ST, -.25 * ST, .8, .56); g(P, 'ventilateur', 'E', e1, 11.5, -3.6 * ST, -1.1 * ST, .7)
    for i, s, p, u, y, n in ((3, 'F', f2, .7, -.4, 2.8), (9, 'E', e1, 1.4, 1.7, 2.8), (6, 'E', (87, 8), 6.4, -.4, 2.6)): c.sign(P, K, i, s, p, u, y * ST, n)
    c.bridge(P, K, 13.6, -.05, 2.8, 87, 101, top=False); c.bridge(P, K, 20, -1.25 * ST, 2.6, 87, 101)
    with c.apart(K, 65): c.landing(P, K, 87, 20, -1.25 * ST, 2.6); c.steps(P, 101, 20, -1.25 * ST, 1.7)
    A, F, M = 'glass', 'field', 'solid'; r = lambda *a: c.rails(P, *a)
    r('E', (87, 24), 9, [A, M, F]); r('E', e2, 4, [M]); r('F', f3, 3.5, [A]); r('F', f2, 15.556, [A, F, A, M]); r('S', s1, 4, [A]); r('F', f1, 7.7, [F, A]); r('F', (66, 50), 2.8, [M])
    r('E', (101, 34), 19, [A, F, A, M, A]); r('F', (68, 67), 46.6, [A, A, F, M, A, F]); r('S', (87, 15), 14, [M, F, M]); r('S', (87, 8), 14, [M, F, M]); r('E', (87, 8), 6, [A, M]); r('E', (101, 8), 6, [F, A])


def seen(south):
    """Whether this half of the void, or what stands on its edge, is in the picture."""
    x, z = (v.ravel() for v in np.meshgrid(np.arange(20, 108) + .5, np.arange(-30, 158) + .5)); on = within(VOID, x, z) & ((x + z > 128) == south); a, b = at(x[on], 0, z[on])
    return bool(((a > -400) & (a < c.W + 400) & (b > -400) & (b < c.H + 400)).any())


# ---- the futuristic buildings -------------------------------------------------------------------------------------------
def future(P, K, folder):
    """Each laid in at its own depth, from its picture and the height of what every pixel of it shows."""
    for t in SITES:
        f = f"{folder}/{t['name']}"; a = np.asarray(Image.open(f'{f}.png')).astype(np.float32); g = np.asarray(Image.open(f'{f}-feu.png').convert('RGB')).astype(np.float32); hi = np.load(f'{f}-haut.npy').astype(np.float32); at_ = json.load(open(f'{f}.json'))['at']; h, w = hi.shape; ox, oz = t['at']
        for x, z, court in ((ox, oz, [tuple(p) for p in t['clear']]), (N - ox, N - oz, turned(t['clear']))):
            with c.apart(K, round(x * 9 + z) + 4000): prism(P, K, court, t['floor'] - .4, t['floor'] + .03, (52, 58, 64), False); roof(P, court, t['floor'] + .03, K.paving, False, (.72, .78, .86))
            sx, sy = at_[0] + ((x - z) - (ox - oz)) / R2, at_[1] - ((x + z) - (ox + oz)) / R2 * c.S35; x0, y0 = round((sx - c.CX) * 80 + c.W / 2 - w / 2), round((c.CY - sy) * 80 + c.H / 2 - h / 2); u0, v0, u1, v1 = max(0, -x0), max(0, -y0), min(w, c.W - x0), min(h, c.H - y0)
            if u1 <= u0 or v1 <= v0: continue
            k, m = np.s_[y0 + v0:y0 + v1, x0 + u0:x0 + u1], np.s_[v0:v1, u0:u1]; yy, xx = np.mgrid[k]; hy = hi[m]; r = ((xx + .5 - c.W / 2) / 80 + c.CX) * R2; b = ((yy + .5 - c.H / 2) / 80 - c.CY + hy * c.C35) / c.S35 * R2; d = b * c.C35 / R2 + hy * c.S35
            al = a[m][..., 3:] / 255 * (d > P.depth[k] - .1)[..., None]; fire = g[m]; P.rgb[k] = P.rgb[k] * (1 - al) + a[m][..., :3] * np.array([.98, 1.02, 1.08]) * al; P.glow[k] = P.glow[k] * (1 - al) + fire * 1.0 * al; on = al[..., 0] > .5; P.depth[k][on] = d[on]; P.y[k][on] = hy[on] + .003


def city(P, K, path, folder):
    K.awake = .16; raised(P)
    if seen(True): c.canyon(P, K); K.awake = .16; q.beside(P, K)
    elif seen(False): c.lower_city(P, K); P.kept[P.hole] = P.depth[P.hole]
    K.awake = .16; a, b = c.grain(14, 1), c.grain(5, 2); rust = np.clip((a - a.mean()) / a.std() * .5 + (b - b.mean()) / b.std() * .3 - .1, 0, 1)[..., None]
    K.sheet = K.paving * np.array([.92, 1.0, 1.06]) * (1 - rust * .75) + np.array([66, 38, 22]) * (.7 + b[..., None] * .6) * rust * .75
    if seen(False) or seen(True):
        with c.apart(K, 66): north(P, K)
    cliffs(P, K, path); lots(P, K, path); future(P, K, folder)


def hollow():
    """Where the void shows at the streets' level: the canyon but for the three bridges."""
    x, z = c.mapped(0); return within(VOID, x, z) & ~((z > 113) & (z < 120)) & ~((z > 8) & (z < 15)) & (np.abs(x - z) > 8.48)


def main(out, sx, sy, path, folder, mosaic, frontal, drawn, elements):
    c.CX, c.CY = float(sx), float(sy); c.ART = f'{drawn}/../mistral-artefacts'; K = c.Kit(mosaic, frontal, drawn, elements); P = c.Picture(); c.lay_ground(P, K, hollow()); K.paving = c.ground(K, c.SLABS[::-1], 5, 6, True) * 1.55
    city(P, K, path, folder); c.hang_lamps(P); Image.fromarray(c.finish(P).clip(0, 255).astype(np.uint8)).save(out)


STEP = 2560, 1536  # what a piece brings; the rest of its picture is its margin, for the lights' halos


def whole(folder, *rest):
    os.makedirs(folder, exist_ok=True); w, h = STEP[0] / 80, STEP[1] / 80; cells = []; Image.MAX_IMAGE_PIXELS = None
    for j in range(6):
        for i in range(-3, 4):  # the map's diamond, a few tiles more, what stands on it a dozen tiles high
            x, y = i * w, 4 - h / 2 - j * h; near = np.array([(a, b) for a in np.linspace(x - w / 2, x + w / 2, 30) for b in np.linspace(y - h / 2 - 9, y + h / 2, 30)]); s = -near[:, 1] / c.S35 * R2 / 2; d = near[:, 0] * R2 / 2
            if ((np.abs(s + d - 64) < 67) & (np.abs(s - d - 64) < 67)).any(): cells.append((i, j, x, y))
    for i, j, x, y in cells:
        f = f'{folder}/{i}_{j}.png'
        if os.path.exists(f): continue
        c.rng, c.lamp = np.random.default_rng(7), np.random.default_rng(23); main(f + '.tmp.png', x, y, *rest); a = Image.open(f + '.tmp.png'); m, n = (c.W - STEP[0]) // 2, (c.H - STEP[1]) // 2; a.crop((m, n, c.W - m, c.H - n)).save(f); os.replace(f + '.tmp.png', f'{folder}/dernier-entier.png'); print(f, flush=True)
    i0, i1, j1 = min(q[0] for q in cells), max(q[0] for q in cells), max(q[1] for q in cells); big = Image.new('RGB', ((i1 - i0 + 1) * STEP[0], (j1 + 1) * STEP[1]), (2, 2, 4))
    for i, j, _, _ in cells: big.paste(Image.open(f'{folder}/{i}_{j}.png'), ((i - i0) * STEP[0], j * STEP[1]))
    big.save(f'{folder}/ville.png'); print('centre', (i0 + i1) / 2 * w, 4 - (j1 + 1) * h / 2, big.size)


if __name__ == '__main__': whole(*sys.argv[2:]) if sys.argv[1] == 'whole' else main(*sys.argv[1:])
