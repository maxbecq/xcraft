"""Apollon B's body brought to board B's build (the user, 15/12: « en respectant un peu mieux les proportions du modèle
2D »): Meshy followed the turnaround's front view, slimmer than the board. Measured on the board and on the body's front
render at the same height (hair to soles): the board's chest 1.19x as wide under the arms, its shoulders 1.12x, its
waist 1.08x, the skirt the same; its arms 1.2x as thick, its thighs 1.13x; its head a little smaller (0.119 of his
height against 0.125). So, on the prepared body (apollonb.py), nothing re-painted:
- the torso widened slice by slice about its own middle, by height (TORSO);
- each arm (the rig marks _ARM/_FORE) moved out with its shoulder and thickened about its own line;
- each leg below the skirt thickened about its own line, less at the feet;
- the head a shade smaller about the neck;
- where two of these meet (armpits, skirt hem), the moves blended over a few rings of the mesh so nothing tears.
Then stood back to 3.5 high. Usage: Blender -b --factory-startup -P apollonb-proportions.py -- corps.glb out.glb"""
import sys, bpy, bmesh, numpy as np

src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
TOP = 3.5
TORSO = [(1.45, 1.0), (1.85, 1.0), (2.2, 1.03), (2.45, 1.09), (2.73, 1.06), (2.97, 1.05), (3.06, 1.0)]  # (z, width) (v2 at 1.24 on the chest: « beaucoup trop mastoc »)
DEPTH = 0.6  # the torso's depth widened by this share of its width's gain
ARM, ARM_OUT = 1.1, 0.025  # arm thickness, its move out (the shoulder's gain at |x| 0.4)
LEG, HEM = 1.06, 1.5  # leg thickness, below the skirt's hem
HEAD, NECK = 1.12, 3.08  # (v2 at 0.93: « la tête est ridiculement petite »; v3 at 1.0: « encore trop petite »)
SOFT = 12  # the head's smoothing passes (v3: « trop anguleuse »: face, jaw, curls)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = bpy.data.objects["corps"]
me = o.data
n = len(me.vertices)
V = np.zeros(n * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3)
mark = np.zeros(n, np.float32)
for k in ("_ARM", "_FORE"):
    if k in me.attributes:
        a = np.zeros(n, np.float32); me.attributes[k].data.foreach_get("value", a); mark = np.maximum(mark, a)
arm = mark > 0.5
z = V[:, 2]
part = np.zeros(n, int)  # 0 torso and skirt, 1 arms, 2 legs, 3 head
part[arm] = 1
part[(~arm) & (z < HEM)] = 2
part[(~arm) & (z > NECK)] = 3
N = V.copy()


def about_line(sel, k, key):
    """Points `sel` scaled by k(z) about their own middle, slice by slice along z (per side: `key`)."""
    for s in (-1, 1):
        m = sel & (np.sign(V[:, 0]) == s) if key else sel
        if not m.any(): continue
        zs = V[m, 2]; bins = np.arange(zs.min() - 0.02, zs.max() + 0.04, 0.04)
        b = np.digitize(zs, bins)
        cx = np.zeros(len(bins) + 1); cy = np.zeros(len(bins) + 1)
        for i in np.unique(b):
            q = b == i; cx[i] = V[m][q, 0].mean(); cy[i] = V[m][q, 1].mean()
        idx = np.where(m)[0]; kk = k(V[idx, 2])
        N[idx, 0] = cx[b] + (V[idx, 0] - cx[b]) * kk
        N[idx, 1] = cy[b] + (V[idx, 1] - cy[b]) * kk
        if not key: break


# torso: about x = 0 and its slice's middle in depth
tz, tw = np.array(TORSO).T
t = part == 0
kw = np.interp(z[t], tz, tw)
zs = z[t]; bins = np.arange(zs.min() - 0.02, zs.max() + 0.04, 0.04); b = np.digitize(zs, bins)
cy = np.zeros(len(bins) + 1)
for i in np.unique(b): cy[i] = V[t][b == i, 1].mean()
N[t, 0] = V[t, 0] * kw
N[t, 1] = cy[b] + (V[t, 1] - cy[b]) * (1 + (kw - 1) * DEPTH)
# arms: out with the shoulder, thicker about their line
about_line(part == 1, lambda zz: np.full(len(zz), ARM), True)
N[part == 1, 0] += np.sign(V[part == 1, 0]) * ARM_OUT
# legs: thicker about their line, less at the feet
about_line(part == 2, lambda zz: np.interp(zz, [0.0, 0.25, 0.5], [1.03, 1.06, LEG]), True)
# head: a shade smaller about the neck's middle
h = part == 3
c = np.array([V[h, 0].mean(), V[h & (z < NECK + 0.05), 1].mean(), NECK])
N[h] = c + (V[h] - c) * HEAD

# blend the moves where parts meet: the displacement averaged with the neighbours' near a seam between parts
D = N - V
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
E = np.array([(e.verts[0].index, e.verts[1].index) for e in bm.edges]); bm.free()
seam = np.zeros(n, bool)
cut = part[E[:, 0]] != part[E[:, 1]]
seam[E[cut, 0]] = seam[E[cut, 1]] = True
near = seam.copy()
for _ in range(4):  # 4 rings round the seams
    g = near.copy(); g[E[near[E[:, 1]], 0]] = True; g[E[near[E[:, 0]], 1]] = True; near = g
deg = np.bincount(E.ravel(), minlength=n).astype(float)
for _ in range(12):
    acc = np.zeros_like(D)
    np.add.at(acc, E[:, 0], D[E[:, 1]]); np.add.at(acc, E[:, 1], D[E[:, 0]])
    avg = acc / np.maximum(deg, 1)[:, None]
    D[near] = 0.5 * D[near] + 0.5 * avg[near]
# the mesh is split along its UV seams: points at one place move as one (or the seams open)
_, grp = np.unique(np.round(V, 5), axis=0, return_inverse=True); grp = grp.ravel()
cnt = np.bincount(grp)
D = np.stack([np.bincount(grp, D[:, i]) / cnt for i in range(3)], 1)[grp]
N = V + D
# the head softened (Taubin: smooths the facets and the jaw's edges without shrinking it), fading in over the neck
G = np.stack([np.bincount(grp, N[:, i]) / cnt for i in range(3)], 1)  # one point per place
gz = np.bincount(grp, V[:, 2]) / cnt
w = np.clip((gz - (NECK - 0.04)) / 0.08, 0, 1)
GE = np.unique(np.sort(grp[E], 1), axis=0); GE = GE[GE[:, 0] != GE[:, 1]]
gdeg = np.bincount(GE.ravel(), minlength=len(G)).astype(float)
for _ in range(SOFT):
    for lam in (0.5, -0.53):
        acc = np.zeros_like(G); np.add.at(acc, GE[:, 0], G[GE[:, 1]]); np.add.at(acc, GE[:, 1], G[GE[:, 0]])
        G += (lam * w)[:, None] * (acc / np.maximum(gdeg, 1)[:, None] - G)
N = G[grp]
N *= TOP / (N[:, 2].max() - N[:, 2].min()); N[:, 2] -= N[:, 2].min()
me.vertices.foreach_set("co", N.ravel()); me.update()
if me.has_custom_normals:
    bpy.context.view_layer.objects.active = o
    bpy.ops.mesh.customdata_custom_splitnormals_clear()
for p in me.polygons: p.use_smooth = True
print("parts", np.bincount(part).tolist(), "seam rings", int(near.sum()), "width", round(float(np.ptp(N[:, 0])), 3))
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=90,
                          export_apply=True, export_attributes=True)
print("->", dst)
