"""merge.py clips.glb idle.glb out.glb: the idle clip added to the clips' rig, damped towards the rest pose by DAMP."""
import os, sys, bpy
from mathutils import Quaternion, Vector
A = sys.argv[sys.argv.index('--') + 1:]
DAMP = float(os.environ.get('DAMP', '0.3'))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=A[0])
before, objs = set(bpy.data.actions), set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=A[1])
new = list(set(bpy.data.actions) - before)
for o in set(bpy.data.objects) - objs: bpy.data.objects.remove(o, do_unlink=True)
idle = new[0]; idle.name = 'Idle'
# damped: every key blended towards the rest (identity rotation, zero offset) by DAMP, the breathing kept small
for fc in idle.fcurves if hasattr(idle, 'fcurves') else [fc for l in idle.layers for s in l.strips for cb in s.channelbags for fc in cb.fcurves]:
    p = fc.data_path
    if p.endswith('rotation_quaternion'): rest = 1.0 if fc.array_index == 0 else 0.0
    elif p.endswith('location'): rest = 0.0
    elif p.endswith('scale'): rest = 1.0
    else: continue
    for k in fc.keyframe_points:
        for attr in ('co', 'handle_left', 'handle_right'):
            v = getattr(k, attr); v[1] = rest + DAMP * (v[1] - rest)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
print('ACTIONS', [a.name for a in bpy.data.actions])
bpy.ops.export_scene.gltf(filepath=A[2], export_format='GLB', export_animation_mode='ACTIONS', export_force_sampling=True)
