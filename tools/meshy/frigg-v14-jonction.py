"""Frigg v14 : la jonction manche/main nettoyée (l'utilisateur 16/12 sur v13 : « nettoye la jonction entre la manche et la
main »), à la place du cône droit de frigg-v10-poignet.py, sur le poing descendu de v13 (frigg-v13-descente.py) :
un poignet de peau lofté angle par angle, de l'intérieur de la manchette (rayon du poignet) jusqu'à la base du poing
descendu (son rayon, secteur par secteur : plus de marche sous le poignet ni de bord dentelé du moule), et une doublure :
l'anneau entre poignet et paroi de la manchette fermé un peu en retrait de son embouchure, peint de la manche (plus de
croissant sombre). Rien n'est ôté : l'or de la manchette reste tel quel. Poignet peint d'un texel de la peau du poing.
Usage : Blender -b --factory-startup -P frigg-v14-jonction.py -- poing.glb sortie.glb ex,ey,ez wx,wy,wz descente
        [--a0=-0.04] [--a1=0.03] [--kw=0.92] [--kf=1.0] [--al=-0.015]"""
import sys, math, json, bpy, bmesh, numpy as np
from mathutils import Vector

A = sys.argv[sys.argv.index("--") + 1:]
src, dst = A[:2]
E, W = (np.array([float(x) for x in a.split(",")]) for a in A[2:4])
DZ = float(A[4])
opt = dict(a[2:].split("=", 1) for a in A[5:] if a.startswith("--"))
A0, A1, KW, KF, AL = (float(opt.get(k, d)) for k, d in (("a0", -0.04), ("a1", 0.03), ("kw", 0.92), ("kf", 1.0), ("al", -0.015)))
NA, NR = 32, 9  # angles, anneaux
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = max((o for o in bpy.data.objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))
me = body.data; Mw = np.array(body.matrix_world); inv = body.matrix_world.inverted()
F = (W - E) / np.linalg.norm(W - E)
e1 = np.cross(F, [0, 0, 1.0]); e1 /= np.linalg.norm(e1); e2 = np.cross(F, e1)
Wf = W - np.array([0, 0, DZ])  # le poignet du poing, descendu
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3) @ Mw[:3, :3].T + Mw[:3, 3]
fm = {i for i, m in enumerate(me.materials) if m.name.startswith("poing")}
uvl = me.uv_layers.active.data; vuv, vmat = {}, {}
for p in me.polygons:
    for li in p.loop_indices:
        vi = me.loops[li].vertex_index; vuv.setdefault(vi, uvl[li].uv[:]); vmat.setdefault(vi, p.material_index)
isf = np.array([vmat.get(i, -1) in fm for i in range(len(V))])


def profil(C, lo, hi, sel, pick):
    """rayon autour de l'axe (C, F) par secteur d'angle, des sommets sel dont l'abscisse est dans [lo, hi]"""
    r = V - C; al = r @ F; q = r - np.outer(al, F)
    m = sel & (al > lo) & (al < hi) & (np.linalg.norm(q, axis=1) < 0.12)
    th = np.arctan2(q[m] @ e2, q[m] @ e1); rad = np.linalg.norm(q[m], axis=1)
    b = ((th + math.pi) / (2 * math.pi) * NA).astype(int) % NA
    out = np.full(NA, np.nan)
    for k in range(NA):
        if (b == k).any(): out[k] = pick(rad[b == k])
    ok = ~np.isnan(out); xs = np.arange(NA)
    return np.interp(xs, xs[ok], out[ok], period=NA), int(m.sum())


rc, nc = profil(W, AL - 0.02, AL + 0.02, ~isf, lambda r: np.percentile(r, 10))  # la paroi intérieure de la manchette
rf, nf = profil(Wf, A1 - 0.012, A1 + 0.012, isf, lambda r: np.percentile(r, 90))  # la base du poing
rw = KW * float(np.median(rf))  # le poignet dans la manchette : rond, un peu plus fin que la base du poing
# la peau du poing (comme frigg-v10-poignet.py)
r = V - Wf; al = r @ F; rad = np.linalg.norm(r - np.outer(al, F), axis=1)
cand = [j for j in np.flatnonzero((al > 0.05) & (al < 0.11) & (rad < 0.09) & isf) if j in vuv]
im = next(n.image for n in me.materials[vmat[cand[0]]].node_tree.nodes if n.type == "TEX_IMAGE" and n.image)
px = np.array(im.pixels[:]).reshape(im.size[1], im.size[0], -1)
col = np.array([px[min(int(vuv[j][1] * im.size[1]), im.size[1] - 1), min(int(vuv[j][0] * im.size[0]), im.size[0] - 1), :3] for j in cand])
sk = (col[:, 0] > col[:, 1]) & (col[:, 1] > col[:, 2]) & (col[:, 0] > 0.45) & (col[:, 0] - col[:, 2] > 0.2)
J0 = int(np.array(cand)[sk][np.argsort(col[sk].mean(1))[int(sk.sum() * 0.75)]])

bm = bmesh.new(); bm.from_mesh(me); uv = bm.loops.layers.uv.active
rings = []
for i in range(NR):
    t = i / (NR - 1); s = t * t * (3 - 2 * t)
    C = (1 - s) * (W + F * A0) + s * (Wf + F * A1)
    rr = (1 - s) * rw + s * KF * rf
    ring = []
    for k in range(NA):
        th = -math.pi + (k + 0.5) * 2 * math.pi / NA
        p = C + rr[k] * (math.cos(th) * e1 + math.sin(th) * e2)
        ring.append(bm.verts.new(inv @ Vector(p)))
    rings.append(ring)
faces = []
for a, b in zip(rings, rings[1:]):
    for k in range(NA):
        faces.append(bm.faces.new((a[k], a[(k + 1) % NA], b[(k + 1) % NA], b[k])))
for f in faces:
    f.smooth = True; f.material_index = vmat[J0]
    for l in f.loops: l[uv].uv = vuv[J0]
# la doublure : à AL, du poignet (rayon rw, un peu dedans) à la paroi de la manchette, peinte d'un texel de la manche
r = V - W; al = r @ F; rad = np.linalg.norm(r - np.outer(al, F), axis=1)
sl = [j for j in np.flatnonzero((al > -0.16) & (al < -0.09) & (rad < 0.12) & ~isf) if j in vuv]
nodes = me.materials[vmat[sl[0]]].node_tree.nodes  # (l'image de Base Color : la première est celle des lueurs)
imm = next(n for n in nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].links[0].from_node.image
pm = np.array(imm.pixels[:]).reshape(imm.size[1], imm.size[0], -1)
cm = np.array([pm[min(int(vuv[j][1] * imm.size[1]), imm.size[1] - 1), min(int(vuv[j][0] * imm.size[0]), imm.size[0] - 1), :3] for j in sl])
print("manche : texels", len(sl), np.round(np.percentile(cm, [10, 50, 90], 0), 3).tolist() if len(sl) else "aucun", flush=True)
vi = (cm[:, 2] > cm[:, 1]) & (cm[:, 0] > cm[:, 1])  # (le violet de la manche)
J1 = int(np.array(sl)[vi][np.argsort(cm[vi].mean(1))[int(vi.sum() * 0.3)]])
C = W + F * AL; inner, outer = [], []
for k in range(NA):
    th = -math.pi + (k + 0.5) * 2 * math.pi / NA; d = math.cos(th) * e1 + math.sin(th) * e2
    inner.append(bm.verts.new(inv @ Vector(C + 0.97 * rw * d))); outer.append(bm.verts.new(inv @ Vector(C + 1.02 * rc[k] * d)))
lin = [bm.faces.new((inner[k], inner[(k + 1) % NA], outer[(k + 1) % NA], outer[k])) for k in range(NA)]
for f in lin:
    f.smooth = True; f.material_index = vmat[J1]
    for l in f.loops: l[uv].uv = vuv[J1]
faces += lin
bmesh.ops.recalc_face_normals(bm, faces=faces)
bm.to_mesh(me); bm.free(); me.update()
print("jonction : manchette", nc, "sommets, rayon", np.round([rc.min(), np.median(rc), rc.max()], 3).tolist(),
      "; poignet", round(rw, 3), "; manche", np.round(cm[vi].mean(0), 3).tolist(), "; poing", nf, "sommets, rayon", np.round([rf.min(), np.median(rf), rf.max()], 3).tolist(), flush=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_attributes=True)
