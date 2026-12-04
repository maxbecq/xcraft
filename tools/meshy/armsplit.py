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
UV island, a grey patch on the Minotaure's shoulder, 04/12; FLAT=t: the mesh first bisected by a plane across the arm,
at t along shoulder to fist, and by the plane |x| = INNER, the arm starting at that plane: a clean cut and not the jagged
rim of the capsule's whole faces, the Minotaure's spikes below its raised arms, 04/12; CAPCOL=r,g,b: the body's caps
take the rim texel nearest that colour (texture values 0-1), not the piece's usual colour, a gold patch in the
Minotaure's chest as its arm swung, 04/12; RTOP=r: the capsule's radius r along its upper 40 % (the shoulder), its
deltoid's back left on the body as spikes under the raised arm, 04/12; EARS=n: n passes, before the openings are
closed, taking off every face with two edges or more on an opening, the spikes of a ragged rim, the knee's bits left
round the Immortel's fists, 04/12; CUT=x,y,z,r[;...]: the body's faces within those spheres (glTF frame) taken off
before the openings are closed, a flap of the back left hanging under the Minotaure's raised axe arm, 04/12; ARMCUT:
the same for the arms' faces, the top of the Minotaure's axe arm sticking out behind as it rose, 04/12.)
AWAY=k in the environment: a face within k R of the arm's axis whose normal points away from it goes with the arm too,
however near the body's middle (the arm's inner side, which the INNER test left on the flank: a sheet hanging under the
raised arm, and a band that could not go all round it, the user, 04/12, the base and water Élémentaires). DROP=n: loose
islands of fewer than n faces left on an arm are deleted (the chips beside the earth's arm, 04/12).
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
FLAT = float(os.environ["FLAT"]) if os.environ.get("FLAT") else None
RTOP = float(os.environ.get("RTOP", 0)) or None
CAPCOL = [float(c) for c in os.environ["CAPCOL"].split(",")] if os.environ.get("CAPCOL") else None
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


AWAY = float(os.environ.get("AWAY", 0))


def near(c, m, n=None):
    s, h = Vector((m * SX, SY, SZ)), Vector((m * HX, HY, HZ))
    q, t = intersect_point_line(c, s, h)
    if FLAT is not None and t < FLAT:
        return False
    r = RTOP if RTOP and t < 0.4 else R
    q = s if t < 0 else h if t > 1 else q
    if (c - q).length < r and c.x * m > INNER:
        return True
    # The arm's inner side: near its axis, facing away from it (the flank under it faces the arm).
    d = c - q
    return bool(AWAY and n is not None and c.x * m > 0 and d.length < r * AWAY and n.dot(d) > 0.3 * d.length)


def bisect(bm, m):
    """FLAT: cut the faces round arm m by the shoulder plane and the plane |x| = INNER (glTF frame)."""
    inv = body.matrix_world.inverted()
    bl = lambda v: inv @ Vector((v.x, -v.z, v.y))
    bd = lambda v: (inv.to_3x3() @ Vector((v.x, -v.z, v.y))).normalized()
    s, h = Vector((m * SX, SY, SZ)), Vector((m * HX, HY, HZ))
    for co, no in ((s + (h - s) * FLAT, h - s), (Vector((m * INNER, 0, 0)), Vector((1, 0, 0)))):
        fs = []
        for f in bm.faces:
            c = gl(body.matrix_world @ f.calc_center_median())
            q, t = intersect_point_line(c, s, h)
            q = s if t < 0 else h if t > 1 else q
            if (c - q).length < max(R, RTOP or 0) * 1.6:
                fs.append(f)
        geom = list({v for f in fs for v in f.verts}) + list({e for f in fs for e in f.edges}) + fs
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=bl(co), plane_no=bd(no))


img = next(n.image for n in body.data.materials[0].node_tree.nodes if n.type == "TEX_IMAGE")
PX = list(img.pixels[:])
IW, IH = img.size


def light(u):
    i = (min(IH - 1, max(0, int(u.y * IH))) * IW + min(IW - 1, max(0, int(u.x * IW)))) * 4
    return PX[i] + PX[i + 1] + PX[i + 2]


def rgb(u):
    i = (min(IH - 1, max(0, int(u.y * IH))) * IW + min(IW - 1, max(0, int(u.x * IW)))) * 4
    return PX[i], PX[i + 1], PX[i + 2]


def close(bm, uv, body_caps=False):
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
    if CAPCOL and body_caps:
        mid = CAPCOL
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
    if FLAT is not None:
        bisect(bm, m)
    n = 0
    for f in bm.faces:
        if near(gl(body.matrix_world @ f.calc_center_median()), m, gl(body.matrix_world.to_3x3() @ f.normal).normalized()):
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
DROP = int(os.environ.get("DROP", 0))
for o in [body] + [o for o in bpy.context.scene.objects if o.name in ("brasa", "brasb")]:
    bm = bmesh.new()
    bm.from_mesh(o.data)
    # An arm cut off by an earlier run comes back split at its UV seams: welded, or its seams read as openings.
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    cut = os.environ.get("CUT" if o is body else "ARMCUT")
    if cut:
        for c in cut.split(";"):
            x, y, z, r = map(float, c.split(","))
            gone = [f for f in bm.faces if (gl(o.matrix_world @ f.calc_center_median()) - Vector((x, y, z))).length < r]
            bmesh.ops.delete(bm, geom=gone, context="FACES")
            print("CUT", len(gone), "faces")
    if DROP and o is not body:
        seen, gone = set(), []
        for f0 in bm.faces:
            if f0 in seen:
                continue
            part, stack = [], [f0]
            seen.add(f0)
            while stack:
                f = stack.pop()
                part.append(f)
                for e in f.edges:
                    for g in e.link_faces:
                        if g not in seen:
                            seen.add(g)
                            stack.append(g)
            if len(part) < DROP:
                gone += part
        bmesh.ops.delete(bm, geom=gone, context="FACES")
        print("DROPPED", o.name, len(gone), "faces")
    for _ in range(int(os.environ.get("EARS", 0))):
        ears = [f for f in bm.faces if sum(e.is_boundary for e in f.edges) >= 2]
        if not ears:
            break
        bmesh.ops.delete(bm, geom=ears, context="FACES")
        print("EARS", o.name, len(ears), "faces")
    print("CLOSED", o.name, close(bm, bm.loops.layers.uv.active, o is body), "faces")
    bm.to_mesh(o.data)
    bm.free()
    if SPREAD and o is not body:
        o.location.x += SPREAD * (1 if o.name == "brasa" else -1)
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB")
