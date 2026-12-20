"""The Z Pod supérieur, the Pod evolved (the user 20/12, on the boards P3 then Q3: « On prend Q3, sans cyan, sous la forme
d'ailettes de refroidissement en biais, en lente rotation constante »): the Pod's own plinth unchanged, on it a tier of
dark steel cooling fins set slantwise round a dark drum (the node zfins, turned slowly by render/units.ts), a bearing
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
assert 'MODEL, BUDGET = "podsup"' in _src and f"CZ, SQ = 0.72, {_CZ}" in _src and "_here" in _src
exec(_src)

PH = H + 0.03  # the plinth's top

# the tier: a dark drum, a steel collar at its foot on the plinth, and round it the fins, each a riveted dark steel
# blade standing out from the drum and leaning 32° along the round (slantwise, as a cooler's louvres)
RF, NF, LEAN = 0.6, 26, math.radians(32)
VOID = plain("creux_podsup", (0.02, 0.02, 0.025), rough=0.8)  # the drum deep in shadow between the blades
cyl(RF - 0.11, TIER - PH + 0.04, at(0, 0, (PH + TIER) / 2), VOID, 30, 0.006)
cyl(RF + 0.04, 0.05, at(0, 0, PH + 0.02), FRAME, 40, 0.01)
rivet_ring((0, 0, PH + 0.03), (0, 0, 1), RF + 0.045, 20, 0.009)
FINS = []
fh = (TIER - PH - 0.05) / math.cos(LEAN)  # the blade's length along its lean, to span the tier
for k in range(NF):
    a = 2 * math.pi * k / NF
    out = Vector((math.cos(a), math.sin(a), 0))
    m = Matrix.Translation(out * (RF - 0.05) + Vector((0, 0, (PH + 0.05 + TIER) / 2)))
    m = m @ Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(LEAN, 4, "X")  # local X out from the axis, leaning about it
    FINS.append(box((0.13, 0.022, fh), m, FRAME, 0.004))
FINS.append(cyl(RF + 0.035, 0.025, at(0, 0, TIER - 0.012), DARK, 40, 0.006))  # a thin band binding the blades' tops
FINS.append(cyl(RF + 0.035, 0.025, at(0, 0, PH + 0.06), DARK, 40, 0.006))     # and their feet
MOVING = {"zfins": FINS}

# the bearing ring the dome sits on: a heavy steel race, a thin lit gap in it, bolted
cyl(RF + 0.05, RING_H, at(0, 0, TIER + RING_H / 2), FRAME, 48, 0.012)
ring(RF + 0.052, 0.008, at(0, 0, TIER + RING_H * 0.5), CYAN, 64)
rivet_ring((0, 0, TIER + RING_H), (0, 0, 1), RF + 0.02, 24, 0.009)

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
# the lit hatch, a dim glow of its own (the user 20/12: « Le halo du sommet du pod supérieur est trop intense »): at the
# cyan's strength it burnt white under the game's bloom
HATCH = plain("trappe_podsup", (0.05, 0.9, 0.85), glow=0.5)
OWN_GLOWS = {HATCH: ((0.04, 0.55, 0.52), 0.35)}
cyl(0.22, 0.012, at(0, 0, top + 0.024), HATCH, 6, 0.0)
for k in range(6):  # its honeycomb: six dark bars from the middle to its corners, a small hexagon round the middle
    a = 2 * math.pi * k / 6
    rod(Vector((0, 0, top + 0.032)), Vector((math.cos(a) * 0.22, math.sin(a) * 0.22, top + 0.032)), 0.007, DARK, 6, 0.0)
cyl(0.08, 0.012, at(0, 0, top + 0.032), DARK, 6, 0.0)

if bpy.context.scene.world is None:
    bpy.context.scene.world = bpy.data.worlds.new("monde")
bpy.context.scene.world.light_settings.distance = 0.12

done()
