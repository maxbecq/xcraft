"""blender -b -P tools/meshy/nemes.py -- IN.glb OUT.png : the Sphinx nemes stripes, gold and lapis, painted in its texture (rest pose).
Only the nemes changes: texels of its own facets, and the empty gutter beside them (so no seam shows once filtered);
no texel of any other part of the model is touched."""
import bpy, sys, numpy as np, mathutils
a = sys.argv[sys.argv.index("--") + 1:]; src, out = a[0], a[1]
ZTOP, PERIOD, ZMIN, YMAX = 1.06, 0.05, 0.54, -0.35
# the gold almost without blue: the mark the shader knows it by (the texture's own gold, and the lion's tan, have more)
GOLD, LAPIS = np.array([0.95, 0.72, 0.05]), np.array([0.08, 0.26, 0.56])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = bpy.data.objects["geometry_0"]; me = o.data; me.calc_loop_triangles()
im = bpy.data.images[0]; W, H = im.size
px = np.array(im.pixels[:], dtype=np.float32).reshape(H, W, 4); orig = px.copy()
uv = me.uv_layers.active.data; co = [v.co.copy() for v in me.vertices]
def isgold(c): return c[0] > 0.45 and c[2] / max(c[0], 1e-3) < 0.32
def texels(U, pad=1):
    x0, y0 = np.floor(U.min(0)).astype(int) - pad; x1, y1 = np.ceil(U.max(0)).astype(int) + pad
    (ax, ay), (bx, by), (cx, cy) = U; den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    if abs(den) < 1e-9: return
    for yy in range(max(y0, 0), min(y1, H - 1) + 1):
        for xx in range(max(x0, 0), min(x1, W - 1) + 1):
            qx, qy = xx + 0.5, yy + 0.5
            l1 = ((by - cy) * (qx - cx) + (cx - bx) * (qy - cy)) / den; l2 = ((cy - ay) * (qx - cx) + (ax - cx) * (qy - cy)) / den
            yield yy, xx, l1, l2, 1 - l1 - l2
def nemes(t):  # a facet of the headdress: on the head, high enough, gold in the texture
    P = [co[v] for v in t.vertices]
    if min(p.z for p in P) < ZMIN - 0.01 or max(p.y for p in P) > YMAX: return None
    U = np.array([uv[l].uv[:] for l in t.loops]) * [W, H]; uc = U.mean(0)
    return (P, U) if isgold(orig[min(int(uc[1]), H - 1), min(int(uc[0]), W - 1)]) else None
# texels inside any facet of the model: never painted unless the facet is the nemes'
owned = np.zeros((H, W), bool)
for t in me.loop_triangles:
    for yy, xx, l1, l2, l3 in texels(np.array([uv[l].uv[:] for l in t.loops]) * [W, H], 0):
        if min(l1, l2, l3) >= 0: owned[yy, xx] = True
# the lion's face and ears: points near them keep a plain gold rim framing the face
kd_pts = []
for p in me.polygons:
    c = p.center
    if c.z > 0.6 and c.y < -0.45:
        u = np.mean([uv[i].uv[:] for i in p.loop_indices], 0)
        col = orig[min(int(u[1] * H), H - 1), min(int(u[0] * W), W - 1)]
        if not isgold(col) and col[2] / max(col[0], 1e-3) > 0.35 and col[0] > 0.5: kd_pts.append(c.copy())
kd = mathutils.kdtree.KDTree(len(kd_pts))
for i, p in enumerate(kd_pts): kd.insert(p, i)
kd.balance()
rng = np.random.default_rng(7); n = 0; done = np.zeros((H, W), bool)
for t in me.loop_triangles:
    f_ = nemes(t)
    if not f_: continue
    P, U = f_
    tone = 0.9 + 0.18 * rng.random()  # one flat tone per facet
    for yy, xx, l1, l2, l3 in texels(U):
        if min(l1, l2, l3) < 0 and (min(l1, l2, l3) < -0.04 or owned[yy, xx]): continue  # a margin into the empty gutter only
        q = P[0] * l1 + P[1] * l2 + P[2] * l3
        s = (ZTOP - q.z) / PERIOD; f = s - np.floor(s)
        rim = kd.find(q)[2] < 0.02 if kd_pts else False
        # gold on even stripes, brighter at its top like a bevelled band; the edge softened over a texel or so
        g = 1.0 if rim else 0.5 + 0.5 * max(-1.0, min(1.0, 5.0 * np.cos(np.pi * (s - 0.5))))
        c = g * GOLD * tone * (1.12 - 0.3 * f) + (1 - g) * LAPIS * (0.92 + 0.12 * tone)
        if q.z > 0.97: c = c * (1.0 - 0.15 * min(1.0, (q.z - 0.97) / 0.04))  # the nemes' flat top, facing the sun, a deeper gold (it flared in the bloom)
        px[yy, xx, :3] = np.clip(c, 0, 1); done[yy, xx] = True; n += 1
# bleed the painted texels 3 px into the empty gutter (no pale seam once filtered), never onto another part
for _ in range(3):
    grow = np.zeros_like(done); srcc = np.zeros((H, W, 3), np.float32)
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        sh = np.roll(done, (dy, dx), (0, 1)); sp = np.roll(px[..., :3], (dy, dx), (0, 1))
        new = sh & ~done & ~grow; grow |= new; srcc[new] = sp[new]
    ok = grow & ~owned; px[ok, :3] = srcc[ok]; done |= ok
print("TEXELS", n, done.sum())
im.pixels = px.ravel(); im.filepath_raw = out; im.file_format = "PNG"; im.save()
