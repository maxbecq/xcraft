"""Athena's spear and shield (board B3, 14/12), made apart from the body as the user asked on 15/12 (« détacher de la
planche 2D tous les accessoires qui pourraient être mal modélisés … les modéliser à part et ensuite les réassocier au
corps avec Blender »), from their codex-imagegen sheets (xcraft-revues/dieux/athena/3d-1512/accessoires/):
- the spear (lance.png: front, side, 3/4 standing side by side): each row of the front view gives its half-width, the
  same row of the side view its half-depth, so the shaft is a stack of ellipses whose outline is the sheet's by
  construction; its paint is the front view's row wrapped around it (matte, the light painted in);
- the shield (bouclier.png: front, profile, 3/4): a disc domed forward, the front view painted on it, the owl's gold
  raised a little by its brightness, a gold rim edge, a dark bronze back and a gold grip.
Both 1 unit (the spear's length, the shield's diameter), the shaft along +z, the shield's face to -y (Blender: -y the
front); athena-assemble.py scales and places them. Each on its own image and material (`lance`, `bouclier`).
Usage: Blender -b --factory-startup -P athena-armes.py -- lance.png bouclier.png outdir [--renders]"""
import sys, os, math, bpy, bmesh, numpy as np

args = sys.argv[sys.argv.index("--") + 1:]
LANCE, BOUC, OUT = args[:3]
RENDERS = "--renders" in args
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)


def load(path):  # rows top-down, 0..1 rgb
    im = bpy.data.images.load(path)
    W, H = im.size
    a = np.empty(W * H * 4, np.float32)
    im.pixels.foreach_get(a)
    return a.reshape(H, W, 4)[::-1, :, :3].copy()


def runs(mask):  # the views standing side by side: column runs of foreground
    cols = mask.any(0)
    out, s = [], None
    for x, c in enumerate(cols):
        if c and s is None: s = x
        if not c and s is not None:
            out.append((s, x)); s = None
    if s is not None: out.append((s, len(cols)))
    return [r for r in out if r[1] - r[0] > 6]


def fg(a):
    bg = np.median(np.concatenate([a[:8].reshape(-1, 3), a[-8:].reshape(-1, 3)]), 0)
    return np.abs(a - bg).sum(2) > 0.12


def image(name, px):  # px rows top-down
    H, W = px.shape[:2]
    im = bpy.data.images.new(name, W, H)
    rgba = np.concatenate([px[::-1], np.ones((H, W, 1), np.float32)], 2)
    im.pixels.foreach_set(rgba.astype(np.float32).ravel())
    im.pack()
    return im


def material(name, im):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = im
    nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Metallic"].default_value = 0
    b.inputs["Roughness"].default_value = 1
    return m


def mesh(name, verts, faces, uvs, mat):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    uv = me.uv_layers.new()
    flat = [uvs[i] for f in faces for i in f]
    uv.data.foreach_set("uv", np.array(flat, np.float32).ravel())
    me.materials.append(mat)
    for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def smooth(x, k):
    w = np.ones(k) / k
    return np.convolve(np.pad(x, k // 2, mode="edge"), w, mode="valid")[: len(x)]


# ------------------------------------------------------------------ the spear
a = load(LANCE)
m = fg(a)
R = runs(m)
(f0, f1), (s0, s1) = R[0], R[1]
rows = np.where(m[:, f0:f1].any(1))[0]
top, bot = rows.min(), rows.max()
L = bot - top
ys = np.arange(top, bot + 1)
# the shaft's centre line, fitted straight on the front view (the blade and collar are symmetric about it)
def edges(c0, c1):
    l, r = np.zeros(len(ys)), np.zeros(len(ys))
    for i, y in enumerate(ys):
        xs = np.where(m[y, c0:c1])[0]
        if len(xs): l[i], r[i] = c0 + xs.min(), c0 + xs.max() + 1
        else: l[i] = r[i] = np.nan
    return l, r
fl, fr = edges(f0, f1)
sl, sr = edges(s0, s1)
ok = ~np.isnan(fl)
cf = np.polyfit(ys[ok], ((fl + fr) / 2)[ok], 1)
cs = np.polyfit(ys[ok & ~np.isnan(sl)], ((sl + sr) / 2)[ok & ~np.isnan(sl)], 1)
wx = np.nan_to_num((fr - fl) / 2, nan=1.0)
wy = np.nan_to_num((sr - sl) / 2, nan=1.0)
wx, wy = smooth(np.maximum(wx, 1.2), 3), smooth(np.maximum(wy, 1.2), 3)
# rows sampled more densely where the outline changes (blade, collar, butt)
N, SEG = 260, 12
grad = np.abs(np.diff(wx, prepend=wx[0])) + np.abs(np.diff(wy, prepend=wy[0])) + 0.08
cum = np.cumsum(grad); cum = (cum - cum[0]) / (cum[-1] - cum[0])
idx = np.unique(np.clip(np.searchsorted(cum, np.linspace(0, 1, N)), 0, len(ys) - 1))
idx[0], idx[-1] = 0, len(ys) - 1
# its paint: the front view's row wrapped round, front half straight on, back half mirrored
TW, TH = 64, 1024
tex = np.zeros((TH, TW, 3), np.float32)
for j in range(TH):
    i = int(j / (TH - 1) * (len(ys) - 1))
    y = ys[i]; c = np.polyval(cf, y)
    for u in range(TW):
        th = (u + 0.5) / TW * 2 * math.pi
        x = c + wx[i] * 0.8 * math.sin(th)
        tex[j, u] = a[y, int(np.clip(round(x), 0, a.shape[1] - 1))]
im = image("athena_lance", tex)
verts, uvs, faces = [], [], []
for k, i in enumerate(idx):
    z = 1 - (ys[i] - top) / L
    for s in range(SEG + 1):
        th = s / SEG * 2 * math.pi
        verts.append((wx[i] / L * math.sin(th), -wy[i] / L * math.cos(th), z))
        uvs.append((s / SEG, z))
for k in range(len(idx) - 1):
    for s in range(SEG):
        p = k * (SEG + 1) + s
        faces.append((p, p + 1, p + SEG + 2, p + SEG + 1))
# caps
for k, flip in ((0, False), (len(idx) - 1, True)):
    ring = [k * (SEG + 1) + s for s in range(SEG)]
    faces.append(tuple(reversed(ring)) if not flip else tuple(ring))
lance = mesh("lance", verts, faces, uvs, material("lance", im))
lance.data.validate()
print("lance: rows", len(idx), "verts", len(verts), "half-width max", wx.max() / L, "depth", wy.max() / L)

# ------------------------------------------------------------------ the shield
b = load(BOUC)
mb = fg(b)
(q0, q1), (p0, p1) = runs(mb)[:2]
rws = np.where(mb[:, q0:q1].any(1))[0]
cy, cx = (rws.min() + rws.max()) / 2, (q0 + q1) / 2
rad = min(rws.max() - rws.min(), q1 - q0) / 2 * 0.975  # inside its painted shadow
thick = (p1 - p0) / (2 * rad)  # the profile's whole depth, grip included, over the diameter
TS = 1024
yy, xx = np.mgrid[0:TS, 0:TS]
sy = np.clip((cy - rad + (yy + 0.5) / TS * 2 * rad).astype(int), 0, b.shape[0] - 1)
sx = np.clip((cx - rad + (xx + 0.5) / TS * 2 * rad).astype(int), 0, b.shape[1] - 1)
front = b[sy, sx]
# a band below for the back (dark bronze, painted lighter to the top) and the gold of the edge and the grip
BAND = 128
band = np.zeros((BAND, TS, 3), np.float32)
gold = np.median(front[(np.hypot(xx - TS / 2, yy - TS / 2) > TS * 0.44) & (np.hypot(xx - TS / 2, yy - TS / 2) < TS * 0.48)], 0)
bronze = np.array([0.32, 0.2, 0.11], np.float32)  # (its back read black under the sun)
g = np.linspace(1.25, 0.7, BAND)[:, None, None]
band[:, : TS // 2] = bronze * g
band[:, TS // 2:] = gold * np.linspace(1.15, 0.75, BAND)[:, None, None]
img = np.concatenate([front, band], 0)
imb = image("athena_bouclier", img)
V = TS + BAND
uv_front = lambda u, v: (u, 1 - v * TS / V)  # u, v in the front square, v top-down
uv_back, uv_gold = (0.25, 0.5 * BAND / V), (0.75, 0.5 * BAND / V)
# relief: the owl's gold raised by its brightness, blurred
lum = front.mean(2)
sat = front.max(2) - front.min(2)
goldm = np.clip((lum - 0.35) * 4, 0, 1) * np.clip((sat - 0.15) * 5, 0, 1)
for _ in range(3):
    goldm = (goldm + np.roll(goldm, 3, 0) + np.roll(goldm, -3, 0) + np.roll(goldm, 3, 1) + np.roll(goldm, -3, 1)) / 5
RINGS, SEGS = 64, 128
DOME, RELIEF, RIM, BACK = 0.07, 0.022, 0.025, 0.02  # a thin plate, as on the sheet's profile
verts, uvs, faces = [(0, -DOME - RELIEF * goldm[TS // 2, TS // 2], 0)], [uv_front(0.5, 0.5)], []
for r in range(1, RINGS + 1):
    rr = r / RINGS * 0.5
    for s in range(SEGS):
        th = s / SEGS * 2 * math.pi
        u, v = 0.5 + rr * math.cos(th), 0.5 - rr * math.sin(th)
        gx, gy = int(np.clip(u * TS, 0, TS - 1)), int(np.clip(v * TS, 0, TS - 1))
        rn = rr / 0.5
        h = DOME * (1 - rn ** 2) + (RELIEF * goldm[gy, gx] if rn < 0.84 else 0) + (RIM * min(1, (rn - 0.86) / 0.06) if rn > 0.86 else 0)
        verts.append((rr * math.cos(th), -h, rr * math.sin(th)))
        uvs.append(uv_front(u, v))
for s in range(SEGS):
    faces.append((0, 1 + s, 1 + (s + 1) % SEGS))
for r in range(RINGS - 1):
    for s in range(SEGS):
        a0 = 1 + r * SEGS
        faces.append((a0 + s, a0 + SEGS + s, a0 + SEGS + (s + 1) % SEGS, a0 + (s + 1) % SEGS))
# the edge down to the back, and the back
o1 = 1 + (RINGS - 1) * SEGS
o0 = len(verts)  # the outer ring again, in the edge's gold
for s in range(SEGS):
    verts.append(verts[o1 + s]); uvs.append(uv_gold)
e0 = len(verts)
for s in range(SEGS):
    th = s / SEGS * 2 * math.pi
    verts.append((0.5 * math.cos(th), BACK, 0.5 * math.sin(th))); uvs.append(uv_gold)
for s in range(SEGS):
    faces.append((o0 + s, o0 + (s + 1) % SEGS, e0 + (s + 1) % SEGS, e0 + s))
# the edge's own gold (its front ring keeps the painted rim); the back a fan of its own
c0 = len(verts)
verts.append((0, BACK + 0.012, 0)); uvs.append(uv_back)
b0 = len(verts)
for s in range(SEGS):
    th = s / SEGS * 2 * math.pi
    verts.append((0.5 * math.cos(th), BACK, 0.5 * math.sin(th))); uvs.append(uv_back)
for s in range(SEGS):
    faces.append((c0, b0 + (s + 1) % SEGS, b0 + s))
# the grip: a gold bar standing off the back, upright (held by the forearm)
gb = len(verts)
GW, GH, GD = 0.05, 0.36, 0.09
for dz in (-GH / 2, GH / 2):
    for dx in (-GW / 2, GW / 2):
        for dy in (BACK + 0.012, BACK + GD):
            verts.append((dx, dy, dz)); uvs.append(uv_gold)
def q(a, b_, c, d): faces.append((gb + a, gb + b_, gb + c, gb + d))
q(1, 3, 7, 5); q(0, 4, 6, 2); q(0, 1, 5, 4); q(2, 6, 7, 3); q(0, 2, 3, 1); q(4, 5, 7, 6)
bouc = mesh("bouclier", verts, faces, uvs, material("bouclier", imb))
bouc.data.validate()
print("bouclier: depth", DOME + RELIEF, "back", BACK, "sheet depth/diam", thick)

for o, n in ((lance, "lance"), (bouc, "bouclier")):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, f"athena-{n}.glb"), use_selection=True, export_format="GLB")
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "athena-armes.blend"))

if RENDERS:  # flat painted renders, orthographic: front, strict profile, 3/4, as on the sheets
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "FLAT"
    sc.display.shading.color_type = "TEXTURE"
    sc.render.resolution_x, sc.render.resolution_y = 1200, 1200
    sc.world = bpy.data.worlds.new("w"); sc.world.color = (0.4, 0.4, 0.42)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = "ORTHO"
    for o, n, zc, scale in ((lance, "lance", 0.5, 1.1), (bouc, "bouclier", 0, 1.2)):
        for other in (lance, bouc): other.hide_render = other is not o
        cam.data.ortho_scale = scale
        for view, yaw in (("face", 0), ("profil", 90), ("34", 45)):
            t = math.radians(yaw)
            cam.location = (5 * math.sin(t), -5 * math.cos(t), zc)
            cam.rotation_euler = (math.pi / 2, 0, t)
            sc.render.filepath = os.path.join(OUT, f"rendu-{n}-{view}.png")
            bpy.ops.render.render(write_still=True)
