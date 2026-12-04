"""Extracteur hybrid: Rodin's talons, socle, clamps and banner; Meshy's cyan geode in place of Rodin's.
One material: the two textures side by side in one atlas."""
import bpy, bmesh, sys
import numpy as np
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]; rod, msh, out = a[:3]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=rod); A=[o for o in bpy.context.scene.objects if o.type=='MESH'][0]
bpy.ops.import_scene.gltf(filepath=msh); Bo=[o for o in bpy.context.scene.objects if o.type=='MESH' and o!=A][0]
for o in (A,Bo):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o
    o.parent=None; bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
def tex(o):
    n=next(n for n in o.data.materials[0].node_tree.nodes if n.type=='TEX_IMAGE'); im=n.image; W,H=im.size
    return im, np.array(im.pixels[:],dtype=np.float32).reshape(H,W,4)
imA,pA=tex(A); imB,pB=tex(Bo)
print('TEX',imA.size[:],imB.size[:])
def cyan(f,uvl,px):
    H,W=px.shape[:2]
    u=sum(l[uvl].uv[0] for l in f.loops)/len(f.loops); v=sum(l[uvl].uv[1] for l in f.loops)/len(f.loops)
    r,g,b=px[min(H-1,int(v*H))%H, min(W-1,int(u*W))%W][:3]
    return g>r+0.08 and b>r+0.06
def inbox(c,bx): return all(bx[2*i]<=c[i]<=bx[2*i+1] for i in range(3))
# Rodin: drop the geode's components (mostly cyan), keep its clamps
bm=bmesh.new(); bm.from_mesh(A.data); uv=bm.loops.layers.uv.active; bm.verts.ensure_lookup_table()
BOXA=(-0.22,0.22,-0.28,0.28,-0.76,0.23)
seen=set(); kill=[]
for f0 in bm.faces:
    if f0.index in seen: continue
    st=[f0]; seen.add(f0.index); fs=[]
    while st:
        f=st.pop(); fs.append(f)
        for e in f.edges:
            for g in e.link_faces:
                if g.index not in seen: seen.add(g.index); st.append(g)
    if all(inbox(v.co,BOXA) for f in fs for v in f.verts) and sum(cyan(f,uv,pA) for f in fs)>0.6*len(fs): kill+=fs
pts=[v.co for f in kill for v in f.verts]
lo=Vector([min(p[i] for p in pts) for i in range(3)]); hi=Vector([max(p[i] for p in pts) for i in range(3)])
print('RODIN geode',len(kill),'faces',tuple(round(x,3) for x in lo),tuple(round(x,3) for x in hi))
bmesh.ops.delete(bm,geom=kill,context='FACES'); bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
for l in (l for f in bm.faces for l in f.loops): l[uv].uv[0]*=0.5
bm.to_mesh(A.data); bm.free()
# Meshy: keep only its geode's cyan faces
bm=bmesh.new(); bm.from_mesh(Bo.data); uv=bm.loops.layers.uv.active
BOXB=(-0.2,0.2,-0.2,0.2,-0.45,0.35)
keep=[f for f in bm.faces if inbox(f.calc_center_median(),BOXB) and cyan(f,uv,pB)]
bmesh.ops.delete(bm,geom=[f for f in bm.faces if f not in set(keep)],context='FACES'); bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces],context='VERTS')
P=[v.co.copy() for v in bm.verts]
blo=Vector([min(p[i] for p in P) for i in range(3)]); bhi=Vector([max(p[i] for p in P) for i in range(3)])
print('MESHY geode',len(keep),'faces',tuple(round(x,3) for x in blo),tuple(round(x,3) for x in bhi))
s=(hi.z-lo.z)/(bhi.z-blo.z); c=(lo+hi)/2; bc=(blo+bhi)/2
print('SCALE',round(s,3),'width rodin',round(hi.x-lo.x,3),'meshy scaled',round((bhi.x-blo.x)*s,3),'depth',round(hi.y-lo.y,3),round((bhi.y-blo.y)*s,3))
for v in bm.verts:
    v.co=Vector((c.x+(v.co.x-bc.x)*s, c.y+(v.co.y-bc.y)*s, lo.z+(v.co.z-blo.z)*s))
for l in (l for f in bm.faces for l in f.loops): l[uv].uv[0]=0.5+l[uv].uv[0]*0.5
bm.to_mesh(Bo.data); bm.free()
# atlas: Rodin left, Meshy right, same height
HA,WA=pA.shape[:2]; HB,WB=pB.shape[:2]; H=max(HA,HB)
def fit(p,h):
    if p.shape[0]==h: return p
    im=bpy.data.images.new('t',p.shape[1],p.shape[0],alpha=True); im.pixels[:]=p.ravel(); im.scale(h,h); return np.array(im.pixels[:],dtype=np.float32).reshape(h,h,4)
pa=fit(pA,H); pb=fit(pB,H)
at=bpy.data.images.new('atlas',2*H,H,alpha=True); at.pixels[:]=np.concatenate([pa,pb],axis=1).ravel(); at.pack()
n=next(n for n in A.data.materials[0].node_tree.nodes if n.type=='TEX_IMAGE'); n.image=at
Bo.data.materials.clear(); Bo.data.materials.append(A.data.materials[0])
bpy.ops.object.select_all(action='DESELECT'); A.select_set(True); Bo.select_set(True); bpy.context.view_layer.objects.active=A; bpy.ops.object.join()
for im in list(bpy.data.images):
    if im!=at and im.users==0: bpy.data.images.remove(im)
bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',export_image_format='JPEG',export_jpeg_quality=92)
print('HYBRID',len(A.data.polygons),'faces ->',out)
