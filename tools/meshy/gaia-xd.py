"""Gaïa X-D (Meshy t2.5 from the cut-out board face, 03/12) for the game: one mesh, 3.5 high (0.85 of Thor), feet at 0,
centred, material "meshy". Texture fixes:
- the grey of the board's background caught on the leaf cards at the hem (white shards in game): repainted dark ivy;
- the bell's cloth all round (Meshy's blurred tendrils in front, leaf blotches on the back, both refused on 03/12):
  plain cloth with the user's ChatGPT ivy (gaia-band.py) climbing it from the forest, front and back alike;
- the red sash painted the team's blue, the pale cloth and body toned down for the game's light.
Usage: gaia-band.py texture-lierre-lin.png band.png (or gaia-vines.py band.png); Blender -b --factory-startup -P gaia-xd.py -- in.glb out.glb band.png"""
import sys

import bpy
import numpy as np

src, dst, vines = sys.argv[sys.argv.index("--") + 1:][:3]
H = 3.5
BAND_LO, BAND_HI = 0.15, 0.64  # share of the height: the bell from the forest up to above the sash
FOREST_TOP = 0.32  # below it, the forest Meshy painted on the bell is kept
V_LO = 0.3  # the band's bottom row: below it the band mirrored, the dense ivy going on down behind the forest's cards

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
ms = [o for o in bpy.context.scene.objects if o.type == "MESH"]
for o in ms:
    o.select_set(True)
bpy.context.view_layer.objects.active = ms[0]
if len(ms) > 1:
    bpy.ops.object.join()
o = bpy.context.view_layer.objects.active
o.parent = None
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
vs = o.data.vertices
co = np.array([v.co[:] for v in vs])
lo, hi = co.min(0), co.max(0)
s = H / (hi[2] - lo[2])
co = (co - [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]]) * s
for v, c in zip(vs, co):
    v.co = c

img = next(i for i in bpy.data.images if i.size[0])
w, h = img.size
px = np.array(img.pixels[:], np.float32).reshape(h, w, 4)
rgb = px[..., :3]
mx, mn = rgb.max(-1), rgb.min(-1)

# 1. Background grey on the hem's leaf cards -> dark ivy, its shading kept.
grey = (mx - mn < 0.03) & (mx > 0.45) & (mx < 0.85)
k = mx[grey][:, None]
rgb[grey] = k * np.array([0.14, 0.25, 0.11]) / 0.73
print("grey texels", int(grey.sum()))

# 2. The bell's cloth all round, between the forest and the sash: plain cloth with the vines of gaia-vines.py laid on it
# (the user 03/12: the board's pattern came out blurred and ugly, and the back only had leaf blotches; sharp and all the
# way round). Each texel of the bell found on the model, its angle round her and its height looked up in
# the vines' band. Front 0.5 of the band, back 0 and 1.
me = o.data
uv = me.uv_layers.active.data
# The bell: of the faces in the band, the pieces (joined by shared corners) that go across her middle (x = 0): her
# arms and the forest's small trees, apart from it, do not.
inband = [p.index for p in me.polygons if BAND_LO < p.center.z / H < BAND_HI and np.hypot(p.center.x, p.center.y) / H < 0.3]
corner = {}
for v in me.vertices:
    corner.setdefault(tuple(np.round(v.co[:], 4)), len(corner))
by_corner = {}
for f in inband:
    for vi in me.polygons[f].vertices:
        by_corner.setdefault(corner[tuple(np.round(me.vertices[vi].co[:], 4))], []).append(f)
bell, seen = set(), set()
for f in inband:
    if f in seen:
        continue
    piece, todo = [], [f]
    seen.add(f)
    while todo:
        g = todo.pop()
        piece.append(g)
        for vi in me.polygons[g].vertices:
            for n in by_corner[corner[tuple(np.round(me.vertices[vi].co[:], 4))]]:
                if n not in seen:
                    seen.add(n)
                    todo.append(n)
    xs = [me.polygons[g].center.x for g in piece]
    if min(xs) < 0 < max(xs):
        bell.update(piece)
mask = np.zeros((h, w), bool)
spot = np.zeros((h, w, 3), np.float32)  # each masked texel's point on the model
norm = np.zeros((h, w, 3), np.float32)  # and its face's normal
skew = np.ones((h, w), np.float32)  # how unevenly its face's texels are spread over it (Meshy's UVs)
for p in me.polygons:
    if p.index not in bell:
        continue
    t = np.array([uv[l].uv[:] for l in p.loop_indices]) * [w, h]
    q = np.array([me.vertices[me.loops[l].vertex_index].co[:] for l in p.loop_indices])
    for i in range(1, len(t) - 1):
        a, b, c = t[0], t[i], t[i + 1]
        # texels per model unit along the triangle's two ways: far apart, a painted leaf comes out stretched
        e3 = np.stack([q[i] - q[0], q[i + 1] - q[0]])
        frame = np.linalg.qr(e3.T)[0][:, :2]  # the triangle's plane
        sv = np.linalg.svd(np.linalg.lstsq(e3 @ frame, np.stack([b - a, c - a]), rcond=None)[0], compute_uv=False)
        sk = float(sv[0] / max(sv[-1], 1e-6))
        x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int) - 1
        x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int) + 1
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, w - 1), min(y1, h - 1)
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-9:
            continue
        l1 = ((b[1] - c[1]) * (gx - c[0]) + (c[0] - b[0]) * (gy - c[1])) / d
        l2 = ((c[1] - a[1]) * (gx - c[0]) + (a[0] - c[0]) * (gy - c[1])) / d
        inside = (l1 >= -0.02) & (l2 >= -0.02) & (1 - l1 - l2 >= -0.02)
        mask[y0:y1 + 1, x0:x1 + 1] |= inside
        norm[y0:y1 + 1, x0:x1 + 1][inside] = p.normal[:]
        skew[y0:y1 + 1, x0:x1 + 1][inside] = sk
        pt = l1[..., None] * q[0] + l2[..., None] * q[i] + (1 - l1 - l2)[..., None] * q[i + 1]
        spot[y0:y1 + 1, x0:x1 + 1][inside] = pt[inside]
cloth = (rgb[..., 1] > 0.78) & (mx - mn < 0.2)
base = np.median(rgb[cloth & ~mask], 0)
# Kept as Meshy made them: the sash (red here) and, low on her front, the forest's own leaves (texels with little cloth
# round them).
smx, smn = rgb.max(-1), rgb.min(-1)
pale0 = ((smx > 0.6) & (smx - smn < 0.25)).astype(np.float32)
R = 4
cs = np.pad(pale0, ((R + 1, R), (R + 1, R)), mode="edge").cumsum(0).cumsum(1)
k = 2 * R + 1
around = (cs[k:, k:] - cs[:-k, k:] - cs[k:, :-k] + cs[:-k, :-k]) / (k * k)
sash = (rgb[..., 0] > 0.3) & (rgb[..., 0] > 2 * rgb[..., 1]) & (rgb[..., 0] > 2 * rgb[..., 2])
zh = spot[..., 2] / H
front = spot[..., 1] < -0.2  # Blender's -y: her front, where the board's forest stays; the back's blotches go
paint = mask & ~sash & ~((zh < FOREST_TOP) & (around < 0.5) & front)
vimg = bpy.data.images.load(vines)
vw, vh = vimg.size
band = np.array(vimg.pixels[:], np.float32).reshape(vh, vw, 4)  # row 0 at the bottom: the forest
ys, xs = np.nonzero(paint)
pts = spot[ys, xs]
# Round her, the angle about her waist's axis, on a smooth ellipse of the bell's half-width and its reach before and
# behind (front 0.5, back 0 and 1). About the model's own middle it was wrong: the train behind her moves the box's
# middle back, her waist stood all before it and the angles there ran together in a fan (03/12).
bz = np.array([me.vertices[vi].co[:] for f in bell for vi in me.polygons[f].vertices])
top = bz[bz[:, 2] > (BAND_HI - 0.06) * H]
ay = (top[:, 1].min() + top[:, 1].max()) / 2  # her waist's middle, front to back
edges = np.linspace(BAND_LO * H, BAND_HI * H, 13)
mids = (edges[:-1] + edges[1:]) / 2
rows = [bz[(bz[:, 2] >= a) & (bz[:, 2] < b)] for a, b in zip(edges[:-1], edges[1:])]
def smooth(vals):  # a gentle curve through each height's reach, not its every step
    return np.poly1d(np.polyfit(mids, vals, 2))(pts[:, 2])
rx = smooth([np.abs(r[:, 0]).max() for r in rows])
rf = smooth([max(ay - r[:, 1].min(), 0.2) for r in rows])  # before her (-y)
rb = smooth([max(r[:, 1].max() - ay, 0.2) for r in rows])  # behind
qy = pts[:, 1] - ay
ex, ey = pts[:, 0] / rx, np.where(qy < 0, qy / rf, qy / rb)
u = 0.5 + np.arctan2(ex, -ey) / (2 * np.pi)
# The walls of a fold, side-on to the way out of the bell, would take a leaf stretched: left bare.
nh = norm[ys, xs].copy()
nh[:, 2] = 0  # round her only: the bell's slope does not count
nh /= np.linalg.norm(nh, axis=1, keepdims=True) + 1e-9
out = np.stack([ex / rx, ey / np.where(qy < 0, rf, rb), np.zeros(len(pts))], 1)
out /= np.linalg.norm(out, axis=1, keepdims=True) + 1e-9
facing = np.clip(((nh * out).sum(1) - 0.2) / 0.25, 0, 1)
v = np.clip(np.abs((pts[:, 2] / H - V_LO) / (BAND_HI - V_LO)), 0, 1)
col = band[np.clip((v * (vh - 1)).round().astype(int), 0, vh - 1), np.clip((u * (vw - 1)).round().astype(int), 0, vw - 1)]
al = col[:, 3:4] * facing[:, None]
# where Meshy's UVs stretch the texels much more one way than the other (the top of her train), the ivy would smear
# into streaks: plain cloth there
al = al * np.clip((3.5 - skew[ys, xs]) / 1.5, 0, 1)[:, None]
print("skewed texels", int((skew[ys, xs] > 2.5).sum()), "of", len(ys))
rgb[ys, xs] = base * (1 - al) + col[:, :3] * al
print("bell texels", int(mask.sum()), "painted", int(paint.sum()), "cloth", np.round(base * 255).astype(int))

# 3. The red sash is her team colour: the game recolours blue texels (render/models.ts teamSkin), so it is painted blue.
red = (rgb[..., 0] > 0.3) & (rgb[..., 0] > 2 * rgb[..., 1]) & (rgb[..., 0] > 2 * rgb[..., 2])
k = rgb[red].max(-1, keepdims=True)
rgb[red] = k * np.array([0.2, 0.38, 0.95])
print("sash texels", int(red.sum()))

# 4. The pale cloth and body a notch darker and greener: under the game's sun and bloom they burnt out to white (03/12).
mx, mn = rgb.max(-1), rgb.min(-1)
pale = (mx > 0.6) & (mx - mn < 0.25) & ~red
rgb[pale] *= np.array([0.78, 0.84, 0.74])
print("pale texels", int(pale.sum()))

px[..., :3] = rgb
img.pixels = px.ravel().tolist()
if w > 2048:
    img.scale(2048, 2048)  # 1024 blurred the vines
img.pack()
for m in bpy.data.materials:
    m.name = "meshy"
print("faces", len(me.polygons), "width", (hi[0] - lo[0]) * s, "depth", (hi[1] - lo[1]) * s)
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=88, export_apply=True)
