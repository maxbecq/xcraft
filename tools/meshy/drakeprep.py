"""Two downloaded flying dragons made ready as test Drakes (?drake=prowler|norberto), for the user to compare in the game.

  blender -b --factory-startup -P tools/meshy/drakeprep.py -- prowler SRC.glb OUT.glb
  blender -b --factory-startup -P tools/meshy/drakeprep.py -- norberto SRC.glb OUT.glb

prowler: "Prowler Dragon Variant Rig" by DM-913, CC-BY 4.0 (sketchfab.com/3d-models/7ee71aaf323d426bbbdf28d73d55bbd9).
  It has no flight loop: one wing beat of its landing (frames 1-20, still flying level) is cut out, held in place, and
  closed on itself. Its bone shapes, the rig's sphere and its eyes (a second material the game's one-skin characters
  cannot carry) are dropped.
norberto: "Dragon flying" by NORBERTO-3D, CC-BY 4.0 (sketchfab.com/3d-models/78f809b98bbe426e94d4024dc894b206).
  A shape-key flight loop; its rider, his weapons and shields are dropped, the dragon's body keeps the name 'meshy' so
  the game gives it its team rim.
Both: wingspan of the current Drake (2.1), facing -Y, the body's middle over the origin.
"""
import sys

import bpy
from mathutils import Matrix, Vector

kind, src, out = sys.argv[sys.argv.index('--') + 1:][:3]
SPAN = 2.1
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene
keep = {'prowler': {'Object_37'}, 'norberto': {'yh_rd_long001', 'yh_rd_long001_zuo'}}[kind]
for o in list(sc.objects):
    if o.type == 'MESH' and o.name not in keep:
        bpy.data.objects.remove(o, do_unlink=True)


def bounds():
    dg = bpy.context.evaluated_depsgraph_get()
    pts = []
    for o in sc.objects:
        if o.type == 'MESH':
            e = o.evaluated_get(dg)
            m = e.to_mesh()
            pts += [e.matrix_world @ v.co for v in m.vertices]
            e.to_mesh_clear()
    return Vector([min(p[i] for p in pts) for i in range(3)]), Vector([max(p[i] for p in pts) for i in range(3)])


if kind == 'prowler':
    arm = next(o for o in sc.objects if o.type == 'ARMATURE')
    land = bpy.data.actions['Landing']
    arm.animation_data.action = land
    F0, F1, BLEND = 1, 20, 5
    poses = []
    for f in range(F0, F1 + 1):
        sc.frame_set(f)
        poses.append({b.name: (b.location.copy(), b.rotation_quaternion.copy(), b.scale.copy()) for b in arm.pose.bones})
    root = 'Root Bone_149'
    fly = bpy.data.actions.new('fly')
    arm.animation_data.action = fly
    n = len(poses) - 1  # the last frame is the first again
    for i, p in enumerate(poses):
        w = max(0.0, (i - (n - BLEND)) / BLEND)  # the beat's end eased onto its start
        for b in arm.pose.bones:
            loc, rot, scl = p[b.name]
            l0, r0, s0 = poses[0][b.name]
            b.location = l0 if b.name == root else loc.lerp(l0, w)
            b.rotation_quaternion = rot.slerp(r0, w)
            b.scale = scl.lerp(s0, w)
            for path in ('location', 'rotation_quaternion', 'scale'):
                b.keyframe_insert(path, frame=i)
    for a in list(bpy.data.actions):
        if a != fly:
            bpy.data.actions.remove(a)
    sc.frame_start, sc.frame_end = 0, n
    sc.frame_set(0)
else:
    act = bpy.data.actions['Object_0']
    act.name = 'fly'
    body = sc.objects['yh_rd_long001']
    body.data.materials[0].name = 'meshy'
    sc.frame_start, sc.frame_end = 0, 40
    sc.frame_set(0)

# One holder over everything, turned and scaled so the dragon faces -Y with the current Drake's wingspan.
holder = bpy.data.objects.new('drake', None)
sc.collection.objects.link(holder)
for o in list(sc.objects):
    if o is not holder and o.parent is None:
        o.parent = holder
lo, hi = bounds()
size = hi - lo
k = SPAN / max(size.x, size.y)
holder.matrix_world = Matrix.Scale(k, 4)
lo, hi = bounds()
c = (lo + hi) / 2
holder.location -= Vector((c.x, c.y, lo.z))
lo, hi = bounds()
print('BOUNDS', [round(x, 3) for x in lo], [round(x, 3) for x in hi])
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=True, export_morph=True, export_morph_animation=True,
                          export_animation_mode='ACTIONS', export_force_sampling=True, export_def_bones=False, export_image_format='WEBP')
