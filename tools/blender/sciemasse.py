"""The Légionnaire's scie-masse (point 402, Scie d'assaut, board B2 chosen by the user 21/12), as drawn on the board
(the user 22/12: « reproduisant le plus fidèlement possible toutes les finesses de l'arme représentée en 2D »): a short
braided grip in the fist, a capped pommel with a cyan window behind it, a riveted motor block with a cyan slot and a vent
grille running to the hub, the hub a riveted ring round a segmented cyan crown and a domed cap, a plus-shaped bracket
riveted over a thin turned disc, hooked teeth glowing cyan round it. Its hub sits two disc radii from the fist, as on the
board. Held along glTF +Z (Blender -Y) from the grip at the origin, the disc in the swing's plane (glTF YZ, thin along X).
Usage: Blender -b --factory-startup -P tools/blender/sciemasse.py -- out.glb, then bash tools/meshy/compress.sh out.glb
"""
import math
import sys

import bmesh
import bpy

out = sys.argv[sys.argv.index("--") + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)

R0 = 0.105  # the disc's rim, where the teeth start
TIP = 0.015  # the teeth's height
HUB = -0.235  # the hub from the fist: about two radii, as on board B2
TEETH = 30
GROW = 1.35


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


def disc(name, x, r, thick, m, seg=32, r2=None):
    """A cylinder (or cone, r2 on the +x side) along Blender x, centred at (x, HUB, 0)."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=thick)
    for q in bm.verts:
        q.co = (x + q.co.z, HUB + q.co.x, q.co.y)
    return obj(name, bm, m, smooth=True)


def ring(name, x, r_in, r_out, thick, m, seg=32):
    """A flat washer along Blender x at the hub."""
    bm = bmesh.new()
    outer = bmesh.ops.create_circle(bm, segments=seg, radius=r_out)["verts"]
    inner = bmesh.ops.create_circle(bm, segments=seg, radius=r_in)["verts"]
    for i in range(seg):
        bm.faces.new((outer[i], outer[(i + 1) % seg], inner[(i + 1) % seg], inner[i]))
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=thick)
    mid = (min(q.co.z for q in bm.verts) + max(q.co.z for q in bm.verts)) / 2  # centred on x, whichever way it grew
    for q in bm.verts:
        q.co = (x + q.co.z - mid, HUB + q.co.x, q.co.y)
    return obj(name, bm, m, smooth=True)


def block(name, x0, x1, y0, y1, z0, z1, m):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for q in bm.verts:
        q.co = (x0 + (q.co.x + 0.5) * (x1 - x0), y0 + (q.co.y + 0.5) * (y1 - y0), z0 + (q.co.z + 0.5) * (z1 - z0))
    return obj(name, bm, m)


def flat(name, pts, x, thick, m):
    """A flat plate from a polygon in the disc's plane (y, z), thick along x round x."""
    bm = bmesh.new()
    vs = [bm.verts.new((x - thick / 2, y, z)) for y, z in pts]
    f = bm.faces.new(vs)
    bmesh.ops.extrude_face_region(bm, geom=[f])
    ext = [q for q in bm.verts if q not in vs]
    for q in ext:
        q.co.x += thick
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return obj(name, bm, m)


def polar(r, a):
    return (HUB + r * math.cos(a), r * math.sin(a))


# painted, not metallic (the scie and the scutum are Meshy's, metalness 0), in linear values (light ones read white at
# the game's size, human props brightened 1.4); dark matte steel as validated 21/12, a lighter turned steel for the disc
steel = mat("steel", (0.03, 0.033, 0.038), 0.0, 0.65)
turned = mat("turned", (0.075, 0.078, 0.082), 0.0, 0.45)
dark = mat("gunmetal", (0.045, 0.048, 0.054), 0.0, 0.6)
pale = mat("silver", (0.09, 0.092, 0.095), 0.0, 0.45)
brass = mat("brass", (0.07, 0.045, 0.015), 0.0, 0.55)
grip = mat("grip", (0.015, 0.012, 0.01), 0.0, 0.85)
slot = mat("slot", (0.004, 0.004, 0.005), 0.0, 0.9)
cyan = mat("glow", (0.004, 0.04, 0.06), 0.0, 0.5, glow=1.1, light=(0.03, 0.55, 0.8))

# the pommel behind the fist: two steel caps round a cyan window, four bars across it
cyl("pommelcap", 0.045, 0.057, 0.027, dark, seg=16)
cyl("pommelcap", 0.079, 0.093, 0.027, dark, seg=16, r2=0.022)
cyl("pommelglass", 0.057, 0.079, 0.023, cyan, seg=16)
for k in range(4):
    a = math.pi / 4 + k * math.pi / 2
    cx, cz = 0.0245 * math.cos(a), 0.0245 * math.sin(a)
    block("pommelbar", cx - 0.004, cx + 0.004, 0.056, 0.08, cz - 0.004, cz + 0.004, dark)
# the braided grip in the fist, a ferrule flaring into the motor block
cyl("grip", 0.045, -0.05, 0.0185, grip, seg=10)
for y in (0.03, 0.01, -0.01, -0.03):
    cyl("braid", y + 0.004, y - 0.004, 0.0195, slot, seg=10)
cyl("ferrule", -0.05, -0.062, 0.022, dark, seg=16)
cyl("ferrule", -0.062, -0.08, 0.024, steel, seg=16, r2=0.03)
# the motor block, from the ferrule to the hub: a cyan slot above, a vent grille below, on both faces
y0, y1 = -0.08, HUB + 0.064
block("motor", -0.026, 0.026, y0, y1, -0.03, 0.03, steel)
block("motorspine", -0.02, 0.02, y0, y1, 0.03, 0.038, dark)
block("motorbelly", -0.02, 0.02, y0 - 0.01, y1, -0.038, -0.03, dark)
for side in (-1, 1):
    xs = side * 0.026
    block("cyanslot", xs - 0.003, xs + 0.003, -0.105, -0.165, -0.02, -0.008, cyan)
    for k in range(4):
        y = -0.11 - k * 0.014
        block("vent", xs - 0.003, xs + 0.003, y, y - 0.008, 0.0, 0.022, slot)
    for y in (-0.097, -0.178):
        for z in (0.022, -0.024):
            disc("rivet", 0, 0.0035, 0.004, brass, seg=6).location = (xs, y - HUB, z)
# the disc: thin, turned, a cyan rim under hooked teeth
disc("disc", 0, R0, 0.008, turned, seg=64)
for r in (0.064, 0.074, 0.088):
    ring("turning", 0, r, r + 0.0025, 0.011, slot, seg=64)
ring("rim", 0, R0 - 0.008, R0 + 0.002, 0.01, cyan, seg=64)
w = 2 * math.pi / TEETH
for k in range(TEETH):
    a = k * w
    prof = [(R0 - 0.004, 0), (R0 + 0.001, 0.06), (R0 + 0.004, 0.25), (R0 + 0.008, 0.5), (R0 + 0.012, 0.72), (R0 + TIP, 0.9), (R0 + 0.01, 0.9), (R0 + 0.004, 0.92), (R0, 0.95), (R0 - 0.004, 1)]  # a hooked tooth, its round gullet
    flat("tooth", [polar(r, a + f * w) for r, f in prof], 0, 0.01, cyan)
# the hub on both faces: a riveted steel ring, a segmented cyan crown inside it, a domed cap
for side in (-1, 1):
    x = side * 0.008
    ring("hubring", x + side * 0.006, 0.044, 0.062, 0.012, steel, seg=32)
    for k in range(12):
        b = 2 * math.pi * k / 12
        disc("hubrivet", x + side * 0.012, 0.004, 0.004, brass, seg=6).location = (0, 0.054 * math.cos(b), 0.054 * math.sin(b))
    for k in range(20):
        b = 2 * math.pi * (k + 0.5) / 20
        seg = [polar(r, b + f) for r, f in ((0.031, -0.09), (0.042, -0.08), (0.042, 0.08), (0.031, 0.09))]
        flat("crown", seg, x + side * 0.004, 0.006, cyan)
    ring("crownbed", x + side * 0.002, 0.026, 0.045, 0.004, slot, seg=32)
    disc("cap", x + side * 0.012, 0.028 if side > 0 else 0.012, 0.016, pale, seg=24, r2=0.012 if side > 0 else 0.028)
    # the plus-shaped bracket over the disc, its arm toward the fist under the motor block
    for k in range(4):
        b = k * math.pi / 2
        c, s = math.cos(b), math.sin(b)
        pts = []
        for r, half in ((0.058, 0.013), (R0 - 0.016, 0.02), (R0 - 0.008, 0.016)):
            pts.append((r, half))
        poly = [(HUB + r * c - h * s, r * s + h * c) for r, h in pts] + [(HUB + r * c + h * s, r * s - h * c) for r, h in reversed(pts)]
        flat("bracket", poly, x + side * 0.003, 0.006, dark)
        rr = R0 - 0.022
        disc("bracketrivet", 0, 0.004, 0.004, brass, seg=6).location = (x + side * 0.007, rr * c, rr * s)
# one mesh a material: the game brightens a human prop's colour once a mesh (models.ts, × 1.4), so a material shared by
# eighty pieces was brightened eighty times and the saw blazed white
for m in bpy.data.materials:
    parts = [o for o in bpy.context.scene.objects if o.type == "MESH" and o.data.materials[0] == m]
    if len(parts) < 2:
        continue
    for o in bpy.context.scene.objects:
        o.select_set(o in parts)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    parts[0].name = m.name
# drawn at the fist's scale above, then the whole saw grown to the board's size against the body: its disc a little wider
# than the Légionnaire's head (the user 22/12, its first cut read small in the fist)
for o in bpy.context.scene.objects:
    o.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for o in bpy.context.scene.objects:
    o.data.transform(__import__("mathutils").Matrix.Scale(GROW, 4))
# out of the props' rim light (models.ts arm): the disc's flat faces, seen edge-on by the high camera, went white whole
for o in bpy.context.scene.objects:
    o["noRim"] = True
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_extras=True)
