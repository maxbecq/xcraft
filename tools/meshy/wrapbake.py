"""The Immortel's wrappings from a painted strip texture (the user, 04/12: a ChatGPT texture of linen bands,
texture-bandelettes-momie-2048.png, in place of bandages.py's deepened creases). The strips are wound round each part,
not laid flat over Meshy's UV islands: every texel of the model's texture is placed back on the body (its face's corners
interpolated), and the strip texture is read there by a cylinder round that part: the torso and head round a vertical
axis, each leg below LEG_Y round its own, each arm (brasa, brasb: armsplit.py) round its shoulder-to-fist line. The
texture's x runs round the cylinder (a whole number of times, no seam), its y along the axis, at one scale T everywhere,
so a band is as wide on an arm as on the chest. Meshy's broad shading is kept on it (its hollows, a light blur divided by a wide
one), the overlaps' shadows deepened for the game's distance; the team colour and the dark eye slits stay as they were.
Usage: Blender -b --factory-startup -P tools/meshy/wrapbake.py -- in.glb strips.png out.glb [T]
"""
import math
import sys

import bpy
import numpy as np

a = sys.argv[sys.argv.index("--") + 1:]
src, strips, dst = a[:3]
T = float(a[3]) if len(a) > 3 else 0.7
LEG_Y = 0.55
SHOULDER, FIST = np.array([0.56, 1.25, 0.1]), np.array([0.42, 0.33, 0.25])  # arm 0 (+x), as armsplit.py was given
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
img = next(n.image for n in meshes[0].data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE")
W, H = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)
old = px[..., :3].copy()
st = bpy.data.images.load(strips)
SW, SH = st.size
tex = np.array(st.pixels[:], dtype=np.float32).reshape(SH, SW, 4)[..., :3]
# Stronger overlaps: the strips' contrast lifted round their mean.
tex = np.clip(tex.mean((0, 1)) + (tex - tex.mean((0, 1))) * 1.35, 0, 1)


def gl(o):
    """Each vertex in glTF frame (y up)."""
    mw = o.matrix_world
    return np.array([[(mw @ v.co).x, (mw @ v.co).z, -(mw @ v.co).y] for v in o.data.vertices])


body = max(meshes, key=lambda o: len(o.data.vertices))
bv = gl(body)
low = bv[(bv[:, 1] < LEG_Y) & (bv[:, 0] > 0)]
LEG = (low[:, 0].mean(), low[:, 2].mean())
mid = bv[(bv[:, 1] > 0.8) & (bv[:, 1] < 1.3)]
TORSO = (mid[:, 0].mean(), mid[:, 2].mean())
print("WRAPBAKE leg axis", LEG, "torso axis", TORSO)


def cylinder(p, axis_at, axis_dir, radius):
    """Strip-texture (u, v) of points p round a cylinder."""
    d = axis_dir / np.linalg.norm(axis_dir)
    e1 = np.cross(d, [0, 0, 1.0]) if abs(d[2]) < 0.9 else np.cross(d, [1.0, 0, 0])
    e1 /= np.linalg.norm(e1)
    e2 = np.cross(d, e1)
    q = p - axis_at
    along = q @ d
    ang = np.arctan2(q @ e2, q @ e1)
    n = max(1, round(2 * math.pi * radius / T))
    return (ang / (2 * math.pi)) * n, along / T


def strip_uv(o, p):
    if o.name.startswith("brasa") or o.name.startswith("brasb"):
        m = 1 if o.name.startswith("brasa") else -1
        s, f = SHOULDER * [m, 1, 1], FIST * [m, 1, 1]
        return cylinder(p, s, f - s, 0.13)
    leg = p[:, 1] < LEG_Y
    u, v = cylinder(p, np.array([TORSO[0], 0, TORSO[1]]), np.array([0, 1.0, 0]), 0.3)
    for m in (1, -1):
        sel = leg & (np.sign(p[:, 0]) == m)
        lu, lv = cylinder(p[sel], np.array([m * LEG[0], 0, LEG[1]]), np.array([0, 1.0, 0]), 0.14)
        u[sel], v[sel] = lu, lv
    return u, v


new = np.zeros_like(old)
done = np.zeros((H, W), bool)
for o in meshes:
    me = o.data
    me.calc_loop_triangles()
    uvl = me.uv_layers.active.data
    co = gl(o)
    for tri in me.loop_triangles:
        t = np.array([[uvl[li].uv.x * W, uvl[li].uv.y * H] for li in tri.loops])
        P = co[list(tri.vertices)]
        x0, y0 = np.floor(t.min(0)).astype(int) - 1
        x1, y1 = np.ceil(t.max(0)).astype(int) + 2
        xs, ys = np.meshgrid(np.arange(max(0, x0), min(W, x1)), np.arange(max(0, y0), min(H, y1)))
        A, B, C = t
        d = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1])
        if abs(d) < 1e-9:
            continue
        l1 = ((B[1] - C[1]) * (xs + 0.5 - C[0]) + (C[0] - B[0]) * (ys + 0.5 - C[1])) / d
        l2 = ((C[1] - A[1]) * (xs + 0.5 - C[0]) + (A[0] - C[0]) * (ys + 0.5 - C[1])) / d
        l3 = 1 - l1 - l2
        ins = (l1 > -0.08) & (l2 > -0.08) & (l3 > -0.08)
        if not ins.any():
            continue
        p = l1[ins, None] * P[0] + l2[ins, None] * P[1] + l3[ins, None] * P[2]
        u, v = strip_uv(o, p)
        sx = (np.floor(u * SW).astype(int)) % SW
        sy = (np.floor(v * SH).astype(int)) % SH
        new[ys[ins], xs[ins]] = tex[sy, sx]
        done[ys[ins], xs[ins]] = True


def blur(a, r):
    for axis in (0, 1):
        for _ in range(2):
            p = np.pad(a, [(r + 1, r) if k == axis else (0, 0) for k in (0, 1)], mode="edge")
            c = np.cumsum(p, axis=axis)
            a = (np.take(c, range(2 * r + 1, c.shape[axis]), axis=axis) - np.take(c, range(0, c.shape[axis] - 2 * r - 1), axis=axis)) / (2 * r + 1)
    return a


lum = old.mean(-1)
# Its broad shading only (hollows, the underside of the arms): the fine creases bandages.py drew would cross the strips.
shade = np.clip((blur(lum, 4) + 0.02) / (blur(lum, 40) + 0.02), 0.55, 1.25) ** 0.8
out = np.clip(new * shade[..., None], 0, 1)
r, g, b = old[..., 0], old[..., 1], old[..., 2]
keep = ~done | ((b - np.maximum(r * 1.5, g)) > 0.03) | (lum < 0.08)
px[..., :3] = np.where(keep[..., None], old, out)
img.pixels[:] = px.ravel()
img.pack()
print("WRAPBAKE texels", int((done & ~keep).sum()), "of", W * H)
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB")
