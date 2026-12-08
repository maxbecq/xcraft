"""Apollon v4: take the ChatGPT views projected by apollonproject.py on his hair, cape and kilt only, and bring each zone to a few flat tones.
blender -b -P tools/meshy/apollonzones.py -- apollon-v4-fixgold.glb texture-proj.png out.glb dbgdir 0.8 ; then teamred.py, apollonprep.py, aobake.py"""
import bpy, sys, os
import numpy as np
src, proj, dst, dbg = sys.argv[sys.argv.index('--') + 1:][:4]
POST = float(sys.argv[-1]) if len(sys.argv[sys.argv.index('--') + 1:]) > 4 else 0.0
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = next(x for x in bpy.data.objects if x.type == 'MESH')
me = o.data; me.calc_loop_triangles()
nv, nt = len(me.vertices), len(me.loop_triangles)
V = np.zeros(nv * 3); me.vertices.foreach_get('co', V); V = V.reshape(-1, 3)
TV = np.zeros(nt * 3, dtype=np.int64); me.loop_triangles.foreach_get('vertices', TV); TV = TV.reshape(-1, 3)
TL = np.zeros(nt * 3, dtype=np.int64); me.loop_triangles.foreach_get('loops', TL); TL = TL.reshape(-1, 3)
UVa = np.zeros(len(me.loops) * 2); me.uv_layers.active.data.foreach_get('uv', UVa); UV = UVa.reshape(-1, 2)[TL]
tex = next(n for n in me.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE').image
W, H = tex.size
img = np.array(tex.pixels[:], np.float32).reshape(H, W, 4)
P = np.full((H, W, 3), np.nan, np.float32)
for t in range(nt):
    p2 = UV[t] * [W, H]
    x0, y0 = np.floor(p2.min(0)).astype(int); x1, y1 = np.ceil(p2.max(0)).astype(int)
    x0, y0, x1, y1 = max(x0 - 1, 0), max(y0 - 1, 0), min(x1 + 1, W - 1), min(y1 + 1, H - 1)
    xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
    (ax, ay), (bx, by), (cx, cy) = p2
    d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    if abs(d) < 1e-12: continue
    b0 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) / d
    b1 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) / d
    b2 = 1 - b0 - b1
    m = (b0 >= -0.02) & (b1 >= -0.02) & (b2 >= -0.02)
    for k in range(3):
        P[(ys[m] - 0.5).astype(int), (xs[m] - 0.5).astype(int), k] = (b0 * V[TV[t, 0], k] + b1 * V[TV[t, 1], k] + b2 * V[TV[t, 2], k])[m]
fill = ~np.isnan(P[..., 0])
X, Y, Z = P[..., 0], P[..., 1], P[..., 2]
r, g, b = img[..., 0], img[..., 1], img[..., 2]
rr = np.maximum(r, 1e-3)
face = (Z > 2.9) & (Z < 3.35) & (np.abs(X + 0.05) < 0.22) & (Y < 0.05)
hair = fill & (Z > 2.85) & ~face & (b < 0.62 * rr)
cape = fill & (((r > 0.25) & (g < 0.45 * rr) & (b < 0.5 * rr)) | ((b > r) & (r + g + b < 1.0)))
kilt = fill & (Z > 1.4) & (Z < 2.25) & (np.abs(X) < 0.5) & (b > 0.605 * rr) & (r > 0.8) & ~cape  # the tunic's cream, a shade bluer than his skin (0.63 / 0.59)
zone = hair | cape | kilt
print('texels hair', int(hair.sum()), 'cape', int(cape.sum()), 'kilt', int(kilt.sum()))
# soften: a 2-texel box blur of the mask
a = zone.astype(np.float32)
for _ in range(2):
    a = (a + np.roll(a, 1, 0) + np.roll(a, -1, 0) + np.roll(a, 1, 1) + np.roll(a, -1, 1)) / 5
a *= fill
pi = bpy.data.images.load(proj); pw, ph = pi.size
pp = np.array(pi.pixels[:], np.float32).reshape(ph, pw, 4)
pp = np.kron(pp, np.ones((H // ph, W // pw, 1), np.float32))
out = img.copy(); out[..., :3] = img[..., :3] * (1 - a[..., None]) + pp[..., :3] * a[..., None]
# the drawing's flat colours: each zone's colours brought to a few tones of its own (k-means), Meshy's blur gone
rng = np.random.default_rng(0)
for name, zm, k in (('hair', hair, 4), ('cape', cape, 5), ('kilt', kilt, 3)):
    c = out[zm][:, :3]
    cen = c[rng.choice(len(c), k, replace=False)]
    sub = c[rng.choice(len(c), min(len(c), 200000), replace=False)]
    for _ in range(20):
        lab = np.argmin(((sub[:, None] - cen[None]) ** 2).sum(2), 1)
        cen = np.array([sub[lab == j].mean(0) if (lab == j).any() else cen[j] for j in range(k)])
    lab = np.argmin(((c[:, None] - cen[None]) ** 2).sum(2), 1)
    q = out[..., :3].copy(); q[zm] = cen[lab] * POST + c * (1 - POST)
    w = a[..., None] * zm[..., None]
    out[..., :3] = out[..., :3] * (1 - w) + q * w
    print(name, np.round(cen, 2).tolist())
os.makedirs(dbg, exist_ok=True)
vis = np.zeros((H, W, 4), np.float32); vis[..., 3] = 1; vis[hair, 0] = 1; vis[cape, 1] = 1; vis[kilt, 2] = 1
dm = bpy.data.images.new('zones', W, H); dm.pixels.foreach_set(vis.ravel()); dm.filepath_raw = os.path.join(dbg, 'zones.png'); dm.file_format = 'PNG'; dm.save()
tex.pixels.foreach_set(out.ravel()); tex.pack()
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=90)
print('DONE')
