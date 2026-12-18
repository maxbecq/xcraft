"""Osiris v10's blow (the user 16/12: « La marche est validée. Maintenant un geste d'attaque. »), keyed by hand on his
packed Meshy rig (tools/meshy/osirisv10rigpack.py's output) as an 'attack' clip, exported alone, then added to the
packed model by tools/meshy/glbaddanim.py (his idle and validated walk untouched). Arms crossed as modelled, crook and flail in his fists: the crossed fists raised before his chest, his chest drawn
back and turned (wind-up), then thrust forward at his foe, his chest over them (the blow), held, then back to rest.
One loop covers the sim's whole cooldown (units.ts CLIP_IMPACT: the blow lands at IMPACT of it).
Usage: python3 tools/meshy/osirismains.py packed.glb packed-hands.glb (his fists, crook and flail bound to his hands)
then: blender -b --factory-startup --python osirisattaque.py -- packed-hands.glb attack.glb [render_dir]
then: python3 tools/meshy/glbaddanim.py packed-hands.glb attack.glb out.glb && cp out.glb public/models/osiris-meshy.glb && SIZE=2048 bash tools/meshy/compress.sh public/models/osiris-meshy.glb"""
import bpy, sys, math, os
from mathutils import Matrix, Quaternion, Vector
a = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = a[:2]
RENDER = a[2] if len(a) > 2 else None
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene  # 24 fps, as the import read his clips: their times kept on export
bpy.ops.import_scene.gltf(filepath=SRC)
arm = next(o for o in sc.objects if o.type == 'ARMATURE')
meshes = [o for o in sc.objects if o.type == 'MESH' and o.parent == arm]
for o in list(sc.objects):
    if o is not arm and o not in meshes: bpy.data.objects.remove(o)
if not arm.animation_data: arm.animation_data_create()
A = arm.matrix_world.copy(); Ai = A.inverted(); pb = arm.pose.bones
order = []; todo = [b for b in pb if not b.parent]
while todo: b = todo.pop(0); order.append(b); todo += list(b.children)
LEN = 72  # frames at 24 fps: 3 s, the sim's cooldown (any length works: the game stretches it over the cooldown)
IMPACT = 0.9
# lean about the hips, arms about the shoulders, both about his side-to-side axis, so the crossed fists stay together;
# the turn about the vertical
# (share of the loop, chest lean forward, arms raised forward, chest turned to his left, all in degrees): the arms
# raised no higher than this, Meshy's weights tearing his chest and apron beyond it (wound up at -84, 16/12)
KEYS = [(0.0, 14, -40, -8), (0.22, 0, 0, 0), (0.58, 0, 0, 0), (0.8, -14, -34, 28), (0.85, -17, -38, 32), (IMPACT, 26, -62, -16), (0.95, 23, -58, -13), (1.0, 14, -40, -8)]
if os.environ.get('OSIRIS_KEYS'): KEYS = eval(os.environ['OSIRIS_KEYS'])  # tuning
X = Vector((1, 0, 0))
Z = Vector((0, 0, 1))
def turn(b, ang, about, axis=X):
    h = A @ about
    b.matrix = Ai @ Matrix.Translation(h) @ Quaternion(axis, math.radians(ang)).to_matrix().to_4x4() @ Matrix.Translation(-h) @ A @ b.matrix
    bpy.context.view_layer.update()
act = bpy.data.actions.new('attack'); arm.animation_data.action = act
for u, lean, up, *tw in KEYS:
    tw = tw[0] if tw else 0
    f = round(u * LEN)
    for b in order: b.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    turn(pb['Spine02'], lean * 0.5, pb['Spine02'].head)
    turn(pb['Spine'], lean * 0.5, pb['Spine'].head)
    if tw: turn(pb['Spine02'], tw, pb['Spine02'].head, Z)
    for s in ('Left', 'Right'): turn(pb[s + 'Arm'], up, pb[s + 'Arm'].head)
    for b in order:
        b.keyframe_insert('location', frame=f); b.keyframe_insert('rotation_quaternion', frame=f)
print('ATTACK', act.frame_range[:], 'impact frame', round(IMPACT * LEN))
for u, *_ in KEYS:
    sc.frame_set(round(u * LEN)); bpy.context.view_layer.update()
    print('KEY %.2f f %d fists %s %s head %s' % (u, round(u * LEN), tuple(round(c, 2) for c in A @ pb['RightHand'].head), tuple(round(c, 2) for c in A @ pb['LeftHand'].head), tuple(round(c, 2) for c in A @ pb['Head'].head)))
if RENDER:
    # stills: rest, wound up, the blow, held; front, 3/4, profile
    sc.render.engine = 'BLENDER_WORKBENCH'; sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = os.environ.get('OSIRIS_SHADE', 'TEXTURE')
    sc.render.resolution_x, sc.render.resolution_y = 420, 620
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = 2.3
    for u in (0.4, 0.85, IMPACT, 0.95):
        sc.frame_set(round(u * LEN))
        for name, az in (('face', 0), ('34', 40), ('profil', 90)):
            r = math.radians(az); cam.location = (6 * math.sin(r), -6 * math.cos(r), 1.0)
            cam.rotation_euler = (math.radians(90), 0, r)
            sc.render.filepath = os.path.join(RENDER, 'a%.2f-%s.png' % (u, name)); bpy.ops.render.render(write_still=True)
arm.animation_data.action = None
# back to the rest pose before export: the bones the walk does not key would carry the last pose set here into it
for b in order: b.matrix_basis = Matrix.Identity(4)
bpy.context.view_layer.update()
# only the attack exported: tools/meshy/glbaddanim.py adds it to the packed model, his validated walk and idle left
# byte for byte as they are (a re-export resampled the walk, 16/12)
for x in list(bpy.data.actions):
    if x is not act: bpy.data.actions.remove(x)
act.use_fake_user = True
for slot in act.slots:
    if slot.target_id_type == 'OBJECT': slot.name_display = arm.name
for o in sc.objects: o.select_set(o is arm or o in meshes)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animation_mode='ACTIONS', export_yup=True,
                          export_optimize_animation_size=False, export_optimize_animation_keep_anim_armature=True, export_force_sampling=True,
                          export_image_format='JPEG', export_jpeg_quality=88)
print('EXPORTED', OUT)
