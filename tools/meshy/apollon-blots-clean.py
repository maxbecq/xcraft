"""apollon-blots-clean.py in.glb tex.jpg out.png: the small dark blots of his paint filled, below his chin.

The user's pins on the HD stills (07/12): "Tâche sombre", "Tâche sombre à enlever", on his forearm, his neck, his side,
his thigh and along the cape's edge on his shoulders. Meshy's paint has small black marks: baked shadow where cloth met
skin, cracks. The game draws his marble over the paint's pale texels only, and the cape's colour over its blue ones, so
a black texel shows black. Here every dark blot smaller than BLOT texels, on faces below his chin, is filled from the
paint round it; large dark parts (his collar, the cape's old lining) are left.

  blender -b --factory-startup --python tools/meshy/apollon-blots-clean.py -- in.glb tex.jpg out.png
  magick out.png -quality 95 out.jpg
  ALL=1 blender -b --factory-startup --python tools/meshy/apollon-cape-clean.py -- embed in.glb out.jpg out.png out.glb tex.jpg
"""
import json, os, struct, sys
import numpy as np
import bpy

A = sys.argv[sys.argv.index("--") + 1:]
CHIN = 1.64  # his face and hair above keep their paint
DARK = 0.5  # a texel no brighter than this, in any channel, is a blot's
BLOT = 900  # texels: larger is a dark part of him, not a blot
RING = 3  # the blot's soft rim goes with it
NAPE = (1.7, 0.04)  # his neck's sides and back count too: below this y, behind this z (his eyes and mouth are in front)
BACK = (0.1, 1.44)  # what is left of the cape's lining, between these heights, takes the cloth's blue (apollon-cape-sheet.py keeps it on his back)
COLLAR = 1.4  # with COLLAR=1 in the environment, the dark band round his neck above this y takes the cloth's blue (a proposal)
RIM = [((0.22, 1.47, 0.045), 0.1)]
# 07/12 night, on the board v3:
CUT = (1.3, CHIN)  # "ça doit être une coupure plus nette", "Tâche à enlever": between these heights each face is cloth or skin whole
EYES = [(0.022, 1.734), (0.092, 1.734)]  # as APOLLON_EYES (models.ts)
# "Enlever le doré correspondant aux anciens yeux. et recaler les sourcils dorés": the paint of his old eyes (cyan, which
# the game turns to his hair's gold, as all on his head that is not marble) goes to skin; a brow is painted above each eye
OLD_EYES = (1.715, 1.765, 0.06)  # heights and the depth before which his face's paint is his
BROW = dict(up=0.018, half=0.017, thick=0.008, arch=0.004, tilt=0.08, colour=(0.59, 0.47, 0.33))  # colour: his old brows' tan, gold in the game  # "rendre encore plus lisse le rebord de la cape" (07/12): the cloth's edge on his left shoulder, its line smoothed

b = open(A[0], "rb").read()
n = struct.unpack("<I", b[12:16])[0]
J = json.loads(b[20:20 + n])
bo = 20 + n
BIN = b[bo + 8:]
DT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def acc(i):
    a = J["accessors"][i]
    v = J["bufferViews"][a["bufferView"]]
    o = v.get("byteOffset", 0) + a.get("byteOffset", 0)
    return np.frombuffer(BIN[o:o + a["count"] * NC[a["type"]] * np.dtype(DT[a["componentType"]]).itemsize], DT[a["componentType"]]).reshape(a["count"], -1)


prim = J["meshes"][0]["primitives"][0]
P = acc(prim["attributes"]["POSITION"]).astype(float)
U = acc(prim["attributes"]["TEXCOORD_0"]).astype(float)
I = acc(prim["indices"]).reshape(-1, 3)
im = bpy.data.images.load(A[1])
Wd, H = im.size
T = np.array(im.pixels[:], np.float32).reshape(H, Wd, 4)[::-1, :, :3].copy()  # rows top down, as glTF's v

# the paint of what is below his chin
mask = np.zeros((H, Wd), bool)
high = np.zeros((H, Wd), bool)  # texels of faces wholly above COLLAR
back = np.zeros((H, Wd), bool)  # texels of faces centred between BACK's heights
rim = np.zeros((H, Wd), bool)  # texels of faces in RIM's balls
tri = P[I]
below = (tri[:, :, 1].max(1) < CHIN) | ((tri[:, :, 1].max(1) < NAPE[0]) & (tri[:, :, 2].max(1) < NAPE[1]))
for f in np.nonzero(below)[0]:
    t = I[f]
    uv = U[t] * [Wd, H]
    x0, y0 = np.floor(uv.min(0)).astype(int) - 1
    x1, y1 = np.ceil(uv.max(0)).astype(int) + 1
    xs, ys = np.meshgrid(np.arange(max(x0, 0), min(x1, Wd - 1) + 1), np.arange(max(y0, 0), min(y1, H - 1) + 1))
    p = np.stack([xs + 0.5, ys + 0.5], -1) - uv[0]
    e1, e2 = uv[1] - uv[0], uv[2] - uv[0]
    d = e1[0] * e2[1] - e1[1] * e2[0]
    if abs(d) < 1e-9:
        continue
    s = (p[..., 0] * e2[1] - p[..., 1] * e2[0]) / d
    q = (e1[0] * p[..., 1] - e1[1] * p[..., 0]) / d
    inside = (s >= -0.02) & (q >= -0.02) & (s + q <= 1.02)
    mask[ys[inside], xs[inside]] = True
    if BACK[0] < tri[f][:, 1].mean() < BACK[1]:
        tx = T[ys[inside], xs[inside]]
        if len(tx) and ((tx.max(-1) < DARK) | ((tx[:, 2] > tx[:, 0] * 1.08) & (tx[:, 2] > 0.15))).mean() > 0.6:  # cloth or lining, not his skin
            back[ys[inside], xs[inside]] = True
    if tri[f][:, 1].min() > COLLAR:
        high[ys[inside], xs[inside]] = True
for f in range(len(I)):
    if not any(np.linalg.norm(tri[f].mean(0) - np.array(c)) < r for c, r in RIM):
        continue
    uv = U[I[f]] * [Wd, H]
    x0, y0 = np.floor(uv.min(0)).astype(int) - 1
    x1, y1 = np.ceil(uv.max(0)).astype(int) + 1
    xs, ys = np.meshgrid(np.arange(max(x0, 0), min(x1, Wd - 1) + 1), np.arange(max(y0, 0), min(y1, H - 1) + 1))
    p = np.stack([xs + 0.5, ys + 0.5], -1) - uv[0]
    e1, e2 = uv[1] - uv[0], uv[2] - uv[0]
    d = e1[0] * e2[1] - e1[1] * e2[0]
    if abs(d) < 1e-9:
        continue
    s_ = (p[..., 0] * e2[1] - p[..., 1] * e2[0]) / d
    q = (e1[0] * p[..., 1] - e1[1] * p[..., 0]) / d
    inside = (s_ >= -0.02) & (q >= -0.02) & (s_ + q <= 1.02)
    rim[ys[inside], xs[inside]] = True

dark = T.max(-1) < DARK
label = np.zeros((H, Wd), np.int32)
sizes = [0]
for y, x in zip(*np.nonzero(dark)):
    if label[y, x]:
        continue
    k = len(sizes)
    label[y, x] = k
    todo, count = [(y, x)], 0
    while todo:
        cy, cx = todo.pop()
        count += 1
        for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
            if 0 <= ny < H and 0 <= nx < Wd and dark[ny, nx] and not label[ny, nx]:
                label[ny, nx] = k
                todo.append((ny, nx))
    sizes.append(count)
sizes = np.array(sizes)
# a blot: small, and wholly on him below his chin (a large part cut by an island's edge is not one)
on_mask = np.bincount(label.ravel(), weights=mask.ravel(), minlength=len(sizes))
blot_id = (sizes < BLOT) & (on_mask > 0.5 * sizes)
blot_id[0] = False
fill = blot_id[label]
for _ in range(RING):
    g = fill.copy()
    g[1:] |= fill[:-1]; g[:-1] |= fill[1:]; g[:, 1:] |= fill[:, :-1]; g[:, :-1] |= fill[:, 1:]
    fill = g & (mask | fill) & ~(dark & ~blot_id[label])
print("dark parts", len(sizes) - 1, "blots", int(blot_id.sum()), "texels filled", int(fill.sum()), "of", H * Wd)
# filled from its rim inwards, each texel the mean of its neighbours already painted
new = T.copy()
known = ~fill & ~dark
left = fill.copy()
while left.any():
    acc_ = np.zeros_like(new)
    cnt = np.zeros((H, Wd), np.float32)
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
        k = np.roll(known, (dy, dx), (0, 1))
        acc_ += np.roll(new, (dy, dx), (0, 1)) * k[..., None]
        cnt += k
    now = left & (cnt > 0)
    if not now.any():
        break
    new[now] = acc_[now] / cnt[now][:, None]
    known |= now
    left &= ~now

is_blue = lambda t: (t[..., 2] > t[..., 0] * 1.08) & (t[..., 2] > 0.15)
cloth = np.median(new[is_blue(new) & mask], axis=0)
lining = (new.max(-1) < DARK) & back
lum = new[lining].mean(-1)
new[lining] = cloth * (0.85 + 0.3 * (lum - lum.min()) / max(float(np.ptp(lum)), 1e-6))[:, None]
print("lining texels to cloth", int(lining.sum()))
if os.environ.get("COLLAR"):
    band = (new.max(-1) < DARK) & high
    lum = new[band].mean(-1)
    new[band] = cloth * (0.8 + 0.4 * (lum - lum.min()) / max(float(np.ptp(lum)), 1e-6))[:, None]
    print("collar texels to cloth", int(band.sum()), "cloth", np.round(cloth, 3))
# each face between CUT's heights cloth or skin whole, as most of its paint: the cloth's edge a clean cut along the mesh,
# no orange or dark spot left in the cloth, no blue tooth on the skin
def raster(f):
    uv = U[I[f]] * [Wd, H]
    x0, y0 = np.floor(uv.min(0)).astype(int) - 1
    x1, y1 = np.ceil(uv.max(0)).astype(int) + 1
    xs, ys = np.meshgrid(np.arange(max(x0, 0), min(x1, Wd - 1) + 1), np.arange(max(y0, 0), min(y1, H - 1) + 1))
    p = np.stack([xs + 0.5, ys + 0.5], -1) - uv[0]
    e1, e2 = uv[1] - uv[0], uv[2] - uv[0]
    d = e1[0] * e2[1] - e1[1] * e2[0]
    if abs(d) < 1e-9:
        return None
    s_ = (p[..., 0] * e2[1] - p[..., 1] * e2[0]) / d
    q = (e1[0] * p[..., 1] - e1[1] * p[..., 0]) / d
    inside = (s_ >= -0.02) & (q >= -0.02) & (s_ + q <= 1.02)
    return ys[inside], xs[inside], s_[inside], q[inside]


cy = tri[:, :, 1].mean(1)
to_c = to_s = 0
for f in np.nonzero((cy > CUT[0]) & (cy < CUT[1]))[0]:
    r_ = raster(f)
    if r_ is None or not len(r_[0]):
        continue
    ys, xs = r_[:2]
    t = new[ys, xs]
    bl = is_blue(t)
    if bl.mean() >= 0.5:
        k = ~bl
        lum = t[k].mean(-1)
        new[ys[k], xs[k]] = cloth * np.clip(0.8 + 0.4 * lum, 0.8, 1.15)[:, None]
        to_c += int(k.sum())
    else:
        k = bl
        if k.any():
            own = t[~bl & (t.max(-1) > DARK)]
            new[ys[k], xs[k]] = np.median(own, axis=0) if len(own) else np.median(new[mask & ~is_blue(new) & (new.max(-1) > DARK)], axis=0)
            to_s += int(k.sum())
print("cut: texels to cloth", to_c, "to skin", to_s)
# his face: the old eyes' paint to skin, a brow above each eye
mid = (EYES[0][0] + EYES[1][0]) / 2
chroma = lambda t: 1 - t.min(-1) / np.maximum(t.max(-1), 1e-3)
face_px = []
for f in np.nonzero((np.abs(tri[:, :, 0].mean(1) - mid) < 0.09) & (np.abs(cy - EYES[0][1]) < 0.05) & (tri[:, :, 2].mean(1) > OLD_EYES[2]))[0]:
    r_ = raster(f)
    if r_ is None:
        continue
    ys, xs, s_, q = r_
    X = tri[f][0] + s_[:, None] * (tri[f][1] - tri[f][0]) + q[:, None] * (tri[f][2] - tri[f][0])
    face_px.append((ys, xs, X))
ys = np.concatenate([a for a, _, _ in face_px]); xs = np.concatenate([b for _, b, _ in face_px]); X = np.concatenate([c for _, _, c in face_px])
t = new[ys, xs]
skin_face = np.median(t[(chroma(t) < 0.15) & (t.max(-1) > 0.5)], axis=0)
old = (X[:, 1] > OLD_EYES[0]) & (X[:, 1] < OLD_EYES[1]) & (np.abs(X[:, 0] - mid) < 0.07) & (chroma(t) > 0.15)  # his hair's fringe at his temples kept
new[ys[old], xs[old]] = skin_face
brow = np.zeros(len(X), bool)
for ex, ey in EYES:
    side = np.sign(ex - mid)
    u = (X[:, 0] - ex) * side / BROW["half"]  # -1 by his nose, 1 at his temple
    line = ey + BROW["up"] + BROW["arch"] * (1 - u * u) - BROW["tilt"] * BROW["half"] * u
    taper = BROW["thick"] * (1 - 0.5 * np.clip(u, 0, 1))  # thinner towards his temple
    brow |= (np.abs(u) <= 1) & (np.abs(X[:, 1] - line) < taper / 2)
new[ys[brow], xs[brow]] = BROW["colour"]
print("face: old eyes' texels to skin", int(old.sum()), "brow texels", int(brow.sum()))
# the cloth's edge in RIM: its line smoothed (blue or not, by the mean of a 7-texel square), its frayed rim gone
if rim.any():
    blue_ = is_blue(new).astype(np.float32)
    m = blue_.copy()
    for _ in range(2):
        acc_ = np.zeros_like(m)
        for dy in range(-3, 4):
            for dx in range(-3, 4):
                acc_ += np.roll(m, (dy, dx), (0, 1))
        m = acc_ / 49
    want = m > 0.5
    near = np.zeros_like(want)  # within 4 texels of the new line
    for dy in range(-4, 5):
        for dx in range(-4, 5):
            near |= np.roll(want, (dy, dx), (0, 1)) != want
    skin_ref = new[rim & ~want & ~near & (new.max(-1) > DARK)]
    cloth_ref = new[rim & want & ~near & is_blue(new)]
    if len(skin_ref) and len(cloth_ref):
        sk, cl = np.median(skin_ref, axis=0), np.median(cloth_ref, axis=0)
        to_cloth = rim & want & ~is_blue(new)
        to_skin = rim & ~want & (is_blue(new) | (near & (np.abs(new - sk).max(-1) > 0.12)))
        new[to_cloth] = cl
        new[to_skin] = sk
        print("rim texels to cloth", int(to_cloth.sum()), "to skin", int(to_skin.sum()))
out = bpy.data.images.new("out", Wd, H)
out.pixels.foreach_set(np.concatenate([new, np.ones((H, Wd, 1), np.float32)], -1)[::-1].ravel())
out.filepath_raw = A[2]
out.file_format = "PNG"
out.save()
# a sheet of what changed, for the eye
diff = np.abs(new - T).max(-1) > 0.02
show = (T * 255).astype(np.uint8)
show[diff] = (255, 0, 255)
open(A[2] + ".changed.ppm", "wb").write(b"P6 %d %d 255\n" % (Wd, H) + show.tobytes())
