"""The Sanctuaire's two ruined temples (backlog 690) as true volumes: every wall, step and lintel square to the map's two axes,
only what fell lies askew. The user's boards gave the composition, not the lines: their perspective leans (steps falling 20
degrees on screen where the map's fall 30).

blender -b --factory-startup -P temples.py -- <racines|porte> <out folder> [matter folder, from matieres.py, or the finished paint]
Writes <name>-gris.png, the bare volumes at the game's angle, and prints the worst angle off the axes.
Boxes are given as x0, x1 (east), y0, y1 (up), z0, z1 (south), in tiles, as in the game.
"""
import math, os, random, sys
import bpy, bmesh
from mathutils import Euler, Matrix, Vector

NAME, OUT, MATTER = (sys.argv[sys.argv.index('--') + 1:] + ['-'])[:3]
GAME = MATTER.endswith('.png')  # the finished paint: the game's own light mesh
PX, W, H = 77.57, 1448, 1086
ORG = {'racines': (770, 560), 'porte': (745, 560)}[NAME]  # the board's framing, so the two can be laid side by side
rnd = random.Random(690)
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
grey = bpy.data.materials.new('gris'); grey.use_nodes = True
grey.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.42, 0.42, 0.42, 1)
grey.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 1
LOW = {'racines': 0.78, 'porte': 1}[NAME]  # the heights below are the board's; the squat temple is drawn lower than it reads
def B(v): return Vector((v[0], -v[2], v[1] * LOW))  # the game's axes to Blender's

square, fallen = [], []
def solid(name, bm, kind, bevel=0.0):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); me.materials.append(grey)
    if bevel and not GAME:
        m = o.modifiers.new('arete', 'BEVEL'); m.width = bevel; m.segments = 1; m.limit_method = 'ANGLE'
    kind.append(o)
    return o
def box(x0, x1, y0, y1, z0, z1, bevel=0.03, lean=(0, 0, 0, 0)):
    """`lean`: how far its top draws in from its foot, west, east, north, south (a wall wider at its base)."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    c, s = B(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)), (x1 - x0, z1 - z0, (y1 - y0) * LOW)
    for v in bm.verts:
        up = v.co.z > 0; w, e, n, f = lean
        v.co = Vector(v.co[i] * s[i] for i in range(3)) + c + (Vector((w if v.co.x < 0 else -e, f if v.co.y < 0 else -n, 0)) if up else Vector())
    return solid('pierre', bm, square, bevel)
def askew(c, size, turn, bevel=0.05):
    """A fallen block: its middle, its size (x, y, z), its turns in degrees round x, up and z."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    r = Euler((math.radians(turn[0]), -math.radians(turn[2]), math.radians(turn[1]))).to_matrix()
    for v in bm.verts: v.co = r @ Vector((v.co.x * size[0], v.co.y * size[2], v.co.z * size[1])) + B(c)
    return solid('eboulis', bm, fallen, bevel)
def cuts(a, b, n):
    """n stones' ends between a and b, uneven."""
    w = [rnd.uniform(0.75, 1.3) for _ in range(n)]; t = sum(w); at = [a]
    for k in w: at.append(at[-1] + (b - a) * k / t)
    return list(zip(at, at[1:]))
JOINT, LOOSE, STEP = -0.004 if GAME else 0.004, 0.03, 2 if GAME else 4  # the game's stones overlap a hair: a joint left open lets the paving through
def wallx(x0, x1, z0, z1, levels, n, face=1):
    """Courses along x: each stone comes a hair in or out of the face, never turned."""
    for k, (y0, y1) in enumerate(zip(levels, levels[1:])):
        for a, b in cuts(x0, x1, n + k % 2): box(a + JOINT, b - JOINT, y0 + JOINT, y1, z0, z1 + rnd.uniform(-LOOSE, LOOSE) * face)
def wallz(z0, z1, x0, x1, levels, n):
    for k, (y0, y1) in enumerate(zip(levels, levels[1:])):
        for a, b in cuts(z0, z1, n + k % 2): box(x0, x1 + rnd.uniform(-LOOSE, LOOSE), y0 + JOINT, y1, a + JOINT, b - JOINT)
def tube(path, r0, r1, sides=5 if GAME else 9, smooth=None):
    """A root through its points, rounded, thinner and thinner."""
    p = [Vector(v) for v in path]; fine = []
    for i in range(len(p) - 1):
        a, b, c, d = p[max(i - 1, 0)], p[i], p[i + 1], p[min(i + 2, len(p) - 1)]
        for k in range(smooth or STEP):
            t = k / (smooth or STEP)
            fine.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    fine.append(p[-1]); bm = bmesh.new(); rings = []
    for i, c in enumerate(fine):
        d = (fine[min(i + 1, len(fine) - 1)] - fine[max(i - 1, 0)]).normalized()
        e = d.cross(Vector((0.3, 0.2, 1))).normalized(); f = d.cross(e); r = r0 + (r1 - r0) * (i / (len(fine) - 1)) ** 0.8
        rings.append([bm.verts.new(B(c + (e * math.cos(q) + f * math.sin(q)) * r)) for q in (2 * math.pi * k / sides for k in range(sides))])
    for a, b in zip(rings, rings[1:]):
        for k in range(sides): bm.faces.new((a[k], a[(k + 1) % sides], b[(k + 1) % sides], b[k]))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = solid('racine', bm, fallen)
    for f in o.data.polygons: f.use_smooth = True
def ground_under():
    """How high the topmost thing stands at (x, z), among all that is built so far."""
    from mathutils.bvhtree import BVHTree
    bm = bmesh.new()
    for o in square + fallen: bm.from_mesh(o.data)
    tree = BVHTree.FromBMesh(bm); bm.free()
    def top(x, z):
        at = tree.ray_cast(Vector((x, -z, 20)), Vector((0, 0, -1)))[0]
        return at.z / LOW if at else 0.0
    return top
def creep(path, r0, r1, top):
    """A root laid on what lies under it: winding, falling off an edge no faster than wood bends, its foot in the earth."""
    p = [Vector((x, 0, z)) for x, z in path]; line, way = [], rnd.uniform(0, 9)
    for i in range(len(p) - 1):
        a, b, c, d = p[max(i - 1, 0)], p[i], p[i + 1], p[min(i + 2, len(p) - 1)]
        for k in range(6):
            t = k / 6; q = 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
            side = Vector((c.z - b.z, 0, b.x - c.x)).normalized(); u = way + (i + t) * 4.2
            line.append(q + side * (0.1 * math.sin(u) + 0.05 * math.sin(2.3 * u)))
    line.append(p[-1]); y = None
    for i, q in enumerate(line):
        r = r0 + (r1 - r0) * i / len(line); reach = max(top(q.x + dx, q.z + dz) for dx, dz in ((0, 0), (r, 0), (-r, 0), (0, r), (0, -r)))
        q.y = max(reach + r * 0.45, y - 2.1 * math.hypot(q.x - last.x, q.z - last.z)) if y is not None else reach + r * 0.45
        y, last = q.y, q
    for _ in range(2): 
        for a, b, c in zip(line, line[1:], line[2:]): b.y = max(b.y * 0.5 + (a.y + c.y) * 0.25, b.y - 0.12)
    tube([tuple(v) for v in (line[::3] + [line[-1]] if GAME else line)], r0, r1, smooth=1 if GAME else 2)
def drum(c, r, long, flutes=14):
    """A fluted drum lying along z."""
    bm = bmesh.new(); ends = []
    for z in (c[2] - long / 2, c[2] + long / 2):
        ends.append([bm.verts.new(B((c[0] + math.cos(q) * k, c[1] + math.sin(q) * k, z))) for i in range(flutes * 2) for q, k in [(math.pi * i / flutes, r * (1 if i % 2 else 0.9))]])
    n = flutes * 2
    for i in range(n): bm.faces.new((ends[0][i], ends[0][(i + 1) % n], ends[1][(i + 1) % n], ends[1][i]))
    bm.faces.new(ends[0]); bm.faces.new(ends[1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    solid('tambour', bm, fallen)
def earth(ring, mound, peaks=()):
    """The ground it brings: flat at the rim, swollen under the stones; peaks: x, z, reach, height."""
    N = 12 if GAME else 40; ring = [(x * 1.06, z * 1.06) for x, z in ring] if GAME else ring; xs, zs = [p[0] for p in ring], [p[1] for p in ring]
    bm = bmesh.new(); grid = {}
    def inside(x, z):
        k = False
        for (ax, az), (bx, bz) in zip(ring, ring[1:] + ring[:1]):
            if (az > z) != (bz > z) and x < (bx - ax) * (z - az) / (bz - az) + ax: k = not k
        return k
    def rim(x, z):
        best = 9
        for (ax, az), (bx, bz) in zip(ring, ring[1:] + ring[:1]):
            t = max(0, min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)))
            best = min(best, math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az)))
        return best
    for j in range(N + 1):
        for i in range(N + 1):
            x, z = min(xs) + (max(xs) - min(xs)) * i / N, min(zs) + (max(zs) - min(zs)) * j / N
            if not inside(x, z) and not GAME: continue
            e = min(1, rim(x, z) / 1.1) if inside(x, z) else 0; e = e * e * (3 - 2 * e)
            y = 0.03 + mound * e + sum(h * e * math.exp(-((x - a) ** 2 + (z - b) ** 2) / (r * r)) for a, b, r, h in peaks)
            grid[i, j] = bm.verts.new(B((x, y, z)))
    for i, j in list(grid):
        k = [(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)]
        if all(q in grid for q in k): bm.faces.new([grid[q] for q in k])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = solid('terre', bm, fallen)
    for f in o.data.polygons: f.use_smooth = True

if NAME == 'racines':
    # the body: front wall left of the door, east wall, its back out of sight
    L = [0, 1.15, 2.3, 3.45]
    for k, (y0, y1) in enumerate(zip(L, L[1:])):  # drawing in as it rises, like the board's
        for a, b in cuts(-4.5, -2.1, 2 + k % 2): box(a + JOINT + (0.1 * k if a < -4.4 else 0), b - JOINT, y0 + JOINT, y1, 0.2, 2.3 - 0.1 * k + rnd.uniform(-0.02, 0.02), lean=(0.1 if a < -4.4 else 0, 0, 0, 0.1))
    wallz(-2.3, 1.95, -0.4, 1.35, L, 3)
    box(-4.3, 1.3, 0, 3.45, -2.3, 0.3)
    wallz(-2.0, 2.1, -0.4, 1.28, [3.45, 4.0], 4)
    # the doorway: two posts stepping out, the architrave, the dark behind
    for x0, x1 in ((-2.15, -1.2), (0.55, 1.5)):
        for y0, y1, o0, o1 in ((0, 0.95, 0.24, 0.15), (0.95, 2.2, 0.12, 0.05), (2.2, 3.15, 0.05, 0.0)):
            d = o0 - o1; box(x0 - o0, x1 + o0, y0 + JOINT, y1, 1.2, 2.45 + o0 * 1.3, lean=(d, d, 0, d * 1.3))
    box(-2.28, 1.6, 3.16, 3.42, 1.5, 2.56)
    box(-1.4, 0.7, 0, 3.2, 0.4, 2.2).name = 'nuit'
    # the great cornice, in four stones, over the whole front
    for a, b in ((-4.32, -3.1), (-3.1, -1.5), (-1.5, 0.25), (0.25, 1.6)): box(a + JOINT, b - JOINT, 3.44, 4.3, 1.3, 2.5 + rnd.uniform(-0.02, 0.02), 0.05, lean=(0.06 if a < -4 else 0, 0.06 if b > 1.5 else 0, 0, 0.06))
    # the roof, in two tiers, its east corner fallen in
    for a, b in cuts(-4.15, 1.05, 4): box(a + JOINT, b - JOINT, 4.0, 4.7, -2.45, 1.5)
    for a, b in ((-3.75, -2.5), (-2.5, -1.1)): box(a + JOINT, b - JOINT, 4.72, 5.4, -2.45, 0.95, 0.07)
    box(-1.09, 0.75, 4.72, 5.4, -0.75, 0.95, 0.07)
    box(-1.09, -0.15, 4.72, 5.4, -2.45, -0.77, 0.07)
    box(0.45, 1.6, 3.5, 4.75, -2.95, -1.95, 0.07)
    askew((0.62, 4.72, -1.0), (0.95, 0.4, 0.7), (8, 14, -24))
    # the stair, its two cheeks
    for k in range(4): box(-1.25, 0.6, 0, 0.8 - 0.2 * k, 2.3, 2.95 + 0.36 * k, 0.03)
    box(-1.6, -1.27, 0, 0.8, 2.5, 3.2); box(-1.6, -1.27, 0, 0.45, 3.2, 3.85)
    box(0.62, 0.95, 0, 0.55, 2.5, 3.3)
    # what fell on the east side
    askew((2.0, 1.45, -0.15), (0.5, 1.7, 0.75), (0, 8, 24)); askew((2.3, 0.75, 1.35), (0.55, 1.6, 0.85), (4, -6, 20))
    askew((3.55, 0.45, 2.2), (0.8, 0.6, 1.5), (3, 12, -4)); askew((3.35, 0.55, 0.75), (0.95, 0.55, 0.7), (-5, 24, 6))
    askew((5.05, 0.35, -0.3), (0.65, 0.55, 0.6), (8, 30, -8)); askew((2.55, 1.35, -2.75), (1.3, 0.8, 0.9), (4, -8, -6))
    earth([(-4.85, 1.0), (-4.85, 3.2), (-3.6, 4.2), (-1.4, 4.6), (1.0, 4.5), (3.2, 4.1), (5.0, 3.4), (6.0, 1.6), (6.0, -0.9), (4.9, -2.9), (3.0, -3.65), (-4.4, -3.3)], 0.1, [(-3.4, 2.4, 1.5, 0.6), (2.2, -1.2, 1.9, 1.0), (1.4, 1.8, 1.2, 0.2)])
    # the roots: out of the broken corner, over the blocks, and winding down to the earth
    lies = ground_under()
    for path, r0, r1 in (
        ([(-0.6, -1.3), (0.7, -1.35), (1.9, -1.15), (2.7, -0.5), (3.3, 0.5), (3.9, 1.3), (3.9, 2.4), (4.5, 3.1)], 0.21, 0.05),
        ([(-0.2, -1.6), (1.0, -1.75), (2.2, -1.8), (3.2, -1.5), (4.0, -1.55), (4.9, -0.9), (5.7, -0.5)], 0.17, 0.035),
        ([(0.2, -1.15), (1.2, -0.95), (1.9, -0.5), (2.5, 0.3), (2.7, 1.3), (2.6, 2.4), (2.1, 3.3)], 0.14, 0.03),
        ([(0.3, -1.9), (1.3, -2.1), (2.3, -2.3), (3.3, -2.2), (4.2, -2.5)], 0.13, 0.03),
        ([(0.5, -1.45), (1.6, -1.45), (2.5, -1.2), (3.5, -0.7), (4.3, 0.1), (5.0, 0.5), (5.5, 1.3)], 0.14, 0.03),
        ([(2.7, -0.5), (3.0, 0.1), (3.9, 0.4), (4.6, 1.1), (5.3, 1.9)], 0.11, 0.025), ([(3.3, 0.5), (3.1, 1.3), (3.3, 2.1), (3.0, 3.0), (3.2, 3.6)], 0.11, 0.025),
        ([(3.2, -1.5), (3.6, -1.0), (4.3, -0.5), (4.7, -0.1)], 0.09, 0.02), ([(3.9, 1.3), (4.4, 1.6), (4.7, 2.3), (5.3, 2.5)], 0.09, 0.02),
        ([(1.2, -0.95), (1.55, -0.3), (1.75, 0.5), (1.7, 1.2)], 0.09, 0.02), ([(3.9, 2.4), (3.5, 2.9), (3.6, 3.6)], 0.08, 0.02),
        ([(1.9, -0.5), (2.2, -0.1), (2.1, 0.7), (2.3, 1.5), (1.9, 2.3)], 0.08, 0.02), ([(0.1, -1.0), (0.9, -0.5), (1.5, 0.1), (1.6, 0.6)], 0.08, 0.02),
        ([(-2.6, 2.75), (-2.9, 3.0), (-3.3, 3.2), (-3.5, 3.7)], 0.09, 0.02), ([(4.0, -1.55), (4.6, -1.9), (5.2, -1.7)], 0.08, 0.02)): creep(path, r0, r1, lies)
else:
    # the terrace and its three broad steps to the south
    for a, b in cuts(-2.3, 1.9, 4): box(a + JOINT, b - JOINT, 0, 1.0, 1.9, 2.75 + rnd.uniform(-0.02, 0.02))
    for k, (a, b) in enumerate(((-2.3, -0.9), (-0.9, 0.55), (0.55, 1.9))):
        for c, d in cuts(-1.5, 1.9, 3): box(a + JOINT, b - JOINT + (rnd.uniform(-0.02, 0.02) if k == 2 else 0), 0, 1.0 + rnd.uniform(-0.012, 0.0), c + JOINT, d - JOINT, 0.03)
    for a, b in cuts(-2.55, 1.85, 4): box(a + JOINT, b - JOINT, 0, 0.66, 2.7, 3.45 + rnd.uniform(-0.02, 0.02))
    for a, b in cuts(-2.3, 1.75, 4): box(a + JOINT, b - JOINT, 0, 0.33, 3.4, 4.15 + rnd.uniform(-0.02, 0.02))
    # the door wall, along z, its opening to the east: near pier, far pier, the dark between
    for k, (y0, y1) in enumerate(((0.0, 1.75), (1.75, 2.55), (2.55, 3.25))):
        m = -1.85 if k % 2 else -1.6
        box(-2.6, m - JOINT, y0 + JOINT, y1, 1.35, 2.4 + rnd.uniform(-0.03, 0.02)); box(m + JOINT, -1.0 + rnd.uniform(-0.03, 0.02), y0 + JOINT, y1, 1.35, 2.4)
    for y0, y1 in ((0.0, 1.6), (1.6, 2.2), (2.2, 2.75), (2.75, 3.25)): box(-2.6, -1.0 + rnd.uniform(-0.03, 0.0), y0 + JOINT, y1, -1.65, 0.1)
    for y0, y1 in ((0.0, 1.75), (1.75, 2.5), (2.5, 3.15)): box(-1.2, -0.62 + rnd.uniform(-0.02, 0.02), y0 + JOINT, y1, -1.65, -0.35 + rnd.uniform(-0.02, 0.02))
    box(-2.6, -1.4, 1.0, 3.3, 0.05, 1.4).name = 'nuit'
    # the lintel, the block over the pilaster, the crowning stones
    for a, b in ((1.25, 2.5), (0.1, 1.25), (-0.9, 0.1)): box(-2.0, -0.95 + rnd.uniform(-0.02, 0.02), 3.27, 3.95, a + JOINT, b - JOINT, 0.06)
    box(-2.7, -2.02, 3.27, 3.85, -0.9, 2.45, 0.06)
    box(-1.5, -0.5, 3.17, 3.9, -1.8, -0.92, 0.06)
    for a, b in ((-0.2, 0.75), (-1.15, -0.2)): box(-2.4, -1.35, 3.97, 4.45, a + JOINT, b - JOINT, 0.06)
    # the wall falling away to the east
    wallx(-1.2, 1.2, -2.5, -1.5, [0, 1.1, 2.1], 2); wallx(1.2, 2.9, -2.5, -1.42, [0, 0.85, 1.55], 1)
    box(2.92, 3.6, 0, 0.75, -2.45, -1.6)
    # rubble against the near pier, the block left on the terrace
    askew((-2.58, 0.5, 2.2), (0.5, 1.1, 0.8), (0, 10, -14)); box(-0.1, 1.2, 1.0, 1.4, -1.2, -0.45)
    askew((0.3, 1.08, 0.25), (0.28, 0.16, 0.22), (0, 30, 0)); askew((1.0, 1.1, 0.05), (0.4, 0.2, 0.3), (0, 15, 4))
    # two long slabs slid down, the fluted drum, smaller stones
    askew((2.55, 0.85, -0.35), (1.25, 0.62, 2.3), (20, -7, 10)); askew((3.72, 0.42, -1.45), (1.05, 0.55, 1.8), (13, -10, 8))
    drum((3.55, 0.62, 1.0), 0.7, 1.55)
    askew((2.45, 0.28, 2.0), (0.5, 0.35, 0.8), (10, 20, 8)); askew((2.75, 0.18, 3.0), (0.5, 0.35, 0.6), (-8, 35, 10))
    askew((1.95, 0.1, 3.5), (0.3, 0.2, 0.3), (0, 20, 0)); askew((3.1, 0.4, -0.0), (0.28, 0.22, 0.28), (0, 25, 0)); askew((3.95, 0.2, -2.8), (0.5, 0.4, 0.5), (5, 25, 5))
    earth([(-3.03, 1.2), (-3.03, 3.4), (-2.4, 4.41), (0.5, 4.41), (2.8, 4.1), (4.2, 2.6), (4.41, 0.2), (4.41, -2.6), (3.6, -3.5), (1.0, -3.3), (-2.9, -2.6)], 0.08, [(2.3, -1.0, 1.5, 0.5)])

# --- the proof: every level edge of what still stands, as the camera sees it, against the map's two axes
SIN, COS = math.sin(math.radians(35)), math.cos(math.radians(35))
def seen(v):  # Blender's axes to the screen
    x, y, z = v.x, v.z, -v.y
    return Vector(((x - z) / math.sqrt(2), -(x + z) / math.sqrt(2) * SIN + y * COS))
AXES = [math.degrees(math.atan2(-SIN, 1)), math.degrees(math.atan2(SIN, 1)), 90]
worst, count = 0, 0
for o in square:
    for e in o.data.edges:
        d = seen(o.data.vertices[e.vertices[1]].co) - seen(o.data.vertices[e.vertices[0]].co)
        a, b = (o.data.vertices[i].co for i in e.vertices)
        if abs(a.z - b.z) > 1e-4: continue  # level edges only: some walls draw in as they rise
        a = math.degrees(math.atan2(d.y, d.x)) % 180
        worst = max(worst, min(min(abs(a - k % 180), 180 - abs(a - k % 180)) for k in AXES[:2])); count += 1
pts = [o.matrix_world @ v.co for o in square + [f for f in fallen if f.name[:5] != 'terre'] for v in o.data.vertices]
print(f'{NAME}: {count} aretes de niveau, ecart maximal {worst:.3f} degre ; pierres x {min(p.x for p in pts):.2f} a {max(p.x for p in pts):.2f}, z {min(-p.y for p in pts):.2f} a {max(-p.y for p in pts):.2f}, haut {max(p.z for p in pts):.2f}')

if GAME:
    # --- the game's mesh: plain stones, only what the camera can see, each point wearing the pixel it shows
    import numpy as np
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from peinture import as_lit
    img = bpy.data.images.load(os.path.abspath(MATTER)); a = np.empty(W * H * 4, np.float32); img.pixels.foreach_get(a); a = a.reshape(H, W, 4)
    ys, xs = np.nonzero(a[..., 3] > 0); x0, x1, y0, y1 = max(0, xs.min() - 6), min(W, xs.max() + 7), max(0, ys.min() - 6), min(H, ys.max() + 7)
    a = a[y0:y1, x0:x1].copy()
    have = a[..., 3] > 0.9  # the colour carried out past the paint's edge: a stone's sharp corner reads it there
    for _ in range(14):
        near, n = np.zeros_like(a[..., :3]), np.zeros(have.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            k = np.roll(have, (dy, dx), (0, 1)); near += np.roll(a[..., :3], (dy, dx), (0, 1)) * k[..., None]; n += k
        new = ~have & (n > 0); a[new, :3] = near[new] / n[new][:, None]; have |= new
    a[..., :3] = as_lit(a[..., :3].reshape(-1, 3)).reshape(a[..., :3].shape)
    out = bpy.data.images.new(NAME + '-jeu', x1 - x0, y1 - y0, alpha=True); out.alpha_mode = 'CHANNEL_PACKED'
    out.pixels.foreach_set(a.astype(np.float32).ravel()); out.filepath_raw = os.path.join(os.path.abspath(OUT), NAME + '-jeu.png'); out.file_format = 'PNG'; out.save()
    eye = Vector((COS / math.sqrt(2), -COS / math.sqrt(2), SIN))
    def paint_mat(name):
        m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear()
        i, e, o = t.nodes.new('ShaderNodeTexImage'), t.nodes.new('ShaderNodeEmission'), t.nodes.new('ShaderNodeOutputMaterial')
        i.image = out; i.extension = 'EXTEND'; t.links.new(i.outputs[0], e.inputs[0]); t.links.new(e.outputs[0], o.inputs[0]); return m
    total = 0
    for name, group in (('pierre', [o for o in square + fallen if not o.name.startswith('terre')]), ('terre', [o for o in fallen if o.name.startswith('terre')])):
        bm = bmesh.new()
        for o in group: bm.from_mesh(o.data)
        bm.normal_update(); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.dot(eye) < 0.01], context='FACES')
        if name == 'pierre':  # a face wholly hidden behind the others goes too
            from mathutils.bvhtree import BVHTree
            tree = BVHTree.FromBMesh(bm); gone = []
            for f in bm.faces:
                c = f.calc_center_median(); v = [q.co for q in f.verts]; G = 14  # looked for all over: a thin strip left in sight and taken off is a hole
                spots = [c.lerp(a.lerp(b, i / G), k / G * 0.995) for a, b in zip(v, v[1:] + v[:1]) for i in range(G) for k in range(1, G + 1)]
                if all(tree.ray_cast(p + eye * 0.004, eye)[0] is not None for p in spots): gone.append(f)
            bmesh.ops.delete(bm, geom=gone, context='FACES')
        bmesh.ops.triangulate(bm, faces=bm.faces); me = bpy.data.meshes.new(name); bm.to_mesh(me); total += len(bm.faces); bm.free()
        uv = me.uv_layers.new(name='UVMap')
        for k, l in enumerate(me.loops):
            q = seen(me.vertices[l.vertex_index].co); uv.data[k].uv = ((ORG[0] + PX * q.x - x0) / (x1 - x0), (H - ORG[1] + PX * q.y - y0) / (y1 - y0))
        me.materials.append(paint_mat(name)); bpy.context.collection.objects.link(bpy.data.objects.new('modele-' + name, me))
    for o in square + fallen: bpy.data.objects.remove(o)
    for o in bpy.data.objects: o.name = o.name.replace('modele-', '')
    print(f'{NAME}: {total} triangles, peinture {x1 - x0}x{y1 - y0}')
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.abspath(OUT), NAME + '.blend'))
    bpy.ops.export_scene.gltf(filepath=os.path.join(os.path.abspath(OUT), NAME + '.glb'), export_format='GLB', export_normals=False, export_yup=True)
    sys.exit()

# --- the bare volumes, lit from the upper left as on the board
sc = bpy.context.scene
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); bpy.context.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = W / PX
u, v = (W / 2 - ORG[0]) / PX, (ORG[1] - H / 2) / PX
d, s = math.sqrt(2) * u, -math.sqrt(2) * v / SIN
cam.location = Vector(((s + d) / 2, -(s - d) / 2, 0)) + Vector((COS / math.sqrt(2), -COS / math.sqrt(2), SIN)) * 40
cam.rotation_euler = (math.radians(55), 0, math.radians(45))
sun = bpy.data.objects.new('soleil', bpy.data.lights.new('soleil', 'SUN')); bpy.context.collection.objects.link(sun)
sun.data.energy = 3.2; sun.data.angle = math.radians(8)
sun.rotation_euler = (-B((-0.55, 1.5, 0.75))).to_track_quat('-Z', 'Y').to_euler()
sc.world = bpy.data.worlds.new('ciel'); sc.world.use_nodes = True; sc.world.node_tree.nodes['Background'].inputs[0].default_value = (0.35, 0.37, 0.4, 1)
sc.render.engine = 'CYCLES'; sc.cycles.samples = 48; sc.cycles.use_denoising = True; sc.cycles.device = 'CPU'
sc.render.resolution_x, sc.render.resolution_y = W, H; sc.view_settings.view_transform = 'Standard'; sc.render.film_transparent = True
sc.render.filepath = os.path.join(os.path.abspath(OUT), NAME + '-gris.png')
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.abspath(OUT), NAME + '-volumes.blend'))
if MATTER == '-':
    bpy.ops.render.render(write_still=True); sys.exit()

# --- dressed: three passes at twice the size (the stones' own colour, the light, the light had nothing stood in its way), and
# where grass and moss grow; habiller.py puts them together
import glob, json
from mathutils import noise
sc.render.resolution_percentage = 200
def image_mat(path, gain=1.0):
    m = bpy.data.materials.new(os.path.basename(path)); m.use_nodes = True; t = m.node_tree; t.nodes.clear()
    i, e, o = t.nodes.new('ShaderNodeTexImage'), t.nodes.new('ShaderNodeEmission'), t.nodes.new('ShaderNodeOutputMaterial')
    i.image = bpy.data.images.load(path, check_existing=True); i.extension = 'MIRROR'; e.inputs[1].default_value = gain
    t.links.new(i.outputs[0], e.inputs[0]); t.links.new(e.outputs[0], o.inputs[0]); return m
def flat_mat(c):
    m = bpy.data.materials.new('uni'); m.use_nodes = True; t = m.node_tree; t.nodes.clear()
    e, o = t.nodes.new('ShaderNodeEmission'), t.nodes.new('ShaderNodeOutputMaterial'); e.inputs[0].default_value = (*c, 1); t.links.new(e.outputs[0], o.inputs[0]); return m
MATTER = os.path.abspath(MATTER)
SIDES = {k: [image_mat(f, 0.72 if k == 'droite' else 1.0) for f in sorted(glob.glob(f'{MATTER}/{k}-*.png'))] for k in ('haut', 'gauche', 'droite', 'ecorce', 'boue')}
EDGE = {k: [image_mat(f, 1.1 if k == 'droite' else 1.45) for f in sorted(glob.glob(f'{MATTER}/{k}-*.png'))] for k in ('haut', 'gauche', 'droite')}
NIGHT = flat_mat((0.0012, 0.003, 0.004))
dg = bpy.context.evaluated_depsgraph_get()
dress = []
for o in square + fallen:
    if o.name.startswith('terre'): dress.append((o, [flat_mat((0.02, 0.05, 0.02)) if NAME == 'racines' else SIDES['boue'][0]])); continue
    # worn: the bevel made real, its stones' edges and faces a little uneven
    if o.modifiers:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data = me
        bm = bmesh.new(); bm.from_mesh(me); flats = [(f.normal.copy(), f.calc_area()) for f in bm.faces]
        big = sorted(flats, key=lambda k: -k[1])[:6]
        mark = bm.faces.layers.int.new('arete')
        for f in bm.faces: f[mark] = 0 if any(f.normal.dot(n) > 0.999 for n, _ in big) else 1
        bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > 0.2], cuts=8, use_grid_fill=True)
        seed = Vector((rnd.uniform(0, 90), rnd.uniform(0, 90), 0))
        mid = sum((v.co for v in bm.verts), Vector()) / len(bm.verts)
        for v in bm.verts:
            worn = any(f[mark] for f in v.link_faces); bite = max(0, noise.noise(v.co * 4.5 + seed) - 0.12) * (0.2 if worn else 0)
            v.co += noise.noise_vector(v.co * 3.1 + seed) * 0.016 + noise.noise_vector(v.co * 11 + seed) * 0.01 + (mid - v.co).normalized() * min(bite, 0.07)
        bm.to_mesh(me); bm.free()
    me = o.data; me.materials.clear(); uv = me.uv_layers.new(name='UVMap') if not me.uv_layers else me.uv_layers[0]
    if o.name.startswith('nuit'): me.materials.append(NIGHT); dress.append((o, [NIGHT])); continue
    if o.name.startswith('racine'):
        me.materials.append(SIDES['ecorce'][0])
        for k, l in enumerate(me.loops):
            i = l.vertex_index; uv.data[k].uv = (abs((i % 9) / 4.5 - 1), (i // 9) * 0.17)
        dress.append((o, list(me.materials))); continue
    pick = {k: (rnd.choice(SIDES[k]), None) for k in ('haut', 'gauche', 'droite')}
    names = list(pick); mats = [pick[k][0] for k in names] + [EDGE[k][SIDES[k].index(pick[k][0])] for k in names]
    for m in mats: me.materials.append(m)
    lo = [min(v.co[i] for v in me.vertices) for i in range(3)]; hi = [max(v.co[i] for v in me.vertices) for i in range(3)]
    off, flip, mark = (rnd.random(), rnd.random()), rnd.random() < 0.5, me.attributes.get('arete')
    for f in me.polygons:
        n = f.normal; side = 0 if n.z > max(abs(n.x), abs(n.y)) * 0.9 else 1 if -n.y > abs(n.x) else 2
        f.material_index = side + (3 if mark and mark.data[f.index].value else 0)
        a, b = {0: (0, 1), 1: (0, 2), 2: (1, 2)}[side]; big = max(hi[a] - lo[a], hi[b] - lo[b], 0.9)
        for l in f.loop_indices:
            c = me.vertices[me.loops[l].vertex_index].co
            p = (c[a] - lo[a]) / big, 1 - (hi[b] - c[b]) / big
            uv.data[l].uv = ((1 - p[0]) if flip else p[0], p[1])
    dress.append((o, list(me.materials)))
def shoot(name, samples):
    sc.cycles.samples = samples; sc.render.filepath = os.path.join(os.path.abspath(OUT), f'{NAME}-{name}.png'); bpy.ops.render.render(write_still=True)
sc.cycles.use_denoising = False
for o, mats in dress:
    if o.name.startswith('terre'):
        uv = o.data.uv_layers.new(name='UVMap'); o.data.materials.clear(); o.data.materials.append(mats[0])
        for k, l in enumerate(o.data.loops): c = o.data.vertices[l.vertex_index].co; uv.data[k].uv = (c.x / 1.5, c.y / 1.5)
shoot('couleur', 12)
where = flat_mat((0, 1, 0)); stone = flat_mat((1, 0, 0)); wood = flat_mat((0, 0, 1))
keep = {o: [s.material for s in o.material_slots] for o, _ in dress}
for o, _ in dress:
    for s in o.material_slots: s.material = where if o.name.startswith('terre') else wood if o.name.startswith('racine') else stone
shoot('genre', 8)
for o, _ in dress:
    for s in o.material_slots: s.material = grey
sc.cycles.use_denoising = True; shoot('lumiere', 48)
for o, _ in dress: o.visible_shadow = o.visible_diffuse = False
shoot('libre', 24)
for o, _ in dress: o.visible_shadow = o.visible_diffuse = True
# grass: on the earth everywhere, on level stone in patches, and thickest at the foot of things
dg = bpy.context.evaluated_depsgraph_get(); dg.update()
eye = Vector((COS / math.sqrt(2), -COS / math.sqrt(2), SIN)); tufts = []
def hit(p, d, far): return sc.ray_cast(dg, p + d * 0.02, d, distance=far)[0]
for o, _ in dress:
    if o.name[:6] in ('racine', 'nuit'): continue
    ground = o.name.startswith('terre'); me = o.data
    for f in me.polygons:
        if f.normal.z < 0.8: continue
        want = f.area * (520 if ground else 420); n = int(want) + (rnd.random() < want % 1)
        vs = [me.vertices[i].co for i in f.vertices]
        for _ in range(n):
            a, b = sorted((rnd.random(), rnd.random())); k = rnd.randrange(1, len(vs) - 1)
            p = vs[0] * a + vs[k] * (b - a) + vs[k + 1] * (1 - b)
            g = noise.noise(p * 1.3 + Vector((7, 3, 0))) + 0.5 * noise.noise(p * 4)
            near = any(hit(p + Vector((0, 0, 0.05)), Vector(d), 0.28) for d in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0)))
            if ground: ok = NAME == 'racines' or near or g > 0.05 or max(abs(p.x - 0.7) / 3.5, abs(-p.y - 0.4) / 3.8) > 0.86
            else: ok = g > 0.42 or (near and g > -0.02)
            if not ok or hit(p, eye, 60): continue
            q = seen(p); tufts.append((round(ORG[0] + PX * q.x, 1), round(ORG[1] - PX * q.y, 1), int(ground), round(g, 2)))
json.dump(tufts, open(os.path.join(os.path.abspath(OUT), NAME + '-herbe.json'), 'w')); print(len(tufts), 'brins')
