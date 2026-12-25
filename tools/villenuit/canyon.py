"""The newer city's canyon painted with the live city's own pieces: a picture seen from the game's fixed camera, for
tiles.py. Every wall is a plane in the map, dressed bay by bay, storey by storey, at the live city's scale:
STOREY pixels a storey at 80 pixels per tile, whatever its depth.

  python3 canyon.py <out.png> <mosaic.png> <frontal paintings dir> <drawn pieces dir> <elements dir>
Needs numpy, scipy; kit.py says how walls are straightened.
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, grey_dilation, grey_opening, zoom
import kit

HERE = os.path.dirname(os.path.abspath(__file__))
W, H, CX, CY = 3072, 2048, -50.5, -54.5      # the picture's size and centre in painting space
C35, S35, R2 = np.cos(np.radians(35)), np.sin(np.radians(35)), np.sqrt(2)
STOREY = 94                                  # pixels: 1.434 tiles
UP = 80 * C35                                # pixels per tile of height
ST = STOREY / UP


def look(kind):
    """Which canyon: 'actuel', 'profond' or 'large' (deep and wide), three proposals until one is chosen. FULL storeys
    keep the live city's scale down the void, then each is drawn smaller than the one over it (SHRINK), the eye reads
    depth; BELOW: its floor is the live city itself, seen from far above. The near front stands along x = NX, x + z = NS."""
    global FULL, SHRINK, BELOW, NX, NS, DEEP
    BELOW = kind != 'actuel'; NX, NS = (41, 140) if kind == 'large' else (37, 135)
    FULL, SHRINK = {'actuel': (2, [.86, .74, .64, .55, .47, .4, .34, .29, .25, .22, .2, .2, .2]),
                    'profond': (1, [.8, .62, .48, .37, .29, .22, .17, .13, .1, .08, .07]),
                    'large': (1, [.86, .74, .63, .54, .46, .39, .33, .27, .22, .18, .14, .11, .09])}[kind]
    DEEP = -(FULL + sum(SHRINK)) * ST


look(os.environ.get('VILLENUIT_CANYON', 'actuel'))
# a face's name: which way it runs, left to right on screen; its normal; pixels per tile along it; its light
SIDE = {'S': ((1, 0), (0, 1), 80 / R2, 1.15), 'E': ((0, -1), (1, 0), 80 / R2, .95), 'F': ((1 / R2, -1 / R2), (1 / R2, 1 / R2), 80, 1.0)}
rng = np.random.default_rng(7)


def at(x, y, z):
    return ((x - z) / R2 - CX) * 80 + W / 2, (CY - (y * C35 - (x + z) / R2 * S35)) * 80 + H / 2


def nearness(x, y, z):
    return (x + z) * C35 / R2 + y * S35


class Picture:
    def __init__(self):
        self.rgb = np.zeros((H, W, 3), np.float32); self.glow = np.zeros((H, W, 3), np.float32)
        self.depth = np.full((H, W), -1e9, np.float32); self.y = np.zeros((H, W), np.float32); self.lamps = []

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
        self.C = load(mosaic); self.used = {}; self.elements = elements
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
    return np.concatenate(rows)


def ledge(w):
    """A string course over the joint of two pieces: a lit top edge, a body, the shadow under it."""
    prof = np.array([[70, 78, 84], [96, 104, 108], [74, 80, 84], [58, 60, 62], [46, 47, 50], [36, 36, 39], [16, 16, 18]], np.float32) * .85
    n = gaussian_filter(rng.normal(0, 1, (len(prof), w)), (0, 6)); n = n / (n.std() + 1e-6) * .16
    rust = np.clip(gaussian_filter(rng.normal(0, 1, w), 14) * 30, 0, 1)[None, :, None]
    a = prof[:, None] * (1 + n[..., None]); return (a * (1 - rust * .5) + a * np.array([1.35, .8, .55]) * rust * .5).clip(0, 255).astype(np.uint8)


def front(K, side, w, n, bays):
    """A house's front: `bays` = [(kind, share)], one piece of wall per bay, a ledge at every storey."""
    xs = np.round(np.cumsum([0] + [b[1] for b in bays]) / sum(b[1] for b in bays) * w).astype(int)
    out = np.zeros((n * STOREY, w, 3), np.uint8)
    for (kind, _), a, b in zip(bays, xs, xs[1:]):
        e = np.minimum(np.arange(b - a), np.arange(b - a)[::-1])  # each bay sits back a little between its pilasters
        out[:, a:b] = column(K, side, b - a, n, kind) * np.clip(.5 + e / 14, 0, 1)[None, :, None]
        if kind not in ('shaft', 'duct'):
            for s in range(1, n): l = ledge(b - a); y = s * STOREY - 3; out[y:y + len(l), a:b] = l
    return out, xs


def plate(w, h, base=(47, 53, 58), run=7):
    """Plain weathered metal, for the small parts in relief."""
    n = gaussian_filter(rng.normal(0, 1, (h + 40, w + 40)), (run, 1.5 if run > 2 else 9))[20:-20, 20:-20]; n = (n - n.mean()) / (n.std() + 1e-6)
    rust = np.clip(gaussian_filter(rng.normal(0, 1, (h, w)), (9, 5)) * 9 - .35, 0, 1)[..., None]
    a = np.array(base, np.float32) * (1 + n[..., None] * (.16 if run > 2 else .1) + rng.normal(0, .035, (h, w, 1)))
    return (a * (1 - rust * .7) + np.array([72, 42, 24]) * rust * .7).clip(0, 255).astype(np.uint8)


def shade(w, h, top, bottom):
    a = np.zeros((h, w, 4), np.uint8); a[..., 3] = np.linspace(top, bottom, h)[:, None].clip(0, 150); return a


def storeys(y1, y0):
    """The heights where a storey ends, from y1 down to y0, closer and closer down the void."""
    ys = [y for y in np.arange(y1, max(y0, -FULL * ST) - .01, -ST)]
    if y0 < -FULL * ST: ys += list(-(FULL + np.cumsum(SHRINK)) * ST)
    return [y for y in ys if y > y0 + .01]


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
    a = scaled(kit.tone(K.src['angle'][206:574, 441:587], K.ref), w, 368 * w / 146 * C35).astype(np.float32)
    return np.concatenate([a] * (int(tall * UP / len(a)) + 2))[:round(tall * UP)]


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
        m = zoom(np.random.default_rng(50 + i).random((9, 12)), (H / 9, W / 12), order=3)[:H, :W]
        w = (np.clip(e * 2.2, 0, 1) ** 2 * np.exp(9 * m))[..., None].astype(np.float32)
        tot += K.C[(wy + fy).round().astype(int), (wx + fx).round().astype(int)] * w; ws += w
    return tot / (ws + 1e-6)


def mapped(y):
    """Where on the map each pixel falls, on the level y."""
    yy, xx = np.mgrid[:H, :W]; a = ((xx + .5 - W / 2) / 80 + CX) * R2; b = ((yy + .5 - H / 2) / 80 - CY + y * C35) / S35 * R2
    return (a + b) / 2, (b - a) / 2


def lay_ground(P, K):
    x, z = mapped(0)
    # the two fronts' plan, straight where the map's tiles make a stair
    P.hole = (x > 27) & (x + z > 121) & ((x < NX) | (x + z < NS)) & ((z < 113) | (z > 120))
    slabs, road = ground(K, SLABS, 5, 6, True) * 1.25, ground(K, ROAD, 2, 3, False) * 1.15
    d, along = np.full((H, W), 99.), np.zeros((H, W))
    for s in json.load(open(os.environ.get('VILLENUIT_MAP', f'{HERE}/viaduc.json')))['streets']:
        for turn in (0, 1):
            pts = [(128 - a, 128 - b) if turn else (a, b) for a, b in s['points']]
            for (ax, az), (bx, bz) in zip(pts, pts[1:]):
                l = np.hypot(bx - ax, bz - az); tx, tz = (bx - ax) / l, (bz - az) / l; half = s['width'] * .375
                u = (x - ax) * tx + (z - az) * tz; q = np.abs((z - az) * tx - (x - ax) * tz) + 99 * ((u < 0) | (u > l))
                d = np.minimum(d, np.minimum(q, np.minimum(np.hypot(x - ax, z - az), np.hypot(x - bx, z - bz))) - half); along[(q < .055) & (u % 2 < 1)] = 1
    g = np.where((d < 0)[..., None], road, slabs); kerb = np.abs(d) < .13; g[kerb] = slabs[kerb] * 1.5; g[(d > -.3) & (d < -.13)] *= .6
    worn = gaussian_filter(np.random.default_rng(3).random((H, W)), 2); mk = (along > 0) & (d < -1)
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
    """A row of houses in one plane. houses: [(tiles, bays, storeys above `top`)]. Pilasters stand between their bays."""
    k = SIDE[side][2]; u = 0.0; out = []; foot = DEEP if foot is None else foot
    for tiles, bays, up in houses:
        y1 = top + up * ST; w = round(tiles * k); m = round((y1 - max(foot, -FULL * ST)) / ST); a, xs = front(K, side, w, m, bays)
        for z_ in SHRINK if foot < -FULL * ST else ():  # more and smaller bays as it goes down
            b = [front(K, side, round(w / z_), 1, bays * round(1 / z_))[0]]; a = np.concatenate([a, scaled(b[0], w, STOREY * z_)])
        flat(side, p, u, u + tiles, 0, max(foot, DEEP), y1, P, a, SIDE[side][3])
        for x in xs[1:-1]: box(P, side, p, u + x / k - .09, u + x / k + .09, .13, max(foot, -FULL * ST) if BELOW else foot, y1, (50, 55, 60))
        out.append((u, u + tiles, y1, [u + x / k for x in xs])); u += tiles
    return out


def houses(P, K, side, p, row, foot=None):
    """A row of houses, each under its cornice."""
    for (u0, u1, y1, _), h in zip(wall(P, K, side, p, 0, row, foot), row):
        cornice(P, side, p, u0, u1, y1)
        if u1 - u0 > 2 and foot is None: cornice(P, side, p, u0, u1, y1 - (FULL + (2 if h[2] else 0)) * ST + .1, .7)


def sign(P, K, i, side, p, u, y, storeys):
    """A great vertical sign standing out of the wall on its brackets; its picture as drawn, never turned round."""
    f, x0, x1, y0, y1 = SIGNS[i]; h = storeys * ST; w = (x1 - x0) / (y1 - y0) * h
    for v in (.12, .5, .88): box(P, side, p, u + w * .4, u + w * .6, .42, y - h * v - .05, y - h * v + .05, (40, 42, 46))
    box(P, side, p, u, u + w, .5, y - h, y, (24, 24, 28), .36)
    a = scaled(dry(K.src[f][y0:y1, x0:x1]), w * SIDE[side][2], h * UP).astype(np.float32) * 1.12
    flat(side, p, u, u + w, .51, y - h, y, P, a.clip(0, 255).astype(np.uint8), glow=1.15)


RAIL = .44  # tiles: under a soldier's knees on screen


def rail(P, side, p, u0, u1, kind):
    """One stretch of what keeps people off the void: 'bars', 'wall' (low, concrete), 'pipes' or 'neon'. Seen, not felt:
    the tiles behind it stay free. blockout.py raises the same strip, so a unit behind it is covered."""
    t, n, k, light = SIDE[side]; w = max(4, round((u1 - u0) * k)); h = round(RAIL * UP)
    if kind in ('wall', 'neon'):
        top = RAIL * (.85 if kind == 'wall' else .62); box(P, side, p, u0, u1, .06, 0, top, (44, 49, 54), -.12)
        flat(side, p, u0, u1, .07, top - .03, top, P, thread(w, (120, 128, 134)))
        for u in np.arange(u0 + .9, u1 - .1, 1.1): flat(side, p, u, u + .05, .07, 0, top, P, plate(4, h, (20, 22, 25)))
        if kind == 'neon':
            c = [(40, 235, 225), (255, 50, 140), (255, 120, 40)][int(rng.integers(3))]; flat(side, p, u0 + .1, u1 - .1, .09, top - .14, top - .07, P, np.full((3, w, 3), c, np.uint8), glow=1.1)
            flat(side, p, u0, u1, .06, top, RAIL, P, railing(w, max(6, h - round(top * UP)), 26))
    elif kind == 'bars':
        box(P, side, p, u0, u1, .05, 0, .07, (52, 56, 60), -.05); a = railing(w, h, 9); a[..., :3] = (a[..., :3] * .95).astype(np.uint8); flat(side, p, u0, u1, .04, 0, RAIL, P, a, light)
    else:
        a = np.zeros((h, w, 4), np.uint8)
        for y, c in ((2, (118, 74, 46)), (h // 2 + 1, (70, 84, 88))):
            m = min(8, h // 3); a[y:y + m, :, :3] = np.array(c) * (1.35 * np.sin(np.linspace(.5, 2.9, m)) ** .8)[:, None, None]; a[y:y + m, :, 3] = 255
            for x in range(20, w, 74): a[max(0, y - 1):y + m + 1, x:x + 5] = (*[q // 2 for q in c], 255)
        for x in range(8, w, 48): a[2:, x:x + 4] = (46, 48, 52, 255)
        flat(side, p, u0, u1, .05, 0, RAIL, P, a, light)
    for u in (u0, u1 - .1): box(P, side, p, u, u + .1, .1, 0, RAIL + .07, (62, 67, 72), -.06)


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


def bridge(P, K, z, y, wide, x0=27, x1=None, top=True, small=1.0):
    """A covered footbridge right across: a paved top with guard rails and lamps, a lit gallery, a lattice girder under
    it with lamps hung below, its shadow on the wall it leaves. top=False: only its side, under a road. `small`: its
    scale, as the storeys' at its depth."""
    x1 = x1 or NX; L = x1 - x0; k = 80 / R2; w = round(L * k / small); zf = z + wide / 2
    g = K.src['sous-passerelle'][243:374, 226:852]; g = scaled(g, 626 * .86 / C35 / R2, 131 * .86); h1 = len(g) / UP * small
    g = (np.concatenate([g] * (w // g.shape[1] + 2), 1)[:, :w] * np.array([.88, .74, .66])).clip(0, 255).astype(np.uint8)
    pane = 48 * .86 / C35 / R2; g = g.astype(np.float32)
    for i in range(int(w / pane) + 1):  # its panes, not all lit, none alike
        q = np.s_[round(len(g) * .22):round(len(g) * .6), round(i * pane):round((i + 1) * pane)]; warm = g[q][..., :1] > 110
        g[q] = np.where(warm, g[q] * (np.array([.16, .2, .3]) if rng.random() < .34 else np.array([.86, .86, .8]) * rng.uniform(.6, 1)), g[q])
    g = scaled(g.clip(0, 255).astype(np.uint8), L * k, h1 * UP); flat('E', (27, zf), 0, wide, .15, y - h1 - 3.2, y - h1 - .2, P, shade(4, 60, 190, 0))
    gh = 1.05 * small; b = Image.new('RGBA', (w * 2, round(1.05 * UP) * 2)); d = ImageDraw.Draw(b); X, Y = b.size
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
            P.quad((x0, y + .62 * small, z + s * (wide / 2 - .03)), (L, 0, 0), (0, -.62 * small, 0), railing(w, round(40 * small), round(19 * small)))
            for i in range(int(L / 2.4)): P.lamps.append((x0 + 1.4 + i * 2.4, y, z + s * (wide / 2 - .06), 1.05 * small))
    for i in range(int(L / 2.6)): P.lamps.append((x0 + 1.7 + i * 2.6, y - h1 - gh, zf - .1, -.14))


def shops(P, K, p, tiles, x):
    """A row of the live city's low shops at the foot of a wall along x, with the wet ground before it."""
    a = kit.wall(K.C, 'S', x, x + round(tiles * SIDE['S'][2]), 17600, 6094, 6330); h = 78
    flat('S', p, 0, tiles, .1, 0, h / UP, P, a[:h], 1.05)
    g = np.dstack([a[h:], (np.linspace(1.6, 0, len(a) - h).clip(0, 1)[:, None] * (np.minimum(np.arange(a.shape[1]), np.arange(a.shape[1])[::-1]) / 40).clip(0, 1) * 255).astype(np.uint8)])
    P.quad((p[0], 0, p[1]), (tiles, 0, 0), (0, -(len(a) - h) / UP, 0), g, 1.15, lift=9)


def terrace(P, K, outline, y, deck=False):
    """A roof: worn sheet over the live slabs, rust, puddles, a parapet along its edges.
    outline: its convex plan. deck: a footbridge, without the parapet."""
    n = lambda s, k: gaussian_filter(np.random.default_rng(int(k + abs(y) * 10)).random((H, W)), s); a, b = n(14, 1), n(5, 2); rust = np.clip((a - a.mean()) / a.std() * .5 + (b - b.mean()) / b.std() * .3 - .1, 0, 1)[..., None]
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
    a = np.asarray(Image.open(f'{K.elements}/{name}.png')); a = a[:, ::-1] if flip else a; h, w = a.shape[:2]; cx, cy = at(x, y, z)
    X, Y = int(cx - w / 2), int(cy - h + w * .28)
    if X < 30 or Y < 9 or X + w + 30 > W or Y + h + 20 > H: return  # off the picture
    s = np.s_[Y - 9:Y + h + 20, X - 30:X + w + 30]; yy, xx = np.mgrid[s]
    sh = np.exp(-(((xx - cx - 8) / (w * .55)) ** 2 + ((yy - cy) / (w * .33)) ** 2) * 1.6) * .75; P.rgb[s] *= np.where(np.abs(P.y[s] - y) < .05, 1 - sh, 1)[..., None]
    s = np.s_[Y:Y + h, X:X + w]; al = a[..., 3:] / 255 * (P.depth[s] < nearness(x, y, z) + .6)[..., None]; P.rgb[s] = P.rgb[s] * (1 - al) + a[..., :3] * 1.15 * al


def finish(P):
    """Mist down the void, the light that windows and neon throw around them, the wet ground that gives it back."""
    e = P.glow; near, mid, far = (gaussian_filter(e, (r, r, 0)) for r in (5, 26, 85))
    img = P.rgb + (near * .22 + mid * .55 + far * .75) * np.minimum(P.rgb / 60 + .25, 1.6) * .8
    wet = (P.y == 0) & ~P.hole; ripple = .6 + .8 * gaussian_filter(np.random.default_rng(8).random((H, W)), (1.2, 4))
    img += gaussian_filter(np.roll(e, 70, 0), (55, 7, 0)) * (wet * ripple * .5)[..., None]
    drift = zoom(np.random.default_rng(5).random((14, 20)), (H / 14, W / 20), order=3)[:H, :W, None]
    down = np.clip(P.y / DEEP, 0, 1)[..., None]; img *= 1 - (.32 if BELOW else .5) * np.clip(down * 1.5, 0, 1)
    f = (np.clip((down - .42) / .58, 0, 1) ** 1.3 * (.66 + .34 * drift)).clip(0, .94) if not BELOW else (np.clip((down - .3) / .7, 0, 1) ** 1.6 * (.2 + .42 * drift)).clip(0, .6)  # mist at the very bottom only
    img = img * (1 - f) + (np.array([47, 31, 58], np.float32) + far * .8 + mid * .15) * f + e * f * .28
    return np.where(img < 140, img, 140 + (img - 140) * .48)  # the game adds its own glow over the brightest


V, B, G, L, D = 'win', 'blind', 'shaft', 'live', 'duct'


def tower(P, K, x, z, w, top, small):
    """A tower of the lower city: its roof and its two walls, at the scale of its depth."""
    a = [front(K, q, round(w * 80 / R2 / small), max(1, round((top - DEEP) / ST / small)), [(L, 1), (V, 1)])[0] for q in 'SE']
    for q, p, t in zip('SE', ((x, z + w), (x + w, z + w)), a): flat(q, p, 0, w, 0, DEEP, top, P, scaled(t, w * 80 / R2, (top - DEEP) * UP), SIDE[q][3])
    terrace(P, K, box4(x, z, x + w, z + w), top)


def lower_city(P, K):
    """The canyon's floor: the live city from four times as high, and its traffic."""
    a = scaled(K.C[9000:12280, 8192:16384], 2048, 820).astype(np.float32)  # its densest houses, clear of the squares
    level(P, box4(0, 60, 80, 160), DEEP, np.roll(np.tile(a, (3, 2, 1))[:H, :W], (680, 860), (0, 1)) * 2.1 + np.array([10, 9, 20]))
    on = np.abs(P.y - DEEP) < .01; on &= P.hole; P.glow[on] = lit(P.rgb[on]) * 1.3
    mx, ms = 27 + (NX - 27) * .16, 121 + (NS - 121) * .17;  # where the banks above let it be seen
    r = np.random.default_rng(11)
    x, z = mapped(DEEP); d = np.where(x + z > ms + (x - mx), np.abs(x - mx), np.abs(x + z - ms) / R2); street = on & (d < .62)
    P.rgb[street] = np.where((d[street] > .54)[:, None], np.array([96, 74, 66]), np.array([44, 40, 54])); P.glow[street] = (16, 9, 5)
    for lane, c in ((-.3, (255, 214, 150)), (.3, (255, 40, 30))):
        for q in np.arange(0, 60, .2):
            if r.random() < .3: continue
            q += r.uniform(-.1, .1); z = 134 - q; u = q - (134 - (ms - mx)); X, Z = (mx + lane, z) if u < 0 else (mx + lane * .7 + u * .5, ms - mx + lane * .7 - u * .5)
            a, b = (int(v) for v in at(X, DEEP, Z)); s = np.s_[b - 1:b + 1, a - 1:a + 2]
            if 9 < a < W - 9 and 9 < b < H - 9 and on[b, a]: P.rgb[s] = c; P.glow[s] = np.array(c) * 2.2


def canyon(P, K):
    # the front along x = 27 from its south end; the block stands on it from z = 107 to 97; then the one along x + z = 121
    e, f = (27, 113), (27, 94)
    houses(P, K, 'E', e, [(3.3, [(L, 2.4), (G, .9)], 0), (2.7, [(V, 1.6), (B, 1.1)], 0), (7, [(L, 2.7), (G, .9), (V, 1.7), (L, 1.7)], 3), (1, [(L, 1)], 2), (2, [(L, 1.3), (G, .7)], 1), (3, [(B, 1), (L, 2)], 0)])
    houses(P, K, 'F', f, [(3.4, [(V, 1.7), (G, .7), (B, 1)], 0), (4.6, [(D, 1), (V, 2), (V, 1.6)], 0), (3.4, [(B, 1.2), (G, .7), (V, 1.5)], 0), (5.4, [(V, 1.6), (B, 1.4), (G, .8), (V, 1.6)], 0), (4.2, [(V, 2), (D, 1), (V, 1.2)], 0), (5, [(B, 1.2), (V, 2), (V, 1.8)], 0), (6, [(V, 1.7), (G, .8), (V, 1.7), (B, 1.4)], 0)])
    for a, b, h, bays in ((22, 24, 1, [(L, 1)]), (24, 25, 2, [(L, 1)]), (25, 27, 3, [(V, 1)])): houses(P, K, 'S', (a, 107), [(b - a, bays, h)], 0)
    shops(P, K, (22, 107), 4.55, 17575)
    for x0, z0, h in ((22, 97, 1), (24, 99, 2), (25, 100, 3)): terrace(P, K, box4(x0, z0, 27, 107), h * ST)
    pier(P, K, 27, 107, DEEP, 3 * ST); fold(P, K, ('E', f), ('F', f), DEEP, 0)
    for s, p, u0, u1, y in (('E', e, 3.5, 4.9, -1), ('E', e, 9.75, 11.2, 1), ('E', e, 9.75, 11.2, -1), ('E', e, 17.2, 18.8, -1), ('F', f, 4.7, 6.2, -1), ('F', f, 13.4, 14.8, -2), ('F', f, 17.2, 18.6, -1)): balcony(P, s, p, u0, u1, y * ST + .12)
    for i, s, p, u, y, n in ((4, 'E', e, 8.65, 2.6, 3.2), (8, 'E', e, 14.7, .5, 3.2), (1, 'E', e, 1.9, -.5, 2.6), (3, 'F', f, 1.75, -.5, 2.7), (10, 'F', f, 7.5, -.4, 3.2), (6, 'F', f, 14.9, -.5, 3)): sign(P, K, i, s, p, u, y * ST, n)
    # the lower stretch, past the road: the same front goes on, the road's own bridge in lattice
    houses(P, K, 'E', (27, 134), [(5, [(L, 2), (G, .8), (V, 1.8)], 0), (4.4, [(B, 1), (L, 2.4), (V, 1.4)], 0), (4.6, [(L, 2.4), (G, .7), (V, 1.5)], 0)])
    wall(P, K, 'E', (27, 120), 0, [(7, [(L, 2.4), (G, .8), (L, 2), (B, 1.8)], 0)])  # under the road
    sign(P, K, 9, 'E', (27, 134), 10.4, -.6 * ST, 3); bridge(P, K, 118.6, -.05, 2.8, top=False)
    bridge(P, K, 107.4, -1.25 * ST, 2.8); bridge(P, K, 82.4, -1.7 * ST, 2.8, 121.1 - 82.4 - 1.4, NS + 2.5 - 82.4)
    if not BELOW:  # two more far below, the void left open between
        bridge(P, K, 97.6, -3.9 * ST, 1.4, small=.5); bridge(P, K, 88.6, -3.3 * ST, 1.5, 121.1 - 88.6 - .7, NS + 2.5 - 88.6, small=.52)
    else:
        lower_city(P, K)
        # x, z, width, how far down its roof stands (1: the floor), scale
        for x, z, w, down, small in ((28.2, 100.6, 1.5, .6, .26), (NX - 5, 96.2, 1.2, .74, .16), (30.4, 93, 1.3, .68, .2), (NX - 2.6, 100.4, 1, .82, .12), (40, 80.2, 1.2, .7, .18), (47, 74.2, 1.5, .6, .24)): tower(P, K, x, z, w, down * DEEP, small)
        for z, down, wide, small in ((100, .76, .7, .2), (95.6, .87, .45, .12), (88.2, .56, 1.1, .34), (85.4, .85, .45, .12)): bridge(P, K, z, down * DEEP, wide, max(27, 121.1 - z - .7), max(NX, NS + 2.5 - z), small=small)
    # what keeps people off the void, on both banks and along the road's bridge
    A, M, T, N = 'bars', 'wall', 'pipes', 'neon'; c = NS - NX
    rails(P, 'E', (27, 113), 5.9, [M, A]); rails(P, 'E', (27, 97), 3, [T]); rails(P, 'F', f, 27, [N, A, M, T, A, N, M, A])
    rails(P, 'E', (NX, 113), 113 - c, [A, N, M, T]); rails(P, 'F', (NX, c), 25, [M, A, T, N, A, M, A])
    rails(P, 'S', (27, 113), NX - 27, [N, A, N]); rails(P, 'S', (27, 120), NX - 27, [A, N, A]); rails(P, 'E', (27, 134), 14, [A, M, T, A]); rails(P, 'E', (NX, 134), 14, [M, A, N, T])
    for n, x, z in (('clim-grande', 26, 101.6), ('cuve-ventilateur', 26, 103.4), ('cheminee', 25.6, 104.8), ('clim-basse', 26.1, 106)): piece(P, K, n, x, 3 * ST, z)


def main(out, mosaic, frontal, drawn, elements, dress=canyon):
    K = Kit(mosaic, frontal, drawn, elements); P = Picture(); lay_ground(P, K); K.paving = ground(K, SLABS[::-1], 5, 6, True) * 1.55
    dress(P, K); hang_lamps(P)
    Image.fromarray(finish(P).clip(0, 255).astype(np.uint8)).save(out)


if __name__ == '__main__':
    main(*sys.argv[1:])
