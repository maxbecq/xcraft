"""The Sanctuaire's small pyramid, at the scale of the game's men (the user, 01/01): the great one's shrine and the head of its
stair alone, so that its steps, door and shrine are larger on the same ground; under them the great one's own tiers, lowered
and drawn in to that height (the user, 01/01: « garder un ou deux degrés en plus en les diminuant »). Same paint: the geometry
only, its material is read from the great one's file (render/sanctuary.ts).
node tools/blender/sanctuaire/pyramide_basse.mjs (unpacks, runs this, packs)"""
import bmesh
import bpy
import sys

src, out = sys.argv[sys.argv.index('--') + 1:]
# All in the great one's own units, x to its side, y to its back, z up.
CUT = -0.215  # the small one's ground: just over the great one's second ledge
# The great one's tiers from the top: half width, front, back, height of the ledge; and the same on the small one.
GREAT = [(0.46, -0.285, 0.63, 0.20), (0.58, -0.44, 0.72, -0.035), (0.68, -0.60, 0.81, -0.25), (0.805, -0.76, 0.94, -0.45)]
FOOT = -0.66
TIERS = 4  # (3: the great one's upper three)
SIDE, FRONT, BACK = (0.40, 0.58), (-0.285, -0.44), (0.55, 0.72)  # the small one's: top tier, bottom tier
STAIR = 0.285  # the stair's half width, its banks included

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
great = [o for o in bpy.context.scene.objects if o.type == 'MESH']
for o in great:
    o.data.transform(o.matrix_world)
    o.parent = None
    o.matrix_world.identity()


def part(o, name):
    n = o.copy()
    n.data = o.data.copy()
    n.name = name
    bpy.context.collection.objects.link(n)
    bm = bmesh.new()
    bm.from_mesh(n.data)
    return n, bm


def cut(bm, co, no, clear=False):
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no, clear_outer=clear)


def keep(bm, test):
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not test(f.calc_center_median())], context='FACES')


def ramp(v, src, dst):
    for i in range(len(src) - 1):
        if v <= src[i + 1] or i == len(src) - 2:
            return dst[i] + (v - src[i]) * (dst[i + 1] - dst[i]) / (src[i + 1] - src[i])


def shrine(c):
    return c.z > 0.203 and abs(c.x) < 0.31 and -0.04 < c.y < 0.47


def stair(c):
    return abs(c.x) < STAIR + 0.005 and c.y < -0.0 and not shrine(c)


def sunk(c):  # its last steps, let into the top tier
    return abs(c.x) < 0.2 and -0.285 < c.y < -0.15 and c.z < 0.195


parts = []
for o in great:
    # the shrine and the stair's head, as they are
    n, bm = part(o, 'tete')
    cut(bm, (0, 0, CUT), (0, 0, -1), True)
    cut(bm, (0, -0.28, 0), (0, 1, 0))
    keep(bm, lambda c: shrine(c) or (stair(c) and (c.y < -0.28 or c.z > 0.203)) or sunk(c))
    for v in {v for f in bm.faces if sunk(f.calc_center_median()) for v in f.verts if v.co.z > 0.185}:
        v.co.z += 0.005  # into the tier's top: no slit between the two
    bm.to_mesh(n.data)
    bm.free()
    parts.append(n)

    # the tiers: each of the great one's brought to its place, lower
    n, bm = part(o, 'gradins')
    low = GREAT[TIERS - 1]
    floor = GREAT[TIERS][3] if TIERS < 4 else FOOT
    cut(bm, (0, 0, floor + 0.004), (0, 0, -1), True)
    for x in (-STAIR, STAIR):
        cut(bm, (x, 0, 0), (1, 0, 0))
    cut(bm, (0, -0.28, 0), (0, 1, 0))
    keep(bm, lambda c: not shrine(c) and not sunk(c) and not (abs(c.x) < STAIR and c.y < -0.28) and not (abs(c.x) < 0.34 and c.y < low[1] - 0.01) and c.z < 0.3)
    step = lambda a, b, k: a + (b - a) * k / (TIERS - 1)
    gx, gf, gb = ([t[i] for t in GREAT[:TIERS]] for i in (0, 1, 2))
    sx, sf, sb = ([step(*r, k) for k in range(TIERS)] for r in (SIDE, FRONT, BACK))
    gz = [floor] + [t[3] for t in GREAT[:TIERS]][::-1]
    sz = [CUT + (0.20 - CUT) * k / TIERS for k in range(TIERS + 1)]
    for v in bm.verts:
        x, y, z = v.co
        v.co.x = (1 if x > 0 else -1) * ramp(abs(x), [0, STAIR] + gx, [0, STAIR] + sx)
        v.co.y = -ramp(-y, [0] + [-f for f in gf], [0] + [-f for f in sf]) if y < 0 else ramp(y, [0, 0.45] + gb, [0, 0.45] + sb)
        v.co.z = ramp(z, gz, sz)
    # the stair's flanks, down to the ground: the great one's stopped at ledges that are no longer there; painted as the tiers' side
    uv = bm.loops.layers.uv.active
    wall = max((f for f in bm.faces if abs(f.normal.x) > 0.95), key=lambda f: f.calc_area())
    a, b, c = [l for l in wall.loops][:3]
    (u, v), (p, q) = [((l.vert.co - a.vert.co).y, (l.vert.co - a.vert.co).z) for l in (b, c)]
    det = u * q - v * p
    mid = wall.calc_center_median()

    def paint(y, z):  # the wall's own paint, kept within it
        y, z = mid.y + (y + 0.42) * 0.12, mid.z + z * 0.12
        y, z = y - a.vert.co.y, z - a.vert.co.z
        s, t = (y * q - z * p) / det, (u * z - v * y) / det
        return a[uv].uv + (b[uv].uv - a[uv].uv) * s + (c[uv].uv - a[uv].uv) * t

    mat = wall.material_index
    for side in (-1, 1):
        x = side * (STAIR - 0.012)
        spots = [(-0.27, CUT), (-0.27, 0.19), (-0.56, CUT)]
        f = bm.faces.new([bm.verts.new((x, y, z)) for y, z in (spots if side < 0 else spots[::-1])])
        f.material_index = mat
        for l in f.loops:
            l[uv].uv = paint(l.vert.co.y, l.vert.co.z)
    bm.normal_update()
    bm.to_mesh(n.data)
    bm.free()
    parts.append(n)

for o in great:
    bpy.data.objects.remove(o)
bpy.ops.object.select_all(action='DESELECT')
for o in parts:
    o.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_materials='PLACEHOLDER', export_yup=True)
