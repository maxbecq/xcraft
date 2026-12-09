"""Odin E2 (validated 09/12: rest and walk grip v9, short strike v12) packed for the game's clip path (models.ts CHARACTERS).
Its inputs are the .blend files odin_rendu_rig.py saves (the review renders' own script, kept here as it was run):
  frappe.blend: ACT=Frappe (rest Repos_droit, strike Frappe with its stance, wrist and spear keys), one blow
  marche.blend: ACT=Marche (Meshy's walk, the spear arm held bent: TURN_ACT)
Clips: idle (Repos_droit), walk (Marche), attack (Frappe: the spear turned point down, raised, struck at the ground before
him, turned back; its blow at frame 26 of 56: units.ts CLIP_IMPACT). No die clip: a god freezes into gold (units.ts).
The spear rides a bone of its own, 'Lance', child of Hips (centerHips shifts the hips' track and so the spear with them),
keyed every frame where the review renders had it: on the right fist at rest and walking, its own baked keys striking.
The armature's own crouch keys (arm.location in Frappe) are baked into the bones, so the root stays put.
Usage: blender -b --factory-startup --disable-autoexec --python odin_rig.py -- frappe.blend marche.blend out.glb
then: cp out.glb public/models/odin-meshy.glb && SIZE=1024 bash tools/meshy/compress.sh public/models/odin-meshy.glb"""
import bpy, sys
from mathutils import Matrix
a = sys.argv[sys.argv.index('--') + 1:]
FRAPPE, MARCHE, OUT = a[0], a[1], a[2]
bpy.ops.wm.open_mainfile(filepath=FRAPPE)
sc = bpy.context.scene
arm = next(o for o in sc.objects if o.type == 'ARMATURE'); body = next(o for o in sc.objects if o.type == 'MESH' and o.parent == arm)
sp = next(o for o in sc.objects if o.name.startswith('gungnir'))
with bpy.data.libraries.load(MARCHE) as (src, dst): dst.actions = ['Marche']
walk = next(x for x in bpy.data.actions if x.name.startswith('Marche'))
def use(act):
    arm.animation_data.action = act
    if act.slots: arm.animation_data.action_slot = act.slots[0]
def span(act): return range(int(act.frame_range[0]), int(act.frame_range[1]) + 1)
def bags(act): return [cb for l in act.layers for st in l.strips for cb in st.channelbags]
order = []; todo = [b for b in arm.pose.bones if not b.parent]
while todo: b = todo.pop(0); order.append(b); todo += list(b.children)
frappe, rest = bpy.data.actions['Frappe'], bpy.data.actions['Repos_droit']
# 1. the strike: every bone's world matrix and the spear's, frame by frame, the armature moved by its crouch keys
use(frappe); strike = []
for f in span(frappe):
    sc.frame_set(f); bpy.context.view_layer.update()
    strike.append(({b.name: (arm.matrix_world @ b.matrix).copy() for b in order}, sp.matrix_world.copy()))
for cb in bags(frappe):
    for fc in [fc for fc in cb.fcurves if fc.data_path == 'location']: cb.fcurves.remove(fc)
arm.location = (0, 0, 0); bpy.context.view_layer.update()
A = arm.matrix_world.copy(); Ai = A.inverted()
sp.animation_data_clear()
S0 = strike[0][1]  # the spear at rest, upright through his fist
# 2. the spear's bone: child of Hips, its rest at the armature's origin
bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones.new('Lance'); eb.head = (0, 0, 0); eb.tail = (0, 10, 0); eb.parent = arm.data.edit_bones['Hips']; eb.use_connect = False
bpy.ops.object.mode_set(mode='OBJECT')
lb = arm.pose.bones['Lance']; L_rest = arm.data.bones['Lance'].matrix_local.copy()
for b in arm.pose.bones: b.rotation_mode = 'QUATERNION'
def key_lance(S, f):
    lb.matrix = Ai @ S @ S0.inverted() @ A @ L_rest; bpy.context.view_layer.update()
    lb.keyframe_insert('location', frame=f); lb.keyframe_insert('rotation_quaternion', frame=f)
use(frappe)
for k, f in enumerate(span(frappe)):
    sc.frame_set(f)
    for b in order:
        b.matrix = Ai @ strike[k][0][b.name]; bpy.context.view_layer.update()
        b.keyframe_insert('location', frame=f); b.keyframe_insert('rotation_quaternion', frame=f)
    key_lance(strike[k][1], f)
# 3. rest and walk: the spear on his right fist as bound at the rest's first frame
use(rest); sc.frame_set(0); bpy.context.view_layer.update()
hand = lambda: arm.matrix_world @ arm.pose.bones['RightHand'].matrix
off = hand().inverted() @ S0
for act in (rest, walk):
    use(act)
    for f in span(act):
        sc.frame_set(f); bpy.context.view_layer.update(); key_lance(hand() @ off, f)
# 4. the spear bound to its bone at the rest pose, where S0 puts it
arm.animation_data.action = None
for b in arm.pose.bones: b.matrix_basis = Matrix.Identity(4)
bpy.context.view_layer.update()
sp.parent = arm; sp.parent_type = 'BONE'; sp.parent_bone = 'Lance'; bpy.context.view_layer.update(); sp.matrix_world = S0
# 5. the game's clip names, the other clips dropped
for x in list(bpy.data.actions):
    if x not in (rest, walk, frappe): bpy.data.actions.remove(x)
rest.name, walk.name, frappe.name = 'idle', 'walk', 'attack'
for x in (rest, walk, frappe): x.use_fake_user = True; print('ACTION', x.name, x.frame_range[:])
for o in list(sc.objects):
    if o not in (arm, body, sp): bpy.data.objects.remove(o)
bpy.ops.object.select_all(action='DESELECT')
for o in (arm, body, sp): o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animation_mode='ACTIONS', export_yup=True,
                          export_optimize_animation_size=False, export_optimize_animation_keep_anim_armature=True, export_force_sampling=True,
                          export_image_format='JPEG', export_jpeg_quality=88)
print('EXPORTED', OUT)
