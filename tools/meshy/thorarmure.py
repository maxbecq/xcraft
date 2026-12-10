"""Thor in the armour of board 5 « Roi en armure » (the user, 10/12: « repartir depuis la base … en gardant la carrure,
le casque, le marteau », then « 5 Roi en armure », « Jupe anthracite »): Meshy t2.5 smart topology (some 20 000 faces)
and meshy-n1 2K texture from the face view (xcraft-revues/dieux/thor/tenues-1012/roi-armure/face-anthracite.png), no cape:
the cloth cape in the team colour is put back after (thornouveau-cape.py). Made ready for the game as thornouveau.py:
- welded, fitted to 4.18 high with the feet on the ground, the torso on x = 0 and y = 0; the hammer the node "marteau";
- matte, painted: no metal, roughness 1, no normal map;
- the colours put back to the board's: Meshy's n1 paint came out dark (blue-black steel, dull gold, brown skin); each
  kind of texel (the greys, the gold, the warm skin and copper) given the board's own, by rank of brightness within its
  kind, so its shading stays (board-lut.json beside the Meshy output in xcraft-revues/…/roi-armure/meshy, measured on the face view:
  per kind, its brightness at each percentile and its mean colour at each brightness);
- the helmet's eye slit lit cyan, its only light of its own;
- the marks for godrig.ts procRig: the arms' skin `_arm`, the gauntlets `_fore`, the skirt and the torso's plates `_robe`.
- the hammer the robe Thor's (the user, 10/12: « reprendre le marteau de la version d'avant (manche et masse) »: Meshy's
  head came out uneven), taken from that glb (--marteau=, its node "marteau", in this same frame and in the fist), its
  own paint copied into a free square of this atlas, its head steel grey as before (--marteau-peint keeps its own).
Usage: Blender -b --factory-startup -P thorarmure.py -- in.glb out.glb board-lut.json profil-anthracite.png
       [--marteau=thor-robe.glb] [--marteau-peint]"""
import sys, bpy, bmesh, numpy as np
from mathutils import Vector
src, dst, lutf = sys.argv[sys.argv.index("--") + 1:][:3]
TOP = 4.18
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1: bpy.ops.object.join()
o = bpy.context.view_layer.objects.active
o.parent = None
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.remove_doubles(threshold=1e-4); bpy.ops.object.mode_set(mode="OBJECT")
me = o.data
co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
lo, hi = co.min(0), co.max(0)
co = (co - [0, 0, lo[2]]) * (TOP / (hi[2] - lo[2]))
# The torso (the chest between the arms) on x = 0 and y = 0: the hammer held out in front skews the box.
chest = co[(co[:, 2] > 2.3) & (co[:, 2] < 2.9) & (np.abs(co[:, 0] - co[:, 0].mean()) < 0.3)]
co -= [(co[:, 0].min() + co[:, 0].max()) / 2, chest[:, 1].mean(), 0]
me.vertices.foreach_set("co", co.ravel()); me.update()

# Loose parts: the hammer's shaft (from the ground, all on the right hand's side, -x) and its head (above the fist).
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
part = -np.ones(len(bm.verts), dtype=np.int64); k = 0
for v in bm.verts:
    if part[v.index] >= 0: continue
    stack = [v]; part[v.index] = k
    while stack:
        x = stack.pop()
        for e in x.link_edges:
            y = e.other_vert(x)
            if part[y.index] < 0: part[y.index] = k; stack.append(y)
    k += 1
hammer = set()
for p in range(k):
    P = co[part == p]
    if P[:, 0].max() < -0.5 and (P[:, 2].min() < 0.1 or P[:, 2].min() > 3.1): hammer.add(p)
print("parts", k, "hammer parts", [(int((part == p).sum()), co[part == p].min(0).round(2).tolist(), co[part == p].max(0).round(2).tolist()) for p in hammer], flush=True)
for f in bm.faces: f.select_set(False)
for e in bm.edges: e.select_set(False)
for v in bm.verts: v.select_set(part[v.index] in hammer)
bm.select_flush(True); bm.to_mesh(me); bm.free()
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.separate(type="SELECTED"); bpy.ops.object.mode_set(mode="OBJECT")
hm = next(x for x in bpy.context.scene.objects if x.type == "MESH" and x is not o)
hm.name = "marteau"; o.name = "corps"
ARGS = sys.argv[sys.argv.index("--") + 1:]
MARTEAU = next((a.split("=", 1)[1] for a in ARGS if a.startswith("--marteau=")), None)
if MARTEAU:
    # Meshy's hammer out, the robe Thor's in, where it was (its shaft in this fist too); its old UVs kept aside to copy
    # its paint, a new UV unwrap of its own for this atlas
    def shaft_at(P, z):  # the shaft's middle at height z, on its axis from its foot to its neck
        sh = P[P[:, 2] < 3.1]; a, b = sh[sh[:, 2] < 0.6].mean(0), sh[sh[:, 2] > 2.6].mean(0)
        return a + (b - a) * (z - a[2]) / (b[2] - a[2])
    GRIP_Z = 2.4  # the fist's middle (Meshy made its hammer through it: its shaft there is where the fist closes)
    fist_at = shaft_at(np.array([v.co[:] for v in hm.data.vertices]), GRIP_Z)
    bpy.data.objects.remove(hm, do_unlink=True)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=MARTEAU)
    new = [x for x in bpy.data.objects if x not in before]
    hm = next(x for x in new if x.type == "MESH" and x.name.startswith("marteau"))
    for x in new:
        if x is not hm: bpy.data.objects.remove(x, do_unlink=True)
    hm.parent = None; hm.name = "marteau"
    bpy.ops.object.select_all(action="DESELECT"); hm.select_set(True); bpy.context.view_layer.objects.active = hm
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # (the robe's fist was 0.19 further back: its shaft passed behind this one's knuckles, the user, 10/12) moved
    # across, not up, to run through this fist where Meshy's did
    d_ = fist_at - shaft_at(np.array([v.co[:] for v in hm.data.vertices]), GRIP_Z); d_[2] = 0
    for v in hm.data.vertices: v.co += Vector(d_)
    print("hammer moved into the fist by", np.round(d_, 3).tolist(), flush=True)
    oldmat = hm.data.materials[0]
    oldimg = next(n for n in oldmat.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].links[0].from_node.image
    ow, oh = oldimg.size; opx = np.array(oldimg.pixels[:], dtype=np.float32).reshape(oh, ow, 4)
    hm.data.materials.clear(); bpy.data.materials.remove(oldmat)  # (its name "meshy" would push the body's to "meshy.001")
    hm.data.uv_layers[0].name = "old"
    nu = hm.data.uv_layers.new(name="UVMap"); hm.data.uv_layers.active = nu
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.01)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.objects.active = o
    print("hammer: the robe Thor's", len(hm.data.vertices), "vertices", flush=True)
# The helmet's wings made anew from the board's profile (the user, 10/12: « refaire toi-même de zéro les ailettes du
# casque en reprenant très exactement le relief et le détail de la vue de profil en 2D »): Meshy's wings cut off the
# helmet; each new wing the profile's own outline (the crevices between its feathers in), a slab thicker at its middle
# than at its edges and raised where the board paints it bright, its faces painted with the profile itself projected
# across: from the side it is the board. Its plane turned out from the helmet as the face view spreads them (its tips
# some 0.22 beyond the root, the board's fan); x plays no part in the profile, which stays exact.
import math
PROF = sys.argv[sys.argv.index("--") + 1:][3]
# the board's profile on the model: 0.0029867 a pixel (helmet's top over the feet), the visor's front at x 481 on y -0.301
SC, PX0, PY0, Y0 = 0.0029867, 481, 1468, -0.301
def to_y(px): return Y0 + (px - PX0) * SC
def to_z(py): return (PY0 - py) * SC
pim = bpy.data.images.load(PROF)
PW, PH = pim.size
P = np.array(pim.pixels[:], dtype=np.float32).reshape(PH, PW, 4)[::-1, :, :3]  # rows top down
mx = P.max(-1); mn = P.min(-1); sat = (mx - mn) / np.maximum(mx, 1e-6)
bg = (sat < 0.12) & (mx > 0.3) & (mx < 0.62)
# the wing's hull on the profile (pixels), the helmet's dome and neck guard left out
# (its front on the leading feather's white rim, over the dome: drawn inside it, a strip of that feather was lost, the
# user 10/12; above the dome the background trims it)
HULL = [(554, 298), (556, 280), (559, 268), (564, 250), (571, 230), (581, 210), (592, 190), (590, 175), (606, 140),
        (652, 88), (700, 52), (724, 72), (722, 140), (724, 190), (698, 262), (658, 300), (598, 307)]
yy, xx = np.mgrid[0:PH, 0:PW]
inside = np.zeros((PH, PW), bool)
n_ = len(HULL)
for i in range(n_):  # even-odd fill
    (x1, y1), (x2, y2) = HULL[i], HULL[(i + 1) % n_]
    c = ((y1 > yy) != (y2 > yy)) & (xx < (x2 - x1) * (yy - y1) / ((y2 - y1) or 1e-9) + x1)
    inside ^= c
mask = inside & ~bg
# its distance in from the outline (pixels, to 12), for the slab's taper
d = mask.astype(np.float32); cur = mask.copy()
for k_ in range(12):
    cur = cur & np.roll(cur, 1, 0) & np.roll(cur, -1, 0) & np.roll(cur, 1, 1) & np.roll(cur, -1, 1)
    d += cur
lum = P.mean(-1)
def blur(a, r):
    c_ = np.pad(a, r + 1, mode="edge").cumsum(0).cumsum(1); n2 = 2 * r + 1
    return (c_[n2:, n2:] - c_[:-n2, n2:] - c_[n2:, :-n2] + c_[:-n2, :-n2])[:PH, :PW] / n2 / n2
rel = blur(lum, 1) - blur(lum, 6)  # the ridges against their surroundings: the feathers' bright edges raised
G = 5  # grid step (pixels): some 3 000 faces for both
x0_, x1_ = min(p[0] for p in HULL) - G, max(p[0] for p in HULL) + G
y0_, y1_ = min(p[1] for p in HULL) - G, max(p[1] for p in HULL) + G
cols = np.arange(x0_, x1_ + 1, G); rows = np.arange(y0_, y1_ + 1, G)
cell = np.zeros((len(rows) - 1, len(cols) - 1), bool)
for i in range(len(rows) - 1):
    for j in range(len(cols) - 1):
        cell[i, j] = mask[rows[i]:rows[i + 1], cols[j]:cols[j + 1]].mean() > 0.5
ROOTX, RY, RZ = 0.15, to_y(573), to_z(285)  # (0.2: a gap to the helmet, face on)
# the helmet's surface under the wing (Meshy's wings left out): no part of the wing inside it, its feathers born on the
# dome as on the board (laid at x 0.15, the wing's front ran inside the helmet and was hidden, the user 10/12)
Vb = np.array([v.co[:] for v in o.data.vertices])
hv = Vb[(Vb[:, 2] > 3.2) & ~((Vb[:, 1] > -0.2) & (((Vb[:, 2] > 3.45) & (np.abs(Vb[:, 0]) > 0.2)) | ((Vb[:, 2] > 3.72) & (np.abs(Vb[:, 0]) > 0.12))))]
def place(px, py, side):
    y, z = to_y(px), to_z(py)
    near = hv[(np.abs(hv[:, 1] - y) < 0.04) & (np.abs(hv[:, 2] - z) < 0.04) & (hv[:, 0] * side > 0)]
    surf = float(np.abs(near[:, 0]).max()) + 0.03 if len(near) else 0.0
    # (a cone round the root instead: the face view's fan closed to a narrow V; flat, the far wing stands edge on in
    # one 3/4, as any flat wing would)
    out = max(0.0, 0.8 * (y - RY) - 0.05 * (z - RZ))
    return max(ROOTX + out, surf)
# the texture: the profile's wing, its box
bx0, by0, bx1, by1 = x0_ - 4, y0_ - 4, x1_ + 4, y1_ + 4
tw, th = bx1 - bx0, by1 - by0
wimg = bpy.data.images.new("thor_ailes", tw, th)
crop = np.ones((th, tw, 4), np.float32); crop[..., :3] = P[by0:by1, bx0:bx1]
# The wing's gold run out over the board's grey round it (the user, 10/12: « le dessus de l'aile paraît gris et non
# doré »): its edges and their walls sit on the outline, where the texels are the background's, or half so. Only the
# wing's texels two in from its edge kept, the rest filled ring by ring from their neighbours.
keep = mask[by0:by1, bx0:bx1].copy()
for _ in range(2):
    keep = keep & np.roll(keep, 1, 0) & np.roll(keep, -1, 0) & np.roll(keep, 1, 1) & np.roll(keep, -1, 1)
col = crop[..., :3] * keep[..., None]; w_ = keep.astype(np.float32)
for _ in range(40):
    if w_.min() > 0: break
    sc_ = sum(np.roll(np.roll(col, a_, 0), b_, 1) for a_ in (-1, 0, 1) for b_ in (-1, 0, 1))
    sw_ = sum(np.roll(np.roll(w_, a_, 0), b_, 1) for a_ in (-1, 0, 1) for b_ in (-1, 0, 1))
    grow = (w_ == 0) & (sw_ > 0)
    col[grow] = sc_[grow] / sw_[grow][:, None]; w_[grow] = 1
crop[..., :3] = np.where(keep[..., None], crop[..., :3], col)
# The board's gold as raw paint read cream under the game's sun (its leading feather near white, the user 10/12): taken
# to the body's gold (TINT below), its shadows deepened by rank the same way, the board's shine kept on top.
cg = crop[..., :3] * np.array([0.88, 0.76, 0.58], np.float32)
v_ = cg.max(-1); rk = np.argsort(np.argsort(v_.ravel())).reshape(v_.shape) / max(1, v_.size - 1)
crop[..., :3] = np.clip(cg * (0.7 + 0.3 * rk ** 0.8)[..., None], 0, 1)
wimg.pixels.foreach_set(crop[::-1].ravel()); wimg.pack()
wm = bpy.data.materials.new("ailes"); wm.use_nodes = True
wb = wm.node_tree.nodes["Principled BSDF"]
wb.inputs["Metallic"].default_value = 0.0; wb.inputs["Roughness"].default_value = 1.0
wt = wm.node_tree.nodes.new("ShaderNodeTexImage"); wt.image = wimg
wm.node_tree.links.new(wt.outputs["Color"], wb.inputs["Base Color"])
def uvof(px, py): return ((px - bx0) / tw, 1 - (py - by0) / th)
# The walls (the slab's edges) on one texel of the wing's own mid gold, deep inside it: on the outline's texels they
# took the board's grey, then its feathers' white rim (the user, 10/12: « le dessus de l'aile paraît gris »).
deep = mask.copy()
for _ in range(6):
    deep = deep & np.roll(deep, 1, 0) & np.roll(deep, -1, 0) & np.roll(deep, 1, 1) & np.roll(deep, -1, 1)
dy_, dx_ = np.nonzero(deep)
dc = P[dy_, dx_]; med = np.median(dc, 0)
k_ = int(np.argmin(((dc - med) ** 2).sum(-1)))
GOLD_PX = (float(dx_[k_]) + 0.5, float(dy_[k_]) + 0.5)
print("wing wall gold", np.round(P[dy_[k_], dx_[k_]], 3).tolist(), "at", GOLD_PX, flush=True)
bm = bmesh.new(); uvl = bm.loops.layers.uv.new("UVMap")
# the outline's vertices drawn onto the board's edge (the mask half way), off the grid's steps
ms = blur(mask.astype(np.float32), 2)
def snap(px, py):
    x, y = float(px), float(py)
    for _ in range(8):
        cx, cy = int(min(PW - 2, max(1, round(x)))), int(min(PH - 2, max(1, round(y))))
        gx, gy = (ms[cy, cx + 1] - ms[cy, cx - 1]) / 2, (ms[cy + 1, cx] - ms[cy - 1, cx]) / 2
        g2 = gx * gx + gy * gy
        if g2 < 1e-6: break
        st = (0.5 - ms[cy, cx]) / g2
        dx, dy = st * gx, st * gy
        n = math.hypot(dx, dy)
        if n > 1.5: dx, dy = dx * 1.5 / n, dy * 1.5 / n
        x, y = x + dx, y + dy
    return x, y
def edge(i, j):  # a grid corner with a cell out beside it
    cs = [(i - 1, j - 1), (i - 1, j), (i, j - 1), (i, j)]
    return any(not (0 <= a < cell.shape[0] and 0 <= b < cell.shape[1] and cell[a, b]) for a, b in cs)
def wing(side):
    T0, TR = 0.022, 0.009  # half thickness at its middle; relief
    front, back, pix = {}, {}, {}
    def vert(i, j):
        if (i, j) in front: return front[(i, j)], back[(i, j)]
        px, py = (snap(cols[j], rows[i]) if edge(i, j) else (cols[j], rows[i]))
        cy, cx = int(min(PH - 1, round(py))), int(min(PW - 1, round(px)))
        t = T0 * (0.35 + 0.65 * min(1.0, d[cy, cx] / 8)) + TR * float(np.clip(rel[cy, cx] * 6, -1, 1))
        x = place(px, py, side)
        y, z = to_y(px), to_z(py)
        f = bm.verts.new((side * (x + t), y, z)); b_ = bm.verts.new((side * (x - t * 0.6), y, z))
        front[(i, j)], back[(i, j)] = f, b_
        pix[(i, j)] = (px, py)
        return f, b_
    def face(vs, pts):
        if side < 0: vs, pts = vs[::-1], pts[::-1]
        try: fc = bm.faces.new(vs)
        except ValueError: return
        fc.material_index = 0
        for l, p in zip(fc.loops, pts): l[uvl].uv = uvof(*p)
    for i in range(cell.shape[0]):
        for j in range(cell.shape[1]):
            if not cell[i, j]: continue
            q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            F = [vert(*c_)[0] for c_ in q]; B = [vert(*c_)[1] for c_ in q]
            pts = [pix[c_] for c_ in q]
            face(F[::-1], pts[::-1]); face(B, pts)
            # walls where the next cell is out
            for (a, b), (c_, e) in (((0, 1), (-1, 0)), ((1, 2), (0, 1)), ((2, 3), (1, 0)), ((3, 0), (0, -1))):
                ni, nj = i + c_, j + e
                if 0 <= ni < cell.shape[0] and 0 <= nj < cell.shape[1] and cell[ni, nj]: continue
                face([F[a], F[b], B[b], B[a]][::-1], [GOLD_PX] * 4)
wing(1); wing(-1)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
wme = bpy.data.meshes.new("ailes"); bm.to_mesh(wme); bm.free()
wme.materials.append(wm)
wo = bpy.data.objects.new("ailes", wme); bpy.context.scene.collection.objects.link(wo)
for pl in wme.polygons: pl.use_smooth = True
# Meshy's wings off the helmet: beyond its sides (|x| 0.2, the face view's helmet), above 3.45, behind its visor
bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
gone = [v for v in bm.verts if v.co.y > -0.2 and ((v.co.z > 3.45 and abs(v.co.x) > 0.2) or (v.co.z > 3.72 and abs(v.co.x) > 0.12))]  # (their roots up over the dome too)
rim = {n for v in gone for e in v.link_edges for n in e.verts} - set(gone)
bmesh.ops.delete(bm, geom=gone, context="VERTS")
# their roots left a hole in each side of the dome, ringed with their torn stubs (user, 10/12). Per side: the dome round the
# hole fitted with a sphere, the faces off it (stubs) cleared, the hole filled with a fan of rings laid on that sphere, each
# new face taking the UV of the nearest gold dome corner.
uvd = bm.loops.layers.uv.active
bimg = next(n for n in o.data.materials[0].node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].links[0].from_node.image
bw, bh = bimg.size; bpx = np.array(bimg.pixels[:], dtype=np.float32).reshape(bh, bw, 4)
def gold(uv):  # gold there and 3 texels round (deep in a gold island: its paint not filtered in from its neighbours')
    for dy in (-3, 0, 3):
        for dx in (-3, 0, 3):
            c = bpx[min(bh - 1, max(0, int(uv[1] * bh) + dy)), min(bw - 1, max(0, int(uv[0] * bw) + dx))]
            if not (c[0] > 0.35 and c[0] > c[1] > c[2] * 1.3): return False
    return True
def fit(P, N):  # the dome as a height field over the ring's mean plane: h(u, v) quadratic
    o_ = P.mean(0); n_ = N.mean(0); n_ /= np.linalg.norm(n_)
    u_ = np.cross(n_, [0, 0, 1.0]); u_ /= np.linalg.norm(u_); v_ = np.cross(n_, u_)
    def uvh(Q): d = Q - o_; return d @ u_, d @ v_, d @ n_
    def A(u, v): return np.c_[np.ones_like(u), u, v, u * u, u * v, v * v]
    u, v, hh = uvh(P); k_ = np.linalg.lstsq(A(u, v), hh, rcond=None)[0]
    def onto(Q):  # Q (n, 3) moved along n_ onto the field
        u, v, hh = uvh(Q); return Q + np.outer(A(u, v) @ k_ - hh, n_)
    def off(Q): u, v, hh = uvh(Q); return hh - A(u, v) @ k_
    return onto, off, n_
patched = 0
for side in (-1, 1):
    # (the +x one was already open in Meshy's mesh, not only where its wing was cut)
    hole = {v for e in bm.edges if e.is_boundary for v in e.verts if 3.4 < v.co.z < 3.8 and 0.08 < v.co.x * side < 0.3
            and v.co.y > -0.12}
    print("helmet hole", side, "rim", len(hole), flush=True)
    if not hole: continue
    hc = np.mean([v.co[:] for v in hole], 0); print("  centre", np.round(hc, 3).tolist(), flush=True)
    rv = [v for v in bm.verts if 0.11 < np.linalg.norm(np.array(v.co[:]) - hc) < 0.2 and v.co.z > 3.4 and v.co.y > -0.15
          and v.co.x * side > 0 and v.link_faces]
    RV, RN = np.array([v.co[:] for v in rv]), np.array([v.normal[:] for v in rv])
    keep_ = np.ones(len(RV), bool)
    for _ in range(4):  # the ring holds the stubs' and a tunnel's corners too: refit on the outer dome alone
        onto, off, n_ = fit(RV[keep_], RN[keep_])
        sg = 1 if np.dot(n_, hc - [0, 0, 3.55]) > 0 else -1
        keep_ = sg * off(RV) > -0.008
        keep_ &= np.abs(off(RV)) < 0.02
    print("  dome ring", int(keep_.sum()), "of", len(RV), flush=True)
    if np.dot(n_, hc - [0, 0, 3.55]) < 0: n_ = -n_
    for _ in range(4):  # stubs: faces near the hole off the dome or not facing out
        bad = []
        for f in bm.faces:
            m = np.array(f.calc_center_median()[:])
            if np.linalg.norm(m - hc) > 0.16 or m[1] < -0.12: continue
            if abs(off(m[None])[0]) > 0.012 or abs(np.dot(n_, f.normal[:])) < 0.6: bad.append(f)
        if not bad: break
        bmesh.ops.delete(bm, geom=bad, context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    for _ in range(12):  # each open loop there (the hole pinches into two)
      near = [e for e in bm.edges if e.is_boundary and np.linalg.norm(np.array(((e.verts[0].co + e.verts[1].co) / 2)[:]) - hc) < 0.2]
      if not near: break
      edges = {near[0]}; grow = [near[0]]
      while grow:  # the whole open loop
          for x in grow.pop().verts:
              for e in x.link_edges:
                  if e.is_boundary and e not in edges: edges.add(e); grow.append(e)
      edges = list(edges)
      pinch = {v for e in edges for v in e.verts if sum(x.is_boundary for x in v.link_edges) > 2}
      if pinch:  # two loops touching at a corner: the faces round it cleared, one loop left
          bmesh.ops.delete(bm, geom=list({f for v in pinch for f in v.link_faces}), context="FACES")
          bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
          continue
      # the loop in order, then rings drawn in from it to its middle, laid on the dome
      loop = [edges[0].verts[0]]; prev = None
      while True:
          e = next(e for e in loop[-1].link_edges if e.is_boundary and e in edges and e.other_vert(loop[-1]) is not prev)
          nxt = e.other_vert(loop[-1])
          if nxt is loop[0]: break
          prev = loop[-1]; loop.append(nxt)
      print("  loop", len(loop), "of", len(edges), flush=True)
      if len(loop) != len(edges): break
      # the loop (stubs' torn edge, off the dome) and the dome round it eased onto the field, fully at the loop
      L0 = np.array([v.co[:] for v in loop])
      for v in bm.verts:
          if v in loop or (v.link_faces and np.dot(v.normal[:], n_) > 0.3):
              d = np.sqrt(((L0 - np.array(v.co[:])) ** 2).sum(1)).min()
              if d < 0.05:
                  w_ = 1 - d / 0.05; q = np.array(v.co[:]); v.co = Vector(q + w_ * (onto(q[None])[0] - q))
      B = np.array([v.co[:] for v in loop]); c0 = onto(B.mean(0)[None])[0]
      K = 5; rings = [loop]
      for k in range(1, K):
          t = k / K
          rings.append([bm.verts.new(onto(((1 - t) * B[i] + t * c0)[None])[0]) for i in range(len(loop))])
      cv = bm.verts.new(c0)
      filled = []
      for k in range(K - 1):
          a_, b_ = rings[k], rings[k + 1]
          for i in range(len(loop)):
              j = (i + 1) % len(loop); filled.append(bm.faces.new((a_[i], a_[j], b_[j], b_[i])))
      for i in range(len(loop)): filled.append(bm.faces.new((rings[-1][i], rings[-1][(i + 1) % len(loop)], cv)))
      bm.normal_update()
      ref = [(np.array(l.vert.co[:]), l[uvd].uv.copy()) for f in bm.faces if f not in filled for l in f.loops
             if np.linalg.norm(np.array(l.vert.co[:]) - hc) < 0.22 and gold(l[uvd].uv)
             and f.calc_center_median().y > -0.09]  # (not the visor's: its texels go to the eye slit, cyan)
      RP = np.array([r[0] for r in ref])
      for f in filled:
          if np.dot(f.normal[:], n_) < 0: f.normal_flip()
          # one texel a face (its corners' own nearest would span the atlas between islands and paint over other parts)
          uv_ = ref[int(np.argmin(((RP - np.array(f.calc_center_median()[:])) ** 2).sum(1)))][1]
          for l in f.loops: l[uvd].uv = uv_.copy()
          f.smooth = True
      patched += len(filled)
      print("  patch faces", len(filled), flush=True)
bm.to_mesh(o.data); bm.free(); o.data.update()
print("wing faces", len(wme.polygons), "old wing vertices cut", len(gone), flush=True)
H = np.array([v.co[:] for v in hm.data.vertices])
shaft = H[H[:, 2] < 3.1]
# its axis from the middle of its foot to the middle of its top (a fit over its vertices leant to its rings' dense ends)
foot, neck = shaft[shaft[:, 2] < 0.6].mean(0), shaft[shaft[:, 2] > 2.6].mean(0)
axis = (neck - foot) / np.linalg.norm(neck - foot)
head = H[H[:, 2] > 3.15]
print("shaft axis (game frame)", np.round([axis[0], axis[2], -axis[1]], 3).tolist(), "head along it", round(float((head @ axis).max() - (head @ axis).min()), 3), flush=True)

# The painted matte finish, the runes' emissive map.
mat = o.data.materials[0]
mat.name = "meshy"
nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
for name in ("Normal", "Metallic", "Roughness"):
    for l in list(bsdf.inputs[name].links): nt.links.remove(l)
bsdf.inputs["Metallic"].default_value = 0.0
bsdf.inputs["Roughness"].default_value = 1.0
img = bsdf.inputs["Base Color"].links[0].from_node.image
w, h = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)

def raster(ob, keep, at=None, nrm=None):
    """The texels under the UV triangles of `ob`'s faces where keep(face centre) holds, a texel wider all round; `at`
    (h, w, 3), if given, takes each texel's place on the mesh, `nrm` its smooth normal there."""
    m = np.zeros((h, w), dtype=bool)
    co = ob.data.vertices
    uvl = ob.data.uv_layers.active.data
    for f in ob.data.polygons:
        if not keep(f.center): continue
        t = np.array([uvl[i].uv[:] for i in f.loop_indices]) * [w, h]
        for k in range(1, len(t) - 1):
            a, b_, c = t[0], t[k], t[k + 1]
            x0, x1 = int(max(0, min(a[0], b_[0], c[0]) - 2)), int(min(w - 1, max(a[0], b_[0], c[0]) + 2))
            y0, y1 = int(max(0, min(a[1], b_[1], c[1]) - 2)), int(min(h - 1, max(a[1], b_[1], c[1]) + 2))
            if x1 < x0 or y1 < y0: continue
            yy, xx = np.mgrid[y0:y1 + 1, x0:x1 + 1] + 0.5
            d = (b_[1] - c[1]) * (a[0] - c[0]) + (c[0] - b_[0]) * (a[1] - c[1])
            if abs(d) < 1e-9: continue
            l1 = ((b_[1] - c[1]) * (xx - c[0]) + (c[0] - b_[0]) * (yy - c[1])) / d
            l2 = ((c[1] - a[1]) * (xx - c[0]) + (a[0] - c[0]) * (yy - c[1])) / d
            e = 1.5 / max(1.0, np.ptp(t[:, 0]), np.ptp(t[:, 1]))  # a texel and a half past each edge
            inside = (l1 > -e) & (l2 > -e) & (1 - l1 - l2 > -e)
            m[y0:y1 + 1, x0:x1 + 1] |= inside
            if at is not None or nrm is not None:
                vi = [ob.data.loops[i].vertex_index for i in f.loop_indices]
                tri = (0, k, k + 1)
            if at is not None:
                pa, pb, pc = (np.array(co[vi[j]].co[:]) for j in tri)
                pos = l1[..., None] * pa + l2[..., None] * pb + (1 - l1 - l2)[..., None] * pc
                at[y0:y1 + 1, x0:x1 + 1][inside] = pos[inside]
            if nrm is not None:
                na, nb, nc = (np.array(co[vi[j]].normal[:]) for j in tri)
                nn = l1[..., None] * na + l2[..., None] * nb + (1 - l1 - l2)[..., None] * nc
                nrm[y0:y1 + 1, x0:x1 + 1][inside] = nn[inside]
    return m
def box(m, rad):  # share of the square of side 2 rad + 1 round each texel where m holds
    c = np.pad(m.astype(np.float32), rad + 1).cumsum(0).cumsum(1)
    n = 2 * rad + 1
    return (c[n:, n:] - c[:-n, n:] - c[n:, :-n] + c[:-n, :-n])[:h, :w] / n / n

# The board's colours, kind by kind.
import json, colorsys
lut = json.load(open(lutf))
rgb = px[..., :3]
hsv = np.array(np.vectorize(colorsys.rgb_to_hsv, otypes=[float, float, float])(rgb[..., 0], rgb[..., 1], rgb[..., 2])).transpose(1, 2, 0)
hue, sat, val = hsv[..., 0] * 360, hsv[..., 1], hsv[..., 2]
used = raster(o, lambda c: True) | (raster(hm, lambda c: True) if not MARTEAU else False)  # (its paint its own: below)
kinds = {
    # (the skirt's cloth came out navy; a few gauntlet texels olive, left raw and green in the palm, the user, 10/12)
    "neutral": used & ((sat < 0.3) | ((hue >= 60) & (hue < 280))),
    "gold": used & (sat >= 0.3) & (hue >= 28) & (hue < 60),
    "warm": used & (sat >= 0.3) & ((hue < 28) | (hue >= 340)),
}
for k, m in kinds.items():
    L = lut[k]
    v = val[m]
    # rank within the kind -> the board's brightness at that rank -> the board's colour at that brightness
    r = np.argsort(np.argsort(v)) / max(1, len(v) - 1)
    nv = np.interp(r, np.linspace(0, 1, 101), L["q"])
    bins = np.array([c if c else [np.nan] * 3 for c in L["lut"]], dtype=np.float64)
    ok = ~np.isnan(bins[:, 0]); centre = (np.arange(32) + 0.5) / 32
    col = np.stack([np.interp(nv, centre[ok], bins[ok, j]) for j in range(3)], -1)
    # the board's mean colour at that brightness, scaled to the brightness itself
    col *= (nv / np.maximum(col.max(-1), 1e-3))[:, None]
    rgb[m] = np.clip(col, 0, 1)
    print(k, int(m.sum()), "texels", "mean before", np.round(px[..., :3][m].mean(0), 3).tolist() if False else "", "after", np.round(rgb[m].mean(0), 3).tolist(), "board v median", round(L["q"][50], 2), flush=True)
# Under the game's sun the board's gold read lemon and its steel a pale lavender (film, 10/12): the gold taken toward
# amber, the greys darker and warmer.
# Then (the vigie, 10/12: « l'or se lit jaune vif, la planche montre un or bronze plus sombre ») the gold taken
# further to bronze and its shadows deepened by rank, as the board's dark edges.
TINT = {"gold": [0.88, 0.76, 0.58], "neutral": [0.64, 0.64, 0.6], "warm": [0.95, 0.88, 0.8]}
for k, m in kinds.items():
    rgb[m] = np.clip(rgb[m] * TINT[k], 0, 1)
    if k == "gold":
        v = rgb[m].max(-1); r = np.argsort(np.argsort(v)) / max(1, len(v) - 1)
        rgb[m] = rgb[m] * (0.45 + 0.55 * r ** 0.8)[:, None]
# The board's shine painted in (the user, 10/12: « est-ce possible de "peindre" la brillance que l'on a sur le
# modèle ? »): the matte texture lit as the board is, from above, front and his right, a bright streak where a
# curve faces the light and its gold darkening to brown where it turns away; the game's light then falls on that.
P_ = np.full((h, w, 3), np.nan, dtype=np.float32); N_ = np.zeros((h, w, 3), dtype=np.float32)
raster(o, lambda c: True, P_, N_)
if not MARTEAU: raster(hm, lambda c: True, P_, N_)
N_ /= np.maximum(np.linalg.norm(N_, axis=-1, keepdims=True), 1e-6)
Ld = np.array([-0.45, -0.55, 0.7]); Ld /= np.linalg.norm(Ld)  # Blender frame: front -y, up z, his right -x
Vd = np.array([0.0, -0.75, 0.66]); Vd /= np.linalg.norm(Vd)  # the game's camera, from the front and above
Hd = (Ld + Vd) / np.linalg.norm(Ld + Vd)
lam = np.clip(N_ @ Ld, 0, 1); spec = np.clip(N_ @ Hd, 0, 1)
g = kinds["gold"] & (np.abs(N_).sum(-1) > 0.5)
shade = 0.62 + 0.55 * lam[g]
rgb[g] = rgb[g] * shade[:, None]
rgb[g] = rgb[g] + (spec[g] ** 18 * 0.55)[:, None] * np.array([1.0, 0.86, 0.55])  # the streak, pale gold
rgb[g] = rgb[g] + (spec[g] ** 60 * 0.35)[:, None]  # its white heart
rgb[g] = np.clip(rgb[g], 0, 1)
print("gold texels shone", int(g.sum()), "mean", np.round(rgb[g].mean(0), 3).tolist(), flush=True)
# The hammer's head: the board's light grey steel, its lavender cast taken out and its bevels darkened (the vigie,
# 10/12: pale and lilac under the aura, it still read as ice), lit the same way, a cold streak on its faces.
hh = (raster(hm, lambda c: c.z > 3.12) & used) if not MARTEAU else np.zeros((h, w), bool)  # (its own image: below)
v = rgb[hh].mean(-1)
r = np.argsort(np.argsort(v)) / max(1, len(v) - 1)
grey = 0.15 + 0.3 * r ** 1.3  # (0.28 to 0.7: white as chalk under the game's sun)
nh = N_[hh]; lh = np.clip(nh @ Ld, 0, 1); sh = np.clip(nh @ Hd, 0, 1)
grey = grey * (0.65 + 0.4 * lh) + sh ** 24 * 0.15
rgb[hh] = np.clip(grey[:, None] * np.array([0.98, 0.99, 1.0]), 0, 1)
print("hammer head texels", int(hh.sum()), "mean", np.round(rgb[hh].mean(0), 3).tolist(), flush=True)
px[..., :3] = rgb
img.pixels.foreach_set(px.ravel()); img.pack()
if MARTEAU:
    # The robe Thor's hammer on a material and an image of its own (the wings' way: this atlas has no room left to hold
    # it sharp): its own paint copied texel by texel from its old UVs, bled past its islands' edges; its head the
    # steel grey above, by its texels' own place and normal (--marteau-peint: its own paint kept, for the comparison).
    S_ = 1024
    new_uv, old_uv = hm.data.uv_layers["UVMap"].data, hm.data.uv_layers["old"].data
    hrgb = np.zeros((S_, S_, 3), np.float32); got = np.zeros((S_, S_), bool)
    hP = np.zeros((S_, S_, 3), np.float32); hN = np.zeros((S_, S_, 3), np.float32)
    hv = hm.data.vertices
    for f in hm.data.polygons:
        t = np.array([new_uv[i].uv[:] for i in f.loop_indices]) * S_
        q = np.array([old_uv[i].uv[:] for i in f.loop_indices])
        vp = np.array([hv[hm.data.loops[i].vertex_index].co[:] for i in f.loop_indices])
        vn = np.array([hv[hm.data.loops[i].vertex_index].normal[:] for i in f.loop_indices])
        for k_ in range(1, len(t) - 1):
            ix = (0, k_, k_ + 1); A_, B2, C_ = t[0], t[k_], t[k_ + 1]
            xa, xb = int(max(0, min(A_[0], B2[0], C_[0]) - 1)), int(min(S_ - 1, max(A_[0], B2[0], C_[0]) + 1))
            ya, yb = int(max(0, min(A_[1], B2[1], C_[1]) - 1)), int(min(S_ - 1, max(A_[1], B2[1], C_[1]) + 1))
            den = (B2[1] - C_[1]) * (A_[0] - C_[0]) + (C_[0] - B2[0]) * (A_[1] - C_[1])
            if abs(den) < 1e-9 or xb < xa or yb < ya: continue
            yy, xx = np.mgrid[ya:yb + 1, xa:xb + 1] + 0.5
            l1 = ((B2[1] - C_[1]) * (xx - C_[0]) + (C_[0] - B2[0]) * (yy - C_[1])) / den
            l2 = ((C_[1] - A_[1]) * (xx - C_[0]) + (A_[0] - C_[0]) * (yy - C_[1])) / den
            L_ = np.stack([l1, l2, 1 - l1 - l2], -1)
            ins = (L_ >= -0.05).all(-1)
            Li = L_[ins]
            ou = Li @ q[list(ix)]
            ox = np.clip((ou[:, 0] * ow).astype(int), 0, ow - 1); oy = np.clip((ou[:, 1] * oh).astype(int), 0, oh - 1)
            hrgb[ya:yb + 1, xa:xb + 1][ins] = opx[oy, ox, :3]; got[ya:yb + 1, xa:xb + 1][ins] = True
            hP[ya:yb + 1, xa:xb + 1][ins] = Li @ vp[list(ix)]; hN[ya:yb + 1, xa:xb + 1][ins] = Li @ vn[list(ix)]
    painted = got.copy()
    for _ in range(6):
        grow_ = ~got & (np.roll(got, 1, 0) | np.roll(got, -1, 0) | np.roll(got, 1, 1) | np.roll(got, -1, 1))
        acc = np.zeros((S_, S_, 3), np.float32); cnt = np.zeros((S_, S_), np.float32)
        for ax_, d_ in ((0, 1), (0, -1), (1, 1), (1, -1)):
            gg = np.roll(got, d_, ax_); acc += np.roll(hrgb, d_, ax_) * gg[..., None]; cnt += gg
        hrgb[grow_] = acc[grow_] / cnt[grow_][:, None]; got |= grow_
    hh2 = painted & (hP[..., 2] > 3.12)
    if "--marteau-peint" not in ARGS and hh2.any():
        nh = hN[hh2] / np.maximum(np.linalg.norm(hN[hh2], axis=-1, keepdims=True), 1e-6)
        v = hrgb[hh2].mean(-1); r = np.argsort(np.argsort(v)) / max(1, len(v) - 1)
        grey = (0.15 + 0.3 * r ** 1.3) * (0.65 + 0.4 * np.clip(nh @ Ld, 0, 1)) + np.clip(nh @ Hd, 0, 1) ** 24 * 0.15
        hrgb[hh2] = np.clip(grey[:, None] * np.array([0.98, 0.99, 1.0]), 0, 1)
    print("hammer texels", int(painted.sum()), "head", int(hh2.sum()), "mean", np.round(hrgb[hh2].mean(0), 3).tolist(), flush=True)
    himg = bpy.data.images.new("thor_marteau", S_, S_)
    himg.pixels.foreach_set(np.concatenate([hrgb, np.ones((S_, S_, 1), np.float32)], -1).ravel()); himg.pack()
    hmat = bpy.data.materials.new("marteau"); hmat.use_nodes = True
    hb = next(n for n in hmat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    ht = hmat.node_tree.nodes.new("ShaderNodeTexImage"); ht.image = himg
    hmat.node_tree.links.new(ht.outputs["Color"], hb.inputs["Base Color"])
    hb.inputs["Metallic"].default_value = 0.0; hb.inputs["Roughness"].default_value = 1.0
    hm.data.materials.clear(); hm.data.materials.append(hmat)
    hm.data.uv_layers.remove(hm.data.uv_layers["old"])
em = np.zeros_like(px); em[..., 3] = 1
at2 = np.full((h, w, 3), np.nan, dtype=np.float32)
# (its front only: past y -0.115 the helmet's flank under the wing's root was taken for the slit, cyan, the user, 10/12)
# (and not its cheeks' inner walls, facing sideways: seen from the side they showed cyan, the user, 10/12)
SN = {f.center[:]: abs(f.normal.x) for f in o.data.polygons}
hf = raster(o, lambda c: c.y < -0.115 and c.z > 3.2 and abs(c.x) < 0.3 and SN[c[:]] < 0.5, at2)
cheek = raster(o, lambda c: c.y < -0.115 and c.z > 3.2 and abs(c.x) < 0.3 and SN[c[:]] >= 0.5)
# (the slit's opening: whatever is not the helmet's gold there, the face's shadowed skin inside it included)
pr, pg, pb = px[..., 0], px[..., 1], px[..., 2]
helmgold = (pr > 0.5) & (pg > 0.3) & (pr - pb > 0.3) & (pg - pb > 0.12)
slit = hf & ~helmgold & (at2[..., 2] > 3.3) & (at2[..., 2] < 3.66) & (np.abs(at2[..., 0] - 0.07) < 0.17)
sz = at2[slit][:, 2]
print("eye slit texels", int(slit.sum()), "height", np.round(np.percentile(sz, [2, 50, 98]), 2).tolist() if len(sz) else None, flush=True)
if len(sz):
    top = np.percentile(sz, 98)
    bar = slit & (at2[..., 2] > top - 0.1)
    cyan = np.array([0.25, 0.9, 1.0])
    em[slit, :3] = cyan * 0.35  # its stem dim, as on the board: the bar across the eyes lit
    em[bar, :3] = cyan
    ring = (box(bar, 7) > 0) & ~slit & hf
    em[ring, :3] = np.maximum(em[ring, :3], cyan * 0.35)
    em[bar, :3] = cyan * 1.3
    px[slit, :3] = [0.05, 0.2, 0.26]
    px[bar, :3] = [0.3, 0.85, 0.95]
# The helmet's flanks behind the visor gold and unlit (the user, 10/12: « on voit encore du cyan » under the wing's root):
# their texels sit by the slit's in the atlas, its glow's spread and linear filtering reached them, some were dark.
flank = raster(o, lambda c: c.z > 3.33 and c.y > -0.1 and 0.12 < abs(c.x) < 0.32)
fl = (flank | cheek) & ~slit
em[(box(fl, 2) > 0) & ~slit, :3] = 0
dull = fl & ~helmgold
hg = raster(o, lambda c: c.z > 3.33 and abs(c.x) < 0.32) & helmgold
gc = np.median(px[hg, :3], 0)
lf = np.clip(N_[dull] @ Ld, 0, 1)
px[dull, :3] = np.clip(gc[None] * (0.75 + 0.45 * lf)[:, None], 0, 1)
print("helmet flank texels", int(fl.sum()), "dull ones gilded", int(dull.sum()), "gold", np.round(gc, 3).tolist(), flush=True)
img.pixels.foreach_set(px.ravel()); img.pack()
ei = bpy.data.images.new("thor_eyes", w, h); ei.pixels.foreach_set(em.ravel()); ei.pack()
tn = nt.nodes.new("ShaderNodeTexImage"); tn.image = ei
tn.interpolation = "Linear"
uvn = bsdf.inputs["Base Color"].links[0].from_node.inputs["Vector"].links
if uvn: nt.links.new(uvn[0].from_socket, tn.inputs["Vector"])
nt.links.new(tn.outputs["Color"], bsdf.inputs["Emission Color"])
bsdf.inputs["Emission Strength"].default_value = 1.0


# The body's marks (godrig.ts procRig): the arms' skin whole on them, the gauntlets whole on the forearms, the skirt
# and the torso's plates kept off the arms (the pauldrons left to the arms, as the cut |x| > 0.45 gives them).
me = o.data
V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3)
uv = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
lv = np.empty(len(me.loops), dtype=np.int64); me.loops.foreach_get("vertex_index", lv)
li = (np.clip((uv[:, 1] * h).astype(int), 0, h - 1), np.clip((uv[:, 0] * w).astype(int), 0, w - 1))
def per_vertex(mask):
    out = np.zeros(len(V), dtype=bool); out[lv[mask]] = True; return out
skin = per_vertex(kinds["warm"][li])
# (orange-leaning gold on the skirt and belt reads as warm too: within the skirt's width below the armpits it is
# trim, not skin, and stays on the skirt; left to the arm, it stretched up to the fist in a gold flap, the vigie 10/12)
skin &= (np.abs(V[:, 0]) > 0.6) | (V[:, 2] > 2.3)
# the gauntlets beyond |x| HAND: the skirt reaches |x| 0.5 below the belt
LIMB, HAND, ELBOW = 0.45, 0.6, 2.6
limb = (np.abs(V[:, 0]) > LIMB) & (V[:, 2] > 1.6) & (V[:, 2] < 3.1)
# Marked part by part (Meshy's smart topology comes in loose parts): a gauntlet's inner side, within |x| HAND, marked
# with the skirt stayed with the torso as the arm rose and stretched in a dark band and a gold blade (the vigie, 10/12).
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
lab = -np.ones(len(V), dtype=np.int64); n = 0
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
cen = np.stack([np.bincount(lab, V[:, j], n) for j in range(3)], -1) / np.bincount(lab, minlength=n)[:, None]
pc = cen[lab]
gaunt = (np.abs(pc[:, 0]) > HAND) & (pc[:, 2] > 1.5) & (pc[:, 2] < ELBOW + 0.1)
onarm = (np.abs(pc[:, 0]) > LIMB) & (pc[:, 2] >= ELBOW + 0.1) & (pc[:, 2] < 3.3)  # the pauldrons and upper arms
# the arms' skin whole on them, their inner side too: the torso is all armour, so bare skin out past |x| 0.36 at the
# arms' height is the arm's (left on the torso, it hung from the raised arm to the belt in dark strands, the vigie 10/12)
arm = (skin & (np.abs(V[:, 0]) > 0.36) & (V[:, 2] > 1.6) & (V[:, 2] < 3.1)).astype(np.float32)
fore = (gaunt & ~skin).astype(np.float32)
# (the skirt and torso's plates by their part's centre as well as their place: the gauntlets' and pauldrons' parts kept whole)
robe = (~skin & ~gaunt & ~onarm & (pc[:, 2] > 0.4) & (pc[:, 2] < 3.05) & ((np.abs(pc[:, 0]) < HAND) | (pc[:, 2] < 1.6))
        & (V[:, 2] > 0.4) & (V[:, 2] < 3.05) & ((np.abs(V[:, 0]) < HAND) | (V[:, 2] < 1.6))).astype(np.float32)
print("parts", n, "gauntlet parts", len(np.unique(lab[gaunt])), "arm parts", len(np.unique(lab[onarm])), flush=True)
me.attributes.new("_robe", "FLOAT", "POINT").data.foreach_set("value", robe)
me.attributes.new("_arm", "FLOAT", "POINT").data.foreach_set("value", arm)
me.attributes.new("_fore", "FLOAT", "POINT").data.foreach_set("value", fore)
print("robe", int(robe.sum()), "arm skin", int(arm.sum()), "gauntlets", int(fore.sum()), "of", len(V), flush=True)
for z0 in np.arange(0.2, 3.3, 0.2):
    b = V[(V[:, 2] >= z0) & (V[:, 2] < z0 + 0.2)]
    print("band", round(float(z0), 1), "x", np.round(np.percentile(b[:, 0], [0, 100]), 2).tolist() if len(b) else None, flush=True)
def at(sel): P = V[sel]; return np.round([P[:, 0].mean(), P[:, 2].mean(), -P[:, 1].mean()], 2).tolist() if sel.any() else None
print("right fist", at(limb & (V[:, 0] < 0) & (V[:, 2] < 2.5) & (V[:, 1] < -0.2)), "left hand", at(limb & (V[:, 0] > 0) & (V[:, 2] < 2.0)),
      "right elbow", at(limb & (V[:, 0] < 0) & (np.abs(V[:, 2] - ELBOW) < 0.06)), "left elbow", at(limb & (V[:, 0] > 0) & (np.abs(V[:, 2] - ELBOW) < 0.06)), flush=True)
print("body faces", len(me.polygons), "hammer faces", len(hm.data.polygons), flush=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=88,
                          export_apply=True, export_attributes=True)
print("->", dst)
