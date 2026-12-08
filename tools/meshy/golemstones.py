"""The Golem of the eq-0512 board (golem-final/ceinture, Meshy 7.1 from three views, cut down to 12 000 faces, the user
08/12): its stones made parts of their own for the game's rig (render/godrig.ts RigSpec.stones), and the cyan light of
the board painted back into the cracks between them (Meshy lost it).

Stones: read on the full Meshy model HI, whose grooves are sharp: its vertices sunk deepest below their neighbourhood
(the lowest GROOVE share) are groove, the rest falls into connected pieces; each face of the cut-down model takes the
piece nearest it. Pieces under MIN faces join the neighbour they share most edges with. Each region becomes a stone: its edges split
from its neighbours', its vertices carrying `_stone` (its number from 1). The blue belt (the team colour, its texels
blue) is worn rigid on the chest (`_stone` -1). The cracks: every edge between two stones is drawn in cyan, a few
texels wide, on the base colour and on an emissive map, so they glow. A cyan core (`ether`), the body shrunk inward,
shows between the stones as they part.

Usage: Blender -b --factory-startup -P tools/meshy/golemstones.py -- in.glb out.glb hi.glb [MIN CORE RINGS SEED]
"""
import math
import sys
import heapq
from collections import Counter

import bmesh
import bpy
import numpy as np

args = sys.argv[sys.argv.index("--") + 1:]
src, dst, hi = args[:3]
MIN = int(args[3]) if len(args) > 3 else 40
CORE = float(args[4]) if len(args) > 4 else 0.6
RINGS = int(args[5]) if len(args) > 5 else 6
SEED = int(args[6]) if len(args) > 6 else 300
DARK = 0.78  # the stone a little darker: the game's light made Meshy's green read lime beside the board's
NEAR = 0.045  # how far from a crack the core is kept
GLOW = 0.5  # the cracks' light: at 1 the bloom haloed the whole Golem
CYAN = np.array([0.35, 1.0, 0.92])  # sRGB, greener than blue so the team mask (blue > green) leaves it alone

# the stones read on the full Meshy model, whose grooves are sharp (at 12 000 faces they blur into the stones):
# vertices sunk below the mean of their neighbourhood (RINGS rings out, along the normal) are groove, the lowest GROOVE
# share; the others fall into connected pieces, the grooves then taken by the piece next to them
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=hi)
h = next(x for x in bpy.context.scene.objects if x.type == "MESH")
bpy.context.view_layer.objects.active = h
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.remove_doubles(threshold=0.0001)
bpy.ops.object.mode_set(mode="OBJECT")
hm = h.data
hm.transform(h.matrix_world)
nv = len(hm.vertices)
hp = np.empty(nv * 3, dtype=np.float64)
hm.vertices.foreach_get("co", hp)
hp = hp.reshape(nv, 3)
hn = np.empty(nv * 3, dtype=np.float64)
hm.vertices.foreach_get("normal", hn)
hn = hn.reshape(nv, 3)
ev = np.empty(len(hm.edges) * 2, dtype=np.int64)
hm.edges.foreach_get("vertices", ev)
ev = ev.reshape(-1, 2)
deg = np.bincount(ev.ravel(), minlength=nv).astype(np.float64)
deg[deg == 0] = 1
avg = hp.copy()
for _ in range(RINGS):
    acc = np.zeros_like(avg)
    np.add.at(acc, ev[:, 0], avg[ev[:, 1]])
    np.add.at(acc, ev[:, 1], avg[ev[:, 0]])
    avg = acc / deg[:, None]
cav = ((hp - avg) * hn).sum(axis=1)
# seeds: the stones' crowns, the vertices standing highest (above the CORE share), in connected pieces of SEED or more
solid = cav >= np.quantile(cav, CORE)
lab = np.where(solid, np.arange(nv), -1)
se = ev[solid[ev[:, 0]] & solid[ev[:, 1]]]
while True:  # each piece takes the smallest index in it
    m = np.minimum(lab[se[:, 0]], lab[se[:, 1]])
    new = lab.copy()
    np.minimum.at(new, se[:, 0], m)
    np.minimum.at(new, se[:, 1], m)
    new = np.where(new >= 0, new[np.maximum(new, 0)], -1)
    if np.array_equal(new, lab):
        break
    lab = new
_u, _c = np.unique(lab[lab >= 0], return_counts=True)
lab[np.isin(lab, _u[_c < SEED])] = -1
print(f"HI {nv} verts, {(_c >= SEED).sum()} seeds, biggest {sorted(_c)[-5:]}")
hlo, hhi = hp.min(axis=0), hp.max(axis=0)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o = next(x for x in bpy.context.scene.objects if x.type == "MESH")
bpy.context.view_layer.objects.active = o
me = o.data
mat = me.materials[0]
tex_node = next(n for n in mat.node_tree.nodes if n.type == "TEX_IMAGE")
img = tex_node.image
W, H = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)

bm = bmesh.new()
bm.from_mesh(me)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
bm.faces.ensure_lookup_table()
uv = bm.loops.layers.uv.active


def texel(f):
    u = sum(l[uv].uv.x for l in f.loops) / len(f.loops)
    v = sum(l[uv].uv.y for l in f.loops) / len(f.loops)
    return px[min(H - 1, max(0, int(v * H))), min(W - 1, max(0, int(u * W)))]


# the belt: blue faces (as models.ts teamSkin reads blue), worn on the chest
belt = set()
for f in bm.faces:
    r, g, b = texel(f)[:3]
    if b - max(r * 1.5, g) > 0.02:
        belt.add(f.index)

# each face takes the piece of the full model's vertex nearest its centre (the two boxes matched: the cut-down model
# was scaled and set on the ground)
from mathutils import Vector, kdtree
bm.verts.ensure_lookup_table()
lp = np.array([v.co[:] for v in bm.verts])
llo, lhi = lp.min(axis=0), lp.max(axis=0)
hq = (hp - hlo) / (hhi - hlo) * (lhi - llo) + llo
kd = kdtree.KDTree(nv)
for i, c in enumerate(hq):
    kd.insert(c, i)
kd.balance()
# each vertex of the cut-down model takes the height of the full model's vertices round it, each face the seed under
# its centre; the stones then grow from their seeds over the faces, the highest first, and meet in the grooves
vcav = np.array([np.mean([cav[i] for _, i, _ in kd.find_n(v.co, 6)]) for v in bm.verts])
fh = np.array([vcav[[v.index for v in f.verts]].mean() for f in bm.faces])
pieces = {}
region = [-1] * len(bm.faces)
heap = []
for f in bm.faces:
    if f.index in belt:
        continue
    k = int(lab[kd.find(f.calc_center_median())[1]])
    if k >= 0:
        region[f.index] = pieces.setdefault(k, len(pieces))
        heapq.heappush(heap, (-fh[f.index], f.index))
while heap:
    _, i = heapq.heappop(heap)
    for e in bm.faces[i].edges:
        for g in e.link_faces:
            if region[g.index] < 0 and g.index not in belt:
                region[g.index] = region[i]
                heapq.heappush(heap, (-fh[g.index], g.index))

# small regions join the neighbour they share most edges with, smallest first, until none is left
while True:
    size = Counter(r for r in region if r >= 0)
    small = sorted((s, r) for r, s in size.items() if s < MIN)
    if not small:
        break
    changed = False
    for _, r in small:
        shared = Counter()
        for f in bm.faces:
            if region[f.index] != r:
                continue
            for e in f.edges:
                for g in e.link_faces:
                    k = region[g.index]
                    if k >= 0 and k != r:
                        shared[k] += 1
        if shared:
            k = shared.most_common(1)[0][0]
            for i, x in enumerate(region):
                if x == r:
                    region[i] = k
            changed = True
    if not changed:
        break

# the groove faces go to the region they touch, growing outward ring by ring
while True:
    grown = {}
    for f in bm.faces:
        if region[f.index] >= 0 or f.index in belt:
            continue
        near = Counter(region[g.index] for e in f.edges for g in e.link_faces if region[g.index] >= 0)
        if near:
            grown[f.index] = near.most_common(1)[0][0]
    if not grown:
        break
    for i, r in grown.items():
        region[i] = r

# number the stones from 1
ids = {r: i + 1 for i, r in enumerate(sorted(set(r for r in region if r >= 0)))}
stone = [(-1 if f.index in belt else ids[region[f.index]]) for f in bm.faces]
print(f"STONES {len(ids)} belt faces {len(belt)}")

# the cracks: edges between two stones, painted in the texture (base colour and emission)
glow = np.zeros((H, W), dtype=np.float32)
R = max(1.0, W / 512 * 0.9)  # half-width in texels: a thin line, as on the board
rr = int(math.ceil(R)) + 1
cut = []
for e in bm.edges:
    fs = e.link_faces
    if len(fs) != 2 or stone[fs[0].index] == stone[fs[1].index]:
        continue
    if stone[fs[0].index] == -1 or stone[fs[1].index] == -1:
        cut.append(e)
        continue  # no light along the belt
    cut.append(e)
    for f in fs:
        ls = {l.vert: l[uv].uv for l in f.loops}
        a, b = ls[e.verts[0]], ls[e.verts[1]]
        steps = max(2, int(math.hypot((b.x - a.x) * W, (b.y - a.y) * H)))
        for t in np.linspace(0, 1, steps):
            x = (a.x + (b.x - a.x) * t) * W
            y = (a.y + (b.y - a.y) * t) * H
            for dy in range(-rr, rr + 1):
                for dx in range(-rr, rr + 1):
                    xi, yi = int(x) + dx, int(y) + dy
                    if 0 <= xi < W and 0 <= yi < H:
                        d = math.hypot(xi + 0.5 - x, yi + 0.5 - y)
                        if d < R + 1:
                            glow[yi, xi] = max(glow[yi, xi], min(1.0, R + 1 - d))
lin = CYAN ** 2.2
px[..., :3] = px[..., :3] * DARK * (1 - glow[..., None]) + lin * glow[..., None]
img.pixels.foreach_set(px.ravel())
img.pack()
em = bpy.data.images.new("golem_glow", W, H)
e_px = np.zeros((H, W, 4), dtype=np.float32)
e_px[..., :3] = lin * glow[..., None]
e_px[..., 3] = 1
em.pixels.foreach_set(e_px.ravel())
em.pack()
bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
en = mat.node_tree.nodes.new("ShaderNodeTexImage")
en.image = em
mat.node_tree.links.new(en.outputs["Color"], bsdf.inputs["Emission Color"])
bsdf.inputs["Emission Strength"].default_value = GLOW

# each stone apart: split the edges between them
crack_at = [v.co.copy() for e in cut for v in e.verts]
bmesh.ops.split_edges(bm, edges=cut)
bm.to_mesh(me)
bm.free()
attr = me.attributes.new("_stone", "FLOAT", "POINT")
vals = [0.0] * len(me.vertices)
for p in me.polygons:
    for v in p.vertices:
        vals[v] = float(stone[p.index])
attr.data.foreach_set("value", vals)

# the cyan core: the body shrunk inward, soft-weighted like the body (_stone 0)
core = o.copy()
core.data = me.copy()
bpy.context.scene.collection.objects.link(core)
cm = core.data
# seen only through the cracks: only its part within NEAR of one is kept (cut down by decimation instead, its big
# triangles bridged the gaps between arm and body, cyan sheets across the Golem)
cbm = bmesh.new()
cbm.from_mesh(cm)
bmesh.ops.remove_doubles(cbm, verts=cbm.verts, dist=1e-3)
cbm.normal_update()
for v in cbm.verts:
    v.co -= v.normal * 0.04
crack = kdtree.KDTree(len(crack_at))
for i, c in enumerate(crack_at):
    crack.insert(c, i)
crack.balance()
far = [f for f in cbm.faces if all(crack.find(v.co)[2] > NEAR for v in f.verts)]
bmesh.ops.delete(cbm, geom=far, context="FACES")
cbm.to_mesh(cm)
cbm.free()
cm.attributes["_stone"].data.foreach_set("value", [0.0] * len(cm.vertices))
ether = bpy.data.materials.new("ether")
ether.use_nodes = True
eb = ether.node_tree.nodes["Principled BSDF"]
eb.inputs["Base Color"].default_value = (*(CYAN ** 2.2), 1)
eb.inputs["Emission Color"].default_value = (*(CYAN ** 2.2), 1)
eb.inputs["Emission Strength"].default_value = 0.55  # as the Golem D3's core (golem_d3.py)
cm.materials.clear()
cm.materials.append(ether)
core.name = "ether"
mat.name = "meshy"

bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_attributes=True, export_image_format="JPEG", export_jpeg_quality=88, export_apply=True)
print(f"golemstones {src} -> {dst}")
