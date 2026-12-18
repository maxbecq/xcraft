"""Hadès crown about its band's foot centre: scaled (sx,sy,sz) then moved (dy,dz).
v13: 0.92 0.92 1.1 0 0 (« un tout petit peu plus étroite et haute »), from the v11 glb.
v14: 1 1.2 1 0.02 0.06 on v13 (« doit faire tout le tour de la tête »): deeper and set back onto the hood.
v15: 0.9 1 1 0 0 on v14 (« Réduit un peu sa largeur »).
v16: the same 0.9 1 1 0 0, on hadespoing-adoucir.py run on v14 (the v15 plug dropped).
Usage: Blender -b --factory-startup -P hadescouronne.py -- in.glb out.glb sx sy sz dy dz"""
import bpy,sys,numpy as np
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]; sx,sy,sz,dy,dz=map(float,a[2:7])
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=a[0])
o=bpy.data.objects['couronne']; mw=o.matrix_world; P=np.array([(mw@v.co)[:] for v in o.data.vertices])
c=np.array([P[:,0].mean(),P[:,1].mean(),P[:,2].min()])
Q=c+(P-c)*np.array([sx,sy,sz])+np.array([0,dy,dz]); inv=mw.inverted()
for v,q in zip(o.data.vertices,Q): v.co=inv@Vector(q.tolist())
print('crown',Q.min(0).round(3),Q.max(0).round(3))
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=a[1],export_format='GLB',export_image_format='JPEG',export_jpeg_quality=90,export_apply=True,export_attributes=True)
