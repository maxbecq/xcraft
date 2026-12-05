"""Thor David's helmet made anew in Blender (05/12): the user found the generated one (thor-david-e2) not straight where
it should be. Built from the board's views (xcraft-revues/dieux/canon-david/thor/chatgpt-fiche-david) out of flat
facets: a closed dome with a ridge down its front, a black visor in a flared Y, two wings of four thick feathers.
v3 (05/12, the user): fitted facet by facet to a Codex turnaround of the helmet alone by overlaying renders in a loop
(xcraft-revues/dieux/thor/david/casque-ref). v2 (05/12, the main session's review of v1: too big, a straight T, flat wings, paper-thin facets, a massive back):
sized and set by the brooches against the board, the visor flared, the wings in volume, a keel and a brow ridge, a
thin nape over a thinned neck.
It replaces the generated helmet on the game model, as made by tools/meshy/thordavid.py: the old helmet's faces (all
above the chin, the cape's aside) are deleted, the new one joined to the body (the rig moves it with the head) and
coloured from texels of the body's own texture (its gold, the visor's black), so the model keeps one material.
v5 (05/12): the wings' blades each in the plane least edge-on from every side (one was a thin spike at 3/4), a narrower
low back, a rounder profile; an optional gold (r,g,b), looked for over the whole texture.
Usage: Blender -b --factory-startup -P thorhelmet.py -- in.glb out.glb [r,g,b]"""
import sys, math, bpy, bmesh, numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
args = sys.argv[sys.argv.index("--") + 1:]
src, dst = args[:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = bpy.data.objects["corps"]
me = body.data

# Blender frame: z up, front -y. The helmet's place, read off the generated one: centred on x 0.11, y 0.20, its chin
# at 3.24; made a little higher and broader than it (the board's helmet, beside its brooches), the wings' tips at 4.1.
CX, Z0 = 0.105, 3.29  # the neck's middle; Z0 bounds the old helmet's search
cape = np.zeros(len(me.vertices)); me.attributes["_CAPE"].data.foreach_get("value", cape)

# Texels to colour it with: the generated helmet's gold (its faces above the brow) and its visor's black.
img = me.materials[0].node_tree.nodes["Principled BSDF"].inputs["Base Color"].links[0].from_node.image
w, h = img.size
px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
uv = me.uv_layers["UVMap"].data
gold_uv = black_uv = None
best_gold = 9
BOARD_GOLD = np.array([0.97, 0.70, 0.20])  # the board's helmet, lit side
for p in me.polygons:
    c = p.center
    if c.z < Z0 + 0.1 or abs(c.x - CX) > 0.25 or cape[p.vertices[0]] > 0.5: continue
    u = sum((uv[li].uv for li in p.loop_indices), Vector((0, 0))) / p.loop_total
    r, g, b = px[min(h - 1, int(u.y * h)), min(w - 1, int(u.x * w)), :3]
    if r + g + b < 0.12 and black_uv is None: black_uv = u.copy()
    d = float(np.abs(np.array([r, g, b]) - BOARD_GOLD).sum())
    if d < best_gold: best_gold, gold_uv = d, u.copy()
if len(args) > 2:  # another gold: the texel nearest it, over the whole texture, in the middle of a block of 4x4 as like
    want = np.array([float(c) for c in args[2].split(",")])
    blocks = px[:h // 4 * 4, :w // 4 * 4, :3].reshape(h // 4, 4, w // 4, 4, 3)
    spread = blocks.max(axis=(1, 3)) - blocks.min(axis=(1, 3))
    cost = np.abs(blocks.mean(axis=(1, 3)) - want).sum(-1) + 2 * spread.sum(-1)
    by, bx = np.unravel_index(np.argmin(cost), cost.shape)
    gold_uv = Vector(((bx * 4 + 2) / w, (by * 4 + 2) / h))
    best_gold = float(np.abs(blocks[by, :, bx].mean(axis=(0, 1)) - want).sum())
    print("gold asked", want, "got", blocks[by, :, bx].mean(axis=(0, 1)))
print("gold uv", gold_uv, "gold off by %.2f" % best_gold, "black uv", black_uv)

# The generated helmet out: its gold and black faces above the shoulders, wings and all (not the cape, nor the neck's
# skin, which goes up into the new one).
def texel(f):
    u = sum((l[uvl].uv for l in f.loops), Vector((0, 0))) / len(f.loops)
    return px[min(h - 1, int(u.y * h)), min(w - 1, int(u.x * w)), :3]
bm = bmesh.new(); bm.from_mesh(me)
uvl = bm.loops.layers.uv["UVMap"]
def helmet_colour(f):
    r, g, b = texel(f)
    return (r > 0.5 and b < 0.35) or r + g + b < 0.3
old = [f for f in bm.faces if all(v.co.z > 3.2 and abs(v.co.x - CX) < 0.75 and cape[v.index] < 0.5 for v in f.verts)
       and (helmet_colour(f) or f.calc_center_median().z > Z0 + 0.12)]
print("old helmet faces", len(old))
bmesh.ops.delete(bm, geom=old, context="FACES")
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
bm.to_mesh(me); bm.free()

# The neck under it thinned (05/12, v2: the board's is about half as deep as the generated one): above 3.30, out of
# sight but for the nape, its back drawn in towards the front, so the helmet's back can be thin and stop above the cape.
bm = bmesh.new(); bm.from_mesh(me)
for v in bm.verts:
    x, y, z = v.co
    if z > 3.30 and y > 0.15 and abs(x - 0.10) < 0.3 and cape[v.index] < 0.5:
        v.co.y = 0.15 + (y - 0.15) * (1 - 0.45 * min(1.0, (z - 3.30) / 0.1))
# the old neck's ragged back edge (skin, some of it on the cape's edge), which would stick out between the nape and the cape
uvl = bm.loops.layers.uv["UVMap"]
def shard(f):
    c = f.calc_center_median()
    if c.z < 3.28 or c.y < 0.22 or abs(c.x - 0.10) > 0.3: return False
    r, g, b = texel(f)
    return r > 0.5 and b < r
bmesh.ops.delete(bm, geom=[f for f in bm.faces if shard(f)], context="FACES")
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
bm.to_mesh(me); bm.free()

# --- the new helmet, in its own mesh (joined at the end) ---
hb = bmesh.new()
gold, black = [], []
# v3 (05/12): fitted by overlay to a Codex turnaround of the helmet alone (xcraft-revues/dieux/thor/david/casque-ref,
# casque-2x2-v2.png), scaled by its crown and cheek tips, facet by facet: each plane of its front has its own here.
# Points (out from the middle, back from the face's plane, height), the right side's, mirrored for the left.
F = -0.05  # the face's plane
PT = dict(
    A=(0, 0.27, 3.905),      # the crown, set well back as in profile
    Q=(0, 0.12, 3.87), R0=(0, 0.37, 3.885),  # on the middle line, either side of the crown: a rounder profile
    K=(0, 0.02, 3.741),      # the bottom of the crown's kite: a ridge runs from it to the crown
    B=(0, -0.012, 3.615),    # the brow's point, over the visor
    K1=(0.097, 0.045, 3.777), S1=(0.14, 0.11, 3.815),  # the kite's side, the dome's shoulder
    W=(0.19, 0.07, 3.705), T1=(0.135, -0.006, 3.654),  # the temple's corners
    C1=(0.146, 0.0, 3.606), C2=(0.0475, -0.008, 3.559), C3=(0.06, 0.0, 3.297), C4=(0.139, 0.02, 3.452),  # the cheek plate
    O=(0.228, 0.10, 3.428),  # the cheek's outer corner, the widest
    U1=(0.15, 0.30, 3.85), U2=(0.20, 0.25, 3.68), U3=(0.215, 0.25, 3.45),  # the side
    V1=(0.17, 0.42, 3.72), Vm=(0.20, 0.44, 3.60), V2=(0.19, 0.44, 3.42),  # the back's side
    R1=(0, 0.42, 3.82), R2=(0, 0.49, 3.60), N=(0, 0.47, 3.40),            # the back's middle, down to the nape
)
V = {}
for name, (x, y, z) in PT.items():
    for sd in ((1,) if x == 0 else (1, -1)):
        V[name + ("" if sd > 0 else "'")] = hb.verts.new((CX + sd * x, F + y, z))
FACES = [("A", "Q", "K1"), ("Q", "K", "K1"), ("A", "K1", "S1"), ("K", "B", "T1", "K1"), ("K1", "T1", "W", "S1"),  # crown, brow, temple
         ("B", "C2", "C1", "T1"), ("C2", "C3", "C4", "C1"), ("C1", "C4", "O", "W"), ("C3", "O", "C4"),  # visor, cheek, side
         ("S1", "W", "U2", "U1"), ("U1", "U2", "Vm", "V1"), ("V1", "Vm", "R2", "R1"),
         ("W", "O", "U3", "U2"), ("U2", "U3", "V2", "Vm"), ("Vm", "V2", "N", "R2"),
         ("A", "S1", "U1"), ("A", "U1", "V1"), ("A", "V1", "R0"), ("R0", "V1", "R1")]
def mirror(n): return n if PT[n][0] == 0 else n + "'"
for f in FACES:
    gold.append(hb.faces.new([V[n] for n in f]))
    gold.append(hb.faces.new([V[mirror(n)] for n in reversed(f)]))
gold.append(hb.faces.new([V["B"], V["C2'"], V["C2"]]))            # between the visor's branches
gold.append(hb.faces.new([V["C2'"], V["C3'"], V["C3"], V["C2"]]))  # behind the visor's stem
# closed underneath (no seeing into it), from a point inside
rim = ["C3", "O", "U3", "V2", "N", "V2'", "U3'", "O'", "C3'"]
mid = hb.verts.new((CX, F + 0.25, 3.40))
for a, b in zip(rim, rim[1:] + rim[:1]):
    gold.append(hb.faces.new([V[b], V[a], mid]))
bmesh.ops.recalc_face_normals(hb, faces=hb.faces[:])

# The visor: a flared Y as the board's, black plates laid on the shell's front, a hair proud of it (rays from ahead
# find the shell). (dx from the middle, height): the stem widening to the chin, the branches rising outwards.
hb.verts.ensure_lookup_table(); hb.faces.ensure_lookup_table()
tree = BVHTree.FromBMesh(hb)
def on_shell(x, z):
    for dz in (0, 0.005, 0.01, 0.015, 0.02, 0.03):  # the shell's lower edge rises from the chin: the plate stops on it
        hit = tree.ray_cast(Vector((x, -2.0, z + dz)), Vector((0, 1, 0)))
        if hit[0]: return hit[0] - Vector((0, 0.006, 0))
def plate(p00, p10, p11, p01, nx, nz):  # a quad's corners (dx, z), bilinear: its edges stay straight seen from ahead
    def at(u, v):
        x = (1 - u) * (1 - v) * p00[0] + u * (1 - v) * p10[0] + u * v * p11[0] + (1 - u) * v * p01[0]
        z = (1 - u) * (1 - v) * p00[1] + u * (1 - v) * p10[1] + u * v * p11[1] + (1 - u) * v * p01[1]
        return on_shell(CX + x, z)
    vs = [[hb.verts.new(at(i / nx, j / nz)) for i in range(nx + 1)] for j in range(nz + 1)]
    for j in range(nz):
        for i in range(nx):
            black.append(hb.faces.new((vs[j][i], vs[j][i + 1], vs[j + 1][i + 1], vs[j + 1][i])))
STEM_LO, STEM_HI, NOTCH = (0.0475, 3.305), (0.0475, 3.559), (0.0, 3.606)
BR_LO, BR_TIP = (0.131, 3.61), (0.127, 3.654)
plate((-STEM_LO[0], STEM_LO[1]), STEM_LO, STEM_HI, (-STEM_HI[0], STEM_HI[1]), 2, 8)
for sd in (-1, 1):
    m = lambda p: (sd * p[0], p[1])
    corners = [m(STEM_HI), m(BR_LO), m(BR_TIP), NOTCH]
    if sd < 0: corners = [corners[1], corners[0], corners[3], corners[2]]
    plate(*corners, 6, 3)
plate((-STEM_HI[0], STEM_HI[1]), STEM_HI, NOTCH, NOTCH, 2, 2)  # the little V between the branches
black_vs = list({v for f in black for v in f.verts})
bmesh.ops.remove_doubles(hb, verts=black_vs, dist=1e-5)
black = [f for f in black if f.is_valid]

# The wings: five feathers each, thick (a diamond section, its spine standing out), fanned from the temple between
# nearly straight up and out, in a plane turned 45 degrees (out and back), so they read from ahead, in profile and
# from behind; each a little proud of the one below it.
def feather(root, d, n, length, width, thick):
    d, n = d.normalized(), n.normalized()
    side = d.cross(n).normalized()
    if side.dot(Vector((CX - root.x, 0, 1))) < 0: side = -side  # +side: the upper, inner edge, the same on both wings
    P = lambda a, b, o=0.0: hb.verts.new(root + d * (a * length) + side * (b * width) + n * o)
    # a broad flat blade, nearly a parallelogram, cut slantwise to its point, as the turnaround's
    L0, L1, T, R1, R0 = P(0, -0.3), P(0.72, -0.5), P(1, 0.4), P(0.78, 0.5), P(0, 0.3)
    for o in (thick, -thick):
        S0, S1, S2 = P(0, 0, o), P(0.4, 0, o), P(0.82, 0, o * 0.6)
        for f in ((L0, L1, S1, S0), (L1, T, S2, S1), (T, R1, S2), (R1, S1, S2), (R1, R0, S0, S1), (R0, L0, S0)):
            gold.append(hb.faces.new(f))
# four feathers a wing: their tips where the turnaround's front and profile put them (out from the middle, back from
# the face, height), their roots along the dome's side, from its shoulder down
TIPS = ((0.416, 0.60, 4.20, 0.19), (0.432, 0.66, 3.97, 0.175), (0.41, 0.65, 3.78, 0.16), (0.33, 0.60, 3.63, 0.15))
BLADE = {}
WS = 1.4  # the side and the 3/4 count for more than ahead: the wings stay broad from ahead, open at 3/4
for sd in (-1, 1):
    for k, (x, y, z, width) in enumerate(TIPS):
        root = Vector((CX + sd * 0.175, 0.24 + 0.01 * k, 3.73 - 0.035 * k)) - Vector((sd * 0.7, -0.7, 0)) * (0.03 * k)  # each one proud of the one above
        d = Vector((CX + sd * x, y, z)) - root
        # the blade's plane holds its length; of the planes that do, the one seen least edge-on from ahead, from the
        # side, from behind and from either 3/4 (a plane turned out and back was a thin spike over the helmet at 3/4)
        e1 = d.cross(Vector((0, 0, 1))).normalized(); e2 = d.cross(e1).normalized()
        views = [Vector(v).normalized() * w for v, w in (((1, 0, 0), WS), ((0, 1, 0), 1), ((1, 1, 0), WS), ((-1, 1, 0), WS))]
        if sd < 0:  # worked out once, on one wing, then mirrored: the two wings the same
            n = max((math.cos(t) * e1 + math.sin(t) * e2 for t in [i * math.pi / 90 for i in range(90)]),
                    key=lambda m: min(abs(m.dot(v)) for v in views))
            BLADE[k] = n
        else:
            n = Vector((-BLADE[k].x, BLADE[k].y, BLADE[k].z))
        feather(root, d, n, d.length, width, 0.022)
bmesh.ops.recalc_face_normals(hb, faces=hb.faces[:])
hb.faces.index_update()

helm_me = bpy.data.meshes.new("casque"); hb.to_mesh(helm_me)
helm_me.uv_layers.new(name="UVMap")
bi = {f.index for f in black}
for p in helm_me.polygons:
    p.use_smooth = False
    for li in p.loop_indices:
        helm_me.uv_layers["UVMap"].data[li].uv = black_uv if p.index in bi else gold_uv
hb.free()
helm = bpy.data.objects.new("casque", helm_me); bpy.context.scene.collection.objects.link(helm)
helm_me.materials.append(me.materials[0])
print("helmet faces", len(helm_me.polygons))

bpy.ops.object.select_all(action="DESELECT")
helm.select_set(True); body.select_set(True); bpy.context.view_layer.objects.active = body
bpy.ops.object.join()
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85,
                          export_apply=True, export_attributes=True)
print("->", dst)
