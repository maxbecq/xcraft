# blender -b --factory-startup -P hd.py -- <nom> <sortie.png> [res] [azimut] [élévation] : défaut 3/4 (45, 30) : export HD d'une pièce, vue 3/4 (az 45, él 30), cadrage serré, Cycles 128 + débruitage.
import bpy, sys, math, os
from mathutils import Vector
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import kit
a = sys.argv[sys.argv.index("--") + 1:]; nom, out = a[:2]; res = int(a[2]) if len(a) > 2 else 2560
AZ = float(a[3]) if len(a) > 3 else 45.0; EL = float(a[4]) if len(a) > 4 else 30.0
bpy.ops.wm.open_mainfile(filepath=os.path.join(os.path.dirname(os.path.abspath(__file__)), "modeles", f"{nom}.blend"))
sc = bpy.context.scene; sc.cycles.samples = 128; sc.cycles.use_denoising = True
obs = [o for o in bpy.data.objects if o.type == "MESH" and not o.name.startswith("fx_rayon")]
az, el = math.radians(AZ), math.radians(EL)
d = Vector((math.cos(el) * math.sin(az), -math.cos(el) * math.cos(az), math.sin(el)))
right = Vector((math.cos(az), math.sin(az), 0)); up = d.cross(right).normalized()
pts = [o.matrix_world @ Vector(c) for o in obs for c in o.bound_box]
u = [p.dot(right) for p in pts]; v = [p.dot(up) for p in pts]; w = [p.dot(d) for p in pts]
tgt = right * (min(u) + max(u)) / 2 + up * (min(v) + max(v)) / 2 + d * (min(w) + max(w)) / 2
scale = max(max(u) - min(u), max(v) - min(v)) * 1.12 * float(os.environ.get("MARGE", "1"))   # MARGE > 1 : pièce plus petite dans le cadre (même échelle que la planche)
tgt = tgt + up * scale * float(os.environ.get("DECAL", "0"))   # DECAL > 0 : pièce plus bas dans le cadre
os.environ["ENG"] = "CYCLES"
kit.shot(out, AZ, tuple(tgt), scale, res=res, el_deg=EL)
