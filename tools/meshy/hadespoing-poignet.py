"""Hadès v13 (from v11): the crumpled leftover of Meshy's own wrist between the bracer's rim and the v11 cuff (the
« trous », user 15/12) is cut away and replaced by a plain round wrist in the glove's blue, from inside the bracer to
inside the cuff. Cuff and common fist untouched. Marked forearm (godrig.ts moves it with the fist).
Usage: Blender -b --factory-startup -P hadespoing-poignet.py -- in.glb out.glb elbow axis cut [r0,r1,r2,r3]"""
import bpy,sys,math,numpy as np,bmesh
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]; src,dst=a[0],a[1]
E=np.array([float(x) for x in a[2].split(',')]); F=np.array([float(x) for x in a[3].split(',')]); F/=np.linalg.norm(F)
CUT=float(a[4]); RS=[float(x) for x in a[5].split(',')] if len(a)>5 else [0.050,0.056,0.053,0.050]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src)
o=bpy.data.objects['corps']; me=o.data
names=[m.name for m in me.materials]; MI=names.index('meshy'); BI=names.index('brassard')
V=np.array([v.co[:] for v in me.vertices])  # corps has an identity matrix (checked: world = local)
assert np.allclose(np.array(o.matrix_world),np.eye(4))
arm=np.zeros(len(V),np.float32); me.attributes['_ARM'].data.foreach_get('value',arm)
t=(V-E)@F; r=np.linalg.norm((V-E)-np.outer(t,F),axis=1)
ism=np.zeros(len(V),bool); isb=np.zeros(len(V),bool)
for p in me.polygons:
    for v in p.vertices:
        if p.material_index==MI: ism[v]=True
        if p.material_index==BI: isb[v]=True
# the axis through the bracer's end and the cuff's centre
s0=ism&(arm>0.5)&(V[:,0]<-0.4)&(r<0.09)&(abs(t-(CUT-0.03))<0.008)
c0=V[s0].mean(0); c1=V[isb].mean(0); ax=(c1-c0)/np.linalg.norm(c1-c0)
print('axis tilt off F',round(float(np.degrees(np.arccos(ax@F))),1))
bm=bmesh.new(); bm.from_mesh(me)
bm.verts.ensure_lookup_table()
kill=[bm.verts[i] for i in np.where(ism&(arm>0.5)&(V[:,0]<-0.4)&(r<0.12)&(t>CUT)&~isb)[0]]
print('cut',len(kill),'vertices of the old wrist')
bmesh.ops.delete(bm,geom=kill,context='VERTS'); bm.to_mesh(me); bm.free()
# the new wrist: 4 rings from 0.035 inside the bracer to the cuff's far end
tb=(V[isb]-c0)@ax; L=tb.max()
e1=np.cross(ax,[0,0,1.0]); e1/=np.linalg.norm(e1); e2=np.cross(ax,e1)
bm=bmesh.new(); N=24; rings=[]
st=[-0.005,0.03,0.07,L]
for d,rr in zip(st,RS):
    p=c0+ax*d; rings.append([bm.verts.new((p+rr*(math.cos(2*math.pi*j/N)*e1+math.sin(2*math.pi*j/N)*e2)).tolist()) for j in range(N)])
for r0,r1 in zip(rings,rings[1:]):
    for j in range(N): bm.faces.new((r0[j],r0[(j+1)%N],r1[(j+1)%N],r1[j]))
for rg,cp in ((rings[0],c0+ax*st[0]),(rings[-1],c0+ax*st[-1])):
    cv=bm.verts.new(cp.tolist())
    for j in range(N): bm.faces.new((rg[(j+1)%N],rg[j],cv))
bm.normal_update()
cm=bpy.data.meshes.new('poignet'); bm.to_mesh(cm); bm.free()
cm.uv_layers.new(name=me.uv_layers.active.name)
cob=bpy.data.objects.new('poignet',cm); bpy.context.scene.collection.objects.link(cob)
for p in cm.polygons: p.use_smooth=True
# outward normals
cen=Vector(((c0+ax*L/2)).tolist()); A=Vector(ax.tolist())
if sum(((p.center-cen)-(p.center-cen).dot(A)*A).dot(p.normal) for p in cm.polygons)<0: cm.flip_normals()
cm.materials.append(me.materials[BI])  # the cuff's own glove blue
for at in me.attributes:
    if at.domain=='POINT' and at.data_type=='FLOAT' and at.name.startswith('_'):
        cm.attributes.new(at.name,'FLOAT','POINT').data.foreach_set('value',np.full(len(cm.vertices),1.0 if at.name.lower() in ('_arm','_fore') else 0.0,np.float32))
bpy.ops.object.select_all(action='DESELECT'); cob.select_set(True); o.select_set(True); bpy.context.view_layer.objects.active=o
bpy.ops.object.join(); bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=dst,export_format='GLB',export_image_format='JPEG',export_jpeg_quality=90,export_apply=True,export_attributes=True)
print('->',dst)
