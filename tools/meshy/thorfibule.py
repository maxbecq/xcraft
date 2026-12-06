"""A brooch to hold Thor's cape, to try (06/12, the user: "Il faut que la cape ne soit pas tenue par des boutons, mais
par une fibule … Le modèle 2 me semble plus adapté", fibule2.webp: a long gold bar of symmetric interlaced scrolls).
The two round buttons at the cape's front corners are flattened into the chest (they are not shells of their own: cut
out, they would leave holes) and the brooch is a thin gold bar laid on the body, its scrolls in relief (the user, of the first, a painted dome: "il faut
mieux la modéliser et réduire un tout petit peu sa taille"), --pose=
  1  one bar across the top of the chest, from one corner of the cape to the other
  2  a shorter bar at each corner, on each shoulder
The bar is new faces of the body's own mesh and material, so the game's skin lights its gold as the belt's; its motif
is painted in a free corner of the atlas (found from the UVs of the body and of the hammer).
Usage: Blender -b --factory-startup -P thorfibule.py -- in.glb out.glb [--pose=1|2]"""
import sys, math, bpy, bmesh, numpy as np
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
POSE = int(next((a.split("=", 1)[1] for a in args if a.startswith("--pose=")), "1"))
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
