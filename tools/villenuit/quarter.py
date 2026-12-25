"""A corner of the newer city in its four directions, 45 degrees apart: streets along x, along z, straight across the
screen (its houses seen from the front) and straight up it (its walls edge on: roofs, ledges and what sticks out of
them tell it). Beside the canyon of canyon.py, whose pieces it uses.

  VILLENUIT_MAP=<plan.json> python3 quarter.py <out.png> <mosaic.png> <frontal paintings dir> <drawn pieces dir> <elements dir>
"""
import sys
import numpy as np
from PIL import Image
import canyon as c
from canyon import B, D, G, L, ST, UP, V, SIDE

c.CX, c.CY = -38.0, -57.9
# blocks: outline (x, z) and storeys; the plan (its polygons) holds the same outlines
WEST_BACK, WEST = [(37, 98), (40, 95), (42, 97), (37, 102)], [(37, 102), (42, 97), (45, 100), (41, 104), (37, 104)]
EAST_BACK, EAST = [(44, 91), (53, 82), (53, 86), (46, 93)], [(46, 93), (53, 86), (53, 92), (49, 96)]
SOUTH, SOUTH_LOW = [(48, 108), (53, 108), (53, 111), (45, 111)], [(48, 108), (50.5, 105.5), (53, 108)]
RIGHT, RIGHT_LOW = [(56.5, 103.5), (63, 97), (63, 101), (58.5, 105.5)], [(54.5, 101.5), (63, 93), (63, 97), (56.5, 103.5)]
LEFT_WALL, RIGHT_WALL = -55, -47  # x - z of the two sides of the street that runs up the screen


def stall(P, K, i, side, p, u, tiles, x0=0):
    """A shop front of the frontal paintings at the foot of a wall, a storey high, and the wet ground giving it back."""
    a = np.asarray(Image.open(f'{FRONTS}/devantures/devanture-{i}.png').convert('RGB'))[44:476]; k = SIDE[side][2]
    h = c.STOREY; w = tiles * k; part = round(tiles * 80 * len(a) / h); a = c.scaled(c.dry(a[:, x0:x0 + part]), w, h)
    c.flat(side, p, u, u + tiles, .12, 0, ST, P, a, 1.25); m = a[::-1].astype(np.float32); m = c.gaussian_filter(m, (7, 1.5, 0))
    m = np.dstack([m * 1.15, np.linspace(210, 0, h)[:, None] * np.clip(np.minimum(np.arange(m.shape[1]), np.arange(m.shape[1])[::-1]) / 25, 0, 1)]).clip(0, 255).astype(np.uint8)
    o = c.on_wall(side, p, u, .12, 0); t = SIDE[side][0]; P.quad(o, (t[0] * tiles, 0, t[1] * tiles), (0, -h / UP, 0), m, 1, lift=9)


def ridge(P, K, wall, z0, z1, top, side, seed):
    """What tells a wall seen edge on: over the street stand its ledges, balconies, awnings and machines, seen from
    above and from their near end, and blade signs that face the camera. wall: its x - z; side: +1 when the street lies
    to its right. z0..z1: where it runs."""
    r = np.random.default_rng(seed); out = lambda d: (wall + side * d * c.R2)
    at = lambda z, d: (z + wall + side * d / c.R2, z - side * d / c.R2)  # d tiles out over the street

    def slab(z, long, d0, d1, y, thick, colour, tex=None):
        """A plate over the street, `long` tiles along it: its top and its near end."""
        lo, hi = (d0, d1) if side > 0 else (d1, d0); a, b = at(z, lo), at(z, hi); e = long / c.R2; w = max(2, round(abs(d1 - d0) * 80)); u = (b[0] - a[0], 0, b[1] - a[1])
        P.quad((a[0], y, a[1]), u, (e, 0, e), c.plate(w, max(2, round(long * 46)), colour, 1.5) if tex is None else tex(w, max(2, round(long * 46))), 1.15)
        P.quad((a[0] + e, y, a[1] + e), u, (0, -thick, 0), c.plate(w, max(2, round(thick * UP)), [q * .6 for q in colour], 1.5), 1.0)
        P.quad((a[0] + e, y + .02, a[1] + e), u, (0, -.03, 0), c.thread(w, (110, 116, 120)))

    for s in range(top, 0, -1):  # the ledge of every storey, a dark strip and its thread of light
        slab(z0, (z1 - z0) * c.R2, 0, .3 if s == top else .14, s * ST, .16, (34, 38, 43))
    z = z0 + .5
    while z < z1 - 1.2:
        kind = r.integers(0, 4); y = (r.integers(1, top + 1) - .15) * ST
        if kind == 0:  # a balcony: its floor, its rail
            slab(z, 1.7, 0, .75, y, .12, (48, 52, 56)); a = at(z + 1.7 / c.R2, 0 if side > 0 else .75); u = .75 / c.R2
            P.quad((a[0], y + .45, a[1]), (u, 0, -u), (0, -.45, 0), c.railing(60, 30, 7))
        elif kind == 1:  # an awning over a shop door, and its light on the ground
            slab(z, 1.2, 0, .8, .78 * ST, .1, (90, 40, 34), lambda w, h: np.where((np.arange(h)[:, None, None] // 9 % 2 == 0), [70, 24, 22], [62, 60, 56]).repeat(w, 1).astype(np.uint8))
        elif kind == 2:
            for q in range(2): slab(z + q * .8, .7, .1, .62, y, .5, (74, 82, 86))
        else:  # pipes down to the street
            for q in (.1, .24): slab(z + q, .14, 0, .3, y, y, (58, 50, 44))
        z += r.uniform(1.4, 2.2)
    # the light of its doors on the wet pavement
    x, zz = c.mapped(0); d = ((x - zz) - wall) / c.R2 * side; run = (x + zz - wall) / 2; on = (P.y == 0) & (d > 0) & (run > z0) & (run < z1)
    n = np.clip(.45 + np.sin(run * 2.1 + seed) * .55, 0, 1) * np.clip(np.minimum(run - z0, z1 - run) / .5, 0, 1)
    P.rgb[on] += (np.array([92, 56, 20.]) * (np.exp(-(d / 1.1) ** 2) * n)[..., None])[on]; P.rgb[on & (d < .14)] *= .4


def blade(P, K, i, wall, side, z, y, storeys):
    """A great sign across the street's wall, so it faces the camera."""
    f, x0, x1, y0, y1 = c.SIGNS[i]; w = (x1 - x0) / (y1 - y0) * storeys * ST; d = .16 if side > 0 else -(.16 + w)
    c.sign(P, K, i, 'F', (z + wall + d / c.R2, z - d / c.R2), 0, y * ST, storeys)


def quarter(P, K):
    c.canyon(P, K); r = lambda *a, **k: c.terrace(P, K, *a, **k); h = lambda *a, **k: c.houses(P, K, *a, foot=0, **k)
    # a footbridge up the screen, over the canyon, from one street end to the other front: all deck and rails
    a, b = np.array([34.5, 86.5]), np.array([42.5, 94.5]); y = -1.0 * ST; q = np.array([1, -1]) / c.R2 * 1.2
    r([tuple(a - q), tuple(a + q), tuple(b + q), tuple(b - q)], y, True)
    for s in (-1, 1):
        for t in np.arange(0, 1.001, .045): o = a + (b - a) * t + q * s * .96; P.quad((o[0] - .03, y + .6, o[1] + .03), (.05, 0, -.05), (0, -.6, 0), c.plate(6, 40, (52, 54, 58), 1.5))
        o = a + q * s * .96 - np.array([.04, -.04]); P.quad((o[0], y + .62, o[1]), (.07, 0, -.07), (b[0] - a[0], 0, b[1] - a[1]), c.plate(8, 400, (74, 76, 78), 1.5))
        for t in (.12, .4, .68, .95): o = a + (b - a) * t + q * s * .9; P.lamps.append((o[0], y, o[1], 1.05))
    # the block left of the street up the screen: a wall along x, a corner of 135 degrees, a front straight on
    r(WEST_BACK, ST); h('S', (37, 104), [(4, [(L, 2.4), (V, 1.6)], 2)]); h('F', (41, 104), [(4 * c.R2, [(V, 2), (G, .7), (B, 1.2), (V, 1.8)], 2)]); r(WEST, 2 * ST)
    stall(P, K, 51, 'F', (41, 104), .3, 5.1); stall(P, K, 53, 'S', (37, 104), .3, 3.3); c.fold(P, K, ('S', (41, 104)), ('F', (41, 104)), 0, 2 * ST)
    # the one right of it: straight on, a corner of 135 degrees, then a wall along z
    r(EAST_BACK, ST); h('F', (49, 96), [(4 * c.R2, [(V, 1.7), (D, 1), (V, 2.2)], 3)]); h('E', (53, 92), [(6, [(L, 2.4), (G, .8), (L, 2.6)], 3), (4, [(L, 2.4), (B, 1.4)], 1)]); r(EAST, 3 * ST)
    stall(P, K, 55, 'F', (49, 96), .25, 5.1); stall(P, K, 52, 'E', (53, 92), .4, 5); c.fold(P, K, ('F', (53, 92)), ('E', (53, 92)), 0, 3 * ST)
    # the near ones, low towards the street behind them: a square corner, then a front straight on
    r(SOUTH_LOW, ST); h('S', (45, 111), [(4, [(L, 2.3), (B, 1.7)], 2), (4, [(V, 1.6), (L, 2.4)], 2)]); h('E', (53, 111), [(3, [(L, 2), (G, 1)], 2)]); r(SOUTH, 2 * ST)
    stall(P, K, 56, 'S', (45, 111), .3, 6.9); c.pier(P, K, 53, 111, 0, 2 * ST)
    r(RIGHT_LOW, ST); h('F', (58.5, 105.5), [(4.5 * c.R2, [(V, 2), (B, 1.2), (D, .9), (V, 2.1)], 2)]); h('E', (63, 101), [(4, [(L, 2.5), (V, 1.5)], 2), (4, [(L, 4)], 1)]); r(RIGHT, 2 * ST)
    stall(P, K, 54, 'F', (58.5, 105.5), .3, 5.7); c.fold(P, K, ('F', (63, 101)), ('E', (63, 101)), 0, 2 * ST)
    ridge(P, K, LEFT_WALL, 97, 100, 2, 1, 1); ridge(P, K, LEFT_WALL, 105.5, 108, 1, 1, 4); ridge(P, K, RIGHT_WALL, 93, 96, 3, -1, 2); ridge(P, K, RIGHT_WALL, 101.5, 105.4, 2, -1, 3)
    for i, w, s, z, y, n in ((5, LEFT_WALL, 1, 99.6, 2.4, 1.9), (9, RIGHT_WALL, -1, 95.6, 3.2, 2.6), (3, RIGHT_WALL, -1, 105, 2.1, 1.7)): blade(P, K, i, w, s, z, y, n)
    c.sign(P, K, 1, 'E', (53, 92), 4.9, 3.3 * ST, 2.4); c.sign(P, K, 7, 'F', (41, 104), 3.7, 2.6 * ST, 1.5); c.sign(P, K, 2, 'E', (53, 111), 2.1, 2.2 * ST, 1.7)
    for n, x, z, y in (('clim-grande', 41, 101.4, 2), ('cuve-ventilateur', 42.6, 99.6, 2), ('clim-basse', 39, 103, 2), ('cheminee', 49.5, 92.6, 3), ('clim-grande', 51.8, 90.6, 3), ('cuve-petite', 48.2, 94, 3),
                       ('clim-basse', 47.2, 110, 2), ('cuve-ventilateur', 51, 109.4, 2), ('clim-basse', 61.4, 100.4, 2), ('cheminee', 59.2, 102.6, 2), ('clim-basse', 39.8, 97.2, 1), ('cuve-petite', 48.6, 88.6, 1)): c.piece(P, K, n, x, y * ST, z)


if __name__ == '__main__':
    FRONTS = sys.argv[3]
    c.main(*sys.argv[1:], dress=quarter)
