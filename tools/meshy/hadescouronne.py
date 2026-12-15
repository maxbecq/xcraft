"""Hadès v12 (user 15/12: « un tout petit peu plus étroite et haute »): crown narrower (x,y) and taller (z), about its band's foot centre. Usage: -- in.glb out.glb sxy sz"""
import bpy,sys,numpy as np
a=sys.argv[sys.argv.index('--')+1:]; sxy,sz=float(a[2]),float(a[3])
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=a[0])
o=bpy.data.objects['couronne']; mw=o.matrix_world; P=np.array([(mw@v.co)[:] for v in o.data.vertices])
c=np.array([P[:,0].mean(),P[:,1].mean(),P[:,2].min()]); print('crown before',(P.max(0)-P.min(0)).round(4))
Q=c+(P-c)*np.array([sxy,sxy,sz]); inv=mw.inverted()
from mathutils import Vector
for v,q in zip(o.data.vertices,Q): v.co=inv@Vector(q.tolist())
print('crown after',(Q.max(0)-Q.min(0)).round(4))
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=a[1],export_format='GLB',export_image_format='JPEG',export_jpeg_quality=90,export_apply=True,export_attributes=True)
