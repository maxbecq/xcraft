"""The Z Centre d'optimisation, built by hand after its game model (Meshy, backlog 170): an octagonal mound, a low
upright skirt then steep sloping flanks, four ribs running down it (the front one ending at a door, each with a
team-blue chevron), lobes between them with red eyes, a thick pipe looping round each side, and at the top a collar
holding a cyan crystal between four claws. 2.75 across, 2.34 deep, 1.98 high, as the model it replaces.
Usage: Blender -b --factory-startup -P tools/blender/z_optimisation.py -- <texture dir> <out dir> [game=<dir>]
"""
import os

MODEL, BUDGET = "optimisation", 24000
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())

import bmesh

HALO = True
# riveted rust-brown plates like the other Z Blender models (z_kit riveted(), the user 19/12: « métal riveté rouillé »)
HULL = riveted("coque_optim", HULL_IMG, (0.5, 0.46, 0.42), 0.5)  # dark rusty steel, as the Meshy model it replaces
RED = plain("oeil_rouge", (0.9, 0.05, 0.04), glow=1.0)
CRYSTAL = plain("cristal", (0.2, 0.85, 1.0), glow=0.9, rough=0.15)
OWN_GLOWS = {RED: ((1.0, 0.06, 0.04), 1.0), CRYSTAL: ((0.25, 0.85, 1.0), 0.4)}
FRONT = Vector((0, -1, 0))
OCT = [(0.5, -1.04), (1.17, -0.27), (1.17, 0.27), (0.5, 1.04), (-0.5, 1.04), (-1.17, 0.27), (-1.17, -0.27), (-0.5, -1.04)]
SK, TZ, TS = 0.24, 1.5, 0.24   # skirt height, top of the flanks, their scale there


def loft(rings, mat, bevel=0.02):
    """Closed solid through rings of (points (x, y), z, scale)."""
    bm = bmesh.new()
    loops = [[bm.verts.new((x * s, y * s, z)) for x, y in pts] for pts, z, s in rings]
    n = len(loops[0])
    bm.faces.new(loops[0][::-1])
    bm.faces.new(loops[-1])
    for a, b in zip(loops, loops[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new("loft")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("loft", me)
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    return finish(o, mat, bevel)


def on_flank(u, t):
    """A point on the flank above the skirt: u a point of the base outline (x, y), t from the skirt (0) to the top (1)."""
    s = 1 + (TS - 1) * t
    return Vector((u[0] * s, u[1] * s, SK + (TZ - SK) * t))


# the mound: skirt, flanks, a dark lip at the skirt's top
loft([(OCT, 0, 1.0), (OCT, SK, 1.0), (OCT, TZ, TS)], HULL, 0.03)
loft([(OCT, SK - 0.04, 1.025), (OCT, SK + 0.03, 1.025)], DARK, 0.01)
for k in range(len(OCT)):  # cyan slits round the skirt, one per face
    a, b = Vector((*OCT[k], 0)), Vector((*OCT[(k + 1) % len(OCT)], 0))
    mid = (a + b) / 2
    n = Vector((b.y - a.y, a.x - b.x, 0)).normalized()
    for f in (-0.25, 0.25):
        p = mid + (b - a) * f + n * 0.004 + Vector((0, 0, 0.12))
        plate((0.16, 0.035, 0.01), frame(p, n), CYAN)

def flank_frame(u, t, lift=0.0):
    """On the flank at (u, t): a matrix with Z out of the flank and Y up its slope."""
    a, b = on_flank(u, t), on_flank(u, min(1.0, t + 0.05))
    d = Vector((u[0], u[1], 0)).normalized()
    slope = (b - a).normalized()
    side = slope.cross(d).normalized()
    nrm = side.cross(slope).normalized()
    if nrm.dot(d) < 0:
        nrm = -nrm
    return frame(a + nrm * lift, nrm, slope), nrm, slope


def chevron(m, mat, w=0.3):
    """A V pointing down, in m's plane."""
    for sx in (-1, 1):
        plate((w * 0.62, w * 0.22, 0.02), m @ at(sx * w * 0.24, 0, 0) @ Matrix.Rotation(sx * math.radians(38), 4, "Z"), mat)


# four ribs down the flanks, front, back and sides: a raised spine from the ground to the collar, a team-blue
# chevron, cyan vents
RIBS = [(0, -1.04), (0, 1.04), (1.17, 0), (-1.17, 0)]
for u in RIBS:
    w = 0.46 if u[0] == 0 else 0.36
    d = Vector((u[0], u[1], 0)).normalized()
    lo, hi = on_flank(u, 0.0), on_flank(u, 0.97)
    _, nrm, slope = flank_frame(u, 0.0)
    L = (hi - lo).length
    box((w, L, 0.2), frame((lo + hi) / 2 + nrm * 0.07, nrm, slope), HULL, 0.04)
    box((w + 0.08, 0.2, SK + 0.06), at(*(lo + d * 0.04 + Vector((0, 0, -SK / 2 + 0.02)))) @ Matrix.Rotation(math.atan2(d.y, d.x) + math.pi / 2, 4, "Z"), HULL, 0.03)
    chevron(flank_frame(u, 0.55, 0.18)[0], BLUE, 0.42)
    for k in range(3):
        plate((0.16, 0.024, 0.01), flank_frame(u, 0.26 + k * 0.05, 0.175)[0], CYAN)
    for sx in (-1, 1):  # dark seams along the spine
        plate((0.025, L * 0.9, 0.01), frame((lo + hi) / 2 + nrm * 0.175 + slope.cross(nrm).normalized() * sx * w * 0.36, nrm, slope), DARK)
# the front rib ends at a door
box((0.34, 0.08, 0.36), at(0, -1.1, 0.18), DARK, 0.02)
box((0.22, 0.02, 0.27), at(0, -1.145, 0.16), BLUE, 0.004)
box((0.28, 0.012, 0.025), at(0, -1.145, 0.32), CYAN, 0.002)

# lobes on the four diagonals, long petals down the flanks, each with a red eye and cyan slits
for sx in (-1, 1):
    for sy in (-1, 1):
        u = (sx * 0.83, sy * 0.74)
        m, nrm, slope = flank_frame(u, 0.38)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=24, ring_count=12)
        o = bpy.context.object
        o.scale = (0.3, 0.52, 0.16)
        finish(place(o, m), HULL, 0, True)
        cyl(0.06, 0.04, flank_frame(u, 0.5, 0.14)[0], DARK, 16, 0.004)
        ball(0.04, flank_frame(u, 0.5, 0.16)[0].translation, RED, 12)
        for k in range(2):
            plate((0.13, 0.026, 0.01), flank_frame(u, 0.24 + k * 0.05, 0.155)[0], CYAN)

# a thick pipe looping round each side over the skirt
for sx in (-1, 1):
    pts = []
    for k in range(13):
        a = math.radians(-58 + k * 116 / 12)
        pts.append(Vector((sx * 1.26 * math.cos(a), 1.1 * math.sin(a), 0.32)))
    for p, q in zip(pts, pts[1:]):
        rod(p, q, 0.07, PIPE, 12)
        ball(0.07, q, PIPE, 12)
    for p in (pts[0], pts[-1]):
        rod(p, Vector((p.x * 0.88, p.y * 0.88, 0.4)), 0.08, DARK, 12)

# the top: a collar, a cyan ring, the crystal (a long hexagonal prism, pointed), four claws curling up round it
cyl(0.38, 0.16, at(0, 0, TZ + 0.05), DARK, 32, 0.015)
cyl(0.31, 0.1, at(0, 0, TZ + 0.16), HULL, 32, 0.012)
ring(0.26, 0.028, at(0, 0, TZ + 0.21), CRYSTAL, 40)  # in the crystal's glow, breathing with it (unitfx optimFx)
cyl(0.1, 0.16, at(0, 0, TZ + 0.3), CRYSTAL, 6, 0.0, False)
bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.1, radius2=0.0, depth=0.12, location=(0, 0, TZ + 0.44))
finish(bpy.context.object, CRYSTAL, 0.0)
bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.1, radius2=0.0, depth=0.06, location=(0, 0, TZ + 0.19), rotation=(math.pi, 0, 0))
finish(bpy.context.object, CRYSTAL, 0.0)
for sx in (-1, 1):
    for sy in (-1, 1):
        base = Vector((sx * 0.3, sy * 0.36, TZ - 0.08))
        k1 = Vector((sx * 0.48, sy * 0.46, TZ + 0.2))
        k2 = Vector((sx * 0.6, sy * 0.5, TZ + 0.24))
        k3 = Vector((sx * 0.68, sy * 0.48, TZ + 0.1))
        rod(base, k1, 0.06, HULL, 10)
        ball(0.065, k1, DARK, 12)
        rod(k1, k2, 0.05, HULL, 10)
        rod(k2, k3, 0.04, DARK, 8, 0.003, 0.015)

done()
