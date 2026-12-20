"""The Z Centre K, built by hand after its game model (Meshy, backlog 170): on a grey slab with a rust pylon on each
side, a tall dark tower, a fluted bell slit with cyan, a band of team blue, a tapering neck to a cyan collar and a
spire whose antenna ends in a glowing cyan bracket; a lens on an arm at its front left; a block behind it and two
narrow towers on its right with orange windows and masts. 3 across, 4.47 high, as the model it replaces.
Usage: Blender -b --factory-startup -P tools/blender/z_centrek.py -- <texture dir> <out dir> [game=<dir>]
"""
import os

MODEL, BUDGET = "centrek", 24000
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())

# concept 1 (the user 19/12, « 3D actuelle., concept 1 »): the same tower, in dark riveted steel with rust plates,
# framed oval windows, pipes and vents, a plated slab with cyan strips and orange corner lamps
HALO = True
TOWER = riveted("tour_k", HULL_IMG, (0.72, 0.6, 0.52), 0.4)
RUSTP = riveted("plaque_k", "tuile-rouille-rivetee.png", (1.0, 0.95, 0.9), 0.8)
SLABM = riveted("dalle_k", STEEL_PLATES, (0.9, 0.9, 0.95), 0.4, metal=0.5)
FRAME = riveted("cadre_k", STEEL_PLATES, (1.5, 1.5, 1.55), 1.0, metal=0.6, rough=0.45)
LENS = plain("lentille", (0.45, 0.47, 0.5), metal=0.7, rough=0.3)
HAZARD = plain("danger_k", (0.75, 0.5, 0.05), rough=0.7)
FRONT = Vector((0, -1, 0))
SL = 0.1

# the slab, its dark rim, a cyan ring round the tower's foot, the four pylons
box((3.0, 3.0, SL), at(0, 0, SL / 2), SLABM, 0.02)
for a in range(4):
    r = Matrix.Rotation(a * math.pi / 2, 4, "Z")
    box((3.0, 0.08, 0.04), r @ at(0, -1.46, SL + 0.02), DARK, 0.006)
    box((0.42, 0.5, 0.3), r @ at(0, -1.22, SL + 0.15), RUSTP, 0.03)
    box((0.32, 0.3, 0.14), r @ at(0, -1.33, SL + 0.37), RUSTP, 0.02)
    for z in (SL + 0.03, SL + 0.27):  # steel bands round the crates
        box((0.44, 0.52, 0.03), r @ at(0, -1.22, z), FRAME, 0.006)
    box((0.34, 0.32, 0.025), r @ at(0, -1.33, SL + 0.43), FRAME, 0.005)
    for k in range(4):  # steps on the pylon's face
        box((0.3, 0.03, 0.02), r @ at(0, -1.47, SL + 0.06 + k * 0.06), DARK, 0.003)
    box((0.04, 0.012, 0.14), r @ at(0.16, -1.475, SL + 0.15), CYAN, 0.002)
ring(0.8, 0.02, at(0, 0, SL + 0.01), CYAN, 64)
for a in range(4):  # on the slab's rim two cyan strips a side, an orange lamp at each corner, vents in the deck
    r = Matrix.Rotation(a * math.pi / 2, 4, "Z")
    for x in (-0.75, 0.75):
        box((0.3, 0.014, 0.03), r @ at(x, -1.505, SL / 2), CYAN, 0.003)
    box((0.1, 0.1, 0.06), r @ at(1.4, -1.4, SL + 0.03), DARK, 0.01)
    box((0.06, 0.06, 0.05), r @ at(1.4, -1.4, SL + 0.08), ORANGE, 0.01)
    box((0.5, 0.18, 0.02), r @ at(-0.65, -1.05, SL + 0.005), DARK, 0.004)
    for j in range(5):
        box((0.46, 0.014, 0.02), r @ at(-0.65, -1.05 + (j - 2) * 0.032, SL + 0.012), STEEL, 0.002)
    for x in (-1.0, 0.0, 1.0):  # plate seams
        box((0.012, 2.9, 0.012), r @ at(x, 0, SL + 0.002), DARK, 0.0)

# the tower
BELL = [(0.74, SL), (0.74, SL + 0.12), (0.71, 0.6), (0.64, 1.2), (0.56, 1.7), (0.54, 1.84)]
NECK = [(0.5, 2.16), (0.46, 2.6), (0.38, 3.12)]
lathe(BELL + NECK + [(0.3, 3.14)], TOWER, 48, 0.0)
lathe([(0.58, 1.83), (0.6, 1.9), (0.6, 2.1), (0.56, 2.17)], BLUE, 48, 0.0)    # the band of team blue
lathe([(0.3, 3.1), (0.5, 3.14), (0.52, 3.32), (0.32, 3.36), (0.12, 3.62), (0.04, 3.66)], TOWER, 40, 0.0)  # collar, spire
rivet_ring((0, 0, 3.34), (0, 0, 1), 0.36, 20, 0.014)
for k in range(8):  # seams up the spire
    a = 2 * math.pi * k / 8
    rod((0.33 * math.cos(a), 0.33 * math.sin(a), 3.37), (0.1 * math.cos(a), 0.1 * math.sin(a), 3.63), 0.01, DARK, 6)
ring(0.5, 0.03, at(0, 0, 3.26), CYAN, 48)


def on_bell(prof, a, z, out=0.0):
    """A point on the profile prof at angle a (radians) and height z, pushed out by out."""
    for (r0, z0), (r1, z1) in zip(prof, prof[1:]):
        if z0 <= z <= z1:
            r = r0 + (r1 - r0) * (z - z0) / max(1e-6, z1 - z0)
            break
    return Vector(((r + out) * math.cos(a), (r + out) * math.sin(a), z))


for k in range(8):  # ribs down the bell and the neck, cyan slits between them
    a = 2 * math.pi * k / 8 + math.pi / 8
    pts = [on_bell(BELL, a, z, 0.03) for z in (SL + 0.05, 0.6, 1.2, 1.8)]
    for p, q in zip(pts, pts[1:]):
        rod(p, q, 0.06, TOWER, 10)
    rod(on_bell(NECK, a, 2.18, 0.0), on_bell(NECK, a, 3.08, 0.0), 0.035, TOWER, 8)
    b = a + math.pi / 8
    p, q = on_bell(BELL, b, 0.3, 0.005), on_bell(BELL, b, 1.3, 0.005)
    n = Vector((math.cos(b), math.sin(b), 0))
    m = frame((p + q) / 2, n, q - p)
    for sc, mat, dz in (((0.19, (q - p).length / 2 + 0.06, 0.05), FRAME, -0.01), ((0.15, (q - p).length / 2 + 0.02, 0.05), DARK, 0.0),
                        ((0.13, (q - p).length / 2, 0.06), CYAN, 0.012)):  # a steel frame, a dark rim, the lit glass
        bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=20, ring_count=12)
        o = bpy.context.object
        o.scale = sc
        finish(place(o, m @ Matrix.Translation((0, 0, dz))), mat, 0, True)
    for j in range(3):  # a few rows of rivets between the windows
        rivet(on_bell(BELL, a, 0.4 + j * 0.45, 0.065), Vector((math.cos(a), math.sin(a), 0)), 0.014)

# hatches and pipes on the neck, rust plates on the bell, a vent on the blue band, a hazard plate at the foot
for k in range(8):
    a = 2 * math.pi * k / 8
    n = Vector((math.cos(a), math.sin(a), 0))
    p = on_bell(NECK, a, 2.55, 0.0)
    box((0.22, 0.32 if k % 2 else 0.2, 0.05), frame(p, n), RUSTP if k % 2 else FRAME, 0.01)
    if k % 2 == 0:
        for j in range(3):
            box((0.16, 0.012, 0.02), frame(p + n * 0.026, n) @ Matrix.Translation((0, (j - 1) * 0.05, 0)), DARK, 0.002)
    else:
        box((0.07, 0.04, 0.03), frame(p + n * 0.03, n) @ Matrix.Translation((0, 0.08, 0)), CYAN, 0.003)
    rod(on_bell(NECK, a + 0.2, 2.2, 0.04), on_bell(NECK, a + 0.2, 3.0, 0.02), 0.018, PIPE, 8)
    p = on_bell(BELL, a, 1.5, 0.0)
    box((0.3, 0.28, 0.04), frame(p, n), RUSTP, 0.008)
p = on_bell([(0.6, 1.8), (0.6, 2.2)], -math.pi / 2, 2.0, 0.0)
box((0.26, 0.12, 0.04), frame(p, FRONT), DARK, 0.006)
for j in range(4):
    box((0.22, 0.012, 0.02), frame(p + FRONT * 0.022, FRONT) @ Matrix.Translation((0, (j - 1.5) * 0.026, 0)), STEEL, 0.002)
p = on_bell(BELL, -math.pi / 2, 0.22, 0.0)
for j in range(6):
    box((0.05, 0.12, 0.02), frame(p, FRONT) @ Matrix.Translation(((j - 2.5) * 0.05, 0, 0)) @ Matrix.Rotation(0.5, 4, "Z"),
        HAZARD if j % 2 == 0 else DARK, 0.002)

# the antenna: a mast, a crossbar with two knobs, a glowing bracket at the top
rod((0, 0, 3.6), (0, 0, 4.2), 0.025, STEEL, 8)
box((0.34, 0.03, 0.03), at(0, 0, 3.7), DARK, 0.005)
for sx in (-1, 1):
    ball(0.035, (sx * 0.18, 0, 3.7), DARK, 10)
box((0.08, 0.06, 0.12), at(0, 0, 4.0), DARK, 0.01)
for sx in (-1, 1):
    box((0.025, 0.025, 0.24), at(sx * 0.08, 0, 4.33), CYAN, 0.003)
box((0.18, 0.025, 0.025), at(0, 0, 4.45), CYAN, 0.003)
box((0.1, 0.02, 0.02), at(0, 0, 4.21), CYAN, 0.003)

# the lens on its arm, at the front left
c = Vector((-0.5, -0.45, 2.72))
nl = Vector((-0.55, -0.82, 0.12)).normalized()
rod(on_bell(NECK, math.atan2(c.y, c.x), 2.62, -0.05), c - nl * 0.04, 0.04, DARK, 8)
cyl(0.3, 0.05, frame(c, nl), DARK, 32, 0.008)
cyl(0.26, 0.03, frame(c + nl * 0.03, nl), LENS, 32, 0.004)
ring(0.27, 0.012, frame(c + nl * 0.035, nl), CYAN, 40)
rivet_ring(c + nl * 0.05, nl, 0.2, 10, 0.014)

# the block behind the tower, the two narrow towers on its right
box((1.4, 0.62, 2.1), at(0, 0.45, 1.05 + SL / 2), TOWER, 0.03)
box((1.44, 0.66, 0.06), at(0, 0.45, 2.17), DARK, 0.01)
for sx in (-1, 1):
    box((0.012, 0.3, 0.05), at(sx * 0.705, 0.45, 1.5), CYAN, 0.002)
    box((0.012, 0.3, 0.05), at(sx * 0.705, 0.45, 1.0), CYAN, 0.002)
for y, h in ((0.05, 2.3), (0.55, 2.62)):
    box((0.42, 0.42, h - SL), at(0.86, y, (h + SL) / 2), TOWER, 0.025)
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.3, radius2=0.04, depth=0.22, location=(0.86, y, h + 0.11), rotation=(0, 0, math.pi / 4))
    finish(bpy.context.object, DARK, 0.004)
    box((0.43, 0.43, 0.08), at(0.86, y, h - 0.35), CYAN, 0.004)
    for z in (0.8, 1.45):
        box((0.02, 0.16, 0.3), at(1.075, y, z), RUSTP, 0.004)
        box((0.16, 0.02, 0.3), at(0.86, y - 0.215, z), RUSTP, 0.004)
        for bx, by, w, d in ((1.085, y, 0.02, 0.2), (0.86, y - 0.225, 0.2, 0.02)):  # steel frames round the plates
            box((w, d, 0.02), at(bx, by, z + 0.16), FRAME, 0.002)
            box((w, d, 0.02), at(bx, by, z - 0.16), FRAME, 0.002)
    box((0.02, 0.22, 0.1), at(1.08, y, h - 0.55), DARK, 0.004)  # a vent under the cyan band
    box((0.04, 0.06, 0.06), at(1.09, y, h - 0.22), ORANGE, 0.004)
    rod((0.95, y + 0.1, h + 0.1), (0.95, y + 0.1, h + 0.55), 0.012, DARK, 6)
    ball(0.025, (0.95, y + 0.1, h + 0.57), ORANGE, 10)
    rod((1.09, y + 0.15, SL), (1.09, y + 0.15, h - 0.4), 0.016, PIPE, 8)  # a pipe down the outer face

done()
