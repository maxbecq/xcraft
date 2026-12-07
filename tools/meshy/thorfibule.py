"""A brooch to hold Thor's cape, to try (06/12, the user: "Il faut que la cape ne soit pas tenue par des boutons, mais
par une fibule … Le modèle 2 me semble plus adapté", fibule2.webp: a long gold bar of symmetric interlaced scrolls).
The two round buttons at the cape's front corners are flattened into the chest (they are not shells of their own: cut
out, they would leave holes) and the brooch is a thin gold bar laid on the body, its scrolls in relief (the user, of the first, a painted dome: "il faut
mieux la modéliser et réduire un tout petit peu sa taille"), --pose=
  1  one bar across the top of the chest, from one corner of the cape to the other
  2  a shorter bar at each corner, on each shoulder
The bar is new faces of the body's own mesh and material, so the game's skin lights its gold as the belt's; its motif
is painted in a free corner of the atlas (found from the UVs of the body and of the hammer).
--modele=fibule.glb sets a model in the bar's place (07/12, the user, of the relief bar: "Non, voie Meshy"): the brooch
Meshy made from fibule2.webp, a thin curved plate, set in front of the chest as a rigid thing, its texture
brought to Thor's gold. It keeps its own material ("fibule"), as the boots do. shortcut: one more draw call a Thor,
merge its texture into the body's atlas if it is kept.
Usage: Blender -b --factory-startup -P thorfibule.py -- in.glb out.glb [--pose=1|2] [--modele=fibule.glb --large=0.64 --haut=0.16 --bz=3.16 --pans=0]"""
import sys, math, bpy, bmesh, numpy as np
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
POSE = int(next((a.split("=", 1)[1] for a in args if a.startswith("--pose=")), "1"))
MODELE = next((a.split("=", 1)[1] for a in args if a.startswith("--modele=")), "")
LARGE = float(next((a.split("=", 1)[1] for a in args if a.startswith("--large=")), "0.64"))
HAUT = float(next((a.split("=", 1)[1] for a in args if a.startswith("--haut=")), "0.16"))
BZM = float(next((a.split("=", 1)[1] for a in args if a.startswith("--bz=")), "3.16"))  # the model's height on the chest
PANS = float(next((a.split("=", 1)[1] for a in args if a.startswith("--pans=")), "0"))  # reach of the cape's corners drawn to it
src, dst = [a for a in args if not a.startswith("--")][:2]
CX, BX, BZ = 0.105, 0.27, 3.16  # the body's middle; the buttons, each side of it
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = bpy.data.objects["corps"]
atlas = body.data.materials[0].node_tree.nodes["Principled BSDF"].inputs["Base Color"].links[0].from_node.image
W, H = atlas.size; A = np.array(atlas.pixels[:], np.float32).reshape(H, W, 4)
rgb = A[..., :3].reshape(-1, 3); mx = rgb.max(1); mn = rgb.min(1)
gsel = ((mx - mn) / (mx + 1e-6) > 0.62) & (rgb[:, 0] > rgb[:, 1]) & (rgb[:, 1] > 1.8 * rgb[:, 2]) & (mx > 0.25)
GOLD = np.median(rgb[gsel], 0)

# --- a free rectangle of the atlas: every triangle's UV box marked on a grid
G = 1024; occ = np.zeros((G, G), bool)
for o in bpy.data.objects:
    if o.type != 'MESH' or not o.data.uv_layers: continue
    uv = np.empty(len(o.data.loops) * 2, np.float32); o.data.uv_layers.active.data.foreach_get("uv", uv); uv = uv.reshape(-1, 2) % 1
    for p in o.data.polygons:
        q = uv[p.loop_start:p.loop_start + p.loop_total]; a0, b0 = np.floor(q.min(0) * G).astype(int) - 1; a1, b1 = np.floor(q.max(0) * G).astype(int) + 2
        occ[max(b0, 0):b1, max(a0, 0):a1] = True
I = np.zeros((G + 1, G + 1), int); I[1:, 1:] = occ.cumsum(0).cumsum(1)
for rw, rh in ((100, 32), (84, 27), (72, 23), (60, 19), (48, 15), (36, 12)):  # the largest that fits
    free = I[rh:, rw:] - I[:-rh, rw:] - I[rh:, :-rw] + I[:-rh, :-rw]
    ys, xs = np.nonzero(free == 0)
    if len(ys): break
assert len(ys), "no free rectangle in the atlas"
ry, rx = int(ys[0]), int(xs[0]); k = W // G
x0, y0, pw, ph = rx * k, ry * k, rw * k, rh * k; print("free rectangle at", x0, y0, pw, ph)

# --- the motif: dark gold ground (no black: the user had every dark ground taken off), a gold rim, two broad strands
# crossing and a ring at each end, mirrored about a boss in the middle. One function for the paint and for the relief.
def motif(s, t, asp):
    a = np.abs(s)
    d = np.minimum.reduce([np.abs(t - 0.5 * np.sin(math.pi * 1.5 * a + 0.3)), np.abs(t + 0.5 * np.sin(math.pi * 1.5 * a + 0.3)),
                           np.abs(np.hypot((a - 0.78) * asp, t) - 0.5)])
    g = np.clip((0.17 - d) / 0.07, 0, 1); g = np.maximum(g, np.clip((0.34 - np.hypot(a * asp * 0.6, t)) / 0.07, 0, 1))
    return np.maximum(g, np.clip((np.maximum(np.abs(t), 1 - (1 - a) * asp) - 0.78) / 0.07, 0, 1))
yy, xx = np.mgrid[0:ph, 0:pw]; ASP = 0.37 / 0.07  # the single bar's own proportions
gold = motif((xx + 0.5) / pw * 2 - 1, (yy + 0.5) / ph * 2 - 1, ASP)[..., None]
A[y0:y0 + ph, x0:x0 + pw, :3] = GOLD * 0.52 * (1 - gold) + np.clip(GOLD * 1.1, 0, 1) * gold
atlas.pixels = A.ravel(); atlas.update(); atlas.pack()

bm = bmesh.new(); bm.from_mesh(body.data); uvl = bm.loops.layers.uv.active; cape = bm.verts.layers.float["_CAPE"]
# --- the buttons, pressed back to the chest about them
for sg in (-1, 1):
    c = Vector((CX + sg * BX, 0, BZ)); near = [v for v in bm.verts if v[cape] < 0.5 and v.co.y < 0.12]
    r = lambda v: math.hypot(v.co.x - c.x, v.co.z - c.z)
    ring = float(np.median([v.co.y for v in near if 0.13 < r(v) < 0.2])); n = 0
    for v in near:
        if r(v) < 0.125 and v.co.y < ring - 0.008: v.co.y = ring - 0.004; n += 1
    print("button %+d: chest at y %.3f, %d points pressed back" % (sg, ring, n))
bm.to_mesh(body.data); body.data.update()
dg = bpy.context.evaluated_depsgraph_get(); dg.update()
def chest(x, z):
    hit, loc, _, _ = body.ray_cast(Vector((x, -2, z)), Vector((0, 1, 0)), depsgraph=dg)
    return loc.y if hit else None

def lay(X, Z, R=3, n=8):  # the body's front under a grid of points: the frontmost about each, smoothed
    Y = np.array([[chest(X[i, j], Z[i, j]) or np.nan for j in range(X.shape[1])] for i in range(X.shape[0])])
    Y = np.where(np.isnan(Y), np.nanmedian(Y), Y); Yp = np.pad(Y, R, mode="edge")
    Y = np.min([Yp[R + a:R + a + X.shape[0], R + b:R + b + X.shape[1]] for a in range(-R, R + 1) for b in range(-R, R + 1)], 0)
    for _ in range(n):
        Yp = np.pad(Y, 1, mode="edge"); Y = (Yp[:-2, 1:-1] + Yp[2:, 1:-1] + Yp[1:-1, :-2] + Yp[1:-1, 2:] + 4 * Y) / 8
    return Y
if MODELE:
    bm.free(); NX, NY = 72, 24
    gx, gz = np.meshgrid(np.linspace(-1, 1, NX + 1), np.linspace(-1, 1, NY + 1), indexing="ij")
    Ys = lay(CX + gx * LARGE / 2, BZM + gz * HAUT / 2)
    bpy.ops.import_scene.gltf(filepath=MODELE)
    fb = next(o for o in bpy.context.selected_objects if o.type == 'MESH')
    fb.parent = None; bpy.ops.object.select_all(action='DESELECT'); fb.select_set(True); bpy.context.view_layer.objects.active = fb
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    co = np.array([v.co[:] for v in fb.data.vertices]); co -= (co.min(0) + co.max(0)) / 2
    if co[np.abs(co[:, 0]) > 0.4 * np.ptp(co[:, 0]), 1].mean() < co[np.abs(co[:, 0]) < 0.1 * np.ptp(co[:, 0]), 1].mean(): co[:, :2] *= -1  # its bow forwards
    u = co[:, 0] / (np.ptp(co[:, 0]) / 2); v = co[:, 2] / (np.ptp(co[:, 2]) / 2)
    fi = (u + 1) / 2 * NX; fj = (v + 1) / 2 * NY; i0 = np.clip(fi.astype(int), 0, NX - 1); j0 = np.clip(fj.astype(int), 0, NY - 1); a_, b_ = fi - i0, fj - j0
    ys = Ys[i0, j0] * (1 - a_) * (1 - b_) + Ys[i0 + 1, j0] * a_ * (1 - b_) + Ys[i0, j0 + 1] * (1 - a_) * b_ + Ys[i0 + 1, j0 + 1] * a_ * b_
    # a rigid thing, its own shape kept (07/12, the user, of the first one pressed onto the chest: "légèrement courbée de
    # gauche à droite, mais droite de bas en haut, pas déformée par le corps"): set as a whole just in front of the chest
    # under its middle part; its ends go over the cape's corners, and it may stand off the body here and there
    own = co[:, 1] * LARGE / np.ptp(co[:, 0]); y0 = np.percentile((ys - own)[np.abs(u) < 0.7], 5) - 0.004
    if PANS > 0:  # the cape's front flaps drawn down and in to the brooch's ends, to pass under them (07/12, the user:
        # "Tenter d'adapter les pans de capes pour qu'ils rejoignent la fibule")
        cv = np.array([v.co[:] for v in body.data.vertices]); cw = np.zeros(len(cv)); body.data.attributes["_CAPE"].data.foreach_get("value", cw)
        front = (cw > 0.5) & (cv[:, 1] < 0.15) & (cv[:, 2] > BZM - 0.3)
        for sg in (-1, 1):  # about the brooch's end, the flap's cloth moved down and in, so its corner tucks under it
            C = np.array([CX + sg * (LARGE / 2 + 0.03), BZM + 0.03]); d = np.array([-sg * 0.05, 0, -0.035])  # its edge then ends behind the brooch, not below it
            t = np.clip(1 - np.hypot(cv[:, 0] - C[0], cv[:, 2] - C[1]) / PANS, 0, 1); w = t * t * (3 - 2 * t) * front
            cv += w[:, None] * d; print("flap %+d: %d points moved, up to %s" % (sg, (w > 0).sum(), d))
            # the robe under the lowered flap pressed back, or it shows through the cloth's edge in white teeth
            t = np.clip(1 - np.hypot(cv[:, 0] - C[0], cv[:, 2] - C[1]) / (PANS * 1.2), 0, 1)
            w = t * t * (3 - 2 * t) * (cw < 0.5) * (cv[:, 1] < 0.15); cv[:, 1] += 0.025 * w
        for k in np.flatnonzero(front):  # kept in front of the chest it now crosses
            cy = chest(cv[k, 0], cv[k, 2])
            if cy is not None and cv[k, 1] > cy - 0.006: cv[k, 1] = cy - 0.006
        body.data.vertices.foreach_set("co", cv.ravel()); body.data.update()
        dg.update()  # the brooch then stands in front of the flaps where they pass under it
        yc = np.array([[chest(CX + a * LARGE / 2, BZM + b * HAUT / 2) or np.nan for b in np.linspace(-1, 1, 9)] for a in np.linspace(-1, 1, 41)])
        ownc = np.interp(np.linspace(-1, 1, 41), np.sort(u), own[np.argsort(u)])
        y0 = min(y0, float(np.nanmin(yc - ownc[:, None])) - 0.004)
    fb.data.vertices.foreach_set("co", np.column_stack([CX + u * LARGE / 2, y0 + own, BZM + v * HAUT / 2]).ravel())
    m = fb.data.materials[0]; m.name = "fibule"
    img = m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].links[0].from_node.image
    img.scale(512, 512); T = np.array(img.pixels[:], np.float32).reshape(-1, 4); lum = T[:, :3].mean(1, keepdims=True)
    T[:, :3] = np.clip(GOLD * np.clip(lum / np.percentile(lum, 75), 0.3, 1.3), 0, 1); img.pixels = T.ravel(); img.update(); img.pack()
    fb.data.update(); fb.data.calc_loop_triangles(); fb.name = "fibule"; fb.parent = body.parent
    print("brooch model: %d triangles, %.2f wide, %.2f high" % (len(fb.data.loop_triangles), LARGE, HAUT))
    bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85, export_apply=True, export_attributes=True)
    print("->", dst); sys.exit(0)

# --- the bars: a thin sheet laid on the chest and the cape's corners, following them (a ray from the front under each
# point, smoothed), its motif raised in relief, its edge brought down to the body
bars = [(CX, BZ, 0.37, 0.14, 0.0)] if POSE == 1 else [(CX - 0.31, BZ, 0.17, 0.105, -0.3), (CX + 0.31, BZ, 0.17, 0.105, 0.3)]
NX, NY = (72, 24) if POSE == 1 else (40, 16); tris = 0
for cx, cz, hw, h0, tilt in bars:
    U, V = np.meshgrid(np.linspace(-1, 1, NX + 1), np.linspace(-1, 1, NY + 1), indexing="ij")
    lx = U * hw; lz = V * h0 / 2 * (1 + 0.22 * U ** 2) * np.sqrt(1 - np.abs(U) ** 10)  # ends rounded and flared
    X = cx + lx * math.cos(tilt) - lz * math.sin(tilt); Z = cz + lx * math.sin(tilt) + lz * math.cos(tilt)
    Y = np.array([[chest(X[i, j], Z[i, j]) or np.nan for j in range(NY + 1)] for i in range(NX + 1)])
    Y = np.where(np.isnan(Y), np.nanmedian(Y), Y)
    R = 3; Yp = np.pad(Y, R, mode="edge")  # the frontmost of what lies about each point, or the chest pokes through
    Y = np.min([Yp[R + a:R + a + NX + 1, R + b:R + b + NY + 1] for a in range(-R, R + 1) for b in range(-R, R + 1)], 0)
    for _ in range(8):  # smoothed, or the bar would take every facet of the chest
        Yp = np.pad(Y, 1, mode="edge"); Y = (Yp[:-2, 1:-1] + Yp[2:, 1:-1] + Yp[1:-1, :-2] + Yp[1:-1, 2:] + 4 * Y) / 8
    edge = np.clip((1 - np.maximum(np.abs(U), np.abs(V))) / 0.08, 0, 1)
    D = 0.005 + 0.011 * edge + 0.011 * motif(U, V, hw / (h0 / 2)) * edge
    vs = [[bm.verts.new((X[i, j], Y[i, j] - D[i, j], Z[i, j])) for j in range(NY + 1)] for i in range(NX + 1)]
    for i in range(NX):
        for j in range(NY):
            f = bm.faces.new((vs[i][j], vs[i + 1][j], vs[i + 1][j + 1], vs[i][j + 1])); f.smooth = True; tris += 2
            for l, (a_, b_) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                l[uvl].uv = ((x0 + 2 + a_ / NX * (pw - 4)) / W, (y0 + 2 + b_ / NY * (ph - 4)) / H)
    print("bar at x %.2f: %.2f wide, %.2f high" % (cx, 2 * hw, h0))
bm.normal_update()
for f in bm.faces[-tris // 2:]:
    if f.normal.y > 0: f.normal_flip()
bm.to_mesh(body.data); bm.free()
print("brooch: %d triangles" % tris)
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85, export_apply=True, export_attributes=True)
print("->", dst)
