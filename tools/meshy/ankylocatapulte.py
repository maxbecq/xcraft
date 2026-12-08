"""The Ankylosaure's Trébuchet (the user 08/12, track A3: ankylosaure-trebuchet/piste-A3.png): its driver's throne made
lighter, and a catapult (Meshy t2, ankylosaure-trebuchet/meshy/catapulte-t2.glb) set on its back behind the seat, its
throwing arm a node of its own (`catapulte_bras`, its origin on the axle) that the game swings to throw.
  The throne: its arched backrest and its balustrades (loose parts of the Rodin mesh) brought down to a low back and
  low rails; the seat, the lanterns and the driver kept as they are.
  The catapult: its arm (the loose parts along it, from the axle to the cup) cut from its frame; both turned so the arm
  rests pointing back over the tail, scaled to SCALE, the frame on the back (bone `spine`), the arm under it.
Usage: Blender -b --factory-startup -P tools/meshy/ankylocatapulte.py -- ankylo.glb catapulte.glb out.glb [preview]
"""
import math
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

src, cat, dst, *rest = sys.argv[sys.argv.index("--") + 1:]
SCALE = 0.65  # the catapult about as tall as the driver seated (piste-A3)
BACK = (0.0, 0.33, 0.53)  # its frame's foot on the back, behind the seat (the seat ends at y 0.08; the head is -y)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for o in list(bpy.context.scene.objects):
    if o.type == "MESH" and o.name.startswith("Icosphere"):
        bpy.data.objects.remove(o)
arm_obj = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
body = next(o for o in bpy.context.scene.objects if o.type == "MESH")


def loose_parts(bm):
    """The mesh's connected pieces, each a list of its vertices."""
    seen, parts = set(), []
    for v in bm.verts:
        if v.index in seen:
            continue
        stack, comp = [v], []
        seen.add(v.index)
        while stack:
            x = stack.pop()
            comp.append(x)
            for e in x.link_edges:
                y = e.other_vert(x)
                if y.index not in seen:
                    seen.add(y.index)
                    stack.append(y)
        parts.append(comp)
    return parts


# --- the throne, lighter (the model's own frame: z up, the head towards -y) ---
SEAT = 0.751  # the top of the seat, where the backrest and the rails stand
bm = bmesh.new()
bm.from_mesh(body.data)
bm.verts.ensure_lookup_table()
backs = rails = 0
throne = set()  # the backrest's and the rails' vertices, kept out of the driver's arm
for comp in loose_parts(bm):
    lo = Vector([min(v.co[i] for v in comp) for i in range(3)])
    hi = Vector([max(v.co[i] for v in comp) for i in range(3)])
    if hi.z < SEAT + 0.08 or lo.z < SEAT - 0.2:
        continue
    # the arched backrest: wide, thin front to back, tall, behind the driver
    # (and its broken-off pieces in the same thin slab behind him)
    if hi.x - lo.x > 0.3 and hi.y - lo.y < 0.06 and lo.y > -0.07 and hi.z > 1.1 or lo.y > -0.06 and hi.y < -0.01 and hi.z > SEAT + 0.15:
        k, backs = 0.3, backs + 1
    # the balustrades: out at the sides beyond the driver's arms
    elif min(abs(lo.x), abs(hi.x)) >= 0.115 and lo.x * hi.x > 0:
        k, rails = 0.4, rails + 1
    else:
        continue
    throne.update(v.index for v in comp)
    for v in comp:
        if v.co.z > SEAT:
            v.co.z = SEAT + (v.co.z - SEAT) * k
bm.to_mesh(body.data)
bm.free()
body.data.update()
print(f"THRONE top now {max(v.co.z for v in body.data.vertices):.3f}; {backs} backrest parts, {rails} rail parts brought down")

# --- the driver, a bone of his own to throw himself back as he pulls the lever in his right fist (-x; the head is -y) ---
# The Rodin driver is one with the beast, broken into small pieces: his arm alone tears when turned, so his whole body
# above the lap leans back about his hips, softly from the lap up; the throne, the lanterns and the seat kept still.
HIP = Vector((0.0, -0.06, 0.79))
LEAN = -0.26  # radians the game throws him back by (render/units.ts LEVER_LEAN), for the previews
grp = body.vertex_groups.new(name="cavalier")
cl = lambda t: max(0.0, min(1.0, t))
lean_w = {}
for v in body.data.vertices:
    p = v.co
    if v.index in throne or not (-0.16 < p.x < 0.16 and -0.34 < p.y < 0.0 and p.z < 1.2):
        continue
    w = cl((p.z - 0.8) / 0.06)
    if w > 0:
        lean_w[v.index] = w
for i, w in lean_w.items():
    for g in body.data.vertices[i].groups:
        g.weight *= 1 - w
    grp.add([i], w, "REPLACE")
# the lever stands on his right armrest, by his fist (the user 08/12: before his knee it seemed to float from some
# angles): the top of the right rail, about the middle of its length
rest_top = [body.data.vertices[i].co for i in throne if body.data.vertices[i].co.x < -0.12 and abs(body.data.vertices[i].co.y + 0.18) < 0.04]
top_z = max(p.z for p in rest_top)
bar = [p for p in rest_top if p.z > top_z - 0.012]
hand = Vector((sum(p.x for p in bar) / len(bar), -0.18, top_z))
print(f"DRIVER {len(lean_w)} vertices, lever on the armrest at {tuple(round(x, 3) for x in hand)}")
bpy.context.view_layer.objects.active = arm_obj
bpy.ops.object.mode_set(mode="EDIT")
eb = arm_obj.data.edit_bones.new("cavalier")
eb.head, eb.tail, eb.roll = HIP, HIP + Vector((0, 0.06, 0)), 0  # along +y: its own x the model's
eb.parent = arm_obj.data.edit_bones["spine"]
bpy.ops.object.mode_set(mode="OBJECT")
# the lever: a wooden haft standing on the armrest, a golden knob on it
base = hand.copy()
length = 0.11
bm = bmesh.new()
bmesh.ops.create_cone(bm, segments=6, radius1=0.013, radius2=0.011, depth=length, cap_ends=True, matrix=Matrix.Translation((0, 0, length / 2)))
knob = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.024, matrix=Matrix.Translation((0, 0, length)))
lm = bpy.data.meshes.new("cavalier_levier")
bm.to_mesh(lm)
bm.free()
wood, iron = bpy.data.materials.new("levier_bois"), bpy.data.materials.new("levier_fer")
wood.diffuse_color, iron.diffuse_color = (0.42, 0.24, 0.1, 1), (0.75, 0.55, 0.2, 1)
for m, c in ((wood, (0.42, 0.24, 0.1, 1)), (iron, (0.75, 0.55, 0.2, 1))):
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = c
lm.materials.append(wood)
lm.materials.append(iron)
for f in lm.polygons:
    f.material_index = 1 if sum((lm.vertices[i].co.z for i in f.vertices), 0) / len(f.vertices) > length - 0.02 else 0
lever = bpy.data.objects.new("cavalier_levier", lm)
bpy.context.scene.collection.objects.link(lever)
lever.location = base
print(f"LEVER {length:.3f} long")
bpy.context.view_layer.update()
lever.parent = arm_obj
lever.parent_type = "BONE"
lever.parent_bone = "spine"
spine = arm_obj.data.bones["spine"]
lever.matrix_parent_inverse = (arm_obj.matrix_world @ spine.matrix_local @ Matrix.Translation((0, spine.length, 0))).inverted()
bpy.context.view_layer.update()

# --- the catapult ---
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=cat)
cobj = next(o for o in bpy.data.objects if o not in before and o.type == "MESH")
for o in list(bpy.data.objects):
    if o not in before and o is not cobj and o.type != "MESH":
        bpy.data.objects.remove(o)
bpy.context.view_layer.objects.active = cobj
cobj.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
cobj.parent = None
# its own frame (Meshy): z up, the frame's foot at z -0.45 over x 0.03..0.5, the axle along y at its top, the arm
# reaching to the cup at -x
pts = [v.co for v in cobj.data.vertices]
foot_z = min(p.z for p in pts)
bm = bmesh.new()
bm.from_mesh(cobj.data)
bm.verts.ensure_lookup_table()
parts = loose_parts(bm)
# the axle: the hubs, short pieces across y at the frame's top, round x 0.27
frame_x = [p for p in pts if p.z < foot_z + 0.08]
fx = (min(p.x for p in frame_x) + max(p.x for p in frame_x)) / 2
hubs = [c for c in parts if abs(sum(v.co.x for v in c) / len(c) - fx) < 0.06 and min(v.co.z for v in c) > -0.05 and max(v.co.z for v in c) < 0.09]
pivot = Vector((fx, 0, sum(v.co.z for c in hubs for v in c) / max(1, sum(len(c) for c in hubs)))) if hubs else Vector((fx, 0, 0.03))
cup = Vector((min(p.x for p in pts) + 0.17, 0, max(p.z for p in pts) - 0.14))
axis = (cup - pivot).normalized()
arm_verts = set()
for c in parts:
    m = sum((v.co for v in c), Vector()) / len(c)
    d = Vector((m.x, 0, m.z)) - pivot
    t = d.dot(axis)
    off = (d - axis * t).length
    if t > 0.12 and off < 0.12:
        arm_verts.update(v.index for v in c)
print(f"CATAPULT pivot {tuple(round(x, 3) for x in pivot)}, cup {tuple(round(x, 3) for x in cup)}, arm {len(arm_verts)} of {len(bm.verts)} vertices")
# cut the arm into its own object
bm.to_mesh(cobj.data)
bm.free()
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="DESELECT")
bpy.ops.object.mode_set(mode="OBJECT")
for v in cobj.data.vertices:
    v.select = v.index in arm_verts
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.separate(type="SELECTED")
bpy.ops.object.mode_set(mode="OBJECT")
armo = next(o for o in bpy.context.selected_objects if o is not cobj)
cobj.name, armo.name = "catapulte", "catapulte_bras"
cobj.data.name, armo.data.name = "catapulte", "catapulte_bras"

# turned so -x (the cup) points back over the tail (+y), scaled, the foot on the back
place = Matrix.Translation(Vector(BACK)) @ Matrix.Scale(SCALE, 4) @ Matrix.Rotation(-math.pi / 2, 4, "Z") @ Matrix.Translation(Vector((-fx, 0, -foot_z)))
for o in (cobj, armo):
    o.data.transform(place)
piv = place @ pivot
armo.data.transform(Matrix.Translation(-piv))
armo.location = piv
print(f"PLACED pivot at {tuple(round(x, 3) for x in piv)}")

# the frame rides the back: parented to the spine bone, the arm to the frame (kept where they are)
for o in (cobj, armo):
    o.matrix_parent_inverse = Matrix.Identity(4)
bone = arm_obj.data.bones["spine"]
cobj.parent = arm_obj
cobj.parent_type = "BONE"
cobj.parent_bone = "spine"
# a bone parent hangs at the bone's tail: its rest matrix undone so the frame stays put
cobj.matrix_parent_inverse = (arm_obj.matrix_world @ bone.matrix_local @ Matrix.Translation((0, bone.length, 0))).inverted()
bpy.context.view_layer.update()
wm = armo.matrix_world.copy()
armo.parent = cobj
armo.matrix_parent_inverse = cobj.matrix_world.inverted()
armo.matrix_world = wm
bpy.context.view_layer.update()
print(f"ARM at {tuple(round(x, 3) for x in armo.matrix_world.translation)}")
# the cup's middle, an empty on the arm: where the game's rock leaves (render/units.ts muzzle)
spoon = bpy.data.objects.new("catapulte_cuiller", None)
bpy.context.scene.collection.objects.link(spoon)
spoon.parent = armo
spoon.matrix_world = Matrix.Translation(place @ (cup + Vector((0, 0, 0.06))))
bpy.context.view_layer.update()
print(f"CUP at {tuple(round(x, 3) for x in spoon.matrix_world.translation)}")

if rest:
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "TEXTURE"
    sc.render.resolution_x, sc.render.resolution_y = 900, 700
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 2.2
    tgt = Vector((0, 0.2, 0.6))
    for name, d in [("q", Vector((-1, -1.1, 0.9))), ("side", Vector((-1, 0, 0.05))), ("back", Vector((0.4, 1, 0.5)))]:
        cam.location = tgt + d.normalized() * 6
        cam.rotation_euler = (tgt - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = f"{rest[0]}-{name}.png"
        bpy.ops.render.render(write_still=True)

bpy.ops.object.select_all(action="DESELECT")
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="JPEG", export_jpeg_quality=85, export_animation_mode="ACTIONS")
