"""Titan v7 (piste A, 08-09/12): the Meshy rig posed and animated in Blender, then packed for the game (models.ts CHARACTERS).
  Carry: forearm level and forward, thumb-up fist turned over and raised ~20 deg in the ZY plane, the spear following the
  fist (leaning ~22 deg back), its shaft cut where the fingers close; crest straightened and turned front to back.
  Clips: idle, walk (a heavy walk made here: ankles on exact paths, 2.0 a loop, knees bent; units.ts CLIP_STRIDE 2.32), attack (an overhand thrust, the body lunging; the strike at frame
  29 of 47: units.ts CLIP_IMPACT 0.61), die (a fall backwards). The node lance_pointe is the spear point (handAt).
Inputs: xcraft-revues/dieux/eq-0512/lot-0812/3d/ (rig/titan-marche.glb, titan-casque.glb, titan-bouclier.glb, titan-lance.glb).
Usage: blender -b --factory-startup -P titan_rig.py -- <mode> <out>
  stills <prefix>  |  video <dir>  |  attackstills <prefix>  |  attack <dir>  |  export <file.glb>
then: cp <file.glb> public/models/titan-meshy.glb && SIZE=1024 bash tools/meshy/compress.sh public/models/titan-meshy.glb
"""
import bpy, sys, math, bmesh
from mathutils import Vector, Matrix
args=sys.argv[sys.argv.index('--')+1:]
mode,out=args[0],args[1]
D='/Users/keub/Documents/INFORMATIQUE/xcraft-revues/dieux/eq-0512/lot-0812/3d/'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=D+'rig/titan-marche.glb')
for o in list(bpy.context.scene.objects):
    if o.name.startswith('Icosphere'): bpy.data.objects.remove(o)
arm=bpy.data.objects['Armature']; body=bpy.data.objects['char1']
act=bpy.data.actions[0]
def fcurves(a):
    try: return list(a.fcurves), a.fcurves
    except Exception:
        cbs=[cb for l in a.layers for s in l.strips for cb in s.channelbags]
        return [fc for cb in cbs for fc in cb.fcurves], cbs
# rest-pose bbox for mapping the old normalized (0.95 tall) layout
arm.data.pose_position='REST'; bpy.context.view_layer.update()
dg=bpy.context.evaluated_depsgraph_get(); ev=body.evaluated_get(dg)
P=[body.matrix_world@v.co for v in ev.data.vertices]
mn=Vector([min(p[i] for p in P) for i in range(3)]); mx=Vector([max(p[i] for p in P) for i in range(3)])
k=(mx.z-mn.z)/0.95; c0=Vector(((mn.x+mx.x)/2,(mn.y+mx.y)/2,mn.z))
def M(p): return c0+Vector((p[0]*k,p[1]*k,(p[2]+0.475)*k))
print('MAP k',k,'c0',c0)
# hair crown under the helmet
bm=bmesh.new(); bm.from_mesh(body.data)
thr=M((0,0,0.445)).z
kill=[v for v in bm.verts if (body.matrix_world@v.co).z>thr]
bmesh.ops.delete(bm,geom=kill,context='VERTS'); bm.to_mesh(body.data); bm.free()

def load(name):
    before=set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=D+f'titan-{name}.glb')
    new=[o for o in bpy.context.scene.objects if o not in before]
    root=bpy.data.objects.new('grp_'+name,None); bpy.context.scene.collection.objects.link(root)
    for o in new:
        if o.parent is None: o.parent=root
    return root,[o for o in new if o.type=='MESH']
# helmet with the crest turned front-to-back (same as assemble2.py)
hr,hm=load('casque'); h=hm[0]
img=[nd.image for m in h.data.materials for nd in m.node_tree.nodes if nd.type=='TEX_IMAGE'][0]
W,H=img.size; px=list(img.pixels)
bm=bmesh.new(); bm.from_mesh(h.data); uv=bm.loops.layers.uv.active
def cyan(f):
    u=sum(l[uv].uv.x for l in f.loops)/len(f.loops)%1; v=sum(l[uv].uv.y for l in f.loops)/len(f.loops)%1
    i=(min(H-1,int(v*H))*W+min(W-1,int(u*W)))*4; r,g,b=px[i:i+3]; return b>0.55 and g>0.55 and r<0.45
def islands(faces):
    fs=set(faces); seen=set(); res=[]
    for f in faces:
        if f in seen: continue
        st=[f]; comp=[]; seen.add(f)
        while st:
            g=st.pop(); comp.append(g)
            for e in g.edges:
                for q in e.link_faces:
                    if q in fs and q not in seen: seen.add(q); st.append(q)
        res.append(comp)
    return res
def cen(cm):
    ps=[v.co for f in cm for v in f.verts]; return sum(ps,Vector())/len(ps)
cy=[f for f in bm.faces if cyan(f)]
crest=[f for cm in islands(cy) if not (abs(cen(cm).x)<0.05 and cen(cm).y<-0.15) for f in cm]
cs=set(crest); extra=[]
for comp in islands(list(bm.faces)):
    if len(comp)<len(bm.faces)*0.3 and any(f in cs for f in comp): extra+=comp
vs={v for f in set(crest)|set(extra) for v in f.verts}
# the base crest is a horseshoe seen from above (ends ~0.22 behind its middle): straighten it before turning it
_sl={}
for v in vs: _sl.setdefault((round(v.co.x/0.04),round(v.co.z/0.04)),[]).append(v.co.y)
_ym={k:sum(a)/len(a) for k,a in _sl.items()}
_y0=sum(_ym.values())/len(_ym)
for v in vs: v.co.y=_y0+(v.co.y-_ym[(round(v.co.x/0.04),round(v.co.z/0.04))])*0.5
xs=[v.co for v in vs]; cc=Vector([(min(p[i] for p in xs)+max(p[i] for p in xs))/2 for i in range(3)])
R=Matrix.Rotation(math.radians(90),3,Vector((0,0,1)))
for v in vs:
    p=R@(v.co-cc); p.y*=0.85
    if p.z<0: p.z*=0.55
    v.co=cc+p+Vector((0,0.10,0.0))
# the gold holder was shaped for the old crosswise crest and floats once turned: drop it, the crest sits on the dome
_cs=set(f for f in bm.faces if cyan(f))
bmesh.ops.delete(bm,geom=[f for f in set(extra) if f.is_valid and f not in _cs],context='FACES')
_stray=[]
def _isl(faces):
    seen=set(); res=[]
    for f in faces:
        if f in seen: continue
        st=[f]; comp=[]; seen.add(f)
        while st:
            g=st.pop(); comp.append(g)
            for e in g.edges:
                for q in e.link_faces:
                    if q not in seen: seen.add(q); st.append(q)
        res.append(comp)
    return res
_cs=set(f for f in bm.faces if cyan(f))
for _comp in _isl(list(bm.faces)):
    _P=[v.co for g in _comp for v in g.verts]
    if min(p.z for p in _P)>=0.09 and min(p.y for p in _P)>-0.12 and not any(g in _cs for g in _comp) and len(_comp)<200: _stray+=_comp
bmesh.ops.delete(bm,geom=_stray,context='FACES')
bm.to_mesh(h.data); bm.free()
s=0.235*k; hr.scale=(s,s,s); hr.location=M((0,-0.03,0.338+0.477*0.235))
arm.data.pose_position='REST'; bpy.context.view_layer.update()
mw=hr.matrix_world.copy(); hr.parent=arm; hr.parent_type='BONE'; hr.parent_bone='Head'
bpy.context.view_layer.update(); hr.matrix_world=mw; bpy.context.view_layer.update()
# shield + grips, spear
sr,_=load('bouclier'); sr.scale=(0.40*k,)*3
leather=bpy.data.materials.new('cuir'); leather.use_nodes=True
leather.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(0.28,0.14,0.06,1)
for nm,size,loc in (('porpax',(0.30,0.03,0.09),(0,0.17,0)),('porpax_g',(0.03,0.10,0.09),(-0.15,0.12,0)),('porpax_d',(0.03,0.10,0.09),(0.15,0.12,0)),
                    ('antilabe',(0.04,0.03,0.16),(0.36,0.15,0)),('antilabe_h',(0.04,0.08,0.03),(0.36,0.12,0.08)),('antilabe_b',(0.04,0.08,0.03),(0.36,0.12,-0.08))):
    bpy.ops.mesh.primitive_cube_add(size=1); b=bpy.context.object; b.name=nm; b.scale=size; b.location=loc; b.data.materials.append(leather); b.parent=sr
lr,lm=load('lance'); lr.scale=(1.2*k,)*3
# thinner shaft (5 cm across was as thick as the fist): halve its radius between the butt ferrule and the blade
for v in lm[0].data.vertices:
    if -0.37<v.co.z<0.12 and math.hypot(v.co.x,v.co.y)<0.0125: v.co.x*=0.5; v.co.y*=0.5

# arm pose: keep the walk on legs/torso, hold arms in a fixed carrying pose
POSE={k2:Vector(v) for k2,v in (
 ('RightArm',(-0.62,-0.10,-1.0)),('RightForeArm',(-0.32,-1.0,0.0)),('RightHand',(-0.287,-0.895,0.342)),
 ('LeftArm',(0.25,-0.35,-1.0)),('LeftForeArm',(-0.85,-0.45,0.10)))}
for a in (act,):
    fl,cont=fcurves(a)
    for fc in fl:
        if any(f'"{b}"' in fc.data_path for b in ('RightArm','RightForeArm','RightHand','LeftArm','LeftForeArm','LeftHand')):
            try: cont.remove(fc)
            except Exception:
                for cb in cont:
                    try: cb.fcurves.remove(fc); break
                    except Exception: pass
arm.data.pose_position='POSE'
for nm in ('RightHand','LeftHand'):
    pb=arm.pose.bones[nm]; pb.rotation_mode='QUATERNION'; pb.rotation_quaternion=(1,0,0,0)
def aim(nm,d):
    pb=arm.pose.bones[nm]; pb.rotation_mode='QUATERNION'; pb.rotation_quaternion=(1,0,0,0)
    bpy.context.view_layer.update()
    cur=pb.matrix.copy(); y=cur.to_3x3().col[1].normalized()
    q=y.rotation_difference(d.normalized())
    m=(q.to_matrix()@cur.to_3x3()).to_4x4(); m.translation=cur.translation
    pb.matrix=m; bpy.context.view_layer.update()
def fist(side='RightHand',w=0.5):
    import numpy as np
    dg=bpy.context.evaluated_depsgraph_get(); ev=body.evaluated_get(dg); me=ev.to_mesh()
    gi=body.vertex_groups[side].index
    pts=[]
    for v,vo in zip(me.vertices,body.data.vertices):
        if any(g.group==gi and g.weight>w for g in vo.groups): pts.append(tuple(body.matrix_world@v.co))
    ev.to_mesh_clear()
    A=np.array(pts); c=A.mean(0); U,S,Vt=np.linalg.svd(A-c,full_matrices=False)
    ext=[(np.ptp((A-c)@Vt[i])) for i in range(3)]
    return Vector(c),[Vector(Vt[i]) for i in range(3)],ext,len(pts)
FRAME=int(args[2]) if len(args)>2 else 1
bpy.context.scene.frame_set(FRAME)
# forearm level and pointing forward, hand straight in line with it (no bent wrist)
for nm in ('RightArm','RightForeArm','RightHand','LeftArm','LeftForeArm'): aim(nm,POSE[nm])
# thumb-up fist: roll the right hand about its length so the knuckle row (the grip channel) stands upright
c0f,axf,extf,_=fist()
hh=arm.matrix_world@arm.pose.bones['RightHand'].head
L=axf[0] if (axf[0]).dot(c0f-hh)>0 else -axf[0]
kn=axf[1]
up=(Vector((0,0,1))-L*L.z).normalized()
ang=kn.angle(up)
if kn.cross(up).dot(L)<0: ang=-ang
# the user wants the wrist turned over: same upright knuckle row, back of the hand on the other side
ang+=math.pi
pbh=arm.pose.bones['RightHand']; mw_=arm.matrix_world
Rw=Matrix.Rotation(ang,4,L)
mh=mw_@pbh.matrix; piv=mh.translation.copy()
mh=Matrix.Translation(piv)@Rw@Matrix.Translation(-piv)@mh
pbh.matrix=mw_.inverted()@mh; bpy.context.view_layer.update()
GC,GAX,GEXT,_=fist()
GL=GAX[0] if GAX[0].dot(GC-hh)>0 else -GAX[0]
GK=GAX[1] if GAX[1].z>0 else -GAX[1]
# variant B: hand raised the same, spear kept upright in the fist
import os
if os.environ.get('TITAN_VARIANT')=='B': GK=Vector((0,0,1))
# centre of the fist's cross-section (fingers, not wrist), across the shaft's direction
def fistpts(side='RightHand',w=0.7):
    dg=bpy.context.evaluated_depsgraph_get(); ev=body.evaluated_get(dg); me=ev.to_mesh()
    gi=body.vertex_groups[side].index
    pts=[body.matrix_world@v.co for v,vo in zip(me.vertices,body.data.vertices) if any(g.group==gi and g.weight>w for g in vo.groups)]
    ev.to_mesh_clear(); return pts
FP=[q for q in fistpts() if (q-GC).dot(GL)>-0.01]
e1=GL-GK*GL.dot(GK); e1.normalize(); e2=GK.cross(e1)
u=[(q-GC).dot(e1) for q in FP]; v_=[(q-GC).dot(e2) for q in FP]; t=[(q-GC).dot(GK) for q in FP]
tm=(min(t)+max(t))/2
# deepest point of the fist across the shaft: the shaft goes where the hand covers it on every side
band=[(a,b) for a,b,c in zip(u,v_,t) if abs(c-tm)<0.03]
best=None
for i in range(-15,16):
    for j in range(-15,16):
        cu=(min(u)+max(u))/2+i*0.004; cv=(min(v_)+max(v_))/2+j*0.004
        sec=[0.0]*12
        for a,b in band:
            da,db=a-cu,b-cv; r=math.hypot(da,db); kk=int((math.atan2(db,da)+math.pi)/(2*math.pi)*12)%12
            sec[kk]=max(sec[kk],r)
        sc_=min(sec)
        if best is None or sc_>best[0]: best=(sc_,cu,cv)
print('DEEP',best)
GRIP=GC+e1*best[1]+e2*best[2]+GK*tm
print('SECTION u',round(min(u),3),round(max(u),3),'v',round(min(v_),3),round(max(v_),3),'t',round(min(t),3),round(max(t),3))
print('GRIP',GC,GK,GEXT,'ang',math.degrees(ang))
for nm in ('RightArm','RightForeArm','LeftArm','LeftForeArm','RightHand','LeftHand'):
    pb=arm.pose.bones[nm]; pb.keyframe_insert('rotation_quaternion',frame=FRAME)
bpy.context.view_layer.update()
def hd(nm): return arm.matrix_world@arm.pose.bones[nm].head
fa_mid=(hd('LeftForeArm')+hd('LeftHand'))/2
fdir=(hd('LeftHand')-hd('LeftForeArm')).normalized()
# spear axis = grip channel; its origin is its middle: put the grip a bit below the middle
lr.rotation_mode='QUATERNION'; lr.rotation_quaternion=Vector((0,0,1)).rotation_difference(GK)
lr.location=GRIP+GK*(0.475*1.2*k*0.25)
# hide the shaft inside the fist: cut out the piece the fingers close over, so it enters at the top and leaves at the bottom
import bmesh
_bm=bmesh.new(); _bm.from_mesh(lm[0].data)
_zc=-0.475*0.25; _h=(max(t)-min(t))*0.46/(1.2*k)
_lo=_zc-_h+0.009; _hi=_zc+_h-0.002
for _z in (_lo,_hi):
    bmesh.ops.bisect_plane(_bm,geom=list(_bm.verts)+list(_bm.edges)+list(_bm.faces),plane_co=(0,0,_z),plane_no=(0,0,1))
_del=[f for f in _bm.faces if _lo<f.calc_center_median().z<_hi and all(math.hypot(v.co.x,v.co.y)<0.0125 for v in f.verts)]
bmesh.ops.delete(_bm,geom=_del,context='FACES'); _bm.to_mesh(lm[0].data); _bm.free()
print('CUT',len(_del),_h)
# shield: face forward-out, centred in front of the forearm
yaw=math.atan2(fdir.x,-fdir.y)  # forearm heading
a=math.atan2(fdir.y,fdir.x)
if a<-math.pi/2: a+=math.pi
if a>math.pi/2: a-=math.pi
sr.rotation_euler=(0,0,a)
nrm=Vector((math.sin(a),-math.cos(a),0))  # shield front
sr.location=fa_mid+nrm*0.13
print('HANDS',GRIP,fa_mid,fdir)
bpy.context.view_layer.update()
for root,bn in ((lr,'RightHand'),(sr,'LeftForeArm')):
    mw=root.matrix_world.copy(); root.parent=arm; root.parent_type='BONE'; root.parent_bone=bn
    bpy.context.view_layer.update(); root.matrix_world=mw
bpy.context.view_layer.update()

sc=bpy.context.scene; sc.render.engine='BLENDER_EEVEE'
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(1,1,1,1)
sc.view_settings.view_transform='Standard'
cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera=cam
sun=bpy.data.objects.new('sun',bpy.data.lights.new('sun','SUN')); sun.data.energy=2.5; sc.collection.objects.link(sun)
ctr=Vector((0,0,1.15)); size=2.9
if mode=='stills':
    sc.render.resolution_x=sc.render.resolution_y=1024
    cam.data.type='ORTHO'; cam.data.ortho_scale=size
    for name,az in [('face',0),('34',45),('profil',90),('dos',180),('dos34',135)]:
        a=math.radians(az); d=8
        cam.location=ctr+Vector((-math.sin(a)*d,-math.cos(a)*d,0)); cam.rotation_euler=(math.radians(90),0,-a)
        sun.rotation_euler=(math.radians(50),0,-a+math.radians(30))
        sc.render.filepath=f"{out}-{name}.png"; bpy.ops.render.render(write_still=True)
    cam.data.ortho_scale=0.55
    for name,az in [('main-face',0),('main-34',45),('main-profil',90),('main-dessus',-30)]:
        a=math.radians(az); d=3
        cam.location=GRIP+Vector((-math.sin(a)*d,-math.cos(a)*d,0)); cam.rotation_euler=(math.radians(90),0,-a)
        sun.rotation_euler=(math.radians(50),0,-a+math.radians(30))
        sc.render.filepath=f"{out}-{name}.png"; bpy.ops.render.render(write_still=True)
    bpy.ops.export_scene.gltf(filepath=D+'rig/titan-rig-equipe.glb',export_format='GLB')
if mode=='video':
    fl,_=fcurves(act)
    for fc in fl:
        if not fc.modifiers: fc.modifiers.new('CYCLES')
    root=bpy.data.objects.new('root',None); sc.collection.objects.link(root)
    mw=arm.matrix_world.copy(); arm.parent=root; arm.matrix_world=mw
    V=0.0685
    fl_=bpy.data.objects.new
    bpy.ops.mesh.primitive_plane_add(size=40,location=(0,0,0)); fl2=bpy.context.object
    gm=bpy.data.materials.new('sol'); gm.use_nodes=True; gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(0.82,0.82,0.80,1); fl2.data.materials.append(gm)
    keys=[]  # (frame, x, y, rotz)
    f=1; L=4.0; n=int(L/V)
    keys+=[(f,-2,0,90),(f+n,2,0,90)]; f+=n
    keys+=[(f+10,2,0,-90)]; f+=10
    keys+=[(f+n,-2,0,-90)]; f+=n
    A_end=f
    nB=int(4.5/V); f+=1
    keys+=[(f,0,3.5,0),(f+nB,0,3.5-nB*V,0)]; B_start=f; f+=nB
    f+=1
    keys+=[(f,0,3.5,0),(f+nB,0,3.5-nB*V,0)]; C_start=f; f+=nB
    for fr,x,y,rz in keys:
        root.location=(x,y,0); root.rotation_euler=(0,0,math.radians(rz))
        root.keyframe_insert('location',frame=fr); root.keyframe_insert('rotation_euler',frame=fr)
    rfl,_=fcurves(root.animation_data.action)
    for fc in rfl:
        for kp in fc.keyframe_points: kp.interpolation='LINEAR'
    for kp_fc in rfl:
        if kp_fc.data_path=='location':
            for kp in kp_fc.keyframe_points: kp.interpolation='CONSTANT' if False else 'LINEAR'
    # hold position across segment jumps
    sc.frame_start=1; sc.frame_end=f
    def mkcam(name,loc,look):
        c=bpy.data.objects.new(name,bpy.data.cameras.new(name)); sc.collection.objects.link(c)
        c.location=loc; d=(Vector(look)-Vector(loc)); c.rotation_euler=d.to_track_quat('-Z','Y').to_euler(); c.data.lens=58
        return c
    cA=mkcam('A',(0,-10,1.4),(0,0,1.1)); cB=mkcam('B',(0,-8.6,1.4),(0,1.4,1.15))
    cC=mkcam('C',(-6.4,1.25-6.4,1.4),(0,1.25,1.15))
    for fr,c in ((1,cA),(B_start,cB),(C_start,cC)):
        m=sc.timeline_markers.new('m%d'%fr,frame=fr); m.camera=c
    sc.camera=cA
    sun.rotation_euler=(math.radians(50),0,math.radians(-30))
    sc.render.resolution_x=960; sc.render.resolution_y=540; sc.render.fps=24
    sc.render.image_settings.file_format='PNG'
    sc.render.filepath=out+'/f'
    print('SEGMENTS',A_end,B_start,C_start,f)
    bpy.ops.render.render(animation=True)
if mode=='handprobe':
    c,ax,ext,n=fist()
    print('FIST',n,c,[(tuple(round(x,2) for x in a),round(e,3)) for a,e in zip(ax,ext)])
    print('FOREARM',(hd('RightHand')-hd('RightForeArm')).normalized())
if mode=='raytest':
    dg=bpy.context.evaluated_depsgraph_get()
    for az in (0,45,90,-30):
        a=math.radians(az); o=GRIP+Vector((-math.sin(a)*3,-math.cos(a)*3,0))
        for dz in (-0.03,0,0.03):
            tgt=GRIP+Vector((0,0,dz)); d=(tgt-o).normalized()
            hits=[]; org=o.copy()
            for _ in range(4):
                r=sc.ray_cast(dg,org,d)
                if not r[0]: break
                hits.append((r[4].name,round((r[1]-o).length,3))); org=r[1]+d*0.001
            print('RAY',az,dz,hits)
if mode=='matprobe':
    for o in sc.objects:
        if o.type=='MESH':
            for m in o.data.materials:
                if m: print('MAT',o.name,m.name,getattr(m,'surface_render_method',None),getattr(m,'blend_method',None),m.use_backface_culling)
if mode in ('attack','attackstills','export','walkcheck'):
    import json
    PR=json.loads(os.environ.get('TITAN_ATK','{}'))
    AW=arm.matrix_world; AWi=AW.inverted()
    pbs=arm.pose.bones
    hand_q={n:pbs[n].rotation_quaternion.copy() for n in ('RightHand','LeftHand')}
    def spear_dir(): return (lr.matrix_world.to_3x3()@Vector((0,0,1))).normalized()
    # spear direction in the forearm's frame (the validated grip, wrist untouched)
    S0=spear_dir(); Mf0=pbs['RightForeArm'].matrix.to_3x3().normalized(); s_loc=(Mf0.transposed()@S0).normalized()
    print('GRIP ANGLE',math.degrees(Vector((0,1,0)).angle(s_loc)))
    # the walk resampled on a 24-frame loop, its legs' swing and its hips' bob amplified: longer, heavier strides
    WS=[]
    for k in range(24):
        tt=0.8+k*24.8/24; sc.frame_set(int(tt),subframe=tt-int(tt))
        WS.append({pb.name:(pb.rotation_quaternion.copy(),pb.location.copy()) for pb in pbs})
    act.name='walk_meshy'
    arm.animation_data.action=None
    for pb in pbs:
        pb.rotation_mode='QUATERNION'; pb.location=(0,0,0)
        pb.rotation_quaternion=hand_q.get(pb.name,(1,0,0,0))
    bpy.context.view_layer.update()
    def W(n): return AW@pbs[n].head
    rest_dir={n:(arm.data.bones[n].tail_local-arm.data.bones[n].head_local).normalized() for n in ('LeftFoot','RightFoot','LeftToeBase','RightToeBase')}
    LEN={s:((W(s+'Leg')-W(s+'UpLeg')).length,(W(s+'Foot')-W(s+'Leg')).length) for s in ('Left','Right')}
    ANK={s:W(s+'Foot') for s in ('Left','Right')}
    HIPS0=pbs['Hips'].matrix.copy()
    FEET={'Left':ANK['Left']+Vector(PR.get('lf',(0.02,-0.22,0))),'Right':ANK['Right']+Vector(PR.get('rf',(-0.02,0.20,0)))}
    FPITCH={}; FEET0=dict(FEET)
    def rotw(n,R):
        pb=pbs[n]; h=pb.head.copy()
        pb.matrix=Matrix.Translation(h)@R.to_4x4()@Matrix.Translation(-h)@pb.matrix; bpy.context.view_layer.update()
    def aimroll(n,F,S):
        F=F.normalized(); S=S.normalized()
        a1=Vector((0,1,0)); a2=(s_loc-a1*a1.dot(s_loc)).normalized(); a3=a1.cross(a2)
        b2=(S-F*F.dot(S)).normalized(); b3=F.cross(b2)
        A=Matrix((a1,a2,a3)).transposed(); B=Matrix((F,b2,b3)).transposed()
        pb=pbs[n]; m=(B@A.transposed()).to_4x4(); m.translation=pb.matrix.translation
        pb.matrix=m; bpy.context.view_layer.update()
        print('  aimroll',n,'F.S angle',round(math.degrees(F.angle(S)),1),'spear err',round(math.degrees(spear_dir().angle(S)),1))
    def legs():
        for s in ('Left','Right'):
            hip=W(s+'UpLeg'); ft=FEET[s]; a,b=LEN[s]; d=ft-hip; dl=min(d.length,a+b-0.002); u=d.normalized()
            cA=(a*a+dl*dl-b*b)/(2*a*dl); sA=math.sqrt(max(0,1-cA*cA))
            fw=Vector((0,-1,0)); n=(fw-u*u.dot(fw)).normalized()
            knee=hip+a*(cA*u+sA*n)
            aim(s+'UpLeg',knee-hip); aim(s+'Leg',hip+u*dl-knee)
            aim(s+'Foot',Matrix.Rotation(FPITCH.get(s,0),3,'X')@rest_dir[s+'Foot']); aim(s+'ToeBase',rest_dir[s+'ToeBase'])
    def pose(K):
        for pb in pbs:
            if pb.name not in hand_q: pb.rotation_quaternion=(1,0,0,0)
            else: pb.rotation_quaternion=hand_q[pb.name]
            pb.location=(0,0,0)
        bpy.context.view_layer.update()
        m=HIPS0.copy(); m.translation=HIPS0.translation+AWi.to_3x3()@Vector(K['hip']); pbs['Hips'].matrix=m; bpy.context.view_layer.update()
        tw,ln=math.radians(K['twist']),math.radians(K['lean'])
        RF=Matrix.Rotation(math.radians(K.get('fall',0)),3,'X')
        if K.get('fall'): rotw('Hips',RF)
        rotw('Hips',Matrix.Rotation(tw*0.25,3,'Z'))
        for n in ('Spine02','Spine01','Spine'):
            rotw(n,Matrix.Rotation(ln/3,3,'X')@Matrix.Rotation(tw*0.25,3,'Z'))
        rotw('neck',Matrix.Rotation(-ln*0.6,3,'X')@Matrix.Rotation(-tw*0.5,3,'Z'))
        if K.get('fall'):
            for sd,dx in (('Left',0.15),('Right',-0.1)):
                aim(sd+'UpLeg',RF@Vector((dx,-0.25,-1))); aim(sd+'Leg',RF@Vector((dx*0.5,0.15,-1)))
        else: legs()
        aim('LeftArm',RF@Vector(K.get('lu',POSE['LeftArm']))); aim('LeftForeArm',RF@Vector(K.get('lfa',POSE['LeftForeArm'])))
        aim('RightArm',RF@Vector(K['ru']))
        if 'rs' in K: aimroll('RightForeArm',RF@Vector(K['rf']),RF@Vector(K['rs']))
        else: aim('RightForeArm',RF@Vector(K['rf']))
        for pb in pbs:
            pb.keyframe_insert('rotation_quaternion',frame=sc.frame_current)
            if pb.name=='Hips': pb.keyframe_insert('location',frame=sc.frame_current)
    IDLE=dict(hip=(0,0,-0.05),twist=0,lean=0,ru=POSE['RightArm'],rf=POSE['RightForeArm'])
    WIND=dict(hip=(0,0.07,-0.07),twist=-28,lean=-4,ru=(-0.85,0.45,0.15),rf=(-0.05,0.40,0.92),rs=(0.05,-1,0.05))
    STRK=dict(hip=(0,-0.16,-0.12),twist=32,lean=16,ru=(-0.15,-0.95,0.25),rf=(0.0,-0.05,1.0),rs=(0.0,-0.9,-0.42),lu=(0.45,-0.10,-1.0),lfa=(-0.6,-0.6,0.2))
    for key in ('WIND','STRK'):
        if key in PR: locals()[key].update(PR[key])
    KEYS=[(1,IDLE),(12,IDLE),(23,WIND),(28,STRK),(32,STRK),(47,IDLE)]
    def bake(name,keys):
        A=bpy.data.actions.new(name); arm.animation_data_create(); arm.animation_data.action=A
        for fr,K in keys:
            sc.frame_set(fr); print('KEY',name,fr); pose(K)
        return A
    if mode in ('export','walkcheck'):
        # A heavy colossus's walk, made here: each ankle on an exact path (planted feet slide back at the body's speed, so
        # nothing slips once the game plays the clip at CLIP_STRIDE), knees bent low, the hips dipping at each footfall.
        WS_=float(os.environ.get('TITAN_STRIDE','2.0')); BETA=float(os.environ.get('TITAN_BETA','0.52')); DROP=float(os.environ.get('TITAN_DROP','0.16')); MID=0.03; LIFT=0.12; HEEL=0.09; NW=24
        def foot(ph):
            # the heel rising over the last third of the stance (the foot rolls onto its ball), falling back through the swing
            if ph<BETA:
                r=max(0,(ph-BETA*0.65)/(BETA*0.35)); hz=HEEL*r*r*(3-2*r)
                return -WS_*BETA/2+WS_*ph,hz,hz
            u=(ph-BETA)/(1-BETA); sm=u*u*(3-2*u); hz=HEEL*(1-u)**2
            return WS_*BETA/2-WS_*BETA*sm, LIFT*math.sin(math.pi*u)+hz, hz*(1-u)
        A=bpy.data.actions.new('walk'); arm.animation_data.action=A
        worst=0
        for k in range(NW+1):
            ph=(k%NW)/NW
            for sd,q in (('Left',ph),('Right',(ph+0.5)%1)):
                dy,dz,hl=foot(q); FEET[sd]=ANK[sd]+Vector((0,dy,dz)); FPITCH[sd]=math.asin(min(0.9,hl/0.17))
            hz=-MID-(DROP-MID)*(1+math.cos(4*math.pi*ph))/2
            K=dict(IDLE,hip=(0.035*math.cos(2*math.pi*(ph-BETA/2)),0,hz),twist=6*math.cos(2*math.pi*ph),lean=5)
            sc.frame_set(k+1); pose(K)
            for sd in ('Left','Right'):
                d=(FEET[sd]-W(sd+'UpLeg')).length/sum(LEN[sd]); worst=max(worst,d)
                err=(W(sd+'Foot')-FEET[sd]).length
                if err>0.01: print('FOOT MISS',k,sd,round(err,3))
        print('WALKCHECK stride',WS_,'drop',DROP,'max reach',round(worst,3))
        FEET.update(FEET0); FPITCH.clear()  # the other clips stand in the stance again
        bpy.data.actions.remove(act)
        if mode=='walkcheck':
            for fr,tag in ((1,'w01'),(7,'w07'),(13,'w13')):
                sc.frame_set(fr)
                for name,az in [('face',0),('profil',90)]:
                    r=math.radians(az); cam.data.type='ORTHO'; cam.data.ortho_scale=3.0; sc.render.resolution_x=sc.render.resolution_y=512
                    cam.location=Vector((0,0,1.1))+Vector((-math.sin(r)*8,-math.cos(r)*8,0)); cam.rotation_euler=(math.radians(90),0,-r)
                    sun.rotation_euler=(math.radians(50),0,-r+0.5)
                    sc.render.filepath=f"{out}-{tag}-{name}.png"; bpy.ops.render.render(write_still=True)
            raise SystemExit
    if mode=='export':
        bake('idle',[(1,IDLE),(25,dict(IDLE,hip=(0,0,-0.065),lean=1.5)),(49,IDLE)])
        bake('die',[(1,IDLE),(9,dict(IDLE,hip=(0,0.08,-0.38),lean=-12)),(22,dict(IDLE,hip=(0,0.55,-0.93),lean=0,fall=-84)),(26,dict(IDLE,hip=(0,0.58,-0.95),lean=0,fall=-88))])
    bake('attack',KEYS)
    sc.frame_set(1)
    STRIKE_F=29
    if mode=='export':
        sc.frame_set(29); bpy.context.view_layer.update()
        tip=None
        for v in lm[0].data.vertices:
            p=lr.matrix_world@v.co
            if tip is None or (p-GRIP).length>0 and v.co.z>tip[0]: tip=(v.co.z,p)
        print('TIP_AT_STRIKE',tuple(round(x,3) for x in tip[1]))
        for A in bpy.data.actions: print('ACTION',A.name,tuple(A.frame_range))
        arm.animation_data.action=None
        arm.data.pose_position='REST'; bpy.context.view_layer.update()
        def bb(objs):
            P=[o.matrix_world@Vector(c) for o in objs for c in o.bound_box]
            return min(p.z for p in P),max(p.z for p in P)
        meshes=[o for o in sc.objects if o.type=='MESH']
        print('REST_ALL',bb(meshes),'REST_BODY',bb([body]),'REST_BODYHELM',bb([body]+hm))
        arm.data.pose_position='POSE'
        # the spear's point, where the Titan's bolts leave (render/units.ts handAt)
        top=max(lm[0].data.vertices,key=lambda v:v.co.z).co.copy()
        pt=bpy.data.objects.new('lance_pointe',None); sc.collection.objects.link(pt); pt.parent=lm[0]; pt.location=top
        for o in sc.objects: o.select_set(False)
        keep=[arm]+[o for o in arm.children_recursive]
        for o in keep: o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=out,export_format='GLB',use_selection=True,export_animation_mode='ACTIONS',export_yup=True,export_optimize_animation_size=False,export_optimize_animation_keep_anim_armature=True,export_force_sampling=True)
    elif mode=='attackstills':
        sc.render.resolution_x=sc.render.resolution_y=1024
        cam.data.type='ORTHO'; cam.data.ortho_scale=3.2
        for fr,tag in ((1,'repos'),(23,'armer'),(STRIKE_F,'coup')):
            sc.frame_set(fr)
            for name,az in [('face',0),('34',45),('profil',90)]:
                a=math.radians(az); d=8
                cam.location=Vector((0,0,1.15))+Vector((-math.sin(a)*d,-math.cos(a)*d,0)); cam.rotation_euler=(math.radians(90),0,-a)
                sun.rotation_euler=(math.radians(50),0,-a+math.radians(30))
                sc.render.filepath=f"{out}-{tag}-{name}.png"; bpy.ops.render.render(write_still=True)
    else:
        for fc in fcurves(arm.animation_data.action)[0]:
            fc.modifiers.new('CYCLES')
        bpy.ops.mesh.primitive_plane_add(size=40,location=(0,0,0)); fl2=bpy.context.object
        gm=bpy.data.materials.new('sol'); gm.use_nodes=True; gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value=(0.82,0.82,0.80,1); fl2.data.materials.append(gm)
        def mkcam(name,az):
            c=bpy.data.objects.new(name,bpy.data.cameras.new(name)); sc.collection.objects.link(c)
            a=math.radians(az); look=Vector((0,-0.1,1.2)); loc=look+Vector((-math.sin(a)*7.5,-math.cos(a)*7.5,0.25))
            c.rotation_euler=(look-loc).to_track_quat('-Z','Y').to_euler(); c.location=loc; c.data.lens=50; return c
        cams=[mkcam('F',0),mkcam('T',45),mkcam('P',90)]
        N=int(PR.get('cycles',2))*46
        for i,c in enumerate(cams):
            m=sc.timeline_markers.new('m%d'%i,frame=1+i*N); m.camera=c
        sc.camera=cams[0]; sc.frame_start=1; sc.frame_end=3*N
        sun.rotation_euler=(math.radians(50),0,math.radians(-30))
        sc.render.resolution_x=960; sc.render.resolution_y=540; sc.render.fps=24
        sc.render.image_settings.file_format='PNG'; sc.render.filepath=out+'/f'
        bpy.ops.render.render(animation=True)
