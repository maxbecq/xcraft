"""Still steps of a Z unit made on the Plate-forme, for point 432 (Adrien: « l'unité créée doit apparaître sur la
plateforme et en descendre lorsqu'elle est prête plutôt que d'apparaître d'un coup à côté »): mock-ups to choose a way
from, not the game's render.

Each step is one picture: the Plate-forme, the unit at a place on it or on its ramp, and one of these looks:
  solid        the unit as it is
  cut:<p>      built from the deck up to <p> (0..1), a cyan line at the height laid (the game's assemble today)
  holo:<p>     a cyan hologram that thickens into the unit (<p> 0..1), in sliding bands, as the Déphasage
  lift:<d>     the unit <d> below the deck, rising through an open hatch at the deck's middle
  hatch:<o>    the hatch open by <o> (0..1), the unit solid on it
  open:<o>     the hatch open by <o>, nothing on it yet
Usage: blender -b --factory-startup -P tools/blender/z_plateforme_etapes.py -- <plateforme.glb> <unit.glb> <out dir>
       <name>=<look>@<along> ...   (<along>: 0 the deck's middle, 1 the ramp's foot, 1.4 off on the ground)
Writes <out>/<name>.png, and <name>-holo.png (the hologram alone, for tools/blender/z_plateforme_planche.py).
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
plat_src, unit_src, out = argv[:3]
steps = [a.split("=") for a in argv[3:]]
os.makedirs(out, exist_ok=True)
UNIT_SCALE = 1.65  # src/render/units.ts

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


def load(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


plat = [o for o in load(plat_src) if o.type == "MESH"]
unit_all = load(unit_src)
unit_root = bpy.data.objects.new("unit", None)
sc.collection.objects.link(unit_root)
for o in unit_all:
    if o.parent is None:
        o.parent = unit_root
unit_root.scale = (UNIT_SCALE,) * 3
unit = [o for o in unit_all if o.type == "MESH"]
bpy.context.view_layer.update()

# the deck's height and the ramp's run, felt with rays along the ramp's axis (the model's -y here, glTF's +z)
for o in unit:
    o.hide_set(True)
deps = bpy.context.evaluated_depsgraph_get()


def floor(y):
    hit, loc, *_ = sc.ray_cast(deps, Vector((0, y, 5)), Vector((0, 0, -1)))
    return loc.z if hit else 0.0


DECK = floor(-0.6)  # a bare spot of the deck, clear of its studs and of the arm hanging over its middle
ys = [-0.3 - i * 0.02 for i in range(120)]
zs = [floor(y) for y in ys]
edge = next(y for y, z in zip(ys, zs) if z < DECK - 0.02)
foot = next(y for y, z in zip(ys, zs) if y < edge and z < 0.01)
print("DECK", round(DECK, 3), "EDGE", round(edge, 3), "FOOT", round(foot, 3))
for o in unit:
    o.hide_set(False)

ground = bpy.data.meshes.new("sol")
bm = bmesh.new()
bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=30)
bm.to_mesh(ground)
g = bpy.data.objects.new("sol", ground)
sc.collection.objects.link(g)
gm = bpy.data.materials.new("sol")
gm.use_nodes = True
gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.5, 0.4, 0.28, 1)
ground.materials.append(gm)


def emit(name, rgb, strength):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*rgb, 1)
    p.inputs["Emission Color"].default_value = (*rgb, 1)
    p.inputs["Emission Strength"].default_value = strength
    return m


CYAN = emit("cyan", (0.35, 0.95, 1.0), 6)
DARK = bpy.data.materials.new("puits")
DARK.use_nodes = True
DARK.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.02, 0.025, 0.03, 1)


def box(name, lo, hi, mat):
    me = bpy.data.meshes.new(name)
    b = bmesh.new()
    bmesh.ops.create_cube(b, size=1)
    for v in b.verts:
        v.co = Vector([lo[i] + (v.co[i] + 0.5) * (hi[i] - lo[i]) for i in range(3)])
    b.to_mesh(me)
    o = bpy.data.objects.new(name, me)
    sc.collection.objects.link(o)
    me.materials.append(mat)
    return o


# the hatch: a square hole through the deck and the ground, a dark shaft under it, a cyan frame round its mouth
H = 0.82  # wide enough for a Quadripode's splayed legs
hatch_objs = []
holed = {}  # name: (whole mesh, holed mesh)


def make_hatch():
    # the deck and the ground holed by hand (a boolean tears the glTF's open meshes): cut along the square's four
    # sides, then the faces inside it and above the shaft's floor taken off; swapped in for the hatch's steps only
    for o in [o for o in plat if not o.name.startswith(("bras", "avant"))] + [g]:
        b = bmesh.new()
        b.from_mesh(o.data)
        b.transform(o.matrix_world)
        for co, no in (((-H, 0, 0), (1, 0, 0)), ((H, 0, 0), (1, 0, 0)), ((0, MID - H, 0), (0, 1, 0)), ((0, MID + H, 0), (0, 1, 0))):
            bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], plane_co=co, plane_no=no)
        inside = [f for f in b.faces if abs(f.calc_center_median().x) < H - 1e-4 and abs(f.calc_center_median().y - MID) < H - 1e-4 and f.calc_center_median().z > -0.05]
        bmesh.ops.delete(b, geom=inside, context="FACES")
        b.transform(o.matrix_world.inverted())
        holed[o.name] = (o.data, bpy.data.meshes.new(o.name + "-trou"))
        b.to_mesh(holed[o.name][1])
        for m in o.data.materials:
            holed[o.name][1].materials.append(m)
    shaft = box("puits", (-H, MID - H, -1.6), (H, MID + H, DECK - 0.01), DARK)
    bs = bmesh.new()
    bs.from_mesh(shaft.data)
    bmesh.ops.delete(bs, geom=[f for f in bs.faces if f.normal.z > 0.5], context="FACES")
    bs.to_mesh(shaft.data)
    t = 0.035
    frame = [box("cadre", (-H - t, MID - H - t, DECK), (H + t, MID - H, DECK + 0.02), CYAN),
             box("cadre", (-H - t, MID + H, DECK), (H + t, MID + H + t, DECK + 0.02), CYAN),
             box("cadre", (-H - t, MID - H, DECK), (-H, MID + H, DECK + 0.02), CYAN),
             box("cadre", (H, MID - H, DECK), (H + t, MID + H, DECK + 0.02), CYAN)]
    # the two leaves, folding back to either side as the hatch opens
    leaves = [box("battant", (-H, MID - H, DECK - 0.02), (0, MID + H, DECK), DARK), box("battant", (0, MID - H, DECK - 0.02), (H, MID + H, DECK), DARK)]
    steel = bpy.data.materials.new("battant")
    steel.use_nodes = True
    bsdf = steel.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.3, 0.31, 0.33, 1)
    bsdf.inputs["Metallic"].default_value = 0.6
    bsdf.inputs["Roughness"].default_value = 0.5
    for lf in leaves:
        lf.data.materials[0] = steel
    hatch_objs.extend([shaft, *frame, *leaves])
    return leaves


leaves = None

world = bpy.data.worlds.new("w")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.55, 0.47, 0.37, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.9
sc.world = world
sc.render.engine = "BLENDER_EEVEE"
sc.render.resolution_x, sc.render.resolution_y = 900, 760
sc.view_settings.view_transform = "AgX"
bpy.ops.object.light_add(type="SUN", rotation=(math.radians(40), 0, math.radians(-35)))
bpy.context.object.data.energy = 3.5
bpy.ops.object.camera_add()
cam = bpy.context.object
sc.camera = cam
cam.data.type = "ORTHO"
cam.data.ortho_scale = 5.2
centre = Vector((0, -0.7, 0.5))
a, e = math.radians(-62), math.radians(38)
cam.location = centre + Vector((math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e))) * 20
cam.rotation_euler = (centre - cam.location).to_track_quat("-Z", "Y").to_euler()
tree = bpy.data.node_groups.new("comp", "CompositorNodeTree")
tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
rl, gl, go = tree.nodes.new("CompositorNodeRLayers"), tree.nodes.new("CompositorNodeGlare"), tree.nodes.new("NodeGroupOutput")
for k, v in (("Type", "Bloom"), ("Threshold", 1.0), ("Size", 0.5), ("Strength", 0.6)):
    if k in gl.inputs:
        gl.inputs[k].default_value = v
tree.links.new(rl.outputs["Image"], gl.inputs["Image"])
tree.links.new(gl.outputs["Image"], go.inputs[0])
sc.compositing_node_group = tree

# the unit's own meshes kept whole, to be cut afresh at each step
keep = {o.name: o.data.copy() for o in unit}
ring = None
MID = -0.1  # the ghost's place in the game: (0, deck, 0.1) in glTF


def place(along):
    """On the deck's middle (0), down the ramp to its foot (1), off on the ground beyond (> 1); facing down it."""
    if along <= 0:
        y, z = MID, DECK
    else:
        y = MID + (foot - MID) * along
        z = DECK if y > edge else max(0.0, DECK * (y - foot) / (edge - foot)) if y > foot else 0.0
    unit_root.location = (0, y, z)
    slope = math.atan2(DECK, edge - foot) if foot < y < edge else 0.0
    unit_root.rotation_euler = (-slope, 0, 0)  # its glTF front (+z) is the model's -y here: down the ramp


def cut(p):
    """The unit built up to p of its height: everything above the plane taken off, a cyan line at it."""
    global ring
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in unit for c in o.bound_box]
    lo, hi = min(q.z for q in pts), max(q.z for q in pts)
    h = lo + (hi - lo) * p
    for o in unit:
        b = bmesh.new()
        b.from_mesh(keep[o.name])
        inv = o.matrix_world.inverted()
        co, no = inv @ Vector((0, 0, h)), (inv.to_3x3().transposed().inverted() @ Vector((0, 0, 1))).normalized()
        bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], plane_co=co, plane_no=no, clear_outer=True)
        b.to_mesh(o.data)
    r = max(max(q.x for q in pts) - min(q.x for q in pts), max(q.y for q in pts) - min(q.y for q in pts)) * 0.24
    ring = box("ligne", (-r, unit_root.location.y - r, h), (r, unit_root.location.y + r, h + 0.015), CYAN)
    inner = box("vide", (-r * 0.92, unit_root.location.y - r * 0.92, h - 0.01), (r * 0.92, unit_root.location.y + r * 0.92, h + 0.03), CYAN)
    m = ring.modifiers.new("creux", "BOOLEAN")
    m.operation, m.object = "DIFFERENCE", inner
    inner.hide_render = True


def restore():
    global ring
    for o in unit:
        o.data = keep[o.name].copy()
        o.hide_render = False
        o.is_holdout = False
    for o in plat + [g] + hatch_objs:
        o.is_holdout = False
    if ring:
        bpy.data.objects.remove(ring)
        ring = None


def shoot(path):
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


for name, spec in steps:
    look, along = spec.split("@")
    kind, _, arg = look.partition(":")
    restore()
    if kind in ("lift", "hatch", "open") and leaves is None:
        leaves = make_hatch()
    for o in hatch_objs:
        o.hide_render = kind not in ("lift", "hatch", "open")
    for o in plat + [g]:
        if o.name in holed:
            o.data = holed[o.name][1 if kind in ("lift", "hatch", "open") else 0]
    place(float(along))
    if kind == "lift":
        unit_root.location.z = DECK - float(arg)
    if leaves:  # open: each leaf folded back to its own side of the mouth
        o = 1.0 if kind == "lift" else float(arg or 0) if kind in ("hatch", "open") else 0.0
        leaves[0].location.x, leaves[1].location.x = -H * o, H * o
        for lf in leaves:
            lf.scale.x = max(1e-3, 1 - o)
            lf.hide_render = o > 0.99 or kind not in ("lift", "hatch", "open")
    if kind == "cut":
        cut(float(arg))
    for o in unit:
        o.hide_render = kind == "open"
    sc.render.film_transparent = False
    if kind == "holo":
        # the Plate-forme without the unit, then the unit alone (held out by what stands before it), for the board's
        # script to band and tint it
        for o in unit:
            o.hide_render = True
        shoot(os.path.join(out, name + ".png"))
        for o in unit:
            o.hide_render = False
        for o in plat + [g]:
            o.is_holdout = True
        sc.render.film_transparent = True
        shoot(os.path.join(out, name + "-holo.png"))
        continue
    shoot(os.path.join(out, name + ".png"))
