"""The common fist's mould (the user 15/12 on the built fist: « Il ne ressemble pas au poing d'Odin. Reprend le. »):
Odin v7's own right fist, the one that holds Gungnir (xcraft-revues/dieux/odin-3d-1512/prep7/base.glb), cut at the
wrist (where his sleeve's cuff ends) and kept with its painted texture, baked onto a texture of its own. Written in
its own frame for godfist.py: origin on the spear's axis in the fist's middle, x the fingers' way, y the back of the
hand, z along the shaft (toward the thumb); in units of the hand's length.
Usage: Blender -b --factory-startup -P godfist_gabarit.py -- base.glb godfist-odin.glb"""
import sys, json, math, bpy, bmesh, numpy as np
from mathutils import Vector

src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
ELBOW = np.array([-0.77, 0.035, 2.38])  # odinarmure.py's ELB (TOP 4), the elbow the forearm turns about
L = 0.432                               # his open hand's length (0.108 of his height, 4)
TEX = 512

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body, lance = bpy.data.objects["corps"], bpy.data.objects["lance"]
me = body.data
# (welded: glTF splits its vertices at the UV seams; the UVs stay on the corners)
_bm = bmesh.new(); _bm.from_mesh(me); bmesh.ops.remove_doubles(_bm, verts=_bm.verts, dist=1e-4); _bm.to_mesh(me); _bm.free()
V = np.array([body.matrix_world @ v.co for v in me.vertices])
LV = np.array([lance.matrix_world @ v.co for v in lance.data.vertices])
c = LV.mean(0); A = np.linalg.svd(LV - c, full_matrices=False)[2][0]
if A[2] < 0: A = -A

# his skin: pale and grey (not the gold cuff, the navy sleeve), near the spear, on the right arm
def base_image(mat):
    """The image feeding the base colour (not the glow's, the roughness's or the normals')."""
    pb = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    n = pb.inputs["Base Color"].links[0].from_node
    while n.type != "TEX_IMAGE": n = next(i.links[0].from_node for i in n.inputs if i.links)
    return n.image
img = base_image(me.materials[0])
if not img.has_data: img.reload()
w_, h_ = img.size; px = np.empty(w_ * h_ * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(h_, w_, 4)
uv = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
lv = np.empty(len(me.loops), np.int64); me.loops.foreach_get("vertex_index", lv)
col = np.zeros((len(V), 3)); cnt = np.zeros(len(V))
u = np.clip((uv[:, 0] % 1) * w_, 0, w_ - 1).astype(int); v = np.clip((uv[:, 1] % 1) * h_, 0, h_ - 1).astype(int)
np.add.at(col, lv, px[v, u, :3]); np.add.at(cnt, lv, 1); col /= np.maximum(cnt, 1)[:, None]
sat = col.max(1) - col.min(1)
rel = V - c; onaxis = c + np.outer(rel @ A, A)
near = (np.linalg.norm(V - onaxis, axis=1) < 0.25) & (V[:, 0] < -0.5) & (np.abs((V - c) @ A - ((np.array([-0.9, -0.45, 2.05]) - c) @ A)) < 0.3)
skin = near & (col.mean(1) > 0.55) & (sat < 0.25)
print('near', int(near.sum()), 'skin', int(skin.sum()), 'img', img.name, img.size[:], np.round(np.percentile(col[near], [10, 50, 90], 0), 2).tolist(), flush=True)
# its largest connected piece
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
lab = -np.ones(len(V), int); best = []
for s in np.flatnonzero(skin):
    if lab[s] >= 0: continue
    comp, st = [s], [s]; lab[s] = s
    while st:
        x = st.pop()
        for e in bm.verts[x].link_edges:
            y = e.other_vert(bm.verts[x]).index
            if skin[y] and lab[y] < 0: lab[y] = s; st.append(y); comp.append(y)
    if len(comp) > len(best): best = comp
fist = np.zeros(len(V), bool); fist[best] = True
G0 = V[fist].mean(0); G0 = c + A * ((G0 - c) @ A)  # the grip: on the shaft, level with the fist's middle
F = G0 - ELBOW; F /= np.linalg.norm(F)
D = F - (F @ A) * A; D /= np.linalg.norm(D)
N = np.cross(D, A)  # (right hand: the back of the hand)
along = (V - G0) @ F
wr = float(np.percentile(along[fist], 1))  # the wrist: where the skin begins, by the cuff
print("fist", int(fist.sum()), "vertices; grip", G0.round(3).tolist(), "axis", A.round(3).tolist(), "wrist at", round(wr, 3), flush=True)

# the fist alone: the faces all of whose corners lie past the wrist, on his arm, near the spear (by place, not by
# colour: the creases between the fingers are painted dark)
armv = np.zeros(len(V), np.float32)
if "_ARM" in me.attributes: me.attributes["_ARM"].data.foreach_get("value", armv)
else: armv[:] = 1
keep = near & (along >= wr) & (along < wr + 0.5) & (armv > 0.5)
bm.faces.ensure_lookup_table()
dead = [f for f in bm.faces if not all(keep[x.index] for x in f.verts)]
bmesh.ops.delete(bm, geom=dead, context="FACES")
bmesh.ops.delete(bm, geom=[x for x in bm.verts if not x.link_faces], context="VERTS")
bm.to_mesh(me); bm.free()
for o in list(bpy.data.objects):
    if o is not body: bpy.data.objects.remove(o)
body.name = "poing"

# its texture baked onto UVs of its own (the old ones point into his whole atlas)
old = me.uv_layers.active.name
new = me.uv_layers.new(name="poing"); me.uv_layers.active = new
bpy.context.view_layer.objects.active = body; body.select_set(True)
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(island_margin=0.02); bpy.ops.object.mode_set(mode="OBJECT")
mat = me.materials[0]; nt = mat.node_tree
for n in nt.nodes:
    if n.type == "TEX_IMAGE" and n.image is img:
        uvn = nt.nodes.new("ShaderNodeUVMap"); uvn.uv_map = old; nt.links.new(uvn.outputs[0], n.inputs[0])
out = bpy.data.images.new("poing", TEX, TEX); tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = out
nt.nodes.active = tn
sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.samples = 4; sc.cycles.device = "CPU"
sc.render.bake.use_pass_direct = sc.render.bake.use_pass_indirect = False; sc.render.bake.margin = 8
bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"})
me.uv_layers.remove(me.uv_layers[old])
for n in list(nt.nodes):
    if n.type in ("TEX_IMAGE", "UVMAP") and n.name != tn.name: nt.nodes.remove(n)
pb = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
if "Emission Strength" in pb.inputs: pb.inputs["Emission Strength"].default_value = 0.0  # (his runes' glow: none on the fist)
nt.links.new(tn.outputs[0], pb.inputs["Base Color"])
out.pack()

# the shaft's line through the fist where the fist best hides it (Gungnir in v7 showed across the fingers' front):
# the offset, square to the shaft, that leaves fewest points of its surface outside the fist's skin, then the deepest
from mathutils.bvhtree import BVHTree
_bm = bmesh.new(); _bm.from_mesh(me); _bm.transform(body.matrix_world); bvh = BVHTree.FromBMesh(_bm); _bm.free()
P = np.array([body.matrix_world @ v.co for v in me.vertices])
zs = (P - G0) @ A; zz = np.linspace(np.percentile(zs, 25), np.percentile(zs, 75), 7)
e1 = D; e2 = N; RAD = 0.041
def inside(tree, p, dirs):
    """Inside a mesh, by the parity of its crossings along several rays (whichever way its faces turn; the open
    wrist is left out of the rays' ways)."""
    odd = 0
    for d in dirs:
        n, o = 0, Vector(p)
        while True:
            hit = tree.ray_cast(o, Vector(d))
            if hit[0] is None: break
            n += 1; o = hit[0] + Vector(d) * 1e-5
        odd += n % 2
    return odd * 2 > len(dirs)
def score(o):
    out = 0; depth = 0.0
    for z in zz:
        for a in np.linspace(0, 2 * math.pi, 16, endpoint=False):
            p = G0 + o + A * z + RAD * (math.cos(a) * e1 + math.sin(a) * e2)
            q = np.array(bvh.find_nearest(Vector(p))[0]); d = float(np.linalg.norm(p - q))
            if inside(bvh, p, (A, -A, N, -N, D)): depth -= d
            else: out += 1
    return (out, depth)
grid = [(i * 0.01, j * 0.01) for i in range(-4, 5) for j in range(-8, 9)]  # (in the fist's middle: not through the wrist)
# (each point outside weighs as much as 4 mm off Gungnir's own line: the shaft stays where Odin holds it, in the
# fingers' curl, not slid to the back of the hand where nothing covers it but the fist's edge)
cost = {ij: score(e1 * ij[0] + e2 * ij[1]) for ij in grid}
best = min(grid, key=lambda ij: cost[ij][0] + math.hypot(*ij) / 0.004 + 1e-3 * cost[ij][1])
print("shaft outside before", score(np.zeros(3)), "after", score(e1 * best[0] + e2 * best[1]), "offset", best, flush=True)
G_skin = G0
G0 = G0 + e1 * best[0] + e2 * best[1]

# into its own frame, in hand lengths
B = np.stack([D, N, A], 0)
P = np.array([body.matrix_world @ v.co for v in me.vertices])
loc = (P - G0) @ B.T / L
# the little finger squeezed a little less (the user, 15/12: « Il ne fallait pas reculer vers l'arrière l'articulation
# du doigt, mais serrer moins le doigt. »): what of it bites into the shaft is let out to the shaft's skin, the
# neighbours following, so that it goes round the shaft without going through it; its knuckle, outside, stays
def ease(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
Rs = 1.05 * 0.041 / L
r = np.hypot(loc[:, 0], loc[:, 1]); wz = ease(-0.13, -0.20, loc[:, 2])
need = np.where(r < Rs, Rs - r, 0.0) * wz; push = need.copy()
Eg = np.array([e.vertices[:] for e in me.edges]); cnt = np.zeros(len(loc))
np.add.at(cnt, Eg[:, 0], 1); np.add.at(cnt, Eg[:, 1], 1)
for _ in range(10):
    acc = np.zeros(len(loc)); np.add.at(acc, Eg[:, 0], push[Eg[:, 1]]); np.add.at(acc, Eg[:, 1], push[Eg[:, 0]])
    push = np.maximum(need, 0.5 * push + 0.5 * acc / np.maximum(cnt, 1)) * wz
loc[:, :2] += loc[:, :2] / np.maximum(r, 1e-6)[:, None] * push[:, None]
print("little finger let out:", int((push > 1e-4).sum()), "points, at most", round(float(push.max()), 4), flush=True)
body.matrix_world.identity()
me.vertices.foreach_set("co", loc.ravel()); me.update()
wring = loc[(P - G_skin) @ F < wr + 0.03]  # (the cut ring at the cuff)
print('wrist (world)', P[(P - G_skin) @ F < wr + 0.03].mean(0).round(4).tolist(), 'grip (world)', G0.round(4).tolist(), flush=True)
info = {"source": "xcraft-revues/dieux/odin-3d-1512/prep7/base.glb", "hand": L, "radius": 0.041 / L,
        "wrist": wring.mean(0).tolist(), "forearm": [float(F @ D), float(F @ N), float(F @ A)]}
body["godfist"] = json.dumps(info)
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="AUTO", export_extras=True)
print("mould", json.dumps(info), "->", dst, flush=True)
