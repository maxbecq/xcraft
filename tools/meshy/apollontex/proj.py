# blender -b -P proj.py -- front.png back.png out.png [front-mask back-mask]: projects the two paintings (ortho.py's
# cameras) onto the body's UVs at rest: each texel from the view that sees it (depth test), weighted by how square it
# faces it; what neither sees well (sides, under the arms) from the Meshy paint retinted to the paintings' colours.
import bpy, os, sys, numpy as np, importlib.util
a = sys.argv[sys.argv.index("--") + 1:]
here = __file__.rsplit("/", 1)[0]
spec = importlib.util.spec_from_file_location("png", here + "/png.py"); png = importlib.util.module_from_spec(spec); spec.loader.exec_module(png)
CZ, SCALE, W, H = 0.95, 2.0, 1024, 1536
k = SCALE / H  # metres a pixel
def load(p):
    im = bpy.data.images.load(p); w, h = im.size
    px = np.array(im.pixels[:], np.float32).reshape(h, w, 4)[::-1, :, :3]  # row 0 = top
    if (w, h) != (W, H):  # resample to the render's size (nearest)
        ys = (np.arange(H) * h / H).astype(int); xs = (np.arange(W) * w / W).astype(int); px = px[ys][:, xs]
    return px
L = lambda n: np.load(here + "/b/" + n + ".npy")
pos, nrm, base = L("pos"), L("nrm"), L("base"); cov = L("cover")[..., 0] > 0.5
V, T = L("V"), L("T")
def cam(P, back):  # world -> (col, row, depth)
    x = -P[..., 0] if back else P[..., 0]
    return x / k + W / 2, (CZ - P[..., 2]) / k + H / 2, (-P[..., 1] if back else P[..., 1])
def zbuffer(back):
    c, r, d = cam(V, back); zb = np.full((H, W), np.inf, np.float32)
    for t in T:
        xs, ys, ds = c[t], r[t], d[t]
        x0, x1 = int(max(np.floor(xs.min()), 0)), int(min(np.ceil(xs.max()), W - 1)); y0, y1 = int(max(np.floor(ys.min()), 0)), int(min(np.ceil(ys.max()), H - 1))
        if x1 < x0 or y1 < y0: continue
        gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        den = (ys[1] - ys[2]) * (xs[0] - xs[2]) + (xs[2] - xs[1]) * (ys[0] - ys[2])
        if abs(den) < 1e-9: continue
        l0 = ((ys[1] - ys[2]) * (gx - xs[2]) + (xs[2] - xs[1]) * (gy - ys[2])) / den
        l1 = ((ys[2] - ys[0]) * (gx - xs[2]) + (xs[0] - xs[2]) * (gy - ys[2])) / den
        l2 = 1 - l0 - l1; m = (l0 >= -1e-4) & (l1 >= -1e-4) & (l2 >= -1e-4)
        z = l0 * ds[0] + l1 * ds[1] + l2 * ds[2]
        sub = zb[y0:y1 + 1, x0:x1 + 1]; sub[m] = np.minimum(sub[m], z[m])
    return zb
def register(img, mask_path):
    """the painting's figure fitted onto the render's: scale and shift from their bounding boxes"""
    bg = np.median(np.concatenate([img[:20].reshape(-1, 3), img[-20:].reshape(-1, 3)]), 0)
    fig = np.abs(img - bg).sum(-1) > 0.12
    ref = load(mask_path)[..., 0] > 0.5
    def box(m):
        ys, xs = np.nonzero(m); return np.percentile(xs, [0.2, 99.8]), np.percentile(ys, [0.1, 99.9])
    (rx, ry), (px_, py_) = box(ref), box(fig)
    sx = (px_[1] - px_[0]) / (rx[1] - rx[0]); sy = (py_[1] - py_[0]) / (ry[1] - ry[0])
    print("register: scale", round(sx, 3), round(sy, 3), "shift", round(px_[0] - rx[0] * sx, 1), round(py_[0] - ry[0] * sy, 1))
    if os.environ.get("PROJ_INNER") == "mask":  # a figure as pale as the background (white marble): the render's own silhouette
        rr, cc = np.mgrid[0:H, 0:W]; sc, sr = (cc - px_[0]) / sx + rx[0], (rr - py_[0]) / sy + ry[0]
        fig = ref[np.clip(sr.astype(int), 0, H - 1), np.clip(sc.astype(int), 0, W - 1)]
    inner = fig.copy()  # the figure eroded by 3 px: its contour mixes in the background
    for _ in range(3):
        inner[1:] &= inner[:-1]; inner[:-1] &= inner[1:]; inner[:, 1:] &= inner[:, :-1]; inner[:, :-1] &= inner[:, 1:]
    return (lambda c, r: (px_[0] + (c - rx[0]) * sx, py_[0] + (r - ry[0]) * sy)), inner
def sample(img, c, r):
    ci = np.clip(c, 0, W - 1.001); ri = np.clip(r, 0, H - 1.001); c0 = ci.astype(int); r0 = ri.astype(int); fc = (ci - c0)[..., None]; fr = (ri - r0)[..., None]
    return (img[r0, c0] * (1 - fc) + img[r0, c0 + 1] * fc) * (1 - fr) + (img[r0 + 1, c0] * (1 - fc) + img[r0 + 1, c0 + 1] * fc) * fr
n = nrm / np.maximum(np.linalg.norm(nrm, axis=-1, keepdims=True), 1e-6)
acc = np.zeros(base.shape); wsum = np.zeros(base.shape[:2])
for img_p, mask_p, back in ((a[0], a[3], False), (a[1], a[4], True)):
    img = load(img_p); fit, inner = register(img, mask_p); zb = zbuffer(back)
    c, r, d = cam(pos, back)
    ci, ri = np.clip(c.astype(int), 0, W - 1), np.clip(r.astype(int), 0, H - 1)
    # seen: within 1.5 cm of the nearest surface along the ray, the 3x3 pixels round it (the buffer's own staircase)
    near = np.min([zb[np.clip(ri + dy, 0, H - 1), np.clip(ci + dx, 0, W - 1)] for dy in (-1, 0, 1) for dx in (-1, 0, 1)], 0)
    vis = d <= near + 0.015
    face = np.clip(n[..., 1] if back else -n[..., 1], 0, 1)
    w = vis * np.clip((face - 0.15) / 0.6, 0, 1) ** 1.5 * cov
    fc, fr = fit(c, r)
    w = w * inner[np.clip(fr.astype(int), 0, H - 1), np.clip(fc.astype(int), 0, W - 1)]
    acc += sample(img, fc, fr) * w[..., None]; wsum += w
proj = acc / np.maximum(wsum, 1e-6)[..., None]
good = wsum > 0.5
# the fallback: Meshy's paint per material retinted to the paintings' (each colour class's mean over well-seen texels)
r_, g_, b_ = base[..., 0], base[..., 1], base[..., 2]
cls = np.select([(b_ < 0.45 * r_) & (g_ > 0.45 * r_) & (r_ > 0.5), (r_ > 0.25) & (r_ > 2 * g_) & (r_ > 2 * b_), (b_ > r_ + 0.05) & (b_ > g_)], [1, 2, 3], 0)
fb = base.copy()
for c_ in range(4):
    m = (cls == c_) & good & cov
    if m.sum() > 100: fb[cls == c_] = base[cls == c_] * (proj[m].mean(0) / np.maximum(base[m].mean(0), 1e-3))
t = np.clip(wsum / 0.5, 0, 1)[..., None]
out = np.where(cov[..., None], proj * t + fb * (1 - t), base)
png.save(a[2], np.clip(out, 0, 1))
print("proj", a[2], "well seen", round(float((good & cov).sum() / cov.sum()), 3))
