"""The Golem of the eq-0512 board (golem-final/ceinture, Meshy 7.1 from three views, cut down to 12 000 faces, the user
08/12): its stones made solid parts of their own for the game's rig (render/godrig.ts RigSpec.stones), which rolls
them as it walks.

Stones: read on the full Meshy model HI, whose grooves are sharp: its vertices sunk deepest below their neighbourhood
(the lowest GROOVE share) are groove, the rest falls into connected pieces; each face of the cut-down model takes the
piece nearest it. Pieces under MIN faces join the neighbour they share most edges with, then
the smallest join theirs until COUNT are left, within an arm, a leg or the trunk. Each region becomes a stone:
its edges split from its neighbours', each open rim closed by a cap of smoothed rings sunk inside it (a solid: parted, it shows
stone, never its hollow), its vertices carrying `_stone` (its number from 1). The blue belt (the team colour, its texels
blue) is worn rigid on the chest (`_stone` -1). No cracks and no light: the stones are not joined (the user 08/12). The
board's two cyan eye slits are sheets laid on the head (Meshy lost them), lit by an emissive map of their cyan alone.
Fuller (the user 08/12): each stone swollen about its middle into the gaps, the Golem brought back to its height.

Usage: Blender -b --factory-startup -P tools/meshy/golemstones.py -- in.glb out.glb hi.glb [MIN CORE RINGS SEED]  (env COUNT: stones left, 24; CAP_T: the cap rings, 0.25,0.5,0.75; CAP_D, CAP_HIT: their depth, 0.6 of the rim and at most 0.7 of the way across; GROW: each stone swollen, 1.12; EYE: the eyes' height, offset, width, height in shares of the Golem's, 0.746,0.031,0.025,0.009; EYE_GLOW: their emission strength, 1)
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
# only the band itself: stray blue faces elsewhere (between the legs) go to the stones
bm.faces.ensure_lookup_table()
parts, seen = [], set()
for i in belt:
    if i in seen:
        continue
    seen.add(i)
    todo, part = [i], []
    while todo:
        j = todo.pop()
        part.append(j)
        for e in bm.faces[j].edges:
            for g in e.link_faces:
                if g.index in belt and g.index not in seen:
                    seen.add(g.index)
                    todo.append(g.index)
    parts.append(part)
belt = set(max(parts, key=len)) if parts else set()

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

# then fewer, bigger stones (the user 08/12: too many loose ones): the smallest joins the neighbour it shares most
# edges with, until COUNT are left; never across the body's parts (an arm, a leg, the trunk), or a stone would span a
# joint and stiffen it (godrig binds each stone whole to one bone)
COUNT = int(__import__("os").environ.get("COUNT", 24))


def part_of(c):
    if abs(c.x) > 0.38 * (lhi[2] - llo[2]) / 1.9:
        return "arm+" if c.x > 0 else "arm-"
    if c.z < llo[2] + 0.85 * (lhi[2] - llo[2]) / 1.9:
        return "leg+" if c.x > 0 else "leg-"
    return "trunk"


fpart = [part_of(f.calc_center_median()) for f in bm.faces]
while True:
    size = Counter(r for r in region if r >= 0)
    if len(size) <= COUNT:
        break
    rpart = {r: Counter(fpart[i] for i, x in enumerate(region) if x == r).most_common(1)[0][0] for r in size}
    done = False
    for _, r in sorted((n, r) for r, n in size.items()):
        shared = Counter()
        for f in bm.faces:
            if region[f.index] != r:
                continue
            for e in f.edges:
                for g in e.link_faces:
                    k = region[g.index]
                    if k >= 0 and k != r and rpart[k] == rpart[r]:
                        shared[k] += 1
        if shared:
            k = shared.most_common(1)[0][0]
            region = [k if x == r else x for x in region]
            done = True
            break
    if not done:
        break

# number the stones from 1
ids = {r: i + 1 for i, r in enumerate(sorted(set(r for r in region if r >= 0)))}
stone = [(-1 if f.index in belt else ids[region[f.index]]) for f in bm.faces]
print(f"STONES {len(ids)} belt faces {len(belt)}")

# the eyes: two cyan slits under the brow, as on the board (Meshy lost them); their place and size in shares of the
# Golem's height, read on the board's front view. Each is a little sheet of its own laid on the head (eye_sheets, once
# the stones are closed), so its edges are the sheet's, straight and sharp (the user 08/12: painted on the texture,
# their edges were jagged); the sheet's UVs all point to a strip of plain cyan that no face of the model reads
from mathutils.bvhtree import BVHTree
EZ, EX, EW, EH = (float(x) for x in __import__("os").environ.get("EYE", "0.746,0.031,0.025,0.009").split(","))
lo3 = Vector(lp.min(axis=0))
hi3 = Vector(lp.max(axis=0))
h3 = hi3.z - lo3.z
bvh = BVHTree.FromBMesh(bm)  # the body as it stands, whole
# their cyan: a strip added along the top of the texture (every UV squeezed under it), wide, so the texture's smaller
# mipmaps far off still read cyan; Meshy's atlas has no room of its own left for it
H0, H2 = H, H + H // 16
for f in bm.faces:
    for l in f.loops:
        l[uv].uv.y *= H / H2
lin = CYAN ** 2.2 * 0.25  # dim under its light: lit cyan on full cyan washed out to white
px2 = np.ones((H2, W, 4), dtype=np.float32)
px2[:H] = px
px2[H:, :, :3] = lin
EYE_UV = Vector((0.5, (H + H2) / 2 / H2))
img = bpy.data.images.new("golem_colour", W, H2)
img.pixels.foreach_set(px2.ravel())
img.pack()
tex_node.image = img
px, H = px2, H2  # texel() reads the new one, its UVs squeezed
# and lit (the user 08/12, "lueur oui"): an emissive map that is black but for that strip, so the light stays in the
# eye, no halo round it; in the cyan of the Minotaure Roi's crown gems (render/units.ts gemHalo, 0x5ff6ff)
GEM = np.array([0x5F, 0xF6, 0xFF]) / 255
EYE_GLOW = float(__import__("os").environ.get("EYE_GLOW", 1.0))
lit = np.zeros((H2, W, 4), dtype=np.float32)
lit[..., 3] = 1
lit[H0:, :, :3] = GEM ** 2.2
eye_img = bpy.data.images.new("golem_eyes", W, H2)
eye_img.pixels.foreach_set(lit.ravel())
eye_img.pack()
bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
eye_node = mat.node_tree.nodes.new("ShaderNodeTexImage")
eye_node.image = eye_img
uv_in = tex_node.inputs["Vector"].links
if uv_in:
    mat.node_tree.links.new(uv_in[0].from_socket, eye_node.inputs["Vector"])
mat.node_tree.links.new(eye_node.outputs["Color"], bsdf.inputs["Emission Color"])
bsdf.inputs["Emission Strength"].default_value = EYE_GLOW

# each stone apart: split the edges between them
sl = bm.faces.layers.int.new("stone")
for f in bm.faces:
    f[sl] = stone[f.index]
# (and Meshy's non-manifold edges, three faces or more on one edge: split, they become rims the fans close)
cut = [e for e in bm.edges if len(e.link_faces) > 2 or len(e.link_faces) == 2 and stone[e.link_faces[0].index] != stone[e.link_faces[1].index]]
bmesh.ops.split_edges(bm, edges=cut)

# each stone closed into a solid (the user 08/12: parted, the stones showed hollow): its open rim fanned to a point
# inside it, under the middle of its face, the fan in the colour of the stone's own middle
faces = {}
for f in bm.faces:
    faces.setdefault(f[sl], []).append(f)
inner_uv = {}
for k, fs in faces.items():
    c = sum((f.calc_center_median() for f in fs), Vector()) / len(fs)
    # its middle in stone green: never the blue of the belt or the gold of a band (seen down a gap, the caps read as
    # the stone's inside); the belt's caps in the green of the biggest stone
    green = [f for f in fs if (lambda t: t[1] - max(t[0], t[2]) > 0.25)(texel(f)[:3])]
    mid = min(green, key=lambda f: (f.calc_center_median() - c).length) if green else None
    if mid is not None:
        inner_uv[k] = sum((l[uv].uv for l in mid.loops), Vector((0, 0))) / len(mid.loops)  # its middle, not a corner on the island's edge
big = max((k for k in faces if k != -1), key=lambda k: len(faces[k]))
for k in faces:
    inner_uv.setdefault(k, inner_uv[big])
# the open rims: boundary edges in connected loops, each closed by a fan to its own middle, a little inside
rim = [e for e in bm.edges if len(e.link_faces) == 1]
up = {}


def find(x):
    while up.get(x, x) != x:
        x = up[x]
    return x


for e in rim:
    a, b = (find(v.index) for v in e.verts)
    if a != b:
        up[a] = b
loops = {}
for e in rim:
    loops.setdefault(find(e.verts[0].index), []).append(e)
fan = 0
CAP_D = float(__import__("os").environ.get("CAP_D", 0.6))  # the cap's depth, in the rim's size
CAP_HIT = float(__import__("os").environ.get("CAP_HIT", 0.7))
CAP_T = [float(t) for t in __import__("os").environ.get("CAP_T", "0.25,0.5,0.75").split(",")]  # the rings' depth, 0 rim to 1 middle


def cap_face(vs_, k_, f_):
    global fan
    try:
        nf = bm.faces.new(vs_)
    except ValueError:
        return
    nf[sl] = k_
    nf.material_index = f_.material_index
    nf.smooth = True
    for lo in nf.loops:
        lo[uv].uv = inner_uv[k_]
    fan += 1


for es in loops.values():
    vs = {v for e in es for v in e.verts}
    c = sum((v.co for v in vs), Vector()) / len(vs)
    n = sum((e.link_faces[0].normal for e in es), Vector())
    nn = n.normalized() if n.length > 1e-9 else Vector()
    size = max((v.co - c).length for v in vs)
    # the rim walked the way its faces wind: x -> succ[x], so (x, succ[x], inside) faces the right way
    succ, ok = {}, True
    for e in es:
        f = e.link_faces[0]
        l = next(l for l in f.loops if l.edge == e)
        ok = ok and l.link_loop_next.vert not in succ
        succ[l.link_loop_next.vert] = l.vert
    k, f0 = es[0].link_faces[0][sl], es[0].link_faces[0]
    # (was 1.6 deep, a cone: its point stood out as a spike when the stone tumbled; now a dome, 0.6)
    # deep enough that the cap is the stone's rounded back, not a flat cut when it turns (the user 08/12); a dome in
    # rings, not one fan to a point: a fan's long thin faces showed as a star once the stone turned (the user 08/12)
    # deeper caps for a fuller Golem, but never out through the far side: no deeper than CAP_HIT of the way to the
    # surface across (the body as it stood before the split, `bvh`)
    _, _, _, across = bvh.ray_cast(c, -nn) if nn.length else (None, None, None, None)
    depth = CAP_D * size if across is None else min(CAP_D * size, CAP_HIT * across)
    centre = bm.verts.new(c - nn * depth)
    if not ok:
        for x, y in succ.items():
            cap_face((x, y, centre), k, f0)
        continue
    # the rim zigzags at Meshy's triangle scale: its strips fanned to the middle showed as pleats, so a ring just
    # inside it follows the rim smoothed along itself, and the rings further in shrink that smooth one
    pred = {y: x for x, y in succ.items()}
    sm = {x: x.co.copy() for x in succ}
    for _ in range(40):
        sm = {x: 0.5 * sm[x] + 0.25 * (sm[pred[x]] + sm[succ[x]]) for x in succ}
    ring = {x: x for x in succ}
    # a dome, round to its middle: a cone's point came out as a great green spike once the stone tumbled (the user 08/12)
    for t in CAP_T:
        a = t * math.pi / 2
        nxt = {x: bm.verts.new(c + (sm[x] - c) * math.cos(a) - nn * depth * math.sin(a)) for x in succ}
        for x, y in succ.items():
            cap_face((ring[x], ring[y], nxt[y], nxt[x]), k, f0)
        ring = nxt
    for x, y in succ.items():
        cap_face((ring[x], ring[y], centre), k, f0)


def eye_sheets():
    """Each eye a flat rectangle facing the front, just before the frontmost point of the head behind it (cast from
    -y over the slit), of the stone it lies on, every UV on the cyan block: four straight edges, whatever the stone's
    relief (laid on the surface, its lower edge sank under the brow)."""
    bvh_ = BVHTree.FromBMesh(bm)
    bm.faces.ensure_lookup_table()
    lift = 0.003 * h3
    z = lo3.z + EZ * h3
    for side in (-1, 1):
        cx = (lo3.x + hi3.x) / 2 + side * EX * h3
        hits = [bvh_.ray_cast(Vector((cx + (i / 8 - 0.5) * EW * h3, lo3.y - 1, z + (j / 3 - 0.5) * EH * h3)), Vector((0, 1, 0)))
                for i in range(9) for j in range(4)]
        assert all(h[0] is not None for h in hits), "an eye missed the head"
        y = min(h[0].y for h in hits) - lift
        bm.faces.ensure_lookup_table()
        k_ = bm.faces[hits[len(hits) // 2][2]][sl]
        x0, x1 = cx - EW * h3 / 2, cx + EW * h3 / 2
        z0, z1 = z - EH * h3 / 2, z + EH * h3 / 2
        f = bm.faces.new([bm.verts.new(Vector(p)) for p in ((x0, y, z0), (x0, y, z1), (x1, y, z1), (x1, y, z0))])
        f.normal_update()
        if f.normal.y > 0:
            f.normal_flip()
        f[sl] = k_
        f.smooth = False
        for lo in f.loops:
            lo[uv].uv = EYE_UV


open_edges = sum(1 for e in bm.edges if len(e.link_faces) == 1)
print(f"CLOSED {len(faces)} parts, {len(loops)} rims, {fan} fan faces, open edges left {open_edges}")
bm.faces.ensure_lookup_table()
eye_sheets()  # before the swelling, so the eyes swell with the head
# fuller (the user 08/12: "moins creux, les blocs plus gros"): each stone swollen about its own middle by GROW, into
# the gaps round it, then the whole Golem brought back to its height and feet so it keeps its size in game
GROW = float(__import__("os").environ.get("GROW", 1.12))
if GROW != 1:
    lo0 = Vector([min(v.co[i] for v in bm.verts) for i in range(3)])
    hi0 = Vector([max(v.co[i] for v in bm.verts) for i in range(3)])
    of = {}
    for f in bm.faces:
        for v in f.verts:
            of[v] = f[sl]
    mid = {}
    for v, k in of.items():
        mid.setdefault(k, []).append(v.co)
    mid = {k: sum(cs, Vector()) / len(cs) for k, cs in mid.items()}
    for v, k in of.items():
        if k != -1:
            v.co = mid[k] + (v.co - mid[k]) * GROW
    lo1 = Vector([min(v.co[i] for v in bm.verts) for i in range(3)])
    hi1 = Vector([max(v.co[i] for v in bm.verts) for i in range(3)])
    z = 2 if (hi0 - lo0).z > (hi0 - lo0).y else 1  # up: z in Blender, y if the import left it so
    k_ = (hi0[z] - lo0[z]) / (hi1[z] - lo1[z])
    foot0, foot1 = (lo0 + hi0) / 2, (lo1 + hi1) / 2
    foot0[z], foot1[z] = lo0[z], lo1[z]
    for v in bm.verts:
        v.co = foot0 + (v.co - foot1) * k_
    print(f"GROW {GROW}: back to height by {k_:.3f}")
stone = [f[sl] for f in bm.faces]

bm.to_mesh(me)
bm.free()
attr = me.attributes.new("_stone", "FLOAT", "POINT")
vals = [0.0] * len(me.vertices)
for p in me.polygons:
    for v in p.vertices:
        vals[v] = float(stone[p.index])
attr.data.foreach_set("value", vals)
mat.name = "meshy"

bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_attributes=True, export_image_format="JPEG", export_jpeg_quality=88, export_apply=True)
print(f"golemstones {src} -> {dst}")
