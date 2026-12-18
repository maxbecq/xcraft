"""Frigg v7 : la main droite de Meshy remplacée par une main de femme libre de droits, avant la pose (frigg-pose.py la
referme ensuite sur le bâton). L'utilisateur 15/12 : « chercher des modèles gratuits [...] une main de femme ».
Source : Blender Studio, Human Base Meshes v1.4.1 (CC0), « Body Female - Realistic », main droite au niveau 1 de son
multirésolution (main-femme-n1.glb, extraite par la session ; download.blender.org/demo/asset-bundles/human-base-meshes/).
La main est posée sur le repère de la main de Meshy : son poignet à la coupe (sous la manchette dorée), son axe et sa
paume sur ceux de Meshy (ACP), sa longueur à celle de Meshy ; peinte d'un texel de peau de la main d'origine ; marquée
bras et avant-bras pour godrig.ts.
Usage : Blender -b --factory-startup -P frigg-main.py -- corps.glb main-femme-n1.glb corps-main.glb
        [--epaule=..] [--coude=..] [--poignet-pos=..] (défauts : corps v4, comme frigg-pose.py) [--longueur=1.0] [--effile=0.0]
  v8 : --coupe=-0.075 --enfonce=0.05 --longueur=1.1 --effile=0.25"""
import sys, bpy, bmesh, numpy as np
from mathutils import Vector

ARGS = sys.argv[sys.argv.index("--") + 1:]
src, handf, dst = ARGS[:3]
opt = lambda k, d: next((a.split("=", 1)[1] for a in ARGS if a.startswith(f"--{k}=")), d)
vec = lambda k, d: np.array([float(t) for t in opt(k, d).split(",")])
SH, EL, WR = vec("epaule", "-0.46,0.01,3.22"), vec("coude", "-0.55,-0.02,2.50"), vec("poignet-pos", "-0.62,-0.10,2.12")
CUT = float(opt("coupe", "0.0"))  # la coupe, au-delà du poignet le long de l'avant-bras
SINK = float(opt("enfonce", "0.03"))  # le poignet de la main libre remonté d'autant dans la manchette (cache la couture)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = bpy.data.objects["corps"]; me = body.data
V = np.array([v.co[:] for v in me.vertices])
f = (WR - EL) / np.linalg.norm(WR - EL)


def seg_dist(P, a, b):
    d = b - a; t = np.clip(((P - a) @ d) / (d @ d), 0, 1)
    return np.linalg.norm(P - (a + t[:, None] * d), axis=1)


near = (seg_dist(V, EL, WR + f * 0.5) < 0.16) & (V[:, 0] < WR[0] + 0.12)
fh = near & (((V - WR) @ f) > CUT)


def frame(P, palm_dir):
    """Axe (poignet -> bout du majeur), normale de paume (côté palm_dir), longueur, depuis l'origine donnée."""
    c = P.mean(0)
    ev = np.linalg.svd(P - c, full_matrices=False)[2]
    ax = ev[0] if ev[0] @ (P[np.argmax(np.linalg.norm(P, axis=1))]) > 0 else -ev[0]
    nn = ev[2] - (ev[2] @ ax) * ax; nn /= np.linalg.norm(nn)
    if nn @ palm_dir < 0: nn = -nn
    return ax, nn, float((P @ ax).max())


cut0 = WR + f * CUT
ax_f, n_f, L_f = frame(V[fh] - cut0, np.array([1.0, 0, 0]))
print("main de Meshy", int(fh.sum()), "sommets ; axe", np.round(ax_f, 2).tolist(), "paume", np.round(n_f, 2).tolist(), "longueur", round(L_f, 3), flush=True)

# la couleur : un texel de peau de la main d'origine
uvl_ = me.uv_layers.active.data
lu = np.empty(len(uvl_) * 2); uvl_.foreach_get("uv", lu); lu = lu.reshape(-1, 2)
lv = np.empty(len(me.loops), np.int64); me.loops.foreach_get("vertex_index", lv)
img = me.materials[0].node_tree.nodes["Principled BSDF"].inputs["Base Color"].links[0].from_node.image
IW, IH = img.size; PXI = np.array(img.pixels[:], np.float32).reshape(IH, IW, 4)
cl = PXI[(lu[:, 1] * (IH - 1)).astype(int).clip(0, IH - 1), (lu[:, 0] * (IW - 1)).astype(int).clip(0, IW - 1), :3]
okl = fh[lv] & (cl[:, 0] > 0.6) & (cl[:, 1] > 0.4) & (cl[:, 2] > 0.3)
skin_uv = lu[okl][np.argmin(np.abs(cl[okl].sum(1) - np.percentile(cl[okl].sum(1), 70)))]
print("peau", np.round(cl[okl].mean(0), 2).tolist(), flush=True)

# la main libre : son poignet est le bord ouvert de la coupe
bpy.ops.import_scene.gltf(filepath=handf)
ho = next(o for o in bpy.context.scene.objects if o.type == "MESH" and o is not body)
hb = bmesh.new(); hb.from_mesh(ho.data); hb.transform(ho.matrix_world)
bmesh.ops.remove_doubles(hb, verts=hb.verts, dist=1e-5)  # (le glTF coupe les sommets aux arêtes vives)
HV = np.array([v.co[:] for v in hb.verts])
ring = np.array([v.co[:] for v in hb.verts if v.is_boundary])
c_l = ring.mean(0)
ax_l, n_l, L_l = frame(HV - c_l, np.array([1.0, 0, 0]))  # à gauche du corps de Blender Studio, paume vers la cuisse : +x
s = float(opt("longueur", "1.0")) * L_f / L_l
# le bord du poignet effilé (l'utilisateur 15/12 : « travailler la jonction entre la main et le corps ») : la coupe
# ouverte rentrée dans la manchette, resserrée vers l'axe en fondu sur EFT de la longueur, pour qu'aucune lèvre de peau
# ne dépasse
EFF, EFT = float(opt("effile", "0.0")), float(opt("effile-long", "0.22"))
tl = (HV - c_l) @ ax_l
w_e = np.clip(1 - tl / (EFT * L_l), 0, 1) ** 2 * EFF
rad_l = (HV - c_l) - np.outer(tl, ax_l)
HV = HV - w_e[:, None] * rad_l
B_l = np.stack([ax_l, n_l, np.cross(ax_l, n_l)]); B_f = np.stack([ax_f, n_f, np.cross(ax_f, n_f)])
Rm = B_f.T @ B_l  # repère libre -> repère Meshy
newV = (HV - c_l) @ Rm.T * s + cut0 - f * SINK
print("main libre", len(hb.faces), "faces ; longueur", round(L_l, 3), "-> échelle", round(s, 3), flush=True)

bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
bmesh.ops.delete(bm, geom=[bm.verts[i] for i in np.flatnonzero(fh)], context="VERTS")
uvlay = bm.loops.layers.uv.active
nv0 = len(bm.verts)
vs = [bm.verts.new(Vector(p.tolist())) for p in newV]
hb.verts.index_update()
for fc in hb.faces:
    try:
        nf = bm.faces.new([vs[v.index] for v in fc.verts])
    except ValueError:
        continue
    nf.smooth = True
    for lp in nf.loops: lp[uvlay].uv = skin_uv
bm.to_mesh(me); bm.free(); hb.free(); me.update()
bpy.data.objects.remove(ho, do_unlink=True)
nv = len(me.vertices)
for nm in ("_ARM", "_FORE", "_ROBE"):
    if nm not in me.attributes: continue
    a_ = np.zeros(nv, np.float32); me.attributes[nm].data.foreach_get("value", a_)
    a_[nv0:] = 0.0 if nm == "_ROBE" else 1.0
    me.attributes[nm].data.foreach_set("value", a_)
print("main posée :", nv - nv0, "sommets", flush=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=95,
                          export_apply=True, export_attributes=True)
print("->", dst)
