"""Temple Meshy: its wavy stairs out, a straight Blender flight in: even steps, pale marble, gold-capped stringers.
Colours from texels of the model's own texture (one material)."""
import bpy, bmesh, sys, random
import numpy as np
from mathutils import Vector
a=sys.argv[sys.argv.index('--')+1:]; src,out=a[:2]
random.seed(3)
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src)
o=[o for o in bpy.context.scene.objects if o.type=='MESH'][0]
bpy.context.view_layer.objects.active=o; o.select_set(True); o.parent=None; bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
im=next(n for n in o.data.materials[0].node_tree.nodes if n.type=='TEX_IMAGE').image; W,H=im.size
px=np.array(im.pixels[:],dtype=np.float32).reshape(H,W,4)
bm=bmesh.new(); bm.from_mesh(o.data); uvl=bm.loops.layers.uv.active
def col(f):
    u=sum(l[uvl].uv[0] for l in f.loops)/len(f.loops); v=sum(l[uvl].uv[1] for l in f.loops)/len(f.loops)
    return px[min(H-1,int(v*H))%H, min(W-1,int(u*W))%W][:3],(u,v)
# 1. the old stairs: components inside the stair box
X0,X1,Y0,Y1,Z0,Z1=-0.16,0.16,-0.55,-0.09,-0.3,-0.10
bm.verts.ensure_lookup_table(); seen=set(); kill=[]
for v in bm.verts:
    if v.index in seen: continue
    st=[v]; seen.add(v.index); vs=[]
    while st:
        x=st.pop(); vs.append(x)
        for e in x.link_edges:
            y=e.other_vert(x)
            if y.index not in seen: seen.add(y.index); st.append(y)
    if all(X0<=x.co.x<=X1 and Y0<=x.co.y<=Y1 and Z0<=x.co.z<=Z1 for x in vs): kill+=vs
bmesh.ops.delete(bm,geom=kill,context='VERTS')
# 2. palette from the model: marble from the lintels' tops, gold from the trim
marble,gold=[],[]
for f in bm.faces:
    (r,g,b),uv=col(f); z=f.calc_center_median().z
    if -0.1<z<0.15 and abs(f.normal.z)<0.3 and min(r,g,b)>0.65 and b>0.8*r: marble.append((r+g+b,uv))
    if r>0.55 and 0.6*r<g<0.9*r and b<0.45*r: gold.append((r+g,uv))
marble.sort(); gold.sort()
light=[uv for _,uv in marble[len(marble)//2:]]; shade=[uv for _,uv in marble[len(marble)//5:len(marble)//2]]; gl=[uv for _,uv in gold[len(gold)//3:]]
print('PALETTE marble',len(marble),'gold',len(gold))
def paint(fs,uvs):
    for f in fs:
        uv=random.choice(uvs)
        for l in f.loops: l[uvl].uv=uv
def box(x0,x1,y0,y1,z0,z1):
    r=bmesh.ops.create_cube(bm,size=1); vs=r['verts']
    for v in vs: v.co=Vector((x0 if v.co.x<0 else x1, y0 if v.co.y<0 else y1, z0 if v.co.z<0 else z1))
    fs=list({f for v in vs for f in v.link_faces})
    for f in fs: f.normal_update()
    return fs
old=set(bm.faces)
# 3. the flight: N even steps from the ground to the inner floor, straight down -y
G,TOP=-0.236,-0.122; YF,YB=-0.474,-0.10; N=7; HW=0.112; SW=0.022
rise=(TOP-G)/N; run=(YB-YF)/N
for i in range(N):
    fs=box(-HW,HW,YF+i*run,YB,G,G+(i+1)*rise)
    paint([f for f in fs if f.normal.z>0.5],light); paint([f for f in fs if f.normal.z<=0.5],shade)
# stringers: a sloped wall each side, its top a little above the step noses, capped with a gold strip
for s in (-1,1):
    xa,xb=sorted((s*HW,s*(HW+SW)))
    def wall(z_off,thick,uvs,inset=0.0):
        vs=[bm.verts.new(Vector(p)) for p in [
            (xa-inset,YF,G),(xb+inset,YF,G),(xb+inset,YB,G),(xa-inset,YB,G),
            (xa-inset,YF,G+rise+z_off),(xb+inset,YF,G+rise+z_off),(xb+inset,YB,TOP+z_off),(xa-inset,YB,TOP+z_off)]]
        if thick:  # a strip: its bottom just under its top
            for k in range(4): vs[k].co.z=vs[k+4].co.z-thick
        q=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
        fs=[bm.faces.new([vs[k] for k in t]) for t in q]
        for f in fs: f.normal_update()
        paint(fs,uvs)
    wall(0.022,0,light)
    wall(0.030,0.010,gl,0.003)
bmesh.ops.recalc_face_normals(bm,faces=[f for f in bm.faces if f not in old])
bm.to_mesh(o.data); bm.free()
bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',export_image_format='JPEG',export_jpeg_quality=92)
print('STAIRS',len(o.data.polygons),'faces ->',out)
