"""The Z Balise de vacarme, built by hand after its game model (Meshy, backlog 170): a rust capsule on four lander
legs, a band of team blue round it, cyan slits, a little window, a lens and a whip aerial; on a neck, a dark hub with
a cyan eye and four flared rust horns, two out to the sides and two up. The hub and horns are their own node,
vacarmeHorns, its origin on the beacon's axis: render/zfx.ts spinHorns turns it. 1.15 across, 1.39 high, as the
model it replaces.
Usage: Blender -b --factory-startup -P tools/blender/z_vacarme.py -- <texture dir> <out dir> [game=<dir>]
"""
import os

MODEL, BUDGET = "vacarme", 14000
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())



# « Texture et peinture à revoir » (the user 19/12): the Assimilateur's textures, ochre hull, copper horns
HALO = True
SHELL = riveted("coque_vacarme", HULL_IMG, (1.35, 1.15, 0.8), 0.7)
HORN = riveted("pavillon", COPPER_IMG, (1.0, 0.95, 0.9), 2.5, metal=0.55, rough=0.45)
LEG = riveted("pattes_vacarme", STEEL_PLATES, (0.9, 0.9, 0.95), 1.2, metal=0.5)
FRONT = Vector((0, -1, 0))
HUBZ = 1.07

# the capsule: ten flat sides, tapered top and bottom
SIDES = 10
PH = -math.pi / 2 + math.pi / SIDES  # a flat side to the front
lathe([(0.12, 0.22), (0.22, 0.26), (0.27, 0.33), (0.275, 0.62), (0.26, 0.8), (0.2, 0.87), (0.1, 0.89)], SHELL, SIDES, 0.0, False, (1, 1), PH)
lathe([(0.275, 0.47), (0.282, 0.49), (0.282, 0.55), (0.275, 0.57)], BLUE, SIDES, 0.0, False, (1, 1), PH)        # the team band
for k in range(SIDES):  # dark seams on the edges
    a = PH + 2 * math.pi * k / SIDES
    rod((0.262 * math.cos(a), 0.262 * math.sin(a), 0.4), (0.272 * math.cos(a), 0.272 * math.sin(a), 0.62), 0.008, DARK, 6)
    rivet(Vector((0.272 * math.cos(a + 0.3), 0.272 * math.sin(a + 0.3), 0.66)), Vector((math.cos(a + 0.3), math.sin(a + 0.3), 0)), 0.01)
for x in (-0.05, 0.05):  # cyan slits in front
    box((0.03, 0.012, 0.11), at(x, -0.266, 0.39), CYAN, 0.003)
box((0.1, 0.02, 0.1), at(-0.08, -0.262, 0.7), DARK, 0.008)          # the window
box((0.07, 0.012, 0.07), at(-0.08, -0.272, 0.7), BLUE, 0.003)
cyl(0.05, 0.05, frame((0.14, -0.24, 0.72), Vector((0.4, -1, 0))), DARK, 20, 0.006)  # the lens
cyl(0.03, 0.02, frame((0.152, -0.27, 0.72), Vector((0.4, -1, 0))), STEEL, 16, 0.003)
for sx in (-1, 1):                                                   # two whip aerials at the back corners
    ax = Vector((sx * 0.19, 0.19, 0.5))
    rod(ax, ax + Vector((sx * 0.05, 0.05, 0.36)), 0.009, DARK, 6)
    bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.02, radius2=0.0, depth=0.05, location=ax + Vector((sx * 0.055, 0.055, 0.39)))
    finish(bpy.context.object, DARK, 0.0)

# five broad legs as the original's (the user 19/12: wider, closer to it): back, both sides, both front corners;
# a heavy hip block, a thick strut out to a jointed knee, a thick shin down to a wide eight-sided pad, a brace
for ang, reach in ((90, 0.44), (0, 0.49), (180, 0.49), (-45, 0.54), (-135, 0.54)):
    d = Vector((math.cos(math.radians(ang)), math.sin(math.radians(ang)), 0))
    hip = Vector((0, 0, 0.48)) + d * 0.25
    knee = Vector((0, 0, 0.22)) + d * (reach - 0.05)
    foot = Vector((0, 0, 0.07)) + d * reach
    box((0.08, 0.08, 0.1), frame(hip, d), DARK, 0.012)
    rod(hip, knee, 0.034, LEG, 8)
    cyl(0.046, 0.075, frame(knee, Vector((-d.y, d.x, 0))), DARK, 12, 0.008)
    rod(knee, foot, 0.03, LEG, 8)
    rod(Vector((0, 0, 0.3)) + d * 0.23, knee, 0.024, LEG, 6)
    cyl(0.07, 0.07, at(*(foot + Vector((0, 0, 0.0)))), DARK, 8, 0.01)
    cyl(0.095, 0.04, at(*(foot - Vector((0, 0, 0.05)))), DARK, 8, 0.012)
    cyl(0.06, 0.012, at(*(foot - Vector((0, 0, 0.026)))), LEG, 8, 0.004)

# the neck, then the turning head
cyl(0.1, 0.06, at(0, 0, 0.9), DARK, 24, 0.01)
cyl(0.075, 0.08, at(0, 0, 0.96), LEG, 20, 0.008)
HEAD = []
HEAD.append(ball(0.12, (0, 0, HUBZ), DARK, 24))
HEAD.append(cyl(0.065, 0.03, frame((0, -0.115, HUBZ), FRONT), DARK, 24, 0.004))
eye = ball(0.05, (0, -0.118, HUBZ), CYAN, 16, (1, 0.55, 1))


def horn(direction, length, r0, r1):
    """A hollow flared horn from the hub along direction (the user 19/12: « Les hauts parleurs doivent être creux »):
    a thin spun shell from its neck to a rolled lip, open at its end, a dark driver deep in its throat."""
    d = Vector(direction).normalized()
    p0 = Vector((0, 0, HUBZ)) + d * 0.08
    t = 0.012
    prof = [(0.0, 0.0), (r0, 0.0)]
    for k in range(1, 7):  # an exponential flare
        f = k / 6
        prof.append((r0 + (r1 - r0) * f ** 2.2, length * f))
    prof += [(r1 + 0.012, length + 0.004), (r1 - t, length + 0.002)]
    for k in range(6, 0, -1):
        f = k / 6
        prof.append((max(0.012, r0 - t + (r1 - r0) * f ** 2.2), length * f - 0.004))
    prof.append((0.0, 0.03))
    o = lathe(prof, HORN, 28, 0.0, True)
    o.matrix_world = frame(p0, d)
    HEAD.append(o)
    HEAD.append(cyl(r0 * 0.75, 0.01, frame(p0 + d * 0.04, d), DARK, 20, 0.0))  # the driver in the throat


for sx in (-1, 1):
    horn((sx, -0.25, -0.08), 0.16, 0.05, 0.125)
    horn((sx * 0.5, 0.25, 0.83), 0.19, 0.05, 0.135)
MOVING = {"vacarmeHorns": HEAD}

done()
