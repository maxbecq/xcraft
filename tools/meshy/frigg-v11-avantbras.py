"""Frigg v11 (version B, main d'Athéna) : l'avant-bras droit descendu (l'utilisateur 15/12 sur v10 B, vue de profil :
« il faut peut-être légèrement descendre la main puis faire la jonction propre avec l'avant bras »).
Sur le corps sans bâton ni main (corps-nu.glb), avant godfist : la manche et la manchette au-delà du coude tournent de
ANGLE degrés vers le bas autour d'un axe horizontal passant par le coude, en fondu sur les FONDU premiers mètres (le pli
du coude ne casse pas). Écrit à côté de la sortie (.json) le coude et le poignet tournés, pour godfist et le poignet.
Usage : Blender -b --factory-startup -P frigg-v11-avantbras.py -- corps-nu.glb sortie.glb ex,ey,ez wx,wy,wz [--angle=12]"""
import sys, json, math, bpy, numpy as np
from mathutils import Matrix, Vector

A = sys.argv[sys.argv.index("--") + 1:]
src, dst = A[:2]
E, W = (np.array([float(x) for x in a.split(",")]) for a in A[2:4])
opt = dict(a[2:].split("=", 1) for a in A[4:] if a.startswith("--"))
ANG, FONDU, RAD = float(opt.get("angle", 12)), float(opt.get("fondu", 0.08)), float(opt.get("rayon", 0.14))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = max((x for x in bpy.data.objects if x.type == "MESH"), key=lambda x: len(x.data.vertices))
M = np.array(o.matrix_world); Mi = np.linalg.inv(M); me = o.data
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
F = (W - E) / np.linalg.norm(W - E)
rel = V - E; al = rel @ F; rad = np.linalg.norm(rel - np.outer(al, F), axis=1)
# l'avant-bras : au-delà du coude, près de son axe, du côté du bras (hors buste)
sel = (al > -0.02) & (al < np.linalg.norm(W - E) + 0.2) & (rad < RAD) & (V[:, 0] < E[0] + 0.06)
ax = np.cross(F, [0, 0, 1.0]); ax /= np.linalg.norm(ax)  # tourner autour de cet axe : le bout descend
R = np.array(Matrix.Rotation(math.radians(ANG), 3, Vector(ax)))
if (R @ F)[2] > F[2]: R = R.T
t = np.clip(al[sel] / FONDU, 0, 1); w = t * t * (3 - 2 * t)
moved = (V[sel] - E) @ R.T + E
V[sel] = V[sel] + (moved - V[sel]) * w[:, None]
me.vertices.foreach_set("co", (V @ Mi[:3, :3].T + Mi[:3, 3]).ravel()); me.update()
W2 = (W - E) @ R.T + E
print("avant-bras", int(sel.sum()), "sommets tournés de", ANG, "° ; poignet", np.round(W, 3).tolist(), "->", np.round(W2, 3).tolist(), flush=True)
json.dump({"elbow": E.round(4).tolist(), "wrist": W2.round(4).tolist()}, open(dst.rsplit(".", 1)[0] + ".json", "w"))
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_attributes=True)
