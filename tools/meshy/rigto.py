"""Puts a new, unrigged character mesh (from TRELLIS) on the skeleton and clips of a rigged Meshy model:
the new mesh is sized to the old body's height, its feet on the ground and centred under the hips, then
bound to the armature with automatic weights. The old body is dropped; skeleton and clips are kept.
Usage: Blender -b --factory-startup -P tools/meshy/rigto.py -- rigged.glb mesh.glb out.glb [rigid] [keep]
rigid: the head and the feet held whole to their bones (Head; LeftFoot, RightFoot by side), blended over a few cm
into the neck and the shins: bone heat spread a bulky head and boots over neighbouring bones, which twisted the face
and the feet as they moved (the Cadavre réanimé v2, the user 21/12). Needs a rig with those bones (the Serf's).
(both inputs plain glTF: Blender cannot read meshopt.)
"""
import sys

import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
rigged, mesh, dst = args[:3]
rigid = "rigid" in args[3:]
keep = "keep" in args[3:]  # the mesh already faces -y: Meshy 6's Cadavre, whose boots fooled the test below


def bounds(objs):
    pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    return Vector([min(p[i] for p in pts) for i in range(3)]), Vector([max(p[i] for p in pts) for i in range(3)])


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=rigged)
for action in bpy.data.actions:
    action.use_fake_user = True
arm = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
arm.data.pose_position = "REST"
bpy.context.view_layer.update()
# Only the skinned body sets the size and the ground: this Blender also leaves a stray 2 m icosphere in the
# scene (centred on the origin), which put every new mesh's feet a metre below the ground.
old = [o for o in bpy.context.scene.objects if o.type == "MESH" and (o.parent == arm or any(m.type == "ARMATURE" for m in o.modifiers))]
for o in [o for o in bpy.context.scene.objects if o.type == "MESH" and o not in old]:
    bpy.data.objects.remove(o, do_unlink=True)
lo, hi = bounds(old)
print(f"RIGTO old body {lo.z:.3f} to {hi.z:.3f}")
hips = arm.matrix_world @ arm.data.bones["Hips"].head_local
for o in old:
    bpy.data.objects.remove(o, do_unlink=True)

before = set(bpy.context.scene.objects)
bpy.ops.import_scene.gltf(filepath=mesh)
new = [o for o in bpy.context.scene.objects if o not in before and o.type == "MESH"]
for o in bpy.context.scene.objects:
    if o not in before and o.type != "MESH":
        o.select_set(False)
bpy.ops.object.select_all(action="DESELECT")
for o in new:
    o.select_set(True)
bpy.context.view_layer.objects.active = new[0]
if len(new) > 1:
    bpy.ops.object.join()
body = bpy.context.active_object
world = body.matrix_world.copy()  # keep the importer's parent transform (glTF y-up turn)
body.parent = None
body.matrix_world = world
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
# Face -y like the rig (TRELLIS does not always): the toes stick out in front, so the feet's middle lies
# ahead of the body's.
nlo, nhi = bounds([body])
feet = [body.matrix_world @ v.co for v in body.data.vertices if (body.matrix_world @ v.co).z < nlo.z + 0.06 * (nhi.z - nlo.z)]
feet_mid = (min(p.y for p in feet) + max(p.y for p in feet)) / 2
if feet_mid > (nlo.y + nhi.y) / 2 and not keep:
    body.rotation_mode = "XYZ"  # the glTF importer leaves quaternions, which ignore rotation_euler
    body.rotation_euler.z += 3.14159265
    bpy.ops.object.transform_apply(rotation=True)
    print("RIGTO turned to face -y")
nlo, nhi = bounds([body])
k = (hi.z - lo.z) / (nhi.z - nlo.z)
body.scale = (k, k, k)
bpy.ops.object.transform_apply(scale=True)
nlo, nhi = bounds([body])
body.location += Vector((hips.x - (nlo.x + nhi.x) / 2, hips.y - (nlo.y + nhi.y) / 2, lo.z - nlo.z))
bpy.ops.object.transform_apply(location=True)
# Bone heat needs one connected, watertight-ish surface: weld the atlas seams first.
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.remove_doubles(threshold=0.0005)
bpy.ops.object.mode_set(mode="OBJECT")
body.select_set(True)
arm.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.parent_set(type="ARMATURE_AUTO")
# Bone heat sometimes leaves a few loose vertices with no weight, which skinning pulls to the origin: they take
# the weights of the nearest weighted vertex.
loose = [v for v in body.data.vertices if not v.groups]
held = [v for v in body.data.vertices if v.groups]
for v in loose:
    near = min(held, key=lambda w: (w.co - v.co).length_squared)
    for g in near.groups:
        body.vertex_groups[g.group].add([v.index], g.weight, "REPLACE")
if loose:
    print(f"RIGTO {len(loose)} loose vertices took their neighbours' weights")
if rigid:
    bones = arm.data.bones
    head_z = (arm.matrix_world @ bones["Head"].head_local).z
    ankle_z = max((arm.matrix_world @ bones[f"{s}Foot"].head_local).z for s in ("Left", "Right"))


    def hold(v, bone, t):
        """v's weights pulled towards bone alone, by t (0 kept, 1 bone's alone)."""
        if t <= 0:
            return
        for g in v.groups:
            body.vertex_groups[g.group].add([v.index], g.weight * (1 - t), "REPLACE")
        if bone not in body.vertex_groups:
            body.vertex_groups.new(name=bone)
        w = next((g.weight for g in v.groups if body.vertex_groups[g.group].name == bone), 0.0)
        body.vertex_groups[bone].add([v.index], w + t, "REPLACE")


    for v in body.data.vertices:
        p = body.matrix_world @ v.co
        hold(v, "Head", min(1, max(0, (p.z - head_z) / 0.04)))
        hold(v, "LeftFoot" if p.x > 0 else "RightFoot", min(1, max(0, (ankle_z + 0.06 - p.z) / 0.06)))
    print(f"RIGTO head held above {head_z:.3f}, feet below {ankle_z + 0.06:.3f}")
weighted = sum(1 for v in body.data.vertices if v.groups)
print(f"RIGTO {body.name}: {len(body.data.polygons)} faces, {weighted}/{len(body.data.vertices)} vertices weighted")
arm.data.pose_position = "POSE"
body.name = "char1"
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="AUTO", export_animation_mode="ACTIONS")
