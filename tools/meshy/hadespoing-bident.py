"""Hadès v11 (the common fist, godfist.py, after v10): the bident set on the fist grip and axis (godfist.py out.json), its foot
kept 0.02 off the ground. Usage: Blender -b --factory-startup -P hadespoing-bident.py -- fist.glb fist.json out.glb
v11: godfist.py -- v10.glb fist.glb --side=right --elbow=-0.617,-0.13,1.80 --wrist=-0.617,-0.42,1.835
     --axis=0,-0.2449,0.9695 --radius=0.025 --object=corps; this; hadespoing-recul.py 0.03; hadespoing-brassard.py 0.07 0.004 90"""
import bpy,sys,json,numpy as np
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]; src,js,dst=a
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
J=json.load(open(js)); g=np.array(J['grip']); W=np.array(J['axis'])
b=bpy.data.objects['bident']; BV=np.array([b.matrix_world@v.co for v in b.data.vertices])
c=BV.mean(0); u,s,vt=np.linalg.svd(BV-c); ax=vt[0]*np.sign(vt[0][2])
print('angle bident/axis deg', np.degrees(np.arccos(abs(ax@W))))
d=g-(c+ax*((g-c)@ax)); print('shift',np.round(d,4))
b.location=b.location+Vector(d.tolist())
bpy.context.view_layer.update()
f=min((b.matrix_world@v.co).z for v in b.data.vertices)
if f<0.02: b.location=b.location+Vector((W*(0.02-f)/W[2]).tolist()); bpy.context.view_layer.update()
print('foot', min((b.matrix_world@v.co).z for v in b.data.vertices))
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=90, export_apply=True, export_attributes=True)
