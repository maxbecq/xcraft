"""The Temple de vénération, piste A « Cercle couronné »: a henge of seven rough marble megaliths crowned by a
ring of lintels, on a two-step night-blue plinth, around an altar carrying a shard of starship hull. Front faces -Y.

Concept render (3/4 view, then the game camera to <out>-jeu.png):
  ${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender} -b --factory-startup -P tools/blender/dieux/henge.py -- render <out.png>
"""
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit  # noqa: E402
from kit import along, box, cyl, sheet  # noqa: E402

N = 7  # megaliths
GAP = math.radians(116)  # the ring opens over the staircase, as on the board
R = 1.05  # radius of the ring of stones
TOP = 0.28  # top of the plinth
STONE = 1.6  # height of the megaliths
LINTEL = 0.26


def _chisel(o, m, width):
    """Flat chiselled facets: only the sharp edges are cut."""
    b = o.modifiers.new("b", "BEVEL")
    b.width = width
    b.segments = 1
    b.limit_method = "ANGLE"
    b.angle_limit = math.radians(40)
    kit._apply(o, b)
    return kit._fin(o, m, False)


def _mesh(bm):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("rock")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("rock", me)
    bpy.context.scene.collection.objects.link(o)
    return o


def rock(m, size, loc, yaw, rng, band=None, taper=0.86, jit=0.028):
    """A rough-cut slab standing on loc: tapered, leaning a little, corners knocked off, top broken."""
    w, d, h = size
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=2, use_grid_fill=True)
    lean = (rng.uniform(-0.015, 0.015), rng.uniform(-0.015, 0.015))
    for v in bm.verts:
        t = v.co.z + 0.5
        k = 1 - (1 - taper) * t ** 1.5
        edge = abs(v.co.x) > 0.49 and abs(v.co.y) > 0.49  # the four vertical corners take the hardest blows
        j = jit * (1.8 if edge else 1.0)
        v.co = Vector((v.co.x * w * k + rng.uniform(-j, j) + lean[0] * t * h,
                       v.co.y * d * k + rng.uniform(-j, j) + lean[1] * t * h,
                       t * h + (rng.uniform(-1.6, 0.6) * jit if 0 < t < 1 else 0)))
    o = _mesh(bm)
    o.location = loc
    o.rotation_euler = (0, 0, yaw)
    if band:  # a worn gold band near the top, following the lean
        t = 0.86
        k = 1 - (1 - taper) * t ** 1.5
        c, s = math.cos(yaw), math.sin(yaw)
        lx, ly = lean[0] * t * h, lean[1] * t * h
        box(band, (w * k + 0.075, d * k + 0.075, 0.04), (loc[0] + c * lx - s * ly, loc[1] + s * lx + c * ly, loc[2] + t * h), (0, 0, yaw), bevel=0.2)
    return _chisel(o, m, min(w, d) * 0.09)


def arc(m, a0, a1, r0, r1, z0, z1, n=5, rng=None, jit=0.0):
    """A curved beam around the Z axis from angle a0 to a1 (lintels, their gold trims and clasps)."""
    bm = bmesh.new()
    rings = []
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n
        j = (lambda: rng.uniform(-jit, jit)) if rng else (lambda: 0.0)
        rings.append([bm.verts.new((math.cos(a) * (r + j()), math.sin(a) * (r + j()), z + j()))
                      for r, z in ((r0, z0), (r1, z0), (r1, z1), (r0, z1))])
    for q, s in zip(rings, rings[1:]):
        for k in range(4):
            bm.faces.new((q[k], q[(k + 1) % 4], s[(k + 1) % 4], s[k]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    o = _mesh(bm)
    return _chisel(o, m, min(r1 - r0, z1 - z0) * 0.12)


def _cut(o, size, loc):
    """Carve a box out of o (the stairwell in the plinth)."""
    mat = o.data.materials[0]
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    c = bpy.context.active_object
    c.scale = size
    b = o.modifiers.new("cut", "BOOLEAN")
    b.object = c
    b.operation = "DIFFERENCE"
    kit._apply(o, b)
    bpy.data.objects.remove(c)
    # the boolean brings the cutter's empty material slot: the export's bake needs one material per slot
    o.data.materials.clear()
    o.data.materials.append(mat)
    for f in o.data.polygons:
        f.material_index = 0


def henge(p):
    rng = random.Random(7)
    marble, marble2, gold, navy = p["marble"], p["marble2"], p["gold"], p["navy"]

    # plinth: two night-blue steps, a gold line under each edge, the stairwell cut into the front
    for r, z in ((1.47, TOP / 2), (1.3, TOP)):
        for m, rr, d, zz in ((navy, r, TOP / 2, z - TOP / 4), (gold, r + 0.02, 0.035, z - 0.04)):
            _cut(cyl(m, rr, d, (0, 0, zz), v=40), (0.84, 1.0, 1.0), (0, -1.5, 0.5))
    # staircase: pale marble, gold nosing, gold stringers
    y0, y1, steps = -1.47, -1.0, 4
    run = (y1 - y0) / steps
    for k in range(steps):
        top = TOP * (k + 1) / steps
        y = y0 + k * run
        box(marble2, (0.76, y1 - y, top), (0, (y + y1) / 2, top / 2), bevel=0.04)
        box(gold, (0.76, 0.03, 0.022), (0, y + 0.005, top - 0.005), bevel=0.2)
    slope = math.atan2(TOP, y1 - y0)
    for x in (-0.4, 0.4):
        box(gold, (0.05, math.hypot(TOP, y1 - y0) + 0.06, 0.09), (x, (y0 + y1) / 2 - 0.02, TOP / 2 + 0.07), (slope, 0, 0), bevel=0.3)

    # the seven megaliths, spread around the ring except over the staircase
    step = (math.tau - GAP) / (N - 1)
    angles = [-math.pi / 2 + GAP / 2 + i * step for i in range(N)]
    for a in angles:
        w, d, h = rng.uniform(0.37, 0.44), rng.uniform(0.24, 0.29), STONE + 0.04
        x, y = math.cos(a) * R, math.sin(a) * R
        yaw = a + math.pi / 2 + rng.uniform(-0.08, 0.08)
        rock(marble, (w, d, h), (x, y, TOP - 0.02), yaw, rng, band=gold)

    # the crown: one rough lintel from each stone to the next, a thin gold strip on its outer edge,
    # a gold clasp over each joint and a gold cap on the two open ends
    z0, z1 = TOP + STONE, TOP + STONE + LINTEL
    r0, r1 = R - 0.16, R + 0.16
    over = 0.17  # the two end lintels run on to cover their stone
    ends = [angles[0] - over] + angles[1:-1] + [angles[-1] + over]
    for a, b in zip(ends, ends[1:]):
        arc(marble, a + 0.012, b - 0.012, r0, r1, z0, z1, n=5, rng=rng, jit=0.022)
    arc(gold, ends[0], ends[-1], r1 - 0.01, r1 + 0.028, z1 - 0.075, z1 + 0.012, n=36)
    for i, a in enumerate(ends):
        end = -1 if i == 0 else 1 if i == N - 1 else 0
        half = 0.035 if end else 0.02
        c = a - end * 0.04  # the end caps wrap the free end of the lintel
        arc(gold, c - half, c + half, r0 - 0.015, r1 + 0.03, z0 - 0.012, z1 + 0.018, n=1)

    # altar: a low massive block on a slab, gold corners
    ay, aw, ad, ah = -0.12, 0.84, 0.54, 0.34
    box(marble2, (aw + 0.1, ad + 0.1, 0.07), (0, ay, TOP + 0.035), bevel=0.2)
    rock(marble, (aw, ad, ah), (0, ay, TOP + 0.06), 0, rng, taper=0.96, jit=0.014)
    for sx in (-1, 1):
        for sy in (-1, 1):
            for z, s in ((TOP + 0.06 + ah - 0.035, 0.1), (TOP + 0.075, 0.12)):
                box(gold, (s, s, 0.09), (sx * (aw / 2 - 0.025), ay + sy * (ad / 2 - 0.025), z), bevel=0.25)
    # the relic: an upright shard of hull metal, one seam of ether down its front edge
    za = TOP + 0.06 + ah - 0.01
    sh = cyl(p["jackal"], 0.15, 0.58, (0, ay, za + 0.29), rot=(0.05, -0.06, -math.pi / 2), v=5, r2=0.0, smooth=False)
    sh.scale = (0.75, 1.0, 1.0)
    along(p["ether"], (0.0, ay - 0.138, za + 0.04), (0.0, ay - 0.03, za + 0.47), 0.012, 0.005, v=6)

    # the team banner, hung under the back lintel and seen through the entrance; a gold rune on it
    by, bz = R - 0.24, z0 + 0.02
    sheet(p["team"], 1, 1, lambda u, t: ((u - 0.5) * 0.36, by - 0.012 * math.sin(t * 5), bz - t * (0.66 + 0.12 * (1 - abs(2 * u - 1)))), cuts=8)
    box(gold, (0.42, 0.045, 0.045), (0, by, bz), bevel=0.3)
    box(gold, (0.022, 0.012, 0.34), (0, by - 0.022, bz - 0.4), bevel=0.2)
    for dz, s in ((-0.3, 0.1), (-0.47, 0.06)):
        box(gold, (s, 0.012, s), (0, by - 0.022, bz + dz), (0, math.pi / 4, 0), bevel=0.1)
    box(p["team"], (0.05, 0.016, 0.05), (0, by - 0.024, bz - 0.3), (0, math.pi / 4, 0), bevel=0.1)


def _shoot_jeu(objs, path, w, h, elev=50, az=45, pad=1.15):
    """The game camera: orthographic and high. kit.shoot() is fixed at 35 degrees."""
    sc = bpy.context.scene
    corners = [o.matrix_world @ Vector(c) for o in objs if o.type == "MESH" for c in o.bound_box]
    centre = sum(corners, Vector()) / len(corners)
    e, a = math.radians(elev), math.radians(az)
    d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    cam = sc.camera
    cam.location = centre + d * 80
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    bpy.context.view_layer.update()
    inv = cam.matrix_world.inverted()
    xs, ys = [(inv @ c).x for c in corners], [(inv @ c).y for c in corners]
    cam.location = cam.matrix_world @ Vector(((max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2, 0))
    cam.data.ortho_scale = max((max(xs) - min(xs)) * pad, (max(ys) - min(ys)) * pad * w / h)
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if argv[:1] == ["render"]:
        out = argv[1]
        p = kit.stage(ground=0x8E8A84)
        p["marble"], p["marble2"] = p["statue"], p["statue2"]  # as export.py does for the temple
        objs = kit.group(henge, p)
        bpy.context.view_layer.update()
        meshes = [o for o in objs if o.type == "MESH"]
        tris = sum(len(f.vertices) - 2 for o in meshes for f in o.data.polygons)
        cs = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
        radius, height = max(math.hypot(c.x, c.y) for c in cs), max(c.z for c in cs)
        team = [o.name for o in meshes if o.data.materials[0].name == "team"]
        assert tris < 20000 and min(c.z for c in cs) > -0.02 and team, (tris, team)
        print(f"HENGE: {tris} triangles, radius {radius:.2f}, height {height:.2f}, {len(meshes)} meshes")
        kit.shoot(objs, out, 1200, 900, az=-28)
        _shoot_jeu(objs, out[:-4] + "-jeu.png", 1200, 900)
