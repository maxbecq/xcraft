"""A plain team armband in place of a knotted one (the user, 04/12, on the base and earth Élémentaires: "Simplifier le
bandeau, pas de noeud", "Agrandir le bandeau. Pas de noeud."). On the arm mesh ARM (tools/meshy/armsplit.py), the
loose pieces mostly in the team colour (the knot, its tails, the old band's shell) go; every team texel of the model
is painted back to the arm's own colour; then the arm's surface between heights Y0 and Y1 (glTF y up) is painted in
the team blue, texel by texel at its own place on the arm, so the band's edges run straight round it. The caps armsplit.py closed the arm with (one UV for a whole face, so no
texel of their own to paint) are cut at Y0 and Y1 and the pieces between take a band texel: the band goes all the way
round the arm (the user, 04/12: "le bandeau doit faire tout le tour du bras").
Run on armsplit.py's output, before compress.sh.
Usage: Blender -b --factory-startup -P tools/meshy/bandring.py -- in.glb out.glb ARM Y0 Y1
(XMIN=x in the environment: only faces beyond x, glTF, are banded; for an arm not cut off, ARM then the body itself,
the air Élémentaire's, its knotted sash made a plain armband, 04/12; PLAIN=1: the band one even blue, not shaded by
the bandages' stripes under it, which read as a translucent band, the Immortel's, 04/12; FLAT=v: the band one plain blue, BLUE times v, not
the texel's own light and dark: no shading nor fleck on it, the user, 04/12; FILL=1: the team texels filled from their neighbours, as teamoff.py, not
with the arm's one median colour, which blotched the water's mottled skin, 04/12; CLOSE=1: the openings the knot's
removal left on the arm closed, a hollow shell at the base's shoulder, 04/12)
"""
import sys

import bmesh
import bpy
import os

import numpy as np
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
src, dst, ARM, Y0, Y1 = a[0], a[1], a[2], float(a[3]), float(a[4])
BLUE = np.array([0.22, 0.4, 1.5], dtype=np.float32)  # as teamgrow.py
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
arm = bpy.data.objects[ARM]
img = next(n.image for n in arm.data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE")
W, H = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)
rgb = px[..., :3]
team = (rgb[..., 2] - np.maximum(rgb[..., 0] * 1.5, rgb[..., 1])) > 0.03


def texel(u):
    return min(H - 1, max(0, int(u.y * H))), min(W - 1, max(0, int(u.x * W)))


bm = bmesh.new()
bm.from_mesh(arm.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
bm.faces.ensure_lookup_table()
uv = bm.loops.layers.uv.active


def blue(f):
    return team[texel(sum((l[uv].uv for l in f.loops[1:]), f.loops[0][uv].uv.copy()) / len(f.loops))]


seen, parts = set(), []
for f0 in bm.faces:
    if f0.index in seen:
        continue
    part, stack = [], [f0]
    seen.add(f0.index)
    while stack:
        f = stack.pop()
        part.append(f)
        for e in f.edges:
            for g in e.link_faces:
                if g.index not in seen:
                    seen.add(g.index)
                    stack.append(g)
    parts.append(part)
parts.sort(key=len, reverse=True)
gone = [f for p in parts[1:] if sum(map(blue, p)) * 2 > len(p) for f in p]
bmesh.ops.delete(bm, geom=gone, context="FACES")
print("BANDRING knot faces gone", len(gone))
if os.environ.get("CLOSE"):
    before = set(bm.faces)
    bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
    new = [f for f in bm.faces if f not in before]
    for f in new:
        # one UV for the whole face, a rim texel off the team colour: a cap, as armsplit.py's (cut and banded below)
        rim = [l[uv].uv.copy() for v in f.verts for l in v.link_loops if l.face not in new]
        rim = [u for u in rim if not team[texel(u)]] or rim
        if rim:
            for l in f.loops:
                l[uv].uv = rim[len(rim) // 2]
    bmesh.ops.triangulate(bm, faces=new)
    print("BANDRING closed", len(new), "openings")
mw = arm.matrix_world


def cap(f):
    u = f.loops[0][uv].uv
    return all((l[uv].uv - u).length < 1e-6 for l in f.loops[1:])


# The caps cut at the band's edges (planes in the mesh's own frame).
inv = mw.inverted()
for y in (Y0, Y1):
    caps = [f for f in bm.faces if cap(f)]
    if not caps:
        break
    co = inv @ Vector((0, 0, y))
    no = (inv.to_3x3() @ Vector((0, 0, 1))).normalized()
    edges = list({e for f in caps for e in f.edges})
    verts = list({v for f in caps for v in f.verts})
    bmesh.ops.bisect_plane(bm, geom=caps + edges + verts, plane_co=co, plane_no=no)
bm.faces.ensure_lookup_table()
# The arm's own colour: the median of the texels its faces use, team ones aside.
used = np.zeros((H, W), bool)
for f in bm.faces:
    for l in f.loops:
        used[texel(l[uv].uv)] = True
skin = np.median(rgb[used & ~team], axis=0)
lum = np.clip(rgb.mean(-1, keepdims=True) * 0.8 + 0.12, 0, 1)
if os.environ.get("FILL"):
    known = ~team
    for _ in range(400):
        if known.all():
            break
        acc = np.zeros_like(rgb)
        cnt = np.zeros((H, W, 1), np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                k = np.roll(np.roll(known, dy, 0), dx, 1)[..., None]
                acc += np.roll(np.roll(rgb, dy, 0), dx, 1) * k
                cnt += k
        new = ~known & (cnt[..., 0] > 0)
        rgb[new] = acc[new] / cnt[new]
        known |= new
else:
    rgb[team] = skin
# The band: each arm face's texels, their place on the arm interpolated, painted where it lies between Y0 and Y1.
band = np.zeros((H, W), bool)
XMIN = float(os.environ.get("XMIN", "-inf"))
for f in bm.faces:
    ys = [(mw @ l.vert.co).z for l in f.loops]
    if max(ys) < Y0 or min(ys) > Y1 or (mw @ f.calc_center_median()).x < XMIN:
        continue
    t = np.array([[l[uv].uv.x * W, l[uv].uv.y * H] for l in f.loops])
    x0, y0 = np.floor(t.min(0)).astype(int) - 1
    x1, y1 = np.ceil(t.max(0)).astype(int) + 1
    xs, yy = np.meshgrid(np.arange(max(0, x0), min(W, x1)), np.arange(max(0, y0), min(H, y1)))
    p = np.stack([xs + 0.5, yy + 0.5], -1)
    for k in range(1, len(t) - 1):
        A, B, C = t[0], t[k], t[k + 1]
        d = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1])
        if abs(d) < 1e-9:
            continue
        l1 = ((B[1] - C[1]) * (p[..., 0] - C[0]) + (C[0] - B[0]) * (p[..., 1] - C[1])) / d
        l2 = ((C[1] - A[1]) * (p[..., 0] - C[0]) + (A[0] - C[0]) * (p[..., 1] - C[1])) / d
        l3 = 1 - l1 - l2
        inside = (l1 > -0.05) & (l2 > -0.05) & (l3 > -0.05)
        h = l1 * ys[0] + l2 * ys[k] + l3 * ys[k + 1]
        on = inside & (h >= Y0) & (h <= Y1)
        band[yy[on], xs[on]] = True
FLAT = float(os.environ.get("FLAT", 0))
if os.environ.get("PLAIN") == "1":
    lum[:] = float(np.median(lum[band])) if band.any() else 0.8
rgb[band] = np.clip(BLUE * FLAT, 0, 1) if FLAT else np.clip((lum * BLUE)[band], 0, 1)
# The cap pieces between the band's edges: one band texel each, its middle one.
ys_, xs_ = np.nonzero(band)
if len(xs_):
    j = len(xs_) // 2
    at = Vector(((xs_[j] + 0.5) / W, (ys_[j] + 0.5) / H))
    n = 0
    for f in bm.faces:
        if cap(f) and Y0 <= (mw @ f.calc_center_median()).z <= Y1:
            for l in f.loops:
                l[uv].uv = at
            n += 1
    print("BANDRING cap faces in the band", n)
px[..., :3] = rgb
img.pixels[:] = px.ravel()
img.pack()
bm.to_mesh(arm.data)
bm.free()
print("BANDRING texels back to the skin", int(team.sum()), "; band", int(band.sum()))
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB")
