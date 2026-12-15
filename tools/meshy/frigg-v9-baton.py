"""Frigg v9 (planche 2D v9 validée le 15/12) : le bâton que Meshy 7.1 a fondu dans le corps, séparé puis replacé sur la
prise du poing commun (godfist.py), sans le refaire : sa forme et sa peinture sont celles du tirage.
- separer : les sommets à moins de r(z) de l'axe du bâton (vertical, relevé en tranches sur corps.glb) passent dans un
  objet « baton » ; à hauteur de la main, seulement le manche (rayon serré), la main reste au corps pour godfist ;
- placer : le bâton glissé pour que son axe passe par la prise (`grip` du json de godfist), le long de son `axis`.
Usage : Blender -b --factory-startup -P frigg-v9-baton.py -- separer corps.glb corps-nu.glb baton.glb
        Blender -b --factory-startup -P frigg-v9-baton.py -- placer poing.glb poing.json baton.glb sortie.glb"""
import os, sys, json, math, bpy, bmesh, numpy as np
from mathutils import Vector

A = sys.argv[sys.argv.index("--") + 1:]
# shortcut: axe et rayons relevés à la main sur le tirage du 15/12 (TOP 4) ; à relever de nouveau pour un autre tirage
X0, Y0 = -0.668, -0.580
MAIN = (2.25, 2.65)  # la main droite autour du manche


def rayon(z):
    if 3.12 < z < 3.78: return 0.19  # le cristal
    if z >= 3.78: return 0.09  # la pointe
    if MAIN[0] < z < MAIN[1]: return 0.06  # le manche dans la main
    if z < 0.5: return 0.1  # le pied du bâton
    return 0.065


def load(p):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=p)
    o = next(o for o in bpy.data.objects if o not in before and o.type == "MESH")
    o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    o.parent = None
    return o


def export(objs, dst):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=dst, use_selection=True, export_format="GLB", export_attributes=True)


bpy.ops.wm.read_factory_settings(use_empty=True)
if A[0] == "separer":
    src, nu, bat = A[1:4]
    o = load(src); o.name = "corps"
    for x in list(bpy.context.scene.objects):
        if x is not o: bpy.data.objects.remove(x, do_unlink=True)
    me = o.data
    V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3)
    d = np.hypot(V[:, 0] - X0, V[:, 1] - Y0)
    sel = d < np.array([rayon(z) for z in V[:, 2]])
    # les bagues et éclats du bâton restés à part (le tirage est en pièces) : petites îles près de l'axe, hors de la main
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
    lab = -np.ones(len(V), int); n = 0
    for v in bm.verts:
        if lab[v.index] >= 0: continue
        st = [v]; lab[v.index] = n
        while st:
            x = st.pop()
            for e in x.link_edges:
                y = e.other_vert(x)
                if lab[y.index] < 0: lab[y.index] = n; st.append(y)
        n += 1
    bm.free()
    for i in range(n):
        m = lab == i
        if m.sum() > 400 or sel[m].all(): continue
        c = V[m].mean(0)
        if np.hypot(c[0] - X0, c[1] - Y0) < 0.22 and not (MAIN[0] - 0.05 < c[2] < MAIN[1] + 0.05): sel |= m
    print("bâton", int(sel.sum()), "sommets sur", len(V), "hauteur", round(float(V[sel, 2].min()), 3), round(float(V[sel, 2].max()), 3), flush=True)
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="DESELECT"); bpy.ops.object.mode_set(mode="OBJECT")
    me.vertices.foreach_set("select", sel); me.update()
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.separate(type="SELECTED"); bpy.ops.object.mode_set(mode="OBJECT")
    b = next(x for x in bpy.context.scene.objects if x is not o); b.name = "baton"
    for nm in ("_arm", "_fore", "_robe"):
        if nm in b.data.attributes: b.data.attributes.remove(b.data.attributes[nm])
    export([o], nu); export([b], bat)
else:
    poing, js, bat, dst = A[1:5]
    pr = json.load(open(js)); g = np.array(pr["grip"])
    load(poing)
    b = load(bat); b.name = "baton"
    # le fût de Meshy est fait de longues faces, déchiquetées dans la main : il est remplacé par un fût droit, peint
    # de la couleur médiane de l'ancien (sa peinture prise dans la texture) ; pied et cristal gardés
    FUT = (0.45, 3.10)
    me = b.data; img = None
    mat = me.materials[0]
    img = next(nd for nd in mat.node_tree.nodes if nd.type == "BSDF_PRINCIPLED").inputs["Base Color"].links[0].from_node.image
    IW, IH = img.size; PX = np.array(img.pixels[:], np.float32).reshape(IH, IW, 4)
    uv = me.uv_layers.active.data; cols = []
    for p in me.polygons:
        c = p.center
        if FUT[0] + 0.2 < c.z < FUT[1] - 0.2 and not MAIN[0] - 0.1 < c.z < MAIN[1] + 0.1:
            u, v = np.mean([uv[i].uv[:] for i in p.loop_indices], 0)
            cols.append(PX[int(np.clip(v, 0, 0.999) * IH), int(np.clip(u, 0, 0.999) * IW), :3])
    col = np.median(cols, 0)
    col = np.where(col <= 0.04045, col / 12.92, ((col + 0.055) / 1.055) ** 2.4)  # texture en sRGB, matériau en linéaire
    bpy.ops.object.mode_set(mode="EDIT"); bm = bmesh.from_edit_mesh(me)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if FUT[0] < v.co.z < FUT[1]], context="VERTS")
    bmesh.update_edit_mesh(me); bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=float(os.environ.get("FUT_R", 0.041)),  # le trou du poing (Gungnir : 0.095 main × 0.432)
                                        depth=FUT[1] - FUT[0] + 0.1,
                                        location=(X0, Y0, (FUT[0] + FUT[1]) / 2))
    fut = bpy.context.active_object; fut.name = "fut"
    fm = bpy.data.materials.new("fut"); pb = fm.node_tree.nodes["Principled BSDF"]
    pb.inputs["Base Color"].default_value = (*col, 1); pb.inputs["Metallic"].default_value = 0.0; pb.inputs["Roughness"].default_value = 1.0
    fut.data.materials.append(fm)
    for p in fut.data.polygons: p.use_smooth = True
    bpy.ops.object.select_all(action="DESELECT"); fut.select_set(True); b.select_set(True)
    bpy.context.view_layer.objects.active = b; bpy.ops.object.join()
    print("fût : couleur", np.round(col, 3).tolist(), "sur", len(cols), "faces", flush=True)
    # l'axe du tirage (vertical) ramené sur la prise et couché sur l'axe du poing (v12 : la main pliée au poignet incline le bâton)
    ax = np.array(pr.get("axis", [0, 0, 1.0])); ax /= np.linalg.norm(ax)
    R = np.array(Vector((0, 0, 1)).rotation_difference(Vector(ax)).to_matrix())
    P = np.empty(len(b.data.vertices) * 3); b.data.vertices.foreach_get("co", P)
    P = (P.reshape(-1, 3) - [X0, Y0, g[2]]) @ R.T + g
    b.data.vertices.foreach_set("co", P.ravel()); b.data.update()
    print("bâton sur la prise", np.round(g, 3).tolist(), "axe du poing", np.round(ax, 3).tolist(), flush=True)
    export([x for x in bpy.context.scene.objects if x.type == "MESH"], dst)
