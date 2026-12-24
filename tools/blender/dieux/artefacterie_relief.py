"""The Artefacterie rock's fine relief (artefacterie_rocher.py), as arrays: a basalt column's chips, slaty top and
cracks, and the stone ring's frieze: a ribbon beast in the Jelling manner caught in its own tendril, eight times round,
and between two of them one rune of FRIK (Frigg's name in the younger futhark). Drawn here, after no known piece."""
import math

import numpy as np


def _hash(ix, iy, iz):
    h = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + iz.astype(np.int64) * 2147483647) & 0xffffffff
    h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
    return ((h ^ (h >> 16)) & 0xffffff) / float(0xffffff)


def noise(p):
    """Value noise, 0 to 1, at p (n, 3)."""
    i = np.floor(p)
    f = p - i
    f = f * f * f * (f * (f * 6 - 15) + 10)
    x, y, z = i.T
    fx, fy, fz = f.T
    c = [[[_hash(x + a, y + b, z + d) for d in (0, 1)] for b in (0, 1)] for a in (0, 1)]
    m = lambda a, b, t: a + (b - a) * t
    return m(m(m(c[0][0][0], c[1][0][0], fx), m(c[0][1][0], c[1][1][0], fx), fy), m(m(c[0][0][1], c[1][0][1], fx), m(c[0][1][1], c[1][1][1], fx), fy), fz)


def fbm(p, octaves=4):
    v, a, t = 0, .5, 0
    for k in range(octaves):
        v, t = v + a * noise(p * 2 ** k + 19.7 * k), t + a
        a /= 2
    return v / t


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def along(q, line):
    """The distance from q (n, 2) to a polyline, how far along it (0 to 1), and which side."""
    best, at, side = np.full(len(q), 9.0), np.zeros(len(q)), np.zeros(len(q))
    seg = np.linalg.norm(np.diff(line, axis=0), axis=1)
    run = np.concatenate([[0], np.cumsum(seg)])
    for k in range(len(seg)):
        a, d = line[k], line[k + 1] - line[k]
        t = np.clip(((q - a) @ d) / max(1e-12, d @ d), 0, 1)
        w = q - a - t[:, None] * d
        r = np.hypot(w[:, 0], w[:, 1])
        m = r < best
        best[m], at[m] = r[m], (run[k] + t[m] * seg[k]) / run[-1]
        side[m] = np.sign(d[0] * w[m, 1] - d[1] * w[m, 0])
    return best, at, side


def crooked(rng, a, b, wander, step=.05):
    """A crack's path from a to b: broken now one way, now the other."""
    a, b = np.array(a, float), np.array(b, float)
    n = max(3, int(np.linalg.norm(b - a) / step))
    across = np.array([-(b - a)[1], (b - a)[0]]) / np.linalg.norm(b - a)
    off, out = 0.0, []
    for k in range(n + 1):
        out.append(a + (b - a) * k / n + across * off * max(0, math.sin(math.pi * k / n)) ** .3)
        off = off * .6 + rng.uniform(-wander, wander)
    return np.array(out)


def weather(p, nrm, seed, cracks, R, yaw, x, y, lean, h):
    """A column's dense vertices p (n, 3), of normals nrm, worn: the moved vertices and, for its shader, where on the
    drawing's sheets each lies (tiles; its faces unrolled, its top seen from above), how deep in a crack,
    how near a crack's lip, how near an upright edge. `cracks`: polylines (s, z), s round the column from the middle of face 0, z from the ground."""
    rng = np.random.default_rng(seed)
    at = p + rng.uniform(0, 90, 3)  # its own grain: no two columns share one
    c = p[:, :2] - np.array([x, y]) - np.array(tuple(lean)) * p[:, 2:3]
    th = (np.arctan2(c[:, 1], c[:, 0]) - yaw) % (2 * math.pi)
    face = np.floor(th / (math.pi / 3))
    u = R * .866 * np.tan(th - (face + .5) * math.pi / 3)
    a = yaw + (face + .5) * math.pi / 3
    out = np.stack([np.cos(a), np.sin(a), np.zeros(len(a))], 1)
    rr = (c * out[:, :2]).sum(1)  # how far out toward its face
    side = smooth(.80 * R, .84 * R, rr)
    edge = R / 2 - np.abs(u)
    q, deep, lip = p.copy(), np.zeros(len(p)), np.zeros(len(p))
    # chips off the upright edges, few and flat-bottomed, and a skin that is never quite flat
    bite = smooth(.60, .68, fbm(at * np.array([13, 13, 6]), 3)) * (1 - smooth(.0, .034, edge)) * .014
    skin = (fbm(at * 9, 2) - .5) * .004 + (fbm(at * 60, 2) - .5) * .0022
    q -= out * (side * (bite - skin))[:, None]
    # the top: slates broken away in thin steps, deeper toward the rim
    up = smooth(-.10, -.03, p[:, 2] - h) * (1 - smooth(.80 * R, .85 * R, rr))
    n = fbm(at * np.array([11, 11, 3]), 3) + .10 * smooth(.4, 1, rr / R / .866)
    q[:, 2] -= up * (np.floor(n * 9) / 9 - .4) * .04 + up * (fbm(at * np.array([60, 20, 1]), 3) - .5) * .007
    for k, line in enumerate(cracks):
        mid = line[:, 0].mean()
        s = (face * R + u - mid + 3 * R) % (6 * R) - 3 * R + mid
        d, t, hand = along(np.stack([s, p[:, 2]], 1), line)
        jag = fbm(np.stack([t * 14, np.full(len(t), k * 7.0), np.full(len(t), seed * 1.0)], 1), 2)
        w = (.0025 + .010 * jag ** 1.6) * np.clip(np.minimum(t * 9, (1 - t) * 5) + .15, 0, 1)
        g = (1 - smooth(w * .45, w * 1.15, d)) * side
        # one side of it has lost its skin, down to a jagged line
        rag = .016 + .040 * fbm(at * 24, 2) * smooth(.45, .60, fbm(at * 7 + 5, 2))
        flake = (1 - smooth(rag * .85, rag, d)) * (hand > 0) * smooth(0, .12, t) * smooth(0, .12, 1 - t) * side
        q -= out * (np.maximum(g * .022, flake * .0065))[:, None]
        deep, lip = np.maximum(deep, g), np.maximum(lip, side * (1 - smooth(w * 1.1, w * 1.1 + .008, d)) * (1 - g))
        if line[0, 1] > h - .12:  # it comes from the top: carry it on over the top toward the heart
            b = yaw + math.pi / 6 + math.floor(line[0, 0] / R + .5) * math.pi / 3
            foot = np.array([math.cos(b), math.sin(b)]) * R * .866 + np.array([-math.sin(b), math.cos(b)]) * (line[0, 0] - math.floor(line[0, 0] / R + .5) * R)
            over = crooked(rng, foot * 1.05, rng.uniform(-.03, .03, 2), .012, .025)
            d, t, _ = along(c, over)
            g = (1 - smooth(.002, .005 + .009 * (1 - t), d)) * up
            q[:, 2] -= g * .03
            deep = np.maximum(deep, g)
    sheet = np.stack([face * R + u + rng.uniform(.02, 1.3), p[:, 2] + rng.uniform(.02, 1.3), np.zeros(len(p))], 1)
    flat = np.stack([c[:, 0] + rng.uniform(.2, 1.2), c[:, 1] + rng.uniform(.2, 1.2), np.zeros(len(p))], 1)
    slope = np.hypot(nrm[:, 0], nrm[:, 1])  # on a slanting break, measured down the slope
    cutoff = (nrm[:, 2] > .2) & (nrm[:, 2] < .93) & (rr < .84 * R)
    w = nrm[:, :2] / np.maximum(slope, 1e-6)[:, None]
    flat[cutoff] = np.stack([c[:, 1] * w[:, 0] - c[:, 0] * w[:, 1] + .7, (h - p[:, 2]) / np.maximum(slope, .3) + .3, slope * 0], 1)[cutoff]
    return q, sheet, flat, deep, lip, side * (1 - smooth(.002, .009, edge)) * (1 - deep) * (bite < .003)


# --- the frieze, in units of the band's height: x to the right, y from -.5 to .5 ---
BEAST, PLATE = 5.0, 1.37  # how long a beast and a rune's plate are
RUNES = {  # strokes of the younger futhark
    'f': [[(-.16, -.36), (-.16, .36)], [(-.16, .02), (.22, .30)], [(-.16, -.20), (.24, .09)]],
    'r': [[(-.18, -.36), (-.18, .36)], [(-.18, .36), (.18, .18), (-.14, .0), (.2, -.36)]],
    'i': [[(0, -.36), (0, .36)]],
    'k': [[(-.14, -.36), (-.14, .36)], [(-.14, -.02), (.2, .32)]],
}


def _curve(pts, n=14):
    """Catmull-Rom through pts."""
    p = np.array([pts[0]] + list(pts) + [pts[-1]], float)
    out = []
    for i in range(1, len(p) - 2):
        for t in np.arange(n) / n:
            a, b, c, d = p[i - 1:i + 3]
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out + [p[-2]])


def _inside(q, poly):
    c = np.zeros(len(q), bool)
    for (x0, y0), (x1, y1) in zip(poly, np.roll(poly, -1, axis=0)):
        m = (y0 > q[:, 1]) != (y1 > q[:, 1])
        c ^= m & (q[:, 0] < (x1 - x0) * (q[:, 1] - y0) / ((y1 - y0) if y1 != y0 else 1e-9) + x0)
    return c


def beast(q):
    """Its height (0 the ground, about 1 on top) at q (n, 2), x from 0 to BEAST."""
    k = 2 * math.pi / 2.0  # a wave of its body
    xs = np.linspace(1.12, 4.42, 90)
    body = np.stack([xs, .235 * np.cos(k * (xs - 1.12))], 1)
    tail = _curve([body[-1], (4.56, .06), (4.72, .20), (4.90, .26), (4.93, .38), (4.80, .43), (4.68, .37)])
    body = np.concatenate([body, tail[1:]])
    xt = np.linspace(1.12, 4.42, 90)
    tendril = np.concatenate([_curve([(.70, -.02), (.92, -.22)])[:-1], np.stack([xt, -.245 * np.cos(k * (xt - 1.12))], 1), _curve([(4.44, .13), (4.60, -.06), (4.76, -.18), (4.92, -.25), (4.93, -.37), (4.80, -.42), (4.68, -.36)])])
    leg = _curve([(1.62, .02), (1.80, .30), (2.08, .40), (2.34, .34)])
    hind = _curve([(3.62, -.02), (3.82, -.30), (4.10, -.40), (4.34, -.35)])
    layers = []
    for line, w0, w1, weave in ((body, .150, .075, 1), (tendril, .058, .050, -1), (leg, .062, .040, 0), (hind, .058, .038, 0)):
        d, t, _ = along(q, line)
        w = w0 + (w1 - w0) * t
        x = q[:, 0]
        # over and under in turn at each crossing (they change over at the crests, where the two are apart)
        over = np.sin(k * (x - 1.12)) if weave else 0
        lift = weave * np.sign(over) * .5 if weave else np.full(len(q), -.8)
        u = d / w
        top = np.sqrt(np.clip(1 - (u * .92) ** 2, 0, 1)) * .55 + .42
        if weave == 1:  # the ribbon's double contour
            top -= .34 * np.exp(-((u - .62) / .13) ** 2)
        layers.append((d, w, lift, top))
    z, rank = np.zeros(len(q)), np.full(len(q), -9.0)
    for d, w, lift, top in layers:
        near = (d < w + .045) & (lift > rank)
        z = np.where(near, np.where(d < w, top, 0.0), z)
        rank = np.where(near, lift, rank)
    # its hips: a spiral on the shoulder and on the haunch
    for cx, cy, r in ((1.62, .0, .20), (3.62, .0, .175)):
        dx, dy = q[:, 0] - cx, q[:, 1] - cy
        rr, a = np.hypot(dx, dy), np.arctan2(dy, dx)
        groove = np.abs(((rr / r * 1.5 - a / (2 * math.pi)) % 1) - .5) * 2
        hip = 1.05 - .75 * (groove > .62) * (rr > .16 * r)
        z = np.where(rr < r + .04, np.where(rr < r, hip, 0.0), z)
    # its head in profile, looking back to the left: brow, long snout curled up, open jaw, round eye
    skull = _curve([(1.20, .40), (.92, .44), (.70, .38), (.46, .30), (.26, .33), (.12, .46), (.03, .34), (.10, .17), (.34, .10), (.56, .06), (.70, -.06), (.96, -.03), (1.22, .04), (1.34, .22), (1.20, .40)], 8)
    jaw = _curve([(.86, .02), (.62, -.12), (.40, -.10), (.20, -.20), (.10, -.12), (.03, -.24), (.14, -.38), (.40, -.31), (.70, -.27), (.94, -.12), (.86, .02)], 8)
    for poly, top in ((jaw, .85), (skull, 1.05)):
        e, _, _ = along(q, np.concatenate([poly, poly[:1]]))
        ins = _inside(q, poly)
        z = np.where(ins, top - .35 * (1 - smooth(0, .055, e)) - .30 * np.exp(-((e - .075) / .016) ** 2), np.where(e < .04, 0.0, z))
    r = np.hypot((q[:, 0] - .80) / 1.25, q[:, 1] - .235)
    z = np.where(r < .105, np.where(r < .062, 1.25, .25), z)
    return z


def plate(q, rune):
    """A rune's plate, x from 0 to PLATE: the rune cut in a raised round-cornered slab."""
    x, y = q[:, 0] - PLATE / 2, q[:, 1]
    bx, by = np.abs(x) - .30, np.abs(y) - .30
    d = np.hypot(np.maximum(bx, 0), np.maximum(by, 0)) - .16
    z = .85 * (1 - smooth(-.05, .0, d))
    for s in RUNES[rune]:
        e, _, _ = along(np.stack([x, y], 1), np.array(s, float))
        z = np.minimum(z, .85 * smooth(.040, .072, e) + .02)
    for s in (-1, 1):  # a bead each side
        z = np.maximum(z, 1.0 * np.sqrt(np.clip(1 - (np.hypot(x - s * .575, y) / .085) ** 2, 0, 1)))
    return z


def frieze(turn, y):
    """The band's height at `turn` (0 to 1, once round, a plate in the middle at 0) and y (-.5 to .5)."""
    word, L = 'frik' * 2, BEAST + PLATE
    s = (turn * 8 + PLATE / 2 / L) % 8
    n = np.floor(s).astype(int)
    x = (s - n) * L
    z, q = np.zeros(len(x)), np.stack([x, y], 1)
    for k, c in enumerate(word):
        m = (n == k) & (x < PLATE)
        z[m] = plate(q[m], c)
    m = x >= PLATE
    z[m] = beast(np.stack([x[m] - PLATE, y[m]], 1))
    return z


def _soft(z, s):
    """z (rows up, columns round and closed) blurred over s cells."""
    k = np.exp(-(np.arange(-3 * s, 3 * s + 1) / s) ** 2 / 2)
    k /= k.sum()
    n = len(k) // 2
    z = sum(w * np.roll(z, i - n, 1) for i, w in enumerate(k))
    pad = np.pad(z, ((n, n), (0, 0)), mode='edge')
    return sum(w * pad[i:i + len(z)] for i, w in enumerate(k))


def carved(z):
    """The frieze's height z (rows from its foot up) as an old low relief in stone: its height, softened and worn away
    in places, and the shade painted on it (1: none): lit on what looks up, dark under each figure and in its hollows."""
    v, u = np.meshgrid(np.arange(z.shape[0]), np.arange(z.shape[1]), indexing='ij')
    a = u / z.shape[1] * 2 * math.pi
    at = np.stack([np.cos(a) * 9, np.sin(a) * 9, v / 60], 2).reshape(-1, 3)
    worn = smooth(.42, .66, fbm(at, 4)).reshape(z.shape)
    chip = smooth(.60, .70, fbm(at * np.array([6, 6, 5]) + 31, 3)).reshape(z.shape)
    h = _soft(np.minimum(z, 1.0), 2) * (1 - .30 * worn) * (1 - .30 * chip)
    up = -np.gradient(h, axis=0) * 5 - np.gradient(h, axis=1) * 2
    under = np.roll(_soft(h, 4), -4, 0) - h  # what stands over it
    shade = (.50 + .75 * smooth(.05, .6, h)) * (1 + np.clip(up, -.6, .55)) * (1 - .75 * np.clip(under, 0, .8))
    return h, np.clip(shade, .12, 1.8)
