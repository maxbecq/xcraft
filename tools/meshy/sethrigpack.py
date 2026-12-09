"""Seth v1 rigged by Meshy (09/12) packed for the game's clip path (models.ts CHARACTERS), as odin_rig.py packs Odin:
the Meshy rig with its clips renamed to the game's roles (idle, walk, attack), and his forked sceptre, cut from the old
static model (its 'sceptre' part, tools/meshy/sethprep.py), on a bone of its own ('Sceptre', child of Hips) keyed every
frame on his right fist: not in the body's mesh (the user 09/12). It hangs from the fist as on the old model, fork down
and forward, turned so the fork comes to the ground before him at rest; its texture baked off the old atlas onto a
512 px one of its own. Prints the walk's stride and the attack's swing, for units.ts CLIP_STRIDE and CLIP_IMPACT.
Usage: blender -b --factory-startup --disable-autoexec --python sethrigpack.py -- seth-anims.glb seth-marche.glb old.glb out.glb
  seth-anims.glb: the rig with Idle and Attack (meshy_animate, actions 0 and 4); seth-marche.glb: the rig's walk
  old.glb: git show 9173d213:public/models/seth-meshy.glb (the static Seth of 04/12, 3.23 high, its 'sceptre' part)
then: cp out.glb public/models/seth-meshy.glb && SIZE=2048 bash tools/meshy/compress.sh public/models/seth-meshy.glb"""
import bpy, sys, math
from mathutils import Matrix, Vector
a = sys.argv[sys.argv.index('--') + 1:]
ANIMS, MARCHE, OLD, OUT = a[:4]
OLD_HEIGHT = 3.23  # the old model's, feet at 0
# On the old model (glTF frame: y up, z forward), units.ts FORK_TIP and godrig.ts seth's grip: his fist and the fork's tip,
# here in Blender's frame (x, -z, y)
OLD_GRIP, OLD_TIP = Vector((-0.72, -0.08, 1.32)), Vector((-0.788, -0.818, 0.095))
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
A = arm.matrix_world.copy(); Ai = A.inverted()
pb = arm.pose.bones
wpos = lambda n: A @ pb[n].head
# 1. where his fist closes at rest (idle's first frame): the middle of what the right hand carries
use(idle); sc.frame_set(span(idle)[0]); bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get(); ev = body.evaluated_get(dg); me = ev.to_mesh()
gi = body.vertex_groups['RightHand'].index
pts = [ev.matrix_world @ me.vertices[v.index].co for v in body.data.vertices if any(g.group == gi and g.weight > 0.5 for g in v.groups)]
ground = min((ev.matrix_world @ v.co).z for v in me.vertices)
G = sum(pts, Vector()) / len(pts)
ev.to_mesh_clear()
arm.data.pose_position = 'REST'; bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get(); ev = body.evaluated_get(dg); me = ev.to_mesh()
height = max((ev.matrix_world @ v.co).z for v in me.vertices) - min((ev.matrix_world @ v.co).z for v in me.vertices)
ev.to_mesh_clear(); arm.data.pose_position = 'POSE'; bpy.context.view_layer.update()
k = height / OLD_HEIGHT
print('HEIGHT', round(height, 3), 'k', round(k, 4), 'grip', tuple(round(c, 3) for c in G), 'ground', round(ground, 3))
# 2. the sceptre, its grip at the origin, in the old model's units
bpy.ops.import_scene.gltf(filepath=OLD)
sp = bpy.data.objects['sceptre']
for o in list(sc.objects):
    if o.name == 'seth' or (o.type == 'MESH' and o not in (body, sp)): bpy.data.objects.remove(o)
sp.data.transform(Matrix.Translation(-OLD_GRIP) @ sp.matrix_world); sp.matrix_world = Matrix.Identity(4)
# its texture: baked off the old body's atlas onto its own
bpy.context.view_layer.objects.active = sp
for o in sc.objects: o.select_set(o == sp)
old_uv = sp.data.uv_layers.active.name
uv = sp.data.uv_layers.new(name='bake'); sp.data.uv_layers.active = uv; sp.data.uv_layers[old_uv].active_render = True
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(island_margin=0.02); bpy.ops.object.mode_set(mode='OBJECT')
img = bpy.data.images.new('sceptre', 512, 512)
nt = sp.data.materials[0].node_tree
src = next(n for n in nt.nodes if n.type == 'TEX_IMAGE')
dst = nt.nodes.new('ShaderNodeTexImage'); dst.image = img; nt.nodes.active = dst
sc.render.engine = 'CYCLES'; sc.cycles.samples = 1; sc.cycles.device = 'CPU'
bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); metal = bsdf.inputs['Metallic'].default_value
bsdf.inputs['Metallic'].default_value = 0  # a metal has no diffuse colour to bake
bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, margin=4, use_clear=True)
bsdf.inputs['Metallic'].default_value = metal
src.image = img; nt.nodes.remove(dst); sp.data.uv_layers.remove(sp.data.uv_layers[old_uv]); img.pack()
# 3. at rest: from his fist down and forward as on the old model, the fork's tip on the ground
u = (OLD_TIP - OLD_GRIP).normalized(); L = k * (OLD_TIP - OLD_GRIP).length
h = G.z - (ground + k * OLD_TIP.z)
hd = Vector((u.x, u.y, 0)).normalized()
d = (hd * math.sqrt(max(L * L - h * h, 0)) - Vector((0, 0, min(h, L)))).normalized()
S0 = Matrix.Translation(G) @ u.rotation_difference(d).to_matrix().to_4x4() @ Matrix.Scale(k, 4)
print('TIP at rest', tuple(round(c, 3) for c in G + d * L))
# 4. its bone: child of Hips, its rest at the armature's origin (odin_rig.py), keyed on the fist in every clip
bpy.context.view_layer.objects.active = arm
for o in sc.objects: o.select_set(o == arm)
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones.new('Sceptre'); eb.head = (0, 0, 0); eb.tail = (0, 10, 0); eb.parent = arm.data.edit_bones['Hips']; eb.use_connect = False
bpy.ops.object.mode_set(mode='OBJECT')
sb = pb['Sceptre']; sb.rotation_mode = 'QUATERNION'; S_rest = arm.data.bones['Sceptre'].matrix_local.copy()
hand = lambda: A @ pb['RightHand'].matrix
use(idle); sc.frame_set(span(idle)[0]); bpy.context.view_layer.update()
off = hand().inverted() @ S0
for act in (idle, walk, attack):
    use(act)
    for f in span(act):
        sc.frame_set(f); bpy.context.view_layer.update()
        sb.matrix = Ai @ hand() @ off @ S0.inverted() @ A @ S_rest; bpy.context.view_layer.update()
        sb.keyframe_insert('location', frame=f); sb.keyframe_insert('rotation_quaternion', frame=f)
# 5. measures: the walk's stride (each foot's reach fore and aft of the hips, two steps a cycle), the attack's swing
use(walk); fw = {n: [] for n in ('LeftFoot', 'RightFoot')}; hips = []
for f in span(walk):
    sc.frame_set(f); bpy.context.view_layer.update()
    hips.append(wpos('Hips').y)
    for n in fw: fw[n].append(wpos(n).y - wpos('Hips').y)
step = sum(max(v) - min(v) for v in fw.values()) / 2
print('WALK step', round(step, 3), 'stride (two steps)', round(2 * step, 3), 'hips travel', round(hips[-1] - hips[0], 3))
use(attack); fr = list(span(attack)); prev = None
for f in fr:
    sc.frame_set(f); bpy.context.view_layer.update()
    p = (hand() @ off @ Vector((0, 0, 0)), (hand() @ off @ (OLD_TIP - OLD_GRIP)))
    v = (p[1] - prev).length * sc.render.fps if prev is not None else 0
    print('ATTACK f %d (%.2f) fist %.2f %.2f %.2f tip %.2f %.2f %.2f speed %.2f' % (f, (f - fr[0]) / (fr[-1] - fr[0]), *p[0], *p[1], v))
    prev = p[1]
# 6. the sceptre bound to its bone at the rest pose, where S0 puts it; the game's clips only
arm.animation_data.action = None
for b in pb: b.matrix_basis = Matrix.Identity(4)
bpy.context.view_layer.update()
sp.parent = arm; sp.parent_type = 'BONE'; sp.parent_bone = 'Sceptre'; bpy.context.view_layer.update(); sp.matrix_world = S0
for x in (idle, walk, attack):
    x.use_fake_user = True
    for slot in x.slots:
        if slot.target_id_type == 'OBJECT': slot.name_display = arm.name
for o in sc.objects: o.select_set(o in (arm, body, sp))
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animation_mode='ACTIONS', export_yup=True,
                          export_optimize_animation_size=False, export_optimize_animation_keep_anim_armature=True, export_force_sampling=True,
                          export_image_format='JPEG', export_jpeg_quality=88)
print('EXPORTED', OUT)
