"""The game's version of a small Z kit (backlog 358, the control session 20/12: « standard SC2, petits accessoires,
quelques centaines de triangles chacun »): run by z_kit.py when ZKIT_LOW is set, after its helpers, it redefines them
low: few sides, no bevels, no rivets, no thin rings but the lit ones; materials flat (no bake: at its size on screen a
plain worn black reads as the arms' metal). done() then joins the still parts into one mesh per material, each node of
MOVING (turning about the model's origin) and of RIG (an arm about its own pivot: an empty node at it, the mesh its
child) apart, and writes <game dir>/<model>.glb, its front (Blender -Y) to glTF +Z. A kit script may test LOW to build
a part otherwise (the radar's grid: one curved strip with a see-through image).
Usage: ZKIT_LOW=1 blender -b --factory-startup -P tools/blender/z_kit_<kit>.py -- <texture dir> <out dir> game=<dir>
then node tools/blender/z_cut.mjs <dir>/<model>.glb public/models/<model>.glb (meshopt).
"""
LOW = True
_cyl, _ring, _ball = cyl, ring, ball
_THIN = 0.0035  # rods and rings thinner than this are left out: under a pixel at game size


def _sides(r):
    return 6 if r < 0.03 else 8


def box(size, m, material, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add()
    o = bpy.context.object
    o.scale = (size[0] / 2, size[1] / 2, size[2] / 2)
    return finish(place(o, m), material, 0)


def cyl(r, depth, m, material, verts=32, bevel=0.0, smooth=True, r2=None):
    return _cyl(r, depth, m, material, min(verts, _sides(max(r, r2 or 0))), 0, False, r2)


def rod(p, q, r, mat, verts=12, bevel=0.0, r2=None):
    if r < _THIN:
        return None
    p, q = Vector(p), Vector(q)
    d = q - p
    return cyl(r, d.length, frame((p + q) / 2, d), mat, min(verts, 6), 0, False, r2)


def ball(r, loc, mat, seg=24, scale=(1, 1, 1)):
    return _ball(r, loc, mat, 6, scale)


def ring(R, r, m, mat, seg=48, scale=(1, 1, 1)):
    """Only the lit rings (a cyan line reads at any size), as a flat band of 8 sides: 16 triangles."""
    if mat is not CYAN:
        return None
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=R + r, depth=2 * r, end_fill_type="NOTHING")
    o = bpy.context.object
    o.scale = scale
    return finish(place(o, m), mat, 0)


def rivet(p, n, r=0.013):
    return None


def rivet_ring(center, axis, radius, n, r=0.013, phase=0.0):
    return None


def done():
    import bmesh
    os.makedirs(GAME, exist_ok=True)
    looks = {}  # the model's materials, flat: worn black metal, darker metal, steel, lit cyan, see-through decals

    def look(m):
        if m is None:
            return None
        if m.name.startswith("decal_") or m.name.startswith("grille"):
            return m
        if m not in looks:
            if m is CYAN:
                looks[m] = flat("cyan_glow", (0.05, 0.9, 0.85), 0.8)
            elif m is DARK:
                looks[m] = flat("sombre", (0.03, 0.03, 0.032), 0, 0.5, 0.5)
            elif m is STEEL:
                looks[m] = flat("acier", (0.32, 0.31, 0.3), 0, 0.7, 0.4)
            else:
                looks[m] = flat("metal_noir", (0.05, 0.048, 0.045), 0, 0.45, 0.55)  # the arms' worn black, as lit in the game
        return looks[m]

    objs = [o for o in bpy.data.objects if o.type == "MESH"]
    for o in objs:
        for s in o.material_slots:
            s.material = look(s.material)
    rig = globals().get("RIG", [])
    moving = dict(globals().get("MOVING", {}))
    owner = {}
    for node, objs_ in moving.items():
        for o in objs_:
            owner[o] = node
    for node, _, _, objs_ in rig:
        for o in objs_:
            owner[o] = node
    nodes = {}
    for o in objs:
        nodes.setdefault(owner.get(o, "kit"), []).append(o)
    out, total = [], 0
    pivots = {node: Vector(pivot) for node, pivot, _, _ in rig}
    parents = {node: parent for node, _, parent, _ in rig}
    empties = {}
    for node in pivots:  # each jointed part an empty at its joint, under the part it hangs from (a chain of joints)
        empties[node] = e = bpy.data.objects.new(node, None)
        bpy.context.collection.objects.link(e)
    for node, e in empties.items():
        up = parents[node]
        e.location = pivots[node] - (pivots[up] if up else Vector())
        if up:
            e.parent = empties[up]
        out.append(e)
    for node, group in nodes.items():
        g = join(group, node)
        me = g.data  # one mesh, its duplicate vertices welded (cylinders' seams)
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bm.to_mesh(me)
        bm.free()
        total += tris(g)
        print("triangles", node, tris(g))
        if node in pivots:
            g.name = node + "_geo"
            me.transform(Matrix.Translation(-pivots[node]))
            g.parent = empties[node]
        out.append(g)
    print("triangles total", total)
    export(out, os.path.join(GAME, f"{MODEL}.glb"))
