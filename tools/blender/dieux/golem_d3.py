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


STONE = material("pierre", 0x2E9A86, rough=0.92)
ETHER = material("ether", 0x5FF4E4, rough=0.3, glow=0.55)
TEAM = material("team", 0xB83232, rough=0.85)
GOLD = material("gold", 0xD8A63A, rough=0.4, metal=0.85)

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
    for i, poly in enumerate(me.polygons):
        c = colour(poly) if colour else (shade, shade, shade)
        for li in poly.loop_indices:
            col.data[li].color = (*c, 1)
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
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(7), verts=bm.verts[:], edges=bm.edges[:])
    # worn edges: every sharp edge chamfered
    sharp = [e for e in bm.edges if e.is_manifold and e.calc_face_angle(0) > math.radians(25)]
    bmesh.ops.bevel(bm, geom=sharp, offset=0.014, offset_type="OFFSET", segments=1, profile=0.5, affect="EDGES", clamp_overlap=True)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])


stones = []  # (number, centre, name)
GROW = 1.45  # the board's stones touch, seams thin


def stone(name, c, s, rot=(0, 0, 0), n=12, block=0.0):
    """A cut stone: the hull of `n` points spread over an ellipsoid of half-sizes `s` (or pushed towards a box,
    `block` 0..1, for fists and feet), turned by `rot` (degrees) about its centre `c`."""
    k = len(stones) + 1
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
        v *= random.uniform(0.88, 1.0)
        pts.append(Vector((v.x * s[0], v.y * s[1], v.z * s[2])) * GROW)
    m = Matrix.Translation(Vector(c)) @ Euler([math.radians(x) for x in rot]).to_matrix().to_4x4()
    bm = bmesh.new()
    hull(bm, [m @ p for p in pts])
    shade = random.uniform(0.86, 1.08)
    finish(bm, name, STONE, k, shade=shade, colour=lambda p: tuple(shade * random.uniform(0.95, 1.03) for _ in range(3)))
    stones.append((k, Vector(c), name))
    return k


# The body, from the board's front and 3/4 views: squat and broad, short thick legs, the head sunk between the
# shoulders. Its left (+x) holds the cannon. Heights: feet 0-0.17, shins to 0.45, knees 0.5, thighs to 0.8, hips 0.86,
# belly to 1.2, chest to 1.55, shoulders 1.45, head to 1.92.
H = {}
for sx, side in ((1, "g"), (-1, "d")):
    H["pied" + side] = stone("pied_" + side, (sx * 0.27, -0.06, 0.085), (0.19, 0.25, 0.085), (0, 0, sx * 6), n=12, block=0.55)
    H["tibia" + side] = stone("tibia_" + side, (sx * 0.27, 0.0, 0.32), (0.16, 0.15, 0.14), (4, 0, sx * 10), n=12)
    H["genou" + side] = stone("genou_" + side, (sx * 0.27, -0.05, 0.5), (0.12, 0.11, 0.08), (0, 12, 20), n=10)
    H["cuisse" + side] = stone("cuisse_" + side, (sx * 0.26, 0.0, 0.68), (0.18, 0.17, 0.13), (-4, sx * 8, 0), n=12)
    H["epaule" + side] = stone("epaule_" + side, (sx * 0.55, 0.0, 1.45), (0.22, 0.21, 0.19), (0, sx * 20, 15), n=13)
    H["bras" + side] = stone("bras_" + side, (sx * 0.66, 0.02, 1.18), (0.14, 0.14, 0.14), (0, sx * 10, 0), n=11)
H["coudeg"] = stone("coude_g", (0.68, -0.02, 0.99), (0.1, 0.1, 0.08), n=9)
H["coudd"] = stone("coude_d", (-0.69, 0.0, 0.99), (0.1, 0.1, 0.08), n=9)
# right arm hanging: forearm and a big fist low by the thigh
H["avbrasd"] = stone("avbras_d", (-0.71, -0.01, 0.8), (0.14, 0.14, 0.13), (0, -8, 0), n=12)
H["poingd"] = stone("poing_d", (-0.73, -0.03, 0.55), (0.17, 0.17, 0.16), (0, -6, 10), n=12, block=0.55)
# left arm bent, the forearm forward over the cannon, the fist round it
H["avbrasg"] = stone("avbras_g", (0.69, -0.18, 0.95), (0.12, 0.15, 0.12), (20, 0, 0), n=11)
H["poingg"] = stone("poing_g", (0.69, -0.42, 0.93), (0.15, 0.15, 0.15), (0, 8, -8), n=12, block=0.55)
# trunk: pelvis, belly, chest, back
H["bassin"] = stone("bassin", (0.0, 0.0, 0.86), (0.36, 0.23, 0.12), (0, 0, 0), n=14)
H["ventreg"] = stone("ventre_g", (0.15, -0.06, 1.05), (0.18, 0.17, 0.12), (0, 6, -5), n=11)
H["ventred"] = stone("ventre_d", (-0.15, -0.06, 1.05), (0.18, 0.17, 0.12), (0, -6, 5), n=11)
H["torseg"] = stone("torse_g", (0.19, -0.07, 1.33), (0.23, 0.19, 0.19), (0, 8, -6), n=13)
H["torsed"] = stone("torse_d", (-0.19, -0.07, 1.33), (0.23, 0.19, 0.19), (0, -8, 6), n=13)
H["dos"] = stone("dos", (0.0, 0.16, 1.25), (0.34, 0.17, 0.3), (5, 0, 0), n=13)
H["nuque"] = stone("nuque", (0.0, 0.1, 1.56), (0.22, 0.15, 0.09), n=10)
H["tete"] = stone("tete", (0.0, -0.07, 1.72), (0.16, 0.15, 0.16), (0, 0, 4), n=13)
# small stones between the big ones, as on the board's flanks
H["flancg"] = stone("flanc_g", (0.34, 0.04, 1.16), (0.09, 0.11, 0.11), n=9)
H["flancd"] = stone("flanc_d", (-0.34, 0.04, 1.16), (0.09, 0.11, 0.11), n=9)
H["hancheg"] = stone("hanche_g", (0.3, 0.05, 0.95), (0.09, 0.1, 0.08), n=9)
H["hanched"] = stone("hanche_d", (-0.3, 0.05, 0.95), (0.09, 0.1, 0.08), n=9)

# The cyan core, a little smaller than the stones: seen only through the seams, and as the stones part.
def core(a, b, r):
    a, b = Vector(a), Vector(b)
    bm = bmesh.new()
    d = b - a
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=r * 0.85, radius2=r * 0.85, depth=d.length)
    rot = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation((a + b) / 2) @ rot, verts=bm.verts[:])
    finish(bm, "ether_core", ETHER, 0)


for sx in (1, -1):
    core((sx * 0.27, 0, 0.12), (sx * 0.27, 0, 0.82), 0.1)
    core((sx * 0.52, 0, 1.45), (sx * 0.67, 0, 0.99), 0.1)
core((-0.68, 0, 1.0), (-0.72, 0, 0.55), 0.1)
core((0.68, 0, 1.0), (0.69, -0.4, 0.94), 0.09)
core((0, 0, 0.85), (0, 0, 1.6), 0.22)
core((0, -0.04, 1.55), (0, -0.05, 1.72), 0.08)
core((-0.3, 0, 0.88), (0.3, 0, 0.88), 0.1)
core((-0.45, 0, 1.45), (0.45, 0, 1.45), 0.12)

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
    s = surface((sx * 0.06, -1, 1.75), (0, 1, 0))
    if s:
        loc, nor = s
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.transform(bm, matrix=Matrix.Translation(loc + Vector((0, 0.006, 0))) @ Euler((0, 0, math.radians(-sx * 12))).to_matrix().to_4x4() @ Matrix.Diagonal((0.055, 0.03, 0.022, 1)), verts=bm.verts[:])
        finish(bm, "ether_eye", ETHER, H["tete"])

# The sash: a band round the torso, high over the left shoulder (+x) and low on the right hip, hugging the stones,
# with folds; and its end hanging at the right hip.
# the arms lie outside the band, and it passes under the shoulder stones: not cast against
SKIP.update(("epaule_d", "bras_d", "coude_d", "avbras_d", "poing_d", "epaule_g", "bras_g", "coude_g", "avbras_g", "poing_g"))
centre = Vector((0.0, 0.0, 1.24))
tilt = Matrix.Rotation(math.radians(-33), 4, "Y")
N = 72
W = 0.36
TS = [-0.5 + k / 6 for k in range(7)]
radius = []
for i in range(N):
    th = 2 * math.pi * i / N
    way = (tilt @ Vector((math.cos(th), math.sin(th), 0))).normalized()
    best = 0.0
    for t in TS:
        # each row cast in the band's own plane, towards its centre: over the shoulder it lies on top
        o = centre + tilt @ Vector((0, 0, t * W))
        hit = surface(o + way * 1.5, -way)
        if hit:
            best = max(best, (hit[0] - o).length)
    radius.append(min(best, 0.6) or None)
for i in range(N):  # a missed ray (through a seam): the neighbours'
    if radius[i] is None:
        radius[i] = next(radius[(i + d) % N] for d in (1, -1, 2, -2, 3, -3, 4, -4) if radius[(i + d) % N])
# smoothed round the band, as cloth spans the hollows between stones
radius = [max(radius[(i + d) % N] for d in range(-3, 4)) * 0.6 + sum(radius[(i + d) % N] for d in range(-3, 4)) / 7 * 0.4 for i in range(N)]
rows = []
for i in range(N):
    th = 2 * math.pi * i / N
    way = (tilt @ Vector((math.cos(th), math.sin(th), 0))).normalized()
    ring = []
    for t in TS:
        # folds along the band, deeper on the chest, a bulge at the middle
        fold = 0.02 + 0.045 * abs(math.sin(t * math.pi * 3.2 + th * 0.5)) * (1.2 if math.sin(th) < 0 else 0.6)
        ring.append(centre + tilt @ Vector((0, 0, t * W)) + way * (radius[i] + fold))
    rows.append(ring)
bm = bmesh.new()
vs = [[bm.verts.new(p) for p in r] for r in rows]
for i in range(N):
    a, b = vs[i], vs[(i + 1) % N]
    for j in range(len(TS) - 1):
        bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.02)
bmesh.ops.triangulate(bm, faces=bm.faces[:])
finish(bm, "team_sash", TEAM, -1, colour=lambda p: (1, 1, 1), smooth=True)  # -1: rigid on the chest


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
    finish(bm, name, TEAM, stone_no, colour=lambda p: (0.62, 0.62, 0.62), smooth=True)


# The loincloth (darker red on the board), on the pelvis stone; the sash's end at the right hip.
cloth("team_pagne", (0.0, -0.25, 0.84), 0.3, 0.3, 0.04, 0.0, H["bassin"])
cloth("team_pan", (-0.38, -0.12, 1.0), 0.13, 0.3, 0.05, -0.04, H["hanched"])

# The cannon, short and gold, under the left forearm, its mouth forward, the fist round it.
bm = bmesh.new()
L, R = 0.5, 0.085
bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=14, radius1=R * 1.08, radius2=R, depth=L)
for v in bm.verts:  # the muzzle's thick lip, the breech's rounded end
    if v.co.z > L / 2 - 0.05:
        v.co.x *= 1.3
        v.co.y *= 1.3
front = [f for f in bm.faces if f.normal.z > 0.9][0]
bmesh.ops.inset_individual(bm, faces=[front], thickness=0.03)
bmesh.ops.translate(bm, vec=(0, 0, -0.14), verts=front.verts[:])
bore_faces = [front] + [f for e in front.edges for f in e.link_faces if f is not front]
bmesh.ops.transform(bm, matrix=Matrix.Translation((0.71, -0.42, 0.85)) @ Matrix.Rotation(math.radians(98), 4, "X"), verts=bm.verts[:])
bm.faces.index_update()
dark = {f.index for f in bore_faces}
finish(bm, "gold_canon", GOLD, H["poingg"], colour=lambda p: (0.06, 0.05, 0.04) if p.index in dark else (1, 1, 1))
bm2 = bmesh.new()
bmesh.ops.create_uvsphere(bm2, u_segments=10, v_segments=6, radius=R * 1.05)
bmesh.ops.transform(bm2, matrix=Matrix.Translation((0.71, -0.42 + math.sin(math.radians(98)) * L / 2 * 1.0, 0.85 + math.cos(math.radians(98)) * L / 2)), verts=bm2.verts[:])
finish(bm2, "gold_culasse", GOLD, H["poingg"])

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
                          export_attributes=True, export_vertex_color="ACTIVE", export_all_vertex_colors=False)
