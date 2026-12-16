"""Hadès v16 with his cape brought up to the hood, a mock-up for the user to choose (16/12: « Sur la cape, il faudra
que tu me sortes un visuel pour que je tranche »). On a copy: the cape's top (above --z0) raised, highest at the middle
(--leve), drawn in toward the hood (--serre) and kept just behind the body. Rendering only, the game's model untouched.
Usage: Blender -b --factory-startup -P hadescape-capuche.py -- in.glb out.glb [--z0=2.1 --leve=0.3 --serre=0.45]  (the board of 16/12: --serre=0.5)"""
import bpy, sys, numpy as np
a = sys.argv[sys.argv.index("--") + 1:]
src, dst = a[:2]
opt = dict(x[2:].split("=", 1) for x in a[2:] if x.startswith("--"))
Z0, LEVE, SERRE = float(opt.get("z0", 2.1)), float(opt.get("leve", 0.3)), float(opt.get("serre", 0.45))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
me = bpy.data.objects["corps"].data
P = np.array([v.co for v in me.vertices])
cape = np.array([d.value for d in me.attributes["_CAPE"].data]) > 0.5
B = P[~cape]
top = P[cape][:, 2].max()
# the body's back (largest y) by height and side, to keep the raised cloth off it
zs, xs = np.arange(1.9, 3.2, 0.04), np.arange(-0.7, 0.71, 0.05)
back = np.full((len(zs), len(xs)), -1.0)
iz, ix = np.digitize(B[:, 2], zs) - 1, np.digitize(B[:, 0], xs) - 1
ok = (iz >= 0) & (iz < len(zs)) & (ix >= 0) & (ix < len(xs))
np.maximum.at(back, (iz[ok], ix[ok]), B[ok, 1])
for i in range(len(zs)):  # fill gaps and widen by one cell each side
    r = back[i].copy()
    back[i] = np.maximum(r, np.maximum(np.roll(r, 1), np.roll(r, -1)))
Q = P.copy()
for k in np.where(cape & (P[:, 2] > Z0))[0]:
    x, y, z = P[k]
    t = (z - Z0) / (top - Z0)
    mid = max(0.0, 1 - (x / 0.6) ** 2)
    nz = z + LEVE * t ** 1.5 * (0.35 + 0.65 * mid)
    nx = x * (1 - SERRE * t ** 4)
    i = min(len(zs) - 1, max(0, int((nz - zs[0]) / 0.04)))
    j = min(len(xs) - 1, max(0, int(round((nx - xs[0]) / 0.05))))
    ny = max(y, back[i, j] + 0.03) if t > 0.2 else y
    Q[k] = nx, ny, nz
for v, q in zip(me.vertices, Q):
    v.co = q
me.update()
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_attributes=True)
print("cape top", top, "->", Q[cape][:, 2].max())
