"""The Dieux's Golem, track D3 "pierres taillées" (xcraft-revues/dieux/lot2d-0512/golem-d/golem-D3-taillees.png,
validated 06/12): a body of cut stones, faceted with worn edges, blocks for fists and feet, matte teal; a red sash
(the team colour) over its left shoulder, a red loincloth, a short gold cannon held under its left arm, cyan light
between the stones and in its eyes.

Each stone is a part of its own for the game's rig (render/godrig.ts RigSpec.stones): its vertices carry `_stone`, the
stone's number (from 1; -1 for the sash, worn rigid on the chest), and the game binds each stone whole to a bone of its own, so in the "avalanche" walk the
stones loosen, roll and settle back, and in death they tumble down into a heap. The cyan core inside shows between
them as they part. The eyes, the loincloth and the cannon carry the number of the stone they sit on.

Usage (from the repo root):
  blender -b --factory-startup -P tools/blender/dieux/golem_d3.py -- public/models/golem.glb
1 Blender unit = 1 tile, facing -Y, feet on the ground at z = 0 (as tools/blender/dieux/export.py).
"""
import math
import random
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "public/models/golem.glb"
random.seed(1206)


def lin(c):
    """sRGB hex to linear RGB."""
    return tuple(((x / 255) / 12.92 if x / 255 <= 0.04045 else (((x / 255) + 0.055) / 1.055) ** 2.4) for x in ((c >> 16) & 255, (c >> 8) & 255, c & 255))


def material(name, color, rough=0.9, metal=0.0, glow=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*lin(color), 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if glow:
        b.inputs["Emission Color"].default_value = (*lin(color), 1)
        b.inputs["Emission Strength"].default_value = glow
    if name != "ether":
        # the vertex colours (each stone's own shade, the cannon's dark bore) multiply the base colour
        a = m.node_tree.nodes.new("ShaderNodeVertexColor")
        a.layer_name = "Col"
        mix = m.node_tree.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        mix.inputs["A"].default_value = (*lin(color), 1)
        m.node_tree.links.new(a.outputs["Color"], mix.inputs["B"])
        m.node_tree.links.new(mix.outputs["Result"], b.inputs["Base Color"])
    return m


def grain(name, color, size=256):
    """A stone's matte grain, tiling: the teal in two octaves of value noise, with pits and pale specks."""
    rnd = random.Random(7)

    def octave(n):
        g = [[rnd.random() for _ in range(n)] for _ in range(n)]

        def at(x, y):
            fx, fy = x * n / size, y * n / size
            i, j = int(fx), int(fy)
            u, v = fx - i, fy - j
            u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
            a, b = g[j % n][i % n], g[j % n][(i + 1) % n]
            c, d = g[(j + 1) % n][i % n], g[(j + 1) % n][(i + 1) % n]
            return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v
        return at

    o1, o2, o3 = octave(8), octave(32), octave(128)
    base = tuple(((color >> k) & 255) / 255 for k in (16, 8, 0))  # an sRGB image: its own values
    px = []
    for y in range(size):
        for x in range(size):
            k = 0.82 + 0.16 * o1(x, y) + 0.12 * o2(x, y) + 0.1 * o3(x, y)
            r = rnd.random()
            k *= 0.7 if r < 0.012 else 1.18 if r < 0.03 else 1.0
            px += [min(1, base[0] * k), min(1, base[1] * k), min(1, base[2] * k), 1.0]
    img = bpy.data.images.new(name, size, size)
    img.pixels = px
    img.pack()
    return img


STONE = bpy.data.materials.new("pierre")
STONE.use_nodes = True
_b = STONE.node_tree.nodes["Principled BSDF"]
_b.inputs["Roughness"].default_value = 0.95
_t = STONE.node_tree.nodes.new("ShaderNodeTexImage")
_t.image = grain("pierre_grain", 0x2E9682)  # darker than the board: the game lights units brighter
_v = STONE.node_tree.nodes.new("ShaderNodeVertexColor")
_v.layer_name = "Col"
_m = STONE.node_tree.nodes.new("ShaderNodeMix")
_m.data_type = "RGBA"
_m.blend_type = "MULTIPLY"
_m.inputs["Factor"].default_value = 1.0
STONE.node_tree.links.new(_t.outputs["Color"], _m.inputs["A"])
STONE.node_tree.links.new(_v.outputs["Color"], _m.inputs["B"])
STONE.node_tree.links.new(_m.outputs["Result"], _b.inputs["Base Color"])
ETHER = material("ether", 0x5FF4E4, rough=0.3, glow=0.55)
TEAM = material("team", 0xB83232, rough=0.85)
GOLD = material("gold", 0xC9A24A, rough=0.5, metal=0.8)

parts = []  # (object, stone number or 0)


def finish(bm, name, mat, stone, shade=1.0, colour=None, smooth=False):
    """A bmesh made into an object: flat shaded, its stone number and colour on every vertex."""
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = smooth
    me.materials.append(mat)
    col = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
    worn = me.attributes.get("worn")
    for i, poly in enumerate(me.polygons):
        c = colour(poly, worn and worn.data[i].value) if colour else (shade, shade, shade)
        for li in poly.loop_indices:
            col.data[li].color = (*c, 1)
    if worn:
        me.attributes.remove(worn)
    me.attributes.new("_stone", "FLOAT", "POINT").data.foreach_set("value", [float(stone)] * len(me.vertices))
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    parts.append((o, stone))
    return o


def hull(bm, pts):
    for p in pts:
        bm.verts.new(p)
    res = bmesh.ops.convex_hull(bm, input=bm.verts[:])
    loose = {v for v in res["geom_interior"] + res["geom_unused"] if isinstance(v, bmesh.types.BMVert)}
    bmesh.ops.delete(bm, geom=list(loose), context="VERTS")
    # big flat facets, not a ball: near-coplanar triangles merged into one face
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(9), verts=bm.verts[:], edges=bm.edges[:])
    # worn edges: every sharp edge chamfered, the chamfers marked to be drawn paler (chipped)
    sharp = [e for e in bm.edges if e.is_manifold and e.calc_face_angle(0) > math.radians(22)]
    worn = bm.faces.layers.int.new("worn")
    res = bmesh.ops.bevel(bm, geom=sharp, offset=0.016, offset_type="OFFSET", segments=1, profile=0.5, affect="EDGES", clamp_overlap=True)
    for f in res["faces"]:
        f[worn] = 1
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    # the grain: each face mapped flat along its main axis, a stone's own offset
    uv = bm.loops.layers.uv.new("UVMap")
    du, dv = random.random(), random.random()
    for f in bm.faces:
        n = f.normal
        a = max(range(3), key=lambda k: abs(n[k]))
        i, j = [k for k in range(3) if k != a]
        for lp in f.loops:
            lp[uv].uv = (lp.vert.co[i] * 2.2 + du, lp.vert.co[j] * 2.2 + dv)


stones = []  # (number, centre, name)
GROW = 1.32  # each stone a little past its measured size: they touch, the seams thin


def stone(name, c, s, rot=(0, 0, 0), n=12, block=0.0):
    """A cut stone: the hull of `n` points spread over an ellipsoid of half-sizes `s` (or pushed towards a box,
    `block` 0..1, for the head, fists and feet), turned by `rot` (degrees) about its centre `c`."""
    k = len(stones) + 1
    n += 3  # more facets: chunky cut stones, not pointed crystals (nor pebbles)
    pts = []
    golden = math.pi * (3 - math.sqrt(5))
    off = random.random() * 6.28
    for i in range(n):
        y = 1 - 2 * (i + 0.5) / n
        r = math.sqrt(1 - y * y)
        a = golden * i + off + random.uniform(-0.35, 0.35)
        v = Vector((math.cos(a) * r, y + random.uniform(-0.12, 0.12), math.sin(a) * r)).normalized()
        if block:
            m = max(abs(v.x), abs(v.y), abs(v.z))
            v = v.lerp(v / m, block)
        v *= random.uniform(0.9, 1.0)
        pts.append(Vector((v.x * s[0], v.y * s[1], v.z * s[2])) * GROW)
    m = Matrix.Translation(Vector(c)) @ Euler([math.radians(x) for x in rot]).to_matrix().to_4x4()
    bm = bmesh.new()
    hull(bm, [m @ p for p in pts])
    shade = random.uniform(0.9, 1.06)
    finish(bm, name, STONE, k, colour=lambda p, worn: tuple(shade * (1.22 if worn else random.uniform(0.94, 1.04)) for _ in range(3)))
    stones.append((k, Vector(c), name))
    return k


# The body, measured on the board's front view (golem-D3-taillees.png, "D3 refait"; 252 px to the unit, 1.9 high):
# squat, the head a big block sunk between the shoulders, a massive chest, short thick legs. Its left (+x) holds the
# cannon. Feet to 0.27, shins to 0.53, the hip blocks (thigh tops) to 0.79, waist 0.88, belly 1.07, chest 1.33,
# shoulders 1.4, head 1.52 to 1.9.
H = {}
S = lambda name, *a, **k: H.__setitem__(name, stone(name, *a, **k))  # noqa: E731
for sx, side in ((1, "g"), (-1, "d")):
    x0 = 0.4 if sx > 0 else 0.37
    S("pied_" + side, (sx * x0, -0.07, 0.13), (0.21, 0.25, 0.12), (0, 0, sx * 6), n=12, block=0.45)
    S("talon_" + side, (sx * (x0 - 0.03), 0.17, 0.1), (0.1, 0.08, 0.09), n=9)
    S("tibia_" + side, (sx * (x0 - 0.06), -0.02, 0.4), (0.2, 0.17, 0.14), (4, 0, sx * 10), n=12)
    S("mollet_" + side, (sx * (x0 - 0.06), 0.14, 0.42), (0.11, 0.08, 0.11), n=9)
    S("hanche_" + side, (sx * 0.29, -0.02, 0.66), (0.21, 0.18, 0.14), (-4, sx * 8, 0), n=13)
    S("fesse_" + side, (sx * 0.22, 0.17, 0.7), (0.13, 0.09, 0.12), n=9)
    S("epaule_" + side, (sx * 0.44, 0.0, 1.41), (0.16, 0.2, 0.2), (0, sx * 20, 15), n=14)
    S("trap_" + side, (sx * 0.28, 0.08, 1.56), (0.09, 0.11, 0.07), n=9)
    S("pec_" + side, (sx * 0.16, -0.1, 1.32), (0.16, 0.13, 0.15), (0, sx * 8, -sx * 6), n=13)
    S("ab_" + side, (sx * 0.17, -0.1, 1.07), (0.13, 0.12, 0.12), (0, sx * 6, -sx * 5), n=11)
    S("flanc_" + side, (sx * 0.31, 0.03, 1.13), (0.1, 0.13, 0.13), n=10)
    S("taille_" + side, (sx * 0.15, -0.05, 0.88), (0.15, 0.15, 0.1), n=11)
    S("doshaut_" + side, (sx * 0.17, 0.15, 1.33), (0.17, 0.12, 0.17), n=11)
    S("dosbas_" + side, (sx * 0.15, 0.15, 1.06), (0.15, 0.12, 0.14), n=11)
    S("bras_" + side, (sx * 0.58, 0.02, 1.14), (0.14, 0.14, 0.13), (0, sx * 10, 0), n=12)
    S("nuque_" + side, (sx * 0.15, 0.06, 1.52), (0.09, 0.1, 0.07), n=9)
S("ab_m", (0.0, -0.12, 1.08), (0.09, 0.1, 0.11), n=10)
S("sternum", (0.0, -0.13, 1.47), (0.11, 0.08, 0.07), n=9)
S("bassin", (0.0, -0.1, 0.8), (0.12, 0.1, 0.08), n=9)
S("reins", (0.0, 0.14, 0.86), (0.22, 0.11, 0.1), n=11)
S("tete", (0.0, -0.03, 1.7), (0.2, 0.19, 0.19), (0, 0, 4), n=15, block=0.3)
# right arm hanging: elbow, a big fist at the hip, its knuckles
S("coude_d", (-0.6, 0.02, 0.96), (0.08, 0.08, 0.07), n=9)
S("poing_d", (-0.6, -0.03, 0.77), (0.18, 0.17, 0.17), (0, -6, 10), n=13, block=0.45)
S("doigts_d", (-0.53, -0.18, 0.76), (0.09, 0.06, 0.1), n=9)
# left arm bent, the forearm along the cannon, the fist under it
S("coude_g", (0.62, 0.06, 0.98), (0.08, 0.08, 0.07), n=9)
S("avbras_g", (0.62, -0.05, 0.98), (0.11, 0.13, 0.1), n=11)
S("poing_g", (0.53, -0.14, 0.93), (0.14, 0.13, 0.13), (0, 8, -8), n=12, block=0.45)


# The cyan core, just under the stones: it shows in the thin seams between them and as they part.
def core(a, b, r):
    a, b = Vector(a), Vector(b)
    bm = bmesh.new()
    d = b - a
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=r, radius2=r, depth=d.length)
    rot = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation((a + b) / 2) @ rot, verts=bm.verts[:])
    finish(bm, "ether_core", ETHER, 0)


for sx in (1, -1):
    core((sx * 0.37, 0, 0.1), (sx * 0.3, 0, 0.75), 0.07)
    core((sx * 0.4, 0, 1.42), (sx * 0.58, 0, 1.0), 0.07)
core((-0.6, 0, 1.0), (-0.6, 0, 0.75), 0.09)
core((0.6, 0.04, 0.98), (0.54, -0.14, 0.93), 0.08)
core((0, 0.02, 0.8), (0, 0.02, 1.55), 0.17)
core((0, -0.02, 1.5), (0, -0.03, 1.66), 0.09)
core((-0.28, 0, 0.82), (0.28, 0, 0.82), 0.08)
core((-0.4, 0, 1.42), (0.4, 0, 1.42), 0.09)

bpy.context.view_layer.update()
deps = bpy.context.evaluated_depsgraph_get()


SKIP = set()


def surface(origin, way):
    """The first stone hit along `way` from `origin`, outside the body (the cyan core excluded)."""
    o = Vector(origin)
    for _ in range(4):
        hit, loc, nor, _i, obj, _m = bpy.context.scene.ray_cast(deps, o, Vector(way).normalized())
        if not hit:
            return None
        if obj.name.startswith("ether") or obj.name in SKIP:
            o = loc + Vector(way).normalized() * 0.002
            continue
        return loc, nor
    return None


# Eyes: two slits of light on the head's front.
for sx in (1, -1):
    s = surface((sx * 0.075, -1, 1.74), (0, 1, 0))
    if s:
        loc, nor = s
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.transform(bm, matrix=Matrix.Translation(loc + Vector((0, 0.006, 0))) @ Euler((0, 0, math.radians(-sx * 12))).to_matrix().to_4x4() @ Matrix.Diagonal((0.07, 0.03, 0.026, 1)), verts=bm.verts[:])
        finish(bm, "ether_eye", ETHER, H["tete"])

# The sash: a thick drape round the torso, high over the left shoulder (+x, between the head and the shoulder stone)
# and low on the right hip, hugging the stones, rolled in heavy folds along its length.
# the arms lie outside the band, and it passes under the shoulder stones: not cast against
SKIP.update(("epaule_d", "bras_d", "coude_d", "poing_d", "doigts_d", "epaule_g", "bras_g", "coude_g", "avbras_g", "poing_g"))
centre = Vector((0.0, 0.0, 1.17))
tilt = Matrix.Rotation(math.radians(-46), 4, "Y")
N = 80
W = 0.46
TS = [-0.5 + k / 14 for k in range(15)]
radius = [[None] * len(TS) for _ in range(N)]
for i in range(N):
    th = 2 * math.pi * i / N
    way = (tilt @ Vector((math.cos(th), math.sin(th), 0))).normalized()
    for j, t in enumerate(TS):
        # each row cast in the band's own plane, towards its centre: over the shoulder it lies on top
        o = centre + tilt @ Vector((0, 0, t * W))
        hit = surface(o + way * 1.5, -way)
        r = (hit[0] - o).length if hit else None
        radius[i][j] = r if r and r < 0.62 else None
for j in range(len(TS)):
    row = [radius[i][j] for i in range(N)]
    for i in range(N):  # a missed ray (through a seam): the neighbours'
        if row[i] is None:
            row[i] = next((row[(i + d) % N] for d in (1, -1, 2, -2, 3, -3, 4, -4, 6, -6) if row[(i + d) % N]), 0.4)
    # cloth spans the hollows between stones: the most of each few rows round, eased
    sm = [max(row[(i + d) % N] for d in range(-3, 4)) for i in range(N)]
    for i in range(N):
        radius[i][j] = sum(sm[(i + d) % N] for d in range(-3, 4)) / 7
for i in range(N):  # nor a step across the band
    m = max(radius[i])
    radius[i] = [max(r, m - 0.06) for r in radius[i]]
rows = []
for i in range(N):
    th = 2 * math.pi * i / N
    way = (tilt @ Vector((math.cos(th), math.sin(th), 0))).normalized()
    front = 1.0 if math.sin(th) < 0 else 0.55  # deeper folds over the chest
    ring = []
    for j, t in enumerate(TS):
        # four rolls along the band, round-topped, their crests wandering a little round it
        fold = 0.03 + 0.065 * front * abs(math.sin(math.pi * (t + 0.5) * 4 + 0.5 * math.sin(th * 3))) ** 0.6
        ring.append(centre + tilt @ Vector((0, 0, t * W)) + way * (radius[i][j] + fold))
    rows.append(ring)
bm = bmesh.new()
vs = [[bm.verts.new(p) for p in r] for r in rows]
for i in range(N):
    a, b = vs[i], vs[(i + 1) % N]
    for j in range(len(TS) - 1):
        bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.035)
bmesh.ops.triangulate(bm, faces=bm.faces[:])
finish(bm, "team_sash", TEAM, -1, colour=lambda p, w: (1, 1, 1), smooth=True)  # -1: rigid on the chest


def cloth(name, top, width, length, out, sway, stone_no):
    """A hanging flap of cloth: its top edge at `top`, falling `length`, bulging `out` towards -Y."""
    bm = bmesh.new()
    cols, rows_ = 5, 4
    grid = []
    for r in range(rows_ + 1):
        v = r / rows_
        row = []
        for c in range(cols + 1):
            u = c / cols - 0.5
            x = top[0] + u * width * (1 + 0.25 * v) + sway * v
            y = top[1] - out * math.sin(v * math.pi * 0.6) + 0.015 * math.sin(u * 9)
            z = top[2] - v * length
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)
    for r in range(rows_):
        for c in range(cols):
            bm.faces.new((grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]))
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.02)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    finish(bm, name, TEAM, stone_no, colour=lambda p, w: (0.62, 0.62, 0.62), smooth=True)


# The loincloth (darker red on the board), between the legs from the waist; the sash's end at the right hip.
cloth("team_pagne", (0.0, -0.17, 0.84), 0.26, 0.3, 0.05, 0.0, H["taille_d"])
cloth("team_pan", (-0.36, -0.12, 1.02), 0.14, 0.28, 0.05, -0.04, H["flanc_d"])

# The cannon: a big gold barrel as long as the forearm, held level under the left arm, its mouth forward, the fist
# under it.
bm = bmesh.new()
L, R = 0.68, 0.105
C = Vector((0.5, -0.17, 1.05))
bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=16, radius1=R * 1.1, radius2=R, depth=L)
for v in bm.verts:  # the muzzle's thick lip
    if v.co.z > L / 2 - 0.06:
        v.co.x *= 1.35
        v.co.y *= 1.35
front = [f for f in bm.faces if f.normal.z > 0.9][0]
bmesh.ops.inset_individual(bm, faces=[front], thickness=0.035)
bmesh.ops.translate(bm, vec=(0, 0, -0.2), verts=front.verts[:])
bore_faces = [front] + [f for e in front.edges for f in e.link_faces if f is not front]
bmesh.ops.transform(bm, matrix=Matrix.Translation(C) @ Matrix.Rotation(math.radians(90), 4, "X"), verts=bm.verts[:])
bm.faces.index_update()
dark = {f.index for f in bore_faces}
finish(bm, "gold_canon", GOLD, H["poing_g"], colour=lambda p, w: (0.06, 0.05, 0.04) if p.index in dark else (1, 1, 1))
for y, r in ((L / 2, R * 1.12), (-0.05, R * 1.08)):  # the breech's knob and a band round the barrel
    bm2 = bmesh.new()
    if y == L / 2:
        bmesh.ops.create_uvsphere(bm2, u_segments=12, v_segments=7, radius=r)
    else:
        bmesh.ops.create_cone(bm2, cap_ends=True, cap_tris=False, segments=16, radius1=r, radius2=r, depth=0.05)
        bmesh.ops.rotate(bm2, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(90), 3, "X"), verts=bm2.verts[:])
    bmesh.ops.translate(bm2, vec=C + Vector((0, y, 0)), verts=bm2.verts[:])
    finish(bm2, "gold_culasse", GOLD, H["poing_g"])

# One mesh per material, the stone numbers kept.
by = {}
for o, _ in parts:
    by.setdefault(o.data.materials[0].name, []).append(o)
for name, group in by.items():
    bpy.ops.object.select_all(action="DESELECT")
    for o in group:
        o.select_set(True)
    bpy.context.view_layer.objects.active = group[0]
    if len(group) > 1:
        bpy.ops.object.join()
    bpy.context.active_object.name = name
tris = sum(len(p.vertices) - 2 for o in bpy.context.scene.objects if o.type == "MESH" for p in o.data.polygons)
print(f"golem: {len(stones)} stones, {tris} triangles")
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
                          export_attributes=True, export_vertex_color="ACTIVE", export_all_vertex_colors=False,
                          export_image_format="JPEG", export_image_quality=88)
