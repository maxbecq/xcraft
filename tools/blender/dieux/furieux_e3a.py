# Furieux E3a (09/12): the screaming living tree of board E3a (no arms, no legs: it crawls on its roots), Meshy
# multi-image from the board's three views (task 01a25a03), cut down to the game.
# The planted one keeps the marble socle Meshy made from the board (its blue rim the team colour), as large as the
# Ent's was; the uprooted one is the tree alone, from the socle's top, 1.2 x as tall (LOOKS draws it at scale 1).
# Materials: 'meshy' (wood, pennant, socle), 'ent_feuilles' (its leaves and moss: src/render/leaves.ts sets its
# cards on them), 'ent_yeux' (its eyes, cyan, glowing; not '_lueur', which fableLights caps at 1.1).
# Run: Blender -b --factory-startup -P furieux_e3a.py -- socle|mob <out prefix>
import bpy, bmesh, sys, math
import numpy as np
from mathutils import Vector
D = '/Users/keub/Documents/INFORMATIQUE/xcraft-revues/dieux/eq-0512/lot-0812/3d/furieux-e3a/'
args = sys.argv[sys.argv.index('--') + 1:]
variant, out = args[0], args[1]
socle = variant == 'socle'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=D + 'meshy-brut.glb')
o = [x for x in bpy.data.objects if x.type == 'MESH'][0]
bpy.context.view_layer.objects.active = o; o.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
# straight from Meshy's 7.8 M faces to the game's 60 k: two steps (120 k then 30 k) tore the bark at its UV seams
m = o.modifiers.new('d', 'DECIMATE'); m.ratio = 60000 / len(o.data.polygons); bpy.ops.object.modifier_apply(modifier='d')
img = [n for n in o.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE'][0].image
W, H = img.size
pix = np.empty(W * H * 4, np.float32); img.pixels.foreach_get(pix); pix = pix.reshape(H, W, 4)[..., :3]
TOP = -0.835  # the socle's marble top in Meshy's frame (its rim's verts end at -0.84, its foot at -0.954)
bm = bmesh.new(); bm.from_mesh(o.data); uv = bm.loops.layers.uv.active
if not socle:  # the tree alone: no face lying wholly on or under the socle's top
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if max(v.co.z for v in f.verts) < TOP], context='FACES')
    # and the socle's fallen leaves and pebbles left lying loose on it
    seen, dead = set(), []
    for f in bm.faces:
        if f in seen: continue
        isl, todo = [], [f]; seen.add(f)
        while todo:
            g = todo.pop(); isl.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h not in seen: seen.add(h); todo.append(h)
        if max(v.co.z for g in isl for v in g.verts) < TOP + 0.08: dead += isl
    bmesh.ops.delete(bm, geom=dead, context='FACES')
def col(f):
    u = sum(l[uv].uv[0] for l in f.loops) / len(f.loops); v = sum(l[uv].uv[1] for l in f.loops) / len(f.loops)
    return pix[min(H - 1, int((v % 1) * H)), min(W - 1, int((u % 1) * W))]
leafs, eyes = [], []
for f in bm.faces:
    r, g, b = col(f); mx, mn = max(r, g, b), min(r, g, b); sat = (mx - mn) / max(mx, 1e-3)
    if g > 0.55 and b > 0.55 and r < 0.5 and f.calc_center_median().z > 0.5: eyes.append(f)
    elif f.calc_center_median().z > TOP + 0.06 and ((r - b > 0.45 and sat > 0.55) or (g > r and g - b > 0.15 and sat > 0.3)): leafs.append(f)
for m in list(bpy.data.materials): m.name = 'old_' + m.name  # ours must be 'meshy', not 'meshy.001'
mat = bpy.data.materials.new('meshy'); mat.use_nodes = True; bs = mat.node_tree.nodes['Principled BSDF']
t = mat.node_tree.nodes.new('ShaderNodeTexImage'); t.image = img; mat.node_tree.links.new(t.outputs['Color'], bs.inputs['Base Color'])
bs.inputs['Roughness'].default_value = 0.85
leaf = bpy.data.materials.new('ent_feuilles'); leaf.use_nodes = True; lb = leaf.node_tree.nodes['Principled BSDF']
t2 = leaf.node_tree.nodes.new('ShaderNodeTexImage'); t2.image = img; leaf.node_tree.links.new(t2.outputs['Color'], lb.inputs['Base Color'])
lb.inputs['Roughness'].default_value = 0.9
eye = bpy.data.materials.new('ent_yeux'); eye.use_nodes = True; eb = eye.node_tree.nodes['Principled BSDF']
eb.inputs['Base Color'].default_value = (0.3, 0.95, 1, 1); eb.inputs['Emission Color'].default_value = (0.3, 0.95, 1, 1); eb.inputs['Emission Strength'].default_value = 6.0
o.data.materials.clear()
for m in (mat, leaf, eye): o.data.materials.append(m)
for f in bm.faces: f.material_index = 0
for f in leafs: f.material_index = 1
for f in eyes: f.material_index = 2
bm.to_mesh(o.data); bm.free()
print('LEAF', len(leafs), 'EYES', len(eyes))
# scale: the planted one 2.92 high on its socle (the Ent's height); the uprooted one from the socle's top, x 1.2
k = 2.92 / 1.907 * (1 if socle else 1.2)
z0 = -0.954 if socle else TOP
for v in o.data.vertices: v.co = Vector((v.co.x * k, v.co.y * k, (v.co.z - z0) * k))
if not socle:
    zmin = min(v.co.z for v in o.data.vertices)
    for v in o.data.vertices: v.co.z -= zmin
bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
bpy.ops.mesh.separate(type='MATERIAL')
for x in bpy.context.selected_objects: x.name = x.data.materials[0].name if len(x.data.materials) else x.name
print('FACES', sum(len(x.data.polygons) for x in bpy.data.objects if x.type == 'MESH'))
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=out + '.glb', export_format='GLB', export_image_format='AUTO')
# --- renders
objs = [x for x in bpy.context.scene.objects if x.type == 'MESH']
pts = [x.matrix_world @ Vector(c) for x in objs for c in x.bound_box]
mn = Vector([min(p[i] for p in pts) for i in range(3)]); mx = Vector([max(p[i] for p in pts) for i in range(3)])
print('BBOX', tuple(round(a, 3) for a in mn), tuple(round(a, 3) for a in mx))
cc = (mn + mx) / 2; size = max(mx - mn)
sc = bpy.context.scene; sc.render.engine = 'BLENDER_EEVEE'; sc.render.resolution_x = sc.render.resolution_y = 1024
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.8, 0.8, 0.8, 1)
sc.view_settings.view_transform = 'Standard'
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = size * 1.05
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 2.5; sc.collection.objects.link(sun)
for name, az, el in [('face', 0, 8), ('34', 45, 20), ('profil', 90, 8), ('dos', 180, 8)]:
    a = math.radians(az); e = math.radians(el); d = size * 3
    cam.location = cc + Vector((-math.sin(a) * math.cos(e) * d, -math.cos(a) * math.cos(e) * d, math.sin(e) * d)); cam.rotation_euler = (math.radians(90) - e, 0, -a)
    sun.rotation_euler = (math.radians(50), 0, -a + math.radians(30))
    sc.render.filepath = f"{out}-{name}.png"; bpy.ops.render.render(write_still=True)
