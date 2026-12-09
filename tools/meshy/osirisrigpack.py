"""Osiris v2 rigged by Meshy (09/12) packed for the game's clip path (models.ts CHARACTERS), as sethrigpack.py packs Seth:
the Meshy rig with its clips renamed to the game's roles (idle, walk, attack). No weapon (the user 09/12: none for now).
The walk's arms swing ARM_SWING of Meshy's; Meshy's idle is replaced by a still mummy's rest, arms crossed on his chest
(the user 09/12), with how near the forearms and hands come to his trunk.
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
import math
from mathutils import Matrix, Vector, Quaternion
from mathutils.bvhtree import BVHTree
order = []; todo = [b for b in pb if not b.parent]
while todo: b = todo.pop(0); order.append(b); todo += list(b.children)
def bags(act): return [cb for l in act.layers for st in l.strips for cb in st.channelbags]
# the walk's arms swinging ARM_SWING of Meshy's (the user 09/12: « balancement des bras réduit »): each arm bone's turn
# drawn towards its mean over the cycle, the arms held near the body as they swing
ARM_SWING = 0.35
ARMS = [s + n for s in ('Left', 'Right') for n in ('Shoulder', 'Arm', 'ForeArm')]
for cb in bags(walk):
    for n in ARMS:
        fcs = sorted((fc for fc in cb.fcurves if fc.data_path == f'pose.bones["{n}"].rotation_quaternion'), key=lambda fc: fc.array_index)
        if len(fcs) != 4: continue
        keys = [Quaternion([fc.keyframe_points[i].co.y for fc in fcs]) for i in range(len(fcs[0].keyframe_points))]
        qs = [q if q.dot(keys[0]) >= 0 else -q for q in keys]
        mean = Quaternion([sum(q[c] for q in qs) for c in range(4)]).normalized()  # (a 4D Vector's normalized() leaves w out)
        for i, q in enumerate(qs):
            r = mean.slerp(q, ARM_SWING)
            if r.dot(keys[i]) < 0: r.negate()  # on the key's own side, or the curve between two keys swings through nothing
            for c, fc in enumerate(fcs):
                kp = fc.keyframe_points[i]; d = r[c] - kp.co.y
                kp.co.y += d; kp.handle_left.y += d; kp.handle_right.y += d
        for fc in fcs: fc.update()
# the rest: still as a mummy (the user 09/12), his fists crossed on his chest near the other shoulder, as Osiris holds
# crook and flail; upright on his rest pose (Meshy's A-pose, feet together), the arms aimed by hand, each hand laid
# on his chest towards the other shoulder; then held, a faint breath in his chest (BREATH, degrees)
BREATH = 0.6
rest = bpy.data.actions.new('rest_still'); use(rest)
for b in order: b.matrix_basis = Matrix.Identity(4)
bpy.context.view_layer.update()
sh = {s: wpos(s + 'Arm') for s in ('Left', 'Right')}
ev = body.evaluated_get(bpy.context.evaluated_depsgraph_get()); me0 = ev.to_mesh(); mw0 = ev.matrix_world
zc = (sh['Left'].z + sh['Right'].z) / 2
front = min((mw0 @ v.co).y for v in me0.vertices if abs((mw0 @ v.co).x) < 0.12 and zc - 0.3 < (mw0 @ v.co).z < zc - 0.05)
def fingers(side):  # the hand's middle, from the wrist
    g = body.vertex_groups[side + 'Hand'].index
    ev = body.evaluated_get(bpy.context.evaluated_depsgraph_get()); me = ev.to_mesh(); mw = ev.matrix_world
    pts = [mw @ me.vertices[v.index].co for v in body.data.vertices if any(x.group == g and x.weight > 0.5 for x in v.groups)]
    ev.to_mesh_clear(); return sum(pts, Vector()) / len(pts)
ev.to_mesh_clear()
CROSS = [float(x) for x in __import__('os').environ.get('OSIRIS_CROSS', '0.15,0.07,0.12,0.03').split(',')]  # wrist in by, before his chest, under the shoulder, right over left
Ai = A.inverted()
POLE = [float(x) for x in __import__('os').environ.get('OSIRIS_POLE', '1.15,-0.03,0.17').split(',')]
HAND = [float(x) for x in __import__('os').environ.get('OSIRIS_HAND', '0.7,0.6').split(',')]  # fingers out to the shoulder, back to the chest, per up
def turn(b, frm, to):  # the bone (its children with it) turned about its head, so that frm points along to
    h = A @ b.head
    b.matrix = Ai @ Matrix.Translation(h) @ frm.rotation_difference(to).to_matrix().to_4x4() @ Matrix.Translation(-h) @ A @ b.matrix
    bpy.context.view_layer.update()
# the arms aimed by hand (Meshy's bones' tails are not on the next joint): the upper arm down to the elbow by his ribs,
# a little before his chest, the forearm across to the wrist; his arms are short, the wrists cross before his breastbone
for side, other, k in (('Right', 'Left', 1), ('Left', 'Right', 0)):
    o = sh[other]
    T = Vector((o.x * CROSS[0], front - CROSS[1] - CROSS[3] * k, zc - CROSS[2] - 0.03 * k))
    P = Vector((sh[side].x * POLE[0], front - POLE[1], zc - POLE[2]))
    S, E = wpos(side + 'Arm'), wpos(side + 'ForeArm')
    turn(pb[side + 'Arm'], E - S, P - S)
    E, W = wpos(side + 'ForeArm'), wpos(side + 'Hand')
    turn(pb[side + 'ForeArm'], W - E, T - E)
    hand = pb[side + 'Hand']
    out = 1 if wpos(side + 'Hand').x > 0 else -1
    turn(hand, fingers(side) - wpos(side + 'Hand'), Vector((out * HAND[0], HAND[1], 1)))  # on, to the other shoulder
    print('CROSS', side, 'elbow', tuple(round(c, 3) for c in wpos(side + 'ForeArm')), 'wrist', tuple(round(c, 3) for c in wpos(side + 'Hand')), 'target', tuple(round(c, 3) for c in T))
for f in (0, 30, 60):
    for b in order:
        b.keyframe_insert('location', frame=f); b.keyframe_insert('rotation_quaternion', frame=f)
sp = pb['Spine01']; base = sp.rotation_quaternion.copy()
sp.rotation_quaternion = base @ Quaternion((1, 0, 0), math.radians(BREATH)); sp.keyframe_insert('rotation_quaternion', frame=30)
sp.rotation_quaternion = base
bpy.data.actions.remove(idle); rest.name = 'idle'; idle = rest
# the hands and forearms kept out of his body: the least distance of their vertices before the trunk's faces
# (signed by the nearest face's normal: below zero, inside it; the trunk is open, so only near it)
def part(names):
    g = {x.index for x in body.vertex_groups if x.name in names}
    return {v.index for v in body.data.vertices if sum(w.weight for w in v.groups if w.group in g) > 0.5}
TRUNK = part({'Hips', 'Spine', 'Spine01', 'Spine02', 'neck'})
FORE = part({s + n for s in ('Left', 'Right') for n in ('ForeArm', 'Hand')})
TRUNK_FACES = [list(p.vertices) for p in body.data.polygons if all(i in TRUNK for i in p.vertices)]
def clearance():
    ev = body.evaluated_get(bpy.context.evaluated_depsgraph_get()); me = ev.to_mesh(); mw = ev.matrix_world
    bvh = BVHTree.FromPolygons([mw @ v.co for v in me.vertices], TRUNK_FACES)
    worst, at = 1e9, None
    for i in FORE:
        p = mw @ me.vertices[i].co; q, n, _, d = bvh.find_nearest(p)
        v = -d if (p - q).dot(n) < 0 and d < 0.05 else d  # farther, a face turned away (under the arm), not inside
        if v < worst: worst, at = v, p
    ev.to_mesh_clear(); return '%.3f at %s' % (worst, tuple(round(c, 3) for c in at))
for f in (0, 15, 30):
    sc.frame_set(f); bpy.context.view_layer.update()
    print('IDLE f%d hands/forearms to trunk %s, fists %s %s' % (f, clearance(), tuple(round(c, 3) for c in wpos('RightHand')), tuple(round(c, 3) for c in wpos('LeftHand'))))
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
