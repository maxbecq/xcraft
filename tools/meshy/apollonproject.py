"""Project the ChatGPT views onto Apollon v4's UV texture (orthographic, z-buffer visibility, blend by facing angle).
blender -b -P project.py -- in.glb out.glb dbgdir
"""
import bpy, sys, os, json, math
import numpy as np

src, dst, dbg = sys.argv[sys.argv.index('--') + 1:][:3]
os.makedirs(dbg, exist_ok=True)
F = '/Users/keub/Documents/INFORMATIQUE/xcraft-revues/dieux/apollon/chatgpt-fiche-david/'
R = 2048
SKULL = 3.455  # skull top without laurel, model units (sole at 0)
# name, file, angle (deg, turned to his left), weight, bow columns to ignore (x0, x1) in image px, skull/sole rows
VIEWS = [
    ('face', 'apollon-face-v2.png', 0, 1.0, (0, 135), (63, 1450)),
    ('tq', 'apollon-trois-quarts.png', 45, 0.7, (0, 185), (63, 1452)),
    ('profil', 'apollon-profil.png', 90, 1.0, (650, 1024), (60, 1450)),
    ('dos', 'apollon-dos.png', 180, 1.0, (770, 1024), (63, 1451)),
]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = next(x for x in bpy.data.objects if x.type == 'MESH')
assert o.matrix_world.is_identity
me = o.data
me.calc_loop_triangles()
nv, nt = len(me.vertices), len(me.loop_triangles)
V = np.zeros(nv * 3); me.vertices.foreach_get('co', V); V = V.reshape(-1, 3)
NV = np.zeros(nv * 3); me.vertices.foreach_get('normal', NV); NV = NV.reshape(-1, 3)
TV = np.zeros(nt * 3, dtype=np.int64); me.loop_triangles.foreach_get('vertices', TV); TV = TV.reshape(-1, 3)
TL = np.zeros(nt * 3, dtype=np.int64); me.loop_triangles.foreach_get('loops', TL); TL = TL.reshape(-1, 3)
UVa = np.zeros(len(me.loops) * 2); me.uv_layers.active.data.foreach_get('uv', UVa); UVa = UVa.reshape(-1, 2)
UV = UVa[TL]  # (T,3,2)

mat = me.materials[0]
tex_node = next(n for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE')
img = tex_node.image
W0, H0 = img.size
orig = np.array(img.pixels[:], dtype=np.float32).reshape(H0, W0, 4)
f = W0 // R
orig = orig.reshape(R, f, R, f, 4).mean(axis=(1, 3))


def bary_raster(p2, W, H, cb):
    """p2 (3,2) pixel coords (x right, y down/up as given); calls cb(ix, iy, b0, b1, b2) for covered pixel centres."""
    x0, y0 = np.floor(p2.min(0)).astype(int); x1, y1 = np.ceil(p2.max(0)).astype(int)
    x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, W - 1), min(y1, H - 1)
    if x1 < x0 or y1 < y0: return
    xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
    (ax, ay), (bx, by), (cx, cy) = p2
    d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    if abs(d) < 1e-12: return
    b0 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) / d
    b1 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) / d
    b2 = 1 - b0 - b1
    m = (b0 >= -1e-4) & (b1 >= -1e-4) & (b2 >= -1e-4)
    if not m.any(): return
    cb((xs[m] - 0.5).astype(int), (ys[m] - 0.5).astype(int), b0[m], b1[m], b2[m])


# texels: position and normal
P = np.zeros((R, R, 3), np.float32); NN = np.zeros((R, R, 3), np.float32); FILL = np.zeros((R, R), bool)
for t in range(nt):
    vi = TV[t]
    def cb(ix, iy, b0, b1, b2, vi=vi):
        P[iy, ix] = b0[:, None] * V[vi[0]] + b1[:, None] * V[vi[1]] + b2[:, None] * V[vi[2]]
        NN[iy, ix] = b0[:, None] * NV[vi[0]] + b1[:, None] * NV[vi[1]] + b2[:, None] * NV[vi[2]]
        FILL[iy, ix] = True
    bary_raster(UV[t] * R, R, R, cb)
NN /= np.maximum(np.linalg.norm(NN, axis=2, keepdims=True), 1e-6)
print('texels filled', FILL.sum())


def basis(a):
    a = math.radians(a)
    return np.array([math.sin(a), math.cos(a), 0.0]), np.array([math.cos(a), -math.sin(a), 0.0])


def zbuffer(a, s, cx, cz, W, H):
    d, r = basis(a)
    px = cx + s * (V @ r); py = cz - s * V[:, 2]; dep = V @ d
    Z = np.full((H, W), np.inf, np.float32)
    for t in range(nt):
        vi = TV[t]
        def cb(ix, iy, b0, b1, b2, vi=vi):
            z = b0 * dep[vi[0]] + b1 * dep[vi[1]] + b2 * dep[vi[2]]
            np.minimum.at(Z, (iy, ix), z)
        bary_raster(np.stack([px[vi], py[vi]], 1), W, H, cb)
    return Z


def load(fn):
    im = bpy.data.images.load(F + fn)
    w, h = im.size
    a = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1].copy()  # row 0 = top
    return a


acc = np.zeros((R, R, 3), np.float32); wsum = np.zeros((R, R), np.float32)
report = {}
for name, fn, ang, wv, bow, (top, sole) in VIEWS:
    A = load(fn); H, W = A.shape[:2]
    bg = A[5, 5, :3]
    m2 = np.abs(A[:, :, :3] - bg).sum(2) > 0.07
    m2[:, bow[0]:bow[1]] = False
    # erode the drawing's mask by 3 px: no background bleeding at the edges
    e = m2.copy()
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        for k in range(1, 4):
            e &= np.roll(np.roll(m2, dy * k, 0), dx * k, 1)
    s0 = (sole - top) / SKULL
    best = None
    for ds in (0.97, 0.985, 1.0, 1.015, 1.03):
        s = s0 * ds
        for da in ((-8, -4, 0, 4, 8) if ang == 45 else (0,)):
            Z = zbuffer(ang + da, s, W / 2, sole, W, H)
            mm = np.isfinite(Z); mm[:, bow[0]:bow[1]] = False
            mq, m2q = mm[::4, ::4], m2[::4, ::4]
            for dy in range(-3, 4):
                for dx in range(-30, 31):
                    sh = np.roll(np.roll(mq, dy, 0), dx, 1)
                    iou = (sh & m2q).sum() / max((sh | m2q).sum(), 1)
                    if best is None or iou > best[0]: best = (iou, s, W / 2 + 4 * dx, sole + 4 * dy, ang + da, mm)
    iou, s, cx, cz, a, mm = best
    b2 = None
    for dy in range(-3, 4):
        for dx in range(-3, 4):
            sh = np.roll(np.roll(mm, cz - sole + dy, 0), int(cx - W / 2) + dx, 1)
            v = (sh & m2).sum() / max((sh | m2).sum(), 1)
            if b2 is None or v > b2[0]: b2 = (v, cx + dx, cz + dy)
    best = (b2[0], s, b2[1], b2[2], a)
    iou, s, cx, cz, a = best
    report[name] = dict(iou=round(float(iou), 4), s=round(s, 2), cx=cx, cz=cz, angle=a)
    print('VIEW', name, report[name])
    Z = zbuffer(a, s, cx, cz, W, H)
    d, r = basis(a)
    px = cx + s * (P @ r); py = cz - s * P[:, :, 2]; dep = P @ d
    ix = np.clip(px.astype(int), 0, W - 1); iy = np.clip(py.astype(int), 0, H - 1)
    inside = (px >= 0) & (px < W) & (py >= 0) & (py < H)
    vis = FILL & inside & (dep <= Z[iy, ix] + 0.03) & e[iy, ix]
    facing = np.clip(-(NN @ d), 0, 1)
    w = wv * facing ** 10 * vis
    # bilinear sample
    fx = np.clip(px - 0.5, 0, W - 2); fy = np.clip(py - 0.5, 0, H - 2)
    x0 = fx.astype(int); y0 = fy.astype(int); tx = (fx - x0)[..., None]; ty = (fy - y0)[..., None]
    c = (A[y0, x0, :3] * (1 - tx) * (1 - ty) + A[y0, x0 + 1, :3] * tx * (1 - ty) + A[y0 + 1, x0, :3] * (1 - tx) * ty + A[y0 + 1, x0 + 1, :3] * tx * ty)
    # the drawing and the model disagree here (the back view's open cape over a closed one, red cape over an arm): skip
    agree = np.linalg.norm(c - orig[..., :3], axis=2) < 0.5
    w = w * agree
    # his face stays Meshy's: the drawing's eyes and nose never sit quite on the modelled ones (a ghost)
    face = (P[..., 2] > 2.95) & (P[..., 2] < 3.32) & (np.abs(P[..., 0] + 0.05) < 0.2) & (P[..., 1] < 0.02)
    w = w * ~face
    acc += c * w[..., None]; wsum += w
    np.save(os.path.join(dbg, f'w_{name}.npy'), w.astype(np.float16))

col = acc / np.maximum(wsum, 1e-6)[..., None]
alpha = np.clip(wsum / 0.03, 0, 1)[..., None]
out = orig.copy()
out[..., :3] = orig[..., :3] * (1 - alpha) + col * alpha
print('covered', float((wsum > 0.12).sum() / FILL.sum()))
json.dump(report, open(os.path.join(dbg, 'report.json'), 'w'), indent=1)
ni = bpy.data.images.new('apollon-proj', R, R)
ni.pixels.foreach_set(out.astype(np.float32).ravel())
ni.filepath_raw = os.path.join(dbg, 'texture-proj.png'); ni.file_format = 'PNG'; ni.save()
ni.pack()
tex_node.image = ni
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=90)
print('DONE')
