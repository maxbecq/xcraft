"""Odin E rigged (Meshy): Gungnir bound to his right hand bone, upright through his fist at rest; renders face, 3/4 and
profile (turned left) at a frame of an action, ortho on mid grey; saves the .blend.
blender -b --factory-startup --disable-autoexec --python rendu_rig.py -- anims.glb lance.glb out_prefix action frame out.blend"""
import bpy, sys, math
from mathutils import Vector, Matrix
a = sys.argv[sys.argv.index('--') + 1:]
ANIMS, LANCE, OUT, ACT, FR, BLEND = a[0], a[1], a[2], a[3], int(a[4]), a[5]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=ANIMS)
sc = bpy.context.scene
for o in list(sc.objects):
    if o.name.startswith('Icosphere'): bpy.data.objects.remove(o)
import os
# another Meshy clip of the same rig (EXTRA glb): its action taken, its copy of him dropped
if os.environ.get('EXTRA'):
    before = set(bpy.data.objects); acts = set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=os.environ['EXTRA'])
    for o in set(bpy.data.objects) - before: bpy.data.objects.remove(o)
    for ac in set(bpy.data.actions) - acts: ac.name = os.environ.get('EXTRA_NAME', ac.name); print('EXTRA', ac.name, ac.frame_range[:])
arm = next(o for o in sc.objects if o.type == 'ARMATURE'); body = next(o for o in sc.objects if o.type == 'MESH')
import os
def fcurves(act):
    return act.fcurves if hasattr(act, 'fcurves') else [fc for l in act.layers for st in l.strips for cb in st.channelbags for fc in cb.fcurves]
# MIRROR: the EXTRA clip mirrored left for right (a clip that strikes with his left arm, his spear being in his right):
# each frame's pose read in armature space, reflected across his left-right plane (x), set on the twin bone, keyed anew
if os.environ.get('MIRROR') and os.environ.get('EXTRA_NAME'):
    src = bpy.data.actions[os.environ['EXTRA_NAME']]; src.name = 'mirror_src'
    if not arm.animation_data: arm.animation_data_create()
    arm.animation_data.action = src
    if src.slots: arm.animation_data.action_slot = src.slots[0]
    twin = lambda n: n.replace('Left', '#').replace('Right', 'Left').replace('#', 'Right')
    Sx = Matrix.Diagonal((-1, 1, 1, 1)); f0, f1 = int(src.frame_range[0]), int(src.frame_range[1]); mats = []
    for f in range(f0, f1 + 1):
        sc.frame_set(f); mats.append({pb.name: pb.matrix.copy() for pb in arm.pose.bones})
    dst = bpy.data.actions.new(os.environ['EXTRA_NAME']); arm.animation_data.action = dst
    order = []; todo = [b for b in arm.pose.bones if not b.parent]
    while todo: b = todo.pop(0); order.append(b); todo += list(b.children)
    for k, f in enumerate(range(f0, f1 + 1)):
        for pb in order:
            pb.rotation_mode = 'QUATERNION'; pb.matrix = Sx @ mats[k][twin(pb.name)] @ Sx; bpy.context.view_layer.update()
            pb.keyframe_insert('rotation_quaternion', frame=f); pb.keyframe_insert('location', frame=f)
    print('MIRROR', dst.name, f0, f1)
# Repos_droit: Meshy's Idle drawn back toward his rest pose (the board's, upright; the user: « c'est un roi. Il est droit
# et altier »), only REPOS_K of its motion kept: his breathing stays, its stoop and its quarter turn go
K = float(os.environ.get('REPOS_K', 0.2))
rd = bpy.data.actions['Idle'].copy(); rd.name = 'Repos_droit'; rd.use_fake_user = True  # kept in the saved .blend (odin_rig.py packs it)
for fc in fcurves(rd):
    prop = fc.data_path.split('.')[-1]
    if prop not in ('rotation_quaternion', 'location'): continue
    rest = 1.0 if prop == 'rotation_quaternion' and fc.array_index == 0 else 0.0
    for kp in fc.keyframe_points:
        kp.co.y = rest + (kp.co.y - rest) * K; kp.interpolation = 'LINEAR'
    fc.update()
# his arms from the rig's A pose down along his sides (the board): each upper arm turned ARM degrees about LOCAL_AXIS
from mathutils import Quaternion
ARM = float(os.environ.get('ARM', 0)); AX = os.environ.get('ARM_AXIS', 'Z')
def turn(act, bone, q2):
    fs = sorted([fc for fc in fcurves(act) if fc.data_path == f'pose.bones["{bone}"].rotation_quaternion'], key=lambda f: f.array_index)
    for i in range(len(fs[0].keyframe_points)):
        q = Quaternion([f.keyframe_points[i].co.y for f in fs]) @ q2
        for j, f in enumerate(fs): f.keyframe_points[i].co.y = q[j]
    for f in fs: f.update()
AXV = {'X': (1, 0, 0), 'Y': (0, 1, 0), 'Z': (0, 0, 1), '-X': (-1, 0, 0), '-Y': (0, -1, 0), '-Z': (0, 0, -1)}
ARM_R = float(os.environ.get('ARM_R', ARM))
if ARM: turn(rd, 'LeftArm', Quaternion(AXV[AX], math.radians(ARM)))
# ARM_L2: his free arm also swung ARM_L2 degrees about ARM_L2_AXIS (the user, 08/12: « le bras sans lance doit être un
# peu éloigné du corps sur le côté, et un peu reculé »)
ARM_L2 = float(os.environ.get('ARM_L2', 0))
if ARM_L2: turn(rd, 'LeftArm', Quaternion(AXV[os.environ.get('ARM_L2_AXIS', 'X')], math.radians(ARM_L2)))
if ARM_R: turn(rd, 'RightArm', Quaternion(AXV[AX], math.radians(-ARM_R)))
# his spear arm's elbow bent (the user, 08/12: « un angle de 90 degrés pour tenir la lance à la verticale »)
FORE = float(os.environ.get('FORE', 0))
if FORE: turn(rd, 'RightForeArm', Quaternion(AXV[os.environ.get('FORE_AXIS', 'X')], math.radians(FORE)))
# HAND: his spear hand turned HAND degrees about HAND_AXIS (the user, 08/12: « la main perpendiculaire à la lance »,
# « redresser un peu la main (le haut de main vers la gauche), pour que son axe soit le même que la lance »)
HAND = float(os.environ.get('HAND', 0))
if HAND: turn(rd, 'RightHand', Quaternion(AXV[os.environ.get('HAND_AXIS', 'Y')], math.radians(HAND)))
HAND2 = float(os.environ.get('HAND2', 0))
if HAND2: turn(rd, 'RightHand', Quaternion(AXV[os.environ.get('HAND2_AXIS', 'X')], math.radians(HAND2)))
# TURN_ACT: the same arm turns laid on the rendered clip too (a walk keeps his spear arm bent, his free arm low)
if os.environ.get('TURN_ACT') and ACT != 'Repos_droit':
    ta = bpy.data.actions[ACT]
    if ARM: turn(ta, 'LeftArm', Quaternion(AXV[AX], math.radians(ARM)))
    if ARM_R: turn(ta, 'RightArm', Quaternion(AXV[AX], math.radians(-ARM_R)))
    if FORE: turn(ta, 'RightForeArm', Quaternion(AXV[os.environ.get('FORE_AXIS', 'X')], math.radians(FORE)))
    if HAND: turn(ta, 'RightHand', Quaternion(AXV[os.environ.get('HAND_AXIS', 'Y')], math.radians(HAND)))
# Frappe: a short strike keyed by hand on the rest (the user, 08/12: « une autre animation avec un geste moins ample, qui
# soit davantage compatible avec une frappe de près »): a small draw back, a short jab down before his feet, back to rest;
# his spear arm and chest only, the spear's line from GRIP_* below. SHORT_* in degrees, SHORT_AX the arm's swing axis
if 'Frappe' in (os.environ.get('ACT_BUILD', ''),):
    fr = rd.copy(); fr.name = 'Frappe'
    # in guard from frame 10 (the spear tipped once at the ground before him), SHORT_REPEAT short jabs of 36 frames, out
    # of guard in the last 10: the jab itself a 15-20 cm push, the spear's line kept (GRIP_KEYS)
    REP = int(os.environ.get('SHORT_REPEAT', 2)); END = 10 + 36 * REP + 10
    prof = [(0, 0, 0, 0), (10, 0, 0, 0)]  # frame, arm, forearm, chest (degrees)
    for r in range(REP):
        ra, rf, rc, ha, hf, hc = [float(v) for v in os.environ.get('SHORT_PROF', '-4,24,-2,10,-30,6').split(',')]  # raised, then the blow: arm, forearm, chest
        b0 = 10 + 36 * r; prof += [(b0 + 8, ra, rf, rc), (b0 + 12, ra, rf, rc), (b0 + 16, ha, hf, hc), (b0 + 22, ha, hf, hc), (b0 + 32, 0, 0, 0), (b0 + 36, 0, 0, 0)]  # fist raised, then driven down: the spear stabs along its own line
    # dip, a 5th column: his whole body in the blow (the user, 09/12: « son corps n'est pas engagé dans le coup : se pencher
    # un peu vers l'avant et fléchir les jambes »): -0.3 as he draws up, 1 at the blow, read by STANCE below
    prof = [t + (0,) for t in prof]
    for r in range(REP):
        b0 = 10 + 36 * r
        for k, t in enumerate(prof):
            if t[0] in (b0 + 8, b0 + 12): prof[k] = t[:4] + (float(os.environ.get('SHORT_DIP_UP', -0.3)),)
            if t[0] in (b0 + 16, b0 + 22): prof[k] = t[:4] + (1.0,)
    prof.append((END, 0, 0, 0, 0))
    for fc in fcurves(fr):
        last = fc.evaluate(0)
        for kp in [k for k in fc.keyframe_points if k.co.x > 36][::-1]: fc.keyframe_points.remove(kp)
        for f in range(37, END + 1): fc.keyframe_points.insert(f, fc.evaluate(f % 36), options={'FAST'})  # the rest's breathing looped
        fc.update()
    AXS = AXV[os.environ.get('SHORT_AX', 'X')]
    def at(f, i):
        for a_, b_ in zip(prof, prof[1:]):
            if a_[0] <= f <= b_[0]: t = (f - a_[0]) / (b_[0] - a_[0]); t = t * t * (3 - 2 * t); return a_[i] + (b_[i] - a_[i]) * t
        return 0
    def turn_t(act, bone, ax, i):
        fs = sorted([fc for fc in fcurves(act) if fc.data_path == f'pose.bones["{bone}"].rotation_quaternion'], key=lambda f: f.array_index)
        for k in range(len(fs[0].keyframe_points)):
            f = fs[0].keyframe_points[k].co.x; q = Quaternion([g.keyframe_points[k].co.y for g in fs]) @ Quaternion(ax, math.radians(at(f, i)))
            for j, g in enumerate(fs): g.keyframe_points[k].co.y = q[j]
        for g in fs: g.update()
    # STANCE: weight s from rest into a crouched stance as the spear turns (2-12) and out of it (80-90); his back bent
    # LEAN_* degrees forward (Spine02 lower, Spine01 upper, more at each blow), his neck turned back by half
    def stance_w(f):
        ks = ((0, 0), (2, 0), (12, 1), (END - 12, 1), (END - 2, 0), (END, 0))
        for (fa, va), (fb, vb) in zip(ks, ks[1:]):
            if fa <= f <= fb: t = (f - fa) / max(fb - fa, 1); t = t * t * (3 - 2 * t); return va + (vb - va) * t
        return 0.0
    DIP = lambda f: at(f, 4)
    if os.environ.get('STANCE'):
        L1, L2, LD = [float(v) for v in os.environ.get('LEAN', '8,6,4').split(',')]
        SAX = AXV[os.environ.get('SHORT_SPINE', 'X')]
        def turn_f(act, bone, ax, fn):
            fs = sorted([fc for fc in fcurves(act) if fc.data_path == f'pose.bones["{bone}"].rotation_quaternion'], key=lambda f: f.array_index)
            for k in range(len(fs[0].keyframe_points)):
                f = fs[0].keyframe_points[k].co.x; q = Quaternion([g.keyframe_points[k].co.y for g in fs]) @ Quaternion(ax, math.radians(fn(f)))
                for j, g in enumerate(fs): g.keyframe_points[k].co.y = q[j]
            for g in fs: g.update()
    if os.environ.get('SHORT_SIDE'):  # his spear arm swung out to his side as he raises it, the shaft clear of his head
        turn_f(fr, 'RightArm', AXV[os.environ.get('ARM_AXIS', 'Z')], lambda f: float(os.environ['SHORT_SIDE']) * max(-DIP(f), 0))
    if os.environ.get('STANCE'):
        turn_f(fr, 'Spine02', SAX, lambda f: L1 * stance_w(f) + LD * DIP(f))
        turn_f(fr, 'Spine01', SAX, lambda f: L2 * stance_w(f) + LD * 0.6 * DIP(f))
        turn_f(fr, 'neck', SAX, lambda f: -0.5 * ((L1 + L2) * stance_w(f) + LD * 1.6 * DIP(f)))
    turn_t(fr, 'RightArm', AXS, 1); turn_t(fr, 'RightForeArm', AXV[os.environ.get('FORE_AXIS', 'X')], 2); turn_t(fr, 'Spine01', AXV[os.environ.get('SHORT_SPINE', 'X')], 3)
BIND = os.environ.get('BIND', 'Repos_droit')
# DAMP: the rendered clip drawn toward the rest pose, only DAMP of its motion kept (the user, 08/12, on the strike at the
# ground: « il plante encore sa lance loin » : less lunge, less reach, his arm lower)
DAMP = float(os.environ.get('DAMP', 1))
if DAMP < 1 and ACT != 'Repos_droit':
    restv = {(fc.data_path, fc.array_index): fc.evaluate(0) for fc in fcurves(rd)}
    for fc in fcurves(bpy.data.actions[ACT]):
        r0 = restv.get((fc.data_path, fc.array_index))
        if r0 is None: continue
        for kp in fc.keyframe_points: kp.co.y = r0 + (kp.co.y - r0) * DAMP; kp.handle_left.y = r0 + (kp.handle_left.y - r0) * DAMP; kp.handle_right.y = r0 + (kp.handle_right.y - r0) * DAMP
        fc.update()
arm.animation_data.action = bpy.data.actions[BIND]; sc.frame_set(0)
dg = bpy.context.evaluated_depsgraph_get()
ev = body.evaluated_get(dg); me = ev.to_mesh(); vs = [body.matrix_world @ v.co for v in me.vertices]; ev.to_mesh_clear()
lo = min(v.z for v in vs); hi = max(v.z for v in vs); H = hi - lo
pb = arm.pose.bones['RightHand']; head = arm.matrix_world @ pb.head; tail = arm.matrix_world @ pb.tail
cx_body = sum(v.x for v in vs) / len(vs); cy_body = sum(v.y for v in vs) / len(vs)
# the fist: 7 cm down the hand bone from the wrist (its glTF tail is not usable)
fist = head + ((arm.matrix_world.to_3x3() @ (pb.matrix.to_3x3() @ Vector((0, 1, 0)))).normalized() * 0.07)
# FIST_OFF (world metres at the bind frame): the shaft moved into the hollow of his fist (the user, 08/12: « la lance n'est
# pas placée exactement dans le creux de sa main mais la traverse »; found by ray casts from the shaft, gros_plan.py), kept
# in the hand's own frame for other grips
hand_rot = (arm.matrix_world.to_3x3() @ pb.matrix.to_3x3()).normalized()
FOFF = Vector([float(v) for v in os.environ.get('FIST_OFF', '0,0,0').split(',')])
if os.environ.get('FIST_AUTO'):  # the hollow found anew: the vertical line through his fist that his hand hides best from 4 sides
    from mathutils.bvhtree import BVHTree
    ev = body.evaluated_get(bpy.context.evaluated_depsgraph_get()); mh = ev.to_mesh(); mh.transform(body.matrix_world)
    bvh = BVHTree.FromPolygons([v.co.copy() for v in mh.vertices], [tuple(p.vertices) for p in mh.polygons]); ev.to_mesh_clear()
    views = [Vector((0, -1, 0)), Vector((0.707, -0.707, 0)), Vector((1, 0, 0)), Vector((-1, 0, 0)), Vector((-0.707, -0.707, 0))]
    def hidden(x, y, r=0.0195):
        tot = 0
        for d in views:
            hid = n = 0
            for z in (fist.z - 0.03, fist.z - 0.01, fist.z + 0.01, fist.z + 0.03):
                for k in range(16):
                    nr = Vector((math.cos(k * math.pi / 8), math.sin(k * math.pi / 8), 0))
                    if nr.dot(d) <= 0.05: continue
                    p = Vector((x, y, z)) + nr * r; n += 1
                    if bvh.ray_cast(p + d * 0.001, d, 0.5)[0] is not None: hid += 1
            tot += hid / n
        return tot / len(views)
    best = max(((hidden(fist.x + i * 0.005, fist.y + j * 0.005), i, j) for i in range(-14, 15) for j in range(-14, 15)), key=lambda t: (t[0], -abs(t[1]) - abs(t[2])))
    FOFF = Vector((best[1] * 0.005, best[2] * 0.005, 0)); print('FIST_AUTO', round(best[0], 3), [round(v, 3) for v in FOFF])
FOFF = FOFF + Vector([float(v) for v in os.environ.get('FIST_ADD', '0,0,0').split(',')])  # then nudged into the palm's hollow (coupe.py sections)
foff_local = hand_rot.inverted() @ FOFF; fist = fist + FOFF
bpy.ops.import_scene.gltf(filepath=LANCE); sp = bpy.context.selected_objects[0]
sp.scale = (H / 1.9,) * 3; sp.location = (fist.x, fist.y, lo); bpy.context.view_layer.update()
mw = sp.matrix_world.copy()
sp.parent = arm; sp.parent_type = 'BONE'; sp.parent_bone = 'RightHand'
bpy.context.view_layer.update(); sp.matrix_world = mw
print('H', round(H, 3), 'fist', [round(c, 3) for c in fist])
def use(act):
    arm.animation_data.action = act
    if hasattr(act, 'slots') and act.slots: arm.animation_data.action_slot = act.slots[0]  # a clip from another file: its own slot
use(bpy.data.actions[ACT])
# STANCE (the user, 09/12: « fléchir les jambes avec l'une d'entre elles un peu reculée »): his feet held on the floor by
# IK, his body lowered CROUCH m (more at each blow) and set back a little, his right foot stepped STEP m back and out
if os.environ.get('STANCE') and 'stance_w' in globals():
    CR, CRD, BK = [float(v) for v in os.environ.get('CROUCH', '0.09,0.04,0.04').split(',')]
    STP = Vector([float(v) for v in os.environ.get('STEP', '-0.04,0.28,0').split(',')])
    act = bpy.data.actions[ACT]; a0 = arm.location.copy(); A = arm.matrix_world.copy()
    sc.frame_set(0); bpy.context.view_layer.update()
    W = lambda b: arm.matrix_world @ arm.pose.bones[b].matrix
    foot0 = {sd: W(sd + 'Foot').copy() for sd in ('Left', 'Right')}  # each foot where it stands at rest, its turn kept
    def rot_about(b, p, q):  # pose bone b turned by world quaternion q about world point p, keyed
        pb_ = arm.pose.bones[b]; Mw = arm.matrix_world @ pb_.matrix
        pb_.matrix = arm.matrix_world.inverted() @ Matrix.Translation(p) @ q.to_matrix().to_4x4() @ Matrix.Translation(-p) @ Mw
        bpy.context.view_layer.update()
    for f in range(int(act.frame_range[0]), int(act.frame_range[1]) + 1):
        sc.frame_set(f); s_ = stance_w(f); dp = DIP(f)
        arm.location = a0 + Vector((0, BK * s_, -CR * s_ - CRD * dp)); arm.keyframe_insert('location', frame=f); bpy.context.view_layer.update()
        for sd in ('Left', 'Right'):
            T = foot0[sd].translation + (STP * s_ + Vector((0, 0, 0.07 * math.sin(math.pi * s_))) if sd == 'Right' else Vector())
            Hp = W(sd + 'UpLeg').translation; K0 = W(sd + 'Leg').translation; F0 = W(sd + 'Foot').translation
            l1 = (K0 - Hp).length; l2 = (F0 - K0).length; dv = T - Hp; d = min(dv.length, l1 + l2 - 1e-4); u = dv.normalized()
            aa = (l1 * l1 - l2 * l2 + d * d) / (2 * d); hh = math.sqrt(max(l1 * l1 - aa * aa, 0))
            v = (K0 - Hp) - u * (K0 - Hp).dot(u)
            if v.length < 1e-3: v = Vector((0, -1, 0)) - u * u.y * -1
            K = Hp + u * aa + v.normalized() * hh
            rot_about(sd + 'UpLeg', Hp, (K0 - Hp).rotation_difference(K - Hp))
            K1 = W(sd + 'Leg').translation; F1 = W(sd + 'Foot').translation
            rot_about(sd + 'Leg', K1, (F1 - K1).rotation_difference(T - K1))
            fb_ = arm.pose.bones[sd + 'Foot']; Mw = W(sd + 'Foot')
            fb_.matrix = arm.matrix_world.inverted() @ Matrix.LocRotScale(Mw.translation, foot0[sd].to_quaternion(), Mw.to_scale()); bpy.context.view_layer.update()
            for b in (sd + 'UpLeg', sd + 'Leg', sd + 'Foot'): arm.pose.bones[b].keyframe_insert('rotation_quaternion', frame=f)
            if f % 12 == 0: print('LEG', f, sd, 'err', round((W(sd + 'Foot').translation - T).length, 4))
# GRIP_FWD: a second grip for an attack (the user, 08/12: « la pointe de la lance devrait être orientée vers l'avant
# quand il attaque »): at that frame of the clip the spear laid along his arm's line, tip forward, held GRIP_BACK m from
# its butt; it rides the hand too, and a Copy Transforms on the spear blends to it as GRIP_KEYS says (frame:influence,...)
if os.environ.get('GRIP_FWD'):
    gf = int(os.environ['GRIP_FWD']); sc.frame_set(gf); bpy.context.view_layer.update()
    ph = arm.pose.bones['RightHand']; hd = arm.matrix_world @ ph.head
    fist_f = hd + ((arm.matrix_world.to_3x3() @ (ph.matrix.to_3x3() @ Vector((0, 1, 0)))).normalized() * 0.07)
    fist_f = fist_f + (arm.matrix_world.to_3x3() @ ph.matrix.to_3x3()).normalized() @ foff_local
    d = fist_f - arm.matrix_world @ arm.pose.bones['RightArm'].head; d.z *= float(os.environ.get('GRIP_TILT', 0.3)); d.normalize()
    front = Vector((d.x, d.y, 0)).normalized()  # his front for this strike, from shoulder to fist
    if os.environ.get('GRIP_PITCH'):  # the plunging variant: the strike's line tipped GRIP_PITCH degrees down, at the ground before him
        side = d.cross(Vector((0, 0, 1))).normalized(); d = (Quaternion(side, math.radians(-float(os.environ['GRIP_PITCH']))) @ d).normalized()
    GB = float(os.environ.get('GRIP_BACK', 0.7)) * H / 1.9
    if os.environ.get('GRIP_TARGET'):  # the point planted GRIP_TARGET m before his feet: the spear from his fist straight at it
        fwd = Vector((d.x, d.y, 0)).normalized()
        feet = (arm.matrix_world @ arm.pose.bones['LeftFoot'].head + arm.matrix_world @ arm.pose.bones['RightFoot'].head) / 2
        tgt = Vector((feet.x, feet.y, lo)) + fwd * float(os.environ['GRIP_TARGET'])
        d = (tgt - fist_f).normalized(); GB = 2.2 * H / 1.9 - (tgt - fist_f).length
        print('GRIP_TARGET', [round(v, 2) for v in tgt], 'reach', round((tgt - fist_f).length, 2), 'pitch', round(math.degrees(math.asin(-d.z)), 1))
    M = Matrix.LocRotScale(fist_f - d * GB, Vector((0, 0, 1)).rotation_difference(d), sp.matrix_world.to_scale())
    ef = bpy.data.objects.new('grip_fwd', None); sc.collection.objects.link(ef)
    ef.parent = arm; ef.parent_type = 'BONE'; ef.parent_bone = 'RightHand'; bpy.context.view_layer.update(); ef.matrix_world = M
    # outside the strike the spear stays upright through his fist whatever his hand does (a clip without the rest's bent wrist)
    er = bpy.data.objects.new('grip_rest', None); sc.collection.objects.link(er)
    er.parent = arm; er.parent_type = 'BONE'; er.parent_bone = 'RightHand'; bpy.context.view_layer.update(); er.matrix_world = Matrix.Translation(fist_f)  # the fist at this frame, where the hand bone is now
    # baked frame by frame (the vigie, 08/12: during the blends « la lance fait presque un demi-tour », the point under
    # his feet): its direction turned from upright to the strike's by the shortest way, never through down or back; the
    # strike's direction is the hand's while it points forward enough, else the one at GRIP_FWD; the grip slides from
    # the rest's height up the shaft to GRIP_BACK
    keys = sorted((int(a_), float(b_)) for a_, b_ in (kv.split(':') for kv in os.environ.get('GRIP_KEYS', '0:0').split(',')))
    def wt(f):
        for (fa, va), (fb, vb) in zip(keys, keys[1:]):
            if fa <= f <= fb: t = (f - fa) / max(fb - fa, 1); t = t * t * (3 - 2 * t); return va + (vb - va) * t
        return keys[-1][1] if f > keys[-1][0] else keys[0][1]
    up = Vector((0, 0, 1)); g0 = fist.z - lo; scl = sp.matrix_world.to_scale()
    sp.parent = None; sp.rotation_mode = 'QUATERNION'
    act = bpy.data.actions[ACT]; f0, f1 = int(act.frame_range[0]), int(act.frame_range[1])
    COS = math.cos(math.radians(float(os.environ.get('GRIP_TOL', 30))))
    fwd0 = front
    FLIP = bool(os.environ.get('GRIP_FLIP'))
    if FLIP:
        hloc = hand_rot.inverted() @ Vector((0, 0, 1))  # his fist's channel, upright at the rest's bind, in his hand's frame
        cen = Vector((cx_body, cy_body, 0)); outw = Vector((fist.x, fist.y, 0)) - cen; outw.normalize()
        g1 = 2.2 * H / 1.9 - (fist_f.z - lo)  # point down, its tip on the floor at the strike (GRIP_FWD)
    for f in range(f0, f1 + 1):
        sc.frame_set(f); bpy.context.view_layer.update()
        p = er.matrix_world.translation.copy(); dh = (ef.matrix_world.to_quaternion() @ up).normalized()
        T = dh if dh.dot(d) > COS else d
        # turned about up×T by a share of their angle (the vigie, 08/12: a quaternion slerp went the long way, « pointe vers
        # l'arrière »): from upright through his front only
        # always through the level line before him (the vigie, 08/12: « la pointe reste toujours vers l'avant ou vers le
        # bas, jamais derrière »): upright -> front for the first half of the blend, front -> the strike's line after
        w = wt(f); ax1 = up.cross(front).normalized(); q1 = Quaternion(ax1, math.pi / 2)
        if w <= 0.5: q = Quaternion(ax1, w * 2 * math.pi / 2)
        else:
            ax2 = front.cross(T); q = (Quaternion(ax2.normalized(), (w - 0.5) * 2 * front.angle(T)) @ q1) if ax2.length > 1e-4 else q1
        dirn = q @ up; g = g0 + (GB - g0) * w; base = p - dirn * g
        if FLIP:  # GRIP_FLIP (the vigie, 08/12: « la hampe reste dans le creux de la paume pendant tout le geste », « réduis la
            # bascule »): the spear turned end for end round his fist out to his side, never across his body, then held
            # point down along his fist's own channel, so it follows his hand through the jab
            hr = (arm.matrix_world.to_3x3() @ arm.pose.bones['RightHand'].matrix.to_3x3()).normalized()
            if os.environ.get('GRIP_AIM') and 'DIP' in globals():  # (the user, 09/12: « quand il frappe, la lance revient un peu vers
                # lui »): his wrist turned so the point leans GRIP_AIM forward of plumb (more at the blow), the spear still in his fist
                a_, ad = [float(v) for v in os.environ['GRIP_AIM'].split(',')]
                kf = a_ + ad * DIP(f); want = (fwd0 * kf + Vector((0, 0, -1))).normalized()  # drawn back as he raises it (DIP < 0), forward at the blow
                h = (hr @ hloc).normalized(); dq = h.rotation_difference(-want); dq = Quaternion().slerp(dq, w * (1 - float(os.environ.get('AIM_FREE', 0)) * max(-DIP(f), 0)))  # AIM_FREE: his wrist left as it is while raised
                hb = arm.pose.bones['RightHand']; Ra = arm.matrix_world.to_3x3().normalized()
                hb.matrix = Matrix.LocRotScale(hb.matrix.translation, Ra.inverted() @ dq.to_matrix() @ Ra @ hb.matrix.to_3x3().normalized(), hb.matrix.to_scale())
                bpy.context.view_layer.update(); hb.keyframe_insert('rotation_quaternion', frame=f)
                p = er.matrix_world.translation.copy(); print('AIM', f, round(math.degrees(dq.angle), 1))
                hr = (arm.matrix_world.to_3x3() @ hb.matrix.to_3x3()).normalized()
            h = (hr @ hloc).normalized(); A = (outw - h * outw.dot(h)).cross(h).normalized()  # turning about A tips h's top outward
            dirn = Quaternion(A, -w * math.pi) @ h; q = up.rotation_difference(dirn) if dirn.z > -0.999 else Quaternion(A, -math.pi)
            g = g0 + (g1 - g0) * w; base = p - dirn * g
        if base.z < lo and dirn.z > 0.5: base = p - dirn * ((p.z - lo) / dirn.z)  # upright: his butt on the floor, the spear sliding in his fist
        sp.location = base; sp.rotation_quaternion = q; sp.scale = scl
        sp.keyframe_insert('location', frame=f); sp.keyframe_insert('rotation_quaternion', frame=f)
        print('GRIP', f, 'fist', [round(c, 3) for c in p], round(w, 2), 'hand.fwd', round(dh.dot(d), 2), 'tip', [round(c, 2) for c in dirn], 'avant', round(Vector((dirn.x, dirn.y, 0)).dot(fwd0), 2))
sc.frame_set(FR)
eng = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]
sc.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in eng else 'BLENDER_EEVEE'
sc.render.resolution_x, sc.render.resolution_y = 1024, 1536; sc.view_settings.view_transform = 'Standard'
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.5, 0.5, 0.5, 1)
bpy.ops.object.light_add(type='SUN', rotation=(math.radians(55), 0, math.radians(-25))); bpy.context.object.data.energy = 3.5
Ht = 2.2 * H / 1.9; cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = Ht * 1.1
co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
dg = bpy.context.evaluated_depsgraph_get(); ev = body.evaluated_get(dg); me = ev.to_mesh(); vf = [body.matrix_world @ v.co for v in me.vertices]; ev.to_mesh_clear()
cx = sum(v.x for v in vf) / len(vf); cy = sum(v.y for v in vf) / len(vf); mz = lo + Ht / 2
for name, ang in () if os.environ.get('NO_STILLS') else (('face', 0), ('trois-quarts', 45), ('profil', 90)):
    t = math.radians(ang); co.location = (cx + 10 * math.sin(t), cy - 10 * math.cos(t), mz); co.rotation_euler = (math.pi / 2, 0, t)
    sc.render.filepath = f'{OUT}-{name}.png'; bpy.ops.render.render(write_still=True)
# VIDEO_DIR: the whole clip from a fixed camera per angle (VIDEO_ANGS), frames to VIDEO_DIR/<angle>/####.png
if os.environ.get('VIDEO_DIR'):
    sc.render.resolution_x, sc.render.resolution_y = [int(v) for v in os.environ.get('VIDEO_RES', '720x1080').split('x')]; sc.render.fps = 30
    if os.environ.get('VIDEO_ORTHO'): cam.ortho_scale = float(os.environ['VIDEO_ORTHO'])
    act = bpy.data.actions[ACT]; sc.frame_start, sc.frame_end = int(act.frame_range[0]), int(act.frame_range[1]); sc.frame_step = int(os.environ.get('VIDEO_STEP', 1))
    for ang in [int(x) for x in os.environ.get('VIDEO_ANGS', '45').split(',')]:
        t = math.radians(ang); co.location = (cx + 10 * math.sin(t), cy - 10 * math.cos(t), mz); co.rotation_euler = (math.pi / 2, 0, t)
        sc.render.filepath = f"{os.environ['VIDEO_DIR']}/{ang}/"; bpy.ops.render.render(animation=True)
# WALK_SHOW: the walk clip looped on a fixed wide camera (the video rule: there and back across, then a long walk at 3/4,
# then a long walk straight at the camera), his root moved along that path; frames to WALK_SHOW/####.png
if os.environ.get('WALK_SHOW'):
    act = bpy.data.actions[ACT]
    for fc in fcurves(act):
        if not fc.modifiers: fc.modifiers.new('CYCLES')
    SPD = float(os.environ.get('WALK_SPEED', 1.3)) / 30  # metres a frame
    r0 = arm.matrix_world.to_euler(); arm.rotation_mode = 'XYZ'; x0, y0 = arm.location.x, arm.location.y
    legs = [(math.pi / 2, 78), ('turn', -math.pi / 2), (-math.pi / 2, 78), ('turn', math.pi / 4), (math.pi / 4, 108), ('turn', 0.0), (0.0, 120)]
    f = 0; x = -1.7; y = 0.0; yaw = math.pi / 2
    def key(f, x, y, yaw):
        arm.location = (x0 + x, y0 + y, arm.location.z); arm.rotation_euler = (r0.x, r0.y, r0.z + yaw)
        arm.keyframe_insert('location', frame=f); arm.keyframe_insert('rotation_euler', frame=f)
    key(f, x, y, yaw)
    for leg in legs:
        if leg[0] == 'turn': yaw = leg[1]; f += 10
        else:
            d = leg[1] * SPD; x += math.sin(leg[0]) * d; y -= math.cos(leg[0]) * d; f += leg[1]
        key(f, x, y, yaw)
    for fc in arm.animation_data.action.fcurves if False else []: pass
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, lo)); fl = bpy.context.object
    fm = bpy.data.materials.new('floor'); fm.use_nodes = True; fm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.42, 0.42, 0.42, 1); fl.data.materials.append(fm)
    sc.render.resolution_x, sc.render.resolution_y = 1920, 1080; sc.render.fps = 30; cam.ortho_scale = 5.2
    sc.frame_start, sc.frame_end = 0, f
    co.location = (x0, y0 - 10, lo + 1.25); co.rotation_euler = (math.pi / 2, 0, 0)
    sc.render.filepath = f"{os.environ['WALK_SHOW']}/"; bpy.ops.render.render(animation=True)
bpy.ops.wm.save_as_mainfile(filepath=BLEND)
