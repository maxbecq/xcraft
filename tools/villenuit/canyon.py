"""The newer city's canyon painted with the live city's own pieces: a picture seen from the game's fixed camera, for
tiles.py. Every wall is a plane in the map, dressed bay by bay, storey by storey, at the live city's scale:
STOREY pixels a storey at 80 pixels per tile, whatever its depth. The great pieces' pictures stand beside the drawn
pieces, in mistral-artefacts/.

  python3 canyon.py <out.png> <mosaic.png> <frontal paintings dir> <drawn pieces dir> <elements dir>
Needs numpy, scipy; kit.py says how walls are straightened.
"""
import json, os, sys
from contextlib import contextmanager
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter, grey_dilation, grey_opening, label, map_coordinates, spline_filter
import kit

HERE = os.path.dirname(os.path.abspath(__file__))
W, H, CX, CY = 3072, 2048, -50.5, -54.5      # the picture's size and centre in painting space
C35, S35, R2 = np.cos(np.radians(35)), np.sin(np.radians(35)), np.sqrt(2)
STOREY = 94                                  # pixels: 1.434 tiles
UP = 80 * C35                                # pixels per tile of height
ST = STOREY / UP


NX, NS = 41, 140  # the near front stands along x = NX, then x + z = NS
DEEP = -16 * ST   # the lower city's ground. A storey is as high down there as up here: mist and light tell the depth.
# Fourteen tiles wide, the void shows 9.7 storeys of the front along x, 6.6 of the one along x + z, never its floor at their
# foot: the floor is seen under the stretches of the city that stand over the void (the houses' fourth number).
# a face's name: which way it runs, left to right on screen; its normal; pixels per tile along it; its light
SIDE = {'S': ((1, 0), (0, 1), 80 / R2, 1.15), 'E': ((0, -1), (1, 0), 80 / R2, .95), 'F': ((1 / R2, -1 / R2), (1 / R2, 1 / R2), 80, 1.0)}
rng = np.random.default_rng(7)
lamp = np.random.default_rng(23)  # who is awake; apart from rng, so that changing the lights leaves the fronts as they are


@contextmanager
def apart(K, seed):
    """What is drawn inside takes its chances elsewhere: a part added leaves all the others as they were, and the same
    part comes out the same in every picture that shows it."""
    global rng, lamp
    was, used = (rng, lamp), K.used; K.used = {}; rng, lamp = np.random.default_rng(seed), np.random.default_rng(seed + 1)
    try: yield
    finally: (rng, lamp), K.used = was, used


def at(x, y, z):
    return ((x - z) / R2 - CX) * 80 + W / 2, (CY - (y * C35 - (x + z) / R2 * S35)) * 80 + H / 2


def nearness(x, y, z):
    return (x + z) * C35 / R2 + y * S35


HOME = (-50.5, -54.5)  # the picture every chance pattern below was first drawn in: another one, elsewhere, goes on with the same


def away():
    """How many pixels right of and below that picture this one stands."""
    return round((CX - HOME[0]) * 80), round((HOME[1] - CY) * 80)


def clouds(seed, rows, cols):
    """A smooth pattern over the whole city, rows x cols knots to a picture."""
    a = np.random.default_rng(seed + 900).random((rows * 17, cols * 17)); a[rows * 8:rows * 9, cols * 8:cols * 9] = np.random.default_rng(seed).random((rows, cols)); x, y = away()
    v, u = (np.arange(H) + y) * (rows - 1) / (2048 - 1) + rows * 8, (np.arange(W) + x) * (cols - 1) / (3072 - 1) + cols * 8; a = spline_filter(a, 3)
    v0, u0 = int(v[0]) - 4, int(u[0]) - 4; a = a[v0:int(v[-1]) + 6, u0:int(u[-1]) + 6]
    a = map_coordinates(a, np.meshgrid(v - v0, np.arange(a.shape[1]), indexing='ij'), order=3, prefilter=False)
    return map_coordinates(a, np.meshgrid(np.arange(H), u - u0, indexing='ij'), order=3, prefilter=False)


def grain(seed, sigma):
    """A fine pattern over the whole city; it comes back every 3072 x 2048 pixels, without a seam."""
    a = gaussian_filter(np.random.default_rng(seed).random((2048, 3072)), sigma, mode='wrap'); x, y = away()
    return a[np.ix_((np.arange(H) + y) % 2048, (np.arange(W) + x) % 3072)]


class Picture:
    def __init__(self):
        self.rgb = np.zeros((H, W, 3), np.float32); self.glow = np.zeros((H, W, 3), np.float32)
        self.depth = np.full((H, W), -1e9, np.float32); self.y = np.zeros((H, W), np.float32); self.lamps = []; self.lost = 0
        self.walk = np.full((H, W), np.nan, np.float32)  # the depth of the ground units walk on, whatever its height
        self.kept = np.full((H, W), np.nan, np.float32)  # the depth of what finish() leaves in its full colours, as long as nothing nearer hides it

    def quad(self, o, u, v, tex, light=1.0, glow=0.0, lift=0.0):
        """A textured parallelogram: corner o, edges u (the texture's width) and v (its height), in tiles. Where an
        RGBA texture lets see through, it neither hides nor writes depth."""
        o, u, v = (np.array(q, float) for q in (o, u, v))
        a = np.array(at(*o)); du = np.array(at(*(o + u))) - a; dv = np.array(at(*(o + v))) - a
        c = np.array([a, a + du, a + dv, a + du + dv])
        x0, y0 = np.floor(c.min(0)).astype(int).clip(0); x1, y1 = np.minimum(np.ceil(c.max(0)).astype(int) + 1, (W, H))
        det = du[0] * dv[1] - du[1] * dv[0]
        if x1 <= x0 or y1 <= y0 or abs(det) < 1e-6: return
        yy, xx = np.mgrid[y0:y1, x0:x1]; px, py = xx + .5 - a[0], yy + .5 - a[1]
        s = (px * dv[1] - py * dv[0]) / det; t = (py * du[0] - px * du[1]) / det
        view = np.array([C35 / R2, S35, C35 / R2]); d = o @ view + s * (u @ view) + t * (v @ view) + lift
        box_ = np.s_[y0:y1, x0:x1]; on = (s >= 0) & (s < 1) & (t >= 0) & (t < 1) & (d > self.depth[box_])
        if not on.any(): return
        th, tw = tex.shape[:2]; p = tex[(t[on] * th).astype(int), (s[on] * tw).astype(int)].astype(np.float32)
        al = p[:, 3:4] / 255 if p.shape[1] == 4 else np.ones((len(p), 1), np.float32)
        for buf, new in ((self.rgb, p[:, :3] * light), (self.glow, p[:, :3] * glow if glow else lit(p[:, :3]))):
            b = buf[box_]; b[on] = b[on] * (1 - al) + new * al
        k = np.zeros_like(on); k[on] = al[:, 0] > .6
        self.depth[box_][k] = d[k]; self.y[box_][k] = (o[1] + s * u[1] + t * v[1])[k]


def lit(p):
    """What a painted pixel gives off: lit windows and neon, not pale metal."""
    m = p.max(-1, keepdims=True); sat = m - p.min(-1, keepdims=True)
    return p * np.clip((m - 135) / 70, 0, 1) * np.clip((sat - 45) / 50, 0, 1)


# ---- the pieces a front is made of -------------------------------------------------------------------------------
# From the live city: side, x0, x1, xc, y0, y1, storeys (kit.py's coordinates).
LIVE = [('S', 9052, 9385, 9400, 3410, 3780, 4), ('S', 9052, 9385, 9400, 3834, 4210, 4), ('S', 7562, 7930, 7940, 4670, 5338, 7),
        ('S', 16835, 17198, 16900, 4882, 5460, 6), ('S', 16484, 16800, 16900, 5175, 5460, 3), ('S', 12487, 12848, 12860, 2825, 3105, 3),
        ('S', 17512, 17890, 17600, 5715, 6003, 3), ('S', 17916, 18185, 17600, 5715, 5905, 2), ('E', 6358, 6722, 6350, 5980, 6270, 3),
        ('E', 6748, 7100, 6740, 5475, 6045, 6), ('E', 9402, 9715, 9400, 3838, 4120, 3), ('E', 5968, 6335, 5940, 6220, 6602, 4)]
# From the frontal paintings (f..) and the drawn pieces: file, x0, x1, y0, y1, storeys, kind.
FRONT = [('f71', 275, 640, 352, 520, 1, 'win'), ('f71', 640, 790, 352, 520, 1, 'win'), ('f71', 385, 600, 548, 716, 1, 'blind'),
         ('f71', 600, 865, 548, 716, 1, 'win'), ('f71', 160, 372, 410, 716, 2, 'duct'),
         ('f72', 200, 385, 428, 592, 1, 'win'), ('f72', 385, 665, 428, 592, 1, 'win'), ('f72', 665, 812, 428, 592, 1, 'win'),
         ('f72', 380, 665, 592, 735, 1, 'blind'), ('f72', 665, 850, 592, 735, 1, 'win'),
         ('f73', 240, 400, 315, 448, 1, 'win'), ('f73', 400, 625, 315, 448, 1, 'win'), ('f73', 640, 830, 315, 448, 1, 'win'),
         ('f73', 235, 400, 450, 588, 1, 'win'), ('f73', 400, 625, 450, 588, 1, 'blind'), ('f73', 625, 830, 450, 588, 1, 'win'),
         ('f73', 185, 385, 590, 735, 1, 'win'), ('f73', 385, 625, 590, 735, 1, 'blind'), ('f73', 625, 830, 590, 735, 1, 'blind'),
         ('f74', 240, 405, 400, 660, 2, 'win'), ('f74', 420, 625, 400, 660, 2, 'win'), ('f74', 625, 800, 400, 660, 2, 'win'),
         ('f74', 185, 405, 665, 812, 1, 'win'), ('f74', 405, 640, 665, 812, 1, 'win'), ('f74', 640, 860, 665, 812, 1, 'win'),
         ('mur-travees-b', 146, 292, 64, 312, 2, 'blind'), ('mur-travees-b', 292, 586, 64, 312, 2, 'blind'), ('mur-travees-b', 586, 880, 64, 312, 2, 'blind'),
         ('mur-travees-b', 0, 292, 326, 520, 1, 'blind'), ('mur-travees-b', 730, 1024, 326, 520, 1, 'blind'),
         ('mur-travees-a', 20, 312, 210, 367, 1, 'win'), ('mur-travees-a', 620, 765, 210, 523, 2, 'duct'), ('mur-travees-a', 765, 985, 210, 367, 1, 'win'),
         ('gaines', 64, 258, 0, 700, 4, 'shaft'), ('gaines', 258, 360, 0, 700, 4, 'shaft'), ('gaines', 360, 455, 0, 700, 4, 'shaft'),
         ('gaines', 455, 660, 0, 700, 4, 'shaft'), ('gaines', 655, 745, 0, 700, 4, 'shaft'), ('gaines', 752, 968, 0, 700, 4, 'shaft')]
# Vertical signs, never mirrored: file, x0, x1, y0, y1.
SIGNS = [('f71', 42, 150, 334, 682), ('f71', 878, 968, 334, 668), ('f72', 40, 134, 342, 680), ('f72', 886, 976, 336, 664),
         ('f73', 58, 156, 312, 722), ('f73', 874, 942, 318, 684), ('f74', 66, 166, 356, 780), ('f74', 838, 942, 326, 672),
         ('t61', 764, 822, 260, 790), ('t61', 224, 278, 253, 808), ('t62', 733, 792, 302, 692)]


def scaled(a, w, h):
    return np.asarray(Image.fromarray(a).resize((max(1, round(w)), max(1, round(h))), Image.LANCZOS))


def dry(a):
    """The frontal paintings' rain streaks thinned out."""
    d = np.stack([grey_opening(a[..., c], (1, 4)) for c in range(3)], 2)
    return np.where(np.abs(a.astype(int) - d).max(2, keepdims=True) < 45, d, a)


def amber(a, drawn):
    """Lit windows brought to the live city's deep amber."""
    a = a.astype(np.float32); m = np.clip((a[..., 0:1] - a[..., 2:3] - 60) / 60, 0, 1) * np.clip((a.max(2, keepdims=True) - 110) / 60, 0, 1)
    return (a * (1 - m) + a * np.array([.80, .62, .55] if drawn else [.86, .74, .62]) * m).clip(0, 255).astype(np.uint8)


class Kit:
    def __init__(self, mosaic, frontal, drawn, elements):
        load = lambda f: np.asarray(Image.open(f).convert('RGB'))
        self.C = load(mosaic); self.frontal = frontal; self.used = {}; self.elements = elements
        self.src = {f'f{i}': load(f'{frontal}/facades2/facade-{i}.png') for i in (71, 72, 73, 74)}
        self.src |= {f't{i}': load(f'{frontal}/devantures/tour-{i}.png') for i in (61, 62)}
        self.src |= {f: load(f'{drawn}/{f}.png') for f in ('mur-travees-a', 'mur-travees-b', 'gaines', 'sous-passerelle', 'angle')}
        self.live = [(s, kit.wall(self.C, s, x0, x1, xc, y0, y1), n) for s, x0, x1, xc, y0, y1, n in LIVE]
        self.ref = np.concatenate([a.reshape(-1, 3) for _, a, _ in self.live]); self.front = []
        for f, x0, x1, y0, y1, n, kind in FRONT:
            a = self.src[f][y0:y1, x0:x1]
            self.front.append((kind, amber(kit.tone(dry(a) if f[0] == 'f' else a, self.ref), f[0] != 'f'), n))

    def pick(self, what, choice):
        """The least used of the pieces that fit, by chance among equals: the same one never comes back at once."""
        i = min(choice, key=lambda i: (self.used.get((what, i), 0), rng.random())); self.used[what, i] = self.used.get((what, i), 0) + 1
        return i


def column(K, side, w, n, kind):
    """One bay, w pixels wide, n storeys high, pieces of one kind stacked."""
    rows, left = [], n
    natural = lambda i: K.front[i][1].shape[1] * (K.front[i][2] * STOREY / K.front[i][1].shape[0]) * SIDE[side][2] / UP
    while left > 0:
        if kind == 'live':
            s, a, m = K.live[K.pick('live', [i for i, q in enumerate(K.live) if q[1].shape[1] >= w])]
            if s != side: a = a[:, ::-1]
            x = rng.integers(0, a.shape[1] - w + 1); a = a[:, x:x + w]
        else:
            same = [i for i, q in enumerate(K.front) if q[0] == kind]
            i = K.pick('front', [i for i in same if .72 < natural(i) / w < 1.9] or same); _, a, m = K.front[i]
            part = w / natural(i) if natural(i) > w * 1.3 else 1  # too wide for the bay: a part of it, not squeezed
            x = round((1 - part) * a.shape[1] * rng.random()); a = a[:, x:x + round(a.shape[1] * part)]
            if rng.random() < .5: a = a[:, ::-1]
        rows.append(scaled(a, w, m * STOREY)[:min(m, left) * STOREY]); left -= m
    return night(np.concatenate(rows), K.awake)


def night(a, awake):
    """A picture of the live city with most of its lights put out: whole windows, not pixels."""
    f = a.astype(np.float32); top = f.max(2); on = grey_dilation((top > 100) & (top - f.min(2) > 38), (5, 5)); ids, n = label(on)
    out = on & (lamp.random(n + 1) > awake)[ids]; soft = gaussian_filter(out.astype(np.float32), 1)[..., None]
    dark = (top * .24)[..., None] * np.array([.8, .95, 1.15]) + 5
    return (f * (1 - soft) + np.minimum(dark, 52) * soft).clip(0, 255).astype(np.uint8)


def ledge(w):
    """A string course over the joint of two pieces: a lit top edge, a body, the shadow under it."""
    prof = np.array([[70, 78, 84], [96, 104, 108], [74, 80, 84], [58, 60, 62], [46, 47, 50], [36, 36, 39], [16, 16, 18]], np.float32) * .85
    n = gaussian_filter(rng.normal(0, 1, (len(prof), w)), (0, 6)); n = n / (n.std() + 1e-6) * .16
    rust = np.clip(gaussian_filter(rng.normal(0, 1, w), 14) * 30, 0, 1)[None, :, None]
    a = prof[:, None] * (1 + n[..., None]); return (a * (1 - rust * .5) + a * np.array([1.35, .8, .55]) * rust * .5).clip(0, 255).astype(np.uint8)


def front(K, side, w, n, bays):
    """An old house's front and its relief: `bays` = [(kind, share)], one piece of wall per bay, a ledge at every storey,
    pilasters between."""
    xs = np.round(np.cumsum([0] + [b[1] for b in bays]) / sum(b[1] for b in bays) * w).astype(int)
    out = np.zeros((n * STOREY, w, 3), np.uint8); lift = np.zeros(out.shape[:2])
    for (kind, _), a, b in zip(bays, xs, xs[1:]):
        lift[:, a:b] = rng.choice([.05, .24, .34])
        e = np.minimum(np.arange(b - a), np.arange(b - a)[::-1])  # each bay sits back a little between its pilasters
        out[:, a:b] = column(K, side, b - a, n, kind) * np.clip(.5 + e / 14, 0, 1)[None, :, None]
        if kind not in ('shaft', 'duct'):
            for s in range(1, n): l = ledge(b - a); y = s * STOREY - 3; out[y:y + len(l), a:b] = l; lift[y:y + len(l), a:b] += .1
    for x in xs: m = np.s_[:, max(0, x - 5):x + 5]; out[m] = plate(*lift[m].shape[::-1], (50, 56, 63)); lift[m] = .46
    return out, lift


def plate(w, h, base=(47, 53, 58), run=7):
    """Plain weathered metal, for the small parts in relief."""
    n = gaussian_filter(rng.normal(0, 1, (h + 40, w + 40)), (run, 1.5 if run > 2 else 9))[20:-20, 20:-20]; n = (n - n.mean()) / (n.std() + 1e-6)
    rust = np.clip(gaussian_filter(rng.normal(0, 1, (h, w)), (9, 5)) * 9 - .35, 0, 1)[..., None]
    a = np.array(base, np.float32) * (1 + n[..., None] * (.16 if run > 2 else .1) + rng.normal(0, .035, (h, w, 1)))
    return (a * (1 - rust * .7) + np.array([72, 42, 24]) * rust * .7).clip(0, 255).astype(np.uint8)


def shade(w, h, top, bottom):
    a = np.zeros((h, w, 4), np.uint8); a[..., 3] = np.linspace(top, bottom, h)[:, None].clip(0, 150); return a


def storeys(y1, y0):
    """The heights where a storey ends, from y1 down to y0."""
    return [y for y in np.arange(y1, y0 - .01, -ST) if y > y0 + .01]


def on_wall(side, p, u, e, y):
    t, n, _, _ = SIDE[side]; return (p[0] + t[0] * u + n[0] * e, y, p[1] + t[1] * u + n[1] * e)


def flat(side, p, u0, u1, e, y0, y1, P, tex, light=1.0, **k):
    """A picture hung on a wall, e tiles in front of it."""
    t = SIDE[side][0]; P.quad(on_wall(side, p, u0, e, y1), (t[0] * (u1 - u0), 0, t[1] * (u1 - u0)), (0, y0 - y1, 0), tex, light, **k)


def box(P, side, p, u0, u1, d, y0, y1, base=(47, 53, 58), d0=0.0):
    """A part standing out of a wall, from d0 to d: its face, its top and the end the camera sees."""
    t, n, k, light = SIDE[side]; w, h = max(1, round((u1 - u0) * k)), max(1, round((y1 - y0) * UP)); out = (n[0] * (d - d0), 0, n[1] * (d - d0))
    flat(side, p, u0, u1, d, y0, y1, P, plate(w, h, base), light)
    P.quad(on_wall(side, p, u0, d0, y1), (t[0] * (u1 - u0), 0, t[1] * (u1 - u0)), out, plate(w, max(1, round((d - d0) * 60)), base, 1.5), 1.12)
    if side != 'F':  # the end that looks to the other axis
        P.quad(on_wall(side, p, u1 if side == 'S' else u0, d0, y1), out, (0, y0 - y1, 0), plate(max(1, round((d - d0) * 57)), h, base), SIDE['E' if side == 'S' else 'S'][3] * .9)


def thread(w, c):
    """The thin light that runs along a wet edge, stronger here, weaker there."""
    n = gaussian_filter(rng.normal(0, 1, max(2, w)), 25); n = np.clip(.8 + n / (n.std() + 1e-6) * .25, .35, 1.2)
    return np.repeat((np.array(c)[None] * n[:, None]).clip(0, 255).astype(np.uint8)[None], 2, 0)


def cornice(P, side, p, u0, u1, y, big=1.0):
    """A cornice in three steps, its brackets, the shadow it throws on the wall."""
    for v, d, h, c in ((0, .30, .10, (33, 37, 42)), (.10, .22, .09, (25, 28, 33)), (.19, .13, .16, (30, 33, 38))): box(P, side, p, u0, u1, d * big, y - (v + h) * big, y - v * big, c)
    for v, c in ((0, (104, 112, 118)), (.10, (50, 55, 61))): flat(side, p, u0, u1, .31 * big if not v else .225 * big, y - v * big - .03, y - v * big, P, thread(round((u1 - u0) * SIDE[side][2]), c))
    flat(side, p, u0, u1, .14, y - 1.2 * big, y - .35 * big, P, shade(8, 40, 190, 0))
    u = u0 + .1
    while u < u1 - .1: box(P, side, p, u, u + .09, .19 * big, y - .42 * big, y - .3 * big, (30, 33, 37)); u += .36


def quoins(K, w, tall):
    """The steel a corner or a pier is made of: ribs from top to bottom, a joint at every half storey."""
    h = round(tall * UP); a = np.array([50, 56, 63]) * (.62 + .5 * np.abs(np.sin(np.arange(w) / w * np.pi * 3)))[None, :, None] * (1 + gaussian_filter(rng.normal(0, 1, (h, w)), (12, 1))[..., None] * .5)
    y = np.arange(h) % (STOREY // 2); a[y < 2] *= .4; a[y == 2] *= 1.6; return a.astype(np.float32)


def pier(P, K, x, z, y0, y1, w=.62):
    """The square corner of two walls: a canted pier of quoins standing before both, so neither wall's windows meet the
    edge; lit on one half, dark on the other, and a moulded ring at every storey that carries both walls' ledges round."""
    pw = round(w * 80); a = quoins(K, pw, y1 - y0); a *= np.linspace(1.7, .75, pw)[None, :, None]; a[:, :2] *= .5; a[:, -2:] *= .4
    e = w / R2; g = .13  # half its width along each axis; how far it stands out
    P.quad((x + g - e, y1, z + g), (e, 0, -e), (0, y0 - y1, 0), a.clip(0, 255).astype(np.uint8), 1.0)
    for s, p in (('S', (x + g - e - .22, z)), ('E', (x, z + g - e))): box(P, s, p, 0, .22, g, y0, y1, (60, 65, 70) if s == 'S' else (36, 40, 45))
    for y in storeys(y1, y0)[1:]: ring(P, (x + .2 - e, y, z + .2), (e, 0, -e), pw)
    ring(P, (x + .32 - e, y1 + .04, z + .32), (e, 0, -e), pw, 2)


def ring(P, o, u, w, big=1):
    for v, h, c in ((0, .03, (100, 107, 112)), (.03, .16, (36, 40, 45))): P.quad((o[0], o[1] + .05 - v * big, o[2]), u, (0, -h * big, 0), plate(w, max(1, round(h * big * UP)), c, 1.5), 1.0, lift=.1)


def fold(P, K, left, right, y0, y1):
    """A corner of 135 degrees (or a hollow one): a pilaster folded over it, one half on each wall in that wall's own
    light, ringed at every storey. left, right: (side, p) with p the corner itself."""
    for (s, p), u0, u1 in ((left, -.34, .05), (right, -.05, .34)):
        box(P, s, p, u0, u1, .15, y0, y1, (62, 67, 71)); t, n, k, _ = SIDE[s]; a = quoins(K, 56, y1 - y0) * 1.25; a = a[:, :28] if u0 < -.1 else a[:, 28:]
        flat(s, p, u0, u1, .16, y0, y1, P, scaled(a.clip(0, 255).astype(np.uint8), (u1 - u0) * k, len(a)), SIDE[s][3])
        for y in storeys(y1, y0): ring(P, on_wall(s, p, u0, .19, y), (t[0] * (u1 - u0), 0, t[1] * (u1 - u0)), round((u1 - u0) * k), 1.6 if y == y1 else 1)


# ---- the ground --------------------------------------------------------------------------------------------------
SLABS = [(9000, 8010), (9880, 7760), (17000, 6560), (17120, 6820)]  # live ground clean of ghosts, pixels of the mosaic
ROAD = [(9790, 4150), (16880, 5860)]


def ground(K, wins, nx, ny, joints):
    """Live ground for the whole picture: copies of a few clean windows, each repeated by whole tiles and moved by whole
    tiles, so the slabs' joints fall on the map's own; each fades out before its edge, so no edge is ever seen."""
    tx, ty = 80 * R2, 80 * R2 * S35; pw, ph = nx * tx, ny * ty; yy, xx = np.mgrid[:H, :W]
    gx, gy = xx + (CX + 153.6) * 80 - W / 2, yy + (38.4 - CY) * 80 - H / 2
    tot = np.zeros((H, W, 3), np.float32); ws = np.zeros((H, W, 1), np.float32)
    for i, (wx, wy) in enumerate(wins * 2):
        ox, oy = (i * .37 % 1) * pw, (i * .61 % 1) * ph
        # the window stands at (wx, wy); seen at a place congruent to it by whole tiles
        if joints: ox, oy = round(ox / tx) * tx + (i % 2) * tx / 2, round(oy / ty) * ty + (i % 2) * ty / 2
        fx, fy = (gx - ox - wx) % pw, (gy - oy - wy) % ph
        e = 2 * np.minimum(np.minimum(fx, pw - fx) / pw, np.minimum(fy, ph - fy) / ph)
        m = clouds(50 + i, 9, 12)
        w = (np.clip(e * 2.2, 0, 1) ** 2 * np.exp(9 * m * np.clip(e * 2.2, 0, 1)))[..., None].astype(np.float32)
        a = K.C[wy:wy + int(ph) + 2, wx:wx + int(pw) + 2].astype(np.float32)
        tot += a[fy.round().astype(int), fx.round().astype(int)] * w; ws += w
    return tot / (ws + 1e-6)


def mapped(y):
    """Where on the map each pixel falls, on the level y."""
    yy, xx = np.mgrid[:H, :W]; a = ((xx + .5 - W / 2) / 80 + CX) * R2; b = ((yy + .5 - H / 2) / 80 - CY + y * C35) / S35 * R2
    return (a + b) / 2, (b - a) / 2


def lay_ground(P, K, hole=None):
    x, z = mapped(0)
    # the two fronts' plan, straight where the map's tiles make a stair
    P.hole = (x > 27) & (x + z > 121) & ((x < NX) | (x + z < NS)) & ((z < 113) | (z > 120))
    P.hole &= ~((x + z > 136) & (x > 45) & (z > 80))  # narrower behind the belvedere's minerals
    if hole is not None: P.hole = hole
    slabs, road = ground(K, SLABS, 5, 6, True) * 1.25, ground(K, ROAD, 2, 3, False) * 1.15
    P.slabs = slabs.copy()
    d, along = np.full((H, W), 99.), np.zeros((H, W))
    for s in json.load(open(os.environ.get('VILLENUIT_MAP', f'{HERE}/viaduc.json')))['streets']:
        for turn in (0, 1):
            pts = [(128 - a, 128 - b) if turn else (a, b) for a, b in s['points']]
            for (ax, az), (bx, bz) in zip(pts, pts[1:]):
                l = np.hypot(bx - ax, bz - az); tx, tz = (bx - ax) / l, (bz - az) / l; half = s['width'] * .375
                u = (x - ax) * tx + (z - az) * tz; q = np.abs((z - az) * tx - (x - ax) * tz) + 99 * ((u < 0) | (u > l))
                d = np.minimum(d, np.minimum(q, np.minimum(np.hypot(x - ax, z - az), np.hypot(x - bx, z - bz))) - half); along[(q < .055) & (u % 2 < 1)] = 1
    g = np.where((d < 0)[..., None], road, slabs); kerb = np.abs(d) < .13; g[kerb] = slabs[kerb] * 1.5; g[(d > -.3) & (d < -.13)] *= .6
    worn = grain(3, 2); mk = (along > 0) & (d < -1)
    k = np.clip((worn[mk] - .44) * 9, .15, .8)[:, None]; g[mk] = g[mk] * (1 - k) + np.array([150, 108, 40]) * k
    rim = grey_dilation(P.hole.astype(np.uint8), size=(13, 13)) > P.hole; g[rim] = slabs[rim] * 1.0; thin = grey_dilation(P.hole.astype(np.uint8), size=(3, 3)) > P.hole; g[thin] = (92, 99, 104); edge = (grey_dilation(P.hole.astype(np.uint8), size=(19, 19)) > P.hole) & ~rim; g[edge] *= .55
    P.rgb[~P.hole] = g[~P.hole]; P.depth[~P.hole] = nearness(x, 0, z)[~P.hole]; P.y[P.hole] = DEEP


def box4(x0, z0, x1, z1): return [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]


def inside(outline, y):
    """How far inside a convex outline, in tiles, each pixel falls on the level y (negative: outside)."""
    x, z = mapped(y); mx, mz = np.mean(outline, 0); e = np.full((H, W), 1e9)
    for (ax, az), (bx, bz) in zip(outline, outline[1:] + outline[:1]):
        l = np.hypot(bx - ax, bz - az); s = lambda x, z: ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / l; e = np.minimum(e, s(x, z) * np.sign(s(mx, mz)))
    return e


def level(P, outline, y, tex):
    """A flat top at height y, dressed with a picture-wide texture."""
    x, z = mapped(y); d = nearness(x, y, z); on = (inside(outline, y) > 0) & (d > P.depth)
    P.rgb[on] = tex[on]; P.depth[on] = d[on]; P.y[on] = y; P.glow[on] = 0


# ---- the canyon --------------------------------------------------------------------------------------------------
def wall(P, K, side, p, top, houses, foot=None):
    """A row of houses in one plane. houses: [(tiles, bays or the name of one of FACES, storeys above `top`[, the height
    it goes down to])]."""
    k = SIDE[side][2]; u = 0.0; out = []
    for tiles, bays, up, *own in houses:
        y0 = own[0] if own else DEEP if foot is None else foot; y1 = top + up * ST; w = round(tiles * k); m = max(1, round((y1 - y0) / ST)); a, lift = FACES[bays](K, w, m, k / 80) if isinstance(bays, str) else front(K, side, w, m, bays)
        carve(P, side, p, u, y1, a, lift)
        if own:  # it stands over the lower street: a heavy beam
            box(P, side, p, u, u + tiles, .3, y0, y0 + .34, (40, 44, 50)); flat(side, p, u, u + tiles, .31, y0, y0 + .05, P, thread(w, (74, 80, 88)))
        out.append((u, u + tiles, y1)); u += tiles
    return out


def houses(P, K, side, p, row, foot=None):
    """A row of houses, the old ones under their cornice."""
    for (u0, u1, y1), h in zip(wall(P, K, side, p, 0, row, foot), row):
        if not isinstance(h[1], str): cornice(P, side, p, u0, u1, y1)
        if u1 - u0 > 2 and foot is None and h[2] and not isinstance(h[1], str): cornice(P, side, p, u0, u1, .1 if h[2] > 0 else -60, .7)  # a tower that stops below the street has none: drawn out of sight, for the chance draws


def sign(P, K, i, side, p, u, y, storeys):
    """A great vertical sign standing out of the wall on its brackets; its picture as drawn, never turned round."""
    f, x0, x1, y0, y1 = SIGNS[i]; h = storeys * ST; w = (x1 - x0) / (y1 - y0) * h
    for v in (.12, .5, .88): box(P, side, p, u + w * .4, u + w * .6, .6, y - h * v - .05, y - h * v + .05, (40, 42, 46))
    box(P, side, p, u, u + w, .7, y - h, y, (24, 24, 28), .56)
    a = scaled(dry(K.src[f][y0:y1, x0:x1]), w * SIDE[side][2], h * UP).astype(np.float32) * 1.12
    flat(side, p, u, u + w, .71, y - h, y, P, a.clip(0, 255).astype(np.uint8), glow=1.0)


RAIL = .44  # tiles: under a soldier's knees on screen


def filling(w, h, kind):
    """What a rail is filled with: tinted glass under a line of light, or beams."""
    a = np.zeros((h, w, 4), np.uint8); c = np.array((92, 138, 150))
    if kind == 'glass':
        a[..., :3] = c * .45; shine = ((np.arange(w)[None] + np.arange(h)[:, None] * 1.4) % 64 < 12); a[..., 3] = np.linspace(120, 60, h)[:, None] + shine * 34; a[shine, :3] = (92, 140, 150)
        a[:, ::96] = (24, 28, 32, 255); a[:3] = (*(c * .82).astype(int), 255)
    else:
        a[..., :3] = c * .6; a[..., 3] = 34
        for y in (2, h // 3 + 2, 2 * h // 3 + 2): a[y:y + 2] = (*c, 235)
    return a


def rail(P, side, p, u0, u1, kind):
    """One stretch of what keeps people off the void: 'glass' (a tinted pane), 'field' (beams of light between two
    emitters) or 'solid' (an angular plinth, a groove let into it). Seen, not felt: the tiles behind it stay
    free. blockout.py raises the same strip, so a unit behind it is covered."""
    k = SIDE[side][2]; w = max(4, round((u1 - u0) * k)); h = round(RAIL * UP)
    box(P, side, p, u0, u1, .1, 0, .09, (34, 38, 44), -.1)  # the sole they all stand on
    if kind == 'solid':
        box(P, side, p, u0, u1, .08, .09, RAIL * .8, (46, 51, 58), -.12); flat(side, p, u0, u1, .09, RAIL * .8 - .03, RAIL * .8, P, thread(w, (128, 138, 146)))
        flat(side, p, u0 + .3, u1 - .3, .09, .17, .22, P, np.full((2, w, 3), (92, 98, 104), np.uint8))
    else:
        a = filling(w, h, kind)
        flat(side, p, u0, u1, .02, 0, RAIL, P, a, glow=.05)
    for u in (u0, u1 - .16):  # leaning angular posts, a small red beacon on the solid ones
        for d, y0, y1 in ((.17, 0, .2), (.12, .2, .38), (.07, .38, RAIL + .1)): box(P, side, p, u, u + .16, d, y0, y1, (58, 64, 72), -.1)
    if kind == 'solid': flat(side, p, u0 + .03, u0 + .13, .09, RAIL, RAIL + .07, P, np.full((3, 4, 3), (196, 70, 44), np.uint8), glow=.5)


def rails(P, side, p, length, kinds):
    """A run of them along an edge, one kind after another, three to four tiles each."""
    n = max(1, round(length / 3.4))
    for i in range(n): rail(P, side, p, length * i / n, length * (i + 1) / n, kinds[i % len(kinds)])


def balcony(P, side, p, u0, u1, y):
    box(P, side, p, u0, u1, .42, y - .09, y, (54, 56, 60)); w = round((u1 - u0) * SIDE[side][2])
    flat(side, p, u0, u1, .42, y, y + .42, P, railing(w, 28, 7), SIDE[side][3]); flat(side, p, u0, u1, .02, y - .6, y - .09, P, shade(4, 30, 150, 0))


def railing(w, h, step):
    r = np.zeros((h, w, 4), np.uint8); r[:, ::step] = (66, 66, 68, 255); r[:, 1::step] = (92, 90, 88, 255); r[h // 2] = (74, 74, 76, 255)
    r[:2] = (124, 118, 110, 255); r[2] = (60, 60, 62, 255); r[-2:] = (84, 86, 88, 255); return r


def flank(P, K, x, z, deep, y0, y1, face):
    """The side of a tower that stands free under its neighbour: a front along x = `x` is a mere sheet without it. In
    the light where the front is in the dark, a sharp steel corner between the two."""
    w, n = round(deep * SIDE['S'][2]), round((y1 - y0) / ST); a, lift = FACES[face](K, w, n, SIDE['S'][2] / 80) if isinstance(face, str) else front(K, 'S', w, n, face)
    carve(P, 'S', (x - deep, z), 0, y1, (a * 1.5 + 9).clip(0, 255), lift * .5)
    box(P, 'S', (x - deep, z), deep - .1, deep + .1, .14, y0, y1, (92, 100, 109))


def tower(P, K, side, p, u, w, e, top, face):
    """A tower of its own standing e tiles before a front, up to `top` under the street: its front, its roof between
    it and the front, the side of it the camera sees. Without such, a front seen straight on is a board laid flat."""
    t, n, k, _ = SIDE[side]; m = int(np.ceil((top - DEEP) / ST)); h = round((top - DEEP) * UP); a, out = FACES[face](K, round(w * k), m, k / 80); carve(P, side, p, u, top, a[:h], out[:h], e)
    q = lambda v, d: (p[0] + t[0] * v + n[0] * d, p[1] + t[1] * v + n[1] * d); terrace(P, K, [q(u, 0), q(u + w, 0), q(u + w, e), q(u, e)], top)
    if side == 'E': a, out = plain(K, round(e * SIDE['S'][2]), m, SIDE['S'][2] / 80); carve(P, 'S', q(u, 0), 0, top, (a[:h] * 1.5 + 9).clip(0, 255), out[:h] * .5); box(P, 'S', q(u, 0), e - .1, e + .1, .14, DEEP, top, (92, 100, 109))


def door(P, side, p, mid, y, e=0.0):
    """A lit double door under its canopy, e tiles before a wall's usual block."""
    k = SIDE[side][2]; half = .62
    h = round(1.12 * UP); m = round(2 * half * k); yy, xx = np.mgrid[:h, :m]; a = np.array([255, 178, 96]) * (.55 + .5 * yy / h)[..., None]  # a lit hall behind two glass leaves
    a[np.abs(xx - m / 2) < 2] = a[:, :3] = a[:, -3:] = (52, 40, 32); a[np.abs(yy - h * .55) < 1.5] = (92, 66, 44); a[yy < h * .2] *= .5; a[np.abs(yy - h * .2) < 1.5] = (52, 40, 32)
    flat(side, p, mid - half, mid + half, .44 + e, y, y + 1.12, P, a.clip(0, 255).astype(np.uint8), glow=.6)
    for u in (mid - half - .2, mid + half): box(P, side, p, u, u + .2, .62 + e, y, y + 1.2, (78, 86, 95), .3 + e)
    box(P, side, p, mid - half - .4, mid + half + .4, 1.05 + e, y + 1.2, y + 1.36, (92, 101, 111), .3 + e); flat(side, p, mid - half - .3, mid + half + .3, 1.06 + e, y + 1.2, y + 1.24, P, np.full((2, 2, 3), (255, 176, 92), np.uint8), glow=.7)


def portal(P, K, u, y, wide):
    """Where a footbridge along x enters the slanted front: a tower's foot standing out over the deck's end, its door
    towards the camera, a buttress on each side, its light on the deck."""
    p = on_wall('F', (27, 94), u - wide / 2, 0, 0); p = (p[0], p[2]); top, foot = -.3, y - 2.95; n = np.ceil((top - foot) / ST); h = round((top - foot) * UP)
    box(P, 'F', p, 0, wide, 1.0, foot, top, (44, 50, 57)); a, out = plain(K, round(wide * 80), int(n), 1); carve(P, 'F', p, 0, top, a[:h] * 1.15, out[:h], 1.0)
    for v in (0, wide - .42):
        for d, y0, y1 in ((1.75, foot, y - .2), (1.55, y - .2, y + .9), (1.3, y + .9, top - .25)): box(P, 'F', p, v, v + .42, d, y0, y1, (64, 72, 80), 1.0)
    box(P, 'F', p, -.1, wide + .1, 1.35, top - .22, top, (74, 82, 91), 1.0); door(P, 'F', p, wide / 2, y, .8)
    X, Z = mapped(y); on = np.abs(P.y - y) < .01; d = (X + Z - 121) / R2 - 1.1; q = (X - Z - (p[0] - p[1])) / R2 - wide / 2
    P.rgb[on] += (np.array([150, 92, 40]) * (np.exp(-(d / 1.5) ** 2 - (q / (.6 + .3 * d.clip(0))) ** 2) * (d > 0))[..., None])[on]


def landing(P, K, x, z, y, wide):
    """Where a footbridge enters the front along x = `x`: a block of the tower round its end, a lit door on the deck
    under a canopy, its light on the ground. The block goes down past the gallery and the girder, which end in it."""
    w = wide + .3; p = (x, z + w / 2); top, foot = -.3, y - 2.95; k = SIDE['E'][2]; n = np.ceil((top - foot) / ST); mid, half = w / 2, .62
    box(P, 'E', p, 0, w, .3, foot, top, (44, 50, 57), -1.6); a, out = plain(K, round(w * k), int(n), k / 80); h = round((top - foot) * UP); carve(P, 'E', p, 0, top, a[:h] * 1.15, out[:h], .3)
    a, out = plain(K, round(1.6 * k), int(n), k / 80); carve(P, 'S', (x - 1.3, z + w / 2), 0, top, a[:h] * 1.2, out[:h], .01)
    door(P, 'E', p, mid, y)
    X, Z = mapped(y); on = np.abs(P.y - y) < .01; d = X - x - .4; P.rgb[on] += (np.array([150, 92, 40]) * (np.exp(-(d / 1.5) ** 2 - ((Z - z) / (.6 + .3 * d.clip(0))) ** 2) * (d > 0))[..., None])[on]


def steps(P, x, z, y, wide, run=4.6, n=12):
    """The stair at a footbridge's near end, from its deck up to the bank's edge at x."""
    for i in range(n):
        a = x - run * (n - i) / n; h = y * (1 - (i + 1) / n) - .02; l = run / n
        P.quad((a, h, z - wide / 2), (l, 0, 0), (0, 0, wide), plate(max(2, round(l * 57)), round(wide * 46), (50, 56, 62), 1.5), 1.0); P.quad((a, h + .005, z - wide / 2), (l * .16, 0, 0), (0, 0, wide), np.full((2, 2, 3), (98, 106, 114), np.uint8))
        P.quad((a, h, z + wide / 2), (l, 0, 0), (0, y - h, 0), plate(max(2, round(l * 57)), max(2, round((h - y) * UP)), (46, 52, 59)), 1.0)


def bridge(P, K, z, y, wide, x0=27, x1=None, top=True):
    """A covered footbridge right across: a paved top with guard rails and lamps, a lit gallery, a lattice girder under
    it with lamps hung below, its shadow on the wall it leaves. top=False: only its side, under a road."""
    x1 = x1 or NX; L = x1 - x0; k = 80 / R2; w = round(L * k); zf = z + wide / 2
    g = K.src['sous-passerelle'][243:374, 226:852]; g = scaled(g, 626 * .86 / C35 / R2, 131 * .86); h1 = len(g) / UP
    g = (np.concatenate([g] * (w // g.shape[1] + 2), 1)[:, :w] * np.array([.88, .74, .66])).clip(0, 255).astype(np.uint8)
    pane = 48 * .86 / C35 / R2; g = g.astype(np.float32)
    mid = [lamp.uniform(.1, .9) * w / pane for _ in range(2)]
    for i in range(int(w / pane) + 1):  # its panes: two short runs still lit, the rest asleep
        q = np.s_[round(len(g) * .22):round(len(g) * .6), round(i * pane):round((i + 1) * pane)]; warm = g[q][..., :1] > 110
        g[q] = np.where(warm, g[q] * (np.array([.66, .62, .56]) * lamp.uniform(.6, 1) if min(abs(i - m) for m in mid) < 1.6 else np.array([.09, .13, .22])), g[q])
    g = scaled(g.clip(0, 255).astype(np.uint8), L * k, h1 * UP); flat('E', (x0, zf), 0, wide, .15, y - h1 - 3.2, y - h1 - .2, P, shade(4, 60, 190, 0))
    gh = 1.05; b = Image.new('RGBA', (w * 2, round(1.05 * UP) * 2)); d = ImageDraw.Draw(b); X, Y = b.size
    for i in range(0, X, 112):
        for q in ((i, Y - 8, i + 56, 6), (i + 56, 6, i + 112, Y - 8)): d.line(q, fill=(34, 37, 42, 255), width=9)
        d.line((i - 2, Y - 10, i + 54, 4), fill=(84, 72, 62, 255), width=3); d.line((i, 0, i, Y), fill=(52, 56, 62, 255), width=10); d.line((i + 3, 0, i + 3, Y), fill=(92, 78, 64, 255), width=3)
    d.rectangle((0, 0, X, 12), fill=(48, 52, 58, 255)); d.rectangle((0, Y - 16, X, Y), fill=(58, 62, 68, 255)); d.line((0, Y - 15, X, Y - 15), fill=(118, 104, 90, 255), width=3)
    b = np.asarray(b.resize((round(L * k), round(gh * UP)), Image.LANCZOS)); w = round(L * k)
    if top: terrace(P, K, box4(x0, z - wide / 2, x1, zf), y, True)
    P.quad((x0, y, zf), (L, 0, 0), (0, -h1, 0), g)
    P.quad((x0, y - h1, zf - .02), (L, 0, 0), (0, -gh, 0), b)
    if top:
        P.quad((x0, y - h1, z - wide / 2 + .1), (L, 0, 0), (0, -gh, 0), (b * np.array([.5, .5, .55, 1])).astype(np.uint8))
        P.quad((x0, y + .22, zf), (L, 0, 0), (0, -.22, 0), plate(w, 14, (62, 66, 70), 1.5))
        for s in (-1, 1):
            P.quad((x0, y + .46, z + s * (wide / 2 - .03)), (L, 0, 0), (0, -.46, 0), filling(w, 30, 'glass'), glow=.05)
            for i in range(int(L / 7)): P.lamps.append((x0 + 2.4 + i * 7 + 3.5 * (s > 0), y, z + s * (wide / 2 - .06), 1.05))
    for i in range(int(L / 7)): P.lamps.append((x0 + 4 + i * 7, y - h1 - gh, zf - .1, -.14))


def shops(P, K, p, tiles, x):
    """A row of the live city's low shops at the foot of a wall along x, with the wet ground before it."""
    a = kit.wall(K.C, 'S', x, x + round(tiles * SIDE['S'][2]), 17600, 6094, 6330); h = 78
    flat('S', p, 0, tiles, .5, 0, h / UP, P, a[:h], 1.05)
    g = np.dstack([a[h:], (np.linspace(1.6, 0, len(a) - h).clip(0, 1)[:, None] * (np.minimum(np.arange(a.shape[1]), np.arange(a.shape[1])[::-1]) / 40).clip(0, 1) * 255).astype(np.uint8)])
    P.quad((p[0], 0, p[1]), (tiles, 0, 0), (0, -(len(a) - h) / UP, 0), g, 1.15, lift=9)


def terrace(P, K, outline, y, deck=False):
    """A roof: worn sheet over the live slabs, rust, puddles, a parapet along its edges.
    outline: its convex plan. deck: a footbridge, without the parapet."""
    n = lambda s, k: grain(int(k + abs(y) * 10), s); a, b = n(14, 1), n(5, 2); rust = np.clip((a - a.mean()) / a.std() * .5 + (b - b.mean()) / b.std() * .3 - .1, 0, 1)[..., None]
    t = K.paving * np.array([.92, 1.0, 1.06]); t = t * (1 - rust * .75) + (np.array([66, 38, 22]) * (.7 + b[..., None] * .6)) * rust * .75
    level(P, outline, y, t)
    e = inside(outline, y); on = (e > 0) & (e < .6) & (np.abs(P.y - y) < .01)
    if deck: P.rgb[on & (e < .12)] *= .7; return
    # a dark wet parapet: a thread of light on its outer edge, its shadow inside
    P.rgb[on] = np.where((e < .05)[..., None], np.array([98, 105, 110.]), P.rgb * np.where(e < .24, .62, np.where(e < .34, .25, .45 + e * .9))[..., None])[on]


def hang_lamps(P):
    for x, y, z, up in P.lamps:
        a, b = at(x, y, z); _, d = at(x, y + up, z); a, b, d = int(a), int(b), int(d)
        if not (60 < a < W - 60 and 40 < min(b, d) and max(b, d) < H - 40) or P.depth[d, a] > nearness(x, y + up, z) + .05: continue
        P.rgb[min(b, d):max(b, d), a:a + 2] = (26, 25, 26); P.rgb[min(b, d):max(b, d), a + 1] = (96, 88, 78); s = np.s_[d - 4:d + 4, a - 3:a + 5]; m = np.hypot(*np.mgrid[-3.5:4, -3.5:4]) < 4; P.rgb[s][m] = (250, 205, 130); P.glow[s][m] = (255, 170, 80); s = np.s_[d - 34:d + 34, a - 50:a + 52]; P.glow[s] += np.array([26, 16, 6]) * np.exp(-((np.mgrid[-34:34, -51:51] / np.array([20, 32])[:, None, None]) ** 2).sum(0))[..., None]


def piece(P, K, name, x, y, z, flip=False):
    """A machine of the live city set down on a roof, its shadow under it."""
    a = scaled(art(name), 62, 150) if name == 'antennes' else np.asarray(Image.open(f'{K.elements}/{name}.png')); a = a[:, ::-1] if flip else a; h, w = a.shape[:2]; cx, cy = at(x, y, z)
    X, Y = int(cx - w / 2), int(cy - h + w * .28)
    if X < 30 or Y < 9 or X + w + 30 > W or Y + h + 20 > H: return  # off the picture
    s = np.s_[Y - 9:Y + h + 20, X - 30:X + w + 30]; yy, xx = np.mgrid[s]
    sh = np.exp(-(((xx - cx - 8) / (w * .55)) ** 2 + ((yy - cy) / (w * .33)) ** 2) * 1.6) * .75; P.rgb[s] *= np.where(np.abs(P.y[s] - y) < .05, 1 - sh, 1)[..., None]
    s = np.s_[Y:Y + h, X:X + w]; al = a[..., 3:] / 255 * (P.depth[s] < nearness(x, y, z) + .6)[..., None]; P.rgb[s] = P.rgb[s] * (1 - al) + a[..., :3] * 1.15 * al


def finish(P):
    """Mist down the void, the light that windows and neon throw around them, the wet ground that gives it back."""
    e = P.glow; near, mid, far = (gaussian_filter(e + (P.lost if r > 50 else 0), (r, r, 0)) for r in (5, 26, 85))
    wet = ((P.y == 0) | (P.walk == P.depth)) & ~P.hole; own = np.clip(e.max(2) / 110, 0, 1)[..., None]  # what shines by itself stays as it is
    pool = clouds(31, 9, 13).clip(0, 1)[..., None]  # whole stretches of front left in the dark
    kept = (P.kept == P.depth)[..., None]; dim = np.where(kept, 1, np.where(wet[..., None], .84, (.42 + .5 * pool) * np.clip(P.rgb.max(2, keepdims=True) / 80, .55, 1.3) ** .5))  # only the lit edges are left to tell the relief
    img = P.rgb * (dim + (1 - dim) * own); img = img + np.where(kept, near * .22 + mid * .55 + far * .75, near * .2 + mid * .34 + far * .34) * np.minimum(img / 60 + .2, 1.4) * .8
    ripple = .6 + .8 * grain(8, (1.2, 4))
    img += gaussian_filter(np.roll(e * ~P.hole[..., None], 70, 0), (55, 7, 0)) * (wet * ripple * .4)[..., None]
    drift = clouds(5, 14, 20)[..., None]
    down = np.clip(P.y / DEEP, 0, 1)[..., None]; img *= 1 - .3 * np.clip(down * 1.4, 0, 1) - np.where(kept, 0, .22 * np.clip((down - .09) / .3, 0, 1))  # our own fronts sink into the dark below their second storey: seen straight on, a front evenly lit is a board laid flat
    img += img / 70 * np.where(kept, [42, 25, 28], [9, 9, 11]) * np.clip((down - .2) / .5, 0, 1) ** 2  # the lower city's light, from below
    f = np.clip((down - .14) / .5, 0, 1) ** 1.2 * (.22 + .5 * drift); f = np.where(down > .98, .08 + .36 * drift, f).clip(0, .72)
    img = img * (1 - f) + np.where(kept, np.array([30, 27, 44]) + far * .55 + mid * .15, np.array([21, 27, 35]) + far * .3 + mid * .1) * f + e * f * .28
    return np.where(img < 140, img, 140 + (img - 140) * .48)  # the game adds its own glow over the brightest


V, B, G, L, D = 'win', 'blind', 'shaft', 'live', 'duct'


# ---- the great pieces, one of each ---------------------------------------------------------------------------------
def art(name):
    """A great drawn piece cut out of its picture: RGBA, and its width over its height."""
    a = np.asarray(Image.open(f'{ART}/{name}.png').convert('RGB')).astype(np.float32); h, w = a.shape[:2]; yy, xx = np.mgrid[:h, :w]
    g = a[..., 1] - np.maximum(a[..., 0], a[..., 2]); level = .8
    if name == 'couronne': y0, y1, x0, x1 = 34, 768, 138, 886; al = g < 50
    elif name == 'ecran': y0, y1, x0, x1 = 126, 512, 164, 868; level = .62; al = (np.abs(xx - 516) < 350) & (yy > 156) & (yy < 510) | (g < 20)
    elif name == 'antennes': y0, y1, x0, x1 = 8, 706, 370, 660; ids, _ = label((a[..., 1] - a[..., 0] > 18) & (a[..., 1] - a[..., 2] > 3)); al = ids != ids[5, 5]; level = 1.3
    elif name == 'ventilateur': y0, y1, x0, x1 = 40, 644, 218, 822; al = np.hypot(xx - 520, yy - 342) < 300
    elif name in ('entree', 'auvent'):
        y0, y1, x0, x1, level = (50, 684, 234, 804, .74) if name == 'entree' else (266, 618, 6, 1020, .9)
        ids, _ = label((a[..., 1] - a[..., 0] > 24) & (a[..., 1] - a[..., 2] > 8)); al = ~np.isin(ids, (ids[300, 5], ids[300, -5]))
    a = a * level * np.array([1, .97, .94]); al = gaussian_filter(al.astype(np.float32), .8); g = np.maximum(a[..., 0], a[..., 2]) + 6
    if name != 'entree': a[..., 1] = np.minimum(a[..., 1], g)  # no green left on its edges
    if name in ('couronne', 'antennes'): m = np.clip((a[..., :1] - a[..., 2:] - 40) / 40, 0, 1); a = a * m * .85 + (a.max(2, keepdims=True) * np.array([.86, 1.0, 1.2]) * 1.45) * (1 - m)  # its green steel made the city's
    return np.dstack([a, al * 255]).clip(0, 255).astype(np.uint8)[y0:y1, x0:x1]


def swell(name, al):
    """How far each part of a great piece stands out, 0 to 1."""
    h, w = al.shape; yy, xx = np.mgrid[:h, :w]; d = distance_transform_edt(np.pad(al, ((1, 0 if name in ('couronne', 'auvent') else 1), (1, 1))))[1:h + 1, 1:w + 1] / w
    if name == 'ventilateur': r = np.hypot(xx - w / 2, yy - h / 2) / w * 2; return np.where(r < .2, .7, np.where(r < .76, .25, np.where(r < .9, 1, .8)))
    if name == 'ecran': return np.where(d < .035, 1, .72)
    if name == 'auvent': return np.where(yy < h * .52, np.where(yy < h * .2, .85, 1), np.where(np.abs(xx / w - .5) > .37, .45, .12))
    return .35 + .65 * np.floor(np.clip(d / (.2 if name == 'couronne' else .12), 0, .999) * 5) / 4


def great(P, name, side, p, u, y0, y1, out=.7, wide=1.0, e0=.3):
    """A great piece on a front, u the middle of it, from y0 up to y1, in relief; wide: its width against its picture's."""
    a = art(name); h = y1 - y0; w = h * a.shape[1] / a.shape[0] * wide; a = scaled(a, w * SIDE[side][2], h * UP); al = a[..., 3] > 128
    carve(P, side, p, u - w / 2, y1, a[..., :3], np.where(al, swell(name, al) * out, -1), e0, 1.0)


# ---- fronts of the future: a picture and how far each of its pixels stands out ------------------------------------
STEEL = np.array([46, 53, 61], np.float32); CHROME = np.array([88, 98, 110], np.float32)


def moved(a, dy, dx, fill=0):
    """`a` slid down by dy and right by dx pixels."""
    b = np.full_like(a, fill); h, w = a.shape[:2]
    if dy < h and dx < w: b[dy:, dx:] = a[:h - dy, :w - dx]
    return b


def carve(P, side, p, u0, y1, tex, out, e0=0.0, light=None):
    """A picture hung in true relief: out, in tiles, says how far each pixel stands before the wall (under 0: nothing
    there). Its parts throw their shadow down and to the right; their edges take the light."""
    t, n, k, side_light = SIDE[side]; light = side_light if light is None else light; h, w = out.shape; a = tex.astype(np.float32).copy(); dark = np.zeros((h, w), np.float32)
    for s in range(3, 46, 3): dark = np.maximum(dark, np.clip((moved(out, s, round(s * .7), -1) - s / UP * .9 - out) * 12, 0, 1))
    a *= (1 - .66 * gaussian_filter(dark, 1.2))[..., None]
    sides = gaussian_filter(a, (0, 1, 0)) if w > 9 else a.copy()
    for d, (dy, dx) in ((1, (1, 0)), (.45, (0, 1))): edge = np.clip((out - moved(out, dy, dx, 0)) * 7, 0, 1); a += (a * .75 + 16) * (np.maximum(edge, moved(edge, dy, dx) * .5) * d)[..., None]
    step = .03
    for e in np.arange(0, out.max() + 1e-6, step):
        on = out >= e; face = on & (out < e + step); rim = on & ~face; core = moved(on, 3, 0) & moved(on, 0, 3) & np.roll(on, -3, 1) & np.roll(on, -3, 0); rim &= ~core
        if not (face | rim).any(): continue
        top = rim & ~moved(on, 3, 0); b = np.where(face[..., None], a, np.where(top[..., None], sides * .62 + 12, sides * .32)); flat(side, p, u0, u0 + w / k, e0 + e, y1 - h / UP, y1, P, np.dstack([b, (face | rim) * 255.]).clip(0, 255).astype(np.uint8), light)


def skin(K, w, h, base=STEEL):
    """Dark wet panels, for whatever has no drawing of its own."""
    if 'skin' not in K.src: K.src['skin'] = np.asarray(Image.open(f'{ART}/mur-blocs.png').convert('L').crop((70, 95, 335, 240)).resize((424, 232))).astype(np.float32)
    s = K.src['skin']; s = np.concatenate([s, s[:, ::-1]], 1); s = np.concatenate([s, s[::-1]]); s = np.tile(s, (h // len(s) + 2, w // s.shape[1] + 2)); y, x = rng.integers(0, 464), rng.integers(0, 848)
    return base * (.35 + .65 * s[y:y + h, x:x + w] / s.mean()).clip(.5, 1.9)[..., None] * (1 + rng.normal(0, .03, (h, w, 1)))


def panes(a, out, y0, y1, x0, x1, each, level, share=.42):
    """Lit and dark panes in a row, let in at `level`."""
    if x1 - x0 < 4: return
    out[y0:y1, x0:x1] = level; shine = np.linspace(1.15, .75, y1 - y0)[:, None, None]
    single = x1 - x0 <= each; awake = lamp.random() < (.1 if single else .24); mid, half = lamp.uniform(x0, x1), max(each, (x1 - x0) * lamp.uniform(.12, .3))  # a room or two, side by side
    for x in range(x0, x1, max(4, each)):
        if rng.random() < share: rng.integers(118, 150); rng.uniform(.55, 1)  # the draws the fronts were laid out with
        on = awake and (single or abs(x + each / 2 - mid) < half)
        q = np.s_[y0:y1, x:min(x1, x + max(4, each))]; a[q] = (np.array([206, 124, 58]) * lamp.uniform(.5, .95) if on else np.array([17, 23, 31])) * shine[:y1 - y0]; a[y0:y1, x:x + max(1, each // 14)] = (18, 21, 26)
    a[y0:y0 + 3, x0:x1] *= .5; a[y0 + 8:y1:6, x0:x1] *= .78  # blinds


def crown(a, out, w):
    """What ends a front at the street's level: a plain slab and a bright steel edge under it."""
    a[:15] = STEEL * .95; a[:2] = CHROME; a[15:17] = CHROME * .9; out[:15] = .42; out[15:17] = .3


def plain(K, w, n, q):
    """Blind panels in two depths, for a great piece to stand on."""
    h = n * STOREY; a = skin(K, w, h, STEEL * .8); out = np.full((h, w), .06); m = max(1, round(w / (90 * q)))
    for i in range(m):
        for s in range(n): g = np.s_[s * STOREY + 3:(s + 1) * STOREY - 3, round(w * i / m) + 3:round(w * (i + 1) / m) - 3]; a[g] *= rng.uniform(.9, 1.2); out[g] = .12
    crown(a, out, w); return a, out


def ribbed(K, w, n, q):
    h = n * STOREY; a = skin(K, w, h); out = np.full((h, w), .1); each = round(48 * (q if q == 1 else .95)); m = max(2, round(w / each)); each = w / m
    for i in range(m):
        x0, x1 = round(i * each + each * .28), round((i + 1) * each - each * .14); a[:, x0:x1] *= .6
        for s in range(n):
            for v in (8, 50): panes(a, out, s * STOREY + v + 6, s * STOREY + v + 38, x0 + 1, x1 - 1, x1 - x0, 0, .38 + .2 * ((s * 3 + i) % 4 == 0))
    for i in range(m + 1):
        big = i % 3 == 0; r = max(3, round((11 if big else 6) * q)); x = min(max(round(i * each + each * .07), r), w - r); a[:, x - r:x + r] = skin(K, 2 * r, h, STEEL * (1.5 if big else 1.2)); out[:, x - r:x + r] = .62 if big else .4
        if big: a[:, x - max(1, r // 5):x + max(1, r // 5)] = STEEL * .5; out[:, x - max(1, r // 5):x + max(1, r // 5)] = .5
    if q < 1: out *= .55  # seen from the side, deep ribs would hide every window
    crown(a, out, w); return a, out


def blocks(K, w, n, q):
    """Modules of every size, stacked: louvres, blind panels, long lit slots, windows of the old houses set deep."""
    h = n * STOREY; a = skin(K, w, h, STEEL * .5); out = np.zeros((h, w)); src = np.asarray(Image.open(f'{ART}/mur-blocs.png').convert('RGB')).astype(np.float32); s = 0
    while s < n:
        tall = 2 if s + 2 <= n and rng.random() < .3 else 1; x = 0
        while x < w - 4:
            m = round(rng.uniform(70, 170) * q); m = w - x if w - x - m < 60 * q else m; y0, y1, x0, x1 = s * STOREY + 2, (s + tall) * STOREY - 3, x + 2, x + m - 2; kind = rng.choice(['louvre', 'slot', 'panel', 'win', 'win']); d = rng.choice([.14, .26, .4, .56]); g = np.s_[y0:y1, x0:x1]
            a[g] = skin(K, x1 - x0, y1 - y0, STEEL * rng.uniform(.85, 1.25)); out[g] = d; i0, i1, j0, j1 = y0 + 14, y1 - 12, x0 + round(9 * q), x1 - round(9 * q)
            if kind == 'louvre':
                for y in range(i0, i1 - 3, 9): a[y:y + 4, j0:j1] *= .35; out[y:y + 4, j0:j1] = d - .1
            elif kind == 'slot':
                panes(a, out, i0 + 4, i0 + 26, j0, j1, round(17 * q), d - .1, .6)
                for y in (i0 + 40, i0 + 48, i0 + 56): a[y:y + 3, j0:j1] = CHROME * .8; out[y:y + 3, j0:j1] = d + .06
            elif kind == 'panel': c = src[330:600, 100:330] if rng.random() < .5 else src[95:240, 400:640]; a[i0 - 8:i1 + 6, j0:j1] = scaled(c.astype(np.uint8), j1 - j0, i1 - i0 + 14) * 1.25
            else: a[i0 - 6:i1 + 4, j0:j1] = np.concatenate([column(K, 'F' if q == 1 else 'S', j1 - j0, tall, 'win')])[8:8 + i1 - i0 + 10] * .95; out[i0 - 6:i1 + 4, j0:j1] = d - .12
            x += m
        s += tall
    crown(a, out, w); return a, out


def stream(K, w, n, q):
    """Speed lines: ribbon windows with rounded ends, chrome bands under them, a pylon of portholes."""
    h = n * STOREY; a = skin(K, w, h, STEEL * .8); out = np.full((h, w), .08); c = round(w * .72); r = round(13 * q); g = round(12 * q); yy, xx = np.mgrid[:h, :w]
    for s in range(n):
        y = s * STOREY
        if s % 4 == 3:  # a blind storey of louvres between the lit ones
            for v in range(y + 14, y + 80, 9): a[v:v + 4, g:w - g] *= .4; out[v:v + 4, g:w - g] = .01
            continue
        for x0, x1 in ((g, c - r - g), (c + r + g, w - g)):
            if x1 - x0 < 34 * q: continue
            m = np.hypot((xx - xx.clip(x0 + 21 * q, max(x0 + 21 * q, x1 - 21 * q))) / q, yy - (y + 45)); a[m < 25] = CHROME * .9; out[m < 25] = .24; keep, lift = a.copy(), out.copy()
            panes(keep, lift, y + 25, y + 66, x0, x1, round(23 * q), .06, .55); on = m < 19; a[on] = keep[on]; out[on] = .06
            for v in (76, 82, 88): a[y + v:y + v + 3, x0:x1] = CHROME; out[y + v:y + v + 3, x0:x1] = .2
    a[:, c - r:c + r] = skin(K, 2 * r, h, STEEL * 1.3); out[:, c - r:c + r] = .5
    for y in range(26, h, 47): m = np.hypot((xx - c) / q, yy - y); a[m < 9] = CHROME; out[m < 9] = .56; a[m < 6.5] = (206, 124, 58) if rng.random() < .08 else (22, 29, 38); out[m < 6.5] = .4
    crown(a, out, w); return a, out


def works(K, w, n, q):
    """Conduits, cables and machines."""
    h = n * STOREY; src = np.asarray(Image.open(f'{ART}/mur-technique.png').convert('RGB').crop((0, 50, 1024, 640))); t = scaled(src, 1024 * .62 * q, 590 * .62).astype(np.float32); x = rng.integers(0, t.shape[1]); a = np.tile(t, (h // len(t) + 1, w // t.shape[1] + 2, 1))[:h, x:x + w] * 1.25; out = np.full((h, w), .05)
    for s in range(n):
        m = round(rng.uniform(34, 58) * q); x = rng.integers(0, max(1, w - m)); y = s * STOREY + rng.integers(16, 40); g = np.s_[y:y + 42, x:x + m]; a[g] = skin(K, m, 42, STEEL * 1.25); out[g] = .42
        for v in range(y + 7, y + 36, 7): a[v:v + 3, x + 4:x + m - 4] *= .3; out[v:v + 3, x + 4:x + m - 4] = .33
        a[y + 3:y + 6, x + 4:x + 9] = (210, 50, 34) if s % 4 == 1 else STEEL * .6
    for x in rng.choice(np.arange(8, w - 8, max(12, round(17 * q))), min(4, max(1, w // round(60 * q))), replace=False):
        r = round(rng.uniform(4, 8) * q); v = np.linspace(-1, 1, 2 * r); b = np.sqrt(1 - v ** 2 * .98); a[:, x - r:x + r] = skin(K, 2 * r, h, np.array([66, 62, 60]) * 1.1) * (.45 + .75 * b * (1.2 - .3 * (v + 1)))[None, :, None]; out[:, x - r:x + r] = .14 + .24 * b
        for y in range(rng.integers(10, 60), h - 8, 94): a[y:y + 8, x - r:x + r] = STEEL * 1.5; out[y:y + 8, x - r:x + r] = .44
    crown(a, out, w); return a, out


FACES = {'nu': plain, 'nervures': ribbed, 'blocs': blocks, 'lignes': stream, 'technique': works}


def sunburst(K, P, side, p, u, y0, r):
    """The great half-round window: glass deep in, fins that spread over it and past its frame, a frame in three steps."""
    k = SIDE[side][2]; w, h = round(r * 2.5 * k), round((r * 1.25 + .3) * UP); yy, xx = np.mgrid[:h, :w]; X = (xx + .5 - w / 2) / k; Y = (h - yy - .5) / UP - .3; rho = np.hypot(X, Y) / r; th = np.arctan2(Y, X) / np.pi; m = 10; a = skin(K, w, h, STEEL * 1.2); out = np.full((h, w), -1.)
    sector = np.floor(th * m); glass = (rho < .86) & (Y > 0); c = np.where((sector % 2 == 0)[..., None], np.array([236, 158, 52]), np.array([34, 150, 132])) * (1.45 - .55 * rho)[..., None]; a[glass] = c[glass]; out[glass] = .02
    for q in (.4, .62): on = glass & (np.abs(rho - q) < .012); a[on] = STEEL * .7; out[on] = .1
    for lo, hi, d, tint in ((.85, .9, .16, 1.1), (.9, .97, .28, 1.5), (.97, 1.05, .42, 2.0)): on = (rho >= lo) & (rho < hi) & (Y > 0); a[on] = skin(K, w, h, STEEL * tint)[on]; out[on] = d
    for i in range(m + 1):
        t = np.pi * i / m; along = X * np.cos(t) + Y * np.sin(t); off = np.abs(-X * np.sin(t) + Y * np.cos(t)); far = 1.2 if i % 2 == 0 else 1.03; on = (along > .16 * r) & (along < far * r) & (off < (.028 if i % 2 else .045)) & (Y > -.02); a[on] = (CHROME * (.8 + .25 * (i % 2 == 0)))[None]; out[on] = np.where(rho > .85, .55, .1 + .1 * rho)[on]
    on = (rho < .15) & (Y > 0); a[on] = CHROME * .8; out[on] = .2 + .25 * np.sqrt(1 - (rho[on] / .15) ** 2); on = (Y <= 0) & (np.abs(X) < r * 1.1); a[on] = STEEL * 1.6; out[on] = .5; on = (Y <= -.2) & on; a[on] = (255, 170, 84); out[on] = .4
    was = P.depth.copy(); carve(P, side, p, u - w / k / 2, y0 + h / UP - .3, a, out, .13); on = P.depth != was; P.kept[on] = P.depth[on]


def saucer(P, K, x, z, y, r):
    """A landing platform standing out over the void: a disc, its rim of windows, the cone that carries it, its lights."""
    ring_ = lambda q, n=40: [(x + q * r * np.cos(t), z + q * r * np.sin(t)) for t in np.linspace(0, 2 * np.pi, n, endpoint=False)]
    def band(q0, q1, y0, y1, tint, lit_=False):
        for (a, b), (c, d) in zip(zip(ring_(q1), ring_(q1)[1:] + ring_(q1)[:1]), zip(ring_(q0), ring_(q0)[1:] + ring_(q0)[:1])):
            m = np.mean([a, b], 0) - (x, z)
            if m.sum() < 0: continue
            sh = .55 + .6 * max(0, (m[0] * .3 + m[1]) / r); tex = plate(14, max(2, round(abs(y1 - y0) * UP)), tint, 1.5) * sh
            if lit_: tex = tex.copy(); tex[3:-3, 2:-2] = np.array([240, 160, 70]) if rng.random() < .6 else (30, 40, 50)
            P.quad((a[0], y1, a[1]), (b[0] - a[0], 0, b[1] - a[1]), (c[0] - a[0], y0 - y1, c[1] - a[1]), tex.clip(0, 255).astype(np.uint8))
    for q0, q1, a, b, c, l in ((.2, .45, -3.2, -1.7, (34, 38, 44), 0), (.45, .82, -1.7, -.75, (44, 49, 56), 0), (.95, .95, -.75, -.3, (60, 66, 74), 1), (1, 1, -.3, 0, (92, 100, 108), 0)): band(q0, q1, y + a, y + b, c, l)
    X, Z = mapped(y); q = np.hypot(X - x, Z - z) / r; t = K.paving * np.array([.95, 1.05, 1.15]); t[np.abs(q - .72) < .025] = (70, 215, 225); t[np.abs(q - .94) < .03] = (130, 138, 146); t[(q < .5) & (np.minimum(np.abs(X - x), np.abs(Z - z)) < .07)] = (220, 150, 60); level(P, ring_(1), y, t); on = (np.abs(P.y - y) < .01) & (np.abs(q - .72) < .025); P.glow[on] = (40, 130, 140)
    for a, b in ring_(.94, 8): u, v = at(a, y + .1, b); s = np.s_[int(v) - 2:int(v) + 2, int(u) - 2:int(u) + 2]; P.rgb[s] = (255, 70, 50); P.glow[s] = (420, 70, 40)


def hologram(P, u, y, e, wide):
    """A thing of light over the void, before the front along x + z = 121; what stands nearer hides it."""
    a = np.asarray(Image.open(f'{ART}/hologramme.png').convert('RGB')).astype(np.uint8)[40:740, 40:860]; w = round(wide * 80); a = scaled(a, w, w * .85).astype(np.float32); a = (a - 12).clip(0); a *= np.where(np.arange(len(a)) % 5 < 2, .62, 1.05)[:, None, None]
    o = on_wall('F', (27, 94), u, e, y); x, v = (int(q) for q in at(*o)); a = a[max(0, -v):max(0, H - v), max(0, -x):max(0, W - x)]; x, v = max(0, x), max(0, v)
    if not a.size: return  # off the picture
    s = np.s_[v:v + a.shape[0], x:x + a.shape[1]]
    on = (P.hole[s] & (P.depth[s] < nearness(*o)))[..., None]; P.rgb[s] = P.rgb[s] * (1 - .45 * on * (a.max(2, keepdims=True) > 14)) + a * 1.25 * on; P.glow[s] += a * .75 * on


def stall(P, K, i, side, p, u, tiles, x0=0, y=0.0):
    """A shop front of the frontal paintings at the foot of a wall, a storey high, and the wet ground giving it back."""
    a = np.asarray(Image.open(f'{K.frontal}/devantures/devanture-{i}.png').convert('RGB'))[44:476]; k = SIDE[side][2]
    h = STOREY; w = tiles * k; part = round(tiles * 80 * len(a) / h); a = scaled(dry(a[:, x0:x0 + part]), w, h)
    flat(side, p, u, u + tiles, .56, y, y + ST, P, a, 1.25); m = a[::-1].astype(np.float32); m = gaussian_filter(m, (7, 1.5, 0))
    m = np.dstack([m * 1.15, np.linspace(210, 0, h)[:, None] * np.clip(np.minimum(np.arange(m.shape[1]), np.arange(m.shape[1])[::-1]) / 25, 0, 1)]).clip(0, 255).astype(np.uint8)
    o = on_wall(side, p, u, .56, y); t = SIDE[side][0]; P.quad(o, (t[0] * tiles, 0, t[1] * tiles), (0, -h / UP, 0), m, 1, lift=9 if y == 0 else .8)


# ---- the lower city ----------------------------------------------------------------------------------------------
def lower_city(P, K):
    """What lies at the bottom: a whole city from so high that a quarter of its size is left, its avenues' traffic, a
    railway; nearer, the towers that carry ours, in the mist."""
    a = scaled(K.C[9000:12280, 8192:16384], 2048, 820).astype(np.float32)  # the live city's densest houses, clear of the squares
    a = gaussian_filter(a, (1.3, 1.3, 0))  # so much air between: softer than anything near, or it is a poster hung behind the fronts
    ox, oy = away(); v, u = (np.arange(H) + oy - 680) % 820, np.arange(W) + ox; u = np.where((u < 1850) & (u > -2000), (u - 860 + 185) % 2048, (u - 860) % 2048); a = a[np.ix_(v, u)]  # its brightest street falls between two towers; the seam is behind the front
    level(P, box4(-90, -90, 110, 190), DEEP, a * 2.6 + np.array([8, 8, 17]))
    on = np.abs(P.y - DEEP) < .01; P.glow[on] = lit(P.rgb[on]) * 1.5
    mx, ms = 13, 87; r = np.random.default_rng(11)  # its avenues: along x = mx, then x + z = ms, where the openings show them
    x, z = mapped(DEEP); d = np.where(x + z > ms + (x - mx), np.abs(x - mx), np.abs(x + z - ms) / R2); street = on & (d < .42)
    P.rgb[street] = np.where((d[street] > .36)[:, None], np.array([96, 74, 66]), np.array([26, 24, 32])); P.glow[street] = (9, 5, 4)
    for lane, c in ((-.25, (255, 214, 150)), (-.1, (255, 214, 150)), (.1, (255, 40, 30)), (.25, (255, 40, 30))):
        for q in np.arange(0, 90, .22):
            if r.random() < .35: continue
            q += r.uniform(-.1, .1); z = 120 - q; u = q - (120 - (ms - mx)); X, Z = (mx + lane, z) if u < 0 else (mx + lane * .7 + u * .5, ms - mx + lane * .7 - u * .5)
            a, b = (int(v) for v in at(X, DEEP, Z)); s = np.s_[b - 1:b + 1, a - 1:a + 2]
            if 9 < a < W - 9 and 9 < b < H - 9 and on[b, a]: P.rgb[s] = c; P.glow[s] = np.array(c) * 3
    viaduct(P, K, 83.5, DEEP + 1.9, .62, -4, 27, .27); haze(P, .26)
    with apart(K, 68):  # footbridges far below, from one bank's towers to the other's, each in more mist than the next: the void has its own depths
        n = len(P.lamps)
        for z, y, x0, x1 in ((110, .74, 19, 41), (84, .8, 30, 56), (38, .78, 76, 102)): bridge(P, K, z, DEEP * y, 2.2, x0, x1)
        haze(P, .3)
        for z, y, x0, x1 in ((104.5, .5, 19, 41), (90, .58, 26, 52), (23.5, .5, 87, 109)): bridge(P, K, z, DEEP * y, 2.2, x0, x1)
        del P.lamps[n:]  # their lamps would shine through the mist
    for u, w, back, top in ((1.6, 2.4, 9, -4), (9.2, 3.1, 8, -3.4), (24, 3, 9, -4), (31.5, 3.4, 8, -3)):  # behind the front along x + z = 121
        houses(P, K, 'F', (27 + (u - back) / R2, 94 - (u + back) / R2), [(w, [(V, 1.6), (B, 1.2)], top)])
    for z, w, back, top in ((108.6, 2.4, 7, -3.5), (103.4, 2.2, 8, -4.4)): houses(P, K, 'E', (27 - back, z), [(w, [(L, 1.6), (V, 1)], top)])
    with apart(K, 61):
        for z, back, top in ((108.6, 7, -3.5), (103.4, 8, -4.4)): flank(P, K, 27 - back, z, 1.6, DEEP, top * ST, [(L, 1)])
    haze(P, .34)


def haze(P, k):
    """The air between what is drawn so far and what comes before it."""
    P.rgb[P.hole] = (P.rgb * (1 - k) + np.array([34, 29, 46]) * k)[P.hole]; P.glow[P.hole] *= 1 - k * .55


def viaduct(P, K, z, y, wide, x0, x1, s=1.0):
    """A railway on arches, z its near side, y its deck, s its scale; its train on it."""
    L = x1 - x0; k = 80 / R2; w, h = round(L * k), round((y - DEEP) * UP); span = 2.5 * k * s; yy, xx = np.mgrid[:h, :w]; q = xx % span - span / 2
    r = span * .39; spring = r / k * UP + 26 * s; top = spring - np.sqrt(np.clip(1 - (q / r) ** 2, 0, 1)) * r / k * UP; hole = (np.abs(q) < r) & (yy > top)
    a = plate(w, h, (72, 72, 78)).astype(np.float32); a += np.array([190, 90, 30]) * (np.clip(yy / h, 0, 1) * np.exp(-((np.abs(q) - r) / (9 * s)) ** 2))[..., None]
    a[:2] = (120, 124, 130); a = np.dstack([a, ~hole * 255.]).clip(0, 255).astype(np.uint8)
    for back, light in ((wide, .4), (0, 1.1)): P.quad((x0, y, z - back), (L, 0, 0), (0, DEEP - y, 0), a, light)
    terrace(P, K, box4(x0, z - wide, x1, z), y, True)
    t = Image.open(f'{ART}/train.png').convert('RGB').transform((1024, 124), Image.QUAD, (0, 290, 0, 414, 1024, 409, 1024, 340), Image.BICUBIC)
    n = np.concatenate([scaled(np.asarray(t), 1024 / 124 * 1.1 * s * k, 1.1 * s * UP)] * 2, 1); l = n.shape[1] / k; X = x0 + L * .32
    P.quad((X, y + 1.1 * s, z - wide * .2), (l, 0, 0), (0, -1.1 * s, 0), n, 1.3, glow=.9); P.quad((X, y + 1.1 * s, z - wide * .85), (l, 0, 0), (0, 0, wide * .65), plate(300, 20, (58, 74, 76), 1.5), 1.1)


def canyon(P, K):
    K.awake = 1; lower_city(P, K); P.kept[P.hole] = P.depth[P.hole]; K.awake = .16  # the far city keeps its lights and colours, ours sleeps
    # the front along x = 27 from its south end; the block stands on it from z = 107 to 97; then the one along x + z = 121
    e, f = (27, 113), (27, 94); o = [-q * ST for q in (0, 1, 2, 3)]  # where a stretch over the void stops
    houses(P, K, 'E', e, [(3.3, 'technique', 0), (2.7, [(V, 1.6), (B, 1.1)], 0, o[2]), (2.6, 'nervures', 3), (4.4, 'nu', 3, o[1]), (1, 'nu', 2, o[1]), (2, 'lignes', 1), (3, [(B, 1), (L, 2)], 0, o[2])])
    houses(P, K, 'F', f, [(3.7, 'lignes', 0), (3.6, 'nervures', 0), (6.7, 'blocs', 0, o[1]), (4.0, [(V, 1.2), (B, 1.6), (V, 1.2)], 0), (4.6, 'lignes', 0, o[2]), (3, 'technique', 0), (4, 'nervures', 0), (6, 'blocs', 0, o[1]), (4, 'nervures', 0)])
    for s, p, us in (('E', e, (3.5, 9, 11.9, 18.6)), ('F', f, (7.7, 13.4, 18.4, 22, 29.9, 35.3))):  # the piers those stretches rest on
        for u in us:
            box(P, s, p, u - .3, u + .3, .02, DEEP, o[1], (40, 45, 52), -.6); q = quoins(K, round(.44 * SIDE[s][2]), o[1] - DEEP); flat(s, p, u - .22, u + .22, .04, DEEP, o[1], P, (q * (.8 if s == 'E' else 1.1)).clip(0, 255).astype(np.uint8), SIDE[s][3])
            if s == 'E': flat('S', (p[0] - .6, p[1] - u + .3), 0, .62, .01, DEEP, o[1], P, (q * 1.7).clip(0, 255).astype(np.uint8))  # its side, in the light
            for y in storeys(o[1], DEEP)[::2]: box(P, s, p, u - .38, u + .38, .16, y - .3, y, (56, 62, 69), -.6)
    for a, b, h, bays in ((22, 24, 1, [(L, 1)]), (24, 25, 2, [(L, 1)]), (25, 27, 3, [(V, 1)])): houses(P, K, 'S', (a, 107), [(b - a, bays, h)], 0)
    shops(P, K, (22, 107), 4.55, 17575)
    for x0, z0, h in ((22, 97, 1), (24, 99, 2), (25, 100, 3)): terrace(P, K, box4(x0, z0, 27, 107), h * ST)
    pier(P, K, 27, 107, DEEP, 3 * ST); fold(P, K, ('E', f), ('F', f), DEEP, 0)
    was = P.glow.copy()
    with apart(K, 62): flank(P, K, 27, 107, 1.1, DEEP, o[2], 'nervures'); flank(P, K, 27, 99, 1.6, DEEP, o[1], 'lignes')  # the towers' sides, under what hangs beside them
    P.lost = (was - P.glow).clip(0)  # the city's light they hide still fills the air around them
    # the great pieces: one of each, one or two to a screen, plain fronts between
    sunburst(K, P, 'E', e, 10.9, .55 * ST, 2.1)
    hologram(P, 9.7, -1.35 * ST, 2.2, 3.5); saucer(P, K, 27 + 27.4 / R2 + 1.2, 94 - 27.4 / R2 + 1.2, -1.2 * ST, 2.3); great(P, 'ventilateur', 'E', (27, 134), 7.4, -2.9 * ST, -.35 * ST, .8)
    for s, p, u0, u1, y in (('E', e, 3.6, 4.8, -1), ('F', f, 20, 21.2, -2)): balcony(P, s, p, u0, u1, y * ST + .12)
    for i, s, p, u, y, n in ((4, 'E', e, 7, 2.6, 2.8), (3, 'F', f, 2.7, -.5, 2.7), (10, 'F', f, 7.6, .1, 3), (6, 'F', f, 22.5, -.2, 2.6)): sign(P, K, i, s, p, u, y * ST, n)
    # the lower stretch, past the road: the same front goes on, the road's own bridge in lattice
    houses(P, K, 'E', (27, 134), [(5, [(L, 2), (G, .8), (V, 1.8)], 0), (4.4, [(B, 1), (L, 2.4), (V, 1.4)], 0), (4.6, [(L, 2.4), (G, .7), (V, 1.5)], 0)])
    wall(P, K, 'E', (27, 120), 0, [(7, [(L, 2.4), (G, .8), (L, 2), (B, 1.8)], 0)])  # under the road
    sign(P, K, 9, 'E', (27, 134), 10.4, -.6 * ST, 3); bridge(P, K, 118.6, -.05, 2.8, top=False)
    for i, q in enumerate((('F', f, 4.1, 2.8, 1.5, -.6 * ST, 'blocs'), ('F', f, 36.2, 3, 1.3, -1.5 * ST, 'lignes'), ('E', e, .4, 2.5, 1.3, -.8 * ST, 'nervures'))):  # towers before the fronts, where nothing else stands
        with apart(K, 70 + i): tower(P, K, *q)
    # two footbridges, far from the road and from each other
    bridge(P, K, 100.4, -1.25 * ST, 2.6)
    with apart(K, 63): landing(P, K, 27, 100.4, -1.25 * ST, 2.6); steps(P, NX, 100.4, -1.25 * ST, 1.7)
    bridge(P, K, 82.5, -1.7 * ST, 2.8, 121 - 82.5 - 1.4, 136 - 82.5 + 1)
    with apart(K, 67): portal(P, K, 16.26, -1.7 * ST, 4.6); steps(P, 136 - 82.5 + .9, 82.5, -1.7 * ST, 1.9, 8.2, 20)
    # what keeps people off the void, on both banks and along the road's bridge
    A, F, M = 'glass', 'field', 'solid'; c = NS - NX
    rails(P, 'E', (27, 113), 5.9, [A, A]); rails(P, 'E', (27, 97), 3, [M]); rails(P, 'F', f, 27, [A, A, M, F, A, A, M, F])
    rails(P, 'E', (NX, 113), 113 - c, [A, F, A, M]); rails(P, 'F', (NX, c), 4 * R2, [A, F]); rails(P, 'E', (45, 95), 4, [M]); rails(P, 'F', (45, 91), 10.6, [A, A, F]); rails(P, 'F', (45 + 13.4 / R2, 91 - 13.4 / R2), 11 * R2 - 13.4, [M]); rails(P, 'S', (56, 80), 4, [A]); rails(P, 'F', (60, 80), 10 * R2 - 6, [A, F])  # none across the great bridge
    rails(P, 'S', (27, 113), NX - 27, [M, F, M]); rails(P, 'S', (27, 120), NX - 27, [M, F, M]); rails(P, 'E', (27, 134), 14, [A, M, A, F]); rails(P, 'E', (NX, 134), 14, [A, F, A, M])
    for n, x, z in (('clim-grande', 26, 101.6), ('cuve-ventilateur', 26, 103.4), ('clim-basse', 26.1, 106)): piece(P, K, n, x, 3 * ST, z)
    piece(P, K, 'antennes', 25.7, 3 * ST, 104.9)


def main(out, mosaic, frontal, drawn, elements, dress=canyon):
    global ART
    ART = f'{drawn}/../mistral-artefacts'; K = Kit(mosaic, frontal, drawn, elements); P = Picture(); lay_ground(P, K); K.paving = ground(K, SLABS[::-1], 5, 6, True) * 1.55
    dress(P, K); hang_lamps(P)
    Image.fromarray(finish(P).clip(0, 255).astype(np.uint8)).save(out)


if __name__ == '__main__':
    main(*sys.argv[1:])
