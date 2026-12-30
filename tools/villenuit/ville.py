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
from scipy.ndimage import distance_transform_edt, gaussian_filter, grey_dilation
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
    h = np.where(on, h, 0)
    tip = (CORNERS[j, i].max(-1) - CORNERS[j, i].min(-1) > .01) & (cut < 0)
    for o, d, e, half, k0, k1, top, low in SLANTS:  # the tiles make a stair of a slanted ramp's sides and ends: one even slope instead
        k, v = (x - o[0]) * d[0] + (z - o[1]) * d[1], (x - o[0]) * e[0] + (z - o[1]) * e[1]; by = (k > k0 - .7) & (k < k1 + .7)
        h = np.where((np.abs(v) < half + CHEEK[0]) & by, top + (low - top) * np.clip((k - k0) / (k1 - k0), 0, 1), np.where((np.abs(v) < half + .8) & by & tip, low, h))  # past its thin cheeks, the tips of its tiles are the floor below
    return h


CHEEK = .25, .08  # a slanted ramp's cheek: its width, its height over the flight; low and thin, the tiles beside it stay in sight (blockout.py `slanted_ramp`)
SLANTS = []  # the slanted ramps: middle, downhill, across, half width, where the slope starts and ends along it, its heights


def slants():
    out = []
    for t in [t for t in json.load(open(MAP))['terrain'] if t['shape'] == 'ramp' and len(t['up']) == 2]:
        for turn in (0, 1):
            d = (-1 if 'E' in t['up'] else 1, -1 if 'S' in t['up'] else 1); o = (t['at'][0] + .5, t['at'][1] + .5)
            if turn: d, o = (-d[0], -d[1]), (N - o[0], N - o[1])
            d = (d[0] / R2, d[1] / R2); k = np.arange(-1.6, 6.4, .02); h = high(o[0] + d[0] * k, o[1] + d[1] * k); top, low = h.max(), h.min(); inner = k[(h < top - .01) & (h > low + .01)]
            out.append((o, d, (-d[1], d[0]), (max(1, (t['width'] * 707 + 500) // 1000) + .1) / R2, inner[0], inner[-1], top, low))
    return out


SLANTS += slants()


def on_slant(x, z, wide=.8):
    on = np.zeros(np.shape(x), bool)
    for o, d, e, half, k0, k1, _, _ in SLANTS: k, v = (x - o[0]) * d[0] + (z - o[1]) * d[1], (x - o[0]) * e[0] + (z - o[1]) * e[1]; on |= (np.abs(v) < half + wide) & (k > k0 - .7) & (k < k1 + .7)
    return on


def raised(P):
    """The plateaus and the ramps up to them."""
    x, z = c.mapped(0); i, j = np.floor(x).astype(int).clip(0, N - 1), np.floor(z).astype(int).clip(0, N - 1); d0 = P.depth.copy()
    for y in (1.25, 2.5):
        x, z = c.mapped(y); on = np.abs(high(x, z) - y) < .01; d = nearness(x, y, z); on &= d > P.depth
        if not on.any(): continue
        upper = y > 2; t = np.roll(P.slabs, -round(y * UP), 0) * (np.array([1.27, 1.3, 1.28]) if upper else np.array([.78, .89, 1.02]))  # the upper plateau pale and neutral, the one below dark and blue
        m = 1.5 if upper else 3; a, b = np.abs((x + 2) % (2 * m) - m), np.abs((z + 2) % (2 * m) - m)  # and its plates half as large
        seam = np.minimum(m - a, m - b); t[seam < .05] *= .55 if upper else .35; t[(seam >= .05) & (seam < .085)] *= 1.15 if upper else 1.5  # great plates, their joints in the light
        if upper:  # the edge of it: the floor below in its shade, a wide steel kerb all along but at the ramps' heads
            soft = fittings(t, x, z)
            low = (P.y == 1.25) & (P.walk == P.depth) & ~on; P.rgb[low] *= (1 - .55 * np.exp(-distance_transform_edt(~on) / 42))[low][:, None]
            e = distance_transform_edt(on | on_slant(x, z, .4)); band = (e >= 41) & (e < 150); t[band] = (soft * np.array([1.12, 1.08, .98]) * np.where(((x * 2) % 1 < .08) | ((z * 2 + .5 * (np.floor(x * 2) % 2)) % 1 < .08), .4, .92)[..., None])[band]; t[(e >= 150) & (e < 158)] = soft[(e >= 150) & (e < 158)] * 1.55; t[(e >= 158) & (e < 165)] *= .4  # within the kerb, a border of small setts to walk on
            steel = t.mean(-1, keepdims=True) * np.array([1.5, 1.6, 1.68]); kerb = e < 34; t[kerb] = steel[kerb]; t[kerb & (x / 1.5 % 1 < .025)] *= .4; t[(e >= 34) & (e < 41)] *= .3; t[(e >= 28) & (e < 34)] *= 1.35; t[e < 5] = (138, 147, 152)
        else: gone = ~on; rim = grey_dilation(gone.astype(np.uint8), size=(15, 15)) > gone; thin = grey_dilation(gone.astype(np.uint8), size=(3, 3)) > gone; t[rim] *= .62; t[grey_dilation(gone.astype(np.uint8), size=(9, 9)) > gone] *= 1.9; t[thin] = (104, 112, 118)
        P.rgb[on] = t[on]; P.depth[on] = d[on]; P.y[on] = y; P.walk[on] = d[on]
    slope = (CORNERS.max(-1) - CORNERS.min(-1) > .01) & (CUT < 0); y = np.full(x.shape, 1.25)
    if not slope.any(): return
    for _ in range(14): x, z = c.mapped(y); y = np.where((x > 0) & (z > 0) & (x < N) & (z < N), high(x, z), 1.25)
    x, z = c.mapped(y); i, j = np.floor(x).astype(int), np.floor(z).astype(int); on = (i >= 0) & (i < N) & (j >= 0) & (j < N); on &= slope[j.clip(0, N - 1), i.clip(0, N - 1)] & (np.abs(high(x, z) - y) < .02); d = nearness(x, y, z); on &= (d > P.depth - .02) & ~on_slant(x, z)
    if on.any(): t = P.slabs * np.array([.86, .92, 1.0]); s = (y / .16) % 1; t[s < .16] *= 1.5; t[s > .8] *= .55; P.rgb[on] = t[on]; P.depth[on] = d[on]; P.y[on] = y[on]; P.walk[on] = d[on]


# ---- what breaks the even floors: fittings on the upper plateau, the ground torn open round the energy wells -------
HASH = np.random.default_rng(71).random((4, 64, 64))
RIP = os.environ.get('VILLENUIT_RIP', 'b')  # which wound each base's wells get, one after the other: a (burst slabs), b (a gutted floor, the one kept)


def fittings(t, x, z):
    """Manhole covers, technical plates, drains, mended plates and lanes of tread plate on the upper plateau's paving:
    painted flat, their grooves lit from the upper left like every relief here; a unit feels none of them. The same on
    both players' sides."""
    far = x + z > N; x, z = np.where(far, N - x, x), np.where(far, N - z, z); soft = gaussian_filter(t, (6, 6, 0)); put = lambda on, v: t.__setitem__(on, v[on])  # soft: the paving without its joints, what steel is made of here
    steel = soft * np.array([.74, .8, .9]); tread = (((x + z) * 4 % 1 < .5) ^ ((x - z) * 4 % 1 < .5))[..., None]
    for u in (x, z):  # lanes of tread plate, a tile wide, every twelve tiles both ways
        d = np.abs((u - 1) % 12 - 6); put(d < .5, steel * (1 + .1 * tread)); put((d >= .42) & (d < .5), soft * 1.25); put((d >= .5) & (d < .56), soft * .4)
    ci, cj = np.floor(x / 6).astype(int), np.floor(z / 6).astype(int); kind, r1, r2, r3 = (HASH[k][cj % 64, ci % 64] for k in range(4))  # one thing at most to six tiles by six, in the middle of a plate
    big = .85 + 1.1 * ((r1 * 7 + r2 * 3) % 1); dx, dz = (x - (ci * 6 + 1.5 + np.floor(r1 * 4))) / big, (z - (cj * 6 + 1.5 + np.floor(r2 * 4))) / big; rad = np.hypot(dx, dz) + 1e-6; ax, az = np.abs(dx), np.abs(dz); sun = lambda v: (.25 + 1.3 * np.clip(v, 0, 1) ** 2)[..., None]  # each its own size, anywhere among its cell's plates; a groove's far wall takes the light
    m = kind < .3; sq = np.maximum(ax, az); rad = np.where(r3 > .62, sq * 1.08, np.where(r3 < .2, np.hypot(dx * .68, dz), rad)) + 1e-6  # a manhole: its collar, its groove, a ribbed cover, round, square or long
    sq = np.where(r3 < .2, np.maximum(ax * .68, az), sq); put(m & (sq < .64), soft * 1.2); put(m & (sq < .64) & (sq > .59), soft * .45)
    ribs = 1 + .12 * np.sign(np.sin(rad * 44)) * (rad > .1) + .1 * ((np.arctan2(dz, dx) * 12 / np.pi) % 2 < 1) * (rad > .2)
    put(m & (rad < .47), soft * sun(dx / rad)); put(m & (rad < .4), steel * (ribs * (1.05 - .3 * dx / .4))[..., None]); put(m & (np.hypot(ax - .22, dz) < .04), soft * .2)
    m = (kind >= .3) & (kind < .56); wide = r3 > .5; hx, hz = np.where(wide, .9, .55), np.where(wide, .55, .9); q = np.minimum(hx - ax, hz - az)  # a technical plate: tread, bolts, two grips, a worn warning end
    put(m & (q > 0), steel * (1 + .12 * (((dx + dz) * 8 % 1 < .5) ^ ((dx - dz) * 8 % 1 < .5)))[..., None]); put(m & (q > 0) & (q < .05), soft * sun(dx / hx))
    put(m & (dx > hx - .24) & (q >= .05), np.where(((dx - dz) * 8 % 1 < .5)[..., None], np.array([118, 84, 34.]), np.array([27, 27, 31.])) * (.75 + .25 * r1)[..., None])
    put(m & (np.hypot(ax - (hx - .14), az - (hz - .14)) < .05), soft * 1.8); put(m & (ax < .16) & (np.abs(az - (hz - .27)) < .035) & (hz > .6), soft * .25); put(m & (az < .16) & (np.abs(ax - (hx - .36)) < .035) & (hx > .6), soft * .25)
    m = (kind >= .56) & (kind < .68); a, b = np.where(wide, dx, dz), np.where(wide, dz, dx)  # a drain: a long grating in its frame
    put(m & (np.abs(a) < .22) & (np.abs(b) < 1.36), soft * .45); put(m & (np.abs(a) < .18) & (np.abs(b) < 1.32), np.where((((b * 6) % 1 < .55) & (np.abs(a) < .13))[..., None], soft * .16, soft * np.array([1.1, 1.17, 1.28])))
    m = (kind >= .68) & (kind < .82) & (ax < 1.47) & (az < 1.47)  # a mended plate: four smaller ones, another grey
    put(m, t * np.array([.9, .87, .83])); put(m & (np.minimum(ax, az) < .035), soft * .4)
    return soft


def under(x, z, cx, cz):
    """What lies under the city's floor round a well: two beds of girders, a pipe, the well's violet light on them."""
    dx, dz = x - cx, z - cz; out = np.zeros(x.shape + (3,), np.float32) + (9, 8, 13); v = (dx - dz) / R2 - .5; pipe = np.abs(v) < .13; out[pipe] = (np.array([70, 46, 32.]) * (.3 + .9 * (1 - (v / .13) ** 2))[..., None])[pipe]
    for u, tone, step, wide in ((x, (22, 25, 32), .8, .13), (z, (40, 45, 54), 1.1, .17)):  # the upper bed in the light
        v = (u * step + .3) % 1; out[v < wide] = tone; out[v < .035] = np.array(tone) * 2.0; out[(v >= wide) & (v < wide + .1)] *= .35
    return out + np.array([70, 34, 110.]) * (.3 * np.exp(-(np.hypot(dx, dz) / 2.4) ** 2))[..., None] * np.clip(out.max(-1, keepdims=True) / 40, .3, 1.2)


def wound(P, kind, cx, cz, y, seed):
    """The city's floor torn open round an energy well, what the well itself (three tiles wide) leaves to see of it.
    a: burst from below, the slabs broken into shards lifted round a ragged hole, cracks running far out. b: gutted,
    whole plates torn off over the girders, some bent down into the pit, two thrown aside.
    A small relief seen as the camera sees it, then painted: light from the upper left, shadows away from it."""
    a0, b0 = at(cx, y, cz); x0, y0, x1, y1 = (int(v) for v in (max(0, a0 - 540), max(0, b0 - 390), min(c.W, a0 + 540), min(c.H, b0 + 390)))
    if x1 <= x0 or y1 <= y0: return
    k = np.s_[y0:y1, x0:x1]; yy, xx = np.mgrid[k]; a = ((xx + .5 - c.W / 2) / 80 + c.CX) * R2; b = ((yy + .5 - c.H / 2) / 80 - c.CY + y * c.C35) / c.S35 * R2; x, z = (a + b) / 2, (b - a) / 2
    d = np.random.default_rng(seed); g = P.rgb[k]; was = g.copy(); on = (np.abs(P.y[k] - y) < .01) & ~P.hole[k]; D = 1.1; n = 10; ph = d.uniform(0, 6.28, 8); fr = d.integers(2, 9, 4); top = d.uniform(.35, .7, n); loose = [(d.uniform(0, 6.28), d.uniform(0, 3.14)) for _ in range(2)]

    def polar(x, z): dx, dz = x - cx, z - cz; return np.hypot(dx, dz) + 1e-6, np.arctan2(dz, dx)

    def rim(th): return 2.65 + sum(.2 / (i + 1) * np.sin(th * f + ph[i]) for i, f in enumerate(fr)) + .22 * (np.abs((th / (2 * np.pi) * 11 + ph[4]) % 1 - .5) * 2 - .5)

    def burst(x, z):  # the height of what stands at a point: the shards rise towards the hole, open gaps between them
        r, th = polar(x, z); e = rim(th); u = th / (2 * np.pi) * n + .3 * np.sin(3 * th + ph[5]); arc = np.minimum(u % 1, 1 - u % 1) * 2 * np.pi / n * r; f = np.clip((e + 1.6 - r) / 1.6, 0, 1)
        return np.where((r < e) | ((f > 0) & (arc < .015 + .1 * f)), -D, top[np.floor(u).astype(int) % n] * f ** 1.3)

    def gutted(x, z):  # whole tiles of the floor gone, their edges torn rather than sawn
        r, _ = polar(x, z); i, j = np.floor(x + .09 * np.sin(z * 7 + ph[6]) * np.sin(z * 2.3)).astype(int), np.floor(z + .09 * np.sin(x * 8 + ph[7]) * np.sin(x * 2.9)).astype(int); rc = np.hypot(i + .5 - cx, j + .5 - cz); pit = rc < 2.6 + .9 * HASH[1][(j + seed) % 64, (i + seed) % 64]
        h = np.where(pit, np.where((rc > 2.5) & (HASH[2][(j + seed) % 64, (i + seed) % 64] > .5), -np.clip((3.7 - r) * 1.1, .04, D), -D), 0.)
        for phi, turn in loose:  # two plates thrown aside
            u, v = x - cx - 4.7 * np.cos(phi), z - cz - 4.7 * np.sin(phi); h = np.where((np.abs(u * np.cos(turn) + v * np.sin(turn)) < .75) & (np.abs(v * np.cos(turn) - u * np.sin(turn)) < .48), .1, h)
        return h

    high_ = burst if kind == 'a' else gutted; hit = np.full(x.shape, -D, np.float32); roof_ = hit.copy(); found = np.zeros(x.shape, bool)
    for i in range(30, -45, -1):  # along each pixel's line of sight, from the camera down: the first thing it meets
        t = i * .025; h = high_(x + t, z + t); new = ~found & (h >= t - 1e-6); hit[new] = t; roof_[new] = h[new]; found |= new
    lo, hi = hit.copy(), hit + .025
    for _ in range(4): mid = (lo + hi) / 2; h = high_(x + mid, z + mid); up = h >= mid; lo, hi = np.where(up, mid, lo), np.where(up, hi, mid); roof_ = np.where(up, h, roof_)  # where exactly: a tilted slab's face is no stair
    hit = np.where(np.abs(roof_) < 1e-4, 0, lo)
    xh, zh = x + hit, z + hit; rows = (np.arange(y1 - y0)[:, None] + np.round(hit * R2 * c.S35 * 80).astype(int)).clip(0, y1 - y0 - 1); tex = was[rows, np.arange(x1 - x0)[None]]  # the floor's own picture, carried with what it lies on
    slope = np.clip((high_(xh + .04, zh) - high_(xh - .04, zh)) / .08, -.5, .55); r, th = polar(xh, zh); flat_ = np.abs(roof_) < 1e-4
    out = tex * (1 + .9 * slope)[..., None]; pit = roof_ <= -D + .01; out[pit] = (under(xh, zh, cx, cz) * (.55 if kind == 'a' else 1))[pit]
    deep = roof_ - hit - .02 * (roof_ > .01); cut = np.where(deep < .09, 1.0, np.where(deep < .13, .16, np.where(deep < .26, .5 + .14 * (((xh - zh) * 9) % 1 < .5), .14)))[..., None] * np.array([112, 116, 124.]); side = deep > .035; out[side] = cut[side]  # the slab cut through: concrete, a gap, steel decking, the dark
    shade = np.zeros(x.shape, bool)
    for s in (.08, .18, .32, .5, .75): shade |= high_(xh - s, zh - .2 * s) > hit + s * .55 + .03
    out[shade] *= .5
    speck = HASH[0][np.floor(zh * 9).astype(int) % 64, np.floor(xh * 9).astype(int) % 64]; m = flat_ & (speck > .945) & (r > 2.4) & (r < 5); out[m] *= np.where(speck > .972, 1.4, .5)[m][:, None]  # rubble
    for phi, p in zip(d.uniform(0, 2 * np.pi, 7), d.uniform(0, 6, 7)):  # fissures that run out from it, thinner and thinner
        off = np.abs((th - phi - .05 * (np.abs((r * 1.7 + p) % 1 - .5) - .25) + np.pi) % (2 * np.pi) - np.pi) * r; w = .045 * np.clip((6 - r) / 2, 0, 1); m = flat_ & (off < w) & (r > 3.3); out[m] *= .25; m = flat_ & (off >= w) & (off < w + .02) & (r > 3.3) & (r < 6); out[m] *= 1.25
    g[on] = out[on]


def wounds(P):
    for base in json.load(open(MAP))['bases']:
        for n, (wx, wz) in enumerate(base['wells']):
            for cx, cz in ((wx + 1.5, wz + 1.5), (N - wx - 1.5, N - wz - 1.5)): wound(P, RIP[n % len(RIP)], cx, cz, round(float(high(np.array(cx), np.array(cz))) / 1.25) * 1.25, round(wx * 131 + wz))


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
                shift = 1 if s == 'E' else 0; houses(P, K, s, o, [(w, look[(i + shift) % 3] if w >= 1.1 else 'nu', top / ST) for i in range(parts)], floor)  # a cut corner's short face: plain panels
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
        if what != 'cliff' or n[0] + n[1] < .25 or l < 2 and on_slant(p[0] + t[0] * l / 2, p[1] + t[1] * l / 2, 1.2): continue  # a stair's cheek stands there
        s = 'F' if min(n) > .1 else 'S' if n[1] > .9 else 'E'; d = c.SIDE[s][0]; o = p if t[0] * d[0] + t[1] * d[1] > 0 else (p[0] + t[0] * l, p[1] + t[1] * l)
        if frame([(o[0] + d[0] * u, y, o[1] + d[1] * u) for u in (0, l) for y in (low, top)]):
            with c.apart(K, round(p[0] * 131 + p[1] * 7 + top * 3) + 90000): cliff(P, K, s, tuple(o), l, top, low)
    for i, t in enumerate(SLANTS):
        with c.apart(K, 77 + i): stair(P, *t, *CHEEK)
    for t in [t for t in json.load(open(MAP))['terrain'] if t['shape'] == 'ramp' and len(t['up']) == 1]:  # the straight ones, their cheeks within their own tiles
        deep = 4; d = {'W': (1, 0), 'E': (-1, 0), 'N': (0, 1), 'S': (0, -1)}[t['up']]; (x, z), w = t['at'], t['width']; size = (deep, w) if d[0] else (w, deep); o = (x + size[0] / 2, z + size[1] / 2)
        for turn in (0, 1):
            if turn: d, o = (-d[0], -d[1]), (N - o[0], N - o[1])
            with c.apart(K, 87 + turn): stair(P, o, d, (-d[1], d[0]), w / 2 - .35, -2, 2, 1.25 * (t['level'] + 1), 1.25 * t['level'], .3, .25)


def stair(P, o, d, e, half, k0, k1, top, low, wide=.8, rise=.4):
    """A ramp: one even flight between two sloping cheeks, a small light at the foot of each."""
    spot = lambda k, v, y: (o[0] + d[0] * k + e[0] * v, y, o[1] + d[1] * k + e[1] * v); run = k1 - k0; along = lambda l, fall=0: (d[0] * l, -fall, d[1] * l); across = lambda l: (e[0] * l, 0, e[1] * l)
    if not frame([spot(k, v, y) for k in (k0 - 1, k1 + 1) for v in (-half - 1, half + 1) for y in (0, top + 1)]): return
    w, was = round(run * 80), P.depth.copy(); a = c.plate(w, round(half * 120), (58, 64, 70), 1.5).astype(np.float32); s = np.arange(w) / w * 9 % 1; a *= np.where(s < .1, 1.75, np.where(s > .8, .42, 1 - .25 * s))[None, :, None]
    P.quad(spot(k0, -half, top), along(run, top - low), across(2 * half), a.clip(0, 255).astype(np.uint8), 1.0, lift=.05); on = P.depth != was; P.walk[on] = P.depth[on]
    tail = .45; steel = lambda l, h: c.plate(max(2, round(l * 80)), max(2, round(h * 65)), (58, 65, 73), 1.5); deep = top - low + rise; bright = np.full((2, 2, 3), (118, 127, 133), np.uint8)
    for v in (-half - wide, half):
        for k, l, y, fall in ((k0 - tail, tail, top, 0), (k0, run, top, top - low), (k1, tail, low, 0)):
            y += rise; P.quad(spot(k, v, y), along(l, fall), across(wide), steel(l, wide), 1.15, lift=.06)
            for edge in (v, v + wide - .06): P.quad(spot(k, edge, y + .005), along(l, fall), across(.06), bright, 1.0, lift=.07)
            for n, edge in ((-1, v), (1, v + wide)):  # the long face the camera sees
                if (e[0] + e[1]) * n > .9: P.quad(spot(k, edge, y), along(l, fall), (0, -deep, 0), steel(l, deep), .8, lift=.05)
        for n, k, y in ((-1, k0 - tail, top), (1, k1 + tail, low)):  # and the end
            if (d[0] + d[1]) * n > .9: P.quad(spot(k, v, y + rise), across(wide), (0, -rise, 0), steel(wide, rise), .8, lift=.05)
        P.quad(spot(k1 + tail - .3, v + wide / 2 - .1, low + rise + .01), along(.2), across(min(.2, wide - .1)), np.full((2, 2, 3), (214, 128, 58), np.uint8), 1.0, .7, lift=.08)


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
    for i, t in enumerate((('F', f1, .5, 2.8, 1.5, -.5 * ST, 'lignes'), ('F', f2, 12.6, 2.7, 1.3, -1.3 * ST, 'blocs'), ('E', e1, 7.9, 2.5, 1.3, -.8 * ST, 'technique'))):  # towers before the fronts, where nothing else stands
        with c.apart(K, 73 + i): c.tower(P, K, *t)
    c.bridge(P, K, 13.6, -.05, 2.8, 87, 101, top=False); c.bridge(P, K, 20, -1.25 * ST, 2.6, 87, 101)
    with c.apart(K, 65): c.landing(P, K, 87, 20, -1.25 * ST, 2.6); c.steps(P, 101, 20, -1.25 * ST, 1.7)
    A, F, M = 'glass', 'field', 'solid'; r = lambda *a: c.rails(P, *a)
    r('E', (87, 24), 9, [A, M, F]); r('E', e2, 4, [M]); r('F', f3, 3.5, [A]); r('F', f2, 15.556, [A, F, A, M]); r('S', s1, 4, [A]); r('F', (58 + 6 / R2, 58 - 6 / R2), 1.7, [A]); r('F', (66, 50), 2.8, [M])
    r('E', (101, 34), 19, [A, F, A, M, A]); r('F', (67.5 + 6 / R2, 67.5 - 6 / R2), 41.3, [A, F, M, A, F, A]); r('S', (87, 15), 14, [M, F, M]); r('S', (87, 8), 14, [M, F, M]); r('E', (87, 8), 6, [A, M]); r('E', (101, 8), 6, [F, A])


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
            with c.apart(K, round(x * 9 + z) + 4000): prism(P, K, court, t['floor'] - .4, t['floor'] + .03, (52, 58, 64), False); roof(P, court, t['floor'] + .03, K.paving, True, (.72, .78, .86))
            sx, sy = at_[0] + ((x - z) - (ox - oz)) / R2, at_[1] - ((x + z) - (ox + oz)) / R2 * c.S35; x0, y0 = round((sx - c.CX) * 80 + c.W / 2 - w / 2), round((c.CY - sy) * 80 + c.H / 2 - h / 2); u0, v0, u1, v1 = max(0, -x0), max(0, -y0), min(w, c.W - x0), min(h, c.H - y0)
            if u1 <= u0 or v1 <= v0: continue
            k, m = np.s_[y0 + v0:y0 + v1, x0 + u0:x0 + u1], np.s_[v0:v1, u0:u1]; yy, xx = np.mgrid[k]; hy = hi[m]; r = ((xx + .5 - c.W / 2) / 80 + c.CX) * R2; b = ((yy + .5 - c.H / 2) / 80 - c.CY + hy * c.C35) / c.S35 * R2; d = b * c.C35 / R2 + hy * c.S35
            al = a[m][..., 3:] / 255 * (d > P.depth[k] - .1)[..., None]; fire = g[m]; P.rgb[k] = P.rgb[k] * (1 - al) + a[m][..., :3] * np.array([.98, 1.02, 1.08]) * al; P.glow[k] = P.glow[k] * (1 - al) + fire * 1.0 * al; on = al[..., 0] > .5; P.depth[k][on] = d[on]; P.y[k][on] = hy[on] + .003


def city(P, K, path, folder):
    K.awake = .16; raised(P); wounds(P)
    if seen(True): c.canyon(P, K); K.awake = .16; q.beside(P, K)
    elif seen(False): c.lower_city(P, K); P.kept[P.hole] = P.depth[P.hole]
    K.awake = .16; a, b = c.grain(14, 1), c.grain(5, 2); rust = np.clip((a - a.mean()) / a.std() * .5 + (b - b.mean()) / b.std() * .3 - .1, 0, 1)[..., None]
    K.sheet = K.paving * np.array([.92, 1.0, 1.06]) * (1 - rust * .75) + np.array([66, 38, 22]) * (.7 + b[..., None] * .6) * rust * .75
    if seen(False) or seen(True):
        with c.apart(K, 66): north(P, K)
    cliffs(P, K, path); lots(P, K, path); future(P, K, folder); grounded(P)


def grounded(P):
    """What stands on a floor darkens it at its foot, on the side the camera sees."""
    floor = (P.walk == P.depth) | ((P.y == 0) & ~P.hole); foot = ~floor & ~P.hole & (P.y > 0) & (P.y % 1.25 < .5); shade = np.zeros(foot.shape, np.float32)
    for s in range(26, 0, -2): shade[s:] = np.maximum(shade[s:], foot[:-s] * (1 - s / 28))
    P.rgb *= (1 - .6 * shade * floor)[..., None]


def hollow():
    """Where the void shows at the streets' level: the canyon but for the three bridges."""
    x, z = c.mapped(0); return within(VOID, x, z) & ~((z > 113) & (z < 120)) & ~((z > 8) & (z < 15)) & (np.abs(x - z) > 8.48)


def main(out, sx, sy, path, folder, mosaic, frontal, drawn, elements):
    c.CX, c.CY = float(sx), float(sy); c.ART = f'{drawn}/../mistral-artefacts'; K = c.Kit(mosaic, frontal, drawn, elements); P = c.Picture(); c.lay_ground(P, K, hollow()); K.paving = c.ground(K, c.SLABS[::-1], 5, 6, True) * 1.55
    city(P, K, path, folder); c.hang_lamps(P); Image.fromarray(c.finish(P).clip(0, 255).astype(np.uint8)).save(out)


STEP = 2560, 1536  # what a piece brings; the rest of its picture is its margin, for the lights' halos


def whole(folder, *rest):
    os.makedirs(folder, exist_ok=True); w, h = STEP[0] / 80, STEP[1] / 80; cells = []; Image.MAX_IMAGE_PIXELS = None
    for j in range(-1, 7):
        for i in range(-4, 5):  # the map's diamond and the city round it, 29 tiles out: as far as the game shows it (painted.ts: lost in the night from 13 tiles out to 32)
            x, y = i * w, 4 - h / 2 - j * h; near = np.array([(a, b) for a in np.linspace(x - w / 2, x + w / 2, 30) for b in np.linspace(y - h / 2, y + h / 2, 30)]); s = -near[:, 1] / c.S35 * R2 / 2; d = near[:, 0] * R2 / 2
            if ((np.abs(s + d - 64) < 93) & (np.abs(s - d - 64) < 93)).any(): cells.append((i, j, x, y))
    part, parts = map(int, os.environ.get('VILLENUIT_PART', '0/1').split('/'))  # several at work, each on its own pieces; run once more without it to join them
    for i, j, x, y in cells[part::parts]:
        f = f'{folder}/{i}_{j}.png'
        if os.path.exists(f): continue
        c.rng, c.lamp = np.random.default_rng(7), np.random.default_rng(23); main(f + '.tmp.png', x, y, *rest); a = Image.open(f + '.tmp.png'); m, n = (c.W - STEP[0]) // 2, (c.H - STEP[1]) // 2; a.crop((m, n, c.W - m, c.H - n)).save(f); os.remove(f + '.tmp.png'); print(f, flush=True)
    if parts > 1: return
    i0, i1, j0, j1 = min(q[0] for q in cells), max(q[0] for q in cells), min(q[1] for q in cells), max(q[1] for q in cells); big = Image.new('RGB', ((i1 - i0 + 1) * STEP[0], (j1 - j0 + 1) * STEP[1]), (2, 2, 4))
    for i, j, _, _ in cells: big.paste(Image.open(f'{folder}/{i}_{j}.png'), ((i - i0) * STEP[0], (j - j0) * STEP[1]))
    big.save(f'{folder}/ville.png'); print('centre', (i0 + i1) / 2 * w, 4 - (j0 + j1 + 1) * h / 2, big.size)


if __name__ == '__main__': whole(*sys.argv[2:]) if sys.argv[1] == 'whole' else main(*sys.argv[1:])
