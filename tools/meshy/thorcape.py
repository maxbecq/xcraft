"""Thor's cape, its paint brought back onto its cloth (06/12, the user, on the HD exports: the cape's colour ran onto
the shoulder and the arm in jagged patches with an orange fringe, and its edges at the collar and the shoulders were
ragged). Meshy's texture drew the blue's edge where it pleased, across faces of the arm and short of the cloth's own
edge; `_CAPE` (thor-capemask.py) was read from that paint, so it had the same faults.
Here the mark is settled on the mesh first: each vertex takes the mark of its neighbourhood, weighed so that it hardly
passes a crease, which drops the slivers and brings the edge to the fold where cloth meets body. Then the texture
follows the mark: the cloth all blue, the body with no blue, and the mixed texels along the edge (the fringe) redrawn
from the clean ones next to them. Runs first, on the game's model, before thorrobe.py.
Usage: Blender -b --factory-startup -P thorcape.py -- in.glb out.glb [--lambda=0.1] [--pad=10] [--edge=0.6] [--thick=0.012] [--smooth=30] [--free=12] [--zfree=2.2]"""
import sys, math, bpy, bmesh, numpy as np
from mathutils import kdtree
args = sys.argv[sys.argv.index("--") + 1:]; src, dst = args[:2]
opt = lambda k, d: next((float(a.split("=", 1)[1]) for a in args if a.startswith(f"--{k}=")), d)
LAMBDA, PAD = opt("lambda", 0.1), int(opt("pad", 10))
THICK, SMOOTH = opt("thick", 0.012), int(opt("smooth", 30))
FREE, ZFREE = int(opt("free", 12)), opt("zfree", 2.2)
EDGE = opt("edge", 0.6)  # over 0.5 the cloth yields to the body where the two are in doubt
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = bpy.data.objects["corps"]; me = body.data
mat = me.materials[0]; atlas = mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].links[0].from_node.image
W, H = atlas.size; A = np.array(atlas.pixels[:], np.float32).reshape(H, W, 4)

# --- the mark, settled on the welded mesh (the model's skin is one piece once its doubled vertices are joined)
old = np.zeros(len(me.vertices), np.float32); me.attributes["_CAPE"].data.foreach_get("value", old)
bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4); bm.verts.ensure_lookup_table()
kd = kdtree.KDTree(len(bm.verts))
for v in bm.verts: kd.insert(v.co, v.index)
kd.balance()
to = np.array([kd.find(v.co)[1] for v in me.vertices])
s0 = np.zeros(len(bm.verts)); cnt = np.zeros(len(bm.verts)); np.add.at(s0, to, old); np.add.at(cnt, to, 1); s0 /= np.maximum(cnt, 1)
ea, eb, ew = [], [], []
for e in bm.edges:
    ang = e.calc_face_angle(0.0)
    ea.append(e.verts[0].index); eb.append(e.verts[1].index); ew.append(math.exp(-(ang / 0.6) ** 2) + 0.02)
ea, eb, ew = np.array(ea), np.array(eb), np.array(ew); s = s0.copy()
for _ in range(80):
    num = LAMBDA * s0; den = np.full(len(s), LAMBDA)
    np.add.at(num, ea, ew * s[eb]); np.add.at(num, eb, ew * s[ea]); np.add.at(den, ea, ew); np.add.at(den, eb, ew)
    s = num / den
for _ in range(12):  # then evened out with no regard for creases, or the edge keeps the mesh's corners
    num = s.copy(); den = np.ones(len(s)); np.add.at(num, ea, s[eb]); np.add.at(num, eb, s[ea]); np.add.at(den, ea, 1); np.add.at(den, eb, 1); s = num / den
# --- the cloth's own free edge at the shoulders and the collar: an open edge of the mesh, torn in teeth (what read as
# "bords déchiquetés" against the arm, more than the colour's edge). Evened out along itself; the hem is left as it hangs.
bm.verts.index_update(); fr = {}
for e in bm.edges:
    a, b = e.verts
    if e.is_boundary and min(s[a.index], s[b.index]) > 0.3 and min(a.co.z, b.co.z) > ZFREE: fr.setdefault(a, []).append(b); fr.setdefault(b, []).append(a)
p0 = {v: v.co.copy() for v in fr}
for _ in range(FREE):
    pos = {v: v.co.copy() for v in fr}
    for v, n in fr.items():
        if len(n) == 2: v.co = pos[v] * 0.5 + (pos[n[0]] + pos[n[1]]) * 0.25
mv = np.zeros((len(bm.verts), 3))
for v in fr: mv[v.index] = v.co - p0[v]
co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co); me.vertices.foreach_set("co", (co.reshape(-1, 3) + mv[to]).ravel()); me.update()
print("free edge: %d points evened, the furthest moved %.3f" % (len(fr), np.abs(mv).max()))
sv = s[to] - EDGE; bm.free()
# --- the mesh cut along that edge (07/12, the user: "Oui, sépare"): cloth and body were one skin, so the edge of the
# colour ran through the triangles in teeth. Each edge the line crosses gets a point on it, each face is split along it,
# the line is evened out, and the cloth's side is lifted off the body by its thickness with a lip down to it.
bm = bmesh.new(); bm.from_mesh(me); L_ = bm.verts.layers.float.new("s"); B_ = bm.verts.layers.int.new("b"); uvl = bm.loops.layers.uv.active
for v, x in zip(bm.verts, sv): v[L_] = x
for e in [e for e in bm.edges if e.verts[0][L_] * e.verts[1][L_] < 0]:
    a, b = e.verts; _, nv = bmesh.utils.edge_split(e, a, a[L_] / (a[L_] - b[L_])); nv[L_] = 0; nv[B_] = 1
for f in list(bm.faces):
    iv = [v for v in f.verts if v[B_]]
    if len(iv) == 2 and not any(set(e.verts) == set(iv) for e in f.edges): bmesh.utils.face_split(f, iv[0], iv[1])
bm.faces.ensure_lookup_table(); bm.edges.ensure_lookup_table()
iscape = lambda f: sum(v[L_] for v in f.verts) > 0
border = [e for e in bm.edges if len(e.link_faces) == 2 and iscape(e.link_faces[0]) != iscape(e.link_faces[1])]
for e in border:
    for v in e.verts: v[B_] = 2  # on the line itself, between the two sides
nb = {}
for e in border:
    a, b = e.verts; nb.setdefault(a, []).append(b); nb.setdefault(b, []).append(a)
for _ in range(SMOOTH):
    pos = {v: v.co.copy() for v in nb}
    for v, n in nb.items():
        if len(n) == 2: v.co = pos[v] * 0.5 + (pos[n[0]] + pos[n[1]]) * 0.25
bmesh.ops.split_edges(bm, edges=border); bm.normal_update(); bm.verts.ensure_lookup_table()
C_ = bm.verts.layers.float["_CAPE"]
for v in bm.verts: v[C_] = 1.0 if v.link_faces and all(iscape(f) for f in v.link_faces) else 0.0
key = lambda v: tuple(round(c, 5) for c in v.co)
under = {key(v): v for v in bm.verts if v[B_] == 2 and v[C_] < 0.5}
lips = 0
for e in [e for e in bm.edges if e.is_boundary and e.verts[0][B_] == 2 and e.verts[1][B_] == 2 and iscape(e.link_faces[0])]:
    e.tag = True
edges = [e for e in bm.edges if e.tag]; lift = {}
for e in edges:
    for v in e.verts: lift.setdefault(v, (under.get(key(v)), v.co + v.normal * THICK))
for e in edges:
    a, b = e.verts; ua, ub = lift[a][0], lift[b][0]; lp = next(l for l in e.link_faces[0].loops if l.vert is a)[uvl].uv.copy()
    if ua is None or ub is None or len({a, b, ua, ub}) < 4: continue  # the line's ends, where the two sides still share a point
    f = bm.faces.new((a, b, ub, ua)); lips += 1
    for l in f.loops: l[uvl].uv = lp  # one texel of the cloth: the lip is its thickness
for v, (u_, co) in lift.items():
    if u_ is not None and u_ is not v: v.co = co
print("cut: %d edges on the line, %d lip faces, cloth lifted %.3f" % (len(border), lips, THICK))
bm.normal_update(); bm.to_mesh(me); bm.free(); me.update()

# --- per texel: on the body's skin or not, on the cloth or not
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 4; sc.cycles.device = 'CPU'
bk = bpy.data.materials.new("bake"); bk.use_nodes = True; nt = bk.node_tree; N, L = nt.nodes, nt.links
for n in list(N): N.remove(n)
out = N.new("ShaderNodeOutputMaterial"); em = N.new("ShaderNodeEmission"); L.new(em.outputs[0], out.inputs[0])
at = N.new("ShaderNodeAttribute"); at.attribute_name = "_CAPE"; tc = N.new("ShaderNodeTexCoord")
tgt = N.new("ShaderNodeTexImage"); N.active = tgt
tgt.image = bpy.data.images.new("mask", W, H, alpha=True, float_buffer=True); tgt.image.colorspace_settings.name = 'Non-Color'
def baked(ob, socket):
    saved = list(ob.data.materials); ob.data.materials.clear(); ob.data.materials.append(bk)
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    L.new(socket, em.inputs[0]); sc.render.bake.use_clear = True; sc.render.bake.margin = 0; sc.render.bake.target = 'IMAGE_TEXTURES'
    bpy.ops.object.bake(type='EMIT'); r = np.array(tgt.image.pixels[:], np.float32).reshape(H, W, 4)
    ob.data.materials.clear()
    for m in saved: ob.data.materials.append(m)
    return r
P = baked(body, tc.outputs["Object"]); on = P[..., 3] > 0.5
CP = baked(body, at.outputs["Fac"])[..., 0]
other = np.zeros_like(on)
for o in bpy.data.objects:
    if o.type == 'MESH' and o is not body: other |= baked(o, tc.outputs["Object"])[..., 3] > 0.5
cloth = on & (CP > 0.5); skin = on & ~cloth

def near(m, n, dom=True):  # m grown by n texels, through dom only: not across the gutter into another island of the atlas
    for _ in range(n): m = m | (np.roll(m, 1, 0) | np.roll(m, -1, 0) | np.roll(m, 1, 1) | np.roll(m, -1, 1)) & dom
    return m
def fill(C, ok, dom, n=400):  # the texels of dom not ok take the nearest ok one's colour, step by step, inside dom
    ok = ok.copy()
    for _ in range(n):
        todo = dom & ~ok
        if not todo.any(): break
        got = np.zeros_like(ok)
        for ax, d in ((0, 1), (0, -1), (1, 1), (1, -1)):
            t = todo & ~got & np.roll(ok, d, ax); C[t] = np.roll(C, d, ax)[t]; got |= t
        if not got.any(): break
        ok |= got
    return ok

C = A[..., :3].copy(); r, g, b = C[..., 0], C[..., 1], C[..., 2]
blue = (b > r + 0.15) & (b > g + 0.1)  # thor-capemask.py's own test
bluish = b > np.maximum(r, g) + 0.04
BLUE = np.median(C[cloth & blue], 0); print("cape blue", BLUE)
# the cloth: its clean blue kept, the rest of it (skin, grey, the fringe) from the blue beside it
okc = cloth & blue & ~near(on & ~bluish, PAD, on)
print("cloth texels repainted: %.4f of the atlas" % (cloth & ~okc).mean())
okc = fill(C, okc, cloth); C[cloth & ~okc] = BLUE
# the body: no blue left on it, and the fringe along where blue was (wide: the texture shades the skin next to the
# cloth, which left a brown mark where a sliver of blue was taken off), from the clean texels beside it
bad = skin & (bluish | near((blue | cloth) & on, PAD * 4, on)) & (P[..., 2] < 3.45)  # the helmet's steel is not the cape's
print("body texels repainted: %.4f of the atlas" % bad.mean())
oks = fill(C, skin & ~bad, skin)
left = skin & ~oks
if left.any():  # whole islands of the body that were blue: the nearest texel in space well clear of the edge
    ys, xs = np.nonzero(skin & ~near(bad, 16, on)); pick = np.random.default_rng(1).choice(len(ys), min(len(ys), 60000), replace=False)
    t = kdtree.KDTree(len(pick))
    for i, k in enumerate(pick): t.insert(P[ys[k], xs[k], :3], i)
    t.balance(); ly, lx = np.nonzero(left); src_c = A[ys[pick], xs[pick], :3]
    # the middle one of a few: a single neighbour may be a hidden face of another colour
    C[ly, lx] = np.array([np.median(src_c[[i for _, i, _ in t.find_n(P[y, x, :3], 9)]], 0) for y, x in zip(ly, lx)])
    print("islands refilled in space: %d texels" % len(ly))
# the gutter round the body's islands, so that a smaller mip does not bring the old colours back along the seams
fill(C, on, near(on, 8) & ~other, 8)
A[..., :3] = C; atlas.pixels = A.ravel(); atlas.update(); atlas.pack()
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85,
                          export_apply=True, export_attributes=True)
print("->", dst)
