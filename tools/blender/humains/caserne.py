"""The Caserne made again in Blender (the user, 25/12: « Caserne à reprendre dans Blender ») to its sketch
(sources-3d/2d/caserne-meshy/caserne-sketch.png), at the measures of the Meshy model it takes the place of: a fort on four
copper feet, four corner towers, its gate between two pylons, the vat and the still on its roof. Same bounds to the
thousandth: models.ts VATS finds the vat's glass by its place in them. Its armillary and its line of energy are parts of
their own (caserne-dress.glb, sources-3d/humains-alchimisterie-0304/casernedress.mjs).

  blender -b --factory-startup -P tools/blender/humains/caserne.py -- <out, without extension> [samples]
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import RGB, Building, V, cook, step  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
b = Building()
batter = lambda y: (1.93 - min(max(y, 0.87), 1.93)) / 1.06


def box(x0, x1, z0, z1, y):
    return [V(x1, y, z0), V(x1, y, z1), V(x0, y, z1), V(x0, y, z0)]


def walls(*at):
    """The same, each side in three: a destroyed building breaks triangle by triangle, a whole side flew off in needles."""
    p = box(*at)
    return [a + (c - a) * u for a, c in zip(p, p[1:] + p[:1]) for u in (0, 0.36, 0.64)]


# four feet
for x in (-1.104, 1.104):
    for z in (-0.978, 0.978):
        b.lathe((x, 0, z), [(0.12, 0.0), (0.125, 0.085), (0.19, 0.095), (0.26, 0.14), (0.26, 0.20), (0.238, 0.21), (0.225, 0.33), (0.18, 0.43), (0.12, 0.465), (0.12, 0.485), (0.155, 0.49), (0.155, 0.60)], 12,
                ['patine'] * 9 + ['fer'] * 2)

# the body: undercarriage, bronze ledge, iron foot, stone, blue band, parapet, paved roof
rows = [(0.33, -0.10, None), (0.57, -0.10, 'fer'), (0.57, 0.05, 'fer'), (0.63, 0.05, 'bronze'), (0.64, 0.03, 'bronze'), (0.85, 0.03, 'fer'), (0.87, 0.0, 'fer'), (1.46, 0.0, 'pierre'), (1.46, 0.018, 'fer'), (1.50, 0.018, 'fer'),
        (1.505, 0.008, 'fer'), (1.70, 0.008, 'bande'), (1.70, 0.028, 'bronze'), (1.755, 0.028, 'bronze'), (1.76, 0.0, 'bronze'), (1.82, 0.0, 'pierre'), (1.82, -0.10, 'pierre'), (1.75, -0.10, 'pierre')]
wx, wz = (lambda y: 1.04 + 0.06 * batter(y)), (lambda y: 0.93 + 0.06 * batter(y))
b.loft([walls(-wx(y) - g, wx(y) + g, -wz(y) - g, wz(y) + g, y) for y, g, _ in rows], [m for *_, m in rows[1:]], 'dalle')

# corner towers, open at the top
rows = rows[2:15] + [(1.93, 0.0, 'pierre'), (1.93, -0.075, 'pierre'), (1.80, -0.075, 'pierre')]
for sx in (1, -1):
    for sz in (1, -1):
        rings = []
        for y, g, _ in rows:
            X, Z = 1.18 + 0.085 * batter(y) + g, 1.03 + 0.085 * batter(y) + g
            x, z = sorted((sx * (0.90 - g), sx * X)), sorted((sz * (0.75 - g), sz * Z))
            rings.append(box(*x, *z, y))
        b.loft(rings, [m for *_, m in rows[1:]], 'noir')

# merlons
def merlon(x0, x1, z0, z1):
    b.loft([box(x0, x1, z0, z1, 1.815), box(x0, x1, z0, z1, 1.92)], 'pierre', 'pierre')
for x in np.linspace(-0.745, 0.745, 6):
    merlon(x - 0.085, x + 0.085, -wz(1.8), -wz(1.8) + 0.10)
    merlon(x - 0.085, x + 0.085, wz(1.8) - 0.10, wz(1.8))
for z in np.linspace(-0.58, 0.58, 5):
    merlon(wx(1.8) - 0.10, wx(1.8), z - 0.085, z + 0.085)
    merlon(-wx(1.8), -wx(1.8) + 0.10, z - 0.085, z + 0.085)

# the gate: two pylons, iron posts and lintel, the leaves set back, a sill, a crest and the banner over it
for sx in (1, -1):
    rows = [(0.42, 0.045, None), (0.50, 0.045, 'fer'), (0.51, 0.02, 'bronze'), (0.72, 0.02, 'bande'), (0.74, 0.0, 'fer'), (1.30, 0.0, 'pierre'), (1.31, 0.022, 'fer'), (1.54, 0.015, 'fer'), (1.55, 0.028, 'fer'), (1.61, 0.028, 'fer'), (1.61, -0.045, 'fer'), (1.50, -0.045, 'fer')]
    b.loft([box(sx * 0.53 - 0.125 - 0.02 * batter(y) - g, sx * 0.53 + 0.125 + 0.02 * batter(y) + g, 0.90 if g >= 0 else 1.03, 1.135 + 0.03 * batter(y) + g, y) for y, g, _ in rows], [m for *_, m in rows[1:]], 'noir')
    b.block(*sorted((sx * 0.31, sx * 0.40)), 0.95, 1.10, [(0.40, 0), (1.27, 0)], 'fer', cap='fer')
b.block(-0.43, 0.43, 0.92, 1.238, [(0.31, 0), (0.40, 0), (0.415, 0.015)], ['fer', 'bronze'], cap='bronze')
b.block(-0.40, 0.40, 0.95, 1.135, [(1.25, 0), (1.38, 0), (1.40, 0.02)], 'fer', cap='fer')
b.block(-0.33, 0.33, 0.95, 1.045, [(1.40, 0), (1.45, 0)], 'bronze', cap='bronze')
b.plate([V(-0.31, 0.41, 1.03), V(0.31, 0.41, 1.03), V(0.31, 1.26, 1.03), V(-0.31, 1.26, 1.03)], None, 'fer')
crest = [(-0.05, 1.345), (-0.05, 1.285), (0, 1.235), (0.05, 1.285), (0.05, 1.345)]
b.plate([V(x, y, 1.16) for x, y in crest], [V(x, y, 1.13) for x, y in crest], 'bronze')
flag = [(-0.14, 1.79), (-0.14, 1.41), (-0.07, 1.455), (0, 1.385), (0.07, 1.455), (0.14, 1.41), (0.14, 1.79)]
hang = lambda y: 1.03 + 0.12 * (1.79 - y) / 0.4
b.plate([V(x, y, hang(y) + 0.012) for x, y in flag], [V(x, y, hang(y)) for x, y in flag], 'bande')
b.pipe([(-0.19, 1.80, 1.035), (0.19, 1.80, 1.035)], 0.018, 'bronze', sides=6, wide=0.03, big=1.5)

# the roof: hatch and its ramp, two grates, the platform of the still and the vat
b.block(-0.30, 0.30, 0.10, 0.52, [(1.745, 0), (1.80, 0), (1.80, 0.055), (1.785, 0.06)], ['fer', 'fer', 'fer'], cap='fer')
b.block(-0.26, 0.26, 0.52, 0.80, [(1.745, 0), (1.765, 0)], 'bronze', cap='bronze')
for x in (-0.56, 0.60):
    b.block(x - 0.12, x + 0.12, 0.28, 0.52, [(1.745, 0), (1.785, 0), (1.785, 0.04), (1.765, 0.045)], 'fer', cap='noir')
    for a in (0.80, 2.34):  # its two crossed bars
        u, n = V(math.cos(a), 0, math.sin(a)) * 0.108, V(-math.sin(a), 0, math.cos(a)) * 0.011
        c = V(x, 1.778, 0.40)
        b.plate([c - u + n, c + u + n, c + u - n, c - u - n], None, 'fer')
b.block(-0.70, 0.62, -0.76, -0.02, [(1.745, 0), (1.77, 0), (1.78, 0.012)], 'fer', cap='fer', cut=0.06)


def clamps(x, z, r0, r1, y0, y1, n, turn=0.0):
    for i in range(n):
        a = turn + i * 2 * math.pi / n
        d, q = V(math.cos(a), 0, math.sin(a)), V(-math.sin(a), 0, math.cos(a))
        c, w = V(x, 0, z), 0.034
        prof = [(r1, y0), (r1, y0 + 0.05), (r0 + 0.035, y1), (r0 - 0.02, y1)]
        b.grid([np.array([c + d * r + V(0, y, 0) - q * w, c + d * r + V(0, y, 0) + q * w]) for r, y in prof], 'fer')
        for e in (1, -1):
            s = [c + d * r + V(0, y, 0) + q * w * e for r, y in prof] + [c + d * (r0 - 0.02) + V(0, y0, 0) + q * w * e]
            b.plate(s if e < 0 else s[::-1], None, 'fer')


# the vat: iron foot in its clamps, glass half full, bronze posts, iron dome
VX, VZ = 0.25, -0.34
b.lathe((VX, 0, VZ), [(0.27, 1.77), (0.27, 1.86), (0.235, 1.93), (0.235, 1.965), (0.21, 1.97), (0.21, 2.10), (0.21, 2.255), (0.21, 2.405), (0.248, 2.41), (0.248, 2.465), (0.225, 2.47), (0.175, 2.525), (0.09, 2.56), (0.05, 2.565), (0.05, 2.60), (0.0, 2.60)], 16,
        ['fer', 'fer', 'bronze', 'bronze', 'verre', 'verre', 'vide', 'bronze', 'bronze', 'bronze'] + ['fer'] * 5)
clamps(VX, VZ, 0.24, 0.335, 1.77, 1.94, 6, math.pi / 6)
for i in range(6):
    a = math.pi / 6 + i * math.pi / 3
    d = V(math.cos(a), 0, math.sin(a)) * 0.235
    b.pipe([V(VX, 1.93, VZ) + d, V(VX, 2.44, VZ) + d], 0.016, 'bronze', sides=5, wide=0.03, big=1.5)
# the still: its bulb on its iron foot, its swan neck down to the platform
AX, AZ = -0.33, -0.34
b.lathe((AX, 0, AZ), [(0.25, 1.77), (0.25, 1.83), (0.21, 1.90), (0.225, 1.905), (0.225, 1.935), (0.205, 1.94), (0.19, 2.0), (0.13, 2.09), (0.075, 2.17), (0.06, 2.20)], 14, ['fer', 'fer', 'bronze', 'bronze', 'bronze', 'patine', 'patine', 'patine', 'patine'])
clamps(AX, AZ, 0.21, 0.30, 1.77, 1.90, 5, math.pi * 0.15)
far = V(-0.60, 0, -0.62)
b.pipe([(AX, 2.18, AZ), (AX, 2.385, AZ), (far[0], 2.385, far[2]), (far[0], 1.775, far[2])], 0.047, 'patine', bend=0.135, sides=8, steps=4, flanges=(-0.36,), big=1.4, wide=0.03)


def marks(P, N):
    x, y, z = P.T
    side = np.abs(N[:, 0]) > np.abs(N[:, 2])
    level = np.abs(N[:, 1]) < 0.5
    got = []
    dark, pale = RGB(18, 16, 16), RGB(196, 186, 164)

    def slot(where, u, w, y0, y1):
        """A narrow window: dark, its sill lit, its head and one side in shade."""
        out = lambda k: np.maximum(np.abs(u) - w - k, np.maximum(y0 - k - y, y - y1 - k))
        k = where & level
        got.append((('pierre',), k * step(out(0.012), 0.003, 0) * (y < y0 + 0.01), pale))
        got.append((('pierre',), k * step(out(0.010), 0.003, 0) * (y >= y0 + 0.01) * 0.55, dark))
        got.append((('pierre',), k * step(out(0), 0.002, 0), dark))
    tower = (np.abs(x) > 0.86) & (np.abs(z) > 0.72)
    pylon = (np.abs(np.abs(x) - 0.53) < 0.17) & (z > 1.0) & (y < 1.35)
    for c in (1.045, -1.045):
        slot(tower & ~side, x - c, 0.017, 1.24, 1.38)
        slot(tower & ~side, x - c, 0.015, 1.03, 1.13)
    for c in (0.90, -0.90):
        slot(tower & side & (np.abs(x) > 1.1), z - c, 0.017, 1.24, 1.38)
    for c in np.linspace(-0.6, 0.6, 7):
        slot(side & ~tower & (np.abs(x) > 1.0), z - c, 0.017, 1.17, 1.32)
    for c in np.linspace(-0.72, 0.72, 7):
        slot(~side & ~tower & (z < -0.9), x - c, 0.017, 1.17, 1.32)
    for c in (0.785, -0.785):
        slot(~side & ~tower & (z > 0.9) & ~pylon & (y < 1.5), x - c, 0.017, 1.17, 1.32)
    for c in (0.53, -0.53):
        slot(pylon & ~side, x - c, 0.019, 0.93, 1.19)
    for c in np.linspace(-0.745, 0.745, 6):
        slot(~side & (y > 1.8) & ~tower, x - c, 0.012, 1.84, 1.89)
    for c in np.linspace(-0.58, 0.58, 5):
        slot(side & (y > 1.8) & ~tower, z - c, 0.012, 1.84, 1.89)
    # rivets along the iron and bronze strips
    along = np.where(side, z, x)
    for h, gap in ((1.48, 0.12), (1.728, 0.12), (0.60, 0.14), (0.68, 0.30), (0.82, 0.30)):
        d = np.hypot((along / gap - np.floor(along / gap) - 0.5) * gap, y - h)
        got.append((('fer', 'bronze'), level * step(d, 0.012, 0.009), RGB(40, 32, 26)))
        got.append((('fer', 'bronze'), level * step(d, 0.009, 0.005), RGB(170, 150, 120)))
    # the feet: a belt of rivets and the seams of their plates
    ax, az = np.abs(x) - 1.104, np.abs(z) - 0.978
    foot = (y < 0.47) & (np.hypot(ax, az) < 0.3)
    turn = np.arctan2(az, ax) / (2 * math.pi) * 12
    arc = np.abs(turn - np.floor(turn) - 0.5) * 2 * math.pi / 12 * np.hypot(ax, az)
    got.append((('patine',), foot * (y > 0.21) * step(np.abs(turn / 2 - np.round(turn / 2)) * 4 * math.pi / 12 * np.hypot(ax, az), 0.006, 0.003), RGB(26, 17, 13)))
    for h in (0.355, 0.175):
        got.append((('patine',), foot * step(np.hypot(arc, y - h), 0.015, 0.011), RGB(30, 20, 15)))
        got.append((('patine',), foot * step(np.hypot(arc, y - h), 0.011, 0.007), RGB(158, 122, 90)))
    # the gate's planks and straps
    gate = (np.abs(z - 1.03) < 0.004) & (np.abs(x) < 0.312)
    seam = np.abs(x / 0.1033 - np.round(x / 0.1033)) * 0.1033
    got.append((('fer',), gate * step(seam, 0.007, 0.003), RGB(12, 11, 12)))
    for h in (0.52, 0.80, 1.08):
        got.append((('fer',), gate * step(np.abs(y - h), 0.026, 0.022), RGB(86, 66, 46)))
        got.append((('fer',), gate * step(np.hypot((x / 0.1033 - np.floor(x / 0.1033) - 0.5) * 0.1033, y - h), 0.013, 0.009), RGB(168, 140, 100)))
    got.append((('fer',), gate * step(np.abs(x), 0.008, 0.004), RGB(8, 7, 8)))
    # the hatch's frame
    # the banner's gold hem and its sign: a triangle through a ring
    flagged = (z > 1.0) & (np.abs(x) < 0.15) & (y > 1.38) & (N[:, 2] > 0.7)
    gold = RGB(176, 146, 74)
    low = np.interp(np.abs(x), (0, 0.07, 0.14), (1.385, 1.455, 1.41))
    got.append((('bande',), flagged * np.maximum(step(np.abs(x), 0.122, 0.127), step(y - low, 0.022, 0.016)), gold))
    cy = 1.62
    ring = np.abs(np.hypot(x, y - cy) - 0.052)
    tri = np.full(len(P), 9.0)
    pts = [(math.cos(a) * 0.078, math.sin(a) * 0.078 + cy) for a in (math.pi / 2, math.pi * 7 / 6, math.pi * 11 / 6)]
    for (ax, ay), (bx, by) in zip(pts, pts[1:] + pts[:1]):
        t = np.clip(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1)
        tri = np.minimum(tri, np.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)))
    got.append((('bande',), flagged * step(np.minimum(ring, tri), 0.0085, 0.005), gold))
    # the vat: the liquid's bright edge
    vat = np.hypot(x - VX, z - VZ) < 0.23
    got.append((('verre',), vat * step(np.abs(y - 2.248), 0.012, 0.004) * 0.8, RGB(150, 240, 170)))
    return got


cook(b, os.path.abspath(args[0]), lambda P, N: np.full(len(P), 9.0), int(args[1]) if len(args) > 1 else 48, marks)
