"""The caps armsplit.py closed openings with, textured (the user, 04/12, the Immortel's raised arms: "Problème de
texture"). armsplit.py paints each cap with a single texel: flat plain patches on the thighs, the shoulders and the
arms' inner sides, where Meshy had fused the arms to the body. Here every connected patch of caps (faces whose
corners share one UV) gets a planar projection onto a square of the model's own texture: the largest square inside
its UV islands, so the caps show the same bandages as the rest, at the model's own texel density (scaled down only
for a patch larger than the square). Caps in the team colour (bandring.py's band pieces) are left as they are.
Run after armsplit.py and bandring.py, before compress.sh.
Usage: Blender -b --factory-startup -P tools/meshy/captex.py -- in.glb out.glb
"""
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

a = sys.argv[sys.argv.index("--") + 1:]
src, dst = a[0], a[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
objs = [o for o in bpy.context.scene.objects if o.type == "MESH" and o.data.materials]
img = next(n.image for n in objs[0].data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE")
W, H = img.size
rgb = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)[..., :3]
team = (rgb[..., 2] - np.maximum(rgb[..., 0] * 1.5, rgb[..., 1])) > 0.03


def cap(f, uv):
    u = f.loops[0][uv].uv
    return all((l[uv].uv - u).length < 1e-6 for l in f.loops[1:])


def texel(u):
    return min(H - 1, max(0, int(u.y * H))), min(W - 1, max(0, int(u.x * W)))


# The texture's used area (its UV islands, caps aside) and the model's texel density.
used = np.zeros((H, W), bool)
dens = []
bms = {}
for o in objs:
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bms[o] = bm
    uv = bm.loops.layers.uv.active
    for f in bm.faces:
        if cap(f, uv):
            continue
        t = np.array([[l[uv].uv.x * W, l[uv].uv.y * H] for l in f.loops])
        a3 = f.calc_area()
        a2 = 0.0
        for k in range(1, len(t) - 1):
            a2 += abs(np.cross(t[k] - t[0], t[k + 1] - t[0])) / 2
        if a3 > 1e-9 and a2 > 0:
            dens.append((a2 / a3) ** 0.5)
        x0, y0 = np.floor(t.min(0)).astype(int)
        x1, y1 = np.ceil(t.max(0)).astype(int) + 1
        xs, ys = np.meshgrid(np.arange(max(0, x0), min(W, x1)), np.arange(max(0, y0), min(H, y1)))
        p = np.stack([xs + 0.5, ys + 0.5], -1)
        for k in range(1, len(t) - 1):
            A, B, C = t[0], t[k], t[k + 1]
            d = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1])
            if abs(d) < 1e-9:
                continue
            l1 = ((B[1] - C[1]) * (p[..., 0] - C[0]) + (C[0] - B[0]) * (p[..., 1] - C[1])) / d
            l2 = ((C[1] - A[1]) * (p[..., 0] - C[0]) + (A[0] - C[0]) * (p[..., 1] - C[1])) / d
            on = (l1 >= 0) & (l2 >= 0) & (1 - l1 - l2 >= 0)
            used[ys[on], xs[on]] = True
D = float(np.median(dens))  # texels per unit of length (object frame)
# The square: among the points deep inside the used area (team texels aside), the one whose square's mean colour is
# nearest the model's usual colour (the deepest one alone was a light patch, lighter caps on the Immortel, 04/12).
m = used & ~team
k = 0
levels = [m]
while True:
    e = m.copy()
    e[1:] &= m[:-1]
    e[:-1] &= m[1:]
    e[:, 1:] &= m[:, :-1]
    e[:, :-1] &= m[:, 1:]
    if not e.any():
        break
    m, k = e, k + 1
    levels.append(m)
half = max(1, int(k * 0.6))
pts = np.argwhere(levels[half])
pts = pts[:: max(1, len(pts) // 400)]
usual = np.median(rgb[used & ~team], axis=0)
cy, cx = [int(v) for v in min(pts, key=lambda q: float(((rgb[q[0] - half:q[0] + half, q[1] - half:q[1] + half].reshape(-1, 3).mean(0) - usual) ** 2).sum()))]
print("CAPTEX square", cx, cy, "half", half, "density", round(D, 1))
for o, bm in bms.items():
    uv = bm.loops.layers.uv.active
    caps = {f for f in bm.faces if cap(f, uv) and not team[texel(f.loops[0][uv].uv)]}
    seen, n = set(), 0
    for f0 in caps:
        if f0 in seen:
            continue
        part, stack = [], [f0]
        seen.add(f0)
        while stack:
            f = stack.pop()
            part.append(f)
            for e in f.edges:
                for g in e.link_faces:
                    if g in caps and g not in seen:
                        seen.add(g)
                        stack.append(g)
        nor = sum((f.normal * f.calc_area() for f in part), Vector())
        nor = nor.normalized() if nor.length > 1e-9 else Vector((0, 0, 1))
        bu = nor.orthogonal().normalized()
        bv = nor.cross(bu)
        vs = {v for f in part for v in f.verts}
        pu = {v: v.co.dot(bu) for v in vs}
        pv = {v: v.co.dot(bv) for v in vs}
        mu = (max(pu.values()) + min(pu.values())) / 2
        mv = (max(pv.values()) + min(pv.values())) / 2
        ext = max(max(pu.values()) - min(pu.values()), max(pv.values()) - min(pv.values()), 1e-6)
        s = min(D, 2 * half / ext)
        for f in part:
            for l in f.loops:
                l[uv].uv = Vector(((cx + 0.5 + (pu[l.vert] - mu) * s) / W, (cy + 0.5 + (pv[l.vert] - mv) * s) / H))
        n += 1
    bm.to_mesh(o.data)
    bm.free()
    print("CAPTEX", o.name, len(caps), "cap faces in", n, "patches")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB")
