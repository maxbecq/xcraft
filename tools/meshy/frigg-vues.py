# Rendus fixes orthographiques d'un ou plusieurs .glb (ou d'un .blend) : face, 3/4, profil strict, dos.
#   Blender -b --factory-startup -P tools/meshy/frigg-vues.py -- <sortie.png> <a.glb|a.blend> [b.glb ...] [--vues=face,34,profil,dos] [--px=700] [--plat]
# --haut=0.2 : gros plan sur le haut. Vue « aNN » : caméra tournée de NN degrés (face 0, profil 90, dos 180).
# --moteur=cycles : rendu Cycles (Eevee dessine parfois le bâton par-dessus les doigts qui le serrent).
# --plat : Workbench, couleur de texture sans éclairage (pour superposer à la planche) ;
# sinon Eevee, soleil d'en haut-face-droite du dieu, comme la planche.
import bpy, sys, math, os
import numpy as np
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
opt = {a[2:].split('=')[0]: (a.split('=', 1)[1] if '=' in a else True) for a in args if a.startswith('--')}
files = [a for a in args if not a.startswith('--')]
out, srcs = files[0], files[1:]
VUES = opt.get('vues', 'face,34,profil,dos').split(',')
PX = int(opt.get('px', 700))
ANG = {'face': 0, '34': 45, 'profil': 90, 'dos': 180, '34dos': 135}

if srcs[0].endswith('.blend'):
    bpy.ops.wm.open_mainfile(filepath=srcs[0])
    for o in list(bpy.data.objects):
        if o.type in ('CAMERA', 'LIGHT'): bpy.data.objects.remove(o)
else:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for f in srcs: bpy.ops.import_scene.gltf(filepath=f)
sc = bpy.context.scene
pts = [o.matrix_world @ Vector(c) for o in sc.objects if o.type == 'MESH' and o.visible_get() for c in o.bound_box]
lo = Vector([min(p[i] for p in pts) for i in range(3)]); hi = Vector([max(p[i] for p in pts) for i in range(3)])
ctr = (lo + hi) / 2; size = max(hi.z - lo.z, hi.x - lo.x, hi.y - lo.y) * 1.08
if 'haut' in opt:  # --haut=0.2 : cadre sur le haut (tête), cette part de la hauteur
    fr = float(opt['haut']); size = (hi.z - lo.z) * fr * 1.08; ctr.z = hi.z - (hi.z - lo.z) * fr / 2
    lo = Vector((lo.x, lo.y, hi.z - (hi.z - lo.z) * fr))
if 'zone' in opt:  # --zone=x,y,z,taille : cadre carré sur ce point, dans toutes les vues (la main, les épaules)
    zx, zy, zz, zs = (float(t) for t in opt['zone'].split(','))
    ctr = Vector((zx, zy, zz)); size = zs; lo = Vector((lo.x, lo.y, zz - zs / 2)); hi = Vector((hi.x, hi.y, zz + zs / 2))

if opt.get('plat'):
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'FLAT'; sc.display.shading.color_type = 'TEXTURE'
else:
    sc.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.42, 0.42, 0.45, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.9
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sc.collection.objects.link(sun)
    sun.data.energy = 3.2; sun.rotation_euler = (math.radians(40), math.radians(-25), math.radians(-20))
sc.render.resolution_x = PX; sc.render.resolution_y = int(PX * (hi.z - lo.z) * 1.08 / size) if hi.z - lo.z > 0.6 * size else PX
sc.render.film_transparent = False
if opt.get('moteur') == 'cycles':
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 32; sc.cycles.device = 'CPU'
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = size

tiles = []
for v in VUES:
    a = math.radians(ANG[v] if v in ANG else float(v[1:]))  # a106 : angle libre en degrés (axe de l'avant-bras)
    # le devant du modèle regarde -y ; 3/4 = caméra tournée vers la droite du dieu (gauche de l'image)
    d = Vector((-math.sin(a), -math.cos(a), 0))
    cam.location = ctr + d * size * 3
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    p = f'{out}.{v}.png'; sc.render.filepath = p
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(p); w, h = im.size
    tiles.append(np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4))
    os.remove(p)
H = max(t.shape[0] for t in tiles)
row = np.concatenate([np.pad(t, ((0, H - t.shape[0]), (0, 0), (0, 0)), constant_values=1) for t in tiles], 1)
img = bpy.data.images.new('out', row.shape[1], row.shape[0]); img.pixels = row.ravel()
img.filepath_raw = out; img.file_format = 'PNG'; img.save()
print('VUES', out, row.shape[1], row.shape[0])
