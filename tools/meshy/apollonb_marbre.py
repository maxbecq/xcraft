"""Apollon B: his skin (a trial at first), cream white going pink leaning to skin, marbled with gold (the user on v9h, 16/12: « Serait-ce possible de
tenter un jaune tirant vers le blanc et marbré or pour sa peau? »). Painted in the texture, matte: each texel's colour
from its place on the mesh (veins through the body, not along the atlas's islands) and the light and shade Meshy baked
there. Used by apollonb.py (the body's atlas) and apollonb-poignet.py (the common fist's own image),
by default since v9k (« Pour Apollon on garde le marbre »); APOLLON_PEAU=meshy gives back Meshy's skin.
"""
import os
import numpy as np

ON = os.environ.get("APOLLON_PEAU") != "meshy"  # (kept, the user on v9k, 16/12: « Pour Apollon on garde le marbre »;
# APOLLON_PEAU=meshy gives back Meshy's skin)
IVORY = np.array([0.86, 0.71, 0.63])   # cream white (v9j; v9i's [1, 0.9, 0.62] read « un jaune verdâtre », the user
# wanting « un blanc crème, jaune qui tire sur la peau »; v9k warmer, toward pink: « encore trop proche du vert et
# pas suffisamment vers le rose »)
CLOUD = np.array([0.80, 0.57, 0.50])  # broad clouds in it, of skin
# (v9l both darker, the veins deeper and wider: « Le marbre est trop éblouissant, on ne voit pas ses motifs », the user
# 16/12 on the game's video; near white, the game's light burnt it out)
GOLD = np.array([0.70, 0.42, 0.12])   # the veins


def _warp(P, seed):
    r = np.random.default_rng(seed)
    t = np.zeros(len(P))
    for i in range(1, 5):
        d = r.normal(size=3); d /= np.linalg.norm(d)
        t += np.sin(P @ d * (6.0 * 1.9 ** i) + r.uniform(0, 6.3)) / 1.7 ** i
    return t


def marble(P, shade):
    """P (n, 3) places in metres, shade (n,) Meshy's light about 1: the skin's colours (n, 3)."""
    P = np.asarray(P, np.float64)
    a = np.array([0.35, 0.25, 0.9]); a /= np.linalg.norm(a)
    t = P @ a * 22.0 + 2.6 * _warp(P, 7)                                  # the main veins, slanting
    v1 = np.clip(1 - np.abs(np.sin(t)) / 0.15, 0, 1) ** 1.3
    b = np.array([-0.8, 0.3, 0.5]); b /= np.linalg.norm(b)
    t2 = P @ b * 47.0 + 3.0 * _warp(P * 1.7, 11)                          # finer ones, fainter
    v2 = np.clip(1 - np.abs(np.sin(t2)) / 0.08, 0, 1) ** 2 * 0.7
    cl = np.clip(0.5 + 0.5 * _warp(P * 0.7, 3), 0, 1) ** 2 * 0.6          # the clouds
    col = IVORY + (CLOUD - IVORY) * cl[:, None]
    v = np.clip(np.maximum(v1, v2), 0, 1)[:, None]
    col = col + (GOLD - col) * v
    s = np.clip(np.asarray(shade, np.float64), 0.72, 1.1) ** 0.6  # (Meshy's shade softened: darker, the yellow went olive)
    return np.clip(col * s[:, None] ** np.array([0.8, 1.0, 1.0]), 0, 1)  # (shade warm: kept red, a yellow darkened
    # evenly goes olive)


def raster_places(mesh, polys, w, h, M=None):
    """Each texel the given polygons cover in their UV map: (rows, cols, places (n, 3)), M the object's world matrix."""
    mesh.calc_loop_triangles()
    co = np.array([v.co[:] for v in mesh.vertices])
    if M is not None: co = co @ np.array(M)[:3, :3].T + np.array(M)[:3, 3]
    uvl = mesh.uv_layers.active.data
    rows, cols, pl = [], [], []
    want = set(polys)
    for tri in mesh.loop_triangles:
        if tri.polygon_index not in want: continue
        uv = np.array([uvl[l].uv[:] for l in tri.loops]) * [w, h] - 0.5
        p3 = co[list(tri.vertices)]
        x0, y0 = np.floor(uv.min(0)).astype(int); x1, y1 = np.ceil(uv.max(0)).astype(int)
        xs, ys = np.meshgrid(np.arange(max(x0, 0), min(x1, w - 1) + 1), np.arange(max(y0, 0), min(y1, h - 1) + 1))
        xs = xs.ravel(); ys = ys.ravel()
        if not len(xs): continue
        T = np.array([uv[1] - uv[0], uv[2] - uv[0]]).T
        if abs(np.linalg.det(T)) < 1e-9: continue
        l12 = np.linalg.solve(T, np.array([xs - uv[0, 0], ys - uv[0, 1]]))
        l0 = 1 - l12.sum(0)
        ok = (l0 >= -0.02) & (l12[0] >= -0.02) & (l12[1] >= -0.02)
        if not ok.any(): continue
        bc = np.vstack([l0, l12])[:, ok]
        rows.append(ys[ok]); cols.append(xs[ok]); pl.append(bc.T @ p3)
    if not rows: return np.zeros(0, int), np.zeros(0, int), np.zeros((0, 3))
    return np.concatenate(rows), np.concatenate(cols), np.concatenate(pl)


if __name__ == "__main__":  # self-check: veins and clouds within their colours, shade applied
    P = np.random.default_rng(0).uniform(-1, 1, (5000, 3))
    c = marble(P, np.ones(len(P)))
    assert c.shape == (5000, 3) and (c >= 0).all() and (c <= 1).all()
    assert (c @ [0.3, 0.59, 0.11]).mean() > 0.7, "should read pale"
    assert (np.abs(c - GOLD).sum(1) < 0.3).mean() > 0.005, "some gold veins"
    print("ok")
