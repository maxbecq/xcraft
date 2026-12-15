"""Frigg v13 : le poing de v12 (pli de 8° au poignet) descendu tout droit de D mètres (l'utilisateur 16/12 sur v12, vue de
côté : « translater légèrement la main vers le bas pour diminuer la différence de niveau ici », entre manchette et main).
Après godfist et avant le poignet de peau : seules les faces du matériau « poing » bougent (abaisser --wrist dans godfist
enlevait aussi l'or de la manchette) ; la prise du json descend d'autant, le bâton suit.
Usage : Blender -b --factory-startup -P frigg-v13-descente.py -- poing.glb poing.json sortie.glb sortie.json [--d=0.02]"""
import sys, json, bpy, numpy as np

A = sys.argv[sys.argv.index("--") + 1:]
src, js, dst, jdst = A[:4]
opt = dict(a[2:].split("=", 1) for a in A[4:] if a.startswith("--"))
D = float(opt.get("d", 0.02))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = next(x for x in bpy.data.objects if x.type == "MESH" and any(m and m.name.startswith("poing") for m in x.data.materials))
me = o.data
fm = {i for i, m in enumerate(me.materials) if m and m.name.startswith("poing")}
idx = sorted({v for p in me.polygons if p.material_index in fm for v in p.vertices})
M = np.array(o.matrix_world)
dl = np.linalg.inv(M[:3, :3]) @ np.array([0, 0, -D])  # (la descente dans le repère de l'objet)
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3)
V[idx] += dl
me.vertices.foreach_set("co", V.ravel()); me.update()
pr = json.load(open(js)); pr["grip"][2] -= D; pr["descente"] = D
json.dump(pr, open(jdst, "w"), indent=1)
print("poing descendu de", D, "m :", len(idx), "sommets ; prise", np.round(pr["grip"], 3).tolist(), flush=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_attributes=True)
