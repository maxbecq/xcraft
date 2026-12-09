"""Osiris v2 rigged by Meshy (09/12) packed for the game's clip path (models.ts CHARACTERS), as sethrigpack.py packs Seth:
the Meshy rig with its clips renamed to the game's roles (idle, walk, attack). No weapon (the user 09/12: none for now).
Prints the walk's stride, the attack's fist frame by frame (units.ts CLIP_STRIDE, CLIP_IMPACT) and where his glowing eyes
are on the model at rest (glTF frame: their bright green-cyan texels on his face, for units.ts eyeHalo).
Usage: blender -b --factory-startup --disable-autoexec --python osirisrigpack.py -- osiris-anims.glb osiris-marche.glb out.glb
then: cp out.glb public/models/osiris-meshy.glb && SIZE=2048 bash tools/meshy/compress.sh public/models/osiris-meshy.glb"""
import bpy, sys
import numpy as np
a = sys.argv[sys.argv.index('--') + 1:]
ANIMS, MARCHE, OUT = a[:3]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.fps = 30  # Meshy's clips at 30 fps: whole frames
bpy.ops.import_scene.gltf(filepath=ANIMS)
arm = next(o for o in sc.objects if o.type == 'ARMATURE'); body = next(o for o in sc.objects if o.type == 'MESH' and o.parent == arm)
for o in list(sc.objects):
    if o not in (arm, body): bpy.data.objects.remove(o)  # the importer's bone shape
roles = {'Idle': 'idle', 'Attack': 'attack'}
for x in list(bpy.data.actions):
    r = next((v for k, v in roles.items() if x.name.startswith(k)), None)
    if r: x.name = r
    else: bpy.data.actions.remove(x)
before, objs = set(bpy.data.actions), set(sc.objects)
bpy.ops.import_scene.gltf(filepath=MARCHE)
for x in set(bpy.data.actions) - before: x.name = 'walk'
for o in set(sc.objects) - objs: bpy.data.objects.remove(o)
idle, walk, attack = (bpy.data.actions[n] for n in ('idle', 'walk', 'attack'))
def use(act):
    arm.animation_data.action = act
    if act.slots: arm.animation_data.action_slot = act.slots[0]
def span(act): return range(int(round(act.frame_range[0])), int(round(act.frame_range[1])) + 1)
for x in (idle, walk, attack): print('ACTION', x.name, x.frame_range[:])
A = arm.matrix_world.copy(); pb = arm.pose.bones
wpos = lambda n: A @ pb[n].head
# his eyes at rest: the bright green-cyan texels of his face (the headdress's cyan bars are wider than it, and behind)
arm.data.pose_position = 'REST'; bpy.context.view_layer.update()
img = next(i for i in bpy.data.images if i.size[0] >= 1024)
W, H = img.size; px = np.array(img.pixels[:], np.float32).reshape(H, W, 4)
me = body.data; uv = me.uv_layers.active.data; mw = body.matrix_world
top = max((mw @ v.co).z for v in me.vertices); print('HEIGHT', round(top, 3))
eyes = {1: [], -1: []}
for poly in me.polygons:
    for li in poly.loop_indices:
        co = mw @ me.vertices[me.loops[li].vertex_index].co
        if abs(co.x) > 0.09 or co.y > -0.02 or not (1.35 < co.z < 1.75): continue  # the face: forward (-y), round the head's height
        u, v = uv[li].uv
        r, g, b, _ = px[int(v * H) % H, int(u * W) % W]
        if g > 0.6 and b > 0.45 and r < 0.5: eyes[1 if co.x > 0 else -1].append((co.x, co.z, -co.y))
for s, p in eyes.items():
    if p: P = np.array(p); print('EYE', s, len(P), 'mean (glTF)', P.mean(0).round(4), 'min', P.min(0).round(4), 'max', P.max(0).round(4))
arm.data.pose_position = 'POSE'; bpy.context.view_layer.update()
use(walk); fw = {n: [] for n in ('LeftFoot', 'RightFoot')}; hips = []
for f in span(walk):
    sc.frame_set(f); bpy.context.view_layer.update()
    hips.append(wpos('Hips').y)
    for n in fw: fw[n].append(wpos(n).y - wpos('Hips').y)
step = sum(max(v) - min(v) for v in fw.values()) / 2
print('WALK step', round(step, 3), 'stride (two steps)', round(2 * step, 3), 'hips travel', round(hips[-1] - hips[0], 3))
use(attack); fr = list(span(attack))
for f in fr:
    sc.frame_set(f); bpy.context.view_layer.update()
    print('ATTACK f %d (%.2f) right fist %.2f %.2f %.2f left %.2f %.2f %.2f' % (f, (f - fr[0]) / (fr[-1] - fr[0]), *wpos('RightHand'), *wpos('LeftHand')))
arm.animation_data.action = None
for x in (idle, walk, attack):
    x.use_fake_user = True
    for slot in x.slots:
        if slot.target_id_type == 'OBJECT': slot.name_display = arm.name
for o in sc.objects: o.select_set(o in (arm, body))
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animation_mode='ACTIONS', export_yup=True,
                          export_optimize_animation_size=False, export_optimize_animation_keep_anim_armature=True, export_force_sampling=True,
                          export_image_format='JPEG', export_jpeg_quality=88)
print('EXPORTED', OUT)
