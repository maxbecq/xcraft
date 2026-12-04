"""Extracteur d'énergie, piste B « Serres de marbre »: two chamfered marble talons gripping an ether geode.
Front faces -Y, 3 x 3 tiles. Render: blender -b --factory-startup -P serres.py -- render <out.png>"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bmesh
import bpy
from mathutils import Matrix, Vector

import kit
from kit import box, cyl, ico, sheet, torus

# centreline of the right talon in the XZ plane (cubic Bézier): out of the plinth, belly outward, tip back over the centre
SPINE = [Vector(c) for c in ((0.58, 0, 0.2), (1.2, 0, 1.0), (0.8, 0, 2.2), (0.3, 0, 3.05))]


def _spine(t):
    a, b, c, d = SPINE
    s = 1 - t
    pos = a * s ** 3 + b * 3 * s * s * t + c * 3 * s * t * t + d * t ** 3
    tan = ((b - a) * s * s + (c - b) * 2 * s * t + (d - c) * t * t).normalized()
    return pos, tan


def _size(t):
    """Half-width (across the curve) and half-depth (along Y) of the blade: fullest at the belly, slimmer to the tip."""
    k = 1 - 0.34 * t * t
    return (0.24 + 0.14 * math.sin(math.pi * t)) * k, 0.26 * k


def sweep(m, side, t0, t1, grow=0.0, n=20, chamfer=0.3):
    """A chamfered rectangle swept along the spine from t0 to t1; side -1 mirrors it to the left talon."""
    bm = bmesh.new()
    rings = []
    for i in range(n + 1):
        t = t0 + (t1 - t0) * i / n
        pos, tan = _spine(t)
        out = Vector((tan.z, 0, -tan.x))
        a, b = _size(t)
        a, b = a + grow, b + grow
        c = min(a, b) * chamfer
        prof = [(a, b - c), (a - c, b), (c - a, b), (-a, b - c), (-a, c - b), (c - a, -b), (a - c, -b), (a, c - b)]
        ring = []
        for u, v in prof:
            q = pos + out * u + Vector((0, v, 0))
            ring.append(bm.verts.new((q.x * side, q.y, q.z)))
        rings.append(ring)
    for r0, r1 in zip(rings, rings[1:]):
        for k in range(8):
            bm.faces.new((r0[k], r0[(k + 1) % 8], r1[(k + 1) % 8], r1[k]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("talon")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("talon", me)
    bpy.context.scene.collection.objects.link(o)
    return kit._fin(o, m)


def serres(p):
    # round night-blue plinth, two steps, thin gold lines
    cyl(p["navy"], 1.4, 0.16, (0, 0, 0.08), v=40)
    cyl(p["navy"], 1.22, 0.1, (0, 0, 0.21), v=40)
    torus(p["gold"], 1.37, 0.022, (0, 0, 0.16))
    torus(p["gold"], 1.2, 0.02, (0, 0, 0.26))
    torus(p["gold"], 0.98, 0.014, (0, 0, 0.262))
    # broken dark socket the geode bursts out of
    cyl(p["granite"], 0.6, 0.1, (0, 0, 0.3), v=9, r2=0.5, smooth=False)

    for side in (-1, 1):
        sweep(p["statue2"], side, 0.0, 1.0)
        for t in (0.27, 0.82):
            sweep(p["gold"], side, t - 0.045, t + 0.045, grow=0.028, n=4)
            for dt in (-0.05, 0.05):
                sweep(p["gold"], side, t + dt - 0.012, t + dt + 0.012, grow=0.046, n=2)
        # small white crystal point on the cut tip
        pos, tan = _spine(1.0)
        tip = cyl(p["ether_soft"], 0.12, 0.4, (0, 0, 0), v=6, r2=0.0, smooth=False)
        tan = Vector((tan.x * 0.4, 0, tan.z)).normalized()  # the points stand up rather than cross
        tip.location = Vector(((pos.x + tan.x * 0.17) * side, 0, pos.z + tan.z * 0.17))
        tip.rotation_euler = Vector((tan.x * side, 0, tan.z)).to_track_quat("Z", "Y").to_euler()
        # starship-hull clamp from the lower band to the geode
        box(p["iron"], (0.34, 0.3, 0.26), (side * 0.5, 0, 1.0), bevel=0.25)
        box(p["iron"], (0.14, 0.44, 0.36), (side * 0.42, 0, 1.0), bevel=0.25)
        box(p["iron"], (0.1, 0.1, 0.1), (side * 0.54, -0.16, 1.0), bevel=0.4)

    # the raw geode: a faceted spindle crowded by leaning shards (separate pieces, so the ink pass draws the facets)
    cyl(p["ether_soft"], 0.3, 0.7, (0, 0, 0.65), v=6, r2=0.47, smooth=False)
    cyl(p["ether_soft"], 0.47, 0.45, (0, 0, 1.22), v=6, r2=0.4, smooth=False)
    cyl(p["ether_soft"], 0.4, 0.75, (0, 0, 1.82), v=6, r2=0.0, smooth=False)
    for x, y, r, h, z, lx, ly in ((-0.24, -0.3, 0.2, 1.0, 0.75, 0.3, -0.22), (0.27, -0.27, 0.17, 0.8, 0.65, 0.34, 0.28),
                                  (0.03, -0.4, 0.14, 0.55, 0.5, 0.5, 0.0), (0.18, 0.34, 0.2, 1.1, 0.8, -0.3, 0.2), (-0.26, 0.3, 0.16, 0.8, 0.65, -0.34, -0.26)):
        cyl(p["ether_soft"], r, h, (x, y, z), rot=(lx, ly, 0), v=5, r2=0.0, smooth=False)

    # team banner laid taut from the socket over the front steps, pointed, with a gold rune
    def cloth(u, t):
        t *= 1 - 0.22 * abs(2 * u - 1)
        return ((u - 0.5) * 0.46, -0.66 - 0.8 * t, 0.84 - 0.68 * t)
    sheet(p["team"], 1, 1, cloth, cuts=8)
    box(p["gold"], (0.56, 0.07, 0.07), (0, -0.66, 0.85), bevel=0.4)
    box(p["iron"], (0.34, 0.3, 0.6), (0, -0.5, 0.56), bevel=0.2)

    def rune(t, dx, size, roll=0.0):
        _, y, z = cloth(0.5, t)
        # roll in the cloth's plane first, then lay it on the slope
        rot = (Matrix.Rotation(-math.atan2(0.8, 0.68), 3, "X") @ Matrix.Rotation(roll, 3, "Y")).to_euler()
        box(p["gold"], size, (dx, y - 0.026, z + 0.03), tuple(rot), bevel=0.3)
    rune(0.42, 0, (0.04, 0.012, 0.36))
    rune(0.3, 0.055, (0.04, 0.012, 0.15), 0.8)
    rune(0.3, -0.055, (0.04, 0.012, 0.15), -0.8)
    rune(0.56, 0, (0.16, 0.012, 0.04))


def _shoot_game(objs, path, w, h):
    """The game camera: orthographic, 50° above the ground, turned 45°."""
    sc = bpy.context.scene
    e, a = math.radians(50), math.radians(45)
    d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    cd = bpy.data.cameras.new("jeu")
    cd.type = "ORTHO"
    cd.ortho_scale = 5.2
    cam = bpy.data.objects.new("jeu", cd)
    sc.collection.objects.link(cam)
    cam.location = Vector((0, 0, 1.3)) + d * 80
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if args[:1] == ["render"]:
        out = args[1]
        p = kit.stage(ground=0x8A8478, bloom=0.3)
        objs = kit.group(serres, p)
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        tris, lo, hi = 0, Vector((9, 9, 9)), Vector((-9, -9, -9))
        for o in objs:
            if o.type != "MESH":
                continue
            me = o.evaluated_get(dg).data
            me.calc_loop_triangles()
            tris += len(me.loop_triangles)
            for v in me.vertices:
                w = o.matrix_world @ v.co
                lo = Vector(map(min, lo, w))
                hi = Vector(map(max, hi, w))
        radius = max(math.hypot(*(o.matrix_world @ v.co).xy) for o in objs if o.type == "MESH" for v in o.data.vertices)
        print(f"SERRES tris={tris} radius={radius:.2f} height={hi.z:.2f} bbox={tuple(round(c, 2) for c in (*lo, *hi))}")
        print("SERRES materials", sorted({s.material.name for o in objs for s in o.material_slots}))
        assert tris < 20000 and radius <= 1.5, "over budget or outside the 3 x 3 footprint"
        assert [o for o in objs if any(s.material.name == "team" for s in o.material_slots)], "banner must use the team material"
        kit.shoot(objs, out, 1200, 900, az=-28)
        _shoot_game(objs, out[:-4] + "-jeu.png", 900, 900)
