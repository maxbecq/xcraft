"""Frigg v10 B, « en greffant la main d'Athéna » (l'utilisateur, 15/12) : après godfist à la mesure d'Athéna v14 (son poing
--hand=0.26 pour 3,47 de haut, soit 0.30 pour Frigg), son poignet de peau (athena-assemble.py --poignet, 6b6fd2f9) :
un cône sans bouts, de A0 dans le brassard jusqu'à A1 dans la base du poing, rayon RW effilé de FW, peint d'un texel de
la peau du poing (son UV, son matériau). Mesures d'Athéna mises à l'échelle de Frigg (×4/3.47).
Usage : Blender -b --factory-startup -P frigg-v10-poignet.py -- poing.glb sortie.glb ex,ey,ez wx,wy,wz [--r=0.053] [--a0=-0.035] [--a1=0.11] [--f=0.85]"""
import sys, bpy, bmesh, numpy as np
from mathutils import Vector, Matrix

A = sys.argv[sys.argv.index("--") + 1:]
src, dst = A[:2]
E, W = (np.array([float(x) for x in a.split(",")]) for a in A[2:4])
opt = dict(a[2:].split("=", 1) for a in A[4:] if a.startswith("--"))
RW, A0, A1, FW = (float(opt.get(k, d)) for k, d in (("r", 0.053), ("a0", -0.035), ("a1", 0.11), ("f", 0.85)))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = max((o for o in bpy.data.objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))
me = body.data; inv = body.matrix_world.inverted()
F = (W - E) / np.linalg.norm(W - E)
Wv = np.array([body.matrix_world @ v.co for v in me.vertices]); r = Wv - W; al = r @ F
rad = np.linalg.norm(r - np.outer(al, F), axis=1)
fm = {i for i, m in enumerate(me.materials) if m.name.startswith("poing")}
uvl = me.uv_layers.active.data; vuv, vmat = {}, {}
for p in me.polygons:
    for li in p.loop_indices:
        vi = me.loops[li].vertex_index; vuv.setdefault(vi, uvl[li].uv[:]); vmat.setdefault(vi, p.material_index)
# la base du poing : sa peau (seuls les sommets du matériau « poing »)
cand = np.flatnonzero((al > 0.05) & (al < 0.11) & (rad < 0.09))
cand = np.array([j for j in cand if int(j) in vuv and vmat[int(j)] in fm])
im = next(n.image for n in me.materials[vmat[int(cand[0])]].node_tree.nodes if n.type == "TEX_IMAGE" and n.image)
px = np.array(im.pixels[:]).reshape(im.size[1], im.size[0], -1)
col = np.array([px[min(int(vuv[int(j)][1] * im.size[1]), im.size[1] - 1), min(int(vuv[int(j)][0] * im.size[0]), im.size[0] - 1), :3] for j in cand])
sk = (col[:, 0] > col[:, 1]) & (col[:, 1] > col[:, 2]) & (col[:, 0] > 0.45) & (col[:, 0] - col[:, 2] > 0.2)
J0 = int(cand[sk][np.argsort(col[sk].mean(1))[int(sk.sum() * 0.75)]])
bm = bmesh.new(); bm.from_mesh(me); uv = bm.loops.layers.uv.active
res = bmesh.ops.create_cone(bm, cap_ends=False, segments=16, radius1=RW, radius2=RW * FW, depth=A1 - A0)
rot = Vector(F).to_track_quat("Z", "Y").to_matrix().to_4x4()
bmesh.ops.transform(bm, matrix=inv @ Matrix.Translation(Vector(W + F * (A0 + A1) / 2)) @ rot, verts=res["verts"])
for f in {f for v in res["verts"] for f in v.link_faces}:
    f.smooth = True; f.material_index = vmat[J0]
    for l in f.loops: l[uv].uv = vuv[J0]
bm.to_mesh(me); bm.free(); me.update()
print("poignet de peau", A0, A1, RW, FW, "texel de", int(sk.sum()), "sommets de peau", np.round(col[sk].mean(0), 3).tolist(), flush=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_attributes=True)
