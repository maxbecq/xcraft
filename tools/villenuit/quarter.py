"""A corner of the newer city in its four directions, 45 degrees apart: streets along x, along z, straight across the
screen (its houses seen from the front) and straight up it (its walls edge on: roofs, ledges and what sticks out of
them tell it). Beside the canyon of canyon.py, whose pieces it uses.

  VILLENUIT_MAP=<plan.json> [VILLENUIT_VIEW=canyon] python3 quarter.py <out.png> <mosaic.png> <frontal paintings dir> <drawn pieces dir> <elements dir>
VILLENUIT_VIEW=canyon: the canyon's own picture, with the two blocks beside it.
"""
import os, sys
import numpy as np
import canyon as c
from canyon import B, D, G, L, ST, UP, V, stall

ALONE = os.environ.get('VILLENUIT_VIEW') == 'canyon'
if not ALONE: c.CX, c.CY = -38.0, -57.9
# blocks: outline (x, z) and storeys; the plan (its polygons) holds the same outlines
WEST_BACK, WEST = [(37, 98), (40, 95), (42, 97), (37, 102)], [(37, 102), (42, 97), (45, 100), (41, 104), (37, 104)]
EAST_BACK, EAST = [(44, 91), (53, 82), (53, 86), (46, 93)], [(46, 93), (53, 86), (53, 92), (49, 96)]
SOUTH, SOUTH_LOW = [(48, 108), (53, 108), (53, 111), (45, 111)], [(48, 108), (50.5, 105.5), (53, 108)]
RIGHT, RIGHT_LOW = [(56.5, 103.5), (63, 97), (63, 101), (58.5, 105.5)], [(54.5, 101.5), (63, 93), (63, 97), (56.5, 103.5)]
LEFT_WALL, RIGHT_WALL = -55, -47  # x - z of the two sides of the street that runs up the screen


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


def beside(P, K):
    """The two blocks between the canyon and the street that runs up the screen."""
    r = lambda *a, **k: c.terrace(P, K, *a, **k); h = lambda *a, **k: c.houses(P, K, *a, foot=0, **k)
    # the block left of the street up the screen: a wall along x, a corner of 135 degrees, a front straight on
    r(WEST_BACK, ST); h('S', (37, 104), [(4, [(L, 2.4), (V, 1.6)], 2)]); h('F', (41, 104), [(4 * c.R2, [(V, 1.4), (B, 2.9), (V, 1.4)], 2)]); r(WEST, 2 * ST)
    stall(P, K, 51, 'F', (41, 104), .25, 1.2); stall(P, K, 53, 'F', (41, 104), 4.3, 1.2, 330); stall(P, K, 53, 'S', (37, 104), .3, 3.3); c.fold(P, K, ('S', (41, 104)), ('F', (41, 104)), 0, 2 * ST)
    c.great(P, 'entree', 'F', (41, 104), 2.8, 0, 2.3 * ST, .35)
    x, z = c.mapped(0); on = P.y == 0; d = ((x + z - 145) / c.R2).clip(0); u = (x - z + 63) / c.R2 - 2.8  # the light of its doors on the wet ground
    P.rgb[on] += (np.array([120, 68, 22.]) * (np.exp(-(d / 1.3) ** 2 - (u / (.7 + d * .3)) ** 2) * (d > 0))[..., None])[on]
    # the near ones, low towards the street behind them: a square corner, then a front straight on
    r(SOUTH_LOW, ST); h('S', (45, 111), [(4, [(L, 2.3), (B, 1.7)], 2), (4, [(V, 1.6), (L, 2.4)], 2)]); h('E', (53, 111), [(3, [(L, 2), (G, 1)], 2)]); r(SOUTH, 2 * ST)
    stall(P, K, 56, 'S', (45, 111), .3, 6.9); c.pier(P, K, 53, 111, 0, 2 * ST)
    ridge(P, K, LEFT_WALL, 97, 100, 2, 1, 1); ridge(P, K, LEFT_WALL, 105.5, 108, 1, 1, 4); blade(P, K, 5, LEFT_WALL, 1, 99.6, 2.4, 1.9)
    c.sign(P, K, 2, 'E', (53, 111), 2.1, 2.2 * ST, 1.7)
    for n, x, z, y in (('clim-grande', 41, 101.4, 2), ('cuve-ventilateur', 42.6, 99.6, 2), ('clim-basse', 39, 103, 2), ('clim-basse', 47.2, 110, 2), ('cuve-ventilateur', 51, 109.4, 2), ('clim-basse', 39.8, 97.2, 1)): c.piece(P, K, n, x, y * ST, z)


def near(P, K): c.canyon(P, K); beside(P, K)


def quarter(P, K):
    near(P, K); r = lambda *a, **k: c.terrace(P, K, *a, **k); h = lambda *a, **k: c.houses(P, K, *a, foot=0, **k)
    # the one right of it: straight on, a corner of 135 degrees, then a wall along z
    r(EAST_BACK, ST); h('F', (49, 96), [(4 * c.R2, [(V, 1.7), (D, 1), (V, 2.2)], 3)]); h('E', (53, 92), [(6, [(L, 2.4), (G, .8), (L, 2.6)], 3), (4, [(L, 2.4), (B, 1.4)], 1)]); r(EAST, 3 * ST)
    stall(P, K, 55, 'F', (49, 96), .25, 5.1); c.great(P, 'verriere', 'F', (49, 96), 2.8, 1.02 * ST, 2.85 * ST, .2); stall(P, K, 52, 'E', (53, 92), .4, 5); c.fold(P, K, ('F', (53, 92)), ('E', (53, 92)), 0, 3 * ST)
    r(RIGHT_LOW, ST); h('F', (58.5, 105.5), [(4.5 * c.R2, [(V, 2), (B, 1.2), (D, .9), (V, 2.1)], 2)]); h('E', (63, 101), [(4, [(L, 2.5), (V, 1.5)], 2), (4, [(L, 4)], 1)]); r(RIGHT, 2 * ST)
    stall(P, K, 54, 'F', (58.5, 105.5), .3, 5.7); c.fold(P, K, ('F', (63, 101)), ('E', (63, 101)), 0, 2 * ST)
    ridge(P, K, RIGHT_WALL, 93, 96, 3, -1, 2); ridge(P, K, RIGHT_WALL, 101.5, 105.4, 2, -1, 3)
    for i, w, s, z, y, n in ((9, RIGHT_WALL, -1, 95.6, 3.2, 2.6), (3, RIGHT_WALL, -1, 105, 2.1, 1.7)): blade(P, K, i, w, s, z, y, n)
    c.sign(P, K, 1, 'E', (53, 92), 4.9, 3.3 * ST, 2.4)
    for n, x, z, y in (('cheminee', 49.5, 92.6, 3), ('clim-grande', 51.8, 90.6, 3), ('cuve-petite', 48.2, 94, 3),
                       ('clim-basse', 61.4, 100.4, 2), ('cheminee', 59.2, 102.6, 2), ('cuve-petite', 48.6, 88.6, 1)): c.piece(P, K, n, x, y * ST, z)


if __name__ == '__main__':
    c.main(*sys.argv[1:], dress=near if ALONE else quarter)
