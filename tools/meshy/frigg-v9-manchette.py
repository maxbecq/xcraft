"""Frigg v9 : copie de godfist_cuff.py (Osiris v8, c5a07540), le joint poignet-poing fermé par une manchette d'or ;
adaptée : le corps de Frigg n'a qu'une marque `_fore` pour les deux bras (côté pris au signe de x), sa vieille manchette
de Meshy reste dessous.
After godfist on Osiris: the wrist made over. The forearm is cut where the fist's own wrist begins (osirispose
cut=gw), the old open cuff with it; a new gold cuff, closed, covers the join: a band turned round the forearm's line,
closing in on the forearm at its elbow end and on the fist's wrist at its hand end, so nothing shows between them;
what of the forearm would come out through the band is drawn in under it
(the user 15/12 on v7: « Les poings sont OK, mais pas bien reliés aux avant bras »).
Usage: Blender -b --factory-startup -P godfist_cuff.py -- in.glb out.glb ex,ey,ez wx,wy,wz [ex,ey,ez wx,wy,wz]
  per fist: the elbow and the --wrist given to godfist (where the fist's wrist begins)."""
import os, sys, math, bpy, bmesh, numpy as np
a = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a[0])
o = next(x for x in bpy.data.objects if x.type == "MESH" and "_fore" in {a.name.lower() for a in x.data.attributes}); me = o.data
M = np.array(o.matrix_world); Mi = np.linalg.inv(M)
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
fm = {i for i, m in enumerate(me.materials) if m.name.startswith("poing")}
fist = np.zeros(len(V), bool)
for p in me.polygons:
    if p.material_index in fm: fist[list(p.vertices)] = True
at = {x.name.lower(): x for x in me.attributes}
def attr(n):
    v = np.empty(len(V), np.float32); at[n].data.foreach_get("value", v); return v > 0.5
# the gold: the old cuffs' lighter texels (sRGB as stored, to linear)
img = me.materials[0].node_tree.nodes["Principled BSDF"].inputs["Base Color"].links[0].from_node.image
IW, IH = img.size; PX = np.array(img.pixels[:], np.float32).reshape(IH, IW, 4)[..., :3].reshape(-1, 3)
g = PX[(PX[:, 0] > 0.85) & (PX[:, 1] > 0.7) & (PX[:, 2] < 0.6)]  # Frigg : l'or seul (sa peau, rose, passait le filtre d'Osiris)
# Frigg : la couleur de sa vieille manchette elle-même, lue sous les UV de ses faces (près du poignet, hors poing)
W0 = np.array([float(x) for x in a[3].split(",")]); E0 = np.array([float(x) for x in a[2].split(",")])
d0 = (W0 - E0) / np.linalg.norm(W0 - E0); uvd = me.uv_layers.active.data; cs = []
for p in me.polygons:
    if p.material_index in fm: continue
    c = np.array(p.center[:]) @ M[:3, :3].T + M[:3, 3]; al0 = (c - W0) @ d0
    if -0.09 < al0 < 0.0 and np.linalg.norm((c - W0) - al0 * d0) < 0.12:
        u, v = np.mean([uvd[i].uv[:] for i in p.loop_indices], 0)
        cs.append(PX.reshape(IH, IW, 3)[int(np.clip(v, 0, 0.999) * IH), int(np.clip(u, 0, 0.999) * IW)])
cs = np.array(cs); gold = np.median(cs[(cs[:, 0] > cs[:, 2] * 1.4)], 0)
print("or de la manchette", np.round(gold, 3).tolist(), "sur", len(cs), flush=True)
gold = np.where(gold <= 0.04045, gold / 12.92, ((gold + 0.055) / 1.055) ** 2.4)
gm = bpy.data.materials.new("or-manchette")
pb = gm.node_tree.nodes["Principled BSDF"]; pb.inputs["Base Color"].default_value = (*gold, 1)
pb.inputs["Metallic"].default_value = 0.0; pb.inputs["Roughness"].default_value = 0.55
me.materials.append(gm); mi = len(me.materials) - 1
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
for k, side in zip(range(2, len(a), 2), "RL"):
    E, W = (np.array([float(x) for x in a[k + i].split(",")]) for i in (0, 1))
    d = (W - E) / np.linalg.norm(W - E)
    rel = V - W; al = rel @ d; rad = np.linalg.norm(rel - np.outer(al, d), axis=1)
    fore = attr("_fore") & ~fist & ((V[:, 0] < 0) if side == "R" else (V[:, 0] > 0))
    # Frigg v10 : le bracelet couvre aussi la vieille manchette de Meshy (déchiquetée, trouée, vue de côté), de BACK au poing
    BK = float(os.environ.get("BACK", -0.05))
    rf = float(np.percentile(rad[fore & (al > BK) & (al < BK + 0.03)], 60))  # the forearm where the band begins
    rc = float(np.percentile(rad[fore & (al > BK) & (al < 0.0) & (rad < 0.14)], 50))  # the old cuff under it (its flare drawn in)
    rh = float(np.percentile(rad[fist & (al > 0.0) & (al < 0.03)], 60))  # the fist's wrist
    R = max(rf, rh, rc) + 0.008
    # what of the forearm (and the fist's wrist) would come out through the band, drawn in under it
    sq = (fore | fist) & (al > BK) & (al < 0.033) & (rad > R - 0.005) & (rad < 0.14)
    if sq.any():
        rel_s = rel[sq]; ax = np.outer(al[sq], d)
        V[sq] = W + ax + (rel_s - ax) * ((R - 0.005) / rad[sq])[:, None]
        bm.verts.ensure_lookup_table()  # (the first cuff's new vertices come after: old indices hold)
        for i in np.flatnonzero(sq): bm.verts[i].co = tuple(V[i] @ Mi[:3, :3].T + Mi[:3, 3])
    # the profile (along d, radius): in on the forearm, out, along the band, a lip, in on the fist's wrist
    prof = [(BK, rf * 0.94), (BK + 0.004, R - 0.004), (BK + 0.01, R), (0.018, R * 1.04), (0.024, R * 1.04),
            (0.029, R * 1.04 - 0.005), (0.032, rh * 0.94)]
    e1 = np.cross(d, [0, 0, 1.0]); e1 /= np.linalg.norm(e1); e2 = np.cross(d, e1)
    NS = 40; rings = []
    for z, r in prof:
        rings.append([bm.verts.new(tuple((W + d * z + r * (math.cos(t) * e1 + math.sin(t) * e2)) @ Mi[:3, :3].T + Mi[:3, 3]))
                      for t in np.linspace(0, 2 * math.pi, NS, endpoint=False)])
    for r0, r1 in zip(rings, rings[1:]):
        for j in range(NS):
            f = bm.faces.new((r0[j], r0[(j + 1) % NS], r1[(j + 1) % NS], r1[j]))
            f.material_index = mi; f.smooth = True
    print(side, "forearm r", round(rf, 3), "fist wrist r", round(rh, 3), "cuff R", round(R, 3), "drawn in", int(sq.sum()), flush=True)
bm.normal_update()
bm.to_mesh(me); bm.free()
bpy.ops.export_scene.gltf(filepath=a[1], export_format="GLB", export_image_format="AUTO", export_apply=True, export_attributes=True)
