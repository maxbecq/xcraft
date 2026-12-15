"""Hadès v11: the seam between his bracer and the common fist (godfist.py) closed by a plain cuff, a short ring
round the wrist in the glove's dark blue, marked as forearm (godrig.ts moves it with the fist).
Usage: Blender -b --factory-startup -P cuff.py -- in.glb out.glb elbow wrist [len] [margin]"""
import bpy,sys,math,numpy as np,bmesh
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]; src,dst=a[0],a[1]
E=np.array([float(x) for x in a[2].split(',')]); Wr=np.array([float(x) for x in a[3].split(',')])
LN=float(a[4]) if len(a)>4 else 0.07; MG=float(a[5]) if len(a)>5 else 0.006
F=(Wr-E)/np.linalg.norm(Wr-E)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
o=bpy.data.objects['corps']; me=o.data
V=np.array([v.co[:] for v in me.vertices]); al=(V-Wr)@F; rv=(V-Wr)-np.outer(al,F); rad=np.linalg.norm(rv,axis=1)
c0=-LN*0.6; c1=LN*0.4
band=(al>c0)&(al<c1)&(rad<0.15)
# the ring's centre: the band's own middle (the forearm is not quite on the line elbow-wrist)
ctr=Wr+(V[band]-Wr-np.outer(al[band],F)).mean(0)
rv2=(V[band]-ctr)-np.outer((V[band]-ctr)@F,F); PC=float(a[6]) if len(a)>6 else 99; R=float(np.percentile(np.linalg.norm(rv2,axis=1),PC))+MG
print('cuff radius',round(R,4),'from',int(band.sum()),'vertices')
e1=np.cross(F,[0,0,1.0]); e1/=np.linalg.norm(e1); e2=np.cross(F,e1)
bm=bmesh.new(); N=24; rings=[]
for t,s in ((c0,1.0),(c0+0.25*(c1-c0),1.03),(c1-0.25*(c1-c0),1.03),(c1,1.0)):
    rings.append([bm.verts.new((ctr+F*t+R*s*(math.cos(2*math.pi*j/N)*e1+math.sin(2*math.pi*j/N)*e2)).tolist()) for j in range(N)])
for r0,r1 in zip(rings,rings[1:]):
    for j in range(N): bm.faces.new((r0[j],r0[(j+1)%N],r1[(j+1)%N],r1[j]))
# its rims rolled in a little (no open edge seen as a sheet)
for r,t in ((rings[0],c0),(rings[-1],c1)):
    cc=Vector((ctr+F*t).tolist())
    inner=[bm.verts.new(cc+(v.co-cc)*0.85) for v in r]
    for j in range(N): bm.faces.new((r[j],inner[j],inner[(j+1)%N],r[(j+1)%N]) if t==c1 else (r[(j+1)%N],inner[(j+1)%N],inner[j],r[j]))
bm.normal_update()
cm=bpy.data.meshes.new('brassard'); bm.to_mesh(cm); bm.free()
uv=cm.uv_layers.new(name=me.uv_layers.active.name)
cob=bpy.data.objects.new('brassard',cm); bpy.context.scene.collection.objects.link(cob)
for p in cm.polygons: p.use_smooth=True
if np.mean([ (p.center-Vector(ctr)).dot(p.normal) for p in cm.polygons])<0: cm.flip_normals()
mat=bpy.data.materials.new('brassard'); mat.use_nodes=True; b=mat.node_tree.nodes['Principled BSDF']
b.inputs['Base Color'].default_value=(0.0075,0.0116,0.0368,1)  # (the glove's sRGB 0.075,0.11,0.21 in linear)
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
