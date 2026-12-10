"""Thor's dark version, board B v1 (the user, 10/12: « gardons la v1 de la B … au moins sur la V1 ça ressemble à des
motifs »; xcraft-revues/dieux/thor/version-sombre/thor-sombre-B-*.png): the same mesh (thornouveau.py's, before its
cape), repainted:
- the robe in dark brown leather, painted: drawn folds, worn edges and knees, scratches, sewn panels, a hue from warm
  brown to brown-black and a fine grain; the apron's team panel leather too;
- the chest a sober dark steel plate, a cyan chevron pointing up on it;
- the belt and the cuffs dark iron with cyan knotwork (two strands over and under);
- the robe's rune columns and hem runes cyan, in the emissive map, at their own size; the apron's outline cyan;
- the helmet's gold, its cyan eye slit, the boots, the skin and the hammer as they were.
The cape is added after, as for the light one (thornouveau-cape.py).
Usage: Blender -b --factory-startup -P thorsombre.py -- in.glb out.glb [--at=cache.npz]"""
import sys, bpy, numpy as np
args = sys.argv[sys.argv.index("--") + 1:]
src, dst = args[:2]
cache = next((a.split("=", 1)[1] for a in args if a.startswith("--at=")), None)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = bpy.data.objects["corps"]
nt = o.data.materials[0].node_tree
bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
img = bsdf.inputs["Base Color"].links[0].from_node.image
ei = bpy.data.images["thor_runes"]
w, h = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
em = np.array(ei.pixels[:], dtype=np.float32).reshape(h, w, 4)

# Each texel's place on the mesh (x across, y back, z up; the front is -y).
import os
if cache and os.path.exists(cache):
    at = np.load(cache)["at"]
else:
    at = np.full((h, w, 3), np.nan, dtype=np.float32)
    uvl = o.data.uv_layers.active.data
    V = o.data.vertices
    for f in o.data.polygons:
        t = np.array([uvl[i].uv[:] for i in f.loop_indices]) * [w, h]
        vi = [o.data.loops[i].vertex_index for i in f.loop_indices]
        for k in range(1, len(t) - 1):
            a, b_, c = t[0], t[k], t[k + 1]
            x0, x1 = int(max(0, min(a[0], b_[0], c[0]) - 2)), int(min(w - 1, max(a[0], b_[0], c[0]) + 2))
            y0, y1 = int(max(0, min(a[1], b_[1], c[1]) - 2)), int(min(h - 1, max(a[1], b_[1], c[1]) + 2))
            if x1 < x0 or y1 < y0: continue
            yy, xx = np.mgrid[y0:y1 + 1, x0:x1 + 1] + 0.5
            d = (b_[1] - c[1]) * (a[0] - c[0]) + (c[0] - b_[0]) * (a[1] - c[1])
            if abs(d) < 1e-9: continue
            l1 = ((b_[1] - c[1]) * (xx - c[0]) + (c[0] - b_[0]) * (yy - c[1])) / d
            l2 = ((c[1] - a[1]) * (xx - c[0]) + (a[0] - c[0]) * (yy - c[1])) / d
            e = 1.5 / max(1.0, np.ptp(t[:, 0]), np.ptp(t[:, 1]))
            inside = (l1 > -e) & (l2 > -e) & (1 - l1 - l2 > -e)
            pa, pb, pc = (np.array(V[vi[j]].co[:]) for j in (0, k, k + 1))
            pos = l1[..., None] * pa + l2[..., None] * pb + (1 - l1 - l2)[..., None] * pc
            at[y0:y1 + 1, x0:x1 + 1][inside] = pos[inside]
    if cache: np.savez_compressed(cache, at=at)
ok = np.isfinite(at[..., 0])
X, Y, Z = (np.nan_to_num(at[..., i]) for i in range(3))

def box(m, rad):  # share of the square of side 2 rad + 1 round each texel where m holds
    c = np.pad(m.astype(np.float32), rad + 1).cumsum(0).cumsum(1)
    n = 2 * rad + 1
    return (c[n:, n:] - c[:-n, n:] - c[n:, :-n] + c[:-n, :-n])[:h, :w] / n / n

rgb = px[..., :3].copy()
r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
q = b / np.maximum(r, 1e-3)
warm = ok & (r > 0.45) & (r - b > 0.2)
gold = warm & (q < 0.25)  # the gold has next to no blue (b/r under 0.2), the skin keeps some (0.3 to 0.45)
skin = warm & (q > 0.27)
pale = ok & (rgb.min(-1) > 0.45) & (np.ptp(rgb, -1) < 0.22)
blue = ok & (b > r + 0.3)
glyph = ok & (em[..., :3].max(-1) > 0.12)
lum = rgb.mean(-1)
arms = (np.abs(X) > 0.6) & (Z > 1.45)

# Heights on the mesh (thornouveau.py fits him 4.18 high): the robe below the belt, the belt, the chest plate above it,
# the helmet over 3.05.
BELT = (2.24, 2.56)
ROBE_TOP, HELM = BELT[0] + 0.04, 3.05
belt = gold & (Z > BELT[0]) & (Z < BELT[1]) & ~arms & (np.abs(X) < 0.62)
cuffs = gold & (np.abs(X) > 0.5) & (Z > 1.55) & (Z < 2.75)
robe_cloth = (pale | blue) & (Z < ROBE_TOP) & ~arms & ~skin
robe_gold = warm & (Z < ROBE_TOP) & (Z > 0.3) & ~arms & ~glyph  # its gold and the gold's pale lights (no skin there)
chest = pale & (Z >= ROBE_TOP) & (Z < 3.3) & ~skin  # up over his shoulders' straps
chest_gold = gold & (Z >= BELT[1]) & (Z < HELM) & ~cuffs
runes = glyph & (Z < ROBE_TOP)

def noise(p, scales, seed):
    """A sum of waves across the surface (enough for a grain: no two alike within a hand's breadth)."""
    rnd = np.random.default_rng(seed)
    out = np.zeros(p.shape[:-1], np.float32)
    for s in scales:
        for _ in range(3):
            k = rnd.normal(size=3); k = k / np.linalg.norm(k) * s
            out += np.sin(p @ k + rnd.uniform(0, 6.28)) / len(scales) / 3
    return out
P = np.nan_to_num(at)

# The leather, painted as a hand-painted game texture would be (the user, 10/12: « trop un espèce d'aplat brun avec
# vaguement quelques ombres de plissement … un peu plus matiéré »): the folds drawn (their hollows near black, their
# crests lit), its edges and the knees worn paler, scratches like the board's, panels sewn together, a hue running
# from warm brown to brown-black; the fine grain last and least.
shade = np.ones((h, w), np.float32)
for m in (pale & robe_cloth, blue & robe_cloth):
    if m.any(): shade[m] = lum[m] / lum[m].mean()
def blur(v, m, rad):  # the mean of v over m round each texel (within the cloth: its islands' edges not bleeding in)
    return box(v * m, rad) / np.maximum(box(m, rad), 1e-6)
cloth = robe_cloth.astype(np.float32)
broad = blur(shade, cloth, 24)
# the folds drawn by hand, not read off Meshy's shading (its slants made feathers and wood grain, the vigie, 10/12):
# hanging folds, upright, from the belt, opening out to the hem (lines of the same bearing round his middle, the
# robe widening below), each its own width and depth, a little wavering; deep narrow hollows, broad lit crests
mx0, my0 = float(np.median(X[robe_cloth])), float(np.median(Y[robe_cloth]))
bearing = np.arctan2(X - mx0, -(Y - my0))  # 0 before him
rngf = np.random.default_rng(11)
FOLDS_ROUND = 14  # 5 or 6 across his front
# each fold its own width round him: the bearing mapped through uneven steps
widths = 0.6 + 0.8 * rngf.random(FOLDS_ROUND)
edges = np.concatenate([[0], np.cumsum(widths)]) / widths.sum() * 2 * np.pi - np.pi
wob = 0.05 * noise(P * [0.3, 0.3, 1], (4,), 12)
phase = np.interp(np.clip(bearing + wob, -np.pi, np.pi), edges, np.arange(FOLDS_ROUND + 1))
k = np.floor(phase).astype(np.int64) % FOLDS_ROUND
depth = (0.6 + 0.4 * rngf.random(FOLDS_ROUND))[k]
fr = phase - np.floor(phase)
v = np.cos(2 * np.pi * fr)
fold = np.where(v > 0, v ** 0.7, -((-v) ** 0.45))  # crests broad, hollows narrow and deep
grow = np.clip((ROBE_TOP - 0.05 - Z) / 0.55, 0, 1) ** 0.8  # from nothing under the belt, full by the thighs
crest = np.clip(fold, 0, 1) * grow * depth
t = np.clip(0.5 + 0.42 * fold * grow * depth + 0.25 * (broad - 1) + 0.1 * (shade - broad), 0, 1)
DEEP, MID, HIGH = np.array([0.07, 0.042, 0.028]), np.array([0.29, 0.17, 0.092]), np.array([0.44, 0.285, 0.165])
tt = t[..., None]
leather = np.where(tt < 0.5, DEEP + (MID - DEEP) * (tt / 0.5), MID + (HIGH - MID) * ((tt - 0.5) / 0.5))
# its hue: warm brown here, brown-black there, in broad patches
hue = noise(P, (3.5, 7), 5)
leather *= (1 + 0.22 * hue)[..., None] * np.where(hue[..., None] > 0, [1.04, 1.0, 0.94], [0.92, 0.95, 1.0])
grain = noise(P, (140, 300), 1)
mottle = noise(P, (28, 60), 6)
hem = float(np.percentile(Z[robe_cloth], 2)) if robe_cloth.any() else 0.3
seam_w = 0.008
# wear: along the hem, the robe's edges and trims, over the knees, on the folds' crests; patchy
near_trim = box(robe_gold | glyph, 12) > 0
knee = np.exp(-(((np.abs(X - np.median(X[robe_cloth])) - 0.24) / 0.15) ** 2 + ((Z - 1.2) / 0.18) ** 2)) * (Y < 0)
wear = 1.2 * np.clip(1 - (Z - hem) / 0.22, 0, 1) + 0.75 * near_trim + 2.0 * knee + 0.15 * crest
wear = np.clip(wear * (0.6 + 0.55 * mottle), 0, 1)
WORN = np.array([0.6, 0.43, 0.27])
leather += (WORN - leather) * (0.6 * wear)[..., None]
# the pieces and their seams: down his sides and the back, across above the knees (not over the apron's band)
R = np.nonzero(robe_cloth)
Xr, Yr, Zr = X[R], Y[R], Z[R]
mx = float(np.median(Xr))
add = np.zeros((len(Xr), 3), np.float32)
def seam(dist, along, ok_):
    """A sewn seam where dist (metres from its line) is 0: a dark groove, a lit lip, a row of stitches beside it."""
    groove = ok_ & (np.abs(dist) < seam_w)
    lip = ok_ & (dist > seam_w) & (dist < seam_w + 0.004)
    stitch = ok_ & (np.abs(np.abs(dist) - 0.018) < 0.004) & ((along / 0.026) % 1 < 0.55)  # a row each side
    add[groove] = -0.85; add[lip] = np.maximum(add[lip], 0.25); add[stitch] = np.maximum(add[stitch], 0.7)
for sx in (-1, 1):
    seam(sx * (Xr - mx - sx * 0.45), Zr, (Yr < 0.05) & (Zr > hem + 0.1))  # before him, the front panel's sides
    seam(sx * (Xr - mx - sx * 0.26), Zr, (Yr > 0.05) & (Zr > hem + 0.1))  # behind him
seam(Zr - 1.48, Xr + 3 * (Yr > 0), (np.abs(Xr - mx) > 0.33) | (Yr > 0.05))  # across, above the knees
# scratches, as on the board: short, slanting, pale with a dark lower lip, more of them low down
rng = np.random.default_rng(7)
for _ in range(170):
    side = rng.choice((-1, 1))
    z0 = hem + 0.05 + (ROBE_TOP - hem - 0.1) * rng.random() ** 1.4
    x0 = mx + rng.uniform(-0.6, 0.6)
    ang = rng.uniform(-0.9, 0.9) + (np.pi / 2 if rng.random() < 0.3 else 0)
    L = rng.uniform(0.04, 0.13)
    dx, dz = np.cos(ang) * L, np.sin(ang) * L
    near = (np.sign(Yr) == side) & (np.abs(Zr - z0) < L) & (np.abs(Xr - x0) < L)
    if not near.any(): continue
    tx = np.clip(((Xr[near] - x0) * dx + (Zr[near] - z0) * dz) / (L * L), 0, 1)
    ex, ez = Xr[near] - x0 - tx * dx, Zr[near] - z0 - tx * dz
    d = np.hypot(ex, ez)
    wdt = 0.0032 * (1 - np.abs(tx - 0.5) * 1.6)  # tapering to its ends
    idx = np.nonzero(near)[0]
    lit = d < wdt
    add[idx[lit]] = np.maximum(add[idx[lit]], 0.55)
    dark = (d >= wdt) & (d < wdt + 0.0035) & (ez < 0)
    add[idx[dark]] = np.minimum(add[idx[dark]], -0.35)
side_panel = np.abs(Xr - mx) > 0.45
lr0 = leather[R]; lr0[side_panel] *= [0.82, 0.8, 0.8]; leather[R] = lr0
lr = leather[R]
up, dn = np.clip(add, 0, None), np.clip(-add, 0, None)
lr = lr + (WORN * 1.05 - lr) * up - lr * 0.75 * dn
leather[R] = lr
leather *= (1 + 0.06 * grain)[..., None]
apron = blue & robe_cloth
leather[apron] *= 0.92
rgb[robe_cloth] = np.clip(leather[robe_cloth], 0, 1)
LEATHER = MID
# The robe's gold trims and hem band: a darker leather, their edges kept by their light.
trim = LEATHER * 0.7 * np.clip(lum / max(1e-3, float(lum[robe_gold].mean() if robe_gold.any() else 1)), 0.5, 1.3)[..., None]
rgb[robe_gold] = trim[robe_gold]

# The chest: a dark steel plate, lit as the cloth was, brushed up and down; its gold edges dark iron.
STEEL = np.array([0.24, 0.25, 0.28])
cs = np.ones((h, w), np.float32)
if chest.any(): cs[chest] = lum[chest] / lum[chest].mean()
brush = noise(P * [1, 1, 0.15], (200,), 3)
plate = STEEL * np.clip(0.5 + 0.5 * cs, 0.35, 1.35)[..., None] * (1 + 0.08 * brush)[..., None]
rgb[chest] = plate[chest]
IRON = np.array([0.11, 0.105, 0.1])
def iron(m):
    if not m.any(): return
    s = np.clip(lum[m] / lum[m].mean(), 0.5, 1.5)[:, None]
    rgb[m] = IRON * s * (1 + 0.1 * grain[m])[:, None]
# the board's chest motif as Meshy drew it (a lozenge between dashes, gold), kept to be lit
motif = chest_gold & (Y < 0) & (Z > 2.7) & (Z < 2.95) & (np.abs(X - np.median(X[chest & (Y < 0)])) < 0.2)
iron(chest_gold); iron(belt); iron(cuffs)

# The light: cyan, the eye slit's (thornouveau.py), held just under teamSkin's blue (models.ts: its green as high as its blue).
CYAN = np.array([0.22, 0.92, 0.95])
glow = np.zeros((h, w, 3), np.float32)
def light(m, k=1.0, paint=0.75):
    glow[m] = np.maximum(glow[m], CYAN * k)
    rgb[m] = rgb[m] * (1 - paint) + CYAN * 0.8 * paint

# The runes, at their own size and place.
light(runes, 0.75, 0.6)
# The apron's outline: its trims next to the team panel, a thin line along them.
mid = float(np.median(X[apron])) if apron.any() else 0.0
edge = robe_gold & (Y < -0.03) & (Z > 0.62) & (np.abs(X - mid) < 0.3)  # the apron's band, before him
light(edge & (box(robe_cloth & ~edge, 3) > 0), 1.0, 0.9)  # a thin line where its band meets the leather (the band itself read as a stripe)

def braid(m, theta, v, n, width=0.16):
    """Two strands crossing over and under along a band: theta round it (radians), v across it (-1..1)."""
    sel = m.copy()
    out = np.zeros((h, w), bool)
    for s in (0, np.pi):
        c = 0.62 * np.sin(theta * n + s)
        out |= sel & (np.abs(v - c) < width)
    out |= sel & (np.abs(np.abs(v) - 0.92) < 0.06)  # its rims
    return out

# The belt: knotwork right round it.
if belt.any():
    bz = Z[belt]; lo, hi = np.percentile(bz, [3, 97])
    v = (Z - (lo + hi) / 2) / ((hi - lo) / 2)
    th = np.arctan2(X - X[belt].mean(), -(Y - Y[belt].mean()))
    light(braid(belt, th, v, 9, 0.1), 0.9)
    print("belt", round(float(lo), 2), round(float(hi), 2), int(belt.sum()), flush=True)
# The cuffs: three rows of it round each.
for side in (-1, 1):
    m = cuffs & (np.sign(X) == side)
    if not m.any(): continue
    cx, cy = X[m].mean(), Y[m].mean()
    lo, hi = np.percentile(Z[m], [3, 97])
    th = np.arctan2(X - cx, Y - cy)
    rows = 3
    t = (Z - lo) / (hi - lo) * rows
    v = (t - np.floor(t) - 0.5) * 2
    light(braid(m, th, v, 6, 0.09), 0.85)
    print("cuff", side, round(float(lo), 2), round(float(hi), 2), int(m.sum()), flush=True)
# The chest's chevron, pointing up, on the plate's front.
front = chest & (Y < 0)
if front.any():
    cx = float(np.median(X[front]))
    light(motif, 0.9, 0.85)
    z0 = 2.93
    for sx in (-1, 1):
        # a stroke from (cx + sx * 0.08, z0) up to (cx, z0 + 0.06), over the lozenge
        ax, az, bx, bz2 = cx + sx * 0.08, z0, cx, z0 + 0.06
        dx, dz = bx - ax, bz2 - az; L2 = dx * dx + dz * dz
        t = np.clip(((X - ax) * dx + (Z - az) * dz) / L2, 0, 1)
        d = np.hypot(X - ax - t * dx, Z - az - t * dz)
        light(front & (d < 0.011), 1.0, 0.85)

px[..., :3] = np.clip(rgb, 0, 1)
# a look from the front, painted and lit, to check by (PPM beside the output)
fr = np.zeros((700, 400, 3), np.float32)
sel = ok & (Y < 0.0) & (np.abs(X) < 1.0)
ix = ((X[sel] + 1.0) / 2.0 * 399).astype(int); iz = (699 - Z[sel] / 3.5 * 699).astype(int)
order = np.argsort(-Y[sel])  # the nearest drawn last
c = np.clip(rgb[sel] + glow[sel] * 0.6, 0, 1)
fr[np.clip(iz[order], 0, 699), np.clip(ix[order], 0, 399)] = c[order]
with open(dst + ".ppm", "wb") as f:
    f.write(b"P6 400 700 255\n"); f.write((fr * 255).astype(np.uint8).tobytes())
img.pixels.foreach_set(px.ravel()); img.pack()
# the emissive map: the eye slit kept (above the chest), the gold runes' light replaced by the cyan
keep = ok & (Z >= HELM)
em[..., :3] = np.where(keep[..., None], em[..., :3], glow)
ei.pixels.foreach_set(em.ravel()); ei.pack()
print("robe", int(robe_cloth.sum()), "chest", int(chest.sum()), "cuffs", int(cuffs.sum()), "runes", int(runes.sum()),
      "lit", int((glow.max(-1) > 0).sum()), flush=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=88,
                          export_apply=True, export_attributes=True)
print("->", dst)
