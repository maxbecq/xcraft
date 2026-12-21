"""Closes a rigged character's right hand into a fist round a haft (the Légionnaire's scie-masse, the user 22/12:
« refermer les doigts sur le manche »): the rig has no finger bones, so the fingers are bent in the mesh itself, at rest,
wrapped round a cylinder of radius R lying across the palm at the knuckles, the haft a little below its axis. Prints that cylinder's axis (FISTGRIP, glTF
axes) for tools/meshy/fistgrip.mjs, which hangs a `fistgrip` node there under RightHand: the game puts the haft on it.
Usage: Blender -b --factory-startup -P tools/meshy/fist.py -- in.glb out.glb [knuckle R drop]
(in.glb plain glTF: Blender cannot read meshopt; tools/meshy/unmeshopt.mjs)
"""
import math
import sys

import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
src, dst = args[:2]
KNUCKLE = float(args[2]) if len(args) > 2 else 0.5  # the knuckles' place along the hand, from the wrist to the tips
R = float(args[3]) if len(args) > 3 else 0.035
DROP = float(args[4]) if len(args) > 4 else 0.015
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for a in bpy.data.actions:
    a.use_fake_user = True
for o in [o for o in bpy.data.objects if o.type == "MESH" and not o.vertex_groups]:
    bpy.data.objects.remove(o, do_unlink=True)  # the importer's stray icosphere
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
body = next(o for o in bpy.data.objects if o.type == "MESH" and o.parent == arm)
W, Wi = body.matrix_world, body.matrix_world.inverted()
g = body.vertex_groups["RightHand"].index
hand = [v for v in body.data.vertices if any(x.group == g and x.weight > 0.5 for x in v.groups)]
core = {v.index for v in hand}
wrist = arm.matrix_world @ arm.data.bones["RightHand"].head_local
ps = {v.index: W @ v.co for v in hand}
centre = sum(ps.values(), Vector()) / len(ps)
down = (centre - wrist).normalized()
reach = max((p - wrist).dot(down) for p in ps.values())
# the palm faces the thigh (the arm hangs, its palm inward), square to the hand's length: the knuckles then run fore and
# aft, and the haft through the fist points forward as on board B2 (the half-curled fingers lean forward, which is not
# the palm's side)
inward = Vector((-1.0 if wrist.x > 0 else 1.0, 0, 0))
palm = (inward - down * inward.dot(down)).normalized()
across = down.cross(palm).normalized()
if across.y > 0:
    across = -across  # toward the front (-y): the haft's way to the disc
K = wrist + down * KNUCKLE * reach
# every vertex past the knuckles, wherever bone heat spread its weight (a fingertip half on the forearm stayed straight),
# bent and then held whole by the hand
arm_groups = {body.vertex_groups[n].index for n in ("RightHand", "RightForeArm")}
fingers = [v for v in body.data.vertices if (W @ v.co - K).dot(down) > 0 and (W @ v.co - wrist).length < 1.3 * reach
           and any(x.group in arm_groups and x.weight > 0.05 for x in v.groups)]
print("FINGERS", len(fingers), "of which re-weighted", sum(v.index not in core for v in fingers))
for v in fingers:
    ps.setdefault(v.index, W @ v.co)
    if v.index not in core:
        for x in list(v.groups):
            body.vertex_groups[x.group].remove([v.index])
        body.vertex_groups["RightHand"].add([v.index], 1.0, "REPLACE")
for v in fingers:
    p = ps[v.index] - K
    a, n, s = p.dot(down), p.dot(palm), p.dot(across)
    phi = min(a / R, 2.7)
    rho = R - n
    q = K + across * s + palm * R + (-palm * math.cos(phi) + down * math.sin(phi)) * rho
    v.co = Wi @ q
grip = K + palm * R + down * DROP  # in the hollow the curled fingers close round, clear of the palm
# in glTF axes (x, z, -y), for tools/meshy/fistgrip.mjs: the exporter misplaces an empty parented to a bone
print("FISTGRIP %.4f %.4f %.4f %.4f %.4f %.4f" % (grip.x, grip.z, -grip.y, across.x, across.z, -across.y))
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", export_image_format="AUTO", export_animation_mode="ACTIONS", export_extras=True)
