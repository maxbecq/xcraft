"""Athena's spear and shield (athena-armes.py) joined back to her body (athena-prep.py, then athena-cape.py), as on
board B3: the spear upright in her right fist (-x), its butt on the ground, its tip as high as her crest (0.98 of her
height on the board); the shield on her left forearm (+x), 0.8 across (0.23 of her height), its face turned forward
and out. Each stays a node of its own (`lance`, `bouclier`) on its own image, for godrig.ts to hang on an arm.
Prints the fist and the forearm in the game's frame (x, z, -y) for RIGS.athena.
Usage: Blender -b --factory-startup -P athena-assemble.py -- body.glb athena-lance.glb athena-bouclier.glb out.glb"""
import sys, math, bpy, numpy as np
from mathutils import Vector, Matrix

body_f, lance_f, bouc_f, dst = sys.argv[sys.argv.index("--") + 1:][:4]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=body_f)
body = bpy.data.objects["corps"]
V = np.array([body.matrix_world @ v.co for v in body.data.vertices])
TOP = max((o.matrix_world @ v.co).z for o in bpy.data.objects if o.type == "MESH" for v in o.data.vertices)  # (the crest's top)
if "_CAPE" in body.data.attributes:  # the cape's sides flare out by the hands: off
    cape = np.zeros(len(V), np.float32); body.data.attributes["_CAPE"].data.foreach_get("value", cape)
    V = V[cape < 0.5]


def hand(side):  # the hand's middle: its lowest 0.14, out beyond the gown, at the arm's end
    h = V[(V[:, 0] * side > 0.5) & (V[:, 2] > 1.3) & (V[:, 2] < 2.4)]
    low = h[h[:, 2] < h[:, 2].min() + 0.14]
    return low.mean(0), h


def place(path, name, M):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    ob = next(o for o in new if o.type == "MESH")
    for o in new:
        if o is not ob: bpy.data.objects.remove(o, do_unlink=True)
    ob.parent = None
    ob.matrix_world = M
    bpy.ops.object.select_all(action="DESELECT"); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    ob.name = ob.data.name = name
    return ob


# the spear: 1 long along +z from its butt; upright through the right fist, its butt on the ground
fist, _ = hand(-1)
L = 0.98 * TOP
lance = place(lance_f, "lance", Matrix.Translation((fist[0], fist[1], 0)) @ Matrix.Scale(L, 4))
# (v9b, fiche §1: her thumb stood up beside the shaft, apart; bent round its front, across from her fingers, in pinch)
lv = np.array([lance.matrix_world @ v.co for v in lance.data.vertices])
ring_ = lv[np.abs(lv[:, 2] - fist[2] - 0.08) < 0.04]
RS = float(np.median(np.hypot(ring_[:, 0] - fist[0], ring_[:, 1] - fist[1]))) if len(ring_) else 0.03
THUMB = float(next((a.split("=")[1] for a in sys.argv if a.startswith("--pouce=")), "60"))
if THUMB:
    me = body.data; inv = body.matrix_world.inverted()
    W_ = np.array([body.matrix_world @ v.co for v in me.vertices])
    dx, dz, dy = W_[:, 0] - fist[0], W_[:, 2], W_[:, 1] - fist[1]
    z0 = fist[2] + 0.03
    th = (dx > RS * 0.3) & (dx < RS + 0.04) & (dz > z0) & (dz < z0 + 0.1) & (dy > -0.07) & (dy < 0.05)
    w = np.clip((dz - z0) / 0.05, 0, 1) ** 1.5
    a = np.radians(THUMB) * w
    px_, pz_ = fist[0] + RS + 0.012, z0
    rx, rz = W_[:, 0] - px_, W_[:, 2] - pz_
    nx = px_ + rx * np.cos(a) - rz * np.sin(a); nz = pz_ + rx * np.sin(a) + rz * np.cos(a)
    ny = W_[:, 1] - 0.05 * np.sqrt(w)  # (in front of the shaft)
    for i in np.nonzero(th)[0]:
        me.vertices[int(i)].co = inv @ Vector((nx[i], ny[i], nz[i]))
    me.update()
    # (bent, its tip folded in creases: smoothed, the copies of a point along the seams moving as one)
    lo = np.array([v.co[:] for v in me.vertices])
    _, grp = np.unique(np.round(lo / 5e-4), axis=0, return_inverse=True); grp = grp.ravel(); G = grp.max() + 1
    gm = np.zeros(G, bool); gm[grp[th & (w > 0.5)]] = True
    ed = np.array([e.vertices[:] for e in me.edges]); ge = grp[ed]; ge = ge[ge[:, 0] != ge[:, 1]]
    gp = np.zeros((G, 3)); np.add.at(gp, grp, lo); gp /= np.bincount(grp, minlength=G)[:, None]
    deg = np.bincount(ge.ravel(), minlength=G).astype(float)
    for _ in range(2):
        acc = np.zeros((G, 3)); np.add.at(acc, ge[:, 0], gp[ge[:, 1]]); np.add.at(acc, ge[:, 1], gp[ge[:, 0]])
        mv = gm & (deg > 0); gp[mv] = 0.5 * gp[mv] + 0.5 * acc[mv] / deg[mv, None]
    for i in np.nonzero(gm[grp])[0]: me.vertices[int(i)].co = Vector(gp[grp[i]])
    me.update()
    print("thumb bent", int(th.sum()), "shaft radius", round(RS, 3), flush=True)
# the shield: 1 across, face to -y; on the left forearm, between the elbow and the hand, in front of it
lh, arm = hand(1)
fore = arm[(arm[:, 2] > lh[2]) & (arm[:, 2] < lh[2] + 0.5)]
fc = fore.mean(0)
D = 0.8
TURN = math.radians(30)  # its face turned out to her left, as the board shows it
c = Vector((fc[0] + 0.06, fc[1] - 0.12, fc[2]))
bouc = place(bouc_f, "bouclier", Matrix.Translation(c) @ Matrix.Rotation(TURN, 4, "Z") @ Matrix.Scale(D, 4))
g = lambda p: np.round([p[0], p[2], -p[1]], 3).tolist()
print("height", round(TOP, 3), "spear", round(L, 3), "fist (game x, y, z)", g(fist), "left hand", g(lh), "forearm", g(fc), "shield centre", g(c), flush=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90,
                          export_apply=True, export_attributes=True)
