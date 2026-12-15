"""Frigg A3 : les accessoires refaits à part (frigg-accessoires.py) réassociés au corps (frigg-corps.py puis
thornouveau-cape.py), méthode Thor : chacun objet à part avec sa propre image, comme le marteau et les ailes de Thor.
Cotes lues sur la planche A3 (frigg-A3-validee.png, figure de gauche : 875 px des cheveux aux pieds = TOP) :
- bâton : 935 px de haut, pied au sol, tenu dans la main droite du dieu (-x) ;
- clés : 120 px, anneau à la ceinture, côté gauche (+x), devant la robe ;
- ailes : 75 px de haut, nées du bandeau aux tempes, pointes au-dessus de la tête.
Usage : Blender -b --factory-startup -P frigg-assemble.py -- corps-cape.glb <dossier accessoires 3d> sortie.glb
[--prise=corps-pose.json]"""
import sys, bpy, numpy as np
from mathutils import Vector

ARGS = sys.argv[sys.argv.index("--") + 1:]
src, acc, dst = ARGS[:3]
PRISE = next((a.split("=", 1)[1] for a in ARGS if a.startswith("--prise=")), None)  # (frigg-pose.py : le bras plié)
PX = 4.0 / 875  # unités par pixel de la planche
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = bpy.data.objects["corps"]
V = np.array([body.matrix_world @ v.co for v in body.data.vertices])
fore = np.zeros(len(V), np.float32); body.data.attributes["_FORE"].data.foreach_get("value", fore)
cape = np.zeros(len(V), np.float32)
if "_CAPE" in body.data.attributes: body.data.attributes["_CAPE"].data.foreach_get("value", cape)
B = V[cape < 0.5]
TOP = B[:, 2].max()


def load(name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f"{acc}/frigg-{name}.glb")
    new = [o for o in bpy.data.objects if o not in before]
    ob = next(o for o in new if o.type == "MESH")
    ob.parent = None
    for o in new:
        if o is not ob: bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.object.select_all(action="DESELECT"); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    ob.name = name
    return ob


def fit(ob, height, at):
    """hauteur `height`, le bas de la pièce centré sur `at`"""
    P = np.array([v.co[:] for v in ob.data.vertices]); lo, hi = P.min(0), P.max(0)
    s = height / (hi[2] - lo[2]); base = np.array([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]])
    for v in ob.data.vertices: v.co = Vector((np.array(v.co[:]) - base) * s + at)


# --- bâton : dans la main droite (la main : bout des avant-bras côté -x)
hand = V[(fore > 0.5) & (V[:, 0] < 0)]
hand = hand[hand[:, 2] < hand[:, 2].min() + 0.18]
hc = hand.mean(0)
baton = load("baton")
fit(baton, 935 * PX, np.array([hc[0], hc[1], 0.0]))
if PRISE:  # le bâton passé dans la main pliée, le long de la direction de prise, son pied au sol
    import json
    pr = json.load(open(PRISE)); g, d = np.array(pr["grip"]), np.array(pr["dir"])
    Rb = Vector((0, 0, 1)).rotation_difference(Vector(d.tolist())).to_matrix()
    foot = g - d * (g[2] / d[2])  # là où la ligne de prise touche le sol
    for v in baton.data.vertices:
        v.co = Rb @ (v.co - Vector((hc[0], hc[1], 0.0))) + Vector(foot.tolist())
    hc = g
print("main droite", np.round(hc, 3).tolist(), "bâton", round(935 * PX, 2), flush=True)

# --- clés : anneau à la ceinture, côté gauche, devant
ZB = TOP - (395 - 100) * PX  # la boucle de ceinture sur la planche
XK = 0.27
front = B[(np.abs(B[:, 0] - XK) < 0.06) & (np.abs(B[:, 2] - ZB) < 0.12)]
yk = front[:, 1].min() - 0.035
cles = load("cles")
fit(cles, 120 * PX, np.array([XK, yk, ZB - 120 * PX]))
print("clés à", XK, round(float(yk), 3), round(float(ZB), 2), flush=True)

# --- ailes : chaque aile à sa tempe, sur le bandeau
ailes = load("ailes")
ZW = TOP - (122 - 100) * PX  # le bandeau
head = B[np.abs(B[:, 2] - ZW) < 0.05]
hw = np.abs(head[:, 0]).max(); hy = head[:, 1].mean()
fit(ailes, 75 * PX * 1.35, np.array([0.0, hy, ZW - 0.06]))
P = np.array([v.co[:] for v in ailes.data.vertices])
# chaque moitié glissée vers la tête jusqu'à s'y enfoncer un peu (v1 : calée sur la largeur mesurée, elle restait
# à quelques centimètres des cheveux, « ailes éloignées de la tête », l'utilisateur 15/12)
from mathutils.bvhtree import BVHTree
me = body.data
keep = cape < 0.5
idx = np.cumsum(keep) - 1
tree = BVHTree.FromPolygons([Vector(v) for v in V[keep]],
                            [[int(idx[i]) for i in p.vertices] for p in me.polygons if all(keep[i] for i in p.vertices)])
SINK = 0.03
for side in (-1, 1):
    m = P[:, 0] * side > 0
    root = P[m][P[m, 2] < P[m, 2].min() + 0.12]  # le pied de l'aile
    for _ in range(8):  # en dedans jusqu'à toucher, puis enfoncée de SINK
        gap = min((Vector(q) - tree.find_nearest(Vector(q))[0]).length for q in root)
        if gap < 0.004: break
        P[m, 0] -= side * gap; root[:, 0] -= side * gap
    P[m, 0] -= side * SINK
    print("aile", side, "écart restant", round(gap, 3), flush=True)
for v, p in zip(ailes.data.vertices, P): v.co = Vector(p)
print("ailes : tempe", round(float(hw), 3), "bandeau", round(float(ZW), 2), "pointes", round(float(P[:, 2].max()), 2), flush=True)

for ob in (baton, cles, ailes):
    for p in ob.data.polygons: p.use_smooth = False
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90,
                          export_apply=True, export_attributes=True)
bpy.ops.wm.save_as_mainfile(filepath=dst[:-4] + ".blend")
print("->", dst, flush=True)
