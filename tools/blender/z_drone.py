"""The Z Drone after its 2D board (xcraft-revues/z/concepts-1912/origine/drone.jpg and its front, side and top views
in xcraft-revues/z/unites-2012/drone/ref; backlog 170, units 20/12): a little tracked miner. Two tracks of thick
block links round big orange-rimmed spoked sprockets, a riveted carter and a row of road wheels inside each loop; a
low armoured dark steel cab in front, sharp-edged, its big chamfered shoulders painted team blue, a cyan screen in
an octagonal frame between red lamps; behind it a rust bin, a thick rim between corner posts, a cyan slot along each
flank, a dark lower half with copper pipes and grilles, full of sharp cyan crystal shards just over the rim; and
from the neck between them a heavy arm of box girders on thick rams, up to a high knuckle and down to a wrist and two
C-shaped jaws hung before the cab.
v16 (20/12) placed on the 2D's orthographic views overlaid on the render (scratchpad overlay.py): every height and
length below is measured there, the front view scaled to 0.336 across the tracks.
The arm is its own node, zarm, pivoting at its root (render/units.ts droneShovel swings it with its zap); the crystals
are the node cargo (shown only while it carries, in the ore's colour).
Usage: Blender -b --factory-startup -P tools/blender/z_drone.py -- <texture dir> <out dir> [game=<dir>]
"""
import os

MODEL, BUDGET = "drone", 200000  # no cut here: tools/blender/z_cut.sh takes it down, its relief baked back
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())
import bmesh

HALO = True
GRADE = (1.0, 1.25, 1.0)

if GAME:
    # the game's model: a worker's budget (backlog 170: some 2 000 triangles, SC2's own between 600 and 1 100), so the
    # rounds coarser and the edges plain before tools/blender/z_cut.sh, which cuts what is left evenly
    _cyl = cyl

    def cyl(r, depth, m, material, verts=32, bevel=0.008, smooth=True, r2=None):
        return _cyl(r, depth, m, material, max(6, verts // 2), 0.0, smooth, r2)

    def ball(r, loc, mat, seg=24, scale=(1, 1, 1)):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=max(6, seg // 2), ring_count=4)
        o = bpy.context.object
        o.scale = scale
        bpy.ops.object.transform_apply(scale=True)
        return finish(o, mat, 0, True)

    def ring(R, r, m, mat, seg=48, scale=(1, 1, 1)):
        bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=max(8, seg // 3), minor_segments=4)
        o = bpy.context.object
        o.scale = scale
        return finish(place(o, m), mat, 0, True)


# plates and rivets at their true size (the tiles hold some seven plates: a plate some 6 cm on this little unit)
# the plates after the 2D's front view (codex-imagegen 20/12: xcraft-revues/z/unites-2012/drone/texture-2d), three plates
# a tile, a tile some 18 cm: warm dark brown-grey steel, crisp rivets, bright worn edges, orange rust in the seams
FACE_IMG = "../../unites-2012/drone/texture-2d/tuile-drone-face.png"
GREY_IMG = "../../unites-2012/drone/texture-2d/tuile-drone-face-gris.png"   # the same tile, its brown taken to gun-metal grey, the seams' rust kept
CAB = warm(worn(riveted("cabine_drone", GREY_IMG, (0.95, 0.92, 0.88), 3.0, metal=0.3, rough=0.6, bump=0.12, wear=0.95,
                        bare=(0.72, 0.68, 0.62)), stain=0.03, streak=0.08, k=4.0), FACE_IMG, 0.0)
RUSTY = warm(worn(riveted("rouille_drone", FACE_IMG, (4.0, 2.2, 0.9), 2.8, metal=0.2, rough=0.7, bump=0.12, wear=0.5,
                          bare=(0.58, 0.5, 0.42)), stain=0.03, streak=0.08, k=4.0), FACE_IMG, 0.0)
STEELD = warm(worn(riveted("acier_drone", FACE_IMG, (1.0, 0.98, 0.95), 3.5, metal=0.35, rough=0.6, bump=0.12, wear=0.6,
                           bare=(0.7, 0.65, 0.6)), 0.003, 0.03, 0.05, k=4.0), FACE_IMG, 0.0, 0.6)
if GAME:
    # the game's own plates (user 21/12 on the game's board: « Les textures sont à refaire avec Mistral. Le bras paraît
    # très rouge, le reste du véhicule très sombre »): Mistral's light grey riveted steel for the cab, bin and frame,
    # its muted brown-grey rust for the arm (unites-2012/drone/texture-mistral); tools/meshy/zungrade.py then undoes
    # the game's Z grade on the bake, so the game shows these colours
    MI_CAB = "../../unites-2012/drone/texture-mistral/tuile-cabine.png"
    MI_ARM = "../../unites-2012/drone/texture-mistral/tuile-bras.png"
    CAB = worn(riveted("cabine_drone", MI_CAB, (1.0, 1.0, 1.0), 3.0, metal=0.3, rough=0.6, bump=0.12, wear=0.95,
                       bare=(0.78, 0.75, 0.7)), stain=0.03, streak=0.08, k=4.0)
    RUSTY = worn(riveted("rouille_drone", MI_ARM, (1.3, 0.92, 0.66), 2.8, metal=0.2, rough=0.7, bump=0.12, wear=0.5,
                         bare=(0.7, 0.64, 0.56)), stain=0.03, streak=0.08, k=4.0)
    STEELD = worn(riveted("acier_drone", MI_CAB, (0.8, 0.79, 0.77), 3.5, metal=0.35, rough=0.6, bump=0.12, wear=0.6,
                          bare=(0.75, 0.7, 0.65)), 0.003, 0.03, 0.05, k=4.0)
    GRADE = (1.0, 1.0, 1.0)                     # no contrast added: it took the darks to black in the game
COPPER = riveted("cuivre_drone", COPPER_IMG, (1.0, 0.8, 0.7), 3.0, metal=0.6, rough=0.4)
TRACK = worn(riveted("chenille", STEEL_PLATES, (0.32, 0.31, 0.31), 4.0, metal=0.55, rough=0.6, wear=0.85,
                     bare=(0.42, 0.4, 0.38)), 0.003, 0.15, 0.2)
RIM = plain("jante", (0.9, 0.2, 0.015), metal=0.0, rough=0.5)              # bright orange paint
CHROME = plain("chrome_drone", (0.75, 0.75, 0.78), metal=1.0, rough=0.2)
# the ore: saturated cyan shards, half see-through, each facet catching its own light, a glow inside
ORE = plain("minerai", (0.1, 0.06, 0.0), rough=0.06)
_N, _L = ORE.node_tree.nodes, ORE.node_tree.links
_o = _N["Principled BSDF"]
_lw = _N.new("ShaderNodeLayerWeight"); _lw.inputs["Blend"].default_value = 0.35
_mx = _N.new("ShaderNodeMix"); _mx.data_type = "RGBA"
_L.new(_lw.outputs["Facing"], _mx.inputs["Factor"])
_mx.inputs[6].default_value, _mx.inputs[7].default_value = (0.55, 0.3, 0.0, 1), (1.0, 0.92, 0.3, 1)   # deep amber core, bright yellow edges
_L.new(_mx.outputs[2], _o.inputs["Emission Color"])
_o.inputs["Emission Strength"].default_value = 0.9
CORE = plain("coeur_minerai", (1.0, 0.62, 0.0), glow=0.9)      # the light between the shards
RED = plain("feu_drone", (0.25, 0.0, 0.0), rough=0.15)   # a deep red lens: dark base, pure red glow, a sharp highlight
RED.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (1.0, 0.0, 0.0, 1)
RED.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 1.0
CYAN.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 1.6
# the team blue: a bright paint on panels framed by the cab's dark steel, chipped on its edges
BLUEP = worn(weathered("bleu_drone", (0.015, 0.16, 0.66), (0.12, 0.07, 0.04), grain=0.35, wear=1.0, metal=0.0, rough=0.68, gscale=60), 0.005, 0.45, 0.6, k=6.0)
RUSTO = warm(worn(riveted("rouille_vive", FACE_IMG, (4.5, 2.4, 0.9), 2.8, metal=0.2, rough=0.7, bump=0.12, wear=0.5, bare=(0.65, 0.54, 0.44)), stain=0.05, streak=0.12, k=4.0), FACE_IMG, 0.0)   # the bin's orange-rust rim
CY = plain("cyan_drone", (0.0, 0.05, 0.08), glow=0.9)
CY.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (0.0, 0.9, 1.0, 1)   # pure cyan light on a dark base
OWN_GLOWS = {RED: ((1.0, 0.0, 0.0), 1.0), CY: ((0.0, 0.9, 1.0), 0.9)}


def stud(p, n, r=0.0028, mat=None):
    """A rivet head: a low dome on a face, n its outward normal."""
    return cyl(r, 0.002, frame(Vector(p) + Vector(n).normalized() * 0.001, n), mat or STEELD, 8, 0.0008)


def axle(p, r, w):
    """A joint across X: a drum, a steel cap each side, a hex bolt head."""
    p = Vector(p)
    out = [cyl(r, w, frame(p, X), RUSTY, 24, 0.003)]
    for sx in (() if GAME else (-1, 1)):
        c = p + Vector((sx * w / 2, 0, 0))
        out.append(cyl(r * 0.72, 0.008, frame(c, Vector((sx, 0, 0))), STEELD, 20, 0.002))
        out.append(cyl(r * 0.3, 0.008, frame(c + Vector((sx * 0.005, 0, 0)), Vector((sx, 0, 0))), CAB, 6, 0.001))
    return out


# ---------------------------------------------------------------- the tracks: thick block links round orange sprockets
TR, TW, TX = 0.06, 0.064, 0.132           # loop radius (0.12 high), track width, track centre across
TY0, TY1 = -0.12, 0.245                   # front and back sprocket centres
LINK = 0.027


def belt():
    """(y, z, angle of the outward normal) of each link, evenly round the loop."""
    run, arc = TY1 - TY0, math.pi * TR
    per = 2 * run + 2 * arc
    n = int(per / LINK)
    out = []
    for k in range(n):
        s = per * k / n
        if s < run:
            out.append((TY0 + s, 2 * TR, math.pi / 2))
        elif s < run + arc:
            a = math.pi / 2 - (s - run) / TR
            out.append((TY1 + TR * math.cos(a), TR + TR * math.sin(a), a))
        elif s < 2 * run + arc:
            out.append((TY1 - (s - run - arc), 0.0, -math.pi / 2))
        else:
            a = -math.pi / 2 - (s - 2 * run - arc) / TR
            out.append((TY0 + TR * math.cos(a), TR + TR * math.sin(a), a))
    return out


LINKS = [[], []]                          # the game's links: one plain block each, run round the loop by the game
NLINK = 12                                # a side (backlog 170: an SC2 worker's budget, some 2 000 triangles in all)
TRL = TR - 0.008                          # the loop through the links' centres


def link_at(k):
    """(centre y, z, angle about X from a link lying on the ground) of the game's link k, evenly round the loop."""
    run, arc = TY1 - TY0, math.pi * TRL
    s = (2 * run + 2 * arc) * k / NLINK
    if s < run:
        return TY0 + s, TR - TRL, 0.0
    if (s := s - run) < arc:
        return TY1 + TRL * math.sin(s / TRL), TR - TRL * math.cos(s / TRL), s / TRL
    if (s := s - arc) < run:
        return TY1 - s, TR + TRL, math.pi
    s -= run
    return TY0 - TRL * math.sin(s / TRL), TR + TRL * math.cos(s / TRL), math.pi + s / TRL


for sx in (-1, 1):
    x = sx * TX
    face_x = x + sx * TW / 2
    if GAME:
        for k in range(NLINK):
            y, z, a = link_at(k)
            LINKS[(sx + 1) // 2].append((box((0.05, TW, 0.016), frame((x, y, z), Vector((0, math.sin(a), -math.cos(a))), X), TRACK, 0.0), (x, y, z), a))
    for y, z, a in ([] if GAME else belt()):
        nn = Vector((0, math.cos(a), math.sin(a)))
        c = Vector((x, y, z)) - nn * 0.008
        box((TW, LINK * 0.8, 0.016), frame(c, nn, X), TRACK, 0.003)                       # the link's plate
        for e in (-1, 1):                                                                 # two raised blocks on it
            box((TW * 0.42, LINK * 0.62, 0.008), frame(c + nn * 0.011 + Vector((e * TW * 0.24, 0, 0)), nn, X), TRACK, 0.002)
        box((0.01, LINK * 0.9, 0.012), frame(c - nn * 0.01 + Vector((sx * (TW / 2 - 0.003), 0, 0)), nn, X), TRACK, 0.002)
        stud(c + Vector((sx * (TW / 2 + 0.0005), 0, 0)), Vector((sx, 0, 0)), 0.0035, CAB)  # the pin's head
    box((TW - 0.024, TY1 - TY0, 2 * TR - 0.036), at(x, (TY0 + TY1) / 2, TR), CAB, 0.003)   # the frame inside the loop
    for y in (TY0, TY1):                   # the sprockets: a big orange rim, eight spokes, a hub, teeth under the belt
        cyl(TR - 0.016, TW - 0.006, frame((x, y, TR), X), CAB, 28, 0.003)
        ring(0.037, 0.0065, frame((face_x, y, TR), X), RIM, 40)
        cyl(0.015, 0.012, frame((face_x, y, TR), Vector((sx, 0, 0))), RIM, 16, 0.002)
        cyl(0.008, 0.016, frame((face_x, y, TR), Vector((sx, 0, 0))), CAB, 6, 0.002)
        for k in range(8):
            d = Vector((0, math.cos(k * math.pi / 4 + 0.2), math.sin(k * math.pi / 4 + 0.2)))
            cc = Vector((face_x, y, TR))
            beam(cc + d * 0.012, cc + d * 0.033, 0.005, 0.006, RIM, 0.001, Vector((0, -d.z, d.y)))
    for k in range(9):                     # the road wheels, a row low inside the loop
        y = -0.072 + k * 0.034
        cyl(0.0135, TW - 0.012, frame((x, y, 0.024), X), CAB, 16, 0.002)
        cyl(0.007, 0.006, frame((face_x - sx * 0.004, y, 0.024), Vector((sx, 0, 0))), STEELD, 10, 0.001)
    # the riveted carter across the loop's middle, a cyan lamp and a grille in it
    slab(face_x - sx * 0.006, face_x + sx * 0.006, [(-0.058, 0.04), (0.18, 0.04), (0.18, 0.09), (-0.058, 0.09)], CAB, 0.003)
    slab(face_x + sx * 0.005, face_x + sx * 0.008, [(-0.045, 0.047), (0.035, 0.047), (0.035, 0.083), (-0.045, 0.083)], RUSTY, 0.0015)
    box((0.006, 0.016, 0.016), at(face_x + sx * 0.007, 0.053, 0.066), CY, 0.002)
    for k in range(5):
        box((0.004, 0.004, 0.024), at(face_x + sx * 0.007, 0.106 + k * 0.008, 0.066), CAB, 0.001)
    for y in (-0.052, -0.01, 0.03, 0.09, 0.13, 0.174):
        for z in (0.045, 0.085):
            stud((face_x + sx * 0.006, y, z), (sx, 0, 0))

# ---------------------------------------------------------------- the chassis and the cab
box((0.2, 0.5, 0.1), at(0, 0.06, 0.087), CAB, 0.004)
# the lower front: a block with a grille between two red lamps, a red lamp on each side
slab(-0.085, 0.085, [(-0.17, 0.03), (-0.225, 0.04), (-0.232, 0.06), (-0.232, 0.1), (-0.2, 0.128), (-0.17, 0.128)], CAB, 0.004)
for sx in (-1, 1):
    cyl(0.0085, 0.006, frame((sx * 0.06, -0.234, 0.07), Vector((0, -1, 0))), RED, 12, 0.001)
    cyl(0.013, 0.004, frame((sx * 0.06, -0.232, 0.07), Vector((0, -1, 0))), STEELD, 16, 0.001)
    box((0.006, 0.012, 0.014), at(sx * 0.086, -0.207, 0.096), RED, 0.002)
box((0.056, 0.006, 0.032), at(0, -0.233, 0.07), CAB, 0.002)
for k in range(4):
    box((0.048, 0.004, 0.004), at(0, -0.236, 0.059 + k * 0.007), STEELD, 0.001)
# the cab after the 2D's hood (front and 3/4 views, user 20/12): a wide armoured shield over the tracks; from halfway
# along, its shoulders slant down and draw in towards the nose, while its middle stays high and only dips at the end
HOOD = [(-0.222, [(0.06, 0.1), (0.085, 0.124), (0.094, 0.152), (0.074, 0.178), (0.03, 0.21)]),
        (-0.19, [(0.088, 0.1), (0.104, 0.13), (0.107, 0.166), (0.082, 0.198), (0.03, 0.23)]),
        (-0.115, [(0.1, 0.11), (0.124, 0.13), (0.128, 0.2), (0.1, 0.23), (0.03, 0.23)]),
        (-0.03, [(0.1, 0.12), (0.124, 0.13), (0.128, 0.2), (0.1, 0.23), (0.03, 0.23)])]
solid([(s * x, y, z) for y, sec in HOOD for x, z in sec for s in (-1, 1)], CAB, 0.002, "capot")


def plate(quad, out, mat=None, t=0.003):
    """A thin plate t thick on the facet its corners lie on, turned towards out."""
    q = [Vector(v) for v in quad]
    n = (q[1] - q[0]).cross(q[2] - q[0]).normalized()
    if n.dot(Vector(out)) < 0:
        n = -n
    return solid([v + n * 0.0006 for v in q] + [v + n * t for v in q], mat or BLUEP, 0.001, "panneau")


def lerp(a, b, t):
    return tuple(u + (v - u) * t for u, v in zip(a, b))


for s in (-1, 1):
    P = lambda i, k: Vector((s * HOOD[i][1][k][0], HOOD[i][0], HOOD[i][1][k][1]))
    Q = lambda i, k, l, u: P(i, k).lerp(P(i, l), u)
    for k, l, out in ((1, 2, (s, 0, 0)), (2, 3, (s, 0, 1))):
        # the blue on the flank and up the chamfer: full on the straight back half, tapering to a point down the
        # slanting front half towards the red lamp
        plate([Q(3, k, l, 0.1) + Vector((0, -0.012, 0)), Q(3, k, l, 0.9) + Vector((0, -0.012, 0)), Q(2, k, l, 0.9), Q(2, k, l, 0.1)], out)
        plate([Q(2, k, l, 0.1), Q(2, k, l, 0.9), Q(1, k, l, 0.56), Q(1, k, l, 0.44)], out)
    # blue over the shoulders' sloping front facets, as on the 2D, and a stripe slanting down the next facet in
    a, b = HOOD[0][1], HOOD[1][1]
    pf = lambda k, t: Vector(lerp((s * a[k][0], HOOD[0][0], a[k][1]), (s * b[k][0], HOOD[1][0], b[k][1]), t))
    pm = lambda k, l, u, t: pf(k, t).lerp(pf(l, t), u)
    plate([pm(2, 3, 0.08, 0.1), pm(2, 3, 0.92, 0.1), pm(2, 3, 0.92, 0.9), pm(2, 3, 0.08, 0.9)], (s * 0.5, -1, 0.5))
    plate([pm(1, 2, 0.15, 0.15), pm(1, 2, 0.85, 0.15), pm(1, 2, 0.85, 0.85), pm(1, 2, 0.15, 0.85)], (s, -1, 0))
    # the fins: thin ribs running up the shoulders' front facets, as on the 2D
    for u in (0.3, 0.55, 0.8):
        beam(pm(3, 2, u, 0.04), pm(3, 2, u, 0.96), 0.004, 0.01, STEELD, 0.0008, Vector((1, 0, 0)))
    # a dark steel trim under the flank, following it in, bolts, two cyan slits in the blue
    beam(P(3, 1) + Vector((0, 0, -0.002)), P(2, 1) + Vector((0, 0, -0.002)), 0.007, 0.007, CAB, 0.002, Vector((0, 0, 1)))
    beam(P(2, 1) + Vector((0, 0, -0.002)), P(1, 1) + Vector((0, 0, -0.002)), 0.007, 0.007, CAB, 0.002, Vector((0, 0, 1)))
    for z in (0.168, 0.178):
        box((0.004, 0.06, 0.003), at(s * 0.1278, -0.075, z), CY, 0.0)
    for y in (-0.105, -0.07, -0.045):
        stud((s * 0.1265, y, 0.14), (s, 0, 0))
# the hood's top between the shoulders: a vent with steel slats
box((0.08, 0.05, 0.008), at(0, -0.12, 0.231), CAB, 0.002)
for k in range(5):
    box((0.07, 0.004, 0.004), at(0, -0.138 + k * 0.009, 0.236), STEELD, 0.001)
# the nose: a heavy octagonal frame round a square cyan screen, two stacked red lamps either side
c = Vector((0, -0.223, 0.14))
oct8 = [(0.046 * math.cos(a), 0.04 * math.sin(a)) for a in [math.pi / 8 + k * math.pi / 4 for k in range(8)]]
solid([c + Vector((u, d, v)) for u, v in oct8 for d in (0.01, -0.016)], STEELD, 0.002)
oct8i = [(0.034 * math.cos(a), 0.03 * math.sin(a)) for a in [math.pi / 8 + k * math.pi / 4 for k in range(8)]]
solid([c + Vector((u, d, v)) for u, v in oct8i for d in (-0.012, -0.018)], CAB, 0.001)
box((0.05, 0.006, 0.046), at(c.x, c.y - 0.017, c.z), CY, 0.003)
for s in (-1, 1):
    box((0.022, 0.008, 0.044), at(s * 0.062, -0.225, 0.134), CAB, 0.002)
    for z in (0.146, 0.123):
        box((0.015, 0.006, 0.016), at(s * 0.062, -0.229, z), RED, 0.002)
    box((0.006, 0.01, 0.02), at(s * 0.094, -0.206, 0.145), RED, 0.002)   # on the hood's front corner, seen from the side
# the neck between cab and bin: the block the arm stands on, an amber-red lamp on each side
box((0.2, 0.08, 0.094), at(0, 0.0, 0.167), CAB, 0.003)
for s in (-1, 1):
    box((0.006, 0.012, 0.04), at(s * 0.101, -0.005, 0.18), RED, 0.002)
    box((0.004, 0.018, 0.046), at(s * 0.099, -0.005, 0.18), CAB, 0.001)

# ---------------------------------------------------------------- the bin: a hopper flaring up from a dark lower half
ZB, ZL, ZR = 0.2, 0.255, 0.305            # the hopper's foot, its rust band's bottom, its rim
WALL = 0.014


def hx(z):
    """The hopper's outer half width at height z: it flares out towards the rim."""
    return 0.116 + (z - ZB) / (ZR - ZB) * 0.022


def hy(z):
    """Its outer front and back at height z."""
    k = (z - ZB) / (ZR - ZB)
    return 0.05 - 0.016 * k, 0.335 + 0.015 * k


BY0, BY1 = hy(ZR)
BW = hx(ZR)
slab(-0.116, 0.116, [(0.05, 0.125), (0.32, 0.125), (0.335, 0.14), (0.335, ZB + 0.002), (0.05, ZB + 0.002)], CAB, 0.003)


def walls(z0, z1, mat):
    for s in (-1, 1):                     # the slanted flanks, full length
        solid([(s * (hx(z) - t), y, z) for z in (z0, z1) for t in (0.0, WALL) for y in hy(z)], mat, 0.002)
    for e in (0, 1):                      # the slanted front and back
        solid([(s * hx(z), hy(z)[e] + (1 - 2 * e) * t, z) for z in (z0, z1) for t in (0.0, WALL) for s in (-1, 1)], mat, 0.002)


walls(ZB, ZL, CAB)
walls(ZL, ZR, RUSTY)
for sx in (-1, 1):
    x = sx * 0.116
    # a grille and its frame, a round red lamp at the back, a steel boss, copper pipes along the flank
    box((0.004, 0.04, 0.026), at(x + sx * 0.001, 0.228, 0.172), CAB, 0.001)
    for k in range(5):
        box((0.003, 0.004, 0.022), at(x + sx * 0.003, 0.213 + k * 0.0075, 0.172), STEELD, 0.0006)
    cyl(0.011, 0.006, frame((x + sx * 0.002, 0.297, 0.157), Vector((sx, 0, 0))), STEELD, 16, 0.001)
    cyl(0.007, 0.004, frame((x + sx * 0.005, 0.297, 0.157), Vector((sx, 0, 0))), RED, 12, 0.001)
    cyl(0.013, 0.008, frame((x + sx * 0.003, 0.13, 0.168), Vector((sx, 0, 0))), STEELD, 6, 0.002)
    for path in (((0.0, 0.16), (0.085, 0.16), (0.095, 0.19), (0.17, 0.19)),
                 ((0.18, 0.168), (0.24, 0.168), (0.25, 0.19), (0.3, 0.19)),
                 ((-0.02, 0.145), (0.3, 0.145))):
        p = [Vector((x + sx * 0.006, y, z)) for y, z in path]
        for a, b in zip(p, p[1:]):
            rod(a, b, 0.0055, COPPER, 10)
        for q in p[1:-1]:
            ball(0.0075, q, COPPER, 12)
    box((0.004, 0.004, 0.06), at(x + sx * 0.001, 0.175, 0.165), CAB, 0.001)             # a panel seam
# a fine orange-rust lip round the rim, a dark floor glowing between the shards
for s in (-1, 1):
    solid([(s * (BW + d), y, z) for d in (0.002, -0.01) for y in (BY0 - 0.002, BY1 + 0.002) for z in (ZR, ZR + 0.007)], RUSTO, 0.002)
for y, e in ((BY0, 1), (BY1, -1)):
    solid([(s * (BW + 0.002), y - e * 0.002 + e * d, z) for s in (-1, 1) for d in (0.0, 0.012) for z in (ZR, ZR + 0.007)], RUSTO, 0.002)
box((0.22, 0.27, 0.006), at(0, (BY0 + BY1) / 2, 0.268), CORE, 0.0)
# the cyan slot along each flank in a dark frame on the slanted wall, bolts along the band
ZS = 0.277
for sx in (-1, 1):
    solid([(sx * (hx(z) + t), y, z) for z in (ZS - 0.012, ZS + 0.012) for t in (0.0, 0.002) for y in (0.075, 0.31)], CAB, 0.001)
    solid([(sx * (hx(z) + t), y, z) for z in (ZS - 0.006, ZS + 0.006) for t in (0.001, 0.0035) for y in (0.085, 0.3)], CY, 0.001)
    for y in (0.08, 0.305):
        stud((sx * (hx(ZS) + 0.002), y, ZS), (sx, 0, 0.2), 0.003)
    for y in (0.07, 0.13, 0.19, 0.25, 0.31):
        stud((sx * hx(ZL + 0.006), y, ZL + 0.006), (sx, 0, 0.2))
for e, d in ((0, -1), (1, 1)):
    for x in (-0.09, -0.03, 0.03, 0.09):
        for z in (ZL + 0.008, ZR - 0.008):
            stud((x, hy(z)[e], z), (0, d, 0.2))
# light corner posts: a slim rust angle up each corner, a steel bolt cap on top
for sx in (-1, 1):
    for e, d in ((0, 1), (1, -1)):
        a = Vector((sx * (hx(ZB) - 0.004), hy(ZB)[e] + d * 0.004, ZB))
        b = Vector((sx * (hx(ZR) - 0.004), hy(ZR)[e] + d * 0.004, ZR + 0.008))
        beam(a, b, 0.018, 0.018, RUSTO, 0.003)
        cyl(0.008, 0.004, frame(b + Vector((0, 0, 0.002)), Vector((0, 0, 1))), STEELD, 16, 0.001)
        cyl(0.004, 0.004, frame(b + Vector((0, 0, 0.005)), Vector((0, 0, 1))), CAB, 6, 0.001)

# the load: sharp cyan shards, hexagonal, pointed, leaning every way, their tips barely over the rim
random.seed(11)
LOAD = []
for i in range(30 if GAME else 62):
    x, y = random.uniform(-0.098, 0.098), random.uniform(BY0 + 0.04, BY1 - 0.04)    # all inside the walls
    r = random.uniform(0.012, 0.022)
    centre = (1 - (x / 0.12) ** 2) * (1 - ((y - 0.192) / 0.17) ** 2)
    top = ZR + 0.006 + 0.026 * max(centre, 0) + random.uniform(-0.006, 0.008)
    d = Vector((random.uniform(-0.4, 0.4), random.uniform(-0.4, 0.4), 1)).normalized()
    base = Vector((x, y, 0.27))
    h = max((top - base.z) / d.z - r * 1.2, 0.004)
    m = frame(base, d)
    ph = random.uniform(0, 1)
    pts = [m @ Vector((r * math.cos(a), r * math.sin(a), z)) for a in [ph + k * math.pi / 3 for k in range(6)] for z in (0.0, h)]
    pts.append(m @ Vector((random.uniform(-0.3, 0.3) * r, random.uniform(-0.3, 0.3) * r, h + r * 1.2)))
    LOAD.append(solid(pts, ORE, 0.0, "cristal"))

# ---------------------------------------------------------------- the arm (measured on the side view)
SH = Vector((0, -0.012, 0.25))             # its shoulder, on the neck between cab and bin
EL = Vector((0, -0.1, 0.4))                 # the elbow, the boom rising steeply
KN = Vector((0, -0.27, 0.47))               # the knuckle up high, over the cab's front
WR = Vector((0, -0.37, 0.35))               # the wrist: the claw hangs before the cab's nose
box((0.1, 0.07, 0.03), at(0, 0.0, 0.226), CAB, 0.004)                          # its seat on the neck
ARM = []


def girder(p, q, w, h, ext=0.0):
    """A box girder: a rust box, a recessed steel panel down each side bolted at its ends, a cyan slit on its top."""
    p, q = Vector(p), Vector(q)
    u = (q - p).normalized()
    p, q = p - u * ext, q + u * ext
    n = X.cross(u)                         # the girder's top, in its plane
    out = [beam(p, q, w, h, RUSTY, 0.004)]
    for sx in (() if GAME else (-1, 1)):      # (the game's: its panels and bolts left to the bake's eye)
        o = Vector((sx * (w / 2 + 0.002), 0, 0))
        a, b = p + (q - p) * 0.14 + o, p + (q - p) * 0.86 + o
        out.append(beam(a, b, 0.004, h * 0.66, CAB, 0.0015))
        for t in (0.17, 0.83):
            for e in (-1, 1):
                out.append(stud(p + (q - p) * t + o + Vector((sx * 0.002, 0, 0)) + n * e * h * 0.22, (sx, 0, 0)))
    a, b = p + (q - p) * 0.4 + n * (h / 2 + 0.0015), p + (q - p) * 0.6 + n * (h / 2 + 0.0015)
    out.append(beam(a, b, 0.008, 0.003, CY, 0.0))
    return out


def ram(p, q, r):
    """A hydraulic ram: a thick dark barrel over its first half, a chrome rod out of it, steel collars."""
    p, q = Vector(p), Vector(q)
    u = q - p
    out = [cyl(r, u.length * 0.55, frame(p + u * 0.275, u), CAB, 16, 0.002), rod(p + u * 0.5, q, r * 0.58, CHROME, 12)]
    if not GAME:
        out += [cyl(r * 1.15, 0.006, frame(p + u * 0.53, u), STEELD, 16, 0.001),
                cyl(r * 1.15, 0.006, frame(p + u * 0.03, u), STEELD, 16, 0.001)]
    return out


def tag(objs, part):
    """Name the arm's segment a part belongs to (custom property "part"), for the mining animation (z_drone_minage.py)."""
    objs = objs if isinstance(objs, list) else [objs]
    for o in objs:
        o["part"] = part
    return objs


for sx in (-1, 1):                          # the shoulder's cheeks on the seat
    ARM += tag(slab(sx * 0.032, sx * 0.05, [(-0.04, 0.222), (0.035, 0.222), (0.025, 0.252), (-0.03, 0.268)], RUSTY, 0.003), "seat")
ARM += tag(axle(SH, 0.026, 0.1), "boom1")
ARM += tag(girder(SH, EL, 0.058, 0.05, 0.012), "boom1")
ARM += tag(girder(EL, KN, 0.056, 0.046, 0.03), "boom2")
ARM += tag(axle(EL, 0.028, 0.09), "boom2")
ARM += tag(axle(KN, 0.03, 0.072), "fore")
# the boom's ram: from the seat's back up into the elbow's underside, on the bin's side
ARM += tag(ram(SH + Vector((0, 0.035, -0.004)), EL + Vector((0, 0.038, -0.018)), 0.012), "boom1")
# the forearm: a box down from the knuckle, then two thick chrome rams to the wrist
F1 = KN + (WR - KN) * 0.42
ARM += tag(girder(KN, F1, 0.054, 0.05, 0.01), "fore")
for sx in (-1, 1):
    ARM += tag(ram(F1 + Vector((sx * 0.015, 0, 0)), WR + Vector((sx * 0.015, 0, 0.012)), 0.011), "fore")
# the wrist: a rust block, its joint, a steel plate the jaws hang from
ARM += tag(box((0.056, 0.05, 0.04), at(WR.x, WR.y, WR.z), RUSTY, 0.004), "fore")
ARM += tag(axle(WR, 0.02, 0.07), "fore")
CC = Vector((0, -0.38, 0.305))               # the claw's head
# the claw turned some 45 degrees on its wrist (towards the 3/4 view) and tipped forward, its jaws open forward and down
A = Vector((math.cos(math.pi / 4), math.sin(math.pi / 4), 0))      # the way the jaws open
B = Vector((0, 0, 1)).cross(A)                                       # across a jaw
DN = Vector((0, 0, -1)) * math.cos(math.radians(30)) - B * math.sin(math.radians(30))
ARM += tag(solid([CC + A * v + B * u + Vector((0, 0, w)) for u in (-0.024, 0.024) for v, w in ((-0.034, 0.0), (0.034, 0.0), (-0.026, 0.022), (0.026, 0.022), (-0.022, -0.012), (0.022, -0.012))], RUSTY, 0.003), "fore")
ARM += tag(beam(WR + Vector((0, 0, -0.01)), CC + Vector((0, 0, 0.018)), 0.04, 0.03, RUSTY, 0.003), "fore")
JAW = []                                    # each jaw's pivot P0, for the animation


def bez(a, b, c, t):
    return a * (1 - t) ** 2 + b * 2 * t * (1 - t) + c * t * t


for d in (-1, 1):                           # two C jaws bowing out and hooking in, open: the gap shows between their points
    P0 = CC + A * d * 0.02 + DN * 0.006
    P1 = CC + A * d * 0.078 + DN * 0.045
    P2 = CC + A * d * 0.02 + DN * 0.086
    path = [bez(P0, P1, P2, k / 7) for k in range(8)]
    if GAME:                                # the game's: fewer, longer pieces down the jaw
        path = [path[k] for k in (0, 2, 4, 5, 6, 7)]
    JAW.append(P0)
    n0 = len(ARM)
    for i, (a, b) in enumerate(zip(path, path[1:])):
        f = i / 6
        ARM.append(beam(a, b + (b - a) * 0.25, 0.024 - 0.008 * f, 0.018 - 0.011 * f, RUSTY if i < 4 else STEELD, 0.003, B))
    for i in (() if GAME else (1, 3)):    # bolted cheek plates on the jaw's root
        for sy in (-1, 1):
            ARM.append(stud(path[i] + B * sy * 0.0155, B * sy, 0.0032))
    tip = path[-1] + (path[-1] - path[-2]).normalized() * 0.008
    side = (path[-1] - path[-2]).cross(B).normalized()
    ARM.append(solid([path[-2] + B * e * 0.011 + side * s * 0.004 for e in (-1, 1) for s in (-1, 1)] + [tip], STEELD, 0.0, "pointe"))
    # cyan lines along both faces of the jaw towards its point, a cyan cap on its pivot
    for sy in (-1, 1):
        a, b = path[2] + B * sy * 0.0145, path[-2] + B * sy * 0.011
        ARM.append(beam(a, b, 0.002, 0.005, CY, 0.0, B))
    ARM.append(cyl(0.011, 0.036, frame(P0, B), CAB, 14, 0.002))
    for sy in (() if GAME else (-1, 1)):
        ARM.append(cyl(0.005, 0.003, frame(P0 + B * sy * 0.019, B * sy), CY, 10, 0.0))
    tag(ARM[n0:], f"jaw{d}")

# the game's rig (backlog 170, the mining loop of z_drone_minage.py played by render/units.ts droneArm): the seat turns
# on the neck (ztourelle, about Z), the boom at the shoulder, elbow and knuckle (zepaule, zcoude, zpoignet, about X),
# each jaw on its pivot (zmors_0, zmors_1, about B: zaxe in its extras, glTF frame); the lump the claw carries
# (cargo_motte, shown from the bite to the drop); the load in the bin (cargo); the tracks' links (ztracks, ztread_*)
of = lambda t: [o for o in ARM if o.get("part") == t]
RIG = [("ztourelle", tuple(SH), None, of("seat")), ("zepaule", tuple(SH), "ztourelle", of("boom1")),
       ("zcoude", tuple(EL), "zepaule", of("boom2")), ("zpoignet", tuple(KN), "zcoude", of("fore")),
       ("cargo", (0.0, 0.19, 0.27), None, LOAD)]
RIG_EXTRAS = {}
for i, (d, p0) in enumerate(zip((-1, 1), JAW)):
    RIG.append((f"zmors_{i}", tuple(p0), "zpoignet", of(f"jaw{d}")))
    # the turn closing it, about B through its pivot: its point towards the other's (glTF frame: x, z, -y)
    RIG_EXTRAS[f"zmors_{i}"] = {"zaxe": [B.x * d, B.z * d, -B.y * d]}
if GAME:
    G0 = CC + DN * 0.07                     # the grip, between the jaws' points
    random.seed(5)
    LUMP = []
    for k in range(3):
        off = Vector((random.uniform(-0.012, 0.012), random.uniform(-0.012, 0.012), random.uniform(-0.01, 0.0)))
        dd = Vector((random.uniform(-0.5, 0.5), random.uniform(-0.5, 0.5), 1)).normalized()
        m, r, h = frame(G0 + off - Vector((0, 0, 0.012)), dd), random.uniform(0.011, 0.015), random.uniform(0.02, 0.03)
        pts = [m @ Vector((r * math.cos(a), r * math.sin(a), z)) for a in [k * math.pi / 3 for k in range(6)] for z in (0.0, h)]
        LUMP.append(solid(pts + [m @ Vector((0, 0, h + r))], ORE, 0.0, "motte"))
    RIG.append(("cargo_motte", tuple(G0), "zpoignet", LUMP))
    RIG.append(("ztracks", (0.0, 0.0, 0.0), None, []))
    RIG_EXTRAS["ztracks"] = {"zloop": [TY0, TY1, TR, TRL, TX]}
    for o in bpy.data.objects:                  # plain edges: the bevels' faces are a third of the model
        for md in [md for md in o.modifiers if md.type == "BEVEL"]:
            o.modifiers.remove(md)
    RIG_TURN = {}
    for side, links in enumerate(LINKS):
        for k, (o, c, a) in enumerate(links):
            RIG.append((f"ztread_{side}_{k}", c, "ztracks", [o]))
            RIG_TURN[f"ztread_{side}_{k}"] = a
done()
