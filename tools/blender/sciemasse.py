"""The Légionnaire's scie-masse (point 402, Scie d'assaut, board B2 chosen by the user 21/12): a forearm-length haft with
a small motorised circular saw at its end, its teeth glowing cyan. Held as the Légionnaire's other weapons are (models.ts
arm): along glTF +Z (Blender -Y) from the grip at the origin, the disc in the swing's plane (glTF YZ, thin along X), as
the old chainsaw blade (scie-meshy.glb, 1 m long, thin along X).
Usage: Blender -b --factory-startup -P tools/blender/sciemasse.py -- out.glb, then bash tools/meshy/compress.sh out.glb
"""
import math
import sys

import bmesh
import bpy

out = sys.argv[sys.argv.index("--") + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)

HAFT = 0.46  # the disc's axle from the grip: a forearm (the scie was 0.88)
DISC_R = 0.13  # the size of a head on board B2
TEETH = 18


def mat(name, rgb, metal, rough, glow=0.0, light=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    if glow:
        b.inputs["Emission Color"].default_value = (*(light or rgb), 1)
        b.inputs["Emission Strength"].default_value = glow
    return m


def obj(name, bm, m, smooth=False):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = smooth
    return o


def cyl(name, y0, y1, r, m, seg=12, r2=None):
    """A cylinder (or cone, r2) along Blender y, from y0 to y1."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=abs(y1 - y0))
    for q in bm.verts:
        q.co = (q.co.x, (y0 + y1) / 2 + q.co.z * (1 if y1 > y0 else -1), q.co.y)
    return obj(name, bm, m, smooth=True)


def axle(name, y, r, thick, m, seg=24):
    """A cylinder along Blender x (the disc's axle), centred at (0, y, 0)."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=thick)
    for q in bm.verts:
        q.co = (q.co.z, y + q.co.x, q.co.y)
    return obj(name, bm, m, smooth=True)


# painted, not metallic, as the scie and the scutum (Meshy, metalness 0), and in linear values: 0.34 is already a light
# grey on screen, and the game brightens human props by 1.4 (models.ts), so the whole saw read white at the game's size
steel = mat("steel", (0.03, 0.033, 0.038), 0.0, 0.65)  # board B2's dark steel disc: lighter read white-cyan in the teeth's glow
dark = mat("gunmetal", (0.05, 0.055, 0.062), 0.0, 0.6)
brass = mat("brass", (0.07, 0.045, 0.015), 0.0, 0.55)
grip = mat("grip", (0.02, 0.012, 0.008), 0.0, 0.8)
# a dark teal lit from within: a bright cyan base, lit by the sun and brightened, read white before it even glowed
# the cyan on the teeth, the hub and the cell alone, and held low: brighter, its bloom spilled over the whole disc and haft
cyan = mat("glow", (0.004, 0.04, 0.06), 0.0, 0.5, glow=1.1, light=(0.03, 0.55, 0.8))

y_disc = -HAFT
# the haft: a leather grip, a brass collar, a gunmetal shaft with a cyan cell, the motor housing at its end
cyl("grip", 0.07, -0.08, 0.018, grip)
cyl("pommel", 0.07, 0.095, 0.026, brass, r2=0.018)
cyl("collar", -0.08, -0.11, 0.026, brass)
cyl("shaft", -0.11, y_disc + 0.06, 0.019, dark)
cyl("cell", -0.19, -0.24, 0.021, cyan)
for y in (-0.185, -0.245):
    cyl("cellring", y + 0.008, y - 0.008, 0.026, brass)
axle("housing", y_disc, 0.05, 0.075, dark)
# the disc: a thin steel plate, cyan teeth round it, a brass hub on both faces
axle("disc", y_disc, DISC_R - 0.012, 0.012, steel, seg=48)
bm = bmesh.new()
for k in range(TEETH):
    a0 = 2 * math.pi * k / TEETH
    a1 = a0 + 2 * math.pi / TEETH
    pts = [(DISC_R - 0.014, a0), (DISC_R + 0.022, a0 + 0.15 * (a1 - a0)), (DISC_R - 0.014, a1)]
    for side in (-0.007, 0.007):
        vs = [bm.verts.new((side, y_disc + r * math.cos(a), r * math.sin(a))) for r, a in pts]
        bm.faces.new(vs if side > 0 else list(reversed(vs)))
obj("teeth", bm, cyan)
for x in (-0.04, 0.04):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.032, radius2=0.032, depth=0.012)
    for q in bm.verts:
        q.co = (q.co.z + x, y_disc + q.co.x, q.co.y)
    obj("hub", bm, brass, smooth=True)
axle("hubglow", y_disc, 0.012, 0.098, cyan)
# out of the props' rim light (models.ts arm): the disc's flat faces, seen edge-on by the high camera, went white whole
for o in bpy.context.scene.objects:
    o["noRim"] = True
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_extras=True)
