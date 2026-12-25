"""The Plésiosaure made symmetric: Rodin gave it its left wing raised and curled forward, its right one level. The
left wing is dropped and the right one mirrored in its place (same texture), so both wings rest alike and beat alike on
the flyer rig (render/godrig.ts RIGS.plesiosaure). Only the wings: everything out past the shoulders was swapped at
first, which tore the platform, the crossbow, the flank and a leg, none of them the same on both sides (backlog 612).
Usage: Blender -b --factory-startup -P tools/meshy/plesiosym.py -- in.glb out.glb
"""
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

src, dst = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = next(o for o in bpy.context.scene.objects if o.type == "MESH")
M = body.matrix_world
RIGHT = 0.13  # x of the right wing's root (world); its mirror starts a little inside the flank
CUT, JOIN = -0.18, -0.23  # the left wing is sliced at CUT, and the stump drawn out onto the mirrored one at JOIN

bm = bmesh.new()
bm.from_mesh(body.data)
at = {v: tuple(round(c, 4) for c in M @ v.co) for v in bm.verts}
faces_at = {}
for f in bm.faces:
    for v in f.verts:
        faces_at.setdefault(at[v], []).append(f)


def wing(side, root):
    """The faces reached from the wing's tip without coming nearer the body than its root."""
    def out(f):
        c = M @ f.calc_center_median()
        breast = c.x > -0.2 and c.z < 0.208 and -0.08 < c.y < 0.03  # the left one, wider than the right, stays
        return c.x * side > root and not (side < 0 and breast)

    todo = [max(bm.faces, key=lambda f: (M @ f.calc_center_median()).x * side)]
    got = set(todo)
    while todo:
        for v in todo.pop().verts:
            for g in faces_at[at[v]]:
                if g not in got and out(g):
                    got.add(g)
                    todo.append(g)
    return list(got)


left, right = wing(-1, -CUT - 0.02), wing(1, RIGHT)
section = []  # the right wing's outline where the mirrored one is joined, as (y, z) segments
for f in right:
    p = [M @ v.co for v in f.verts]
    q = [a.lerp(b, (-JOIN - a.x) / (b.x - a.x)) for a, b in zip(p, p[1:] + p[:1]) if (a.x + JOIN) * (b.x + JOIN) < 0]
    if len(q) == 2:
        section.append(q)
dup = bmesh.ops.duplicate(bm, geom=right)
faces = [g for g in dup["geom"] if isinstance(g, bmesh.types.BMFace)]
verts = [g for g in dup["geom"] if isinstance(g, bmesh.types.BMVert)]
# The mirror through the body's middle plane (world x = 0), in the mesh's own frame.
mirror = M.inverted() @ Matrix.Scale(-1, 4, (1, 0, 0)) @ M
bmesh.ops.transform(bm, matrix=mirror, verts=verts)
bmesh.ops.reverse_faces(bm, faces=faces)  # a mirror turns faces inside out
Mi = M.inverted()
geom = list({g for f in left for g in (f, *f.edges, *f.verts)})
res = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=Mi @ Vector((CUT, 0, 0)), plane_no=(M.to_3x3().transposed() @ Vector((-1, 0, 0))).normalized(), clear_outer=True)
rim = [e for e in res["geom_cut"] if isinstance(e, bmesh.types.BMEdge) and len(e.link_faces) == 1]
mid = lambda ps: sum(ps, Vector()) / len(ps)
here, there = mid([M @ v.co for e in rim for v in e.verts]), mid([q for s in section for q in s])


def join(p):
    """Where a point of the stump's rim meets the mirrored wing: the nearest of its outline, once the two are centred."""
    g = Vector((-JOIN, p.y - here.y + there.y, p.z - here.z + there.z))
    near = []
    for a, b in section:
        k = max(0, min(1, (g - a).dot(b - a) / max((b - a).length_squared, 1e-12)))
        near.append(a.lerp(b, k))
    q = min(near, key=lambda n: (n - g).length)
    return Mi @ Vector((JOIN, q.y, q.z))


uvl = bm.loops.layers.uv.active
img = next(n.image for n in body.active_material.node_tree.nodes if n.type == "TEX_IMAGE")
W, H = img.size
px = np.array(img.pixels[:]).reshape(H, W, 4)[..., :3]


# The drawn-out faces are painted flat, seen from the side, from a square of the arm's own hide: the rim's paint would
# streak them with the blanket's blue. The square: the evenest one near the arm's usual colour, centred on one of its faces.
SIDE = 44 * W // 512
uvs = [sum((l[uvl].uv for l in f.loops), Vector((0, 0))) / len(f.loops) for f in right if (M @ f.calc_center_median()).x < 0.45]
usual = np.median([px[int(u.y * H), int(u.x * W)] for u in uvs], axis=0)


def odd(u):
    x, y = int(u.x * W) - SIDE // 2, int(u.y * H) - SIDE // 2
    if x < 0 or y < 0 or x + SIDE > W or y + SIDE > H:
        return 9
    s = px[y:y + SIDE, x:x + SIDE].reshape(-1, 3)
    return np.percentile(np.abs(s - usual).max(1), 98) + np.abs(s.mean(0) - usual).max()


hide = min(uvs, key=odd)
print("HIDE", [round(c, 4) for c in hide], round(odd(hide), 3), usual.round(2))
ys, zs = zip(*[((M @ v.co).y, (M @ v.co).z) for e in rim for v in e.verts])
span = max(max(ys) - min(ys), max(zs) - min(zs)) * 1.3


def paint(co):
    p = M @ co
    return hide + Vector(((p.y - here.y) / span * SIDE / W, (p.z - here.z) / span * SIDE / H))


for e in rim:
    lp = e.link_loops[0]
    a, b = lp.vert, lp.link_loop_next.vert  # the new face walks the edge the other way
    f = bm.faces.new([bm.verts.new(b.co), bm.verts.new(a.co), bm.verts.new(join(M @ a.co)), bm.verts.new(join(M @ b.co))])
    f.material_index, f.smooth = e.link_faces[0].material_index, True
    for l in f.loops:
        l[uvl].uv = paint(l.vert.co)
print("STUMP", len(rim), "edges drawn out")
bm.to_mesh(body.data)
bm.free()
print("SYM dropped", len(left), "left faces, mirrored", len(faces), "right ones")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB")
