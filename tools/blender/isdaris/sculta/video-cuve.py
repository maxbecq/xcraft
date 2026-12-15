# blender -b --factory-startup -P video-cuve.py -- <nom> <dossier-images> [res] [images] : cuve animée (bruit qui monte, bulles), vue 3/4
# serrée sur la cuve, Cycles léger ; les images sont assemblées ensuite (ffmpeg) en vidéo de contrôle, gardée hors dépôt.
import bpy, sys, os
from mathutils import Vector
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import kit
a = sys.argv[sys.argv.index("--") + 1:]; nom, out = a[:2]; res = int(a[2]) if len(a) > 2 else 960; n = int(a[3]) if len(a) > 3 else 240
bpy.ops.wm.open_mainfile(filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)), "modeles", f"{nom}.blend"))
sc = bpy.context.scene; sc.cycles.samples = 16; sc.cycles.use_denoising = True
f = bpy.data.objects["fx_cuve_fluide"]; c = sum((f.matrix_world @ Vector(p) for p in f.bound_box), Vector()) / 8
os.environ["ENG"] = "CYCLES"
sc.frame_start, sc.frame_end, sc.render.fps = 1, n, 24
kit.shot(os.path.join(out, "apercu.png"), 45, tuple(c), 2.2, res=res, el_deg=25)
sc.render.filepath = os.path.join(out, "i"); sc.render.image_settings.file_format = "PNG"
bpy.ops.render.render(animation=True)
