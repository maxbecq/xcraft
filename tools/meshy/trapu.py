"""Re-proportions a Meshy-rigged humanoid (24-bone Meshy skeleton) without breaking its clips.

Each bone head moves by scaling its offset from the parent head per body part (shoulder width, leg,
arm, torso length); bone directions and rolls are kept, so the stored rotations still play. Each
vertex is re-placed along the segment of every bone it is weighted to (bone head to child head), its
distance to that segment scaled by a per-part thickness (the torso anisotropic: width, depth).
Feet stay on the ground. Usage:
  Blender -b -P trapu.py -- src.glb dst.glb '{"shoulder":1.3,"depth":1.2,"limb":1.3,"leg":0.85,
                                              "arm":0.92,"head":1.1,"torso":0.95,"hip":1.2,"hand":1.15}'
Missing keys default to 1, foot to hand."""
import bpy, sys, json
from mathutils import Vector

src, dst, js = sys.argv[sys.argv.index('--') + 1:]
P = {k: 1.0 for k in ('shoulder', 'depth', 'limb', 'leg', 'arm', 'head', 'torso', 'hip', 'hand', 'waist')}
P.update(json.loads(js))
P['foot'] = json.loads(js).get('foot', P['hand'])
if 'waist' not in json.loads(js): P['waist'] = (P['shoulder'] + P['hip']) / 2

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
arm = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
U = lambda k: Vector((k, k, k))
sh, de, li = P['shoulder'], P['depth'], P['limb']
# bone: (offset scale from parent head, thickness, segment end = child bone or None)
SIDE = {}
for s in ('Left', 'Right'):
    SIDE.update({
        s + 'UpLeg': (Vector((P['hip'], 1, P['torso'])), U(li), s + 'Leg'),
        s + 'Leg': (U(P['leg']), U(li), s + 'Foot'),
        s + 'Foot': (U(P['leg']), U(P['foot']), s + 'ToeBase'),
        s + 'ToeBase': (U(P['foot']), U(P['foot']), None),
        s + 'Shoulder': (Vector((sh, de, P['torso'])), Vector((li, li, li)), s + 'Arm'),
        s + 'Arm': (U(sh), U(li), s + 'ForeArm'),
        s + 'ForeArm': (U(P['arm']), U(li), s + 'Hand'),
        s + 'Hand': (U(P['arm']), U(P['hand']), None),
    })
B = {
    'Hips': (U(1), Vector((P['hip'], de, 1)), 'Spine02'),
    'Spine02': (U(P['torso']), Vector((P['waist'], de, 1)), 'Spine01'),
    'Spine01': (U(P['torso']), Vector(((P['waist'] + sh) / 2, de, 1)), 'Spine'),
    'Spine': (U(P['torso']), Vector((sh, de, 1)), 'neck'),
    'neck': (U(P['torso']), U(li), 'Head'),
    'Head': (U(P['torso']), U(P['head']), 'head_end'),
    'head_end': (U(P['head']), U(P['head']), None),
    'headfront': (U(P['head']), U(P['head']), None),
    **SIDE,
}
bones = arm.data.bones
old = {b.name: b.head_local.copy() for b in bones}
new = {}
for b in bones:  # parents come first in Meshy rigs; checked below
    o, _, _ = B[b.name]
    if b.parent is None:
        new[b.name] = old[b.name].copy()
        new[b.name].z *= P['leg']  # pelvis height follows the legs
    else:
        assert b.parent.name in new, b.name
        new[b.name] = new[b.parent.name] + (old[b.name] - old[b.parent.name]) * o

def seg(name, H):
    end = B[name][2]
    if end: return H[name], H[end] - H[name]
    return H[name], None

# skin: armature space (vertex world -> armature)
me_obj = next(o for o in bpy.context.scene.objects if o.type == 'MESH' and o.parent == arm)
M = arm.matrix_world.inverted() @ me_obj.matrix_world
Mi = M.inverted()
z0 = min((M @ v.co).z for v in me_obj.data.vertices)
moved = []
gname = {g.index: g.name for g in me_obj.vertex_groups}
for v in me_obj.data.vertices:
    p = M @ v.co
    acc, wsum = Vector(), 0.0
    for g in v.groups:
        n = gname.get(g.group)
        if n not in B or g.weight <= 0: continue
        h, d = seg(n, old)
        h2, d2 = seg(n, new)
        T = B[n][1]
        if d is None:  # end bone: plain scale around its head
            q = h2 + (p - h) * T
        else:
            t = (p - h).dot(d) / d.length_squared
            r = p - h - d * t
            q = h2 + d2 * t + r * T
        acc += q * g.weight; wsum += g.weight
    moved.append(acc / wsum if wsum > 0 else p)
dz = Vector((0, 0, z0 - min(q.z for q in moved)))  # feet back on the ground
for v, q in zip(me_obj.data.vertices, moved): v.co = Mi @ (q + dz)
for k in new: new[k] += dz

bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='EDIT')
for eb in arm.data.edit_bones:
    off = eb.tail - eb.head
    eb.use_connect = False
    eb.head = new[eb.name]; eb.tail = new[eb.name] + off
bpy.ops.object.mode_set(mode='OBJECT')

print('DONE', P)
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_animations=True, export_animation_mode='ACTIONS')
