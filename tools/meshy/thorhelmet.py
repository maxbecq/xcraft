"""Thor David's helmet made anew in Blender (05/12): the user found the generated one (thor-david-e2) not straight where
it should be. Built from the board's views (xcraft-revues/dieux/canon-david/thor/chatgpt-fiche-david) out of flat
facets: a closed dome with a ridge down its front, a black visor in a flared Y, two wings of five thick feathers.
v2 (05/12, the main session's review of v1: too big, a straight T, flat wings, paper-thin facets, a massive back):
sized and set by the brooches against the board, the visor flared, the wings in volume, a keel and a brow ridge, a
thin nape over a thinned neck.
It replaces the generated helmet on the game model, as made by tools/meshy/thordavid.py: the old helmet's faces (all
above the chin, the cape's aside) are deleted, the new one joined to the body (the rig moves it with the head) and
coloured from texels of the body's own texture (its gold, the visor's black), so the model keeps one material.
Usage: Blender -b --factory-startup -P thorhelmet.py -- in.glb out.glb"""
import sys, math, bpy, bmesh, numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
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
# v2 (05/12), measured off the board's face, profile and back, scaled and set by the brooches (the model's at z 3.153,
# 0.571 apart): a skull cap 0.41 wide, 0.40 deep, its crown at 3.905; the cheeks come down to 3.295 in front, the nape
# stops at 3.385, above the cape. Rings of 10 points (one at the front: a keel runs down it), from the cheeks up: (height,
# half width, front, back); the bottom rings' backs lifted (the nape), the cheeks narrower than the eyes (they turn in),
# a ridge at the brow.
RINGS = [(3.295, 0.168, -0.035, 0.335), (3.43, 0.205, -0.048, 0.34), (3.61, 0.21, -0.05, 0.335),
         (3.69, 0.205, -0.072, 0.335), (3.755, 0.18, -0.04, 0.32), (3.83, 0.125, 0.01, 0.28), (3.878, 0.065, 0.06, 0.22)]
LIFT = (0.09, 0.0)   # the bottom ring's back raised so much: the nape, above the cape
KEEL = 0.018         # the front point pushed out: a ridge down the face, so its two sides take the light apart
TOP = (3.905, 0.12)
N = 10
rings = []
for r, (z, hw, fr, bk) in enumerate(RINGS):
    yc, ry = (fr + bk) / 2, (bk - fr) / 2
    ring = []
    for k in range(N):
        t = 2 * math.pi * k / N
        s, c = math.sin(t), math.cos(t)
        sx, sc = math.copysign(abs(s) ** 0.75, s), math.copysign(abs(c) ** 0.75, c)
        lift = LIFT[r] * (1 - c) / 2 if r < len(LIFT) else 0
        keel = KEEL if k == 0 and 0 < r < len(RINGS) - 1 else 0
        ring.append(hb.verts.new((CX + hw * sx, yc - ry * sc - keel, z + lift)))
    rings.append(ring)
top = hb.verts.new((CX, TOP[1], TOP[0]))
for a, b in zip(rings, rings[1:]):
    for k in range(N):
        gold.append(hb.faces.new((a[k], a[(k + 1) % N], b[(k + 1) % N], b[k])))
for k in range(N):
    gold.append(hb.faces.new((rings[-1][k], rings[-1][(k + 1) % N], top)))
gold.append(hb.faces.new(list(reversed(rings[0]))))  # closed underneath: no seeing into it from below
bmesh.ops.recalc_face_normals(hb, faces=hb.faces[:])

# The visor: a flared Y as the board's, black plates laid on the shell's front, a hair proud of it (rays from ahead
# find the shell). (dx from the middle, height): the stem widening to the chin, the branches rising outwards.
hb.verts.ensure_lookup_table(); hb.faces.ensure_lookup_table()
tree = BVHTree.FromBMesh(hb)
def on_shell(x, z):
    hit = tree.ray_cast(Vector((x, -2.0, z)), Vector((0, 1, 0)))
    return hit[0] - Vector((0, 0.006, 0)) if hit[0] else None
def plate(p00, p10, p11, p01, nx, nz):  # a quad's corners (dx, z), bilinear: its edges stay straight seen from ahead
    def at(u, v):
        x = (1 - u) * (1 - v) * p00[0] + u * (1 - v) * p10[0] + u * v * p11[0] + (1 - u) * v * p01[0]
        z = (1 - u) * (1 - v) * p00[1] + u * (1 - v) * p10[1] + u * v * p11[1] + (1 - u) * v * p01[1]
        return on_shell(CX + x, z)
    vs = [[hb.verts.new(at(i / nx, j / nz)) for i in range(nx + 1)] for j in range(nz + 1)]
    for j in range(nz):
        for i in range(nx):
            black.append(hb.faces.new((vs[j][i], vs[j][i + 1], vs[j + 1][i + 1], vs[j + 1][i])))
STEM_LO, STEM_HI, NOTCH = (0.05, 3.312), (0.04, 3.562), (0.0, 3.612)
BR_LO, BR_TIP = (0.112, 3.62), (0.12, 3.665)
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
    P = lambda a, b, o=0.0: hb.verts.new(root + d * (a * length) + side * (b * width) + n * o)
    # a long blade drawn to a point, as the board's
    L0, L1, T, R1, R0 = P(0, -0.4), P(0.55, -0.5), P(1, 0.1), P(0.5, 0.5), P(0, 0.4)
    for o in (thick, -thick):
        S0, S1, S2 = P(0, 0, o), P(0.4, 0, o), P(0.82, 0, o * 0.6)
        for f in ((L0, L1, S1, S0), (L1, T, S2, S1), (T, R1, S2), (R1, S1, S2), (R1, R0, S0, S1), (R0, L0, S0)):
            gold.append(hb.faces.new(f))
for sd in (-1, 1):
    n = Vector((sd * 0.7, -0.7, 0))
    for k, (ang, length, width) in enumerate(((22, 0.56, 0.14), (36, 0.51, 0.13), (50, 0.46, 0.12), (64, 0.40, 0.11), (78, 0.33, 0.10))):
        a = math.radians(ang)
        d = Vector((sd * math.sin(a) * 0.8, math.sin(a) * 0.5 + 0.10, math.cos(a)))
        root = Vector((CX + sd * (0.19 + 0.006 * k), 0.16 + 0.012 * k, 3.60 - 0.03 * k)) - n * (0.014 * k)
        feather(root, d, n, length, width, 0.022)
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
