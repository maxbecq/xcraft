"""Paints the Nid (z_nid.py, bake=) after its board: rusted plates flush with one another, their seams, worn edges, the team's blue
bands, dark floors, and the light: each spot's shade, the glow of the lamps and of the ring round them, all in the picture.
Usage: python z_nid_paint.py <work dir> <rust sheet.png> <steel sheet.png> [out size]   (writes couleur.png)"""
import json
import os
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, map_coordinates
from scipy.spatial import cKDTree

D, RUST, STEEL = sys.argv[1:4]
J = json.load(open(os.path.join(D, "nid.json")))
Z = np.load(os.path.join(D, "nid-cartes.npz"))
on = Z["plein"]
P, L, Q, N, A = (Z[k][on].astype(np.float32) for k in ("place", "repere", "piece", "normale", "ombre"))
K, O, E = np.rint(Q[:, 0]).astype(int), np.rint(Q[:, 1]), Q[:, 2]
ao = np.clip(A[:, 0], 0, 1)
n = len(P)
KI = {k: i for i, k in enumerate(J["kinds"])}
sel = lambda *k: np.flatnonzero(np.isin(K, [KI[x] for x in k]))
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
line = lambda d, w: np.exp(-(d / w) ** 2)
VOL = np.random.default_rng(3).random((48, 48, 48)).astype(np.float32)


def noise(p, s=0):
    f = (p + s * 7.31) % 48
    i = np.floor(f)
    t = f - i
    return map_coordinates(VOL, (i + t * t * (3 - 2 * t)).T, order=1, mode="grid-wrap")


def fbm(p, s=0, k=4):
    return sum(noise(p * 2.03 ** i, s + i) * 0.5 ** (i + 1) for i in range(k)) / (1 - 0.5 ** k)


def sheet(path, scale):
    """A tiling picture laid from the three sides, its light alone, about 1."""
    a = np.asarray(Image.open(path).convert("L").resize((1024, 1024), Image.LANCZOS), np.float32)
    a /= a.mean()
    w = np.abs(N) ** 4
    w /= w.sum(1, keepdims=True) + 1e-9
    out = np.zeros(n, np.float32)
    for ax, (i, j) in enumerate(((1, 2), (0, 2), (0, 1))):
        c = np.stack([-P[:, j] * scale * 1024, P[:, i] * scale * 1024])
        out += w[:, ax] * map_coordinates(a, c, order=1, mode="grid-wrap")
    return out


rust, steel = sheet(RUST, 0.55), sheet(STEEL, 0.5)
big, mid, fine = fbm(P * 3.1, 1), fbm(P * 9.0, 2), fbm(P * 34, 3)
rnd = lambda k: VOL[(k * 7).astype(int) % 48, (k * 13 + 5).astype(int) % 48, (k * 29 + 11).astype(int) % 48]
rgb = np.zeros((n, 3), np.float32)
col = lambda *c: np.array(c, np.float32)
lerp = lambda a, b, t: a * (1 - t[:, None]) + b * t[:, None]


def rusted(i, tone=1.0, dark=0.5):
    """Orange rust over brown steel, in broad torn patches."""
    t = step(0.36, 0.66, big[i] * 0.55 + mid[i] * 0.45 + 0.10 * (0.5 - dark))
    c = lerp(col(92, 55, 31), col(156, 75, 25), t)
    c = lerp(c, col(60, 43, 32), step(0.56, 0.68, mid[i] * 0.6 + fine[i] * 0.4) * 0.6)
    c = lerp(c, col(188, 97, 36), step(0.58, 0.76, mid[i] * 0.5 + big[i] * 0.5) * 0.4)
    return c * (0.62 + 0.38 * np.clip(rust[i], 0.4, 1.7) + 0.16 * (fine[i] - 0.5))[:, None] * np.asarray(tone)[..., None]


def steeled(i, base, tone=1.0):
    c = col(*base) * (0.55 + 0.45 * np.clip(steel[i], 0.4, 1.8) + 0.30 * (mid[i] - 0.5) + 0.2 * (fine[i] - 0.5))[:, None]
    return lerp(c, col(92, 52, 30), step(0.58, 0.70, big[i] * 0.4 + mid[i] * 0.6) * 0.45) * np.asarray(tone)[..., None]


def seam(i, d, w=0.007):
    """A joint between flush plates: a fine dark line, a lit lip beside it."""
    global rgb
    rgb[i] *= (1 - 0.72 * line(d, w))[:, None]
    rgb[i] *= (1 + 0.22 * line(np.abs(d) - w * 2.2, w * 0.8))[:, None]


r, a = np.hypot(P[:, 0], P[:, 1]), np.arctan2(P[:, 0], -P[:, 1])
sector = lambda i, m, off=0.0: (lambda q: (np.floor(q), (0.5 - np.abs(q - np.floor(q) - 0.5)) * 2 * np.pi / m * r[i]))(a[i] / (2 * np.pi) * m + off)
BLUE = col(38, 84, 206)

# ---- the wing cases: plates along the free edge, plates down to the rim
i = sel("coque")
u, v = L[i, 0], L[i, 1]
# the board's own joints, read off it (z_nid.py mesure): one along the opening, two across, a case; (along the rim, up to the edge)
JOINTS = {-1: ([(0.0, 0.18), (0.07, 0.33), (0.12, 0.45), (0.21, 0.58), (0.31, 0.64), (0.38, 0.71), (0.44, 0.80), (0.60, 0.88), (1, 0.92)],
               [(0.31, 0.64), (0.42, 0.52), (0.60, 0.30), (0.78, 0)], [(0.44, 0.80), (0.47, 0.90), (0.49, 1)]),
          1: ([(0.04, 0.0), (0.12, 0.25), (0.21, 0.44), (0.27, 0.63), (0.32, 0.82), (0.50, 0.90), (1, 0.93)],
              [(0.21, 0.44), (0.38, 0.28), (0.60, 0.13), (0.80, 0)], [(0.29, 0.70), (0.40, 0.62), (0.70, 0.54), (1, 0.50)])}
WAY = np.array((2.5, 1.75), np.float32)                      # about their lengths, in tiles


def apart(q, pts):
    """How far each point lies from a broken line."""
    pts, best = np.array(pts, np.float32) * WAY, np.full(len(q), 9.0, np.float32)
    for p0, p1 in zip(pts, pts[1:]):
        w = p1 - p0
        t = np.clip((q - p0) @ w / (w @ w), 0, 1)
        best = np.minimum(best, np.hypot(*(q - p0 - t[:, None] * w).T))
    return best


def rounded(p):
    """A broken line with its corners cut round."""
    p = np.array(p, np.float32)
    for _ in range(3):
        p = np.concatenate([p[:1], np.stack([p[:-1] * 0.75 + p[1:] * 0.25, p[:-1] * 0.25 + p[1:] * 0.75], 1).reshape(-1, 2), p[-1:]])
    return p


JOINTS = {s: [rounded(l) for l in lines] for s, lines in JOINTS.items()}
cuts, plate = np.full(len(i), 9.0, np.float32), np.zeros(len(i))
for s, lines in JOINTS.items():
    m = L[i, 2] * s > 0
    q = np.c_[u[m], v[m]] * WAY
    cuts[m] = np.minimum.reduce([apart(q, l) for l in lines])
    over = [v[m] > np.interp(u[m], *l.T) for l in lines]
    plate[m] = over[0] + 2 * (over[1] & ~over[0]) + 4 * (over[2] & (over[0] if s < 0 else ~over[0])) + 9 * (s > 0)
# rust brushed over: broad patches drawn out along the plate, close in tone, a darker border to each plate
along = np.c_[u * 5.0, v * 9.0, L[i, 2] * 3]
broad, brush = fbm(along * 0.9, 11, 4), fbm(np.c_[u * 14, v * 60, L[i, 2]], 12, 3)
t = step(0.36, 0.64, broad * 0.8 + mid[i] * 0.2)
c = lerp(col(90, 51, 26), col(156, 72, 20), t)
c = lerp(c, col(66, 43, 29), step(0.60, 0.74, brush * 0.45 + mid[i] * 0.55) * 0.55)
c = lerp(c, col(182, 90, 30), step(0.56, 0.72, broad * 0.6 + brush * 0.4) * 0.40)
rgb[i] = c * (0.80 + 0.20 * np.clip(rust[i], 0.5, 1.5) + 0.10 * (brush - 0.5))[:, None] * (0.90 + 0.24 * rnd(plate + 3.0))[:, None]
rgb[i] *= (1 - 0.30 * np.exp(-np.minimum(cuts, np.minimum(v, 1 - v) * 1.75) / 0.045))[:, None]
streak = fbm(np.c_[u * 46, v * 5, L[i, 2]], 9, 3)
rgb[i] *= (1 - 0.16 * step(0.52, 0.70, streak) * (1 - 0.5 * v))[:, None]
seam(i, cuts, 0.0085)
d = np.zeros(len(i), np.float32)
for s, (x, y, z, k) in J["bands"].items():
    m = L[i, 2] * float(s) > 0
    d[m] = np.abs(P[i[m]] @ col(x, y, z) - k)
f = 1 - step(0.055, 0.0585, d)
wear = step(0.665, 0.70, fine[i] * 0.55 + mid[i] * 0.45)
paint = BLUE * (0.92 + 0.22 * (mid[i] - 0.5) + 0.12 * (fine[i] - 0.5))[:, None] * (1 - 0.6 * line(cuts, 0.0085))[:, None]
rgb[i] *= (1 - 0.45 * line(d - 0.063, 0.006))[:, None]
rgb[i] = lerp(rgb[i], paint, f * (1 - 0.8 * wear))
edge_v = np.minimum(1 - v, 9) * 1.75                       # the free edge, worn bright
rgb[i] = lerp(rgb[i], col(214, 134, 84), line(edge_v, 0.024) * (0.60 + 0.4 * mid[i]) * (1 - f))
i = sel("chant")
rgb[i] = rusted(i, 1.0)
i = sel("doublure")
u, v = L[i, 0], L[i, 1]
rgb[i] = steeled(i, (98, 82, 67))
seam(i, np.minimum(np.abs((u * 5) % 1 - 0.5) * 0.45, np.abs(v - 0.57) * 1.7), 0.008)
i = sel("nervure")
rgb[i] = steeled(i, (176, 122, 78))

# ---- the base
i = sel("rouille")
rgb[i] = rusted(i, (0.94 + 0.16 * rnd(O[i])) * (0.80 + 0.22 * step(0.2, 0.8, N[i, 2])))
j = i[(O[i] == 1)]                                           # the rim's own plates
q, d = sector(j, 22, 0.5)
rgb[j] *= (0.90 + 0.22 * rnd(q + 40))[:, None]
seam(j, d, 0.006)
i = sel("bandeau")
rgb[i] = BLUE * (0.92 + 0.22 * (mid[i] - 0.5))[:, None]
rgb[i] = lerp(rgb[i], col(70, 48, 38), step(0.67, 0.70, fine[i] * 0.55 + mid[i] * 0.45) * 0.8)
i = sel("sombre")
rgb[i] = steeled(i, (62, 53, 46))
i = sel("platine")
rgb[i] = steeled(i, (84, 76, 66))
i = sel("sol")
rgb[i] = steeled(i, (72, 62, 53))
q, d = sector(i, 22)
rgb[i] *= (0.88 + 0.26 * rnd(q + 90))[:, None]
seam(i, d, 0.007)
i = sel("disque")
rgb[i] = steeled(i, (84, 72, 61))
out = r[i] > 0.62
q, d = sector(i, 14, 0.5)
g = np.floor(P[i] @ col(0.8, 0.6, 0) / 0.31), np.floor(P[i] @ col(-0.6, 0.8, 0) / 0.46)
d2 = np.minimum((0.5 - np.abs((P[i] @ col(0.8, 0.6, 0) / 0.31) % 1 - 0.5)) * 0.31, (0.5 - np.abs((P[i] @ col(-0.6, 0.8, 0) / 0.46) % 1 - 0.5)) * 0.46)
rgb[i] *= np.where(out, 0.90 + 0.22 * rnd(q + 60), 0.88 + 0.20 * rnd(np.abs(g[0] * 5 + g[1] * 3) + 70))[:, None]
seam(i, np.where(out, d, d2), 0.0065)
seam(i, r[i] - 0.67, 0.006)

# ---- arms, beetle
i = sel("bras")
rgb[i] = steeled(i, (142, 101, 68), 0.95 + 0.2 * rnd(O[i]))
i = sel("acier")
rgb[i] = steeled(i, (98, 88, 76))
i = sel("corps")
rgb[i] = steeled(i, (104, 80, 62))
back = O[i] == O[i].min()                                     # its back alone is in rings
rgb[i] *= (1 - 0.5 * line((np.abs(L[i, 1]) * 4) % 1 - 0.5, 0.06) * back)[:, None]
own = np.unique(O[i])
i = i[(O[i] == own[1]) | (O[i] == own[2])]                    # its collar and head: copper plates, a joint down the middle and one across
x, y, z = np.abs(L[i, 0]), L[i, 1], L[i, 2]
rgb[i] = 0.55 * steeled(i, (150, 98, 62)) + 0.45 * rusted(i, 1.0)
cut = np.maximum(line(x - 0.03, 0.05) * (z > 0), line(y - 0.15 + 0.9 * x * x, 0.06) * (z > -0.2))
lip = np.maximum(line(x - 0.12, 0.05) * (z > 0), line(y - 0.03 + 0.9 * x * x, 0.05) * (z > -0.2))
rgb[i] = lerp(rgb[i], col(214, 150, 98), lip * 0.55) * (1 - 0.68 * cut)[:, None]
i = sel("elytre")
x, y, z = np.abs(L[i, 0]), L[i, 1], L[i, 2]
rgb[i] = rusted(i, 1.12)
f = np.maximum((1 - step(0.055, 0.075, np.abs(z - 0.36))) * (y > -0.52), (1 - step(0.05, 0.066, np.abs(y + 0.50 + 0.25 * (z - 0.36)))) * (z > 0.33) * (z < 0.90))
rgb[i] = lerp(rgb[i], np.broadcast_to(BLUE, (len(i), 3)), f)
back = (N[i] * (P[i] - col(0.0, 0.235, 0.30))).sum(1) < 0     # the inside of an open case
rgb[i[back]] = steeled(i[back], (52, 44, 38))
i = sel("aile")
t, s = L[i, 0], L[i, 1]
rgb[i] = col(150, 134, 108) * (0.74 + 0.34 * mid[i] + 0.12 * t)[:, None] * (1 - 0.30 * line(np.abs(s) - 0.45, 0.25))[:, None]
vein = np.maximum.reduce([line(np.abs(s) - 0.97, 0.10), line(s - 0.12, 0.06), line(s + 0.8 - 1.3 * (t - 0.30), 0.09) * (t > 0.3) * (t < 0.85), line(s - 0.12 - 1.3 * (t - 0.5), 0.09) * (t > 0.5)])
rgb[i] = lerp(rgb[i], col(222, 168, 88), vein * 0.8)

# ---- the edges: bright where they stand out, dark where they fold in; then the light
blue = (rgb[:, 2] > rgb[:, 0] * 1.6) & (rgb[:, 2] > 90)
e = step(0.997, 0.93, E) * ~np.isin(K, [KI["aile"], KI["coque"]])
proud = e * step(0.42, 0.62, ao) * (0.35 + 0.65 * step(0.35, 0.6, mid)) * ~blue
warm = np.isin(K, [KI[k] for k in ("rouille", "chant", "elytre", "bras")])
rgb = lerp(rgb, np.where(warm[:, None], col(218, 140, 90), col(134, 122, 106)), proud * 0.62)
sun = np.clip(N @ (col(-0.45, -0.50, 0.75) / np.linalg.norm((0.45, 0.50, 0.75))), -1, 1)
shade = (0.40 + 0.66 * step(0.10, 0.92, ao)) * (0.90 + 0.17 * sun + 0.06 * N[:, 2])
shade = np.where(np.isin(K, [KI["doublure"], KI["nervure"], KI["chant"]]), 0.62 + 0.45 * shade, shade)   # the lining still reads in the dark
rgb *= np.where(blue, 0.55 + 0.45 * shade, shade)[:, None]
earth = (1 - step(0.0, 0.09, P[:, 2])) * 0.35
rgb *= (1 - earth)[:, None]
G = np.array(J["lueurs"], np.float32)
dist = cKDTree(G).query(P)[0]
halo = np.exp(-(np.maximum(dist - 0.018, 0) / 0.066)) * (ao > 0.12)
rgb += col(16, 118, 108) * (halo * np.where(blue, 0.15, np.where(K == KI["coque"], 0.72, np.where(K == KI["corps"], 0.2, 0.45))))[:, None]
low = np.isin(K, [KI[k] for k in ("disque", "sol", "bras", "corps", "elytre", "aile", "sombre")]) & (r < 0.97)
ring = np.hypot(r - 0.615, np.maximum(P[:, 2] - 0.21, 0) * 0.9)
rgb += col(150, 82, 8) * (np.exp(-np.maximum(ring - 0.02, 0) / 0.055) * low * np.where(blue, 0, 0.60))[:, None]

img = np.zeros((*on.shape, 3), np.float32)
img[on] = np.clip(rgb, 0, 250)
idx = distance_transform_edt(~on, return_distances=False, return_indices=True)
img = img[tuple(idx)][::-1]
im = Image.fromarray(img.astype(np.uint8))
size = int(sys.argv[4]) if len(sys.argv) > 4 else im.width
im.resize((size, size), Image.LANCZOS).save(os.path.join(D, "couleur.png"))
print("texels", n, "%.0f %% of the picture" % (100 * on.mean()))
