"""Arms cut off the body as pieces of their own (the user, 03/12, the earth Élémentaire: "ses bras semblent liés au corps
et pas détachables"). Meshy modelled its arms fused to its flanks from the armpit down, so no skin weight could part them:
the faces within a capsule shoulder to fist (and beyond the chest's half-width) become a mesh `brasa` (+x) or `brasb`
(-x); the openings left on the body and on each arm are closed, their new faces painted with the colour of the texel
at the opening's middle. The game then carries each arm whole on its bone (godrig props).
Usage: Blender -b --factory-startup -P tools/meshy/armsplit.py -- in.glb out.glb SX SY HX HY R INNER [SPREAD [SZ HZ]]
(glTF frame: shoulder (±SX, SY, SZ), fist (±HX, HY, HZ), capsule radius R, faces with |x| < INNER kept on the body;
SPREAD > 0 moves the arms out by that much, to look at the cut; SZ HZ 0 by default, a fist held forward over the knee,
the Immortel's, 04/12; ONLY=brasa or ONLY=brasb in the environment cuts that arm alone, the Walkyrie's spear arm,
04/12; CAPQ=q the share of the piece's colours below its caps' colour, 0.7 by default: lower, a darker cap, the
Immortel's flank showing under the raised arm, 04/12; LOOSE=n: the arm's loose islands under n faces go back to the
body, welded where they were cut, the Minotaure's thigh caught by the capsule round its fist, 04/12; CAPMID=1: the
caps' texel picked among the neighbouring faces' middles, not their corners, which can sit on the grey margin of a
UV island, a grey patch on the Minotaure's shoulder, 04/12.)
"""
import os
import sys

import bmesh
import bpy
from mathutils import Vector
from mathutils.geometry import intersect_point_line

a = sys.argv[sys.argv.index("--") + 1:]
src, dst = a[0], a[1]
SX, SY, HX, HY, R, INNER = map(float, a[2:8])
SPREAD = float(a[8]) if len(a) > 8 else 0.0
SZ, HZ = (float(a[9]), float(a[10])) if len(a) > 10 else (0.0, 0.0)
CAPMID = os.environ.get("CAPMID") == "1"
CAPQ = float(os.environ.get("CAPQ", 0.7))
SIDES = [(m, n) for m, n in ((1, "brasa"), (-1, "brasb")) if os.environ.get("ONLY", n) == n]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
body = max((o for o in bpy.context.scene.objects if o.type == "MESH"), key=lambda o: len(o.data.vertices))
# Meshy's surface comes in patches split at its UV seams: welded first (UVs stay per corner), an island is a real piece.
bm = bmesh.new()
bm.from_mesh(body.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
bm.to_mesh(body.data)
bm.free()


def gl(p):  # Blender (z up) to glTF (y up, z forward)
    return Vector((p.x, p.z, -p.y))


def near(c, m):
    s, h = Vector((m * SX, SY, SZ)), Vector((m * HX, HY, HZ))
    q, t = intersect_point_line(c, s, h)
    q = s if t < 0 else h if t > 1 else q
    return (c - q).length < R and c.x * m > INNER


img = next(n.image for n in body.data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE")
PX = list(img.pixels[:])
IW, IH = img.size


def light(u):
    i = (min(IH - 1, max(0, int(u.y * IH))) * IW + min(IW - 1, max(0, int(u.x * IW)))) * 4
    return PX[i] + PX[i + 1] + PX[i + 2]


def rgb(u):
    i = (min(IH - 1, max(0, int(u.y * IH))) * IW + min(IW - 1, max(0, int(u.x * IW)))) * 4
    return PX[i], PX[i + 1], PX[i + 2]


def close(bm, uv):
    """Close every opening; the new faces take one UV, the rim texel nearest the piece's median colour (the first one found
    was often a dark fold: an olive patch on the Immortel's flank; the lightest, a white sheet showing as the arm
    swung; the rim's own median, its mossy hem's green, 04/12)."""
    edges = [e for e in bm.edges if e.is_boundary]
    before = set(bm.faces)
    bmesh.ops.holes_fill(bm, edges=edges, sides=0)
    new = [f for f in bm.faces if f not in before]
    # The piece's usual colour, a little above the median of its faces' corners (the median alone: the shade of its folds).
    cols = [rgb(l[uv].uv) for f in bm.faces if f not in new for l in f.loops]
    mid = [sorted(c[k] for c in cols)[int(len(cols) * CAPQ)] for k in range(3)] if cols else (0, 0, 0)
    for f in new:
        # the lightest corner UV of the neighbouring old faces
        rim = [l[uv].uv.copy() for v in f.verts for l in v.link_loops if l.face not in new]
        if CAPMID:
            rim = [sum((k[uv].uv for k in l.face.loops), Vector((0, 0))) / len(l.face.loops) for v in f.verts for l in v.link_loops if l.face not in new]
        u = min(rim, key=lambda r: sum((a - b) ** 2 for a, b in zip(rgb(r), mid))) if rim else None
        for l in f.loops:
            if u:
                l[uv].uv = u
    bmesh.ops.triangulate(bm, faces=new)
    return len(new)


for m, name in SIDES:
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.mode_set(mode="EDIT")
    bm = bmesh.from_edit_mesh(body.data)
    bpy.ops.mesh.select_all(action="DESELECT")
    n = 0
    for f in bm.faces:
        if near(gl(body.matrix_world @ f.calc_center_median()), m):
            f.select = True
            n += 1
    bmesh.update_edit_mesh(body.data)
    bpy.ops.mesh.separate(type="SELECTED")
    bpy.ops.object.mode_set(mode="OBJECT")
    arm = next(o for o in bpy.context.selected_objects if o is not body)
    arm.name = arm.data.name = name
    print("ARMSPLIT", name, n, "faces")
# Shreds the capsule left on the body by an arm (its inner side against the hip): small loose islands near either
# arm go with it.
def shreds(m):
    """Faces of the small islands on the body near arm m (by index, as the body is now)."""
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.faces.ensure_lookup_table()
    seen, out = set(), []
    for f0 in bm.faces:
        if f0.index in seen:
            continue
        part, stack = [], [f0]
        seen.add(f0.index)
        while stack:
            f = stack.pop()
            part.append(f)
            for e in f.edges:
                for g in e.link_faces:
                    if g.index not in seen:
                        seen.add(g.index)
                        stack.append(g)
        if len(part) >= 80:
            continue
        c = sum((gl(body.matrix_world @ f.calc_center_median()) for f in part), Vector()) / len(part)
        s0, h0 = Vector((m * SX, SY, SZ)), Vector((m * HX, HY, HZ))
        q, t = intersect_point_line(c, s0, h0)
        q = s0 if t < 0 else h0 if t > 1 else q
        if (c - q).length < R * 1.5 and c.x * m > 0:
            out += [f.index for f in part]
    bm.free()
    return set(out)


for m, name in SIDES:
    move = shreds(m)
    if not move:
        continue
    bpy.ops.object.select_all(action="DESELECT")
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    for p in body.data.polygons:
        p.select = p.index in move
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.separate(type="SELECTED")
    bpy.ops.object.mode_set(mode="OBJECT")
    shred = next(o for o in bpy.context.selected_objects if o is not body)
    arm = bpy.data.objects[name]
    bpy.ops.object.select_all(action="DESELECT")
    shred.select_set(True)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.join()
    print("SHREDS", name, len(move), "faces")
LOOSE = int(os.environ.get("LOOSE", 0))
for m, name in SIDES if LOOSE else []:
    arm = bpy.data.objects[name]
    bm = bmesh.new()
    bm.from_mesh(arm.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.faces.ensure_lookup_table()
    seen, back = set(), []
    for f0 in bm.faces:
        if f0.index in seen:
            continue
        part, stack = [], [f0]
        seen.add(f0.index)
        while stack:
            f = stack.pop()
            part.append(f.index)
            for e in f.edges:
                for g in e.link_faces:
                    if g.index not in seen:
                        seen.add(g.index)
                        stack.append(g)
        if len(part) < LOOSE:
            back += part
    bm.to_mesh(arm.data)
    bm.free()
    if not back:
        continue
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    for p in arm.data.polygons:
        p.select = p.index in back
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.separate(type="SELECTED")
    bpy.ops.object.mode_set(mode="OBJECT")
    piece = next(o for o in bpy.context.selected_objects if o is not arm)
    bpy.ops.object.select_all(action="DESELECT")
    piece.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.to_mesh(body.data)
    bm.free()
    print("LOOSE", name, len(back), "faces back to the body")
for o in [body] + [o for o in bpy.context.scene.objects if o.name in ("brasa", "brasb")]:
    bm = bmesh.new()
    bm.from_mesh(o.data)
    print("CLOSED", o.name, close(bm, bm.loops.layers.uv.active), "faces")
    bm.to_mesh(o.data)
    bm.free()
    if SPREAD and o is not body:
        o.location.x += SPREAD * (1 if o.name == "brasa" else -1)
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB")
