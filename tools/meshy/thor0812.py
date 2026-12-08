"""Thor of 08/12: Meshy 7.1 multi-image from four views redrawn on the validated v3 (xcraft-revues/dieux/thor/meshy-2d-0812:
face, 3/4, profile, back; meshy-7 4K texture with PBR), its decorations (helmet, collar, belt, cuffs, carved shaft) in
the mesh and texture at once. Made ready for the game as thordavid.py made the 05/12 one:
- Meshy's split vertices welded first (its seams left cracks once decimated: the robe's small dark spots), fitted to
  the v3's box (4.18 high, feet on the ground) so the rig's grip, hands and elbows (godrig.ts RIGS.thor) fall where
  they were;
- the hammer (head, gold ring, shaft) split off at 150 000 faces as its own node "marteau", bound whole to arm 1: the
  shaft's axis fitted to its wood, its faces near that axis (round the fist only the wood: the fingers and cuff stay)
  and the head's block above it; then each part rid of its loose crumbs (bits of the other left behind, flying in
  game) and decimated on its own, the body to 38 000 faces, the hammer to 4 000 so its shaft stays a clean round;
- the shaft rebuilt as a clean round from the ground into the gold ring (Meshy's was torn at the fist and the foot by
  the cut), its carving Meshy's unrolled into a strip added on top of the atlas, so it is whole when it slides in the
  hand and shows no seam of Meshy's islands;
- base colour 4096 px, metallic and roughness kept (Thor is OWN_METAL: his gold is metal by its own map), normal map
  dropped; the hammer's dark steel brought to a neutral slate and its pale edge greyed, out of the team mask;
- the cape marked `_cape` (1 on its blue texels) and the gold cuffs `_fore` (1), which the rig puts whole on the
  forearm: Meshy's cuffs stand wider than the rig's forearm reach, and half on the upper arm they twisted as he struck.
- the robe and its gold marked `_robe` (1), kept off the arms, and the arms' skin `_arm` (1), whole on them.
Usage: Blender -b --factory-startup -P thor0812.py -- in.glb out.glb"""
import sys, bpy, bmesh, numpy as np
from mathutils import Matrix, Vector
src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
BODY_FACES, HAMMER_FACES, TOP, CX, CY = 38000, 4000, 4.18, 0.0, 0.065
# The forearms (Blender frame, z up, front -y), as godrig's RIGS.thor has them: right elbow to fist, left elbow to hand.
HANDS = ((-0.83, -0.05, 2.18), (-0.73, 0.1, 2.36), (0.9, 0.03, 1.8))  # godrig RIGS.thor.hands, Blender frame
FOREARMS = (((-0.62, 0.25, 2.55), (-0.85, -0.14, 2.18)), ((0.85, 0.25, 2.5), (0.9, 0.03, 1.8)))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1: bpy.ops.object.join()
o = bpy.context.view_layer.objects.active
o.parent = None
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
n0 = len(o.data.vertices)  # the operator: bmesh's remove_doubles never ends on 1.5 M faces
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.remove_doubles(threshold=1e-5); bpy.ops.object.mode_set(mode="OBJECT")
print("welded", n0, "->", len(o.data.vertices), flush=True)
# A first decimation (1.5 M faces crashed Blender in the split below), the split still fine enough to cut cleanly.
m = o.modifiers.new("d", "DECIMATE"); m.ratio = 150000 / len(o.data.polygons); bpy.ops.object.modifier_apply(modifier="d")
print("faces", len(o.data.polygons), flush=True)
co = np.array([v.co[:] for v in o.data.vertices]); lo, hi = co.min(0), co.max(0)
co = (co - [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]]) * (TOP / (hi[2] - lo[2])) + [CX, CY, 0]
o.data.vertices.foreach_set("co", co.ravel()); o.data.update()

mat = o.data.materials[0]
bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
for l in list(bsdf.inputs["Normal"].links): mat.node_tree.links.remove(l)
img = bsdf.inputs["Base Color"].links[0].from_node.image
w, h = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)
r, g, b = px[:, 0], px[:, 1], px[:, 2]
edge = (b > 0.45) & (b > r + 0.12) & (b >= g) & (b < r + 0.3)  # a pale blue edge, not the cape's deep blue
px[edge, 0], px[edge, 1], px[edge, 2] = 0.47 * b[edge], 0.51 * b[edge], 0.55 * b[edge]
navy = (np.maximum(np.maximum(r, g), b) < 0.3) & (b > r) & (b > g) & (b - r < 0.12)  # dark steel, not the cape
k = (r[navy] + g[navy] + b[navy]) / 3
px[navy, 0], px[navy, 1], px[navy, 2] = k, k, k * 1.04
img.pixels.foreach_set(px.ravel()); img.pack()
print("texture", flush=True)
mat.name = "meshy"
pix = px.reshape(h, w, 4)
me = o.data

def texels(uvs): return pix[np.clip((uvs[:, 1] * h).astype(int), 0, h - 1), np.clip((uvs[:, 0] * w).astype(int), 0, w - 1), :3]
def face_data(me):
    nf = len(me.polygons)
    cen = np.empty(nf * 3); me.polygons.foreach_get("center", cen); cen = cen.reshape(-1, 3)
    ls = np.empty(nf, dtype=np.int64); me.polygons.foreach_get("loop_start", ls)
    lt = np.empty(nf, dtype=np.int64); me.polygons.foreach_get("loop_total", lt)
    uv = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
    fu = np.add.reduceat(uv, ls) / lt[:, None]  # loops are stored face after face
    return cen, texels(fu)
cen, col = face_data(me)
lum = col.mean(1)
skin = (col[:, 0] > 0.8) & (col[:, 1] > 0.55) & (col[:, 1] < 0.78) & (col[:, 2] > 0.33) & (col[:, 2] < 0.55)
wood = (col[:, 0] > col[:, 2] + 0.05) & (col[:, 0] < 0.7) & (lum < 0.5) & (lum > 0.06) & (cen[:, 0] < -0.4)
blue = col[:, 2] > col[:, 0] + 0.1
white = (lum > 0.8) & (col.max(1) - col.min(1) < 0.08)
# The shaft's axis: its wood's principal direction, refitted on the wood near it (not the boots' or belt's browns).
P = cen[wood]
for it in range(4):
    c0 = P.mean(0); d = np.linalg.svd(P - c0)[2][0]
    if d[2] < 0: d = -d
    tt = (cen - c0) @ d; dd = np.linalg.norm((cen - c0) - np.outer(tt, d), axis=1)
    P = cen[wood & (dd < (0.3, 0.2, 0.14, 0.12)[it])]
t = (cen - c0) @ d
dist = np.linalg.norm((cen - c0) - np.outer(t, d), axis=1)
# Round the fist (and the cuff above it) and by the boot only the wood is the hammer; elsewhere everything near the
# axis is, its carving's pale texels and the gold ring under the head included.
by_fist = ((cen[:, 2] > 1.5) & (cen[:, 2] < 2.75)) | (cen[:, 2] < 0.35)
near = ~blue & ~skin & ~white & np.where(by_fist, wood & (dist < 0.14), dist < 0.21)
t_top = np.percentile(t[wood & (dist < 0.13)], 99.5)
head = (t > t_top - 0.05) & (dist < 0.75) & ~skin & ~blue & (cen[:, 0] < -0.25)
sel = near | head
# What the cut round the fist and the boot left of Meshy's shaft in the body: dropped (the clean shaft replaces it).
R_ = float(np.median(dist[wood & (cen[:, 2] > 0.5) & (cen[:, 2] < 1.4) & (dist < 0.13)]))
gold = (col[:, 0] > 0.55) & (col[:, 1] > 0.4) & (col[:, 2] < 0.35) & (col[:, 0] > col[:, 2] + 0.3)
# Round the fist Meshy's shaft stands thicker and its inside is painted skin: wider there, the gold cuff kept.
stub = ~sel & ~blue & ~white & (t < t_top) & ((~skin & (dist < np.where(by_fist, R_ + 0.09, R_ + 0.04)) & ~(by_fist & gold)) | (dist < 0.05)
        # Above the fist Meshy's shaft bends out, 0.27 off the fitted axis: past the elbow, off the arm.
        | (~skin & (cen[:, 0] < -0.86) & (cen[:, 2] > 2.6) & (cen[:, 2] < 3.0)))
# Meshy's shaft bends at the fist: the fitted axis (its lower length) misses the head's gold ring by 0.14. The clean
# shaft runs from the foot to that ring instead, through the rig's grip; what of Meshy's shaft lies along it goes, and
# the ragged wood of its neck under the ring.
t0 = float(np.percentile(t[wood & (dist < 0.13)], 0.3))
hg = head & gold; zr = float(np.percentile(cen[hg, 2], 2))
ring = cen[hg & (cen[:, 2] < zr + 0.06)].mean(0); foot = c0 + t0 * d
d2 = (ring - foot) / np.linalg.norm(ring - foot); t2 = (cen - foot) @ d2
dist2 = np.linalg.norm((cen - foot) - np.outer(t2, d2), axis=1)
neck = (sel & ~gold & (cen[:, 2] < zr) & (t > t_top - 0.1)) | (sel & white & (cen[:, 2] < zr + 0.15))  # a white chip by the ring too
sel &= ~neck
stub |= neck | (~sel & ~skin & ~gold & ~blue & ~white & (dist2 < R_ + 0.05) & (cen[:, 2] > 0.35) & (cen[:, 2] < zr))
print("ring", ring.round(3), "neck faces", int(neck.sum()))
fist = skin & (dist < 0.2) & (cen[:, 2] > 1.5) & (cen[:, 2] < 2.8)
fc = cen[fist]
print("axis", c0.round(3), d.round(3), "hammer faces", int(sel.sum()), "of", len(sel), "fist centre", fc.mean(0).round(2))

o.name = o.data.name = "corps"
hm = o.copy(); hm.data = o.data.copy(); bpy.context.scene.collection.objects.link(hm)
hm.name = hm.data.name = "marteau"
for ob, keep, faces, crumb in ((o, False, BODY_FACES, 25), (hm, True, HAMMER_FACES, 60)):
    bm = bmesh.new(); bm.from_mesh(ob.data); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if bool(sel[f.index]) != keep or (not keep and stub[f.index])], context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    if keep:
        # Meshy's shaft, torn by the cut round the fist and at the foot, kept apart only to lend its carving to a clean
        # round shaft (below); the hammer keeps its head and gold ring.
        shaft = [f for f in bm.faces if (np.array(f.calc_center_median()[:]) - c0) @ d < t_top - 0.02]
        sbm = bm.copy(); keepi = {f.index for f in shaft}
        bmesh.ops.delete(sbm, geom=[f for f in sbm.faces if f.index not in keepi], context="FACES")
        src = bpy.data.objects.new("manche-meshy", bpy.data.meshes.new("manche-meshy")); sbm.to_mesh(src.data); sbm.free()
        bpy.context.scene.collection.objects.link(src)
        bmesh.ops.delete(bm, geom=shaft, context="FACES")
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.to_mesh(ob.data); bm.free()
    m = ob.modifiers.new("d", "DECIMATE"); m.ratio = min(1, faces / len(ob.data.polygons))
    with bpy.context.temp_override(object=ob, active_object=ob): bpy.ops.object.modifier_apply(modifier="d")
    # Loose crumbs, once decimated: islands of fewer faces than `crumb` (bits of the other part left behind).
    bm = bmesh.new(); bm.from_mesh(ob.data)
    seen, gone = set(), []
    for f in bm.faces:
        if f in seen: continue
        isl, stack = [], [f]; seen.add(f)
        while stack:
            x = stack.pop(); isl.append(x)
            for e in x.edges:
                for y in e.link_faces:
                    if y not in seen: seen.add(y); stack.append(y)
        if len(isl) < crumb: gone += isl
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    print(ob.name, "crumbs", len(gone), "faces left", len(bm.faces), flush=True)
    bm.to_mesh(ob.data); bm.free()

# The head rebuilt square to the shaft (the user, 09/12: Meshy's, turned, still leaned some 15 degrees in profile, its
# block near a cube in two of its sides for its own axes to be found): a bevelled block at Meshy's size and place on
# the shaft, three square steps down to a gold ring, in Meshy's steel and gold texels.
hv = np.empty(len(hm.data.vertices) * 3); hm.data.vertices.foreach_get("co", hv); hv = hv.reshape(-1, 3)
blk = hv[(hv - ring) @ d2 > 0.3]
_, vec = np.linalg.eigh(np.cov((blk - blk.mean(0)).T))
ext = [float(np.ptp(np.percentile((blk - blk.mean(0)) @ vec[:, k], [2, 98]))) for k in range(3)]
k_up = int(np.argmax(np.abs(vec.T @ d2)))
k_len = max((k for k in range(3) if k != k_up), key=lambda k: ext[k])
k_dep = 3 - k_up - k_len
L_, D_, H_ = ext[k_len], ext[k_dep], ext[k_up]
lx = vec[:, k_len] - (vec[:, k_len] @ d2) * d2; lx /= np.linalg.norm(lx); dz = np.cross(d2, lx)
mid = float(((blk - ring) @ d2).mean())
hl = np.empty(len(hm.data.loops) * 2); hm.data.uv_layers.active.data.foreach_get("uv", hl); hl = hl.reshape(-1, 2)
hc = texels(hl)
steel_uv = hl[np.argmin(np.abs(hc.mean(1) - np.median(hc.mean(1)[hc.mean(1) < 0.3])))]
gm = (hc[:, 0] > 0.55) & (hc[:, 1] > 0.4) & (hc[:, 2] < 0.35)
gold_uv = hl[gm][np.argmax(hc[gm, 0] + hc[gm, 1])] if gm.any() else steel_uv
print("head %.2f long, %.2f deep, %.2f high, its middle %.2f up the shaft from the ring" % (L_, D_, H_, mid), flush=True)
bm = bmesh.new(); uvl = bm.loops.layers.uv.verify()
def part(cx, sx, sy, sz, uvp, bevel=0.0, cyl=False):
    before = set(bm.faces)
    if cyl: g = bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=sx, radius2=sx, depth=sz)
    else: g = bmesh.ops.create_cube(bm, size=1.0)
    vs = g["verts"]
    M = np.column_stack([lx, dz, d2])
    for v in vs:
        q = np.array(v.co) * ((1, 1, 1) if cyl else (sx, sy, sz))
        v.co = Vector(ring + d2 * cx + M @ q)
    bm.normal_update()  # placed: the bevel reads the faces' normals
    if bevel: bmesh.ops.bevel(bm, geom=list({e for v in vs for e in v.link_edges}) + list(vs), offset=bevel, segments=1, affect="EDGES")  # with its corners, or half its edges stay sharp
    for f in set(bm.faces) - before:
        for l in f.loops: l[uvl].uv = Vector(uvp)
part(mid, L_, D_, H_, steel_uv, bevel=0.05)
bot, top = 0.04, mid - H_ / 2  # the ring's top, the block's foot
for i, w_ in enumerate((0.36, 0.43, 0.5)):
    h_ = (top - bot) / 3
    part(bot + h_ * (i + 0.5), D_ * w_, D_ * w_, h_ + 0.002, steel_uv)
part(0.0, R_ + 0.028, 0, 0.08, gold_uv, cyl=True)
for f in bm.faces: f.smooth = False
bm.normal_update(); bm.to_mesh(hm.data); bm.free(); hm.data.update()

# The shaft: a clean round from the ground into the gold ring, 16 sides. Its carving is Meshy's, unrolled into a strip
# of its own (a cylinder's map, sampled on Meshy's shaft where it is nearest), so no seam of Meshy's islands shows on
# it; that strip matte wood in the metal and roughness maps too.
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform
R = R_
c0o, d_o = c0, d  # Meshy's straight lower length, where its carving is whole
c0, d, t0, t1 = foot, d2, 0.0, float(np.linalg.norm(ring - foot)) + 0.06  # into the ring
u_ = np.cross(d, [0, 0, 1.0] if abs(d[2]) < 0.9 else [1.0, 0, 0]); u_ /= np.linalg.norm(u_); v_ = np.cross(d, u_)
# Meshy's atlas has no room left: it grows by EXT rows on top for the strip, lying (its length along u), every UV moved
# down to keep its texels.
EXT = 256
H0 = h
SW, SH = EXT, 2048  # round, along
for ob in (o, hm):
    lay = ob.data.uv_layers.active.data; uvd = np.empty(len(lay) * 2); lay.foreach_get("uv", uvd)
    uvd[1::2] *= h / (h + EXT); lay.foreach_set("uv", uvd)
def grow(im, fill):
    iw, ih = im.size; e = int(round(EXT * ih / H0))
    old = np.array(im.pixels[:], dtype=np.float32).reshape(ih, iw, 4)
    new = np.empty((ih + e, iw, 4), dtype=np.float32); new[:ih] = old; new[ih:] = fill
    im.scale(iw, ih + e); im.pixels.foreach_set(new.ravel()); im.pack()
    return new
sx, sy, lying = 0, h, True
sbm = bmesh.new(); sbm.from_mesh(src.data); bmesh.ops.triangulate(sbm, faces=sbm.faces)
tree = BVHTree.FromBMesh(sbm); sbm.faces.ensure_lookup_table(); suv = sbm.loops.layers.uv.active
strip = np.zeros((SH, SW, 3), dtype=np.float32)
TA = (0.5 - c0o[2]) / d_o[2]; CL = 1.1 / d_o[2]
for j in range(SH):
    # Its carving taken from z 0.5 to 1.6 only (above it bends and smears, below the boot), mirrored along the length.
    f_ = (t1 - t0) * (j + 0.5) / SH / CL; f_ = f_ % 2; f_ = f_ if f_ <= 1 else 2 - f_
    c = c0o + (TA + CL * f_) * d_o
    for i in range(SW):
        ang = 2 * np.pi * (i + 0.5) / SW
        q = Vector(c + (R + 0.05) * (np.cos(ang) * u_ + np.sin(ang) * v_))
        loc, _, fi, _ = tree.find_nearest(q)
        f = sbm.faces[fi]; A, B, C = (l.vert.co for l in f.loops)
        uv3 = barycentric_transform(loc, A, B, C, *(Vector((*l[suv].uv, 0)) for l in f.loops))
        strip[j, i] = texels(np.array([[uv3.x, uv3.y]]))[0]
sbm.free(); bpy.data.objects.remove(src)
# Where the fingers or the boot came nearest (skin, gold), the wood nearest along the shaft instead.
sl = strip.mean(2)
ok = (strip[:, :, 0] > strip[:, :, 2] + 0.03) & (strip[:, :, 0] < 0.75) & (sl < 0.55) & ~((strip[:, :, 1] > 0.4) & (strip[:, :, 2] < 0.3))
for i in range(SW):
    good = np.where(ok[:, i])[0]
    if len(good): strip[:, i] = strip[good[np.abs(np.arange(SH)[:, None] - good[None, :]).argmin(1)], i]
print("strip texels refilled", int((~ok).sum()), "of", ok.size, flush=True)
pix = grow(img, (0, 0, 0, 1)); h = pix.shape[0]
pix[sy:sy + SW, sx:sx + SH, :3] = strip.transpose(1, 0, 2)
img.pixels.foreach_set(pix.ravel()); img.pack()
# The metal-roughness map (Meshy's one image, split by channel: roughness green, metal blue): the strip matte wood.
link = bsdf.inputs["Metallic"].links
if link:
    node = link[0].from_node
    while not hasattr(node, "image"): node = node.inputs[0].links[0].from_node
    grow(node.image, (1, 1, 0, 1))
SEG, RINGS = 16, 90
verts, faces, uvs = [], [], []
for i in range(RINGS + 1):
    c = c0 + (t0 + (t1 - t0) * i / RINGS) * d
    for j in range(SEG + 1):  # the seam's column twice, its two UVs
        a_ = 2 * np.pi * j / SEG; verts.append(tuple(c + R * (np.cos(a_) * u_ + np.sin(a_) * v_)))
def uv_at(i, j):
    a_, l_ = 0.5 + (SW - 1) * j / SEG, 0.5 + (SH - 1) * i / RINGS
    return ((sx + l_) / w, (sy + a_) / h) if lying else ((sx + a_) / w, (sy + l_) / h)
for i in range(RINGS):
    for j in range(SEG):
        k = (i * (SEG + 1) + j, i * (SEG + 1) + j + 1, (i + 1) * (SEG + 1) + j + 1, (i + 1) * (SEG + 1) + j)
        faces.append(k); uvs.append((uv_at(i, j), uv_at(i, j + 1), uv_at(i + 1, j + 1), uv_at(i + 1, j)))
faces.append(tuple(range(SEG))[::-1]); uvs.append(tuple(uv_at(0, j) for j in range(SEG))[::-1])  # its foot closed
tige = bpy.data.objects.new("tige", bpy.data.meshes.new("tige")); tige.data.from_pydata(verts, [], faces)
lay = tige.data.uv_layers.new(name=hm.data.uv_layers.active.name)
for poly, fu in zip(tige.data.polygons, uvs):
    for li, uvv in zip(poly.loop_indices, fu): lay.data[li].uv = uvv
tige.data.materials.append(hm.data.materials[0])
bpy.context.scene.collection.objects.link(tige)
with bpy.context.temp_override(active_object=hm, selected_editable_objects=[hm, tige]): bpy.ops.object.join()
print("shaft radius %.3f from t %.2f to %.2f, its strip in %d rows over the atlas" % (R, t0, t1, EXT), flush=True)

# The body's vertex marks, on its decimated mesh: the cape's blue texels, the cuffs' gold by the forearms.
def seg(p, a, b):
    a, b = np.array(a), np.array(b); s = np.clip(((p - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)
    return np.linalg.norm(p - (a + np.outer(s, b - a)), axis=1)
def marks(me):
    V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3)
    uv = np.empty(len(me.loops) * 2); me.uv_layers.active.data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
    lv = np.empty(len(me.loops), dtype=np.int64); me.loops.foreach_get("vertex_index", lv)
    lc = texels(uv)
    cape = np.zeros(len(V), dtype=np.float32)
    cape[lv[(lc[:, 2] > lc[:, 0] + 0.15) & (lc[:, 2] > lc[:, 1] + 0.1)]] = 1
    gold = np.zeros(len(V), dtype=bool)
    gold[lv[(lc[:, 0] > 0.55) & (lc[:, 1] > 0.4) & (lc[:, 2] < 0.35) & (lc[:, 0] > lc[:, 2] + 0.3)]] = True
    fore = np.zeros(len(V), dtype=np.float32)
    for a_, b2 in FOREARMS: fore[gold & (seg(V, a_, b2) < 0.34) & (np.abs(V[:, 0]) > 0.45)] = 1
    # The sleeveless robe and its gold (not the cuffs) never on the arms: its side under the armpit, past the rig's |x|
    # cut, stretched in a band as he raised the hammer (the user, 08/12). The arms' skin whole on them instead, its inner
    # side too, which stayed with the chest; not the neck's.
    skin = np.zeros(len(V), dtype=bool)
    skin[lv[(lc[:, 0] > 0.8) & (lc[:, 1] > 0.55) & (lc[:, 1] < 0.78) & (lc[:, 2] > 0.33) & (lc[:, 2] < 0.55)]] = True
    # Not white or gold only: its cream trim and its shade too, all of the body that is not skin, cape or a hand.
    hand = np.min([np.linalg.norm(V - c, axis=1) for c in HANDS], axis=0) < 0.25
    robe = (~skin & (cape == 0) & (V[:, 2] > 0.6) & ~hand).astype(np.float32)
    arm = (skin & (np.abs(V[:, 0]) > 0.25) & (V[:, 2] > 1.6) & ((V[:, 2] < 3.0) | (np.abs(V[:, 0]) > 0.45)) & (V[:, 2] < 3.2)).astype(np.float32)
    return V, cape, fore, robe, arm
me = o.data
V, cape, fore, robe, arm = marks(me)
# The arm (its skin, its cuff) and the robe share edges where Meshy's arm lies against the body: those triangles,
# half on the chest and half on the raised arm, stretched in a band (the user, 08/12). Each face goes to the arm or the
# body, the edges between doubled, and the marks taken again on the parted mesh.
bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
fcen, fcol = face_data(me)
fgold = (fcol[:, 0] > 0.55) & (fcol[:, 1] > 0.4) & (fcol[:, 2] < 0.35) & (fcol[:, 0] > fcol[:, 2] + 0.3)
fskin = (fcol[:, 0] > 0.8) & (fcol[:, 1] > 0.55) & (fcol[:, 1] < 0.78) & (fcol[:, 2] > 0.33) & (fcol[:, 2] < 0.55)
fblue = (fcol[:, 2] > fcol[:, 0] + 0.15) & (fcol[:, 2] > fcol[:, 1] + 0.1)
ax = np.abs(fcen[:, 0])
by_arm = np.min([seg(fcen, a_, b2) for a_, b2 in FOREARMS], axis=0) < 0.34
arm_zone = (ax > 0.25) & (fcen[:, 2] > 1.6) & (fcen[:, 2] < 3.2) & ((fcen[:, 2] < 3.0) | (ax > 0.45))
# The arm's faces: its cuff's gold and its skin; the body's: the light ones (robe, its trim, its gold) and the cape.
# The dark ones (the cuff's engraving, the robe's shade) take their neighbours' side, step by step.
lab = np.zeros(len(fcen), dtype=np.int8)
lab[(fgold & by_arm & (ax > 0.4)) | (fskin & arm_zone)] = 1
lab[(lab == 0) & ((fcol.mean(1) > 0.45) | fblue) & ~(by_arm & (ax > 0.4))] = 2  # by the forearm, the cuff's glints vote too
lab[(lab == 0) & arm_zone & (ax > 0.4) & (fcol[:, 0] > 0.45) & (fcol[:, 0] > fcol[:, 1] + 0.07) & (fcol[:, 2] > 0.35) & ~fblue] = 1  # the arm's skin in its shade, behind: left to the body, it tore in shreds under the cape (the user, 09/12)
lab[(lab == 0) & fblue] = 2  # the cape's blue the body's, by the forearm too: voted onto the arm, it was dragged in streaks as he struck (the user, 08/12)
F2 = np.array([(e.link_faces[0].index, e.link_faces[1].index) for e in bm.edges if len(e.link_faces) == 2])
for _ in range(40):
    todo = lab == 0
    if not todo.any(): break
    votes = np.zeros((len(lab), 3), dtype=np.int32)
    for x_, y_ in ((0, 1), (1, 0)): np.add.at(votes, (F2[:, x_], lab[F2[:, y_]]), 1)
    pick = todo & (votes[:, 1:].sum(1) > 0)
    lab[pick] = np.where(votes[pick, 1] > votes[pick, 2], 1, 2)
lab[lab == 0] = 2
limbf = lab == 1
# Skin to skin stays whole (the shoulder would open); only arm against cloth parts.
def parts(f0, f1): return limbf[f0] and not limbf[f1] and not fskin[f1]
cut = [e for e in bm.edges if len(e.link_faces) == 2 and (parts(e.link_faces[0].index, e.link_faces[1].index) or parts(e.link_faces[1].index, e.link_faces[0].index))]
bmesh.ops.split_edges(bm, edges=cut)  # the faces keep their order; the doubled vertices come last
# Where a cloth face touches the arm by a corner alone, no edge between them: that corner the arm's, the cape was dragged
# in streaks as he struck (the user, 08/12). Those corners parted too.
corner = [v for v in bm.verts if any(limbf[f.index] for f in v.link_faces) and any(not limbf[f.index] and not fskin[f.index] for f in v.link_faces)]
for v in corner: bmesh.utils.vert_separate(v, list(v.link_edges))
print("arm corners parted", len(corner), flush=True)
vlimb = np.array([any(limbf[f.index] for f in v.link_faces) for v in bm.verts])
bm.to_mesh(me); bm.free(); me.update()
# A parted vertex's arm copy keeps the arm skin mark it had whole; its body copy has none of the arm's marks.
from mathutils.kdtree import KDTree
kd = KDTree(len(V))
for i, v in enumerate(V): kd.insert(v, i)
kd.balance()
V2, cape, cuff0, robe, _ = marks(me)
old = np.array([kd.find(v)[1] for v in V2])
# Every vertex of an arm face is the arm's: by the forearm its cuff (the rim short of |x| 0.45 too), else the arm.
near = np.min([seg(V2, a_, b2) for a_, b2 in FOREARMS], axis=0) < 0.4
fore = (vlimb & (arm[old] == 0) & near).astype(np.float32)
arm = np.maximum(arm[old] * vlimb, vlimb & (fore == 0)).astype(np.float32)  # the rest of an arm face: the arm's, its shoulder
robe = robe * ~vlimb; V = V2
# A cape face's odd corner, neither blue nor robe (its shade, its edge) on the chain with the rest of the face: left on
# the chest, it stretched (the user, 08/12).
odd = ~vlimb & (robe == 0) & (cape == 0)
for p_ in me.polygons:
    f = list(p_.vertices)
    if odd[f].any() and cape[f].sum() * 2 > len(f): cape[[i for i in f if odd[i]]] = 1
# The body's skin-coloured corners by the arms (no robe mark, being skin) kept off the arms too: on the forearm, they tore
# the cape faces they close (the user, 08/12).
robe = np.where(vlimb, 0, np.maximum(robe, (cape == 0) & (V[:, 2] > 0.6) & (V[:, 2] < 2.95))).astype(np.float32)  # not the shoulder's
cape = cape * ~vlimb  # an arm face's blue corner on the cape's chain: the face torn between them as he struck (the user, 08/12)
# The cuff, a tube wider than the arm at the elbow: seen from above, as in the game, its open top showed as a hole in
# the arm (the user, 08/12). The arm's skin is swollen out to the cuff's rim inside it, fading over a fifth of a unit above.
for a_, b2 in FOREARMS:
    side = np.sign(a_[0]) * V[:, 0] > 0
    C = (cuff0 > 0) & side & (seg(V, a_, b2) < 0.34)
    u = np.subtract(b2, a_); u = u / np.linalg.norm(u); t = (V - a_) @ u
    top, bot = np.percentile(t[C], 2), np.percentile(t[C], 98)
    c0, c1 = V[C & (t < top + 0.05)].mean(0), V[C & (t > bot - 0.05)].mean(0)
    u = (c1 - c0) / np.linalg.norm(c1 - c0); t = (V - c0) @ u
    off = V - c0 - np.outer(t, u); r = np.linalg.norm(off, axis=1)
    rim = np.median(r[C & (t < 0.05)])
    k = np.clip((t + 0.2) / 0.2, 0, 1); k = k * k * (3 - 2 * k)
    want = rim * k * (t < 0.2)
    S = vlimb & (cuff0 == 0) & side & (r < want) & (r > 1e-4)
    V[S] = c0 + np.outer(t[S], u) + off[S] * (want[S] / r[S])[:, None]
    print("cuff top", c0.round(2), "rim", round(float(rim), 3), "skin swollen", int(S.sum()), flush=True)
me.vertices.foreach_set("co", V.ravel()); me.update()
print("arm parted from the body along", len(cut), "edges", flush=True)
# Cloth sunk inside the arm (Meshy's cape and robe through the shoulder), hidden at rest: as the arm swung away it
# showed in shreds under the cape (the user, 09/12). Those faces go; their corners stay, unused.
from mathutils.bvhtree import BVHTree
bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); bm.verts.ensure_lookup_table()
tree = BVHTree.FromPolygons([v.co.copy() for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces if limbf[f.index]])
gone = []
for f in bm.faces:
    c = f.calc_center_median()
    if limbf[f.index] or abs(c.x) < 0.3 or not 1.6 < c.z < 3.4 or fcol[f.index, 0] > fcol[f.index, 2] + 0.2: continue  # cloth, not the shoulder's skin
    def inside(p):
        loc, nor, _, dist = tree.find_nearest(p)
        return loc is not None and dist < 0.08 and (p - loc).dot(nor) < -0.008
    if inside(c) and all(inside(v.co) for v in f.verts): gone.append(f)
bmesh.ops.delete(bm, geom=gone, context="FACES_ONLY")
bm.to_mesh(me); bm.free(); me.update()
print("cloth faces inside the arms removed", len(gone), flush=True)
me.attributes.new("_robe", "FLOAT", "POINT").data.foreach_set("value", robe)
me.attributes.new("_arm", "FLOAT", "POINT").data.foreach_set("value", arm)
print("robe vertices", int(robe.sum()), "arm skin vertices", int(arm.sum()))
me.attributes.new("_cape", "FLOAT", "POINT").data.foreach_set("value", cape)
me.attributes.new("_fore", "FLOAT", "POINT").data.foreach_set("value", fore)
print("cape vertices", int(cape.sum()), "cuff vertices", int(fore.sum()), "of", len(V))
hv = np.array([v.co[:] for v in hm.data.vertices])
print("body faces", len(o.data.polygons), "hammer faces", len(hm.data.polygons), "box", hv.min(0).round(2), hv.max(0).round(2))
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85,
                          export_apply=True, export_attributes=True)
print("->", dst)
