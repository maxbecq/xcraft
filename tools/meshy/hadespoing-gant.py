"""Hadès v12: the seam between his forearm and the common fist (godfist.py) under a gauntlet's flared cuff in the
glove's dark blue: a truncated cone along the forearm from its own girth BACK behind the fist's open wrist to a
little past that wrist's edge, wider than it (the mould's cut edge, notched, showed as holes, the user 15/12: « Trou »).
Marked forearm (godrig.ts moves it with the fist).
Usage: Blender -b --factory-startup -P hadespoing-gant.py -- in.glb out.glb elbow wrist [back] [over] [margin]"""
import bpy,sys,math,numpy as np,bmesh
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]; src,dst=a[0],a[1]
E=np.array([float(x) for x in a[2].split(',')]); Wr=np.array([float(x) for x in a[3].split(',')])
BACK=float(a[4]) if len(a)>4 else 0.07; OVER=float(a[5]) if len(a)>5 else 0.015; MG=float(a[6]) if len(a)>6 else 0.005
F=(Wr-E)/np.linalg.norm(Wr-E)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o=bpy.data.objects['corps']; me=o.data
V=np.array([v.co[:] for v in me.vertices])
pi=[i for i,m in enumerate(me.materials) if m and m.name.startswith('poing')][0]
fv=sorted({v for p in me.polygons if p.material_index==pi for v in p.vertices})
R_=V[fv]; al=(R_-Wr)@F
# the wrist's open end: the fist's vertices nearest the elbow (its UV seams make open edges all over it)
edge=R_[al<al.min()+0.025]
c=edge.mean(0)
u_,s_,vt_=np.linalg.svd(edge-c); n=vt_[2]*np.sign(vt_[2]@F)  # the wrist's own plane: the fist is bent off the forearm
c_st=c-n*BACK; c_end=c+n*OVER
allv=V; t_=(allv-c)@n; rr_=np.linalg.norm((allv-c)-np.outer(t_,n),axis=1)
band=(t_>-BACK)&(t_<OVER)&(rr_<0.11)
arm=np.zeros(len(V),np.float32); me.attributes['_ARM'].data.foreach_get('value',arm)
band&=arm>0.5
rf=float(np.percentile(rr_[band],97)); ra=rf
print('cuff radius',round(rf,4),'from',int(band.sum()),'vertices; tilt off the forearm',round(float(np.degrees(np.arccos(n@F))),1))
F=n; e1=np.cross(F,[0,0,1.0]); e1/=np.linalg.norm(e1); e2=np.cross(F,e1)
bm=bmesh.new(); N=24; rings=[]
prof=[(0.0,rf+MG),(0.3,rf+MG*1.5),(0.7,rf+MG*1.5),(1.0,rf+MG)]
for t,r in prof:
    p=c_st+(c_end-c_st)*t
    rings.append([bm.verts.new((p+r*(math.cos(2*math.pi*j/N)*e1+math.sin(2*math.pi*j/N)*e2)).tolist()) for j in range(N)])
for r0,r1 in zip(rings,rings[1:]):
    for j in range(N): bm.faces.new((r0[j],r0[(j+1)%N],r1[(j+1)%N],r1[j]))
for rg,cp,fw in ((rings[-1],c_end,True),(rings[0],c_st,False)):
    cc=Vector(cp.tolist()); inner=[bm.verts.new(cc+(v.co-cc)*0.85) for v in rg]
    for j in range(N): bm.faces.new((rg[j],inner[j],inner[(j+1)%N],rg[(j+1)%N]) if fw else (rg[(j+1)%N],inner[(j+1)%N],inner[j],rg[j]))
bm.normal_update()
cm=bpy.data.meshes.new('gant'); bm.to_mesh(cm); bm.free()
cm.uv_layers.new(name=me.uv_layers.active.name)
cob=bpy.data.objects.new('gant',cm); bpy.context.scene.collection.objects.link(cob)
for p in cm.polygons: p.use_smooth=True
cen=Vector(((c_st+c_end)/2).tolist())
for p in cm.polygons:
    pass
if sum(((p.center-cen)-((p.center-cen).dot(Vector(F.tolist())))*Vector(F.tolist())).dot(p.normal) for p in cm.polygons)<0: cm.flip_normals()
mat=bpy.data.materials.new('gant'); mat.use_nodes=True; b=mat.node_tree.nodes['Principled BSDF']
b.inputs['Base Color'].default_value=(0.0075,0.0116,0.0368,1)  # (the glove's sRGB 0.075,0.11,0.21, linear)
b.inputs['Roughness'].default_value=1.0; b.inputs['Metallic'].default_value=0.0
cm.materials.append(mat)
for at in me.attributes:
    if at.domain=='POINT' and at.data_type=='FLOAT' and at.name.startswith('_'):
        cm.attributes.new(at.name,'FLOAT','POINT').data.foreach_set('value',np.full(len(cm.vertices),1.0 if at.name.lower() in ('_arm','_fore') else 0.0,np.float32))
bpy.ops.object.select_all(action='DESELECT'); cob.select_set(True); o.select_set(True); bpy.context.view_layer.objects.active=o
bpy.ops.object.join()
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=90, export_apply=True, export_attributes=True)
print('->',dst)
