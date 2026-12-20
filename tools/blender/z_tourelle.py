"""The Z Tourelle, built by hand after its chosen 2D (Pod concept B, the tower kept alone: xcraft-sources-3d/2d/
tourelle-meshy/tour-seule-1.jpg), as the Assimilateur was (the user 20/12: « retrouver son modèle 2D et le refaire sous
blender »). A faceted rust tower on an eight-sided steel foot: a door and a lit screen low, a steel collar and a
hazard band, a narrower shaft with cyan slits, a skirt of grey plates and a riveted copper band, a flared crown with a
railed deck and red lamps; on it the gun, a rounded armoured head with twin barrels, its own node zturret (it turns
to its foe, render/units.ts). On the front (-Y here, glTF +Z) the socket the Pod's arm plugs into (the user 20/12:
« la tourelle a une excroissance qui est faite pour brancher le bras »): a box out of the shaft, its open mouth lit
cyan inside, at z 1.06 (render/units.ts TOWER_PORT). 2.36 high, about the TRELLIS model it replaces.
Usage: Blender -b --factory-startup -P tools/blender/z_tourelle.py -- <texture dir> <out dir> [game=<dir>]
"""
import os

MODEL, BUDGET = "tourelle", 14000
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "z_kit.py")).read())

HALO = True
# the 2D's dark red-brown rust, smooth (the user 20/12: « les couleurs changent un peu en jeu par rapport au 2D »): the
# hull was tinted bright orange and the bake graded up, so it read orange and grainy under the game's sun
GRADE = (1.0, 1.05, 0.0)
SHELL = riveted("coque_tourelle", HULL_IMG, (0.82, 0.5, 0.4), 0.9)
COPPER = riveted("cuivre_tourelle", COPPER_IMG, (1.0, 0.92, 0.85), 2.0, metal=0.55, rough=0.45)
YELLOW = plain("jaune_danger", (0.85, 0.62, 0.04), metal=0.2, rough=0.55)
BLACK = plain("noir_danger", (0.04, 0.04, 0.04), metal=0.2, rough=0.6)
RED = plain("lampe_rouge", (1.0, 0.04, 0.02), glow=1.0)
# the shaft's slits in the player's colour (the user 20/12: « faire de ces bandes des couleurs joueurs plutôt que du
# cyan »): exported as team_glow, which render/models.ts dyes per seat
TEAM = plain("team", (0.1, 0.3, 1.0), glow=1.0)
OWN_GLOWS = {RED: ((1.0, 0.05, 0.03), 1.0), TEAM: ((0.1, 0.3, 1.0), 1.0)}
FRONT = Vector((0, -1, 0))
SIDES = 12
PH = -math.pi / 2 + math.pi / SIDES  # a flat side to the front
PORT_Z = 1.06

# the foot: an eight-sided steel skirt, sloped
lathe([(0.52, 0.0), (0.52, 0.05), (0.47, 0.13), (0.42, 0.15)], DARK, 8, 0.0, False, (1, 1), math.pi / 8)
# the lower body, faceted, slightly tapered, rust plates
lathe([(0.43, 0.13), (0.42, 0.5), (0.39, 0.84)], SHELL, SIDES, 0.0, False, (1, 1), PH)
for k in range(SIDES):  # dark seams on the facets' edges
    a = PH + 2 * math.pi * k / SIDES
    rod((0.43 * math.cos(a), 0.43 * math.sin(a), 0.15), (0.392 * math.cos(a), 0.392 * math.sin(a), 0.82), 0.009, DARK, 6)
# grey buttresses round the foot
for k in range(6):
    a = PH + math.pi / 6 + 2 * math.pi * k / 6
    d = Vector((math.cos(a), math.sin(a), 0))
    box((0.12, 0.22, 0.09), frame(d * 0.43 + Vector((0, 0, 0.2)), d), DARK, 0.015)
# the door and the lit screen above it, a quarter turn from the socket (as on the 2D, beside it)
SIDE = Vector((1, 0, 0))
box((0.04, 0.24, 0.3), at(0.42, 0, 0.3), DARK, 0.01)
box((0.02, 0.18, 0.25), at(0.44, 0, 0.29), BLACK, 0.004)
box((0.02, 0.16, 0.015), at(0.445, 0, 0.17), CYAN, 0.002)
box((0.04, 0.22, 0.17), at(0.405, 0, 0.6), DARK, 0.01)
box((0.02, 0.17, 0.12), at(0.425, 0, 0.6), CYAN, 0.003)
for a in (math.radians(140), math.radians(-150), math.radians(60)):  # cyan slits round the lower body
    d = Vector((math.cos(a), math.sin(a), 0))
    box((0.03, 0.24, 0.012), frame(d * 0.415 + Vector((0, 0, 0.47)), d), TEAM, 0.002)

# the steel collar and the hazard band
cyl(0.425, 0.07, at(0, 0, 0.87), DARK, 32, 0.01)
lathe([(0.4, 0.9), (0.405, 0.905), (0.405, 0.985), (0.4, 0.99)], BLACK, 48, 0.0, True)


def stripes(r, z0, z1, n, mat, steps=4):
    """Yellow stripes wrapped on the band (the user 20/12: « refaire mieux la bande d'alerte »): n parallelograms laid
    on the cylinder itself, at 45 degrees, as wide as the black between them, each bent round in steps."""
    import bmesh
    bm = bmesh.new()
    w = math.pi / n                      # half a period: yellow, then black
    lean = (z1 - z0) / r                 # 45 degrees on the surface
    for k in range(n):
        a0 = 2 * math.pi * k / n
        lo = [bm.verts.new((r * math.cos(a0 + w * i / steps), r * math.sin(a0 + w * i / steps), z0)) for i in range(steps + 1)]
        hi = [bm.verts.new((r * math.cos(a0 + lean + w * i / steps), r * math.sin(a0 + lean + w * i / steps), z1)) for i in range(steps + 1)]
        for i in range(steps):
            bm.faces.new((lo[i], lo[i + 1], hi[i + 1], hi[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new("stripes")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("stripes", me)
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    return finish(o, mat, 0.0, True)


stripes(0.4075, 0.91, 0.98, 18, YELLOW)
cyl(0.39, 0.05, at(0, 0, 1.01), DARK, 32, 0.008)

# the upper shaft, narrower, rust plates
lathe([(0.35, 1.03), (0.34, 1.45), (0.335, 1.62)], SHELL, SIDES, 0.0, False, (1, 1), PH)
for k in range(SIDES):
    a = PH + 2 * math.pi * k / SIDES
    rod((0.35 * math.cos(a), 0.35 * math.sin(a), 1.04), (0.336 * math.cos(a), 0.336 * math.sin(a), 1.44), 0.008, DARK, 6)
for a in (math.radians(30), math.radians(150), math.radians(90), math.radians(-30), math.radians(-150)):
    d = Vector((math.cos(a), math.sin(a), 0))
    box((0.028, 0.3, 0.012), frame(d * 0.35 + Vector((0, 0, 1.24)), d), TEAM, 0.002)
# a skirt of grey plates hung round it, each a little splayed
for k in range(SIDES):
    a = PH + 2 * math.pi * (k + 0.5) / SIDES
    d = Vector((math.cos(a), math.sin(a), 0))
    m = frame(d * 0.36 + Vector((0, 0, 1.5)), d) @ Matrix.Rotation(-0.18, 4, "X")
    box((0.19, 0.17, 0.03), m, STEEL, 0.01)
# the riveted copper band
cyl(0.355, 0.08, at(0, 0, 1.64), COPPER, 32, 0.008)
rivet_ring(Vector((0, 0, 1.64)), Vector((0, 0, 1)), 0.358, 18, 0.012)

# the flared crown, its deck, a rail round it, red lamps on its rim
lathe([(0.34, 1.68), (0.37, 1.76), (0.47, 1.9), (0.48, 1.97), (0.0, 1.97)], SHELL, SIDES, 0.0, False, (1, 1), PH)
cyl(0.49, 0.04, at(0, 0, 1.97), DARK, 40, 0.008)
rivet_ring(Vector((0, 0, 1.93)), Vector((0, 0, 1)), 0.476, 20, 0.012)
for k in range(16):
    a = 2 * math.pi * k / 16
    rod((0.45 * math.cos(a), 0.45 * math.sin(a), 1.99), (0.45 * math.cos(a), 0.45 * math.sin(a), 2.11), 0.008, DARK, 6)
ring(0.45, 0.009, at(0, 0, 2.11), DARK, 48)
ring(0.45, 0.007, at(0, 0, 2.05), DARK, 48)
for k in range(6):
    a = math.pi / 6 + 2 * math.pi * k / 6
    p = Vector((0.47 * math.cos(a), 0.47 * math.sin(a), 2.0))
    cyl(0.022, 0.02, at(*p), DARK, 12, 0.003)
    ball(0.02, (p.x, p.y, p.z + 0.02), RED, 10)

# the gun's ring on the deck (fixed), cyan lit
cyl(0.24, 0.05, at(0, 0, 2.015), DARK, 32, 0.008)
ring(0.205, 0.012, at(0, 0, 2.045), CYAN, 40)

# the gun: its own node, turning about the tower's axis; barrels to the front
GUN = []
GUN.append(cyl(0.17, 0.07, at(0, 0, 2.075), DARK, 28, 0.01))
GUN.append(ball(0.23, (0, 0.03, 2.21), DARK, 24, (0.95, 1.1, 0.68)))       # the rounded armoured head
GUN.append(ball(0.17, (0, 0.06, 2.3), STEEL, 20, (1.0, 1.1, 0.5)))          # its riveted cowl
GUN.append(cyl(0.11, 0.1, frame((0, -0.2, 2.19), FRONT), STEEL, 20, 0.015))  # the mantlet
for x in (-0.07, 0.07):
    GUN.append(rod(Vector((x, -0.22, 2.19)), Vector((x, -0.7, 2.19)), 0.036, DARK, 12))
    GUN.append(rod(Vector((x, -0.25, 2.19)), Vector((x, -0.4, 2.19)), 0.05, STEEL, 12))
    GUN.append(rod(Vector((x, -0.62, 2.19)), Vector((x, -0.71, 2.19)), 0.044, DARK, 12))
MOVING = {"zturret": GUN}

# the socket for the Pod's arm: a box out of the shaft's front, its mouth framed, lit cyan deep inside
for sz in (-1, 1):                                                            # rust walls, as the tower, round a hollow
    box((0.38, 0.4, 0.06), at(0, -0.45, PORT_Z + sz * 0.18), SHELL, 0.02)
for sx in (-1, 1):
    box((0.06, 0.4, 0.3), at(sx * 0.16, -0.45, PORT_Z), SHELL, 0.02)
for sx in (-1, 1):                                                            # the mouth's frame, four bars
    box((0.05, 0.05, 0.42), at(sx * 0.175, -0.665, PORT_Z), DARK, 0.01)
for sz in (-1, 1):
    box((0.4, 0.05, 0.05), at(0, -0.665, PORT_Z + sz * 0.185), DARK, 0.01)
# no light inside: a hollow going dark towards its back (the user 20/12: « laisser un creux vers le sombre »), matte so
# the sun does not grey it, its back short of the shaft (deeper, the tower's own band showed through it)
for i, (y, rgb) in enumerate(((-0.62, (0.03, 0.026, 0.024)), (-0.54, (0.008, 0.007, 0.007)))):
    lin = plain(f"creux_{i}", rgb, metal=0.0, rough=1.0)
    for sz in (-1, 1):
        box((0.26, 0.08, 0.02), at(0, y, PORT_Z + sz * 0.14), lin, 0.0)
    for sx in (-1, 1):
        box((0.02, 0.08, 0.3), at(sx * 0.12, y, PORT_Z), lin, 0.0)
box((0.28, 0.05, 0.3), at(0, -0.49, PORT_Z), plain("creux_fond", (0.0, 0.0, 0.0), metal=0.0, rough=1.0), 0.0)  # its back
for sx in (-1, 1):
    for z in (PORT_Z - 0.17, PORT_Z + 0.17):
        rivet(Vector((sx * 0.2, -0.665, z)), FRONT, 0.014)
box((0.4, 0.4, 0.04), at(0, -0.47, PORT_Z + 0.23), DARK, 0.012)              # its cap
box((0.3, 0.3, 0.05), at(0, -0.44, PORT_Z - 0.235), DARK, 0.012)             # and the brace under it

done()
