"""Thor David's helmet made anew in Blender (05/12): the user found the generated one (thor-david-e2) not straight where
it should be. Built from the board's views (xcraft-revues/dieux/canon-david/thor/chatgpt-fiche-david) out of flat
facets: a closed dome with a ridge down its front, a black T-shaped visor, two wings of four cut feathers.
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
CX, CY, Z0 = 0.11, 0.20, 3.29
SX, SY, SZ = 1.08, 1.15, 1.13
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

# --- the new helmet, in its own mesh (joined at the end) ---
hb = bmesh.new()
gold, black = [], []
# The shell: rings of 10 points (one at the front, so a ridge runs down it), from the chin up. (height above the chin,
# half width, front, back): straight cheeks, the widest at the eyes, a dome over them.
RINGS = [(0.00, 0.145, -0.03, 0.40), (0.13, 0.17, -0.06, 0.44), (0.25, 0.19, -0.065, 0.455), (0.31, 0.19, -0.085, 0.455),
         (0.39, 0.175, -0.06, 0.445), (0.47, 0.135, -0.01, 0.40), (0.535, 0.075, 0.07, 0.33)]  # 0.31: the brow, a ridge
TOP = (0.585, 0.19)  # a point, as the board's crown
N = 10
rings = []
for hh, hw, fr, bk in RINGS:
    yc, ry = (fr + bk) / 2, (bk - fr) / 2
    ring = []
    for k in range(N):
        t = 2 * math.pi * k / N
        s, c = math.sin(t), math.cos(t)
        # A little squarer than an ellipse: flat cheeks, a flat back.
        sx, sc = math.copysign(abs(s) ** 0.75, s), math.copysign(abs(c) ** 0.75, c)
        ring.append(hb.verts.new((CX + SX * hw * sx, CY + SY * ((yc - CY) - ry * sc), Z0 + SZ * hh)))
    rings.append(ring)
top = hb.verts.new((CX, CY + SY * (TOP[1] - CY), Z0 + SZ * TOP[0]))
for a, b in zip(rings, rings[1:]):
    for k in range(N):
        gold.append(hb.faces.new((a[k], a[(k + 1) % N], b[(k + 1) % N], b[k])))
for k in range(N):
    gold.append(hb.faces.new((rings[-1][k], rings[-1][(k + 1) % N], top)))
gold.append(hb.faces.new(list(reversed(rings[0]))))  # the chin closed: no seeing into it from below
bmesh.ops.recalc_face_normals(hb, faces=hb.faces[:])

# The T visor: a black plate laid on the shell's front, a hair proud of it (rays from ahead find the shell).
hb.verts.ensure_lookup_table(); hb.faces.ensure_lookup_table()
tree = BVHTree.FromBMesh(hb)
def on_shell(x, z):
    hit = tree.ray_cast(Vector((x, -2.0, z)), Vector((0, 1, 0)))
    return hit[0] - Vector((0, 0.006, 0)) if hit[0] else None
def plate(x0, x1, z0, z1, nx, nz):
    grid = [[on_shell(x0 + (x1 - x0) * i / nx, z0 + (z1 - z0) * j / nz) for i in range(nx + 1)] for j in range(nz + 1)]
    vs = [[hb.verts.new(p) for p in row] for row in grid]
    for j in range(nz):
        for i in range(nx):
            black.append(hb.faces.new((vs[j][i], vs[j][i + 1], vs[j + 1][i + 1], vs[j + 1][i])))
plate(CX - 0.14, CX + 0.14, SZ * 0.235 + Z0, SZ * 0.305 + Z0, 12, 2)  # the eyes' slit, under the brow
plate(CX - 0.052, CX + 0.052, Z0 + 0.005, SZ * 0.235 + Z0, 2, 6)     # the slot down to the chin

# The wings: four feathers each, fanned from the temple up and out, swept back; flat blades with a thickness.
def feather(root, d, n, length, width, thick=0.024):
    d, n = d.normalized(), n.normalized()
    side = d.cross(n).normalized()
    pts2 = [(0, -0.3), (0.25, -0.5), (1.0, 0.0), (0.25, 0.5), (0, 0.3)]
    ring = []
    for off in (-thick / 2, thick / 2):
        ring.append([hb.verts.new(root + d * (a * length) + side * (b * width) + n * off) for a, b in pts2])
    f0 = hb.faces.new(ring[0]); f1 = hb.faces.new(list(reversed(ring[1])))
    gold.extend((f0, f1))
    for k in range(len(pts2)):
        gold.append(hb.faces.new((ring[0][(k + 1) % len(pts2)], ring[0][k], ring[1][k], ring[1][(k + 1) % len(pts2)])))
for side in (-1, 1):
    root = Vector((CX + side * 0.19, CY + 0.05, Z0 + SZ * 0.4))
    for k, (ang, length, width) in enumerate(((14, 0.52, 0.17), (30, 0.45, 0.16), (46, 0.38, 0.15), (62, 0.30, 0.13))):
        a = math.radians(ang)
        d = Vector((side * math.sin(a), 0.3, math.cos(a)))
        feather(root + Vector((side * 0.01 * k, 0.03 * k, -0.035 * k)), d, Vector((side * 0.55, -1, 0)), length, width)
bmesh.ops.recalc_face_normals(hb, faces=hb.faces[:])

helm_me = bpy.data.meshes.new("casque"); hb.to_mesh(helm_me)
helm_me.uv_layers.new(name="UVMap")
gi = {f.index for f in gold}; bi = {f.index for f in black}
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
