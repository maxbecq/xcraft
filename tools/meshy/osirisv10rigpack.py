"""Osiris v10 rigged by Meshy (meshy_rig, its free walk) packed for the game's clip path (models.ts CHARACTERS), as
osirisrigpack.py packed Osiris v2: the user 16/12 on the walk v2 « mettre une animation de marche générique », « B, Meshy ».
The rig's walk named 'walk'; his rest a still hold of the rig's own pose (arms crossed as modelled, crook and flail in
his fists), a faint breath in his chest, named 'idle'. The arms held still in the walk (STILL). Prints how far the fists
move through the walk; the stride for units.ts CLIP_STRIDE comes from tools/meshy/foulee.py (k 1, drawn 3.29 × UNIT_SCALE).
Usage: blender -b --factory-startup --disable-autoexec --python osirisv10rigpack.py -- osiris-rig.glb osiris-marche.glb out.glb
then: cp out.glb public/models/osiris-meshy.glb && SIZE=2048 bash tools/meshy/compress.sh public/models/osiris-meshy.glb"""
import bpy, sys, math
from mathutils import Matrix, Quaternion
a = sys.argv[sys.argv.index('--') + 1:]
RIG, MARCHE, OUT = a[:3]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.fps = 30  # Meshy's clips at 30 fps: whole frames
bpy.ops.import_scene.gltf(filepath=RIG)
arm = next(o for o in sc.objects if o.type == 'ARMATURE')
meshes = [o for o in sc.objects if o.type == 'MESH' and o.parent == arm]
for o in list(sc.objects):
    if o is not arm and o not in meshes: bpy.data.objects.remove(o)  # the importer's bone shape
for x in list(bpy.data.actions): bpy.data.actions.remove(x)
before, objs = set(bpy.data.actions), set(sc.objects)
bpy.ops.import_scene.gltf(filepath=MARCHE)
new = list(set(bpy.data.actions) - before)
assert new, 'no action in the walk file'
walk = max(new, key=lambda x: x.frame_range[1] - x.frame_range[0]); walk.name = 'walk'
for x in new:
    if x is not walk: bpy.data.actions.remove(x)
for o in set(sc.objects) - objs: bpy.data.objects.remove(o)
if not arm.animation_data: arm.animation_data_create()
def use(act):
    arm.animation_data.action = act
    if act.slots: arm.animation_data.action_slot = act.slots[0]
def span(act): return range(int(round(act.frame_range[0])), int(round(act.frame_range[1])) + 1)
A = arm.matrix_world.copy(); pb = arm.pose.bones
wpos = lambda n: A @ pb[n].head
order = []; todo = [b for b in pb if not b.parent]
while todo: b = todo.pop(0); order.append(b); todo += list(b.children)
# the rest: the rig's own pose held still, a faint breath in the chest (BREATH, degrees)
BREATH = 0.6
idle = bpy.data.actions.new('idle'); use(idle)
for b in order: b.matrix_basis = Matrix.Identity(4)
for f in (0, 30, 60):
    for b in order:
        b.keyframe_insert('location', frame=f); b.keyframe_insert('rotation_quaternion', frame=f)
sp = pb.get('Spine01') or pb.get('Spine')
if sp:
    base = sp.rotation_quaternion.copy()
    sp.rotation_quaternion = base @ Quaternion((1, 0, 0), math.radians(BREATH)); sp.keyframe_insert('rotation_quaternion', frame=30)
    sp.rotation_quaternion = base
# the arms still through the walk (the user 16/12 on walk v3: « Les bras doivent rester immobile »): every key of the
# shoulders', arms', forearms' and hands' bones (fingers too) set to the rest pose, the fists crossed as modelled
STILL = ('Shoulder', 'Arm', 'ForeArm', 'Hand')
def still(name): return any(name.startswith(s) and name[len(s):] in STILL or name.startswith(s + 'Hand') for s in ('Left', 'Right'))
for l in walk.layers:
    for st in l.strips:
        for cb in st.channelbags:
            for fc in cb.fcurves:
                n = fc.data_path.split('"')[1] if fc.data_path.startswith('pose.bones') else ''
                if not still(n): continue
                rest = (1, 0, 0, 0)[fc.array_index] if fc.data_path.endswith('rotation_quaternion') else 1 if fc.data_path.endswith('scale') else 0
                for kp in fc.keyframe_points: kp.co.y = kp.handle_left.y = kp.handle_right.y = rest
                fc.update()
use(walk); fw = {n: [] for n in ('LeftFoot', 'RightFoot')}; hips = []; fists = {n: [] for n in ('LeftHand', 'RightHand')}
for f in span(walk):
    sc.frame_set(f); bpy.context.view_layer.update()
    hips.append(wpos('Hips').y)
    for n in fw: fw[n].append(wpos(n).y - wpos('Hips').y)
    for n in fists: fists[n].append(wpos(n) - wpos('Hips'))
step = sum(max(v) - min(v) for v in fw.values()) / 2
print('WALK', walk.frame_range[:], 'step', round(step, 3), 'stride (two steps)', round(2 * step, 3), 'hips travel', round(hips[-1] - hips[0], 3))
for n, p in fists.items():
    print('FIST', n, 'travel', round(max((q - p[0]).length for q in p), 3))
arm.animation_data.action = None
for x in (idle, walk):
    x.use_fake_user = True
    for slot in x.slots:
        if slot.target_id_type == 'OBJECT': slot.name_display = arm.name
for o in sc.objects: o.select_set(o is arm or o in meshes)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animation_mode='ACTIONS', export_yup=True,
                          export_optimize_animation_size=False, export_optimize_animation_keep_anim_armature=True, export_force_sampling=True,
                          export_image_format='JPEG', export_jpeg_quality=88)
print('EXPORTED', OUT)
