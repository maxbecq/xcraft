"""The Z Pod supérieur, the Pod evolved (the user 20/12, on the boards P3 then Q3: « On prend Q3, sans cyan, sous la forme
d'ailettes de refroidissement en biais, en lente rotation constante »; the plinth taken again after that board, 23/12:
upright fins): the Pod's own plinth, on it two flat mouths and a hose, a tier of upright steel cooling fins with a cyan
line in each gap round a dark drum (the node zfins, turned slowly by render/units.ts), a bearing
ring over it, the Pod's ribbed rust dome with all its fittings (screens, lenses, portholes, blue band, vents) lifted onto
the ring, and in place of the crane arm a faceted crown (the core of track N2): an eight-sided chamfered cap of riveted
rust plates, a cyan hexagonal hatch sunk in its flat top, cyan seams down its corners.
The dome and plinth are z_pod.py's own code, run here with the dome raised.
Usage: Blender -b --factory-startup -P tools/blender/z_podsup.py -- <texture dir> <out dir> [game=<dir>]
"""
import os

_here = os.path.dirname(os.path.abspath(__file__))
_pod = open(os.path.join(_here, "z_pod.py")).read()
TIER, RING_H = 0.62, 0.06  # the fins' top, the bearing ring's height over it
# the dome raised so that its -35° latitude sits on the bearing ring (that latitude's radius is the ring's)
_CZ = TIER + RING_H + 0.72 * 0.74 * 0.5736
_src = _pod[_pod.index('MODEL, BUDGET'):_pod.index("# on top: a turntable")]
_src = _src.replace('MODEL, BUDGET = "pod", 70000', 'MODEL, BUDGET = "podsup", 70000')
_src = _src.replace("R, CZ, SQ = 0.72, 0.56, 0.74", f"R, CZ, SQ = 0.72, {_CZ}, 0.74")
_src = _src.replace('exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())',
                    'exec(open(os.path.join(_here, "z_kit.py")).read())')
_src = _src.replace("cyl(R * 0.86, 0.2, at(0, 0, CZ - R * SQ * 0.72), DARK, 24, 0.012)", "")  # the belly: it hid the fins
# low=1, the shape the game's cut starts from: no bevel, fewer sides, and what lies flat on the hull (the blue band,
# the dark belt under the lenses, the rivets) left to the bake: 6 mm over the dome, the cut's hull came through the band (backlog 481: black holes)
_kit = 'exec(open(os.path.join(_here, "z_kit.py")).read())'
_src = _src.replace(_kit, _kit + "\nlean_podsup()", 1)
_ribs = "range(2, 78, 6)"  # the dome's ribs in longer rods
assert _ribs in _src
_src = _src.replace(_ribs, "range(2, 78, 12 if LOW else 6)")
for _from, _to in (("o = ball(R + 0.006, (0, 0, CZ), BLUE", "def grille("), ("o = ball(R + 0.004, (0, 0, CZ), FRAME", "for az in range(-170")):
    _shell = _src[_src.index(_from):_src.index(_to)]
    _src = _src.replace(_shell, "if not LOW:\n" + "".join("    " + l + "\n" for l in _shell.strip().splitlines()) + "\n")


def lean_podsup():
    global box, cyl, rod, ball, ring, rivet, HIDDEN_OFF
    if not LOW:
        return
    HIDDEN_OFF = True
    box_, cyl_, rod_, ball_ = box, cyl, rod, ball
    box = lambda size, m, mat, bevel=0.0: box_(size, m, mat, bevel if bevel > 0.03 else 0.0)
    cyl = lambda r, depth, m, mat, verts=32, bevel=0.0, *a: cyl_(r, depth, m, mat, verts, 0.0, *a)
    rod = lambda p, q, r, mat, verts=12, bevel=0.0, r2=None: rod_(p, q, r, mat, min(verts, 6), 0.0, r2)
    ball = lambda r, loc, mat, seg=24, scale=(1, 1, 1): ball_(r, loc, mat, 40, scale) if r > 0.02 else None  # (the cables' knots)
    rivet = lambda *_: None

    def ring(R, r, m, mat, seg=48, scale=(1, 1, 1)):
        bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=20 if R < 0.1 else 28 if R < 0.2 else 40, minor_segments=5 if r < 0.02 else 6)
        o = bpy.context.object
        o.scale = scale
        return finish(place(o, m), mat, 0, True)


assert 'MODEL, BUDGET = "podsup"' in _src and f"CZ, SQ = 0.72, {_CZ}" in _src and "_here" in _src
exec(_src)

PH = H + 0.03  # the plinth's top

# a dim cyan of its own for the hatch (the user 20/12: « Le halo du sommet du pod supérieur est trop intense ») and for
# all the plinth's lights: at the lenses' strength they burnt white under the game's bloom, and must stay under them
HATCH = plain("trappe_podsup", (0.05, 0.9, 0.85), glow=0.5)
LINE = plain("trait_podsup", (0.05, 0.9, 0.85), glow=0.7)  # the fins' lines, thinner, a little brighter to be seen
OWN_GLOWS = {HATCH: ((0.04, 0.55, 0.52), 0.35), LINE: ((0.08, 0.7, 0.67), 0.55)}

# the tier (the user 23/12: « Reprendre le socle », as the validated 2D draws it): a dark drum and round it upright steel
# fins, close-set, a thin upright cyan line in each gap, the lines turning with the fins
RF, NF = 0.59, 52
VOID = plain("creux_podsup", (0.01, 0.012, 0.014), rough=0.8)
SPILL = plain("tambour_podsup", (0.01, 0.13, 0.135), rough=0.8)  # the drum in shadow, tinged by the lines before it
# brighter than the plates beside them, their edges worn bare: in the shade of the dome they were lost
FIN = riveted("ailette_podsup", STEEL_PLATES, (2.1, 1.97, 1.82), 0.4, metal=0.5, rough=0.45, wear=0.7, bare=(0.5, 0.47, 0.43))
cyl(RF - 0.045, TIER - PH + 0.04, at(0, 0, (PH + TIER) / 2), SPILL, 32, 0.006)
F0, F1 = PH + 0.027, TIER + 0.005  # the fins' foot and top
FINS, lines = [], []
for k in range(NF):
    a = 2 * math.pi * (k + 0.5) / NF
    out = Vector((math.cos(a), math.sin(a), 0))
    m = Matrix.Translation(out * (RF - 0.03) + Vector((0, 0, (F0 + F1) / 2))) @ Matrix.Rotation(a, 4, "Z")  # local X out
    FINS.append(box((0.06, 0.03, F1 - F0), m, FIN, 0.005))
    for z in (F0 + 0.022, F1 - 0.03):
        rivet(out * RF + Vector((0, 0, z)), out, 0.009)
    a += math.pi / NF  # its line: a ridge standing out of the drum, so that it still shows in the gaps seen askew
    out, side = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0)) * 0.0065
    foot, top_ = Vector((0, 0, F0 + 0.03)), Vector((0, 0, F1 - 0.055))
    lines += [out * r + side * t + z for r, t in ((RF - 0.046, -1), (RF - 0.018, 0), (RF - 0.046, 1)) for z in (foot, top_)]
me = bpy.data.meshes.new("traits")
me.from_pydata(lines, [], [(k + i, k + i + 2, k + i + 3, k + i + 1) for k in range(0, len(lines), 6) for i in (0, 2)])
o = bpy.data.objects.new("traits", me)
bpy.context.collection.objects.link(o)
FINS.append(finish(o, LINE))
MOVING = {"zfins": FINS}


def circlet(profile, n, c=Vector((0, 0, 0))):
    """An open band of dim cyan round the upright through c, its (radius, z) outside to inside."""
    me = bpy.data.meshes.new("anneau")
    me.from_pydata([c + Vector((r * math.cos(2 * math.pi * k / n), r * math.sin(2 * math.pi * k / n), z)) for r, z in profile for k in range(n)], [],
                   [(n * i + k, n * i + (k + 1) % n, n * i + n + (k + 1) % n, n * i + n + k) for i in range(len(profile) - 1) for k in range(n)])
    o = bpy.data.objects.new("anneau", me)
    bpy.context.collection.objects.link(o)
    return finish(o, HATCH, 0, True)


# the bearing ring the dome sits on: a heavy steel race, bolted plates round it, a thin lit line on its top edge
cyl(RF + 0.055, RING_H, at(0, 0, TIER + RING_H / 2), FRAME, 48, 0.012)
for k in range(12):
    a = 2 * math.pi * (k + 0.5) / 12
    d = Vector((math.cos(a), math.sin(a), 0))
    box((0.17, RING_H * 0.8, 0.03), frame(d * (RF + 0.043) + Vector((0, 0, TIER + RING_H * 0.46)), d), FIN, 0.005)
    for t in (-0.1, 0.1):
        n = Vector((math.cos(a + t), math.sin(a + t), 0))
        rivet(n * (RF + 0.062) + Vector((0, 0, TIER + RING_H * 0.46)), d, 0.009)
circlet([(RF + 0.053, TIER + RING_H - 0.002), (RF + 0.045, TIER + RING_H + 0.009), (RF + 0.036, TIER + RING_H - 0.002)], 40 if LOW else 64)

# two round mouths lying flat on the platform under the front and right lenses, where the game's dock has its sockets
# (render/units.ts podDock): a bolted plate, a riveted steel body, a cyan ring on top round a steel lip and a dark hole
RB, ZB = 0.69, PH + 0.002
for d in (Vector((0, -1, 0)), Vector((1, 0, 0))):
    c = d * RB + Vector((0, 0, ZB))
    cyl(0.108, 0.026, at(*c) @ at(0, 0, 0.01), FRAME, 16, 0.006)
    body = [(0.0, 0.02), (0.084, 0.02), (0.084, 0.062), (0.076, 0.067), (0.048, 0.077), (0.046, 0.092), (0.036, 0.092), (0.034, 0.03), (0.0, 0.03)]
    place(lathe([body[k] for k in (0, 1, 2, 4, 5, 7, 8)] if LOW else body, FIN, 16 if LOW else 32), at(*c))
    circlet([(0.079, 0.0725), (0.069, 0.084), (0.05, 0.091)], 16 if LOW else 32, c)
    cyl(0.034, 0.004, at(*c) @ at(0, 0, 0.034), VOID, 12, 0.0)
    for k in range(10):
        a = 2 * math.pi * k / 10
        n = Vector((math.cos(a), math.sin(a), 0))
        rivet(c + n * 0.084 + Vector((0, 0, 0.044)), n, 0.008)

# the ribbed brown hose out of the right mouth, over the platform's edge, down along the plinth's corner to a flared end
# on the ground: within the building's own square (1.0 from its centre)
HOSE, GROOVE = plain("tuyau_podsup", (0.18, 0.083, 0.043), metal=0.3, rough=0.5), plain("creux_tuyau", (0.055, 0.028, 0.017), rough=0.8)
HR = 0.034
_way = [Vector(p) for p in ((0.74, 0.05, 0.3), (0.775, 0.1, 0.305), (0.815, 0.17, 0.3), (0.86, 0.25, 0.265), (0.89, 0.31, 0.18), (0.905, 0.345, 0.09), (0.92, 0.39, 0.05), (0.935, 0.45, 0.055), (0.945, 0.49, 0.075))]


def along(t):
    """The hose's middle at t (0..1): a Catmull-Rom curve through its way points."""
    u = min(t, 0.9999) * (len(_way) - 1)
    i, f = int(u), u - int(u)
    q = [_way[max(0, min(len(_way) - 1, j))] for j in range(i - 1, i + 3)]
    return 0.5 * (2 * q[1] + (q[2] - q[0]) * f + (2 * q[0] - 5 * q[1] + 4 * q[2] - q[3]) * f * f + (3 * q[1] - q[0] - 3 * q[2] + q[3]) * f ** 3)


def hose():
    import bmesh
    n, sides, ribs = (13, 8, 0) if LOW else (24 * 8, 20, 24)  # its ribs are left to the bake
    bm, loops = bmesh.new(), []
    for i in range(n + 1):
        t = i / n
        p, z = along(t), (along(min(1, t + 0.01)) - along(max(0, t - 0.01))).normalized()
        x = z.cross(Vector((0, 0, 1))).normalized()
        y = z.cross(x)
        r = HR + (0.0045 * (abs((t * ribs) % 1 - 0.5) * 2) ** 0.5 if ribs else 0.004)
        r += 0.016 if t > 0.93 else 0.008 if t < 0.05 else 0
        loops.append([bm.verts.new(p + (x * math.cos(2 * math.pi * k / sides) + y * math.sin(2 * math.pi * k / sides)) * r) for k in range(sides)])
    for i, (a, b) in enumerate(zip(loops, loops[1:])):
        for k in range(sides):
            f = bm.faces.new((a[k], a[(k + 1) % sides], b[(k + 1) % sides], b[k]))
            f.material_index = 2 if ribs and i % 8 in (3, 4) else 0
    p, z = along(1.0), (along(1.0) - along(0.98)).normalized()  # its open end: a lip, then the dark
    inner = [bm.verts.new(p + (v.co - p) * 0.7 - z * 0.02) for v in loops[-1]]
    for k in range(sides):
        bm.faces.new((loops[-1][k], loops[-1][(k + 1) % sides], inner[(k + 1) % sides], inner[k]))
    end = bm.faces.new(inner)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    end.material_index = 1
    me = bpy.data.meshes.new("tuyau")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("tuyau", me)
    bpy.context.collection.objects.link(o)
    finish(o, HOSE, 0, True)
    me.materials.append(VOID)
    me.materials.append(GROOVE)


hose()

# the crown: an eight-sided chamfered cap of riveted rust plates sunk on the dome's top, its flat top holding a sunk
# hexagonal hatch lit cyan, cyan seams down its eight corners, rivets along its foot
CR0, CR1, CH = 0.48, 0.38, 0.17
cz0 = TOPZ - 0.06
lathe([(0.0, cz0), (CR0, cz0), (CR0 + 0.01, cz0 + 0.05), (CR1, cz0 + CH), (0.0, cz0 + CH)], HULL, 8, 0.0, False, (1, 1), math.pi / 8)
lathe([(CR0 + 0.012, cz0 - 0.005), (CR0 + 0.022, cz0 + 0.03), (CR0 - 0.01, cz0 + 0.035), (CR0 - 0.01, cz0 - 0.005)], FRAME, 8, 0.0, False, (1, 1), math.pi / 8)
for k in range(8):
    a = math.pi / 8 + 2 * math.pi * k / 8
    d = Vector((math.cos(a), math.sin(a), 0))
    rod(d * (CR0 + 0.012) + Vector((0, 0, cz0 + 0.05)), d * (CR1 + 0.005) + Vector((0, 0, cz0 + CH)), 0.008, CYAN, 6, 0.0)
    for t in (-0.5, 0.5):  # rivets along its foot, each side of a corner
        b = a + t * math.pi / 8
        rivet(Vector((math.cos(b), math.sin(b), 0)) * (CR0 + 0.01) + Vector((0, 0, cz0 + 0.025)), Vector((math.cos(b), math.sin(b), 0.3)), 0.009)
top = cz0 + CH
cyl(0.28, 0.03, at(0, 0, top), FRAME, 6, 0.006)                   # the hatch's steel frame
cyl(0.24, 0.03, at(0, 0, top + 0.006), DARK, 6, 0.004)            # its recess
cyl(0.22, 0.012, at(0, 0, top + 0.024), HATCH, 6, 0.0)
for k in range(6):  # its honeycomb: six dark bars from the middle to its corners, a small hexagon round the middle
    a = 2 * math.pi * k / 6
    rod(Vector((0, 0, top + 0.032)), Vector((math.cos(a) * 0.22, math.sin(a) * 0.22, top + 0.032)), 0.007, DARK, 6, 0.0)
cyl(0.08, 0.012, at(0, 0, top + 0.032), DARK, 6, 0.0)

if LOW:  # its floors, one face each (drop_hidden takes the parts' own): in its plinth, on it, on the bearing ring, under the crown
    for r, z, n, phase in ((0.9, 0.05, 8, PH8), (0.64, H + 0.031, 16, 0.0), (0.575, TIER + RING_H + 0.001, 16, 0.0), (0.36, TOPZ + 0.001, 16, 0.0)):
        me = bpy.data.meshes.new("plancher")
        me.from_pydata([(r * math.cos(phase + 2 * math.pi * k / n), r * math.sin(phase + 2 * math.pi * k / n), z) for k in range(n)], [], [tuple(range(n))])
        o = bpy.data.objects.new("plancher", me)
        bpy.context.collection.objects.link(o)
        finish(o, DARK)
        o.vertex_groups.new(name="plancher").add(list(range(n)), 1.0, "REPLACE")

if bpy.context.scene.world is None:
    bpy.context.scene.world = bpy.data.worlds.new("monde")
bpy.context.scene.world.light_settings.distance = 0.12

done()
