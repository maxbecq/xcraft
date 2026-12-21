"""The air Élémentaire as a spirit of wind ribbons (point 419, piste E, the user 22/12: « Tente cette version en jeu »),
after its 2D board xcraft-revues/dieux/elementaire-air-419/2d/piste-e-rubans.png: a pointed faceted mask, a body of
white and mint ribbons braided round an empty core down to a frayed tail, two long arms of braided ribbons hanging
from its shoulders, streamers flowing up and back off its head and shoulders, a few dry leaves caught in them.
Its team band a sash round its waist, in the Dieux's band blue (bandring.py FLAT 0.5), coloured per team in game.

Same frame and size as elemair-meshy.glb (1.1 high, its shoulders at ±0.28, 0.8 up for godrig RIGS.elemair), facing -Y
(+Z in glTF). Loaded in game on ?alt=rubans (models.ts ALT_MODEL).

    blender -b -P tools/blender/dieux/elemair_rubans.py -- public/models/elemair-rubans.glb
"""
import math
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

OUT = sys.argv[-1]
random.seed(419)
bpy.ops.wm.read_factory_settings(use_empty=True)

# The texture's rows: white ribbon, mint ribbon, team band, dry leaf, eye; u along a ribbon, v across it.
# u is also how free a point is to flutter in the wind in game (models.ts ribbonFlutter): 0 where a ribbon is held
# (its root, the mask, the sash, the leaves), 1 at its loose end.
ROWS = {'white': 0, 'mint': 1, 'band': 2, 'leaf': 3, 'eye': 4}
NR = len(ROWS)
W, H = 256, 256


def paint():
    px = [0.0] * (W * H * 4)
    for y in range(H):
        row, v = divmod(y * NR, H)
        v = v / H  # 0..1 across the ribbon
        edge = 1 - abs(v * 2 - 1)  # 0 at its edges, 1 down its middle
        for x in range(W):
            u = x / (W - 1)
            if row == 0:  # paper white, a faint cool grey at its edges
                c = [0.78 + 0.12 * edge] * 3
                c[2] += 0.02
            elif row == 1:  # pale mint down its middle, white at its edges and fading out to its ends
                k = min(1, edge * 1.6) * (0.55 + 0.45 * math.sin(u * math.pi))
                c = [0.82 + (0.52 - 0.82) * k, 0.86 + (0.83 - 0.86) * k, 0.84 + (0.62 - 0.84) * k]
            elif row == 2:  # the team band, plain
                c = [0.11, 0.2, 0.75]
            elif row == 4:  # its eyes, dark slits in the white mask
                c = [0.03, 0.12, 0.14]
            else:  # a dry leaf, tan, its rib darker
                c = [0.6, 0.45, 0.24] if edge < 0.85 else [0.42, 0.3, 0.15]
            i = (y * W + x) * 4
            px[i:i + 4] = [*c, 1.0]
    img = bpy.data.images.new('elemair_rubans', W, H)
    img.pixels = px
    img.pack()
    return img


def uv_of(kind, u, v):
    r = ROWS[kind]
    return (u, (r + 0.08 + 0.84 * v) / NR)


verts, faces, uvs = [], [], []


def strip(points, widths, normals, kind, u_span=(0.02, 0.98)):
    """A ribbon down a polyline, `widths` and `normals` (its face's normal) per point."""
    n = len(points)
    base = len(verts)
    for i, (p, w, nrm) in enumerate(zip(points, widths, normals)):
        t = (points[min(i + 1, n - 1)] - points[max(i - 1, 0)]).normalized()
        side = nrm.cross(t)
        if side.length < 1e-6:
            side = Vector((1, 0, 0)).cross(t)
        side.normalize()
        verts.extend([p - side * w / 2, p + side * w / 2])
    for i in range(n - 1):
        a = base + 2 * i
        faces.append((a, a + 1, a + 3, a + 2))
        u0 = u_span[0] + (u_span[1] - u_span[0]) * i / (n - 1)
        u1 = u_span[0] + (u_span[1] - u_span[0]) * (i + 1) / (n - 1)
        uvs.append([uv_of(kind, u0, 0), uv_of(kind, u0, 1), uv_of(kind, u1, 1), uv_of(kind, u1, 0)])


def spline(ctrl, n):
    """Catmull-Rom through `ctrl`, `n` points."""
    ctrl = [Vector(c) for c in ctrl]
    pts = [ctrl[0] * 2 - ctrl[1], *ctrl, ctrl[-1] * 2 - ctrl[-2]]
    out = []
    for k in range(n):
        f = k / (n - 1) * (len(ctrl) - 1)
        i = min(int(f), len(ctrl) - 2)
        t = f - i
        p0, p1, p2, p3 = pts[i:i + 4]
        out.append(0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    return out


def streamer(ctrl, w0, w1, kind, twist=1.2, n=28, wave=0.05):
    """A ribbon flowing in the wind along `ctrl`, tapering from w0 to w1, turning `twist` radians along its length."""
    pts = spline(ctrl, n)
    ph = random.uniform(0, 6.3)
    up = Vector((0, 0, 1))
    out, nrms = [], []
    for i, p in enumerate(pts):
        s = i / (n - 1)
        t = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
        side = t.cross(up) if abs(t.dot(up)) < 0.95 else t.cross(Vector((0, 1, 0)))
        side.normalize()
        nrm = side.cross(t).normalized()
        nrm = Matrix.Rotation(twist * s + 0.4 * math.sin(s * 5 + ph), 3, t) @ nrm
        # waves running down it, across its face and side to side, growing to its loose end: hair, not straight spikes
        out.append(p + (nrm * math.sin(s * 14 + ph) + side * 0.6 * math.cos(s * 11 + ph)) * wave * (0.25 + s))
        nrms.append(nrm)
    strip(out, [w0 + (w1 - w0) * (i / (n - 1)) ** 0.8 for i in range(n)], nrms, kind)


def helix(axis, radius, turns, phase, width, kind, n=40, spin=1, fray=0.0, u_span=(0.02, 0.98)):
    """A ribbon wound round a path (`axis`: points top to bottom), lying on the tube round it."""
    path = spline(axis, n)
    pts, nrms, ws = [], [], []
    for i, c in enumerate(path):
        s = i / (n - 1)
        t = (path[min(i + 1, n - 1)] - path[max(i - 1, 0)]).normalized()
        ref = Vector((0, -1, 0)) if abs(t.y) < 0.9 else Vector((1, 0, 0))
        a = ref - t * ref.dot(t)
        a.normalize()
        b = t.cross(a)
        ang = phase + spin * turns * 2 * math.pi * s
        radial = a * math.cos(ang) + b * math.sin(ang)
        r = radius(s) * (1 + fray * max(0, s - 0.72) / 0.28 * 1.8)
        pts.append(c + radial * r)
        nrms.append(radial)
        ws.append(width(s))
    strip(pts, ws, nrms, kind, u_span)


# The head: a pointed mask, faceted, its beak down and forward.
head = [(0, 0.05, 1.03), (0, -0.13, 0.79), (-0.085, -0.05, 0.92), (0.085, -0.05, 0.92), (0, 0.09, 0.9),
        (0, -0.1, 0.96), (-0.055, -0.03, 0.83), (0.055, -0.03, 0.83), (-0.06, 0.05, 0.98), (0.06, 0.05, 0.98),
        (-0.07, 0.04, 0.86), (0.07, 0.04, 0.86)]
HC = Vector((0, -0.02, 0.9))
bm = bmesh.new()
for h in head:
    bm.verts.new(HC + (Vector(h) - HC) * 1.3)  # larger, so its face reads at the game camera (the user 21/12)
bmesh.ops.convex_hull(bm, input=bm.verts)
bm.verts.index_update()
base = len(verts)
verts.extend(v.co.copy() for v in bm.verts)
for f in bm.faces:
    faces.append(tuple(base + v.index for v in f.verts))
    # mostly white, the faces under the brow a little shaded by the texture's edge
    uvs.append([uv_of('white', 0, 0.5 + 0.35 * (v.co.z - 0.9) / 0.13) for v in f.verts])
# Its eyes (the user 21/12: « on ne voit pas d'yeux »): two slanted dark slits laid on the mask's front, under its brow.
tree = BVHTree.FromBMesh(bm)
for sx in (-1, 1):
    base = len(verts)
    for x, z in [(0.016, 0.902), (0.052, 0.888), (0.1, 0.93), (0.05, 0.93)]:
        hit = tree.ray_cast(Vector((sx * x, -0.6, z)), Vector((0, 1, 0)))[0]
        verts.append(hit + Vector((0, -0.004, 0)))
    faces.append((base, base + 1, base + 2, base + 3) if sx > 0 else (base + 3, base + 2, base + 1, base))
    uvs.append([uv_of('eye', 0, 0.5)] * 4)
bm.free()

# The body: eight ribbons braided round an empty core, wide at the chest, down to a frayed tail.
TOP, BOT = 0.86, 0.1
body_axis = [(0, 0.0, TOP), (0, 0.01, 0.6), (0.0, 0.02, 0.35), (0.02, 0.03, BOT)]
for k in range(8):
    spin = 1 if k % 2 == 0 else -1
    kind = 'mint' if k in (1, 6) else 'white'
    helix(body_axis, lambda s: 0.035 + 0.14 * (1 - s) ** 0.8, 1.1, k * math.pi / 4, lambda s: 0.15 * (1 - s) + 0.03 * s,
          kind, spin=spin, fray=0.6)
# its tail: two wisps curling off below
streamer([(0.02, 0.03, 0.14), (0.06, 0.06, 0.06), (0.12, 0.1, 0.02), (0.18, 0.08, 0.04)], 0.025, 0.006, 'white', twist=2)
streamer([(0.0, 0.02, 0.14), (-0.05, 0.0, 0.05), (-0.1, 0.04, 0.0), (-0.16, 0.08, 0.02)], 0.022, 0.005, 'mint', twist=-2)
# the team sash round its waist
helix([(0, 0.0, 0.66), (0, 0.01, 0.62)], lambda s: 0.165, 1.0, 0, lambda s: 0.045, 'band', n=24, u_span=(0, 0))

# The shoulders: ribbons wrapped over them, chest to back.
for sx in (-1, 1):
    for k, (dz, kind) in enumerate([(0.0, 'white'), (-0.04, 'mint'), (0.035, 'white')]):
        c = Vector((sx * 0.17, 0.0, 0.78 + dz))
        pts, nrms = [], []
        for i in range(16):
            a = math.pi * (i / 15) - math.pi / 2  # front to back over the top
            o = Vector((sx * 0.13 * math.cos(a), 0.14 * math.sin(a), 0.11 * math.cos(a)))
            o = Matrix.Rotation(sx * (0.25 * k - 0.2), 3, 'Y') @ o
            pts.append(c + o)
            nrms.append(o.normalized())
        strip(pts, [0.09] * 16, nrms, kind, (0.0, 0.25))

# The arms: three ribbons braided down each from the shoulder, hanging nearly to the ground, their ends fraying.
for sx in (-1, 1):
    arm = [(sx * 0.24, 0.0, 0.84), (sx * 0.36, -0.02, 0.74), (sx * 0.42, -0.03, 0.54), (sx * 0.43, -0.02, 0.33),
           (sx * 0.41, 0.0, 0.14)]
    for k in range(3):
        helix(arm, lambda s: 0.04 + 0.012 * s, 1.5, k * 2 * math.pi / 3, lambda s: 0.075 * (1 - s) + 0.022 * s,
              'mint' if k == 1 else 'white', spin=sx, fray=0.9)
    # a loose end off the fist, blown back
    streamer([(sx * 0.41, 0.0, 0.16), (sx * 0.44, 0.06, 0.06), (sx * 0.5, 0.14, 0.03), (sx * 0.56, 0.2, 0.07)], 0.03, 0.006, 'white', twist=sx * 1.5)

# The streamers off its head and shoulders, flowing up and back, wide to its sides.
for ctrl, w, kind in [
    ([(-0.04, 0.04, 1.03), (-0.16, 0.12, 1.09), (-0.34, 0.24, 1.08), (-0.5, 0.36, 1.0), (-0.6, 0.46, 0.9)], 0.07, 'mint'),
    ([(0.04, 0.04, 1.03), (0.14, 0.14, 1.1), (0.28, 0.28, 1.1), (0.42, 0.42, 1.03), (0.5, 0.54, 0.93)], 0.065, 'white'),
    ([(0.0, 0.08, 1.02), (0.0, 0.24, 1.06), (-0.06, 0.42, 1.04), (-0.1, 0.6, 0.97), (-0.08, 0.76, 0.88)], 0.08, 'white'),
    ([(-0.14, 0.02, 0.92), (-0.3, 0.14, 0.96), (-0.46, 0.26, 0.9), (-0.58, 0.36, 0.8), (-0.62, 0.46, 0.68)], 0.06, 'white'),
    ([(0.14, 0.02, 0.92), (0.3, 0.12, 0.97), (0.46, 0.24, 0.94), (0.58, 0.34, 0.85), (0.64, 0.44, 0.74)], 0.06, 'mint'),
    ([(0.06, 0.08, 1.0), (0.18, 0.28, 1.03), (0.24, 0.48, 0.97), (0.22, 0.66, 0.86)], 0.055, 'mint'),
    ([(-0.06, 0.08, 1.0), (-0.22, 0.26, 1.04), (-0.34, 0.44, 1.0), (-0.38, 0.62, 0.9)], 0.05, 'white'),
    ([(0.0, 0.1, 0.9), (0.04, 0.3, 0.88), (0.0, 0.52, 0.8), (-0.06, 0.7, 0.7)], 0.05, 'white'),
]:
    streamer(ctrl, w * 1.35, 0.035, kind, twist=random.uniform(-2.2, 2.2))

# A few dry leaves caught in the wind round it.
for p, a in [((-0.34, 0.12, 1.12), 0.4), ((0.38, 0.0, 0.88), -0.7), ((-0.47, -0.05, 0.6), 1.2), ((0.3, 0.1, 0.32), 2.0),
             ((0.1, 0.45, 1.12), -1.1)]:
    rot = Matrix.Rotation(a, 3, 'Z') @ Matrix.Rotation(0.6, 3, 'X')
    leaf = [Vector((0, -0.05, 0)), Vector((0.025, 0, 0)), Vector((0, 0.05, 0)), Vector((-0.025, 0, 0))]
    base = len(verts)
    verts.extend(Vector(p) + rot @ l for l in leaf)
    faces.append((base, base + 1, base + 2, base + 3))
    uvs.append([uv_of('leaf', 0, 0.5), uv_of('leaf', 0, 0.0), uv_of('leaf', 0, 0.5), uv_of('leaf', 0, 1.0)])

me = bpy.data.meshes.new('elemair')
me.from_pydata([tuple(v) for v in verts], [], faces)
uvl = me.uv_layers.new(name='UVMap')
li = 0
for f, fu in zip(me.polygons, uvs):
    for k in range(f.loop_total):
        uvl.data[f.loop_start + k].uv = fu[k]
    li += f.loop_total
me.validate()
for f in me.polygons:
    f.use_smooth = False
ob = bpy.data.objects.new('elemair', me)
bpy.context.scene.collection.objects.link(ob)

mat = bpy.data.materials.new('meshy')
mat.use_nodes = True
mat.use_backface_culling = False
bsdf = mat.node_tree.nodes['Principled BSDF']
tex = mat.node_tree.nodes.new('ShaderNodeTexImage')
tex.image = paint()
tex.interpolation = 'Linear'
mat.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
bsdf.inputs['Roughness'].default_value = 0.85
me.materials.append(mat)

lo = min(v.co.z for v in me.vertices)
for v in me.vertices:
    v.co.z -= lo - 0.001
print('ribbons', len(me.polygons), 'faces, height', round(max(v.co.z for v in me.vertices), 3))
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=False, export_apply=True, export_yup=True)
