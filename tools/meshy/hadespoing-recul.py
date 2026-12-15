"""Hadès v11: the fist (material "poing") and the bident slid back together along the forearm by d, so the fist wrist
meets the bracer (a gap was left at the cut). Usage: Blender ... -P hadespoing-recul.py -- in.glb in.json out.glb d wrist [cut]"""
import bpy,sys,json,numpy as np
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]; src,js,dst,dl=a[0],a[1],a[2],float(a[3])
elbow=np.array([-0.617,-0.13,1.80]); wrist=np.array([float(x) for x in a[4].split(',')])
F=(wrist-elbow)/np.linalg.norm(wrist-elbow); d=Vector((-F*dl).tolist())
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o=bpy.data.objects['corps']; me=o.data
pi=[i for i,m in enumerate(me.materials) if m and m.name.startswith('poing')][0]
vs=set()
for p in me.polygons:
    if p.material_index==pi: vs.update(p.vertices)
for i in vs: me.vertices[i].co+=d
me.update()
import bmesh
cut=float(a[5]) if len(a)>5 else 0
if cut:  # the torn cuff's flaps the fist now covers: arm vertices (not the fist's) past this far back of the wrist
    av=np.zeros(len(me.vertices),np.float32); me.attributes['_ARM'].data.foreach_get('value',av)
    V=np.array([v.co[:] for v in me.vertices]); al=(V-wrist)@F; rad=np.linalg.norm((V-wrist)-np.outer(al,F),axis=1)
    kill=[i for i in np.flatnonzero((av>0.5)&(al>-cut)&(rad<0.15)) if i not in vs]
    bm=bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
    bmesh.ops.delete(bm,geom=[bm.verts[i] for i in kill],context='VERTS'); bm.to_mesh(me); bm.free(); me.update()
    print('flaps removed',len(kill))
bpy.data.objects['bident'].location+=d
J=json.load(open(js)); J['grip']=(np.array(J['grip'])-F*dl).tolist(); json.dump(J,open(dst.rsplit('.',1)[0]+'.json','w'))
print('moved',len(vs),'by',dl)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=90, export_apply=True, export_attributes=True)
