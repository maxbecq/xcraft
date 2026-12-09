# Furieux Ent (09/12): the Ent v3 on the Branche d'Yggdrasill's marble socle, a team-colour pennant on its back.
# Builds furieux-meshy.glb (on its socle) and furieuxmob-meshy.glb (no socle), one 'meshy' material on a 2x1 atlas
# (Ent left, Branche right) + the leaf clumps in 'ent_feuilles' (src/render/leaves.ts turns them into cards).
import bpy, bmesh, sys, math
import numpy as np
from mathutils import Vector
D='/Users/keub/Documents/INFORMATIQUE/xcraft-revues/dieux/eq-0512/lot-0812/3d/'
WT='/Users/keub/Documents/INFORMATIQUE/Xcraft/.claude/worktrees/furieux-ent/'
args=sys.argv[sys.argv.index('--')+1:]
variant, out = args[0], args[1]   # 'socle' | 'mob', output prefix (renders + glb)
socle = variant=='socle'
bpy.ops.wm.read_factory_settings(use_empty=True)
def imp(f):
    before=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f)
    o=[x for x in bpy.data.objects if x not in before and x.type=='MESH'][0]
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    return o
ent=imp(D+'ent-corps.glb'); br=imp(WT+'public/models/branche-meshy.glb')
eimg=ent.data.materials[0].node_tree.nodes['Image Texture'].image if 'Image Texture' in ent.data.materials[0].node_tree.nodes else [n for n in ent.data.materials[0].node_tree.nodes if n.type=='TEX_IMAGE'][0].image
bimg=[n for n in br.data.materials[0].node_tree.nodes if n.type=='TEX_IMAGE'][0].image
def px(img,S):
    c=img.copy(); c.scale(S,S); a=np.empty(S*S*4,np.float32); c.pixels.foreach_get(a); return a.reshape(S,S,4)
S=1024
atlas=np.concatenate([px(eimg,S),px(bimg,S)],axis=1)
A=bpy.data.images.new('atlas',2*S,S,alpha=False); A.pixels.foreach_set(atlas.ravel()); A.file_format='PNG'
def tex(u,v): # sample atlas colour at uv
    x=min(2*S-1,int(u*2*S)); y=min(S-1,int(v*S)); return atlas[y,x,:3]
# --- Ent: scale so its height is H, feet at z = z0, UV into the left half
bb=[ent.matrix_world@Vector(c) for c in ent.bound_box]; zmin=min(p.z for p in bb); zmax=max(p.z for p in bb)
H=2.72 if socle else 3.26  # the uprooted one drawn at scale 1 (LOOKS: a building's look), as tall as the planted one × 1.2
z0=0.15 if socle else 0.0
k=H/(zmax-zmin)
for v in ent.data.vertices: v.co=Vector((v.co.x*k, v.co.y*k, (v.co.z-zmin)*k+z0))
for l in ent.data.uv_layers.active.data: l.uv=(l.uv[0]*0.5, l.uv[1])
def E(p): # a point given in the Ent's own frame (ent-corps.glb, centred, 1.906 high) to the model's
    return Vector((p[0]*k, p[1]*k, (p[2]-zmin)*k+z0))
# --- socle: the Branche's marble ring and rim, and the soil inside it, not its trunk, roots nor rock
me=br.data; bm=bmesh.new(); bm.from_mesh(me); uvb=bm.loops.layers.uv.active
dead=[]
soils=[]
for f in bm.faces:
    c=f.calc_center_median()
    if math.hypot(c.x,c.y)<0.6 and max(v.co.z for v in f.verts)<0.22:
        l=f.loops[0]; col=tex(0.5+l[uvb].uv[0]*0.5,l[uvb].uv[1])
        if col[0]>col[1]>col[2] and col[0]-col[2]>0.1: soils.append((col.mean(),(0.5+l[uvb].uv[0]*0.5,l[uvb].uv[1])))
soils.sort(); soilpick=soils[len(soils)//2][1] if soils else None
print('NSOIL',len(soils))
for f in bm.faces:
    c=f.calc_center_median(); r=math.hypot(c.x,c.y); ztop=max(v.co.z for v in f.verts)
    keep = ztop<0.2 and (r>0.42 or ztop<0.11)
    if keep:
        col=sum((tex(0.5+l[uvb].uv[0]*0.5,l[uvb].uv[1]) for l in f.loops),np.zeros(3))/len(f.loops)
        if r<0.45 and abs(col[0]-col[2])<0.06 and col.mean()<0.5: keep=False  # the grey rock's foot
    if not keep: dead.append(f)
bmesh.ops.delete(bm,geom=dead,context='FACES')
for f in bm.faces:
    for l in f.loops: l[uvb].uv=(0.5+l[uvb].uv[0]*0.5,l[uvb].uv[1])
# a blue rim texel (team colour) and a gold one, from the socle
blue=gold=None; soil=soilpick
for f in bm.faces:
    for l in f.loops:
        u,v=l[uvb].uv; c=tex(u,v)
        if blue is None and c[2]>0.55 and c[2]-c[0]>0.35 and c[2]-c[1]>0.2: blue=(u,v)
        if gold is None and c[0]>0.6 and c[0]-c[2]>0.3 and c[1]>0.4: gold=(u,v)
g=bmesh.ops.create_circle(bm,cap_ends=True,segments=24,radius=0.62)
for v in g['verts']: v.co.z=0.12
for f in {f for v in g['verts'] for f in v.link_faces}:
    for l in f.loops: l[uvb].uv=soil
bm.to_mesh(me); bm.free()
print('SOIL',soil,tex(*soil))
print('BLUE',blue,tex(*blue),'GOLD',gold,tex(*gold) if gold else None)
if not socle: bpy.data.objects.remove(br)
# --- one material 'meshy' on the atlas
mat=bpy.data.materials.new('meshy'); mat.use_nodes=True; nt=mat.node_tree; bs=nt.nodes['Principled BSDF']
t=nt.nodes.new('ShaderNodeTexImage'); t.image=A; nt.links.new(t.outputs['Color'],bs.inputs['Base Color'])
bs.inputs['Roughness'].default_value=0.85
# --- the pennant: a pole up its back, a swallow-tailed flag above its head, gold tip
bmp=bmesh.new(); uvp=bmp.loops.layers.uv.new(ent.data.uv_layers.active.name)
def paint(faces,uv):
    for f in faces:
        for l in f.loops: l[uvp].uv=uv
wood=(0.25,0.5)  # Ent bark, left half
# its back, along the spine: y about +0.2 in the Ent's frame
base=E((0.12,0.22,0.15)); top=E((0.12,0.22,1.55))
rp=0.022*k
g=bmesh.ops.create_cone(bmp,cap_ends=True,segments=8,radius1=rp,radius2=rp*0.8,depth=(top-base).length)
for v in g['verts']: v.co+= (base+top)/2
paint(bmp.faces[:],wood)
nf=len(bmp.faces)
g=bmesh.ops.create_uvsphere(bmp,u_segments=8,v_segments=6,radius=rp*2.0)
for v in g['verts']: v.co+=top+Vector((0,0,rp*1.5))
bmp.faces.ensure_lookup_table(); paint(bmp.faces[nf:],gold or wood)
nf=len(bmp.faces)
# flag: hangs from the pole's top, flying out to the creature's left (+X) and a little back
L=0.62*k; h=0.34*k; th=0.012*k
y0=top.z-0.04*k
pts=[(0,y0),(L,y0-0.03*k),(L*0.72,y0-h*0.5),(L,y0-h+0.02*k),(0,y0-h)]
def ring(dy):
    return [bmp.verts.new(Vector((top.x+rp+x*math.cos(0.35), top.y+dy+x*math.sin(0.35), z+0.04*k*math.sin(x/L*math.pi)))) for x,z in pts]
fr=ring(-th); bk=ring(th)
bmp.faces.new(fr[::-1]); bmp.faces.new(bk)
for i in range(len(pts)):
    j=(i+1)%len(pts); bmp.faces.new([fr[i],fr[j],bk[j],bk[i]])
bmp.faces.ensure_lookup_table(); paint(bmp.faces[nf:],blue)
pm=bpy.data.meshes.new('fanion'); bmp.to_mesh(pm); bmp.free()
po=bpy.data.objects.new('fanion',pm); bpy.context.scene.collection.objects.link(po)
# join Ent (+ socle) + pennant into one mesh 'meshy'
parts=[ent,po]+([br] if socle else [])
for o in parts:
    o.data.materials.clear(); o.data.materials.append(mat)
bpy.ops.object.select_all(action='DESELECT')
for o in parts: o.select_set(True)
bpy.context.view_layer.objects.active=ent; bpy.ops.object.join(); ent.name='meshy'
# --- the leaf clumps (entleaves.py v3), in the Ent's frame; the uprooted one without the wrist's two (they would
# hang still while its arm swings)
CL=[((0.0,0.06,0.86),0.11),((-0.12,0.05,0.84),0.10),((0.12,0.06,0.83),0.09),((-0.05,0.14,0.80),0.10),
    ((-0.22,0.04,0.72),0.10),((-0.27,0.04,0.60),0.10),
    ((-0.36,0.02,0.52),0.13),((-0.46,0.03,0.44),0.10),((0.36,0.03,0.53),0.12),((0.45,0.03,0.45),0.09),
    ((0.24,-0.18,0.30),0.06),((-0.52,-0.02,-0.02),0.07),((-0.50,0.0,0.15),0.06),
    ((-0.18,0.25,0.48),0.10),((0.16,0.25,0.50),0.10),((0.0,0.27,0.36),0.09)]
if not socle: CL=[c for c in CL if c[0][0]>-0.5]
leaf=bpy.data.materials.new('ent_feuilles'); leaf.use_nodes=True
leaf.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(0.85,0.45,0.1,1)
cl=[]
for (c,r) in CL:
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2,radius=r*k,location=E(c))
    o=bpy.context.object; o.data.materials.append(leaf); cl.append(o)
bpy.ops.object.select_all(action='DESELECT')
for o in cl: o.select_set(True)
bpy.context.view_layer.objects.active=cl[0]; bpy.ops.object.join(); cl[0].name='feuilles'
A.filepath_raw=out+'-atlas.png'; A.save()
bpy.ops.export_scene.gltf(filepath=out+'.glb',export_format='GLB',export_image_format='AUTO')
# --- renders
objs=[o for o in bpy.context.scene.objects if o.type=='MESH']
pts=[o.matrix_world@Vector(cc) for o in objs for cc in o.bound_box]
mn=Vector([min(p[i] for p in pts) for i in range(3)]); mx=Vector([max(p[i] for p in pts) for i in range(3)])
print('BBOX',tuple(mn),tuple(mx))
cc=(mn+mx)/2; size=max(mx-mn)
sc=bpy.context.scene; sc.render.engine='BLENDER_EEVEE'; sc.render.resolution_x=sc.render.resolution_y=1024
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(0.8,0.8,0.8,1)
sc.view_settings.view_transform='Standard'
cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera=cam
cam.data.type='ORTHO'; cam.data.ortho_scale=size*1.05
sun=bpy.data.objects.new('sun',bpy.data.lights.new('sun','SUN')); sun.data.energy=2.5; sc.collection.objects.link(sun)
for name,az,el in [('face',0,8),('34',45,20),('profil',90,8),('dos',180,8)]:
    a=math.radians(az); e=math.radians(el); d=size*3
    cam.location=cc+Vector((-math.sin(a)*math.cos(e)*d,-math.cos(a)*math.cos(e)*d,math.sin(e)*d)); cam.rotation_euler=(math.radians(90)-e,0,-a)
    sun.rotation_euler=(math.radians(50),0,-a+math.radians(30))
    sc.render.filepath=f"{out}-{name}.png"; bpy.ops.render.render(write_still=True)
