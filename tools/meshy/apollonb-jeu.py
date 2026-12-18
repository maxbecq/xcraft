"""Apollon B's bow and sun disc taken from the Apollon in game (the user, 15/12, on v1: « Il faut enlever l'arc,
reprendre celui du modèle existant. De même pour le disque solaire »): the meshes "arc" (in his right hand) and
"bouclier" (the sun shield on his back) of public/models/apollon-meshy.glb, each where it sits on him at rest (its
bone's rest pose from the skin's inverse bind matrices, through the glTF nodes, Blender's z up), scaled from his
1.9 to Apollon B's 3.5, its origin at its middle. Their materials keep their names: models.ts dresses "arc" in leather
(leatherBow) and "bouclier" in bronze with its lit meander (sweepGlint).
Writes <out_dir>/arc-jeu.glb, disque-jeu.glb and their .blend.
Usage: Blender -b --factory-startup -P apollonb-jeu.py -- apollon-meshy.glb out_dir"""
import sys, os, json, struct, bpy, numpy as np
from mathutils import Matrix, Quaternion, Vector

src, out = sys.argv[sys.argv.index("--") + 1:][:2]
SCALE = 3.5 / 1.9
raw = open(src, "rb").read()
J = json.loads(raw[20:20 + struct.unpack("<I", raw[12:16])[0]])
nodes = J["nodes"]
parent = {c: i for i, nd in enumerate(nodes) for c in nd.get("children", [])}


def local(nd):
    if "matrix" in nd: return np.array(nd["matrix"]).reshape(4, 4).T
    t, r, s = nd.get("translation", [0, 0, 0]), nd.get("rotation", [0, 0, 0, 1]), nd.get("scale", [1, 1, 1])
    M = np.eye(4); M[:3, :3] = np.array(Quaternion((r[3], r[0], r[1], r[2])).to_matrix()) @ np.diag(s); M[:3, 3] = t
    return M


def world(i):
    M = local(nodes[i])
    while i in parent: i = parent[i]; M = local(nodes[i]) @ M
    return M


YUP = np.array([[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1]])  # glTF y up to Blender z up
index = {nd.get("name"): i for i, nd in enumerate(nodes)}
for name, file in (("arc", "arc-jeu"), ("bouclier", "disque-jeu")):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    o = bpy.data.objects[name]
    W = YUP @ world(index[name]) @ np.linalg.inv(YUP)  # (the importer's mesh data is in the node's own space, Blender axes)
    o.parent = None
    for m in list(o.modifiers): o.modifiers.remove(m)
    for g in list(o.vertex_groups): o.vertex_groups.remove(g)
    o.matrix_world = Matrix.Scale(SCALE, 4) @ Matrix(W.tolist())
    for x in list(bpy.data.objects):
        if x is not o: bpy.data.objects.remove(x, do_unlink=True)
    bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    P = np.array([v.co[:] for v in o.data.vertices]); mid = (P.min(0) + P.max(0)) / 2
    o.data.transform(Matrix.Translation(Vector((-mid).tolist()))); o.name = file
    print(name, "size", np.round(np.ptp(P, 0), 3).tolist(), "was at", np.round(mid, 3).tolist(), flush=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, file + ".blend"))
    bpy.ops.export_scene.gltf(filepath=os.path.join(out, file + ".glb"), export_format="GLB", use_selection=True,
                              export_skins=False, export_animations=False)
