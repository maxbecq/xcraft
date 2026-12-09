"""Seth v1 rigged by Meshy (09/12) packed for the game's clip path (models.ts CHARACTERS), as odin_rig.py packs Odin:
the Meshy rig with its clips renamed to the game's roles (idle, walk, attack), and his forked sceptre, cut from the old
static model (its 'sceptre' part, tools/meshy/sethprep.py), on a bone of its own ('Sceptre', child of Hips) keyed every
frame on his right fist: not in the body's mesh (the user 09/12). At rest and walking it hangs from the fist, fork
down, forward and out to his right, its fork just over the ground, clear of his legs in every frame (step 3, which prints
its least distance to his legs and to the ground, frame by frame). His attack is an estoc keyed here by hand (step 3b,
the user 09/12), Meshy's swing dropped: the spear over his shoulder, or with SETH_ESTOC=B his arm drawn back. Its texture baked off the old atlas onto a 512 px one of its own. Prints the
walk's stride and the attack's tip frame by frame, for units.ts CLIP_STRIDE and CLIP_IMPACT.
Usage: blender -b --factory-startup --disable-autoexec --python sethrigpack.py -- seth-anims.glb seth-marche.glb old.glb out.glb
  seth-anims.glb: the rig with Idle and Attack (meshy_animate, actions 0 and 4); seth-marche.glb: the rig's walk
  old.glb: git show 9173d213:public/models/seth-meshy.glb (the static Seth of 04/12, 3.23 high, its 'sceptre' part)
then: cp out.glb public/models/seth-meshy.glb && SIZE=2048 bash tools/meshy/compress.sh public/models/seth-meshy.glb"""
import bpy, sys, math
import numpy as np
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree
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
# 3. where it goes, frame by frame: its grip in his fist; at rest and walking hung down and out from it (HEADINGS: how far
# from his facing towards his right, degrees), as steep as leaves its fork GROUND over the ground, turned out (another
# heading) if it came within CLEAR of his legs and feet (the user 09/12: « Corriger le sceptre et sa position s'il rentre
# dans la jambe »); striking, on the estoc's line (3b). Distances to the legs' vertices, dense enough (about 1 cm) to stand
# for their surface.
GROUND, CLEAR = 0.015, 0.03
HEADINGS = [35, 50, 65, 80, 95, 20, 110]
u = (OLD_TIP - OLD_GRIP).normalized()
V = np.array([v.co[:] for v in sp.data.vertices])
LEGS = ('UpLeg', 'Leg', 'Foot', 'ToeBase')
legg = {g.index for g in body.vertex_groups if g.name.startswith(('Left', 'Right')) and g.name.endswith(LEGS)}
legv = [v.index for v in body.data.vertices if sum(g.weight for g in v.groups if g.group in legg) > 0.5]
def place(S): M = np.array(S); return V @ M[:3, :3].T + M[:3, 3]
def legs():
    ev = body.evaluated_get(bpy.context.evaluated_depsgraph_get()); me = ev.to_mesh(); mw = ev.matrix_world
    t = KDTree(len(legv))
    for n, i in enumerate(legv): t.insert(mw @ me.vertices[i].co, n)
    t.balance(); ev.to_mesh_clear(); return t
def clearance(t, S): return min(t.find(Vector(p))[2] for p in place(S))
low = lambda S: place(S)[:, 2].min()
def bisect(f, a, b, n=24):  # f(a) true, f(b) false: the last x still true
    for _ in range(n):
        m = (a + b) / 2
        if f(m): a = m
        else: b = m
    return a
def hung(G, deg):  # down and out from the fist, as steep as the ground lets it
    hd = Vector((-math.sin(math.radians(deg)), -math.cos(math.radians(deg)), 0))
    at = lambda th: Matrix.Translation(G) @ u.rotation_difference(hd * math.cos(th) - Vector((0, 0, math.sin(th)))).to_matrix().to_4x4() @ Matrix.Scale(k, 4)
    ok = lambda th: low(at(th)) >= GROUND
    top = math.radians(85)
    return at(top if ok(top) else bisect(ok, math.radians(-40), top))
hand = lambda: A @ pb['RightHand'].matrix
use(idle); sc.frame_set(span(idle)[0]); bpy.context.view_layer.update()
grip = hand().inverted() @ G  # the fist's point, on the hand bone
# 3b. the attack: an estoc keyed by hand (the user 09/12), Meshy's swing dropped, his arm never broken in the blow
# (« soit en le portant comme une lance au dessus de l'épaule, soit en reculant le bras vers l'arrière pour prendre de
# l'élan »). ESTOC A (default): the sceptre held high as a spear, his fist over his shoulder, the fork forward and down,
# then his arm driven forward and down along it, a plunging blow. ESTOC B (SETH_ESTOC=B): his arm drawn far back, elbow
# open, his chest turned to wind up; then a straight push forward, arm out, with his front leg. In both he stands left
# foot forward; the fork always points at the foe (AIM, where its tip goes, in his heights, before him; drawn out to his
# right while armed, clear of his body), and at the impact frame (IMPACT of LEN, units.ts CLIP_IMPACT) his arm is out
# straight from his shoulder to the foe, the sceptre on the same line, its tip on AIM (held up its shaft as needed, the
# butt out behind his fist). Each frame set from his idle's first: hips, spine, legs and arm aimed by hand (Meshy's
# bones' tails are not on the next joint)
import os
from mathutils import Quaternion
ESTOC = os.environ.get('SETH_ESTOC', 'A')
LEN, IMPACT = 36, 14
AIM = Vector((0, -0.52, 0.15))  # the foe 2.2 tiles before him (film.mjs), he 4.26 tiles high (CHARACTERS 3.23 x 1.65 x 0.8)
ARMED = {'A': Vector((-0.09, 0.05, 0.12)), 'B': Vector((-0.08, 0.17, -0.15))}[ESTOC]  # the fist armed, from his shoulder
ELBOW = {'A': Vector((-0.4, 0.1, -0.15)), 'B': Vector((-0.4, 0, -0.3))}[ESTOC]  # where the elbow goes, from his shoulder
AIM_OUT = {'A': Vector((-0.25, -0.5, 0.4)), 'B': Vector((-0.4, 0, 0.15))}[ESTOC]  # the fork's aim while armed, from AIM
H = height
order = []; todo = [b for b in pb if not b.parent]
while todo: b = todo.pop(0); order.append(b); todo += list(b.children)
use(idle); sc.frame_set(span(idle)[0]); bpy.context.view_layer.update()
BASE = {b.name: b.matrix_basis.copy() for b in order}
arm.animation_data.action = None  # set by hand from here, no clip under it
FEET0 = {s_: wpos(s_ + 'Foot') for s_ in ('Left', 'Right')}
def turn(b, frm, to):  # the bone (its children with it) turned about its head so that frm points along to
    h = A @ b.head
    b.matrix = Ai @ Matrix.Translation(h) @ frm.rotation_difference(to).to_matrix().to_4x4() @ Matrix.Translation(-h) @ A @ b.matrix
    bpy.context.view_layer.update()
def reach(top, mid, end, T, pole):  # two bones aimed so that end's head comes on T, the middle joint towards pole
    S, E, W = wpos(top), wpos(mid), wpos(end)
    la, lb = (E - S).length, (W - E).length
    d = min((T - S).length, (la + lb) * 0.999); ax = (T - S).normalized()
    x = (la * la - lb * lb + d * d) / (2 * d); y = math.sqrt(max(la * la - x * x, 0))
    up = pole - S; up = (up - ax * up.dot(ax)).normalized()
    turn(pb[top], E - S, ax * x + up * y)
    turn(pb[mid], wpos(end) - wpos(mid), T - wpos(mid))
def pose(w):  # w: 0 armed, 1 the blow home; his right shoulder returned
    for b in order: b.matrix_basis = BASE[b.name]
    bpy.context.view_layer.update()
    hp = pb['Hips']
    hp.matrix = Ai @ Matrix.Translation(Vector((0, -0.07 * w, -0.015 - 0.04 * w)) * H) @ A @ hp.matrix
    bpy.context.view_layer.update()
    lean = math.radians((-2 if ESTOC == 'A' else 0) + 16 * w)
    for n, k_ in (('Spine', 0.4), ('Spine01', 0.3), ('Spine02', 0.3)):
        turn(pb[n], Vector((0, 0, 1)), Quaternion((1, 0, 0), lean * k_) @ Vector((0, 0, 1)))
    if ESTOC == 'B':  # wound up: his right shoulder back
        for n in ('Spine', 'Spine01'):
            turn(pb[n], Vector((0, -1, 0)), Quaternion((0, 0, 1), math.radians(-11 * (1 - w))) @ Vector((0, -1, 0)))
    feet = {'Left': FEET0['Left'] + Vector((0, -0.08, 0)) * H, 'Right': FEET0['Right'] + Vector((0, 0.03, 0)) * H}
    for s_ in ('Left', 'Right'):
        rot = (A @ pb[s_ + 'Foot'].matrix).to_quaternion()
        hip = wpos(s_ + 'UpLeg')
        reach(s_ + 'UpLeg', s_ + 'Leg', s_ + 'Foot', feet[s_], (hip + feet[s_]) / 2 + Vector((0, -0.4, 0)) * H)
        f = pb[s_ + 'Foot']; m = A @ f.matrix
        f.matrix = Ai @ Matrix.Translation(m.to_translation()) @ rot.to_matrix().to_4x4(); bpy.context.view_layer.update()
    return wpos('RightArm')
# armed, held long, the blow, held home, back to armed. The blow itself fast (the user 09/12, « plus de rapidité sur le
# coup lui même »): held armed to f10, then gone in 4 frames, quickening to the impact (ease-in), smoothstep elsewhere
PATH = [(0, 0), (10, 0), (IMPACT, 1), (IMPACT + 4, 1), (LEN, 0)]
def w_at(f):
    for (fa, va), (fb, vb) in zip(PATH, PATH[1:]):
        if fa <= f <= fb:
            t = (f - fa) / (fb - fa); t = t * t if fb == IMPACT else t * t * (3 - 2 * t)
            return va + (vb - va) * t
    return 0
grip_hand = hand().inverted() @ G  # the fist's point on the hand bone, from the idle
TIP = (OLD_TIP - OLD_GRIP) * k
S1 = pose(1)
la = (wpos('RightForeArm') - wpos('RightArm')).length; lb = (wpos('RightHand') - wpos('RightForeArm')).length
D1 = (AIM * H - S1).normalized()
OFF = (hand() @ grip_hand - wpos('RightHand')).length  # wrist to fist
F1 = S1 + ((la + lb) * 0.995 + OFF) * D1  # his arm out straight at the foe, his fist on its line
SLIDE = TIP.length - (AIM * H - F1).length
A0, R0, R1 = ARMED.normalized(), ARMED.length * H, (F1 - S1).length
others = {g.index for g in body.vertex_groups if g.name not in ('RightArm', 'RightForeArm', 'RightHand')}
rest_of_him = [v.index for v in body.data.vertices if sum(g.weight for g in v.groups if g.group in others) > 0.5]
estoc, basis, near = {}, {}, []
for f in range(LEN + 1):
    # the fist swung about his shoulder from armed to the blow, the arm opening fast: never folded on the way
    w = w_at(f); S = pose(w)
    r = R0 + (R1 - R0) * min(1.0, 1.6 * w)
    T = S + (Quaternion().slerp(A0.rotation_difference(D1), w) @ A0) * r + Vector((-0.06 if ESTOC == 'A' else -0.14, 0, 0)) * H * 4 * w * (1 - w)
    aim = (AIM + AIM_OUT * (1 - w ** (3 if ESTOC == 'A' else 1))) * H  # held out until the blow comes home, clear of his head
    for _ in range(4):  # the fist on the sceptre's line from the wrist, then the arm aimed again
        d = (aim - T).normalized()
        reach('RightArm', 'RightForeArm', 'RightHand', T - d * OFF, S + ELBOW * H)
        turn(pb['RightHand'], hand() @ grip_hand - wpos('RightHand'), d)
    basis[f] = {b.name: b.matrix_basis.copy() for b in order}
    Gf = hand() @ grip_hand; d = (aim - Gf).normalized()
    estoc[f] = Matrix.Translation(Gf - d * SLIDE) @ u.rotation_difference(d).to_matrix().to_4x4() @ Matrix.Scale(k, 4)
    ev = body.evaluated_get(bpy.context.evaluated_depsgraph_get()); me = ev.to_mesh(); mw = ev.matrix_world
    kd = KDTree(len(rest_of_him))
    for n, i in enumerate(rest_of_him): kd.insert(mw @ me.vertices[i].co, n)
    kd.balance(); ev.to_mesh_clear()
    near.append(min(kd.find(Vector(q))[2] for q in place(estoc[f])))
    E = wpos('RightForeArm'); elbow = math.degrees((E - S).angle(wpos('RightHand') - E))
    if f in (0, 10, 11, 12, 13, IMPACT, 24, LEN): print('ESTOC %s f %d w %.2f fist off by %.3f elbow bent %.0f deg, arm to sceptre %.0f deg, tip %s, body %.3f' % (ESTOC, f, w, (Gf - T).length, elbow, math.degrees((Gf - S).angle(d)), tuple(round(c, 3) for c in estoc[f] @ (OLD_TIP - OLD_GRIP)), near[-1]))
print('ESTOC %s slide %.3f, sceptre to the rest of him min %.3f (frame %d)' % (ESTOC, SLIDE, min(near), near.index(min(near))))
bpy.data.actions.remove(attack)
attack = bpy.data.actions.new('attack'); use(attack)
for f in range(LEN + 1):
    for b in order:
        b.matrix_basis = basis[f][b.name]
        b.keyframe_insert('location', frame=f); b.keyframe_insert('rotation_quaternion', frame=f)
keys = {}
for act in (idle, walk, attack):
    use(act); keys[act.name] = []; prev = HEADINGS[0]
    for f in span(act):
        sc.frame_set(f); bpy.context.view_layer.update(); t = legs()
        if act is attack:
            S = estoc[f]
        else:
            Gf = hand() @ grip
            a = next((a for a in [prev] + HEADINGS if clearance(t, hung(Gf, a)) >= CLEAR), prev)
            S = hung(Gf, a); prev = a
        keys[act.name].append((f, S, clearance(t, S), low(S)))
    c = [x[2] for x in keys[act.name]]; z = [x[3] for x in keys[act.name]]
    print('SCEPTRE', act.name, 'legs min %.4f (frame %d)' % (min(c), keys[act.name][c.index(min(c))][0]), 'ground min %.4f max %.4f' % (min(z), max(z)))
    print('SCEPTRE', act.name, 'per frame (legs/ground)', ' '.join('%d:%.3f/%.3f' % (f, cl, z) for f, _, cl, z in keys[act.name]))
S0 = keys['idle'][0][1]
# 4. its bone: child of Hips, its rest at the armature's origin (odin_rig.py), keyed where step 3 put it
bpy.context.view_layer.objects.active = arm
for o in sc.objects: o.select_set(o == arm)
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones.new('Sceptre'); eb.head = (0, 0, 0); eb.tail = (0, 10, 0); eb.parent = arm.data.edit_bones['Hips']; eb.use_connect = False
bpy.ops.object.mode_set(mode='OBJECT')
sb = pb['Sceptre']; sb.rotation_mode = 'QUATERNION'; S_rest = arm.data.bones['Sceptre'].matrix_local.copy()
for act in (idle, walk, attack):
    use(act)
    for f, S, _, _ in keys[act.name]:
        sc.frame_set(f); bpy.context.view_layer.update()
        sb.matrix = Ai @ S @ S0.inverted() @ A @ S_rest; bpy.context.view_layer.update()
        sb.keyframe_insert('location', frame=f); sb.keyframe_insert('rotation_quaternion', frame=f)
# 5. measures: the walk's stride (each foot's reach fore and aft of the hips, two steps a cycle), the attack's swing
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
    print('ATTACK f %d (%.2f) tip %.2f %.2f %.2f' % (f, (f - fr[0]) / (fr[-1] - fr[0]), *(estoc[f] @ (OLD_TIP - OLD_GRIP))))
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
