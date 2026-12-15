"""Hadès v15: the notch the common fist's open wrist end leaves just past the v11 cuff (user 15/12: « ce petit trou
à combler, entre le bracelet et la main ») backed by a plug in the glove's blue: a short round core along the cuff's
axis, from inside the cuff into the fist, a hair thinner than the fist there so it never shows except through the notch.
Usage: Blender -b --factory-startup -P hadespoing-bouchon.py -- in.glb out.glb [depth] [inset] [measure-only]"""
import bpy,sys,math,numpy as np,bmesh
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]; src,dst=a[0],a[1]
DEP=float(a[2]) if len(a)>2 else 0.05; INS=float(a[3]) if len(a)>3 else 0.004; MEAS=len(a)>4
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src)
o=bpy.data.objects['corps']; me=o.data
names=[m.name for m in me.materials]; BI=names.index('brassard'); PI=names.index('poing')
V=np.array([v.co[:] for v in me.vertices]); assert np.allclose(np.array(o.matrix_world),np.eye(4))
isb=np.zeros(len(V),bool); isp=np.zeros(len(V),bool)
for p in me.polygons:
    for v in p.vertices:
        if p.material_index==BI: isb[v]=True
        if p.material_index==PI: isp[v]=True
E=np.array([-0.617,-0.13,1.80]); F0=np.array([0,-0.9928,0.1198])
rF=np.linalg.norm((V-E)-np.outer((V-E)@F0,F0),axis=1)
B=V[isb&(rF>0.066)]   # the cuff alone: the v13 wrist (same material) is thinner
c=B.mean(0); ax=np.linalg.svd(B-c)[2][2]
P=V[isp]
if ((P-c)@ax).mean()<0: ax=-ax          # toward the fist
tb=(B-c)@ax; end=tb.max()
t=(P-c)@ax; r=np.linalg.norm((P-c)-np.outer(t,ax),axis=1)
st=np.arange(end-0.02,end+DEP+0.001,0.01); rs=[]
for s in st:
    q=(abs(t-s)<0.006)
    rr=float(np.percentile(r[q],20))-INS if q.sum()>=6 else None
    rs.append(rr); print('t',round(s-end,3),'fist verts',int(q.sum()),'r p20',None if rr is None else round(rr+INS,4))
rb=float(np.percentile(np.linalg.norm((B-c)-np.outer(tb,ax),axis=1),5))
print('cuff inner r p5',round(rb,4))
if MEAS: sys.exit()
rs=[min(x if x is not None else rb-0.01,rb-0.003) for x in rs]
e1=np.cross(ax,[0,0,1.0]); e1/=np.linalg.norm(e1); e2=np.cross(ax,e1)
bm=bmesh.new(); N=24; rings=[]
for s,rr in zip(st,rs):
    p=c+ax*s; rings.append([bm.verts.new((p+rr*(math.cos(2*math.pi*j/N)*e1+math.sin(2*math.pi*j/N)*e2)).tolist()) for j in range(N)])
for r0,r1 in zip(rings,rings[1:]):
    for j in range(N): bm.faces.new((r0[j],r0[(j+1)%N],r1[(j+1)%N],r1[j]))
for rg,s in ((rings[0],st[0]),(rings[-1],st[-1])):
    cv=bm.verts.new((c+ax*s).tolist())
    for j in range(N): bm.faces.new((rg[(j+1)%N],rg[j],cv))
cm=bpy.data.meshes.new('bouchon'); bm.to_mesh(cm); bm.free()
cm.uv_layers.new(name=me.uv_layers.active.name)
cob=bpy.data.objects.new('bouchon',cm); bpy.context.scene.collection.objects.link(cob)
for p in cm.polygons: p.use_smooth=True
cen=Vector((c+ax*(st[0]+st[-1])/2).tolist()); A=Vector(ax.tolist())
if sum(((p.center-cen)-(p.center-cen).dot(A)*A).dot(p.normal) for p in cm.polygons)<0: cm.flip_normals()
cm.materials.append(me.materials[BI])
for at in me.attributes:
    if at.domain=='POINT' and at.data_type=='FLOAT' and at.name.startswith('_'):
        cm.attributes.new(at.name,'FLOAT','POINT').data.foreach_set('value',np.full(len(cm.vertices),1.0 if at.name.lower() in ('_arm','_fore') else 0.0,np.float32))
bpy.ops.object.select_all(action='DESELECT'); cob.select_set(True); o.select_set(True); bpy.context.view_layer.objects.active=o
bpy.ops.object.join(); bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=dst,export_format='GLB',export_image_format='JPEG',export_jpeg_quality=90,export_apply=True,export_attributes=True)
print('->',dst)
